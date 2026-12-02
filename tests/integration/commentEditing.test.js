// FR10 (US10-3, NFR10) through the real app and an in-memory SQLite database:
// PATCH /api/comments/:id and DELETE /api/comments/:id.
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

describe('FR10 comment editing API', () => {
  let app;
  let container;
  let team;
  let comment;
  const auth = {};

  const addUser = (name) =>
    container.repositories.user.create({
      name,
      email: `${name.toLowerCase()}@taskflow.test`,
      passwordHash: 'test-hash',
    });
  const listComments = (who = 'karim') =>
    request(app).get(`/api/tasks/${comment.taskId}/comments`).set('Authorization', auth[who]);

  beforeEach(async () => {
    container = createContainer({ databasePath: ':memory:' });
    app = createApp(container);
    team = {
      mona: addUser('Mona'),
      karim: addUser('Karim'),
      omar: addUser('Omar'),
      hany: addUser('Hany'),
    };
    const { project, task } = container.repositories;
    const website = project.create({ name: 'Website', description: '', startDate: '2026-11-05' });
    project.addMember({ projectId: website.id, userId: team.mona.id, role: 'MANAGER' });
    project.addMember({ projectId: website.id, userId: team.karim.id, role: 'MEMBER' });
    project.addMember({ projectId: website.id, userId: team.omar.id, role: 'MEMBER' });
    for (const name of Object.keys(team)) {
      auth[name] = `Bearer ${container.repositories.session.create(team[name].id)}`;
    }
    const saved = task.create({
      projectId: website.id,
      assigneeId: team.karim.id,
      title: 'Design the home page',
      description: '',
      status: 'TO_DO',
      priority: 'HIGH',
      dueDate: '2026-12-10',
    });
    comment = (
      await request(app)
        .post(`/api/tasks/${saved.id}/comments`)
        .set('Authorization', auth.karim)
        .send({ content: 'First draft is up' })
    ).body;
  });

  describe('PATCH /api/comments/:id (US10-3)', () => {
    const patch = (who, body, id = comment.id) => {
      const call = request(app).patch(`/api/comments/${id}`).send(body);
      return who ? call.set('Authorization', auth[who]) : call;
    };

    it('US10-3 AC2 a new comment has editedAt null', () => {
      expect(comment.editedAt).toBeNull();
    });

    it('US10-3 AC2 the author edits → 200 with editedAt; the thread shows the new text', async () => {
      const response = await patch('karim', { content: '  Second draft is up ' });
      const listed = await listComments('omar');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        ...comment,
        content: 'Second draft is up',
        editedAt: expect.any(String),
      });
      expect(new Date(response.body.editedAt).toISOString()).toBe(response.body.editedAt);
      expect(listed.body).toEqual([response.body]);
    });

    it.each([
      ['empty', '', 'Comment cannot be empty'],
      ['only spaces', '   ', 'Comment cannot be empty'],
      ['2001 characters', 'c'.repeat(2001), 'Comment must be at most 2000 characters'],
    ])('US10-3 AC3 %s content → 400, the comment is unchanged', async (_case, content, message) => {
      const response = await patch('karim', { content });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: message });
      expect((await listComments()).body).toEqual([comment]);
    });

    it('US10-3 without a token → 401', async () => {
      expect((await patch(null, { content: 'x' })).status).toBe(401);
    });

    it.each(['omar', 'mona', 'hany'])(
      'US10-3 AC1 %s (not the author) → 403, the comment is unchanged',
      async (who) => {
        const response = await patch(who, { content: 'Not mine' });

        expect(response.status).toBe(403);
        expect((await listComments()).body).toEqual([comment]);
      },
    );

    it('US10-3 a comment that does not exist → 404', async () => {
      const response = await patch('karim', { content: 'x' }, 999);

      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: 'Comment 999 not found' });
    });
  });

  describe('DELETE /api/comments/:id (US10-3)', () => {
    const remove = (who, id = comment.id) => {
      const call = request(app).delete(`/api/comments/${id}`);
      return who ? call.set('Authorization', auth[who]) : call;
    };

    it('US10-3 the author deletes → 204 and it leaves the thread', async () => {
      const response = await remove('karim');

      expect(response.status).toBe(204);
      expect(response.body).toEqual({});
      expect((await listComments()).body).toEqual([]);
    });

    it('US10-3 without a token → 401', async () => {
      expect((await remove(null)).status).toBe(401);
    });

    it.each(['omar', 'mona', 'hany'])(
      'US10-3 AC1 %s (not the author) → 403, the comment stays',
      async (who) => {
        const response = await remove(who);

        expect(response.status).toBe(403);
        expect((await listComments()).body).toEqual([comment]);
      },
    );

    it('US10-3 deleting twice → 404 the second time', async () => {
      await remove('karim');
      const response = await remove('karim');

      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: `Comment ${comment.id} not found` });
    });
  });
});
