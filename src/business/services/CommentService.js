const { ForbiddenError, NotFoundError, ValidationError } = require('../errors/AppError');
const EventNames = require('../events/eventNames');

// FR10 US10-3 AC3: the longest comment that adding and editing accept (after trimming)
const MAX_COMMENT_LENGTH = 2000;

/**
 * @param {unknown} content
 * effects: throws ValidationError if content is not text, is empty after trimming, or is
 *          longer than MAX_COMMENT_LENGTH after trimming
 */
function checkContent(content) {
  // Imperative: one guard clause per rule, stop at the first problem
  if (typeof content !== 'string' || !content.trim()) {
    throw new ValidationError('Comment cannot be empty');
  }
  if (content.trim().length > MAX_COMMENT_LENGTH) {
    throw new ValidationError(`Comment must be at most ${MAX_COMMENT_LENGTH} characters`);
  }
}

class CommentService {
  /**
   * @param {object} deps
   * @param {object} deps.commentRepository
   * @param {object} deps.taskRepository
   * @param {import('./AuthorizationService')} deps.authorizationService
   * @param {import('../events/EventPublisher')} [deps.eventPublisher] - FR12 US12-3
   */
  constructor({ commentRepository, taskRepository, authorizationService, eventPublisher = null }) {
    this.commentRepository = commentRepository;
    this.taskRepository = taskRepository;
    this.authorizationService = authorizationService;
    this.eventPublisher = eventPublisher;
  }

  /**
   * @param {{ taskId: number, content: string, user: { id: number } }} input
   * @returns {object} the saved comment
   * requires: user is logged in, comment content is 1–2000 characters after trimming, and user
   *           is a project member
   * effects: saves a comment with an ISO timestamp and publishes COMMENT_ADDED, or throws an
   *          application error
   * modifies: comments; the observers of the EventPublisher
   */
  addComment({ taskId, content, user }) {
    // Imperative: validate and authorize before writing a comment.
    checkContent(content);
    const task = this.#findTask(taskId);
    this.#requireMember(user.id, task.projectId);

    const comment = this.commentRepository.create({
      taskId,
      userId: user.id,
      content: content.trim(),
      createdAt: new Date().toISOString(),
    });
    // FR12 US12-3: NotificationService listens and tells the assignee
    this.eventPublisher?.publish({
      type: EventNames.COMMENT_ADDED,
      task,
      comment,
      actorId: user.id,
      occurredAt: comment.createdAt,
    });
    return comment;
  }

  /**
   * @param {number} taskId
   * @param {{ id: number }} user
   * @returns {object[]} comments in oldest-first order
   * requires: user is logged in and belongs to the task's project
   * effects: returns comments with author names or throws NotFoundError / ForbiddenError
   * modifies: nothing
   */
  listComments(taskId, user) {
    const task = this.#findTask(taskId);
    this.#requireMember(user.id, task.projectId);
    // Declarative: the repository query returns the task's comments in creation order.
    return this.commentRepository.findByTask(taskId);
  }

  /**
   * FR10 US10-3
   * @param {{ commentId: number, content: string, user: { id: number } }} input
   * @returns {object} the updated comment, with editedAt set to now
   * requires: user is logged in
   * effects: saves the trimmed content and the time of the edit. Throws, in this order:
   *          NotFoundError if the comment does not exist; ForbiddenError if user is no longer a
   *          member of the task's project or is not the author; ValidationError if the content
   *          is empty or longer than 2000 characters after trimming
   * modifies: the comment
   */
  edit({ commentId, content, user }) {
    // Imperative: guard clauses in a fixed order (404, 403, 400), then save
    this.#findOwnComment(commentId, user, 'You can only edit your own comments');
    checkContent(content);

    return this.commentRepository.update(commentId, {
      content: content.trim(),
      editedAt: new Date().toISOString(),
    });
  }

  /**
   * FR10 US10-3
   * @param {{ commentId: number, user: { id: number } }} input
   * @returns {void}
   * requires: user is logged in
   * effects: deletes the comment. Throws, in this order: NotFoundError if it does not exist;
   *          ForbiddenError if user is no longer a member of the task's project or is not the
   *          author
   * modifies: comments
   */
  delete({ commentId, user }) {
    this.#findOwnComment(commentId, user, 'You can only delete your own comments');
    this.commentRepository.delete(commentId);
  }

  // NFR10: the comment must exist (404), the user must still be in its project (403) and must
  // be its author (403). Managers do not get to change other people's words.
  #findOwnComment(commentId, user, notAuthorMessage) {
    const comment = this.commentRepository.findById(commentId);
    if (!comment) throw new NotFoundError(`Comment ${commentId} not found`);
    const task = this.#findTask(comment.taskId);
    this.#requireMember(user.id, task.projectId);
    if (comment.userId !== user.id) throw new ForbiddenError(notAuthorMessage);
    return comment;
  }

  #findTask(taskId) {
    const task = this.taskRepository.findById(taskId);
    if (!task) throw new NotFoundError(`Task ${taskId} not found`);
    return task;
  }

  #requireMember(userId, projectId) {
    if (!this.authorizationService.isMember(userId, projectId)) {
      throw new ForbiddenError('Only project members can access task comments');
    }
  }
}

module.exports = CommentService;
