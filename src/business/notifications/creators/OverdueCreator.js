const NotificationCreator = require('../NotificationCreator');
const { NotificationType } = require('../../../domain/enums');

/** US3-3: a task is past its due date (one alert per person and task). */
class OverdueCreator extends NotificationCreator {
  type = NotificationType.OVERDUE;
  label = 'Overdue';
  description = 'Your task, or a task in a project you manage, is past its due date';
  isOncePerTask = true;

  buildMessage({ task }) {
    return `Overdue: ${task.title} was due ${task.dueDate}.`;
  }
}

module.exports = OverdueCreator;
