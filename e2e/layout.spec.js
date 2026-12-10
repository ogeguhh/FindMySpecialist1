const { test, expect } = require('@playwright/test');

const pages = [
  '/index.html',
  '/login.html',
  '/signup.html',
  '/intake.html',
  '/match.html',
  '/specialists.html'
];

for (const route of pages) {
  test(`mobile layout does not overflow: ${route}`, async ({ page }) => {
    await page.setViewportSize({
      width: 390,
      height: 844
    });

    await page.goto('/');
    await page.locator('#guest').click();

    await expect(page).toHaveURL(/intake\.html/);

    await page.goto(route);

    await expect(page.locator('main')).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      content: document.documentElement.scrollWidth,
      viewport: window.innerWidth
    }));

    expect(dimensions.content).toBeLessThanOrEqual(
      dimensions.viewport + 1
    );
  });
}
