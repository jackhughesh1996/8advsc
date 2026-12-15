/**
 * Pure Tetris Game Engine (Decoupled from DOM & Canvas)
 *
 * Implements standard 10x20 Tetris with 7-bag randomization, SRS-style wall kicks,
 * ghost preview, Hold piece, and two Science Arcade question mechanics:
 *
 *  1. Row-Clear Gate & Bricking:
 *     - Completing K rows (1..4) pauses the board and asks K questions (1 per row).
 *     - Each correct answer clears its corresponding row.
 *     - Each wrong answer converts that row into permanent solid stone ('brick')
 *       cells that can never be cleared again.
 *
 *  2. Row-Drought Surprise Question & Penalty Drop:
 *     - Going too long without clearing a row (either active play time crossing a
 *       randomized window or placing too many pieces without a clear) triggers a
 *       surprise question while a piece is active.
 *     - Answering correctly lets the player keep full control of their active piece.
 *     - Answering wrongly resets the active piece to unrotated (rotation = 0),
 *       centers it in the middle columns, and automatically hard-drops it into place.
 */

export const BOARD_COLS = 10;
export const BOARD_ROWS = 20;

export const SPEED_PRESETS = {
  relaxed: {
    key: 'relaxed',
    label: 'Relaxed',
    startLevel: 1,
    baseDropMs: 920,
    minDropMs: 160,
    droughtMinMs: 24000,
    droughtMaxMs: 36000,
    droughtMinPieces: 8,
    droughtMaxPieces: 11,
  },
  standard: {
    key: 'standard',
    label: 'Standard',
    startLevel: 1,
    baseDropMs: 720,
    minDropMs: 120,
    droughtMinMs: 20000,
    droughtMaxMs: 32000,
    droughtMinPieces: 7,
    droughtMaxPieces: 10,
  },
  fast: {
    key: 'fast',
    label: 'Fast',
    startLevel: 4,
    baseDropMs: 520,
    minDropMs: 95,
    droughtMinMs: 16000,
    droughtMaxMs: 26000,
    droughtMinPieces: 6,
    droughtMaxPieces: 9,
  },
};

export const SPEED_PRESET_ORDER = ['relaxed', 'standard', 'fast'];

export const PIECE_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

/**
 * Canonical 4x4 or 3x3 rotation states (0 = spawn/unrotated, 1 = CW, 2 = 180, 3 = CCW).
 * Coordinates are [rowOffset, colOffset] relative to the piece's top-left anchor.
 */
export const PIECE_SHAPES = {
  I: [
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 3],
    ],
    [
      [0, 2],
      [1, 2],
      [2, 2],
      [3, 2],
    ],
    [
      [2, 0],
      [2, 1],
      [2, 2],
      [2, 3],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
  ],
  O: [
    [
      [0, 1],
      [0, 2],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [0, 2],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [0, 2],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [0, 2],
      [1, 1],
      [1, 2],
    ],
  ],
  T: [
    [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [1, 2],
      [2, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 1],
    ],
    [
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  ],
  S: [
    [
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
    ],
    [
      [0, 1],
      [1, 1],
      [1, 2],
      [2, 2],
    ],
    [
      [1, 1],
      [1, 2],
      [2, 0],
      [2, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  ],
  Z: [
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 2],
      [1, 1],
      [1, 2],
      [2, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [2, 1],
      [2, 2],
    ],
    [
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
    ],
  ],
  J: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [0, 2],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 0],
      [2, 1],
    ],
  ],
  L: [
    [
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
    ],
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 0],
    ],
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  ],
};

// Standard SRS kick offsets [dRow, dCol]
const JLSTZ_KICKS = {
  '0>1': [
    [0, 0],
    [0, -1],
    [-1, -1],
    [2, 0],
    [2, -1],
  ],
  '1>0': [
    [0, 0],
    [0, 1],
    [1, 1],
    [-2, 0],
    [-2, 1],
  ],
  '1>2': [
    [0, 0],
    [0, 1],
    [1, 1],
    [-2, 0],
    [-2, 1],
  ],
  '2>1': [
    [0, 0],
    [0, -1],
    [-1, -1],
    [2, 0],
    [2, -1],
  ],
  '2>3': [
    [0, 0],
    [0, 1],
    [-1, 1],
    [2, 0],
    [2, 1],
  ],
  '3>2': [
    [0, 0],
    [0, -1],
    [1, -1],
    [-2, 0],
    [-2, -1],
  ],
  '3>0': [
    [0, 0],
    [0, -1],
    [1, -1],
    [-2, 0],
    [-2, -1],
  ],
  '0>3': [
    [0, 0],
    [0, 1],
    [-1, 1],
    [2, 0],
    [2, 1],
  ],
};

const I_KICKS = {
  '0>1': [
    [0, 0],
    [0, -2],
    [0, 1],
    [1, -2],
    [-2, 1],
  ],
  '1>0': [
    [0, 0],
    [0, 2],
    [0, -1],
    [-1, 2],
    [2, -1],
  ],
  '1>2': [
    [0, 0],
    [0, -1],
    [0, 2],
    [-2, -1],
    [1, 2],
  ],
  '2>1': [
    [0, 0],
    [0, 1],
    [0, -2],
    [2, 1],
    [-1, -2],
  ],
  '2>3': [
    [0, 0],
    [0, 2],
    [0, -1],
    [-1, 2],
    [2, -1],
  ],
  '3>2': [
    [0, 0],
    [0, -2],
    [0, 1],
    [1, -2],
    [-2, 1],
  ],
  '3>0': [
    [0, 0],
    [0, 1],
    [0, -2],
    [2, 1],
    [-1, -2],
  ],
  '0>3': [
    [0, 0],
    [0, -1],
    [0, 2],
    [-2, -1],
    [1, 2],
  ],
};

const LINE_CLEAR_BASE_POINTS = [0, 100, 300, 500, 800];

export function createEmptyGrid(rows = BOARD_ROWS, cols = BOARD_COLS) {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
}

function shuffleWithRng(items, rng) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function randRange(min, max, rng) {
  if (max <= min) return min;
  return min + rng() * (max - min);
}

function randIntInclusive(min, max, rng) {
  if (max <= min) return min;
  return Math.floor(min + rng() * (max - min + 1));
}

export function getSpawnPosition(type, cols = BOARD_COLS) {
  // All pieces spawn unrotated (rotation 0) centered in the middle columns.
  // For 4-col shapes (I, O): col 3 centers cols 3..6 (I) or 4..5 (O).
  // For 3-col shapes (T, S, Z, J, L): col 3 centers cols 3..5.
  const col = Math.floor((cols - 4) / 2);
  // I piece's rotation-0 blocks sit on local row 1, so spawn at row -1 so it starts visible at row 0.
  const row = type === 'I' ? -1 : 0;
  return { row, col, rotation: 0 };
}

export function getPieceCells(piece) {
  if (!piece) return [];
  const shapes = PIECE_SHAPES[piece.type];
  if (!shapes) return [];
  const rot = ((piece.rotation % 4) + 4) % 4;
  return shapes[rot].map(([dr, dc]) => ({
    row: piece.row + dr,
    col: piece.col + dc,
  }));
}

export function isValidPosition(grid, piece, rows = BOARD_ROWS, cols = BOARD_COLS) {
  if (!piece) return false;
  const cells = getPieceCells(piece);
  for (const { row, col } of cells) {
    if (col < 0 || col >= cols || row >= rows) {
      return false;
    }
    if (row >= 0 && grid[row][col] !== null) {
      return false;
    }
  }
  return true;
}

export function computeDropIntervalMs(preset, level) {
  const base = preset?.baseDropMs || 720;
  const min = preset?.minDropMs || 120;
  const lvl = Math.max(1, Number(level || 1));
  const scaled = Math.round(base * Math.pow(0.86, lvl - 1));
  return Math.max(min, scaled);
}

export function rollDroughtTargets(preset, rng = Math.random) {
  const minMs = preset?.droughtMinMs ?? 20000;
  const maxMs = preset?.droughtMaxMs ?? 32000;
  const minPcs = preset?.droughtMinPieces ?? 7;
  const maxPcs = preset?.droughtMaxPieces ?? 10;
  return {
    droughtTargetMs: Math.round(randRange(minMs, maxMs, rng)),
    droughtTargetPieces: randIntInclusive(minPcs, maxPcs, rng),
  };
}

export function createTetrisGame({
  presetKey = 'standard',
  rng = Math.random,
  pieceSequence = null,
} = {}) {
  const preset = SPEED_PRESETS[presetKey] || SPEED_PRESETS.standard;
  const grid = createEmptyGrid(BOARD_ROWS, BOARD_COLS);
  const queue = Array.isArray(pieceSequence) && pieceSequence.length > 0 ? pieceSequence.slice() : [];
  const drought = rollDroughtTargets(preset, rng);

  const state = {
    presetKey: preset.key,
    preset,
    rows: BOARD_ROWS,
    cols: BOARD_COLS,
    grid,
    rng,
    bagQueue: queue,
    activePiece: null,
    holdType: null,
    holdUsedThisTurn: false,
    status: 'playing', // 'playing' | 'pending_rows' | 'pending_drought' | 'gameover'
    pendingRowIndices: [],
    linesCleared: 0,
    rowsBricked: 0,
    level: preset.startLevel,
    gamePoints: 0,
    piecesLocked: 0,
    droughtElapsedMs: 0,
    piecesSinceClear: 0,
    droughtTargetMs: drought.droughtTargetMs,
    droughtTargetPieces: drought.droughtTargetPieces,
    droughtCount: 0,
    lastEvent: null,
  };

  ensureQueueDepth(state, 7);
  spawnNextPiece(state);
  return state;
}

function ensureQueueDepth(state, minCount = 5) {
  while (state.bagQueue.length < minCount) {
    state.bagQueue.push(...shuffleWithRng(PIECE_TYPES, state.rng));
  }
}

export function getNextQueue(state, count = 3) {
  ensureQueueDepth(state, count);
  return state.bagQueue.slice(0, count);
}

export function spawnNextPiece(state, forcedType = null) {
  ensureQueueDepth(state, 5);
  const type = forcedType || state.bagQueue.shift();
  ensureQueueDepth(state, 5);
  const pos = getSpawnPosition(type, state.cols);
  const candidate = { type, row: pos.row, col: pos.col, rotation: 0 };
  state.holdUsedThisTurn = false;

  if (!isValidPosition(state.grid, candidate, state.rows, state.cols)) {
    state.activePiece = candidate;
    state.status = 'gameover';
    return { ok: false, gameOver: true };
  }

  state.activePiece = candidate;
  if (state.status !== 'pending_rows' && state.status !== 'pending_drought') {
    state.status = 'playing';
  }
  return { ok: true, gameOver: false, piece: candidate };
}

export function movePiece(state, dRow, dCol) {
  if (state.status !== 'playing' || !state.activePiece) return false;
  const candidate = {
    ...state.activePiece,
    row: state.activePiece.row + dRow,
    col: state.activePiece.col + dCol,
  };
  if (!isValidPosition(state.grid, candidate, state.rows, state.cols)) {
    return false;
  }
  state.activePiece = candidate;
  return true;
}

export function rotatePiece(state, direction = 1) {
  if (state.status !== 'playing' || !state.activePiece) return false;
  const piece = state.activePiece;
  if (piece.type === 'O') return true;
  const fromRot = ((piece.rotation % 4) + 4) % 4;
  const toRot = (((fromRot + (direction >= 0 ? 1 : -1)) % 4) + 4) % 4;
  const key = `${fromRot}>${toRot}`;
  const kicks = piece.type === 'I' ? I_KICKS[key] : JLSTZ_KICKS[key];
  const tests = kicks || [[0, 0]];

  for (const [dr, dc] of tests) {
    const candidate = {
      ...piece,
      rotation: toRot,
      row: piece.row + dr,
      col: piece.col + dc,
    };
    if (isValidPosition(state.grid, candidate, state.rows, state.cols)) {
      state.activePiece = candidate;
      return true;
    }
  }
  return false;
}

export function getGhostPiece(state) {
  if (!state.activePiece) return null;
  const ghost = { ...state.activePiece };
  while (
    isValidPosition(
      state.grid,
      { ...ghost, row: ghost.row + 1 },
      state.rows,
      state.cols
    )
  ) {
    ghost.row += 1;
  }
  return ghost;
}

export function holdActivePiece(state) {
  if (state.status !== 'playing' || !state.activePiece || state.holdUsedThisTurn) {
    return false;
  }
  const currentType = state.activePiece.type;
  const prevHold = state.holdType;
  state.holdType = currentType;
  const spawnRes = spawnNextPiece(state, prevHold || null);
  state.holdUsedThisTurn = true;
  return spawnRes.ok;
}

/**
 * Finds all full, clearable rows (every cell occupied AND none is a permanent brick).
 * Returns indices sorted from bottom to top (highest row index first) so students
 * see and resolve rows naturally from bottom upward.
 */
export function findCompletedClearableRows(grid, cols = BOARD_COLS) {
  const full = [];
  for (let r = grid.length - 1; r >= 0; r -= 1) {
    const row = grid[r];
    if (!row || row.length < cols) continue;
    let isClearableFull = true;
    for (let c = 0; c < cols; c += 1) {
      const cell = row[c];
      if (!cell || cell.kind === 'brick') {
        isClearableFull = false;
        break;
      }
    }
    if (isClearableFull) {
      full.push(r);
    }
  }
  return full;
}

export function lockActivePiece(state) {
  if (!state.activePiece) {
    return { kind: 'noop' };
  }
  const piece = state.activePiece;
  const cells = getPieceCells(piece);
  let toppedOut = false;

  for (const { row, col } of cells) {
    if (row < 0) {
      toppedOut = true;
      continue;
    }
    if (row < state.rows && col >= 0 && col < state.cols) {
      state.grid[row][col] = { type: piece.type, kind: 'block' };
    }
  }

  state.activePiece = null;
  state.piecesLocked += 1;
  state.piecesSinceClear += 1;

  const completedRows = findCompletedClearableRows(state.grid, state.cols);
  if (completedRows.length > 0) {
    state.status = 'pending_rows';
    state.pendingRowIndices = completedRows;
    return {
      kind: 'rows_pending',
      rowIndices: completedRows.slice(),
      questionCount: completedRows.length,
    };
  }

  if (toppedOut) {
    state.status = 'gameover';
    return { kind: 'gameover' };
  }

  const spawn = spawnNextPiece(state);
  if (spawn.gameOver) {
    return { kind: 'gameover' };
  }

  // Check if piece-count drought threshold was just crossed right after spawning next piece
  if (shouldTriggerDrought(state)) {
    state.status = 'pending_drought';
    state.droughtCount += 1;
    return {
      kind: 'drought_triggered',
      reason: 'pieces',
      activePiece: state.activePiece,
    };
  }

  return { kind: 'locked', nextPiece: state.activePiece };
}

export function hardDropPiece(state) {
  if (state.status !== 'playing' || !state.activePiece) {
    return { kind: 'noop', droppedRows: 0 };
  }
  let droppedRows = 0;
  while (movePiece(state, 1, 0)) {
    droppedRows += 1;
  }
  state.gamePoints += droppedRows * 2;
  const lockRes = lockActivePiece(state);
  return { ...lockRes, droppedRows };
}

export function stepGravity(state) {
  if (state.status !== 'playing' || !state.activePiece) {
    return { kind: 'noop' };
  }
  if (movePiece(state, 1, 0)) {
    return { kind: 'moved' };
  }
  return lockActivePiece(state);
}

/**
 * Resolves the pending row-clear question outcomes (1 outcome per completed row).
 *  - outcomes[i] === true  -> clears pendingRowIndices[i]
 *  - outcomes[i] === false -> turns pendingRowIndices[i] into permanent stone bricks
 */
export function resolvePendingRows(state, outcomes = []) {
  if (state.status !== 'pending_rows' || state.pendingRowIndices.length === 0) {
    return { kind: 'noop', clearedCount: 0, salvagedCount: 0, brickedCount: 0, linePoints: 0 };
  }

  const rowIndices = state.pendingRowIndices.slice();
  const rowsToClear = new Set();
  const rowsToSalvage = new Set();
  const rowsToBrick = [];

  for (let i = 0; i < rowIndices.length; i += 1) {
    const rowIdx = rowIndices[i];
    const outcome = outcomes[i];
    const isCorrect = Boolean(outcome?.isCorrect ?? outcome);
    const isSalvaged = !isCorrect && Boolean(typeof outcome === 'object' && outcome?.salvaged);
    if (isCorrect) {
      rowsToClear.add(rowIdx);
    } else if (isSalvaged) {
      rowsToSalvage.add(rowIdx);
    } else {
      rowsToBrick.push(rowIdx);
    }
  }

  // First convert any full-miss rows into permanent brick rows
  for (const r of rowsToBrick) {
    if (r >= 0 && r < state.rows) {
      for (let c = 0; c < state.cols; c += 1) {
        state.grid[r][c] = { type: 'BRICK', kind: 'brick' };
      }
    }
  }

  // Remove cleared and salvaged rows and shift everything above downward
  const clearedCount = rowsToClear.size;
  const salvagedCount = rowsToSalvage.size;
  const removedCount = clearedCount + salvagedCount;
  const brickedCount = rowsToBrick.length;

  if (removedCount > 0) {
    const remainingRows = state.grid.filter((_, idx) => !rowsToClear.has(idx) && !rowsToSalvage.has(idx));
    const freshTopRows = Array.from({ length: removedCount }, () =>
      Array.from({ length: state.cols }, () => null)
    );
    state.grid = [...freshTopRows, ...remainingRows];
  }

  state.pendingRowIndices = [];
  state.linesCleared += clearedCount;
  state.rowsBricked += brickedCount;

  const basePts = LINE_CLEAR_BASE_POINTS[Math.min(4, clearedCount)] || 0;
  const linePoints = basePts * state.level;
  state.gamePoints += linePoints;

  // Level rises every 10 cleared rows above starting level
  state.level = Math.max(
    state.preset.startLevel,
    state.preset.startLevel + Math.floor(state.linesCleared / 10)
  );

  // Clearing at least 1 row resets the drought clock and piece counter
  if (clearedCount > 0) {
    resetDroughtTracker(state);
  }

  state.status = 'playing';
  const spawn = spawnNextPiece(state);
  if (spawn.gameOver) {
    return {
      kind: 'gameover',
      clearedCount,
      salvagedCount,
      brickedCount,
      linePoints,
    };
  }

  return {
    kind: 'resolved',
    clearedCount,
    salvagedCount,
    brickedCount,
    linePoints,
  };
}

export function shatterBottomBrickedRow(state) {
  if (!state || !Array.isArray(state.grid)) {
    return { shattered: false, rowIndex: -1, bonusPoints: 0 };
  }
  for (let r = state.grid.length - 1; r >= 0; r -= 1) {
    const row = state.grid[r];
    if (Array.isArray(row) && row.some((cell) => cell?.kind === 'brick' || cell?.type === 'BRICK')) {
      state.grid.splice(r, 1);
      state.grid.unshift(Array.from({ length: state.cols || row.length }, () => null));
      state.gamePoints = (state.gamePoints || 0) + 75;
      state.brickedRowsShattered = (state.brickedRowsShattered || 0) + 1;
      return { shattered: true, rowIndex: r, bonusPoints: 75 };
    }
  }
  return { shattered: false, rowIndex: -1, bonusPoints: 0 };
}

export function resetDroughtTracker(state) {
  const nextTargets = rollDroughtTargets(state.preset, state.rng);
  state.droughtElapsedMs = 0;
  state.piecesSinceClear = 0;
  state.droughtTargetMs = nextTargets.droughtTargetMs;
  state.droughtTargetPieces = nextTargets.droughtTargetPieces;
}

export function shouldTriggerDrought(state) {
  if (state.status !== 'playing' || !state.activePiece) return false;
  return (
    state.droughtElapsedMs >= state.droughtTargetMs ||
    state.piecesSinceClear >= state.droughtTargetPieces
  );
}

/**
 * Advances active play drought clock. Only called while actively playing (never while paused or in a modal).
 */
export function advanceDroughtClock(state, deltaMs) {
  if (state.status !== 'playing' || !state.activePiece) {
    return { triggered: false };
  }
  const dt = Math.max(0, Number(deltaMs || 0));
  state.droughtElapsedMs += dt;
  if (shouldTriggerDrought(state)) {
    state.status = 'pending_drought';
    state.droughtCount += 1;
    return {
      triggered: true,
      reason: state.droughtElapsedMs >= state.droughtTargetMs ? 'time' : 'pieces',
      activePiece: state.activePiece,
    };
  }
  return { triggered: false };
}

/**
 * Resolves a Row-Drought surprise question:
 *  - Correct: reset drought tracker and keep active piece intact where it was.
 *  - Wrong: reset active piece to unrotated (rotation = 0), center it horizontally
 *           in the middle of the board, and automatically drop & lock it straight down!
 */
export function resolveDroughtQuestion(state, { isCorrect = false } = {}) {
  if (state.status !== 'pending_drought') {
    return { kind: 'noop' };
  }

  resetDroughtTracker(state);

  if (isCorrect) {
    state.status = 'playing';
    return {
      kind: 'survived',
      activePiece: state.activePiece,
    };
  }

  // Wrong answer -> automatically place the current block unrotated in the middle!
  const pieceType = state.activePiece?.type;
  if (!pieceType) {
    state.status = 'playing';
    return { kind: 'noop' };
  }

  const middleSpawn = getSpawnPosition(pieceType, state.cols);
  const middlePiece = {
    type: pieceType,
    row: middleSpawn.row,
    col: middleSpawn.col,
    rotation: 0,
  };

  if (!isValidPosition(state.grid, middlePiece, state.rows, state.cols)) {
    state.activePiece = middlePiece;
    state.status = 'gameover';
    return {
      kind: 'penalty_gameover',
      placedPiece: middlePiece,
    };
  }

  // Drop straight down in the middle while unrotated
  while (
    isValidPosition(
      state.grid,
      { ...middlePiece, row: middlePiece.row + 1 },
      state.rows,
      state.cols
    )
  ) {
    middlePiece.row += 1;
  }

  state.activePiece = middlePiece;
  state.status = 'playing';
  const placedCells = getPieceCells(middlePiece);
  const lockRes = lockActivePiece(state);

  if (lockRes.kind === 'rows_pending') {
    return {
      kind: 'penalty_rows_pending',
      placedPiece: middlePiece,
      placedCells,
      rowIndices: lockRes.rowIndices,
      questionCount: lockRes.questionCount,
    };
  }

  if (lockRes.kind === 'gameover') {
    return {
      kind: 'penalty_gameover',
      placedPiece: middlePiece,
      placedCells,
    };
  }

  return {
    kind: 'penalty_placed',
    placedPiece: middlePiece,
    placedCells,
  };
}

export function getDroughtStatus(state) {
  const timeRatio = state.droughtTargetMs > 0 ? state.droughtElapsedMs / state.droughtTargetMs : 0;
  const pieceRatio =
    state.droughtTargetPieces > 0 ? state.piecesSinceClear / state.droughtTargetPieces : 0;
  // Use preset minimum thresholds so the bar gives an honest visual cue without spoiling the exact random trigger second
  const graceMs = state.preset?.droughtMinMs || 20000;
  const gracePieces = state.preset?.droughtMinPieces || 7;
  const displayProgress = Math.min(
    1,
    Math.max(state.droughtElapsedMs / graceMs, state.piecesSinceClear / gracePieces)
  );
  const rawRatio = Math.max(timeRatio, pieceRatio);
  let level = 'calm';
  let label = 'Safe';
  if (displayProgress >= 0.9 || rawRatio >= 0.85) {
    level = 'imminent';
    label = 'Question soon';
  } else if (displayProgress >= 0.55) {
    level = 'rising';
    label = 'Clear a row soon';
  }
  return {
    elapsedSec: Math.floor(state.droughtElapsedMs / 1000),
    piecesSinceClear: state.piecesSinceClear,
    displayProgress,
    level,
    label,
  };
}
