import { test, expect } from '@playwright/test';
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  COURT_TOP,
  COURT_BOTTOM,
  BASE_PADDLE_HEIGHT,
  POINTS_TO_WIN_SET,
  SAVE_BONUS_POINTS,
  createPongGame,
  getSetProfile,
  getAiFatigue,
  getPlayerPaddleHeight,
  spawnPowerUpOrb,
  stepPong,
  resolvePowerUpOutcome,
  resolveConcedeSaveOutcome,
  resolveSetClearOutcome,
  resolveCourtCheckOutcome,
} from '../assets/games/pong-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Pong engine: physics, sharp angles, curve spin, AI corner-aiming, fatigue, Power-Up Orbs, Concede Save Shield & Set Clear', () => {
  const fixedRng = () => 0.5;

  // 1. Initial state, slimmer paddle & brisk Set 1 pace
  const game = createPongGame({ orbSpawnSec: 6, rng: fixedRng });
  expect(ARENA_WIDTH).toBe(960);
  expect(ARENA_HEIGHT).toBe(600);
  expect(BASE_PADDLE_HEIGHT).toBe(74);
  expect(game.status).toBe('ready');
  expect(game.setNumber).toBe(1);
  expect(game.playerScore).toBe(0);
  expect(game.aiScore).toBe(0);
  expect(game.saveShieldReady).toBe(true);
  expect(getPlayerPaddleHeight(game)).toBe(BASE_PADDLE_HEIGHT);

  // Ready countdown transitions cleanly to playing
  for (let i = 0; i < 20; i += 1) {
    stepPong(game, 0.05, {});
  }
  expect(game.status).toBe('playing');

  // 2. Player paddle movement, sharp-angle corner cut & curve spin
  const startY = game.player.y;
  stepPong(game, 0.05, { up: true });
  expect(game.player.y).toBeLessThan(startY);

  game.ball.x = game.player.x + game.player.width + game.ball.radius - 1;
  game.ball.y = game.player.y + game.player.height * 0.85;
  game.ball.vx = -460;
  game.ball.vy = 0;
  const hitRes = stepPong(game, 0.016, { up: true });
  const playerHitEv = hitRes.events.find((e) => e.type === 'paddle_hit' && e.side === 'player');
  expect(playerHitEv).toBeTruthy();
  expect(playerHitEv.sharpShot).toBe(true);
  expect(game.ball.isSharpShot).toBe(true);
  expect(game.ball.vx).toBeGreaterThan(0);
  expect(game.ball.vy).toBeGreaterThan(0);
  expect(Math.abs(game.ball.spin)).toBeGreaterThan(0);
  expect(game.rallyCount).toBe(1);
  expect(game.gamePoints).toBe(20); // 10 base + 10 sharp cut bonus

  // Mid-flight curve spin bends vertical velocity smoothly
  const curveGame = createPongGame({ orbSpawnSec: 20, rng: fixedRng });
  curveGame.status = 'playing';
  curveGame.ball.x = 400;
  curveGame.ball.y = 300;
  curveGame.ball.vx = 480;
  curveGame.ball.vy = 0;
  curveGame.ball.speed = 480;
  curveGame.ball.spin = 260;
  stepPong(curveGame, 0.04, {});
  expect(curveGame.ball.vy).toBeGreaterThan(5);

  // AI corner-aiming directs return away from player's half and applies curve spin
  const cornerGame = createPongGame({ orbSpawnSec: 20, rng: fixedRng });
  cornerGame.status = 'playing';
  cornerGame.player.y = COURT_TOP + 12; // Player parked near top
  cornerGame.ball.x = cornerGame.ai.x - cornerGame.ball.radius + 1;
  cornerGame.ball.y = cornerGame.ai.y + cornerGame.ai.height * 0.5;
  cornerGame.ball.vx = 480;
  cornerGame.ball.vy = 0;
  const aiHitRes = stepPong(cornerGame, 0.016, {});
  const aiHitEv = aiHitRes.events.find((e) => e.type === 'paddle_hit' && e.side === 'ai');
  expect(aiHitEv).toBeTruthy();
  expect(cornerGame.ball.vy).toBeGreaterThan(0); // Aimed toward bottom corner away from top player
  expect(cornerGame.ball.spin).toBeGreaterThan(0);

  // AI rally fatigue starts at hit 4 and grows through longer rallies
  expect(getAiFatigue(3, 1)).toBe(0);
  expect(getAiFatigue(4, 1)).toBeGreaterThan(0);
  expect(getAiFatigue(8, 1)).toBeGreaterThan(getAiFatigue(4, 1));
  cornerGame.rallyCount = 6;
  stepPong(cornerGame, 0.016, {});
  expect(cornerGame.ai.fatigue).toBe(getAiFatigue(6, 1));

  // Top & bottom walls keep ball inside court
  game.ball.y = COURT_TOP + 2;
  game.ball.vy = -260;
  const wallRes = stepPong(game, 0.02, {});
  expect(wallRes.events.some((e) => e.type === 'wall_bounce')).toBe(true);
  expect(game.ball.y).toBeGreaterThanOrEqual(COURT_TOP + game.ball.radius);
  expect(game.ball.vy).toBeGreaterThan(0);

  // 3. Power-Up Orb collection -> Correct activates Wide Paddle; Wrong triggers AI Surge
  const orb = spawnPowerUpOrb(game, 'wide');
  game.ball.x = orb.x;
  game.ball.y = orb.y;
  const orbStep = stepPong(game, 0.016, {});
  expect(orbStep.status).toBe('powerup_pending');
  expect(game.pendingPowerUp?.type).toBe('wide');

  const powerRes = resolvePowerUpOutcome(game, true, 2);
  expect(powerRes.activated).toBe(true);
  expect(game.activePowerUp?.type).toBe('wide');
  expect(game.activePowerUp?.remainingSec).toBe(13);
  expect(getPlayerPaddleHeight(game)).toBeGreaterThan(BASE_PADDLE_HEIGHT);

  // Wrong answer on an orb triggers AI surge
  const surgeGame = createPongGame({ rng: fixedRng });
  surgeGame.status = 'playing';
  const cryoOrb = spawnPowerUpOrb(surgeGame, 'cryo');
  surgeGame.ball.x = cryoOrb.x;
  surgeGame.ball.y = cryoOrb.y;
  stepPong(surgeGame, 0.016, {});
  const surgeRes = resolvePowerUpOutcome(surgeGame, false, 0);
  expect(surgeRes.activated).toBe(false);
  expect(surgeGame.aiSurgeSec).toBeGreaterThan(0);

  // 4. Goal-Line Concede Save Shield: first miss triggers save check; correct deflects (+75 pts); second miss concedes
  const saveGame = createPongGame({ rng: fixedRng });
  saveGame.status = 'playing';
  saveGame.saveShieldReady = true;
  saveGame.ball.x = saveGame.ball.radius - 1;
  saveGame.ball.y = COURT_TOP + 200;
  saveGame.ball.vx = -400;
  const saveStep = stepPong(saveGame, 0.016, {});
  expect(saveStep.status).toBe('concede_save_pending');

  const saved = resolveConcedeSaveOutcome(saveGame, true);
  expect(saved.saved).toBe(true);
  expect(saved.saveBonus).toBe(SAVE_BONUS_POINTS);
  expect(saveGame.saveShieldReady).toBe(false);
  expect(saveGame.aiScore).toBe(0);
  expect(saveGame.ball.vx).toBeGreaterThan(0);

  // Second miss with Save Shield already used concedes directly to AI
  saveGame.status = 'playing';
  saveGame.ball.x = saveGame.ball.radius - 1;
  saveGame.ball.vx = -400;
  const concedeStep = stepPong(saveGame, 0.016, {});
  expect(concedeStep.events.some((e) => e.type === 'ai_scored')).toBe(true);
  expect(saveGame.aiScore).toBe(1);

  // Losing point 5 ends the set in gameover
  saveGame.status = 'playing';
  saveGame.aiScore = POINTS_TO_WIN_SET - 1;
  saveGame.ball.x = saveGame.ball.radius - 1;
  saveGame.ball.vx = -400;
  const lossStep = stepPong(saveGame, 0.016, {});
  expect(lossStep.status).toBe('gameover');
  expect(saveGame.gameoverReason).toBe('set_lost');

  // 5. Scoring point 5 triggers Set Clear -> Correct grants bonus, refreshes Save Shield, and escalates Set 2 AI
  const clearGame = createPongGame({ rng: fixedRng });
  clearGame.status = 'playing';
  clearGame.playerScore = POINTS_TO_WIN_SET - 1;
  clearGame.saveShieldReady = false;
  clearGame.ball.x = ARENA_WIDTH - clearGame.ball.radius + 1;
  clearGame.ball.vx = 420;
  const clearStep = stepPong(clearGame, 0.016, {});
  expect(clearStep.status).toBe('set_clear_pending');

  const clearRes = resolveSetClearOutcome(clearGame, true);
  expect(clearRes.clearedSet).toBe(1);
  expect(clearRes.nextSet).toBe(2);
  expect(clearRes.setBonus).toBe(300);
  expect(clearGame.setNumber).toBe(2);
  expect(clearGame.setsWon).toBe(1);
  expect(clearGame.playerScore).toBe(0);
  expect(clearGame.aiScore).toBe(0);
  expect(clearGame.saveShieldReady).toBe(true);
  expect(getSetProfile(2).aiSpeed).toBeGreaterThan(getSetProfile(1).aiSpeed);
  expect(getSetProfile(2).baseBallSpeed).toBeGreaterThan(getSetProfile(1).baseBallSpeed);
  expect(COURT_BOTTOM - COURT_TOP).toBe(552);

  // 6. 30s study-density court check ceiling
  const checkPong = createPongGame({ orbSpawnSec: 60, courtCheckSec: 4, rng: fixedRng });
  checkPong.status = 'playing';
  for (let i = 0; i < 100 && checkPong.status === 'playing'; i += 1) {
    // Keep ball safely hovering in midfield for elapsed time test
    checkPong.ball.x = ARENA_WIDTH / 2;
    checkPong.ball.y = COURT_TOP + 200;
    checkPong.ball.vx = 10;
    checkPong.ball.vy = 0;
    stepPong(checkPong, 0.05, {});
  }
  expect(checkPong.status).toBe('court_check_pending');
  const boostCourt = resolveCourtCheckOutcome(checkPong, { isCorrect: true, salvaged: false });
  expect(boostCourt).toMatchObject({ boosted: true, salvaged: false, bonusPoints: 75 });
  expect(checkPong.activePowerUp?.type).toBe('overdrive');

  checkPong.activePowerUp = null;
  checkPong.status = 'court_check_pending';
  const salvageCourt = resolveCourtCheckOutcome(checkPong, { isCorrect: false, salvaged: true });
  expect(salvageCourt).toMatchObject({ boosted: false, salvaged: true, aiSurgeSec: 0 });

  checkPong.status = 'court_check_pending';
  const missCourt = resolveCourtCheckOutcome(checkPong, false);
  expect(missCourt.aiSurgeSec).toBeGreaterThan(0);
});

test('Pong E2E: Neon CRT Focus Mode launch, 16:10 viewport fit, paddle control, SRS trigger & clean End Run', async ({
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

    // Teacher creates a class and invites student
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('8D Pong');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8D Pong');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('pong@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Jordan K.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Focus class bank on Lesson 5 + add deterministic custom MCQ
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

    // Student signs in & launches Pong from Science Arcade grid
    await studentPage.goto('/my-classes.html?pgOrbSec=1');
    await studentPage.locator('#pilot-auth-email').fill('pong@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="arcade"]').click();

    const pongBtn = studentPage.locator('[data-sp-launch-game="pong"]');
    await expect(pongBtn).toBeVisible();
    await pongBtn.click();

    await expect(studentPage.locator('[data-sp-arcade-shell="pong"]')).toBeVisible();
    await expect(studentPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-pg-canvas]')).toBeVisible();

    // Verify 16:10 Neon CRT canvas fits cleanly inside viewport
    const vp = studentPage.viewportSize();
    const canvasBox = await studentPage.locator('[data-pg-canvas]').boundingBox();
    expect(canvasBox.width).toBeGreaterThan(700);
    expect(canvasBox.width / canvasBox.height).toBeGreaterThan(1.55);
    expect(canvasBox.width / canvasBox.height).toBeLessThan(1.65);
    expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(vp.height + 2);

    // Initial HUD check
    const arena = studentPage.locator('[data-pg-arena]');
    await expect(studentPage.locator('[data-pg-set]')).toHaveText('1');
    await expect(studentPage.locator('[data-pg-match]')).toHaveText('0 - 0');
    await expect(studentPage.locator('[data-pg-save]')).toHaveText('Ready');
    await expect(studentPage.locator('[data-pg-power]')).toHaveText('None');

    // Pause / Resume check
    await studentPage.locator('[data-pg-pause]').click();
    await expect(studentPage.locator('[data-pg-pause-overlay]')).toBeVisible();
    await studentPage.locator('[data-pg-resume-btn]').click();
    await expect(studentPage.locator('[data-pg-pause-overlay]')).toBeHidden();

    // Move paddle up briefly then wait for either Power-Up Orb or Goal-Line Save question trigger
    await studentPage.keyboard.down('ArrowUp');
    await studentPage.waitForTimeout(250);
    await studentPage.keyboard.up('ArrowUp');

    await expect(studentPage.locator('#sp-terminal-title')).toContainText(
      /Power-Up Orb|Goal-Line Save/,
      { timeout: 12_000 }
    );
    await answerQuestionTerminal(studentPage, true);
    await expect(studentPage.locator('[data-sp-game-score]')).not.toHaveText('0 pts');

    // Verify state changed based on whichever SRS trigger fired
    await expect
      .poll(async () => {
        const powerAttr = await arena.getAttribute('data-pg-active-power');
        const saveAttr = await arena.getAttribute('data-pg-save-shield');
        return powerAttr !== 'none' || saveAttr === 'used';
      })
      .toBe(true);

    // End run cleanly -> exits focus shell, shows Pong Complete & zero page errors
    await studentPage.locator('#sp-exit-session-btn').click();
    await expect(studentPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-session-summary="game"]')).toContainText(
      'Pong Complete'
    );
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all([teacherCtx, studentCtx].map((c) => c.close().catch(() => {})));
  }
});
