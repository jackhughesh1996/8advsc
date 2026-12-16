import { test, expect } from '@playwright/test';
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  PITCH_LEFT,
  PITCH_RIGHT,
  PITCH_CENTER_Y,
  DEFAULT_HALF_SEC,
  GOAL_BASE_POINTS,
  HALFTIME_BONUS_POINTS,
  VAR_SAVE_BONUS_POINTS,
  SUPER_SHOT_ACTIVATION_POINTS,
  createSoccerGame,
  formatMatchClock,
  formatHalfLabel,
  startSoccerMatch,
  requestSuperShot,
  resolveSuperShotOutcome,
  resolveVarOutcome,
  resolveHalftimeOutcome,
  resolveStaminaCheckOutcome,
  stepSoccerGame,
} from '../assets/games/soccer-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Neon Soccer engine: dribble, Super Shot boost, VAR saves, Halftime review, and Golden Goal', () => {
  const fixedRng = () => 0.5;
  const game = createSoccerGame({
    halfDurationSec: DEFAULT_HALF_SEC,
    overtimeSec: 15,
    rng: fixedRng,
  });

  expect(ARENA_WIDTH).toBe(960);
  expect(ARENA_HEIGHT).toBe(600);
  expect(game.status).toBe('ready');
  expect(game.half).toBe(1);
  expect(game.varSavesLeft).toBe(2);
  expect(game.superShotCharges).toBe(2);
  expect(formatMatchClock(60)).toBe('01:00');
  expect(formatHalfLabel(1)).toBe('1st Half');
  expect(formatHalfLabel(3)).toBe('Golden Goal');

  // 1. Super Shot activation -> 12s blazing shot + activation bonus
  expect(requestSuperShot(game)).toBe(true);
  expect(game.status).toBe('super_shot_pending');
  const ssRes = resolveSuperShotOutcome(game, true);
  expect(ssRes.activated).toBe(true);
  expect(ssRes.bonusPoints).toBe(SUPER_SHOT_ACTIVATION_POINTS);
  expect(game.superShotCharges).toBe(1);
  expect(game.superShotActiveSec).toBe(12);
  expect(game.status).toBe('playing');

  // 2. Super Shot kick scores a 2x goal (300 pts)
  game.player.x = PITCH_RIGHT - 45;
  game.player.y = PITCH_CENTER_Y;
  game.player.facingX = 1;
  game.player.facingY = 0;
  game.ball.x = PITCH_RIGHT - 28;
  game.ball.y = PITCH_CENTER_Y;
  game.aiKeeper.y = PITCH_CENTER_Y - 58; // open goal mouth

  const kickRes = stepSoccerGame(game, 0.02, { kickReleased: true });
  expect(kickRes.events.some((e) => e.type === 'kick' && e.isSuperShot)).toBe(true);
  expect(game.ball.isSuperShot).toBe(true);

  const goalStep = stepSoccerGame(game, 0.04, {});
  expect(goalStep.status).toBe('goal_pause');
  expect(game.playerGoals).toBe(1);
  expect(game.gamePoints).toBeGreaterThanOrEqual(SUPER_SHOT_ACTIVATION_POINTS + GOAL_BASE_POINTS * 2);

  // 3. Wrong Super Shot check triggers Opponent Counter-Press
  const missGame = createSoccerGame({ halfDurationSec: 30, rng: fixedRng });
  startSoccerMatch(missGame);
  expect(requestSuperShot(missGame)).toBe(true);
  const missRes = resolveSuperShotOutcome(missGame, false);
  expect(missRes.activated).toBe(false);
  expect(missGame.aiPressSec).toBeGreaterThan(0);

  // 4. Conceded goal with VAR remaining triggers var_pending; correct overturns +100 pts
  const varGame = createSoccerGame({ halfDurationSec: 30, rng: fixedRng });
  startSoccerMatch(varGame);
  varGame.ball.x = PITCH_LEFT - 8;
  varGame.ball.y = PITCH_CENTER_Y;
  varGame.ball.vx = -300;
  const varStep = stepSoccerGame(varGame, 0.02, {});
  expect(varStep.status).toBe('var_pending');
  expect(varGame.aiGoals).toBe(0);

  const varOverturn = resolveVarOutcome(varGame, true);
  expect(varOverturn.overturned).toBe(true);
  expect(varOverturn.bonusPoints).toBe(VAR_SAVE_BONUS_POINTS);
  expect(varGame.aiGoals).toBe(0);
  expect(varGame.varSavesLeft).toBe(1);
  expect(varGame.varSavesSuccess).toBe(1);
  expect(varGame.status).toBe('playing');

  // Second VAR check missed upholds the goal
  varGame.ball.x = PITCH_LEFT - 8;
  varGame.ball.y = PITCH_CENTER_Y;
  varGame.ball.vx = -300;
  const varStep2 = stepSoccerGame(varGame, 0.02, {});
  expect(varStep2.status).toBe('var_pending');
  const varConfirm = resolveVarOutcome(varGame, false);
  expect(varConfirm.overturned).toBe(false);
  expect(varGame.aiGoals).toBe(1);
  expect(varGame.varSavesLeft).toBe(0);

  // 5. Halftime transition -> Half 2 + bonus + Super Shot recharge + Kickoff Surge
  const htGame = createSoccerGame({ halfDurationSec: 3, rng: fixedRng });
  startSoccerMatch(htGame);
  htGame.halfClockSec = 0.02;
  const htStep = stepSoccerGame(htGame, 0.04, {});
  expect(htStep.status).toBe('halftime_pending');

  const htRes = resolveHalftimeOutcome(htGame, true);
  expect(htRes.nextHalf).toBe(2);
  expect(htRes.bonusPoints).toBe(HALFTIME_BONUS_POINTS);
  expect(htRes.chargeAwarded).toBe(true);
  expect(htGame.half).toBe(2);
  expect(htGame.superShotCharges).toBe(3);
  expect(htGame.kickoffSurgeSec).toBe(10);

  // 6. Tied at end of Half 2 enters Golden Goal; scoring ends match immediately
  htGame.halfClockSec = 0.02;
  const otStep = stepSoccerGame(htGame, 0.04, {});
  expect(htGame.half).toBe(3);
  expect(otStep.events.some((e) => e.type === 'golden_goal_started')).toBe(true);

  htGame.ball.x = PITCH_RIGHT + 10;
  htGame.ball.y = PITCH_CENTER_Y;
  htGame.ball.vx = 250;
  const winStep = stepSoccerGame(htGame, 0.02, {});
  expect(winStep.status).toBe('full_time');
  expect(htGame.matchEndReason).toBe('golden_goal');
  expect(htGame.playerGoals).toBe(1);

  // 7. 30s study-density stamina check ceiling + boost / fatigue / salvaged outcomes
  const scCheckGame = createSoccerGame({ halfDurationSec: 40, staminaCheckSec: 5, rng: fixedRng });
  startSoccerMatch(scCheckGame);
  for (let i = 0; i < 110 && scCheckGame.status === 'playing'; i += 1) {
    stepSoccerGame(scCheckGame, 0.05, {});
  }
  expect(scCheckGame.status).toBe('stamina_check_pending');
  const scBoost = resolveStaminaCheckOutcome(scCheckGame, { isCorrect: true, salvaged: false });
  expect(scBoost).toMatchObject({ boosted: true, salvaged: false, bonusPoints: 50 });
  expect(scCheckGame.staminaBoostSec).toBe(6);
  expect(scCheckGame.status).toBe('playing');

  scCheckGame.status = 'stamina_check_pending';
  const scSalvaged = resolveStaminaCheckOutcome(scCheckGame, { isCorrect: false, salvaged: true });
  expect(scSalvaged).toMatchObject({ boosted: false, salvaged: true, bonusPoints: 0 });
  expect(scCheckGame.staminaFatigueSec).toBe(0);

  scCheckGame.status = 'stamina_check_pending';
  const scMiss = resolveStaminaCheckOutcome(scCheckGame, false);
  expect(scMiss).toMatchObject({ boosted: false, salvaged: false, bonusPoints: 0 });
  expect(scCheckGame.staminaFatigueSec).toBe(4);
});

test('Neon Soccer E2E: Stick Cricket removed, Floodlit Stadium launch, Super Shot & Halftime SRS, Pause & End Run', async ({
  browser,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const harness = createVirtualFirebaseHarness({ initialNowMs: Date.UTC(2026, 4, 10, 9, 0, 0) });
  const teacherCtx = await browser.newContext({ baseURL });
  const studentCtx = await browser.newContext({ baseURL });
  const teacherPage = await teacherCtx.newPage();
  const studentPage = await studentCtx.newPage();

  const pageErrors = [];
  studentPage.on('pageerror', (err) => pageErrors.push(err?.message || String(err)));

  async function answerQuestionTerminal(page, wantCorrect) {
    await expect(page.locator('#sp-terminal-title')).toBeVisible();
    const prompt = (await page.locator('.ft-question-prompt').textContent()) || '';
    const isFusion = /Sun|fusion|combin/i.test(prompt);
    const targetText = wantCorrect
      ? isFusion
        ? 'Nuclear fusion'
        : 'Nuclear fission'
      : isFusion
        ? 'Nuclear fission'
        : 'Nuclear fusion';
    const structInput = page.locator('#sp-structured-input');
    if (await structInput.isVisible()) {
      await structInput.fill(targetText);
    } else {
      await page.locator('.ft-mcq-option', { hasText: targetText }).first().click();
    }
    await page.locator('#sp-check-btn').click();
    if (wantCorrect) {
      await expect(page.locator('[data-sp-feedback][data-sp-auto-continue="true"]')).toBeVisible();
      await expect(page.locator('[data-sp-terminal-host]')).toBeHidden();
    } else {
      await expect(page.locator('[data-sp-feedback]')).toBeVisible();
      await page.locator('#sp-next-btn').click();
    }
  }

  try {
    for (const p of [teacherPage, studentPage]) {
      p.setDefaultTimeout(12_000);
      await mountVirtualFirebase(p, harness);
    }

    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('8E Soccer');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8E Soccer');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('soccer@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Sam T.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    await teacherPage.locator('[data-teacher-tab="practice-insights"]').click();
    await teacherPage.locator('[data-sp-teacher-tab="settings"]').click();
    const skillBoxes = teacherPage.locator('#sp-config-form input[name="skillId"]');
    const skillCount = await skillBoxes.count();
    for (let i = 0; i < skillCount; i += 1) {
      const box = skillBoxes.nth(i);
      const val = await box.getAttribute('value');
      if (val === 'l5-fission-fusion') await box.check();
      else await box.uncheck();
    }
    await teacherPage.locator('#sp-config-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText(
      'Saved class spaced practice bank'
    );
    for (const [docPath, docData] of harness.getState().subDocs.entries()) {
      if (docPath.endsWith('/practiceConfig/settings')) {
        docData.customItems = [
          {
            itemId: 'custom_l5_fission_mcq',
            skillId: 'l5-fission-fusion',
            lessonId: 'lesson-5',
            scId: 'sc-3',
            tier: 1,
            kind: 'static_mcq',
            prompt: 'Which nuclear reaction splits a heavy Uranium-235 nucleus?',
            options: ['Nuclear fission', 'Nuclear fusion'],
            correctOptionIndex: 0,
            explanation: 'Nuclear fission splits a heavy nucleus such as Uranium-235.',
          },
        ];
      }
    }

    // Launch Neon Soccer with short 3s halves to exercise Super Shot + Halftime deterministically
    await studentPage.goto('/my-classes.html?scHalfSec=3');
    await studentPage.locator('#pilot-auth-email').fill('soccer@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="arcade"]').click();

    // Verify Stick Cricket is completely removed from Arcade cards
    await expect(studentPage.locator('[data-sp-launch-game="stick-cricket"]')).toHaveCount(0);

    const soccerBtn = studentPage.locator('[data-sp-launch-game="soccer"]');
    await expect(soccerBtn).toBeVisible();
    await soccerBtn.click();

    await expect(studentPage.locator('[data-sp-arcade-shell="soccer"]')).toBeVisible();
    await expect(studentPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sc-canvas]')).toBeVisible();

    const vp = studentPage.viewportSize();
    const canvasBox = await studentPage.locator('[data-sc-canvas]').boundingBox();
    expect(canvasBox.width).toBeGreaterThan(700);
    expect(canvasBox.width / canvasBox.height).toBeGreaterThan(1.55);
    expect(canvasBox.width / canvasBox.height).toBeLessThan(1.65);
    expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(vp.height + 2);

    const arena = studentPage.locator('[data-sc-arena]');
    await expect(studentPage.locator('[data-sc-score]')).toHaveText('0 – 0');
    await expect(studentPage.locator('[data-sc-half]')).toHaveText('1st Half');
    await expect(studentPage.locator('[data-sc-var]')).toHaveText('2 left');
    await expect(studentPage.locator('[data-sc-super]')).toHaveText('Ready (2)');

    // Pause / Resume check
    await studentPage.locator('[data-sc-pause]').click();
    await expect(studentPage.locator('[data-sc-pause-overlay]')).toBeVisible();
    await studentPage.locator('[data-sc-resume-btn]').click();
    await expect(studentPage.locator('[data-sc-pause-overlay]')).toBeHidden();

    // Trigger Super Shot Boost -> Answer correctly -> 2x Super Shot armed
    await studentPage.locator('[data-sc-super-btn]').click();
    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Super Shot Boost');
    await answerQuestionTerminal(studentPage, true);
    await expect(studentPage.locator('[data-sc-super]')).toContainText('2×');
    await expect(studentPage.locator('[data-sp-game-score]')).not.toHaveText('0 pts');

    // Let Half 1 play out (3s) -> handle any VAR Check if rival scores before Halftime Team Talk
    for (let guard = 0; guard < 3; guard += 1) {
      await expect(studentPage.locator('#sp-terminal-title')).toBeVisible({ timeout: 12_000 });
      const titleText = (await studentPage.locator('#sp-terminal-title').textContent()) || '';
      if (/Halftime Team Talk/i.test(titleText)) {
        await answerQuestionTerminal(studentPage, true);
        break;
      }
      expect(titleText).toContain('VAR CHECK');
      await answerQuestionTerminal(studentPage, true);
    }
    await expect(arena).toHaveAttribute('data-sc-current-half', '2');
    await expect(studentPage.locator('[data-sc-half]')).toHaveText('2nd Half');

    // End run cleanly -> exits focus shell, shows Neon Soccer Complete & zero page errors
    await studentPage.locator('#sp-exit-session-btn').click();
    await expect(studentPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-session-summary="game"]')).toContainText(
      'Neon Soccer Complete'
    );
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all([teacherCtx, studentCtx].map((c) => c.close().catch(() => {})));
  }
});
