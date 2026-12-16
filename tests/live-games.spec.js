import { test, expect } from '@playwright/test';
import {
  LIVE_CODE_ALPHABET,
  LIVE_AVATARS,
  RARE_LIVE_AVATARS,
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
  computeLiveBlitzScore,
} from '../assets/live-game-engine.js';
import { buildLiveGameStandaloneUrl } from '../assets/live-game-art.js';
import {
  createDefaultProgression,
  createEmptyPracticeProgress,
} from '../assets/spaced-practice-engine.js';
import {
  classifyStimulusLayout,
  renderInteractiveStimulus,
} from '../assets/question-stimulus-renderer.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase, mountVirtualFirebaseContext, shaHex } from './helpers/virtual-firebase.mjs';
import { getArcadeMusicTrack } from '../assets/games/music-tracks.js';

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
  expect(RARE_LIVE_AVATARS).toHaveLength(6);
  for (const rav of RARE_LIVE_AVATARS) {
    const ravSvg = renderLiveAvatarSvg(rav.id, { size: 40 });
    expect(ravSvg).toContain('<svg');
  }

  expect(getArcadeMusicTrack('tetris')?.id).toBe('korobeiniki');
  expect(getArcadeMusicTrack('korobeiniki')?.id).toBe('korobeiniki');
  expect(getArcadeMusicTrack('student-choice')?.id).toBe('can-can-blitz');
  expect(getArcadeMusicTrack('can-can-blitz')?.id).toBe('can-can-blitz');
  expect(getArcadeMusicTrack('lobby')?.id).toBe('mountain-king');
  expect(getArcadeMusicTrack('gold-quest')?.id).toBe('drunken-sailor');
  expect(getArcadeMusicTrack('podium')?.id).toBe('ode-to-joy');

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

  // Fair unified Student Choice scoring caps arcade skill bonus at +30% of science points
  expect(computeLiveBlitzScore({ sciencePoints: 200, rawArcadeScore: 5000 })).toBe(260);
  expect(computeLiveBlitzScore({ sciencePoints: 200, rawArcadeScore: 250 })).toBe(218);
  expect(computeLiveBlitzScore({ sciencePoints: 0, rawArcadeScore: 1000 })).toBe(0);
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
    await expect(studentAPage.locator(`[data-lg-quick-join="${joinCode}"]`)).toBeVisible();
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

    // 6. Student B answers incorrectly once -> 2.5s explanation pause disables Next briefly before re-enabling
    await answerStaticMcqInGoldQuest(studentBRoomPage, mcqPool.items, { wantCorrect: false });
    await expect(studentBRoomPage.locator('.feedback-bar.is-wrong')).toBeVisible();
    const studentBNextBtn = studentBRoomPage.locator('[data-lg-next-question]');
    await expect(studentBNextBtn).toBeDisabled();
    await expect(studentBNextBtn).toBeEnabled({ timeout: 5000 });
    await studentBNextBtn.click();

    // 7. Student A answers 2 questions correctly, clicks Open Mystery Chest, picks chest 0 (handling target modal if Steal/Swap rolls)
    await studentAPage.setViewportSize({ width: 1280, height: 800 });
    for (let round = 0; round < 2; round += 1) {
      if (round === 0) {
        const fitMetrics = await studentAPage.evaluate(() => {
          const tiles = Array.from(document.querySelectorAll('.answer-tile'));
          const grid = document.querySelector('.answer-grid');
          const firstTop = tiles.reduce((m, el) => Math.min(m, el.getBoundingClientRect().top), Infinity);
          const lastBottom = tiles.reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0);
          const prompt = document.querySelector('.question-prompt');
          const promptPx = prompt ? Number.parseFloat(getComputedStyle(prompt).fontSize) : 0;
          return {
            tileCount: tiles.length,
            firstTop,
            lastBottom,
            gridHeight: grid ? grid.getBoundingClientRect().height : 0,
            innerHeight: window.innerHeight,
            promptPx,
          };
        });
        expect(fitMetrics.tileCount).toBeGreaterThan(1);
        expect(fitMetrics.lastBottom).toBeLessThanOrEqual(fitMetrics.innerHeight + 2);
        expect(fitMetrics.lastBottom).toBeGreaterThanOrEqual(fitMetrics.innerHeight - 140);
        expect(fitMetrics.gridHeight).toBeGreaterThanOrEqual(240);
        expect(fitMetrics.promptPx).toBeLessThanOrEqual(26);
      }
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
      const bannerColors = await studentAPage.evaluate(() => {
        const banner = document.querySelector('.lg-result-banner');
        if (!banner) return null;
        const st = getComputedStyle(banner);
        return { bg: st.backgroundColor, color: st.color };
      });
      expect(bannerColors).not.toBeNull();
      expect(bannerColors.bg).toBe('rgb(255, 253, 242)');
      expect(bannerColors.color).toBe('rgb(27, 31, 59)');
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

    // 9. Track podium mount counts to confirm lgPodiumRise plays once without a double-take
    for (const p of [teacherRoomPage, studentAPage]) {
      await p.evaluate(() => {
        window.__podiumRenderBatches = 0;
        const app = document.getElementById('live-game-app') || document.body;
        const obs = new MutationObserver((mutations) => {
          const addedPodium = mutations.some((m) =>
            Array.from(m.addedNodes).some(
              (n) =>
                n instanceof Element &&
                (n.matches('.podium-arena, .podium-col') || n.querySelector?.('.podium-col'))
            )
          );
          if (addedPodium) window.__podiumRenderBatches += 1;
        });
        obs.observe(app, { childList: true, subtree: true });
      });
    }

    // Teacher ends match & verifies Daylight Victory Podium + Hardest Questions
    await teacherRoomPage.locator('[data-lg-end-match]').click();
    await expect(teacherRoomPage.locator('[data-lg-teacher-report]')).toBeVisible();
    await expect(teacherRoomPage.locator('[data-lg-teacher-report]')).toContainText('Alice A.');
    await expect(teacherRoomPage.locator('[data-lg-hardest-item]').first()).toBeVisible();

    // 10. Student A sees Victory Podium and SRS sync completes without re-mounting .podium-col
    await expect(studentAPage.locator('[data-lg-student-ended]')).toBeVisible();
    await expect(studentAPage.locator('[data-lg-student-ended]')).toContainText(/Spaced Practice|SRS/i);
    await expect(studentAPage.locator('[data-lg-srs-status]')).toHaveText('Synced');

    await expect
      .poll(() => {
        const docs = Array.from(harness.getState().subDocs.entries())
          .filter(([path]) => path.includes('/practiceProgress/'))
          .map(([, val]) => val);
        return docs.some((doc) => Object.keys(doc.cards || {}).length > 0);
      })
      .toBe(true);

    expect(await studentAPage.evaluate(() => window.__podiumRenderBatches)).toBe(1);
    expect(await teacherRoomPage.evaluate(() => window.__podiumRenderBatches)).toBe(1);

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
    await expect(studentAPage.locator('[data-lg-choice-scoring-note]')).toContainText(
      'Science points + up to 30% arcade skill bonus'
    );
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

test('Question card layout & overflow regression: wide vs compact stimuli, zero left-edge clipping, in-card Submit, and Blitz modal contrast', async ({
  page,
  baseURL,
}) => {
  // 1. Unit-level stimulus width classification
  const carbon14Table = {
    kind: 'data_table',
    title: 'Carbon-14 Neutron-to-Proton Balance',
    headers: ['Isotope', 'Mass number (A)', 'Protons (Z)', 'Neutrons (N = A – Z)', 'N:Z compared to 1'],
    rows: [['Carbon-14', '14', '6', '?', '?']],
    numericCols: [1, 2, 3],
  };
  const compactTable = {
    kind: 'data_table',
    title: 'Sample Element',
    headers: ['Element', 'Symbol'],
    rows: [
      ['Carbon', 'C'],
      ['Oxygen', 'O'],
    ],
  };
  const periodicStim = {
    kind: 'periodic_snippet',
    title: 'Main-Group Periodic Table Excerpt',
    highlightSymbols: ['Li', 'Na', 'K'],
  };
  const wideEq = {
    kind: 'nuclide_equation',
    title: 'Alpha Decay',
    reactants: [{ a: 238, z: 92, sym: 'U' }],
    products: [
      { a: 234, z: 90, sym: 'Th' },
      { a: 4, z: 2, sym: 'He' },
    ],
  };
  const compactEq = {
    kind: 'nuclide_equation',
    title: 'Gamma Relaxation',
    reactants: [{ a: 99, z: 43, sym: 'Tc' }],
    products: [{ a: 99, z: 43, sym: 'Tc' }],
  };
  const decayGraph = {
    kind: 'svg_graph',
    graphType: 'decay_curve',
    title: 'Radioactive Decay Curve',
    initialValue: 160,
    unit: 'g',
    halfLife: 4,
    timeUnit: 'h',
  };
  const singleShell = {
    kind: 'svg_graph',
    graphType: 'shell_diagram',
    title: 'Sodium Atom',
    atoms: [{ symbol: 'Na', label: 'Sodium', shells: [2, 8, 1] }],
  };
  const particleBox = {
    kind: 'particle_box',
    title: 'Pure Compound Sample',
    species: [
      { id: 'c', label: 'Carbon', color: 'slate', symbol: 'C' },
      { id: 'o', label: 'Oxygen', color: 'red', symbol: 'O' },
    ],
    particles: [
      {
        x: 110,
        y: 88,
        atoms: [
          { species: 'o', dx: -22, dy: 0 },
          { species: 'c', dx: 0, dy: 0 },
          { species: 'o', dx: 22, dy: 0 },
        ],
        bonds: [
          [0, 1],
          [1, 2],
        ],
      },
    ],
  };

  expect(classifyStimulusLayout(carbon14Table, { hasInlineInputs: true })).toBe('wide');
  expect(classifyStimulusLayout(carbon14Table, { hasInlineInputs: false })).toBe('wide');
  expect(classifyStimulusLayout(compactTable, { hasInlineInputs: false })).toBe('compact');
  expect(classifyStimulusLayout(compactTable, { hasInlineInputs: true })).toBe('wide');
  expect(classifyStimulusLayout(periodicStim)).toBe('wide');
  expect(classifyStimulusLayout(wideEq)).toBe('wide');
  expect(classifyStimulusLayout(compactEq)).toBe('compact');
  expect(classifyStimulusLayout(decayGraph)).toBe('wide');
  expect(classifyStimulusLayout(singleShell)).toBe('compact');
  expect(classifyStimulusLayout(particleBox)).toBe('compact');

  // 2. Real browser DOM + CSS cascade audit on live-game.html
  const cases = [
    {
      name: 'interactive-5col-table',
      expectedLayout: 'wide',
      inCardSubmit: true,
      prompt:
        'Use the nuclide data in the table above to calculate the neutron count for Carbon-14 and state whether its N:Z ratio is equal to 1 or greater than 1.',
      rendered: renderInteractiveStimulus(carbon14Table, {
        enabled: true,
        mode: 'multi_blank',
        fields: [
          { key: 'n', label: 'Neutrons', placeholder: 'Whole number' },
          { key: 'ratio', label: 'N:Z compared to 1', placeholder: 'equal to 1 or greater than 1' },
        ],
        values: {},
      }),
    },
    {
      name: 'compact-2col-table',
      expectedLayout: 'compact',
      inCardSubmit: false,
      prompt: 'Which symbol represents Carbon in the reference table?',
      rendered: renderInteractiveStimulus(compactTable),
    },
    {
      name: 'periodic-snippet',
      expectedLayout: 'wide',
      inCardSubmit: false,
      prompt: 'Explain why Li, Na, and K sit in Group 1 of the Periodic Table excerpt.',
      rendered: renderInteractiveStimulus(periodicStim),
    },
    {
      name: 'nuclide-equation',
      expectedLayout: 'wide',
      inCardSubmit: false,
      prompt: 'Identify the daughter nuclide produced by this alpha decay equation.',
      rendered: renderInteractiveStimulus(wideEq),
    },
    {
      name: 'decay-curve-graph',
      expectedLayout: 'wide',
      inCardSubmit: false,
      prompt: 'Use the decay curve to determine the mass remaining after two half-lives.',
      rendered: renderInteractiveStimulus(decayGraph),
    },
    {
      name: 'particle-box',
      expectedLayout: 'compact',
      inCardSubmit: false,
      prompt: 'Classify the substance represented by the particle diagram.',
      rendered: renderInteractiveStimulus(particleBox),
    },
  ];

  // Block external Firebase auth redirects so we can mount static live-game.html CSS cleanly
  await page.route('https://www.gstatic.com/**', (route) => route.abort());
  await page.goto(`${baseURL}/live-game.html`, { waitUntil: 'domcontentloaded' });

  for (const vp of [
    { width: 1280, height: 800, isDesktop: true },
    { width: 900, height: 720, isDesktop: false },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    for (const tc of cases) {
      expect(tc.rendered.layoutMode).toBe(tc.expectedLayout);

      const metrics = await page.evaluate((payload) => {
        const root = document.getElementById('live-game-app');
        const isWide = payload.layoutMode === 'wide';
        root.innerHTML = `
          <div class="lg-d-shell">
            <div class="question-arena">
              <div class="question-card ${isWide ? 'is-wide-stimulus' : 'is-compact-stimulus'}" data-stimulus-layout="${payload.layoutMode}">
                <div class="question-copy">
                  <div class="question-kicker">
                    <span class="lg-d-pill pill-indigo">Tier 2</span>
                    <span class="lg-d-pill pill-cream">Test Skill</span>
                  </div>
                  <h2 class="question-prompt">${payload.prompt}</h2>
                </div>
                <div class="diagram-stage ${isWide ? 'is-wide-stage' : ''}">${payload.html}</div>
                ${
                  payload.inCardSubmit
                    ? `<div class="question-card-actions" data-lg-in-card-actions>
                        <button type="button" class="lg-d-btn btn-emerald btn-sheen" id="sp-check-btn">Submit Answer</button>
                      </div>`
                    : ''
                }
              </div>
            </div>
          </div>
        `;

        const arena = root.querySelector('.question-arena');
        const card = root.querySelector('.question-card');
        const copy = root.querySelector('.question-copy');
        const stage = root.querySelector('.diagram-stage');
        const arenaRect = arena.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        const copyRect = copy.getBoundingClientRect();
        const stageRect = stage.getBoundingClientRect();

        const checkEls = Array.from(
          stage.querySelectorAll('.qb-stim-title, th, td, .qb-table-input, .qb-stim-svg, .qb-pt-cell')
        );
        const minChildLeft = checkEls.reduce(
          (min, el) => Math.min(min, el.getBoundingClientRect().left),
          Infinity
        );
        const tableScroll = stage.querySelector('.qb-stim-table-scroll');
        const inputs = Array.from(stage.querySelectorAll('.qb-table-input'));
        const minInputWidth = inputs.reduce(
          (min, el) => Math.min(min, el.getBoundingClientRect().width),
          Infinity
        );

        return {
          docOverflowPx: document.documentElement.scrollWidth - window.innerWidth,
          cardOverflowPx: cardRect.right - arenaRect.right,
          stageOverflowPx: stageRect.right - cardRect.right,
          leftClipPx: Number.isFinite(minChildLeft) ? stageRect.left - minChildLeft : 0,
          stackedVertically: stageRect.top >= copyRect.bottom - 2,
          sideBySide: stageRect.left > copyRect.left + 80,
          tableScrollDeltaPx: tableScroll ? tableScroll.scrollWidth - tableScroll.clientWidth : 0,
          minInputWidth: Number.isFinite(minInputWidth) ? minInputWidth : null,
          hasLowerPanel: Boolean(root.querySelector('.lg-structured-panel')),
          hasInCardSubmit: Boolean(card.querySelector('#sp-check-btn')),
        };
      }, {
        layoutMode: tc.rendered.layoutMode,
        html: tc.rendered.html,
        prompt: tc.prompt,
        inCardSubmit: tc.inCardSubmit,
      });

      expect(metrics.docOverflowPx, `${tc.name} @${vp.width}px doc overflow`).toBeLessThanOrEqual(1);
      expect(metrics.cardOverflowPx, `${tc.name} @${vp.width}px card overflow`).toBeLessThanOrEqual(1);
      expect(metrics.stageOverflowPx, `${tc.name} @${vp.width}px stage overflow`).toBeLessThanOrEqual(1);
      expect(metrics.leftClipPx, `${tc.name} @${vp.width}px left-edge clip`).toBeLessThanOrEqual(1);

      if (vp.isDesktop) {
        if (tc.expectedLayout === 'wide') {
          expect(metrics.stackedVertically, `${tc.name} desktop stacked`).toBe(true);
        } else {
          expect(metrics.sideBySide, `${tc.name} desktop side-by-side`).toBe(true);
        }
      } else {
        expect(metrics.stackedVertically, `${tc.name} narrow stacked`).toBe(true);
      }

      if (tc.name === 'interactive-5col-table') {
        expect(metrics.hasLowerPanel).toBe(false);
        expect(metrics.hasInCardSubmit).toBe(true);
        if (vp.isDesktop) {
          expect(metrics.tableScrollDeltaPx).toBeLessThanOrEqual(2);
          expect(metrics.minInputWidth).toBeGreaterThanOrEqual(115);
        }
      }
    }
  }

  // 3. Arcade Blitz .sp-terminal-dialog contrast & button styling check
  await page.setViewportSize({ width: 1280, height: 800 });
  const blitzModalAudit = await page.evaluate(() => {
    const root = document.getElementById('live-game-app');
    root.innerHTML = `
      <div class="lg-d-shell">
        <div class="sp-arcade-shell sp-arcade-focus-shell">
          <div class="sp-terminal-backdrop">
            <div class="sp-terminal-dialog">
              <div class="pilot-header-row">
                <div><p class="pilot-muted">Free Play active (schedule unchanged).</p></div>
                <button type="button" class="pilot-btn pilot-btn-sm">End run</button>
              </div>
              <article class="ft-question-card">
                <p class="ft-question-prompt">What are the proton, neutron, and electron counts for Li+?</p>
                <div class="ft-mcq-options">
                  <label class="ft-mcq-option"><input type="radio" /><span>p = 3, n = 4, e = 2</span></label>
                </div>
                <div class="pilot-btn-row">
                  <button type="button" class="pilot-btn pilot-btn-primary">Check answer</button>
                </div>
              </article>
            </div>
          </div>
        </div>
      </div>
    `;
    const parseRgb = (str) => (str.match(/\d+/g) || []).slice(0, 3).map(Number);
    const optColor = parseRgb(getComputedStyle(root.querySelector('.ft-mcq-option span')).color);
    const mutedColor = parseRgb(getComputedStyle(root.querySelector('.pilot-muted')).color);
    const btnStyle = getComputedStyle(root.querySelector('.pilot-btn-primary'));
    return {
      optMaxChannel: Math.max(...optColor),
      mutedMaxChannel: Math.max(...mutedColor),
      btnBg: btnStyle.backgroundColor,
      btnBorderWidth: Number.parseFloat(btnStyle.borderTopWidth),
    };
  });

  // Dark ink text on white surface (channels well below light-slate #e2e8f0 = 226)
  expect(blitzModalAudit.optMaxChannel).toBeLessThan(120);
  expect(blitzModalAudit.mutedMaxChannel).toBeLessThan(140);
  expect(blitzModalAudit.btnBg).not.toBe('rgba(0, 0, 0, 0)');
  expect(blitzModalAudit.btnBorderWidth).toBeGreaterThanOrEqual(2);
});

test('Arcade Blitz viewport fit: all 8 arcade games fit 100% inside 1280x680 laptop viewport at 100% zoom without clipping or scroll', async ({
  page,
}) => {
  const sourceBase = 'http://127.0.0.1:4174';
  await page.setViewportSize({ width: 1280, height: 680 });
  await page.route('https://www.gstatic.com/**', (route) => route.abort());
  await page.route('**/assets/live-game-app.js', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.goto(`${sourceBase}/live-game.html`, { waitUntil: 'domcontentloaded' });

  const gameSpecs = [
    { id: 'minesweeper', selector: '[data-ms-grid]' },
    { id: 'tetris', selector: '[data-tt-canvas]' },
    { id: 'icy-tower', selector: '[data-it-canvas]' },
    { id: 'space-invaders', selector: '[data-si-canvas]' },
    { id: 'pacman', selector: '[data-pm-canvas]' },
    { id: 'pong', selector: '[data-pg-canvas]' },
    { id: 'soccer', selector: '[data-sc-canvas]' },
    { id: 'basketball', selector: '[data-bk-canvas]' },
  ];

  for (const spec of gameSpecs) {
    const metrics = await page.evaluate(async ({ gameId, selector }) => {
      const { loadArcadeGamePlugin } = await import('/assets/games/registry.js');
      const { createArcadeHost } = await import('/assets/srs-arcade-host.js');

      const root = document.getElementById('live-game-app');
      root.innerHTML = `
        <div class="lg-d-shell" data-lg-student-play="arcade-blitz">
          <header class="student-hud">
            <div class="hud-group">
              <div class="avatar-badge sm"></div>
              <span class="hud-player-name">JH</span>
              <span class="lg-d-pill pill-cream tabular">Rank <strong>#1</strong></span>
            </div>
            <div class="hud-group">
              <button type="button" class="lg-d-btn btn-cream btn-sm">SFX</button>
              <span class="lg-d-pill pill-cobalt tabular">2:58</span>
              <button type="button" class="lg-d-btn btn-coral btn-sm">Leave</button>
            </div>
          </header>
          <div id="lg-arcade-host-mount"></div>
        </div>
      `;

      const mountEl = document.getElementById('lg-arcade-host-mount');
      const plugin = await loadArcadeGamePlugin(gameId);
      const dummyFeeder = {
        getQueueStatus: () => ({ dueCount: 0, mode: 'free_play' }),
        hasNext: () => false,
        nextTurn: () => null,
      };
      const host = createArcadeHost({
        mountEl,
        gamePlugin: plugin,
        bank: { items: [], skills: [] },
        studentUid: 'student-test',
        cls: { id: 'cls-1', displayName: 'JH' },
        getProgress: () => null,
        setProgress: () => {},
        getNowMs: () => Date.now(),
        io: {},
        liveMode: {
          customFeeder: dummyFeeder,
          disableSrsWrites: true,
          exitLabel: 'Leave Match',
          statusTextGetter: () => 'Live Code TEST01 · Leaderboard Active',
        },
      });

      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const boardEl = mountEl.querySelector(selector);
      const stageEl = mountEl.querySelector('.sp-arcade-stage');
      const boardRect = boardEl ? boardEl.getBoundingClientRect() : null;
      const stageRect = stageEl ? stageEl.getBoundingClientRect() : null;
      const droughtEl = mountEl.querySelector('[data-tt-drought-box]');
      const droughtRect = droughtEl ? droughtEl.getBoundingClientRect() : null;

      const out = {
        viewportH: window.innerHeight,
        viewportW: window.innerWidth,
        docScrollH: document.documentElement.scrollHeight,
        docScrollW: document.documentElement.scrollWidth,
        stageScrollOverflowY: stageEl ? stageEl.scrollHeight - stageEl.clientHeight : 0,
        boardHeight: boardRect ? boardRect.height : 0,
        boardBottom: boardRect ? boardRect.bottom : Infinity,
        boardRight: boardRect ? boardRect.right : Infinity,
        stageBottom: stageRect ? stageRect.bottom : 0,
        droughtBottom: droughtRect ? droughtRect.bottom : null,
        liveAudioControlCount: mountEl.querySelectorAll(
          '[data-sp-arcade-music], [data-sp-arcade-sfx], [data-ms-mute], [data-tt-mute], [data-tt-music], [data-it-mute], [data-si-mute], [data-pm-mute], [data-pg-mute], [data-sc-mute], [data-bk-mute]'
        ).length,
      };

      host.destroy();
      return out;
    }, { gameId: spec.id, selector: spec.selector });

    expect(metrics.liveAudioControlCount, `${spec.id} silent in Live Mode (no audio toggles)`).toBe(0);
    expect(metrics.boardHeight, `${spec.id} visible height`).toBeGreaterThanOrEqual(200);
    expect(metrics.boardBottom, `${spec.id} canvas bottom fits viewport`).toBeLessThanOrEqual(metrics.viewportH + 1);
    expect(metrics.boardBottom, `${spec.id} canvas bottom fits stage`).toBeLessThanOrEqual(metrics.stageBottom + 1);
    expect(metrics.boardRight, `${spec.id} canvas right fits viewport`).toBeLessThanOrEqual(metrics.viewportW + 1);
    expect(metrics.docScrollH, `${spec.id} zero vertical page scroll`).toBeLessThanOrEqual(metrics.viewportH + 2);
    expect(metrics.docScrollW, `${spec.id} zero horizontal page scroll`).toBeLessThanOrEqual(metrics.viewportW + 2);
    expect(metrics.stageScrollOverflowY, `${spec.id} zero internal stage scroll`).toBeLessThanOrEqual(2);
    if (spec.id === 'tetris') {
      expect(metrics.droughtBottom, 'tetris Row Drought fits viewport').toBeLessThanOrEqual(metrics.viewportH + 1);
    }
  }
});

test('Arcade question popup zero-scroll layout: all question archetypes fit inside 1280x680 without vertical scroll in Live Arcade Blitz and solo Spaced Practice', async ({
  page,
}) => {
  const sourceBase = 'http://127.0.0.1:4174';
  await page.route('https://www.gstatic.com/**', (route) => route.abort());
  await page.route('**/assets/live-game-app.js', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.route('**/assets/my-classes.js', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );

  const testCases = [
    {
      name: 'fusion-table-long-mcq',
      expectedLayout: 'split',
      expectTwoColMcq: false,
      queueReason: 'free_play',
      rewardHint: 'Random Free Play · Schedule unchanged',
      title: 'Level 2 Gate (Lock 1 of 2) — Icy Tower',
      subtitle: 'Break lock 1 of 2 to enter Level 3. Free Play active (schedule unchanged).',
      turn: {
        renderedKind: 'mcq',
        renderedPrompt:
          'Refer to the atomic masses measured before and after deuterium–tritium fusion in the table below. Total nucleon count (A = 5) stays equal, yet products have 0.0188 u less mass. What happened to that missing mass?',
        renderedOptions: [
          'The missing nuclear mass escaped as outer valence electrons moving into nearby chemical bonds',
          'It was converted into a huge release of energy according to Einstein’s equation E = mc²',
          'One neutron vanished completely from the universe without releasing any radiation or heat',
          'The protons shrank in diameter because the helium nucleus sits at a lower temperature',
        ],
        stimulus: {
          kind: 'data_table',
          headers: ['Reaction side', 'Nuclei present', 'Total mass (u)'],
          rows: [
            ['Before reaction (Reactants)', '²₁H (2.0141 u) + ³₁H (3.0160 u) — 5 nucleons', '5.0301 u'],
            ['After reaction (Products)', '⁴₂He (4.0026 u) + ¹₀n (1.0087 u) — 5 nucleons', '5.0113 u'],
            ['Mass difference (Δm)', 'Total nucleons conserved (5 = 5)', '0.0188 u missing (mass defect)'],
          ],
          caption: 'Nuclear mass balance for deuterium–tritium fusion (u = atomic mass units)',
        },
      },
    },
    {
      name: 'compact-ion-short-mcq',
      expectedLayout: 'split',
      expectTwoColMcq: true,
      queueReason: 'due',
      rewardHint: 'Reward: up to +150 pts',
      title: 'Earn Flag — Minesweeper',
      subtitle: 'Answer correctly to place a safe flag.',
      turn: {
        renderedKind: 'mcq',
        renderedPrompt: 'Use the table to identify the proton, neutron, and electron counts for a lithium ion (⁷₃Li⁺).',
        renderedOptions: [
          'p = 3, n = 4, e = 2',
          'p = 3, n = 4, e = 3',
          'p = 3, n = 7, e = 2',
          'p = 4, n = 3, e = 2',
        ],
        stimulus: {
          kind: 'data_table',
          title: 'Lithium Ion Data',
          headers: ['Species', 'Z', 'A', 'Charge'],
          rows: [['Li⁺', '3', '7', '+1']],
        },
      },
    },
    {
      name: 'interactive-5col-cloze-table',
      expectedLayout: 'full-table',
      expectTwoColMcq: false,
      queueReason: 'free_play',
      rewardHint: 'Random Free Play · Schedule unchanged',
      title: 'Super Shot Boost — Neon Soccer',
      subtitle: 'Complete the table to power up your shot. Free Play active (schedule unchanged).',
      turn: {
        renderedKind: 'multi_blank',
        renderedPrompt:
          'Use the nuclide data in the table to calculate the neutron count for Carbon-14 and state whether its N:Z ratio is equal to 1 or greater than 1.',
        fields: [
          { key: 'neutrons', label: 'Neutrons', placeholder: 'Whole number' },
          { key: 'nz_state', label: 'N:Z comparison', placeholder: 'equal to 1 or greater than 1' },
        ],
        stimulus: {
          kind: 'data_table',
          title: 'Carbon-14 Neutron-to-Proton Balance',
          headers: ['Isotope', 'Mass number (A)', 'Protons (Z)', 'Neutrons (N = A − Z)', 'N:Z compared to 1'],
          rows: [['Carbon-14', '14', '6', '?', '?']],
        },
      },
    },
    {
      name: 'periodic-snippet-mcq',
      expectedLayout: 'split',
      expectTwoColMcq: true,
      queueReason: 'due',
      rewardHint: '',
      title: 'Power Pellet Charge — Pac-Man',
      subtitle: 'Answer correctly to energise the maze.',
      turn: {
        renderedKind: 'mcq',
        renderedPrompt: 'Which highlighted element in this Periodic Table snippet is a noble gas with a full outer shell?',
        renderedOptions: ['Fluorine (F)', 'Neon (Ne)', 'Sodium (Na)', 'Oxygen (O)'],
        stimulus: {
          kind: 'periodic_snippet',
          title: 'Periods 2–3 Extract',
          highlightSymbols: ['O', 'F', 'Ne', 'Na'],
        },
      },
    },
    {
      name: 'svg-graph-mcq',
      expectedLayout: 'split',
      expectTwoColMcq: true,
      queueReason: 'due',
      rewardHint: '',
      title: 'Threat Check — Space Invaders',
      subtitle: 'Lock on to clear the incoming wave.',
      turn: {
        renderedKind: 'mcq',
        renderedPrompt: 'Use the radioactive decay curve to determine the mass remaining after two half-lives.',
        renderedOptions: ['40 g', '20 g', '10 g', '5 g'],
        stimulus: {
          kind: 'svg_graph',
          graphType: 'decay_curve',
          title: 'Radioactive Decay Curve',
          initialValue: 80,
          unit: 'g',
          halfLife: 4,
          timeUnit: 'h',
          caption: 'Half-life = 4 hours',
        },
      },
    },
    {
      name: 'text-only-mcq',
      expectedLayout: 'compact',
      expectTwoColMcq: true,
      queueReason: 'free_play',
      rewardHint: 'Random Free Play · Schedule unchanged',
      title: 'FIRE MODE — Neon Hoops',
      subtitle: 'Sink a streak question to ignite the rim. Free Play active (schedule unchanged).',
      turn: {
        renderedKind: 'mcq',
        renderedPrompt: 'Which subatomic particle determines the identity (atomic number) of an element?',
        renderedOptions: [
          'Protons in the nucleus',
          'Neutrons in the nucleus',
          'Valence electrons in the outer shell',
          'Total nucleons (protons + neutrons)',
        ],
        stimulus: null,
      },
    },
  ];

  for (const surface of [
    { name: 'live-game', url: `${sourceBase}/live-game.html`, mountSelector: '#live-game-app' },
    { name: 'my-classes', url: `${sourceBase}/my-classes.html`, mountSelector: '#my-classes-app' },
  ]) {
    await page.setViewportSize({ width: 1280, height: 680 });
    await page.goto(surface.url, { waitUntil: 'domcontentloaded' });

    for (const tc of testCases) {
      const metrics = await page.evaluate(async ({ tc }) => {
        const { createQuestionTerminalModal } = await import('/assets/srs-question-terminal.js');
        let overlay = document.getElementById('test-terminal-overlay');
        if (!overlay) {
          overlay = document.createElement('div');
          overlay.id = 'test-terminal-overlay';
          overlay.className = 'sp-terminal-host';
          document.body.appendChild(overlay);
        }

        const modal = createQuestionTerminalModal({
          overlayEl: overlay,
          bank: { microSkills: [{ skillId: 'sk-test', label: 'Test Skill' }] },
          showPeriodicTable: true,
          onOpenPeriodicTable: () => {},
          onEndRun: () => {},
        });

        modal.ask({
          entry: {
            item: { itemId: `item-${tc.name}`, skillId: 'sk-test', reviewStatus: 'approved' },
            queueReason: tc.queueReason,
            turn: tc.turn,
          },
          title: tc.title,
          subtitle: tc.subtitle,
          rewardHint: tc.rewardHint,
          onSubmitResponse: async () => ({ isCorrect: true, feedback: { isCorrect: true } }),
        });

        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

        const dialog = overlay.querySelector('.sp-terminal-dialog');
        const checkBtn = overlay.querySelector('#sp-check-btn');
        const stimPane = overlay.querySelector('.sp-terminal-stim-pane');
        const qaPane = overlay.querySelector('.sp-terminal-qa-pane');
        const mcqGrid = overlay.querySelector('.ft-mcq-options');
        const mcqOpts = Array.from(overlay.querySelectorAll('.ft-mcq-option'));
        const headBadges = Array.from(overlay.querySelectorAll('.sp-terminal-head .pilot-badge')).map((el) =>
          el.textContent.trim()
        );
        const subEl = overlay.querySelector('.sp-terminal-sub');
        const tableScroll = overlay.querySelector('.qb-stim-table-scroll');

        const dialogRect = dialog.getBoundingClientRect();
        const btnRect = checkBtn.getBoundingClientRect();
        const stimRect = stimPane ? stimPane.getBoundingClientRect() : null;
        const qaRect = qaPane ? qaPane.getBoundingClientRect() : null;
        const opt0 = mcqOpts[0] ? mcqOpts[0].getBoundingClientRect() : null;
        const opt1 = mcqOpts[1] ? mcqOpts[1].getBoundingClientRect() : null;

        const out = {
          layoutAttr: dialog.dataset.terminalLayout,
          scrollOverflowY: dialog.scrollHeight - dialog.clientHeight,
          dialogBottom: dialogRect.bottom,
          dialogWidth: dialogRect.width,
          btnBottom: btnRect.bottom,
          btnInsideDialog: btnRect.bottom <= dialogRect.bottom + 1,
          sideBySide: Boolean(stimRect && qaRect && qaRect.left > stimRect.left + 200),
          hasTwoColClass: Boolean(mcqGrid && mcqGrid.classList.contains('is-mcq-grid-2col')),
          optionsSideBySide: Boolean(opt0 && opt1 && Math.abs(opt0.top - opt1.top) <= 4 && opt1.left > opt0.right - 2),
          headBadges,
          subtitleText: subEl ? subEl.textContent.trim() : '',
          tableScrollDeltaPx: tableScroll ? tableScroll.scrollWidth - tableScroll.clientWidth : 0,
        };

        modal.destroy();
        return out;
      }, { tc });

      expect(metrics.layoutAttr, `${surface.name}/${tc.name} layout mode`).toBe(tc.expectedLayout);
      expect(metrics.scrollOverflowY, `${surface.name}/${tc.name} zero vertical scroll`).toBeLessThanOrEqual(2);
      expect(metrics.dialogBottom, `${surface.name}/${tc.name} dialog fits 680px viewport`).toBeLessThanOrEqual(680);
      expect(metrics.btnInsideDialog, `${surface.name}/${tc.name} Check answer visible without scroll`).toBe(true);
      expect(metrics.btnBottom, `${surface.name}/${tc.name} Check answer above fold`).toBeLessThanOrEqual(680);

      if (tc.expectedLayout === 'split') {
        expect(metrics.sideBySide, `${surface.name}/${tc.name} split side-by-side`).toBe(true);
      }
      if (tc.expectedLayout === 'full-table') {
        expect(metrics.tableScrollDeltaPx, `${surface.name}/${tc.name} full-width table no x-scroll`).toBeLessThanOrEqual(2);
      }
      expect(metrics.hasTwoColClass, `${surface.name}/${tc.name} 2x2 class`).toBe(tc.expectTwoColMcq);
      if (tc.expectTwoColMcq) {
        expect(metrics.optionsSideBySide, `${surface.name}/${tc.name} 2x2 options side-by-side`).toBe(true);
      }
      if (tc.queueReason === 'free_play') {
        expect(metrics.headBadges.length, `${surface.name}/${tc.name} no duplicate Free Play badge`).toBe(1);
        expect(metrics.subtitleText.toLowerCase()).not.toContain('schedule unchanged');
      }
    }

    // Verify responsive single-column collapse on narrow tablet viewport (760px)
    await page.setViewportSize({ width: 760, height: 720 });
    const narrowMetrics = await page.evaluate(async (tc) => {
      const { createQuestionTerminalModal } = await import('/assets/srs-question-terminal.js');
      const overlay = document.getElementById('test-terminal-overlay');
      const modal = createQuestionTerminalModal({
        overlayEl: overlay,
        bank: { microSkills: [] },
        onEndRun: () => {},
      });
      modal.ask({
        entry: { item: { itemId: 'narrow-1', skillId: 'sk-1' }, queueReason: 'due', turn: tc.turn },
        title: tc.title,
        subtitle: tc.subtitle,
        onSubmitResponse: async () => ({ isCorrect: true, feedback: { isCorrect: true } }),
      });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const stimRect = overlay.querySelector('.sp-terminal-stim-pane').getBoundingClientRect();
      const qaRect = overlay.querySelector('.sp-terminal-qa-pane').getBoundingClientRect();
      const docOverflowX = document.documentElement.scrollWidth - window.innerWidth;
      modal.destroy();
      return { stacked: qaRect.top >= stimRect.bottom - 2, docOverflowX };
    }, testCases[0]);
    expect(narrowMetrics.stacked, `${surface.name} narrow viewport stacks split panes`).toBe(true);
    expect(narrowMetrics.docOverflowX, `${surface.name} narrow viewport no x overflow`).toBeLessThanOrEqual(1);
  }
});

test('syncLiveSessionToSrs caps SRS transitions to at most 1 per unique item per live match @core', async ({
  page,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4174'), 'Imports unbundled ESM service module on raw dev server');
  const harness = createVirtualFirebaseHarness({ initialNowMs: Date.UTC(2026, 5, 10, 9, 0, 0) });
  harness.applyOps(
    { uid: 'owner-uid', email: 'jackhughes.h@gmail.com', emailVerified: true },
    [
      {
        type: 'set',
        path: 'classes/cls-cap',
        data: {
          classId: 'cls-cap',
          name: '8 Sci Cap',
          teacherUid: 'owner-uid',
          unitId: 'elements-and-compounds',
        },
      },
      {
        type: 'update',
        path: 'classMemberships/cls-cap__stu-cap',
        data: {
          classId: 'cls-cap',
          studentUid: 'stu-cap',
          role: 'student',
          status: 'active',
          displayName: 'Sam Cap',
        },
      },
    ]
  );

  const studentUser = {
    uid: 'stu-cap',
    email: 'cap@pilot.test',
    emailVerified: true,
    displayName: 'Sam Cap',
    providerData: [],
  };
  await mountVirtualFirebase(page, harness, studentUser);
  await page.goto('/live-game.html');

  const syncResult = await page.evaluate(async () => {
    const { syncLiveSessionToSrs } = await import('/assets/live-game-service.js');
    const { createSharedPracticeBank } = await import('/assets/spaced-practice-engine.js');
    const bank = createSharedPracticeBank();
    const targetItem = bank.items.find((it) => it.kind !== 'written_synthesis');
    const itemsById = new Map([[targetItem.itemId, targetItem]]);
    const res = await syncLiveSessionToSrs({
      classId: 'cls-cap',
      gameId: '',
      studentUid: 'stu-cap',
      displayName: 'Sam Cap',
      gameTitle: 'Live Cap Check',
      itemOutcomes: {
        [targetItem.itemId]: { attempts: 5, correct: 5, lastCorrect: true },
      },
      itemsById,
      score: 1200,
      bestStreak: 5,
      nowMs: Date.UTC(2026, 5, 10, 9, 5, 0),
    });
    return { res, itemId: targetItem.itemId };
  });

  expect(syncResult.res.synced).toBe(true);
  expect(syncResult.res.itemsUpdated).toBe(1);
  const progressDoc = harness.getState().subDocs.get('classes/cls-cap/practiceProgress/stu-cap');
  expect(progressDoc).toBeTruthy();
  expect(progressDoc.cards[syncResult.itemId].totalAttempts).toBe(1);
  expect(progressDoc.cards[syncResult.itemId].reps).toBe(1);
  expect(progressDoc.scienceStats.totalAnswered).toBe(1);
});

test('Live Games E2E: Study-earned rare avatar Identity Bridge auto-equips equipped rare avatar in lobby', async ({
  browser,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const harness = createVirtualFirebaseHarness({ initialNowMs: Date.UTC(2026, 5, 10, 9, 0, 0) });
  const ownerUser = {
    uid: 'owner-uid',
    email: 'jackhughes.h@gmail.com',
    emailVerified: true,
    displayName: 'Ms Patel',
    providerData: [],
  };
  const studentEmail = 'riley-bridge@pilot.test';
  const studentUid = `uid-${shaHex(studentEmail).slice(0, 12)}`;
  const studentUser = {
    uid: studentUid,
    email: studentEmail,
    emailVerified: true,
    displayName: 'Riley R.',
    providerData: [],
  };

  const progDoc = createEmptyPracticeProgress({
    classId: 'cls-bridge',
    studentUid,
    displayName: 'Riley R.',
  });
  progDoc.progression = {
    ...createDefaultProgression(),
    labCredits: 60,
    lifetimeCredits: 180,
    equippedAvatarId: 'radioactive',
    unlockedIds: ['avatar:radioactive'],
  };

  harness.applyOps(ownerUser, [
    {
      type: 'set',
      path: 'classes/cls-bridge',
      data: {
        classId: 'cls-bridge',
        name: '8A Identity Bridge',
        teacherUid: 'owner-uid',
        unitId: 'elements-and-compounds',
      },
    },
    {
      type: 'update',
      path: 'classMemberships/cls-bridge__' + studentUid,
      data: {
        classId: 'cls-bridge',
        studentUid,
        role: 'student',
        status: 'active',
        displayName: 'Riley R.',
      },
    },
  ]);
  harness.applyOps(studentUser, [
    {
      type: 'set',
      path: `classes/cls-bridge/practiceProgress/${studentUid}`,
      data: progDoc,
    },
  ]);

  const teacherCtx = await browser.newContext({ baseURL });
  const studentCtx = await browser.newContext({ baseURL });
  await Promise.all([
    mountVirtualFirebaseContext(teacherCtx, harness, ownerUser),
    mountVirtualFirebaseContext(studentCtx, harness, studentUser),
  ]);
  const teacherPage = await teacherCtx.newPage();
  const studentPage = await studentCtx.newPage();

  try {
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('[data-teacher-tab="live-games"]').click();
    await expect(teacherPage.locator('[data-lg-launch-lobby]')).toBeVisible();

    const popupPromise = teacherCtx.waitForEvent('page');
    await teacherPage.locator('[data-lg-launch-lobby]').click();
    const roomPage = await popupPromise;
    await roomPage.waitForLoadState('domcontentloaded');
    const joinCode = (await roomPage.locator('[data-lg-hero-code]').innerText()).trim();
    expect(joinCode).toHaveLength(6);

    await studentPage.goto(`/live-game.html?code=${joinCode}`);
    await expect(studentPage.locator('[data-lg-pick-avatar="radioactive"]')).toHaveAttribute(
      'data-lg-rare-avatar',
      'true'
    );
    await expect(studentPage.locator('[data-lg-pick-avatar="radioactive"]')).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await studentPage.locator('[data-lg-join-submit]').click();
    await expect(studentPage.locator('[data-lg-student-lobby]')).toBeVisible();
    await expect(studentPage.locator('[data-lg-lobby-badge]')).toHaveAttribute(
      'data-lg-rare-avatar',
      'true'
    );
    await expect(studentPage.locator('[data-lg-lobby-avatar="radioactive"]')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(studentPage.locator('[data-lg-lobby-avatar="radioactive"]')).toHaveAttribute(
      'data-lg-rare-avatar',
      'true'
    );
  } finally {
    await Promise.all([teacherCtx.close(), studentCtx.close()].map((p) => p.catch(() => {})));
  }
});

test('Live Games Phase 4.2 E2E: Post-match missed question CTA launches Live Match Repair and cleans URL @core', async ({
  browser,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const harness = createVirtualFirebaseHarness({ initialNowMs: Date.UTC(2026, 5, 11, 2, 0, 0) });
  const ownerUser = {
    uid: 'owner-uid',
    email: 'jackhughes.h@gmail.com',
    emailVerified: true,
    displayName: 'Ms Patel',
    providerData: [],
  };
  const studentEmail = 'revise-bridge@pilot.test';
  const studentUid = `uid-${shaHex(studentEmail).slice(0, 12)}`;
  const studentUser = {
    uid: studentUid,
    email: studentEmail,
    emailVerified: true,
    displayName: 'Liam R.',
    providerData: [],
  };

  const mcqPool = resolveFilteredLivePool({
    unitId: 'elements-and-compounds',
    lessonIds: ['lesson-1'],
    tiers: [1, 2, 3],
    kinds: ['static_mcq'],
  });
  expect(mcqPool.items.length).toBeGreaterThan(0);

  harness.applyOps(ownerUser, [
    {
      type: 'set',
      path: 'classes/cls-lg-revise',
      data: {
        classId: 'cls-lg-revise',
        name: '8A Repair Bridge',
        teacherUid: 'owner-uid',
        unitId: 'elements-and-compounds',
      },
    },
    {
      type: 'update',
      path: 'classMemberships/cls-lg-revise__' + studentUid,
      data: {
        classId: 'cls-lg-revise',
        studentUid,
        role: 'student',
        status: 'active',
        displayName: 'Liam R.',
      },
    },
    {
      type: 'set',
      path: 'classes/cls-lg-revise/practiceConfig/settings',
      data: {
        classId: 'cls-lg-revise',
        enabled: true,
        enabledSkillIds: Array.from(new Set(mcqPool.items.map((it) => it.skillId))),
        customItems: [],
        updatedByUid: 'owner-uid',
      },
    },
  ]);

  const teacherCtx = await browser.newContext({ baseURL });
  const studentCtx = await browser.newContext({ baseURL });
  await Promise.all([
    mountVirtualFirebaseContext(teacherCtx, harness, ownerUser),
    mountVirtualFirebaseContext(studentCtx, harness, studentUser),
  ]);
  const teacherPage = await teacherCtx.newPage();
  const studentPage = await studentCtx.newPage();

  try {
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('[data-teacher-tab="live-games"]').click();
    await teacherPage.locator('[data-lg-lessons-none]').click();
    await teacherPage.locator('[data-lg-lesson-cb][value="lesson-1"]').check();
    for (const kind of ['short_auto', 'short_clozes', 'parametric_mcq', 'parametric_structured']) {
      const cb = teacherPage.locator(`[data-lg-kind-cb][value="${kind}"]`);
      if (await cb.isChecked()) await cb.uncheck();
    }

    const popupPromise = teacherCtx.waitForEvent('page');
    await teacherPage.locator('[data-lg-launch-lobby]').click();
    const roomPage = await popupPromise;
    await roomPage.waitForLoadState('domcontentloaded');
    const joinCode = (await roomPage.locator('[data-lg-hero-code]').innerText()).trim();

    await studentPage.goto(`/live-game.html?code=${joinCode}`);
    await studentPage.locator('[data-lg-join-submit]').click();
    await expect(studentPage.locator('[data-lg-student-lobby]')).toBeVisible();
    await expect(studentPage.locator('[data-lg-toggle-mute]')).toHaveCount(0);

    await roomPage.locator('[data-lg-start-match]').click();
    await expect(studentPage.locator('[data-lg-student-play]')).toBeVisible();
    await expect(studentPage.locator('[data-lg-toggle-mute]')).toHaveCount(0);
    await expect(studentPage.locator('[data-sp-arcade-music], [data-sp-arcade-sfx]')).toHaveCount(0);

    // Student misses 1 MCQ
    await answerStaticMcqInGoldQuest(studentPage, mcqPool.items, { wantCorrect: false });
    await expect(studentPage.locator('.feedback-bar.is-wrong')).toBeVisible();

    // Teacher ends match -> Student end-screen shows Revision CTA
    await roomPage.locator('[data-lg-end-match]').click();
    await expect(studentPage.locator('[data-lg-student-ended]')).toBeVisible();
    const reviseCta = studentPage.locator('[data-lg-revise-missed-cta]');
    await expect(reviseCta).toBeVisible();
    await expect(reviseCta).toContainText('Fix your 1 missed question (+15 Lab Credits)');

    // Click CTA -> lands on my-classes.html with reviseItems stripped & Live Match Repair active
    await reviseCta.click();
    await expect(studentPage.locator('[data-sp-active-mode="revision"]')).toBeVisible();
    await expect(studentPage.locator('[data-sp-active-mode="revision"]')).toContainText('Live Match Repair');
    const cleanUrl = new URL(studentPage.url());
    expect(cleanUrl.searchParams.has('reviseItems')).toBe(false);
    expect(cleanUrl.searchParams.get('tab')).toBe('practice');

    // Solve the missed item in Revision mode -> earns +15 Lab Credits
    const promptText = (await studentPage.locator('[data-sp-active-mode="revision"]').innerText()).trim();
    const matched = mcqPool.items.find((it) => promptText.includes(String(it.prompt || '').trim().slice(0, 28)));
    expect(matched).toBeTruthy();
    const correctLabel = matched.options[matched.correctOptionIndex];
    await studentPage.locator('.ft-mcq-option', { hasText: correctLabel }).first().click();
    await studentPage.locator('#sp-check-btn').click();
    await expect(studentPage.locator('[data-sp-feedback]')).toContainText('Correct!');
    await studentPage.locator('#sp-exit-session-btn').click();

    await expect(studentPage.locator('[data-sp-celebrations]')).toContainText('+15 Lab Credits');
  } finally {
    await Promise.all([teacherCtx.close(), studentCtx.close()].map((p) => p.catch(() => {})));
  }
});





