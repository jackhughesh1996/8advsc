/**
 * Neon Hoops — Headless 1v1 Side-View Streetball Simulation Engine
 *
 * Pure JS physics & state machine (zero DOM dependencies):
 *  - 2 × 75s halves (+ 30s Sudden-Death Overtime if tied at full time)
 *  - Side-view 1v1 streetball with running, jumping, shot-timing meter, dunks, steals, blocks, and live rebounds
 *  - Streetball scoring: 2 pts inside the arc, 3 pts from beyond the 3-point line
 *  - Spaced-practice Question Terminal triggers:
 *      • Gold Money Ball (midcourt collectible + Halftime) -> Correct arms 2× basket value + 150 bonus pts
 *      • Fire Mode (E / Shift / button, 2 charges + 1 at Halftime) -> Correct ignites 14s ON FIRE! boost;
 *        wrong triggers 8s Rival Lockdown Defense
 *      • Clutch Moments (2 per match) -> Automatic on rival lead-taking/extending shots or trailing buzzer-beater;
 *        correct rejects the shot or drains a buzzer-beater (+120 bonus pts)
 */

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 600;

export const COURT_LEFT = 54;
export const COURT_RIGHT = 906;
export const COURT_CENTER_X = ARENA_WIDTH * 0.5;
export const FLOOR_Y = 516;

export const LEFT_BACKBOARD_X = 84;
export const RIGHT_BACKBOARD_X = 876;
export const BACKBOARD_TOP = 186;
export const BACKBOARD_BOTTOM = 286;

export const LEFT_RIM_X = 118;
export const RIGHT_RIM_X = 842;
export const RIM_Y = 264;
export const RIM_HALF_W = 24;
export const RIM_PEG_RADIUS = 3.5;

export const LEFT_THREE_PT_X = 296;
export const RIGHT_THREE_PT_X = 664;
export const DUNK_ZONE_RANGE = 96;

export const PLAYER_RADIUS = 18;
export const PLAYER_HEIGHT = 56;
export const BALL_RADIUS = 11;

export const DEFAULT_HALF_SEC = 75;
export const OVERTIME_HALF_SEC = 30;
export const CLUTCH_SAVES_PER_MATCH = 2;
export const INITIAL_FIRE_CHARGES = 2;

export const POINTS_PER_BASKET_UNIT = 100;
export const SWISH_BONUS_POINTS = 50;
export const DUNK_BONUS_POINTS = 75;
export const STEAL_POINTS = 25;
export const BLOCK_POINTS = 40;
export const HALFTIME_BONUS_POINTS = 150;
export const MONEY_BALL_BONUS_POINTS = 150;
export const CLUTCH_SAVE_BONUS_POINTS = 120;
export const FIRE_ACTIVATION_POINTS = 50;

export const FIRE_DURATION_SEC = 14;
export const AI_LOCKDOWN_DURATION_SEC = 8;
export const MONEY_BALL_SPAWN_INTERVAL_SEC = 20;
export const DEFAULT_ENERGY_CHECK_SEC = 30;
export const ENERGY_CHECK_BONUS_POINTS = 50;
export const ENERGY_BOOST_SEC = 6;
export const COLD_HAND_SEC = 4;

const GRAVITY = 1420;
const BALL_GRAVITY = 980;
const BASE_MOVE_SPEED = 292;
const FIRE_MOVE_MULT = 1.24;
const JUMP_VELOCITY = -635;
const FIRE_JUMP_MULT = 1.12;
const SHOT_METER_SPEED = 1.22;
const SWEET_SPOT_CENTER = 0.72;
const BASE_SWEET_HALF_W = 0.11;
const BUFFED_SWEET_HALF_W = 0.185;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function formatMatchClock(secondsRemaining) {
  const safe = Math.max(0, Math.ceil(Number(secondsRemaining) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatHalfLabel(half) {
  if (half === 1) return '1st Half';
  if (half === 2) return '2nd Half';
  return 'Sudden Death';
}

export function getSweetSpotBounds(game) {
  const buffed =
    (game?.fireActiveSec || 0) > 0 ||
    Boolean(game?.moneyBallArmed) ||
    (game?.energyBoostSec || 0) > 0;
  let halfW = buffed ? BUFFED_SWEET_HALF_W : BASE_SWEET_HALF_W;
  if (!buffed && (game?.coldHandSec || 0) > 0) {
    halfW = Math.max(0.05, BASE_SWEET_HALF_W * 0.78);
  }
  return {
    center: SWEET_SPOT_CENTER,
    halfWidth: halfW,
    min: SWEET_SPOT_CENTER - halfW,
    max: SWEET_SPOT_CENTER + halfW,
  };
}

function resetPositionsForInbound(game, possession = 'player') {
  game.player.x = possession === 'player' ? 236 : 330;
  game.player.y = FLOOR_Y;
  game.player.vx = 0;
  game.player.vy = 0;
  game.player.grounded = true;
  game.player.facing = 1;
  game.player.shotCharging = false;
  game.player.shotMeter = 0;
  game.player.stealCooldownSec = 0;
  game.player.stealAnimSec = 0;
  game.player.stunSec = 0;
  game.player.dunkingSec = 0;
  game.player.pickupIgnoreSec = 0;

  game.ai.x = possession === 'ai' ? 724 : 630;
  game.ai.y = FLOOR_Y;
  game.ai.vx = 0;
  game.ai.vy = 0;
  game.ai.grounded = true;
  game.ai.facing = -1;
  game.ai.shotCharging = false;
  game.ai.shotMeter = 0;
  game.ai.stealCooldownSec = 0;
  game.ai.stealAnimSec = 0;
  game.ai.stunSec = 0;
  game.ai.dunkingSec = 0;
  game.ai.pickupIgnoreSec = 0;
  game.ai.decisionCooldownSec = 0.35;

  const holder = possession === 'ai' ? game.ai : game.player;
  game.ball.owner = possession;
  game.ball.x = holder.x + holder.facing * 20;
  game.ball.y = FLOOR_Y - 26;
  game.ball.vx = 0;
  game.ball.vy = 0;
  game.ball.spin = 0;
  game.ball.dribblePhase = 0;
  game.ball.shotBy = null;
  game.ball.shotWorth = 2;
  game.ball.isMoneyBallShot = false;
  game.ball.isFireShot = false;
  game.ball.isDunk = false;
  game.ball.rimTouched = false;
  game.ball.boardTouched = false;
  game.ball.scoredThisFlight = false;
  game.ball.trail = [];
}

function resetForTipOff(game) {
  game.player.x = COURT_CENTER_X - 110;
  game.player.y = FLOOR_Y;
  game.player.vx = 0;
  game.player.vy = 0;
  game.player.grounded = true;
  game.player.facing = 1;
  game.player.shotCharging = false;
  game.player.shotMeter = 0;
  game.player.stealCooldownSec = 0;
  game.player.stealAnimSec = 0;
  game.player.stunSec = 0;
  game.player.dunkingSec = 0;
  game.player.pickupIgnoreSec = 0;

  game.ai.x = COURT_CENTER_X + 110;
  game.ai.y = FLOOR_Y;
  game.ai.vx = 0;
  game.ai.vy = 0;
  game.ai.grounded = true;
  game.ai.facing = -1;
  game.ai.shotCharging = false;
  game.ai.shotMeter = 0;
  game.ai.stealCooldownSec = 0;
  game.ai.stealAnimSec = 0;
  game.ai.stunSec = 0;
  game.ai.dunkingSec = 0;
  game.ai.pickupIgnoreSec = 0;
  game.ai.decisionCooldownSec = 0.35;

  game.ball.owner = null;
  game.ball.x = COURT_CENTER_X;
  game.ball.y = FLOOR_Y - 120;
  game.ball.vx = 0;
  game.ball.vy = -120;
  game.ball.spin = 0;
  game.ball.dribblePhase = 0;
  game.ball.shotBy = null;
  game.ball.shotWorth = 2;
  game.ball.isMoneyBallShot = false;
  game.ball.isFireShot = false;
  game.ball.isDunk = false;
  game.ball.rimTouched = false;
  game.ball.boardTouched = false;
  game.ball.scoredThisFlight = false;
  game.ball.trail = [];
}

export function createBasketballGame({
  halfDurationSec = DEFAULT_HALF_SEC,
  overtimeSec = OVERTIME_HALF_SEC,
  clutchSaves = CLUTCH_SAVES_PER_MATCH,
  fireCharges = INITIAL_FIRE_CHARGES,
  energyCheckSec = DEFAULT_ENERGY_CHECK_SEC,
  rng = Math.random,
} = {}) {
  const safeHalfSec = Math.max(3, Number(halfDurationSec) || DEFAULT_HALF_SEC);
  const safeOvertimeSec = Math.max(3, Number(overtimeSec) || OVERTIME_HALF_SEC);
  const safeEnergyCheckSec = Math.max(0, Number(energyCheckSec) || 0);

  const game = {
    status: 'ready',
    prevStatusBeforePause: 'playing',
    half: 1,
    halfDurationSec: safeHalfSec,
    overtimeSec: safeOvertimeSec,
    halfClockSec: safeHalfSec,
    energyCheckSec: safeEnergyCheckSec,
    sinceLastCheckSec: 0,
    energyBoostSec: 0,
    coldHandSec: 0,

    playerPoints: 0,
    aiPoints: 0,
    gamePoints: 0,

    swishes: 0,
    dunks: 0,
    threePointers: 0,
    steals: 0,
    blocks: 0,
    rebounds: 0,

    clutchSavesLeft: Math.max(0, Math.floor(clutchSaves)),
    clutchSavesSuccess: 0,
    fireCharges: Math.max(0, Math.floor(fireCharges)),
    fireActiveSec: 0,
    aiLockdownSec: 0,
    moneyBallArmed: false,

    questionsAnswered: 0,
    questionsCorrect: 0,

    scorePauseTimer: 0,
    nextInboundSide: 'ai',
    pendingClutch: null,
    matchEndReason: null,

    moneyPickup: {
      active: false,
      x: COURT_CENTER_X,
      y: FLOOR_Y - 96,
      bobPhase: 0,
      spawnCooldownSec: 11,
    },

    nets: {
      leftSway: 0,
      leftVel: 0,
      rightSway: 0,
      rightVel: 0,
    },

    rng,

    player: {
      x: COURT_CENTER_X - 110,
      y: FLOOR_Y,
      vx: 0,
      vy: 0,
      grounded: true,
      facing: 1,
      stridePhase: 0,
      shotCharging: false,
      shotMeter: 0,
      stealCooldownSec: 0,
      stealAnimSec: 0,
      stunSec: 0,
      dunkingSec: 0,
      pickupIgnoreSec: 0,
    },
    ai: {
      x: COURT_CENTER_X + 110,
      y: FLOOR_Y,
      vx: 0,
      vy: 0,
      grounded: true,
      facing: -1,
      stridePhase: 0,
      shotCharging: false,
      shotMeter: 0,
      stealCooldownSec: 0,
      stealAnimSec: 0,
      stunSec: 0,
      dunkingSec: 0,
      pickupIgnoreSec: 0,
      decisionCooldownSec: 0.35,
      targetShotX: 250,
    },
    ball: {
      x: COURT_CENTER_X,
      y: FLOOR_Y - 120,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      spin: 0,
      dribblePhase: 0,
      owner: null,
      shotBy: null,
      shotWorth: 2,
      isMoneyBallShot: false,
      isFireShot: false,
      isDunk: false,
      rimTouched: false,
      boardTouched: false,
      scoredThisFlight: false,
      trail: [],
    },
  };

  resetForTipOff(game);
  return game;
}

export function startBasketballMatch(game) {
  if (!game || game.status !== 'ready') return false;
  game.status = 'playing';
  return true;
}

export function requestFireMode(game) {
  if (!game) return false;
  if (game.fireCharges <= 0 || game.fireActiveSec > 0) return false;
  if (game.status !== 'ready' && game.status !== 'playing') return false;
  game.prevStatusBeforePause = game.status;
  game.status = 'fire_pending';
  return true;
}

export function resolveFireOutcome(game, isCorrect) {
  if (!game || game.status !== 'fire_pending') return { activated: false, bonusPoints: 0 };
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.fireCharges = Math.max(0, game.fireCharges - 1);

  let bonusPoints = 0;
  let activated = false;
  if (isCorrect) {
    game.questionsCorrect += 1;
    game.fireActiveSec = FIRE_DURATION_SEC;
    game.aiLockdownSec = 0;
    bonusPoints = FIRE_ACTIVATION_POINTS;
    game.gamePoints += bonusPoints;
    activated = true;
  } else {
    game.aiLockdownSec = AI_LOCKDOWN_DURATION_SEC;
  }

  game.status = game.prevStatusBeforePause === 'ready' ? 'playing' : game.prevStatusBeforePause || 'playing';
  return { activated, bonusPoints };
}

export function resolveMoneyBallOutcome(game, isCorrect) {
  if (!game || game.status !== 'money_ball_pending') {
    return { armed: false, bonusPoints: 0 };
  }
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.moneyPickup.active = false;
  game.moneyPickup.spawnCooldownSec = MONEY_BALL_SPAWN_INTERVAL_SEC;

  let bonusPoints = 0;
  let armed = false;
  if (isCorrect) {
    game.questionsCorrect += 1;
    game.moneyBallArmed = true;
    bonusPoints = MONEY_BALL_BONUS_POINTS;
    game.gamePoints += bonusPoints;
    armed = true;
  }

  game.status = 'playing';
  return { armed, bonusPoints };
}

export function resolveHalftimeOutcome(game, isCorrect) {
  if (!game || game.status !== 'halftime_pending') {
    return { nextHalf: game?.half || 1, bonusPoints: 0, fireAwarded: false, moneyArmed: false };
  }
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;

  let bonusPoints = 0;
  let fireAwarded = false;
  let moneyArmed = false;

  if (isCorrect) {
    game.questionsCorrect += 1;
    bonusPoints = HALFTIME_BONUS_POINTS;
    game.gamePoints += bonusPoints;
    game.fireCharges += 1;
    game.moneyBallArmed = true;
    fireAwarded = true;
    moneyArmed = true;
  }

  game.half = 2;
  game.halfClockSec = game.halfDurationSec;
  game.moneyPickup.active = false;
  game.moneyPickup.spawnCooldownSec = 10;
  resetPositionsForInbound(game, 'player');
  game.status = 'playing';

  return {
    nextHalf: 2,
    bonusPoints,
    fireAwarded,
    moneyArmed,
  };
}

export function resolveClutchOutcome(game, isCorrect) {
  if (!game || game.status !== 'clutch_pending' || !game.pendingClutch) {
    return { saved: false, bonusPoints: 0, type: null, endMatch: false };
  }
  const ctx = game.pendingClutch;
  game.pendingClutch = null;
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.clutchSavesLeft = Math.max(0, game.clutchSavesLeft - 1);

  if (ctx.type === 'block_rival_shot') {
    if (isCorrect) {
      game.questionsCorrect += 1;
      game.clutchSavesSuccess += 1;
      game.blocks += 1;
      game.gamePoints += CLUTCH_SAVE_BONUS_POINTS;
      resetPositionsForInbound(game, 'player');
      game.status = 'playing';
      return {
        saved: true,
        bonusPoints: CLUTCH_SAVE_BONUS_POINTS,
        type: 'block_rival_shot',
        endMatch: false,
      };
    }

    // Rival shot stands
    game.aiPoints += ctx.ptsWorth;
    if (game.half === 3) {
      game.status = 'full_time';
      game.matchEndReason = 'sudden_death';
      return { saved: false, bonusPoints: 0, type: 'block_rival_shot', endMatch: true };
    }
    game.nextInboundSide = 'player';
    game.scorePauseTimer = 0.85;
    game.status = 'score_pause';
    return { saved: false, bonusPoints: 0, type: 'block_rival_shot', endMatch: false };
  }

  // type === 'buzzer_beater'
  if (isCorrect) {
    game.questionsCorrect += 1;
    game.clutchSavesSuccess += 1;
    const baseWorth = 3;
    const multiplier = game.moneyBallArmed ? 2 : 1;
    const ptsWorth = baseWorth * multiplier;
    game.moneyBallArmed = false;
    game.playerPoints += ptsWorth;
    game.threePointers += 1;
    game.swishes += 1;
    game.nets.rightVel = 18;

    const arcadePts = ptsWorth * POINTS_PER_BASKET_UNIT + CLUTCH_SAVE_BONUS_POINTS;
    game.gamePoints += arcadePts;

    if (game.playerPoints === game.aiPoints) {
      game.half = 3;
      game.halfClockSec = game.overtimeSec;
      resetForTipOff(game);
      game.status = 'playing';
      return {
        saved: true,
        bonusPoints: arcadePts,
        ptsWorth,
        enteredOvertime: true,
        type: 'buzzer_beater',
        endMatch: false,
      };
    }

    game.status = 'full_time';
    game.matchEndReason = 'buzzer_beater';
    return {
      saved: true,
      bonusPoints: arcadePts,
      ptsWorth,
      enteredOvertime: false,
      type: 'buzzer_beater',
      endMatch: true,
    };
  }

  game.status = 'full_time';
  game.matchEndReason = 'regulation';
  return {
    saved: false,
    bonusPoints: 0,
    ptsWorth: 0,
    enteredOvertime: false,
    type: 'buzzer_beater',
    endMatch: true,
  };
}

export function resolveEnergyCheckOutcome(game, outcome = false) {
  if (!game || game.status !== 'energy_check_pending') {
    return { boosted: false, salvaged: false, bonusPoints: 0 };
  }
  const isCorrect = typeof outcome === 'boolean' ? outcome : Boolean(outcome?.isCorrect);
  const salvaged = !isCorrect && Boolean(typeof outcome === 'object' && outcome?.salvaged);
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.status = 'playing';

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.gamePoints += ENERGY_CHECK_BONUS_POINTS;
    game.energyBoostSec = ENERGY_BOOST_SEC;
    game.coldHandSec = 0;
    return { boosted: true, salvaged: false, bonusPoints: ENERGY_CHECK_BONUS_POINTS };
  }

  if (!salvaged) {
    game.coldHandSec = COLD_HAND_SEC;
    game.energyBoostSec = 0;
  }
  return { boosted: false, salvaged, bonusPoints: 0 };
}

export function launchPlayerShot(game, meterOverride = null) {
  if (!game || game.ball.owner !== 'player') return null;

  const isDunkRange =
    !game.player.grounded && Math.abs(game.player.x - RIGHT_RIM_X) <= DUNK_ZONE_RANGE && game.player.y <= FLOOR_Y - 18;

  const isThree = game.player.x <= RIGHT_THREE_PT_X;
  const shotWorth = isThree ? 3 : 2;
  const isMoneyBallShot = Boolean(game.moneyBallArmed);
  const isFireShot = game.fireActiveSec > 0;
  game.moneyBallArmed = false;

  game.ball.owner = null;
  game.ball.shotBy = 'player';
  game.ball.shotWorth = shotWorth;
  game.ball.isMoneyBallShot = isMoneyBallShot;
  game.ball.isFireShot = isFireShot;
  game.ball.isDunk = isDunkRange;
  game.ball.rimTouched = false;
  game.ball.boardTouched = false;
  game.ball.scoredThisFlight = false;
  game.player.shotCharging = false;

  if (isDunkRange) {
    game.player.dunkingSec = 0.28;
    game.player.x = clamp(RIGHT_RIM_X - 28, COURT_LEFT + 30, COURT_RIGHT - 30);
    game.player.y = Math.min(game.player.y, RIM_Y + 18);
    game.player.vx = 95;
    game.player.vy = 40;
    game.player.pickupIgnoreSec = 0.45;
    game.ball.x = RIGHT_RIM_X;
    game.ball.y = RIM_Y - 16;
    game.ball.vx = 0;
    game.ball.vy = 260;
    game.ball.spin = 8;
    return { kind: 'dunk', quality: 'perfect', shotWorth, isMoneyBallShot, isFireShot };
  }

  const meter = meterOverride !== null ? clamp(meterOverride, 0, 1.05) : clamp(game.player.shotMeter, 0, 1.05);
  const bounds = getSweetSpotBounds(game);
  const delta = meter - bounds.center;
  const absDelta = Math.abs(delta);

  let quality = 'good';
  let missOffsetX = 0;
  if (absDelta <= bounds.halfWidth) {
    quality = absDelta <= bounds.halfWidth * 0.45 ? 'perfect' : 'good';
    missOffsetX = delta * 18;
  } else if (delta < 0) {
    quality = 'early';
    // Short shot hits front rim
    missOffsetX = -24 - (absDelta - bounds.halfWidth) * 45;
  } else {
    quality = 'late';
    // Long shot hits backboard / back rim
    missOffsetX = 24 + (absDelta - bounds.halfWidth) * 45;
  }

  const startX = game.player.x + 12;
  const startY = game.player.y - 44;
  game.ball.x = startX;
  game.ball.y = startY;
  game.player.pickupIgnoreSec = 0.35;

  const dist = Math.max(80, RIGHT_RIM_X - startX);
  const tFlight = clamp(0.86 + dist / 950, 0.86, 1.32);
  const targetX = RIGHT_RIM_X + missOffsetX;
  const targetY = RIM_Y - 10;

  game.ball.vx = (targetX - startX) / tFlight;
  game.ball.vy = (targetY - startY - 0.5 * BALL_GRAVITY * tFlight * tFlight) / tFlight;
  game.ball.spin = 9;
  game.player.shotMeter = 0;

  return { kind: 'jump_shot', quality, shotWorth, isMoneyBallShot, isFireShot };
}

function launchAiShot(game) {
  if (!game || game.ball.owner !== 'ai') return null;

  const isDunkRange =
    !game.ai.grounded && Math.abs(game.ai.x - LEFT_RIM_X) <= DUNK_ZONE_RANGE && game.ai.y <= FLOOR_Y - 18;

  const isThree = game.ai.x >= LEFT_THREE_PT_X;
  const shotWorth = isThree ? 3 : 2;

  game.ball.owner = null;
  game.ball.shotBy = 'ai';
  game.ball.shotWorth = shotWorth;
  game.ball.isMoneyBallShot = false;
  game.ball.isFireShot = false;
  game.ball.isDunk = isDunkRange;
  game.ball.rimTouched = false;
  game.ball.boardTouched = false;
  game.ball.scoredThisFlight = false;
  game.ai.shotCharging = false;
  game.ai.shotMeter = 0;

  if (isDunkRange) {
    game.ai.dunkingSec = 0.28;
    game.ai.x = clamp(LEFT_RIM_X + 28, COURT_LEFT + 30, COURT_RIGHT - 30);
    game.ai.y = Math.min(game.ai.y, RIM_Y + 18);
    game.ai.vx = -95;
    game.ai.vy = 40;
    game.ai.pickupIgnoreSec = 0.45;
    game.ball.x = LEFT_RIM_X;
    game.ball.y = RIM_Y - 16;
    game.ball.vx = 0;
    game.ball.vy = 250;
    game.ball.spin = -8;
    return { kind: 'dunk', shotWorth };
  }

  const startX = game.ai.x - 12;
  const startY = game.ai.y - 44;
  game.ball.x = startX;
  game.ball.y = startY;
  game.ai.pickupIgnoreSec = 0.38;

  // Contested shots have higher miss variance
  const distToPlayer = Math.hypot(game.player.x - game.ai.x, game.player.y - game.ai.y);
  const contested = distToPlayer < 82 && !game.player.grounded;
  const makeThreshold = contested ? 0.42 : game.aiLockdownSec > 0 ? 0.72 : 0.58;
  const roll = game.rng();
  const makeShot = roll < makeThreshold;
  const missOffsetX = makeShot ? (game.rng() - 0.5) * 10 : (game.rng() < 0.5 ? -25 : 26);

  const dist = Math.max(80, startX - LEFT_RIM_X);
  const tFlight = clamp(0.86 + dist / 950, 0.86, 1.32);
  const targetX = LEFT_RIM_X + missOffsetX;
  const targetY = RIM_Y - 10;

  game.ball.vx = (targetX - startX) / tFlight;
  game.ball.vy = (targetY - startY - 0.5 * BALL_GRAVITY * tFlight * tFlight) / tFlight;
  game.ball.spin = -9;

  return { kind: 'jump_shot', shotWorth };
}

function updateEntityVertical(entity, dt, speedJumpMult = 1) {
  if (!entity.grounded) {
    entity.vy += GRAVITY * dt;
    entity.y += entity.vy * dt;
    if (entity.y >= FLOOR_Y) {
      entity.y = FLOOR_Y;
      entity.vy = 0;
      entity.grounded = true;
    }
  }
  return speedJumpMult;
}

function collideBallWithBackboard(ball, boardX, normalSign, events) {
  if (ball.y < BACKBOARD_TOP - ball.radius || ball.y > BACKBOARD_BOTTOM + ball.radius) return;
  const dist = ball.x - boardX;
  if (Math.abs(dist) < ball.radius + 4) {
    const approaching = normalSign > 0 ? ball.vx < 0 : ball.vx > 0;
    ball.x = boardX + normalSign * (ball.radius + 4);
    if (approaching) {
      ball.vx = -ball.vx * 0.74;
      ball.boardTouched = true;
      events.push({ type: 'backboard_hit', x: boardX, y: ball.y });
    }
  }
}

function collideBallWithPeg(ball, pegX, pegY, events) {
  const dx = ball.x - pegX;
  const dy = ball.y - pegY;
  const dist = Math.hypot(dx, dy);
  const minDist = ball.radius + RIM_PEG_RADIUS;
  if (dist > 0.001 && dist < minDist) {
    const nx = dx / dist;
    const ny = dy / dist;
    ball.x = pegX + nx * minDist;
    ball.y = pegY + ny * minDist;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= 1.66 * vn * nx;
      ball.vy -= 1.66 * vn * ny;
      ball.rimTouched = true;
      events.push({ type: 'rim_hit', x: pegX, y: pegY });
    }
  }
}

function stepAiController(game, dt, events) {
  const ai = game.ai;
  const ball = game.ball;

  if (ai.stunSec > 0) {
    ai.vx = 0;
    return;
  }

  const speed = (game.aiLockdownSec > 0 ? BASE_MOVE_SPEED * 1.16 : BASE_MOVE_SPEED * 0.94);

  if (ball.owner === 'ai') {
    ai.facing = -1;
    ai.decisionCooldownSec = Math.max(0, ai.decisionCooldownSec - dt);

    // Advance toward left hoop to take an open 3pt or drive for 2pt/dunk
    const desiredX = ai.targetShotX || 260;
    if (ai.x > desiredX + 12) {
      ai.vx = -speed;
      ai.stridePhase += dt * 11;
    } else if (ai.x < desiredX - 18) {
      ai.vx = speed * 0.85;
      ai.stridePhase += dt * 9;
    } else {
      ai.vx = 0;
    }

    const inRangeToShoot = ai.x <= 345 && ai.decisionCooldownSec <= 0;
    if (inRangeToShoot) {
      if (ai.x <= LEFT_RIM_X + 92 && ai.grounded && game.rng() < 0.45) {
        // Drive dunk leap!
        ai.vy = JUMP_VELOCITY * 0.96;
        ai.grounded = false;
      } else if (ai.grounded) {
        ai.vy = JUMP_VELOCITY * 0.82;
        ai.grounded = false;
      }
      const shot = launchAiShot(game);
      if (shot) {
        events.push({ type: shot.kind === 'dunk' ? 'dunk' : 'shot', by: 'ai', x: ai.x, y: ai.y });
      }
      ai.targetShotX = game.rng() < 0.38 ? 318 : game.rng() < 0.5 ? 240 : 185;
      ai.decisionCooldownSec = 0.65;
    }
  } else if (ball.owner === 'player') {
    // Defend between player and right hoop
    const guardX = clamp(game.player.x + 56, COURT_LEFT + 44, RIGHT_RIM_X - 24);
    const diffX = guardX - ai.x;
    ai.facing = game.player.x < ai.x ? -1 : 1;

    if (Math.abs(diffX) > 10) {
      ai.vx = Math.sign(diffX) * speed * (game.aiLockdownSec > 0 ? 1.04 : 0.88);
      ai.stridePhase += dt * 10;
    } else {
      ai.vx = 0;
    }

    // Attempt steal or jump contest occasionally
    const distToPlayer = Math.abs(game.player.x - ai.x);
    if (distToPlayer < 52 && ai.stealCooldownSec <= 0 && game.player.shotCharging && ai.grounded) {
      ai.vy = JUMP_VELOCITY * 0.88;
      ai.grounded = false;
      ai.stealCooldownSec = 1.05;
    } else if (
      distToPlayer < 46 &&
      ai.grounded &&
      ai.stealCooldownSec <= 0 &&
      game.aiLockdownSec > 0 &&
      game.rng() < 0.04
    ) {
      ai.stealCooldownSec = 1.2;
      ai.stealAnimSec = 0.22;
      game.player.stunSec = 0.35;
      game.player.shotCharging = false;
      game.player.shotMeter = 0;
      ball.owner = 'ai';
      events.push({ type: 'ai_steal', x: ai.x, y: ai.y });
    }
  } else {
    // Loose ball: chase rebound!
    const diffX = ball.x - ai.x;
    ai.facing = diffX >= 0 ? 1 : -1;
    if (Math.abs(diffX) > 10) {
      ai.vx = Math.sign(diffX) * speed;
      ai.stridePhase += dt * 10;
    } else {
      ai.vx = 0;
    }
    if (Math.abs(diffX) < 42 && ball.y < FLOOR_Y - 58 && ball.y > FLOOR_Y - 170 && ai.grounded && ball.vy > -40) {
      ai.vy = JUMP_VELOCITY * 0.9;
      ai.grounded = false;
    }
  }

  ai.x = clamp(ai.x + ai.vx * dt, COURT_LEFT + PLAYER_RADIUS, COURT_RIGHT - PLAYER_RADIUS);
  updateEntityVertical(ai, dt);
}

export function stepBasketballGame(game, dt, input = {}) {
  const events = [];
  if (!game) return { status: 'full_time', events };
  if (
    game.status === 'full_time' ||
    game.status === 'halftime_pending' ||
    game.status === 'money_ball_pending' ||
    game.status === 'clutch_pending' ||
    game.status === 'fire_pending' ||
    game.status === 'energy_check_pending'
  ) {
    return { status: game.status, events };
  }

  const safeDt = clamp(Number(dt) || 0, 0, 0.05);
  const moveX = clamp(Number(input.moveX) || 0, -1, 1);
  const jumpPressed = Boolean(input.jumpPressed);
  const actionHeld = Boolean(input.actionHeld);
  const actionPressed = Boolean(input.actionPressed);
  const actionReleased = Boolean(input.actionReleased);

  // Decay net spring physics regardless of pause-between-baskets
  for (const side of ['left', 'right']) {
    const swayKey = `${side}Sway`;
    const velKey = `${side}Vel`;
    const force = -140 * game.nets[swayKey] - 9 * game.nets[velKey];
    game.nets[velKey] += force * safeDt;
    game.nets[swayKey] += game.nets[velKey] * safeDt;
  }

  if (game.status === 'ready') {
    const anyInput = Math.abs(moveX) > 0.05 || jumpPressed || actionPressed || actionHeld;
    if (!anyInput) {
      return { status: game.status, events };
    }
    game.status = 'playing';
    events.push({ type: 'tipoff' });
  }

  if (game.status === 'score_pause') {
    game.scorePauseTimer = Math.max(0, game.scorePauseTimer - safeDt);
    if (game.scorePauseTimer <= 0) {
      resetPositionsForInbound(game, game.nextInboundSide || 'ai');
      game.status = 'playing';
      events.push({ type: 'inbound', side: game.nextInboundSide });
    }
    return { status: game.status, events };
  }

  // Update active buffs & cooldowns
  if (game.fireActiveSec > 0) game.fireActiveSec = Math.max(0, game.fireActiveSec - safeDt);
  if (game.aiLockdownSec > 0) game.aiLockdownSec = Math.max(0, game.aiLockdownSec - safeDt);
  if (game.energyBoostSec > 0) game.energyBoostSec = Math.max(0, game.energyBoostSec - safeDt);
  if (game.coldHandSec > 0) game.coldHandSec = Math.max(0, game.coldHandSec - safeDt);
  game.sinceLastCheckSec = (game.sinceLastCheckSec || 0) + safeDt;

  for (const actor of [game.player, game.ai]) {
    if (actor.stealCooldownSec > 0) actor.stealCooldownSec = Math.max(0, actor.stealCooldownSec - safeDt);
    if (actor.stealAnimSec > 0) actor.stealAnimSec = Math.max(0, actor.stealAnimSec - safeDt);
    if (actor.stunSec > 0) actor.stunSec = Math.max(0, actor.stunSec - safeDt);
    if (actor.dunkingSec > 0) actor.dunkingSec = Math.max(0, actor.dunkingSec - safeDt);
    if (actor.pickupIgnoreSec > 0) actor.pickupIgnoreSec = Math.max(0, actor.pickupIgnoreSec - safeDt);
  }

  // Update Money Ball midcourt collectible spawn & bob
  game.moneyPickup.bobPhase += safeDt * 3.4;
  if (!game.moneyPickup.active && !game.moneyBallArmed && game.half <= 2) {
    game.moneyPickup.spawnCooldownSec -= safeDt;
    if (game.moneyPickup.spawnCooldownSec <= 0) {
      game.moneyPickup.active = true;
      game.moneyPickup.x = COURT_CENTER_X + (game.rng() - 0.5) * 140;
      game.moneyPickup.y = FLOOR_Y - 110;
      events.push({ type: 'money_pickup_spawned', x: game.moneyPickup.x, y: game.moneyPickup.y });
    }
  }

  // Update Player movement & actions
  const player = game.player;
  const fireMult = (game.fireActiveSec > 0 ? FIRE_MOVE_MULT : 1) * (game.energyBoostSec > 0 ? 1.12 : 1);
  const jumpMult = game.fireActiveSec > 0 ? FIRE_JUMP_MULT : 1;

  if (player.stunSec > 0) {
    player.vx = 0;
  } else {
    const chargeSpeedFactor = player.shotCharging ? 0.55 : 1;
    player.vx = moveX * BASE_MOVE_SPEED * fireMult * chargeSpeedFactor;
    if (Math.abs(moveX) > 0.05) {
      player.facing = moveX > 0 ? 1 : -1;
      player.stridePhase += safeDt * 12 * fireMult;
    }
    if (jumpPressed && player.grounded) {
      player.vy = JUMP_VELOCITY * jumpMult;
      player.grounded = false;
      events.push({ type: 'jump', by: 'player', x: player.x, y: player.y });
    }
  }

  player.x = clamp(player.x + player.vx * safeDt, COURT_LEFT + PLAYER_RADIUS, COURT_RIGHT - PLAYER_RADIUS);
  updateEntityVertical(player, safeDt);

  // Player Offense: Dunk or Shot Meter charge & release
  if (game.ball.owner === 'player' && player.stunSec <= 0) {
    const dunkReady =
      !player.grounded && Math.abs(player.x - RIGHT_RIM_X) <= DUNK_ZONE_RANGE && player.y <= FLOOR_Y - 18;
    if (dunkReady && (actionPressed || actionReleased)) {
      const shot = launchPlayerShot(game);
      if (shot) {
        events.push({ type: 'dunk', by: 'player', x: RIGHT_RIM_X, y: RIM_Y });
      }
    } else if (actionHeld) {
      player.shotCharging = true;
      player.shotMeter += SHOT_METER_SPEED * safeDt;
      if (player.shotMeter >= 1.05) {
        const shot = launchPlayerShot(game, 1.05);
        if (shot) {
          events.push({ type: 'shot', by: 'player', quality: shot.quality, x: player.x, y: player.y });
        }
      }
    } else if (actionReleased && player.shotCharging) {
      const shot = launchPlayerShot(game);
      if (shot) {
        events.push({ type: 'shot', by: 'player', quality: shot.quality, x: player.x, y: player.y });
      }
    }
  } else {
    player.shotCharging = false;
    player.shotMeter = 0;

    // Player Defense: Block airborne shot OR grounded steal swipe
    if (actionPressed && player.stunSec <= 0) {
      if (!player.grounded && game.ball.owner === null && game.ball.shotBy === 'ai') {
        const dBall = Math.hypot(game.ball.x - player.x, game.ball.y - (player.y - 34));
        if (dBall <= 54) {
          game.ball.vx = Math.abs(game.ball.vx) * 0.8 + 180;
          game.ball.vy = -210;
          game.ball.shotBy = null;
          game.blocks += 1;
          const pts = Math.round(BLOCK_POINTS * (game.fireActiveSec > 0 ? 1.5 : 1));
          game.gamePoints += pts;
          events.push({ type: 'block', x: game.ball.x, y: game.ball.y, points: pts });
        }
      } else if (player.stealCooldownSec <= 0) {
        player.stealCooldownSec = 0.55;
        player.stealAnimSec = 0.22;
        if (game.ball.owner === 'ai') {
          const dist = Math.hypot(game.ai.x - player.x, game.ai.y - player.y);
          if (dist <= 54) {
            game.ai.stunSec = 0.45;
            game.ball.owner = 'player';
            game.steals += 1;
            const pts = Math.round(STEAL_POINTS * (game.fireActiveSec > 0 ? 1.5 : 1));
            game.gamePoints += pts;
            events.push({ type: 'steal', x: player.x, y: player.y - 26, points: pts });
          } else {
            events.push({ type: 'steal_whiff', x: player.x, y: player.y });
          }
        }
      }
    }
  }

  // Update AI opponent
  stepAiController(game, safeDt, events);

  // Check Money Ball pickup collection
  if (game.moneyPickup.active) {
    const dPickup = Math.hypot(player.x - game.moneyPickup.x, (player.y - 28) - game.moneyPickup.y);
    if (dPickup <= 42) {
      game.moneyPickup.active = false;
      game.status = 'money_ball_pending';
      events.push({ type: 'money_pickup_collected', x: game.moneyPickup.x, y: game.moneyPickup.y });
      return { status: game.status, events };
    }
  }

  // Update Ball Physics
  const ball = game.ball;
  if (ball.owner === 'player' || ball.owner === 'ai') {
    const carrier = ball.owner === 'player' ? player : game.ai;
    const prevPhase = ball.dribblePhase;
    ball.dribblePhase += safeDt * (Math.abs(carrier.vx) > 20 ? 12 : 6);
    if (Math.floor(prevPhase / Math.PI) !== Math.floor(ball.dribblePhase / Math.PI) && carrier.grounded) {
      events.push({ type: 'dribble', x: ball.x, y: FLOOR_Y });
    }
    const bounceOffset = carrier.grounded ? Math.abs(Math.sin(ball.dribblePhase)) * 18 : 26;
    ball.x = carrier.x + carrier.facing * 20;
    ball.y = carrier.y - 38 + (18 - bounceOffset);
    ball.vx = carrier.vx;
    ball.vy = carrier.vy;
    ball.trail = [];
  } else {
    const prevY = ball.y;
    ball.vy += BALL_GRAVITY * safeDt;
    ball.x += ball.vx * safeDt;
    ball.y += ball.vy * safeDt;
    ball.spin += (ball.vx * 0.03) * safeDt;

    if (ball.isFireShot || ball.isMoneyBallShot || game.fireActiveSec > 0) {
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 14) ball.trail.shift();
    } else if (ball.trail.length > 0) {
      ball.trail.shift();
    }

    // Wall bounds
    if (ball.x - ball.radius < COURT_LEFT) {
      ball.x = COURT_LEFT + ball.radius;
      ball.vx = Math.abs(ball.vx) * 0.72;
    } else if (ball.x + ball.radius > COURT_RIGHT) {
      ball.x = COURT_RIGHT - ball.radius;
      ball.vx = -Math.abs(ball.vx) * 0.72;
    }

    // Floor bounce
    if (ball.y + ball.radius >= FLOOR_Y) {
      ball.y = FLOOR_Y - ball.radius;
      if (Math.abs(ball.vy) > 95) {
        ball.vy = -ball.vy * 0.72;
        ball.vx *= 0.88;
        events.push({ type: 'bounce', x: ball.x, y: FLOOR_Y });
      } else {
        ball.vy = 0;
        ball.vx *= 0.92;
      }
      ball.shotBy = null;
      ball.isDunk = false;
    }

    // Backboard & Rim peg collisions
    collideBallWithBackboard(ball, LEFT_BACKBOARD_X, 1, events);
    collideBallWithBackboard(ball, RIGHT_BACKBOARD_X, -1, events);
    collideBallWithPeg(ball, LEFT_RIM_X - RIM_HALF_W, RIM_Y, events);
    collideBallWithPeg(ball, LEFT_RIM_X + RIM_HALF_W, RIM_Y, events);
    collideBallWithPeg(ball, RIGHT_RIM_X - RIM_HALF_W, RIM_Y, events);
    collideBallWithPeg(ball, RIGHT_RIM_X + RIM_HALF_W, RIM_Y, events);

    // Check made baskets (ball falling cleanly through rim)
    if (!ball.scoredThisFlight && ball.vy > 0 && prevY <= RIM_Y && ball.y >= RIM_Y) {
      // Player scores in Right Hoop
      if (Math.abs(ball.x - RIGHT_RIM_X) <= RIM_HALF_W - 4) {
        ball.scoredThisFlight = true;
        game.nets.rightVel = 18;
        const baseWorth = ball.shotWorth === 3 ? 3 : 2;
        const mult = ball.isMoneyBallShot ? 2 : 1;
        const ptsWorth = baseWorth * mult;
        const isSwish = !ball.rimTouched && !ball.boardTouched && !ball.isDunk;

        game.playerPoints += ptsWorth;
        if (baseWorth === 3) game.threePointers += 1;
        if (isSwish) game.swishes += 1;
        if (ball.isDunk) game.dunks += 1;

        const fireScoreMult = game.fireActiveSec > 0 ? 1.5 : 1;
        const styleBonus = ball.isDunk ? DUNK_BONUS_POINTS : isSwish ? SWISH_BONUS_POINTS : 0;
        const arcadePts = Math.round((ptsWorth * POINTS_PER_BASKET_UNIT + styleBonus) * fireScoreMult);
        game.gamePoints += arcadePts;

        events.push({
          type: 'basket_player',
          ptsWorth,
          arcadePts,
          isThree: baseWorth === 3,
          isMoneyBall: ball.isMoneyBallShot,
          isSwish,
          isDunk: ball.isDunk,
          x: RIGHT_RIM_X,
          y: RIM_Y,
        });

        if (game.half === 3) {
          game.status = 'full_time';
          game.matchEndReason = 'sudden_death';
          events.push({ type: 'match_over', winner: 'player' });
          return { status: game.status, events };
        }

        game.nextInboundSide = 'ai';
        game.scorePauseTimer = 0.9;
        game.status = 'score_pause';
        return { status: game.status, events };
      }

      // AI scores in Left Hoop
      if (Math.abs(ball.x - LEFT_RIM_X) <= RIM_HALF_W - 4) {
        ball.scoredThisFlight = true;
        game.nets.leftVel = -18;
        const ptsWorth = ball.shotWorth === 3 ? 3 : 2;

        // Check Clutch Block Review eligibility!
        const rivalTakesOrExtendsLead = game.aiPoints + ptsWorth >= game.playerPoints;
        if (game.clutchSavesLeft > 0 && (rivalTakesOrExtendsLead || game.half === 3)) {
          game.pendingClutch = {
            type: 'block_rival_shot',
            ptsWorth,
            isThree: ptsWorth === 3,
          };
          game.status = 'clutch_pending';
          events.push({ type: 'clutch_triggered', clutchType: 'block_rival_shot', ptsWorth });
          return { status: game.status, events };
        }

        game.aiPoints += ptsWorth;
        events.push({
          type: 'basket_ai',
          ptsWorth,
          isThree: ptsWorth === 3,
          x: LEFT_RIM_X,
          y: RIM_Y,
        });

        if (game.half === 3) {
          game.status = 'full_time';
          game.matchEndReason = 'sudden_death';
          events.push({ type: 'match_over', winner: 'ai' });
          return { status: game.status, events };
        }

        game.nextInboundSide = 'player';
        game.scorePauseTimer = 0.9;
        game.status = 'score_pause';
        return { status: game.status, events };
      }
    }

    // Rebound / Loose ball pickup (only after shot hits rim/backboard/floor or is a loose ball)
    const isLooseForPickup = ball.shotBy === null || ball.rimTouched || ball.boardTouched;
    const dPlayer = Math.hypot(ball.x - player.x, ball.y - (player.y - 30));
    const dAi = Math.hypot(ball.x - game.ai.x, ball.y - (game.ai.y - 30));
    const playerCanGrab =
      isLooseForPickup && player.pickupIgnoreSec <= 0 && !ball.scoredThisFlight && dPlayer <= 34;
    const aiCanGrab =
      isLooseForPickup && game.ai.pickupIgnoreSec <= 0 && !ball.scoredThisFlight && dAi <= 34;

    if (playerCanGrab && (!aiCanGrab || dPlayer <= dAi)) {
      ball.owner = 'player';
      if (ball.rimTouched || ball.boardTouched) {
        game.rebounds += 1;
        events.push({ type: 'rebound', by: 'player', x: ball.x, y: ball.y });
      }
      ball.shotBy = null;
      ball.trail = [];
    } else if (aiCanGrab) {
      ball.owner = 'ai';
      ball.shotBy = null;
      ball.trail = [];
    }
  }

  // Advance Match Clock
  if (game.half === 1 || game.half === 2) {
    game.halfClockSec = Math.max(0, game.halfClockSec - safeDt);
    if (game.halfClockSec <= 0) {
      if (game.half === 1) {
        game.status = 'halftime_pending';
        events.push({ type: 'halftime' });
        return { status: game.status, events };
      }

      // End of 2nd Half
      if (game.playerPoints < game.aiPoints && game.aiPoints - game.playerPoints <= 4 && game.clutchSavesLeft > 0) {
        game.pendingClutch = { type: 'buzzer_beater' };
        game.status = 'clutch_pending';
        events.push({ type: 'clutch_triggered', clutchType: 'buzzer_beater' });
        return { status: game.status, events };
      }

      if (game.playerPoints === game.aiPoints) {
        game.half = 3;
        game.halfClockSec = game.overtimeSec;
        resetForTipOff(game);
        events.push({ type: 'overtime_started' });
        return { status: game.status, events };
      }

      game.status = 'full_time';
      game.matchEndReason = 'regulation';
      events.push({
        type: 'match_over',
        winner: game.playerPoints > game.aiPoints ? 'player' : 'ai',
      });
      return { status: game.status, events };
    }
  } else if (game.half === 3) {
    // Sudden-Death Overtime clock ticks down as urgency cue, sudden-death continues on next score
    game.halfClockSec = Math.max(0, game.halfClockSec - safeDt);
  }

  if (
    game.status === 'playing' &&
    game.energyCheckSec > 0 &&
    game.sinceLastCheckSec >= game.energyCheckSec &&
    game.halfClockSec > 4
  ) {
    game.status = 'energy_check_pending';
    game.sinceLastCheckSec = 0;
    events.push({ type: 'energy_check_triggered' });
    return { status: game.status, events };
  }

  return { status: game.status, events };
}
