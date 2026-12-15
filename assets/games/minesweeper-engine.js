/**
 * Pure Minesweeper Game Engine for the Science Arcade
 *
 * Implements classic Minesweeper mechanics adapted for question-gated flagging:
 *  - Three board presets: Small (9×9, 10 mines), Medium (12×12, 22 mines), Large (16×16, 40 mines)
 *  - Safe first reveal (first tile + 3×3 neighborhood guaranteed mine-free)
 *  - Flood-fill zero reveal & satisfied-number chording
 *  - Exact-flag win condition: every mine flagged with zero false flags
 *  - Life shields: wrong flag answer spends 1 shield (no flag placed); left-clicking a mine
 *    allows a recovery question that spends 1 shield and seals the mine if answered correctly.
 *    Reaching 0 shields leaves a final warning; losing a shield at 0 ends the board.
 */

export const DEFAULT_MAX_SHIELDS = 3;

export const MINESWEEPER_PRESETS = {
  small: {
    key: 'small',
    label: 'Small',
    gridLabel: '9×9',
    rows: 9,
    cols: 9,
    mines: 10,
    clearBonus: 250,
  },
  medium: {
    key: 'medium',
    label: 'Medium',
    gridLabel: '12×12',
    rows: 12,
    cols: 12,
    mines: 22,
    clearBonus: 450,
  },
  large: {
    key: 'large',
    label: 'Large',
    gridLabel: '16×16',
    rows: 16,
    cols: 16,
    mines: 40,
    clearBonus: 750,
  },
};

export const PRESET_ORDER = ['small', 'medium', 'large'];

export function getPresetConfig(presetKey = 'small') {
  return MINESWEEPER_PRESETS[presetKey] || MINESWEEPER_PRESETS.small;
}

export function createMinesweeperBoard({
  presetKey = 'small',
  maxShields = DEFAULT_MAX_SHIELDS,
  customPreset = null,
} = {}) {
  const preset = customPreset || getPresetConfig(presetKey);
  const rows = Math.max(3, Number(preset.rows || 9));
  const cols = Math.max(3, Number(preset.cols || 9));
  const totalCells = rows * cols;
  const totalMines = Math.max(1, Math.min(totalCells - 1, Number(preset.mines || 10)));
  const shields = Math.max(0, Number(maxShields ?? DEFAULT_MAX_SHIELDS));

  const cells = new Array(totalCells);
  for (let i = 0; i < totalCells; i += 1) {
    cells[i] = {
      index: i,
      row: Math.floor(i / cols),
      col: i % cols,
      isMine: false,
      adjacentMines: 0,
      isRevealed: false,
      isFlagged: false,
      isDetonated: false,
      isRecovered: false,
    };
  }

  return {
    presetKey: preset.key || 'small',
    presetLabel: preset.label || 'Small',
    gridLabel: preset.gridLabel || `${cols}×${rows}`,
    clearBonus: Number(preset.clearBonus || 250),
    rows,
    cols,
    totalMines,
    totalSafeCount: totalCells - totalMines,
    status: 'ready', // 'ready' | 'playing' | 'won' | 'lost'
    minesPlaced: false,
    shields,
    maxShields: shields,
    flagCount: 0,
    revealedSafeCount: 0,
    cells,
  };
}

export function getNeighborIndices(board, index) {
  const { rows, cols } = board;
  const row = Math.floor(index / cols);
  const col = index % cols;
  const neighbors = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const nr = row + dr;
      const nc = col + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        neighbors.push(nr * cols + nc);
      }
    }
  }
  return neighbors;
}

function recomputeCounts(board) {
  let flags = 0;
  let revealedSafe = 0;
  for (let i = 0; i < board.cells.length; i += 1) {
    const c = board.cells[i];
    if (c.isFlagged) flags += 1;
    if (c.isRevealed && !c.isMine) revealedSafe += 1;
  }
  board.flagCount = flags;
  board.revealedSafeCount = revealedSafe;
}

export function getFlagAudit(board) {
  let flaggedMines = 0;
  let falseFlags = 0;
  for (let i = 0; i < board.cells.length; i += 1) {
    const c = board.cells[i];
    if (!c.isFlagged) continue;
    if (c.isMine) flaggedMines += 1;
    else falseFlags += 1;
  }
  return {
    flaggedMines,
    falseFlags,
    totalFlags: flaggedMines + falseFlags,
    remainingMinesToFlag: board.totalMines - (flaggedMines + falseFlags),
    isExactWin:
      board.minesPlaced && flaggedMines === board.totalMines && falseFlags === 0,
  };
}

export function placeMinesForFirstClick(
  board,
  safeIndex,
  { rng = Math.random, presetMineIndices = null } = {}
) {
  if (board.minesPlaced) return board;

  const totalCells = board.cells.length;
  let chosenMines = [];

  if (Array.isArray(presetMineIndices) && presetMineIndices.length > 0) {
    const unique = new Set();
    for (const idx of presetMineIndices) {
      if (Number.isInteger(idx) && idx >= 0 && idx < totalCells && idx !== safeIndex) {
        unique.add(idx);
      }
    }
    chosenMines = Array.from(unique);
    board.totalMines = chosenMines.length;
    board.totalSafeCount = totalCells - board.totalMines;
  } else {
    const safeZone = new Set([safeIndex, ...getNeighborIndices(board, safeIndex)]);
    let candidates = [];
    for (let i = 0; i < totalCells; i += 1) {
      if (!safeZone.has(i)) candidates.push(i);
    }
    if (candidates.length < board.totalMines) {
      candidates = [];
      for (let i = 0; i < totalCells; i += 1) {
        if (i !== safeIndex) candidates.push(i);
      }
    }
    // Fisher-Yates shuffle
    for (let i = candidates.length - 1; i > 0; i -= 1) {
      const r = Math.min(0.999999, Math.max(0, Number(rng())));
      const j = Math.floor(r * (i + 1));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }
    chosenMines = candidates.slice(0, board.totalMines);
  }

  for (const idx of chosenMines) {
    board.cells[idx].isMine = true;
  }

  for (let i = 0; i < totalCells; i += 1) {
    if (board.cells[i].isMine) {
      board.cells[i].adjacentMines = 0;
      continue;
    }
    const neighbors = getNeighborIndices(board, i);
    let count = 0;
    for (let k = 0; k < neighbors.length; k += 1) {
      if (board.cells[neighbors[k]].isMine) count += 1;
    }
    board.cells[i].adjacentMines = count;
  }

  board.minesPlaced = true;
  board.status = 'playing';
  return board;
}

function floodRevealSafeFrom(board, startIndices) {
  const queue = [];
  const revealedIndices = [];
  const seen = new Set();

  for (const idx of startIndices) {
    const cell = board.cells[idx];
    if (!cell || cell.isRevealed || cell.isFlagged || cell.isMine) continue;
    if (seen.has(idx)) continue;
    seen.add(idx);
    queue.push(idx);
  }

  while (queue.length > 0) {
    const currentIdx = queue.shift();
    const cell = board.cells[currentIdx];
    if (!cell || cell.isRevealed || cell.isFlagged || cell.isMine) continue;
    cell.isRevealed = true;
    revealedIndices.push(currentIdx);

    if (cell.adjacentMines === 0) {
      const neighbors = getNeighborIndices(board, currentIdx);
      for (let i = 0; i < neighbors.length; i += 1) {
        const nIdx = neighbors[i];
        if (seen.has(nIdx)) continue;
        const nCell = board.cells[nIdx];
        if (nCell && !nCell.isRevealed && !nCell.isFlagged && !nCell.isMine) {
          seen.add(nIdx);
          queue.push(nIdx);
        }
      }
    }
  }

  recomputeCounts(board);
  return revealedIndices;
}

function finalizeWin(board) {
  board.status = 'won';
  // Reveal all remaining unflagged safe cells so the completed board looks clean
  for (let i = 0; i < board.cells.length; i += 1) {
    const c = board.cells[i];
    if (!c.isMine && !c.isRevealed) {
      c.isRevealed = true;
    }
  }
  recomputeCounts(board);
}

export function finalizeLoss(board, detonatedIndex = -1) {
  board.status = 'lost';
  for (let i = 0; i < board.cells.length; i += 1) {
    const c = board.cells[i];
    if (i === detonatedIndex) {
      c.isDetonated = true;
      c.isRevealed = true;
    } else if (c.isMine && !c.isFlagged) {
      c.isRevealed = true;
    }
  }
  recomputeCounts(board);
}

export function revealCell(board, index, opts = {}) {
  if (board.status === 'won' || board.status === 'lost') {
    return { kind: 'ignored', reason: 'ended' };
  }
  const cell = board.cells[index];
  if (!cell || cell.isRevealed || cell.isFlagged) {
    return { kind: 'ignored', reason: 'unavailable' };
  }

  if (!board.minesPlaced) {
    placeMinesForFirstClick(board, index, opts);
  }

  if (cell.isMine) {
    if (board.shields > 0) {
      return {
        kind: 'mine_hit',
        cellIndex: index,
        canRecover: true,
        shieldsRemaining: board.shields,
      };
    }
    finalizeLoss(board, index);
    return {
      kind: 'detonated',
      cellIndex: index,
      status: 'lost',
      shieldsRemaining: 0,
    };
  }

  const revealedIndices = floodRevealSafeFrom(board, [index]);
  return {
    kind: 'revealed',
    cellIndex: index,
    revealedIndices,
  };
}

export function chordCell(board, index) {
  if (board.status !== 'playing') {
    return { kind: 'ignored', reason: 'not_playing' };
  }
  const cell = board.cells[index];
  if (!cell || !cell.isRevealed || cell.adjacentMines <= 0) {
    return { kind: 'ignored', reason: 'not_chordable' };
  }

  const neighbors = getNeighborIndices(board, index);
  let flaggedNeighbors = 0;
  const hiddenUnflagged = [];

  for (let i = 0; i < neighbors.length; i += 1) {
    const nCell = board.cells[neighbors[i]];
    if (nCell.isFlagged) {
      flaggedNeighbors += 1;
    } else if (!nCell.isRevealed) {
      hiddenUnflagged.push(neighbors[i]);
    }
  }

  if (flaggedNeighbors !== cell.adjacentMines || hiddenUnflagged.length === 0) {
    return { kind: 'ignored', reason: 'flag_mismatch' };
  }

  const safeTargets = [];
  let firstMineIdx = -1;
  for (let i = 0; i < hiddenUnflagged.length; i += 1) {
    const idx = hiddenUnflagged[i];
    if (board.cells[idx].isMine) {
      if (firstMineIdx === -1) firstMineIdx = idx;
    } else {
      safeTargets.push(idx);
    }
  }

  const revealedIndices = safeTargets.length > 0 ? floodRevealSafeFrom(board, safeTargets) : [];

  if (firstMineIdx !== -1) {
    if (board.shields > 0) {
      return {
        kind: 'mine_hit',
        cellIndex: firstMineIdx,
        canRecover: true,
        fromChord: true,
        revealedIndices,
        shieldsRemaining: board.shields,
      };
    }
    finalizeLoss(board, firstMineIdx);
    return {
      kind: 'detonated',
      cellIndex: firstMineIdx,
      status: 'lost',
      fromChord: true,
      revealedIndices,
      shieldsRemaining: 0,
    };
  }

  return {
    kind: 'revealed',
    cellIndex: index,
    fromChord: true,
    revealedIndices,
  };
}

export function canRequestFlag(board, index) {
  if (board.status === 'won' || board.status === 'lost') {
    return { ok: false, reason: 'ended' };
  }
  if (!board.minesPlaced) {
    return { ok: false, reason: 'needs_first_reveal' };
  }
  const cell = board.cells[index];
  if (!cell) return { ok: false, reason: 'invalid' };
  if (cell.isRevealed) return { ok: false, reason: 'already_revealed' };
  if (cell.isFlagged) return { ok: false, reason: 'already_flagged' };
  return { ok: true };
}

export function applyFlagOutcome(board, index, { isCorrect, salvaged = false }) {
  const check = canRequestFlag(board, index);
  if (!check.ok) {
    return { kind: 'ignored', reason: check.reason };
  }
  const cell = board.cells[index];

  if (isCorrect) {
    cell.isFlagged = true;
    recomputeCounts(board);
    const audit = getFlagAudit(board);
    if (audit.isExactWin) {
      finalizeWin(board);
      return {
        kind: 'won',
        cellIndex: index,
        shieldsRemaining: board.shields,
      };
    }
    return {
      kind: 'flagged',
      cellIndex: index,
      excessFlags: audit.totalFlags > board.totalMines,
      remainingMinesToFlag: audit.remainingMinesToFlag,
    };
  }

  if (salvaged) {
    return {
      kind: 'salvaged',
      cellIndex: index,
      shieldsRemaining: board.shields,
    };
  }

  // Incorrect answer on flag attempt: no flag placed, tile remains covered, loses a life shield
  if (board.shields > 0) {
    board.shields -= 1;
    return {
      kind: 'shield_lost',
      cellIndex: index,
      shieldsRemaining: board.shields,
    };
  }

  // Already at 0 shields -> game over
  finalizeLoss(board, -1);
  return {
    kind: 'shields_depleted_loss',
    cellIndex: index,
    status: 'lost',
    shieldsRemaining: 0,
  };
}

export function unflagCell(board, index) {
  if (board.status !== 'playing') {
    return { kind: 'ignored', reason: 'not_playing' };
  }
  const cell = board.cells[index];
  if (!cell || !cell.isFlagged || cell.isRevealed) {
    return { kind: 'ignored', reason: 'not_flagged' };
  }
  if (cell.isRecovered) {
    return { kind: 'locked_recovered', cellIndex: index };
  }

  cell.isFlagged = false;
  recomputeCounts(board);
  const audit = getFlagAudit(board);
  if (audit.isExactWin) {
    finalizeWin(board);
    return {
      kind: 'won',
      cellIndex: index,
      shieldsRemaining: board.shields,
    };
  }
  return {
    kind: 'unflagged',
    cellIndex: index,
    excessFlags: audit.totalFlags > board.totalMines,
    remainingMinesToFlag: audit.remainingMinesToFlag,
  };
}

export function applyMineRecoveryOutcome(board, index, { isCorrect }) {
  if (board.status !== 'playing') {
    return { kind: 'ignored', reason: 'not_playing' };
  }
  const cell = board.cells[index];
  if (!cell || !cell.isMine || cell.isRevealed || cell.isFlagged) {
    return { kind: 'ignored', reason: 'invalid_mine' };
  }

  if (isCorrect && board.shields > 0) {
    board.shields -= 1;
    cell.isFlagged = true;
    cell.isRecovered = true;
    recomputeCounts(board);
    const audit = getFlagAudit(board);
    if (audit.isExactWin) {
      finalizeWin(board);
      return {
        kind: 'recovered_and_won',
        cellIndex: index,
        shieldsRemaining: board.shields,
      };
    }
    return {
      kind: 'recovered',
      cellIndex: index,
      shieldsRemaining: board.shields,
      excessFlags: audit.totalFlags > board.totalMines,
    };
  }

  finalizeLoss(board, index);
  return {
    kind: 'detonated',
    cellIndex: index,
    status: 'lost',
    shieldsRemaining: board.shields,
  };
}

export function computeBoardWinBonus(board) {
  const base = Number(board.clearBonus || 250);
  const shieldBonus = Math.max(0, Number(board.shields || 0)) * 50;
  return base + shieldBonus;
}
