// FR13 (Youssef): a visitor lands on the home page, signs up, and the login form starts empty.
const { test, expect, loginAs, resetDb, PASSWORD } = require('./fixtures');

test.beforeAll(resetDb);

test.describe('FR13 accounts', () => {
  test('US13-1: a visitor opening the site sees the landing page, not the login form', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('link', { name: 'Get started' }).first().click();
    await expect(page).toHaveURL(/register\.html$/);
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/login\.html$/);
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(/register\.html$/);
  });

  test('US13-1: a logged-in user on the landing page is offered the dashboard', async ({
    page,
  }) => {
    await loginAs(page, 'karim');
    await page.goto('/');

    await expect(page.getByRole('link', { name: 'Get started' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Open dashboard' }).first().click();
    await expect(page).toHaveURL(/index\.html$/);
  });

  test('US13-2: a visitor signs up and lands on their own dashboard', async ({ page }) => {
    await page.goto('/register.html');
    await page.getByLabel('Full name').fill('Laila Hassan');
    await page.getByLabel('Email').fill('laila@taskflow.test');
    await page.getByLabel('Password', { exact: true }).fill('Secret123');
    await page.getByLabel('Confirm password').fill('Secret123');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/index\.html$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Laila');
  });

  test('US13-2: mistakes are shown next to each field before anything is sent', async ({
    page,
  }) => {
    await page.goto('/register.html');
    await page.getByLabel('Email').fill('not-an-email');
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByLabel('Confirm password').fill('different');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.locator('#name-error')).toHaveText('Enter your name');
    await expect(page.locator('#email-error')).toHaveText('This is not an email address');
    await expect(page.locator('#password-error')).toHaveText(
      'Use at least 8 characters with a letter and a number',
    );
    await expect(page.locator('#confirm-error')).toHaveText('The passwords do not match');
    await expect(page).toHaveURL(/register\.html$/);
  });

  test('US13-2: an email that already has an account shows the server message', async ({
    page,
  }) => {
    await page.goto('/register.html');
    await page.getByLabel('Full name').fill('Another Karim');
    await page.getByLabel('Email').fill('karim@taskflow.test');
    await page.getByLabel('Password', { exact: true }).fill('Secret123');
    await page.getByLabel('Confirm password').fill('Secret123');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.locator('#register-error')).toHaveText(
      'An account with this email already exists',
    );
  });

  test('US13-3: the login form is empty when opened, after logging out and after Back', async ({
    page,
  }) => {
    await page.goto('/login.html');
    await expect(page.getByLabel('Email')).toHaveValue('');
    await expect(page.getByLabel('Password')).toHaveValue('');

    // typed but not sent, then away and Back: the browser must not bring the password back
    await page.getByLabel('Email').fill('karim@taskflow.test');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('link', { name: 'Create an account' }).click();
    await page.goBack();
    await expect(page.getByLabel('Email')).toHaveValue('');
    await expect(page.getByLabel('Password')).toHaveValue('');

    await loginAs(page, 'karim');
    await page.locator('#user-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/login\.html/);
    await expect(page.getByLabel('Email')).toHaveValue('');
    await expect(page.getByLabel('Password')).toHaveValue('');
  });
});
