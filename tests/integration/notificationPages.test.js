// FR12 pages: the bell script is on every page, notifications.html is on the design system,
// and settings.html has its three parts.
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

const APP_PAGES = fs
  .readdirSync(path.join(__dirname, '../../public'))
  .filter(
    (file) =>
      file.endsWith('.html') &&
      !['landing.html', 'login.html', 'register.html', 'styleguide.html'].includes(file),
  );

describe('FR12 pages', () => {
  const app = createApp(createContainer({ databasePath: ':memory:' }));

  it.each(APP_PAGES)('US12-2 %s loads js/bell.js after the shell', async (page) => {
    const { text } = await request(app).get(`/${page}`);

    expect(text.indexOf('src="js/bell.js"')).toBeGreaterThan(text.indexOf('src="js/layout.js"'));
  });

  it('US12-2 notifications.html has All / Unread tabs and no legacy.css', async () => {
    const { text } = await request(app).get('/notifications.html');

    expect(text).not.toContain('css/legacy.css');
    for (const id of ['tab-all', 'tab-unread', 'all-panel', 'unread-panel', 'mark-all-read']) {
      expect(text).toContain(`id="${id}"`);
    }
  });

  it('US12-1 settings.html has Profile, Notifications and Appearance', async () => {
    const { status, text } = await request(app).get('/settings.html');

    expect(status).toBe(200);
    for (const id of ['profile-name', 'profile-email', 'notification-switches', 'theme-choices']) {
      expect(text).toContain(`id="${id}"`);
    }
  });
});
