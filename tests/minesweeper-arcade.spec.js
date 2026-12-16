import { test, expect } from '@playwright/test';
import {
  MINESWEEPER_PRESETS,
  createMinesweeperBoard,
  getNeighborIndices,
  revealCell,
  chordCell,
  canRequestFlag,
  applyFlagOutcome,
  unflagCell,
  applyMineRecoveryOutcome,
  computeBoardWinBonus,
} from '../assets/games/minesweeper-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Minesweeper engine: presets, safe first click, exact-flag win condition, free unflag, shields, chording, and mine recovery', () => {
  // 1. Verify all three presets match specification
  expect(MINESWEEPER_PRESETS.small).toMatchObject({ rows: 9, cols: 9, mines: 10 });
  expect(MINESWEEPER_PRESETS.medium).toMatchObject({ rows: 12, cols: 12, mines: 22 });
  expect(MINESWEEPER_PRESETS.large).toMatchObject({ rows: 16, cols: 16, mines: 40 });

  // 2. Safe first click guarantees 3x3 neighborhood is mine-free and guards flagging before first reveal
  const smallBoard = createMinesweeperBoard({ presetKey: 'small' });
  expect(canRequestFlag(smallBoard, 0)).toEqual({ ok: false, reason: 'needs_first_reveal' });

  const centerIdx = 4 * 9 + 4;
  const openRes = revealCell(smallBoard, centerIdx);
  expect(openRes.kind).toBe('revealed');
  expect(smallBoard.minesPlaced).toBe(true);
  expect(smallBoard.status).toBe('playing');
  const safeZone = [centerIdx, ...getNeighborIndices(smallBoard, centerIdx)];
  for (const idx of safeZone) {
    expect(smallBoard.cells[idx].isMine).toBe(false);
  }
  expect(smallBoard.cells.filter((c) => c.isMine)).toHaveLength(10);

  // 3. Deterministic 4x4 board with 2 mines at indices 14 and 15:
  //    Verify revealing all safe tiles does NOT auto-win; exact-flagging all mines DOES win.
  const winBoard = createMinesweeperBoard({
    customPreset: { key: 'test', label: 'Test', gridLabel: '4×4', rows: 4, cols: 4, mines: 2, clearBonus: 250 },
    maxShields: 3,
  });
  revealCell(winBoard, 0, { presetMineIndices: [14, 15] });
  for (let i = 0; i < 14; i += 1) {
    if (!winBoard.cells[i].isRevealed) {
      revealCell(winBoard, i);
    }
  }
  // All safe cells revealed, but 0 mines flagged -> still playing!
  expect(winBoard.status).toBe('playing');

  // Flag a false safe tile (if hidden) on a fresh deterministic board to test excess flag guard + free unflag win
  const excessBoard = createMinesweeperBoard({
    customPreset: { key: 'test', label: 'Test', gridLabel: '4×4', rows: 4, cols: 4, mines: 2, clearBonus: 250 },
    maxShields: 3,
  });
  // Place mines at [5, 15]; click index 0 so index 14 stays hidden as a safe cell
  revealCell(excessBoard, 0, { presetMineIndices: [5, 15] });
  expect(excessBoard.cells[14].isRevealed).toBe(false);
  expect(excessBoard.cells[14].isMine).toBe(false);

  // Flag safe cell 14 + real mines 5 and 15 -> 3 flags for 2 mines -> NOT a win yet
  expect(applyFlagOutcome(excessBoard, 14, { isCorrect: true }).kind).toBe('flagged');
  expect(applyFlagOutcome(excessBoard, 5, { isCorrect: true }).kind).toBe('flagged');
  const thirdFlag = applyFlagOutcome(excessBoard, 15, { isCorrect: true });
  expect(thirdFlag.kind).toBe('flagged');
  expect(thirdFlag.excessFlags).toBe(true);
  expect(excessBoard.status).toBe('playing');

  // Free unflagging the false flag at 14 immediately satisfies exact-flag win condition!
  const unflagWin = unflagCell(excessBoard, 14);
  expect(unflagWin.kind).toBe('won');
  expect(excessBoard.status).toBe('won');
  expect(computeBoardWinBonus(excessBoard)).toBe(250 + 3 * 50);

  // 4. Wrong flag answer leaves tile covered and deducts shields until 0, then next wrong answer ends game
  const shieldBoard = createMinesweeperBoard({
    customPreset: { key: 'test', label: 'Test', gridLabel: '4×4', rows: 4, cols: 4, mines: 2, clearBonus: 250 },
    maxShields: 2,
  });
  revealCell(shieldBoard, 0, { presetMineIndices: [14, 15] });

  const miss1 = applyFlagOutcome(shieldBoard, 14, { isCorrect: false });
  expect(miss1).toMatchObject({ kind: 'shield_lost', shieldsRemaining: 1 });
  expect(shieldBoard.cells[14].isFlagged).toBe(false);
  expect(shieldBoard.cells[14].isRevealed).toBe(false);

  const miss2 = applyFlagOutcome(shieldBoard, 14, { isCorrect: false });
  expect(miss2).toMatchObject({ kind: 'shield_lost', shieldsRemaining: 0 });
  expect(shieldBoard.status).toBe('playing'); // 0 shields = final warning

  const miss3 = applyFlagOutcome(shieldBoard, 14, { isCorrect: false });
  expect(miss3).toMatchObject({ kind: 'shields_depleted_loss', status: 'lost' });
  expect(shieldBoard.status).toBe('lost');

  // 5. Left-clicking a mine with shields > 0 triggers recovery; correct answer spends shield & seals mine
  const recoveryBoard = createMinesweeperBoard({
    customPreset: { key: 'test', label: 'Test', gridLabel: '4×4', rows: 4, cols: 4, mines: 2, clearBonus: 250 },
    maxShields: 1,
  });
  revealCell(recoveryBoard, 0, { presetMineIndices: [14, 15] });

  const mineHit1 = revealCell(recoveryBoard, 14);
  expect(mineHit1).toMatchObject({ kind: 'mine_hit', cellIndex: 14, canRecover: true });
  expect(recoveryBoard.status).toBe('playing');

  const recoverOk = applyMineRecoveryOutcome(recoveryBoard, 14, { isCorrect: true });
  expect(recoverOk).toMatchObject({ kind: 'recovered', shieldsRemaining: 0 });
  expect(recoveryBoard.cells[14].isFlagged).toBe(true);
  expect(recoveryBoard.cells[14].isRecovered).toBe(true);
  // Sealed mine cannot be accidentally unflagged
  expect(unflagCell(recoveryBoard, 14).kind).toBe('locked_recovered');

  // Now at 0 shields: hitting the remaining mine detonates immediately
  const fatalHit = revealCell(recoveryBoard, 15);
  expect(fatalHit).toMatchObject({ kind: 'detonated', cellIndex: 15, status: 'lost' });
  expect(recoveryBoard.status).toBe('lost');
  expect(recoveryBoard.cells[15].isDetonated).toBe(true);

  // 6. Mine recovery wrong answer detonates immediately even when shields > 0
  const wrongRecoveryBoard = createMinesweeperBoard({
    customPreset: { key: 'test', label: 'Test', gridLabel: '4×4', rows: 4, cols: 4, mines: 2, clearBonus: 250 },
    maxShields: 3,
  });
  revealCell(wrongRecoveryBoard, 0, { presetMineIndices: [14, 15] });
  expect(revealCell(wrongRecoveryBoard, 14).kind).toBe('mine_hit');
  const recoverFail = applyMineRecoveryOutcome(wrongRecoveryBoard, 14, { isCorrect: false });
  expect(recoverFail).toMatchObject({ kind: 'detonated', status: 'lost' });
  expect(wrongRecoveryBoard.status).toBe('lost');

  // 7. Chording works cleanly when adjacent flags match
  const chordBoard = createMinesweeperBoard({
    customPreset: { key: 'test', label: 'Test', gridLabel: '4×4', rows: 4, cols: 4, mines: 1, clearBonus: 250 },
    maxShields: 3,
  });
  // Mine at index 5 (row 1, col 1); clicking 0 reveals just 0 with adjacentMines = 1
  revealCell(chordBoard, 0, { presetMineIndices: [5] });
  expect(chordBoard.cells[0].adjacentMines).toBe(1);
  expect(chordBoard.cells[1].isRevealed).toBe(false);
  applyFlagOutcome(chordBoard, 5, { isCorrect: true }); // wins immediately because only 1 mine!
  expect(chordBoard.status).toBe('won');

  // Two-mine chording test so game stays playing while chording
  const chordBoard2 = createMinesweeperBoard({
    customPreset: { key: 'test', label: 'Test', gridLabel: '4×4', rows: 4, cols: 4, mines: 2, clearBonus: 250 },
    maxShields: 3,
  });
  revealCell(chordBoard2, 0, { presetMineIndices: [5, 15] });
  expect(chordBoard2.cells[0].adjacentMines).toBe(1);
  applyFlagOutcome(chordBoard2, 5, { isCorrect: true });
  const chordRes = chordCell(chordBoard2, 0);
  expect(chordRes.kind).toBe('revealed');
  expect(chordRes.revealedIndices.length).toBeGreaterThan(0);
  expect(chordBoard2.cells[1].isRevealed).toBe(true);
  expect(chordBoard2.cells[4].isRevealed).toBe(true);

  // 8. Partial credit salvaged flag preserves shields and leaves tile covered
  const salvageMsBoard = createMinesweeperBoard({
    customPreset: { key: 'test', label: 'Test', gridLabel: '4×4', rows: 4, cols: 4, mines: 2, clearBonus: 250 },
    maxShields: 2,
  });
  revealCell(salvageMsBoard, 0, { presetMineIndices: [14, 15] });
  const salvageFlag = applyFlagOutcome(salvageMsBoard, 14, { isCorrect: false, salvaged: true });
  expect(salvageFlag).toMatchObject({ kind: 'salvaged', cellIndex: 14, shieldsRemaining: 2 });
  expect(salvageMsBoard.shields).toBe(2);
  expect(salvageMsBoard.cells[14].isFlagged).toBe(false);
});

test('Minesweeper Arcade E2E: presets, right-click question flagging, free unflag, Flag Mode shield loss, and clean run summary', async ({ browser, baseURL }) => {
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
      ? (isFusion ? 'Nuclear fusion' : 'Nuclear fission')
      : (isFusion ? 'Nuclear fission' : 'Nuclear fusion');
    const structInput = page.locator('#sp-structured-input');
    if (await structInput.isVisible()) {
      await expect(structInput).toHaveAttribute('autocomplete', 'off');
      await expect(structInput).toHaveAttribute('name', /^sp-struct-|^qb-struct-/);
      await structInput.fill(targetText);
    } else {
      await page.locator('.ft-mcq-option', { hasText: targetText }).first().click();
    }
    await page.locator('#sp-check-btn').click();
    if (wantCorrect) {
      await expect(page.locator('[data-sp-feedback][data-sp-auto-continue="true"]')).toBeVisible();
      // Auto-closes after the short celebration animation without clicking Continue
      await expect(page.locator('[data-sp-terminal-host]')).toBeHidden();
    } else {
      await expect(page.locator('[data-sp-feedback]')).toBeVisible();
      await page.locator('#sp-next-btn').click();
    }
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

    await teacherPage.locator('#new-class-name').fill('8B Arcade Minesweeper');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8B Arcade Minesweeper');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('sweeper@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Liam K.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Focus class bank on Lesson 5 + add a deterministic custom MCQ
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
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText('Saved class spaced practice bank');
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

    // Student signs in, accepts invite, and launches Minesweeper from the Science Arcade grid
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('sweeper@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="arcade"]').click();

    const minesweeperBtn = studentPage.locator('[data-sp-launch-game="minesweeper"]');
    await expect(minesweeperBtn).toBeVisible();
    await minesweeperBtn.click();

    await expect(studentPage.locator('[data-sp-arcade-shell="minesweeper"]')).toBeVisible();
    await expect(studentPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-arcade-fullscreen]')).toBeVisible();
    const shellRect = await studentPage.locator('[data-sp-arcade-shell="minesweeper"]').boundingBox();
    const vpSize = studentPage.viewportSize();
    expect(shellRect.x).toBe(0);
    expect(shellRect.y).toBe(0);
    expect(Math.round(shellRect.width)).toBe(vpSize.width);
    expect(Math.round(shellRect.height)).toBe(vpSize.height);
    const gridRect = await studentPage.locator('.ms-grid').boundingBox();
    expect(gridRect.y + gridRect.height).toBeLessThanOrEqual(vpSize.height + 2);

    // Rules popover toggles cleanly inside focus mode
    await expect(studentPage.locator('[data-ms-rules-panel]')).toBeHidden();
    await studentPage.locator('[data-ms-rules-toggle]').click();
    await expect(studentPage.locator('[data-ms-rules-panel]')).toBeVisible();
    await studentPage.locator('[data-ms-rules-toggle]').click();
    await expect(studentPage.locator('[data-ms-rules-panel]')).toBeHidden();

    await expect(studentPage.locator('[data-ms-cell]')).toHaveCount(81);
    await expect(studentPage.locator('[data-ms-mines-left]')).toHaveText('10');
    await expect(studentPage.locator('[data-ms-shields]')).toHaveText('3 / 3');

    // Preset switching updates grid dimensions & mine counts cleanly
    await studentPage.locator('[data-ms-preset="medium"]').click();
    await expect(studentPage.locator('[data-ms-cell]')).toHaveCount(144);
    await expect(studentPage.locator('[data-ms-mines-left]')).toHaveText('22');

    await studentPage.locator('[data-ms-preset="large"]').click();
    await expect(studentPage.locator('[data-ms-cell]')).toHaveCount(256);
    await expect(studentPage.locator('[data-ms-mines-left]')).toHaveText('40');

    await studentPage.locator('[data-ms-preset="small"]').click();
    await expect(studentPage.locator('[data-ms-cell]')).toHaveCount(81);
    await expect(studentPage.locator('[data-ms-mines-left]')).toHaveText('10');

    // Right-clicking before first reveal prompts student without opening a question
    await studentPage.locator('[data-ms-cell="0"]').click({ button: 'right' });
    await expect(studentPage.locator('[data-ms-status-bar]')).toContainText('Reveal your first tile');
    await expect(studentPage.locator('[data-sp-terminal-host]')).toBeHidden();

    // Left-click center tile (4,4 -> index 40) for guaranteed safe opening cascade
    await studentPage.locator('[data-ms-cell="40"]').click();
    await expect(studentPage.locator('[data-ms-cell="40"]')).toHaveAttribute('data-state', 'revealed');

    // Find a hidden tile and right-click it -> opens Question Terminal -> answer correctly -> tile flagged!
    const hiddenCell = studentPage.locator('[data-ms-cell][data-state="hidden"]').first();
    const targetIdx = await hiddenCell.getAttribute('data-ms-cell');
    expect(targetIdx).not.toBeNull();
    const targetCell = studentPage.locator(`[data-ms-cell="${targetIdx}"]`);

    await targetCell.click({ button: 'right' });
    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Earn Flag');
    await answerQuestionTerminal(studentPage, true);

    await expect(targetCell).toHaveAttribute('data-state', 'flagged');
    await expect(studentPage.locator('[data-ms-mines-left]')).toHaveText('9');
    await expect(studentPage.locator('[data-sp-game-score]')).not.toHaveText('0 pts');

    // Right-click the flagged tile again -> unflags immediately for free with zero modal!
    await targetCell.click({ button: 'right' });
    await expect(studentPage.locator('[data-sp-terminal-host]')).toBeHidden();
    await expect(targetCell).toHaveAttribute('data-state', 'hidden');
    await expect(studentPage.locator('[data-ms-mines-left]')).toHaveText('10');

    // Switch to Flag Mode (trackpad/touch toggle) -> left-click hidden tile -> answer WRONG -> no flag + lose 1 shield
    await studentPage.locator('button[data-ms-mode="flag"]').click();
    await expect(studentPage.locator('button[data-ms-mode="flag"]')).toHaveAttribute('aria-pressed', 'true');

    await targetCell.click();
    await expect(studentPage.locator('#sp-terminal-title')).toContainText('Earn Flag');
    await answerQuestionTerminal(studentPage, false);

    await expect(targetCell).toHaveAttribute('data-state', 'hidden');
    await expect(studentPage.locator('[data-ms-mines-left]')).toHaveText('10');
    await expect(studentPage.locator('[data-ms-shields]')).toHaveText('2 / 3');

    // End run cleanly -> exits focus mode, session summary shows Minesweeper Complete & zero page errors
    await studentPage.locator('#sp-exit-session-btn').click();
    await expect(studentPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-session-summary="game"]')).toContainText('Minesweeper Complete');
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all([teacherCtx, studentCtx].map((c) => c.close().catch(() => {})));
  }
});
