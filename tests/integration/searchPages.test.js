// FR11 pages: the command palette script is on every page of the app (Ctrl/Cmd K works
// everywhere, US11-1), and my-tasks.html is on the design system with its toolbar, table and
// pagination (US11-2).
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

const PUBLIC = path.join(__dirname, '../../public');
const APP_PAGES = fs
  .readdirSync(PUBLIC)
  .filter(
    (file) =>
      file.endsWith('.html') &&
      !['landing.html', 'login.html', 'register.html', 'styleguide.html'].includes(file),
  );

const loadsInOrder = (text, scripts) => {
  const positions = scripts.map((src) => text.indexOf(`src="${src}"`));
  return (
    positions.every((position) => position > 0) &&
    positions.join() === [...positions].sort((a, b) => a - b).join()
  );
};

describe('FR11 pages', () => {
  const app = createApp(createContainer({ databasePath: ':memory:' }));

  it.each(APP_PAGES)(
    'US11-1 %s loads js/palette.js after the shell (api, ui, layout)',
    async (page) => {
      const { text } = await request(app).get(`/${page}`);

      expect(loadsInOrder(text, ['js/api.js', 'js/ui.js', 'js/layout.js', 'js/palette.js'])).toBe(
        true,
      );
    },
  );

  it('US11-1 serves /js/palette.js, which takes over the shell’s search hook', async () => {
    const { status, text } = await request(app).get('/js/palette.js');

    expect(status).toBe(200);
    expect(text).toContain('taskflow:open-search');
    expect(text).toContain('preventDefault()');
  });

  describe('my-tasks.html (US11-2)', () => {
    let text;

    beforeAll(async () => {
      ({ text } = await request(app).get('/my-tasks.html'));
    });

    it('US11-2 is migrated to the design system: no legacy.css, breadcrumb set', () => {
      expect(text).not.toContain('css/legacy.css');
      expect(text).toContain('data-breadcrumb="My tasks"');
    });

    it('US11-2 has the search box in the filter toolbar', () => {
      expect(text).toContain('id="filter-form"');
      expect(text).toMatch(/<input[^>]*id="task-search"[^>]*>/);
      expect(text).toMatch(/<input[^>]*name="q"[^>]*>/);
      expect(text).toContain('maxlength="100"');
      expect(text).toContain('id="clear-filters"');
    });

    it('US11-2 shows the tasks in a design-system table, with pagination below it', () => {
      expect(text).toContain('class="table"');
      expect(text).toContain('id="my-task-list"');
      for (const id of ['pagination', 'page-summary', 'prev-page', 'next-page', 'my-tasks-state']) {
        expect(text).toContain(`id="${id}"`);
      }
    });

    it('US11-2 loads the shell, the palette and then my-tasks.js', () => {
      expect(
        loadsInOrder(text, [
          'js/api.js',
          'js/ui.js',
          'js/layout.js',
          'js/palette.js',
          'js/my-tasks.js',
        ]),
      ).toBe(true);
    });
  });
});
