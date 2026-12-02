// FR5 through the browser (Milestone 2 stories, on the Milestone 3 My tasks table): filter my
// tasks by priority and status (US5-1) and sort them by due date (US5-2).
// Seeded Karim has 4 tasks: "Design the home page" (High, To do), "Write the weekly report"
// (Medium, To do), "Set up the test server" and "Book the photo shoot" (both Low, Done).
const { test, expect, loginAs, resetDb } = require('./fixtures');

test.beforeAll(resetDb);

const rows = (page) => page.locator('#my-task-list tr');
const titles = (page) => page.locator('#my-task-list tr td a').allTextContents();

async function openMyTasks(page) {
  await loginAs(page, 'karim');
  await page.goto('/my-tasks.html');
  await expect(rows(page)).toHaveCount(4);
}

test('US5-1 filtering by priority shows only tasks with that priority', async ({ page }) => {
  await openMyTasks(page);
  await page.locator('#priority').selectOption('LOW');

  await expect(rows(page)).toHaveCount(2);
  for (const row of await rows(page).all()) {
    await expect(row.locator('.badge')).toHaveText('Low');
  }
});

test('US5-1 priority and status together keep only the tasks matching both', async ({ page }) => {
  await openMyTasks(page);
  await page.locator('#priority').selectOption('HIGH');
  await page.locator('#status').selectOption('TO_DO');

  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Design the home page');
});

test('US5-2 "Latest first" reverses the due-date order of "Earliest first"', async ({ page }) => {
  await openMyTasks(page);
  const earliestFirst = await titles(page);

  await page.locator('#sort').selectOption('desc');
  await expect(page).toHaveURL(/[?&]sort=desc/);
  await expect(rows(page).first()).toContainText(earliestFirst.at(-1));

  expect(await titles(page)).toEqual([...earliestFirst].reverse());
});
