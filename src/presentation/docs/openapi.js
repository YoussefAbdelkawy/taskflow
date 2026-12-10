/**
 * OpenAPI 3 description of every /api route, shown by Swagger UI at /api-docs.
 * tests/integration/apiDocs.test.js fails if a route in routes/index.js is missing here,
 * so add the route's entry in the same pull request that adds the route.
 */
const { TaskStatus, Priority, Role, Frequency, NotificationType } = require('../../domain/enums');

// Small builders so each endpoint below reads as one short block
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ content: { 'application/json': { schema } } });
const reply = (description, schema) =>
  schema ? { description, ...json(schema) } : { description };
const error = (description) => reply(description, ref('Error'));
const body = (schema, example) => ({
  required: true,
  content: { 'application/json': { schema, example } },
});
const idParam = (name, description) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'integer', example: 1 },
});
const queryEnum = (name, values, description) => ({
  name,
  in: 'query',
  required: false,
  description,
  schema: { type: 'string', enum: values },
});

const taskId = idParam('id', 'Task id');
const projectId = idParam('projectId', 'Project id');
const notLoggedIn = error('Missing or invalid token');
const notAllowed = error('Logged in, but not allowed (not a member / not the manager)');
const notFound = error('No such resource');
// Checked before existence on purpose, so outsiders cannot learn which project ids exist
const notMemberOrNoProject = error('Not a member (or manager) of this project, or no such project');
const invalid = error('Invalid input');

const dateQuery = (name) => ({
  name,
  in: 'query',
  required: false,
  description: 'YYYY-MM-DD; default: the last 30 days up to today',
  schema: { type: 'string', format: 'date' },
});

const values = (enumObject) => Object.values(enumObject);

const schemas = {
  Error: {
    type: 'object',
    properties: { error: { type: 'string', example: 'Task 99 not found' } },
  },
  User: {
    type: 'object',
    properties: {
      id: { type: 'integer', example: 1 },
      name: { type: 'string', example: 'Mona' },
      email: { type: 'string', example: 'mona@taskflow.test' },
    },
  },
  LoginResult: {
    type: 'object',
    properties: { token: { type: 'string', format: 'uuid' }, user: ref('User') },
  },
  Project: {
    type: 'object',
    properties: {
      id: { type: 'integer' },
      name: { type: 'string', example: 'Website Relaunch' },
      description: { type: 'string' },
      startDate: { type: 'string', format: 'date' },
    },
  },
  Member: {
    type: 'object',
    properties: {
      id: { type: 'integer' },
      name: { type: 'string' },
      role: { type: 'string', enum: values(Role) },
    },
  },
  ProjectOverview: {
    type: 'object',
    description: 'FR10 US10-2: a project with its progress, the same on the list and the overview',
    properties: {
      id: { type: 'integer' },
      name: { type: 'string', example: 'Website Relaunch' },
      description: { type: 'string' },
      startDate: { type: 'string', format: 'date' },
      taskCount: { type: 'integer', example: 13 },
      doneCount: { type: 'integer', example: 4 },
      openTaskCount: { type: 'integer', description: 'Tasks that are not DONE', example: 9 },
      progress: {
        type: 'integer',
        minimum: 0,
        maximum: 100,
        description: 'Done ÷ all as a whole percent; 0 for a project with no tasks',
        example: 31,
      },
      members: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            name: { type: 'string' },
            role: { type: 'string', enum: values(Role) },
            openTaskCount: { type: 'integer' },
          },
        },
      },
    },
  },
  RemovedMember: {
    type: 'object',
    properties: {
      projectId: { type: 'integer' },
      userId: { type: 'integer' },
      unassignedTaskCount: {
        type: 'integer',
        description: "How many of the member's open tasks are now unassigned",
        example: 2,
      },
    },
  },
  AddedMember: {
    type: 'object',
    properties: {
      userId: { type: 'integer' },
      name: { type: 'string' },
      email: { type: 'string' },
      role: { type: 'string', enum: values(Role) },
    },
  },
  Task: {
    type: 'object',
    properties: {
      id: { type: 'integer' },
      projectId: { type: 'integer' },
      assigneeId: { type: 'integer' },
      recurrenceId: { type: 'integer', nullable: true },
      title: { type: 'string', example: 'Design the home page' },
      description: { type: 'string' },
      status: { type: 'string', enum: values(TaskStatus) },
      priority: { type: 'string', enum: values(Priority) },
      dueDate: { type: 'string', format: 'date' },
    },
  },
  StatusChange: {
    type: 'object',
    properties: {
      id: { type: 'integer' },
      taskId: { type: 'integer' },
      oldStatus: { type: 'string', enum: values(TaskStatus) },
      newStatus: { type: 'string', enum: values(TaskStatus) },
      changedBy: { type: 'integer' },
      changedByName: { type: 'string', example: 'Karim' },
      changedAt: { type: 'string', format: 'date-time' },
    },
  },
  Recurrence: {
    type: 'object',
    properties: {
      taskId: { type: 'integer' },
      frequency: { type: 'string', enum: values(Frequency), nullable: true },
      isActive: { type: 'boolean' },
      nextDueDate: {
        type: 'string',
        format: 'date',
        nullable: true,
        description: 'GET only: due date of the next copy while the rule is on',
      },
    },
  },
  Dependencies: {
    type: 'object',
    properties: {
      prerequisites: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            projectId: { type: 'integer' },
            title: { type: 'string' },
            status: { type: 'string', enum: values(TaskStatus) },
          },
        },
      },
      isBlocked: { type: 'boolean', description: 'true while any prerequisite is not DONE' },
    },
  },
  Dependency: {
    type: 'object',
    properties: { taskId: { type: 'integer' }, dependsOnId: { type: 'integer' } },
  },
  DependencyCandidate: {
    type: 'object',
    properties: {
      id: { type: 'integer' },
      title: { type: 'string' },
      status: { type: 'string', enum: values(TaskStatus) },
    },
  },
  ActivityEntry: {
    type: 'object',
    properties: {
      id: { type: 'integer' },
      projectId: { type: 'integer' },
      taskId: { type: 'integer', nullable: true },
      actorId: { type: 'integer', nullable: true },
      actorName: { type: 'string' },
      summary: { type: 'string' },
      occurredAt: { type: 'string', format: 'date-time' },
    },
  },
  ActivityPage: {
    type: 'object',
    properties: {
      items: { type: 'array', items: ref('ActivityEntry') },
      page: { type: 'integer', minimum: 1 },
      pageSize: { type: 'integer', example: 20 },
      hasPrevious: { type: 'boolean' },
      hasNext: { type: 'boolean' },
    },
  },
  SearchResults: {
    type: 'object',
    description: 'FR11 US11-1: the command palette groups, at most 8 items each',
    properties: {
      query: { type: 'string', description: 'The search text, trimmed', example: 'home' },
      tasks: {
        type: 'array',
        maxItems: 8,
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            title: { type: 'string', example: 'Design the home page' },
            status: { type: 'string', enum: values(TaskStatus) },
            projectId: { type: 'integer' },
            projectName: { type: 'string', example: 'Website Relaunch' },
          },
        },
      },
      projects: {
        type: 'array',
        maxItems: 8,
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            name: { type: 'string', example: 'Website Relaunch' },
          },
        },
      },
    },
  },
  Comment: {
    type: 'object',
    properties: {
      id: { type: 'integer' },
      taskId: { type: 'integer' },
      userId: { type: 'integer' },
      content: { type: 'string', example: 'Started work on this' },
      name: { type: 'string', description: "The author's name", example: 'Karim' },
      createdAt: { type: 'string', format: 'date-time' },
      editedAt: {
        type: 'string',
        format: 'date-time',
        nullable: true,
        description: 'FR10: when the author last edited it; null if never',
      },
    },
  },
  Notification: {
    type: 'object',
    properties: {
      id: { type: 'integer' },
      userId: { type: 'integer' },
      taskId: { type: 'integer' },
      type: { type: 'string', enum: values(NotificationType) },
      message: { type: 'string' },
      isRead: { type: 'boolean' },
      createdAt: { type: 'string', format: 'date-time' },
    },
  },
  NotificationPreference: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: values(NotificationType) },
      label: { type: 'string', example: 'Comment on my task' },
      description: {
        type: 'string',
        example: 'Someone else comments on a task assigned to you',
      },
      isEnabled: { type: 'boolean', description: 'false = this type is not created for me' },
    },
  },
  Report: {
    type: 'object',
    description: 'Built by ReportBuilder (Builder pattern); frozen',
    properties: {
      project: { type: 'object', example: { id: 1, name: 'Website Relaunch' } },
      range: { type: 'object', example: { from: '2026-10-26', to: '2026-11-24' } },
      isEmpty: { type: 'boolean', description: 'true when no task is due inside the range' },
      summary: {
        type: 'object',
        example: { total: 8, done: 1, open: 7, overdue: 1, completionRate: 13 },
      },
      statusBreakdown: { type: 'array', example: [{ status: 'TO_DO', count: 5 }] },
      completionTrend: { type: 'array', example: [{ week: '2026-W47', count: 2 }] },
      workload: { type: 'array', example: [{ assigneeId: 2, name: 'Karim', open: 2, done: 1 }] },
      overdue: {
        type: 'array',
        example: [
          {
            id: 3,
            title: 'Fix the login bug',
            assigneeName: 'Omar',
            priority: 'HIGH',
            status: 'TO_DO',
            dueDate: '2026-11-22',
            daysLate: 2,
          },
        ],
      },
    },
  },
  Dashboard: {
    type: 'object',
    properties: {
      stats: { type: 'object', example: { open: 3, dueThisWeek: 2, overdue: 0, done: 1 } },
      dueSoon: { type: 'array', description: 'At most 6 open tasks, earliest due first' },
      projects: {
        type: 'array',
        example: [
          { id: 1, name: 'Website Relaunch', total: 8, done: 1, progress: 13, isManager: true },
        ],
      },
    },
  },
};

const list = (name) => ({ type: 'array', items: ref(name) });

const paths = {
  '/api/health': {
    get: {
      tags: ['Health'],
      summary: 'Is the server up?',
      security: [],
      responses: { 200: reply('Server is running', { type: 'object', example: { status: 'ok' } }) },
    },
  },

  '/api/auth/login': {
    post: {
      tags: ['Auth'],
      summary: 'Log in and receive a token',
      description: 'Copy the token into the Authorize button (top right) to call the other routes.',
      security: [],
      requestBody: body(
        {
          type: 'object',
          required: ['email', 'password'],
          properties: { email: { type: 'string' }, password: { type: 'string' } },
        },
        { email: 'mona@taskflow.test', password: 'Password123!' },
      ),
      responses: {
        200: reply('Logged in', ref('LoginResult')),
        400: invalid,
        401: error('Wrong email or password'),
      },
    },
  },
  '/api/auth/register': {
    post: {
      tags: ['Auth'],
      summary: 'Sign up: create an account and receive a token (US13-2)',
      description:
        'Name up to 80 characters; a valid email not used yet; password 8–72 characters with a letter and a number.',
      security: [],
      requestBody: body(
        {
          type: 'object',
          required: ['name', 'email', 'password'],
          properties: {
            name: { type: 'string' },
            email: { type: 'string', format: 'email' },
            password: { type: 'string', format: 'password' },
          },
        },
        { name: 'Laila Hassan', email: 'laila@taskflow.test', password: 'Secret123' },
      ),
      responses: {
        201: reply('Account created and logged in', ref('LoginResult')),
        400: invalid,
        409: error('An account with this email already exists'),
      },
    },
  },
  '/api/auth/logout': {
    post: {
      tags: ['Auth'],
      summary: 'Log out (the token stops working)',
      responses: { 204: reply('Logged out'), 401: notLoggedIn },
    },
  },
  '/api/auth/me': {
    get: {
      tags: ['Auth'],
      summary: 'Who am I?',
      responses: { 200: reply('The logged-in user', ref('User')), 401: notLoggedIn },
    },
  },

  '/api/projects': {
    post: {
      tags: ['Projects'],
      summary: 'Create a project (the creator becomes its MANAGER)',
      requestBody: body(
        {
          type: 'object',
          required: ['name'],
          properties: { name: { type: 'string' }, description: { type: 'string' } },
        },
        { name: 'Postman Demo', description: 'Milestone 2 check' },
      ),
      responses: { 201: reply('Created', ref('Project')), 400: invalid, 401: notLoggedIn },
    },
    get: {
      tags: ['Projects'],
      summary: 'Projects I belong to, each with its progress and members (FR10 US10-2)',
      responses: { 200: reply('My projects', list('ProjectOverview')), 401: notLoggedIn },
    },
  },
  '/api/projects/{id}': {
    get: {
      tags: ['Projects'],
      summary: 'One project (members only)',
      parameters: [idParam('id', 'Project id')],
      responses: {
        200: reply('The project', ref('Project')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
    patch: {
      tags: ['Projects (FR10)'],
      summary: 'Rename a project or edit its description (manager only)',
      description:
        'Send only the fields to change. Name 1–100 characters, description at most 1000 ' +
        '(both after trimming). The start date cannot be changed.',
      parameters: [idParam('id', 'Project id')],
      requestBody: body(
        {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 100 },
            description: { type: 'string', maxLength: 1000 },
          },
        },
        { name: 'Website Relaunch 2027', description: 'Phase two' },
      ),
      responses: {
        200: reply('Updated project', ref('Project')),
        400: invalid,
        401: notLoggedIn,
        403: error('Not a manager of this project'),
        404: notFound,
      },
    },
  },
  '/api/projects/{id}/overview': {
    get: {
      tags: ['Projects (FR10)'],
      summary: 'Progress, open-task counts and members with their roles (members only)',
      parameters: [idParam('id', 'Project id')],
      responses: {
        200: reply('The overview', ref('ProjectOverview')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
  },
  '/api/projects/{id}/members/{userId}': {
    delete: {
      tags: ['Projects (FR10)'],
      summary: 'Remove a member (manager only); their open tasks become unassigned',
      description:
        'Unassigning the open (not DONE) tasks and removing the membership happen in one ' +
        'transaction: if either fails, neither is saved. The last manager cannot be removed.',
      parameters: [idParam('id', 'Project id'), idParam('userId', 'User id of the member')],
      responses: {
        200: reply('Removed', ref('RemovedMember')),
        400: error('User id is not a positive whole number'),
        401: notLoggedIn,
        403: error('Not a manager of this project'),
        404: error('No such project, or the user is not a member'),
        409: error('The user is the last manager of the project'),
      },
    },
  },
  '/api/projects/{id}/members': {
    post: {
      tags: ['Projects'],
      summary: 'Add a user to the project by email (manager only)',
      parameters: [idParam('id', 'Project id')],
      requestBody: body(
        {
          type: 'object',
          required: ['email', 'role'],
          properties: { email: { type: 'string' }, role: { type: 'string', enum: values(Role) } },
        },
        { email: 'karim@taskflow.test', role: 'MEMBER' },
      ),
      responses: {
        201: reply('Added', ref('AddedMember')),
        400: invalid,
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
        409: error('Already a member'),
      },
    },
  },
  '/api/projects/{projectId}/members': {
    get: {
      tags: ['Tasks (FR1)'],
      summary: 'Members who can be assigned a task (members only)',
      parameters: [projectId],
      responses: {
        200: reply('Members', list('Member')),
        401: notLoggedIn,
        403: notMemberOrNoProject,
      },
    },
  },
  '/api/projects/{projectId}/tasks': {
    post: {
      tags: ['Tasks (FR1)'],
      summary: 'Create and assign a task (manager only; starts as TO_DO)',
      parameters: [projectId],
      requestBody: body(
        {
          type: 'object',
          required: ['title', 'assigneeId', 'dueDate', 'priority'],
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            assigneeId: { type: 'integer' },
            dueDate: { type: 'string', format: 'date' },
            priority: { type: 'string', enum: values(Priority) },
          },
        },
        { title: 'Task A', assigneeId: 2, dueDate: '2030-01-01', priority: 'HIGH' },
      ),
      responses: {
        201: reply('Created; the assignee gets an ASSIGNED notification', ref('Task')),
        400: invalid,
        401: notLoggedIn,
        403: notMemberOrNoProject,
      },
    },
    get: {
      tags: ['Tasks (FR1)'],
      summary: "The project's tasks (members only)",
      parameters: [projectId],
      responses: {
        200: reply('Tasks', list('Task')),
        401: notLoggedIn,
        403: notMemberOrNoProject,
      },
    },
  },
  '/api/tasks/mine': {
    get: {
      tags: ['Tasks (FR1)'],
      summary: 'Tasks assigned to me',
      responses: { 200: reply('My tasks', list('Task')), 401: notLoggedIn },
    },
  },
  '/api/tasks/{id}': {
    get: {
      tags: ['Tasks (FR1)'],
      summary: 'One task (project members only)',
      parameters: [taskId],
      responses: {
        200: reply('The task', ref('Task')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
    patch: {
      tags: ['Tasks (FR8)'],
      summary: 'Edit a task (manager only); send only the fields to change',
      description:
        'Validated like create (title 1–200 characters, real YYYY-MM-DD date). ' +
        'Status cannot be changed here; use PATCH /api/tasks/{id}/status. ' +
        'A new assignee gets an ASSIGNED notification.',
      parameters: [taskId],
      requestBody: body(
        {
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 1, maxLength: 200 },
            description: { type: 'string' },
            assigneeId: { type: 'integer' },
            dueDate: { type: 'string', format: 'date' },
            priority: { type: 'string', enum: values(Priority) },
          },
        },
        { title: 'Design the landing page', priority: 'LOW' },
      ),
      responses: {
        200: reply('Updated task', ref('Task')),
        400: invalid,
        401: notLoggedIn,
        403: error('Not a manager of the task’s project'),
        404: notFound,
      },
    },
    delete: {
      tags: ['Tasks (FR8)'],
      summary: 'Delete a task (manager only)',
      description:
        'Its status history, comments, notifications and dependency links are removed with it, ' +
        'so tasks that depended on it are no longer blocked.',
      parameters: [taskId],
      responses: {
        204: { description: 'Deleted (no body)' },
        401: notLoggedIn,
        403: error('Not a manager of the task’s project'),
        404: notFound,
      },
    },
  },
  '/api/tasks/{id}/status': {
    patch: {
      tags: ['Tasks (FR1)'],
      summary: 'Change status (assignee or manager); DONE triggers recurrence',
      parameters: [taskId],
      requestBody: body(
        {
          type: 'object',
          required: ['status'],
          properties: { status: { type: 'string', enum: values(TaskStatus) } },
        },
        { status: 'IN_PROGRESS' },
      ),
      responses: {
        200: reply('Updated task', ref('Task')),
        400: invalid,
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
        409: error('Blocked by an unfinished dependency'),
      },
    },
  },
  '/api/tasks/{id}/history': {
    get: {
      tags: ['Tasks (FR1)'],
      summary: 'Status history with timestamps, oldest first',
      parameters: [taskId],
      responses: {
        200: reply('History', list('StatusChange')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
  },

  '/api/tasks/{id}/recurrence': {
    get: {
      tags: ['Recurring tasks (FR2)'],
      summary: "The task's repeat rule",
      parameters: [taskId],
      responses: {
        200: reply('Rule', ref('Recurrence')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
    put: {
      tags: ['Recurring tasks (FR2)'],
      summary: 'Make the task repeat (manager only)',
      parameters: [taskId],
      requestBody: body(
        {
          type: 'object',
          required: ['frequency'],
          properties: { frequency: { type: 'string', enum: values(Frequency) } },
        },
        { frequency: 'WEEKLY' },
      ),
      responses: {
        200: reply('Rule saved', ref('Recurrence')),
        400: invalid,
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
    delete: {
      tags: ['Recurring tasks (FR2)'],
      summary: 'Stop repeating (manager only)',
      parameters: [taskId],
      responses: {
        200: reply('Rule turned off', ref('Recurrence')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
  },

  '/api/notifications': {
    get: {
      tags: ['Notifications (FR3)'],
      summary: 'My notifications, newest first',
      parameters: [
        {
          name: 'limit',
          in: 'query',
          description: 'FR12 US12-2: only the latest ones (the bell asks for 5); all if missing',
          schema: { type: 'integer', minimum: 1, maximum: 50 },
        },
      ],
      responses: {
        200: reply('Notifications', list('Notification')),
        400: error('limit is not a whole number from 1 to 50'),
        401: notLoggedIn,
      },
    },
  },
  '/api/notifications/read-all': {
    patch: {
      tags: ['Notification centre (FR12)'],
      summary: 'Mark all my notifications as read',
      responses: {
        200: reply('How many were unread', { type: 'object', example: { updated: 3 } }),
        401: notLoggedIn,
      },
    },
  },
  '/api/me/notification-preferences': {
    get: {
      tags: ['Notification centre (FR12)'],
      summary: 'Every notification type, and whether I have it on (all on by default)',
      responses: {
        200: reply('My preferences', list('NotificationPreference')),
        401: notLoggedIn,
      },
    },
    put: {
      tags: ['Notification centre (FR12)'],
      summary: 'Turn notification types on or off',
      description: 'Types that are left out keep their value. Muted types are not created.',
      requestBody: body(
        { type: 'object', additionalProperties: { type: 'boolean' } },
        { COMMENTED: false, DUE_SOON: true },
      ),
      responses: {
        200: reply('My preferences after the change', list('NotificationPreference')),
        400: invalid,
        401: notLoggedIn,
      },
    },
  },
  '/api/notifications/unread-count': {
    get: {
      tags: ['Notifications (FR3)'],
      summary: 'Number for the bell icon',
      responses: {
        200: reply('Count', { type: 'object', example: { count: 1 } }),
        401: notLoggedIn,
      },
    },
  },
  '/api/notifications/{id}/read': {
    patch: {
      tags: ['Notifications (FR3)'],
      summary: 'Mark one of my notifications as read',
      parameters: [idParam('id', 'Notification id')],
      responses: {
        200: reply('Updated notification', ref('Notification')),
        401: notLoggedIn,
        403: error('Not your notification'),
        404: notFound,
      },
    },
  },

  '/api/tasks/{id}/comments': {
    post: {
      tags: ['Comments (FR4)'],
      summary: 'Comment on a task (project members only)',
      parameters: [taskId],
      requestBody: body(
        { type: 'object', required: ['content'], properties: { content: { type: 'string' } } },
        { content: 'Started work on this' },
      ),
      responses: {
        201: reply('Created', ref('Comment')),
        400: invalid,
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
    get: {
      tags: ['Comments (FR4)'],
      summary: "The task's comments, oldest first",
      parameters: [taskId],
      responses: {
        200: reply('Comments', list('Comment')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
  },
  '/api/comments/{id}': {
    patch: {
      tags: ['Comments (FR10)'],
      summary: 'Edit your own comment (author only); sets editedAt',
      parameters: [idParam('id', 'Comment id')],
      requestBody: body(
        {
          type: 'object',
          required: ['content'],
          properties: { content: { type: 'string', minLength: 1, maxLength: 2000 } },
        },
        { content: 'Second draft is up' },
      ),
      responses: {
        200: reply('Updated comment', ref('Comment')),
        400: error('Empty, only spaces, or longer than 2000 characters'),
        401: notLoggedIn,
        403: error('Not the author, or no longer a member of the project'),
        404: notFound,
      },
    },
    delete: {
      tags: ['Comments (FR10)'],
      summary: 'Delete your own comment (author only)',
      parameters: [idParam('id', 'Comment id')],
      responses: {
        204: reply('Deleted (no body)'),
        401: notLoggedIn,
        403: error('Not the author, or no longer a member of the project'),
        404: notFound,
      },
    },
  },

  '/api/tasks': {
    get: {
      tags: ['Filter & sort (FR5)', 'Search (FR11)'],
      summary: 'My tasks: filtered, searched, sorted by due date, one page at a time',
      description:
        'FR11 US11-2 adds q, page and pageSize. The body is still an array of tasks; the ' +
        'number of matching tasks (all pages) is in the X-Total-Count header. An empty value ' +
        'means "not given". A page past the last one returns [].',
      parameters: [
        queryEnum('priority', values(Priority), 'Only this priority'),
        queryEnum('status', values(TaskStatus), 'Only this status'),
        queryEnum('sort', ['asc', 'desc'], 'Due date order (asc = earliest first)'),
        {
          name: 'q',
          in: 'query',
          required: false,
          description: 'Title contains this text (case-insensitive, % and _ literal), max 100',
          schema: { type: 'string', maxLength: 100, example: 'report' },
        },
        {
          name: 'page',
          in: 'query',
          required: false,
          description: 'Page number, from 1 (default 1)',
          schema: { type: 'integer', minimum: 1, default: 1 },
        },
        {
          name: 'pageSize',
          in: 'query',
          required: false,
          description: 'Tasks per page, 1 to 100 (default 20)',
          schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
        },
      ],
      responses: {
        200: {
          ...reply('One page of tasks', list('Task')),
          headers: {
            'X-Total-Count': {
              description: 'How many tasks match, on all pages together',
              schema: { type: 'integer', example: 22 },
            },
          },
        },
        400: error('Invalid priority, status, sort, q, page or pageSize'),
        401: notLoggedIn,
      },
    },
  },

  '/api/tasks/{id}/dependencies': {
    post: {
      tags: ['Dependencies (FR6)'],
      summary: 'This task cannot start until dependsOnId is DONE (manager only)',
      parameters: [taskId],
      requestBody: body(
        {
          type: 'object',
          required: ['dependsOnId'],
          properties: { dependsOnId: { type: 'integer' } },
        },
        { dependsOnId: 1 },
      ),
      responses: {
        201: reply('Created', ref('Dependency')),
        400: error('Invalid input, or a task depending on itself'),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
        409: error('Dependency already exists, or it would create a cycle'),
      },
    },
    get: {
      tags: ['Dependencies (FR6)'],
      summary: 'Prerequisites and whether the task is blocked',
      parameters: [taskId],
      responses: {
        200: reply('Dependencies', ref('Dependencies')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
  },
  '/api/tasks/{id}/dependencies/candidates': {
    get: {
      tags: ['Dependencies (FR9)'],
      summary: 'Same-project tasks that can be added without creating a cycle (manager only)',
      parameters: [taskId],
      responses: {
        200: reply('Eligible prerequisites', list('DependencyCandidate')),
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
  },
  '/api/tasks/{id}/dependencies/{dependsOnId}': {
    delete: {
      tags: ['Dependencies (FR9)'],
      summary: 'Remove a prerequisite (manager only)',
      parameters: [taskId, idParam('dependsOnId', 'Prerequisite task id')],
      responses: {
        204: { description: 'Dependency removed (no body)' },
        400: invalid,
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
  },
  '/api/projects/{id}/activity': {
    get: {
      tags: ['Activity (FR9)'],
      summary: 'Project activity, newest first (members only; 20 entries per page)',
      parameters: [
        idParam('id', 'Project id'),
        {
          name: 'page',
          in: 'query',
          required: false,
          schema: { type: 'integer', minimum: 1, default: 1 },
        },
      ],
      responses: {
        200: reply('Activity page', ref('ActivityPage')),
        400: invalid,
        401: notLoggedIn,
        403: notMemberOrNoProject,
      },
    },
  },
  '/api/tasks/{id}/activity': {
    get: {
      tags: ['Activity (FR9)'],
      summary: 'Task activity, newest first (project members only; 20 entries per page)',
      parameters: [
        taskId,
        {
          name: 'page',
          in: 'query',
          required: false,
          schema: { type: 'integer', minimum: 1, default: 1 },
        },
      ],
      responses: {
        200: reply('Activity page', ref('ActivityPage')),
        400: invalid,
        401: notLoggedIn,
        403: notAllowed,
        404: notFound,
      },
    },
  },
  '/api/projects/{id}/report': {
    get: {
      tags: ['Reports (FR7)'],
      summary: 'Project report: status breakdown, completion trend, workload, overdue',
      parameters: [idParam('id', 'Project id'), dateQuery('from'), dateQuery('to')],
      responses: {
        200: reply('The report', ref('Report')),
        400: error('Malformed or reversed dates, or a range over 366 days'),
        401: notLoggedIn,
        403: error('Not the manager of this project'),
        404: notFound,
      },
    },
  },
  '/api/projects/{id}/report.csv': {
    get: {
      tags: ['Reports (FR7)'],
      summary: 'Download the overdue table as CSV (taskflow-<project>-<date>.csv)',
      parameters: [idParam('id', 'Project id'), dateQuery('from'), dateQuery('to')],
      responses: {
        200: { description: 'CSV file', content: { 'text/csv': { schema: { type: 'string' } } } },
        400: invalid,
        401: notLoggedIn,
        403: error('Not the manager of this project'),
        404: notFound,
      },
    },
  },
  '/api/search': {
    get: {
      tags: ['Search (FR11)'],
      summary: 'Command palette: my tasks and projects whose title or name contains q',
      description:
        'Only tasks and projects of projects you belong to. Case-insensitive; % and _ match ' +
        'themselves. q is trimmed; an empty or missing q returns two empty groups.',
      parameters: [
        {
          name: 'q',
          in: 'query',
          required: false,
          description: 'Search text, at most 100 characters after trimming',
          schema: { type: 'string', maxLength: 100, example: 'home' },
        },
      ],
      responses: {
        200: reply('Tasks and projects, at most 8 of each', ref('SearchResults')),
        400: error('q is longer than 100 characters, or was sent more than once'),
        401: notLoggedIn,
      },
    },
  },
  '/api/dashboard': {
    get: {
      tags: ['Reports (FR7)'],
      summary: 'My dashboard: counts, next tasks and project progress',
      responses: { 200: reply('Dashboard', ref('Dashboard')), 401: notLoggedIn },
    },
  },
};

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'TaskFlow API',
    version: '0.1.0',
    description:
      'Milestone 2 backend. Run `npm run seed` first; every seeded user has the password ' +
      '`Password123!` (mona@taskflow.test is a manager, karim@taskflow.test a member). ' +
      'Call POST /api/auth/login, then paste the token into **Authorize**. ' +
      'Every error is JSON `{ "error": "..." }`; a body over 100 KB is refused with 413.',
  },
  servers: [{ url: '/' }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
    schemas,
  },
  paths,
};
