const AssignedCreator = require('./creators/AssignedCreator');
const DueSoonCreator = require('./creators/DueSoonCreator');
const OverdueCreator = require('./creators/OverdueCreator');
const CommentCreator = require('./creators/CommentCreator');

// NFR12: a new notification type is one creator class, listed here
const CREATORS = Object.freeze([
  new AssignedCreator(),
  new DueSoonCreator(),
  new OverdueCreator(),
  new CommentCreator(),
]);

/** FR12: picks the creator for a notification type, so no service builds message text. */
class NotificationFactory {
  /** @param {import('./NotificationCreator')[]} [creators] */
  constructor(creators = CREATORS) {
    // Declarative: a lookup table (type -> creator) instead of a switch
    this.creators = new Map(creators.map((creator) => [creator.type, creator]));
  }

  /**
   * @param {string} type - a NotificationType
   * @param {object} data - see NotificationCreator.create
   * @returns {object} a notification that is ready to save
   * effects: lets the type's creator build it; throws Error if the type has no creator
   * modifies: nothing
   */
  create(type, data) {
    return this.#creatorFor(type).create(data);
  }

  /**
   * @param {string} type
   * @returns {boolean} true if a user gets this type at most once per task
   * effects: throws Error if the type has no creator
   * modifies: nothing
   */
  isOncePerTask(type) {
    return this.#creatorFor(type).isOncePerTask;
  }

  /**
   * @returns {{ type: string, label: string, description: string }[]} every type, for Settings
   * modifies: nothing
   */
  describeTypes() {
    return [...this.creators.values()].map(({ type, label, description }) => ({
      type,
      label,
      description,
    }));
  }

  #creatorFor(type) {
    const creator = this.creators.get(type);
    if (!creator) throw new Error(`No notification creator for ${type}`);
    return creator;
  }
}

module.exports = NotificationFactory;
