// FR10 (US10-1, US10-2, NFR10): the membership and aggregate queries of ProjectRepository
// against a real SQLite database in memory.
const { createRepositories, userData, projectData, taskData } = require('./helpers');

describe('ProjectRepository FR10', () => {
  let db;
  let projects;
  let tasks;
  let website;
  let mona;
  let karim;
  let omar;

  const join = (user, role, projectId = website.id) =>
    projects.addMember({ projectId, userId: user.id, role });
  const addTask = (assignee, status, projectId = website.id) =>
    tasks.create(taskData({ projectId, assigneeId: assignee.id, status }));
  const assigneeOf = (task) => tasks.findById(task.id).assigneeId;
  const roleOf = (user) => projects.findMemberRole({ projectId: website.id, userId: user.id });
  // A transaction left open would make the next BEGIN fail
  const expectNoOpenTransaction = () =>
    expect(() => {
      db.exec('BEGIN');
      db.exec('ROLLBACK');
    }).not.toThrow();

  beforeEach(() => {
    let users;
    ({ db, users, projects, tasks } = createRepositories());
    mona = users.create({ ...userData('mona@taskflow.test'), name: 'Mona' });
    karim = users.create({ ...userData('karim@taskflow.test'), name: 'Karim' });
    omar = users.create({ ...userData('omar@taskflow.test'), name: 'Omar' });
    website = projects.create(projectData());
    join(mona, 'MANAGER');
    join(karim, 'MEMBER');
    join(omar, 'MEMBER');
  });

  it('US10-1 removeMember deletes one membership and says whether it existed', () => {
    expect(projects.removeMember({ projectId: website.id, userId: omar.id })).toBe(true);
    expect(projects.removeMember({ projectId: website.id, userId: omar.id })).toBe(false);
    expect(roleOf(omar)).toBeNull();
    expect(roleOf(karim)).toBe('MEMBER');
  });

  it('US10-1 AC3 countManagers counts only this project’s managers', () => {
    const shop = projects.create({ ...projectData(), name: 'Shop' });
    join(karim, 'MANAGER', shop.id);

    expect(projects.countManagers(website.id)).toBe(1);
    join(omar, 'MANAGER', shop.id);
    expect(projects.countManagers(shop.id)).toBe(2);
    expect(projects.countManagers(999)).toBe(0);
  });

  it('US10-1 AC2 unassignOpenTasks clears the assignee of open tasks only, in this project only', () => {
    const todo = addTask(omar, 'TO_DO');
    const started = addTask(omar, 'IN_PROGRESS');
    const done = addTask(omar, 'DONE');
    const karims = addTask(karim, 'TO_DO');
    const shop = projects.create({ ...projectData(), name: 'Shop' });
    const elsewhere = addTask(omar, 'TO_DO', shop.id);

    expect(projects.unassignOpenTasks({ projectId: website.id, userId: omar.id })).toBe(2);
    expect(assigneeOf(todo)).toBeNull();
    expect(assigneeOf(started)).toBeNull();
    expect(assigneeOf(done)).toBe(omar.id);
    expect(assigneeOf(karims)).toBe(karim.id);
    expect(assigneeOf(elsewhere)).toBe(omar.id);
  });

  it('NFR10 runInTransaction keeps every write when the work succeeds and returns its result', () => {
    const task = addTask(omar, 'TO_DO');

    const result = projects.runInTransaction(() => {
      const count = projects.unassignOpenTasks({ projectId: website.id, userId: omar.id });
      projects.removeMember({ projectId: website.id, userId: omar.id });
      return count;
    });

    expect(result).toBe(1);
    expect(assigneeOf(task)).toBeNull();
    expect(roleOf(omar)).toBeNull();
    expectNoOpenTransaction();
  });

  it('NFR10 runInTransaction undoes every write when the work throws, then rethrows', () => {
    const task = addTask(omar, 'TO_DO');

    expect(() =>
      projects.runInTransaction(() => {
        projects.unassignOpenTasks({ projectId: website.id, userId: omar.id });
        projects.removeMember({ projectId: website.id, userId: omar.id });
        throw new Error('disk full');
      }),
    ).toThrow('disk full');

    expect(assigneeOf(task)).toBe(omar.id); // the unassign was rolled back
    expect(roleOf(omar)).toBe('MEMBER'); // and so was the removal
    expectNoOpenTransaction();
  });

  it('US10-2 AC1 findTaskCounts counts every task and the Done ones (0 and 0 when empty)', () => {
    expect(projects.findTaskCounts(website.id)).toEqual({ taskCount: 0, doneCount: 0 });

    addTask(omar, 'TO_DO');
    addTask(omar, 'IN_PROGRESS');
    addTask(karim, 'DONE');
    const shop = projects.create({ ...projectData(), name: 'Shop' });
    addTask(karim, 'DONE', shop.id);

    expect(projects.findTaskCounts(website.id)).toEqual({ taskCount: 3, doneCount: 1 });
  });

  it('US10-2 AC2 findMemberSummaries lists every member with role and open-task count', () => {
    addTask(omar, 'TO_DO');
    addTask(omar, 'IN_PROGRESS');
    addTask(omar, 'DONE');
    const shop = projects.create({ ...projectData(), name: 'Shop' });
    addTask(karim, 'TO_DO', shop.id); // another project's task does not count

    expect(projects.findMemberSummaries(website.id)).toEqual([
      { userId: mona.id, name: 'Mona', role: 'MANAGER', openTaskCount: 0 },
      { userId: karim.id, name: 'Karim', role: 'MEMBER', openTaskCount: 0 },
      { userId: omar.id, name: 'Omar', role: 'MEMBER', openTaskCount: 2 },
    ]);
  });
});
