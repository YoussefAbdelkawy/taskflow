// FR9 activity feed and NFR9 observer failure isolation through the real app and SQLite.
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

const PASSWORD = 'secret123';

function addTeam(container) {
  const { user, project, session } = container.repositories;
  const passwordHash = container.passwordHasher.hash(PASSWORD);
  const mona = user.create({ name: 'Mona', email: 'mona@taskflow.test', passwordHash });
  const karim = user.create({ name: 'Karim', email: 'karim@taskflow.test', passwordHash });
  const hany = user.create({ name: 'Hany', email: 'hany@taskflow.test', passwordHash });
  const website = project.create({ name: 'Website', description: '', startDate: '2026-10-01' });
  project.addMember({ projectId: website.id, userId: mona.id, role: 'MANAGER' });
  project.addMember({ projectId: website.id, userId: karim.id, role: 'MEMBER' });
  return {
    mona,
    karim,
    website,
    auth: {
      mona: `Bearer ${session.create(mona.id)}`,
      karim: `Bearer ${session.create(karim.id)}`,
      hany: `Bearer ${session.create(hany.id)}`,
    },
  };
}

describe('activity feed (FR9)', () => {
  let container;
  let app;
  let team;
  let website;
  let auth;

  const newTask = (title) => ({
    projectId: website.id,
    title,
    description: '',
    assigneeId: team.karim.id,
    dueDate: '2030-01-01',
    priority: 'MEDIUM',
  });

  const createTask = (title) => container.services.task.createTask(newTask(title), team.mona);

  beforeEach(() => {
    container = createContainer({ databasePath: ':memory:' });
    ({ auth, website, ...team } = addTeam(container));
    app = createApp(container);
  });

  afterEach(() => container.db.close());

  it('US9-1 returns newest project and task activity with who, what and when', async () => {
    const prerequisite = createTask('Prepare the design');
    const task = createTask('Build the home page');
    container.services.task.changeStatus({
      taskId: task.id,
      status: 'IN_PROGRESS',
      user: team.karim,
    });
    container.services.dependency.addDependency({
      taskId: task.id,
      dependsOnId: prerequisite.id,
      user: team.mona,
    });
    container.services.dependency.removeDependency({
      taskId: task.id,
      dependsOnId: prerequisite.id,
      user: team.mona,
    });

    const projectFeed = await request(app)
      .get(`/api/projects/${website.id}/activity`)
      .set('Authorization', auth.karim);
    const taskFeed = await request(app)
      .get(`/api/tasks/${task.id}/activity`)
      .set('Authorization', auth.karim);

    expect(projectFeed.status).toBe(200);
    expect(projectFeed.body.items.map(({ summary }) => summary)).toEqual([
      'Removed “Prepare the design” as a prerequisite for “Build the home page”',
      'Added “Prepare the design” as a prerequisite for “Build the home page”',
      'Moved “Build the home page” from To do to In progress',
      'Created task “Build the home page”',
      'Created task “Prepare the design”',
    ]);
    expect(projectFeed.body).toMatchObject({
      page: 1,
      pageSize: 20,
      hasPrevious: false,
      hasNext: false,
    });
    expect(projectFeed.body.items[0]).toMatchObject({
      actorName: 'Mona',
      taskId: task.id,
      occurredAt: expect.stringMatching(/Z$/),
    });
    expect(taskFeed.body.items.map(({ summary }) => summary)).toEqual([
      'Removed “Prepare the design” as a prerequisite for “Build the home page”',
      'Added “Prepare the design” as a prerequisite for “Build the home page”',
      'Moved “Build the home page” from To do to In progress',
      'Created task “Build the home page”',
    ]);
  });

  it('US9-1 paginates newest first at exactly 20 entries per page', async () => {
    for (let index = 1; index <= 22; index += 1) createTask(`Task ${index}`);

    const first = await request(app)
      .get(`/api/projects/${website.id}/activity?page=1`)
      .set('Authorization', auth.mona);
    const second = await request(app)
      .get(`/api/projects/${website.id}/activity?page=2`)
      .set('Authorization', auth.mona);

    expect(first.body.items).toHaveLength(20);
    expect(first.body.items[0].summary).toBe('Created task “Task 22”');
    expect(first.body.hasNext).toBe(true);
    expect(second.body.items).toHaveLength(2);
    expect(second.body.items[0].summary).toBe('Created task “Task 2”');
    expect(second.body.hasPrevious).toBe(true);
    expect(second.body.hasNext).toBe(false);
  });

  it('US9-1 only project members can read activity and invalid pages are rejected', async () => {
    const task = createTask('Member work');
    const forbiddenProject = await request(app)
      .get(`/api/projects/${website.id}/activity`)
      .set('Authorization', auth.hany);
    const forbiddenTask = await request(app)
      .get(`/api/tasks/${task.id}/activity`)
      .set('Authorization', auth.hany);
    const invalidPage = await request(app)
      .get(`/api/projects/${website.id}/activity?page=0`)
      .set('Authorization', auth.mona);
    const unauthenticated = await request(app).get(`/api/projects/${website.id}/activity`);

    expect(forbiddenProject.status).toBe(403);
    expect(forbiddenTask.status).toBe(403);
    expect(invalidPage.status).toBe(400);
    expect(unauthenticated.status).toBe(401);
  });

  it('NFR9 an activity write failure does not stop a task status change', async () => {
    const task = createTask('Task with activity');
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(container.repositories.taskActivity, 'create').mockImplementation(() => {
      throw new Error('Activity storage is unavailable');
    });

    const response = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', auth.karim)
      .send({ status: 'IN_PROGRESS' });
    const saved = await request(app).get(`/api/tasks/${task.id}`).set('Authorization', auth.karim);

    expect(response.status).toBe(200);
    expect(saved.body.status).toBe('IN_PROGRESS');
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
