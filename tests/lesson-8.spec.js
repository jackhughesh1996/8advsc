import { readFile } from 'node:fs/promises';
import { expect, test } from './resource-test.js';

const unit = '/elements-and-compounds/';

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
});

test('Lesson 8 is published with 13 slides as a teacher-led deck and aligned classroom materials', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'index.html');
  const card = page.locator('.lesson-card').filter({ hasText: 'Chemical Bonding & Basic Formulas' });
  await expect(card.locator('.status-indicator')).toHaveText('Teacher projection');
  await expect(card.locator('.lesson-card-progress-text')).toHaveText('Teacher-led deck');
  await expect(card.getByRole('link', { name: 'Lesson Plan' })).toHaveAttribute('href', './chemical-bonding-plan.html');
  await expect(card.getByRole('link', { name: 'Worksheet' })).toHaveAttribute('href', './chemical-bonding-worksheet.html');

  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Compass HTML' }).click();
  const compassDownload = await download;
  expect(compassDownload.suggestedFilename()).toBe('lesson-12-compass.html');
  const compassHtml = await readFile(await compassDownload.path(), 'utf8');
  expect(compassHtml).toContain('https://jackhughesh1996.github.io/8advsc/elements-and-compounds/chemical-bonding.html');

  await card.getByRole('link', { name: 'Open Lesson 12' }).click();
  await expect(page.locator('.slide')).toHaveCount(13);
  await expect(page.locator('#proj-next-slide')).toBeVisible();
  await expect(page.locator('.proj-progress-wrap')).toHaveCount(0);
  await expect(page.locator('#slideshow-workspace input, #slideshow-workspace select, #slideshow-workspace textarea')).toHaveCount(0);
  await expect(page.locator('.l6-seg-btn, .classify-bin, [data-sim-complete-toggle]')).toHaveCount(0);

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.criteria-list li').first()).toHaveClass(/is-revealed/);
  await expect(page.locator('.projector-topbar').getByRole('link', { name: 'Lesson Plan' })).toBeVisible();
  await expect(page.locator('.projector-topbar').getByRole('link', { name: 'Worksheet' })).toBeVisible();
});

test('Slide 03 renders full 118-element Periodic Table with zone filters, metalloid boundary, and EN readout', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'chemical-bonding.html#slide-3');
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

test('Slides 05–07 mount interactive bonding simulations for projector demonstration without completion counters', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'chemical-bonding.html#slide-5');
  const ionicSlot = page.locator('[data-activity-id="l6-sim-ionic-transfer"]');
  await expect(ionicSlot.locator('[data-sim-badge]')).toHaveText('Teacher Simulation');
  await expect(ionicSlot.locator('[data-sim-complete-toggle]')).toHaveCount(0);
  const ionicFrame = ionicSlot.frameLocator('iframe');
  await expect(ionicFrame.getByRole('heading', { name: /Ionic Electron Transfer/ })).toBeVisible();
  await ionicFrame.getByRole('button', { name: /Mg \+ O/ }).click();
  await ionicFrame.getByRole('tab', { name: /4\. 3D Ionic Lattice/ }).click();
  await expect(ionicFrame.locator('#stageStatus')).toContainText('Step 4 of 4');

  await page.locator('.slide-num-btn[data-slide-idx="5"]').click();
  const covSlot = page.locator('[data-activity-id="l6-sim-covalent-sharing"]');
  await expect(covSlot.locator('[data-sim-badge]')).toHaveText('Teacher Simulation');
  const covFrame = covSlot.frameLocator('iframe');
  await expect(covFrame.getByRole('heading', { name: /Covalent Dot-and-Cross/ })).toBeVisible();
  await covFrame.getByRole('button', { name: /Water/ }).click();
  await covFrame.getByRole('button', { name: /Highlight Full Shells/ }).click();
  await expect(covFrame.locator('#atom-inspect-summary')).toContainText('shared pairs count');

  await page.locator('.slide-num-btn[data-slide-idx="6"]').click();
  const metSlot = page.locator('[data-activity-id="l6-sim-metallic-sea"]');
  await expect(metSlot.locator('[data-sim-badge]')).toHaveText('Teacher Simulation');
  const metFrame = metSlot.frameLocator('iframe');
  await expect(metFrame.getByRole('heading', { name: /Metallic Lattice/ })).toBeVisible();
  await metFrame.getByRole('button', { name: /Apply.*Voltage/i }).click();
  await metFrame.getByRole('button', { name: /Hammer.*Force/i }).click();
  await expect(metFrame.locator('#macro-title')).toContainText('Malleability');

  const partASummary = page.locator('[data-slide-id="metallic-bonding"] .reveal-answer-box[data-reveal-step]');
  await expect(partASummary).toHaveClass(/is-reveal-hidden/);
  await page.locator('[data-slide-id="metallic-bonding"] .slide-title-md').click();
  await page.keyboard.press('ArrowDown');
  await expect(partASummary).not.toHaveClass(/is-reveal-hidden/);
});

test('Slides 04 and 09–13 keep answers hidden until teacher reveal and distinguish molecules from lattice ratios', { tag: '@core' }, async ({ page }) => {
  // Slide 04: Bond predictor prompts
  await page.goto(unit + 'chemical-bonding.html#slide-4');
  const s3Reveals = page.locator('[data-slide-id="predict-bonding"] [data-reveal-step]');
  await expect(s3Reveals).toHaveCount(5);
  await expect(s3Reveals.first()).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(s3Reveals.first()).not.toHaveClass(/is-reveal-hidden/);
  await expect(s3Reveals.first()).toContainText('Ionic');

  // Slide 09: Conductivity observations visible immediately; particle explanations & highlights revealed sequentially
  await page.goto('about:blank');
  await page.goto(unit + 'chemical-bonding.html#slide-9');
  const s8 = page.locator('[data-slide-id="conductivity-check"]');
  await expect(s8).toContainText('Conducts');
  await expect(s8).toContainText('Does NOT conduct');
  await expect(s8).toContainText('Worksheet Part B Q3');
  const s8Reveals = s8.locator('.reveal-answer-box[data-reveal-step]');
  await expect(s8Reveals).toHaveCount(3);
  await expect(s8Reveals.first()).toHaveClass(/is-reveal-hidden/);
  await expect(s8.locator('.diagram-highlight').first()).toHaveCSS('opacity', '0');
  await page.keyboard.press('ArrowDown');
  await expect(s8Reveals.first()).not.toHaveClass(/is-reveal-hidden/);
  await expect(s8.locator('.diagram-highlight').first()).toHaveCSS('opacity', '1');
  await expect(s8Reveals.first()).toContainText('Delocalised valence electrons');

  // Slide 10: Molecule counts vs. lattice simplest ion ratios
  await page.goto('about:blank');
  await page.goto(unit + 'chemical-bonding.html#slide-10');
  const s9 = page.locator('[data-slide-id="reading-formulas"]');
  await expect(s9).toContainText('exact atoms inside one separate molecule');
  await expect(s9).toContainText('simplest whole-number ratio of ions');
  const s9Reveals = s9.locator('.reveal-answer-box[data-reveal-step]');
  await expect(s9Reveals).toHaveCount(4);
  await expect(s9Reveals.nth(2)).toHaveClass(/is-reveal-hidden/);
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(s9Reveals.nth(2)).not.toHaveClass(/is-reveal-hidden/);
  await expect(s9Reveals.nth(2)).toContainText('simplest ratio in a continuous lattice');

  // Slide 11: Modelled (MgCl2), Guided Together (Li2O), Fresh on Paper (Al2O3)
  await page.goto('about:blank');
  await page.goto(unit + 'chemical-bonding.html#slide-11');
  const s10 = page.locator('[data-slide-id="ionic-formulas"]');
  await expect(s10).toContainText('1. Teacher Models');
  await expect(s10).toContainText('2. Complete Together');
  await expect(s10).toContainText('3. Your Turn on Paper');
  const s10Reveals = s10.locator('.reveal-answer-box[data-reveal-step]');
  await expect(s10Reveals).toHaveCount(3);
  await expect(s10Reveals.nth(2)).toHaveClass(/is-reveal-hidden/);
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(s10Reveals.nth(0)).toContainText('MgCl2');
  await expect(s10Reveals.nth(1)).toContainText('Li2O');
  await expect(s10Reveals.nth(2)).toContainText('Al2O3');
  await expect(s10Reveals.nth(2)).toContainText('+6');

  // Slide 12 & Slide 13: Mistake diagnosis and synthesis reveals
  await page.goto('about:blank');
  await page.goto(unit + 'chemical-bonding.html#slide-12');
  const s11First = page.locator('[data-slide-id="formula-mistakes"] .reveal-answer-box[data-reveal-step]').first();
  await expect(s11First).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(s11First).toContainText('NaCl');

  await page.goto('about:blank');
  await page.goto(unit + 'chemical-bonding.html#slide-13');
  const s12Reveals = page.locator('[data-slide-id="synthesis-exit"] .reveal-answer-box[data-reveal-step]');
  await expect(s12Reveals).toHaveCount(3);
  await expect(s12Reveals.first()).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(s12Reveals.first()).toContainText('K2O');
});

test('LEARN lesson plan aligns to Slides 01–13 and worksheet numbers all questions with key toggle', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'lesson-8-plan.html');
  await expect(page.locator('.lp-subtitle')).toContainText('Slides 01–13');
  await expect(page.locator('.lp-table')).toContainText('Slide 09');
  await expect(page.locator('.lp-table')).toContainText('Slide 13');
  await expect(page.locator('.lp-table')).toContainText('Worksheet Part A Q1');
  await expect(page.locator('.lp-table')).toContainText('Worksheet Part B Q3');
  await expect(page.locator('.lp-table')).toContainText('Worksheet Part C Q1–Q4');
  await expect(page.locator('.lp-table')).toContainText('Worksheet Part D Q1–Q4');

  await page.goto(unit + 'lesson-8-worksheet.html');
  await expect(page.locator('main')).toContainText('Part A. Compare three bonding models (Q1–Q3)');
  await expect(page.locator('main')).toContainText('Part B. Explain the model (Q1–Q3)');
  await expect(page.locator('main')).toContainText('Part C. Read a formula (Q1–Q4)');
  await expect(page.locator('main')).toContainText('Part D. Write a neutral formula (Q1–Q4)');
  await expect(page.locator('main')).toContainText('4. How does the capitalisation');
  await expect(page.locator('main')).toContainText('4. Challenge: Mg2Cl4');

  const explanation = page.locator('.ws-key-paragraph').first();
  await expect(explanation).toBeHidden();
  await page.getByRole('button', { name: 'Teacher Answer Key' }).click();
  await expect(explanation).toBeVisible();
  await expect(page.locator('.ws-write-line').first()).toBeHidden();
  await page.getByRole('button', { name: 'Student Worksheet' }).click();
  await expect(explanation).toBeHidden();
  await expect(page.locator('.ws-write-line').first()).toBeVisible();
});
