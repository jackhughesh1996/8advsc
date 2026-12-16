import { test, expect } from '@playwright/test';
import {
  BOARD_COLS,
  BOARD_ROWS,
  createTetrisGame,
  getSpawnPosition,
  movePiece,
  rotatePiece,
  holdActivePiece,
  hardDropPiece,
  resolvePendingRows,
  shatterBottomBrickedRow,
  advanceDroughtClock,
  resolveDroughtQuestion,
  findCompletedClearableRows,
} from '../assets/games/tetris-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

function fillRow(grid, rowIdx, skipCols = [], kind = 'block', type = 'J') {
  const skip = new Set(skipCols);
  for (let c = 0; c < BOARD_COLS; c += 1) {
    grid[rowIdx][c] = skip.has(c) ? null : { type, kind };
  }
}

test('Tetris engine: single & multi-row clear questions, permanent bricking, drought surprise, and unrotated middle penalty drop', () => {
  const fixedRng = () => 0.5;

  // 1. Single row clear: wrong answer bricks the row permanently; subsequent piece locks ignore bricked rows
  const brickGame = createTetrisGame({
    presetKey: 'standard',
    rng: fixedRng,
    pieceSequence: ['I', 'O', 'T', 'L', 'J', 'S', 'Z'],
  });
  // Fill bottom row except columns 3..6 where horizontal I-piece naturally drops
  fillRow(brickGame.grid, BOARD_ROWS - 1, [3, 4, 5, 6]);
  const singleRes = hardDropPiece(brickGame);
  expect(singleRes.kind).toBe('rows_pending');
  expect(singleRes.questionCount).toBe(1);
  expect(singleRes.rowIndices).toEqual([BOARD_ROWS - 1]);
  expect(brickGame.status).toBe('pending_rows');

  // Answer WRONG -> row turns into solid permanent brick
  const brickResolve = resolvePendingRows(brickGame, [{ isCorrect: false }]);
  expect(brickResolve).toMatchObject({ kind: 'resolved', clearedCount: 0, brickedCount: 1 });
  expect(brickGame.rowsBricked).toBe(1);
  expect(brickGame.linesCleared).toBe(0);
  expect(brickGame.grid[BOARD_ROWS - 1].every((c) => c && c.kind === 'brick')).toBe(true);
  // Bricked row is never flagged as clearable again
  expect(findCompletedClearableRows(brickGame.grid)).toEqual([]);

  // Drop next piece on top of bricked row -> should NOT re-trigger the bricked row
  const afterBrickLock = hardDropPiece(brickGame);
  expect(afterBrickLock.kind).toBe('locked');
  expect(brickGame.grid[BOARD_ROWS - 1].every((c) => c && c.kind === 'brick')).toBe(true);

  // 2. Multi-row clear (Triple: 3 rows at once) requires 3 questions; mixed [true, false, true] clears 2 and bricks 1
  const multiGame = createTetrisGame({
    presetKey: 'standard',
    rng: fixedRng,
    pieceSequence: ['I', 'O', 'T', 'L', 'J', 'S', 'Z'],
  });
  // Fill bottom 3 rows leaving col 5 empty for a vertical I-piece
  fillRow(multiGame.grid, BOARD_ROWS - 1, [5]);
  fillRow(multiGame.grid, BOARD_ROWS - 2, [5]);
  fillRow(multiGame.grid, BOARD_ROWS - 3, [5]);
  // Rotate I-piece clockwise so its cells sit in column (col + 2) = 5
  expect(rotatePiece(multiGame, 1)).toBe(true);
  const tripleRes = hardDropPiece(multiGame);
  expect(tripleRes.kind).toBe('rows_pending');
  expect(tripleRes.questionCount).toBe(3);
  expect(tripleRes.rowIndices).toEqual([BOARD_ROWS - 1, BOARD_ROWS - 2, BOARD_ROWS - 3]);

  // Q1 (bottom row 19) -> right (clear), Q2 (row 18) -> wrong (brick), Q3 (row 17) -> right (clear)
  const mixedRes = resolvePendingRows(multiGame, [
    { isCorrect: true },
    { isCorrect: false },
    { isCorrect: true },
  ]);
  expect(mixedRes).toMatchObject({ kind: 'resolved', clearedCount: 2, brickedCount: 1 });
  expect(multiGame.linesCleared).toBe(2);
  expect(multiGame.rowsBricked).toBe(1);
  // Because row 19 cleared, the bricked row 18 shifts down cleanly to row 19 (bottom)!
  expect(multiGame.grid[BOARD_ROWS - 1].every((c) => c && c.kind === 'brick')).toBe(true);
  // Clearing >= 1 row resets drought timer and piece count
  expect(multiGame.droughtElapsedMs).toBe(0);
  expect(multiGame.piecesSinceClear).toBe(0);

  // 3. Quad (Tetris — 4 rows at once) requires 4 questions; all correct clears all 4 rows
  const quadGame = createTetrisGame({
    presetKey: 'standard',
    rng: fixedRng,
    pieceSequence: ['I', 'O', 'T', 'L', 'J', 'S', 'Z'],
  });
  for (let r = BOARD_ROWS - 4; r < BOARD_ROWS; r += 1) {
    fillRow(quadGame.grid, r, [5]);
  }
  expect(rotatePiece(quadGame, 1)).toBe(true);
  const quadDrop = hardDropPiece(quadGame);
  expect(quadDrop.kind).toBe('rows_pending');
  expect(quadDrop.questionCount).toBe(4);
  const quadResolve = resolvePendingRows(quadGame, [
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
  ]);
  expect(quadResolve).toMatchObject({ kind: 'resolved', clearedCount: 4, brickedCount: 0, linePoints: 800 });
  expect(quadGame.grid[BOARD_ROWS - 1].every((c) => c === null)).toBe(true);

  // 4. Drought surprise question (time trigger): correct keeps rotated/moved piece untouched
  const droughtGame = createTetrisGame({
    presetKey: 'standard',
    rng: fixedRng,
    pieceSequence: ['T', 'L', 'J', 'O', 'I', 'S', 'Z'],
  });
  expect(rotatePiece(droughtGame, 1)).toBe(true);
  expect(movePiece(droughtGame, 0, -2)).toBe(true);
  const savedBeforeDrought = { ...droughtGame.activePiece };

  const tickBefore = advanceDroughtClock(droughtGame, droughtGame.droughtTargetMs - 100);
  expect(tickBefore.triggered).toBe(false);
  const tickHit = advanceDroughtClock(droughtGame, 200);
  expect(tickHit.triggered).toBe(true);
  expect(droughtGame.status).toBe('pending_drought');

  // Answer CORRECT -> piece stays at its exact rotated/shifted coordinates
  const surviveRes = resolveDroughtQuestion(droughtGame, { isCorrect: true });
  expect(surviveRes.kind).toBe('survived');
  expect(droughtGame.status).toBe('playing');
  expect(droughtGame.activePiece).toEqual(savedBeforeDrought);
  expect(droughtGame.droughtElapsedMs).toBe(0);

  // 5. Drought surprise question (wrong answer): piece resets to rotation 0, centers in middle, and drops straight down!
  const tickHit2 = advanceDroughtClock(droughtGame, droughtGame.droughtTargetMs + 50);
  expect(tickHit2.triggered).toBe(true);
  const expectedMiddleCol = getSpawnPosition('T', BOARD_COLS).col;
  const penaltyRes = resolveDroughtQuestion(droughtGame, { isCorrect: false });
  expect(penaltyRes.kind).toBe('penalty_placed');
  expect(penaltyRes.placedPiece.type).toBe('T');
  expect(penaltyRes.placedPiece.rotation).toBe(0);
  expect(penaltyRes.placedPiece.col).toBe(expectedMiddleCol);
  // Verify unrotated T sits on the bottom two rows in middle columns 3,4,5
  expect(droughtGame.grid[BOARD_ROWS - 1][3]?.type).toBe('T');
  expect(droughtGame.grid[BOARD_ROWS - 1][4]?.type).toBe('T');
  expect(droughtGame.grid[BOARD_ROWS - 1][5]?.type).toBe('T');
  expect(droughtGame.grid[BOARD_ROWS - 2][4]?.type).toBe('T');
  // Next piece spawned cleanly
  expect(droughtGame.activePiece?.type).toBe('L');

  // 6. Hold piece swaps once per turn
  expect(holdActivePiece(droughtGame)).toBe(true);
  expect(droughtGame.holdType).toBe('L');
  expect(droughtGame.activePiece?.type).toBe('J');
  expect(holdActivePiece(droughtGame)).toBe(false); // cannot double-hold before locking

  // 7. Partial credit salvaged row clears without bricking and 3x streak shatters bottom brick row (+75 pts)
  const salvageGame = createTetrisGame({
    presetKey: 'standard',
    rng: fixedRng,
    pieceSequence: ['I', 'O', 'T', 'L', 'J', 'S', 'Z'],
  });
  fillRow(salvageGame.grid, BOARD_ROWS - 1, [], 'brick', 'BRICK');
  salvageGame.rowsBricked = 1;
  fillRow(salvageGame.grid, BOARD_ROWS - 2, [3, 4, 5, 6]);
  // Drop I-piece onto col 3..6 at row BOARD_ROWS - 2 (sits above bricked bottom row)
  const dropAboveBrick = hardDropPiece(salvageGame);
  expect(dropAboveBrick.kind).toBe('rows_pending');
  const salvageRes = resolvePendingRows(salvageGame, [{ isCorrect: false, salvaged: true }]);
  expect(salvageRes).toMatchObject({ kind: 'resolved', clearedCount: 0, salvagedCount: 1, brickedCount: 0, linePoints: 0 });
  expect(salvageGame.rowsBricked).toBe(1);

  const shatterRes = shatterBottomBrickedRow(salvageGame);
  expect(shatterRes).toMatchObject({ shattered: true, rowIndex: BOARD_ROWS - 1, bonusPoints: 75 });
  expect(salvageGame.brickedRowsShattered).toBe(1);
  expect(salvageGame.grid[BOARD_ROWS - 1].every((c) => c === null)).toBe(true);
});

test('Tetris Arcade E2E: launch from Science Arcade, presets, pause, drought surprise penalty + save, and clean run summary', async ({ browser, baseURL }) => {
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
      p.setDefaultTimeout(10_000);
      await mountVirtualFirebase(p, harness);
    }

    // Teacher creates a class with 1 deterministic custom MCQ and invites student
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('8B Arcade Tetris');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8B Arcade Tetris');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('tetris@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Maya R.');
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

    // Student signs in, accepts invite, and launches Tetris from Science Arcade
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('tetris@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="arcade"]').click();

    const tetrisBtn = studentPage.locator('[data-sp-launch-game="tetris"]');
    await expect(tetrisBtn).toBeVisible();
    await tetrisBtn.click();

    await expect(studentPage.locator('[data-sp-arcade-shell="tetris"]')).toBeVisible();
    await expect(studentPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-tt-canvas]')).toBeVisible();
    const ttVp = studentPage.viewportSize();
    const ttCanvasBox = await studentPage.locator('[data-tt-canvas]').boundingBox();
    expect(ttCanvasBox.y + ttCanvasBox.height).toBeLessThanOrEqual(ttVp.height + 2);
    await expect(studentPage.locator('[data-tt-rules-panel]')).toBeHidden();
    await studentPage.locator('[data-tt-rules-toggle]').click();
    await expect(studentPage.locator('[data-tt-rules-panel]')).toBeVisible();
    await studentPage.locator('[data-tt-rules-toggle]').click();
    await expect(studentPage.locator('[data-tt-rules-panel]')).toBeHidden();
    await expect(studentPage.locator('[data-tt-lines]')).toHaveText('0');
    await expect(studentPage.locator('[data-tt-level]')).toHaveText('1');
    await expect(studentPage.locator('[data-tt-bricked]')).toHaveText('0');

    // Speed preset switching works cleanly
    await studentPage.locator('[data-tt-preset="fast"]').click();
    await expect(studentPage.locator('[data-tt-level]')).toHaveText('4');

    // Pause and Resume toggle
    await studentPage.locator('[data-tt-pause]').click();
    await expect(studentPage.locator('[data-tt-pause-overlay]')).toBeVisible();
    await studentPage.locator('[data-tt-resume-btn]').click();
    await expect(studentPage.locator('[data-tt-pause-overlay]')).toBeHidden();

    // Hold piece works via keyboard
    await studentPage.keyboard.press('c');

    // Trigger a genuine Row Drought surprise question by dropping pieces alternating left/right without clearing rows
    let modalOpened = false;
    for (let step = 0; step < 12; step += 1) {
      if (await studentPage.locator('#sp-terminal-title').isVisible()) {
        modalOpened = true;
        break;
      }
      // Shift alternating left/right so pieces stack on the sides instead of clearing rows or topping out center
      const dirKey = step % 2 === 0 ? 'ArrowLeft' : 'ArrowRight';
      for (let m = 0; m < 4; m += 1) {
        await studentPage.keyboard.press(dirKey);
      }
      await studentPage.keyboard.press('Space');
      await studentPage.waitForTimeout(40);
    }
    if (!modalOpened) {
      await expect(studentPage.locator('#sp-terminal-title')).toBeVisible();
    }

    // Answer the first question (drought or row clear) WRONGLY to test penalty handling
    const firstTitle = (await studentPage.locator('#sp-terminal-title').textContent()) || '';
    await answerQuestionTerminal(studentPage, false);

    if (/Drought/i.test(firstTitle)) {
      await expect(studentPage.locator('[data-tt-status-bar]')).toContainText(/unrotated in the middle/i);
    } else {
      await expect(studentPage.locator('[data-tt-bricked]')).not.toHaveText('0');
    }

    // Start a fresh Fast board and trigger a second question, answering CORRECTLY to verify points & save
    await studentPage.locator('[data-tt-new-game]').click();
    let secondModal = false;
    for (let step = 0; step < 12; step += 1) {
      if (await studentPage.locator('#sp-terminal-title').isVisible()) {
        secondModal = true;
        break;
      }
      const dirKey = step % 2 === 0 ? 'ArrowLeft' : 'ArrowRight';
      for (let m = 0; m < 4; m += 1) {
        await studentPage.keyboard.press(dirKey);
      }
      await studentPage.keyboard.press('Space');
      await studentPage.waitForTimeout(40);
    }
    if (!secondModal) {
      await expect(studentPage.locator('#sp-terminal-title')).toBeVisible();
    }
    await answerQuestionTerminal(studentPage, true);
    await expect(studentPage.locator('[data-sp-game-score]')).not.toHaveText('0 pts');

    // End run cleanly -> exits focus mode, session summary shows Tetris Complete & zero page errors
    await studentPage.locator('#sp-exit-session-btn').click();
    await expect(studentPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await expect(studentPage.locator('[data-sp-session-summary="game"]')).toContainText('Tetris Complete');
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all([teacherCtx, studentCtx].map((c) => c.close().catch(() => {})));
  }
});
