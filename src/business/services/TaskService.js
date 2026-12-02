const {
  ValidationError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} = require('../errors/AppError');
const { TaskStatus, Priority } = require('../../domain/enums');
const EventNames = require('../events/eventNames');
const { sortByDueDate, SortOrder } = require('../rules/taskSorting');
const { normalizeSearchText } = require('../rules/searchText');
const { paginate } = require('../rules/pagination');

// Due dates are stored as text YYYY-MM-DD (team contract)
const DUE_DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
// US8-2: the longest title create and edit accept (after trimming)
const MAX_TITLE_LENGTH = 200;
// US8-2: the only fields an edit may change; status has its own rule (changeStatus)
const EDITABLE_FIELDS = Object.freeze([
  'title',
  'description',
  'priority',
  'dueDate',
  'assigneeId',
]);
// FR6: a blocked task cannot move to these statuses (moving back to TO_DO is always allowed)
const STATUSES_NEEDING_UNBLOCKED = Object.freeze([TaskStatus.IN_PROGRESS, TaskStatus.DONE]);

const isPriority = (value) => Object.values(Priority).includes(value);
const isTaskStatus = (value) => Object.values(TaskStatus).includes(value);
const isSortOrder = (value) => Object.values(SortOrder).includes(value);

// A real calendar day: read as UTC midnight, it must give back the same YYYY-MM-DD
// (JavaScript turns 2026-02-30 into 2 March, and 2026-99-99 into an invalid date).
const isRealDate = (text) => {
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
};

/**
 * @param {{ title: string, description?: string, dueDate: string, priority: string }} fields
 * effects: throws ValidationError for the first field that is missing or invalid
 */
function checkTaskFields({ title, description, dueDate, priority }) {
  // Imperative: one guard clause per field, stop at the first problem
  if (typeof title !== 'string' || !title.trim()) throw new ValidationError('Title is required');
  if (title.trim().length > MAX_TITLE_LENGTH) {
    throw new ValidationError(`Title must be at most ${MAX_TITLE_LENGTH} characters`);
  }
  // Optional, but if given it must be text (SQLite cannot store an object: that was a 500)
  if (typeof (description ?? '') !== 'string') {
    throw new ValidationError('Description must be text');
  }
  if (!DUE_DATE_FORMAT.test(dueDate)) throw new ValidationError('Due date must be YYYY-MM-DD');
  if (!isRealDate(dueDate)) throw new ValidationError('Due date is not a real date');
  // Declarative: "is it one of the Priority values?" instead of three comparisons
  if (!isPriority(priority)) throw new ValidationError('Priority must be LOW, MEDIUM or HIGH');
}

// Keeps only the editable fields that were sent, so an edit cannot touch status or project.
const pickEdits = (changes) =>
  // Declarative: "the allowed fields that have a value", not a loop over the input
  Object.fromEntries(
    EDITABLE_FIELDS.filter((field) => changes[field] !== undefined).map((field) => [
      field,
      changes[field],
    ]),
  );

// The event shape every observer receives (team contract)
const taskEvent = (type, { task, actorId, ...details }) => ({
  type,
  task,
  actorId,
  ...details,
  occurredAt: new Date().toISOString(),
});

/** FR1: managers create and assign tasks; assignees move them through the statuses. */
class TaskService {
  /**
   * @param {object} deps
   * @param {object} deps.taskRepository
   * @param {object} deps.historyRepository - TaskStatusHistoryRepository
   * @param {object} deps.projectRepository - for the list of possible assignees
   * @param {import('./AuthorizationService')} deps.authorizationService
   * @param {import('../events/EventPublisher')} deps.eventPublisher
   * @param {object} [deps.dependencyService] - optional; FR6 (Ali) adds it in turn 3
   */
  constructor({
    taskRepository,
    historyRepository,
    projectRepository,
    authorizationService,
    eventPublisher,
    dependencyService = null,
  }) {
    this.taskRepository = taskRepository;
    this.historyRepository = historyRepository;
    this.projectRepository = projectRepository;
    this.authorizationService = authorizationService;
    this.eventPublisher = eventPublisher;
    this.dependencyService = dependencyService;
  }

  /**
   * @param {{ projectId: number, title: string, description?: string, assigneeId: number,
   *           dueDate: string, priority: string }} input
   * @param {{ id: number }} user - the logged-in user (req.user)
   * @returns {object} the saved task
   * requires: user is logged in
   * effects: saves the task as TO_DO, publishes TASK_CREATED and TASK_ASSIGNED, then returns it;
   *          throws ForbiddenError if user is not a manager of the project (checked first),
   *          ValidationError if the assignee is missing or not a project member, or if
   *          title, dueDate (YYYY-MM-DD) or priority is missing or invalid
   * modifies: the tasks table; the observers of the EventPublisher
   */
  createTask({ projectId, title, description, assigneeId, dueDate, priority }, user) {
    // Imperative: permission first (NFR Security), then the input, then save
    if (!this.authorizationService.isManager(user.id, projectId)) {
      throw new ForbiddenError('Only a project manager can create tasks');
    }
    if (!assigneeId) throw new ValidationError('Assignee is required');
    if (!this.authorizationService.isMember(assigneeId, projectId)) {
      throw new ValidationError('The assignee must be a member of the project');
    }
    checkTaskFields({ title, description, dueDate, priority });

    // Only these fields are saved, so a request cannot set status or recurrence itself
    const task = this.taskRepository.create({
      projectId,
      title: title.trim(),
      description: description ?? '',
      assigneeId,
      dueDate,
      priority,
      status: TaskStatus.TO_DO,
    });
    this.eventPublisher.publish(taskEvent(EventNames.TASK_CREATED, { task, actorId: user.id }));
    this.eventPublisher.publish(taskEvent(EventNames.TASK_ASSIGNED, { task, actorId: user.id }));
    return task;
  }

  /**
   * @param {{ taskId: number, status: string, user: { id: number } }} change
   * @returns {object} the updated task
   * requires: user is logged in
   * effects: saves the new status, logs a history entry (old, new, who, when), publishes
   *          TASK_STATUS_CHANGED, and TASK_COMPLETED when the new status is DONE.
   *          Throws, in this order: NotFoundError if the task does not exist;
   *          ForbiddenError if user is neither the assignee nor a manager of its project;
   *          ValidationError if status is not a TaskStatus or is the task's current status;
   *          ConflictError('Task is blocked') if a dependencyService says the task is blocked
   *          and the new status is IN_PROGRESS or DONE
   * modifies: the tasks and task_status_history tables; the observers of the EventPublisher
   */
  changeStatus({ taskId, status, user }) {
    // Imperative: guard clauses in a fixed order (404, 403, 400, 409), then save
    const task = this.#findTask(taskId);
    if (!this.#canChangeStatus(task, user)) {
      throw new ForbiddenError('Only the assignee or a project manager can change the status');
    }
    if (!isTaskStatus(status)) {
      throw new ValidationError('Status must be TO_DO, IN_PROGRESS or DONE');
    }
    if (status === task.status) throw new ValidationError(`Task is already ${status}`);
    if (this.#isBlockedFrom(task, status)) throw new ConflictError('Task is blocked');

    const updated = this.taskRepository.update(task.id, { status });
    this.historyRepository.create({
      taskId: task.id,
      oldStatus: task.status,
      newStatus: status,
      changedBy: user.id,
      changedAt: new Date().toISOString(),
    });
    this.#publishStatusEvents(updated, user.id, task.status);
    return updated;
  }

  /**
   * @param {number} taskId
   * @param {{ id: number }} user
   * @returns {object} the task
   * requires: user is logged in
   * effects: returns the task; throws NotFoundError if it does not exist,
   *          ForbiddenError if user is not a member (or manager) of its project
   * modifies: nothing
   */
  getTask(taskId, user) {
    const task = this.#findTask(taskId);
    if (!this.authorizationService.isMember(user.id, task.projectId)) {
      throw new ForbiddenError('Only project members can see this task');
    }
    return task;
  }

  /**
   * @param {number} projectId
   * @param {{ id: number }} user
   * @returns {object[]} the project's tasks
   * requires: user is logged in
   * effects: returns every task of the project; throws ForbiddenError if user is not a
   *          member (or manager) of the project
   * modifies: nothing
   */
  listProjectTasks(projectId, user) {
    if (!this.authorizationService.isMember(user.id, projectId)) {
      throw new ForbiddenError('Only project members can see its tasks');
    }
    return this.taskRepository.findByProject(projectId);
  }

  /**
   * @param {number} projectId
   * @param {{ id: number }} user
   * @returns {{ id: number, name: string, role: string }[]} who a task can be assigned to
   * requires: user is logged in
   * effects: returns the project's members (managers included) with only id, name and role,
   *          so no email ever leaves; throws ForbiddenError if user is not a member
   * modifies: nothing
   */
  listAssignees(projectId, user) {
    if (!this.authorizationService.isMember(user.id, projectId)) {
      throw new ForbiddenError('Only project members can see its members');
    }
    // Declarative: keep only the fields the "New task" form needs
    return this.projectRepository
      .findMembers(projectId)
      .map(({ userId, name, role }) => ({ id: userId, name, role }));
  }

  /**
   * @param {{ id: number }} user
   * @returns {object[]} the tasks assigned to user, from every project
   * requires: user is logged in
   * effects: returns only tasks whose assignee is user, so no other check is needed
   * modifies: nothing
   */
  listMyTasks(user) {
    return this.taskRepository.findByAssignee(user.id);
  }

  /**
   * FR5 (sequence diagram): filter in the repository query, then sort here.
   * @param {{ priority?: string, status?: string, q?: string }} filter - each one optional;
   *        q (FR11 US11-2) keeps titles that contain it, ignoring case
   * @param {'asc' | 'desc'} [sortOrder='asc'] - by due date: earliest or latest first
   * @param {{ id: number }} user - the logged-in user (req.user)
   * @returns {object[]} user's own tasks that match the filter, sorted by due date;
   *          an empty array when nothing matches (US5-3)
   * requires: user is logged in
   * effects: returns only tasks assigned to user, never anyone else's; an empty or blank q
   *          means no search. Throws ValidationError if priority, status or sortOrder is given
   *          but not a valid value, or q breaks the search text rule (FR11)
   * modifies: nothing
   */
  getTasks({ priority, status, q }, sortOrder = SortOrder.ASC, user) {
    // Imperative: check each optional value with a guard clause before touching the database
    if (priority !== undefined && !isPriority(priority)) {
      throw new ValidationError('Priority must be LOW, MEDIUM or HIGH');
    }
    if (status !== undefined && !isTaskStatus(status)) {
      throw new ValidationError('Status must be TO_DO, IN_PROGRESS or DONE');
    }
    if (!isSortOrder(sortOrder)) throw new ValidationError('Sort must be asc or desc');
    const titleContains = normalizeSearchText(q) || undefined;

    // The assignee always comes from the login, so a user can only ever see their own tasks
    const tasks = this.taskRepository.findTasks({
      assigneeId: user.id,
      priority,
      status,
      titleContains,
    });
    return sortByDueDate(tasks, sortOrder);
  }

  /**
   * FR11 US11-2: one page of My tasks, for the table with pagination.
   * @param {{ priority?: string, status?: string, q?: string, sort?: 'asc' | 'desc',
   *           page?: number, pageSize?: number }} query - each one optional
   * @param {{ id: number }} user - the logged-in user (req.user)
   * @returns {{ tasks: object[], total: number, page: number, pageSize: number }} the tasks of
   *          the page (empty past the last page) and how many match in all
   * requires: user is logged in
   * effects: filters, searches and sorts exactly like getTasks, then cuts the page (page 1 and
   *          20 per page by default). Throws ValidationError for anything getTasks rejects, or
   *          if page is not a whole number ≥ 1 or pageSize is not 1..100
   * modifies: nothing
   */
  getTaskPage({ priority, status, q, sort, page, pageSize }, user) {
    const sorted = this.getTasks({ priority, status, q }, sort, user);
    const result = paginate(sorted, { page, pageSize });
    return {
      tasks: result.items,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
    };
  }

  /**
   * @param {number} taskId
   * @param {{ id: number }} user
   * @returns {object[]} the task's status changes, oldest first
   * requires: user is logged in
   * effects: returns the history; throws the same errors as getTask (404, 403)
   * modifies: nothing
   */
  getHistory(taskId, user) {
    const task = this.getTask(taskId, user);
    return this.historyRepository.findByTask(task.id);
  }

  /**
   * @param {{ taskId: number, changes: { title?: string, description?: string,
   *           priority?: string, dueDate?: string, assigneeId?: number }, user: { id: number } }} edit
   * @returns {object} the updated task
   * requires: user is logged in
   * effects: saves only the editable fields that were sent (status and project are ignored)
   *          and returns the task; publishes TASK_UPDATED and TASK_ASSIGNED when applicable.
   *          Throws, in this order: NotFoundError if the task does not exist;
   *          ForbiddenError if user is not a manager of its project; ValidationError if the
   *          new assignee is not a project member or a field is invalid (same rules as create)
   * modifies: the tasks table; the observers of the EventPublisher
   */
  updateTask({ taskId, changes = {}, user }) {
    // Imperative: guard clauses in a fixed order (404, 403, 400), then save
    const task = this.#findTask(taskId);
    if (!this.authorizationService.isManager(user.id, task.projectId)) {
      throw new ForbiddenError('Only a project manager can edit tasks');
    }
    const edits = pickEdits(changes);
    const isNewAssignee = edits.assigneeId !== undefined && edits.assigneeId !== task.assigneeId;
    if (isNewAssignee && !this.authorizationService.isMember(edits.assigneeId, task.projectId)) {
      throw new ValidationError('The assignee must be a member of the project');
    }
    checkTaskFields({ ...task, ...edits });
    if (edits.title !== undefined) edits.title = edits.title.trim();

    const updated = this.taskRepository.update(task.id, edits);
    if (Object.keys(edits).length > 0) {
      this.eventPublisher.publish(
        taskEvent(EventNames.TASK_UPDATED, {
          task: updated,
          actorId: user.id,
          previousTask: task,
          changes: edits,
        }),
      );
    }
    if (isNewAssignee) {
      this.eventPublisher.publish(
        taskEvent(EventNames.TASK_ASSIGNED, { task: updated, actorId: user.id }),
      );
    }
    return updated;
  }

  /**
   * @param {number} taskId
   * @param {{ id: number }} user
   * @returns {void}
   * requires: user is logged in
   * effects: deletes the task; the database removes its status history, comments,
   *          notifications and dependency links with it (ON DELETE CASCADE), so tasks that
   *          depended on it are no longer blocked. Throws, in this order: NotFoundError if the
   *          task does not exist; ForbiddenError if user is not a manager of its project
   * modifies: the tasks table and every table that references it
   */
  deleteTask(taskId, user) {
    const task = this.#findTask(taskId);
    if (!this.authorizationService.isManager(user.id, task.projectId)) {
      throw new ForbiddenError('Only a project manager can delete tasks');
    }
    this.taskRepository.delete(task.id);
    this.eventPublisher.publish(taskEvent(EventNames.TASK_DELETED, { task, actorId: user.id }));
  }

  #findTask(taskId) {
    const task = this.taskRepository.findById(taskId);
    if (!task) throw new NotFoundError(`Task ${taskId} not found`);
    return task;
  }

  // NFR Security: only the assignee or a manager of the task's project
  #canChangeStatus(task, user) {
    return (
      task.assigneeId === user.id || this.authorizationService.isManager(user.id, task.projectId)
    );
  }

  // Asks FR6 only when it is wired in and only for a move that starts or finishes work
  #isBlockedFrom(task, status) {
    if (!this.dependencyService) return false;
    if (!STATUSES_NEEDING_UNBLOCKED.includes(status)) return false;
    return this.dependencyService.isBlocked(task.id);
  }

  #publishStatusEvents(task, actorId, oldStatus) {
    this.eventPublisher.publish(
      taskEvent(EventNames.TASK_STATUS_CHANGED, { task, actorId, oldStatus }),
    );
    // FR2 (recurrence) listens for this one
    if (task.status === TaskStatus.DONE) {
      this.eventPublisher.publish(
        taskEvent(EventNames.TASK_COMPLETED, { task, actorId, oldStatus }),
      );
    }
  }
}

module.exports = TaskService;
