/**
 * Pac-Man — Headless Classic Neon Arcade Simulation Engine
 *
 * Pure deterministic state + physics for a classic symmetrical 28x31 maze:
 *  - 4 distinct ghost personalities (Blinky, Pinky, Inky, Clyde) with Scatter,
 *    Chase, Frightened, and Eaten (eyes returning to house) state machines
 *  - Smooth turn-buffered corridor navigation & side warp tunnels
 *  - Bonus level fruits appearing after 70 and 170 dots eaten
 *  - Spaced-practice Science Question hooks:
 *      1. Power Pellets -> Correct activates Frightened Mode; Wrong triggers 4s Surge
 *      2. Ghost Rescue -> 1 Rescue Shield per life; Correct escapes & repels ghosts
 *      3. Level Clear -> Correct awards scaled Level Bonus + extra life up to 4 max
 */

export const MAZE_COLS = 28;
export const MAZE_ROWS = 31;
export const TILE_SIZE = 24;
export const ARENA_WIDTH = MAZE_COLS * TILE_SIZE; // 672
export const ARENA_HEIGHT = MAZE_ROWS * TILE_SIZE; // 744

export const INITIAL_LIVES = 3;
export const MAX_LIVES = 4;
export const DOT_POINTS = 10;
export const POWER_PELLET_POINTS = 50;
export const GHOST_CHOMP_SCORES = [200, 400, 800, 1600];

export const RESCUE_INVULN_SEC = 2.5;
export const SURGE_DURATION_SEC = 4.0;
export const SURGE_SPEED_MULT = 1.16;
export const DEFAULT_RADAR_CHECK_SEC = 30;
export const RADAR_CHECK_BONUS_POINTS = 75;
export const RADAR_BOOST_SEC = 5.0;

export const TUNNEL_ROW = 14;
export const GHOST_GATE_ROW = 12;
export const GHOST_EXIT_TARGET = { x: 14.0, y: 11.5 };
export const GHOST_HOUSE_CENTER = { x: 14.0, y: 14.5 };
export const PLAYER_SPAWN = { x: 14.0, y: 23.5 };
export const FRUIT_SPAWN = { x: 14.0, y: 17.5 };

export const FRUITS = [
  { id: 'cherry', label: 'Cherry', points: 100, color: '#ef4444' },
  { id: 'strawberry', label: 'Strawberry', points: 300, color: '#f43f5e' },
  { id: 'orange', label: 'Orange', points: 500, color: '#fb923c' },
  { id: 'apple', label: 'Apple', points: 700, color: '#22c55e' },
  { id: 'melon', label: 'Melon', points: 1000, color: '#4ade80' },
  { id: 'galaxian', label: 'Galaxian', points: 2000, color: '#38bdf8' },
  { id: 'bell', label: 'Bell', points: 3000, color: '#facc15' },
  { id: 'key', label: 'Key', points: 5000, color: '#a5f3fc' },
];

export const GHOST_DEFS = [
  {
    id: 'blinky',
    name: 'Blinky',
    color: '#ef4444',
    scatterTarget: { col: 25, row: -2 },
    spawn: { x: 14.0, y: 11.5 },
    dir: 'left',
    initialMode: 'scatter',
    releaseDelaySec: 0,
    releaseDotThreshold: 0,
  },
  {
    id: 'pinky',
    name: 'Pinky',
    color: '#f472b6',
    scatterTarget: { col: 2, row: -2 },
    spawn: { x: 14.0, y: 14.5 },
    dir: 'down',
    initialMode: 'in_house',
    releaseDelaySec: 0.6,
    releaseDotThreshold: 0,
  },
  {
    id: 'inky',
    name: 'Inky',
    color: '#38bdf8',
    scatterTarget: { col: 27, row: 31 },
    spawn: { x: 12.0, y: 14.5 },
    dir: 'up',
    initialMode: 'in_house',
    releaseDelaySec: 3.5,
    releaseDotThreshold: 22,
  },
  {
    id: 'clyde',
    name: 'Clyde',
    color: '#fb923c',
    scatterTarget: { col: 0, row: 31 },
    spawn: { x: 16.0, y: 14.5 },
    dir: 'up',
    initialMode: 'in_house',
    releaseDelaySec: 7.0,
    releaseDotThreshold: 50,
  },
];

// Classic 28-col left-half mirrored into 28x31 symmetrical arcade maze:
// '#' = neon wall, '.' = dot, 'o' = power pellet, ' ' = empty corridor,
// 'T' = warp tunnel corridor, '-' = ghost house gate, 'G' = ghost house interior,
// 'X' = recessed cabinet exterior void
const MAZE_HALF_ROWS = [
  '##############', // 00
  '#............#', // 01
  '#.####.#####.#', // 02
  '#o####.#####.#', // 03
  '#.####.#####.#', // 04
  '#.............', // 05
  '#.####.##.####', // 06
  '#.####.##.####', // 07
  '#......##....#', // 08
  '######.##### #', // 09
  'XXXXX#.##### #', // 10
  'XXXXX#.#      ', // 11
  'XXXXX#.# ###--', // 12
  '######.# #GGG#', // 13
  'TTTTTT.  #GGG#', // 14 (warp tunnel row)
  '######.# #GGG#', // 15
  'XXXXX#.# #####', // 16
  'XXXXX#.#      ', // 17
  'XXXXX#.# #####', // 18
  '######.# #####', // 19
  '#............#', // 20
  '#.####.#####.#', // 21
  '#.####.#####.#', // 22
  '#o..##....... ', // 23 (Pac-Man spawn gap at cols 13..14)
  '###.##.##.####', // 24
  '###.##.##.####', // 25
  '#......##....#', // 26
  '#.##########.#', // 27
  '#.##########.#', // 28
  '#.............', // 29
  '##############', // 30
];

export const BASE_MAZE_ROWS = MAZE_HALF_ROWS.map((half) => {
  const mirrored = half.split('').reverse().join('');
  return `${half}${mirrored}`;
});

export const DIR_VECTORS = {
  up: { dx: 0, dy: -1 },
  left: { dx: -1, dy: 0 },
  down: { dx: 0, dy: 1 },
  right: { dx: 1, dy: 0 },
};

export const OPPOSITE_DIR = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

const DIR_PRIORITY = ['up', 'left', 'down', 'right'];

export function getLevelProfile(level = 1) {
  const lv = Math.max(1, Math.floor(Number(level || 1)));
  const playerSpeed = Number((8.3 + Math.min(2.3, (lv - 1) * 0.28)).toFixed(2));
  const ghostSpeed = Number((7.2 + Math.min(2.9, (lv - 1) * 0.34)).toFixed(2));
  const frightenedSpeed = Number((4.5 + Math.min(1.5, (lv - 1) * 0.16)).toFixed(2));
  const eatenSpeed = 14.5;
  const frightenedSec = Number(Math.max(3.0, 8.2 - (lv - 1) * 0.65).toFixed(2));
  const fruitSpec = FRUITS[(lv - 1) % FRUITS.length];

  const modeWaves =
    lv === 1
      ? [
          { mode: 'scatter', sec: 7 },
          { mode: 'chase', sec: 20 },
          { mode: 'scatter', sec: 7 },
          { mode: 'chase', sec: 20 },
          { mode: 'scatter', sec: 5 },
          { mode: 'chase', sec: Infinity },
        ]
      : [
          { mode: 'scatter', sec: 5 },
          { mode: 'chase', sec: 22 },
          { mode: 'scatter', sec: 5 },
          { mode: 'chase', sec: 22 },
          { mode: 'scatter', sec: 4 },
          { mode: 'chase', sec: Infinity },
        ];

  return {
    level: lv,
    playerSpeed,
    ghostSpeed,
    frightenedSpeed,
    eatenSpeed,
    frightenedSec,
    fruitSpec,
    modeWaves,
  };
}

function buildMazeGrid() {
  const tiles = [];
  let totalDots = 0;
  let totalPellets = 0;

  for (let r = 0; r < MAZE_ROWS; r += 1) {
    const rowStr = BASE_MAZE_ROWS[r];
    const row = [];
    for (let c = 0; c < MAZE_COLS; c += 1) {
      const ch = rowStr[c];
      if (ch === '.') totalDots += 1;
      else if (ch === 'o') totalPellets += 1;
      row.push(ch);
    }
    tiles.push(row);
  }

  return { tiles, totalDots, totalPellets };
}

export function getTileChar(tiles, col, row) {
  if (row < 0 || row >= MAZE_ROWS) return '#';
  if (col < 0 || col >= MAZE_COLS) {
    return row === TUNNEL_ROW ? 'T' : '#';
  }
  return tiles[row][col];
}

export function isWalkableForPlayer(tiles, col, row) {
  if (row === TUNNEL_ROW && (col < 0 || col >= MAZE_COLS)) return true;
  const ch = getTileChar(tiles, col, row);
  return ch === '.' || ch === 'o' || ch === ' ' || ch === 'T';
}

export function isWalkableForGhost(tiles, col, row, { allowGate = false, allowHouse = false } = {}) {
  if (row === TUNNEL_ROW && (col < 0 || col >= MAZE_COLS)) return true;
  const ch = getTileChar(tiles, col, row);
  if (ch === '.' || ch === 'o' || ch === ' ' || ch === 'T') return true;
  if (allowGate && ch === '-') return true;
  if (allowHouse && ch === 'G') return true;
  return false;
}

function createGhostInstances() {
  return GHOST_DEFS.map((def) => ({
    id: def.id,
    name: def.name,
    color: def.color,
    scatterTarget: { ...def.scatterTarget },
    x: def.spawn.x,
    y: def.spawn.y,
    dir: def.dir,
    mode: def.initialMode,
    releaseDelaySec: def.releaseDelaySec,
    releaseDotThreshold: def.releaseDotThreshold,
    reverseQueued: false,
    housePhase: 0,
    lastDecisionKey: '',
  }));
}

function resetPositions(game) {
  game.player.x = PLAYER_SPAWN.x;
  game.player.y = PLAYER_SPAWN.y;
  game.player.dir = 'left';
  game.player.nextDir = 'left';
  game.player.mouthPhase = 0;

  game.ghosts = createGhostInstances();
  game.waveIndex = 0;
  game.waveTimerSec = getLevelProfile(game.level).modeWaves[0].sec;
  game.globalGhostMode = getLevelProfile(game.level).modeWaves[0].mode;
  game.frightenedSec = 0;
  game.frightenedCombo = 0;
  game.surgeSec = 0;
  game.levelElapsedSec = 0;
}

export function createPacmanGame({
  radarCheckSec = DEFAULT_RADAR_CHECK_SEC,
  rng = Math.random,
} = {}) {
  const { tiles, totalDots, totalPellets } = buildMazeGrid();
  const profile = getLevelProfile(1);
  const parsedRadarSec = Number(radarCheckSec);
  const cleanRadarCheckSec =
    Number.isFinite(parsedRadarSec) && parsedRadarSec >= 0 ? parsedRadarSec : DEFAULT_RADAR_CHECK_SEC;

  const game = {
    rng: typeof rng === 'function' ? rng : Math.random,
    status: 'ready', // 'ready' | 'playing' | 'power_pellet_pending' | 'ghost_rescue_pending' | 'radar_check_pending' | 'dying' | 'level_clear_pending' | 'gameover'
    level: 1,
    lives: INITIAL_LIVES,
    rescueShieldReady: true,
    tiles,
    initialDotsCount: totalDots + totalPellets,
    dotsRemaining: totalDots + totalPellets,
    dotsEatenThisLevel: 0,
    dotsEatenTotal: 0,
    ghostsEatenTotal: 0,
    levelsCleared: 0,
    gamePoints: 0,
    questionsAnswered: 0,
    questionsCorrect: 0,
    streak: 0,
    bestStreak: 0,
    radarCheckSec: cleanRadarCheckSec,
    sinceLastCheckSec: 0,

    readyTimerSec: 1.25,
    dyingTimerSec: 0,
    hitStopSec: 0,
    levelElapsedSec: 0,
    waveIndex: 0,
    waveTimerSec: profile.modeWaves[0].sec,
    globalGhostMode: profile.modeWaves[0].mode,
    frightenedSec: 0,
    frightenedCombo: 0,
    surgeSec: 0,

    fruit: null,
    fruitSpawnedStages: 0,

    player: {
      x: PLAYER_SPAWN.x,
      y: PLAYER_SPAWN.y,
      dir: 'left',
      nextDir: 'left',
      mouthPhase: 0,
      invulnSec: 0,
    },

    ghosts: createGhostInstances(),
  };

  return game;
}

function wrapHorizontal(x) {
  let next = x;
  while (next < 0) next += MAZE_COLS;
  while (next >= MAZE_COLS) next -= MAZE_COLS;
  return next;
}

function wrapDeltaX(fromX, toX) {
  let dx = toX - fromX;
  if (dx > MAZE_COLS / 2) dx -= MAZE_COLS;
  if (dx < -MAZE_COLS / 2) dx += MAZE_COLS;
  return dx;
}

function stepPlayerMovement(game, dt) {
  const profile = getLevelProfile(game.level);
  const p = game.player;
  const speed = profile.playerSpeed;
  const maxStep = speed * dt;

  // Handle instant 180-degree reversal
  if (p.nextDir && p.nextDir === OPPOSITE_DIR[p.dir]) {
    p.dir = p.nextDir;
  }

  const curCol = Math.floor(wrapHorizontal(p.x));
  const curRow = Math.floor(p.y);
  const centerX = curCol + 0.5;
  const centerY = curRow + 0.5;

  // Turn buffering for perpendicular turns near tile center
  if (p.nextDir && p.nextDir !== p.dir && p.nextDir !== OPPOSITE_DIR[p.dir]) {
    const vec = DIR_VECTORS[p.nextDir];
    const isHorizTurn = vec.dx !== 0;
    const axisDist = isHorizTurn ? Math.abs(p.y - centerY) : Math.abs(p.x - centerX);

    if (axisDist <= 0.34 && isWalkableForPlayer(game.tiles, curCol + vec.dx, curRow + vec.dy)) {
      if (isHorizTurn) {
        p.y = centerY;
      } else {
        p.x = centerX;
      }
      p.dir = p.nextDir;
    }
  }

  const activeVec = DIR_VECTORS[p.dir];
  let moved = false;

  if (activeVec.dx !== 0) {
    // Keep vertically centered on the corridor
    p.y = curRow + 0.5;
    const dirSign = activeVec.dx;
    const nextCol = curCol + dirSign;
    const canAdvanceNext = isWalkableForPlayer(game.tiles, nextCol, curRow);
    const targetStopX = curCol + 0.5;

    if (!canAdvanceNext && ((dirSign > 0 && p.x >= targetStopX) || (dirSign < 0 && p.x <= targetStopX))) {
      p.x = targetStopX;
    } else {
      let nextX = p.x + dirSign * maxStep;
      if (!canAdvanceNext) {
        if (dirSign > 0 && nextX > targetStopX) nextX = targetStopX;
        if (dirSign < 0 && nextX < targetStopX) nextX = targetStopX;
      }
      moved = Math.abs(nextX - p.x) > 0.0001;
      p.x = wrapHorizontal(nextX);
    }
  } else if (activeVec.dy !== 0) {
    p.x = curCol + 0.5;
    const dirSign = activeVec.dy;
    const nextRow = curRow + dirSign;
    const canAdvanceNext = isWalkableForPlayer(game.tiles, curCol, nextRow);
    const targetStopY = curRow + 0.5;

    if (!canAdvanceNext && ((dirSign > 0 && p.y >= targetStopY) || (dirSign < 0 && p.y <= targetStopY))) {
      p.y = targetStopY;
    } else {
      let nextY = p.y + dirSign * maxStep;
      if (!canAdvanceNext) {
        if (dirSign > 0 && nextY > targetStopY) nextY = targetStopY;
        if (dirSign < 0 && nextY < targetStopY) nextY = targetStopY;
      }
      moved = Math.abs(nextY - p.y) > 0.0001;
      p.y = nextY;
    }
  }

  if (moved) {
    p.mouthPhase = (p.mouthPhase + dt * 11.5) % (Math.PI * 2);
  }
}

function getGhostChaseTarget(game, ghost) {
  const pacCol = Math.floor(wrapHorizontal(game.player.x));
  const pacRow = Math.floor(game.player.y);
  const pacVec = DIR_VECTORS[game.player.dir] || DIR_VECTORS.left;

  if (ghost.id === 'blinky') {
    return { col: pacCol, row: pacRow };
  }

  if (ghost.id === 'pinky') {
    return {
      col: pacCol + pacVec.dx * 4,
      row: pacRow + pacVec.dy * 4,
    };
  }

  if (ghost.id === 'inky') {
    const pivotCol = pacCol + pacVec.dx * 2;
    const pivotRow = pacRow + pacVec.dy * 2;
    const blinky = game.ghosts.find((g) => g.id === 'blinky') || ghost;
    const bCol = Math.floor(wrapHorizontal(blinky.x));
    const bRow = Math.floor(blinky.y);
    return {
      col: pivotCol + (pivotCol - bCol),
      row: pivotRow + (pivotRow - bRow),
    };
  }

  // Clyde: chases when >= 8 tiles away, retreats to bottom-left corner when close
  const dx = wrapDeltaX(ghost.x, game.player.x);
  const dy = game.player.y - ghost.y;
  const distSq = dx * dx + dy * dy;
  if (distSq >= 64) {
    return { col: pacCol, row: pacRow };
  }
  return { ...ghost.scatterTarget };
}

function chooseGhostDirectionAtTile(game, ghost, tileCol, tileRow) {
  const isEaten = ghost.mode === 'eaten';
  const isFrightened = ghost.mode === 'frightened';
  const opp = OPPOSITE_DIR[ghost.dir];

  const valid = [];
  for (const dirName of DIR_PRIORITY) {
    if (dirName === opp && !ghost.reverseQueued) continue;
    const vec = DIR_VECTORS[dirName];
    const nextCol = tileCol + vec.dx;
    const nextRow = tileRow + vec.dy;
    // Prevent non-eaten ghosts from re-entering the ghost house downward through the gate
    if (!isEaten && tileRow === 11 && (tileCol === 13 || tileCol === 14) && dirName === 'down') {
      continue;
    }
    if (isWalkableForGhost(game.tiles, nextCol, nextRow, { allowGate: isEaten, allowHouse: isEaten })) {
      valid.push(dirName);
    }
  }

  if (valid.length === 0) {
    // Fallback: allow reverse if cornered
    const revVec = DIR_VECTORS[opp];
    if (
      revVec &&
      isWalkableForGhost(game.tiles, tileCol + revVec.dx, tileRow + revVec.dy, {
        allowGate: isEaten,
        allowHouse: isEaten,
      })
    ) {
      return opp;
    }
    return ghost.dir;
  }

  if (isFrightened) {
    const idx = Math.floor(game.rng() * valid.length) % valid.length;
    return valid[idx];
  }

  const target = isEaten
    ? { col: 13.5, row: 11.5 }
    : ghost.mode === 'scatter'
      ? ghost.scatterTarget
      : getGhostChaseTarget(game, ghost);

  let bestDir = valid[0];
  let bestDistSq = Infinity;

  for (const dirName of valid) {
    const vec = DIR_VECTORS[dirName];
    const nCol = tileCol + vec.dx + 0.5;
    const nRow = tileRow + vec.dy + 0.5;
    const dx = nCol - target.col;
    const dy = nRow - target.row;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestDir = dirName;
    }
  }

  return bestDir;
}

function stepSingleGhost(game, ghost, dt, profile) {
  if (ghost.mode === 'in_house') {
    // Gentle vertical bob inside the pen until released
    ghost.housePhase += dt * 4.2;
    const baseSpawn = GHOST_DEFS.find((d) => d.id === ghost.id)?.spawn || GHOST_HOUSE_CENTER;
    ghost.y = baseSpawn.y + Math.sin(ghost.housePhase) * 0.22;
    if (
      game.levelElapsedSec >= ghost.releaseDelaySec ||
      game.dotsEatenThisLevel >= ghost.releaseDotThreshold
    ) {
      ghost.mode = 'leaving_house';
    }
    return;
  }

  if (ghost.mode === 'leaving_house') {
    const exitSpeed = 4.8 * dt;
    // Align X to center 14.0, then move up to y = 11.5
    if (Math.abs(ghost.x - GHOST_EXIT_TARGET.x) > 0.04) {
      const signX = ghost.x < GHOST_EXIT_TARGET.x ? 1 : -1;
      ghost.dir = signX > 0 ? 'right' : 'left';
      ghost.x += signX * exitSpeed;
      if (Math.abs(ghost.x - GHOST_EXIT_TARGET.x) <= 0.06) {
        ghost.x = GHOST_EXIT_TARGET.x;
      }
      return;
    }
    ghost.x = GHOST_EXIT_TARGET.x;
    ghost.dir = 'up';
    ghost.y -= exitSpeed;
    if (ghost.y <= GHOST_EXIT_TARGET.y) {
      ghost.y = GHOST_EXIT_TARGET.y;
      ghost.dir = 'left';
      ghost.lastDecisionKey = '';
      ghost.mode = game.frightenedSec > 0 ? 'frightened' : game.globalGhostMode;
    }
    return;
  }

  // Handle eaten ghost entering the gate
  if (ghost.mode === 'eaten') {
    if (Math.abs(ghost.x - GHOST_EXIT_TARGET.x) < 0.35 && ghost.y >= 11.2 && ghost.y <= 14.6) {
      ghost.x = GHOST_HOUSE_CENTER.x;
      ghost.dir = 'down';
      ghost.y += profile.eatenSpeed * 0.65 * dt;
      if (ghost.y >= GHOST_HOUSE_CENTER.y) {
        ghost.y = GHOST_HOUSE_CENTER.y;
        ghost.mode = 'leaving_house';
        ghost.lastDecisionKey = '';
      }
      return;
    }
  }

  const tileRow = Math.floor(ghost.y);
  const tileCol = Math.floor(wrapHorizontal(ghost.x));
  const inTunnel = tileRow === TUNNEL_ROW && (tileCol <= 4 || tileCol >= MAZE_COLS - 5);

  let baseSpeed = profile.ghostSpeed;
  if (ghost.mode === 'frightened') {
    baseSpeed = profile.frightenedSpeed;
  } else if (ghost.mode === 'eaten') {
    baseSpeed = profile.eatenSpeed;
  } else {
    if (game.surgeSec > 0) baseSpeed *= SURGE_SPEED_MULT;
    if (inTunnel) baseSpeed *= 0.68;
  }

  if (ghost.reverseQueued && ghost.mode !== 'eaten') {
    ghost.dir = OPPOSITE_DIR[ghost.dir] || ghost.dir;
    ghost.reverseQueued = false;
    ghost.lastDecisionKey = '';
  }

  let remaining = baseSpeed * dt;
  let guard = 0;

  while (remaining > 0.0001 && guard < 4) {
    guard += 1;
    const cCol = Math.floor(wrapHorizontal(ghost.x));
    const cRow = Math.floor(ghost.y);
    const centerX = cCol + 0.5;
    const centerY = cRow + 0.5;
    const vec = DIR_VECTORS[ghost.dir] || DIR_VECTORS.left;

    const distToCenter =
      vec.dx !== 0
        ? (centerX - ghost.x) * vec.dx
        : (centerY - ghost.y) * vec.dy;

    if (distToCenter > 0 && distToCenter <= remaining) {
      ghost.x = wrapHorizontal(centerX);
      ghost.y = centerY;
      remaining -= distToCenter;

      const key = `${cCol},${cRow}`;
      if (ghost.lastDecisionKey !== key) {
        ghost.lastDecisionKey = key;
        ghost.dir = chooseGhostDirectionAtTile(game, ghost, cCol, cRow);
      }
    } else {
      const nextVec = DIR_VECTORS[ghost.dir] || DIR_VECTORS.left;
      const stepX = nextVec.dx * remaining;
      const stepY = nextVec.dy * remaining;
      const candX = wrapHorizontal(ghost.x + stepX);
      const candY = ghost.y + stepY;

      const nCol = Math.floor(candX);
      const nRow = Math.floor(candY);
      const canMove = isWalkableForGhost(game.tiles, nCol, nRow, {
        allowGate: ghost.mode === 'eaten',
        allowHouse: ghost.mode === 'eaten',
      });

      if (!canMove) {
        ghost.x = wrapHorizontal(centerX);
        ghost.y = centerY;
        ghost.lastDecisionKey = `${cCol},${cRow}`;
        ghost.dir = chooseGhostDirectionAtTile(game, ghost, cCol, cRow);
        break;
      }

      // Also ensure decision runs if ghost starts directly on tile center
      const onCenter = Math.abs(ghost.x - centerX) < 0.05 && Math.abs(ghost.y - centerY) < 0.05;
      const centerKey = `${cCol},${cRow}`;
      if (onCenter && ghost.lastDecisionKey !== centerKey) {
        ghost.lastDecisionKey = centerKey;
        ghost.dir = chooseGhostDirectionAtTile(game, ghost, cCol, cRow);
        continue;
      }

      ghost.x = candX;
      ghost.y = candY;
      remaining = 0;
    }
  }
}

export function stepPacman(game, dtRaw, input = {}) {
  if (!game) return { status: 'gameover', events: [] };
  const events = [];
  const dt = Math.min(0.05, Math.max(0, Number(dtRaw || 0)));

  if (input.nextDir && DIR_VECTORS[input.nextDir]) {
    game.player.nextDir = input.nextDir;
  }

  if (game.status === 'ready') {
    // Allow immediate start on first manual directional input or timer expiry
    if (input.hasManualInput) {
      game.readyTimerSec = 0;
      game.status = 'playing';
      events.push({ type: 'round_started', level: game.level });
    } else {
      game.readyTimerSec -= dt;
      if (game.readyTimerSec <= 0) {
        game.readyTimerSec = 0;
        game.status = 'playing';
        events.push({ type: 'round_started', level: game.level });
      }
      return { status: game.status, events };
    }
  }

  if (game.status === 'dying') {
    game.dyingTimerSec -= dt;
    if (game.dyingTimerSec <= 0) {
      game.lives = Math.max(0, game.lives - 1);
      if (game.lives <= 0) {
        game.status = 'gameover';
        events.push({ type: 'gameover', level: game.level, score: game.gamePoints });
      } else {
        game.rescueShieldReady = true;
        resetPositions(game);
        game.status = 'ready';
        game.readyTimerSec = 1.05;
        events.push({ type: 'respawn', livesRemaining: game.lives });
      }
    }
    return { status: game.status, events };
  }

  if (game.status !== 'playing') {
    return { status: game.status, events };
  }

  if (game.hitStopSec > 0) {
    game.hitStopSec = Math.max(0, game.hitStopSec - dt);
    return { status: game.status, events };
  }

  const profile = getLevelProfile(game.level);
  game.levelElapsedSec += dt;
  game.sinceLastCheckSec = (game.sinceLastCheckSec || 0) + dt;

  if (game.player.invulnSec > 0) {
    game.player.invulnSec = Math.max(0, game.player.invulnSec - dt);
  }
  if (game.surgeSec > 0) {
    game.surgeSec = Math.max(0, game.surgeSec - dt);
  }

  // Global Scatter / Chase wave switching (paused while Frightened)
  if (game.frightenedSec > 0) {
    game.frightenedSec = Math.max(0, game.frightenedSec - dt);
    if (game.frightenedSec <= 0) {
      game.frightenedCombo = 0;
      for (const g of game.ghosts) {
        if (g.mode === 'frightened') {
          g.mode = game.globalGhostMode;
        }
      }
      events.push({ type: 'frightened_ended' });
    }
  } else {
    const wave = profile.modeWaves[game.waveIndex] || profile.modeWaves[profile.modeWaves.length - 1];
    if (Number.isFinite(wave.sec)) {
      game.waveTimerSec -= dt;
      if (game.waveTimerSec <= 0) {
        game.waveIndex = Math.min(profile.modeWaves.length - 1, game.waveIndex + 1);
        const nextWave = profile.modeWaves[game.waveIndex];
        const prevMode = game.globalGhostMode;
        game.globalGhostMode = nextWave.mode;
        game.waveTimerSec = nextWave.sec;
        if (nextWave.mode !== prevMode) {
          for (const g of game.ghosts) {
            if (g.mode === 'scatter' || g.mode === 'chase') {
              g.mode = nextWave.mode;
              g.reverseQueued = true;
            }
          }
        }
      }
    }
  }

  // Bonus fruit lifetime
  if (game.fruit) {
    game.fruit.timerSec -= dt;
    if (game.fruit.timerSec <= 0) {
      game.fruit = null;
    }
  }

  // Move Pac-Man
  stepPlayerMovement(game, dt);

  // Check dot / power pellet pickup at Pac-Man's current tile
  const pCol = Math.floor(wrapHorizontal(game.player.x));
  const pRow = Math.floor(game.player.y);
  const tile = getTileChar(game.tiles, pCol, pRow);

  if (tile === '.' || tile === 'o') {
    game.tiles[pRow][pCol] = ' ';
    game.dotsRemaining = Math.max(0, game.dotsRemaining - 1);
    game.dotsEatenThisLevel += 1;
    game.dotsEatenTotal += 1;

    // Spawn bonus fruit at 70 and 170 dots eaten
    if (
      (game.fruitSpawnedStages === 0 && game.dotsEatenThisLevel >= 70) ||
      (game.fruitSpawnedStages === 1 && game.dotsEatenThisLevel >= 170)
    ) {
      game.fruitSpawnedStages += 1;
      game.fruit = {
        ...profile.fruitSpec,
        x: FRUIT_SPAWN.x,
        y: FRUIT_SPAWN.y,
        timerSec: 9.5,
      };
      events.push({ type: 'fruit_spawned', fruit: game.fruit });
    }

    if (tile === '.') {
      game.gamePoints += DOT_POINTS;
      events.push({
        type: 'dot_eaten',
        x: (pCol + 0.5) * TILE_SIZE,
        y: (pRow + 0.5) * TILE_SIZE,
        points: DOT_POINTS,
      });
    } else {
      game.gamePoints += POWER_PELLET_POINTS;
      events.push({
        type: 'power_pellet_eaten',
        x: (pCol + 0.5) * TILE_SIZE,
        y: (pRow + 0.5) * TILE_SIZE,
        points: POWER_PELLET_POINTS,
      });

      if (game.dotsRemaining <= 0) {
        game.status = 'level_clear_pending';
        events.push({ type: 'level_clear_trigger', level: game.level });
        return { status: game.status, events };
      }

      game.status = 'power_pellet_pending';
      return { status: game.status, events };
    }

    if (game.dotsRemaining <= 0) {
      game.status = 'level_clear_pending';
      events.push({ type: 'level_clear_trigger', level: game.level });
      return { status: game.status, events };
    }
  }

  // Check fruit pickup
  if (game.fruit) {
    const fdx = wrapDeltaX(game.player.x, game.fruit.x);
    const fdy = game.player.y - game.fruit.y;
    if (fdx * fdx + fdy * fdy <= 0.55) {
      const eatenFruit = game.fruit;
      game.fruit = null;
      game.gamePoints += eatenFruit.points;
      events.push({
        type: 'fruit_eaten',
        fruit: eatenFruit,
        x: eatenFruit.x * TILE_SIZE,
        y: eatenFruit.y * TILE_SIZE,
        points: eatenFruit.points,
      });
    }
  }

  // Move Ghosts
  for (const ghost of game.ghosts) {
    stepSingleGhost(game, ghost, dt, profile);
  }

  // Check Ghost collisions
  for (const ghost of game.ghosts) {
    if (ghost.mode === 'in_house' || ghost.mode === 'leaving_house' || ghost.mode === 'eaten') {
      continue;
    }
    const dx = wrapDeltaX(game.player.x, ghost.x);
    const dy = game.player.y - ghost.y;
    if (dx * dx + dy * dy > 0.44) continue;

    if (ghost.mode === 'frightened') {
      ghost.mode = 'eaten';
      const comboIdx = Math.min(GHOST_CHOMP_SCORES.length - 1, game.frightenedCombo);
      const pts = GHOST_CHOMP_SCORES[comboIdx];
      game.frightenedCombo += 1;
      game.ghostsEatenTotal += 1;
      game.gamePoints += pts;
      game.hitStopSec = 0.08;
      events.push({
        type: 'ghost_eaten',
        ghostId: ghost.id,
        ghostName: ghost.name,
        x: ghost.x * TILE_SIZE,
        y: ghost.y * TILE_SIZE,
        points: pts,
        combo: game.frightenedCombo,
      });
      continue;
    }

    if (game.player.invulnSec > 0) continue;

    if (game.rescueShieldReady) {
      game.status = 'ghost_rescue_pending';
      events.push({
        type: 'ghost_rescue_trigger',
        ghostId: ghost.id,
        ghostName: ghost.name,
        x: game.player.x * TILE_SIZE,
        y: game.player.y * TILE_SIZE,
      });
      return { status: game.status, events };
    }

    // Unshielded catch -> lose a life
    game.status = 'dying';
    game.dyingTimerSec = 1.05;
    events.push({
      type: 'player_caught',
      ghostId: ghost.id,
      x: game.player.x * TILE_SIZE,
      y: game.player.y * TILE_SIZE,
      livesAfter: Math.max(0, game.lives - 1),
    });
    return { status: game.status, events };
  }

  if (
    game.status === 'playing' &&
    game.radarCheckSec > 0 &&
    game.sinceLastCheckSec >= game.radarCheckSec
  ) {
    game.status = 'radar_check_pending';
    game.sinceLastCheckSec = 0;
    events.push({ type: 'radar_check_triggered' });
    return { status: game.status, events };
  }

  return { status: game.status, events };
}

export function resolvePowerPelletOutcome(game, isCorrect, currentStreak = 0) {
  if (!game) return { frightenedActivated: false, surgeActivated: false, frightenedSec: 0 };
  const profile = getLevelProfile(game.level);
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.streak = Math.max(game.streak + 1, Number(currentStreak || 0));
    game.bestStreak = Math.max(game.bestStreak, game.streak);

    const bonusSec = Math.min(2.0, Math.max(0, game.streak - 1) * 0.3);
    game.frightenedSec = Number((profile.frightenedSec + bonusSec).toFixed(2));
    game.frightenedCombo = 0;
    game.surgeSec = 0;

    for (const g of game.ghosts) {
      if (g.mode === 'scatter' || g.mode === 'chase' || g.mode === 'frightened') {
        g.mode = 'frightened';
        g.reverseQueued = true;
      }
    }

    game.status = 'playing';
    return {
      frightenedActivated: true,
      surgeActivated: false,
      frightenedSec: game.frightenedSec,
    };
  }

  game.streak = 0;
  game.surgeSec = SURGE_DURATION_SEC;
  game.status = 'playing';
  return {
    frightenedActivated: false,
    surgeActivated: true,
    frightenedSec: 0,
    surgeSec: game.surgeSec,
  };
}

export function resolveGhostRescueOutcome(game, isCorrect) {
  if (!game) return { rescued: false, livesRemaining: 0 };
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.rescueShieldReady = false;

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.streak += 1;
    game.bestStreak = Math.max(game.bestStreak, game.streak);
    game.player.invulnSec = RESCUE_INVULN_SEC;

    // Repel touching/nearby active ghosts cleanly so the player is never trapped on resume
    for (const g of game.ghosts) {
      if (g.mode === 'scatter' || g.mode === 'chase') {
        const dx = wrapDeltaX(game.player.x, g.x);
        const dy = game.player.y - g.y;
        if (dx * dx + dy * dy < 9) {
          g.x = GHOST_HOUSE_CENTER.x;
          g.y = GHOST_HOUSE_CENTER.y;
          g.mode = 'leaving_house';
          g.lastDecisionKey = '';
        } else {
          g.reverseQueued = true;
        }
      }
    }

    game.status = 'playing';
    return {
      rescued: true,
      invulnSec: game.player.invulnSec,
      livesRemaining: game.lives,
    };
  }

  game.streak = 0;
  game.status = 'dying';
  game.dyingTimerSec = 1.05;
  return {
    rescued: false,
    invulnSec: 0,
    livesRemaining: Math.max(0, game.lives - 1),
  };
}

export function resolveLevelClearOutcome(game, isCorrect) {
  if (!game) return { nextLevel: 1, levelBonus: 0, extraLifeGranted: false };
  const clearedLevel = game.level;
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.levelsCleared += 1;

  let extraLifeGranted = false;
  let levelBonus = 150 * clearedLevel;

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.streak += 1;
    game.bestStreak = Math.max(game.bestStreak, game.streak);
    levelBonus = 500 * clearedLevel;
    if (game.lives < MAX_LIVES) {
      game.lives += 1;
      extraLifeGranted = true;
    }
  } else {
    game.streak = 0;
  }

  game.gamePoints += levelBonus;
  game.level += 1;

  const { tiles, totalDots, totalPellets } = buildMazeGrid();
  game.tiles = tiles;
  game.initialDotsCount = totalDots + totalPellets;
  game.dotsRemaining = totalDots + totalPellets;
  game.dotsEatenThisLevel = 0;
  game.fruit = null;
  game.fruitSpawnedStages = 0;
  game.rescueShieldReady = true;
  game.player.invulnSec = 0;
  resetPositions(game);
  game.status = 'ready';
  game.readyTimerSec = 1.15;

  return {
    clearedLevel,
    nextLevel: game.level,
    levelBonus,
    extraLifeGranted,
  };
}

export function resolveRadarCheckOutcome(game, outcome = false) {
  if (!game || game.status !== 'radar_check_pending') {
    return { boosted: false, salvaged: false, bonusPoints: 0, frightenedSec: 0, surgeSec: 0 };
  }
  const isCorrect = typeof outcome === 'boolean' ? outcome : Boolean(outcome?.isCorrect);
  const salvaged = !isCorrect && Boolean(typeof outcome === 'object' && outcome?.salvaged);
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.status = 'playing';

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.gamePoints += RADAR_CHECK_BONUS_POINTS;
    game.frightenedSec = Math.max(game.frightenedSec || 0, RADAR_BOOST_SEC);
    game.surgeSec = 0;
    for (const g of game.ghosts) {
      if (g.mode === 'scatter' || g.mode === 'chase' || g.mode === 'frightened') {
        g.mode = 'frightened';
        g.reverseQueued = true;
      }
    }
    return {
      boosted: true,
      salvaged: false,
      bonusPoints: RADAR_CHECK_BONUS_POINTS,
      frightenedSec: game.frightenedSec,
      surgeSec: 0,
    };
  }

  if (!salvaged) {
    game.surgeSec = Math.max(game.surgeSec || 0, SURGE_DURATION_SEC);
  }
  return {
    boosted: false,
    salvaged,
    bonusPoints: 0,
    frightenedSec: 0,
    surgeSec: salvaged ? 0 : game.surgeSec,
  };
}
