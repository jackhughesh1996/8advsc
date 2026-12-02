import { expect, test } from '@playwright/test';

const unit = '/elements-and-compounds/';

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
});

test('Lesson 5 draft preview renders 12 slides, 3 pending sim slots, LEARN plan, and worksheet key toggle', { tag: '@core' }, async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(unit + 'index.html');
  const card = page.locator('.lesson-card').filter({ hasText: 'Nuclear Fission, Fusion & the Curve of Binding Energy' });
  await expect(card.getByRole('link', { name: 'Preview Lesson 5' })).toHaveAttribute('href', './lesson-5.html');

  await card.getByRole('link', { name: 'Preview Lesson 5' }).click();
  await expect(page.locator('.slide')).toHaveCount(12);
  await expect(page.locator('.slide.is-active')).toContainText('Lesson 05 of 09');
  await expect(page.locator('.projector-topbar').getByRole('link', { name: 'Lesson Plan' })).toHaveAttribute('href', './lesson-5-plan.html');
  await expect(page.locator('.projector-topbar').getByRole('link', { name: 'Worksheet' })).toHaveAttribute('href', './lesson-5-worksheet.html');

  // Check pending simulation slot on Slide 05
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-5');
  const slot1 = page.locator('[data-activity-id="l5-sim-binding-curve"]');
  await expect(slot1.locator('.sim-status-tag')).toHaveText('Awaiting External Simulation');
  await expect(slot1.locator('#sim-prompt-l5-sim-binding-curve')).toHaveValue(/Curve of Binding Energy/);

  // Test live HTML snippet sandbox on Slide 07
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-7');
  const slot2 = page.locator('[data-activity-id="l5-sim-fusion-barrier"]');
  await slot2.getByRole('button', { name: 'Test HTML Snippet' }).click();
  await slot2.locator('#sim-html-input-l5-sim-fusion-barrier').fill('<!doctype html><html><body><h1>Fusion Test</h1></body></html>');
  await slot2.getByRole('button', { name: 'Preview in Slot' }).click();
  await expect(slot2.frameLocator('iframe').locator('h1')).toHaveText('Fusion Test');

  // Slide 09 pending slot present
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-9');
  await expect(page.locator('[data-activity-id="l5-sim-fission-chain"] .sim-status-tag')).toHaveText('Awaiting External Simulation');

  // Slide 02 shows 4-proton -> He-4 puzzle (4.0292 u vs 4.0015 u) and no premature chemical-reaction slide
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-2');
  const slide2 = page.locator('[data-slide-id="mass-defect-puzzle"]');
  await expect(slide2).toBeVisible();
  await expect(slide2.locator('svg[role="img"]')).toBeVisible();
  await expect(slide2).toContainText('4.0292 u');
  await expect(slide2).toContainText('4.0015 u');
  await expect(page.locator('[data-slide-id="chemical-vs-nuclear"]')).toHaveCount(0);

  // Slide 03 Einstein portrait photo frame and bullet inline flow remain intact when overrides hydrate
  await page.addInitScript(() => {
    if (window.top !== window) return;
    try {
      localStorage.setItem('elements_compounds_slide_overrides_v1:fission-fusion-binding', JSON.stringify({
        'mass-defect:formula-item-3': '<strong>c<sup>2</sup></strong> = <span class="tabular-nums">9 × 10<sup>16</sup> m<sup>2</sup>/s<sup>2</sup></span> edited',
      }));
    } catch {
      // Sandboxed simulation iframes lack same-origin storage access
    }
  });
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-3');
  const slide3 = page.locator('[data-slide-id="mass-defect"]');
  await expect(slide3.locator('.photo-frame-subject')).toHaveText('Albert Einstein Portrait');
  await expect(slide3.locator('[data-edit-id="formula-item-3"] .tabular-nums')).toHaveCSS('display', 'inline');

  // Slide 04 Curve of Binding Energy updates nuclide HUD on pointer move
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-4');
  const curveSvg = page.locator('[data-slide-id="binding-curve"] .binding-curve-svg');
  await expect(curveSvg).toBeVisible();
  await expect(page.locator('[data-bc-nuclide]')).toContainText('Fe-56');
  const svgBox = await curveSvg.boundingBox();
  await page.mouse.move(svgBox.x + svgBox.width * 0.91, svgBox.y + svgBox.height * 0.25);
  await expect(page.locator('[data-bc-nuclide]')).toContainText('U-235');
  await expect(page.locator('[data-bc-energy]')).toContainText('7.59 MeV');

  // Slide 06 keeps Deuterium closing bracket on the same line as 2/1 H and renders Fusion photo frame
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-6');
  const slide6 = page.locator('[data-slide-id="nuclear-fusion"]');
  await expect(slide6.locator('.photo-frame-subject')).toHaveText('Sun Core or Tokamak Plasma');
  const bracketAligned = await slide6.locator('.nuclide-group').first().evaluate((group) => {
    const nuclide = group.querySelector('.nuclide');
    const closeText = group.lastChild;
    const nRect = nuclide.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(closeText);
    const bRect = range.getBoundingClientRect();
    return Math.abs(nRect.top - bRect.top) < nRect.height;
  });
  expect(bracketAligned).toBe(true);

  // Slide 08 renders Fission reactor photo frame
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-8');
  await expect(page.locator('[data-slide-id="nuclear-fission"] .photo-frame-subject')).toHaveText('Nuclear Fission Reactor Core');

  // Slide 11 & 12 reveals keep inline tags flowing inside paragraphs
  await page.goto('about:blank');
  await page.goto(unit + 'lesson-5.html#slide-11');
  const q1Ans = page.locator('[data-slide-id="concept-check"] .reveal-answer-box[data-reveal-step]').first();
  await expect(q1Ans).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(q1Ans).not.toHaveClass(/is-reveal-hidden/);
  await expect(q1Ans.locator('p strong')).toHaveCSS('display', 'inline');

  // LEARN Plan alignment
  await page.goto(unit + 'lesson-5-plan.html');
  await expect(page.locator('.lp-subtitle')).toContainText('Slides 01–12');
  await expect(page.locator('.lp-table')).toContainText('4.0292 u');
  await expect(page.locator('.lp-table')).toContainText('Worksheet Part A');
  await expect(page.locator('.lp-table')).toContainText('Worksheet Part C');

  // Double-sided A4 Worksheet + Teacher Answer Key toggle
  await page.goto(unit + 'lesson-5-worksheet.html');
  await expect(page.locator('main')).toContainText('Part A. Reading the Curve of Binding Energy (Q1–Q4)');
  await expect(page.locator('main')).toContainText('4.0292 u');
  await expect(page.locator('main')).toContainText('Part C. Balance Fission & Fusion Equations (Q1–Q4)');
  const keyParagraph = page.locator('.ws-key-paragraph').first();
  await expect(keyParagraph).toBeHidden();
  await page.getByRole('button', { name: 'Teacher Answer Key' }).click();
  await expect(keyParagraph).toBeVisible();
  await expect(page.locator('.ws-write-line').first()).toBeHidden();
  await page.getByRole('button', { name: 'Student Worksheet' }).click();
  await expect(keyParagraph).toBeHidden();

  expect(errors).toEqual([]);
});
