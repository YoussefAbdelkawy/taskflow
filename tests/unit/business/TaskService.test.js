const TaskService = require('../../../src/business/services/TaskService');
const AuthorizationService = require('../../../src/business/services/AuthorizationService');
const InMemoryRepository = require('../../../src/data-access/repositories/InMemoryRepository');
const {
  InMemoryProjectRepository,
  InMemoryTaskRepository,
} = require('../helpers/inMemoryRepositories');
const {
  ForbiddenError,
  ValidationError,
  NotFoundError,
  ConflictError,
} = require('../../../src/business/errors/AppError');
const { TaskStatus, Priority, Role } = require('../../../src/domain/enums');
const EventNames = require('../../../src/business/events/eventNames');

// The shared fake has no list queries yet; these behave like TaskRepository's.
class InMemoryTaskRepositoryWithLists extends InMemoryTaskRepository {
  findByAssignee(userId) {
    return this.findAll().filter((task) => task.assigneeId === userId);
  }

  findByProject(projectId) {
    return this.findAll().filter((task) => task.projectId === projectId);
  }
}

// Adds findMembers like ProjectRepository's: { userId, name, email, role } per member.
class InMemoryProjectRepositoryWithMembers extends InMemoryProjectRepository {
  constructor(users) {
    super();
    this.users = users;
  }

  findMembers(projectId) {
    return this.members
      .filter((member) => member.projectId === projectId)
      .map(({ userId, role }) => {
        const { name, email } = this.users.find((user) => user.id === userId);
        return { userId, name, email, role };
      });
  }
}

// Behaves like TaskStatusHistoryRepository.findByTask: one task's entries, oldest first.
class InMemoryHistoryRepository extends InMemoryRepository {
  findByTask(taskId) {
    return this.findAll()
      .filter((entry) => entry.taskId === taskId)
      .sort((a, b) => a.changedAt.localeCompare(b.changedAt) || a.id - b.id);
  }
}

// Records every published event instead of calling observers.
class RecordingPublisher {
  constructor() {
    this.events = [];
  }

  publish(event) {
    this.events.push(event);
  }
}

const PROJECT_ID = 1;
const OTHER_PROJECT_ID = 2;
const mona = { id: 10, name: 'Mona', email: 'mona@taskflow.test' }; // manager
const karim = { id: 11, name: 'Karim', email: 'karim@taskflow.test' }; // member
const hany = { id: 12, name: 'Hany', email: 'hany@taskflow.test' }; // member of another project only
const omar = { id: 13, name: 'Omar', email: 'omar@taskflow.test' }; // member, not the assignee

describe('TaskService', () => {
  let projectRepository;
  let taskRepository;
  let historyRepository;
  let eventPublisher;
  let service;

  const makeService = (dependencyService) =>
    new TaskService({
      taskRepository,
      historyRepository,
      projectRepository,
      authorizationService: new AuthorizationService({ projectRepository }),
      eventPublisher,
      dependencyService,
    });

  beforeEach(() => {
    projectRepository = new InMemoryProjectRepositoryWithMembers([mona, karim, hany, omar]);
    projectRepository.addMember({ projectId: PROJECT_ID, userId: mona.id, role: Role.MANAGER });
    projectRepository.addMember({ projectId: PROJECT_ID, userId: karim.id, role: Role.MEMBER });
    projectRepository.addMember({ projectId: PROJECT_ID, userId: omar.id, role: Role.MEMBER });
    projectRepository.addMember({
      projectId: OTHER_PROJECT_ID,
      userId: hany.id,
      role: Role.MEMBER,
    });
    taskRepository = new InMemoryTaskRepositoryWithLists();
    historyRepository = new InMemoryHistoryRepository();
    eventPublisher = new RecordingPublisher();
    service = makeService();
  });

  const newTask = (overrides = {}) => ({
    projectId: PROJECT_ID,
    title: 'Design the home page',
    description: 'Hero section and footer',
    assigneeId: karim.id,
    dueDate: '2026-11-02',
    priority: Priority.HIGH,
    ...overrides,
  });

  describe('createTask', () => {
    it('US1-1: manager creates a task with title, assignee, due date, priority → saved as TO_DO, in the assignee’s list', () => {
      const task = service.createTask(newTask(), mona);

      expect(task).toEqual({ id: expect.any(Number), ...newTask(), status: TaskStatus.TO_DO });
      expect(taskRepository.findById(task.id)).toEqual(task);
      expect(taskRepository.findByAssignee(karim.id)).toEqual([task]);
    });

    it('US1-1: publishes TASK_ASSIGNED with the task, who did it and when', () => {
      const task = service.createTask(newTask(), mona);

      expect(eventPublisher.events).toEqual([
        {
          type: EventNames.TASK_CREATED,
          task,
          actorId: mona.id,
          occurredAt: expect.any(String),
        },
        {
          type: EventNames.TASK_ASSIGNED,
          task,
          actorId: mona.id,
          occurredAt: expect.any(String),
        },
      ]);
      expect(new Date(eventPublisher.events[0].occurredAt).toISOString()).toBe(
        eventPublisher.events[0].occurredAt,
      );
    });

    it('accepts 29 February in a leap year', () => {
      expect(service.createTask(newTask({ dueDate: '2028-02-29' }), mona).dueDate).toBe(
        '2028-02-29',
      );
    });

    it('saves a missing description as an empty string (tasks.description is NOT NULL)', () => {
      const task = service.createTask(newTask({ description: undefined }), mona);

      expect(task.description).toBe('');
      expect(taskRepository.findById(task.id).description).toBe('');
    });

    it('NFR Security: a member (not manager) creating a task → 403, nothing saved, no event', () => {
      expect(() => service.createTask(newTask(), karim)).toThrow(ForbiddenError);
      expect(taskRepository.findAll()).toEqual([]);
      expect(eventPublisher.events).toEqual([]);
    });

    it('NFR Security: a user outside the project creating a task → 403', () => {
      expect(() => service.createTask(newTask(), hany)).toThrow(ForbiddenError);
    });

    it('NFR Security: a non-manager gets 403 even when the input is also invalid', () => {
      expect(() => service.createTask(newTask({ title: '' }), karim)).toThrow(ForbiddenError);
    });

    it('rejects an assignee outside the project with 400', () => {
      expect(() => service.createTask(newTask({ assigneeId: hany.id }), mona)).toThrow(
        ValidationError,
      );
      expect(taskRepository.findAll()).toEqual([]);
    });

    it('rejects a task without an assignee with 400', () => {
      expect(() => service.createTask(newTask({ assigneeId: undefined }), mona)).toThrow(
        ValidationError,
      );
    });

    it.each([
      ['an empty title', { title: '' }],
      ['a title of only spaces', { title: '   ' }],
      ['no due date', { dueDate: undefined }],
      ['a due date in words', { dueDate: 'tomorrow' }],
      ['a due date as DD/MM/YYYY', { dueDate: '02/11/2026' }],
      ['an impossible due date (month 99, day 99)', { dueDate: '2026-99-99' }],
      ['an impossible due date (13th month)', { dueDate: '2026-13-01' }],
      ['an impossible due date (30 February)', { dueDate: '2026-02-30' }],
      ['29 February in a non-leap year', { dueDate: '2027-02-29' }],
      ['a description that is an object', { description: { a: 1 } }],
      ['a description that is a number', { description: 42 }],
      ['no priority', { priority: undefined }],
      ['a priority that is not LOW/MEDIUM/HIGH', { priority: 'URGENT' }],
    ])('rejects a task with %s with 400', (_case, overrides) => {
      expect(() => service.createTask(newTask(overrides), mona)).toThrow(ValidationError);
      expect(taskRepository.findAll()).toEqual([]);
    });
  });

  describe('changeStatus', () => {
    let task;

    // A TO_DO task assigned to Karim, with the TASK_ASSIGNED event cleared
    beforeEach(() => {
      task = service.createTask(newTask(), mona);
      eventPublisher.events = [];
    });

    const expectUnchanged = () => {
      expect(taskRepository.findById(task.id).status).toBe(TaskStatus.TO_DO);
      expect(historyRepository.findAll()).toEqual([]);
      expect(eventPublisher.events).toEqual([]);
    };

    it('US1-2: assignee changes the status → new status saved and a history entry (old, new, who, when)', () => {
      const updated = service.changeStatus({
        taskId: task.id,
        status: TaskStatus.IN_PROGRESS,
        user: karim,
      });

      expect(updated).toEqual({ ...task, status: TaskStatus.IN_PROGRESS });
      expect(taskRepository.findById(task.id).status).toBe(TaskStatus.IN_PROGRESS);
      const [entry] = historyRepository.findAll();
      expect(entry).toEqual({
        id: expect.any(Number),
        taskId: task.id,
        oldStatus: TaskStatus.TO_DO,
        newStatus: TaskStatus.IN_PROGRESS,
        changedBy: karim.id,
        changedAt: expect.any(String),
      });
      expect(new Date(entry.changedAt).toISOString()).toBe(entry.changedAt);
    });

    it('US1-2: To Do → In Progress → Done logs one entry per change, in order', () => {
      service.changeStatus({ taskId: task.id, status: TaskStatus.IN_PROGRESS, user: karim });
      service.changeStatus({ taskId: task.id, status: TaskStatus.DONE, user: karim });

      const steps = historyRepository
        .findAll()
        .map(({ oldStatus, newStatus }) => [oldStatus, newStatus]);
      expect(steps).toEqual([
        [TaskStatus.TO_DO, TaskStatus.IN_PROGRESS],
        [TaskStatus.IN_PROGRESS, TaskStatus.DONE],
      ]);
    });

    it('NFR Security: a manager who is not the assignee can change the status', () => {
      service.changeStatus({ taskId: task.id, status: TaskStatus.IN_PROGRESS, user: mona });

      expect(taskRepository.findById(task.id).status).toBe(TaskStatus.IN_PROGRESS);
      expect(historyRepository.findAll()[0].changedBy).toBe(mona.id);
    });

    it('US1-3: a member who is neither assignee nor manager → 403, status unchanged', () => {
      expect(() =>
        service.changeStatus({ taskId: task.id, status: TaskStatus.DONE, user: omar }),
      ).toThrow(ForbiddenError);
      expectUnchanged();
    });

    it('US1-3: a user outside the project → 403, status unchanged', () => {
      expect(() =>
        service.changeStatus({ taskId: task.id, status: TaskStatus.DONE, user: hany }),
      ).toThrow(ForbiddenError);
      expectUnchanged();
    });

    it('NFR Security: a non-allowed user gets 403 even when the status is also invalid', () => {
      expect(() =>
        service.changeStatus({ taskId: task.id, status: 'IN_REVIEW', user: omar }),
      ).toThrow(ForbiddenError);
    });

    it('rejects an unknown task with 404', () => {
      expect(() =>
        service.changeStatus({ taskId: 999, status: TaskStatus.DONE, user: mona }),
      ).toThrow(NotFoundError);
    });

    it.each([['IN_REVIEW'], ['done'], [undefined]])(
      'rejects the status %s with 400, status unchanged',
      (status) => {
        expect(() => service.changeStatus({ taskId: task.id, status, user: karim })).toThrow(
          ValidationError,
        );
        expectUnchanged();
      },
    );

    it('rejects changing to the status the task already has with 400, status unchanged', () => {
      expect(() =>
        service.changeStatus({ taskId: task.id, status: TaskStatus.TO_DO, user: karim }),
      ).toThrow(new ValidationError('Task is already TO_DO'));
      expectUnchanged();
    });

    it('publishes TASK_STATUS_CHANGED with the updated task, who and when', () => {
      const updated = service.changeStatus({
        taskId: task.id,
        status: TaskStatus.IN_PROGRESS,
        user: karim,
      });

      expect(eventPublisher.events).toEqual([
        {
          type: EventNames.TASK_STATUS_CHANGED,
          task: updated,
          actorId: karim.id,
          oldStatus: TaskStatus.TO_DO,
          occurredAt: expect.any(String),
        },
      ]);
    });

    it('completing a task publishes TASK_STATUS_CHANGED and then TASK_COMPLETED', () => {
      const done = service.changeStatus({ taskId: task.id, status: TaskStatus.DONE, user: karim });

      expect(eventPublisher.events.map((event) => event.type)).toEqual([
        EventNames.TASK_STATUS_CHANGED,
        EventNames.TASK_COMPLETED,
      ]);
      expect(eventPublisher.events[1]).toMatchObject({
        task: done,
        actorId: karim.id,
        oldStatus: TaskStatus.TO_DO,
      });
    });

    describe('with a dependencyService (FR6, turn 3)', () => {
      let checkedTaskIds;

      // Fake: every task is blocked; remembers which task ids it was asked about
      beforeEach(() => {
        checkedTaskIds = [];
        service = makeService({
          isBlocked: (taskId) => {
            checkedTaskIds.push(taskId);
            return true;
          },
        });
      });

      it.each([[TaskStatus.IN_PROGRESS], [TaskStatus.DONE]])(
        'a blocked task cannot move to %s → ConflictError, status unchanged',
        (status) => {
          expect(() => service.changeStatus({ taskId: task.id, status, user: karim })).toThrow(
            new ConflictError('Task is blocked'),
          );
          expect(checkedTaskIds).toEqual([task.id]);
          expectUnchanged();
        },
      );

      it('a blocked task can still be moved back to TO_DO (no blocked check needed)', () => {
        taskRepository.update(task.id, { status: TaskStatus.IN_PROGRESS }); // setup only

        const updated = service.changeStatus({
          taskId: task.id,
          status: TaskStatus.TO_DO,
          user: karim,
        });

        expect(updated.status).toBe(TaskStatus.TO_DO);
        expect(checkedTaskIds).toEqual([]);
      });

      it('a same-status request is rejected with 400 before isBlocked is asked', () => {
        taskRepository.update(task.id, { status: TaskStatus.IN_PROGRESS }); // setup only

        expect(() =>
          service.changeStatus({ taskId: task.id, status: TaskStatus.IN_PROGRESS, user: karim }),
        ).toThrow(new ValidationError('Task is already IN_PROGRESS'));
        expect(checkedTaskIds).toEqual([]);
        expect(taskRepository.findById(task.id).status).toBe(TaskStatus.IN_PROGRESS);
        expect(historyRepository.findAll()).toEqual([]);
        expect(eventPublisher.events).toEqual([]);
      });
    });
  });

  describe('read methods (members only)', () => {
    let karimsTask;
    let omarsTask;
    let otherProjectTask;

    // Two tasks in project 1 (Karim's and Omar's), one in project 2 (Hany's)
    beforeEach(() => {
      karimsTask = service.createTask(newTask(), mona);
      omarsTask = service.createTask(
        newTask({ title: 'Fix the login bug', assigneeId: omar.id }),
        mona,
      );
      otherProjectTask = taskRepository.create({
        ...newTask({ projectId: OTHER_PROJECT_ID, assigneeId: hany.id }),
        status: TaskStatus.TO_DO,
      });
    });

    describe('getTask', () => {
      it('returns the task to a member who is not the assignee', () => {
        expect(service.getTask(karimsTask.id, omar)).toEqual(karimsTask);
      });

      it('returns the task to the manager', () => {
        expect(service.getTask(karimsTask.id, mona)).toEqual(karimsTask);
      });

      it('NFR Security: a user outside the project → 403', () => {
        expect(() => service.getTask(karimsTask.id, hany)).toThrow(ForbiddenError);
      });

      it('rejects an unknown task with 404', () => {
        expect(() => service.getTask(999, mona)).toThrow(NotFoundError);
      });
    });

    describe('listProjectTasks', () => {
      it('returns only that project’s tasks to a member', () => {
        expect(service.listProjectTasks(PROJECT_ID, karim)).toEqual([karimsTask, omarsTask]);
      });

      it('NFR Security: a user outside the project → 403', () => {
        expect(() => service.listProjectTasks(PROJECT_ID, hany)).toThrow(ForbiddenError);
      });
    });

    describe('listMyTasks', () => {
      it('US1-1: returns only the tasks assigned to the user, from every project', () => {
        expect(service.listMyTasks(karim)).toEqual([karimsTask]);
        expect(service.listMyTasks(hany)).toEqual([otherProjectTask]);
      });

      it('returns an empty list to a user with no tasks', () => {
        expect(service.listMyTasks(mona)).toEqual([]);
      });
    });

    describe('listAssignees', () => {
      it('returns the project’s members (manager included) as id, name and role only', () => {
        expect(service.listAssignees(PROJECT_ID, karim)).toEqual([
          { id: mona.id, name: 'Mona', role: Role.MANAGER },
          { id: karim.id, name: 'Karim', role: Role.MEMBER },
          { id: omar.id, name: 'Omar', role: Role.MEMBER },
        ]);
      });

      it('NFR Security: a user outside the project → 403', () => {
        expect(() => service.listAssignees(PROJECT_ID, hany)).toThrow(ForbiddenError);
      });
    });

    describe('getHistory', () => {
      it('US1-2: returns the task’s status changes oldest first to any project member', () => {
        service.changeStatus({
          taskId: karimsTask.id,
          status: TaskStatus.IN_PROGRESS,
          user: karim,
        });
        service.changeStatus({ taskId: karimsTask.id, status: TaskStatus.DONE, user: karim });
        service.changeStatus({ taskId: omarsTask.id, status: TaskStatus.IN_PROGRESS, user: omar });

        const history = service.getHistory(karimsTask.id, omar);

        expect(history.map(({ oldStatus, newStatus }) => [oldStatus, newStatus])).toEqual([
          [TaskStatus.TO_DO, TaskStatus.IN_PROGRESS],
          [TaskStatus.IN_PROGRESS, TaskStatus.DONE],
        ]);
      });

      it('returns an empty list for a task that never changed', () => {
        expect(service.getHistory(karimsTask.id, mona)).toEqual([]);
      });

      it('NFR Security: a user outside the project → 403', () => {
        expect(() => service.getHistory(karimsTask.id, hany)).toThrow(ForbiddenError);
      });

      it('rejects an unknown task with 404', () => {
        expect(() => service.getHistory(999, mona)).toThrow(NotFoundError);
      });
    });
  });

  describe('getTasks (FR5 filter & sort)', () => {
    const save = (fields) =>
      taskRepository.create({ ...newTask(), status: TaskStatus.TO_DO, ...fields });
    const titles = (list) => list.map((task) => task.title);

    beforeEach(() => {
      save({ title: 'High late', priority: Priority.HIGH, dueDate: '2026-12-01' });
      save({ title: 'High early', priority: Priority.HIGH, dueDate: '2026-11-02' });
      save({
        title: 'Medium done',
        priority: Priority.MEDIUM,
        status: TaskStatus.DONE,
        dueDate: '2026-11-05',
      });
      save({ title: 'Low', priority: Priority.LOW, dueDate: '2026-11-20' });
      save({ title: 'Omar high', assigneeId: omar.id, priority: Priority.HIGH });
    });

    it('US5-1: filter by High → only High priority tasks are shown', () => {
      const tasks = service.getTasks({ priority: Priority.HIGH }, 'asc', karim);

      expect(titles(tasks)).toEqual(['High early', 'High late']);
      expect(tasks.every((task) => task.priority === Priority.HIGH)).toBe(true);
    });

    it('US5-2: sort by due date ascending → the earliest due date appears first', () => {
      expect(titles(service.getTasks({}, 'asc', karim))).toEqual([
        'High early',
        'Medium done',
        'Low',
        'High late',
      ]);
    });

    it('sort by due date descending → the latest due date appears first', () => {
      expect(titles(service.getTasks({}, 'desc', karim))).toEqual([
        'High late',
        'Low',
        'Medium done',
        'High early',
      ]);
    });

    it('filters by status, and by priority and status together', () => {
      expect(titles(service.getTasks({ status: TaskStatus.DONE }, 'asc', karim))).toEqual([
        'Medium done',
      ]);
      expect(
        service.getTasks({ priority: Priority.HIGH, status: TaskStatus.DONE }, 'asc', karim),
      ).toEqual([]);
    });

    it('US5-3: a filter that matches no tasks → an empty list, not an error', () => {
      expect(() => service.getTasks({ priority: Priority.LOW }, 'asc', omar)).not.toThrow();
      expect(service.getTasks({ priority: Priority.LOW }, 'asc', omar)).toEqual([]);
    });

    it('only ever returns the logged-in user’s own tasks', () => {
      expect(titles(service.getTasks({ priority: Priority.HIGH }, 'asc', omar))).toEqual([
        'Omar high',
      ]);
      expect(service.getTasks({}, 'asc', hany)).toEqual([]);
    });

    it('defaults to ascending when no sort order is given', () => {
      expect(titles(service.getTasks({}, undefined, karim))[0]).toBe('High early');
    });

    it('rejects an invalid priority with 400', () => {
      expect(() => service.getTasks({ priority: 'URGENT' }, 'asc', karim)).toThrow(ValidationError);
    });

    it('rejects an invalid status with 400', () => {
      expect(() => service.getTasks({ status: 'IN_REVIEW' }, 'asc', karim)).toThrow(
        ValidationError,
      );
    });

    it('rejects an invalid sort order with 400', () => {
      expect(() => service.getTasks({}, 'sideways', karim)).toThrow(ValidationError);
    });
  });

  describe('updateTask (FR8)', () => {
    let task;

    // A TO_DO task assigned to Karim, with the TASK_ASSIGNED event cleared
    beforeEach(() => {
      task = service.createTask(newTask(), mona);
      eventPublisher.events = [];
    });

    const update = (changes, user = mona, taskId = task.id) =>
      service.updateTask({ taskId, changes, user });

    const expectUnchanged = () => {
      expect(taskRepository.findById(task.id)).toEqual(task);
      expect(eventPublisher.events).toEqual([]);
    };

    it('US8-2 a manager edits title, description, priority and due date → saved and returned', () => {
      const changes = {
        title: 'Design the landing page',
        description: 'Hero only',
        priority: Priority.LOW,
        dueDate: '2026-12-15',
      };

      const updated = update(changes);

      expect(updated).toEqual({ ...task, ...changes });
      expect(taskRepository.findById(task.id)).toEqual(updated);
    });

    it('US8-2 only the fields that are sent change', () => {
      const updated = update({ priority: Priority.LOW });

      expect(updated).toEqual({ ...task, priority: Priority.LOW });
    });

    it('US8-2 status and project cannot be changed by editing (status has its own rule)', () => {
      const updated = update({ title: 'Renamed', status: TaskStatus.DONE, projectId: 99 });

      expect(updated).toEqual({ ...task, title: 'Renamed' });
    });

    it('US8-2 the title is saved trimmed', () => {
      expect(update({ title: '  Renamed  ' }).title).toBe('Renamed');
    });

    // Equivalence partitioning + boundary values on the title length (max 200 characters)
    it.each([
      ['empty (invalid)', '', ValidationError],
      ['only spaces (invalid)', '   ', ValidationError],
      ['1 character (lower boundary)', 'A', null],
      ['200 characters (upper boundary)', 'A'.repeat(200), null],
      ['201 characters (just over)', 'A'.repeat(201), ValidationError],
    ])('US8-2 title %s', (_case, title, error) => {
      if (error) {
        expect(() => update({ title })).toThrow(error);
        expectUnchanged();
        return;
      }
      expect(update({ title }).title).toBe(title);
    });

    // Equivalence partitioning + boundary values on the due date (a real YYYY-MM-DD day)
    it.each([
      ['a normal day', '2026-12-31', null],
      ['the last day of February (boundary)', '2026-02-28', null],
      ['29 February in a leap year (boundary)', '2028-02-29', null],
      ['29 February in a non-leap year (just over)', '2026-02-29', ValidationError],
      ['month 13 (just over)', '2026-13-01', ValidationError],
      ['words instead of a date', 'tomorrow', ValidationError],
      ['an empty string', '', ValidationError],
    ])('US8-2 due date: %s', (_case, dueDate, error) => {
      if (error) {
        expect(() => update({ dueDate })).toThrow(error);
        expectUnchanged();
        return;
      }
      expect(update({ dueDate }).dueDate).toBe(dueDate);
    });

    it.each([
      ['a priority that is not LOW/MEDIUM/HIGH', { priority: 'URGENT' }],
      ['a description that is not text', { description: { a: 1 } }],
    ])('US8-2 rejects %s with 400 (validated like create)', (_case, changes) => {
      expect(() => update(changes)).toThrow(ValidationError);
      expectUnchanged();
    });

    it('US8-2 create uses the same title rule: 201 characters → 400', () => {
      expect(() => service.createTask(newTask({ title: 'A'.repeat(201) }), mona)).toThrow(
        ValidationError,
      );
    });

    // Decision table: who asks × does the task exist → result (404 is checked before 403)
    it.each([
      { who: 'manager', user: mona, exists: true, expected: 'ok' },
      { who: 'assignee (member)', user: karim, exists: true, expected: ForbiddenError },
      { who: 'other member', user: omar, exists: true, expected: ForbiddenError },
      { who: 'non-member', user: hany, exists: true, expected: ForbiddenError },
      { who: 'manager', user: mona, exists: false, expected: NotFoundError },
      { who: 'non-member', user: hany, exists: false, expected: NotFoundError },
    ])('US8-2 $who edits, task exists = $exists', ({ user, exists, expected }) => {
      const taskId = exists ? task.id : 999;

      if (expected === 'ok') {
        expect(update({ title: 'Renamed' }, user, taskId).title).toBe('Renamed');
        return;
      }
      expect(() => update({ title: 'Renamed' }, user, taskId)).toThrow(expected);
      expectUnchanged();
    });

    it('US8-2 AC3 a member gets 403 with a clear message', () => {
      expect(() => update({ title: 'Renamed' }, karim)).toThrow(
        new ForbiddenError('Only a project manager can edit tasks'),
      );
    });

    it('US8-2 AC2 a new assignee gets TASK_ASSIGNED with the updated task', () => {
      const updated = update({ assigneeId: omar.id });

      expect(updated.assigneeId).toBe(omar.id);
      expect(eventPublisher.events.map((event) => event.type)).toEqual([
        EventNames.TASK_UPDATED,
        EventNames.TASK_ASSIGNED,
      ]);
      expect(eventPublisher.events[0]).toMatchObject({
        task: updated,
        previousTask: task,
        changes: { assigneeId: omar.id },
        actorId: mona.id,
      });
      expect(eventPublisher.events[1]).toMatchObject({ task: updated, actorId: mona.id });
    });

    it.each([
      ['the assignee is not changed', { title: 'Renamed' }],
      ['the same assignee is sent again', { assigneeId: karim.id }],
    ])('US8-2 no TASK_ASSIGNED when %s', (_case, changes) => {
      update(changes);

      expect(eventPublisher.events.map((event) => event.type)).not.toContain(
        EventNames.TASK_ASSIGNED,
      );
    });

    it('US8-2 an assignee outside the project → 400, nothing saved', () => {
      expect(() => update({ assigneeId: hany.id })).toThrow(
        new ValidationError('The assignee must be a member of the project'),
      );
      expectUnchanged();
    });
  });

  describe('deleteTask (FR8)', () => {
    let task;

    // A TO_DO task assigned to Karim
    beforeEach(() => {
      task = service.createTask(newTask(), mona);
    });

    it('US8-3 a manager deletes a task → it is gone', () => {
      service.deleteTask(task.id, mona);

      expect(taskRepository.findById(task.id)).toBeNull();
    });

    // Decision table: who asks × does the task exist → result (404 is checked before 403)
    it.each([
      { who: 'manager', user: mona, exists: true, expected: 'ok' },
      { who: 'assignee (member)', user: karim, exists: true, expected: ForbiddenError },
      { who: 'other member', user: omar, exists: true, expected: ForbiddenError },
      { who: 'non-member', user: hany, exists: true, expected: ForbiddenError },
      { who: 'manager', user: mona, exists: false, expected: NotFoundError },
      { who: 'non-member', user: hany, exists: false, expected: NotFoundError },
    ])('US8-3 $who deletes, task exists = $exists', ({ user, exists, expected }) => {
      const taskId = exists ? task.id : 999;

      if (expected === 'ok') {
        service.deleteTask(taskId, user);
        expect(taskRepository.findById(task.id)).toBeNull();
        return;
      }
      expect(() => service.deleteTask(taskId, user)).toThrow(expected);
      expect(taskRepository.findById(task.id)).toEqual(task);
    });

    it('US8-3 a member gets 403 with a clear message', () => {
      expect(() => service.deleteTask(task.id, karim)).toThrow(
        new ForbiddenError('Only a project manager can delete tasks'),
      );
    });

    it('US8-3 deleting the same task twice → 404 the second time', () => {
      service.deleteTask(task.id, mona);

      expect(() => service.deleteTask(task.id, mona)).toThrow(
        new NotFoundError(`Task ${task.id} not found`),
      );
    });
  });
});
