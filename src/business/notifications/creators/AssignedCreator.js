const NotificationCreator = require('../NotificationCreator');
const { NotificationType } = require('../../../domain/enums');

/** US3-1: a task was assigned to the user. */
class AssignedCreator extends NotificationCreator {
  type = NotificationType.ASSIGNED;
  label = 'Assigned';
  description = 'A task is assigned to you';

  buildMessage({ task, project }) {
    return `Assigned: ${task.title} in ${project.name}; due ${task.dueDate}; priority ${task.priority}.`;
  }
}

module.exports = AssignedCreator;
