// FR10 through the browser: the projects list and project overview with progress (US10-2), the
// project Settings tab with rename and member removal (US10-1, NFR10) and editing or deleting
// your own comment on the task page (US10-3).
// One database per file, so the tests run in order: read-only checks first, changes last.
const { test, expect, loginAs, resetDb } = require('./fixtures');

test.beforeAll(resetDb);

// Seeded "Website Relaunch": 13 tasks, 4 Done → 31 %, 9 open
const PROJECT = 'Website Relaunch';
const settings = (page) => page.locator('#settings-panel');
const memberRow = (page, name) =>
  settings(page)
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name, exact: true }) });
const commentItem = (page, text) => page.locator('#comments li').filter({ hasText: text });
// While a comment is being edited its text sits in the editor, so look the editor up by label
const editor = (page) => page.locator('#comments li form');

async function openProject(page, who) {
  await loginAs(page, who);
  await page.goto('/project.html?id=1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(PROJECT);
}

async function openSettings(page, who) {
  await openProject(page, who);
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(memberRow(page, 'Mona')).toBeVisible();
}

async function openTask(page, who, id) {
  await loginAs(page, who);
  await page.goto(`/task.html?id=${id}`);
  await expect(page.getByRole('heading', { name: 'Comments', exact: true })).toBeVisible();
}

test.describe('FR10 projects and comments', () => {
  test('US10-2 AC3 the projects list shows members, a progress bar and the open-task count', async ({
    page,
  }) => {
    await loginAs(page, 'karim');
    await page.goto('/projects.html');

    const row = page.locator('#project-list li').filter({ hasText: PROJECT });
    await expect(row.getByRole('link', { name: PROJECT })).toHaveAttribute(
      'href',
      'project.html?id=1',
    );
    await expect(row.getByRole('progressbar', { name: `${PROJECT} progress` })).toHaveAttribute(
      'aria-valuenow',
      '31',
    );
    await expect(row).toContainText('31%');
    await expect(row).toContainText('9 open');
    await expect(row.locator('.avatar')).toHaveCount(4); // Mona, Karim, Salma, Omar
  });

  test('US10-2 AC1 AC2 the project header shows the same progress and Settings lists the roles', async ({
    page,
  }) => {
    await openSettings(page, 'karim');

    const summary = page.locator('#project-summary');
    await expect(summary.getByRole('progressbar', { name: `${PROJECT} progress` })).toHaveAttribute(
      'aria-valuenow',
      '31',
    );
    await expect(summary).toContainText('31% done');
    await expect(summary).toContainText('9 open tasks');
    await expect(memberRow(page, 'Mona')).toContainText('Manager');
    await expect(memberRow(page, 'Karim')).toContainText('Member');
    await expect(memberRow(page, 'Omar')).toContainText('2'); // his open tasks
    // A member reads the settings but cannot change them
    await expect(settings(page)).toContainText('Only the project manager can change');
    await expect(settings(page).getByRole('button', { name: /^Remove/ })).toHaveCount(0);
    await expect(settings(page).getByLabel('Project name')).toBeHidden();
  });

  test('US10-2 AC1 someone with no project sees the empty state, creates one and it shows 0 %', async ({
    page,
  }) => {
    await loginAs(page, 'hany');
    await page.goto('/projects.html');
    await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();

    await page.getByRole('button', { name: 'New project' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New project' });
    await dialog.getByLabel('Name').fill('Office move');
    await dialog.getByLabel('Description').fill('Pack, move, unpack');
    await dialog.getByRole('button', { name: 'Create project' }).click();

    await expect(dialog).toBeHidden();
    const row = page.locator('#project-list li').filter({ hasText: 'Office move' });
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    await expect(row).toContainText('0%');
    await expect(row).toContainText('0 open');
  });

  test('US10-2 the New project dialog shows the server’s message for a blank name', async ({
    page,
  }) => {
    await loginAs(page, 'mona');
    await page.goto('/projects.html');
    await page.getByRole('button', { name: 'New project' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New project' });
    await dialog.getByLabel('Name').fill('   ');
    await dialog.getByRole('button', { name: 'Create project' }).click();

    await expect(dialog.getByRole('alert')).toHaveText('Project name is required');
    // Basecoat styles the <dialog> box itself, so check that it is still open by its button
    await expect(dialog.getByRole('button', { name: 'Create project' })).toBeVisible();
  });

  test('US10-3 Ctrl+Enter sends a comment; the author edits it and "edited" is shown', async ({
    page,
  }) => {
    await openTask(page, 'karim', 1);

    const box = page.getByLabel('Add a comment');
    await box.fill('First draft is up');
    await box.press('Control+Enter');
    const item = commentItem(page, 'First draft is up');
    await expect(item).toBeVisible();
    await expect(box).toHaveValue('');
    await expect(item).not.toContainText('edited');

    await item.getByRole('button', { name: 'Edit comment' }).click();
    const text = editor(page).getByLabel('Comment text');
    await expect(text).toHaveValue('First draft is up');
    await text.fill('Second draft is up');
    await text.press('Control+Enter');

    const edited = commentItem(page, 'Second draft is up');
    await expect(edited).toContainText('edited');
    await page.reload();
    await expect(commentItem(page, 'Second draft is up')).toContainText('edited');
  });

  test('US10-3 AC1 other people see no Edit or Delete on someone else’s comment', async ({
    page,
  }) => {
    await openTask(page, 'mona', 1); // Mona manages the project but did not write it

    const item = commentItem(page, 'Second draft is up');
    await expect(item).toBeVisible();
    await expect(item.getByRole('button', { name: 'Edit comment' })).toHaveCount(0);
    await expect(item.getByRole('button', { name: 'Delete comment' })).toHaveCount(0);
  });

  test('US10-3 AC3 an empty edit shows the server’s message and keeps the editor open', async ({
    page,
  }) => {
    await openTask(page, 'karim', 1);

    await commentItem(page, 'Second draft is up')
      .getByRole('button', { name: 'Edit comment' })
      .click();
    await editor(page).getByLabel('Comment text').fill('   ');
    await editor(page).getByRole('button', { name: 'Save' }).click();

    await expect(editor(page).getByRole('alert')).toHaveText('Comment cannot be empty');
    await editor(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(commentItem(page, 'Second draft is up')).toBeVisible();
  });

  test('US10-3 the author deletes the comment after a confirm', async ({ page }) => {
    await openTask(page, 'karim', 1);

    await commentItem(page, 'Second draft is up')
      .getByRole('button', { name: 'Delete comment' })
      .click();
    const confirm = page.getByRole('dialog', { name: 'Delete this comment?' });
    await expect(confirm).toContainText('Second draft is up');
    await confirm.getByRole('button', { name: 'Delete comment' }).click();

    await expect(commentItem(page, 'Second draft is up')).toHaveCount(0);
    await expect(page.locator('#comments')).toContainText('No comments yet');
  });

  test('US10-1 a manager renames the project and edits its description in Settings', async ({
    page,
  }) => {
    await openSettings(page, 'mona');

    await settings(page).getByLabel('Project name').fill('Website Relaunch 2027');
    await settings(page).getByLabel('Description').fill('The new company website, phase two');
    await settings(page).getByRole('button', { name: 'Save changes' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Website Relaunch 2027');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Website Relaunch 2027');
    await expect(page.locator('#project-summary')).toContainText(
      'The new company website, phase two',
    );
  });

  test('US10-1 AC1 a blank name shows the server’s message and nothing is renamed', async ({
    page,
  }) => {
    await loginAs(page, 'mona');
    await page.goto('/project.html?id=1');
    await page.getByRole('tab', { name: 'Settings' }).click();

    await settings(page).getByLabel('Project name').fill('   ');
    await settings(page).getByRole('button', { name: 'Save changes' }).click();

    await expect(settings(page).getByRole('alert').first()).toHaveText('Project name is required');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Website Relaunch 2027');
  });

  test('US10-1 AC2 a manager removes Omar after a confirm; his open tasks become unassigned', async ({
    page,
  }) => {
    await loginAs(page, 'mona');
    await page.goto('/project.html?id=1');
    await page.getByRole('tab', { name: 'Settings' }).click();

    await memberRow(page, 'Omar').getByRole('button', { name: 'Remove Omar' }).click();
    const confirm = page.getByRole('dialog', { name: 'Remove Omar from the project?' });
    await expect(confirm).toContainText('2 open tasks');
    await confirm.getByRole('button', { name: 'Remove member' }).click();

    await expect(memberRow(page, 'Omar')).toHaveCount(0);
    await expect(page.locator('#toaster')).toContainText('2 open tasks unassigned');
    // The open ones lost their assignee; the Done one ("Agree on the sitemap") keeps Omar
    // A string runs in the page, where the api.js helper (and the login token) live
    const tasks = await page.evaluate("api.get('/projects/1/tasks')");
    const assigneeOf = (title) => tasks.find((task) => task.title === title).assigneeId;
    expect(assigneeOf('Fix the login bug')).toBeNull();
    expect(assigneeOf('Review the colour palette')).toBeNull();
    expect(assigneeOf('Agree on the sitemap')).not.toBeNull();
  });

  test('US10-1 AC3 the last manager cannot remove herself; the 409 message is shown', async ({
    page,
  }) => {
    await loginAs(page, 'mona');
    await page.goto('/project.html?id=1');
    await page.getByRole('tab', { name: 'Settings' }).click();

    await memberRow(page, 'Mona').getByRole('button', { name: 'Remove Mona' }).click();
    await page
      .getByRole('dialog', { name: 'Remove Mona from the project?' })
      .getByRole('button', { name: 'Remove member' })
      .click();

    await expect(page.locator('#toaster')).toContainText('A project needs at least one manager');
    await expect(memberRow(page, 'Mona')).toContainText('Manager');
  });

  test('US10-1 a manager adds Omar back from Settings', async ({ page }) => {
    await loginAs(page, 'mona');
    await page.goto('/project.html?id=1');
    await page.getByRole('tab', { name: 'Settings' }).click();

    await settings(page).getByLabel('Email').fill('omar@taskflow.test');
    await settings(page).getByRole('button', { name: 'Add member' }).click();

    await expect(memberRow(page, 'Omar')).toContainText('Member');
  });
});
