// FR4 through the browser (Milestone 2 stories): comment on a task (US4-1), empty comments are
// rejected (US4-2) and only project members can comment (US4-3).
// One database per file, so the tests run in order.
const { test, expect, loginAs, resetDb } = require('./fixtures');

test.beforeAll(resetDb);

const commentItem = (page, text) => page.locator('#comments li').filter({ hasText: text });

async function openTask(page, who, id) {
  await loginAs(page, who);
  await page.goto(`/task.html?id=${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test.describe('FR4 task comments', () => {
  test('US4-1 a member comments on a task; it shows the author and the time', async ({ page }) => {
    await openTask(page, 'karim', 1);

    await page.getByLabel('Add a comment').fill('Hero mock-up is ready for review');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();

    const item = commentItem(page, 'Hero mock-up is ready for review');
    await expect(item).toBeVisible();
    await expect(item).toContainText('Karim');
    await expect(item.locator('time')).toHaveAttribute('datetime', /\d{4}-\d{2}-\d{2}T/);

    // saved on the server, not only on the page
    await page.reload();
    await expect(commentItem(page, 'Hero mock-up is ready for review')).toBeVisible();
  });

  test('US4-1 another member of the project reads the same comment', async ({ page }) => {
    await openTask(page, 'mona', 1);
    await expect(commentItem(page, 'Hero mock-up is ready for review')).toContainText('Karim');
  });

  test('US4-2 a comment of only spaces shows the server message and nothing is saved', async ({
    page,
  }) => {
    await openTask(page, 'karim', 1);
    await expect(page.locator('#comments li')).toHaveCount(1);

    await page.getByLabel('Add a comment').fill('    ');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();

    await expect(page.getByText('Comment cannot be empty')).toBeVisible();
    await page.reload();
    await expect(page.locator('#comments li')).toHaveCount(1);
  });

  test('US4-3 a user outside the project cannot read or post comments', async ({ page }) => {
    await loginAs(page, 'hany');
    await page.goto('/task.html?id=1');

    await expect(page.getByText(/only project members/i).first()).toBeVisible();
    await expect(page.getByText('Hero mock-up is ready for review')).toHaveCount(0);

    // the API refuses too, even if someone sends the request by hand
    const token = await page.evaluate(() => localStorage.getItem('taskflow.token'));
    const response = await page.request.post('/api/tasks/1/comments', {
      headers: { Authorization: `Bearer ${token}` },
      data: { content: 'Let me in' },
    });
    expect(response.status()).toBe(403);
  });
});
