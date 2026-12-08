/**
 * NotificationCreator: the Creator in the Factory Method pattern (FR12).
 * create() is the same for every type; the one step that differs, buildMessage(), is the
 * factory method each subclass implements. Subclasses also set type, label and description
 * (the last two are shown on the Settings page).
 */
class NotificationCreator {
  /** true = at most one per user and task (reminders); false = one for every event */
  isOncePerTask = false;

  /**
   * @param {{ userId: number, task: object, project?: object, actorName?: string,
   *           createdAt: string }} data
   * @returns {{ userId: number, taskId: number, type: string, message: string,
   *             createdAt: string }} a notification that is ready to save
   * effects: builds the notification with the subclass's message
   * modifies: nothing
   */
  create(data) {
    return {
      userId: data.userId,
      taskId: data.task.id,
      type: this.type,
      message: this.buildMessage(data),
      createdAt: data.createdAt,
    };
  }

  /**
   * @param {object} _data - the same data create() received
   * @returns {string} the text the user reads
   */
  buildMessage(_data) {
    throw new Error(`${this.constructor.name}.buildMessage() is not implemented`);
  }
}

module.exports = NotificationCreator;
