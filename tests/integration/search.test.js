// FR11 (US11-1) through the real app: GET /api/search with the real SearchService,
// repositories and SQLite in memory.
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

const PASSWORD = 'secret123';
const MAX_RESULTS = 8;

// Mona manages "Website" and "Secret plans"; Karim is a member of "Website" only;
// Hany is in no project.
function addTeam(container) {
  const { user, project, task } = container.repositories;
  const passwordHash = container.passwordHasher.hash(PASSWORD);
  const addUser = (name) =>
    user.create({ name, email: `${name.toLowerCase()}@taskflow.test`, passwordHash });
  const team = { mona: addUser('Mona'), karim: addUser('Karim'), hany: addUser('Hany') };
  const website = project.create({ name: 'Website', description: '', startDate: '2026-10-01' });
  const secret = project.create({ name: 'Secret plans', description: '', startDate: '2026-10-01' });
  project.addMember({ projectId: website.id, userId: team.mona.id, role: 'MANAGER' });
  project.addMember({ projectId: website.id, userId: team.karim.id, role: 'MEMBER' });
  project.addMember({ projectId: secret.id, userId: team.mona.id, role: 'MANAGER' });

  const addTask = (title, projectId = website.id) =>
    task.create({
      projectId,
      title,
      assigneeId: team.mona.id,
      description: '',
      status: 'TO_DO',
      priority: 'MEDIUM',
      dueDate: '2026-12-01',
    });
  addTask('Design the website home page');
  addTask('Website launch secret party', secret.id);
  addTask('100% test coverage');
  return { team, addTask };
}

describe('GET /api/search (FR11)', () => {
  let app;
  let addTask;
  const auth = {};

  beforeEach(async () => {
    const container = createContainer({ databasePath: ':memory:' });
    let team;
    ({ team, addTask } = addTeam(container));
    app = createApp(container);
    for (const name of Object.keys(team)) {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: `${name}@taskflow.test`, password: PASSWORD });
      auth[name] = `Bearer ${response.body.token}`;
    }
  });

  const search = (as, query) =>
    request(app).get(`/api/search${query}`).set('Authorization', auth[as]);
  const taskTitles = (response) => response.body.tasks.map((task) => task.title);
  const projectNames = (response) => response.body.projects.map((project) => project.name);

  it('US11-1 returns matching tasks (with their project) and projects as two groups', async () => {
    const response = await search('karim', '?q=website');

    expect(response.status).toBe(200);
    expect(response.body.query).toBe('website');
    expect(response.body.tasks).toEqual([
      expect.objectContaining({
        title: 'Design the website home page',
        status: 'TO_DO',
        projectName: 'Website',
      }),
    ]);
    expect(projectNames(response)).toEqual(['Website']);
  });

  it('US11-1 AC1 a manager of both projects finds items in both', async () => {
    const response = await search('mona', '?q=website');

    expect(taskTitles(response).sort()).toEqual([
      'Design the website home page',
      'Website launch secret party',
    ]);
  });

  it('US11-1 AC1 a member never sees tasks or projects of a project they are not in', async () => {
    const response = await search('karim', '?q=secret');

    expect(response.body).toEqual({ query: 'secret', tasks: [], projects: [] });
  });

  it('US11-1 AC1 a user in no project gets two empty groups, not an error', async () => {
    const response = await search('hany', '?q=website');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ query: 'website', tasks: [], projects: [] });
  });

  it('US11-1 AC2 returns at most 8 tasks', async () => {
    for (let index = 1; index <= MAX_RESULTS + 2; index += 1) addTask(`Report ${index}`);

    expect(taskTitles(await search('karim', '?q=report'))).toHaveLength(MAX_RESULTS);
  });

  it('US11-2 AC1 matches whatever the case', async () => {
    expect(taskTitles(await search('karim', '?q=HOME%20PAGE'))).toEqual([
      'Design the website home page',
    ]);
  });

  it('US11-1 a % in the text (sent as %25) matches only a literal %', async () => {
    expect(taskTitles(await search('karim', '?q=%25'))).toEqual(['100% test coverage']);
  });

  it.each([
    ['no q', ''],
    ['an empty q', '?q='],
    ['a q of only spaces', '?q=%20%20%20'],
  ])('US11-1 %s → 200 with two empty groups', async (_case, query) => {
    const response = await search('karim', query);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ query: '', tasks: [], projects: [] });
  });

  it.each([
    ['101 characters', `?q=${'x'.repeat(101)}`, 'Search text must be at most 100 characters'],
    ['two q values', '?q=a&q=b', 'Search text must be text'],
  ])('US11-1 %s → 400 with the reason', async (_case, query, message) => {
    const response = await search('karim', query);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: message });
  });

  it('US11-1 without a token → 401', async () => {
    expect((await request(app).get('/api/search?q=web')).status).toBe(401);
  });
});
