// FR6 (Ali) task dependencies through the browser: a task waits for its prerequisite, unblocks
// once the prerequisite is Done, and a cycle can never be created.
const { test, expect, loginAs, resetDb } = require('./fixtures');

test.beforeEach(resetDb);

// Seeded tasks: 1 "Design the home page" (To do) and 3 "Fix the login bug" (To do)
const DESIGN = 1;
const LOGIN_BUG = 3;

const dependencies = (page) => page.locator('#dependencies');
const statusButton = (page, label) =>
  // The accessible name is the status icon's label plus the text, e.g. "In progress In progress"
  page.locator('#status-buttons').getByRole('button', { name: new RegExp(`^${label}\\b`) });

async function openTask(page, id) {
  await page.goto(`/task.html?id=${id}`);
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Loading…');
}

async function addPrerequisite(page, { taskId, title }) {
  await openTask(page, taskId);
  await dependencies(page)
    .getByRole('searchbox', { name: 'Search dependency candidates' })
    .fill(title);
  await dependencies(page)
    .getByRole('button', { name: `Add ${title} as a prerequisite` })
    .click();
  await expect(dependencies(page).getByRole('link', { name: title })).toBeVisible();
}

test.describe('FR6 task dependencies', () => {
  test('US6-1 a task is blocked while its prerequisite is not Done', async ({ page }) => {
    await loginAs(page, 'mona');
    await addPrerequisite(page, { taskId: DESIGN, title: 'Fix the login bug' });

    await expect(dependencies(page).getByText('Blocked', { exact: true })).toBeVisible();
    await statusButton(page, 'In progress').click();

    await expect(page.locator('#status-message')).toHaveText('Task is blocked');
    await expect(statusButton(page, 'To do')).toBeDisabled(); // still To do
  });

  test('US6-2 the task can start once its prerequisite is Done', async ({ page }) => {
    await loginAs(page, 'mona');
    await addPrerequisite(page, { taskId: DESIGN, title: 'Fix the login bug' });

    await openTask(page, LOGIN_BUG);
    await statusButton(page, 'Done').click();
    await expect(statusButton(page, 'Done')).toBeDisabled();

    await openTask(page, DESIGN);
    await expect(dependencies(page).getByText('Blocked', { exact: true })).toHaveCount(0);
    await statusButton(page, 'In progress').click();
    await expect(statusButton(page, 'In progress')).toBeDisabled();
    await expect(page.locator('#status-message')).toHaveText('');
  });

  test('US6-3 a choice that would close a cycle is never offered or saved', async ({ page }) => {
    await loginAs(page, 'mona');
    await addPrerequisite(page, { taskId: DESIGN, title: 'Fix the login bug' });

    // Design now waits for the login bug, so the login bug may not wait for Design
    await openTask(page, LOGIN_BUG);
    await dependencies(page)
      .getByRole('searchbox', { name: 'Search dependency candidates' })
      .fill('Design the home page');
    await expect(dependencies(page).getByText('No tasks match your search.')).toBeVisible();

    // Sending it straight to the API is refused too, and nothing is saved
    const status = await page.evaluate(
      ({ taskId, dependsOnId }) =>
        // eslint-disable-next-line no-undef -- api is the page's own client (public/js/api.js)
        api.post(`/tasks/${taskId}/dependencies`, { dependsOnId }).then(
          () => 'saved',
          (error) => error.status,
        ),
      { taskId: LOGIN_BUG, dependsOnId: DESIGN },
    );
    expect(status).toBe(409);
    await openTask(page, LOGIN_BUG);
    await expect(dependencies(page).getByText('No prerequisites')).toBeVisible();
  });
});
