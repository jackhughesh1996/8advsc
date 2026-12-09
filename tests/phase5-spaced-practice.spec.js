import { test, expect } from '@playwright/test';
import {
  DAY_MS,
  createSharedPracticeBank,
  scheduleCardReview,
  buildDueQueue,
  summarizeStudentPractice,
  computeScProgression,
  calculateGamePoints,
} from '../assets/spaced-practice-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Phase 5 scheduler progresses intervals across days, resets lapses, and separates science vs game summaries', () => {
  const bank = createSharedPracticeBank();
  expect(bank.microSkills.length).toBeGreaterThanOrEqual(12);
  expect(bank.items.length).toBeGreaterThanOrEqual(16);

  const day1 = Date.UTC(2026, 4, 1, 9, 0, 0);
  const item = bank.items[0];

  // Day 1: First correct review schedules +1 day
  const card1 = scheduleCardReview(null, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect: true,
    nowMs: day1,
    mode: 'plain',
  });
  expect(card1.reps).toBe(1);
  expect(card1.intervalDays).toBe(1);
  expect(card1.dueAtMs).toBe(day1 + DAY_MS);

  // 12 hours later: NOT due yet
  const midDay = buildDueQueue({ bank, cards: { [item.itemId]: card1 }, nowMs: day1 + 12 * 3600_000, limit: 5 });
  expect(midDay.dueCount).toBe(0);

  // Day 2 (+25 hours): Recurs at top of due queue!
  const day2 = day1 + 25 * 3600_000;
  const dueDay2 = buildDueQueue({ bank, cards: { [item.itemId]: card1 }, nowMs: day2, limit: 5 });
  expect(dueDay2.dueCount).toBe(1);
  expect(dueDay2.queue[0].item.itemId).toBe(item.itemId);
  expect(dueDay2.queue[0].queueReason).toBe('due');

  // Day 2 reviewed via Game mode (correct) -> advances to 3 days while preserving plain vs game breakdown
  const card2 = scheduleCardReview(card1, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect: true,
    nowMs: day2,
    mode: 'game',
  });
  expect(card2.reps).toBe(2);
  expect(card2.intervalDays).toBe(3);
  expect(card2.plainCorrect).toBe(1);
  expect(card2.gameCorrect).toBe(1);

  // Lapse resets reps and schedules short retry
  const lapsed = scheduleCardReview(card2, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect: false,
    nowMs: day2 + 3 * DAY_MS,
    mode: 'game',
  });
  expect(lapsed.reps).toBe(0);
  expect(lapsed.lapses).toBe(1);
  expect(lapsed.intervalDays).toBe(0);

  // Game points increase with streak & speed without mutating science accuracy
  const fastStreak = calculateGamePoints({ isCorrect: true, nextStreak: 5, responseMs: 2000 });
  const wrongPts = calculateGamePoints({ isCorrect: false, nextStreak: 0, responseMs: 2000 });
  expect(fastStreak.totalPoints).toBeGreaterThan(200);
  expect(wrongPts.totalPoints).toBe(0);

  // Summary keeps science accuracy strictly distinct from game score
  const summary = summarizeStudentPractice({
    bank,
    progressDoc: {
      cards: { [item.itemId]: card2 },
      misconceptionCounts: { 'electron-loss-negative-sign': 2 },
      scienceStats: {
        totalAnswered: 4,
        totalCorrect: 3,
        plainAnswered: 2,
        plainCorrect: 2,
        gameAnswered: 2,
        gameCorrect: 1,
        activeDaysCount: 2,
        lastActiveDayKey: '2026-05-02',
      },
      gameStats: {
        gamesPlayed: 1,
        bestScore: 840,
        lastScore: 840,
        bestStreak: 3,
        totalBonusPoints: 140,
        avgResponseMs: 3200,
      },
      recentRuns: [],
    },
    nowMs: day2,
  });

  expect(summary.science.accuracyPct).toBe(75);
  expect(summary.science.plainAccuracyPct).toBe(100);
  expect(summary.science.gameScienceAccuracyPct).toBe(50);
  expect(summary.game.bestScore).toBe(840);
  expect(summary.game.bestStreak).toBe(3);

  // SC Sub-Skill Progression groups granular single-SC sub-skills with mastery stages
  const progDay1 = computeScProgression({
    bank,
    slideIndex: bank.slideIndex,
    progressDoc: { cards: { [item.itemId]: card1 } },
    nowMs: day1 + 1000,
  });
  const subDay1 = progDay1
    .flatMap((l) => l.criteria)
    .flatMap((c) => c.subSkills)
    .find((sk) => sk.skillId === item.skillId);
  expect(subDay1).toBeTruthy();
  expect(subDay1.stage).toBe('building');

  const progDay2 = computeScProgression({
    bank,
    slideIndex: bank.slideIndex,
    progressDoc: { cards: { [item.itemId]: card2 } },
    nowMs: day2 + 1000,
  });
  expect(progDay2.length).toBeGreaterThanOrEqual(8);
  const subDay2 = progDay2
    .flatMap((l) => l.criteria)
    .flatMap((c) => c.subSkills)
    .find((sk) => sk.skillId === item.skillId);
  expect(subDay2).toBeTruthy();
  expect(subDay2.stage).toBe('mastered');
});

test('Phase 5 E2E: due questions recur across days and devices, Isotope Surge shares review history, and teachers separate science vs game performance', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const initialNowMs = Date.UTC(2026, 4, 1, 9, 0, 0);
  const harness = createVirtualFirebaseHarness({ initialNowMs });

  const teacherCtx = await browser.newContext({ baseURL });
  const device1Ctx = await browser.newContext({ baseURL });
  const device2Ctx = await browser.newContext({ baseURL });

  const teacherPage = await teacherCtx.newPage();
  const device1Page = await device1Ctx.newPage();
  const device2Page = await device2Ctx.newPage();

  try {
    for (const p of [teacherPage, device1Page, device2Page]) {
      p.setDefaultTimeout(10_000);
      await mountVirtualFirebase(p, harness);
    }

    // 1. Admin/Teacher creates 8A, enrols Student A, and focuses the class bank on Lesson 5 (1 item) + adds 1 custom MCQ
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('8A Spaced Practice');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8A Spaced Practice');

    await teacherPage.locator('#invite-student-email').fill('student-sp@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Maya L.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Configure class bank to focus on Lesson 5 so recurrence is deterministic and fast to verify
    await teacherPage.locator('#sp-toggle-config-btn').click();
    const skillBoxes = teacherPage.locator('#sp-config-form input[name="skillId"]');
    const count = await skillBoxes.count();
    for (let i = 0; i < count; i += 1) {
      const box = skillBoxes.nth(i);
      const val = await box.getAttribute('value');
      if (val === 'l5-fission-fusion') await box.check();
      else await box.uncheck();
    }
    await teacherPage.locator('#sp-config-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText('Saved class spaced practice bank');

    // Add a custom MCQ to the focused skill
    await teacherPage.locator('#sp-custom-skill').selectOption('l5-fission-fusion');
    await teacherPage.locator('#sp-custom-prompt').fill('Which nuclear reaction splits a heavy Uranium-235 nucleus?');
    await teacherPage.locator('#sp-custom-opt0').fill('Nuclear fission');
    await teacherPage.locator('#sp-custom-opt1').fill('Nuclear fusion');
    await teacherPage.locator('#sp-add-custom-item-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText('Added custom question');

    // 2. Device 1 (Day 1): Student A accepts invite and completes Plain Practice
    await device1Page.goto('/my-classes.html');
    await device1Page.locator('#pilot-auth-email').fill('student-sp@pilot.test');
    await device1Page.locator('#pilot-auth-password').fill('pilot-pass');
    await device1Page.locator('#pilot-email-submit').click();
    await device1Page.getByRole('button', { name: 'Accept invite' }).click();
    await expect(device1Page.locator('#student-practice-mount')).toContainText('Spaced Practice');

    // Verify Student SC Sub-Skill Progress Checklist is visible with "Practise this SC" button
    await expect(device1Page.locator('[data-sp-sc-checklist]')).toBeVisible();
    await expect(device1Page.locator('[data-sp-subskill="l5-fission-fusion"]')).toContainText('Not started');

    await device1Page.locator('#sp-start-plain-btn').click();
    await expect(device1Page.locator('[data-sp-active-mode="plain"]')).toBeVisible();
    const firstItemId = await device1Page.locator('[data-sp-active-mode="plain"]').getAttribute('data-sp-item-id');
    expect(firstItemId).toBeTruthy();

    async function answerActiveCard(page, wantCorrect) {
      const prompt = (await page.locator('.ft-question-prompt').textContent()) || '';
      const isFusion = /Sun|fusion|combin/i.test(prompt);
      const targetText = wantCorrect
        ? (isFusion ? 'Nuclear fusion' : 'Nuclear fission')
        : (isFusion ? 'Nuclear fission' : 'Nuclear fusion');
      const structInput = page.locator('#sp-structured-input');
      if (await structInput.isVisible()) {
        await structInput.fill(targetText);
      } else {
        await page.locator('.ft-mcq-option', { hasText: targetText }).first().click();
      }
      await page.locator('#sp-check-btn').click();
    }

    // Answer item 1 correctly (handles both fill-in-the-blank canonical item and custom MCQ)
    await answerActiveCard(device1Page, true);
    await expect(device1Page.locator('[data-sp-feedback]')).toContainText('Due again in 1 day');

    // Advance to item 2 and answer it correctly too
    await device1Page.locator('#sp-next-btn').click();
    await answerActiveCard(device1Page, true);
    await expect(device1Page.locator('[data-sp-feedback]')).toContainText('Due again in 1 day');
    await device1Page.locator('#sp-next-btn').click();
    await expect(device1Page.locator('[data-sp-session-summary="plain"]')).toContainText('100%');

    // Return to overview and verify SC checklist stage updated from "Not started" to "Building"
    await device1Page.locator('#sp-back-overview-btn').click();
    await expect(device1Page.locator('[data-sp-subskill="l5-fission-fusion"]')).toContainText('Building');

    // 3. Advance clock by 25 hours (Day 2) and sign in on Device 2 (completely separate context/storage!)
    harness.advanceTime(25 * 3600_000);

    await device2Page.goto('/my-classes.html');
    await device2Page.locator('#pilot-auth-email').fill('student-sp@pilot.test');
    await device2Page.locator('#pilot-auth-password').fill('pilot-pass');
    await device2Page.locator('#pilot-email-submit').click();

    // Both Day-1 items are now due again on Device 2!
    await expect(device2Page.locator('[data-sp-due-count]')).toContainText('2');
    await expect(device2Page.locator('[data-sp-science-accuracy]')).toContainText('100%');
    await expect(device2Page.locator('[data-sp-subskill="l5-fission-fusion"]')).toContainText('Due for review');

    // Launch Isotope Surge (Game Mode) on Device 2 — draws the exact same due queue!
    await device2Page.locator('#sp-start-game-btn').click();
    await expect(device2Page.locator('[data-sp-active-mode="game"]')).toBeVisible();
    await expect(device2Page.locator('[data-sp-queue-reason="due"]')).toBeVisible();

    // Answer item 1 right in Game Mode, and answer item 2 WRONG (so teacher sees science accuracy drop vs game score!)
    await answerActiveCard(device2Page, true);
    await expect(device2Page.locator('[data-sp-feedback]')).toContainText('Due again in 3 days');
    await device2Page.locator('#sp-next-btn').click();

    await answerActiveCard(device2Page, false);
    await expect(device2Page.locator('[data-sp-feedback]')).toContainText('Review again in 10 min');
    await device2Page.locator('#sp-next-btn').click();

    await expect(device2Page.locator('[data-sp-session-summary="game"]')).toContainText('Science Performance');
    await expect(device2Page.locator('[data-sp-session-summary="game"]')).toContainText('50%');
    await expect(device2Page.locator('[data-sp-session-summary="game"]')).toContainText('Game Performance (separate)');

    // 4. Teacher refreshes dashboard and sees Science Performance clearly separated from Game Performance
    await teacherPage.getByRole('button', { name: 'Refresh classes' }).click();
    await teacherPage.locator('#sp-teacher-refresh-btn').click();

    const studentRow = teacherPage.locator('[data-sp-teacher-student]').filter({ hasText: 'Maya L.' });
    await expect(studentRow.locator('[data-sp-col="science-accuracy"]')).toContainText('75%');
    await expect(studentRow.locator('[data-sp-col="mode-split"]')).toContainText('Plain 100% · Game 50%');
    await expect(studentRow.locator('[data-sp-col="game-runs"]')).toHaveText('1');
    await expect(studentRow.locator('[data-sp-col="game-score"]')).not.toHaveText('0 pts');

    // Expand student detail to inspect per-skill mastery and Plain vs. Game session log
    await studentRow.locator('[data-sp-inspect-student]').click();
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('Plain science accuracy: 100%');
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('Game science accuracy: 50%');
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('Game: Isotope Surge');
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('Plain Practice');

    // 5. Public lesson page stays completely free of spaced practice UI
    await device2Page.goto('/elements-and-compounds/what-is-an-element.html');
    await expect(device2Page.locator('#student-practice-mount')).toHaveCount(0);
    await expect(device2Page.locator('.slide.is-active')).toContainText('Do Now');
  } finally {
    await Promise.all([teacherCtx, device1Ctx, device2Ctx].map((c) => c.close().catch(() => {})));
  }
});
