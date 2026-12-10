const { test, expect } = require('@playwright/test');

const provider = {
  id: '1000000000',
  name: 'Test Medical Provider',
  specialty: 'Dermatology',
  clinic: 'Test Dermatology Clinic',
  street: '100 Test Street',
  suite: 'Suite 200',
  location: 'Minneapolis, MN',
  zip: '55401',
  phone: '612-555-0100',
  bookingUrl: 'https://example.com/appointments',
  bookingVerified: true,
  providerUrl: 'https://example.com/clinic',
  providerVerified: true,
  providerPageType: 'clinic',
  insuranceStatus: 'Insurer listed · Exact plan not verified',
  insuranceNotes: [],
  acceptedInsurance: [{
    insurerId: 'healthpartners',
    insurer: 'HealthPartners',
    plans: [],
    sources: [{
      url: 'https://example.com/insurance',
      type: 'clinic',
      dateChecked: '2026-12-09'
    }]
  }]
};

async function openProfile(page, overrides = {}, status = 200) {
  await page.route('**/api/providers/1000000000?*', route =>
    route.fulfill({
      status,
      json: status === 200
        ? { ...provider, ...overrides }
        : { error: 'Provider not found.' }
    })
  );

  await page.goto('/');
  await page.locator('#guest').click();

  await expect(page).toHaveURL(/intake\.html/);
  await expect(page.locator('#sessionLogout')).toBeVisible();

  await page.goto('/details.html?id=1000000000');
}

test('provider profile displays identity and practice address', async ({ page }) => {
  await openProfile(page);

  await expect(page.locator('#providerDetails h2'))
    .toHaveText('Test Medical Provider');

  await expect(page.locator('#providerDetails'))
    .toContainText('Dermatology');

  await expect(page.locator('#providerDetails'))
    .toContainText('100 Test Street');

  await expect(page.locator('#providerDetails'))
    .toContainText('Suite 200');
});

test('verified appointment link opens safely', async ({ page }) => {
  await openProfile(page);

  const booking = page.getByRole('link', {
    name: /Booking Link/
  });

  await expect(booking).toHaveAttribute(
    'href',
    'https://example.com/appointments'
  );

  await expect(booking).toHaveAttribute('target', '_blank');
  await expect(booking).toHaveAttribute('rel', 'noopener noreferrer');
});

test('clinic website is labeled correctly', async ({ page }) => {
  await openProfile(page);

  await expect(page.getByRole('link', {
    name: /Clinic Website/
  })).toHaveAttribute('href', 'https://example.com/clinic');
});

test('individual provider website is labeled correctly', async ({ page }) => {
  await openProfile(page, {
    providerPageType: 'provider'
  });

  await expect(page.getByRole('link', {
    name: /Provider Profile/
  })).toHaveAttribute('href', 'https://example.com/clinic');
});

test('office phone is a callable telephone link', async ({ page }) => {
  await openProfile(page);

  await expect(page.getByRole('link', {
    name: 'Call Office'
  })).toHaveAttribute('href', 'tel:+16125550100');
});

test('unverified booking links are hidden', async ({ page }) => {
  await openProfile(page, {
    bookingVerified: false
  });

  await expect(page.locator('#providerDetails h2')).toBeVisible();

  await expect(page.getByRole('link', {
    name: /Booking Link/
  })).toHaveCount(0);
});

test('unsafe booking and website URLs are rejected', async ({ page }) => {
  await openProfile(page, {
    bookingUrl: 'javascript:alert(1)',
    providerUrl: 'http://example.com'
  });

  await expect(page.locator('#providerDetails h2')).toBeVisible();

  await expect(page.getByRole('link', {
    name: /Booking Link/
  })).toHaveCount(0);

  await expect(page.getByRole('link', {
    name: /Clinic Website/
  })).toHaveCount(0);
});

test('missing booking and phone information is handled honestly', async ({ page }) => {
  await openProfile(page, {
    bookingVerified: false,
    providerVerified: false,
    phone: null
  });

  await expect(page.locator('#providerDetails')).toContainText(
    'No verified online booking link or usable office phone number'
  );

  await expect(page.getByRole('link', {
    name: 'Call Office'
  })).toHaveCount(0);
});

test('published insurance includes a source and verification date', async ({ page }) => {
  await openProfile(page);

  const insurance = page.locator('#insuranceDetails');

  await expect(insurance).toContainText('HealthPartners');
  await expect(insurance).toContainText('2026-12-09');

  await expect(insurance.getByRole('link', {
    name: /Clinic page/
  })).toHaveAttribute('href', 'https://example.com/insurance');
});

test('unknown insurance coverage is displayed', async ({ page }) => {
  await openProfile(page, {
    acceptedInsurance: [],
    insuranceStatus: 'Insurance information unavailable'
  });

  await expect(page.locator('#insuranceDetails')).toContainText(
    'Coverage information unavailable'
  );
});

test('other published insurers do not hide unconfirmed selected coverage', async ({ page }) => {
  await openProfile(page, {
    insuranceStatus: 'Insurance information unavailable'
  });

  await expect(page.locator('#insuranceDetails')).toContainText(
    'Coverage for your selection is unconfirmed'
  );
});

test('missing provider displays a useful error', async ({ page }) => {
  await openProfile(page, {}, 404);

  await expect(page.locator('#message')).toHaveClass(/error/);
  await expect(page.locator('#message')).toContainText('Provider not found');
});

test('back navigation does not expose insurance or specialties in URL', async ({ page }) => {
  await openProfile(page);

  await expect(page.locator('#providerDetails h2')).toBeVisible();

  await expect(page.locator('#backToResults'))
    .toHaveAttribute('href', '/specialists.html');
});

test('provider profile fits mobile viewport', async ({ page }) => {
  await page.setViewportSize({
    width: 390,
    height: 844
  });

  await openProfile(page);

  await expect(page.locator('#providerDetails h2')).toBeVisible();

  const dimensions = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: window.innerWidth
  }));

  expect(dimensions.content).toBeLessThanOrEqual(
    dimensions.viewport + 1
  );
});
