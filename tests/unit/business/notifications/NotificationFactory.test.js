// FR12 (Factory Method): each notification type has one creator that writes its message.
const NotificationFactory = require('../../../../src/business/notifications/NotificationFactory');
const NotificationCreator = require('../../../../src/business/notifications/NotificationCreator');
const { NotificationType } = require('../../../../src/domain/enums');

const CREATED_AT = '2026-12-01T10:00:00.000Z';
const data = {
  userId: 2,
  task: { id: 7, title: 'Design the home page', dueDate: '2026-12-03', priority: 'HIGH' },
  project: { name: 'Website' },
  actorName: 'Mona',
  createdAt: CREATED_AT,
};

describe('NotificationFactory', () => {
  const factory = new NotificationFactory();

  it.each([
    [
      'US3-1 ASSIGNED',
      'ASSIGNED',
      'Assigned: Design the home page in Website; due 2026-12-03; priority HIGH.',
    ],
    ['US3-2 DUE_SOON', 'DUE_SOON', 'Due soon: Design the home page is due 2026-12-03.'],
    ['US3-3 OVERDUE', 'OVERDUE', 'Overdue: Design the home page was due 2026-12-03.'],
    ['US12-3 AC3 COMMENTED', 'COMMENTED', 'Mona commented on Design the home page.'],
  ])('%s: builds the whole notification, message included', (_name, type, message) => {
    expect(factory.create(type, data)).toEqual({
      userId: 2,
      taskId: 7,
      type,
      message,
      createdAt: CREATED_AT,
    });
  });

  // Reminders run on every scheduler check, so they are sent once per task. An assignment or
  // a comment is a new event each time, so each one is sent.
  it.each([
    ['US3-2', 'DUE_SOON', true],
    ['US3-3', 'OVERDUE', true],
    ['US3-1', 'ASSIGNED', false],
    ['US12-3', 'COMMENTED', false],
  ])('%s %s is sent once per task: %s', (_story, type, expected) => {
    expect(factory.isOncePerTask(type)).toBe(expected);
  });

  it('NFR12 every NotificationType has a creator with a label and a description', () => {
    const described = factory.describeTypes();

    expect(described.map(({ type }) => type)).toEqual(Object.values(NotificationType));
    for (const { label, description } of described) {
      expect(label).toEqual(expect.any(String));
      expect(description).toEqual(expect.any(String));
    }
  });

  it('NFR12 a new type is one new creator class; the factory works with it unchanged', () => {
    class MentionedCreator extends NotificationCreator {
      type = 'MENTIONED';
      label = 'Mentions';
      description = 'Someone mentions you';

      buildMessage({ actorName, task }) {
        return `${actorName} mentioned you on ${task.title}.`;
      }
    }
    const extended = new NotificationFactory([new MentionedCreator()]);

    expect(extended.create('MENTIONED', data).message).toBe(
      'Mona mentioned you on Design the home page.',
    );
  });

  it('NFR12 a type without a creator fails loudly instead of sending an empty message', () => {
    expect(() => factory.create('UNKNOWN', data)).toThrow('No notification creator for UNKNOWN');
  });

  it('NFR12 a creator that forgets buildMessage fails loudly', () => {
    class EmptyCreator extends NotificationCreator {}

    expect(() => new EmptyCreator().create(data)).toThrow(
      'EmptyCreator.buildMessage() is not implemented',
    );
  });
});
