// FR12: when a notification is created, the latest ones, and "Mark all as read".
// In-memory repositories, so no SQLite is needed.
const NotificationService = require('../../../src/business/services/NotificationService');
const NotificationPreferenceService = require('../../../src/business/services/NotificationPreferenceService');
const NotificationFactory = require('../../../src/business/notifications/NotificationFactory');
const EventNames = require('../../../src/business/events/eventNames');
const { ValidationError } = require('../../../src/business/errors/AppError');
const { Role } = require('../../../src/domain/enums');
const {
  InMemoryNotificationPreferenceRepository,
  InMemoryNotificationRepository,
  InMemoryProjectRepository,
} = require('../helpers/inMemoryRepositories');

const mona = { id: 1, name: 'Mona' }; // manager
const karim = { id: 2, name: 'Karim' }; // the assignee
const removed = { id: 6, name: 'Ex' }; // was removed from the project
const NOW = new Date('2026-12-06T10:00:00.000Z');

describe('NotificationService FR12', () => {
  let preferences;
  let service;
  let dueTasks;
  const task = {
    id: 7,
    projectId: 1,
    assigneeId: karim.id,
    title: 'Design the home page',
    status: 'TO_DO',
    priority: 'HIGH',
    dueDate: '2026-12-06',
  };

  beforeEach(() => {
    const projectRepository = new InMemoryProjectRepository([{ name: 'Website' }]);
    projectRepository.addMember({ projectId: 1, userId: mona.id, role: Role.MANAGER });
    projectRepository.addMember({ projectId: 1, userId: karim.id, role: Role.MEMBER });
    const notificationFactory = new NotificationFactory();
    preferences = new NotificationPreferenceService({
      preferenceRepository: new InMemoryNotificationPreferenceRepository(),
      notificationFactory,
    });
    dueTasks = [];
    service = new NotificationService({
      notificationRepository: new InMemoryNotificationRepository(),
      taskRepository: { findOpenDueBefore: () => dueTasks },
      projectRepository,
      preferenceService: preferences,
      notificationFactory,
    });
  });

  const assign = (fields = {}) =>
    service.onTaskEvent({
      type: EventNames.TASK_ASSIGNED,
      task: { ...task, ...fields },
      actorId: mona.id,
      occurredAt: NOW.toISOString(),
    });

  const comment = (author, fields = {}) =>
    service.onTaskEvent({
      type: EventNames.COMMENT_ADDED,
      task: { ...task, ...fields },
      comment: { name: author.name },
      actorId: author.id,
      occurredAt: NOW.toISOString(),
    });

  // Decision table: "is a notification created?" for a new comment.
  // Conditions: the task has an assignee · the assignee is still a project member ·
  // the author is someone else · the assignee has the Comment type on.
  it.each`
    assignee      | author   | isOn     | created
    ${karim.id}   | ${mona}  | ${true}  | ${1}
    ${karim.id}   | ${mona}  | ${false} | ${0}
    ${karim.id}   | ${karim} | ${true}  | ${0}
    ${karim.id}   | ${karim} | ${false} | ${0}
    ${null}       | ${mona}  | ${true}  | ${0}
    ${removed.id} | ${mona}  | ${true}  | ${0}
  `(
    'US12-3 assignee $assignee, comment by $author.name, type on: $isOn → $created created',
    ({ assignee, author, isOn, created }) => {
      preferences.update({ changes: { COMMENTED: isOn }, user: karim });

      comment(author, { assigneeId: assignee });

      expect(service.listMine({ id: assignee ?? karim.id })).toHaveLength(created);
    },
  );

  it('US12-3 AC3 the message names the commenter and the task', () => {
    comment(mona);

    expect(service.listMine(karim)[0]).toMatchObject({
      type: 'COMMENTED',
      taskId: task.id,
      message: 'Mona commented on Design the home page.',
    });
  });

  it('US12-3 every comment notifies, not only the first one on a task', () => {
    comment(mona);
    comment(mona);

    expect(service.listMine(karim)).toHaveLength(2);
  });

  it('US3-1 being assigned the same task again notifies again', () => {
    assign();
    assign({ assigneeId: mona.id });
    assign();

    expect(service.listMine(karim)).toHaveLength(2);
    expect(service.listMine(mona)).toHaveLength(1);
  });

  // Decision table: each type × muted or not (US12-1 AC2)
  it.each`
    type          | isOn     | dueDate         | created
    ${'ASSIGNED'} | ${true}  | ${'2026-12-20'} | ${1}
    ${'ASSIGNED'} | ${false} | ${'2026-12-20'} | ${0}
    ${'DUE_SOON'} | ${true}  | ${'2026-12-06'} | ${1}
    ${'DUE_SOON'} | ${false} | ${'2026-12-06'} | ${0}
  `('US12-1 AC2 $type on: $isOn → $created created', ({ type, isOn, dueDate, created }) => {
    preferences.update({ changes: { [type]: isOn }, user: karim });

    if (type === 'ASSIGNED') assign({ dueDate });
    else {
      dueTasks = [{ ...task, dueDate }];
      service.sendReminders(NOW);
    }

    expect(service.listMine(karim)).toHaveLength(created);
  });

  it('US12-1 AC2 a manager who muted Overdue gets nothing; the assignee still does', () => {
    preferences.update({ changes: { OVERDUE: false }, user: mona });
    dueTasks = [{ ...task, dueDate: '2026-12-01' }];

    service.sendReminders(NOW);

    expect(service.listMine(mona)).toEqual([]);
    expect(service.listMine(karim)).toHaveLength(1);
  });

  it('US3-2 a reminder is still sent only once per task', () => {
    dueTasks = [task];

    service.sendReminders(NOW);
    service.sendReminders(NOW);

    expect(service.listMine(karim)).toHaveLength(1);
  });

  // Equivalence partitioning + boundary values on limit.
  // missing (→ all) · 1..50 (valid) · below 1 · above 50 · not whole · not a number
  describe('limit', () => {
    const TOTAL = 51;

    beforeEach(() => {
      for (let count = 0; count < TOTAL; count += 1) comment(mona);
    });

    it.each([
      ['missing → all', undefined, TOTAL],
      ['1 (lowest valid)', 1, 1],
      ['5 (the bell)', 5, 5],
      ['50 (highest valid)', 50, 50],
    ])('US12-2 limit %s', (_name, limit, expected) => {
      expect(service.listMine(karim, { limit })).toHaveLength(expected);
    });

    it.each([
      ['0 (just below)', 0],
      ['51 (just above)', 51],
      ['-1', -1],
      ['2.5', 2.5],
      ['NaN (text)', NaN],
    ])('US12-2 limit %s → ValidationError', (_name, limit) => {
      expect(() => service.listMine(karim, { limit })).toThrow(ValidationError);
      expect(() => service.listMine(karim, { limit })).toThrow(
        'Limit must be a whole number from 1 to 50',
      );
    });
  });

  it('US12-2 AC1 markAllRead clears my unread count and nobody else’s', () => {
    comment(mona);
    comment(mona);
    assign({ assigneeId: mona.id });

    expect(service.markAllRead(karim)).toBe(2);
    expect(service.unreadCount(karim)).toBe(0);
    expect(service.unreadCount(mona)).toBe(1);
  });
});
