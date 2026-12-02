// FR11 through the browser: the command palette on every page (US11-1) and My tasks as a
// searchable, paginated table whose state lives in the URL (US11-2).
// Seeded Karim (member of "Website Relaunch") has 4 tasks: "Design the home page" (High, To do),
// "Write the weekly report" (Medium, To do), "Set up the test server" and "Book the photo
// shoot" (both Low, Done). Mona has 2. Hany is in no project.
const { test, expect, loginAs, resetDb, USERS, PASSWORD } = require('./fixtures');

test.beforeAll(resetDb);

const EXTRA_TASKS = 21; // Mona: 2 seeded + 21 → 23 tasks, so two pages of 20

// The <dialog> itself has no size (Basecoat draws a fixed panel inside it), so visibility is
// checked on that panel
const palette = (page) => page.locator('#command-palette');
const palettePanel = (page) => palette(page).locator('.command');
const paletteInput = (page) => page.locator('#command-palette-input');
const paletteItems = (page) => palette(page).getByRole('menuitem');
const rows = (page) => page.locator('#my-task-list tr');
const summary = (page) => page.locator('#page-summary');

async function openPalette(page) {
  await page.keyboard.press('Control+k');
  await expect(palettePanel(page)).toBeVisible();
  await expect(paletteInput(page)).toBeFocused();
}

async function openMyTasks(page, who, query = '') {
  await loginAs(page, who);
  await page.goto(`/my-tasks.html${query}`);
}

test.describe('FR11 command palette', () => {
  test('US11-1 Ctrl+K opens the palette; typing groups the matches and highlights them', async ({
    page,
  }) => {
    await loginAs(page, 'karim');
    await openPalette(page);
    await paletteInput(page).fill('home');

    const item = paletteItems(page).filter({ hasText: 'Design the home page' });
    await expect(palette(page).getByRole('heading', { name: 'Tasks' })).toBeVisible();
    await expect(item).toBeVisible();
    await expect(item).toContainText('Website Relaunch'); // the task's project
    await expect(item.locator('mark')).toHaveText('home');
  });

  test('US11-1 AC2 projects have their own group; Enter on a project opens it', async ({
    page,
  }) => {
    await loginAs(page, 'karim');
    await openPalette(page);
    await paletteInput(page).fill('relaunch');

    await expect(palette(page).getByRole('heading', { name: 'Projects' })).toBeVisible();
    await expect(paletteItems(page)).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/project\.html\?id=1$/);
  });

  test('US11-1 AC2 shows at most 8 tasks', async ({ page }) => {
    await loginAs(page, 'karim');
    await openPalette(page);
    await paletteInput(page).fill('the'); // 13 seeded titles contain "the"

    await expect(palette(page).getByRole('heading', { name: 'Tasks' })).toBeVisible();
    await expect(paletteItems(page)).toHaveCount(8);
  });

  test('US11-1 AC3 ↓ moves the selection and Enter opens the selected task', async ({ page }) => {
    await loginAs(page, 'karim');
    await openPalette(page);
    await paletteInput(page).fill('the');
    await expect(paletteItems(page).first()).toHaveClass(/active/);

    await page.keyboard.press('ArrowDown');
    const second = paletteItems(page).nth(1);
    await expect(second).toHaveClass(/active/);
    const href = await second.getAttribute('href');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(new RegExp(`${href.replace('?', '\\?')}$`));
  });

  test('US11-1 AC3 Esc closes the palette and the page stays where it was', async ({ page }) => {
    await loginAs(page, 'karim');
    await openPalette(page);
    await page.keyboard.press('Escape');

    await expect(palettePanel(page)).toBeHidden();
    await expect(page).toHaveURL(/index\.html$/);
  });

  test('US11-1 the topbar Search button opens the palette instead of leaving the page', async ({
    page,
  }) => {
    await loginAs(page, 'karim');
    await page.locator('#open-search').click();

    await expect(palettePanel(page)).toBeVisible();
    await expect(page).toHaveURL(/index\.html$/);
  });

  test('US11-1 AC1 a user in no project finds nothing and is told so', async ({ page }) => {
    await loginAs(page, 'hany');
    await openPalette(page);
    await paletteInput(page).fill('home');

    await expect(palette(page).locator('[role="menu"]')).toHaveAttribute(
      'data-empty',
      'No tasks or projects match “home”',
    );
    await expect(paletteItems(page)).toHaveCount(0);
  });
});

test.describe('FR11 My tasks table', () => {
  test('US11-2 AC1 search ignores case, goes into the URL and survives a reload', async ({
    page,
  }) => {
    await openMyTasks(page, 'karim');
    await expect(rows(page)).toHaveCount(4);

    await page.getByLabel('Search').fill('DESIGN');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Design the home page');
    await expect(rows(page).first()).toContainText('Website Relaunch');
    await expect(page).toHaveURL(/[?&]q=DESIGN/);

    await page.reload();
    await expect(page.getByLabel('Search')).toHaveValue('DESIGN');
    await expect(rows(page)).toHaveCount(1);
  });

  test('US11-2 AC3 a shared URL sets the filters and sort and shows only those tasks', async ({
    page,
  }) => {
    await openMyTasks(page, 'karim', '?priority=LOW&status=DONE&sort=desc');

    await expect(page.locator('#priority')).toHaveValue('LOW');
    await expect(page.locator('#status')).toHaveValue('DONE');
    await expect(page.locator('#sort')).toHaveValue('desc');
    await expect(rows(page)).toHaveCount(2);
    await expect(page.locator('#my-task-list')).toContainText('Set up the test server');
    await expect(page.locator('#my-task-list')).toContainText('Book the photo shoot');
  });

  test('US11-2 changing a filter updates the URL without adding history entries', async ({
    page,
  }) => {
    await openMyTasks(page, 'karim');
    await page.locator('#priority').selectOption('HIGH');

    await expect(page).toHaveURL(/[?&]priority=HIGH/);
    await expect(rows(page)).toHaveCount(1);
    await page.goBack();
    await expect(page).not.toHaveURL(/my-tasks\.html/); // replaceState, not pushState
  });

  test('US5-3 a search with no match shows "No tasks found"; Clear filters brings the tasks back', async ({
    page,
  }) => {
    await openMyTasks(page, 'karim', '?q=zzz');

    await expect(page.getByRole('heading', { name: 'No tasks found' })).toBeVisible();
    await expect(page.locator('#pagination')).toBeHidden();
    await page.locator('#my-tasks-state').getByRole('button', { name: 'Clear filters' }).click();

    await expect(rows(page)).toHaveCount(4);
    await expect(page.getByLabel('Search')).toHaveValue('');
    await expect(page).toHaveURL(/my-tasks\.html$/);
  });

  test('US11-2 AC2 20 rows per page with the total; Next opens page 2 and a reload keeps it', async ({
    page,
    request,
  }) => {
    // Mona gets 21 more tasks through the API (2 seeded + 21 = 23)
    const login = await request.post('/api/auth/login', {
      data: { email: USERS.mona, password: PASSWORD },
    });
    const { token } = await login.json();
    const headers = { Authorization: `Bearer ${token}` };
    const me = await (await request.get('/api/auth/me', { headers })).json();
    for (let index = 1; index <= EXTRA_TASKS; index += 1) {
      const created = await request.post('/api/projects/1/tasks', {
        headers,
        data: {
          title: `Batch task ${String(index).padStart(2, '0')}`,
          assigneeId: me.id,
          dueDate: '2027-03-01',
          priority: 'LOW',
        },
      });
      expect(created.status()).toBe(201);
    }

    await openMyTasks(page, 'mona');
    await expect(rows(page)).toHaveCount(20);
    await expect(summary(page)).toHaveText('Showing 1–20 of 23');
    await expect(page.locator('#prev-page')).toBeDisabled();

    await page.locator('#next-page').click();
    await expect(rows(page)).toHaveCount(3);
    await expect(summary(page)).toHaveText('Showing 21–23 of 23');
    await expect(page).toHaveURL(/[?&]page=2/);
    await expect(page.locator('#next-page')).toBeDisabled();

    await page.reload();
    await expect(summary(page)).toHaveText('Showing 21–23 of 23');
    await expect(rows(page)).toHaveCount(3);
  });

  test('US11-2 a page number past the end in the URL falls back to the last page', async ({
    page,
  }) => {
    await openMyTasks(page, 'karim', '?page=9');

    await expect(rows(page)).toHaveCount(4);
    await expect(summary(page)).toHaveText('Showing 1–4 of 4');
    await expect(page).not.toHaveURL(/page=9/);
  });
});
