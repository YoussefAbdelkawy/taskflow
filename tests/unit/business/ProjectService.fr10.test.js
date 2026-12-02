// FR10 (US10-1, US10-2, NFR10): ProjectService with in-memory repositories and the real
// AuthorizationService, all passed in through the constructor (dependency injection), so no
// SQLite is needed. The SQL versions are tested in tests/integration.
const ProjectService = require('../../../src/business/services/ProjectService');
const AuthorizationService = require('../../../src/business/services/AuthorizationService');
const {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} = require('../../../src/business/errors/AppError');
const { Role, TaskStatus } = require('../../../src/domain/enums');
const {
  InMemoryTaskRepository,
  InMemoryUserRepository,
} = require('../helpers/inMemoryRepositories');
const {
  InMemoryProjectRepositoryWithTasks,
} = require('../helpers/inMemoryProjectRepositoryWithTasks');

const mona = { id: 1, name: 'Mona' }; // manager
const karim = { id: 2, name: 'Karim' }; // member
const omar = { id: 3, name: 'Omar' }; // member
const sara = { id: 4, name: 'Sara' }; // a second manager, only where a row needs one
const hany = { id: 5, name: 'Hany' }; // in no project
const users = [mona, karim, omar, sara, hany];

describe('ProjectService FR10 (in-memory repositories)', () => {
  let taskRepository;
  let projectRepository;
  let service;
  let website;

  const addTask = (assignee, status, projectId = website.id) =>
    taskRepository.create({
      projectId,
      assigneeId: assignee.id,
      title: `${assignee.name} ${status}`,
      status,
      priority: 'MEDIUM',
      dueDate: '2026-12-10',
    });

  beforeEach(() => {
    taskRepository = new InMemoryTaskRepository();
    projectRepository = new InMemoryProjectRepositoryWithTasks({ users, taskRepository });
    service = new ProjectService({
      projectRepository,
      userRepository: new InMemoryUserRepository(),
      authorizationService: new AuthorizationService({ projectRepository }),
    });
    website = projectRepository.create({
      name: 'Website',
      description: 'Relaunch',
      startDate: '2026-11-05',
    });
    projectRepository.addMember({ projectId: website.id, userId: mona.id, role: Role.MANAGER });
    projectRepository.addMember({ projectId: website.id, userId: karim.id, role: Role.MEMBER });
    projectRepository.addMember({ projectId: website.id, userId: omar.id, role: Role.MEMBER });
  });

  describe('updateProject (US10-1)', () => {
    const update = (changes, user = mona, projectId = website.id) =>
      service.updateProject({ projectId, changes }, user);
    const expectUnchanged = () => expect(projectRepository.findById(website.id)).toEqual(website);

    it('US10-1 a manager renames the project and edits its description → saved and returned', () => {
      const updated = update({ name: 'Website 2.0', description: 'The second launch' });

      expect(updated).toEqual({
        ...website,
        name: 'Website 2.0',
        description: 'The second launch',
      });
      expect(projectRepository.findById(website.id)).toEqual(updated);
    });

    it('US10-1 only the fields that are sent change', () => {
      expect(update({ description: 'New text' })).toEqual({ ...website, description: 'New text' });
      expect(update({ name: 'Shop' })).toEqual({
        ...website,
        name: 'Shop',
        description: 'New text',
      });
    });

    it('US10-1 the name and description are saved trimmed', () => {
      expect(update({ name: '  Shop  ', description: '  Online  ' })).toMatchObject({
        name: 'Shop',
        description: 'Online',
      });
    });

    it('US10-1 the start date cannot be changed by editing', () => {
      expect(update({ name: 'Shop', startDate: '2030-01-01' }).startDate).toBe(website.startDate);
    });

    it('US10-1 an edit with neither a name nor a description → 400, nothing saved', () => {
      expect(() => update({})).toThrow(
        new ValidationError('Send a new name or description to update the project'),
      );
      expectUnchanged();
    });

    // Equivalence partitioning + boundary values on the name length (1–100 after trimming)
    it.each([
      ['empty', '', 'Project name is required'],
      ['only spaces', '   ', 'Project name is required'],
      ['not text', 42, 'Project name is required'],
      ['1 character (shortest valid)', 'A', null],
      ['100 characters (longest valid)', 'A'.repeat(100), null],
      ['101 characters', 'A'.repeat(101), 'Project name must be at most 100 characters'],
      ['100 characters plus spaces around them', `  ${'A'.repeat(100)}  `, null],
    ])('US10-1 name %s', (_case, name, error) => {
      if (error) {
        expect(() => update({ name })).toThrow(new ValidationError(error));
        expectUnchanged();
        return;
      }
      expect(update({ name }).name).toBe(name.trim());
    });

    // Equivalence partitioning + boundary values on the description (optional, 0–1000)
    it.each([
      ['empty (allowed: a project may have no description)', '', null],
      ['1000 characters (longest valid)', 'd'.repeat(1000), null],
      ['1001 characters', 'd'.repeat(1001), 'Project description must be at most 1000 characters'],
      ['not text', 7, 'Project description must be text'],
    ])('US10-1 description %s', (_case, description, error) => {
      if (error) {
        expect(() => update({ description })).toThrow(new ValidationError(error));
        expectUnchanged();
        return;
      }
      expect(update({ description }).description).toBe(description);
    });

    it('US10-1 create uses the same name rule: 101 characters → 400', () => {
      expect(() => service.createProject({ name: 'A'.repeat(101) }, mona)).toThrow(
        new ValidationError('Project name must be at most 100 characters'),
      );
    });

    // Decision table (NFR10): who asks × does the project exist → result (404 before 403)
    it.each([
      { who: 'manager', user: mona, exists: true, expected: 'ok' },
      { who: 'member', user: karim, exists: true, expected: ForbiddenError },
      { who: 'non-member', user: hany, exists: true, expected: ForbiddenError },
      { who: 'manager', user: mona, exists: false, expected: NotFoundError },
      { who: 'non-member', user: hany, exists: false, expected: NotFoundError },
    ])('NFR10 US10-1 $who renames, project exists = $exists', ({ user, exists, expected }) => {
      const projectId = exists ? website.id : 999;

      if (expected === 'ok') {
        expect(update({ name: 'Renamed' }, user, projectId).name).toBe('Renamed');
        return;
      }
      expect(() => update({ name: 'Renamed' }, user, projectId)).toThrow(expected);
      expectUnchanged();
    });

    it('US10-1 a member gets 403 with a clear message', () => {
      expect(() => update({ name: 'Renamed' }, karim)).toThrow(
        new ForbiddenError('Only a project manager can change the project'),
      );
    });
  });

  describe('removeMember (US10-1, NFR10)', () => {
    const remove = (userId, user = mona, projectId = website.id) =>
      service.removeMember({ projectId, userId }, user);
    const roleOf = (user) =>
      projectRepository.findMemberRole({ projectId: website.id, userId: user.id });

    it('US10-1 a manager removes a member → the membership is gone', () => {
      expect(remove(karim.id)).toEqual({
        projectId: website.id,
        userId: karim.id,
        unassignedTaskCount: 0,
      });
      expect(roleOf(karim)).toBeNull();
      expect(roleOf(omar)).toBe(Role.MEMBER);
    });

    it('US10-1 AC2 the member’s open tasks in this project are unassigned; Done ones keep them', () => {
      const todo = addTask(omar, TaskStatus.TO_DO);
      const started = addTask(omar, TaskStatus.IN_PROGRESS);
      const done = addTask(omar, TaskStatus.DONE);
      const karimsTask = addTask(karim, TaskStatus.TO_DO);
      const otherProject = projectRepository.create({ name: 'Shop', description: '' });
      const elsewhere = addTask(omar, TaskStatus.TO_DO, otherProject.id);

      expect(remove(omar.id).unassignedTaskCount).toBe(2);

      const assigneeOf = (task) => taskRepository.findById(task.id).assigneeId;
      expect(assigneeOf(todo)).toBeNull();
      expect(assigneeOf(started)).toBeNull();
      expect(assigneeOf(done)).toBe(omar.id); // history of who did the work stays
      expect(assigneeOf(karimsTask)).toBe(karim.id);
      expect(assigneeOf(elsewhere)).toBe(omar.id); // only this project's tasks
    });

    it('NFR10 unassigning the tasks and removing the membership run in one transaction', () => {
      addTask(omar, TaskStatus.TO_DO);
      const seen = [];
      const record = (name, method) => (input) => {
        seen.push({ name, insideTransaction: projectRepository.openTransactions > 0 });
        return method.call(projectRepository, input);
      };
      projectRepository.unassignOpenTasks = record('unassign', projectRepository.unassignOpenTasks);
      projectRepository.removeMember = record('remove', projectRepository.removeMember);

      remove(omar.id);

      expect(seen).toEqual([
        { name: 'unassign', insideTransaction: true },
        { name: 'remove', insideTransaction: true },
      ]);
    });

    it('NFR10 an error inside the transaction is passed on (the SQL repository rolls back)', () => {
      projectRepository.removeMember = () => {
        throw new Error('disk full');
      };

      expect(() => remove(omar.id)).toThrow('disk full');
      expect(projectRepository.openTransactions).toBe(0);
    });

    it('US10-1 AC3 the last manager cannot be removed → 409 with a clear message', () => {
      expect(() => remove(mona.id)).toThrow(
        new ConflictError(
          'A project needs at least one manager. Make someone else a manager first',
        ),
      );
      expect(roleOf(mona)).toBe(Role.MANAGER);
    });

    it.each([
      ['not a number', Number('abc')],
      ['zero', 0],
      ['a fraction', 1.5],
    ])('US10-1 a user id that is %s → 400', (_case, userId) => {
      expect(() => remove(userId)).toThrow(
        new ValidationError('User id must be a positive whole number'),
      );
    });

    // Decision table (NFR10): actor role × target role × is the target the last manager.
    // Checked in this order: project exists (404), actor is a manager (403), target is a
    // member (404), target is not the last manager (409).
    it.each([
      { actor: 'manager', target: 'member', managers: 1, expected: 'ok' },
      { actor: 'manager', target: 'other manager', managers: 2, expected: 'ok' },
      { actor: 'manager', target: 'self', managers: 2, expected: 'ok' },
      { actor: 'manager', target: 'self', managers: 1, expected: ConflictError },
      { actor: 'manager', target: 'non-member', managers: 1, expected: NotFoundError },
      { actor: 'member', target: 'member', managers: 1, expected: ForbiddenError },
      { actor: 'member', target: 'self', managers: 1, expected: ForbiddenError },
      { actor: 'member', target: 'manager', managers: 1, expected: ForbiddenError },
      { actor: 'non-member', target: 'member', managers: 1, expected: ForbiddenError },
      { actor: 'manager', target: 'missing project', managers: 1, expected: NotFoundError },
    ])(
      'NFR10 US10-1 $actor removes $target (managers: $managers)',
      ({ actor, target, managers, expected }) => {
        if (managers === 2) {
          projectRepository.addMember({
            projectId: website.id,
            userId: sara.id,
            role: Role.MANAGER,
          });
        }
        const actors = { manager: mona, member: karim, 'non-member': hany };
        const targets = {
          member: omar,
          'other manager': sara,
          self: actors[actor],
          manager: mona,
          'non-member': hany,
          'missing project': omar,
        };
        const user = actors[actor];
        const targetUser = targets[target];
        const projectId = target === 'missing project' ? 999 : website.id;
        const before = projectRepository.members.length;

        if (expected === 'ok') {
          remove(targetUser.id, user, projectId);
          expect(roleOf(targetUser)).toBeNull();
          return;
        }
        expect(() => remove(targetUser.id, user, projectId)).toThrow(expected);
        expect(projectRepository.members).toHaveLength(before);
      },
    );

    it('US10-1 a member gets 403 with a clear message', () => {
      expect(() => remove(omar.id, karim)).toThrow(
        new ForbiddenError('Only a project manager can remove members'),
      );
    });

    it('US10-1 removing someone who is not a member → 404 with a clear message', () => {
      expect(() => remove(hany.id)).toThrow(
        new NotFoundError(`User ${hany.id} is not a member of this project`),
      );
    });
  });

  describe('project overview (US10-2)', () => {
    it('US10-2 AC1 progress = Done ÷ all, with the open-task count', () => {
      addTask(omar, TaskStatus.TO_DO);
      addTask(omar, TaskStatus.IN_PROGRESS);
      addTask(omar, TaskStatus.DONE);
      addTask(karim, TaskStatus.TO_DO);

      expect(service.getOverview(website.id, karim)).toMatchObject({
        ...website,
        taskCount: 4,
        doneCount: 1,
        openTaskCount: 3,
        progress: 25,
      });
    });

    it('US10-2 AC1 an empty project shows 0 % and no open tasks', () => {
      expect(service.getOverview(website.id, mona)).toMatchObject({
        taskCount: 0,
        doneCount: 0,
        openTaskCount: 0,
        progress: 0,
      });
    });

    it('US10-2 AC2 every member is listed with their role and their own open-task count', () => {
      addTask(omar, TaskStatus.TO_DO);
      addTask(omar, TaskStatus.DONE);

      expect(service.getOverview(website.id, mona).members).toEqual([
        { id: mona.id, name: 'Mona', role: Role.MANAGER, openTaskCount: 0 },
        { id: karim.id, name: 'Karim', role: Role.MEMBER, openTaskCount: 0 },
        { id: omar.id, name: 'Omar', role: Role.MEMBER, openTaskCount: 1 },
      ]);
    });

    // Decision table: who asks × does the project exist → result (404 before 403)
    it.each([
      { who: 'manager', user: mona, exists: true, expected: 'ok' },
      { who: 'member', user: karim, exists: true, expected: 'ok' },
      { who: 'non-member', user: hany, exists: true, expected: ForbiddenError },
      { who: 'member', user: karim, exists: false, expected: NotFoundError },
    ])('US10-2 $who opens the overview, project exists = $exists', ({ user, exists, expected }) => {
      const projectId = exists ? website.id : 999;

      if (expected === 'ok') {
        expect(service.getOverview(projectId, user).id).toBe(website.id);
        return;
      }
      expect(() => service.getOverview(projectId, user)).toThrow(expected);
    });

    it('US10-2 AC3 the projects list carries the same progress, counts and members', () => {
      addTask(karim, TaskStatus.DONE);
      addTask(karim, TaskStatus.TO_DO);
      projectRepository.create({ name: 'Not mine', description: '' });

      const [listed, ...others] = service.listMyProjects(karim);

      expect(others).toEqual([]);
      expect(listed).toEqual(service.getOverview(website.id, karim));
      expect(listed.progress).toBe(50);
    });
  });
});
