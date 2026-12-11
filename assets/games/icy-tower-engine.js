/**
 * Pure Icy Tower Game Engine (Decoupled from DOM & Canvas)
 *
 * Implements classic vertical momentum-jumping arcade gameplay with Science Arcade
 * level-gate progression:
 *  - Horizontal momentum + speed-boosted jumps + airborne wall bounces
 *  - Multi-floor combo chains (jumping 2+ floors in a single leap)
 *  - Rising camera that accelerates smoothly with level & preset
 *  - Every FLOORS_PER_LEVEL floors ends in a full-width sealed Level Gate:
 *      • Reaching the gate pauses the tower safely and asks K spaced-practice
 *        questions (1 on Relaxed, 2 on Standard, 3 on Fast).
 *      • Each correct answer breaks 1 gate lock permanently.
 *      • Breaking all locks shatters the gate, awards a level-clear bonus,
 *        advances to Level N + 1 (with new biome, platform mechanics & scroll speed),
 *        and gives a crisp launch boost onto the new level.
 *      • Missing any question keeps the remaining lock(s) sealed and safely bounces
 *        the climber down several floors so they must climb back up to finish unlocking.
 */

export const TOWER_WIDTH = 420;
export const TOWER_HEIGHT = 560;
export const WALL_WIDTH = 24;
export const PLAY_LEFT = WALL_WIDTH;
export const PLAY_RIGHT = TOWER_WIDTH - WALL_WIDTH;
export const PLAY_WIDTH = PLAY_RIGHT - PLAY_LEFT;

export const FLOOR_SPACING = 76;
export const PLATFORM_HEIGHT = 16;
export const FLOORS_PER_LEVEL = 15;

export const PLAYER_WIDTH = 26;
export const PLAYER_HEIGHT = 34;

export const GRAVITY = 1580; // px / s^2
export const MAX_FALL_SPEED = 940;
export const MOVE_ACCEL_GROUND = 2150;
export const MOVE_ACCEL_ICE = 1480;
export const MOVE_ACCEL_AIR = 1520;
export const FRICTION_GROUND = 1650;
export const FRICTION_ICE = 520;
export const MAX_RUN_SPEED = 360;

export const BASE_JUMP_VY = 610;
export const SPEED_JUMP_BONUS = 0.56; // extra upward velocity per px/s of |vx|
export const WALL_BOUNCE_MIN_VX = 225;
export const WALL_BOUNCE_FACTOR = 1.06;
export const WALL_BOUNCE_UP_KICK = 90;

export const COYOTE_TIME_S = 0.1;
export const JUMP_BUFFER_S = 0.11;
export const COMBO_TIMEOUT_S = 2.6;
export const CRUMBLE_DURATION_S = 0.48;
export const GATE_KNOCKBACK_FLOORS = 4;

export const SPEED_PRESETS = {
  relaxed: {
    key: 'relaxed',
    label: 'Relaxed',
    gateQuestions: 1,
    baseScrollSpeed: 32,
    scrollPerLevel: 7,
    maxScrollSpeed: 105,
    widthBonus: 22,
  },
  standard: {
    key: 'standard',
    label: 'Standard',
    gateQuestions: 2,
    baseScrollSpeed: 46,
    scrollPerLevel: 10,
    maxScrollSpeed: 138,
    widthBonus: 0,
  },
  fast: {
    key: 'fast',
    label: 'Fast',
    gateQuestions: 3,
    baseScrollSpeed: 62,
    scrollPerLevel: 13,
    maxScrollSpeed: 172,
    widthBonus: -14,
  },
};

export const SPEED_PRESET_ORDER = ['relaxed', 'standard', 'fast'];

export const TOWER_THEMES = [
  {
    id: 'frost-courtyard',
    name: 'Frost Courtyard',
    subtitle: 'Sturdy snow-capped ledges',
    skyTop: '#0e1b2e',
    skyBottom: '#1c3352',
    wallBase: '#273549',
    wallBrick: '#1e293b',
    wallHighlight: '#475569',
    accent: '#38bdf8',
    gateColor: '#f59e0b',
  },
  {
    id: 'glacier-ice',
    name: 'Glacier Vault',
    subtitle: 'Slick ice boosts run speed',
    skyTop: '#082032',
    skyBottom: '#134e6f',
    wallBase: '#1e3a5f',
    wallBrick: '#152c49',
    wallHighlight: '#60a5fa',
    accent: '#22d3ee',
    gateColor: '#fbbf24',
  },
  {
    id: 'crystal-cavern',
    name: 'Crystal Cavern',
    subtitle: 'Gliding crystal ledges appear',
    skyTop: '#161133',
    skyBottom: '#2d1b59',
    wallBase: '#2e244d',
    wallBrick: '#221a3b',
    wallHighlight: '#7c65b8',
    accent: '#a78bfa',
    gateColor: '#f59e0b',
  },
  {
    id: 'aurora-spire',
    name: 'Aurora Spire',
    subtitle: 'Cracking frost ledges crumble',
    skyTop: '#062026',
    skyBottom: '#0f4c45',
    wallBase: '#1d3c3a',
    wallBrick: '#142c2a',
    wallHighlight: '#34d399',
    accent: '#2dd4bf',
    gateColor: '#fbbf24',
  },
  {
    id: 'obsidian-summit',
    name: 'Obsidian Summit',
    subtitle: 'High-altitude mastery climb',
    skyTop: '#1c1218',
    skyBottom: '#3f1d28',
    wallBase: '#33222b',
    wallBrick: '#24171e',
    wallHighlight: '#b45309',
    accent: '#fb923c',
    gateColor: '#fcd34d',
  },
];

export function getThemeForLevel(level) {
  const idx = Math.max(0, (Math.max(1, Number(level || 1)) - 1) % TOWER_THEMES.length);
  return TOWER_THEMES[idx];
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
  // Keep floor right after a gate & floor right before a gate solid and reliable
  const offset = floorNumber % FLOORS_PER_LEVEL;
  if (offset === 1 || offset === FLOORS_PER_LEVEL - 1) {
    return level >= 2 ? 'ice' : 'stone';
  }

  const r = rng();
  if (level === 1) {
    return r < 0.25 ? 'ice' : 'stone';
  }
  if (level === 2) {
    return r < 0.65 ? 'ice' : 'stone';
  }
  if (level === 3) {
    if (r < 0.32) return 'moving';
    if (r < 0.7) return 'ice';
    return 'stone';
  }
  if (level === 4) {
    if (r < 0.28) return 'crumble';
    if (r < 0.56) return 'moving';
    return 'ice';
  }
  // Level 5+
  if (r < 0.3) return 'crumble';
  if (r < 0.62) return 'moving';
  return 'ice';
}

function generatePlatform(floorNumber, prevPlatform, preset, rng) {
  const y = getFloorWorldY(floorNumber);
  const level = getLevelForFloor(floorNumber);

  if (floorNumber === 0) {
    return {
      floor: 0,
      y,
      x: PLAY_LEFT,
      width: PLAY_WIDTH,
      kind: 'ground',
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
      level,
      vx: 0,
      crumbleState: 'intact',
      crumbleTimer: 0,
      gateUnlocked: false,
    };
  }

  const kind = pickPlatformKind(floorNumber, level, rng);
  const baseMinW = Math.max(82, 134 - (level - 1) * 9 + (preset?.widthBonus || 0));
  const baseMaxW = Math.max(baseMinW + 24, 178 - (level - 1) * 10 + (preset?.widthBonus || 0));
  const width = Math.round(baseMinW + rng() * (baseMaxW - baseMinW));

  const minX = PLAY_LEFT + 6;
  const maxX = PLAY_RIGHT - width - 6;

  // Guarantee horizontal reachability from previous platform while keeping varied zig-zag climb
  let x;
  if (prevPlatform && prevPlatform.kind !== 'ground' && prevPlatform.kind !== 'gate') {
    const prevCenter = prevPlatform.x + prevPlatform.width / 2;
    // Encourage horizontal separation so the tower doesn't become a straight ladder,
    // while capping max gap at ~195px center-to-center so every floor is reachable with a normal jump.
    const maxShift = 185;
    const minShift = 45;
    const goRight =
      prevCenter < PLAY_LEFT + PLAY_WIDTH * 0.34
        ? true
        : prevCenter > PLAY_LEFT + PLAY_WIDTH * 0.66
          ? false
          : rng() < 0.5;
    const shift = minShift + rng() * (maxShift - minShift);
    const targetCenter = goRight ? prevCenter + shift : prevCenter - shift;
    x = clamp(Math.round(targetCenter - width / 2), minX, maxX);
  } else {
    x = Math.round(minX + rng() * Math.max(1, maxX - minX));
  }

  const moveSpeed =
    kind === 'moving' ? (68 + Math.min(55, (level - 2) * 14)) * (rng() < 0.5 ? -1 : 1) : 0;

  return {
    floor: floorNumber,
    y,
    x,
    width,
    kind,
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
      const minX = PLAY_LEFT + 6;
      const maxX = PLAY_RIGHT - plat.width - 6;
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
      : 220;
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
    p.vy = BASE_JUMP_VY + speedBonus;
    p.onGround = false;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p.isSpinning = speedBonus >= 105;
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
    if (!p.onGround && p.vx < -90) {
      p.vx = Math.min(MAX_RUN_SPEED * 1.08, Math.max(WALL_BOUNCE_MIN_VX, Math.abs(p.vx) * WALL_BOUNCE_FACTOR));
      if (p.vy > -180) {
        p.vy = Math.max(p.vy + WALL_BOUNCE_UP_KICK, BASE_JUMP_VY * 0.75);
      }
      p.facing = 1;
      p.isSpinning = true;
      events.push({ type: 'wall_bounce', side: 'left', x: PLAY_LEFT, y: p.y + PLAYER_HEIGHT / 2 });
    } else {
      p.vx = 0;
    }
  } else if (p.x + halfW > PLAY_RIGHT) {
    p.x = PLAY_RIGHT - halfW;
    if (!p.onGround && p.vx > 90) {
      p.vx = -Math.min(MAX_RUN_SPEED * 1.08, Math.max(WALL_BOUNCE_MIN_VX, Math.abs(p.vx) * WALL_BOUNCE_FACTOR));
      if (p.vy > -180) {
        p.vy = Math.max(p.vy + WALL_BOUNCE_UP_KICK, BASE_JUMP_VY * 0.75);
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
    // Check if player walked off the edge of their current platform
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
        // Skip floors above the sealed gate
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
        p.squashX = 1.2;
        p.squashY = 0.82;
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
          // Frame the gate cleanly near the center-lower area of the screen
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

  // Smoothly track upward whenever climber rises past the upper 40% of the viewport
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
 *
 * - Each correct answer permanently breaks 1 lock on the current level's gate.
 * - If all locks are broken: gate unlocks, level advances to level + 1, climber
 *   gets a celebratory launch boost onto the new level, and level-clear bonus is awarded.
 * - If locks remain (one or more wrong answers): climber is bounced safely back down
 *   GATE_KNOCKBACK_FLOORS onto a restored sturdy platform, and camera resets safely
 *   below them so they can climb back up to break the remaining lock(s).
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

  // Restore any crumbled platforms in the climb-back zone so the path back up is 100% fair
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
    // Reset camera safely below the recovery ledge so the student has breathing room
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

/**
 * Helper to return clean progress stats inside the current level (0..FLOORS_PER_LEVEL).
 */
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
