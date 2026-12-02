// FR10 (US10-1, US10-2, NFR10) through the real app and an in-memory SQLite database:
// PATCH /api/projects/:id, DELETE /api/projects/:id/members/:userId, GET /api/projects/:id/overview
// and the progress fields on GET /api/projects.
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

describe('FR10 project management API', () => {
  let app;
  let container;
  let team;
  let website;
  const auth = {};

  const addUser = (name) =>
    container.repositories.user.create({
      name,
      email: `${name.toLowerCase()}@taskflow.test`,
      passwordHash: 'test-hash',
    });
  const addTask = (assignee, status) =>
    container.repositories.task.create({
      projectId: website.id,
      assigneeId: assignee.id,
      title: `${assignee.name} ${status}`,
      description: '',
      status,
      priority: 'MEDIUM',
      dueDate: '2026-12-10',
    });
  const assigneeOf = (task) => container.repositories.task.findById(task.id).assigneeId;
  const roleOf = (user) =>
    container.repositories.project.findMemberRole({ projectId: website.id, userId: user.id });

  beforeEach(() => {
    container = createContainer({ databasePath: ':memory:' });
    app = createApp(container);
    team = {
      mona: addUser('Mona'),
      karim: addUser('Karim'),
      omar: addUser('Omar'),
      hany: addUser('Hany'),
    };
    const { project } = container.repositories;
    website = project.create({ name: 'Website', description: '', startDate: '2026-11-05' });
    project.addMember({ projectId: website.id, userId: team.mona.id, role: 'MANAGER' });
    project.addMember({ projectId: website.id, userId: team.karim.id, role: 'MEMBER' });
    project.addMember({ projectId: website.id, userId: team.omar.id, role: 'MEMBER' });
    for (const name of Object.keys(team)) {
      auth[name] = `Bearer ${container.repositories.session.create(team[name].id)}`;
    }
  });

  describe('PATCH /api/projects/:id (US10-1)', () => {
    const patch = (who, body, id = website.id) => {
      const call = request(app).patch(`/api/projects/${id}`).send(body);
      return who ? call.set('Authorization', auth[who]) : call;
    };

    it('US10-1 a manager renames the project and edits its description → 200', async () => {
      const response = await patch('mona', {
        name: '  Website 2.0 ',
        description: 'Second launch',
      });
      const read = await request(app)
        .get(`/api/projects/${website.id}`)
        .set('Authorization', auth.karim);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        ...website,
        name: 'Website 2.0',
        description: 'Second launch',
      });
      expect(read.body).toEqual(response.body);
    });

    it.each([
      ['an empty name', { name: '   ' }, 'Project name is required'],
      [
        'a 101-character name',
        { name: 'A'.repeat(101) },
        'Project name must be at most 100 characters',
      ],
      ['nothing to change', {}, 'Send a new name or description to update the project'],
    ])('US10-1 %s → 400 with the reason', async (_case, body, message) => {
      const response = await patch('mona', body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: message });
    });

    it('US10-1 without a token → 401', async () => {
      expect((await patch(null, { name: 'X' })).status).toBe(401);
    });

    it.each(['karim', 'hany'])('US10-1 %s (not a manager) → 403, nothing saved', async (who) => {
      const response = await patch(who, { name: 'Hijacked' });

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: 'Only a project manager can change the project' });
      expect(container.repositories.project.findById(website.id).name).toBe('Website');
    });

    it('US10-1 a project that does not exist → 404', async () => {
      const response = await patch('mona', { name: 'X' }, 999);

      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: 'Project 999 not found' });
    });
  });

  describe('DELETE /api/projects/:id/members/:userId (US10-1, NFR10)', () => {
    const remove = (who, userId, projectId = website.id) => {
      const call = request(app).delete(`/api/projects/${projectId}/members/${userId}`);
      return who ? call.set('Authorization', auth[who]) : call;
    };

    it('US10-1 AC2 a manager removes Omar → 200; his open tasks are unassigned, Done ones kept', async () => {
      const todo = addTask(team.omar, 'TO_DO');
      const started = addTask(team.omar, 'IN_PROGRESS');
      const done = addTask(team.omar, 'DONE');

      const response = await remove('mona', team.omar.id);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        projectId: website.id,
        userId: team.omar.id,
        unassignedTaskCount: 2,
      });
      expect(assigneeOf(todo)).toBeNull();
      expect(assigneeOf(started)).toBeNull();
      expect(assigneeOf(done)).toBe(team.omar.id);
      expect(roleOf(team.omar)).toBeNull();
      const asOmar = await request(app)
        .get(`/api/projects/${website.id}`)
        .set('Authorization', auth.omar);
      expect(asOmar.status).toBe(403); // he lost access with the membership
    });

    it('NFR10 if removing the membership fails, the unassigned tasks are rolled back (500)', async () => {
      const todo = addTask(team.omar, 'TO_DO');
      jest.spyOn(container.repositories.project, 'removeMember').mockImplementation(() => {
        throw new Error('disk full');
      });
      jest.spyOn(console, 'error').mockImplementation(() => {}); // errorHandler logs 500s

      const response = await remove('mona', team.omar.id);

      expect(response.status).toBe(500);
      expect(assigneeOf(todo)).toBe(team.omar.id);
      expect(roleOf(team.omar)).toBe('MEMBER');
      jest.restoreAllMocks();
    });

    it('US10-1 a user id that is not a number → 400', async () => {
      const response = await remove('mona', 'abc');

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: 'User id must be a positive whole number' });
    });

    it('US10-1 without a token → 401', async () => {
      expect((await remove(null, team.omar.id)).status).toBe(401);
    });

    it.each(['karim', 'hany'])('US10-1 %s (not a manager) → 403, nobody removed', async (who) => {
      const response = await remove(who, team.omar.id);

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: 'Only a project manager can remove members' });
      expect(roleOf(team.omar)).toBe('MEMBER');
    });

    it('US10-1 removing someone who is not a member → 404', async () => {
      const response = await remove('mona', team.hany.id);

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: `User ${team.hany.id} is not a member of this project`,
      });
    });

    it('US10-1 a project that does not exist → 404', async () => {
      expect((await remove('mona', team.omar.id, 999)).status).toBe(404);
    });

    it('US10-1 AC3 the last manager cannot remove herself → 409, still a manager', async () => {
      const response = await remove('mona', team.mona.id);

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: 'A project needs at least one manager. Make someone else a manager first',
      });
      expect(roleOf(team.mona)).toBe('MANAGER');
    });
  });

  describe('GET /api/projects/:id/overview and GET /api/projects (US10-2)', () => {
    const overview = (who, id = website.id) => {
      const call = request(app).get(`/api/projects/${id}/overview`);
      return who ? call.set('Authorization', auth[who]) : call;
    };

    it('US10-2 AC1 AC2 a member sees progress, open tasks and every member with their role', async () => {
      addTask(team.omar, 'TO_DO');
      addTask(team.omar, 'DONE');
      addTask(team.karim, 'IN_PROGRESS');
      addTask(team.karim, 'DONE');

      const response = await overview('karim');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        ...website,
        taskCount: 4,
        doneCount: 2,
        openTaskCount: 2,
        progress: 50,
        members: [
          { id: team.mona.id, name: 'Mona', role: 'MANAGER', openTaskCount: 0 },
          { id: team.karim.id, name: 'Karim', role: 'MEMBER', openTaskCount: 1 },
          { id: team.omar.id, name: 'Omar', role: 'MEMBER', openTaskCount: 1 },
        ],
      });
    });

    it('US10-2 AC1 an empty project shows 0 %', async () => {
      const response = await overview('mona');

      expect(response.body).toMatchObject({ taskCount: 0, openTaskCount: 0, progress: 0 });
    });

    it('US10-2 AC3 the projects list shows the same progress and counts as the overview', async () => {
      addTask(team.karim, 'DONE');
      addTask(team.karim, 'TO_DO');
      addTask(team.omar, 'TO_DO');

      const list = await request(app).get('/api/projects').set('Authorization', auth.karim);
      const one = await overview('karim');

      expect(list.status).toBe(200);
      expect(list.body).toEqual([one.body]);
      expect(list.body[0]).toMatchObject({ progress: 33, openTaskCount: 2 });
    });

    it('US10-2 without a token → 401', async () => {
      expect((await overview(null)).status).toBe(401);
    });

    it('US10-2 a non-member → 403', async () => {
      const response = await overview('hany');

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: 'Only project members can view this project' });
    });

    it('US10-2 a project that does not exist → 404', async () => {
      expect((await overview('mona', 999)).status).toBe(404);
    });
  });
});
