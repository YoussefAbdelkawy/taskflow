// FR12 through the browser: the bell popover, notifications.html and settings.html. Also the
// FR3 stories, which had no end-to-end test.
// Seeded: Karim's "Design the home page" is due today, Salma's "Write the API guide" tomorrow,
// and Omar's "Fix the login bug" is 2 days late. Mona manages the project.
const path = require('node:path');
const os = require('node:os');
const { createContainer } = require('../../src/container');
const { test, expect, loginAs, resetDb, USERS, PASSWORD } = require('./fixtures');

const POLL_LIMIT_MS = 11000; // US12-2 AC2: 10 s, plus the time to answer
const HOME_PAGE_TASK = 1;

test.beforeEach(resetDb);

// Acts as another user through the API, while the page belongs to someone else
async function apiAs(request, who) {
  const login = await request.post('/api/auth/login', {
    data: { email: USERS[who], password: PASSWORD },
  });
  const headers = { Authorization: `Bearer ${(await login.json()).token}` };
  const call = async (method, url, data) => {
    const response = await request[method](`/api${url}`, { headers, data });
    expect(response.ok()).toBe(true);
    return response.json();
  };
  return {
    call,
    comment: (content = 'Looks good') =>
      call('post', `/tasks/${HOME_PAGE_TASK}/comments`, { content }),
  };
}

function sendReminders() {
  const container = createContainer({ databasePath: path.join(os.tmpdir(), 'taskflow-e2e.db') });
  container.services.notification.sendReminders(new Date());
  container.db.close();
}

const bell = (page) => page.locator('#open-notifications');
const popover = (page) => page.getByRole('dialog', { name: 'Notifications' });
const sidebarCount = (page) => page.locator('#nav-notifications .badge');

test.describe('FR12 bell popover', () => {
  test('US12-2 shows the latest 5; "Mark all as read" clears the count on the same page', async ({
    page,
    request,
  }) => {
    const mona = await apiAs(request, 'mona');
    for (let count = 1; count <= 6; count += 1) await mona.comment(`Comment ${count}`);
    await loginAs(page, 'karim');
    await expect(sidebarCount(page)).toHaveText('6');

    await bell(page).click();
    await expect(popover(page).getByRole('listitem')).toHaveCount(5);
    await popover(page).getByRole('button', { name: 'Mark all as read' }).click();

    await expect(sidebarCount(page)).toBeHidden();
    await expect(popover(page).getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
    await expect(page).toHaveURL(/index\.html$/);
  });

  test('US12-2 AC2 the count refreshes within 10 seconds without a reload', async ({
    page,
    request,
  }) => {
    await loginAs(page, 'karim');
    await expect(bell(page)).toHaveAccessibleName('Notifications, 0 unread');

    await (await apiAs(request, 'mona')).comment();

    await expect(sidebarCount(page)).toHaveText('1', { timeout: POLL_LIMIT_MS });
  });

  test('US12-2 AC3 US12-3 clicking a comment notification opens the task and marks it read', async ({
    page,
    request,
  }) => {
    await (await apiAs(request, 'mona')).comment();
    await loginAs(page, 'karim');

    await bell(page).click();
    await popover(page)
      .getByRole('link', { name: 'Mona commented on Design the home page' })
      .click();

    await expect(page).toHaveURL(/task\.html\?id=1$/);
    await expect(bell(page)).toHaveAccessibleName('Notifications, 0 unread');
  });

  test('US12-2 keyboard: Enter opens it, Esc closes it and focus goes back to the bell', async ({
    page,
  }) => {
    await loginAs(page, 'karim');
    await bell(page).focus();
    await page.keyboard.press('Enter');
    await expect(popover(page)).toBeVisible();
    await expect(popover(page)).toContainText('No notifications yet');

    await page.keyboard.press('Escape');

    await expect(popover(page)).toBeHidden();
    await expect(bell(page)).toBeFocused();
  });

  test('US12-2 a click outside closes it', async ({ page }) => {
    await loginAs(page, 'karim');
    await bell(page).click();
    await expect(popover(page)).toBeVisible();

    await page.locator('#welcome').click();

    await expect(popover(page)).toBeHidden();
  });

  test('US12-2 a server error is shown with "Try again"', async ({ page }) => {
    await loginAs(page, 'karim');
    await page.route('**/api/notifications?limit=5', (route) =>
      route.fulfill({ status: 500, json: { error: 'Something went wrong' } }),
    );
    await bell(page).click();
    await expect(popover(page).getByRole('alert')).toContainText('Something went wrong');

    await page.unroute('**/api/notifications?limit=5');
    await popover(page).getByRole('button', { name: 'Try again' }).click();

    await expect(popover(page)).toContainText('No notifications yet');
  });
});

test.describe('FR12 notifications page', () => {
  test('US12-2 the Unread tab drops a notification once it is marked as read', async ({
    page,
    request,
  }) => {
    const mona = await apiAs(request, 'mona');
    await mona.comment();
    await mona.comment();
    await loginAs(page, 'karim');
    await page.goto('/notifications.html');
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    await expect(page.locator('#all-panel').getByRole('listitem')).toHaveCount(2);

    await page.getByRole('tab', { name: 'Unread' }).click();
    const unread = page.locator('#unread-panel').getByRole('listitem');
    await expect(unread).toHaveCount(2);
    await unread.first().getByRole('button', { name: 'Mark as read' }).click();
    await expect(unread).toHaveCount(1);

    await page.locator('#mark-all-read').click();
    await expect(page.locator('#unread-panel')).toContainText('You’re all caught up');
    await page.getByRole('tab', { name: 'All' }).click();
    await expect(page.locator('#all-panel').getByRole('listitem')).toHaveCount(2);
  });

  test('US12-2 "Mark all as read" in the bell also updates the open notifications page', async ({
    page,
    request,
  }) => {
    const mona = await apiAs(request, 'mona');
    await mona.comment();
    await loginAs(page, 'karim');
    await page.goto('/notifications.html');
    const allRows = page.locator('#all-panel').getByRole('listitem');
    await expect(allRows.getByRole('button', { name: 'Mark as read' })).toHaveCount(1);

    await bell(page).click();
    await popover(page).getByRole('button', { name: 'Mark all as read' }).click();

    await expect(allRows.getByRole('button', { name: 'Mark as read' })).toHaveCount(0);
    await expect(page.locator('#unread-panel')).toContainText('You’re all caught up');
  });

  test('US12-2 a notification marked as read on the page shows as read in the bell', async ({
    page,
    request,
  }) => {
    const mona = await apiAs(request, 'mona');
    await mona.comment();
    await loginAs(page, 'karim');
    await page.goto('/notifications.html');
    await page.locator('#all-panel').getByRole('button', { name: 'Mark as read' }).click();
    await expect(sidebarCount(page)).toBeHidden();

    await bell(page).click();
    await expect(popover(page).getByRole('listitem')).toHaveCount(1);
    await expect(popover(page).getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  });

  test('US12-2 a user with no notifications sees the empty state', async ({ page }) => {
    await loginAs(page, 'hany');
    await page.goto('/notifications.html');

    await expect(page.getByRole('heading', { name: 'No notifications yet' })).toBeVisible();
    await expect(page.locator('#mark-all-read')).toBeDisabled();
  });
});

test.describe('FR12 settings page', () => {
  test('US12-1 muting "Comment on my task" is saved and stops those notifications', async ({
    page,
    request,
  }) => {
    await loginAs(page, 'karim');
    await page.locator('#user-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/settings\.html$/);
    await expect(page.getByLabel('Email')).toHaveValue('karim@taskflow.test');
    await expect(page.getByRole('switch')).toHaveCount(4);
    const comments = page.getByRole('switch', { name: 'Comment on my task' });
    await expect(comments).toBeChecked();

    await comments.click();
    await expect(page.locator('#toaster')).toContainText('Comment on my task is off');
    await page.reload();
    await expect(comments).not.toBeChecked();

    const mona = await apiAs(request, 'mona');
    await mona.comment();
    const karim = await apiAs(request, 'karim');
    expect(await karim.call('get', '/notifications')).toEqual([]);
  });

  test('US12-1 if saving fails, the switch goes back and a toast says why', async ({ page }) => {
    await loginAs(page, 'karim');
    await page.goto('/settings.html');
    await page.route('**/api/me/notification-preferences', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 500, json: { error: 'Something went wrong' } })
        : route.continue(),
    );
    const overdue = page.getByRole('switch', { name: 'Overdue' });

    await overdue.click();

    await expect(page.locator('#toaster')).toContainText('Something went wrong');
    await expect(overdue).toBeChecked();
  });

  test('US12-1 Appearance switches the theme and remembers it', async ({ page }) => {
    await loginAs(page, 'karim');
    await page.goto('/settings.html');

    await page.getByRole('radio', { name: 'Dark' }).check();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();

    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });
});

test.describe('FR3 notifications', () => {
  test('US3-1 the assignee sees a new task with its project, due date and priority', async ({
    page,
    request,
  }) => {
    const karim = await (await apiAs(request, 'karim')).call('get', '/auth/me');
    await (
      await apiAs(request, 'mona')
    ).call('post', '/projects/1/tasks', {
      title: 'Check the launch list',
      assigneeId: karim.id,
      dueDate: '2030-01-15',
      priority: 'HIGH',
    });

    await loginAs(page, 'karim');
    await bell(page).click();

    await expect(popover(page).getByRole('listitem')).toContainText(
      'Assigned: Check the launch list in Website Relaunch; due 2030-01-15; priority HIGH.',
    );
  });

  // The E2E server does not start the scheduler, so the check is run here, on the same database
  test('US3-2 US3-3 the assignee gets one reminder; a late task alerts its manager', async ({
    page,
  }) => {
    sendReminders();
    sendReminders();

    await loginAs(page, 'karim');
    await page.goto('/notifications.html');
    await expect(page.locator('#all-panel').getByRole('listitem')).toHaveCount(1);
    await expect(page.locator('#all-panel')).toContainText('Due soon: Design the home page');

    await loginAs(page, 'mona');
    await page.goto('/notifications.html');
    await expect(page.locator('#all-panel').getByRole('listitem')).toHaveCount(1);
    await expect(page.locator('#all-panel')).toContainText('Overdue: Fix the login bug');
  });
});
