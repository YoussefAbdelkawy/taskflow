// FR10 (US10-3, NFR10): editing and deleting your own comment. CommentService gets in-memory
// repositories and the real AuthorizationService through its constructor, so no SQLite is needed.
const CommentService = require('../../../src/business/services/CommentService');
const AuthorizationService = require('../../../src/business/services/AuthorizationService');
const InMemoryRepository = require('../../../src/data-access/repositories/InMemoryRepository');
const {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} = require('../../../src/business/errors/AppError');
const { Role } = require('../../../src/domain/enums');
const {
  InMemoryProjectRepository,
  InMemoryTaskRepository,
} = require('../helpers/inMemoryRepositories');

const mona = { id: 1, name: 'Mona' }; // manager
const karim = { id: 2, name: 'Karim' }; // member, writes the comment
const omar = { id: 3, name: 'Omar' }; // another member
const hany = { id: 5, name: 'Hany' }; // in no project
const ex = { id: 6, name: 'Ex' }; // wrote a comment, then was removed from the project

describe('CommentService FR10 (in-memory repositories)', () => {
  let commentRepository;
  let projectRepository;
  let service;
  let comment;
  let exComment;

  beforeEach(() => {
    commentRepository = new InMemoryRepository();
    projectRepository = new InMemoryProjectRepository();
    const taskRepository = new InMemoryTaskRepository();
    service = new CommentService({
      commentRepository,
      taskRepository,
      authorizationService: new AuthorizationService({ projectRepository }),
    });
    const project = projectRepository.create({ name: 'Website' });
    const task = taskRepository.create({ projectId: project.id, title: 'Design the home page' });
    const join = (user, role) =>
      projectRepository.addMember({ projectId: project.id, userId: user.id, role });
    join(mona, Role.MANAGER);
    join(karim, Role.MEMBER);
    join(omar, Role.MEMBER);
    join(ex, Role.MEMBER);
    comment = service.addComment({ taskId: task.id, content: 'First draft is up', user: karim });
    exComment = service.addComment({ taskId: task.id, content: 'Old note', user: ex });
    projectRepository.members = projectRepository.members.filter((m) => m.userId !== ex.id);
  });

  const saved = (id = comment.id) => commentRepository.findById(id);

  describe('edit (US10-3)', () => {
    const edit = (content, user = karim, commentId = comment.id) =>
      service.edit({ commentId, content, user });

    it('US10-3 the author edits the comment → new text saved trimmed, editedAt set', () => {
      const before = Date.now();
      const edited = edit('  Second draft is up  ');

      expect(edited).toMatchObject({ ...comment, content: 'Second draft is up' });
      expect(Date.parse(edited.editedAt)).toBeGreaterThanOrEqual(before);
      expect(new Date(edited.editedAt).toISOString()).toBe(edited.editedAt);
      expect(saved()).toEqual(edited);
    });

    it('US10-3 AC2 the created time stays; only editedAt marks the change', () => {
      expect(edit('Changed').createdAt).toBe(comment.createdAt);
    });

    // Equivalence partitioning + boundary values on the content (1–2000 characters after trimming)
    it.each([
      ['empty', '', 'Comment cannot be empty'],
      ['only spaces', '   ', 'Comment cannot be empty'],
      ['only a new line and a tab', '\n\t', 'Comment cannot be empty'],
      ['not text', 5, 'Comment cannot be empty'],
      ['1 character (shortest valid)', 'k', null],
      ['2000 characters (longest valid)', 'c'.repeat(2000), null],
      ['2001 characters', 'c'.repeat(2001), 'Comment must be at most 2000 characters'],
    ])('US10-3 AC3 content %s', (_case, content, error) => {
      if (error) {
        expect(() => edit(content)).toThrow(new ValidationError(error));
        expect(saved()).toEqual(comment);
        return;
      }
      expect(edit(content).content).toBe(content);
    });

    it('US10-3 AC3 a new comment uses the same length rule: 2001 characters → 400', () => {
      expect(() =>
        service.addComment({ taskId: comment.taskId, content: 'c'.repeat(2001), user: karim }),
      ).toThrow(new ValidationError('Comment must be at most 2000 characters'));
    });

    // Decision table (NFR10): who edits × does the comment exist → result.
    // Order: comment exists (404), still a project member (403), is the author (403), content (400).
    it.each([
      { who: 'author', user: karim, exists: true, expected: 'ok' },
      { who: 'other member', user: omar, exists: true, expected: ForbiddenError },
      { who: 'project manager', user: mona, exists: true, expected: ForbiddenError },
      { who: 'non-member', user: hany, exists: true, expected: ForbiddenError },
      { who: 'author', user: karim, exists: false, expected: NotFoundError },
      { who: 'non-member', user: hany, exists: false, expected: NotFoundError },
    ])('NFR10 US10-3 $who edits, comment exists = $exists', ({ user, exists, expected }) => {
      const commentId = exists ? comment.id : 999;

      if (expected === 'ok') {
        expect(edit('Changed', user, commentId).content).toBe('Changed');
        return;
      }
      expect(() => edit('Changed', user, commentId)).toThrow(expected);
      expect(saved()).toEqual(comment);
    });

    it('NFR10 US10-3 an author who has left the project can no longer edit → 403', () => {
      expect(() => edit('Changed', ex, exComment.id)).toThrow(ForbiddenError);
      expect(saved(exComment.id)).toEqual(exComment);
    });

    it('US10-3 AC1 someone else gets 403 with a clear message', () => {
      expect(() => edit('Changed', mona)).toThrow(
        new ForbiddenError('You can only edit your own comments'),
      );
    });

    it('US10-3 a comment that does not exist → 404 with a clear message', () => {
      expect(() => edit('Changed', karim, 999)).toThrow(new NotFoundError('Comment 999 not found'));
    });
  });

  describe('delete (US10-3)', () => {
    const remove = (user = karim, commentId = comment.id) => service.delete({ commentId, user });

    it('US10-3 the author deletes the comment → it is gone', () => {
      remove();

      expect(saved()).toBeNull();
      expect(saved(exComment.id)).toEqual(exComment);
    });

    // Decision table (NFR10): who deletes × does the comment exist → result
    it.each([
      { who: 'author', user: karim, exists: true, expected: 'ok' },
      { who: 'other member', user: omar, exists: true, expected: ForbiddenError },
      { who: 'project manager', user: mona, exists: true, expected: ForbiddenError },
      { who: 'non-member', user: hany, exists: true, expected: ForbiddenError },
      { who: 'author', user: karim, exists: false, expected: NotFoundError },
    ])('NFR10 US10-3 $who deletes, comment exists = $exists', ({ user, exists, expected }) => {
      const commentId = exists ? comment.id : 999;

      if (expected === 'ok') {
        remove(user, commentId);
        expect(saved()).toBeNull();
        return;
      }
      expect(() => remove(user, commentId)).toThrow(expected);
      expect(saved()).toEqual(comment);
    });

    it('NFR10 US10-3 an author who has left the project can no longer delete → 403', () => {
      expect(() => remove(ex, exComment.id)).toThrow(ForbiddenError);
      expect(saved(exComment.id)).toEqual(exComment);
    });

    it('US10-3 AC1 someone else gets 403 with a clear message', () => {
      expect(() => remove(omar)).toThrow(
        new ForbiddenError('You can only delete your own comments'),
      );
    });

    it('US10-3 deleting the same comment twice → 404 the second time', () => {
      remove();

      expect(() => remove()).toThrow(new NotFoundError(`Comment ${comment.id} not found`));
    });
  });
});
