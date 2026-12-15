/**
 * Space Invaders — Headless Neon CRT Arcade Simulation Engine
 *
 * Pure deterministic state + physics for a 960x600 widescreen defense arena:
 *  - 5x11 classic two-frame invader formation (Squid 30, Crab 20, Octopus 10)
 *  - Live Threat Meter (0..100) dynamically scaling alien march speed, enemy
 *    fire rate, max active enemy bolts, and bolt velocity
 *  - 4 pixel-destructible defense bunkers with wave-clear partial repairs
 *  - Periodic Mystery Bonus UFO ships (bonus score + Threat reduction)
 *  - Streak-powered player weapon upgrades (Pulse -> Rapid -> Triple Spread)
 *  - Mid-wave Threat Checks (countdown with advance warning) & Wave Clear checks
 */

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 600;
export const PLAY_LEFT = 36;
export const PLAY_RIGHT = ARENA_WIDTH - 36;
export const PLAY_WIDTH = PLAY_RIGHT - PLAY_LEFT;

export const PLAYER_Y = 552;
export const PLAYER_WIDTH = 48;
export const PLAYER_HEIGHT = 24;
export const PLAYER_SPEED = 370;
export const INITIAL_LIVES = 3;
export const DEFENSE_LINE_Y = 516;

export const INVADER_ROWS = 5;
export const INVADER_COLS = 11;
export const INVADER_WIDTH = 34;
export const INVADER_HEIGHT = 24;
export const INVADER_COL_SPACING = 54;
export const INVADER_ROW_SPACING = 38;
export const INVADER_STEP_X = 12;
export const INVADER_STEP_DOWN_Y = 18;

export const BUNKER_COUNT = 4;
export const BUNKER_COLS = 18;
export const BUNKER_ROWS = 12;
export const BUNKER_CELL_PX = 4;
export const BUNKER_TOP_Y = 456;

export const UFO_Y = 42;
export const UFO_WIDTH = 52;
export const UFO_HEIGHT = 22;
export const UFO_POINTS_TABLE = [100, 150, 50, 300, 150, 200];

export const DEFAULT_CHECK_INTERVAL_SEC = 20;
export const CHECK_WARNING_SEC = 3;
export const BASE_THREAT = 30;
export const THREAT_CORRECT_DELTA = -20;
export const THREAT_WRONG_DELTA = 24;
export const THREAT_SALVAGED_DELTA = 10;
export const THREAT_UFO_DELTA = -10;
export const WRONG_SURGE_DROP_Y = 16;

export const WEAPON_TIERS = {
  pulse: {
    id: 'pulse',
    label: 'Pulse',
    minStreak: 0,
    cooldownSec: 0.34,
    boltSpeed: 540,
    maxBolts: 2,
    color: '#34d399',
  },
  rapid: {
    id: 'rapid',
    label: 'Rapid',
    minStreak: 2,
    cooldownSec: 0.19,
    boltSpeed: 640,
    maxBolts: 4,
    color: '#38bdf8',
  },
  spread: {
    id: 'spread',
    label: 'Spread',
    minStreak: 4,
    cooldownSec: 0.25,
    boltSpeed: 620,
    maxBolts: 6,
    color: '#fbbf24',
  },
};

export const THREAT_BANDS = [
  { id: 'calm', label: 'Calm', min: 0, max: 19, color: '#34d399', extraBolts: 0 },
  { id: 'steady', label: 'Steady', min: 20, max: 44, color: '#38bdf8', extraBolts: 0 },
  { id: 'elevated', label: 'Elevated', min: 45, max: 69, color: '#fbbf24', extraBolts: 1 },
  { id: 'hostile', label: 'Hostile', min: 70, max: 89, color: '#fb923c', extraBolts: 2 },
  { id: 'overdrive', label: 'Overdrive', min: 90, max: 100, color: '#f43f5e', extraBolts: 3 },
];

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function getWeaponTierForStreak(streak = 0) {
  const s = Math.max(0, Number(streak || 0));
  if (s >= WEAPON_TIERS.spread.minStreak) return WEAPON_TIERS.spread;
  if (s >= WEAPON_TIERS.rapid.minStreak) return WEAPON_TIERS.rapid;
  return WEAPON_TIERS.pulse;
}

export function getThreatProfile(threat = BASE_THREAT) {
  const t = clamp(Math.round(Number(threat ?? BASE_THREAT)), 0, 100);
  const band = THREAT_BANDS.find((b) => t >= b.min && t <= b.max) || THREAT_BANDS[1];
  const norm = t / 100;
  // Continuous curves so every answer visibly shifts both alien speed & enemy attack rate
  const speedMultiplier = Number((0.68 + norm * 1.24).toFixed(2)); // 0.68x .. 1.92x
  const fireRateMultiplier = Number((0.64 + norm * 1.46).toFixed(2)); // 0.64x .. 2.10x
  const boltSpeedMultiplier = Number((0.78 + norm * 0.68).toFixed(2)); // 0.78x .. 1.46x
  return {
    threat: t,
    tierId: band.id,
    label: band.label,
    color: band.color,
    speedMultiplier,
    fireRateMultiplier,
    boltSpeedMultiplier,
    extraEnemyBolts: band.extraBolts,
  };
}

function buildBunkerTemplate() {
  const grid = [];
  for (let r = 0; r < BUNKER_ROWS; r += 1) {
    const row = [];
    for (let c = 0; c < BUNKER_COLS; c += 1) {
      let solid = true;
      // Bevel top outer corners
      if (r === 0 && (c < 3 || c >= BUNKER_COLS - 3)) solid = false;
      if (r === 1 && (c < 2 || c >= BUNKER_COLS - 2)) solid = false;
      if (r === 2 && (c < 1 || c >= BUNKER_COLS - 1)) solid = false;
      // Hollow bottom cannon arch
      if (r >= 8 && c >= 5 && c <= BUNKER_COLS - 6) solid = false;
      if (r === 7 && c >= 6 && c <= BUNKER_COLS - 7) solid = false;
      row.push(solid ? 1 : 0);
    }
    grid.push(row);
  }
  return grid;
}

const BUNKER_TEMPLATE = buildBunkerTemplate();

function createBunkers() {
  const totalW = BUNKER_COLS * BUNKER_CELL_PX;
  const span = PLAY_WIDTH - 140;
  const startX = PLAY_LEFT + 70;
  const bunkers = [];
  for (let i = 0; i < BUNKER_COUNT; i += 1) {
    const centerX = startX + (span * i) / (BUNKER_COUNT - 1);
    bunkers.push({
      id: i,
      x: Math.round(centerX - totalW / 2),
      y: BUNKER_TOP_Y,
      width: totalW,
      height: BUNKER_ROWS * BUNKER_CELL_PX,
      cells: BUNKER_TEMPLATE.map((row) => row.slice()),
    });
  }
  return bunkers;
}

export function repairBunkers(game, fraction = 0.45) {
  if (!game || !Array.isArray(game.bunkers)) return 0;
  let repairedCount = 0;
  for (const bunker of game.bunkers) {
    const missing = [];
    for (let r = 0; r < BUNKER_ROWS; r += 1) {
      for (let c = 0; c < BUNKER_COLS; c += 1) {
        if (BUNKER_TEMPLATE[r][c] === 1 && bunker.cells[r][c] === 0) {
          missing.push([r, c]);
        }
      }
    }
    const toRestore = Math.ceil(missing.length * clamp(fraction, 0, 1));
    // Restore from top rows downward so shield tops regenerate first
    for (let i = 0; i < toRestore && i < missing.length; i += 1) {
      const [r, c] = missing[i];
      bunker.cells[r][c] = 1;
      repairedCount += 1;
    }
  }
  return repairedCount;
}

export function countIntactBunkerCells(game) {
  if (!game || !Array.isArray(game.bunkers)) return 0;
  let count = 0;
  for (const bunker of game.bunkers) {
    for (let r = 0; r < BUNKER_ROWS; r += 1) {
      for (let c = 0; c < BUNKER_COLS; c += 1) {
        if (bunker.cells[r][c] === 1) count += 1;
      }
    }
  }
  return count;
}

function getInvaderSpecForRow(row) {
  if (row === 0) return { type: 'squid', points: 30, color: '#fb7185' };
  if (row <= 2) return { type: 'crab', points: 20, color: '#38bdf8' };
  return { type: 'octopus', points: 10, color: '#4ade80' };
}

export function createWaveFormation(wave = 1) {
  const formationW = (INVADER_COLS - 1) * INVADER_COL_SPACING + INVADER_WIDTH;
  const startX = Math.round((ARENA_WIDTH - formationW) / 2);
  const startY = 84 + Math.min(4, Math.max(0, wave - 1)) * 16;
  const invaders = [];
  let id = 0;
  for (let row = 0; row < INVADER_ROWS; row += 1) {
    const spec = getInvaderSpecForRow(row);
    for (let col = 0; col < INVADER_COLS; col += 1) {
      invaders.push({
        id: id += 1,
        row,
        col,
        type: spec.type,
        points: spec.points,
        color: spec.color,
        x: startX + col * INVADER_COL_SPACING,
        y: startY + row * INVADER_ROW_SPACING,
        width: INVADER_WIDTH,
        height: INVADER_HEIGHT,
        alive: true,
      });
    }
  }
  return invaders;
}

export function createSpaceInvadersGame({
  checkIntervalSec = DEFAULT_CHECK_INTERVAL_SEC,
  rng = Math.random,
} = {}) {
  const safeInterval = Math.max(4, Number(checkIntervalSec || DEFAULT_CHECK_INTERVAL_SEC));
  const game = {
    status: 'playing', // 'playing' | 'check_pending' | 'wave_clear_pending' | 'gameover'
    wave: 1,
    wavesCleared: 0,
    lives: INITIAL_LIVES,
    maxLives: INITIAL_LIVES,
    threat: BASE_THREAT,
    streak: 0,
    bestStreak: 0,
    weaponTier: 'pulse',
    gamePoints: 0,
    aliensDefeated: 0,
    ufosDestroyed: 0,
    questionsAnswered: 0,
    questionsCorrect: 0,
    gameoverReason: '',
    checkIntervalSec: safeInterval,
    checkCountdownSec: safeInterval,
    checkWarningActive: false,
    postCheckGraceSec: 0,
    player: {
      x: ARENA_WIDTH / 2,
      y: PLAYER_Y,
      width: PLAYER_WIDTH,
      height: PLAYER_HEIGHT,
      fireCooldownSec: 0,
      respawnInvulnSec: 0,
    },
    invaders: createWaveFormation(1),
    marchDir: 1,
    marchAccumSec: 0,
    animFrame: 0,
    marchNoteIndex: 0,
    bunkers: createBunkers(),
    playerBolts: [],
    enemyBolts: [],
    enemyFireCooldownSec: 1.15,
    ufo: null,
    ufoSpawnTimerSec: 14 + rng() * 5,
    ufoPointsIdx: 0,
    rng,
  };
  return game;
}

export function getAliveInvaders(game) {
  return (game?.invaders || []).filter((inv) => inv.alive);
}

export function computeMarchIntervalSec(game) {
  const alive = getAliveInvaders(game).length;
  const total = INVADER_ROWS * INVADER_COLS;
  const profile = getThreatProfile(game?.threat ?? BASE_THREAT);
  // Base beat interval starts ~0.62s when all 55 are alive, scaling faster as fleet thins
  const ratio = Math.max(0.04, alive / total);
  const remainingFactor = 0.24 + 0.76 * Math.pow(ratio, 0.72);
  const waveFactor = 1 + Math.min(0.65, Math.max(0, (game?.wave || 1) - 1) * 0.08);
  const interval = (0.62 * remainingFactor) / (profile.speedMultiplier * waveFactor);
  return clamp(interval, 0.055, 1.45);
}

export function computeEnemyFireCooldownSec(game) {
  const profile = getThreatProfile(game?.threat ?? BASE_THREAT);
  const waveFactor = 1 + Math.min(0.5, Math.max(0, (game?.wave || 1) - 1) * 0.07);
  const maxBolts = Math.min(6, 2 + profile.extraEnemyBolts + Math.floor((game?.wave || 1) / 3));
  const baseInterval = 1.32 / (profile.fireRateMultiplier * waveFactor);
  return {
    cooldownSec: clamp(baseInterval, 0.26, 2.8),
    maxBolts,
    boltSpeed: Math.round(235 * profile.boltSpeedMultiplier),
  };
}

function erodeBunkerAt(bunker, worldX, worldY, radiusCells = 1.65) {
  const localCol = Math.floor((worldX - bunker.x) / BUNKER_CELL_PX);
  const localRow = Math.floor((worldY - bunker.y) / BUNKER_CELL_PX);
  let hit = false;
  for (let r = Math.max(0, localRow - 2); r <= Math.min(BUNKER_ROWS - 1, localRow + 2); r += 1) {
    for (let c = Math.max(0, localCol - 2); c <= Math.min(BUNKER_COLS - 1, localCol + 2); c += 1) {
      if (bunker.cells[r][c] === 1) {
        const dr = r - localRow;
        const dc = c - localCol;
        if (dr * dr + dc * dc <= radiusCells * radiusCells) {
          bunker.cells[r][c] = 0;
          hit = true;
        }
      }
    }
  }
  return hit;
}

function checkBoltHitsBunker(bunkers, bolt) {
  for (const bunker of bunkers) {
    if (
      bolt.x < bunker.x ||
      bolt.x > bunker.x + bunker.width ||
      bolt.y < bunker.y ||
      bolt.y > bunker.y + bunker.height
    ) {
      continue;
    }
    const c = clamp(Math.floor((bolt.x - bunker.x) / BUNKER_CELL_PX), 0, BUNKER_COLS - 1);
    const r = clamp(Math.floor((bolt.y - bunker.y) / BUNKER_CELL_PX), 0, BUNKER_ROWS - 1);
    if (bunker.cells[r][c] === 1) {
      erodeBunkerAt(bunker, bolt.x, bolt.y, 1.7);
      return true;
    }
  }
  return false;
}

function erodeBunkersByInvaders(game) {
  for (const inv of game.invaders) {
    if (!inv.alive) continue;
    const invLeft = inv.x;
    const invRight = inv.x + inv.width;
    const invTop = inv.y;
    const invBottom = inv.y + inv.height;
    for (const bunker of game.bunkers) {
      if (
        invRight < bunker.x ||
        invLeft > bunker.x + bunker.width ||
        invBottom < bunker.y ||
        invTop > bunker.y + bunker.height
      ) {
        continue;
      }
      const cStart = clamp(Math.floor((invLeft - bunker.x) / BUNKER_CELL_PX), 0, BUNKER_COLS - 1);
      const cEnd = clamp(Math.floor((invRight - bunker.x) / BUNKER_CELL_PX), 0, BUNKER_COLS - 1);
      const rStart = clamp(Math.floor((invTop - bunker.y) / BUNKER_CELL_PX), 0, BUNKER_ROWS - 1);
      const rEnd = clamp(Math.floor((invBottom - bunker.y) / BUNKER_CELL_PX), 0, BUNKER_ROWS - 1);
      for (let r = rStart; r <= rEnd; r += 1) {
        for (let c = cStart; c <= cEnd; c += 1) {
          bunker.cells[r][c] = 0;
        }
      }
    }
  }
}

function firePlayerWeapon(game, events) {
  const tier = WEAPON_TIERS[game.weaponTier] || getWeaponTierForStreak(game.streak);
  const maxBolts = tier.maxBolts;
  if (game.playerBolts.length >= maxBolts) return false;

  const muzzleX = game.player.x;
  const muzzleY = game.player.y - 14;

  if (tier.id === 'spread') {
    const angles = [-0.17, 0, 0.17];
    for (const ang of angles) {
      if (game.playerBolts.length >= maxBolts) break;
      game.playerBolts.push({
        x: muzzleX,
        y: muzzleY,
        vx: Math.sin(ang) * tier.boltSpeed,
        vy: Math.cos(ang) * tier.boltSpeed,
        color: tier.color,
        tier: tier.id,
      });
    }
  } else {
    game.playerBolts.push({
      x: muzzleX,
      y: muzzleY,
      vx: 0,
      vy: tier.boltSpeed,
      color: tier.color,
      tier: tier.id,
    });
  }

  game.player.fireCooldownSec = tier.cooldownSec;
  events.push({ type: 'player_fire', tier: tier.id, x: muzzleX, y: muzzleY });
  return true;
}

function spawnEnemyBolt(game, events, fireSpec) {
  const bottomByCol = new Map();
  for (const inv of game.invaders) {
    if (!inv.alive) continue;
    const prev = bottomByCol.get(inv.col);
    if (!prev || inv.row > prev.row) {
      bottomByCol.set(inv.col, inv);
    }
  }
  const shooters = Array.from(bottomByCol.values());
  if (shooters.length === 0) return;

  const rng = game.rng || Math.random;
  const pick = shooters[Math.floor(rng() * shooters.length) % shooters.length];
  const style = rng() < 0.5 ? 'zigzag' : 'plunger';
  const bx = pick.x + pick.width / 2;
  const by = pick.y + pick.height + 2;
  game.enemyBolts.push({
    x: bx,
    y: by,
    vy: fireSpec.boltSpeed,
    style,
    phase: rng() * Math.PI * 2,
  });
  events.push({ type: 'enemy_fire', x: bx, y: by });
}

export function stepSpaceInvaders(game, dtRaw, input = {}) {
  const events = [];
  if (!game || game.status !== 'playing') {
    return { status: game?.status || 'gameover', events };
  }

  const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
  if (dt <= 0) {
    return { status: game.status, events };
  }

  const rng = game.rng || Math.random;

  if (game.postCheckGraceSec > 0) {
    game.postCheckGraceSec = Math.max(0, game.postCheckGraceSec - dt);
  }
  if (game.player.respawnInvulnSec > 0) {
    game.player.respawnInvulnSec = Math.max(0, game.player.respawnInvulnSec - dt);
  }
  if (game.player.fireCooldownSec > 0) {
    game.player.fireCooldownSec = Math.max(0, game.player.fireCooldownSec - dt);
  }

  // 1. Player horizontal movement
  const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (moveDir !== 0) {
    const halfW = game.player.width / 2;
    game.player.x = clamp(
      game.player.x + moveDir * PLAYER_SPEED * dt,
      PLAY_LEFT + halfW,
      PLAY_RIGHT - halfW
    );
  }

  // 2. Player firing
  if ((input.firePressed || input.fireHeld) && game.player.fireCooldownSec <= 0) {
    firePlayerWeapon(game, events);
  }

  // 3. Mid-wave Threat Check timer
  game.checkCountdownSec = Math.max(0, game.checkCountdownSec - dt);
  game.checkWarningActive = game.checkCountdownSec > 0 && game.checkCountdownSec <= CHECK_WARNING_SEC;
  if (game.checkCountdownSec <= 0) {
    game.status = 'check_pending';
    game.checkWarningActive = false;
    events.push({ type: 'threat_check_due', wave: game.wave });
    return { status: game.status, events };
  }

  // 4. Advance player bolts & check collisions (Bunkers, UFO, Invaders)
  for (let i = game.playerBolts.length - 1; i >= 0; i -= 1) {
    const b = game.playerBolts[i];
    b.x += b.vx * dt;
    b.y -= b.vy * dt;

    if (b.y < 20 || b.x < PLAY_LEFT || b.x > PLAY_RIGHT) {
      game.playerBolts.splice(i, 1);
      continue;
    }

    if (checkBoltHitsBunker(game.bunkers, b)) {
      events.push({ type: 'bunker_hit', x: b.x, y: b.y });
      game.playerBolts.splice(i, 1);
      continue;
    }

    if (
      game.ufo &&
      b.x >= game.ufo.x - 4 &&
      b.x <= game.ufo.x + game.ufo.width + 4 &&
      b.y >= game.ufo.y - 4 &&
      b.y <= game.ufo.y + game.ufo.height + 4
    ) {
      const ufo = game.ufo;
      game.ufo = null;
      game.playerBolts.splice(i, 1);
      game.gamePoints += ufo.points;
      game.ufosDestroyed += 1;
      const prevThreat = game.threat;
      game.threat = clamp(game.threat + THREAT_UFO_DELTA, 0, 100);
      events.push({
        type: 'ufo_hit',
        x: ufo.x + ufo.width / 2,
        y: ufo.y + ufo.height / 2,
        points: ufo.points,
        threatDelta: game.threat - prevThreat,
      });
      continue;
    }

    let hitInvader = null;
    for (const inv of game.invaders) {
      if (!inv.alive) continue;
      if (
        b.x >= inv.x - 2 &&
        b.x <= inv.x + inv.width + 2 &&
        b.y >= inv.y - 2 &&
        b.y <= inv.y + inv.height + 2
      ) {
        hitInvader = inv;
        break;
      }
    }

    if (hitInvader) {
      hitInvader.alive = false;
      game.playerBolts.splice(i, 1);
      game.gamePoints += hitInvader.points;
      game.aliensDefeated += 1;
      events.push({
        type: 'alien_hit',
        x: hitInvader.x + hitInvader.width / 2,
        y: hitInvader.y + hitInvader.height / 2,
        points: hitInvader.points,
        color: hitInvader.color,
        alienType: hitInvader.type,
      });
    }
  }

  // 5. Wave Clear check
  const aliveInvaders = getAliveInvaders(game);
  if (aliveInvaders.length === 0) {
    game.status = 'wave_clear_pending';
    game.wavesCleared += 1;
    game.playerBolts.length = 0;
    game.enemyBolts.length = 0;
    game.ufo = null;
    events.push({ type: 'wave_cleared', wave: game.wave });
    return { status: game.status, events };
  }

  // 6. Invader Formation March
  const marchInterval = computeMarchIntervalSec(game);
  game.marchAccumSec += dt;
  if (game.marchAccumSec >= marchInterval) {
    game.marchAccumSec -= marchInterval;

    let minX = Infinity;
    let maxX = -Infinity;
    for (const inv of aliveInvaders) {
      if (inv.x < minX) minX = inv.x;
      if (inv.x + inv.width > maxX) maxX = inv.x + inv.width;
    }

    const hitEdge =
      (game.marchDir > 0 && maxX + INVADER_STEP_X >= PLAY_RIGHT - 4) ||
      (game.marchDir < 0 && minX - INVADER_STEP_X <= PLAY_LEFT + 4);

    if (hitEdge) {
      game.marchDir *= -1;
      for (const inv of aliveInvaders) {
        inv.y += INVADER_STEP_DOWN_Y;
      }
    } else {
      for (const inv of aliveInvaders) {
        inv.x += game.marchDir * INVADER_STEP_X;
      }
    }

    game.animFrame = 1 - game.animFrame;
    game.marchNoteIndex = (game.marchNoteIndex + 1) % 4;
    events.push({ type: 'march_step', noteIndex: game.marchNoteIndex, dropped: hitEdge });

    erodeBunkersByInvaders(game);

    let maxBottom = -Infinity;
    for (const inv of aliveInvaders) {
      if (inv.y + inv.height > maxBottom) maxBottom = inv.y + inv.height;
    }
    if (maxBottom >= DEFENSE_LINE_Y) {
      game.status = 'gameover';
      game.gameoverReason = 'breach';
      events.push({ type: 'gameover', reason: 'breach', wave: game.wave, score: game.gamePoints });
      return { status: game.status, events };
    }
  }

  // 7. Mystery UFO Lifecycle
  if (!game.ufo) {
    if (aliveInvaders.length >= 6) {
      game.ufoSpawnTimerSec -= dt;
      if (game.ufoSpawnTimerSec <= 0) {
        const dir = rng() < 0.5 ? 1 : -1;
        const pts = UFO_POINTS_TABLE[game.ufoPointsIdx % UFO_POINTS_TABLE.length];
        game.ufoPointsIdx += 1;
        game.ufo = {
          x: dir > 0 ? PLAY_LEFT - UFO_WIDTH : PLAY_RIGHT,
          y: UFO_Y,
          width: UFO_WIDTH,
          height: UFO_HEIGHT,
          dir,
          speed: 138,
          points: pts,
        };
        game.ufoSpawnTimerSec = 14 + rng() * 6;
        events.push({ type: 'ufo_spawn', dir });
      }
    }
  } else {
    game.ufo.x += game.ufo.dir * game.ufo.speed * dt;
    if (
      (game.ufo.dir > 0 && game.ufo.x > PLAY_RIGHT + 16) ||
      (game.ufo.dir < 0 && game.ufo.x + game.ufo.width < PLAY_LEFT - 16)
    ) {
      game.ufo = null;
    }
  }

  // 8. Enemy Attacks (paused firing during post-check grace window)
  const fireSpec = computeEnemyFireCooldownSec(game);
  if (game.postCheckGraceSec <= 0) {
    game.enemyFireCooldownSec -= dt;
    if (game.enemyFireCooldownSec <= 0 && game.enemyBolts.length < fireSpec.maxBolts) {
      spawnEnemyBolt(game, events, fireSpec);
      game.enemyFireCooldownSec = fireSpec.cooldownSec * (0.78 + rng() * 0.44);
    } else if (game.enemyFireCooldownSec <= 0) {
      game.enemyFireCooldownSec = 0.25;
    }
  }

  // 9. Advance Enemy Bolts & Check Bunkers / Player
  const boltSlowFactor = game.postCheckGraceSec > 0 ? 0.25 : 1;
  for (let i = game.enemyBolts.length - 1; i >= 0; i -= 1) {
    const b = game.enemyBolts[i];
    b.y += b.vy * boltSlowFactor * dt;

    if (b.y > ARENA_HEIGHT - 14) {
      game.enemyBolts.splice(i, 1);
      continue;
    }

    if (checkBoltHitsBunker(game.bunkers, b)) {
      events.push({ type: 'bunker_hit', x: b.x, y: b.y });
      game.enemyBolts.splice(i, 1);
      continue;
    }

    const pLeft = game.player.x - game.player.width / 2 + 4;
    const pRight = game.player.x + game.player.width / 2 - 4;
    const pTop = game.player.y - game.player.height / 2;
    const pBottom = game.player.y + game.player.height / 2;

    if (
      game.player.respawnInvulnSec <= 0 &&
      game.postCheckGraceSec <= 0 &&
      b.x >= pLeft &&
      b.x <= pRight &&
      b.y >= pTop &&
      b.y <= pBottom
    ) {
      game.enemyBolts.splice(i, 1);
      game.lives = Math.max(0, game.lives - 1);
      game.player.respawnInvulnSec = 1.5;
      events.push({
        type: 'player_hit',
        x: game.player.x,
        y: game.player.y,
        livesRemaining: game.lives,
      });
      if (game.lives <= 0) {
        game.status = 'gameover';
        game.gameoverReason = 'lives';
        events.push({ type: 'gameover', reason: 'lives', wave: game.wave, score: game.gamePoints });
        return { status: game.status, events };
      }
    }
  }

  return { status: game.status, events };
}

const WEAPON_TIER_ORDER = ['pulse', 'rapid', 'spread'];

export function resolveQuestionOutcomes(game, outcomes = [], { kind = 'mid_wave' } = {}) {
  if (!game) {
    return { kind, threatDelta: 0, surgeDrops: 0, salvagedCount: 0, waveBonus: 0, repairedCells: 0 };
  }

  const prevThreat = game.threat;
  const prevTier = game.weaponTier || getWeaponTierForStreak(game.streak).id;
  const prevTierIdx = Math.max(0, WEAPON_TIER_ORDER.indexOf(prevTier));
  let tierIdx = prevTierIdx;
  let correctCount = 0;
  let wrongCount = 0;
  let salvagedCount = 0;
  let surgeDrops = 0;

  for (const outcome of outcomes) {
    const isCorrect = Boolean(outcome?.isCorrect);
    const salvaged = !isCorrect && Boolean(outcome?.salvaged);
    game.questionsAnswered += 1;
    if (isCorrect) {
      correctCount += 1;
      game.questionsCorrect += 1;
      game.streak += 1;
      game.bestStreak = Math.max(game.bestStreak, game.streak);
      game.threat = clamp(game.threat + THREAT_CORRECT_DELTA, 0, 100);
      const earnedTierIdx = WEAPON_TIER_ORDER.indexOf(getWeaponTierForStreak(game.streak).id);
      if (earnedTierIdx > tierIdx) tierIdx = earnedTierIdx;
    } else if (salvaged) {
      salvagedCount += 1;
      wrongCount += 1;
      game.streak = 0;
      game.threat = clamp(game.threat + THREAT_SALVAGED_DELTA, 0, 100);
    } else {
      wrongCount += 1;
      game.streak = 0;
      game.threat = clamp(game.threat + THREAT_WRONG_DELTA, 0, 100);
      tierIdx = Math.max(0, tierIdx - 1);
      if (kind === 'mid_wave') {
        surgeDrops += 1;
        for (const inv of game.invaders) {
          if (inv.alive) {
            inv.y += WRONG_SURGE_DROP_Y;
          }
        }
      }
    }
  }

  game.weaponTier = WEAPON_TIER_ORDER[tierIdx] || 'pulse';

  const threatDelta = game.threat - prevThreat;
  let waveBonus = 0;
  let repairedCells = 0;

  if (kind === 'mid_wave') {
    if (surgeDrops > 0) {
      erodeBunkersByInvaders(game);
      let maxBottom = -Infinity;
      for (const inv of game.invaders) {
        if (inv.alive && inv.y + inv.height > maxBottom) {
          maxBottom = inv.y + inv.height;
        }
      }
      if (maxBottom >= DEFENSE_LINE_Y) {
        game.status = 'gameover';
        game.gameoverReason = 'breach';
        return {
          kind: 'breach_gameover',
          correctCount,
          wrongCount,
          salvagedCount,
          threat: game.threat,
          threatDelta,
          surgeDrops,
          weaponTier: game.weaponTier,
          weaponUpgraded: tierIdx > prevTierIdx && correctCount > 0,
          waveBonus: 0,
          repairedCells: 0,
        };
      }
    }

    // Clear any enemy bolts already right above the player so resuming is always fair
    game.enemyBolts = game.enemyBolts.filter((b) => b.y < PLAYER_Y - 75);
    game.checkCountdownSec = game.checkIntervalSec;
    game.checkWarningActive = false;
    game.postCheckGraceSec = 0.85;
    game.status = 'playing';

    return {
      kind: 'mid_wave_resumed',
      correctCount,
      wrongCount,
      salvagedCount,
      threat: game.threat,
      threatDelta,
      surgeDrops,
      weaponTier: game.weaponTier,
      weaponUpgraded: tierIdx > prevTierIdx && correctCount > 0,
      waveBonus: 0,
      repairedCells: 0,
    };
  }

  // Wave Clear Calibration -> launch next wave
  const clearedWave = game.wave;
  waveBonus = clearedWave * 150 + game.lives * 50 + (correctCount > 0 ? 100 : 0);
  game.gamePoints += waveBonus;
  if (correctCount > 0) {
    repairedCells = repairBunkers(game, 0.45);
  }
  game.wave += 1;
  game.invaders = createWaveFormation(game.wave);
  game.marchDir = 1;
  game.marchAccumSec = 0;
  game.animFrame = 0;
  game.playerBolts.length = 0;
  game.enemyBolts.length = 0;
  game.ufo = null;
  game.checkCountdownSec = game.checkIntervalSec;
  game.checkWarningActive = false;
  game.postCheckGraceSec = 0.9;
  game.status = 'playing';

  return {
    kind: 'wave_advanced',
    clearedWave,
    nextWave: game.wave,
    correctCount,
    wrongCount,
    salvagedCount,
    threat: game.threat,
    threatDelta,
    surgeDrops: 0,
    weaponTier: game.weaponTier,
    weaponUpgraded: tierIdx > prevTierIdx && correctCount > 0,
    waveBonus,
    repairedCells,
  };
}
