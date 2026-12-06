const NotificationCreator = require('../NotificationCreator');
const { NotificationType } = require('../../../domain/enums');

/** US12-3: someone else commented on the user's task. */
class CommentCreator extends NotificationCreator {
  type = NotificationType.COMMENTED;
  label = 'Comment on my task';
  description = 'Someone else comments on a task assigned to you';

  buildMessage({ task, actorName }) {
    return `${actorName} commented on ${task.title}.`;
  }
}

module.exports = CommentCreator;
