// FR12 US12-1: turning notification types on and off.
const NotificationPreferenceService = require('../../../src/business/services/NotificationPreferenceService');
const NotificationFactory = require('../../../src/business/notifications/NotificationFactory');
const { ValidationError } = require('../../../src/business/errors/AppError');
const { InMemoryNotificationPreferenceRepository } = require('../helpers/inMemoryRepositories');

const karim = { id: 2 };
const omar = { id: 3 };

describe('NotificationPreferenceService (US12-1)', () => {
  let service;

  beforeEach(() => {
    service = new NotificationPreferenceService({
      preferenceRepository: new InMemoryNotificationPreferenceRepository(),
      notificationFactory: new NotificationFactory(),
    });
  });

  const choices = (list) =>
    Object.fromEntries(list.map(({ type, isEnabled }) => [type, isEnabled]));

  it('US12-1 AC1 + AC3 lists the four types, all on by default, with text for the page', () => {
    const list = service.list(karim);

    expect(choices(list)).toEqual({
      ASSIGNED: true,
      DUE_SOON: true,
      OVERDUE: true,
      COMMENTED: true,
    });
    expect(list[0]).toEqual({
      type: 'ASSIGNED',
      label: 'Assigned',
      description: 'A task is assigned to you',
      isEnabled: true,
    });
  });

  it('US12-1 saves only the types that were sent, only for this user', () => {
    service.update({ changes: { COMMENTED: false }, user: karim });
    const list = service.update({ changes: { DUE_SOON: false }, user: karim });

    expect(choices(list)).toEqual({
      ASSIGNED: true,
      DUE_SOON: false,
      OVERDUE: true,
      COMMENTED: false,
    });
    expect(service.isEnabled(karim.id, 'COMMENTED')).toBe(false);
    expect(service.isEnabled(omar.id, 'COMMENTED')).toBe(true);
  });

  it('US12-1 a type can be turned back on', () => {
    service.update({ changes: { OVERDUE: false }, user: karim });
    service.update({ changes: { OVERDUE: true }, user: karim });

    expect(service.isEnabled(karim.id, 'OVERDUE')).toBe(true);
  });

  // Equivalence partitioning: the invalid classes of the request body
  it.each([
    ['no body', undefined, 'Send at least one notification type'],
    ['null', null, 'Send at least one notification type'],
    ['a list', [true], 'Send at least one notification type'],
    ['text', 'COMMENTED', 'Send at least one notification type'],
    ['an empty object', {}, 'Send at least one notification type'],
    ['an unknown type', { LIKED: true }, 'Unknown notification type: LIKED'],
    ['an inherited name', { toString: true }, 'Unknown notification type: toString'],
    ['text instead of true/false', { COMMENTED: 'no' }, 'COMMENTED must be true or false'],
    ['a number instead of true/false', { COMMENTED: 0 }, 'COMMENTED must be true or false'],
  ])('US12-1 rejects %s and saves nothing', (_name, changes, message) => {
    const update = () => service.update({ changes, user: karim });

    expect(update).toThrow(ValidationError);
    expect(update).toThrow(message);
    expect(service.list(karim).every(({ isEnabled }) => isEnabled)).toBe(true);
  });

  it('US12-1 one invalid type in the request means nothing is saved', () => {
    expect(() =>
      service.update({ changes: { COMMENTED: false, LIKED: true }, user: karim }),
    ).toThrow(ValidationError);
    expect(service.isEnabled(karim.id, 'COMMENTED')).toBe(true);
  });
});
