import { expect, test } from '@playwright/test';

const unit = '/elements-and-compounds/';

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
});

test('Lesson 6 is published with its classroom materials', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'index.html');
  const card = page.locator('.lesson-card').filter({ hasText: 'Chemical Bonding & Basic Formulas' });
  await expect(card.getByRole('link', { name: 'Lesson Plan' })).toHaveAttribute('href', './lesson-6-plan.html');
  await expect(card.getByRole('link', { name: 'Worksheet' })).toHaveAttribute('href', './lesson-6-worksheet.html');
  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Compass HTML' }).click();
  expect((await download).suggestedFilename()).toBe('lesson-6-compass.html');
  await card.getByRole('link', { name: 'Open Lesson 6' }).click();
  await expect(page.locator('.slide')).toHaveCount(10);
  await expect(page.locator('#proj-next-slide')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-edit-id="recall-answer"]')).toHaveClass(/is-revealed/);
  await expect(page.locator('.projector-topbar').getByRole('link', { name: 'Worksheet' })).toBeVisible();
});

test('bonding models register completion after all three core examples', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'lesson-6.html#slide-6');
  const sim = page.frameLocator('iframe[title="Bonding Simulator"]');
  const complete = page.locator('[data-sim-complete-toggle]');
  await expect(sim.getByRole('button', { name: 'Track Electrons' })).toBeDisabled();

  for (const [model, prediction] of [['NaCl', 'Transfer'], ['Cl₂', 'Share a pair'], ['Mg', 'Spread through the solid']]) {
    await sim.getByRole('button', { name: model, exact: true }).click();
    await sim.getByRole('radio', { name: prediction, exact: true }).check();
    await sim.getByRole('button', { name: 'Track Electrons' }).click();
    await expect(sim.getByText('Prediction matched.', { exact: false })).toBeVisible();
    await sim.locator('#stage').press('ArrowDown');
    await expect(sim.getByRole('heading', { name: /Reveal the structure/ })).toBeVisible();
  }

  await expect(sim.getByRole('status')).toHaveText('3 of 3 core models explored');
  await expect(complete).toHaveAttribute('aria-pressed', 'true');
  await sim.locator('#stage').press('Escape');
  await expect(page.locator('#proj-next-slide')).toBeFocused();
  await page.reload();
  await expect(complete).toHaveAttribute('aria-pressed', 'true');
});

test('Formula Fixer marks case and accepts both kinds of subscript', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'lesson-6.html#slide-9');
  await expect(page.locator('#proj-next-slide')).toBeVisible();
  const symbol = page.locator('#fix-chlorine');
  const molecule = page.locator('#fix-carbon-dioxide');
  const ionic = page.locator('#fix-magnesium-chloride');
  const submit = page.getByRole('button', { name: 'Check Formulas' });
  await symbol.fill('CL');
  await molecule.fill('CO₂');
  await ionic.fill('MgCl2');
  await submit.click();
  await expect(symbol).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('[data-formula-status]')).toHaveText('2 of 3 correct.');
  await symbol.fill('Cl');
  await submit.click();
  await expect(page.locator('[data-formula-status]')).toHaveText('3 of 3 correct.');
  await page.reload();
  await expect(molecule).toHaveValue('CO₂');
  await expect(ionic).toHaveValue('MgCl2');
  await expect(page.locator('[data-formula-status]')).toHaveText('3 of 3 correct.');
  await page.goto(unit + 'index.html');
  const card = page.locator('.lesson-card').filter({ hasText: 'Chemical Bonding & Basic Formulas' });
  await expect(card).toContainText('1/2 activities');
});

test('worksheet switches between student and worked-answer views', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'lesson-6-worksheet.html');
  const explanation = page.locator('.ws-key-paragraph').first();
  await expect(explanation).toBeHidden();
  await page.getByRole('button', { name: 'Teacher Answer Key' }).click();
  await expect(explanation).toBeVisible();
  await expect(page.locator('.ws-write-line').first()).toBeHidden();
  await page.getByRole('button', { name: 'Student Worksheet' }).click();
  await expect(explanation).toBeHidden();
  await expect(page.locator('.ws-write-line').first()).toBeVisible();
});
