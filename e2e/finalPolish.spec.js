const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

test('starting a new search preserves the authenticated account', async ({ page }) => {
  const email = `polish-${randomUUID()}@example.com`;
  const password = 'TestPassword123!';

  await page.goto('/signup.html');

  await page.locator('#signupForm input[name="email"]').fill(email);
  await page.locator('#signupForm input[name="password"]').fill(password);
  await page.locator('#signupForm button[type="submit"]').click();

  await expect(page).toHaveURL(/intake\.html/);

  await page.goto('/index.html');

  await expect(page.locator('#guest')).toHaveText('Start a new search');

  await page.locator('#guest').click();

  await expect(page).toHaveURL(/intake\.html/);

  const auth = await page.evaluate(async () => {
    const response = await fetch('/api/auth/me');
    return response.json();
  });

  expect(auth.accessType).toBe('Login');
  expect(auth.email).toBe(email);
});

test('guest can start another search without replacing the session', async ({ page }) => {
  await page.goto('/index.html');
  await page.locator('#guest').click();
  await expect(page).toHaveURL(/intake\.html/);

  const before = await page.evaluate(async () =>
    (await fetch('/api/auth/me')).json()
  );

  await page.goto('/index.html');
  await expect(page.locator('#guest')).toHaveText('Start a new search');
  await page.locator('#guest').click();
  await expect(page).toHaveURL(/intake\.html/);

  const after = await page.evaluate(async () =>
    (await fetch('/api/auth/me')).json()
  );

  expect(after.accessType).toBe('Guest');
  expect(after.sessionId).toBe(before.sessionId);
});

test('matching without intake provides a recovery path', async ({ page }) => {
  await page.goto('/index.html');
  await page.locator('#guest').click();
  await expect(page).toHaveURL(/intake\.html/);

  await page.goto('/match.html');

  await expect(page.locator('#matchSummary')).toContainText(
    'Complete symptom intake'
  );

  await expect(page.locator('#findSpecialistsBtn')).toBeDisabled();

  await page.locator('#backToIntake').click();

  await expect(page).toHaveURL(/intake\.html/);
});

test('booking links remain external and do not schedule appointments', async ({ page }) => {
  await page.goto('/index.html');
  await page.addScriptTag({ url: '/js/providerSections.js' });

  await page.evaluate(() => {
    const container = document.createElement('div');
    container.id = 'bookingTest';
    document.body.append(container);

    ProviderSections.appendProviderLinks(container, {
      bookingUrl: 'https://example.com/appointments',
      bookingVerified: true,
      providerUrl: 'https://example.com',
      providerVerified: true,
      providerPageType: 'clinic'
    });
  });

  const booking = page.locator('#bookingTest').getByRole('link', {
    name: /Booking Link/
  });

  await expect(booking).toHaveAttribute(
    'href',
    'https://example.com/appointments'
  );

  await expect(booking).toHaveAttribute('target', '_blank');
  await expect(booking).toHaveAttribute('rel', 'noopener noreferrer');

  await expect(page.locator('#bookingTest')).toContainText(
    'No appointment is scheduled through FindMySpecialist.'
  );
});
