const { ValidationError } = require('../errors/AppError');

const isPlainObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** FR12 US12-1: each user turns each notification type on or off. Every type starts on. */
class NotificationPreferenceService {
  /**
   * @param {object} deps
   * @param {object} deps.preferenceRepository - NotificationPreferenceRepository
   * @param {import('../notifications/NotificationFactory')} deps.notificationFactory
   */
  constructor({ preferenceRepository, notificationFactory }) {
    this.preferenceRepository = preferenceRepository;
    this.notificationFactory = notificationFactory;
  }

  /**
   * @param {{ id: number }} user
   * @returns {{ type: string, label: string, description: string, isEnabled: boolean }[]}
   * requires: user is logged in
   * effects: returns every notification type with the user's choice
   * modifies: nothing
   */
  list(user) {
    const muted = this.#mutedTypes(user.id);
    // Declarative: every known type, marked on unless the user muted it
    return this.notificationFactory
      .describeTypes()
      .map((described) => ({ ...described, isEnabled: !muted.has(described.type) }));
  }

  /**
   * @param {{ changes: Record<string, boolean>, user: { id: number } }} input - for example
   *        { COMMENTED: false }; types that are left out keep their value
   * @returns {object[]} the same list as list(user), after the change
   * requires: user is logged in
   * effects: saves the choices; throws ValidationError, and saves nothing, if changes is not an
   *          object with at least one type, a type is unknown or a value is not true or false
   * modifies: notification_preferences
   */
  update({ changes, user }) {
    // Imperative: check everything first, so an invalid request saves nothing
    if (!isPlainObject(changes) || Object.keys(changes).length === 0) {
      throw new ValidationError('Send at least one notification type');
    }
    const knownTypes = this.notificationFactory.describeTypes().map(({ type }) => type);
    const choices = Object.entries(changes).map(([type, isEnabled]) => ({ type, isEnabled }));
    for (const { type, isEnabled } of choices) {
      if (!knownTypes.includes(type)) {
        throw new ValidationError(`Unknown notification type: ${type}`);
      }
      if (typeof isEnabled !== 'boolean') {
        throw new ValidationError(`${type} must be true or false`);
      }
    }

    this.preferenceRepository.saveAll(user.id, choices);
    return this.list(user);
  }

  /**
   * @param {number} userId
   * @param {string} type - a NotificationType
   * @returns {boolean} false only if the user turned this type off
   * modifies: nothing
   */
  isEnabled(userId, type) {
    return !this.#mutedTypes(userId).has(type);
  }

  #mutedTypes(userId) {
    const choices = this.preferenceRepository.findByUser(userId);
    return new Set(choices.filter(({ isEnabled }) => !isEnabled).map(({ type }) => type));
  }
}

module.exports = NotificationPreferenceService;
