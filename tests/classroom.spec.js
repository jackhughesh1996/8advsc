import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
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
      localStorage.setItem(cachePrefix + storageId, JSON.stringify({ [key]: 'Teacher-edited H<sub>2</sub>O and O<sup>2−</sup>' }));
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
    await expect(page.locator('[data-slide-id="introduction"] h1')).toHaveText('Teacher-edited H2O and O2−');
    await expect(page.locator('[data-slide-id="introduction"] h1 sub')).toHaveText('2');
    await expect(page.locator('[data-slide-id="introduction"] h1 sup')).toHaveText('2−');
    await expect(page.locator('[data-slide-id="inserted"] h1')).toHaveText('Inserted title');
  });
}

async function collectUnitFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectUnitFiles(fullPath)));
    } else if (entry.name.endsWith('.html') || entry.name.endsWith('.js')) {
      files.push(fullPath);
    }
  }
  return files;
}

test('superscripts and subscripts avoid Unicode script characters and render uniformly', { tag: '@core' }, async ({ page }) => {
  const unitDir = path.resolve(process.cwd(), 'elements-and-compounds');
  const files = await collectUnitFiles(unitDir);
  expect(files.length).toBeGreaterThan(10);

  const literalUnicodeScript = /[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉⁺⁻]/;
  const encoded = /&#(?:x([\da-f]+)|(\d+));?|\\u(?:\{([\da-f]+)\}|([\da-f]{4}))|\\x([\da-f]{2})/gi;
  const normalizerPath = path.join(unitDir, 'assets', 'lesson-6-activities.js');
  const allowedRange = '[\\u2080-\\u2089]';
  const violations = [];
  for (const file of files) {
    const lines = (await readFile(file, 'utf8')).split(/\r?\n/);
    lines.forEach((source, idx) => {
      const line = file === normalizerPath && source.trimStart().startsWith('.replace(/' + allowedRange + '/g,')
        ? source.replace(allowedRange, '') : source;
      const decoded = line.replace(encoded, (match, hex, decimal, braced, fixed, byte) => {
        const code = decimal ? Number(decimal) : parseInt(hex || braced || fixed || byte, 16);
        return code <= 0x10ffff ? String.fromCodePoint(code) : match;
      });
      if (literalUnicodeScript.test(decoded) || /&sup[123];/.test(line)) {
        violations.push(path.relative(unitDir, file) + ':' + (idx + 1));
      }
    });
  }
  expect(violations).toEqual([]);

  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(unit + 'lesson-3-worksheet.html');
  const sup14 = page.locator('.ws-q-stem sup', { hasText: /^14$/ }).first();
  await expect(sup14).toBeVisible();

  const metrics = await sup14.evaluate((el) => {
    const parentSize = parseFloat(getComputedStyle(el.parentElement).fontSize);
    const supSize = parseFloat(getComputedStyle(el).fontSize);
    const textNode = el.firstChild;
    const r1 = document.createRange();
    r1.setStart(textNode, 0);
    r1.setEnd(textNode, 1);
    const r2 = document.createRange();
    r2.setStart(textNode, 1);
    r2.setEnd(textNode, 2);
    const rect1 = r1.getBoundingClientRect();
    const rect2 = r2.getBoundingClientRect();
    const baseRange = document.createRange();
    baseRange.setStart(el.nextSibling, 0);
    baseRange.setEnd(el.nextSibling, 1);
    const baseRect = baseRange.getBoundingClientRect();
    return {
      raised: r1.getBoundingClientRect().bottom < baseRect.bottom,
      parentSize,
      supSize,
      topDiff: Math.abs(rect1.top - rect2.top),
      heightDiff: Math.abs(rect1.height - rect2.height)
    };
  });

  expect(metrics.raised).toBe(true);
  expect(metrics.supSize).toBeLessThan(metrics.parentSize);
  expect(metrics.topDiff).toBeLessThan(1);
  expect(metrics.heightDiff).toBeLessThan(1);

  await page.goto(unit + 'lesson-4.html#slide-2');
  const az = page.locator('#l4-notation-heading .nuclide-az');
  await expect(az).toBeVisible();
  const stacked = await az.evaluate((el) => {
    const [mass, atomic] = [...el.children].map((child) => child.getBoundingClientRect());
    return mass.top < atomic.top && Math.abs(mass.right - atomic.right) < 1;
  });
  expect(stacked).toBe(true);

  await page.goto(unit + 'lesson-6-worksheet.html');
  const water = page.getByRole('rowheader', { name: 'H2O', exact: true });
  const lowered = await water.locator('sub').evaluate((el) => {
    const baseline = document.createRange();
    baseline.selectNodeContents(el.previousSibling);
    const digit = document.createRange();
    digit.selectNodeContents(el);
    return digit.getBoundingClientRect().bottom > baseline.getBoundingClientRect().bottom;
  });
  expect(lowered).toBe(true);

  await page.goto(unit);
  const card = page.locator('.lesson-card').filter({ has: page.locator('[data-compass-download="lesson-4"]') });
  await expect(card.locator('.lesson-card-summary sup')).toHaveCount(2);
  const pending = page.waitForEvent('download');
  await card.locator('[data-compass-download]').click();
  const download = await pending;
  const html = await readFile(await download.path(), 'utf8');
  expect(html).toContain('β<sup>−</sup>');
  expect(html).not.toContain('&lt;sup&gt;');
  expect(errors).toEqual([]);
});

test('SVG charge returns to the text baseline and decay labels survive stepping', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'lesson-5.html#slide-2');
  const label = page.locator('svg text').filter({ hasText: 'Red box: Group 1' }).first();
  await expect(label).toBeVisible();
  const positions = await label.evaluate((el) => {
    const text = el.textContent.trim();
    const charge = text.indexOf('−');
    return [charge - 1, charge, charge + 1].map((index) => el.getStartPositionOfChar(index).y);
  });
  expect(positions[1]).toBeLessThan(positions[0]);
  expect(Math.abs(positions[2] - positions[0])).toBeLessThan(1);

  await page.addInitScript(() => {
    // Record the actual drawing coordinates without changing the simulation.
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
      if (this.textAlign === 'right' && /^\d+$/.test(text)) {
        const previous = this.canvas.lastNumericRun;
        if (previous && previous.x === x && previous.y < y) this.canvas.dataset.stackedNumbers = 'true';
        this.canvas.lastNumericRun = { x, y };
      } else {
        this.canvas.lastNumericRun = null;
      }
      return draw.call(this, text, x, y, ...args);
    };
  });
  for (const embedded of [false, true]) {
    await page.goto(unit + (embedded ? 'lesson-4.html' : 'sims/l4-sim-decay-explorer.html'));
    const slot = page.locator('[data-sim-src$="l4-sim-decay-explorer.html"]');
    if (embedded) {
      const index = await slot.evaluate((el) => [...document.querySelectorAll('.slide')].indexOf(el.closest('.slide')));
      await page.locator('.slide-num-btn[data-slide-idx="' + index + '"]').click();
    }
    const lab = embedded ? slot.frameLocator('iframe') : page;
    await expect(lab.locator('canvas[data-stacked-numbers]')).toBeVisible();
    await lab.locator('#tab-betaMinus').click();
    await lab.locator('#btn-step').click();
    await expect(lab.locator('.sym sup').first()).toBeVisible();
    expect(await lab.locator('body').innerText()).not.toMatch(/<\/?(?:sup|sub)>/i);
    expect(await lab.locator('#preset-select').innerText()).not.toContain('<');
  }
});
