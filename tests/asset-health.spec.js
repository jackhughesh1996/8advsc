import { test, expect } from './resource-test.js';
import { LESSONS } from '../elements-and-compounds/assets/lessons.js';

const unit = '/elements-and-compounds/';

test('Lesson 5 tokamak image stays below the classroom transfer budget', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', route => route.abort());
  await page.goto(unit + 'fission-fusion-binding.html');
  const image = page.locator('img[src*="tokamak"]');
  await expect(image).toHaveCount(1);
  await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
  const url = await image.evaluate(el => el.currentSrc);
  const response = await page.request.get(url);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('image/webp');
  expect((await response.body()).length).toBeLessThan(400000);
});

test('all registered LEARN plans retain their school logo in both serving modes', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', route => route.abort());
  for (const lesson of LESSONS.filter(entry => entry.planHref)) {
    await page.goto(unit + lesson.planHref);
    const logo = page.locator('img.lp-school-logo');
    await expect(logo, lesson.title).toHaveCount(1);
    await expect.poll(() => logo.evaluate(el => el.naturalWidth), { message: lesson.title }).toBeGreaterThan(0);
  }
});
