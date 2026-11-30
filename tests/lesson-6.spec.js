import { expect, test } from '@playwright/test';

const unit = '/elements-and-compounds/';

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
});

test('Lesson 6 is published with 11 slides and aligned classroom materials', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'index.html');
  const card = page.locator('.lesson-card').filter({ hasText: 'Chemical Bonding & Basic Formulas' });
  await expect(card.getByRole('link', { name: 'Lesson Plan' })).toHaveAttribute('href', './lesson-6-plan.html');
  await expect(card.getByRole('link', { name: 'Worksheet' })).toHaveAttribute('href', './lesson-6-worksheet.html');

  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Compass HTML' }).click();
  expect((await download).suggestedFilename()).toBe('lesson-6-compass.html');

  await card.getByRole('link', { name: 'Open Lesson 6' }).click();
  await expect(page.locator('.slide')).toHaveCount(11);
  await expect(page.locator('#proj-next-slide')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.criteria-list li').first()).toHaveClass(/is-revealed/);
  await expect(page.locator('.projector-topbar').getByRole('link', { name: 'Lesson Plan' })).toBeVisible();
  await expect(page.locator('.projector-topbar').getByRole('link', { name: 'Worksheet' })).toBeVisible();
});

test('Slide 02 renders full 118-element Periodic Table with zone filters, metalloid boundary, and EN readout', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'lesson-6.html#slide-2');
  const grid = page.locator('[data-slide-id="recap-bridge"] [data-pt-grid]');
  await expect(grid.locator('.l6-pt-tile')).toHaveCount(118);
  await expect(grid.locator('[data-pt-z="14"]')).toHaveClass(/zone-metalloid/);
  await expect(grid.locator('[data-pt-z="1"]')).toHaveClass(/zone-nonmetal/);
  await expect(grid.locator('[data-pt-z="18"]')).toHaveClass(/zone-noble-gas/);

  const inspector = page.locator('[data-slide-id="recap-bridge"] [data-pt-inspector]');
  await expect(inspector).toContainText('Na · Sodium');
  await expect(inspector).toContainText('0.93');

  await page.locator('[data-pt-zone="noble-gas"]').click();
  await expect(grid.locator('[data-pt-z="11"]')).toHaveClass(/is-dimmed/);
  await expect(grid.locator('[data-pt-z="10"]')).not.toHaveClass(/is-dimmed/);
  await expect(inspector).toContainText('Ne · Neon');
  await expect(inspector).toContainText('Excluded');

  await page.locator('[data-pt-zone="all"]').click();
  await expect(grid.locator('[data-pt-z="11"]')).not.toHaveClass(/is-dimmed/);
  await grid.locator('[data-pt-z="9"]').click();
  await expect(inspector).toContainText('F · Fluorine');
  await expect(inspector).toContainText('3.98');
});

test('Slides 04–06 mount interactive bonding simulations and record sim-complete observations', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'lesson-6.html#slide-4');
  const ionicSlot = page.locator('[data-activity-id="l6-sim-ionic-transfer"]');
  await expect(ionicSlot.locator('.sim-status-tag')).toHaveText('Interactive Simulation');
  await expect(ionicSlot.locator('.sim-prompt-textarea')).toHaveCount(0);
  const ionicFrame = ionicSlot.frameLocator('iframe');
  await expect(ionicFrame.getByRole('heading', { name: /Ionic Electron Transfer/ })).toBeVisible();
  await ionicFrame.getByRole('button', { name: /Mg \+ O/ }).click();
  await ionicFrame.getByRole('tab', { name: /4\. 3D Ionic Lattice/ }).click();
  await expect(ionicFrame.locator('#stageStatus')).toContainText('Step 4 of 4');
  await ionicFrame.getByRole('button', { name: /Log Observation & Complete/ }).click();
  await expect(ionicSlot.locator('.sim-status-tag')).toHaveText('✓ Completed');

  await page.locator('.slide-num-btn[data-slide-idx="4"]').click();
  const covSlot = page.locator('[data-activity-id="l6-sim-covalent-sharing"]');
  await expect(covSlot.locator('.sim-status-tag')).toHaveText('Interactive Simulation');
  const covFrame = covSlot.frameLocator('iframe');
  await expect(covFrame.getByRole('heading', { name: /Covalent Dot-and-Cross/ })).toBeVisible();
  await covFrame.getByRole('button', { name: /Water/ }).click();
  await covFrame.getByRole('button', { name: /Highlight Full Shells/ }).click();
  await expect(covFrame.locator('#atom-inspect-summary')).toContainText('shared pairs count');
  await covFrame.getByRole('button', { name: /Log Observation & Complete/ }).click();
  await expect(covSlot.locator('.sim-status-tag')).toHaveText('✓ Completed');

  await page.locator('.slide-num-btn[data-slide-idx="5"]').click();
  const metSlot = page.locator('[data-activity-id="l6-sim-metallic-sea"]');
  await expect(metSlot.locator('.sim-status-tag')).toHaveText('Interactive Simulation');
  const metFrame = metSlot.frameLocator('iframe');
  await expect(metFrame.getByRole('heading', { name: /Metallic Lattice/ })).toBeVisible();
  await metFrame.getByRole('button', { name: /Apply.*Voltage/i }).click();
  await metFrame.getByRole('button', { name: /Hammer.*Force/i }).click();
  await expect(metFrame.locator('#macro-title')).toContainText('Malleability');
  await metFrame.getByRole('button', { name: /Log Observation & Complete/ }).click();
  await expect(metSlot.locator('.sim-status-tag')).toHaveText('✓ Completed');
});

test('Activities 1–5 and simulations evaluate, persist, and update Unit Hub progress', { tag: '@core' }, async ({ page }) => {
  // Activity 1: Bond Predictor (Slide 03)
  await page.goto(unit + 'lesson-6.html#slide-3');
  const expectedBonds = [
    ['nacl', 'Ionic'],
    ['co', 'Covalent'],
    ['cuzn', 'Metallic'],
    ['mgf', 'Ionic'],
    ['hcl', 'Covalent'],
  ];
  for (const [pairId, label] of expectedBonds) {
    await page.locator(`[data-pair-id="${pairId}"]`).getByRole('button', { name: label, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Check Predictions' }).click();
  await expect(page.locator('[data-slide-id="predict-bonding"] .activity-feedback')).toContainText('5 bond predictions correct');

  // Slide 04 Sim Complete
  await page.locator('.slide-num-btn[data-slide-idx="3"]').click();
  await page.locator('[data-activity-id="l6-sim-ionic-transfer"] [data-sim-complete-toggle]').click();

  // Slide 05 Sim Complete
  await page.locator('.slide-num-btn[data-slide-idx="4"]').click();
  await page.locator('[data-activity-id="l6-sim-covalent-sharing"] [data-sim-complete-toggle]').click();

  // Activity 2 & Metallic Sim (Slide 06)
  await page.locator('.slide-num-btn[data-slide-idx="5"]').click();
  await page.locator('[data-activity-id="l6-sim-metallic-sea"] [data-sim-complete-toggle]').click();
  const cardPairs = [
    ['transferred', 'ionic'],
    ['ionic-lattice', 'ionic'],
    ['shared', 'covalent'],
    ['molecules', 'covalent'],
    ['delocalised', 'metallic'],
    ['metallic-lattice', 'metallic'],
  ];
  for (const [itemId, binId] of cardPairs) {
    await page.locator(`[data-item-id="${itemId}"]`).click();
    await page.locator(`[data-bin="${binId}"] .classify-bin-title`).click();
  }
  await page.getByRole('button', { name: 'Check Matches' }).click();
  await expect(page.locator('[data-slide-id="metallic-bonding"] .activity-feedback')).toContainText('All 6 items classified correctly');

  // Activity 3: Formula Counter (Slide 08)
  await page.locator('.slide-num-btn[data-slide-idx="7"]').click();
  const countSpecs = [
    ['h2o', '2', '3', '2 H, 1 O'],
    ['ch4', '2', '5', '1 C, 4 H'],
    ['al2o3', '2', '5', '2 Al, 3 O'],
    ['cocl2', '2', '3', '1 Co, 2 Cl'],
  ];
  for (const [id, els, atoms, breakdown] of countSpecs) {
    const card = page.locator(`[data-counter-id="${id}"]`);
    await card.locator('[data-counter-field="elements"]').fill(els);
    await card.locator('[data-counter-field="atoms"]').fill(atoms);
    await card.locator('[data-counter-field="breakdown"]').fill(breakdown);
  }
  await page.getByRole('button', { name: 'Check Counts' }).click();
  await expect(page.locator('[data-slide-id="reading-formulas"] .activity-feedback')).toContainText('All 4 formulas counted accurately');

  // Activity 4: Formula Fixer with error diagnostics (Slide 10)
  await page.locator('.slide-num-btn[data-slide-idx="9"]').click();
  const fixSpecs = [
    ['nacl', 'capitalisation', 'NaCl'],
    ['h2o', 'capitalisation', 'H₂O'],
    ['mgcl2', 'subscript', 'MgCl2'],
    ['kbr', 'omit-one', 'KBr'],
    ['cacl2', 'charge-balance', 'CaCl₂'],
    ['clna', 'element-order', 'NaCl'],
  ];
  for (const [name, diag, formula] of fixSpecs) {
    const row = page.locator(`[data-fixer-row="${name}"]`);
    await row.locator('select').selectOption(diag);
    await row.locator('input').fill(formula);
  }
  await page.getByRole('button', { name: 'Check Formulas' }).click();
  await expect(page.locator('[data-formula-status]')).toHaveText('6 of 6 formulas diagnosed and fixed.');

  await page.reload();
  await expect(page.locator('[data-fixer-row="h2o"] input')).toHaveValue('H₂O');
  await page.locator('[data-fixer-row="h2o"] input').fill('h2o');
  await page.getByRole('button', { name: 'Check Formulas' }).click();
  await expect(page.locator('[data-formula-status]')).toContainText('5 of 6');
  await page.locator('[data-fixer-row="h2o"] input').fill('H2O');
  await page.getByRole('button', { name: 'Check Formulas' }).click();
  await expect(page.locator('[data-formula-status]')).toContainText('6 of 6');

  // Activity 5: Synthesis Challenge (Slide 11)
  await page.locator('.slide-num-btn[data-slide-idx="10"]').click();
  const synthSpecs = [
    ['ko', 'ionic', 'transfer', 'K₂O'],
    ['cf', 'covalent', 'share', 'CF4'],
    ['alal', 'metallic', 'delocalised', 'Al'],
  ];
  for (const [id, bond, elec, formula] of synthSpecs) {
    const row = page.locator(`[data-synth-id="${id}"]`);
    await row.locator('[data-synth-field="bond"]').selectOption(bond);
    await row.locator('[data-synth-field="electrons"]').selectOption(elec);
    await row.locator('[data-synth-field="formula"]').fill(formula);
  }
  await page.getByRole('button', { name: 'Check Synthesis' }).click();
  await expect(page.locator('[data-slide-id="synthesis-exit"] .activity-feedback')).toContainText('All 3 synthesis challenges mastered');

  // Persistence & Unit Hub tally
  await page.goto(unit + 'index.html');
  const hubCard = page.locator('.lesson-card').filter({ hasText: 'Chemical Bonding & Basic Formulas' });
  await expect(hubCard).toContainText('8/8 activities');
});

test('LEARN lesson plan aligns to Slides 01–11 and worksheet toggles views', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'lesson-6-plan.html');
  await expect(page.locator('.lp-subtitle')).toContainText('Slides 01–11');
  await expect(page.locator('.lp-table')).toContainText('Slide 11');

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
