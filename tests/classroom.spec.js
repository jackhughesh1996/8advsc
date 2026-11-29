import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { LESSONS, PUBLISHED_LESSONS } from '../elements-and-compounds/assets/lessons.js';

const unit = '/elements-and-compounds/';
const cachePrefix = 'elements_compounds_slide_overrides_v1:';

test.beforeEach(async ({ page }) => {
  await page.route('https://**', (route) => route.abort());
});

test('published activity progress stays accurate across browser visits', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit);
  const activityCount = page.locator('#hub-activities-count');
  const initialCount = await activityCount.textContent();
  const match = initialCount.match(/^0 \/ (\d+) activities complete$/);
  expect(match).toBeTruthy();
  const total = Number(match[1]);
  expect(total).toBeGreaterThan(1);

  await page.goto(unit + 'lesson-5.html#slide-3');
  const complete = page.locator('[data-sim-complete-toggle]');
  await expect(complete).toBeVisible();
  await expect(page.frameLocator('.slide.is-active iframe').locator('body')).toBeVisible();
  await complete.click();
  await page.reload();
  await expect(complete).toHaveAttribute('aria-pressed', 'true');

  // Simulate a previously saved item that was removed from the current deck.
  await page.evaluate(() => {
    const key = 'elements_compounds_unit_v2';
    const progress = JSON.parse(localStorage.getItem(key));
    progress.lessons['lesson-5'].activities['retired-activity'] = { completed: true };
    localStorage.setItem(key, JSON.stringify(progress));
  });
  await page.goto(unit);
  await expect(activityCount).toHaveText(`1 / ${total} activities complete`);
  await expect(page.locator('#hub-progress-pct')).toHaveText(`${Math.round(100 / total)}%`);

  await page.goto(unit + 'lesson-2.html');
  await expect(page.locator('#proj-next-slide')).toBeVisible();
  await page.goto(unit);
  await expect(activityCount).toHaveText(`1 / ${total} activities complete`);
});

test('draft previews stay out of the Compass export and published navigation', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit);
  await expect(page.locator('.lesson-card')).toHaveCount(LESSONS.length);
  for (const lesson of LESSONS.filter((entry) => entry.status === 'draft')) {
    await expect(page.getByRole('link', { name: `Preview Lesson ${lesson.number}` })).toBeVisible();
  }
  await expect(page.locator('[data-compass-download]')).toHaveCount(PUBLISHED_LESSONS.length);
  await page.locator('[data-open-compass-export]').click();
  await expect(page.locator('[data-compass-modal-download]')).toHaveCount(PUBLISHED_LESSONS.length);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download All/ }).click();
  const zip = await readFile(await (await download).path());
  for (const lesson of LESSONS) {
    expect(zip.includes(`lesson-${lesson.number}-compass.html`)).toBe(lesson.status === 'published');
  }

  const bondingPublished = PUBLISHED_LESSONS.some(({ id }) => id === 'lesson-6');
  await page.goto(unit + 'lesson-5.html');
  const nextLesson = page.locator('.topbar-actions [data-published-lesson-link="lesson-6"]');
  await expect(nextLesson).toHaveJSProperty('hidden', !bondingPublished);
});

test('presenter reveals and Lesson 3 keyboard interactions load from the site', { tag: '@core' }, async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(unit + 'lesson-3.html');
  await expect(page.locator('#proj-next-slide')).toBeVisible();
  const firstSlide = page.locator('.slide.is-active');
  const firstReveal = firstSlide.locator('[data-reveal-step]').first();
  await expect(firstReveal).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight');
  await expect(firstReveal).not.toHaveClass(/is-reveal-hidden/);

  await page.locator('.slide-num-btn[data-slide-idx="1"]').click();
  const timeline = page.locator('.slide.is-active[data-activity="cosmic-timeline"]');
  await expect(timeline).toBeVisible();
  const visibleThought = timeline.locator('[data-cosmic-explanation]');
  const thought = await visibleThought.textContent();
  await page.keyboard.press('ArrowDown');
  await expect(visibleThought).not.toHaveText(thought.trim());
  expect(errors).toEqual([]);
});

for (const [kind, storageId, key] of [
  ['stable', 'chemical-bonding', 'introduction:title'],
  ['legacy', 'lesson-6', 's0-b1'],
]) {
  test(`${kind} Lesson 6 edit follows its content after inserting a slide`, async ({ page }) => {
    await page.addInitScript(({ storageId, key, cachePrefix }) => {
      localStorage.setItem(cachePrefix + storageId, JSON.stringify({ [key]: 'Teacher-edited title' }));
    }, { storageId, key, cachePrefix });
    await page.route('**/lesson-6.html', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /(<div class="slideshow-stage"[^>]*>)/,
        '$1<section class="slide" data-slide-id="inserted" data-slide-title="Inserted slide">' +
          '<h1 data-edit-id="title">Inserted title</h1></section>'
      );
      await route.fulfill({ response, body });
    });

    await page.goto(unit + 'lesson-6.html');
    await expect(page.locator('[data-slide-id="introduction"] h1')).toHaveText('Teacher-edited title');
    await expect(page.locator('[data-slide-id="inserted"] h1')).toHaveText('Inserted title');
  });
}
