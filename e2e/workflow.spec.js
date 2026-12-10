const { test, expect } = require('@playwright/test');

async function startIntake(page) {
  await page.goto('/');
  await page.locator('#guest').click();

  await expect(page).toHaveURL(/intake\.html/);

  await page.locator('#city').fill('Minneapolis');
  await page.locator('#state').fill('MN');
  await page.locator('#zip').fill('55401');
  await page.locator('#age').fill('23');

  await expect(
    page.locator('#symptomChoices input').first()
  ).toBeVisible();
}

async function selectSymptom(page, symptom) {
  await page.locator('#symptomSearch').fill(symptom);

  const checkbox = page.getByRole('checkbox', {
    name: symptom,
    exact: true
  });

  await expect(checkbox).toBeVisible();
  await checkbox.check();
}

test('intake requires location and age', async ({ page }) => {
  await page.goto('/');
  await page.locator('#guest').click();

  await expect(page).toHaveURL(/intake\.html/);

  await page.locator('#submitSymptoms').click();

  const valid = await page.locator('#intakeForm').evaluate(
    form => form.checkValidity()
  );

  expect(valid).toBe(false);

  await expect(page).toHaveURL(/intake\.html/);
});

test('symptom selection is limited to three', async ({ page }) => {
  await startIntake(page);

  for (let i = 0; i < 3; i++) {
    await page.locator(
      '#symptomChoices input:not(:checked):not(:disabled)'
    ).first().check();

    await expect(page.locator('#selectedCount')).toHaveText(
      `${i + 1} of 3 selected`
    );
  }

  await expect.poll(async () =>
    page.locator(
      '#symptomChoices input:not(:checked):not(:disabled)'
    ).count()
  ).toBe(0);
});

test('routine skin symptoms match dermatology', async ({ page }) => {
  await startIntake(page);

  await selectSymptom(page, 'Acne');

  await page.locator('#submitSymptoms').click();

  await expect(page).toHaveURL(/match\.html/);

  await expect(page.locator('#matches')).toContainText(
    'Dermatology'
  );

  await expect(page.locator('#findSpecialistsBtn')).toBeEnabled();
});

test('emergency symptoms prevent routine progression', async ({ page }) => {
  await startIntake(page);

  await selectSymptom(page, 'Chest Pain');

  await page.locator('#submitSymptoms').click();

  await expect(page.locator('#message')).toHaveClass(/urgent/);
  await expect(page).toHaveURL(/intake\.html/);
});

test('editing intake restores entered information', async ({ page }) => {
  await startIntake(page);

  await selectSymptom(page, 'Acne');
  await page.locator('#submitSymptoms').click();

  await expect(page).toHaveURL(/match\.html/);
  await expect(page.locator('#matches')).toContainText('Dermatology');

  await page.locator('#backToIntake').click();

  await expect(page).toHaveURL(/intake\.html/);

  await expect(page.locator('#city')).toHaveValue('Minneapolis');
  await expect(page.locator('#zip')).toHaveValue('55401');
  await expect(page.locator('#age')).toHaveValue('23');
  await expect(page.locator('#selectedCount')).toHaveText(
    '1 of 3 selected'
  );
});


test('sudden severe headache prevents routine progression', async ({ page }) => {
  await startIntake(page);

  await selectSymptom(page, 'Sudden Severe Headache');

  await page.locator('#submitSymptoms').click();

  await expect(page.locator('#message')).toHaveClass(/urgent/);
  await expect(page).toHaveURL(/intake\.html/);
});

test('emergency symptoms override routine symptoms', async ({ page }) => {
  await startIntake(page);

  await selectSymptom(page, 'Acne');
  await selectSymptom(page, 'Chest Pain');

  await expect(page.locator('#selectedCount')).toHaveText(
    '2 of 3 selected'
  );

  await page.locator('#submitSymptoms').click();

  await expect(page.locator('#message')).toHaveClass(/urgent/);
  await expect(page).toHaveURL(/intake\.html/);
});
