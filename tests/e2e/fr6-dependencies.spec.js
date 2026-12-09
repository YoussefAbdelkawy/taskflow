// FR6 through the browser (Milestone 2 stories): a task waits for its prerequisite (US6-1), is
// unblocked once the prerequisite is Done (US6-2), and cycles are refused (US6-3).
// Seeded: task 1 "Design the home page" (Karim, To do) and task 3 "Fix the login bug" (Omar, To do).
// One database per file, so the tests run in order.
const { test, expect, loginAs, resetDb } = require('./fixtures');

test.beforeAll(resetDb);

const dependencies = (page) => page.locator('#dependencies');
// Each status button holds a coloured dot labelled with the status, then the status text
const statusButton = (page, name) =>
  page.locator('#status-buttons').getByRole('button', { name: new RegExp(`^${name}`) });

async function openTask(page, who, id) {
  await loginAs(page, who);
  await page.goto(`/task.html?id=${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test.describe('FR6 task dependencies', () => {
  test('US6-1 a manager makes "Design the home page" depend on "Fix the login bug"', async ({
    page,
  }) => {
    await openTask(page, 'mona', 1);

    await dependencies(page)
      .getByRole('searchbox', { name: 'Search dependency candidates' })
      .fill('Fix the login bug');
    await dependencies(page)
      .getByRole('button', { name: 'Add Fix the login bug as a prerequisite' })
      .click();

    await expect(dependencies(page).getByRole('link', { name: 'Fix the login bug' })).toBeVisible();
    await expect(dependencies(page).getByText('Blocked', { exact: true })).toBeVisible();
  });

  test('US6-1 the assignee cannot start a blocked task; the status stays To do', async ({
    page,
  }) => {
    await openTask(page, 'karim', 1);

    await statusButton(page, 'In progress').click();

    await expect(page.locator('#status-message')).toHaveText('Task is blocked');
    await page.reload();
    await expect(statusButton(page, 'To do')).toBeDisabled(); // the current status
  });

  test('US6-3 the reverse link is not offered and the server refuses the cycle', async ({
    page,
  }) => {
    await openTask(page, 'mona', 3);

    await dependencies(page)
      .getByRole('searchbox', { name: 'Search dependency candidates' })
      .fill('Design the home page');
    await expect(
      dependencies(page).getByRole('button', {
        name: 'Add Design the home page as a prerequisite',
      }),
    ).toHaveCount(0);

    // a hand-made request is refused too, and nothing is saved
    const token = await page.evaluate(() => localStorage.getItem('taskflow.token'));
    const response = await page.request.post('/api/tasks/3/dependencies', {
      headers: { Authorization: `Bearer ${token}` },
      data: { dependsOnId: 1 },
    });
    expect([400, 409]).toContain(response.status());
    await page.reload();
    await expect(dependencies(page).getByText('No prerequisites')).toBeVisible();
  });

  test('US6-2 once the prerequisite is Done, the assignee can start the task', async ({ page }) => {
    await openTask(page, 'mona', 3);
    await statusButton(page, 'Done').click();
    await expect(statusButton(page, 'Done')).toBeDisabled();

    await openTask(page, 'karim', 1);
    await expect(dependencies(page).getByText('Blocked', { exact: true })).toHaveCount(0);
    await statusButton(page, 'In progress').click();
    await expect(statusButton(page, 'In progress')).toBeDisabled();
    await page.reload();
    await expect(statusButton(page, 'In progress')).toBeDisabled();
  });
});
