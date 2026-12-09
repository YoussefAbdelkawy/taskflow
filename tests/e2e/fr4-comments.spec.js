// FR4 (Fady) task comments through the browser: post a comment, reject an empty one, and keep
// people outside the project out of the thread.
const { test, expect, loginAs, resetDb } = require('./fixtures');

test.beforeEach(resetDb);

const thread = (page) => page.locator('#comments');

async function openTask(page, who, id) {
  await loginAs(page, who);
  await page.goto(`/task.html?id=${id}`);
}

test.describe('FR4 task comments', () => {
  test('US4-1 a member comments on a task and it is saved with the author and time', async ({
    page,
  }) => {
    await openTask(page, 'karim', 1);
    await expect(thread(page).getByText('No comments yet')).toBeVisible();

    await page.getByLabel('Add a comment').fill('The hero image is ready for review.');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();

    const comment = thread(page).locator('li', { hasText: 'The hero image is ready for review.' });
    await expect(comment).toBeVisible();
    await expect(comment).toContainText('Karim');
    await expect(comment.locator('time')).toHaveAttribute('datetime', /\d{4}-\d{2}-\d{2}T/);

    // Saved on the server: another member still sees it after a fresh load
    await openTask(page, 'mona', 1);
    await expect(thread(page).getByText('The hero image is ready for review.')).toBeVisible();
  });

  test('US4-1 Ctrl+Enter sends the comment from the text box', async ({ page }) => {
    await openTask(page, 'karim', 1);

    const box = page.getByLabel('Add a comment');
    await box.fill('Sent with the keyboard');
    await box.press('Control+Enter');

    await expect(thread(page).getByText('Sent with the keyboard')).toBeVisible();
    await expect(box).toHaveValue('');
  });

  test('US4-2 a whitespace-only comment is rejected and nothing is saved', async ({ page }) => {
    await openTask(page, 'karim', 1);

    await page.getByLabel('Add a comment').fill('    ');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();

    await expect(thread(page).getByRole('alert')).toHaveText('Comment cannot be empty');
    await page.reload();
    await expect(thread(page).getByText('No comments yet')).toBeVisible();
  });

  test('US4-3 a user outside the project cannot read or post comments', async ({ page }) => {
    await openTask(page, 'hany', 1);

    await expect(thread(page).getByRole('listitem')).toHaveCount(0);
    const response = await page.evaluate(() =>
      // eslint-disable-next-line no-undef -- api is the page's own client (public/js/api.js)
      api.post('/tasks/1/comments', { content: 'Let me in' }).then(
        () => 'saved',
        (error) => error.status,
      ),
    );
    expect(response).toBe(403);
  });
});
