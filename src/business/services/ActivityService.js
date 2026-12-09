const TaskObserver = require('../events/TaskObserver');
const EventNames = require('../events/eventNames');
const { Priority, TaskStatus } = require('../../domain/enums');
const { ForbiddenError, NotFoundError, ValidationError } = require('../errors/AppError');

const PAGE_SIZE = 20;
const STATUS_LABELS = Object.freeze({
  [TaskStatus.TO_DO]: 'To do',
  [TaskStatus.IN_PROGRESS]: 'In progress',
  [TaskStatus.DONE]: 'Done',
});
const PRIORITY_LABELS = Object.freeze({
  [Priority.LOW]: 'Low',
  [Priority.MEDIUM]: 'Medium',
  [Priority.HIGH]: 'High',
});
const FIELD_SUMMARY = Object.freeze({
  priority: (title, from, to) =>
    `Changed the priority of “${title}” from ${PRIORITY_LABELS[from]} to ${PRIORITY_LABELS[to]}`,
  dueDate: (title, from, to) => `Moved the due date of “${title}” from ${from} to ${to}`,
});

// Declarative: name the field only when exactly one field really changed; otherwise stay general
function describeFieldChange({ task, changes, previousTask }) {
  const changed = Object.keys(changes).filter((field) => changes[field] !== previousTask[field]);
  const summarize = changed.length === 1 ? FIELD_SUMMARY[changed[0]] : undefined;
  if (!summarize) return `Updated “${task.title}”`;
  return summarize(task.title, previousTask[changed[0]], changes[changed[0]]);
}

const EVENT_SUMMARY = Object.freeze({
  [EventNames.TASK_CREATED]: ({ task }) => `Created task “${task.title}”`,
  [EventNames.TASK_STATUS_CHANGED]: ({ task, oldStatus }) =>
    `Moved “${task.title}” from ${STATUS_LABELS[oldStatus]} to ${STATUS_LABELS[task.status]}`,
  [EventNames.TASK_UPDATED]: ({ task, changes, previousTask, userRepository }) => {
    if (changes.assigneeId === undefined || changes.assigneeId === previousTask.assigneeId) {
      return describeFieldChange({ task, changes, previousTask });
    }
    const previousAssignee = userRepository.findById(previousTask.assigneeId)?.name ?? 'Unassigned';
    const assignee = userRepository.findById(task.assigneeId)?.name ?? 'Unassigned';
    return `Reassigned “${task.title}” from ${previousAssignee} to ${assignee}`;
  },
  [EventNames.TASK_DELETED]: ({ task }) => `Deleted task “${task.title}”`,
  [EventNames.DEPENDENCY_ADDED]: ({ task, dependency }) =>
    `Added “${dependency.title}” as a prerequisite for “${task.title}”`,
  [EventNames.DEPENDENCY_REMOVED]: ({ task, dependency }) =>
    `Removed “${dependency.title}” as a prerequisite for “${task.title}”`,
});

function positivePage(value) {
  const page = Number(value ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || (page - 1) * PAGE_SIZE > Number.MAX_SAFE_INTEGER) {
    throw new ValidationError('Page must be a positive integer');
  }
  return page;
}

/**
 * FR9 activity observer and read service. Event writes are dispatched through EventPublisher,
 * which isolates write failures from the task or dependency action that emitted the event.
 */
class ActivityService extends TaskObserver {
  constructor({
    activityRepository,
    taskRepository,
    projectRepository,
    userRepository,
    authorizationService,
  }) {
    super();
    this.activityRepository = activityRepository;
    this.taskRepository = taskRepository;
    this.projectRepository = projectRepository;
    this.userRepository = userRepository;
    this.authorizationService = authorizationService;
  }

  /**
   * @param {object} event
   * effects: persists supported task/dependency activity; EventPublisher logs failures without
   *          interrupting the originating action
   * modifies: task_activities
   */
  onTaskEvent(event) {
    const summarize = EVENT_SUMMARY[event.type];
    if (!summarize) return;

    const actor = this.userRepository.findById(event.actorId);
    this.activityRepository.create({
      projectId: event.task.projectId,
      taskId: event.type === EventNames.TASK_DELETED ? null : event.task.id,
      actorId: actor?.id ?? null,
      actorName: actor?.name ?? 'Former member',
      summary: summarize({ ...event, userRepository: this.userRepository }),
      occurredAt: event.occurredAt,
    });
  }

  /**
   * @param {{ projectId: number, page?: string | number, user: { id: number } }} query
   * @returns {{ items: object[], page: number, pageSize: number, hasPrevious: boolean, hasNext: boolean }}
   * requires: user belongs to the project
   * effects: returns up to 20 newest activity entries
   * modifies: nothing
   */
  listProjectActivity({ projectId, page: requestedPage, user }) {
    if (!this.projectRepository.findById(projectId)) {
      throw new ForbiddenError('Only project members can see project activity');
    }
    if (!this.authorizationService.isMember(user.id, projectId)) {
      throw new ForbiddenError('Only project members can see project activity');
    }
    return this.#page(
      this.activityRepository.findByProject.bind(this.activityRepository),
      { projectId },
      requestedPage,
    );
  }

  /**
   * @param {{ taskId: number, page?: string | number, user: { id: number } }} query
   * @returns {{ items: object[], page: number, pageSize: number, hasPrevious: boolean, hasNext: boolean }}
   * requires: user belongs to the task's project
   * effects: returns up to 20 newest activity entries for the task
   * modifies: nothing
   */
  listTaskActivity({ taskId, page: requestedPage, user }) {
    const task = this.taskRepository.findById(taskId);
    if (!task) throw new NotFoundError(`Task ${taskId} not found`);
    if (!this.authorizationService.isMember(user.id, task.projectId)) {
      throw new ForbiddenError('Only project members can see task activity');
    }
    return this.#page(
      this.activityRepository.findByTask.bind(this.activityRepository),
      { taskId },
      requestedPage,
    );
  }

  #page(find, filter, requestedPage) {
    const page = positivePage(requestedPage);
    const rows = find({
      ...filter,
      limit: PAGE_SIZE + 1,
      offset: (page - 1) * PAGE_SIZE,
    });
    return {
      items: rows.slice(0, PAGE_SIZE),
      page,
      pageSize: PAGE_SIZE,
      hasPrevious: page > 1,
      hasNext: rows.length > PAGE_SIZE,
    };
  }
}

module.exports = ActivityService;
