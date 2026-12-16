import { test, expect } from '@playwright/test';
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  DEFENSE_LINE_Y,
  INVADER_ROWS,
  INVADER_COLS,
  BUNKER_COUNT,
  createSpaceInvadersGame,
  stepSpaceInvaders,
  resolveQuestionOutcomes,
  computeMarchIntervalSec,
  computeEnemyFireCooldownSec,
  getThreatProfile,
  getWeaponTierForStreak,
  countIntactBunkerCells,
  getAliveInvaders,
} from '../assets/games/space-invaders-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Space Invaders engine: formation, Live Threat Meter speed/fire scaling, wrong surge, weapon tiers, bunkers, UFO & game over', () => {
  const fixedRng = () => 0.42;

  // 1. Initial formation: 5x11 (55) invaders, 4 intact bunkers, 3 lives, Steady baseline threat
  const game = createSpaceInvadersGame({ checkIntervalSec: 18, rng: fixedRng });
  expect(ARENA_WIDTH).toBe(960);
  expect(ARENA_HEIGHT).toBe(600);
  expect(getAliveInvaders(game).length).toBe(INVADER_ROWS * INVADER_COLS);
  expect(game.bunkers.length).toBe(BUNKER_COUNT);
  expect(game.lives).toBe(3);
  expect(game.threat).toBe(30);
  expect(game.weaponTier).toBe('pulse');

  const initialBunkerCells = countIntactBunkerCells(game);
  expect(initialBunkerCells).toBeGreaterThan(400);

  const baseMarchInterval = computeMarchIntervalSec(game);
  const baseFireSpec = computeEnemyFireCooldownSec(game);

  // 2. Answering CORRECTLY lowers Threat, slows alien march & fire rate, and upgrades weapon at streaks 2 & 4
  const calmRes = resolveQuestionOutcomes(game, [{ isCorrect: true }], { kind: 'mid_wave' });
  expect(calmRes.kind).toBe('mid_wave_resumed');
  expect(game.threat).toBe(10);
  expect(getThreatProfile(game.threat).tierId).toBe('calm');
  expect(computeMarchIntervalSec(game)).toBeGreaterThan(baseMarchInterval);
  expect(computeEnemyFireCooldownSec(game).cooldownSec).toBeGreaterThan(baseFireSpec.cooldownSec);
  expect(computeEnemyFireCooldownSec(game).boltSpeed).toBeLessThan(baseFireSpec.boltSpeed);

  // Second correct answer unlocks Rapid fire (streak 2)
  resolveQuestionOutcomes(game, [{ isCorrect: true }], { kind: 'mid_wave' });
  expect(game.streak).toBe(2);
  expect(game.weaponTier).toBe('rapid');
  expect(getWeaponTierForStreak(4).id).toBe('spread');

  // 3. Answering WRONGLY spikes Threat, accelerates aliens & fire rate, forces immediate step-down surge, and resets weapon
  const yBeforeWrong = game.invaders[0].y;
  const wrongRes = resolveQuestionOutcomes(game, [{ isCorrect: false }], { kind: 'mid_wave' });
  expect(wrongRes.surgeDrops).toBe(1);
  expect(game.streak).toBe(0);
  expect(game.weaponTier).toBe('pulse');
  expect(game.threat).toBe(24);
  expect(game.invaders[0].y).toBeGreaterThan(yBeforeWrong);

  // Double wrong spike into Hostile/Elevated drives march interval & fire cooldown significantly faster
  resolveQuestionOutcomes(game, [{ isCorrect: false }, { isCorrect: false }], { kind: 'mid_wave' });
  expect(game.threat).toBe(72);
  expect(getThreatProfile(game.threat).tierId).toBe('hostile');
  expect(computeMarchIntervalSec(game)).toBeLessThan(baseMarchInterval * 0.75);
  expect(computeEnemyFireCooldownSec(game).cooldownSec).toBeLessThan(baseFireSpec.cooldownSec * 0.75);

  // 4. Verify actual horizontal march distance over identical simulated time is strictly faster at High Threat than Low Threat
  const slowGame = createSpaceInvadersGame({ checkIntervalSec: 30, rng: fixedRng });
  slowGame.threat = 0;
  const fastGame = createSpaceInvadersGame({ checkIntervalSec: 30, rng: fixedRng });
  fastGame.threat = 95;

  const slowStartX = slowGame.invaders[0].x;
  const fastStartX = fastGame.invaders[0].x;
  for (let i = 0; i < 60; i += 1) {
    stepSpaceInvaders(slowGame, 0.03, {});
    stepSpaceInvaders(fastGame, 0.03, {});
  }
  expect(fastGame.invaders[0].x - fastStartX).toBeGreaterThan(slowGame.invaders[0].x - slowStartX);

  // 5. Spread weapon fires 3 bolts at streak 4+
  const spreadGame = createSpaceInvadersGame({ checkIntervalSec: 30, rng: fixedRng });
  spreadGame.streak = 4;
  spreadGame.weaponTier = 'spread';
  stepSpaceInvaders(spreadGame, 0.016, { firePressed: true });
  expect(spreadGame.playerBolts.length).toBe(3);

  // 6. Bunker erosion & wave-clear partial repair on correct answer
  const bunkerGame = createSpaceInvadersGame({ checkIntervalSec: 30, rng: fixedRng });
  const targetBunker = bunkerGame.bunkers[0];
  bunkerGame.playerBolts.push({
    x: targetBunker.x + targetBunker.width / 2,
    y: targetBunker.y + 8,
    vx: 0,
    vy: 500,
    color: '#34d399',
    tier: 'pulse',
  });
  stepSpaceInvaders(bunkerGame, 0.016, {});
  const damagedCells = countIntactBunkerCells(bunkerGame);
  expect(damagedCells).toBeLessThan(initialBunkerCells);

  // Clear remaining invaders -> wave_clear_pending -> correct calibration repairs bunkers
  for (const inv of bunkerGame.invaders) inv.alive = false;
  const clearStep = stepSpaceInvaders(bunkerGame, 0.016, {});
  expect(clearStep.status).toBe('wave_clear_pending');
  const waveRes = resolveQuestionOutcomes(bunkerGame, [{ isCorrect: true }], { kind: 'wave_clear' });
  expect(waveRes.nextWave).toBe(2);
  expect(waveRes.waveBonus).toBeGreaterThan(0);
  expect(waveRes.repairedCells).toBeGreaterThan(0);
  expect(countIntactBunkerCells(bunkerGame)).toBeGreaterThan(damagedCells);

  // 7. Mystery UFO hit awards bonus points & reduces Threat by 10
  const ufoGame = createSpaceInvadersGame({ checkIntervalSec: 30, rng: fixedRng });
  ufoGame.threat = 50;
  ufoGame.ufo = { x: 460, y: 42, width: 52, height: 22, dir: 1, speed: 130, points: 150 };
  ufoGame.playerBolts.push({ x: 486, y: 58, vx: 0, vy: 500, color: '#34d399', tier: 'pulse' });
  const ufoStep = stepSpaceInvaders(ufoGame, 0.016, {});
  expect(ufoStep.events.some((e) => e.type === 'ufo_hit')).toBe(true);
  expect(ufoGame.ufo).toBeNull();
  expect(ufoGame.gamePoints).toBe(150);
  expect(ufoGame.threat).toBe(40);

  // 8. Mid-wave countdown triggers check_pending
  const checkGame = createSpaceInvadersGame({ checkIntervalSec: 4, rng: fixedRng });
  let checkTriggered = false;
  for (let i = 0; i < 120; i += 1) {
    const res = stepSpaceInvaders(checkGame, 0.04, {});
    if (res.status === 'check_pending') {
      checkTriggered = true;
      break;
    }
  }
  expect(checkTriggered).toBe(true);

  // 9. Defense line breach triggers gameover
  const breachGame = createSpaceInvadersGame({ checkIntervalSec: 30, rng: fixedRng });
  for (const inv of breachGame.invaders) {
    inv.y = DEFENSE_LINE_Y - 10;
  }
  const breachRes = resolveQuestionOutcomes(breachGame, [{ isCorrect: false }], { kind: 'mid_wave' });
  expect(breachRes.kind).toBe('breach_gameover');
  expect(breachGame.status).toBe('gameover');

  // 10. Salvaged partial credit adds +10 threat without surge or weapon downgrade, and full miss steps down 1 tier
  const stepDownGame = createSpaceInvadersGame({ checkIntervalSec: 30, rng: fixedRng });
  stepDownGame.streak = 4;
  stepDownGame.weaponTier = 'spread';
  const startY = stepDownGame.invaders[0].y;
  const salvageRes = resolveQuestionOutcomes(stepDownGame, [{ isCorrect: false, salvaged: true }], { kind: 'mid_wave' });
  expect(salvageRes.salvagedCount).toBe(1);
  expect(salvageRes.surgeDrops).toBe(0);
  expect(stepDownGame.threat).toBe(40);
  expect(stepDownGame.weaponTier).toBe('spread');
  expect(stepDownGame.invaders[0].y).toBe(startY);

  const oneStepMiss = resolveQuestionOutcomes(stepDownGame, [{ isCorrect: false }], { kind: 'mid_wave' });
  expect(oneStepMiss.surgeDrops).toBe(1);
  expect(stepDownGame.weaponTier).toBe('rapid');
});

test('Space Invaders E2E: Neon CRT arena, Threat Meter scaling on right/wrong answers, weapon upgrade & clean exit', async ({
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

    // Teacher creates a class with 1 deterministic custom MCQ and invites student
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('8B Space Invaders');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8B Space Invaders');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('invaders@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Zara T.');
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

    // Student signs in with accelerated 4s check cadence for fast E2E verification
    await studentPage.goto('/my-classes.html?siCheckSec=4');
    await studentPage.locator('#pilot-auth-email').fill('invaders@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="arcade"]').click();

    const invadersBtn = studentPage.locator('[data-sp-launch-game="space-invaders"]');
    await expect(invadersBtn).toBeVisible();
    await invadersBtn.click();

    await expect(studentPage.locator('[data-sp-arcade-shell="space-invaders"]')).toBeVisible();
    await expect(studentPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-si-canvas]')).toBeVisible();

    // Verify widescreen 16:10 canvas fits viewport without clipping
    const vp = studentPage.viewportSize();
    const canvasBox = await studentPage.locator('[data-si-canvas]').boundingBox();
    expect(canvasBox.width).toBeGreaterThan(700);
    expect(canvasBox.width / canvasBox.height).toBeGreaterThan(1.55);
    expect(canvasBox.width / canvasBox.height).toBeLessThan(1.65);
    expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(vp.height + 2);

    // Initial HUD check
    const arena = studentPage.locator('[data-si-arena]');
    await expect(studentPage.locator('[data-si-wave]')).toHaveText('1');
    await expect(studentPage.locator('[data-si-lives]')).toHaveText('3');
    await expect(studentPage.locator('[data-si-weapon]')).toHaveText('Pulse');
    await expect(arena).toHaveAttribute('data-si-threat', '30');

    // Pause / Resume check
    await studentPage.locator('[data-si-pause]').click();
    await expect(studentPage.locator('[data-si-pause-overlay]')).toBeVisible();
    await studentPage.locator('[data-si-resume-btn]').click();
    await expect(studentPage.locator('[data-si-pause-overlay]')).toBeHidden();

    // Move & fire laser cannon while waiting for first mid-wave Threat Check (~4s)
    await studentPage.keyboard.down('ArrowRight');
    await studentPage.keyboard.press('Space');
    await studentPage.waitForTimeout(350);
    await studentPage.keyboard.up('ArrowRight');
    await studentPage.keyboard.press('Space');

    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Threat Check', { timeout: 8000 });

    // Answer WRONGLY -> Threat spikes from 30 to 54 (Elevated) & speed multiplier jumps!
    await answerQuestionTerminal(studentPage, false);
    await expect(arena).toHaveAttribute('data-si-threat', '54');
    await expect(arena).toHaveAttribute('data-si-threat-tier', 'elevated');
    await expect(studentPage.locator('[data-si-threat-label]')).toContainText(/Elevated/i);
    await expect(studentPage.locator('[data-si-weapon]')).toHaveText('Pulse');

    // Wait for second Threat Check -> answer CORRECTLY -> Threat drops to 34 (Steady)
    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Threat Check', { timeout: 8000 });
    await answerQuestionTerminal(studentPage, true);
    await expect(arena).toHaveAttribute('data-si-threat', '34');
    await expect(arena).toHaveAttribute('data-si-threat-tier', 'steady');
    await expect(studentPage.locator('[data-sp-game-score]')).not.toHaveText('0 pts');

    // Wait for third Threat Check -> answer CORRECTLY -> Streak 2 unlocks Rapid weapon & cools Threat to Calm (14)!
    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Threat Check', { timeout: 8000 });
    await answerQuestionTerminal(studentPage, true);
    await expect(arena).toHaveAttribute('data-si-threat', '14');
    await expect(arena).toHaveAttribute('data-si-threat-tier', 'calm');
    await expect(studentPage.locator('[data-si-weapon]')).toHaveText('Rapid');

    // End run cleanly -> exits focus shell, shows Space Invaders Complete & zero page errors
    await studentPage.locator('#sp-exit-session-btn').click();
    await expect(studentPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-session-summary="game"]')).toContainText(
      'Space Invaders Complete'
    );
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all([teacherCtx, studentCtx].map((c) => c.close().catch(() => {})));
  }
});
