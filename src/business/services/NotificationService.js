const TaskObserver = require('../events/TaskObserver');
const EventNames = require('../events/eventNames');
const { TaskStatus, Role, NotificationType } = require('../../domain/enums');
const { ForbiddenError, NotFoundError, ValidationError } = require('../errors/AppError');

// FR12 US12-2: the most notifications one request may ask for with ?limit=
const MAX_LIMIT = 50;

/**
 * FR3 + FR12: decides WHO is notified and WHEN. The text of each notification comes from the
 * NotificationFactory, and muted types come from the NotificationPreferenceService.
 */
class NotificationService extends TaskObserver {
  /**
   * @param {object} deps
   * @param {object} deps.notificationRepository
   * @param {object} deps.taskRepository
   * @param {object} deps.projectRepository
   * @param {import('./NotificationPreferenceService')} deps.preferenceService
   * @param {import('../notifications/NotificationFactory')} deps.notificationFactory
   */
  constructor({
    notificationRepository,
    taskRepository,
    projectRepository,
    preferenceService,
    notificationFactory,
  }) {
    super();
    this.notificationRepository = notificationRepository;
    this.taskRepository = taskRepository;
    this.projectRepository = projectRepository;
    this.preferenceService = preferenceService;
    this.notificationFactory = notificationFactory;
  }

  /**
   * requires: event follows the shared task-event contract
   * effects: immediately notifies the assignee when a task is assigned (US3-1) or when someone
   *          else comments on it (US12-3); ignores every other event
   * modifies: notifications
   */
  onTaskEvent(event) {
    if (event.type === EventNames.TASK_ASSIGNED) this.#sendAssigned(event);
    if (event.type === EventNames.COMMENT_ADDED) this.#sendCommented(event);
  }

  /**
   * requires: now is a Date; due dates are UTC calendar dates
   * effects: sends one reminder for each open task due today or tomorrow, and one
   *          overdue alert to its assignee and project managers for earlier dates
   * modifies: notifications
   */
  sendReminders(now) {
    const today = now.toISOString().split('T')[0];
    const tomorrow = new Date(now);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const dueTasks = this.taskRepository.findOpenDueBefore(tomorrow);
    // Imperative: decide which alert each open task needs, then deliver it once.
    for (const task of dueTasks) {
      if (task.status === TaskStatus.DONE) continue;
      if (task.dueDate < today) {
        this.#sendOverdue(task, now.toISOString());
      } else {
        this.#sendDueSoon(task, now.toISOString());
      }
    }
  }

  /**
   * @param {{ id: number }} user
   * @param {{ limit?: number }} [options] - only the latest ones; all when missing
   * @returns {object[]} this user's notifications, newest first
   * requires: user is logged in
   * effects: throws ValidationError if limit is given but is not a whole number from 1 to 50
   * modifies: nothing
   */
  listMine(user, { limit } = {}) {
    const isValid = Number.isInteger(limit) && limit >= 1 && limit <= MAX_LIMIT;
    if (limit !== undefined && !isValid) {
      throw new ValidationError(`Limit must be a whole number from 1 to ${MAX_LIMIT}`);
    }
    return this.notificationRepository.findByUser(user.id, { limit });
  }

  /**
   * requires: user is logged in
   * effects: marks a notification as read; rejects another user's notification
   * modifies: the owned notification's is_read flag
   */
  markRead({ id, user }) {
    const notification = this.notificationRepository.findById(id);
    if (!notification) throw new NotFoundError(`Notification ${id} not found`);
    if (notification.userId !== user.id) {
      throw new ForbiddenError('Only the owner can mark a notification as read');
    }
    return this.notificationRepository.markRead(id);
  }

  /**
   * FR12 US12-2 AC1
   * @param {{ id: number }} user
   * @returns {number} how many notifications were unread
   * requires: user is logged in
   * effects: marks all of this user's notifications as read
   * modifies: this user's notifications
   */
  markAllRead(user) {
    return this.notificationRepository.markAllRead(user.id);
  }

  /**
   * requires: user is logged in
   * effects: returns the number of unread notifications for this user
   * modifies: nothing
   */
  unreadCount(user) {
    // Declarative: count only unread notifications belonging to this user.
    return this.notificationRepository.findByUser(user.id).filter(({ isRead }) => !isRead).length;
  }

  #sendAssigned({ task, occurredAt }) {
    if (!task.assigneeId) return;
    this.#notify(NotificationType.ASSIGNED, {
      userId: task.assigneeId,
      task,
      project: this.projectRepository.findById(task.projectId),
      createdAt: occurredAt,
    });
  }

  #sendCommented({ task, comment, actorId, occurredAt }) {
    const userId = task.assigneeId;
    // Imperative: stop at the first reason not to notify
    if (!userId) return;
    if (userId === actorId) return; // AC1: not for my own comments
    // A removed member keeps their Done tasks but can no longer open them
    if (!this.projectRepository.findMemberRole({ projectId: task.projectId, userId })) return;
    this.#notify(NotificationType.COMMENTED, {
      userId,
      task,
      actorName: comment.name,
      createdAt: occurredAt,
    });
  }

  #sendDueSoon(task, createdAt) {
    if (!task.assigneeId) return;
    this.#notify(NotificationType.DUE_SOON, { userId: task.assigneeId, task, createdAt });
  }

  #sendOverdue(task, createdAt) {
    // Declarative: the project's members, kept if they are managers, reduced to their ids
    const managers = this.projectRepository
      .findMembers(task.projectId)
      .filter(({ role }) => role === Role.MANAGER)
      .map(({ userId }) => userId);
    const recipients = new Set([task.assigneeId, ...managers]);
    recipients.delete(null);
    // A Set holds each recipient once, even if a manager is also the assignee
    for (const userId of recipients) {
      this.#notify(NotificationType.OVERDUE, { userId, task, createdAt });
    }
  }

  // The one place that creates notifications: skips muted types (US12-1 AC2) and a reminder
  // the user already has for this task (US3-2, US3-3)
  #notify(type, data) {
    const { userId, task } = data;
    if (!this.preferenceService.isEnabled(userId, type)) return;
    if (
      this.notificationFactory.isOncePerTask(type) &&
      this.notificationRepository.exists({ userId, taskId: task.id, type })
    ) {
      return;
    }
    this.notificationRepository.create(this.notificationFactory.create(type, data));
  }
}

module.exports = NotificationService;
