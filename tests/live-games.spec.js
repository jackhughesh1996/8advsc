import { test, expect } from '@playwright/test';
import {
  LIVE_CODE_ALPHABET,
  LIVE_AVATARS,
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
  renderLiveAvatarSvg,
} from '../assets/live-game-engine.js';
import { buildLiveGameStandaloneUrl } from '../assets/live-game-art.js';
import { createVirtualFirebaseHarness, mountVirtualFirebaseContext, shaHex } from './helpers/virtual-firebase.mjs';

test('Live Games engine unit logic: join codes, pool filtering, Daylight avatars, Gold Quest vaults, shield/cooldown, report & offline QR', () => {
  const code = generateLiveJoinCode();
  expect(code).toHaveLength(6);
  for (const ch of code) {
    expect(LIVE_CODE_ALPHABET.includes(ch)).toBe(true);
  }
  expect(normalizeLiveJoinCode('  ab-c 23z! ')).toBe('ABC23Z');

  expect(LIVE_AVATARS).toHaveLength(14);
  for (const av of LIVE_AVATARS) {
    const avSvg = renderLiveAvatarSvg(av.id, { size: 40 });
    expect(avSvg).toContain('<svg');
  }

  expect(buildLiveGameStandaloneUrl({ code })).toContain(`live-game.html?code=${code}`);
  const hostUrl = buildLiveGameStandaloneUrl({ role: 'host', classId: 'cls-1', gameId: 'game-9' });
  expect(hostUrl).toContain('live-game.html?');
  expect(hostUrl).toContain('role=host');
  expect(hostUrl).toContain('classId=cls-1');
  expect(hostUrl).toContain('gameId=game-9');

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

  // Offline QR generator targeting standalone live-game.html
  const url = `https://example.com/live-game.html?code=${code}`;
  const qr = buildQrMatrix(url);
  expect(qr.size).toBeGreaterThanOrEqual(21);
  expect(qr.matrix.length).toBe(qr.size);
  expect(qr.matrix[0].length).toBe(qr.size);
  const svg = renderJoinQrSvg(url);
  expect(svg).toContain('<svg');
  expect(svg).toContain('viewBox=');
});

async function setupAdminTeacherAndStudents(teacherPage, studentAPage, studentBPage, studentCPage) {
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
  const promptEl = studentPage.locator('.question-prompt');
  await expect(promptEl).toBeVisible();
  const promptText = (await promptEl.innerText()).trim();
  const matched = poolItems.find(
    (it) => promptText.includes(String(it.prompt || '').trim().slice(0, 28))
  );
  const tiles = studentPage.locator('.answer-tile[data-lg-mcq-idx]');
  const count = await tiles.count();
  expect(count).toBeGreaterThan(1);

  let targetIdx = 0;
  if (matched && Number.isInteger(matched.correctOptionIndex)) {
    const correctText = String(matched.options?.[matched.correctOptionIndex] || '').trim();
    for (let i = 0; i < count; i += 1) {
      const optLabel = (await tiles.nth(i).locator('.tile-label').innerText()).trim();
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

  await tiles.nth(targetIdx).click();
  await expect(studentPage.locator('.feedback-bar.show')).toBeVisible();
}

test('Live Games E2E: Standalone Daylight new-tab Gold Quest chests, steals/swaps, cross-class rejection, pause/resume, report & SRS sync + Arcade Blitz', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(90_000);
  const harness = createVirtualFirebaseHarness();

  const teacherCtx = await browser.newContext({ baseURL });
  const studentACtx = await browser.newContext({ baseURL });
  const studentBCtx = await browser.newContext({ baseURL });
  const studentCCtx = await browser.newContext({ baseURL });

  await Promise.all([
    mountVirtualFirebaseContext(teacherCtx, harness),
    mountVirtualFirebaseContext(studentACtx, harness),
    mountVirtualFirebaseContext(studentBCtx, harness),
    mountVirtualFirebaseContext(studentCCtx, harness),
  ]);

  const teacherPage = await teacherCtx.newPage();
  const studentAPage = await studentACtx.newPage();
  const studentBPage = await studentBCtx.newPage();
  const studentCPage = await studentCCtx.newPage();

  try {
    await setupAdminTeacherAndStudents(teacherPage, studentAPage, studentBPage, studentCPage);

    const mcqPool = resolveFilteredLivePool({
      unitId: 'elements-and-compounds',
      lessonIds: ['lesson-1'],
      tiers: [1, 2, 3],
      kinds: ['static_mcq'],
    });
    expect(mcqPool.items.length).toBeGreaterThan(0);

    // 1. Teacher opens Live Games tab in My Classes and launches Gold Quest Lobby in a new standalone tab
    await teacherPage.locator('[data-teacher-tab="live-games"]').click();
    await expect(teacherPage.locator('[data-lg-pool-pill]')).toBeVisible();

    await teacherPage.locator('[data-lg-lessons-none]').click();
    await teacherPage.locator('[data-lg-lesson-cb][value="lesson-1"]').check();
    for (const kind of ['short_auto', 'short_clozes', 'parametric_mcq', 'parametric_structured']) {
      const cb = teacherPage.locator(`[data-lg-kind-cb][value="${kind}"]`);
      if (await cb.isChecked()) await cb.uncheck();
    }
    await teacherPage.locator('[data-lg-title-input]').fill('Period 2 Gold Quest');

    await teacherCtx.addInitScript(() => {
      if (!location.pathname.endsWith('/live-game.html')) return;
      window.__lgLaunchAudit = {
        loadingShellsSeen: [],
        prematureActionsVisible: false,
      };
      const inspect = () => {
        const shell = document.querySelector('[data-lg-loading-shell]');
        if (shell && !window.__lgLaunchAudit.loadingShellsSeen.includes(shell)) {
          window.__lgLaunchAudit.loadingShellsSeen.push(shell);
        }
        const actions = document.querySelector('[data-lg-loading-actions]');
        if (actions && !actions.hidden) {
          window.__lgLaunchAudit.prematureActionsVisible = true;
        }
      };
      document.addEventListener('DOMContentLoaded', () => {
        inspect();
        const app = document.getElementById('live-game-app');
        if (!app) return;
        const obs = new MutationObserver(() => inspect());
        obs.observe(app, { childList: true, subtree: true, attributes: true });
      });
    });

    const teacherPopupPromise = teacherCtx.waitForEvent('page');
    await teacherPage.locator('[data-lg-launch-lobby]').click();
    const teacherRoomPage = await teacherPopupPromise;
    await teacherRoomPage.waitForLoadState('domcontentloaded');
    await expect(teacherRoomPage).toHaveURL(/live-game\.html\?.*role=host/);

    const heroCodeEl = teacherRoomPage.locator('[data-lg-hero-code]');
    await expect(heroCodeEl).toBeVisible();
    const launchAudit = await teacherRoomPage.evaluate(() => {
      const stage = document.querySelector('[data-lg-projector-stage]');
      const anim = stage ? window.getComputedStyle(stage).animationName : '';
      return {
        loadingShellCount: window.__lgLaunchAudit?.loadingShellsSeen?.length ?? 0,
        prematureActionsVisible: Boolean(window.__lgLaunchAudit?.prematureActionsVisible),
        stageAnimationName: anim,
      };
    });
    expect(launchAudit.loadingShellCount).toBeLessThanOrEqual(1);
    expect(launchAudit.prematureActionsVisible).toBe(false);
    expect(launchAudit.stageAnimationName).toBe('none');

    const joinCode = (await heroCodeEl.innerText()).trim();
    expect(joinCode).toHaveLength(6);
    await expect(teacherRoomPage.locator('[data-lg-qr-box] svg')).toBeVisible();
    await expect(teacherPage.locator('[data-lg-open-room-tab]').first()).toBeVisible();

    // 2. Cross-class isolation: Student C (Class 8B) opens standalone join link & cannot join Class 8A's code
    await studentCPage.goto(`/live-game.html?code=${joinCode}`);
    await expect(studentCPage.locator('[data-lg-code-input]')).toHaveValue(joinCode);
    await studentCPage.locator('[data-lg-join-submit]').click();
    await expect(studentCPage.locator('[role="alert"]')).toContainText(/enrolled|permission|not found/i);

    // 3. Student A deep-links directly to standalone live-game.html?code=CODE, picks avatar in place & joins lobby
    await studentAPage.goto(`/live-game.html?code=${joinCode}`);
    await expect(studentAPage.locator('[data-lg-code-input]')).toHaveValue(joinCode);
    await studentAPage.evaluate(() => {
      const form = document.querySelector('#lg-join-form');
      if (form) form.__preserveJoinForm = true;
    });
    await studentAPage.locator('[data-lg-pick-avatar="flask"]').click();
    await expect(studentAPage.locator('[data-lg-pick-avatar="flask"]')).toHaveClass(/is-selected/);
    expect(
      await studentAPage.evaluate(() => document.querySelector('#lg-join-form')?.__preserveJoinForm === true)
    ).toBe(true);
    await studentAPage.locator('[data-lg-join-submit]').click();
    await expect(studentAPage.locator('[data-lg-student-lobby]')).toBeVisible();

    // 4. Student B sees active lobby inside My Classes & clicks Join in New Tab -> joins in standalone tab
    await studentBPage.locator('[data-student-tab="live-games"]').click();
    await expect(studentBPage.locator(`a[data-lg-quick-join="${joinCode}"]`)).toBeVisible();
    const studentBPopupPromise = studentBCtx.waitForEvent('page');
    await studentBPage.locator(`a[data-lg-quick-join="${joinCode}"]`).click();
    const studentBRoomPage = await studentBPopupPromise;
    await studentBRoomPage.waitForLoadState('domcontentloaded');
    await expect(studentBRoomPage).toHaveURL(new RegExp(`live-game\\.html\\?code=${joinCode}`));
    await studentBRoomPage.locator('[data-lg-join-submit]').click();
    await expect(studentBRoomPage.locator('[data-lg-student-lobby]')).toBeVisible();

    // Teacher sees 2 students in standalone lobby
    await expect(teacherRoomPage.locator('[data-lg-player-count]').first()).toContainText('2');
    await expect(teacherRoomPage.locator('[data-lg-roster] .student-chip')).toHaveCount(2);

    // 4b. Waiting-lobby avatar switch updates badge in place without rebuilding lobby shell or other student chips
    await studentAPage.evaluate(() => {
      const lobby = document.querySelector('[data-lg-student-lobby]');
      if (lobby) lobby.__preserveStudentLobby = true;
    });
    await teacherRoomPage.evaluate(() => {
      document.querySelectorAll('[data-lg-roster] .student-chip').forEach((chip) => {
        chip.__preserveChip = true;
      });
    });

    await studentAPage.locator('[data-lg-lobby-avatar="rocket"]').click();
    await expect(studentAPage.locator('[data-lg-lobby-avatar="rocket"]')).toHaveClass(/is-selected/);
    await expect(
      studentAPage.locator('[data-lg-lobby-badge] svg[aria-label="Orbital Craft"]')
    ).toBeVisible();
    expect(
      await studentAPage.evaluate(() => document.querySelector('[data-lg-student-lobby]')?.__preserveStudentLobby === true)
    ).toBe(true);

    const aliceChip = teacherRoomPage
      .locator('[data-lg-roster] .student-chip')
      .filter({ hasText: 'Alice A.' });
    await expect(aliceChip.locator('.avatar-badge svg[aria-label="Orbital Craft"]')).toBeVisible();
    expect(
      await teacherRoomPage.evaluate(() => {
        const chips = Array.from(document.querySelectorAll('[data-lg-roster] .student-chip'));
        return chips.length === 2 && chips.every((chip) => chip.__preserveChip === true);
      })
    ).toBe(true);

    // 5. Teacher starts match
    await teacherRoomPage.locator('[data-lg-start-match]').click();
    await expect(teacherRoomPage.locator('span[data-lg-status]')).toContainText('LIVE');
    await expect(studentAPage.locator('[data-lg-student-play]')).toBeVisible();
    await expect(studentBRoomPage.locator('[data-lg-student-play]')).toBeVisible();

    // 6. Student B answers incorrectly once so Hardest Questions captures a real miss
    await answerStaticMcqInGoldQuest(studentBRoomPage, mcqPool.items, { wantCorrect: false });
    await expect(studentBRoomPage.locator('.feedback-bar.is-wrong')).toBeVisible();
    await studentBRoomPage.locator('[data-lg-next-question]').click();

    // 7. Student A answers 2 questions correctly, clicks Open Mystery Chest, picks chest 0 (handling target modal if Steal/Swap rolls)
    for (let round = 0; round < 2; round += 1) {
      await answerStaticMcqInGoldQuest(studentAPage, mcqPool.items, { wantCorrect: true });
      await expect(studentAPage.locator('.feedback-bar.is-correct')).toBeVisible();
      await studentAPage.locator('[data-lg-open-chests]').click();
      await expect(studentAPage.locator('[data-lg-chest="0"]')).toBeVisible();
      await studentAPage.locator('[data-lg-chest="0"]').click();

      await expect(
        studentAPage.locator('[data-lg-target-uid], [data-lg-next-question]').first()
      ).toBeVisible();
      const targetBtn = studentAPage.locator('[data-lg-target-uid]').first();
      if (await targetBtn.isVisible().catch(() => false)) {
        await targetBtn.click();
      }
      await expect(studentAPage.locator('[data-lg-next-question]')).toBeVisible();
      await studentAPage.locator('[data-lg-next-question]').click();
    }

    // 8. Teacher pauses and resumes match across standalone tabs
    await teacherRoomPage.locator('[data-lg-pause-toggle]').click();
    await expect(teacherRoomPage.locator('[data-lg-projector-stage]')).toHaveAttribute('data-lg-status', 'paused');
    await expect(teacherRoomPage.locator('span[data-lg-status]')).toContainText('Paused');
    await expect(studentAPage.locator('.lg-pause-mask')).toBeVisible();

    await teacherRoomPage.locator('[data-lg-pause-toggle]').click();
    await expect(teacherRoomPage.locator('[data-lg-projector-stage]')).toHaveAttribute('data-lg-status', 'live');
    await expect(studentAPage.locator('.lg-pause-mask')).toBeHidden();

    // 9. Teacher ends match & verifies Daylight Victory Podium + Hardest Questions
    await teacherRoomPage.locator('[data-lg-end-match]').click();
    await expect(teacherRoomPage.locator('[data-lg-teacher-report]')).toBeVisible();
    await expect(teacherRoomPage.locator('[data-lg-teacher-report]')).toContainText('Alice A.');
    await expect(teacherRoomPage.locator('[data-lg-hardest-item]').first()).toBeVisible();

    // 10. Student A sees Victory Podium and SRS sync completes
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

    // 11. Arcade Blitz (Student Choice) flow — Teacher configures in My Classes and launches new standalone Blitz tab
    await teacherPage.bringToFront();
    await teacherPage.locator('[data-lg-mode="arcade-blitz"]').click();
    await teacherPage.locator('[data-lg-arcade-select]').selectOption('student-choice');
    await teacherPage.locator('[data-lg-title-input]').fill('Arcade Blitz Sprint');

    const blitzPopupPromise = teacherCtx.waitForEvent('page');
    await teacherPage.locator('[data-lg-launch-lobby]').click();
    const blitzTeacherRoom = await blitzPopupPromise;
    await blitzTeacherRoom.waitForLoadState('domcontentloaded');
    await expect(blitzTeacherRoom).toHaveURL(/live-game\.html\?.*role=host/);

    const blitzCode = (await blitzTeacherRoom.locator('[data-lg-hero-code]').innerText()).trim();
    expect(blitzCode).toHaveLength(6);

    await studentAPage.locator('[data-lg-play-again]').click();
    await studentAPage.locator('[data-lg-code-input]').fill(blitzCode);
    await studentAPage.locator('[data-lg-join-submit]').click();
    await expect(studentAPage.locator('[data-lg-student-lobby]')).toBeVisible();
    await expect(studentAPage.locator('[data-lg-choose-arcade="quick-drill"]')).toBeVisible();
    await studentAPage.locator('[data-lg-choose-arcade="minesweeper"]').click();

    await blitzTeacherRoom.locator('[data-lg-start-match]').click();
    await expect(studentAPage.locator('[data-sp-arcade-shell="minesweeper"]')).toBeVisible();
    await expect(studentAPage.locator('[data-sp-arcade-shell="minesweeper"]')).toContainText('Minesweeper');

    await blitzTeacherRoom.locator('[data-lg-end-match]').click();
    await expect(blitzTeacherRoom.locator('[data-lg-teacher-report]')).toBeVisible();
  } finally {
    await teacherCtx.close();
    await studentACtx.close();
    await studentBCtx.close();
    await studentCCtx.close();
  }
});
