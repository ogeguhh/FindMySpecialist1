const { test, expect } = require('@playwright/test');

const providers = Array.from({ length: 25 }, (_, index) => ({
  id: String(1000000000 + index),
  name: `Test Provider ${String(25 - index).padStart(2, '0')}`,
  specialty: 'Dermatology',
  clinic: 'Test Dermatology Clinic',
  location: 'Minneapolis, MN',
  street: '100 Test Street',
  city: 'Minneapolis',
  state: 'MN',
  zip: '55401',
  phone: '612-555-0100',
  distanceMiles: index + 1,
  insuranceListings: [],
  acceptedInsurance: [],
  insuranceNotes: [],
  insuranceStatus: 'Insurance information unavailable',
  bookingVerified: index === 15,
  bookingUrl: index === 15
    ? 'https://example.com/appointments'
    : null,
  providerVerified: false,
  providerUrl: null
}));

async function prepareSearch(page, options = {}) {
  const requests = [];

  await page.route('**/api/providers/search', async route => {
    const body = route.request().postDataJSON();

    requests.push(body);

    if (options.error) {
      await route.fulfill({
        status: 502,
        json: {
          message: 'Provider directory temporarily unavailable.'
        }
      });
      return;
    }

    let results = options.empty ? [] : [...providers];

    if (body.insurerId && body.strictInsurance) {
      results = [];
    }

    await route.fulfill({
      status: 200,
      json: {
        results,
        totalResults: results.length,
        insuranceSummary: {
          publishedMatches: 0,
          coverageUnconfirmed: results.length
        },
        noResultsMessage: results.length
          ? ''
          : 'No providers matched your search.'
      }
    });
  });

  await page.goto('/');
  await page.locator('#guest').click();

  await expect(page).toHaveURL(/intake\.html/);

  await expect(
    page.locator('#symptomChoices input').first()
  ).toBeVisible();

  await page.locator('#city').fill('Minneapolis');
  await page.locator('#state').fill('MN');
  await page.locator('#zip').fill('55401');
  await page.locator('#age').fill('23');

  await page.locator('#symptomSearch').fill('Acne');

  await page.getByRole('checkbox', {
    name: 'Acne',
    exact: true
  }).check();

  await page.locator('#submitSymptoms').click();

  await expect(page).toHaveURL(/match\.html/);
  await expect(page.locator('#matches')).toContainText('Dermatology');

  await page.locator('#findSpecialistsBtn').click();

  await expect(page).toHaveURL(/specialists\.html/);

  await expect.poll(() => requests.length).toBeGreaterThan(0);

  return requests;
}

test('provider search runs automatically after matching', async ({ page }) => {
  const requests = await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  expect(requests[0].city).toBe('Minneapolis');
  expect(requests[0].state).toBe('MN');
  expect(requests[0].zip).toBe('55401');
  expect(requests[0].specialties).toContain('Dermatology');
});

test('search displays provider count and first page', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('#message')).toContainText('25 provider');
  await expect(page.locator('#results')).toContainText('Showing 1–12 of 25');
  await expect(page.locator('.provider')).toHaveCount(12);
});

test('pagination displays all providers without another request', async ({ page }) => {
  const requests = await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  const initialRequests = requests.length;

  await page.getByRole('button', {
    name: 'Next',
    exact: true
  }).click();

  await expect(page.locator('#results')).toContainText('Page 2 of 3');
  await expect(page.locator('.provider')).toHaveCount(12);

  await page.getByRole('button', {
    name: 'Next',
    exact: true
  }).click();

  await expect(page.locator('#results')).toContainText('Page 3 of 3');
  await expect(page.locator('.provider')).toHaveCount(1);

  await expect(page.getByRole('button', {
    name: 'Next',
    exact: true
  })).toBeDisabled();

  await page.getByRole('button', {
    name: 'Previous',
    exact: true
  }).click();

  await expect(page.locator('.provider')).toHaveCount(12);

  expect(requests.length).toBe(initialRequests);
});

test('alphabetical sorting works', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.locator('#providerSort').selectOption('name');

  await expect(page.locator('.provider h3').first())
    .toHaveText('Test Provider 01');
});

test('nearest sorting works', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.locator('#providerSort').selectOption('name');
  await page.locator('#providerSort').selectOption('distance');

  await expect(page.locator('.provider h3').first())
    .toHaveText('Test Provider 25');
});

test('online booking sorting prioritizes verified links', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.locator('#providerSort').selectOption('booking');

  await expect(page.locator('.provider h3').first())
    .toHaveText('Test Provider 10');
});

test('recommended sorting restores original result order', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.locator('#providerSort').selectOption('name');
  await page.locator('#providerSort').selectOption('recommended');

  await expect(page.locator('.provider h3').first())
    .toHaveText('Test Provider 25');
});

test('flexible insurance search retains unconfirmed providers', async ({ page }) => {
  const requests = await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.locator('#insurerId').selectOption('healthpartners');
  await page.locator('#strictInsurance').uncheck();

  await page.locator('#searchForm button[type="submit"]').click();

  await expect.poll(() => requests.length).toBe(2);

  expect(requests[1].insurerId).toBe('healthpartners');
  expect(requests[1].strictInsurance).toBe(false);

  await expect(page.locator('#message')).toContainText(
    'Coverage is unconfirmed for 25 providers'
  );
});

test('strict insurance search submits the correct restriction', async ({ page }) => {
  const requests = await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.locator('#insurerId').selectOption('healthpartners');
  await page.locator('#strictInsurance').check();

  await page.locator('#searchForm button[type="submit"]').click();

  await expect.poll(() => requests.length).toBe(2);

  expect(requests[1].strictInsurance).toBe(true);

  await expect(page.locator('#results')).toContainText(
    'No providers matched your search'
  );

  await expect(page.locator('.provider')).toHaveCount(0);
});

test('search filters survive page reload', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.locator('#maxDistance').selectOption('25');
  await page.locator('#insurerId').selectOption('healthpartners');
  await page.locator('#providerSort').selectOption('name');

  await page.locator('#searchForm button[type="submit"]').click();

  await expect(page.locator('#message')).toContainText(
    'Coverage is unconfirmed for 25 providers'
  );

  await page.reload();

  await expect(page.locator('.provider')).toHaveCount(12);

  await expect(page.locator('#maxDistance')).toHaveValue('25');
  await expect(page.locator('#insurerId')).toHaveValue('healthpartners');
  await expect(page.locator('#providerSort')).toHaveValue('name');
});

test('empty search provides useful guidance', async ({ page }) => {
  await prepareSearch(page, { empty: true });

  await expect(page.locator('#results')).toContainText(
    'Try increasing your search distance'
  );

  await expect(page.locator('.provider')).toHaveCount(0);
});

test('provider API failure displays a recoverable error', async ({ page }) => {
  await prepareSearch(page, { error: true });

  await expect(page.locator('#message')).toHaveClass(/error/);

  await expect(page.locator('#message')).toContainText(
    'Provider directory temporarily unavailable'
  );

  await expect(
    page.locator('#searchForm button[type="submit"]')
  ).toBeEnabled();

  await expect(page.locator('.skeleton-card')).toHaveCount(0);
});

test('provider cards generate valid profile links', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  const link = page.locator('.provider')
    .first()
    .getByRole('link', { name: 'View provider profile' });

  await expect(link).toHaveAttribute(
    'href',
    /\/details\.html\?id=1000000000/
  );
});

test('populated provider results fit mobile viewport', async ({ page }) => {
  await page.setViewportSize({
    width: 390,
    height: 844
  });

  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  const dimensions = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: window.innerWidth
  }));

  expect(dimensions.content).toBeLessThanOrEqual(
    dimensions.viewport + 1
  );
});

test('provider profile URLs contain no insurance or specialty information', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.locator('#insurerId').selectOption('healthpartners');

  await page.locator('#searchForm button[type="submit"]').click();

  await expect(page.locator('#message')).toContainText(
    'Coverage is unconfirmed for 25 providers'
  );

  const href = await page.locator('.provider')
    .first()
    .getByRole('link', { name: 'View provider profile' })
    .getAttribute('href');

  const url = new URL(href, page.url());

  expect([...url.searchParams.keys()]).toEqual(['id']);
});

test('guest users cannot see the save preferences control', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);
  await expect(page.locator('#savePrefs')).toBeHidden();
});

test('malformed temporary specialty data does not crash search', async ({ page }) => {
  await prepareSearch(page);

  await expect(page.locator('.provider')).toHaveCount(12);

  await page.evaluate(() => {
    sessionStorage.setItem('specialties', 'invalid-json');
  });

  await page.locator('#searchForm button[type="submit"]').click();

  await expect(page.locator('#message')).toContainText(
    'Complete symptom matching'
  );
});
