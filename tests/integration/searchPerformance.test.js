// NFR11 Performance (FR11): search over 500 tasks answers in under 300 ms.
// Real app, real SQLite (':memory:'), timed through HTTP like the browser would ask.
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

const TASK_COUNT = 500;
const LIMIT_MS = 300;
const PASSWORD = 'secret123';

describe('NFR11 search over 500 tasks', () => {
  let app;
  let token;

  beforeAll(async () => {
    const container = createContainer({ databasePath: ':memory:' });
    const { user, project, task } = container.repositories;
    const karim = user.create({
      name: 'Karim',
      email: 'karim@taskflow.test',
      passwordHash: container.passwordHasher.hash(PASSWORD),
    });
    const website = project.create({ name: 'Website', description: '', startDate: '2026-01-01' });
    project.addMember({ projectId: website.id, userId: karim.id, role: 'MEMBER' });
    for (let index = 0; index < TASK_COUNT; index += 1) {
      task.create({
        projectId: website.id,
        assigneeId: karim.id,
        title: `Task ${index} ${index % 2 ? 'report' : 'design'}`,
        description: '',
        status: 'TO_DO',
        priority: 'MEDIUM',
        dueDate: '2026-12-01',
      });
    }
    app = createApp(container);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'karim@taskflow.test', password: PASSWORD });
    token = `Bearer ${login.body.token}`;
  });

  const timedGet = async (url) => {
    const start = performance.now();
    const response = await request(app).get(url).set('Authorization', token);
    return { response, elapsed: performance.now() - start };
  };

  it('NFR11 GET /api/search over 500 tasks answers in under 300 ms', async () => {
    const { response, elapsed } = await timedGet('/api/search?q=report');

    expect(response.status).toBe(200);
    expect(response.body.tasks.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(LIMIT_MS);
  });

  it('NFR11 GET /api/tasks?q= (My tasks search, one page) over 500 tasks answers in under 300 ms', async () => {
    const { response, elapsed } = await timedGet('/api/tasks?q=report&sort=desc&page=2');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(20);
    expect(Number(response.headers['x-total-count'])).toBe(TASK_COUNT / 2);
    expect(elapsed).toBeLessThan(LIMIT_MS);
  });

  it('NFR11 a search that matches nothing still scans all 500 tasks in under 300 ms', async () => {
    const { response, elapsed } = await timedGet('/api/search?q=nothing-matches-this');

    expect(response.body.tasks).toEqual([]);
    expect(elapsed).toBeLessThan(LIMIT_MS);
  });
});
