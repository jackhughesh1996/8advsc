import { test, expect } from '@playwright/test';
import {
  MAZE_COLS,
  MAZE_ROWS,
  BASE_MAZE_ROWS,
  TUNNEL_ROW,
  PLAYER_SPAWN,
  DOT_POINTS,
  POWER_PELLET_POINTS,
  createPacmanGame,
  getLevelProfile,
  isWalkableForPlayer,
  stepPacman,
  resolvePowerPelletOutcome,
  resolveGhostRescueOutcome,
  resolveLevelClearOutcome,
  resolveRadarCheckOutcome,
} from '../assets/games/pacman-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Pac-Man engine: symmetrical 28x31 maze reachability, warp tunnel, Power Pellets, Ghost Rescue & Level Clear escalation', () => {
  // 1. Maze dimensions & exact left-right symmetry
  expect(BASE_MAZE_ROWS.length).toBe(MAZE_ROWS);
  for (let r = 0; r < MAZE_ROWS; r += 1) {
    const row = BASE_MAZE_ROWS[r];
    expect(row.length).toBe(MAZE_COLS);
    for (let c = 0; c < MAZE_COLS / 2; c += 1) {
      expect(row[c]).toBe(row[MAZE_COLS - 1 - c]);
    }
  }

  // 2. BFS reachability of every dot and power pellet from Pac-Man spawn
  const game = createPacmanGame({ rng: () => 0.35 });
  const visited = new Set();
  const queue = [[Math.floor(PLAYER_SPAWN.x), Math.floor(PLAYER_SPAWN.y)]];
  visited.add(`${queue[0][0]},${queue[0][1]}`);

  while (queue.length > 0) {
    const [col, row] = queue.shift();
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      let nc = col + dc;
      const nr = row + dr;
      if (nr === TUNNEL_ROW && nc < 0) nc = MAZE_COLS - 1;
      if (nr === TUNNEL_ROW && nc >= MAZE_COLS) nc = 0;
      const key = `${nc},${nr}`;
      if (!visited.has(key) && isWalkableForPlayer(game.tiles, nc, nr)) {
        visited.add(key);
        queue.push([nc, nr]);
      }
    }
  }

  let dotCount = 0;
  let pelletCount = 0;
  for (let r = 0; r < MAZE_ROWS; r += 1) {
    for (let c = 0; c < MAZE_COLS; c += 1) {
      const ch = game.tiles[r][c];
      if (ch === '.' || ch === 'o') {
        expect(visited.has(`${c},${r}`)).toBe(true);
        if (ch === '.') dotCount += 1;
        if (ch === 'o') pelletCount += 1;
      }
    }
  }
  expect(pelletCount).toBe(4);
  expect(dotCount).toBeGreaterThan(180);
  expect(game.dotsRemaining).toBe(dotCount + pelletCount);

  // 3. Side warp tunnel wraps cleanly from left edge to right edge
  const warpGame = createPacmanGame({ rng: () => 0.25 });
  warpGame.status = 'playing';
  warpGame.player.x = 0.2;
  warpGame.player.y = TUNNEL_ROW + 0.5;
  warpGame.player.dir = 'left';
  warpGame.player.nextDir = 'left';
  for (let i = 0; i < 6; i += 1) {
    stepPacman(warpGame, 0.04, { nextDir: 'left' });
  }
  expect(warpGame.player.x).toBeGreaterThan(25);

  // 4. Power Pellet triggers pending check -> Correct activates Frightened Mode & ghost chomp combos
  const pelletGame = createPacmanGame({ rng: () => 0.1 });
  pelletGame.status = 'playing';
  pelletGame.player.x = 1.6;
  pelletGame.player.y = 3.5;
  pelletGame.player.dir = 'left';
  pelletGame.player.nextDir = 'left';
  let pelletTriggered = false;
  for (let i = 0; i < 10; i += 1) {
    const res = stepPacman(pelletGame, 0.03, { nextDir: 'left' });
    if (res.status === 'power_pellet_pending') {
      pelletTriggered = true;
      break;
    }
  }
  expect(pelletTriggered).toBe(true);
  expect(pelletGame.gamePoints).toBe(POWER_PELLET_POINTS);

  const frightRes = resolvePowerPelletOutcome(pelletGame, true, 3);
  expect(frightRes.frightenedActivated).toBe(true);
  expect(pelletGame.frightenedSec).toBeGreaterThan(8);
  expect(pelletGame.ghosts[0].mode).toBe('frightened');

  // Chomp frightened ghost -> 200 pts and mode becomes 'eaten'
  pelletGame.ghosts[0].x = pelletGame.player.x + 0.1;
  pelletGame.ghosts[0].y = pelletGame.player.y;
  const chompStep = stepPacman(pelletGame, 0.016, {});
  expect(chompStep.events.some((e) => e.type === 'ghost_eaten' && e.points === 200)).toBe(true);
  expect(pelletGame.ghosts[0].mode).toBe('eaten');

  // Wrong Power Pellet answer triggers Surge instead of Frightened
  const wrongPelletGame = createPacmanGame();
  wrongPelletGame.status = 'power_pellet_pending';
  const surgeRes = resolvePowerPelletOutcome(wrongPelletGame, false, 0);
  expect(surgeRes.frightenedActivated).toBe(false);
  expect(surgeRes.surgeActivated).toBe(true);
  expect(wrongPelletGame.surgeSec).toBeGreaterThan(0);

  // 5. Ghost Rescue Shield: first catch opens rescue check, correct rescues; second catch loses a life
  const rescueGame = createPacmanGame();
  rescueGame.status = 'playing';
  rescueGame.rescueShieldReady = true;
  rescueGame.ghosts[0].mode = 'chase';
  rescueGame.ghosts[0].x = rescueGame.player.x + 0.1;
  rescueGame.ghosts[0].y = rescueGame.player.y;
  const rescueStep = stepPacman(rescueGame, 0.016, {});
  expect(rescueStep.status).toBe('ghost_rescue_pending');

  const rescued = resolveGhostRescueOutcome(rescueGame, true);
  expect(rescued.rescued).toBe(true);
  expect(rescueGame.lives).toBe(3);
  expect(rescueGame.rescueShieldReady).toBe(false);
  expect(rescueGame.player.invulnSec).toBeGreaterThan(2);

  // Once invuln expires and shield is used, collision goes directly to dying
  rescueGame.player.invulnSec = 0;
  rescueGame.ghosts[0].mode = 'chase';
  rescueGame.ghosts[0].x = rescueGame.player.x + 0.1;
  rescueGame.ghosts[0].y = rescueGame.player.y;
  const caughtStep = stepPacman(rescueGame, 0.016, {});
  expect(caughtStep.status).toBe('dying');

  // 6. Level Clear check awards bonus, restores life (up to 4 max), and escalates speeds on Level 2
  const clearGame = createPacmanGame();
  clearGame.status = 'playing';
  clearGame.lives = 2;
  for (let r = 0; r < MAZE_ROWS; r += 1) {
    for (let c = 0; c < MAZE_COLS; c += 1) {
      if (clearGame.tiles[r][c] === '.' || clearGame.tiles[r][c] === 'o') {
        clearGame.tiles[r][c] = ' ';
      }
    }
  }
  clearGame.tiles[23][12] = '.';
  clearGame.dotsRemaining = 1;
  clearGame.player.x = 13.1;
  clearGame.player.y = 23.5;
  clearGame.player.dir = 'left';
  let cleared = false;
  for (let i = 0; i < 10; i += 1) {
    const res = stepPacman(clearGame, 0.03, { nextDir: 'left' });
    if (res.status === 'level_clear_pending') {
      cleared = true;
      break;
    }
  }
  expect(cleared).toBe(true);
  expect(clearGame.gamePoints).toBe(DOT_POINTS);

  const lvRes = resolveLevelClearOutcome(clearGame, true);
  expect(lvRes.nextLevel).toBe(2);
  expect(lvRes.levelBonus).toBe(500);
  expect(lvRes.extraLifeGranted).toBe(true);
  expect(clearGame.lives).toBe(3);
  expect(clearGame.rescueShieldReady).toBe(true);
  expect(clearGame.dotsRemaining).toBe(clearGame.initialDotsCount);
  expect(getLevelProfile(2).ghostSpeed).toBeGreaterThan(getLevelProfile(1).ghostSpeed);

  // 7. 30s study-density radar check ceiling
  const radarGame = createPacmanGame({ radarCheckSec: 4, rng: () => 0.5 });
  radarGame.status = 'playing';
  for (let i = 0; i < 100 && radarGame.status === 'playing'; i += 1) {
    stepPacman(radarGame, 0.05, {});
  }
  expect(radarGame.status).toBe('radar_check_pending');
  const radarBoost = resolveRadarCheckOutcome(radarGame, { isCorrect: true, salvaged: false });
  expect(radarBoost).toMatchObject({ boosted: true, salvaged: false, bonusPoints: 75 });
  expect(radarGame.frightenedSec).toBeGreaterThan(0);

  radarGame.frightenedSec = 0;
  radarGame.status = 'radar_check_pending';
  const radarSalvage = resolveRadarCheckOutcome(radarGame, { isCorrect: false, salvaged: true });
  expect(radarSalvage).toMatchObject({ boosted: false, salvaged: true, surgeSec: 0 });

  radarGame.status = 'radar_check_pending';
  const radarMiss = resolveRadarCheckOutcome(radarGame, false);
  expect(radarMiss.surgeSec).toBeGreaterThan(0);
});

test('Pac-Man E2E: Neon arcade Focus Mode launch, movement, dot scoring, pause/resume & clean End Run', async ({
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

    await teacherPage.locator('#new-class-name').fill('8C Pac-Man');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8C Pac-Man');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('pacman@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Alex P.');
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

    // Student signs in & launches Pac-Man from Science Arcade grid
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('pacman@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="arcade"]').click();

    const pacmanBtn = studentPage.locator('[data-sp-launch-game="pacman"]');
    await expect(pacmanBtn).toBeVisible();
    await pacmanBtn.click();

    await expect(studentPage.locator('[data-sp-arcade-shell="pacman"]')).toBeVisible();
    await expect(studentPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-pm-canvas]')).toBeVisible();

    // Verify 28:31 arcade cabinet canvas fits cleanly inside viewport
    const vp = studentPage.viewportSize();
    const canvasBox = await studentPage.locator('[data-pm-canvas]').boundingBox();
    expect(canvasBox.height).toBeGreaterThan(400);
    expect(canvasBox.width / canvasBox.height).toBeGreaterThan(0.86);
    expect(canvasBox.width / canvasBox.height).toBeLessThan(0.95);
    expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(vp.height + 2);

    // Initial HUD check
    const arena = studentPage.locator('[data-pm-arena]');
    await expect(studentPage.locator('[data-pm-level]')).toHaveText('1');
    await expect(studentPage.locator('[data-pm-lives]')).toHaveText('3');
    await expect(studentPage.locator('[data-pm-rescue]')).toHaveText('Ready');
    const initialDots = Number(await studentPage.locator('[data-pm-dots]').textContent());
    expect(initialDots).toBeGreaterThan(180);

    // Pause / Resume check
    await studentPage.locator('[data-pm-pause]').click();
    await expect(studentPage.locator('[data-pm-pause-overlay]')).toBeVisible();
    await studentPage.locator('[data-pm-resume-btn]').click();
    await expect(studentPage.locator('[data-pm-pause-overlay]')).toBeHidden();

    // Steer Pac-Man along self-aligning route to bottom-left Power Pellet at (1, 23):
    // Start (14,23.5) -> Left then Up into col 12 -> stops at (12.5, 20.5) -> Left to (1.5, 20.5) -> Down into Power Pellet!
    await studentPage.keyboard.press('ArrowLeft');
    await expect
      .poll(async () => Number(await studentPage.locator('[data-pm-dots]').textContent()), {
        timeout: 4000,
      })
      .toBeLessThan(initialDots);
    await expect(studentPage.locator('[data-sp-game-score]')).not.toHaveText('0 pts');
    await expect(arena).toHaveAttribute('data-pm-status', 'playing');

    await studentPage.keyboard.press('ArrowUp');
    await studentPage.waitForTimeout(750);
    await studentPage.keyboard.press('ArrowLeft');
    await studentPage.waitForTimeout(1650);
    await studentPage.keyboard.press('ArrowDown');

    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Power Pellet Charge', {
      timeout: 6000,
    });

    // Answer correctly -> activates Frightened Mode!
    const prompt = (await studentPage.locator('.ft-question-prompt').textContent()) || '';
    const isFusion = /Sun|fusion|combin/i.test(prompt);
    const targetText = isFusion ? 'Nuclear fusion' : 'Nuclear fission';
    const structInput = studentPage.locator('#sp-structured-input');
    if (await structInput.isVisible()) {
      await structInput.fill(targetText);
    } else {
      await studentPage.locator('.ft-mcq-option', { hasText: targetText }).first().click();
    }
    await studentPage.locator('#sp-check-btn').click();
    await expect(studentPage.locator('[data-sp-feedback][data-sp-auto-continue="true"]')).toBeVisible();
    await expect(studentPage.locator('[data-sp-terminal-host]')).toBeHidden();

    await expect(arena).toHaveAttribute('data-pm-active-mode', 'frightened');
    await expect(studentPage.locator('[data-pm-mode]')).toContainText('Frightened');

    // End run cleanly -> exits focus shell, shows Pac-Man Complete & zero page errors
    await studentPage.locator('#sp-exit-session-btn').click();
    await expect(studentPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-session-summary="game"]')).toContainText(
      'Pac-Man Complete'
    );
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all([teacherCtx, studentCtx].map((c) => c.close().catch(() => {})));
  }
});
