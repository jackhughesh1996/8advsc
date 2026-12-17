import { expect, test } from './resource-test.js';
import {
  LESSONS,
  PUBLISHED_LESSONS,
  getLessonCriteria,
  resolveSlideSection,
} from '../elements-and-compounds/assets/lessons.js';

const unit = '/elements-and-compounds/';
const cachePrefix = 'elements_compounds_slide_overrides_v1:';
const timerPosKey = 'elements_compounds_timer_pos_v1';

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
});

test(
  'every published deck opens on a dedicated Do Now, reveals answers before advancing, and preserves Slide 02 LI/SC',
  { tag: '@core' },
  async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    for (const lesson of PUBLISHED_LESSONS) {
      await page.goto(unit + lesson.href.replace('./', ''));
      const slide1 = page.locator('.slide.is-active');
      await expect(slide1).toHaveAttribute('data-slide-id', 'do-now');
      await expect(slide1.locator('h1')).toHaveText('Do Now');
      await expect(slide1.locator('.criteria-list')).toHaveCount(0);
      await expect(slide1.locator('.slide-section-badge')).toHaveCount(0);

      const qCount = await slide1.locator('.do-now-item').count();
      expect(qCount).toBeGreaterThanOrEqual(1);
      expect(qCount).toBeLessThanOrEqual(3);

      const revealBox = slide1.locator('[data-reveal-step]').first();
      await expect(revealBox).toHaveClass(/is-reveal-hidden/);

      // First forward action reveals Do Now answers before advancing to Slide 02
      await page.keyboard.press('ArrowRight');
      await expect(slide1).toHaveAttribute('data-slide-id', 'do-now');
      await expect(revealBox).not.toHaveClass(/is-reveal-hidden/);

      // Second forward action advances to familiar Slide 02 Title & LI/SC
      await page.keyboard.press('ArrowRight');
      const slide2 = page.locator('.slide.is-active');
      await expect(slide2).not.toHaveAttribute('data-slide-id', 'do-now');
      await expect(slide2.locator('h1.slide-title-lg')).toBeVisible();
      await expect(slide2.locator('.criteria-list li[data-reveal-step]')).toHaveCount(getLessonCriteria(lesson).length);
      await expect(slide2.locator('.slide-section-badge')).toHaveCount(0);

      const firstCriterion = slide2.locator('.criteria-list li[data-reveal-step]').first();
      await expect(firstCriterion).toHaveClass(/is-reveal-hidden/);
      await page.keyboard.press('ArrowDown');
      await expect(firstCriterion).not.toHaveClass(/is-reveal-hidden/);
    }

    expect(errors).toEqual([]);
  }
);

test(
  'SC section badges transition cleanly, reference valid lessons.js criteria, and group in the Slide Navigator',
  { tag: '@core' },
  async ({ page }) => {
    // 1. Validate every Slide 03+ across all lessons resolves cleanly to a registered section
    for (const lesson of LESSONS.filter((entry) => Boolean(entry.href))) {
      await page.goto(unit + lesson.href.replace('./', ''));
      await page.locator('.projector-bottombar').waitFor();
      const sectionMeta = await page.evaluate(() =>
        [...document.querySelectorAll('.slide')].map((slide, idx) => ({
          idx,
          slideId: slide.getAttribute('data-slide-id') || '',
          scIds: slide.getAttribute('data-sc-ids') || '',
          scMode: slide.getAttribute('data-sc-mode') || '',
          hasBadge: Boolean(slide.querySelector('.slide-section-badge')),
          badgeText: slide.querySelector('.slide-section-badge')?.textContent?.trim() || '',
        }))
      );

      expect(sectionMeta[0].slideId).toBe('do-now');
      expect(sectionMeta[0].hasBadge).toBe(false);
      expect(sectionMeta[1].hasBadge).toBe(false);

      for (const entry of sectionMeta.slice(2)) {
        const resolved = resolveSlideSection(lesson, entry.scIds, entry.scMode);
        expect(resolved, `${lesson.id} slide ${entry.idx + 1}`).not.toBeNull();
        expect(entry.hasBadge, `${lesson.id} slide ${entry.idx + 1} badge`).toBe(true);
        expect(entry.badgeText).toBe(resolved.shortLabel.replace(/<\/?(?:sup|sub)>/g, ''));
      }
    }

    // 2. Verify Radiation transitions SC 1 -> SC 2 -> SC 3 -> SC 4 -> Review and Navigator grouping
    await page.goto(unit + 'decay-radiation-health.html#slide-3');
    await page.locator('.projector-bottombar').waitFor();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 1 of 4 · Nuclear stability & decay');

    await page.locator('.slide-num-btn[data-slide-idx="6"]').click();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 2 of 4 · Balancing decay equations');

    await page.locator('.slide-num-btn[data-slide-idx="10"]').click();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 3 of 4 · Ionisation, shielding & tissue');

    await page.locator('.slide-num-btn[data-slide-idx="12"]').click();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 4 of 4 · Activity vs. absorbed dose');

    await page.locator('.slide-num-btn[data-slide-idx="15"]').click();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('Review · SC 1–4');

    // Bottom bar has section dividers
    expect(await page.locator('.slide-nav-sep').count()).toBeGreaterThanOrEqual(4);

    // Navigator groups sections with Review & Synthesis at the end
    await page.locator('#proj-overview-btn').click();
    const overview = page.locator('#slide-overview-modal');
    await expect(overview).toBeVisible();
    const headings = await overview.locator('.overview-section-label').allTextContents();
    expect(headings[0]).toContain('Opening');
    expect(headings[headings.length - 1]).toContain('Review & Synthesis');
    expect(headings.some((h) => h.includes('SC 2 of 4 · Balancing decay equations'))).toBe(true);

    await overview.locator('.overview-card[data-slide-idx="6"]').click();
    await expect(overview).toBeHidden();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 2 of 4 · Balancing decay equations');

    // 3. Verify Half-Life SC transitions
    await page.goto(unit + 'half-life-random-decay.html#slide-3');
    await page.locator('.projector-bottombar').waitFor();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 1 of 3 · Random decay & conservation');
    await page.locator('.slide-num-btn[data-slide-idx="6"]').click();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 2 of 3 · Decay graphs & calculations');
    await page.locator('.slide-num-btn[data-slide-idx="12"]').click();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 3 of 3 · Half-life scales & uses');
    await page.locator('.slide-num-btn[data-slide-idx="17"]').click();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('Review · SC 1–3');

    // 4. Verify Lesson 1 worked comparison (SC 1 + 2), dividers around it, Navigator membership in both SC 1 & SC 2, and explicit Review exit slide
    await page.goto(unit + 'what-is-an-element.html#slide-4');
    await page.locator('.projector-bottombar').waitFor();
    await expect(page.locator('.slide.is-active')).toHaveAttribute('data-slide-id', 'worked-comparison-o2-h2o-mixture');
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('SC 1 + 2');

    const hasSurroundingDividers = await page.evaluate(() => {
      const btn = document.querySelector('.slide-num-btn[data-slide-idx="3"]');
      if (!btn) return false;
      const before = btn.previousElementSibling?.classList.contains('slide-nav-sep');
      const after = btn.nextElementSibling?.classList.contains('slide-nav-sep');
      return Boolean(before && after);
    });
    expect(hasSurroundingDividers).toBe(true);

    await page.locator('#proj-overview-btn').click();
    const l1Overview = page.locator('#slide-overview-modal');
    await expect(l1Overview).toBeVisible();
    await expect(l1Overview.locator('[data-overview-group="sc-1"] .overview-card[data-slide-idx="3"]')).toHaveCount(1);
    await expect(l1Overview.locator('[data-overview-group="sc-2"] .overview-card[data-slide-idx="3"]')).toHaveCount(1);
    await expect(l1Overview.locator('[data-overview-group="sc-2"] .overview-card[data-slide-idx="3"] .overview-card-status')).toHaveText('SC 1 + 2');
    await expect(l1Overview.locator('[data-overview-group="review"] .overview-card[data-slide-idx="3"]')).toHaveCount(0);
    await expect(l1Overview.locator('[data-overview-group="review"] .overview-card[data-slide-idx="9"]')).toHaveCount(1);
    await expect(l1Overview.locator('[data-overview-group="review"] .overview-card[data-slide-idx="9"] .overview-card-status')).toHaveText('Review · SC 1–4');

    // Jump from SC 2 card back to Slide 04, then inspect Slide 10 genuine Review badge
    await l1Overview.locator('[data-overview-group="sc-2"] .overview-card[data-slide-idx="3"]').click();
    await expect(l1Overview).toBeHidden();
    await expect(page.locator('.slide.is-active')).toHaveAttribute('data-slide-id', 'worked-comparison-o2-h2o-mixture');
    await page.locator('.slide-num-btn[data-slide-idx="9"]').click();
    await expect(page.locator('.slide.is-active .slide-section-badge')).toHaveText('Review · SC 1–4');
  }
);

test(
  'saved pre-change corrections follow moved Half-Life starter to Slide 01 and legacy keys to Slide 02',
  { tag: '@core' },
  async ({ page }) => {
    await page.addInitScript((prefix) => {
      localStorage.setItem(
        prefix + 'half-life-random-decay',
        JSON.stringify({
          'half-life-1:do-now': 'Moved Half-Life Carbon-14 edited question',
          'half-life-1:do-now-answer': 'Moved Half-Life Nitrogen-14 edited answer',
          'half-life-1:title': 'Edited Half-Life Lesson Title',
        })
      );
      localStorage.setItem(
        prefix + 'lesson-1',
        JSON.stringify({
          's0-b1': 'Legacy Slide 1 Title Preserved on Slide 2',
        })
      );
    }, cachePrefix);

    await page.goto(unit + 'half-life-random-decay.html');
    await expect(page.locator('[data-slide-id="do-now"] [data-edit-id="do-now"]')).toHaveText('Moved Half-Life Carbon-14 edited question');
    await expect(page.locator('[data-slide-id="do-now"] [data-edit-id="do-now-answer"]')).toHaveText('Moved Half-Life Nitrogen-14 edited answer');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-slide-id="half-life-1"] [data-edit-id="title"]')).toHaveText('Edited Half-Life Lesson Title');

    await page.goto(unit + 'what-is-an-element.html#slide-2');
    await expect(page.locator('[data-slide-id="title-success-criteria"] h1')).toHaveText('Legacy Slide 1 Title Preserved on Slide 2');
  }
);

test(
  'draggable overlay timer works in both open orders with Periodic Table, preserves deadline timing, and clamps across viewports & fullscreen',
  { tag: '@core' },
  async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.clock.install();
    await page.goto(unit + 'half-life-random-decay.html');

    // Order A: Open timer -> start countdown -> open Periodic Table -> interact with elements behind overlay
    await page.locator('#proj-timer-toggle').click();
    const timer = page.locator('#timer-popover');
    await expect(timer).toBeVisible();
    await page.locator('[data-timer-preset="60"]').click();
    await page.locator('#timer-start-pause').click();
    await page.clock.runFor(5_000);
    await expect(page.locator('#timer-readout')).toHaveText('00:55');

    await page.locator('#proj-pt-btn').click();
    const ptModal = page.locator('#periodic-table-modal');
    await expect(ptModal).toHaveClass(/is-open/);
    await expect(timer).toBeVisible();

    // Timer z-index strictly exceeds PT modal backdrop
    const layers = await page.evaluate(() => {
      const tZ = Number(getComputedStyle(document.getElementById('timer-popover')).zIndex) || 0;
      const mZ = Number(getComputedStyle(document.getElementById('periodic-table-modal')).zIndex) || 0;
      return { tZ, mZ };
    });
    expect(layers.tZ).toBeGreaterThan(layers.mZ);

    // Periodic Table cells beside timer remain clickable and update inspector
    const sodium = ptModal.locator('.pt-tile[aria-label*="Sodium"]');
    await sodium.click();
    await expect(ptModal.locator('#pt-inspector')).toContainText('Sodium');

    // Deadline countdown keeps ticking accurately across pause/resume, +30s, slide change, and closing modal
    await page.clock.runFor(10_000);
    await expect(page.locator('#timer-readout')).toHaveText('00:45');
    await page.locator('#timer-add-30').click();
    await expect(page.locator('#timer-readout')).toHaveText('01:15');
    await page.locator('#timer-start-pause').click(); // pause
    await page.clock.runFor(8_000);
    await expect(page.locator('#timer-readout')).toHaveText('01:15');
    await page.keyboard.press('Escape');
    await expect(ptModal).not.toHaveClass(/is-open/);
    await page.keyboard.press('ArrowRight'); // reveal Do Now while timer paused
    await expect(page.locator('#timer-readout')).toHaveText('01:15');
    await page.locator('#timer-start-pause').click(); // resume
    await page.clock.runFor(5_000);
    await expect(page.locator('#timer-readout')).toHaveText('01:10');
    await page.locator('#timer-reset-btn').click();
    await expect(page.locator('#timer-readout')).toHaveText('01:00');
    await page.locator('#timer-close-btn').click();
    await expect(timer).toBeHidden();

    // Order B: Open Periodic Table first -> toggle timer via T key & #pt-timer-toggle
    await page.locator('#proj-pt-btn').click();
    await expect(ptModal).toHaveClass(/is-open/);
    await page.keyboard.press('KeyT');
    await expect(timer).toBeVisible();
    await ptModal.locator('#pt-timer-toggle').click();
    await expect(timer).toBeHidden();
    await ptModal.locator('#pt-timer-toggle').click();
    await expect(timer).toBeVisible();

    // Pointer drag + persistence across reload (from bottom-right default, drag left and up)
    const handle = page.locator('#timer-drag-handle');
    const beforeBox = await timer.boundingBox();
    const hBox = await handle.boundingBox();
    await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(hBox.x + hBox.width / 2 - 220, hBox.y + hBox.height / 2 - 140, { steps: 6 });
    await page.mouse.up();
    const afterDragBox = await timer.boundingBox();
    expect(afterDragBox.x).toBeLessThan(beforeBox.x - 100);
    expect(afterDragBox.y).toBeLessThan(beforeBox.y - 50);

    // Keyboard positioning on drag handle does not advance slide
    const slideBefore = await page.locator('.slide.is-active').getAttribute('data-slide-id');
    await page.keyboard.press('Escape'); // close PT first so arrow checks apply cleanly
    await handle.focus();
    await page.keyboard.press('ArrowRight');
    const afterNudgeBox = await timer.boundingBox();
    expect(afterNudgeBox.x).toBeGreaterThan(afterDragBox.x);
    expect(await page.locator('.slide.is-active').getAttribute('data-slide-id')).toBe(slideBefore);

    // Corner dock + Reset position + viewport clamping from 1920x1080 -> 1366x768
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.locator('[data-timer-corner="bottom-right"]').click();
    const brBox = await timer.boundingBox();
    expect(brBox.x + brBox.width).toBeGreaterThan(1850);
    expect(brBox.y + brBox.height).toBeGreaterThan(950);

    // Resize back to 1366x768 Chromebook and verify clamping keeps timer completely in bounds
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect
      .poll(async () => {
        const box = await timer.boundingBox();
        return Boolean(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1366 && box.y + box.height <= 768);
      })
      .toBe(true);
    const clampedBox = await timer.boundingBox();
    expect(clampedBox.x).toBeGreaterThanOrEqual(0);
    expect(clampedBox.y).toBeGreaterThanOrEqual(0);
    expect(clampedBox.x + clampedBox.width).toBeLessThanOrEqual(1366);
    expect(clampedBox.y + clampedBox.height).toBeLessThanOrEqual(768);

    // Saved position persists across reload
    await page.reload();
    await page.locator('#proj-timer-toggle').click();
    const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), timerPosKey);
    expect(saved).not.toBeNull();
    const reloadedBox = await page.locator('#timer-popover').boundingBox();
    expect(Math.abs(reloadedBox.x - clampedBox.x)).toBeLessThanOrEqual(4);

    // Reset position button restores default right edge
    await page.locator('#timer-reset-pos-btn').click();
    const resetBox = await page.locator('#timer-popover').boundingBox();
    expect(resetBox.x).toBeGreaterThan(900);

    // Fullscreen overlay host keeps timer inside active fullscreen workspace with PT above it
    await page.evaluate(async () => {
      const ws = document.getElementById('slideshow-workspace');
      if (ws && typeof ws.requestFullscreen === 'function') {
        try {
          await ws.requestFullscreen();
        } catch {
          // Some restricted environments may block fullscreen without real OS window focus
        }
      }
    });
    await page.locator('#proj-pt-btn').click();
    const inWorkspace = await page.evaluate(() => {
      const ws = document.getElementById('slideshow-workspace');
      const timerEl = document.getElementById('timer-popover');
      const ptEl = document.getElementById('periodic-table-modal');
      return {
        timerInsideWs: Boolean(ws && timerEl && ws.contains(timerEl)),
        ptInsideWs: Boolean(ws && ptEl && ws.contains(ptEl)),
        timerZ: Number(getComputedStyle(timerEl).zIndex) || 0,
        ptZ: Number(getComputedStyle(ptEl).zIndex) || 0,
      };
    });
    expect(inWorkspace.timerInsideWs).toBe(true);
    expect(inWorkspace.ptInsideWs).toBe(true);
    expect(inWorkspace.timerZ).toBeGreaterThan(inWorkspace.ptZ);

    // Check topbar & slide header layout has no clipping or overlap at 1366x768 and 1920x1080
    await page.keyboard.press('Escape');
    for (const vp of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto(unit + 'decay-radiation-health.html#slide-7');
      const fit = await page.evaluate(() => {
        const badge = document.querySelector('.slide.is-active .slide-section-badge')?.getBoundingClientRect();
        const counter = document.querySelector('.slide.is-active .slide-counter-top')?.getBoundingClientRect();
        const topbar = document.querySelector('.projector-topbar')?.getBoundingClientRect();
        return {
          badgeOk: Boolean(badge && badge.right <= window.innerWidth && badge.height > 0),
          counterOk: Boolean(counter && counter.right <= window.innerWidth && (!badge || badge.right <= counter.left + 1)),
          topbarOk: Boolean(topbar && topbar.right <= window.innerWidth),
        };
      });
      expect(fit.badgeOk).toBe(true);
      expect(fit.counterOk).toBe(true);
      expect(fit.topbarOk).toBe(true);
    }

    expect(errors).toEqual([]);
  }
);

test(
  'timer focus ignores slide navigation and reveal shortcuts and resumes normal shortcuts when focus returns to the deck',
  { tag: '@core' },
  async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(unit + 'what-is-an-element.html');
    const slide1 = page.locator('.slide.is-active');
    const revealBox = slide1.locator('[data-reveal-step]').first();
    await expect(slide1).toHaveAttribute('data-slide-id', 'do-now');
    await expect(revealBox).toHaveClass(/is-reveal-hidden/);

    // Open timer with Periodic Table closed and focus +30s
    await page.locator('#proj-timer-toggle').click();
    const timer = page.locator('#timer-popover');
    await expect(timer).toBeVisible();
    await expect(page.locator('.modal-backdrop.is-open')).toHaveCount(0);

    const add30 = page.locator('#timer-add-30');
    await add30.focus();
    await expect(add30).toBeFocused();

    // ArrowRight inside focused timer button must not reveal Do Now answers or advance slide
    await page.keyboard.press('ArrowRight');
    await expect(slide1).toHaveAttribute('data-slide-id', 'do-now');
    await expect(revealBox).toHaveClass(/is-reveal-hidden/);

    // Space still activates the focused +30s button natively
    await page.keyboard.press('Space');
    await expect(page.locator('#timer-readout')).toHaveText('02:30');
    await expect(slide1).toHaveAttribute('data-slide-id', 'do-now');
    await expect(revealBox).toHaveClass(/is-reveal-hidden/);

    // Return focus to the deck and verify ArrowRight resumes normal reveal -> slide advance
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    await page.keyboard.press('ArrowRight');
    await expect(slide1).toHaveAttribute('data-slide-id', 'do-now');
    await expect(revealBox).not.toHaveClass(/is-reveal-hidden/);

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.slide.is-active')).toHaveAttribute('data-slide-id', 'title-success-criteria');

    expect(errors).toEqual([]);
  }
);
