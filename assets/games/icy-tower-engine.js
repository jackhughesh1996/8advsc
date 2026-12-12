/**
 * Pure Icy Tower Game Engine (Decoupled from DOM & Canvas)
 *
 * Implements classic widescreen vertical momentum-jumping arcade gameplay with
 * Science Arcade level-gate progression and 7 escalating classic Icy Tower floor tiers:
 *   Stone -> Ice -> Wood -> Metal -> Slime -> Bone -> Cosmic
 *
 * Core mechanics:
 *  - Wide 960×600 widescreen shaft (880px playable span) with generous horizontal gaps
 *  - Speed-boosted jumps, airborne wall bounces, and multi-floor combo chains
 *  - Smoothly rising camera that accelerates with level & speed preset
 *  - Every FLOORS_PER_LEVEL (15) floors ends in a full-width sealed Level Gate:
 *      • Landing on the gate pauses the tower safely and asks K spaced-practice
 *        questions (1 on Relaxed, 2 on Standard, 3 on Fast).
 *      • Each correct answer permanently breaks 1 gate lock.
 *      • Breaking all locks shatters the gate, awards a level-clear bonus,
 *        advances to Level N + 1 (unlocking the next classic floor tier), and places
 *        the climber safely on the unlocked gate balcony.
 *      • Missing any question keeps remaining locks sealed and safely bounces the
 *        climber down 4 floors onto restored platforms to climb back up.
 */

export const TOWER_WIDTH = 960;
export const TOWER_HEIGHT = 600;
export const WALL_WIDTH = 40;
export const PLAY_LEFT = WALL_WIDTH;
export const PLAY_RIGHT = TOWER_WIDTH - WALL_WIDTH;
export const PLAY_WIDTH = PLAY_RIGHT - PLAY_LEFT; // 880px wide shaft

export const FLOOR_SPACING = 84;
export const PLATFORM_HEIGHT = 18;
export const FLOORS_PER_LEVEL = 15;

export const PLAYER_WIDTH = 28;
export const PLAYER_HEIGHT = 38;

export const GRAVITY = 1760; // px / s^2
export const MAX_FALL_SPEED = 1020;
export const MOVE_ACCEL_GROUND = 2850;
export const MOVE_ACCEL_ICE = 1850;
export const MOVE_ACCEL_AIR = 2050;
export const FRICTION_GROUND = 2150;
export const FRICTION_ICE = 580;
export const MAX_RUN_SPEED = 540;

export const BASE_JUMP_VY = 675;
export const SPEED_JUMP_BONUS = 0.5; // extra upward velocity per px/s of |vx|
export const SLIME_JUMP_BONUS = 75;
export const WALL_BOUNCE_MIN_VX = 320;
export const WALL_BOUNCE_FACTOR = 1.08;
export const WALL_BOUNCE_UP_KICK = 115;

export const COYOTE_TIME_S = 0.11;
export const JUMP_BUFFER_S = 0.12;
export const COMBO_TIMEOUT_S = 2.7;
export const CRUMBLE_DURATION_S = 0.5;
export const GATE_KNOCKBACK_FLOORS = 4;

export const SPEED_PRESETS = {
  relaxed: {
    key: 'relaxed',
    label: 'Relaxed',
    gateQuestions: 1,
    baseScrollSpeed: 34,
    scrollPerLevel: 7,
    maxScrollSpeed: 112,
    widthBonus: 36,
  },
  standard: {
    key: 'standard',
    label: 'Standard',
    gateQuestions: 2,
    baseScrollSpeed: 48,
    scrollPerLevel: 10,
    maxScrollSpeed: 146,
    widthBonus: 0,
  },
  fast: {
    key: 'fast',
    label: 'Fast',
    gateQuestions: 3,
    baseScrollSpeed: 64,
    scrollPerLevel: 13,
    maxScrollSpeed: 184,
    widthBonus: -24,
  },
};

export const SPEED_PRESET_ORDER = ['relaxed', 'standard', 'fast'];

/**
 * 7 Escalating Classic Icy Tower Floor Tiers:
 * Stone -> Ice -> Wood -> Metal -> Slime -> Bone -> Cosmic
 */
export const TOWER_THEMES = [
  {
    id: 'stone',
    name: 'Stone',
    subtitle: 'Chiseled castle masonry',
    skyTop: '#0f172a',
    skyBottom: '#1e293b',
    wallBase: '#334155',
    wallBrick: '#1e293b',
    wallHighlight: '#64748b',
    accent: '#94a3b8',
    gateColor: '#f59e0b',
  },
  {
    id: 'ice',
    name: 'Ice',
    subtitle: 'Slick glacier ledges & icicles',
    skyTop: '#071e32',
    skyBottom: '#0f4466',
    wallBase: '#1d4368',
    wallBrick: '#122c47',
    wallHighlight: '#7dd3fc',
    accent: '#38bdf8',
    gateColor: '#fbbf24',
  },
  {
    id: 'wood',
    name: 'Wood',
    subtitle: 'Timber planks & gliding lifts',
    skyTop: '#1d130d',
    skyBottom: '#3b2416',
    wallBase: '#4a2e1d',
    wallBrick: '#2e1b10',
    wallHighlight: '#b47b4e',
    accent: '#fbbf24',
    gateColor: '#f59e0b',
  },
  {
    id: 'metal',
    name: 'Metal',
    subtitle: 'Riveted steel & cracking girders',
    skyTop: '#11161d',
    skyBottom: '#26303d',
    wallBase: '#374151',
    wallBrick: '#1f2937',
    wallHighlight: '#9ca3af',
    accent: '#fb923c',
    gateColor: '#f59e0b',
  },
  {
    id: 'slime',
    name: 'Slime',
    subtitle: 'Springy neon ooze & mossy stone',
    skyTop: '#071c14',
    skyBottom: '#123d2a',
    wallBase: '#1e3a2b',
    wallBrick: '#12261b',
    wallHighlight: '#4ade80',
    accent: '#84cc16',
    gateColor: '#fde047',
  },
  {
    id: 'bone',
    name: 'Bone',
    subtitle: 'Carved ivory ribs & crypt arches',
    skyTop: '#1c0f18',
    skyBottom: '#3b1929',
    wallBase: '#3a222b',
    wallBrick: '#221319',
    wallHighlight: '#d6cbb9',
    accent: '#f87171',
    gateColor: '#fbbf24',
  },
  {
    id: 'cosmic',
    name: 'Cosmic',
    subtitle: 'Prismatic starlight & nebula spires',
    skyTop: '#09071a',
    skyBottom: '#25144a',
    wallBase: '#271a4d',
    wallBrick: '#170f33',
    wallHighlight: '#c084fc',
    accent: '#e879f9',
    gateColor: '#fde047',
  },
];

export function getThemeForLevel(level) {
  const lvl = Math.max(1, Number(level || 1));
  const idx = (lvl - 1) % TOWER_THEMES.length;
  const base = TOWER_THEMES[idx];
  const cycle = Math.floor((lvl - 1) / TOWER_THEMES.length);
  if (cycle <= 0) return base;
  return {
    ...base,
    name: `${base.name} ${'I'.repeat(Math.min(4, cycle + 1))}`,
  };
}

export function getLevelForFloor(floorNumber) {
  if (floorNumber <= 0) return 1;
  return Math.floor((floorNumber - 1) / FLOORS_PER_LEVEL) + 1;
}

export function getGateFloorForLevel(level) {
  return Math.max(1, Number(level || 1)) * FLOORS_PER_LEVEL;
}

export function getFloorWorldY(floorNumber) {
  // World Y increases upward from floor 0 (y = 0)
  return floorNumber * FLOOR_SPACING;
}

export function computeScrollSpeed(preset, level) {
  const p = preset || SPEED_PRESETS.standard;
  const lvl = Math.max(1, Number(level || 1));
  return Math.min(p.maxScrollSpeed, p.baseScrollSpeed + (lvl - 1) * p.scrollPerLevel);
}

export function getComboRankLabel(comboFloors) {
  if (comboFloors >= 16) return 'EXTREME!';
  if (comboFloors >= 12) return 'AMAZING!';
  if (comboFloors >= 9) return 'WOW!';
  if (comboFloors >= 6) return 'SUPER!';
  if (comboFloors >= 4) return 'GREAT!';
  if (comboFloors >= 3) return 'SWEET!';
  return 'GOOD!';
}

export function computeLevelClearBonus(level) {
  const lvl = Math.max(1, Number(level || 1));
  return 150 * lvl;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function pickPlatformKind(floorNumber, level, rng) {
  if (floorNumber === 0) return 'ground';
  if (floorNumber % FLOORS_PER_LEVEL === 0) return 'gate';

  // Keep floor right after a gate & floor right before a gate steady and reliable
  const offset = floorNumber % FLOORS_PER_LEVEL;
  if (offset === 1 || offset === FLOORS_PER_LEVEL - 1) {
    if (level === 2) return 'ice';
    if (level === 5) return 'slime';
    return 'standard';
  }

  const r = rng();
  if (level === 1) {
    // Stone tier: sturdy masonry ledges
    return 'standard';
  }
  if (level === 2) {
    // Ice tier: mostly slick glacier ice
    return r < 0.78 ? 'ice' : 'standard';
  }
  if (level === 3) {
    // Wood tier: introduces gliding moving lifts
    return r < 0.34 ? 'moving' : 'standard';
  }
  if (level === 4) {
    // Metal tier: introduces cracking girders alongside moving lifts
    if (r < 0.28) return 'crumble';
    if (r < 0.56) return 'moving';
    return 'standard';
  }
  if (level === 5) {
    // Slime tier: springy ooze ledges + moving + crumble
    if (r < 0.52) return 'slime';
    if (r < 0.76) return 'moving';
    return 'crumble';
  }
  if (level === 6) {
    // Bone tier: crisp bone bridges + moving + crumble + slick ice
    if (r < 0.3) return 'crumble';
    if (r < 0.58) return 'moving';
    if (r < 0.76) return 'ice';
    return 'standard';
  }
  // Level 7+ Cosmic tier: full classic medley
  if (r < 0.26) return 'crumble';
  if (r < 0.54) return 'moving';
  if (r < 0.72) return 'slime';
  if (r < 0.86) return 'ice';
  return 'standard';
}

function generatePlatform(floorNumber, prevPlatform, preset, rng) {
  const y = getFloorWorldY(floorNumber);
  const level = getLevelForFloor(floorNumber);
  const tier = TOWER_THEMES[(level - 1) % TOWER_THEMES.length].id;

  if (floorNumber === 0) {
    return {
      floor: 0,
      y,
      x: PLAY_LEFT,
      width: PLAY_WIDTH,
      kind: 'ground',
      tier: 'stone',
      level: 1,
      vx: 0,
      crumbleState: 'intact', // 'intact' | 'shaking' | 'broken'
      crumbleTimer: 0,
      gateUnlocked: false,
    };
  }

  if (floorNumber % FLOORS_PER_LEVEL === 0) {
    return {
      floor: floorNumber,
      y,
      x: PLAY_LEFT,
      width: PLAY_WIDTH,
      kind: 'gate',
      tier,
      level,
      vx: 0,
      crumbleState: 'intact',
      crumbleTimer: 0,
      gateUnlocked: false,
    };
  }

  const kind = pickPlatformKind(floorNumber, level, rng);
  // Wide classic Icy Tower floor slabs spanning generous chunks of the 880px shaft
  const baseMinW = Math.max(124, 210 - (level - 1) * 12 + (preset?.widthBonus || 0));
  const baseMaxW = Math.max(baseMinW + 55, 315 - (level - 1) * 14 + (preset?.widthBonus || 0));
  const width = Math.round(baseMinW + rng() * (baseMaxW - baseMinW));

  const minX = PLAY_LEFT + 12;
  const maxX = PLAY_RIGHT - width - 12;

  // Wide horizontal sweeps across the full 880px shaft while staying 100% reachable
  let x;
  if (prevPlatform && prevPlatform.kind !== 'ground' && prevPlatform.kind !== 'gate') {
    const prevCenter = prevPlatform.x + prevPlatform.width / 2;
    const maxShift = 365;
    const minShift = 115;
    const goRight =
      prevCenter < PLAY_LEFT + PLAY_WIDTH * 0.28
        ? true
        : prevCenter > PLAY_LEFT + PLAY_WIDTH * 0.72
          ? false
          : rng() < 0.5;
    const shift = minShift + rng() * (maxShift - minShift);
    const targetCenter = goRight ? prevCenter + shift : prevCenter - shift;
    x = clamp(Math.round(targetCenter - width / 2), minX, maxX);
  } else {
    x = Math.round(minX + rng() * Math.max(1, maxX - minX));
  }

  const moveSpeed =
    kind === 'moving' ? (105 + Math.min(85, (level - 2) * 18)) * (rng() < 0.5 ? -1 : 1) : 0;

  return {
    floor: floorNumber,
    y,
    x,
    width,
    kind,
    tier,
    level,
    vx: moveSpeed,
    crumbleState: 'intact',
    crumbleTimer: 0,
    gateUnlocked: false,
  };
}

export function ensureFloorsUpTo(game, targetFloor) {
  let highest = game.highestGeneratedFloor;
  while (highest < targetFloor) {
    const nextFloor = highest + 1;
    const prev = game.platforms[game.platforms.length - 1] || null;
    const plat = generatePlatform(nextFloor, prev, game.preset, game.rng);
    game.platforms.push(plat);
    highest = nextFloor;
  }
  game.highestGeneratedFloor = highest;
}

export function createIcyTowerGame({ presetKey = 'standard', rng = Math.random } = {}) {
  const preset = SPEED_PRESETS[presetKey] || SPEED_PRESETS.standard;

  const game = {
    presetKey: preset.key,
    preset,
    rng,
    status: 'playing', // 'playing' | 'gate_pending' | 'gameover'
    level: 1,
    levelsCleared: 0,
    highestFloor: 0,
    currentFloor: 0,
    gateFloor: getGateFloorForLevel(1),
    gateLocksTotal: preset.gateQuestions,
    gateLocksRemaining: preset.gateQuestions,

    // Camera Y is the world Y of the bottom edge of the viewport
    cameraY: -46,
    scrollStarted: false,
    scrollSpeed: computeScrollSpeed(preset, 1),
    elapsedSec: 0,

    // Combo tracking
    comboCount: 0, // total floors chained in current multi-floor streak
    comboTimer: 0,
    bestCombo: 0,

    // Game-local arcade points (climb + combo + level bonuses; host adds question points)
    gamePoints: 0,

    // Climber physics state (world coordinates: x = center, y = feet bottom; +y is UP)
    player: {
      x: PLAY_LEFT + PLAY_WIDTH / 2,
      y: 0,
      vx: 0,
      vy: 0,
      onGround: true,
      standingFloor: 0,
      standingKind: 'ground',
      facing: 1, // 1 right, -1 left
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      spinAngle: 0,
      isSpinning: false,
      squashX: 1,
      squashY: 1,
    },

    platforms: [],
    highestGeneratedFloor: -1,
  };

  // Generate Floor 0 up to Level 1 Gate + 4 preview floors above it
  const floor0 = generatePlatform(0, null, preset, rng);
  game.platforms.push(floor0);
  game.highestGeneratedFloor = 0;
  ensureFloorsUpTo(game, game.gateFloor + 4);

  return game;
}

export function getPlatformByFloor(game, floorNumber) {
  return game.platforms.find((p) => p.floor === floorNumber) || null;
}

function cashOutCombo(game, events) {
  if (game.comboCount >= 2) {
    const comboPts = game.comboCount * game.comboCount * 5;
    game.gamePoints += comboPts;
    game.bestCombo = Math.max(game.bestCombo, game.comboCount);
    events.push({
      type: 'combo_cashout',
      floors: game.comboCount,
      points: comboPts,
      label: getComboRankLabel(game.comboCount),
      x: game.player.x,
      y: game.player.y + PLAYER_HEIGHT,
    });
  }
  game.comboCount = 0;
  game.comboTimer = 0;
}

/**
 * Advance the Icy Tower simulation by dt seconds.
 *
 * @param {object} game
 * @param {number} dtSec
 * @param {{ left?: boolean, right?: boolean, jumpPressed?: boolean, jumpHeld?: boolean }} input
 * @returns {{ status: string, events: Array<object> }}
 */
export function stepIcyTower(game, dtSec, input = {}) {
  const events = [];
  if (!game || game.status !== 'playing') {
    return { status: game?.status || 'gameover', events };
  }

  const dt = clamp(Number(dtSec || 0), 0, 0.05);
  if (dt <= 0) return { status: game.status, events };

  game.elapsedSec += dt;
  const p = game.player;

  // 1. Update moving & crumbling platforms
  for (const plat of game.platforms) {
    if (plat.kind === 'moving' && plat.vx !== 0) {
      const prevX = plat.x;
      plat.x += plat.vx * dt;
      const minX = PLAY_LEFT + 10;
      const maxX = PLAY_RIGHT - plat.width - 10;
      if (plat.x < minX) {
        plat.x = minX;
        plat.vx = Math.abs(plat.vx);
      } else if (plat.x > maxX) {
        plat.x = maxX;
        plat.vx = -Math.abs(plat.vx);
      }
      // Carry standing player horizontally with moving ledge
      if (p.onGround && p.standingFloor === plat.floor) {
        p.x = clamp(p.x + (plat.x - prevX), PLAY_LEFT + PLAYER_WIDTH / 2, PLAY_RIGHT - PLAYER_WIDTH / 2);
      }
    }

    if (plat.kind === 'crumble' && plat.crumbleState === 'shaking') {
      plat.crumbleTimer += dt;
      if (plat.crumbleTimer >= CRUMBLE_DURATION_S) {
        plat.crumbleState = 'broken';
        events.push({ type: 'crumble_break', floor: plat.floor, x: plat.x + plat.width / 2, y: plat.y });
        if (p.onGround && p.standingFloor === plat.floor) {
          p.onGround = false;
          p.coyoteTimer = COYOTE_TIME_S * 0.5;
        }
      }
    }
  }

  // 2. Horizontal acceleration & friction
  const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (moveDir !== 0) {
    p.facing = moveDir;
    const accel = p.onGround
      ? p.standingKind === 'ice'
        ? MOVE_ACCEL_ICE
        : MOVE_ACCEL_GROUND
      : MOVE_ACCEL_AIR;
    p.vx += moveDir * accel * dt;
    p.vx = clamp(p.vx, -MAX_RUN_SPEED, MAX_RUN_SPEED);
  } else {
    const friction = p.onGround
      ? p.standingKind === 'ice'
        ? FRICTION_ICE
        : FRICTION_GROUND
      : 240;
    if (Math.abs(p.vx) <= friction * dt) {
      p.vx = 0;
    } else {
      p.vx -= Math.sign(p.vx) * friction * dt;
    }
  }

  // 3. Coyote time & jump buffer
  if (p.onGround) {
    p.coyoteTimer = COYOTE_TIME_S;
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }

  if (input.jumpPressed) {
    p.jumpBufferTimer = JUMP_BUFFER_S;
  } else {
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
  }

  if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
    const speedBonus = Math.abs(p.vx) * SPEED_JUMP_BONUS;
    const slimeBoost = p.standingKind === 'slime' ? SLIME_JUMP_BONUS : 0;
    p.vy = BASE_JUMP_VY + speedBonus + slimeBoost;
    p.onGround = false;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p.isSpinning = speedBonus >= 120 || slimeBoost > 0;
    p.squashX = 0.78;
    p.squashY = 1.24;
    events.push({
      type: p.isSpinning ? 'super_jump' : 'jump',
      x: p.x,
      y: p.y,
    });
  }

  // Variable jump height cut if player releases jump early while rising
  if (!input.jumpHeld && p.vy > BASE_JUMP_VY * 0.62 && !p.isSpinning) {
    p.vy -= GRAVITY * 0.65 * dt;
  }

  // 4. Integrate position & handle wall bounces
  const prevY = p.y;
  p.x += p.vx * dt;

  const halfW = PLAYER_WIDTH / 2;
  if (p.x - halfW < PLAY_LEFT) {
    p.x = PLAY_LEFT + halfW;
    if (!p.onGround && p.vx < -110) {
      p.vx = Math.min(MAX_RUN_SPEED * 1.08, Math.max(WALL_BOUNCE_MIN_VX, Math.abs(p.vx) * WALL_BOUNCE_FACTOR));
      if (p.vy > -190) {
        p.vy = Math.max(p.vy + WALL_BOUNCE_UP_KICK, BASE_JUMP_VY * 0.76);
      }
      p.facing = 1;
      p.isSpinning = true;
      events.push({ type: 'wall_bounce', side: 'left', x: PLAY_LEFT, y: p.y + PLAYER_HEIGHT / 2 });
    } else {
      p.vx = 0;
    }
  } else if (p.x + halfW > PLAY_RIGHT) {
    p.x = PLAY_RIGHT - halfW;
    if (!p.onGround && p.vx > 110) {
      p.vx = -Math.min(MAX_RUN_SPEED * 1.08, Math.max(WALL_BOUNCE_MIN_VX, Math.abs(p.vx) * WALL_BOUNCE_FACTOR));
      if (p.vy > -190) {
        p.vy = Math.max(p.vy + WALL_BOUNCE_UP_KICK, BASE_JUMP_VY * 0.76);
      }
      p.facing = -1;
      p.isSpinning = true;
      events.push({ type: 'wall_bounce', side: 'right', x: PLAY_RIGHT, y: p.y + PLAYER_HEIGHT / 2 });
    } else {
      p.vx = 0;
    }
  }

  // Vertical physics
  if (p.onGround) {
    const standingPlat = getPlatformByFloor(game, p.standingFloor);
    const footLeft = p.x - halfW + 4;
    const footRight = p.x + halfW - 4;
    if (
      !standingPlat ||
      standingPlat.crumbleState === 'broken' ||
      footRight < standingPlat.x ||
      footLeft > standingPlat.x + standingPlat.width
    ) {
      p.onGround = false;
    }
  }

  if (!p.onGround) {
    p.vy = Math.max(-MAX_FALL_SPEED, p.vy - GRAVITY * dt);
    p.y += p.vy * dt;

    // Prevent passing through a sealed Level Gate ceiling from underneath so player must land on it!
    const gateY = getFloorWorldY(game.gateFloor);
    if (game.gateLocksRemaining > 0 && p.y > gateY + FLOOR_SPACING * 0.78) {
      p.y = gateY + FLOOR_SPACING * 0.78;
      if (p.vy > 0) p.vy = -40;
    }

    if (p.isSpinning) {
      p.spinAngle += p.facing * 12.5 * dt;
    } else {
      p.spinAngle = 0;
    }

    // One-way platform landing detection (only while falling)
    if (p.vy <= 0) {
      const footLeft = p.x - halfW + 4;
      const footRight = p.x + halfW - 4;
      let landedPlat = null;
      for (const plat of game.platforms) {
        if (plat.crumbleState === 'broken') continue;
        if (game.gateLocksRemaining > 0 && plat.floor > game.gateFloor) continue;
        if (footRight >= plat.x && footLeft <= plat.x + plat.width) {
          if (prevY >= plat.y - 4 && p.y <= plat.y + 4) {
            if (!landedPlat || plat.y > landedPlat.y) {
              landedPlat = plat;
            }
          }
        }
      }

      if (landedPlat) {
        p.y = landedPlat.y;
        p.vy = 0;
        p.onGround = true;
        p.isSpinning = false;
        p.spinAngle = 0;
        p.squashX = landedPlat.kind === 'slime' ? 1.3 : 1.2;
        p.squashY = landedPlat.kind === 'slime' ? 0.72 : 0.82;
        p.standingFloor = landedPlat.floor;
        p.standingKind = landedPlat.kind;

        const floorDelta = landedPlat.floor - game.currentFloor;
        game.currentFloor = landedPlat.floor;

        if (landedPlat.kind === 'crumble' && landedPlat.crumbleState === 'intact') {
          landedPlat.crumbleState = 'shaking';
          landedPlat.crumbleTimer = 0;
        }

        if (landedPlat.floor > game.highestFloor) {
          const gained = landedPlat.floor - game.highestFloor;
          game.highestFloor = landedPlat.floor;
          game.gamePoints += gained * 10;
        }

        // Start camera scroll once player climbs to floor 3 of Level 1
        if (game.highestFloor >= 3) {
          game.scrollStarted = true;
        }

        // Combo evaluation
        if (floorDelta >= 2) {
          game.comboCount += floorDelta;
          game.comboTimer = COMBO_TIMEOUT_S;
          game.bestCombo = Math.max(game.bestCombo, game.comboCount);
          events.push({
            type: 'combo_hit',
            delta: floorDelta,
            comboCount: game.comboCount,
            label: getComboRankLabel(game.comboCount),
            x: p.x,
            y: p.y + PLAYER_HEIGHT,
          });
        } else if (floorDelta !== 0) {
          cashOutCombo(game, events);
        }

        events.push({ type: 'land', floor: landedPlat.floor, kind: landedPlat.kind, x: p.x, y: p.y });

        // Check if player reached the sealed Level Gate!
        if (landedPlat.floor === game.gateFloor && game.gateLocksRemaining > 0) {
          cashOutCombo(game, events);
          game.status = 'gate_pending';
          p.vx = 0;
          const targetCamY = Math.max(game.cameraY, landedPlat.y - TOWER_HEIGHT * 0.38);
          game.cameraY = targetCamY;
          events.push({
            type: 'gate_reached',
            level: game.level,
            gateFloor: game.gateFloor,
            locksRemaining: game.gateLocksRemaining,
          });
          return { status: game.status, events };
        }
      }
    }
  }

  // 5. Relax squash/stretch back toward 1
  p.squashX += (1 - p.squashX) * Math.min(1, dt * 14);
  p.squashY += (1 - p.squashY) * Math.min(1, dt * 14);

  // 6. Combo countdown timer
  if (game.comboCount >= 2) {
    game.comboTimer -= dt;
    if (game.comboTimer <= 0) {
      cashOutCombo(game, events);
    }
  }

  // 7. Camera scrolling
  game.scrollSpeed = computeScrollSpeed(game.preset, game.level);
  if (game.scrollStarted) {
    game.cameraY += game.scrollSpeed * dt;
  }

  // Smoothly track upward whenever climber rises past the upper 44% of the viewport
  const desiredCamY = p.y - TOWER_HEIGHT * 0.56;
  if (desiredCamY > game.cameraY) {
    const catchup = (desiredCamY - game.cameraY) * Math.min(1, dt * 8.5);
    game.cameraY += Math.max(catchup, desiredCamY - (game.cameraY + 12));
  }

  // Keep camera below the sealed gate top so the gate never scrolls off screen before reaching it
  const maxCamBeforeGate = getFloorWorldY(game.gateFloor) - TOWER_HEIGHT * 0.42;
  if (game.gateLocksRemaining > 0 && game.cameraY > maxCamBeforeGate) {
    game.cameraY = maxCamBeforeGate;
  }

  // Ensure upcoming platforms exist
  const topVisibleFloor = Math.ceil((game.cameraY + TOWER_HEIGHT) / FLOOR_SPACING) + 4;
  ensureFloorsUpTo(game, Math.max(game.gateFloor + 4, topVisibleFloor));

  // 8. Fall-off detection
  if (p.y + PLAYER_HEIGHT < game.cameraY - 14) {
    cashOutCombo(game, events);
    game.status = 'gameover';
    events.push({ type: 'gameover', highestFloor: game.highestFloor, level: game.level });
    return { status: game.status, events };
  }

  return { status: game.status, events };
}

/**
 * Resolve the Question Terminal outcomes when the climber reaches a Level Gate.
 */
export function resolveGateQuestions(game, outcomes = []) {
  if (!game || game.status !== 'gate_pending') {
    return { kind: 'ignored' };
  }

  const list = Array.isArray(outcomes) ? outcomes : [];
  const correctCount = list.filter((o) => Boolean(o?.isCorrect)).length;
  const wrongCount = list.length - correctCount;

  const locksBroken = Math.min(game.gateLocksRemaining, correctCount);
  game.gateLocksRemaining = Math.max(0, game.gateLocksRemaining - locksBroken);

  if (game.gateLocksRemaining === 0) {
    const clearedLevel = game.level;
    const gatePlat = getPlatformByFloor(game, game.gateFloor);
    if (gatePlat) {
      gatePlat.gateUnlocked = true;
    }

    const levelBonus = computeLevelClearBonus(clearedLevel);
    game.gamePoints += levelBonus;
    game.levelsCleared += 1;
    game.level += 1;
    game.gateFloor = getGateFloorForLevel(game.level);
    game.gateLocksTotal = game.preset.gateQuestions;
    game.gateLocksRemaining = game.preset.gateQuestions;
    game.scrollSpeed = computeScrollSpeed(game.preset, game.level);
    game.scrollStarted = true;

    ensureFloorsUpTo(game, game.gateFloor + 4);

    // Position climber safely standing on the unlocked gate balcony, ready to leap into the next level
    const gateY = getFloorWorldY(clearedLevel * FLOORS_PER_LEVEL);
    game.player.y = gateY;
    game.player.vy = 0;
    game.player.vx = 0;
    game.player.onGround = true;
    game.player.standingFloor = clearedLevel * FLOORS_PER_LEVEL;
    game.player.standingKind = 'gate';
    game.player.isSpinning = false;
    game.player.spinAngle = 0;
    game.player.squashX = 1.18;
    game.player.squashY = 0.84;
    game.currentFloor = clearedLevel * FLOORS_PER_LEVEL;
    game.cameraY = Math.max(game.cameraY, gateY - TOWER_HEIGHT * 0.24);
    game.status = 'playing';

    return {
      kind: 'level_unlocked',
      clearedLevel,
      nextLevel: game.level,
      locksBroken,
      levelBonus,
      theme: getThemeForLevel(game.level),
    };
  }

  // Gate remains sealed — knock the climber safely back down to a recovery floor
  const minFloorInLevel = (game.level - 1) * FLOORS_PER_LEVEL;
  const recoveryFloor = Math.max(minFloorInLevel, game.gateFloor - GATE_KNOCKBACK_FLOORS);
  const recoveryPlat = getPlatformByFloor(game, recoveryFloor);

  for (const plat of game.platforms) {
    if (plat.floor >= recoveryFloor && plat.floor <= game.gateFloor) {
      if (plat.crumbleState !== 'intact') {
        plat.crumbleState = 'intact';
        plat.crumbleTimer = 0;
      }
    }
  }

  if (recoveryPlat) {
    game.player.x = recoveryPlat.x + recoveryPlat.width / 2;
    game.player.y = recoveryPlat.y;
    game.player.vx = 0;
    game.player.vy = 0;
    game.player.onGround = true;
    game.player.standingFloor = recoveryPlat.floor;
    game.player.standingKind = recoveryPlat.kind;
    game.player.isSpinning = false;
    game.currentFloor = recoveryPlat.floor;
    game.cameraY = Math.max(-46, recoveryPlat.y - TOWER_HEIGHT * 0.28);
  }

  game.status = 'playing';

  return {
    kind: 'gate_locked',
    level: game.level,
    locksBroken,
    wrongCount,
    locksRemaining: game.gateLocksRemaining,
    recoveryFloor,
  };
}

export function getLevelProgress(game) {
  const levelBaseFloor = (game.level - 1) * FLOORS_PER_LEVEL;
  const currentInLevel = clamp(game.currentFloor - levelBaseFloor, 0, FLOORS_PER_LEVEL);
  const bestInLevel = clamp(game.highestFloor - levelBaseFloor, 0, FLOORS_PER_LEVEL);
  const pct = clamp(currentInLevel / FLOORS_PER_LEVEL, 0, 1);
  return {
    level: game.level,
    levelBaseFloor,
    gateFloor: game.gateFloor,
    currentInLevel,
    bestInLevel,
    totalInLevel: FLOORS_PER_LEVEL,
    pct,
    theme: getThemeForLevel(game.level),
  };
}
