// FR9 project/task activity feed and manager-only dependency management.
const { test, expect, loginAs, resetDb } = require('./fixtures');

test.beforeEach(resetDb);

test.describe('FR9 activity and dependency management', () => {
  test('US9-1 project and task feeds show the actor, change and time', async ({ page }) => {
    await loginAs(page, 'mona');
    await page.goto('/project.html?id=1');

    await page.getByRole('button', { name: 'New task' }).click();
    const dialog = page.getByRole('dialog', { name: 'New task' });
    await dialog.getByLabel('Title').fill('Ali activity feed smoke test');
    await dialog.getByLabel('Assignee').selectOption({ label: 'Karim' });
    await dialog.getByLabel('Due date').fill('2030-01-15');
    await dialog.getByLabel('Priority').selectOption('MEDIUM');
    await dialog.getByRole('button', { name: 'Create task' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('tab', { name: 'Activity' }).click();
    const projectFeed = page.locator('#activity-panel');
    const activity = projectFeed.getByText('Created task “Ali activity feed smoke test”');
    await expect(activity).toBeVisible();
    await expect(projectFeed.getByText('Mona')).toBeVisible();
    await expect(projectFeed.locator('time')).toHaveAttribute('datetime', /\d{4}-\d{2}-\d{2}T/);

    await projectFeed.getByRole('link', { name: 'Open task' }).click();
    const taskFeed = page.locator('#task-activity');
    await expect(taskFeed.getByText('Created task “Ali activity feed smoke test”')).toBeVisible();
  });

  test('US9-2 manager can search, add and remove a prerequisite', async ({ page }) => {
    await loginAs(page, 'mona');
    await page.goto('/task.html?id=10');

    const dependencies = page.locator('#dependencies');
    const search = dependencies.getByRole('searchbox', { name: 'Search dependency candidates' });
    await search.fill('Fix the login bug');
    await dependencies
      .getByRole('button', { name: 'Add Fix the login bug as a prerequisite' })
      .click();

    await expect(dependencies.getByRole('link', { name: 'Fix the login bug' })).toBeVisible();
    const remove = dependencies.getByRole('button', {
      name: 'Remove dependency on Fix the login bug',
    });
    await expect(remove).toBeVisible();
    await remove.click();
    await expect(dependencies.getByText('No prerequisites')).toBeVisible();
  });

  test('US9-2 AC4 candidates appear only while searching, and Done tasks are never offered', async ({
    page,
  }) => {
    await loginAs(page, 'mona');
    await page.goto('/task.html?id=10');

    const dependencies = page.locator('#dependencies');
    const search = dependencies.getByRole('searchbox', { name: 'Search dependency candidates' });
    const candidates = dependencies.getByRole('list', { name: 'Available dependency candidates' });
    await expect(search).toBeVisible();
    await expect(candidates).toBeHidden(); // a quiet panel until the manager starts typing

    await search.fill('the');
    await expect(candidates).toBeVisible();
    await expect(candidates.getByRole('button', { name: /^Add Fix the login bug/ })).toBeVisible();
    // "Agree on the sitemap" is Done, so it can never block anything
    await expect(candidates.getByRole('button', { name: /^Add Agree on the sitemap/ })).toHaveCount(
      0,
    );

    await search.fill('');
    await expect(candidates).toBeHidden();
  });

  test('US9-2 members can read prerequisites but cannot manage them', async ({ page }) => {
    await loginAs(page, 'karim');
    await page.goto('/task.html?id=10');

    await expect(page.getByRole('searchbox', { name: 'Search dependency candidates' })).toHaveCount(
      0,
    );
    await expect(page.getByRole('button', { name: /^Remove dependency on / })).toHaveCount(0);
  });
});
