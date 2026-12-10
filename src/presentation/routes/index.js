// Maps URLs to controller methods. Every feature adds its routes here.
const express = require('express');
const { NotFoundError } = require('../../business/errors/AppError');

/**
 * @param {{ controllers: object, authenticate: Function }} deps - built in src/container.js
 * @returns {express.Router}
 */
function createRoutes({ controllers, authenticate }) {
  const router = express.Router();

  // 1. Public: no login needed
  router.get('/health', controllers.health.getStatus);
  router.post('/auth/login', controllers.auth.login);
  router.post('/auth/register', controllers.auth.register); // FR13 US13-2 sign up

  // 2. Everything below needs a logged-in user (req.user)
  router.use(authenticate);

  // 3. Protected. Later features add their routes in this part, one block per feature.
  router.post('/auth/logout', controllers.auth.logout);
  router.get('/auth/me', controllers.auth.me);

  // Projects and project membership (Fady, turn 4)
  router.post('/projects', controllers.project.create);
  router.get('/projects', controllers.project.listMine);
  router.get('/projects/:id', controllers.project.getById);
  router.post('/projects/:id/members', controllers.project.addMember);
  // FR10 (Fady): project management, overview and comment editing
  router.patch('/projects/:id', controllers.project.update); // US10-1
  router.delete('/projects/:id/members/:userId', controllers.project.removeMember); // US10-1
  router.get('/projects/:id/overview', controllers.project.getOverview); // US10-2
  router.patch('/comments/:id', controllers.comment.edit); // US10-3
  router.delete('/comments/:id', controllers.comment.remove); // US10-3

  // FR2: recurring tasks
  router.get('/tasks/:id/recurrence', controllers.recurrence.get);
  router.put('/tasks/:id/recurrence', controllers.recurrence.set);
  router.delete('/tasks/:id/recurrence', controllers.recurrence.turnOff);

  // FR6: task dependencies
  router.post('/tasks/:id/dependencies', controllers.dependency.create);
  router.get('/tasks/:id/dependencies/candidates', controllers.dependency.listCandidates);
  router.get('/tasks/:id/dependencies', controllers.dependency.list);
  router.delete('/tasks/:id/dependencies/:dependsOnId', controllers.dependency.remove);

  // FR1: task assignment and status (/tasks/mine must come before /tasks/:id)
  router.post('/projects/:projectId/tasks', controllers.task.create);
  router.get('/projects/:projectId/tasks', controllers.task.listByProject);
  router.get('/projects/:projectId/members', controllers.task.listAssignees);
  router.get('/tasks/mine', controllers.task.listMine);
  router.get('/tasks/:id', controllers.task.getById);
  router.patch('/tasks/:id', controllers.task.update); // FR8 US8-2
  router.delete('/tasks/:id', controllers.task.remove); // FR8 US8-3
  router.patch('/tasks/:id/status', controllers.task.changeStatus);
  router.get('/tasks/:id/history', controllers.task.getHistory);

  // FR5: filter & sort my tasks (?priority=&status=&sort=asc|desc)
  router.get('/tasks', controllers.task.filterTasks);

  // FR4: task comments (Fady, turn 4)
  router.post('/tasks/:id/comments', controllers.comment.add);
  router.get('/tasks/:id/comments', controllers.comment.list);

  // FR3: in-app notifications
  router.get('/notifications', controllers.notification.listMine);
  router.get('/notifications/unread-count', controllers.notification.unreadCount);
  router.patch('/notifications/:id/read', controllers.notification.markRead);
  // FR12 (Tony): notification centre and preferences
  router.patch('/notifications/read-all', controllers.notification.markAllRead); // US12-2
  router.get('/me/notification-preferences', controllers.notificationPreference.list); // US12-1
  router.put('/me/notification-preferences', controllers.notificationPreference.update); // US12-1

  // FR7: reports (managers only) and the personal dashboard
  router.get('/projects/:id/report', controllers.report.getReport);
  router.get('/projects/:id/report.csv', controllers.report.exportCsv);
  router.get('/dashboard', controllers.report.getDashboard);

  // FR9: project and task activity (members only)
  router.get('/projects/:id/activity', controllers.activity.listProject);
  router.get('/tasks/:id/activity', controllers.activity.listTask);

  // FR11 (Mostafa): command palette search over my tasks and projects
  router.get('/search', controllers.search.search); // US11-1

  // 4. Anything else under /api: a JSON 404 through errorHandler (must stay last)
  router.use((req) => {
    throw new NotFoundError(`No such API route: ${req.method} ${req.originalUrl}`);
  });

  return router;
}

module.exports = { createRoutes };
