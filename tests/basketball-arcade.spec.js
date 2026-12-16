import { test, expect } from '@playwright/test';
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  COURT_CENTER_X,
  FLOOR_Y,
  LEFT_RIM_X,
  RIGHT_RIM_X,
  RIM_Y,
  DEFAULT_HALF_SEC,
  POINTS_PER_BASKET_UNIT,
  SWISH_BONUS_POINTS,
  DUNK_BONUS_POINTS,
  HALFTIME_BONUS_POINTS,
  MONEY_BALL_BONUS_POINTS,
  CLUTCH_SAVE_BONUS_POINTS,
  FIRE_ACTIVATION_POINTS,
  createBasketballGame,
  formatMatchClock,
  formatHalfLabel,
  startBasketballMatch,
  requestFireMode,
  resolveFireOutcome,
  resolveMoneyBallOutcome,
  resolveHalftimeOutcome,
  resolveClutchOutcome,
  resolveEnergyCheckOutcome,
  getSweetSpotBounds,
  launchPlayerShot,
  stepBasketballGame,
} from '../assets/games/basketball-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Neon Hoops engine: 2pt/3pt/dunk scoring, Money Ball 2x, Fire Mode, Halftime, Clutch & Sudden Death', () => {
  const fixedRng = () => 0.5;
  const game = createBasketballGame({
    halfDurationSec: DEFAULT_HALF_SEC,
    overtimeSec: 15,
    rng: fixedRng,
  });

  expect(ARENA_WIDTH).toBe(960);
  expect(ARENA_HEIGHT).toBe(600);
  expect(game.status).toBe('ready');
  expect(game.half).toBe(1);
  expect(game.clutchSavesLeft).toBe(2);
  expect(game.fireCharges).toBe(2);
  expect(formatMatchClock(75)).toBe('01:15');
  expect(formatHalfLabel(1)).toBe('1st Half');
  expect(formatHalfLabel(3)).toBe('Sudden Death');

  // 1. Fire Mode activation -> 14s ON FIRE! + bonus points
  expect(requestFireMode(game)).toBe(true);
  expect(game.status).toBe('fire_pending');
  const fireRes = resolveFireOutcome(game, true);
  expect(fireRes.activated).toBe(true);
  expect(fireRes.bonusPoints).toBe(FIRE_ACTIVATION_POINTS);
  expect(game.fireCharges).toBe(1);
  expect(game.fireActiveSec).toBe(14);
  expect(game.status).toBe('playing');

  // 2. Midcourt Gold Money Ball pickup -> arms 2x basket
  game.moneyPickup.active = true;
  game.moneyPickup.x = game.player.x;
  game.moneyPickup.y = game.player.y - 28;
  const pickStep = stepBasketballGame(game, 0.02, {});
  expect(pickStep.status).toBe('money_ball_pending');

  const moneyRes = resolveMoneyBallOutcome(game, true);
  expect(moneyRes.armed).toBe(true);
  expect(moneyRes.bonusPoints).toBe(MONEY_BALL_BONUS_POINTS);
  expect(game.moneyBallArmed).toBe(true);
  expect(game.status).toBe('playing');

  // 3. Perfect 3-pointer with Money Ball armed + Fire Mode active = 6 basket pts + 1.5x arcade bonus!
  game.ball.owner = 'player';
  game.player.x = 520; // behind RIGHT_THREE_PT_X (664)
  game.player.y = FLOOR_Y;
  game.player.grounded = true;
  const shot = launchPlayerShot(game, 0.72);
  expect(shot.kind).toBe('jump_shot');
  expect(shot.quality).toBe('perfect');
  expect(shot.shotWorth).toBe(3);
  expect(shot.isMoneyBallShot).toBe(true);
  expect(shot.isFireShot).toBe(true);

  let scoredBasket = false;
  for (let i = 0; i < 100; i += 1) {
    const res = stepBasketballGame(game, 0.016, {});
    if (res.events.some((e) => e.type === 'basket_player')) {
      scoredBasket = true;
      break;
    }
  }
  expect(scoredBasket).toBe(true);
  expect(game.playerPoints).toBe(6);
  expect(game.threePointers).toBe(1);
  expect(game.swishes).toBe(1);
  const expectedBasketArcade = Math.round((6 * POINTS_PER_BASKET_UNIT + SWISH_BONUS_POINTS) * 1.5);
  expect(game.gamePoints).toBeGreaterThanOrEqual(
    FIRE_ACTIVATION_POINTS + MONEY_BALL_BONUS_POINTS + expectedBasketArcade
  );

  // 4. Dunk inside dunk zone scores 2 pts + dunk bonus
  const dunkGame = createBasketballGame({ halfDurationSec: 30, rng: fixedRng });
  startBasketballMatch(dunkGame);
  dunkGame.ball.owner = 'player';
  dunkGame.player.x = RIGHT_RIM_X - 36;
  dunkGame.player.y = FLOOR_Y - 60;
  dunkGame.player.grounded = false;
  const dunkShot = launchPlayerShot(dunkGame);
  expect(dunkShot.kind).toBe('dunk');

  let dunkScored = false;
  for (let i = 0; i < 20; i += 1) {
    const res = stepBasketballGame(dunkGame, 0.016, {});
    if (res.events.some((e) => e.type === 'basket_player' && e.isDunk)) {
      dunkScored = true;
      break;
    }
  }
  expect(dunkScored).toBe(true);
  expect(dunkGame.dunks).toBe(1);
  expect(dunkGame.playerPoints).toBe(2);
  expect(dunkGame.gamePoints).toBe(2 * POINTS_PER_BASKET_UNIT + DUNK_BONUS_POINTS);

  // 5. Wrong Fire check triggers Rival Lockdown Defense
  const lockGame = createBasketballGame({ halfDurationSec: 30, rng: fixedRng });
  startBasketballMatch(lockGame);
  expect(requestFireMode(lockGame)).toBe(true);
  const lockRes = resolveFireOutcome(lockGame, false);
  expect(lockRes.activated).toBe(false);
  expect(lockGame.aiLockdownSec).toBe(8);

  // 6. Clutch defense rejects rival lead-taking shot (+120 pts)
  const clutchGame = createBasketballGame({ halfDurationSec: 30, rng: fixedRng });
  startBasketballMatch(clutchGame);
  clutchGame.ball.owner = null;
  clutchGame.ball.shotBy = 'ai';
  clutchGame.ball.shotWorth = 2;
  clutchGame.ball.x = LEFT_RIM_X;
  clutchGame.ball.y = RIM_Y - 4;
  clutchGame.ball.vy = 240;
  const clutchStep = stepBasketballGame(clutchGame, 0.03, {});
  expect(clutchStep.status).toBe('clutch_pending');
  expect(clutchGame.pendingClutch.type).toBe('block_rival_shot');

  const clutchSave = resolveClutchOutcome(clutchGame, true);
  expect(clutchSave.saved).toBe(true);
  expect(clutchSave.bonusPoints).toBe(CLUTCH_SAVE_BONUS_POINTS);
  expect(clutchGame.aiPoints).toBe(0);
  expect(clutchGame.clutchSavesLeft).toBe(1);
  expect(clutchGame.ball.owner).toBe('player');

  // 7. Halftime transition + trailing Buzzer-Beater into Sudden Death Overtime
  const htGame = createBasketballGame({ halfDurationSec: 3, overtimeSec: 12, rng: fixedRng });
  startBasketballMatch(htGame);
  htGame.halfClockSec = 0.02;
  const htStep = stepBasketballGame(htGame, 0.04, {});
  expect(htStep.status).toBe('halftime_pending');

  const htRes = resolveHalftimeOutcome(htGame, true);
  expect(htRes.nextHalf).toBe(2);
  expect(htRes.bonusPoints).toBe(HALFTIME_BONUS_POINTS);
  expect(htRes.fireAwarded).toBe(true);
  expect(htRes.moneyArmed).toBe(true);
  expect(htGame.half).toBe(2);
  expect(htGame.fireCharges).toBe(3);

  // Trailing by 3 at end of Half 2 triggers Buzzer-Beater Clutch; correct ties it -> Sudden Death!
  htGame.playerPoints = 4;
  htGame.aiPoints = 7;
  htGame.moneyBallArmed = false;
  htGame.halfClockSec = 0.02;
  const bbStep = stepBasketballGame(htGame, 0.04, {});
  expect(bbStep.status).toBe('clutch_pending');
  expect(htGame.pendingClutch.type).toBe('buzzer_beater');

  const bbRes = resolveClutchOutcome(htGame, true);
  expect(bbRes.saved).toBe(true);
  expect(bbRes.enteredOvertime).toBe(true);
  expect(htGame.playerPoints).toBe(7);
  expect(htGame.half).toBe(3);
  expect(htGame.ball.x).toBe(COURT_CENTER_X);

  // Sudden Death: next basket by player ends match immediately
  htGame.ball.owner = null;
  htGame.ball.shotBy = 'player';
  htGame.ball.shotWorth = 2;
  htGame.ball.x = RIGHT_RIM_X;
  htGame.ball.y = RIM_Y - 4;
  htGame.ball.vy = 240;
  const otWin = stepBasketballGame(htGame, 0.03, {});
  expect(otWin.status).toBe('full_time');
  expect(htGame.matchEndReason).toBe('sudden_death');
  expect(htGame.playerPoints).toBe(9);

  // 8. 30s study-density energy check ceiling + sweet-spot boost / cold hand / salvaged outcomes
  const bkCheckGame = createBasketballGame({
    halfDurationSec: 40,
    energyCheckSec: 2,
    clutchSaves: 0,
    rng: fixedRng,
  });
  startBasketballMatch(bkCheckGame);
  bkCheckGame.ai.stunSec = 5;
  const baseBounds = getSweetSpotBounds(bkCheckGame);
  for (let i = 0; i < 100 && (bkCheckGame.status === 'playing' || bkCheckGame.status === 'score_pause'); i += 1) {
    stepBasketballGame(bkCheckGame, 0.05, {});
  }
  expect(bkCheckGame.status).toBe('energy_check_pending');
  const bkBoost = resolveEnergyCheckOutcome(bkCheckGame, { isCorrect: true, salvaged: false });
  expect(bkBoost).toMatchObject({ boosted: true, salvaged: false, bonusPoints: 50 });
  expect(getSweetSpotBounds(bkCheckGame).halfWidth).toBeGreaterThan(baseBounds.halfWidth);

  bkCheckGame.energyBoostSec = 0;
  bkCheckGame.status = 'energy_check_pending';
  const bkSalvage = resolveEnergyCheckOutcome(bkCheckGame, { isCorrect: false, salvaged: true });
  expect(bkSalvage).toMatchObject({ boosted: false, salvaged: true, bonusPoints: 0 });
  expect(bkCheckGame.coldHandSec).toBe(0);

  bkCheckGame.status = 'energy_check_pending';
  const bkMiss = resolveEnergyCheckOutcome(bkCheckGame, false);
  expect(bkMiss).toMatchObject({ boosted: false, salvaged: false, bonusPoints: 0 });
  expect(bkCheckGame.coldHandSec).toBe(4);
  expect(getSweetSpotBounds(bkCheckGame).halfWidth).toBeLessThan(baseBounds.halfWidth);
});

test('Neon Hoops E2E: Midnight Street Court launch, Fire Mode & Halftime SRS, Pause & End Run', async ({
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
    await expect(page.locator('.sp-terminal-backdrop')).toBeVisible();
    await expect(page.locator('#sp-terminal-title')).toBeVisible();
    const prompt = (await page.locator('.ft-question-prompt').textContent()) || '';
    const isFreeNeutrons = /free neutrons/i.test(prompt);
    const isFusion = /Sun|fusion|combin/i.test(prompt);
    const targetText = isFreeNeutrons
      ? wantCorrect
        ? /Ba-141|Te-137/.test(prompt)
          ? '3'
          : '2'
        : '99'
      : wantCorrect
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
      await expect(page.locator('.sp-terminal-backdrop')).toBeHidden();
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

    await teacherPage.locator('#new-class-name').fill('8E Hoops');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8E Hoops');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('hoops@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Jordan K.');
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

    // Launch Neon Hoops with short 4s halves to exercise Fire Mode + Halftime deterministically
    await studentPage.goto('/my-classes.html?bkHalfSec=4');
    await studentPage.locator('#pilot-auth-email').fill('hoops@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="arcade"]').click();

    const hoopsBtn = studentPage.locator('[data-sp-launch-game="basketball"]');
    await expect(hoopsBtn).toBeVisible();
    await hoopsBtn.click();

    await expect(studentPage.locator('[data-sp-arcade-shell="basketball"]')).toBeVisible();
    await expect(studentPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-bk-canvas]')).toBeVisible();

    const vp = studentPage.viewportSize();
    const canvasBox = await studentPage.locator('[data-bk-canvas]').boundingBox();
    expect(canvasBox.width).toBeGreaterThan(700);
    expect(canvasBox.width / canvasBox.height).toBeGreaterThan(1.55);
    expect(canvasBox.width / canvasBox.height).toBeLessThan(1.65);
    expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(vp.height + 2);

    const arena = studentPage.locator('[data-bk-arena]');
    await expect(studentPage.locator('[data-bk-score]')).toHaveText('0 – 0');
    await expect(studentPage.locator('[data-bk-half]')).toHaveText('1st Half');
    await expect(studentPage.locator('[data-bk-clutch]')).toHaveText('2 left');
    await expect(studentPage.locator('[data-bk-fire]')).toHaveText('Ready (2)');

    // Pause / Resume check
    await studentPage.locator('[data-bk-pause]').click();
    await expect(studentPage.locator('[data-bk-pause-overlay]')).toBeVisible();
    await studentPage.locator('[data-bk-resume-btn]').click();
    await expect(studentPage.locator('[data-bk-pause-overlay]')).toBeHidden();

    // Trigger Fire Mode -> Answer correctly -> ON FIRE active
    await studentPage.locator('[data-bk-fire-btn]').click();
    await expect(studentPage.locator('#sp-terminal-title')).toContainText('FIRE MODE');
    await answerQuestionTerminal(studentPage, true);
    await expect(studentPage.locator('[data-bk-fire]')).toContainText('ON FIRE');
    await expect(studentPage.locator('[data-sp-game-score]')).not.toHaveText('0 pts');

    // Let Half 1 play out (4s) -> handle any Clutch Defense if AI scores before Halftime Challenge
    for (let guard = 0; guard < 6; guard += 1) {
      await expect(studentPage.locator('#sp-terminal-title')).toBeVisible({ timeout: 12_000 });
      const titleText = (await studentPage.locator('#sp-terminal-title').textContent()) || '';
      if (/Halftime Challenge/i.test(titleText)) {
        await answerQuestionTerminal(studentPage, true);
        break;
      }
      expect(titleText).toMatch(/CLUTCH DEFENSE|GOLD MONEY BALL/i);
      await answerQuestionTerminal(studentPage, true);
    }
    await expect(arena).toHaveAttribute('data-bk-current-half', '2');
    await expect(studentPage.locator('[data-bk-half]')).toHaveText('2nd Half');
    await expect(arena).toHaveAttribute('data-bk-money-armed', 'true');

    // End run cleanly -> exits focus shell, shows Neon Hoops Complete & zero page errors
    await studentPage.locator('#sp-exit-session-btn').click();
    await expect(studentPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-session-summary="game"]')).toContainText(
      'Neon Hoops Complete'
    );
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all([teacherCtx, studentCtx].map((c) => c.close().catch(() => {})));
  }
});
