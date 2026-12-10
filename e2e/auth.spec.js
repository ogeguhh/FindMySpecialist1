const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

const password = 'BrowserTestPassword123!';

async function register(page) {
  const email = `test-${randomUUID()}@example.com`;

  await page.goto('/signup.html');

  await page.locator('[name="email"]').fill(email);
  await page.locator('[name="password"]').fill(password);

  await page.locator('#signupForm button[type="submit"]').click();

  await expect(page).toHaveURL(/intake\.html/);

  await expect(page.locator('#accountNav')).toBeVisible();

  return email;
}

test('homepage loads with working navigation', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(/FindMySpecialist/);
  await expect(page.locator('#guest')).toBeVisible();
  await expect(page.locator('.brand')).toBeVisible();

  await page.locator('nav a[href="/login.html"]').click();

  await expect(page).toHaveURL(/login\.html/);
  await expect(page.locator('#loginForm')).toBeVisible();
});

test('guest can start and end a session', async ({ page }) => {
  await page.goto('/');

  await page.locator('#guest').click();

  await expect(page).toHaveURL(/intake\.html/);
  await expect(page.locator('#intakeForm')).toBeVisible();
  await expect(page.locator('#sessionLogout')).toBeVisible();

  await expect(page.locator('#accountNav')).toHaveCount(0);

  await page.locator('#sessionLogout').click();

  await expect(page).toHaveURL(/index\.html/);
  await expect(page.locator('#sessionLogout')).toHaveCount(0);
});

test('unauthenticated visitor cannot open account dashboard', async ({ page }) => {
  await page.goto('/account.html');

  await expect(page).toHaveURL(/login\.html/);
});

test('guest cannot open account dashboard', async ({ page }) => {
  await page.goto('/');
  await page.locator('#guest').click();

  await expect(page).toHaveURL(/intake\.html/);

  await page.goto('/account.html');

  await expect(page).toHaveURL(/login\.html/);
});

test('registered user can access account dashboard', async ({ page }) => {
  const email = await register(page);

  await page.locator('#accountNav').click();

  await expect(page).toHaveURL(/account\.html/);
  await expect(page.locator('#accountContent')).toBeVisible();
  await expect(page.locator('#accountEmail')).toHaveText(email);
});

test('incorrect password displays an error', async ({ page }) => {
  const email = await register(page);

  await page.locator('#sessionLogout').click();
  await page.goto('/login.html');

  await page.locator('[name="email"]').fill(email);
  await page.locator('[name="password"]').fill('WrongPassword123!');

  await page.locator('#loginForm button[type="submit"]').click();

  await expect(page.locator('#message')).toHaveClass(/error/);
  await expect(page).toHaveURL(/login\.html/);
});

test('insurance preferences survive logout and login', async ({ page }) => {
  const email = await register(page);

  await page.goto('/account.html');
  await expect(page.locator('#accountContent')).toBeVisible();

  await page.locator('#accountInsurer').selectOption('healthpartners');

  await page.locator('#preferencesForm button[type="submit"]').click();

  await expect(page.locator('#message')).toContainText(
    'Insurance preferences saved successfully'
  );

  await page.locator('#accountLogout').click();
  await page.goto('/login.html');

  await page.locator('[name="email"]').fill(email);
  await page.locator('[name="password"]').fill(password);

  await page.locator('#loginForm button[type="submit"]').click();

  await expect(page).toHaveURL(/intake\.html/);

  await expect(page.locator('#insuranceProvider')).toHaveValue(
    'healthpartners'
  );

  await page.goto('/account.html');

  await expect(page.locator('#accountInsurer')).toHaveValue(
    'healthpartners'
  );
});

test('registered user can remove insurance preferences', async ({ page }) => {
  await register(page);

  await page.goto('/account.html');
  await expect(page.locator('#accountContent')).toBeVisible();

  await page.locator('#accountInsurer').selectOption('healthpartners');

  await page.locator('#preferencesForm button[type="submit"]').click();

  await expect(page.locator('#message')).toContainText(
    'Insurance preferences saved successfully'
  );

  await page.locator('#resetPreferences').click();

  await expect(page.locator('#message')).toContainText(
    'Saved insurance preferences removed'
  );

  await expect(page.locator('#accountInsurer')).toHaveValue('');

  await page.reload();

  await expect(page.locator('#accountContent')).toBeVisible();
  await expect(page.locator('#accountInsurer')).toHaveValue('');
});

test('clearing search data preserves the signed-in session', async ({ page }) => {
  await register(page);

  await page.goto('/account.html');
  await expect(page.locator('#accountContent')).toBeVisible();

  await page.evaluate(() => {
    sessionStorage.setItem('intake', '{}');
    sessionStorage.setItem('specialties', '[]');
    sessionStorage.setItem('filters', '{}');
  });

  await page.locator('#clearSearchData').click();

  const state = await page.evaluate(() => ({
    intake: sessionStorage.getItem('intake'),
    specialties: sessionStorage.getItem('specialties'),
    filters: sessionStorage.getItem('filters'),
    session: sessionStorage.getItem('fmsSessionId')
  }));

  expect(state.intake).toBeNull();
  expect(state.specialties).toBeNull();
  expect(state.filters).toBeNull();
  expect(state.session).toBeTruthy();

  await expect(page.locator('#accountContent')).toBeVisible();
});

test('logout clears temporary search information', async ({ page }) => {
  await register(page);

  await page.evaluate(() => {
    sessionStorage.setItem('intake', '{}');
    sessionStorage.setItem('specialties', '[]');
    sessionStorage.setItem('filters', '{}');
  });

  await page.locator('#sessionLogout').click();

  await expect(page).toHaveURL(/index\.html/);

  const state = await page.evaluate(() =>
    ['intake', 'specialties', 'filters', 'fmsSessionId']
      .map(key => sessionStorage.getItem(key))
  );

  expect(state).toEqual([null, null, null, null]);
});
