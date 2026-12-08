const NotificationCreator = require('../NotificationCreator');
const { NotificationType } = require('../../../domain/enums');

/** US3-2: the user's task is due today or tomorrow (one reminder per task). */
class DueSoonCreator extends NotificationCreator {
  type = NotificationType.DUE_SOON;
  label = 'Due soon';
  description = 'Your task is due today or tomorrow';
  isOncePerTask = true;

  buildMessage({ task }) {
    return `Due soon: ${task.title} is due ${task.dueDate}.`;
  }
}

module.exports = DueSoonCreator;
