import { test, expect } from '@playwright/test';
import {
  LIVE_CODE_ALPHABET,
  SHIELD_COOLDOWN_MS,
  generateLiveJoinCode,
  normalizeLiveJoinCode,
  resolveFilteredLivePool,
  rollGoldQuestChests,
  computeVaultAdjustment,
  buildLeaderboardSnapshot,
  computeLiveGameReport,
  buildQrMatrix,
  renderJoinQrSvg,
} from '../assets/live-game-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase, shaHex } from './helpers/virtual-firebase.mjs';

test('Live Games engine unit logic: join codes, pool filtering, Gold Quest vaults, shield/cooldown, report & offline QR', () => {
  const code = generateLiveJoinCode();
  expect(code).toHaveLength(6);
  for (const ch of code) {
    expect(LIVE_CODE_ALPHABET.includes(ch)).toBe(true);
  }
  expect(normalizeLiveJoinCode('  ab-c 23z! ')).toBe('ABC23Z');

  const pool = resolveFilteredLivePool({
    unitId: 'elements-and-compounds',
    lessonIds: ['lesson-1'],
    tiers: [1, 2],
    kinds: ['static_mcq'],
  });
  expect(pool.items.length).toBeGreaterThan(0);
  expect(pool.items.every((it) => it.lessonId === 'lesson-1')).toBe(true);
  expect(pool.items.every((it) => it.kind === 'static_mcq')).toBe(true);

  const chests = rollGoldQuestChests();
  expect(chests).toHaveLength(3);
  for (const ch of chests) {
    expect(typeof ch.kind).toBe('string');
    expect(typeof ch.label).toBe('string');
  }

  const nowMs = 1_000_000;
  // Steal from unshielded target
  const stealRes = computeVaultAdjustment({
    actionType: 'steal',
    pct: 25,
    actorPlayer: { uid: 's1', displayName: 'Alex', gold: 100, shieldCount: 0, shieldedUntilMs: 0, lastStolenFromMs: 0 },
    targetPlayer: { uid: 's2', displayName: 'Sam', gold: 400, shieldCount: 0, shieldedUntilMs: 0, lastStolenFromMs: 0 },
    nowMs,
  });
  expect(stealRes.status).toBe('applied');
  expect(stealRes.resolvedAmount).toBe(100);
  expect(stealRes.actorDelta).toBe(100);
  expect(stealRes.targetDelta).toBe(-100);

  // Lab Shield blocks steal/swap and consumes 1 shield
  const shieldedRes = computeVaultAdjustment({
    actionType: 'steal',
    pct: 25,
    actorPlayer: { uid: 's1', displayName: 'Alex', gold: 100, shieldCount: 0, shieldedUntilMs: 0, lastStolenFromMs: 0 },
    targetPlayer: { uid: 's2', displayName: 'Sam', gold: 400, shieldCount: 1, shieldedUntilMs: 0, lastStolenFromMs: 0 },
    nowMs,
  });
  expect(shieldedRes.status).toBe('blocked');
  expect(shieldedRes.blockedBy).toBe('shield');
  expect(shieldedRes.consumeTargetShield).toBe(true);

  // 15s anti-dogpile cooldown blocks repeat target
  const cooldownRes = computeVaultAdjustment({
    actionType: 'swap',
    pct: 0,
    actorPlayer: { uid: 's1', displayName: 'Alex', gold: 100, shieldCount: 0, shieldedUntilMs: 0, lastStolenFromMs: 0 },
    targetPlayer: {
      uid: 's2',
      displayName: 'Sam',
      gold: 400,
      shieldCount: 0,
      shieldedUntilMs: 0,
      lastStolenFromMs: nowMs - (SHIELD_COOLDOWN_MS - 3000),
    },
    nowMs,
  });
  expect(cooldownRes.status).toBe('blocked');
  expect(cooldownRes.blockedBy).toBe('cooldown');

  // Vault swap exchanges totals cleanly
  const swapRes = computeVaultAdjustment({
    actionType: 'swap',
    pct: 0,
    actorPlayer: { uid: 's1', displayName: 'Alex', gold: 120, shieldCount: 0, shieldedUntilMs: 0, lastStolenFromMs: 0 },
    targetPlayer: { uid: 's2', displayName: 'Sam', gold: 450, shieldCount: 0, shieldedUntilMs: 0, lastStolenFromMs: 0 },
    nowMs,
  });
  expect(swapRes.status).toBe('applied');
  expect(swapRes.actorDelta).toBe(330);
  expect(swapRes.targetDelta).toBe(-330);

  // Leaderboard & Report analytics
  const players = [
    {
      studentUid: 's1',
      displayName: 'Alex',
      avatarId: 'atom',
      gold: 450,
      arcadeScore: 0,
      correctCount: 4,
      answeredCount: 5,
      bestStreak: 3,
      itemOutcomes: { [pool.items[0].itemId]: { attempts: 2, correct: 2 } },
    },
    {
      studentUid: 's2',
      displayName: 'Sam',
      avatarId: 'flask',
      gold: 200,
      arcadeScore: 0,
      correctCount: 1,
      answeredCount: 3,
      bestStreak: 1,
      itemOutcomes: { [pool.items[0].itemId]: { attempts: 2, correct: 0 } },
    },
  ];
  const lb = buildLeaderboardSnapshot({ mode: 'gold-quest', players });
  expect(lb[0].uid).toBe('s1');
  expect(lb[0].rank).toBe(1);

  const report = computeLiveGameReport({
    game: { mode: 'gold-quest', unitId: 'elements-and-compounds', lessonIds: ['lesson-1'] },
    players,
    itemsById: pool.itemsById,
    skillsById: pool.skillsById,
  });
  expect(report.podium).toHaveLength(2);
  expect(report.totalAnswered).toBe(8);
  expect(report.classAccuracyPct).toBe(63);
  expect(report.hardestQuestions[0].itemId).toBe(pool.items[0].itemId);
  expect(report.hardestQuestions[0].accuracyPct).toBe(50);

  // Offline QR generator
  const url = `https://example.com/my-classes.html?view=student&tab=live-games&liveCode=${code}`;
  const qr = buildQrMatrix(url);
  expect(qr.size).toBeGreaterThanOrEqual(21);
  expect(qr.matrix.length).toBe(qr.size);
  expect(qr.matrix[0].length).toBe(qr.size);
  const svg = renderJoinQrSvg(url);
  expect(svg).toContain('<svg');
  expect(svg).toContain('viewBox=');
});

async function setupAdminTeacherAndStudents(teacherPage, studentAPage, studentBPage, studentCPage, harness) {
  await Promise.all([
    mountVirtualFirebase(teacherPage, harness),
    mountVirtualFirebase(studentAPage, harness),
    mountVirtualFirebase(studentBPage, harness),
    mountVirtualFirebase(studentCPage, harness),
  ]);

  // 1. Admin grants teacher1 & teacher2
  await teacherPage.goto('/my-classes.html');
  await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
  await teacherPage.locator('#pilot-email-submit').click();
  await teacherPage.locator('[data-pilot-tab="admin"]').click();

  for (const [email, name] of [
    ['teacher1@pilot.test', 'Ms Patel'],
    ['teacher2@pilot.test', 'Mr Okafor'],
  ]) {
    await teacherPage.locator('#admin-direct-uid').fill(`uid-${shaHex(email).slice(0, 12)}`);
    await teacherPage.locator('#admin-direct-email').fill(email);
    await teacherPage.locator('#admin-direct-name').fill(name);
    await teacherPage.locator('#admin-grant-teacher-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Granted teacher access');
  }

  // 2. Teacher 2 creates Class 8B & invites Student C
  await teacherPage.locator('#pilot-signout').click();
  await teacherPage.locator('#pilot-auth-email').fill('teacher2@pilot.test');
  await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
  await teacherPage.locator('#pilot-email-submit').click();
  await teacherPage.locator('#new-class-name').fill('8B Chemistry');
  await teacherPage.locator('#create-class-form button[type="submit"]').click();
  await teacherPage.locator('[data-teacher-tab="roster"]').click();
  await teacherPage.locator('#invite-student-email').fill('student-c@pilot.test');
  await teacherPage.locator('#invite-student-alias').fill('Charlie C.');
  await teacherPage.locator('#invite-student-form button[type="submit"]').click();
  await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

  // 3. Teacher 1 creates Class 8A & invites Student A + Student B
  await teacherPage.locator('#pilot-signout').click();
  await teacherPage.locator('#pilot-auth-email').fill('teacher1@pilot.test');
  await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
  await teacherPage.locator('#pilot-email-submit').click();
  await teacherPage.locator('#new-class-name').fill('8A Science');
  await teacherPage.locator('#create-class-form button[type="submit"]').click();
  await teacherPage.locator('[data-teacher-tab="roster"]').click();
  for (const [email, alias] of [
    ['student-a@pilot.test', 'Alice A.'],
    ['student-b@pilot.test', 'Ben B.'],
  ]) {
    await teacherPage.locator('#invite-student-email').fill(email);
    await teacherPage.locator('#invite-student-alias').fill(alias);
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');
  }

  // 4. Students A, B, C sign in & accept invites
  for (const [page, email] of [
    [studentAPage, 'student-a@pilot.test'],
    [studentBPage, 'student-b@pilot.test'],
    [studentCPage, 'student-c@pilot.test'],
  ]) {
    await page.goto('/my-classes.html');
    await page.locator('#pilot-auth-email').fill(email);
    await page.locator('#pilot-auth-password').fill('pilot-pass');
    await page.locator('#pilot-email-submit').click();
    await page.locator('[data-claim-class]').first().click();
    await expect(page.getByRole('status')).toContainText('Joined');
  }
}

async function answerStaticMcqInGoldQuest(studentPage, poolItems, { wantCorrect = true } = {}) {
  const promptText = (await studentPage.locator('.ft-question-prompt').innerText()).trim();
  const matched = poolItems.find(
    (it) => promptText.includes(String(it.prompt || '').trim().slice(0, 28))
  );
  const radios = studentPage.locator('.ft-mcq-option input[type="radio"]');
  const count = await radios.count();
  expect(count).toBeGreaterThan(1);

  let targetIdx = 0;
  if (matched && Number.isInteger(matched.correctOptionIndex)) {
    const correctText = String(matched.options?.[matched.correctOptionIndex] || '').trim();
    for (let i = 0; i < count; i += 1) {
      const optLabel = (await studentPage.locator('.ft-mcq-option').nth(i).innerText()).trim();
      const isOptCorrect = correctText && optLabel.includes(correctText);
      if (wantCorrect && isOptCorrect) {
        targetIdx = i;
        break;
      }
      if (!wantCorrect && !isOptCorrect) {
        targetIdx = i;
        break;
      }
    }
  } else if (!wantCorrect) {
    targetIdx = count - 1;
  }

  await studentPage.locator('.ft-mcq-option').nth(targetIdx).click();
  await studentPage.getByRole('button', { name: 'Submit Answer' }).click();
}

test('Live Games E2E: Gold Quest chests, steals/swaps, cross-class rejection, pause/resume, report & SRS sync + Arcade Blitz', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(90_000);
  const harness = createVirtualFirebaseHarness();

  const teacherPage = await browser.newPage({ baseURL });
  const studentAPage = await browser.newPage({ baseURL });
  const studentBPage = await browser.newPage({ baseURL });
  const studentCPage = await browser.newPage({ baseURL });

  try {
    await setupAdminTeacherAndStudents(teacherPage, studentAPage, studentBPage, studentCPage, harness);

    const mcqPool = resolveFilteredLivePool({
      unitId: 'elements-and-compounds',
      lessonIds: ['lesson-1'],
      tiers: [1, 2, 3],
      kinds: ['static_mcq'],
    });
    expect(mcqPool.items.length).toBeGreaterThan(0);

    // 1. Teacher opens Live Games tab and hosts a Gold Quest match (lesson-1, static_mcq, SRS sync ON)
    await teacherPage.locator('[data-teacher-tab="live-games"]').click();
    await expect(teacherPage.locator('[data-lg-pool-pill]')).toBeVisible();

    await teacherPage.locator('[data-lg-lessons-none]').click();
    await teacherPage.locator('[data-lg-lesson-cb][value="lesson-1"]').check();
    for (const kind of ['short_auto', 'short_clozes', 'parametric_mcq', 'parametric_structured']) {
      const cb = teacherPage.locator(`[data-lg-kind-cb][value="${kind}"]`);
      if (await cb.isChecked()) await cb.uncheck();
    }
    await teacherPage.locator('[data-lg-title-input]').fill('Period 2 Gold Quest');
    await teacherPage.locator('[data-lg-launch-lobby]').click();

    const heroCodeEl = teacherPage.locator('[data-lg-hero-code]');
    await expect(heroCodeEl).toBeVisible();
    const joinCode = (await heroCodeEl.innerText()).trim();
    expect(joinCode).toHaveLength(6);
    await expect(teacherPage.locator('.lg-qr-wrap svg')).toBeVisible();

    // 2. Cross-class isolation: Student C (Class 8B) cannot join Class 8A's code
    await studentCPage.locator('[data-student-tab="live-games"]').click();
    await studentCPage.locator('[data-lg-code-input]').fill(joinCode);
    await studentCPage.locator('[data-lg-join-submit]').click();
    await expect(studentCPage.locator('[role="alert"]')).toContainText(/enrolled|permission|not found/i);

    // 3. Student A deep-links via ?view=student&tab=live-games&liveCode=CODE & joins
    await studentAPage.goto(`/my-classes.html?view=student&tab=live-games&liveCode=${joinCode}`);
    await expect(studentAPage.locator('[data-lg-code-input]')).toHaveValue(joinCode);
    await studentAPage.locator('[data-lg-pick-avatar="flask"]').click();
    await studentAPage.locator('[data-lg-join-submit]').click();
    await expect(studentAPage.locator('[data-lg-student-lobby]')).toBeVisible();

    // 4. Student B opens Live Games and quick-joins from active lobby banner
    await studentBPage.locator('[data-student-tab="live-games"]').click();
    await expect(studentBPage.locator(`[data-lg-quick-join="${joinCode}"]`)).toBeVisible();
    await studentBPage.locator(`[data-lg-quick-join="${joinCode}"]`).click();
    await expect(studentBPage.locator('[data-lg-student-lobby]')).toBeVisible();

    // Teacher sees 2 students in lobby
    await expect(teacherPage.locator('[data-lg-player-count]')).toContainText('2');

    // 5. Teacher starts match
    await teacherPage.locator('[data-lg-start-match]').click();
    await expect(teacherPage.locator('[data-lg-status]')).toContainText('LIVE');
    await expect(studentAPage.locator('[data-lg-student-play]')).toBeVisible();
    await expect(studentBPage.locator('[data-lg-student-play]')).toBeVisible();

    // 6. Student B answers incorrectly once so Hardest Questions captures a real miss
    await answerStaticMcqInGoldQuest(studentBPage, mcqPool.items, { wantCorrect: false });
    await expect(studentBPage.locator('.sp-feedback-box.is-wrong')).toBeVisible();
    await studentBPage.getByRole('button', { name: 'Next Question →' }).click();

    // 7. Student A answers 2 questions correctly & opens Mystery Chests (handling target picker if Steal/Swap rolls)
    for (let round = 0; round < 2; round += 1) {
      await answerStaticMcqInGoldQuest(studentAPage, mcqPool.items, { wantCorrect: true });
      await expect(studentAPage.locator('[data-lg-chest="0"]')).toBeVisible();
      await studentAPage.locator('[data-lg-chest="0"]').click();

      const targetBtn = studentAPage.locator('[data-lg-target-uid]').first();
      if (await targetBtn.isVisible().catch(() => false)) {
        await targetBtn.click();
      }
      await expect(studentAPage.locator('[data-lg-next-question]')).toBeVisible();
      await studentAPage.locator('[data-lg-next-question]').click();
    }

    // 8. Teacher pauses and resumes match
    await teacherPage.locator('[data-lg-pause-toggle]').click();
    await expect(teacherPage.locator('[data-lg-projector-stage]')).toHaveAttribute('data-lg-status', 'paused');
    await expect(teacherPage.locator('.lg-status-pill')).toContainText('Paused');
    await expect(studentAPage.locator('.lg-pause-mask')).toBeVisible();

    await teacherPage.locator('[data-lg-pause-toggle]').click();
    await expect(teacherPage.locator('[data-lg-projector-stage]')).toHaveAttribute('data-lg-status', 'live');
    await expect(studentAPage.locator('.lg-pause-mask')).toBeHidden();

    // 9. Teacher ends match & verifies Post-Match Report (Podium + Standings + Hardest Questions)
    await teacherPage.locator('[data-lg-end-match]').click();
    await expect(teacherPage.locator('[data-lg-teacher-report]')).toBeVisible();
    await expect(teacherPage.locator('[data-lg-teacher-report]')).toContainText('Alice A.');
    await expect(teacherPage.locator('[data-lg-hardest-item]').first()).toBeVisible();

    // 10. Student A sees Ended screen and SRS sync completes
    await expect(studentAPage.locator('[data-lg-student-ended]')).toBeVisible();
    await expect(studentAPage.locator('[data-lg-student-ended]')).toContainText(/Spaced Practice|SRS/i);

    await expect
      .poll(() => {
        const docs = Array.from(harness.getState().subDocs.entries())
          .filter(([path]) => path.includes('/practiceProgress/'))
          .map(([, val]) => val);
        return docs.some((doc) => Object.keys(doc.cards || {}).length > 0);
      })
      .toBe(true);

    // 11. Arcade Blitz (Student Choice) flow
    await teacherPage.locator('[data-lg-new-match]').click();
    await teacherPage.locator('[data-lg-mode="arcade-blitz"]').click();
    await teacherPage.locator('[data-lg-arcade-select]').selectOption('student-choice');
    await teacherPage.locator('[data-lg-title-input]').fill('Arcade Blitz Sprint');
    await teacherPage.locator('[data-lg-launch-lobby]').click();

    const blitzCode = (await teacherPage.locator('[data-lg-hero-code]').innerText()).trim();
    expect(blitzCode).toHaveLength(6);

    await studentAPage.locator('[data-lg-play-again]').click();
    await studentAPage.locator('[data-lg-code-input]').fill(blitzCode);
    await studentAPage.locator('[data-lg-join-submit]').click();
    await expect(studentAPage.locator('[data-lg-student-lobby]')).toBeVisible();
    await expect(studentAPage.locator('[data-lg-choose-arcade="quick-drill"]')).toBeVisible();
    await studentAPage.locator('[data-lg-choose-arcade="minesweeper"]').click();

    await teacherPage.locator('[data-lg-start-match]').click();
    await expect(studentAPage.locator('[data-sp-arcade-shell="minesweeper"]')).toBeVisible();
    await expect(studentAPage.locator('[data-sp-arcade-shell="minesweeper"]')).toContainText('Minesweeper');

    await teacherPage.locator('[data-lg-end-match]').click();
    await expect(teacherPage.locator('[data-lg-teacher-report]')).toBeVisible();
  } finally {
    await teacherPage.close();
    await studentAPage.close();
    await studentBPage.close();
    await studentCPage.close();
  }
});
