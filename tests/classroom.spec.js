import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from './resource-test.js';
import { LESSONS, PUBLISHED_LESSONS } from '../elements-and-compounds/assets/lessons.js';

const unit = '/elements-and-compounds/';
const cachePrefix = 'elements_compounds_slide_overrides_v1:';

test.beforeEach(async ({ page }) => {
  await page.route('https://**', (route) => route.abort());
});

test('Unit Hub shows teacher-led unit summary without percentage counters', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit);
  await expect(page.locator('.hub-progress-title')).toHaveText('Teacher-Led Unit');
  await expect(page.locator('#hub-progress-pct')).toBeHidden();
  await expect(page.locator('.hub-progress-panel .progress-track')).toBeHidden();
  await expect(page.locator('#hub-lessons-count')).toHaveText('8 published lessons ready for classroom projection');
  await expect(page.locator('#hub-activities-count')).toHaveText('Interactive projector decks · Printed worksheets & LEARN plans below');

  for (const num of [1, 2, 3, 4, 7, 8, 9, 12]) {
    const card = page.locator('.lesson-card', { hasText: `Lesson ${String(num).padStart(2, '0')}` });
    await expect(card.locator('.status-indicator')).toHaveText('Teacher projection');
    await expect(card.locator('.lesson-card-progress-text')).toHaveText('Teacher-led deck');
  }

  await page.goto(unit + 'periodic-trends.html#slide-4');
  const simSlot = page.locator('[data-activity-id="l5-sim-shells"]');
  await expect(simSlot.locator('[data-sim-badge]')).toHaveText('Teacher Simulation');
  await expect(page.locator('[data-sim-complete-toggle]')).toHaveCount(0);
  await expect(page.frameLocator('.slide.is-active iframe').locator('body')).toBeVisible();
});

test('draft previews stay out of the Compass export and published navigation', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit);
  await expect(page.locator('.lesson-card')).toHaveCount(LESSONS.length);
  for (const lesson of LESSONS.filter((entry) => entry.status === 'draft')) {
    if (lesson.href) {
      await expect(page.getByRole('link', { name: `Preview Lesson ${lesson.number}`, exact: true })).toBeVisible();
    } else {
      const draftCard = page.locator('.lesson-card', { hasText: lesson.title });
      await expect(draftCard.getByText('Slides in design')).toBeVisible();
    }
  }
  await expect(page.locator('[data-compass-download]')).toHaveCount(PUBLISHED_LESSONS.length);
  const lesson8Card = page.locator('.lesson-card', { hasText: 'Lesson 08' });
  await expect(lesson8Card.getByRole('link', { name: 'Lesson Plan' })).toHaveAttribute('href', './half-life-random-decay-plan.html');
  await expect(lesson8Card.getByRole('link', { name: 'Worksheet' })).toHaveAttribute('href', './half-life-random-decay-worksheet.html');
  await expect(lesson8Card.getByRole('button', { name: 'Compass HTML' })).toBeVisible();
  await expect(lesson8Card.getByRole('link', { name: 'Open Lesson 8' })).toHaveAttribute('href', './half-life-random-decay.html');

  await page.locator('[data-open-compass-export]').click();
  await expect(page.locator('[data-compass-modal-download]')).toHaveCount(PUBLISHED_LESSONS.length);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download All/ }).click();
  const zip = await readFile(await (await download).path());
  for (const lesson of LESSONS) {
    expect(zip.includes(`lesson-${lesson.number}-compass.html`)).toBe(lesson.status === 'published');
  }
  expect(zip.includes('https://jackhughesh1996.github.io/8advsc/elements-and-compounds/what-is-an-element.html')).toBe(true);
  expect(zip.includes('127.0.0.1')).toBe(false);

  const githubBase = 'https://jackhughesh1996.github.io/8advsc/elements-and-compounds/';
  const urlInput = page.locator('#compass-base-url-input');
  await expect(urlInput).toHaveValue(githubBase);
  await expect(page.locator('#compass-url-warning')).toBeHidden();
  await urlInput.fill('https://ais-pre-demo.asia-southeast1.run.app/elements-and-compounds/index.html');
  await expect(page.locator('#compass-url-warning')).toBeVisible();
  await page.getByRole('button', { name: 'Use GitHub Pages URL' }).click();
  await expect(urlInput).toHaveValue(githubBase);
  await expect(page.locator('#compass-url-warning')).toBeHidden();

  await page.goto(unit + 'decay-radiation-health.html');
  await expect(page.locator('.topbar-actions [data-published-lesson-link="lesson-5"]')).toHaveJSProperty('hidden', false);

  const bondingPublished = PUBLISHED_LESSONS.some(({ id }) => id === 'lesson-8');
  await page.goto(unit + 'periodic-trends.html');
  await expect(page.locator('.topbar-actions [data-published-lesson-link="lesson-6"]')).toHaveJSProperty('hidden', false);
  const nextLesson = page.locator('.topbar-actions [data-published-lesson-link="lesson-8"]');
  await expect(nextLesson).toHaveJSProperty('hidden', !bondingPublished);
});

test('presenter reveals and Lesson 3 keyboard interactions load from the site', { tag: '@core' }, async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(unit + 'origins-of-elements.html');
  await expect(page.locator('#proj-next-slide')).toBeVisible();
  const firstSlide = page.locator('.slide.is-active');
  const firstReveal = firstSlide.locator('[data-reveal-step]').first();
  await expect(firstReveal).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight');
  await expect(firstReveal).not.toHaveClass(/is-reveal-hidden/);

  await page.locator('.slide-num-btn[data-slide-idx="2"]').click();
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
  test(`${kind} Lesson 8 edit follows its content after inserting a slide`, async ({ page }) => {
    await page.route(/\/published-overrides(?:-[\w-]+)?\.js$/, (route) => route.abort());
    await page.addInitScript(({ storageId, key, cachePrefix }) => {
      const helium = '<span class="nuclide"><span class="nuclide-az"><span>4</span><span>2</span></span><span class="nuclide-sym">He</span></span>';
      localStorage.setItem(cachePrefix + storageId, JSON.stringify({
        [key]: 'Teacher-edited H<sub>2</sub>O, O<sup>2−</sup> and ' + helium,
      }));
    }, { storageId, key, cachePrefix });
    await page.route('**/chemical-bonding.html', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /(<div class="slideshow-stage"[^>]*>)/,
        '$1<section class="slide" data-slide-id="inserted" data-slide-title="Inserted slide">' +
          '<h1 data-edit-id="title">Inserted title</h1></section>'
      );
      await route.fulfill({ response, body });
    });

    await page.goto(unit + 'chemical-bonding.html');
    await expect(page.locator('[data-slide-id="introduction"] h1')).toHaveText('Teacher-edited H2O, O2− and 42He');
    await expect(page.locator('[data-slide-id="introduction"] h1 .nuclide-az > span')).toHaveText(['4', '2']);
    await expect(page.locator('[data-slide-id="introduction"] h1 sub')).toHaveText('2');
    await expect(page.locator('[data-slide-id="introduction"] h1 sup')).toHaveText('2−');
    await expect(page.locator('[data-slide-id="inserted"] h1')).toHaveText('Inserted title');
  });
}

test('a positional Lesson 1 title edit migrates to its permanent block', async ({ page }) => {
  await page.addInitScript((prefix) => {
    localStorage.setItem(prefix + 'lesson-1', JSON.stringify({ 's0-b1': 'Teacher introduction' }));
  }, cachePrefix);
  await page.goto(unit + 'what-is-an-element.html');
  await expect(page.locator('h1[data-edit-id="what-is-an-element"]').first()).toHaveText('Teacher introduction');
});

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
  const normalizerPath = path.join(unitDir, 'assets', 'chemical-bonding-activities.js');
  const metadataAndGeneratedPaths = new Set([
    path.join(unitDir, 'assets', 'lessons.js'),
    path.join(unitDir, 'assets', 'question-bank-data.js'),
    path.join(unitDir, 'assets', 'slide-grounding-index.js'),
    path.join(unitDir, 'assets', 'unit-blueprint-data.js'),
  ]);
  const allowedRange = '[\\u2080-\\u2089]';
  const violations = [];
  for (const file of files) {
    if (metadataAndGeneratedPaths.has(file)) continue;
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

  await page.goto(unit + 'decay-radiation-health.html#slide-3');
  const az = page.locator('.l4-generic-symbol .nuclide-az');
  await expect(az).toBeVisible();
  const stacked = await az.evaluate((el) => {
    const [mass, atomic] = [...el.children].map((child) => child.getBoundingClientRect());
    return mass.top < atomic.top && Math.abs(mass.right - atomic.right) < 1;
  });
  expect(stacked).toBe(true);

  await page.goto(unit + 'lesson-8-worksheet.html');
  const water = page.getByRole('rowheader', { name: 'H2O', exact: true });
  const lowered = await water.locator('sub').evaluate((el) => {
    const baseline = document.createRange();
    baseline.selectNodeContents(el.previousSibling);
    const digit = document.createRange();
    digit.selectNodeContents(el);
    return digit.getBoundingClientRect().bottom > baseline.getBoundingClientRect().bottom;
  });
  expect(lowered).toBe(true);

  await page.addInitScript(() => {
    localStorage.setItem(
      'elements_compounds_compass_base_url_v1',
      'https://ais-pre-example.asia-southeast1.run.app/elements-and-compounds/'
    );
  });
  await page.goto(unit);
  const card = page.locator('.lesson-card').filter({ has: page.locator('[data-compass-download="lesson-4"]') });
  await expect(card.locator('.lesson-card-summary sup')).toHaveCount(2);
  const pending = page.waitForEvent('download');
  await card.locator('[data-compass-download]').click();
  const download = await pending;
  const html = await readFile(await download.path(), 'utf8');
  expect(html).toContain('β<sup>−</sup>');
  expect(html).not.toContain('&lt;sup&gt;');
  expect(html).toContain('https://jackhughesh1996.github.io/8advsc/elements-and-compounds/decay-radiation-health.html');
  expect(html).not.toContain('ais-pre-example');
  expect(errors).toEqual([]);
});

test('revealed summary prose keeps emphasis and science notation inline', { tag: '@core' }, async ({ page }) => {
  for (const [lesson, slide, selector, display] of [
    [1, 10, 'sub', 'inline'],
    [2, 11, 'strong:nth-of-type(2)', 'inline'],
    [4, 16, '.nuclide', 'inline-flex'],
  ]) {
    await page.goto(unit + `${LESSONS.find((entry) => entry.number === lesson).href}#slide-${slide}`);
    const card = page.locator('.slide.is-active .key-ideas-list > li[data-reveal-step]').nth(1);
    await expect(card).toHaveClass(/is-reveal-hidden/);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(card).toBeVisible();
    await expect(card.locator(selector).first()).toHaveCSS('display', display);
  }

  // In projection, the two numbers must occupy distinct rows.
  const card = page.locator('.slide.is-active .key-ideas-list > li[data-reveal-step]').nth(1);
  await expect(card.locator('sup').first()).toHaveCSS('display', 'inline');
  for (const az of await card.locator('.nuclide-az').all()) {
    const rows = az.locator(':scope > span');
    await expect(rows).toHaveCount(2);
    // Both rows move during the reveal. Measure them in the same animation frame.
    const [mass, atomic] = await rows.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().toJSON())
    );
    expect(mass.height).toBeGreaterThan(0);
    expect(mass.bottom).toBeLessThanOrEqual(atomic.top + 1);
  }
});

test('SVG charge returns to the text baseline and decay labels survive stepping', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'periodic-trends.html#slide-3');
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
    await page.goto(unit + (embedded ? 'decay-radiation-health.html' : 'sims/l4-sim-decay-explorer.html'));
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

test('Lesson 1 teacher-led projection deck hides answers until revealed and keeps timer expiry safe', { tag: '@core' }, async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // Slide 04: Three clean diagrams, Atom Key SVG circles, and 3 sequential definition reveals (Element -> Compound -> Mixture)
  await page.goto(unit + 'what-is-an-element.html#slide-4');
  const slide3 = page.locator('.slide.is-active');
  await expect(slide3.locator('.worked-step-badge')).toHaveCount(0);
  await expect(slide3.locator('.atom-legend-bar svg circle')).toHaveCount(2);
  await expect(slide3.locator('.atom-legend-bar svg circle').nth(0)).toHaveAttribute('fill', '#EF4444');
  await expect(slide3.locator('.atom-legend-bar svg circle').nth(1)).toHaveAttribute('fill', '#38BDF8');

  const slide3Defs = slide3.locator('[data-reveal-step]');
  await expect(slide3Defs).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) {
    await expect(slide3Defs.nth(i)).toHaveClass(/is-reveal-hidden/);
  }
  await page.keyboard.press('ArrowDown');
  await expect(slide3Defs.nth(0)).not.toHaveClass(/is-reveal-hidden/);
  await expect(slide3Defs.nth(0)).toContainText('Element');
  await expect(slide3Defs.nth(1)).toHaveClass(/is-reveal-hidden/);

  await page.keyboard.press('ArrowDown');
  await expect(slide3Defs.nth(1)).not.toHaveClass(/is-reveal-hidden/);
  await expect(slide3Defs.nth(1)).toContainText('Compound');
  await expect(slide3Defs.nth(2)).toHaveClass(/is-reveal-hidden/);

  await page.keyboard.press('ArrowDown');
  await expect(slide3Defs.nth(2)).not.toHaveClass(/is-reveal-hidden/);
  await expect(slide3Defs.nth(2)).toContainText('Mixture');

  // ArrowRight after all 3 definitions are revealed advances to Slide 04
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#proj-next-slide')).toBeVisible();

  // No student text fields, answer buttons, scores, or progress indicators
  await expect(page.locator('#slideshow-workspace input, #slideshow-workspace textarea')).toHaveCount(0);
  await expect(page.locator('.segmented-btn, #f20-quiz-toggle, #f20-score-badge')).toHaveCount(0);
  await expect(page.locator('.proj-progress-wrap, .topbar-progress-label, .progress-track')).toHaveCount(0);

  // Slide 04: Question visible, answer and diagram highlight hidden on fresh load
  const slide4 = page.locator('.slide.is-active');
  await expect(slide4.locator('#unfamiliar-heading')).toHaveText('Classify this sample and explain how you know.');
  await expect(slide4.locator('.atom-legend-bar svg circle')).toHaveCount(2);
  const answer4 = slide4.locator('[data-reveal-step]');
  const highlight4 = slide4.locator('.diagram-highlight');
  await expect(answer4).toHaveClass(/is-reveal-hidden/);
  await expect(highlight4).toHaveCSS('opacity', '0');

  // Timer expiry must leave the answer hidden
  await page.clock.install();
  await page.locator('#proj-timer-toggle').click();
  await page.locator('[data-timer-preset="60"]').click();
  await page.locator('#timer-start-pause').click();
  await page.clock.runFor(61_000);
  await expect(page.locator('#timer-readout')).toHaveText('00:00');
  await expect(answer4).toHaveClass(/is-reveal-hidden/);
  await expect(highlight4).toHaveCSS('opacity', '0');
  await page.locator('#timer-close-btn').click();

  // ArrowDown reveals the answer before advancing; Slide 04 stays active
  await page.keyboard.press('ArrowDown');
  await expect(answer4).not.toHaveClass(/is-reveal-hidden/);
  await expect(highlight4).toHaveCSS('opacity', '1');
  await expect(slide4.locator('#unfamiliar-heading')).toBeVisible();

  const slide4TextFits = await page.evaluate(() => {
    const boxes = [];
    document.querySelectorAll('.slide.is-active .diagram-highlight text').forEach((textEl) => {
      const rectEl = textEl.previousElementSibling;
      if (rectEl && rectEl.tagName.toLowerCase() === 'rect') {
        const tb = textEl.getBBox();
        const rb = rectEl.getBBox();
        boxes.push(tb.x >= rb.x && tb.x + tb.width <= rb.x + rb.width);
      }
    });
    return boxes;
  });
  expect(slide4TextFits.length).toBeGreaterThan(0);
  expect(slide4TextFits.every(Boolean)).toBe(true);

  // ArrowRight now advances from Slide 4 to Slide 5 (First 20 Elements Explorer)
  await page.keyboard.press('ArrowRight');
  const slide5 = page.locator('.slide.is-active');
  await expect(slide5.locator('#f20-heading')).toHaveText('First 20 Elements Explorer');

  // Slide 08: 6-Element Particle Arrangement Check (Gold, Sodium, Iron lattices include Au, Na, Fe labels)
  await page.goto('about:blank');
  await page.goto(unit + 'what-is-an-element.html#slide-8');
  const slide7 = page.locator('.slide.is-active');
  await expect(slide7.locator('#particle-challenge-heading')).toHaveText('6-Element Particle Arrangement Check');
  await expect(slide7.locator('svg text', { hasText: /^Au$/ })).toHaveCount(12);
  await expect(slide7.locator('svg text', { hasText: /^Na$/ })).toHaveCount(12);
  await expect(slide7.locator('svg text', { hasText: /^Fe$/ })).toHaveCount(12);

  // Slide 08, Slide 09 & Slide 10: fresh load keeps answers and diagram highlights hidden until ArrowRight
  for (const [hash, questionText, hasHighlight] of [
    ['#slide-8', '6-Element Particle Arrangement Check', true],
    ['#slide-9', 'Quick Check — Name These Symbols', false],
    ['#slide-10', 'Key Ideas Summary & Exit Ticket', true],
  ]) {
    await page.goto('about:blank');
    await page.goto(unit + 'what-is-an-element.html' + hash);
    const active = page.locator('.slide.is-active');
    await expect(active).toContainText(questionText);
    const firstStep = active.locator('[data-reveal-step]').first();
    await expect(firstStep).toHaveClass(/is-reveal-hidden/);
    if (hasHighlight && hash === '#slide-8') {
      await expect(active.locator('.diagram-highlight').first()).toHaveCSS('opacity', '0');
    }
    await page.keyboard.press('ArrowRight');
    await expect(firstStep).not.toHaveClass(/is-reveal-hidden/);
    await expect(active).toContainText(questionText);
    if (hasHighlight && hash === '#slide-8') {
      await expect(active.locator('.diagram-highlight').first()).toHaveCSS('opacity', '1');
    }
    if (hash === '#slide-10') {
      await expect(active.locator('.atom-legend-bar svg circle')).toHaveCount(2);
      const exitAnswer = active.locator('.exit-ticket-card [data-reveal-step]');
      const exitHighlight = active.locator('.exit-ticket-card .diagram-highlight');
      await expect(exitAnswer).toHaveClass(/is-reveal-hidden/);
      await expect(exitHighlight).toHaveCSS('opacity', '0');
      for (let i = 0; i < 4; i += 1) {
        await page.keyboard.press('ArrowDown');
      }
      await expect(exitAnswer).not.toHaveClass(/is-reveal-hidden/);
      await expect(exitHighlight).toHaveCSS('opacity', '1');

      const slide9TextFits = await page.evaluate(() => {
        const boxes = [];
        document.querySelectorAll('.slide.is-active .diagram-highlight text').forEach((textEl) => {
          const rectEl = textEl.previousElementSibling;
          if (rectEl && rectEl.tagName.toLowerCase() === 'rect') {
            const tb = textEl.getBBox();
            const rb = rectEl.getBBox();
            boxes.push(tb.x >= rb.x && tb.x + tb.width <= rb.x + rb.width);
          }
        });
        return boxes;
      });
      expect(slide9TextFits.length).toBeGreaterThan(0);
      expect(slide9TextFits.every(Boolean)).toBe(true);
    }
  }

  // Verify LEARN lesson plan references Slides 01-10 and write/reveal cues
  await page.goto(unit + 'lesson-1-plan.html');
  await expect(page.locator('.lp-subtitle')).toContainText('Slides 01–10');
  await expect(page.locator('.lp-table')).toContainText('Students write');
  await expect(page.locator('.lp-table')).toContainText('reveal');

  expect(errors).toEqual([]);
});

test('Lessons 2–4 act as teacher-led projection decks with preserved simulations and hidden reveals', { tag: '@core' }, async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // Unit Hub hides completion counters on early published lessons
  await page.goto(unit);
  for (const num of [1, 2, 3, 4]) {
    const card = page.locator('.lesson-card', { hasText: `Lesson ${String(num).padStart(2, '0')}` });
    await expect(card.locator('.status-indicator')).toHaveText('Teacher projection');
    await expect(card.locator('.lesson-card-progress-text')).toHaveText('Teacher-led deck');
  }

  // Lesson 2: no progress bar, no Check Configuration, Slide 05 prediction reveal, Slide 09 3-col comparison
  await page.goto(unit + 'inside-the-atom.html#slide-5');
  await expect(page.locator('.proj-progress-wrap')).toHaveCount(0);
  await expect(page.locator('[data-shell-check]')).toHaveCount(0);
  await expect(page.locator('textarea, .mini-quiz-opt')).toHaveCount(0);
  const l2Slide4 = page.locator('.slide.is-active[data-activity-id="l2-atom-sea"]');
  await expect(l2Slide4).toBeVisible();
  const l2AtomReveal = l2Slide4.locator('.reveal-answer-box[data-reveal-step]');
  await expect(l2AtomReveal).toHaveClass(/is-reveal-hidden/);
  await l2Slide4.locator('[data-sea-preset="6:6"]').click();
  await expect(l2Slide4.locator('[data-sea-readout="element"]')).toContainText('Carbon');
  await page.keyboard.press('ArrowDown');
  await expect(l2AtomReveal).not.toHaveClass(/is-reveal-hidden/);

  await page.goto('about:blank');
  await page.goto(unit + 'inside-the-atom.html#slide-9');
  const l2Slide8 = page.locator('.slide.is-active');
  await expect(l2Slide8).toContainText('Physical Mixing vs. Chemical Reaction vs. Nuclear Change');
  await expect(l2Slide8.locator('.reveal-diagram-card')).toHaveCount(3);
  const firstCompareAnswer = l2Slide8.locator('[data-reveal-step]').first();
  await expect(firstCompareAnswer).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(firstCompareAnswer).not.toHaveClass(/is-reveal-hidden/);
  await expect(l2Slide8.locator('.diagram-highlight').first()).toHaveCSS('opacity', '1');

  await page.goto(unit + 'lesson-2-plan.html');
  await expect(page.locator('.lp-subtitle')).toContainText('Slides 01–11');
  await expect(page.locator('.lp-table')).toContainText('Slide 09');

  // Lesson 3: no student counters, Slide 08 chart visible on load + sequential H+He -> Even-Odd -> Decline past Fe -> answers
  await page.goto('about:blank');
  await page.goto(unit + 'origins-of-elements.html#slide-8');
  await expect(page.locator('.proj-progress-wrap')).toHaveCount(0);
  await expect(page.locator('[data-cosmic-visited], [data-fusion-explored], [data-star-explored], [data-extreme-visited], [data-origins-visited], [data-stab-visited], [data-crust-explored]')).toHaveCount(0);
  await expect(page.locator('textarea, .mini-quiz-opt')).toHaveCount(0);

  const l3Slide7 = page.locator('.slide.is-active[data-activity-id="l3-abundance-chart"]');
  await expect(l3Slide7).toBeVisible();
  await expect(l3Slide7.locator('#abundance-svg .abundance-point').first()).toBeVisible();
  await expect(l3Slide7.locator('[data-ab-reveal]')).toHaveCount(0);
  const l3Slide7Answer = l3Slide7.locator('.reveal-answer-box[data-reveal-step]');
  await expect(l3Slide7Answer).toHaveClass(/is-reveal-hidden/);

  await expect(l3Slide7.locator('[data-abundance-mode="light"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(l3Slide7.locator('[data-abundance-mode="oddo"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(l3Slide7Answer).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(l3Slide7.locator('[data-abundance-mode="decline"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(l3Slide7Answer).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(l3Slide7Answer).not.toHaveClass(/is-reveal-hidden/);

  await page.goto('about:blank');
  await page.goto(unit + 'lesson-3-plan.html');
  await expect(page.locator('.lp-subtitle')).toContainText('Slides 01–13');
  await expect(page.locator('.lp-table')).toContainText('Decline Past Iron');

  // Lesson 6 (Half-life) follows Lesson 5 with 18 slides, LEARN plan, and worksheet.
  await page.clock.install();
  await page.goto('about:blank');
  await page.goto(unit + 'half-life-random-decay.html');
  await expect(page.locator('.slide')).toHaveCount(18);
  await expect(page.locator('.slide[data-slide-id="half-life-derivation"]')).toHaveCount(0);
  await expect(page.locator('.proj-progress-wrap')).toHaveCount(0);
  await expect(page.locator('textarea, .mini-quiz-opt, [data-sim-complete-toggle]')).toHaveCount(0);

  // Slide 01 is a dedicated Do Now; Slide 02 holds Title and 3 Success Criteria.
  const l6Slide1 = page.locator('.slide.is-active');
  await expect(l6Slide1.locator('h1')).toHaveText('Do Now');
  await expect(l6Slide1).not.toContainText('Bq');
  await page.keyboard.press('ArrowRight');
  await expect(l6Slide1.locator('[data-reveal-step]')).not.toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight');
  const l6Slide2Title = page.locator('.slide.is-active');
  await expect(l6Slide2Title.locator('.criteria-list li:not(.reveal-ghost-li)')).toHaveCount(3);
  await expect(page.locator('#slideshow-workspace')).not.toContainText('Bq');

  // Slide 03 renders Carbon-14 nucleus SVGs via the standard nucleus diagram kit with no overflow.
  await page.locator('.slide-num-btn[data-slide-idx="2"]').click();
  const l6Slide2 = page.locator('.slide.is-active');
  await expect(l6Slide2.locator('.nucleus-reaction .nucleus-model svg')).toHaveCount(2);

  // Slide 04 simulator uses Parent + Daughter and Proportion (%) without Activity (Bq).
  await page.locator('.slide-num-btn[data-slide-idx="3"]').click();
  const halfLifeSlide = page.locator('.slide.is-active[data-activity-id="l6-sim-halflife"]');
  await expect(halfLifeSlide).toBeVisible();
  await expect(halfLifeSlide.locator('[data-sim-badge]')).toHaveText('Teacher Simulation');
  await expect(halfLifeSlide.locator('[data-sim-expand]')).toBeVisible();
  await expect(halfLifeSlide.locator('[data-sim-reset]')).toBeVisible();
  const halfLifeSim = halfLifeSlide.frameLocator('iframe');
  await expect(halfLifeSim.locator('#readoutParent')).toHaveText('8');
  await expect(halfLifeSim.locator('#checkpointForm')).toBeHidden();
  await expect(halfLifeSim.getByRole('button', { name: 'Activity (Bq)' })).toHaveCount(0);
  await halfLifeSim.getByRole('button', { name: '+1 Half-Life', exact: true }).click();
  await expect(halfLifeSim.locator('#readoutHalfLives')).toHaveText('1.00');
  const smallParents = Number(await halfLifeSim.locator('#readoutParent').textContent());
  await expect(halfLifeSim.locator('#readoutDaughter')).toHaveText(String(8 - smallParents));
  await halfLifeSim.getByRole('button', { name: '256 nuclei', exact: true }).click();
  await expect(halfLifeSim.locator('#readoutParent')).toHaveText('256');
  await expect(halfLifeSim.locator('#nucleiSvg .nucleus-group')).toHaveCount(256);
  await halfLifeSim.getByRole('switch', { name: 'Overlay Expected Curve' }).click();
  await expect(halfLifeSim.getByText('Expected curve', { exact: true })).toBeVisible();
  await halfLifeSim.locator('#isotopeSelect').selectOption('p32');
  await expect(halfLifeSim.locator('#isotopeHalfLifeBadge')).toHaveText('T½ = 14 d');
  await halfLifeSim.getByRole('button', { name: 'Parent + Daughter', exact: true }).click();
  await expect(halfLifeSim.locator('#daughterLegendItem')).toBeVisible();
  await halfLifeSim.getByRole('button', { name: 'Proportion (%)', exact: true }).click();
  await expect(halfLifeSim.locator('#readoutExpectedPct')).toHaveText('100%');
  await halfLifeSim.getByRole('button', { name: '+1 Half-Life', exact: true }).click();
  const largeParents = Number(await halfLifeSim.locator('#readoutParent').textContent());
  await expect(halfLifeSim.locator('#readoutDaughter')).toHaveText(String(256 - largeParents));
  await halfLifeSim.getByRole('button', { name: 'Reset trial', exact: true }).click();
  await expect(halfLifeSim.locator('#readoutParent')).toHaveText('256');

  const halfLifeAnswer = halfLifeSlide.locator('.reveal-answer-box[data-reveal-step]');
  await expect(halfLifeAnswer).toHaveClass(/is-reveal-hidden/);
  await page.locator('#proj-timer-toggle').click();
  await page.locator('[data-timer-preset="60"]').click();
  await page.locator('#timer-start-pause').click();
  await page.clock.runFor(61000);
  await expect(page.locator('#timer-readout')).toHaveText('00:00');
  await expect(halfLifeAnswer).toHaveClass(/is-reveal-hidden/);
  await page.locator('#timer-close-btn').click();
  await page.keyboard.press('ArrowRight');
  await expect(halfLifeAnswer).not.toHaveClass(/is-reveal-hidden/);

  // Slide 05 table uses .frac vinculum for 1/16 instead of literal slash.
  await page.locator('.slide-num-btn[data-slide-idx="4"]').click();
  await expect(page.locator('.slide.is-active table .frac .frac-den').last()).toHaveText('16');
  await expect(page.locator('.slide.is-active table')).not.toContainText('/');

  // Slide 06 renders exponential decay curve inside <svg> and reveals side-by-side worked boxes.
  await page.locator('.slide-num-btn[data-slide-idx="5"]').click();
  const l6Slide5 = page.locator('.slide.is-active[data-slide-id="half-life-graph"]');
  await expect(l6Slide5).toBeVisible();
  const slide5PolylineBox = await l6Slide5.locator('svg polyline').boundingBox();
  expect(slide5PolylineBox).not.toBeNull();
  expect(slide5PolylineBox.width).toBeGreaterThan(100);
  expect(slide5PolylineBox.height).toBeGreaterThan(50);
  await page.keyboard.press('ArrowRight');
  await expect(l6Slide5.locator('.maths-parts-grid .maths-part-card')).toHaveCount(2);
  await expect(l6Slide5.locator('.var-hl').first()).toBeVisible();

  // Slides 07–11 switch arrow-key gradual release stages within each nominal slide, avoid Step tags, and avoid / or ÷.
  await page.locator('.slide-num-btn[data-slide-idx="6"]').click();
  const mathsSlide6 = page.locator('.slide.is-active');
  await expect(mathsSlide6).toHaveAttribute('data-slide-id', 'half-life-calc-remaining');
  await expect(mathsSlide6.locator('[data-stage-frame="1"]')).toBeVisible();
  await expect(mathsSlide6.locator('[data-stage-frame="2"]')).toBeHidden();
  await expect(mathsSlide6.locator('[data-stage-frame="3"]')).toBeHidden();
  await expect(mathsSlide6.locator('[data-stage-frame="1"] .maths-parts-grid .maths-part-card')).toHaveCount(2);
  await expect(mathsSlide6.locator('.maths-step-tag')).toHaveCount(0);
  for (let s = 0; s < 9; s += 1) await page.keyboard.press('ArrowRight');
  await expect(mathsSlide6).toHaveAttribute('data-slide-id', 'half-life-calc-remaining');
  await expect(mathsSlide6.locator('[data-stage-frame="1"]')).toBeHidden();
  await expect(mathsSlide6.locator('[data-stage-frame="2"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(mathsSlide6).toHaveAttribute('data-slide-id', 'half-life-calc-remaining');
  await expect(mathsSlide6.locator('[data-stage-frame="2"]')).toBeHidden();
  await expect(mathsSlide6.locator('[data-stage-frame="3"]')).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(mathsSlide6.locator('[data-stage-frame="2"]')).toBeVisible();

  for (const idx of [6, 7, 8, 9, 10]) {
    await page.locator(`.slide-num-btn[data-slide-idx="${idx}"]`).click();
    await expect(page.locator('.slide.is-active .maths-step-tag')).toHaveCount(0);
    const mathsContent = page.locator('.slide.is-active .maths-lhs, .slide.is-active .maths-rhs, .slide.is-active .maths-formula-banner');
    const texts = await mathsContent.allTextContents();
    for (const t of texts) {
      expect(t).not.toMatch(/[÷/]/);
    }
  }

  // Maths calculation test (Slide 12 You Do practice lab)
  await page.locator('.slide-num-btn[data-slide-idx="11"]').click();
  const hlPractice = page.locator('.slide.is-active[data-activity-id="l6-half-life-drill"]');
  await expect(hlPractice).toBeVisible();
  await expect(hlPractice.locator('[data-worked-note]').first()).toBeHidden();
  await hlPractice.locator('[data-prob-id="t1-parents"]').fill('60');
  await hlPractice.locator('[data-prob-id="t1-daughters"]').fill('420');
  await hlPractice.locator('[data-prob-id="t2-halflife"]').fill('6');
  await hlPractice.locator('[data-prob-id="t3-parents"]').fill('157.5');
  await hlPractice.locator('[data-prob-id="t4-age"]').fill('9950');
  await hlPractice.locator('[data-prob-check]').click();
  await expect(hlPractice.locator('[data-prob-id].is-correct')).toHaveCount(5);
  await expect(hlPractice.locator('.activity-feedback')).toContainText('All 5 calculations correct');
  await expect(hlPractice.locator('[data-worked-note]').first()).toBeVisible();
  await hlPractice.locator('[data-prob-reveal]').click();
  await expect(hlPractice.locator('[data-worked-note]').first()).toBeHidden();
  await hlPractice.locator('[data-prob-reset]').click();
  await expect(hlPractice.locator('[data-prob-id="t1-parents"]')).toHaveValue('');

  await page.locator('.slide-num-btn[data-slide-idx="16"]').click();
  await expect(page.locator('.slide.is-active')).toHaveAttribute('data-slide-id', 'half-life-misconceptions');
  await expect(page.locator('.slide.is-active .l6hl-card')).toHaveCount(3);
  await expect(page.locator('.slide.is-active')).toContainText('35.4%');

  await page.goto('about:blank');
  await page.goto(unit + 'lesson-6-plan.html');
  await expect(page.locator('.lp-subtitle')).toContainText('Slides 01–18');
  await expect(page.locator('.lp-table')).toContainText('Worksheet Part A');
  await expect(page.locator('.lp-table')).toContainText('Carbon-14 dating');

  await page.goto('about:blank');
  await page.goto(unit + 'lesson-6-worksheet.html');
  await expect(page.locator('main')).toContainText('Part A. Random Decay, Sample Size & Conservation');
  await expect(page.locator('main')).toContainText('Part B. Reading a Cropped Decay Graph');
  await expect(page.locator('main')).toContainText('Part C. Exact & Non-Exact Half-Life Calculations');
  await expect(page.locator('main')).toContainText('Part D. Real-World Isotope Scales');
  const l6KeyParagraph = page.locator('.ws-key-paragraph').first();
  await expect(l6KeyParagraph).toBeHidden();
  await page.getByRole('button', { name: 'Teacher Answer Key' }).click();
  await expect(l6KeyParagraph).toBeVisible();
  await page.getByRole('button', { name: 'Student Worksheet' }).click();
  await expect(l6KeyParagraph).toBeHidden();

  await page.goto('about:blank');
  await page.goto(unit + 'decay-radiation-health.html#slide-4');
  const uranium = page.locator('.slide.is-active .nucleus-model[data-protons="92"]');
  await page.keyboard.press('ArrowRight');
  await expect(uranium).toBeVisible();
  await expect(uranium.locator('[data-nucleon="p"]')).toHaveCount(92);
  await expect(uranium.locator('[data-nucleon="n"]')).toHaveCount(146);

  await page.goto('about:blank');
  await page.goto(unit + 'decay-radiation-health.html#slide-6');
  const emissions = page.locator('.slide.is-active .l4-emission-frame');
  for (let index = 0; index < 5; index += 1) {
    await page.keyboard.press(index % 2 ? 'ArrowRight' : 'ArrowDown');
    await expect(emissions.nth(index)).toBeVisible();
    await expect(page.locator('.slide.is-active .l4-emission-frame:visible')).toHaveCount(1);
  }
  const gamma = emissions.nth(3).locator('[data-nucleon]');
  const positions = await gamma.evaluateAll((nodes) => nodes.map((node) =>
    ['data-nucleon', 'cx', 'cy'].map((attribute) => node.getAttribute(attribute))));
  expect(positions.slice(0, 60)).toEqual(positions.slice(60));

  await page.goto('about:blank');
  await page.goto(unit + 'lesson-4-plan.html');
  await expect(page.locator('.lp-subtitle')).toContainText('Slides 01–16');
  await expect(page.locator('.lp-table')).toContainText('Worksheet Part A');
  await expect(page.locator('.lp-table')).toContainText('Slide 15');

  await page.goto(unit + 'lesson-4-worksheet.html');
  await expect(page.locator('main')).toContainText('Part A. Reading Nuclides & Why Nuclei Decay');
  await expect(page.locator('main')).toContainText('Part B. Balancing Nuclear Decay Equations');
  await expect(page.locator('main')).toContainText('Part C. Ionising Power, Shielding & Radiation Health');
  await expect(page.locator('main')).toContainText('1,000 Bq');
  await expect(page.locator('main')).not.toContainText('Half-Life');
  const l4KeyParagraph = page.locator('.ws-key-paragraph').first();
  await expect(l4KeyParagraph).toBeHidden();
  await page.getByRole('button', { name: 'Teacher Answer Key' }).click();
  await expect(l4KeyParagraph).toBeVisible();
  await page.getByRole('button', { name: 'Student Worksheet' }).click();
  await expect(l4KeyParagraph).toBeHidden();

  await page.goto('about:blank');
  await page.goto(unit + 'decay-radiation-health.html#slide-14');
  await expect(page.locator('.slide.is-active h2')).toHaveText('Marie Curie and radiation exposure');
  const curieAnswer = page.locator('.slide.is-active .reveal-answer-box[data-reveal-step]');
  await expect(curieAnswer).toBeHidden();
  await page.keyboard.press('ArrowDown');
  await expect(curieAnswer).toBeVisible();
  await page.locator('.slide-num-btn[data-slide-idx="14"]').click();
  const l4Slide14First = page.locator('.slide.is-active [data-reveal-step]').first();
  await expect(l4Slide14First).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight');
  await expect(l4Slide14First).not.toHaveClass(/is-reveal-hidden/);

  expect(errors).toEqual([]);
});

test('Lesson 3 recap song plays in the summary and keeps the exit answer hidden', { tag: '@core' }, async ({ page }) => {
  await page.goto(unit + 'origins-of-elements.html#slide-13');

  const launch = page.getByRole('button', { name: 'Recap Song' });
  const song = page.getByRole('dialog', { name: 'Where Elements Come From' });
  const answer = page.locator('.slide.is-active .exit-ticket-card .reveal-answer-box');
  await expect(answer).toHaveClass(/is-reveal-hidden/);
  await launch.click();
  await expect(song.getByText('Verse 1 of 4')).toBeVisible();
  await expect(song.getByRole('listitem').first()).toHaveText('Helium and Hydrogen,');

  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowDown');
  await expect(page).toHaveURL(/#slide-13$/);
  await expect(page.locator('.slide.is-active .key-ideas-list > [data-reveal-step].is-reveal-hidden')).toHaveCount(4);

  await song.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(song.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(song.locator('.is-singing')).not.toHaveText('He');
  await song.getByRole('button', { name: 'Pause' }).click();
  await song.getByRole('button', { name: 'Resume' }).click();
  await expect(song.getByRole('button', { name: 'Pause' })).toBeVisible();
  await song.getByRole('button', { name: 'Restart' }).click();
  await expect(song.getByRole('button', { name: 'Pause' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(song).toBeHidden();
  await expect(launch).toBeFocused();
  await expect(answer).toHaveClass(/is-reveal-hidden/);

  await launch.click();
  await expect(song.getByRole('button', { name: 'Play', exact: true })).toBeFocused();
  await song.getByRole('button', { name: 'Back to Summary' }).click();
  for (let step = 0; step < 5; step += 1) await page.keyboard.press('ArrowDown');
  await expect(answer).not.toHaveClass(/is-reveal-hidden/);
});

test('Lesson 7 acts as a teacher-led projection deck with scientific corrections and reveals', { tag: '@core' }, async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(unit + 'periodic-trends.html');
  await expect(page.locator('.slide')).toHaveCount(11);
  await expect(page.locator('.proj-progress-wrap')).toHaveCount(0);
  await expect(page.locator('#slideshow-workspace input, #slideshow-workspace select, #slideshow-workspace textarea')).toHaveCount(0);
  await expect(page.locator('.segmented-btn, .mini-quiz-opt, [data-sim-complete-toggle], [data-reset-progress]')).toHaveCount(0);

  // Slide 06: Li vs. Na modelled comparison with scientific accuracy
  await page.goto('about:blank');
  await page.goto(unit + 'periodic-trends.html#slide-6');
  const slide5 = page.locator('.slide.is-active');
  await expect(slide5).toContainText('Modelled Comparison: Why Sodium Loses Its Outer Electron More Easily Than Lithium');
  await expect(slide5).toContainText('Shell 3 can hold up to 18 electrons');
  const slide5Reveals = slide5.locator('[data-reveal-step]');
  await expect(slide5Reveals).toHaveCount(2);
  await expect(slide5Reveals.first()).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(slide5Reveals.first()).not.toHaveClass(/is-reveal-hidden/);

  // Slide 07: Potassium vs. Lithium paper prompt + hidden model answer & highlight
  await page.goto('about:blank');
  await page.goto(unit + 'periodic-trends.html#slide-7');
  const slide6 = page.locator('.slide.is-active');
  await expect(slide6).toContainText('Potassium (K) vs. Lithium (Li)');
  const slide6Answer = slide6.locator('.reveal-answer-box[data-reveal-step]');
  await expect(slide6Answer).toHaveClass(/is-reveal-hidden/);
  await expect(slide6.locator('.diagram-highlight').first()).toHaveCSS('opacity', '0');
  await page.keyboard.press('ArrowDown');
  await expect(slide6Answer).not.toHaveClass(/is-reveal-hidden/);
  await expect(slide6.locator('.diagram-highlight').first()).toHaveCSS('opacity', '1');
  await expect(slide6Answer).toContainText('Shell 4');

  // Slide 08: F vs. Cl free electron vs. shared bonding pair distinction
  await page.goto('about:blank');
  await page.goto(unit + 'periodic-trends.html#slide-8');
  const slide7 = page.locator('.slide.is-active');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(slide7).toContainText('Cl releases slightly more energy');
  await expect(slide7).toContainText('shared bonding electrons harder');

  // Slide 09: Electronegativity taught via shared electron pair in HCl & Group 18 exception
  await page.goto('about:blank');
  await page.goto(unit + 'periodic-trends.html#slide-9');
  const slide8 = page.locator('.slide.is-active');
  await expect(slide8).toContainText('Shared Electron Pair in HCl');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(slide8).toContainText('shared electrons inside a chemical bond');
  await expect(slide8).toContainText('rarely form bonds');

  // Slide 10 & Slide 11: Projected practice and Exit Ticket reveals
  await page.goto('about:blank');
  await page.goto(unit + 'periodic-trends.html#slide-10');
  const slide9Reveals = page.locator('.slide.is-active [data-reveal-step]');
  await expect(slide9Reveals).toHaveCount(2);
  await expect(slide9Reveals.first()).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowDown');
  await expect(slide9Reveals.first()).not.toHaveClass(/is-reveal-hidden/);

  await page.goto('about:blank');
  await page.goto(unit + 'periodic-trends.html#slide-11');
  const exitAnswer = page.locator('.slide.is-active .reveal-answer-box[data-reveal-step]');
  await expect(exitAnswer).toHaveClass(/is-reveal-hidden/);
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(exitAnswer).not.toHaveClass(/is-reveal-hidden/);

  expect(errors).toEqual([]);
});

for (const lesson of LESSONS.filter((entry) => Boolean(entry.href))) {
  test(`${lesson.id} keeps inline prose, reveals, and SVGs intact through slide-editor hydration`, { tag: '@core' }, async ({ page }) => {
    await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.route(/\/published-media(?:-[\w-]+)?\.js$/, route => route.fulfill({
      contentType: 'text/javascript', body: 'export async function readMedia() { return []; }',
    }));
    await page.route(/\/published-overrides(?:-[\w-]+)?\.js$/, (route) => route.fulfill({
      contentType: 'text/javascript',
      body: 'export async function readPublishedOverrides() { return {}; }',
    }));

    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(unit + lesson.href.replace('./', ''));
    await expect(page.locator('#proj-edit-toggle')).toBeAttached();
    const slideCount = await page.locator('.slide').count();
    expect(slideCount).toBeGreaterThan(0);

    for (let idx = 0; idx < slideCount; idx += 1) {
      await page.locator(`.slide-num-btn[data-slide-idx="${idx}"]`).click();
      const activeSlide = page.locator('.slide.is-active');
      await expect(activeSlide).toBeVisible();

      // Reveal every step on this slide (e.g., bullets, worked answers, exit ticket)
      const hiddenCount = await activeSlide.locator('[data-reveal-step].is-reveal-hidden').count();
      for (let step = 0; step < hiddenCount + 2; step += 1) {
        if ((await activeSlide.locator('[data-reveal-step].is-reveal-hidden').count()) === 0) break;
        await page.keyboard.press('ArrowDown');
      }

      const layoutReport = await activeSlide.evaluate((slide) => {
        const problems = [];

        // 1. Content SVGs that are not intentionally hidden must remain rendered with non-zero bounding boxes and no HTML sub/sup tags
        slide.querySelectorAll('svg').forEach((svg) => {
          if (svg.querySelectorAll('sub, sup').length > 0) {
            problems.push('SVG contains HTML <sub>/<sup> element instead of SVG <tspan>');
          }
          if (svg.closest('button, a, template, .reveal-ghost-btn, .lesson-footer-nav, [data-sim-stage], [hidden]')) return;
          if (svg.hasAttribute('hidden') || getComputedStyle(svg).display === 'none') return;
          if (svg.closest(".l4-emission-frame") && !svg.checkVisibility()) return;
          const hiddenStep = svg.closest('[data-reveal-step].is-reveal-hidden');
          if (hiddenStep) return;
          const rect = svg.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) {
            problems.push(`Zero-size SVG (${rect.width}x${rect.height})`);
          }
        });

        // 2. Inline phrasing inside prose must stay inline and never sit directly in a flex column
        const proseContainers = slide.querySelectorAll(
          'p:not(.cosmic-particle-key), li > span:not(.criteria-bullet):not(.frac):not(.nuclide), .force-bullet-list > li, .key-ideas-list > li, .book-prompt-banner, .l6-callout, .l6-contrast-card, .l6-pair-answer, .l6-mistake-chip > span, .reveal-answer-box > span:not(.reveal-answer-heading)'
        );
        proseContainers.forEach((container) => {
          const cStyle = getComputedStyle(container);
          if (cStyle.display === 'none') return;
          if ((cStyle.display === 'flex' || cStyle.display === 'inline-flex') && cStyle.flexDirection === 'column') {
            problems.push(`Flex-column applied directly to prose container <${container.tagName.toLowerCase()}.${container.className}>`);
          }
          container.querySelectorAll('strong, b, em, i, u, sub, sup, code, span').forEach((inlineEl) => {
            const iStyle = getComputedStyle(inlineEl);
            if (iStyle.display === 'none') return;
            const parent = inlineEl.parentElement;
            const pStyle = parent ? getComputedStyle(parent) : null;
            if (
              pStyle &&
              (pStyle.display === 'flex' || pStyle.display === 'inline-flex') &&
              pStyle.flexDirection === 'column' &&
              !parent.classList.contains('nuclide-az') &&
              !parent.classList.contains('frac')
            ) {
              problems.push(`Inline <${inlineEl.tagName.toLowerCase()}> sits directly inside flex-column <${parent.tagName.toLowerCase()}.${parent.className}>`);
            }
            const allowedBlockHeading =
              inlineEl.matches('.key-ideas-list > li > strong:first-child') ||
              inlineEl.matches('.nuclide-az > span') ||
              inlineEl.matches('.frac > span');
            const allowedInlineFlex =
              inlineEl.classList.contains('nuclide') ||
              inlineEl.classList.contains('nuclide-az') ||
              inlineEl.classList.contains('nuclide-sym') ||
              inlineEl.classList.contains('frac') ||
              inlineEl.classList.contains('worked-step-badge') ||
              inlineEl.classList.contains('l6-ion-block');
            if (!allowedBlockHeading && !allowedInlineFlex && iStyle.display !== 'inline') {
              problems.push(`Inline <${inlineEl.tagName.toLowerCase()}.${inlineEl.className}> computed display="${iStyle.display}" in "${(container.textContent || '').trim().slice(0, 40)}"`);
            }
          });
        });

        // 3. No direct bare text mixed with inline elements inside column-flex boxes
        slide.querySelectorAll('.reveal-answer-box, .definition-callout, .force-bullet-list, .slide-panel').forEach((box) => {
          const bStyle = getComputedStyle(box);
          if ((bStyle.display === 'flex' || bStyle.display === 'inline-flex') && bStyle.flexDirection === 'column') {
            const hasBareText = Array.from(box.childNodes).some(
              (n) => n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim().length > 0
            );
            if (hasBareText) {
              problems.push(`Bare text directly inside flex-column <${box.tagName.toLowerCase()}.${box.className}>`);
            }
          }
        });

        return problems;
      });

      expect(layoutReport, `${lesson.id} slide ${idx + 1}`).toEqual([]);
    }

    expect(errors, `${lesson.id} console/page errors`).toEqual([]);
  });
}



