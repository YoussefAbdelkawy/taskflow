// FR12 endpoints through the real app and SQLite: preferences, read-all, ?limit= and the
// notification a comment sends.
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

const PASSWORD = 'Password123!';
const PREFERENCES = '/api/me/notification-preferences';

describe('FR12 notification centre', () => {
  let app;
  let container;
  let tokens;
  let users;
  let task;

  beforeEach(async () => {
    container = createContainer({ databasePath: ':memory:' });
    app = createApp(container);
    const { repositories } = container;
    const passwordHash = container.passwordHasher.hash(PASSWORD);
    const project = repositories.project.create({
      name: 'Website',
      description: '',
      startDate: '2026-11-01',
    });
    users = {};
    tokens = {};
    for (const name of ['Mona', 'Karim']) {
      const email = `${name.toLowerCase()}@taskflow.test`;
      users[name] = repositories.user.create({ name, email, passwordHash });
      repositories.project.addMember({
        projectId: project.id,
        userId: users[name].id,
        role: name === 'Mona' ? 'MANAGER' : 'MEMBER',
      });
      const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
      tokens[name] = `Bearer ${login.body.token}`;
    }
    task = repositories.task.create({
      projectId: project.id,
      assigneeId: users.Karim.id,
      title: 'Design the home page',
      description: '',
      status: 'TO_DO',
      priority: 'HIGH',
      dueDate: '2027-01-10',
    });
  });

  const as = (name, method, path) => request(app)[method](path).set('Authorization', tokens[name]);
  const comment = (name, content = 'Looks good') =>
    as(name, 'post', `/api/tasks/${task.id}/comments`).send({ content });
  const inbox = async (name, query = '') =>
    (await as(name, 'get', `/api/notifications${query}`)).body;

  it('US12-3 a comment notifies the assignee and names the commenter', async () => {
    expect((await comment('Mona')).status).toBe(201);

    expect(await inbox('Karim')).toEqual([
      expect.objectContaining({
        type: 'COMMENTED',
        taskId: task.id,
        message: 'Mona commented on Design the home page.',
        isRead: false,
      }),
    ]);
    expect(await inbox('Mona')).toEqual([]);
  });

  it('US12-3 AC1 my own comment does not notify me', async () => {
    await comment('Karim');

    expect(await inbox('Karim')).toEqual([]);
  });

  it('US12-3 a failing notification never loses the comment', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(container.repositories.notification, 'create').mockImplementation(() => {
      throw new Error('disk full');
    });

    const response = await comment('Mona');

    expect(response.status).toBe(201);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('US12-1 a user reads and changes their preferences; a muted type is not created', async () => {
    const before = await as('Karim', 'get', PREFERENCES);
    const changed = await as('Karim', 'put', PREFERENCES).send({ COMMENTED: false });
    await comment('Mona');

    expect(before.status).toBe(200);
    expect(before.body.map(({ type, isEnabled }) => [type, isEnabled])).toEqual([
      ['ASSIGNED', true],
      ['DUE_SOON', true],
      ['OVERDUE', true],
      ['COMMENTED', true],
    ]);
    expect(changed.status).toBe(200);
    expect(changed.body.find(({ type }) => type === 'COMMENTED').isEnabled).toBe(false);
    expect((await as('Karim', 'get', PREFERENCES)).body).toEqual(changed.body);
    expect((await as('Mona', 'get', PREFERENCES)).body).toEqual(before.body);
    expect(await inbox('Karim')).toEqual([]);
  });

  it.each([
    ['no body', undefined],
    ['an unknown type', { LIKED: true }],
    ['a value that is not true or false', { COMMENTED: 'no' }],
  ])('US12-1 PUT with %s → 400 and a JSON error', async (_name, body) => {
    const response = await as('Karim', 'put', PREFERENCES).send(body);

    expect(response.status).toBe(400);
    expect(response.body.error).toBeDefined();
  });

  it('US12-2 AC1 read-all marks mine as read, says how many, and leaves other users alone', async () => {
    await comment('Mona');
    await comment('Mona');
    container.repositories.notification.create({
      userId: users.Mona.id,
      taskId: task.id,
      type: 'OVERDUE',
      message: 'x',
      createdAt: '2026-12-01',
    });

    const response = await as('Karim', 'patch', '/api/notifications/read-all');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ updated: 2 });
    expect((await as('Karim', 'get', '/api/notifications/unread-count')).body.count).toBe(0);
    expect((await as('Mona', 'get', '/api/notifications/unread-count')).body.count).toBe(1);
  });

  it('US12-2 ?limit=5 returns the latest five; without it, all of them', async () => {
    for (let count = 1; count <= 6; count += 1) await comment('Mona', `Comment ${count}`);

    const all = await inbox('Karim');
    expect(all).toHaveLength(6);
    expect(await inbox('Karim', '?limit=5')).toEqual(all.slice(0, 5));
  });

  it.each(['0', '51', 'abc', '2.5', ''])('US12-2 ?limit=%s → 400', async (limit) => {
    expect((await as('Karim', 'get', `/api/notifications?limit=${limit}`)).status).toBe(400);
  });

  it.each([
    ['get', PREFERENCES],
    ['put', PREFERENCES],
    ['patch', '/api/notifications/read-all'],
    ['get', '/api/notifications?limit=5'],
  ])('US12-1 US12-2 %s %s without a token → 401', async (method, path) => {
    expect((await request(app)[method](path)).status).toBe(401);
  });
});
