import { test, expect } from '@playwright/test';
import {
  FLOORS_PER_LEVEL,
  PLAY_LEFT,
  PLAY_RIGHT,
  GATE_KNOCKBACK_FLOORS,
  createIcyTowerGame,
  stepIcyTower,
  resolveGateQuestions,
  getFloorWorldY,
  getPlatformByFloor,
  computeLevelClearBonus,
} from '../assets/games/icy-tower-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Icy Tower engine: momentum jumps, wall bounce, combos, sealed Level Gate locks, bounce-back, unlock & fall-off', () => {
  const fixedRng = () => 0.45;

  // 1. Platform generation creates Floor 0 ground and full-width sealed Level 1 Gate at Floor 15
  const game = createIcyTowerGame({ presetKey: 'standard', rng: fixedRng });
  expect(game.level).toBe(1);
  expect(game.gateFloor).toBe(FLOORS_PER_LEVEL);
  expect(game.gateLocksTotal).toBe(2);
  expect(game.gateLocksRemaining).toBe(2);

  const floor0 = getPlatformByFloor(game, 0);
  const gate1 = getPlatformByFloor(game, FLOORS_PER_LEVEL);
  expect(floor0?.kind).toBe('ground');
  expect(gate1?.kind).toBe('gate');
  expect(gate1?.x).toBe(PLAY_LEFT);
  expect(gate1?.width).toBe(PLAY_RIGHT - PLAY_LEFT);

  // 2. Speed-boosted jump reaches higher than standing jump
  const standGame = createIcyTowerGame({ presetKey: 'standard', rng: fixedRng });
  stepIcyTower(standGame, 0.016, { jumpPressed: true, jumpHeld: true });
  const standingVy = standGame.player.vy;

  const runGame = createIcyTowerGame({ presetKey: 'standard', rng: fixedRng });
  for (let i = 0; i < 20; i += 1) {
    stepIcyTower(runGame, 0.016, { right: true });
  }
  expect(runGame.player.vx).toBeGreaterThan(200);
  stepIcyTower(runGame, 0.016, { right: true, jumpPressed: true, jumpHeld: true });
  expect(runGame.player.vy).toBeGreaterThan(standingVy + 100);

  // 3. Airborne wall bounce reverses horizontal velocity and emits wall_bounce event
  const wallGame = createIcyTowerGame({ presetKey: 'standard', rng: fixedRng });
  wallGame.player.onGround = false;
  wallGame.player.x = PLAY_RIGHT - 15;
  wallGame.player.y = 80;
  wallGame.player.vx = 280;
  wallGame.player.vy = 180;
  const wallRes = stepIcyTower(wallGame, 0.03, { right: true, jumpHeld: true });
  expect(wallRes.events.some((e) => e.type === 'wall_bounce')).toBe(true);
  expect(wallGame.player.vx).toBeLessThan(-200);
  expect(wallGame.player.isSpinning).toBe(true);

  // 4. Multi-floor leap builds combo and awards points
  const comboGame = createIcyTowerGame({ presetKey: 'standard', rng: fixedRng });
  const floor3 = getPlatformByFloor(comboGame, 3);
  comboGame.currentFloor = 0;
  comboGame.player.onGround = false;
  comboGame.player.x = floor3.x + floor3.width / 2;
  comboGame.player.y = floor3.y + 8;
  comboGame.player.vy = -300;
  const landComboRes = stepIcyTower(comboGame, 0.04, {});
  expect(landComboRes.events.some((e) => e.type === 'combo_hit' && e.delta === 3)).toBe(true);
  expect(comboGame.comboCount).toBe(3);
  expect(comboGame.highestFloor).toBe(3);
  expect(comboGame.scrollStarted).toBe(true);

  // 5. Landing on Level 1 Gate (Floor 15) pauses in gate_pending with 2 locks remaining
  const gateY = getFloorWorldY(FLOORS_PER_LEVEL);
  game.currentFloor = FLOORS_PER_LEVEL - 1;
  game.highestFloor = FLOORS_PER_LEVEL - 1;
  game.scrollStarted = true;
  game.player.onGround = false;
  game.player.x = (PLAY_LEFT + PLAY_RIGHT) / 2;
  game.player.y = gateY + 6;
  game.player.vy = -260;

  const gateStep = stepIcyTower(game, 0.04, {});
  expect(gateStep.status).toBe('gate_pending');
  expect(game.status).toBe('gate_pending');
  expect(gateStep.events.some((e) => e.type === 'gate_reached' && e.locksRemaining === 2)).toBe(true);

  // 6. Answering 1 right and 1 wrong breaks 1 lock permanently, stays on Level 1, bounces back 4 floors
  const partialRes = resolveGateQuestions(game, [{ isCorrect: true }, { isCorrect: false }]);
  expect(partialRes).toMatchObject({
    kind: 'gate_locked',
    level: 1,
    locksBroken: 1,
    locksRemaining: 1,
    recoveryFloor: FLOORS_PER_LEVEL - GATE_KNOCKBACK_FLOORS,
  });
  expect(game.status).toBe('playing');
  expect(game.level).toBe(1);
  expect(game.gateLocksRemaining).toBe(1);
  expect(game.currentFloor).toBe(FLOORS_PER_LEVEL - GATE_KNOCKBACK_FLOORS);

  // 7. Climb back up to Floor 15 -> only 1 lock remains; answering correctly unlocks Level 2!
  game.player.onGround = false;
  game.player.x = (PLAY_LEFT + PLAY_RIGHT) / 2;
  game.player.y = gateY + 6;
  game.player.vy = -260;
  const gateStep2 = stepIcyTower(game, 0.04, {});
  expect(gateStep2.status).toBe('gate_pending');
  expect(game.gateLocksRemaining).toBe(1);

  const unlockRes = resolveGateQuestions(game, [{ isCorrect: true }]);
  expect(unlockRes).toMatchObject({
    kind: 'level_unlocked',
    clearedLevel: 1,
    nextLevel: 2,
    locksBroken: 1,
    levelBonus: computeLevelClearBonus(1),
  });
  expect(game.status).toBe('playing');
  expect(game.level).toBe(2);
  expect(game.levelsCleared).toBe(1);
  expect(game.gateFloor).toBe(FLOORS_PER_LEVEL * 2);
  expect(game.gateLocksRemaining).toBe(2);
  expect(game.player.onGround).toBe(true);
  expect(getPlatformByFloor(game, FLOORS_PER_LEVEL)?.gateUnlocked).toBe(true);
  expect(getPlatformByFloor(game, FLOORS_PER_LEVEL * 2)?.kind).toBe('gate');

  // 8. Falling below camera bottom triggers gameover
  const fallGame = createIcyTowerGame({ presetKey: 'standard', rng: fixedRng });
  fallGame.scrollStarted = true;
  fallGame.cameraY = 400;
  fallGame.player.onGround = false;
  fallGame.player.y = 320;
  fallGame.player.vy = -400;
  const fallRes = stepIcyTower(fallGame, 0.04, {});
  expect(fallRes.status).toBe('gameover');
  expect(fallGame.status).toBe('gameover');
});

test('Icy Tower Arcade E2E: launch from Science Arcade, climb to Level 1 Gate, unlock Level 2 via Question Terminal, and save summary', async ({
  browser,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const initialNowMs = Date.UTC(2026, 4, 10, 9, 0, 0);
  const harness = createVirtualFirebaseHarness({ initialNowMs });

  const teacherCtx = await browser.newContext({ baseURL });
  const studentCtx = await browser.newContext({ baseURL });
  const teacherPage = await teacherCtx.newPage();
  const studentPage = await studentCtx.newPage();
  const pageErrors = [];
  studentPage.on('pageerror', (err) => pageErrors.push(err.message));

  async function answerQuestionTerminal(page, wantCorrect) {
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

  /**
   * Steer the climber upward using genuine keyboard inputs until the Level Gate opens
   * (or max attempts reached).
   */
  async function climbUntilGateModal(page, maxCycles = 95) {
    const arena = page.locator('[data-it-arena]');
    const terminalTitle = page.locator('#sp-terminal-title');
    for (let i = 0; i < maxCycles; i += 1) {
      if (await terminalTitle.isVisible()) return true;
      const status = await arena.getAttribute('data-it-status');
      if (status === 'gameover') {
        await page.locator('[data-it-play-again]').click();
        await page.waitForTimeout(100);
        continue;
      }
      const steer = await arena.getAttribute('data-it-steer');
      const onGround = await arena.getAttribute('data-it-on-ground');
      if (steer === 'left') {
        await page.keyboard.down('ArrowLeft');
        await page.keyboard.up('ArrowRight');
      } else if (steer === 'right') {
        await page.keyboard.down('ArrowRight');
        await page.keyboard.up('ArrowLeft');
      } else {
        await page.keyboard.up('ArrowLeft');
        await page.keyboard.up('ArrowRight');
      }
      if (onGround === 'true') {
        await page.keyboard.down('Space');
        await page.waitForTimeout(120);
        await page.keyboard.up('Space');
      } else {
        await page.waitForTimeout(90);
      }
    }
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('Space');
    return await terminalTitle.isVisible();
  }

  try {
    for (const p of [teacherPage, studentPage]) {
      p.setDefaultTimeout(10_000);
      await mountVirtualFirebase(p, harness);
    }

    // Teacher creates a class with 1 deterministic custom MCQ and invites student
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('8B Arcade Icy Tower');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8B Arcade Icy Tower');

    await teacherPage.locator('#invite-student-email').fill('icytower@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Liam K.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Focus class bank on Lesson 5 + add a deterministic custom MCQ
    await teacherPage.locator('#sp-toggle-config-btn').click();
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

    await teacherPage.locator('#sp-custom-skill').selectOption('l5-fission-fusion');
    await teacherPage
      .locator('#sp-custom-prompt')
      .fill('Which nuclear reaction splits a heavy Uranium-235 nucleus?');
    await teacherPage.locator('#sp-custom-opt0').fill('Nuclear fission');
    await teacherPage.locator('#sp-custom-opt1').fill('Nuclear fusion');
    await teacherPage.locator('#sp-add-custom-item-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText(
      'Added custom question'
    );

    // Student signs in, accepts invite, and launches Icy Tower from Science Arcade
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('icytower@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();

    const icyTowerBtn = studentPage.locator('[data-sp-launch-game="icy-tower"]');
    await expect(icyTowerBtn).toBeVisible();
    await icyTowerBtn.click();

    await expect(studentPage.locator('[data-sp-arcade-shell="icy-tower"]')).toBeVisible();
    await expect(studentPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-it-canvas]')).toBeVisible();
    const itVp = studentPage.viewportSize();
    const itCanvasBox = await studentPage.locator('[data-it-canvas]').boundingBox();
    expect(itCanvasBox.y + itCanvasBox.height).toBeLessThanOrEqual(itVp.height + 2);
    await expect(studentPage.locator('[data-it-rules-panel]')).toBeHidden();
    await studentPage.locator('[data-it-rules-toggle]').click();
    await expect(studentPage.locator('[data-it-rules-panel]')).toBeVisible();
    await studentPage.locator('[data-it-rules-toggle]').click();
    await expect(studentPage.locator('[data-it-rules-panel]')).toBeHidden();
    await expect(studentPage.locator('[data-it-level]')).toHaveText('1');
    await expect(studentPage.locator('[data-it-locks]')).toHaveText('2 left');

    // Speed preset switching updates gate lock counts cleanly
    await studentPage.locator('[data-it-preset="fast"]').click();
    await expect(studentPage.locator('[data-it-locks]')).toHaveText('3 left');
    await studentPage.locator('[data-it-preset="relaxed"]').click();
    await expect(studentPage.locator('[data-it-locks]')).toHaveText('1 left');

    // Pause and Resume toggle
    await studentPage.locator('[data-it-pause]').click();
    await expect(studentPage.locator('[data-it-pause-overlay]')).toBeVisible();
    await studentPage.locator('[data-it-resume-btn]').click();
    await expect(studentPage.locator('[data-it-pause-overlay]')).toBeHidden();

    // Climb genuinely using keyboard controls until reaching the Level 1 Gate
    const reachedGate = await climbUntilGateModal(studentPage);
    await studentPage.keyboard.up('ArrowLeft');
    await studentPage.keyboard.up('ArrowRight');
    await studentPage.keyboard.up('Space');
    expect(reachedGate).toBe(true);
    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Level 1 Gate');

    // Answer WRONGLY first -> gate stays sealed & bounces climber down 4 floors
    await answerQuestionTerminal(studentPage, false);
    await expect(studentPage.locator('[data-it-level]')).toHaveText('1');
    await expect(studentPage.locator('[data-it-status-bar]')).toContainText(/Gate stays sealed/i);

    // Climb back up the 4 floors to re-open the Level 1 Gate and answer CORRECTLY -> Level 2 unlocks!
    const reachedGateAgain = await climbUntilGateModal(studentPage, 50);
    await studentPage.keyboard.up('ArrowLeft');
    await studentPage.keyboard.up('ArrowRight');
    await studentPage.keyboard.up('Space');
    expect(reachedGateAgain).toBe(true);
    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Level 1 Gate');

    await answerQuestionTerminal(studentPage, true);
    await expect(studentPage.locator('[data-it-level]')).toHaveText('2');
    await expect(studentPage.locator('[data-it-status-bar]')).toContainText(/Level 1 Gate unlocked/i);
    await expect(studentPage.locator('[data-sp-game-score]')).not.toHaveText('0 pts');

    // End run cleanly -> exits focus mode, session summary shows Icy Tower Complete & zero page errors
    await studentPage.locator('#sp-exit-session-btn').click();
    await expect(studentPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-session-summary="game"]')).toContainText('Icy Tower Complete');
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all([teacherCtx, studentCtx].map((c) => c.close().catch(() => {})));
  }
});
