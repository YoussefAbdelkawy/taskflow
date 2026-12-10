// FR13 (Youssef): sign up and the public pages through the real app, all layers.
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

describe('sign up API and public pages (FR13)', () => {
  let app;

  beforeEach(() => {
    const container = createContainer({ databasePath: ':memory:' });
    container.repositories.user.create({
      name: 'Sara',
      email: 'sara@taskflow.test',
      passwordHash: container.passwordHasher.hash('secret123'),
    });
    app = createApp(container);
  });

  const register = (body) => request(app).post('/api/auth/register').send(body);
  const laila = { name: 'Laila', email: 'laila@taskflow.test', password: 'Secret123' };

  it('US13-2: POST /api/auth/register → 201, a token that works, no password in the reply', async () => {
    const response = await register(laila);

    expect(response.status).toBe(201);
    expect(response.body.user).toEqual({ id: 2, name: 'Laila', email: 'laila@taskflow.test' });
    expect(JSON.stringify(response.body)).not.toMatch(/password/i);
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${response.body.token}`);
    expect(me.body.name).toBe('Laila');
  });

  it('US13-2: the new account can log in afterwards', async () => {
    await register(laila);
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'laila@taskflow.test', password: 'Secret123' });

    expect(response.status).toBe(200);
  });

  it('US13-2: invalid input → 400 with the reason', async () => {
    const response = await register({ ...laila, password: 'short1' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Password must be at least 8 characters' });
  });

  it('US13-2: an email that is already used → 409', async () => {
    const response = await register({ ...laila, email: 'sara@taskflow.test' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'An account with this email already exists' });
  });

  it('US13-1: GET / is the public landing page with links to sign up and log in', async () => {
    const { status, text } = await request(app).get('/');

    expect(status).toBe(200);
    expect(text).toContain('id="landing"');
    expect(text).toContain('href="register.html"');
    expect(text).toContain('href="login.html"');
  });

  it('US13-1: the dashboard is still at /index.html', async () => {
    const { text } = await request(app).get('/index.html');

    expect(text).toContain('id="welcome"');
  });

  it('US13-2: register.html has name, email, password and confirm fields and links to login', async () => {
    const { status, text } = await request(app).get('/register.html');

    expect(status).toBe(200);
    ['id="name"', 'id="email"', 'id="password"', 'id="confirm"', 'href="login.html"'].forEach(
      (part) => expect(text).toContain(part),
    );
    expect(text).toMatch(/id="password"[^>]*autocomplete="new-password"/);
    expect(text.indexOf('js/api.js')).toBeLessThan(text.indexOf('js/register.js'));
  });

  it('US13-3: login.html ships with empty fields and links to sign up and home', async () => {
    const { text } = await request(app).get('/login.html');

    expect(text).not.toMatch(/<input[^>]*\svalue=/);
    expect(text).toContain('href="register.html"');
    expect(text).toContain('href="/"');
  });
});
