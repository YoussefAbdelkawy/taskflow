// FR11 US11-2 through the real app: GET /api/tasks gains q, page and pageSize. The body stays
// an array (FR5 clients keep working) and the total is in the X-Total-Count header.
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

const PASSWORD = 'secret123';
const TASK_COUNT = 25;

describe('GET /api/tasks with search and pages (FR11 US11-2)', () => {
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
    const website = project.create({ name: 'Website', description: '', startDate: '2026-10-01' });
    project.addMember({ projectId: website.id, userId: karim.id, role: 'MEMBER' });
    // Due 1..25 December; every fifth one is a HIGH "Report", the rest MEDIUM "Design"
    for (let day = 1; day <= TASK_COUNT; day += 1) {
      const isReport = day % 5 === 0;
      task.create({
        projectId: website.id,
        assigneeId: karim.id,
        title: `${isReport ? 'Report' : 'Design'} ${day}`,
        description: '',
        status: 'TO_DO',
        priority: isReport ? 'HIGH' : 'MEDIUM',
        dueDate: `2026-12-${String(day).padStart(2, '0')}`,
      });
    }
    app = createApp(container);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'karim@taskflow.test', password: PASSWORD });
    token = `Bearer ${login.body.token}`;
  });

  const getTasks = (query = '') =>
    request(app).get(`/api/tasks${query}`).set('Authorization', token);
  const titles = (response) => response.body.map((task) => task.title);
  const totalOf = (response) => Number(response.headers['x-total-count']);

  it('US11-2 AC2 with no paging: an array of the first 20 and X-Total-Count = 25', async () => {
    const response = await getTasks();

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body).toHaveLength(20);
    expect(totalOf(response)).toBe(TASK_COUNT);
    expect(titles(response)[0]).toBe('Design 1');
  });

  it('US11-2 AC2 page=2 returns the last 5, still with the total', async () => {
    const response = await getTasks('?page=2');

    expect(titles(response)).toEqual([
      'Design 21',
      'Design 22',
      'Design 23',
      'Design 24',
      'Report 25',
    ]);
    expect(totalOf(response)).toBe(TASK_COUNT);
  });

  it('US11-2 AC1 q is case-insensitive and the total counts only the matches', async () => {
    const response = await getTasks('?q=rEpOrT');

    expect(titles(response)).toEqual([
      'Report 5',
      'Report 10',
      'Report 15',
      'Report 20',
      'Report 25',
    ]);
    expect(totalOf(response)).toBe(5);
  });

  it('US11-2 AC3 search, filters, sort and paging work together', async () => {
    const response = await getTasks(
      '?q=report&priority=HIGH&status=TO_DO&sort=desc&page=2&pageSize=2',
    );

    expect(titles(response)).toEqual(['Report 15', 'Report 10']);
    expect(totalOf(response)).toBe(5);
  });

  it('US11-2 empty values (the page\'s "All" and a cleared search box) mean "not given"', async () => {
    const response = await getTasks('?q=&priority=&status=&page=&pageSize=');

    expect(response.body).toHaveLength(20);
    expect(totalOf(response)).toBe(TASK_COUNT);
  });

  it('US11-2 a page past the end → 200 with [] and the total, so the page can step back', async () => {
    const response = await getTasks('?page=9');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
    expect(totalOf(response)).toBe(TASK_COUNT);
  });

  it('US5-3 a search that matches nothing → 200 with [] and X-Total-Count 0', async () => {
    const response = await getTasks('?q=nothing');

    expect(response.body).toEqual([]);
    expect(totalOf(response)).toBe(0);
  });

  it.each([
    ['?page=0', 'Page must be a whole number of at least 1'],
    ['?page=abc', 'Page must be a whole number of at least 1'],
    ['?page=1.5', 'Page must be a whole number of at least 1'],
    ['?pageSize=0', 'Page size must be a whole number from 1 to 100'],
    ['?pageSize=101', 'Page size must be a whole number from 1 to 100'],
    [`?q=${'x'.repeat(101)}`, 'Search text must be at most 100 characters'],
    ['?q=a&q=b', 'Search text must be text'],
  ])('US11-2 %s → 400 with the reason', async (query, message) => {
    const response = await getTasks(query);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: message });
  });

  it('US11-2 without a token → 401', async () => {
    expect((await request(app).get('/api/tasks?q=report')).status).toBe(401);
  });
});
