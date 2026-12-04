import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { LESSONS } from '../elements-and-compounds/assets/lessons.js';

const unit = '/elements-and-compounds/';

for (const lesson of LESSONS.filter((entry) => entry.planHref)) {
  test(`Lesson ${lesson.number} classroom resources fit A4`, async ({ page }) => {
    async function expectPages(count) {
      await page.evaluate(() => document.fonts.ready);
      const pdf = await PDFDocument.load(await page.pdf({ format: 'A4', preferCSSPageSize: true }));
      expect(pdf.getPageCount()).toBe(count);
    }
    await page.goto(unit + lesson.planHref);
    await expectPages(1);
    if (lesson.worksheetHref) {
      await page.goto(unit + lesson.worksheetHref);
      await expectPages(2);
      await page.locator('[data-ws-mode="key"]').click();
      await expect(page.locator('body')).toHaveAttribute('data-worksheet-mode', 'key');
      await expectPages(2);
    }
  });
}

test('previously distributed lesson links keep their topic and slide', { tag: '@core' }, async ({ page }) => {
  for (const [oldNumber, topic] of [['6', 'periodic-trends'], ['7', 'chemical-bonding'], ['5b', 'half-life-random-decay']]) {
    await page.goto(unit + 'lesson-' + oldNumber + '.html#slide-2');
    await expect(page).toHaveURL(new RegExp(topic + '\\.html#slide-2$'));
    await expect(page.locator('.slide').nth(1)).toHaveClass(/is-active/);
  }
});

test('a Firebase outage preserves keyboard navigation and answer reveal', { tag: '@core' }, async ({ page }) => {
  await page.route(/\/firebase-store(?:-[\w-]+)?\.js$/, route => route.abort());
  await page.goto(unit + 'what-is-an-element.html');
  const slide = page.locator('.slide').first();
  const reveal = slide.locator('[data-reveal-step]').first();
  await expect(reveal).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight');
  await expect(reveal).not.toHaveClass(/is-reveal-hidden/);
  await page.locator('.slide-num-btn[data-slide-idx="1"]').click();
  await expect(page.locator('.slide').nth(1)).toHaveClass(/is-active/);
});
