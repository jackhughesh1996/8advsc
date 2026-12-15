/**
 * Neon Soccer — Headless Top-Down 2D Arcade Simulation Engine
 *
 * Pure JS state machine & physics engine (zero DOM dependencies):
 *  - 2 × 60s halves (+ 30s Golden Goal overtime if tied at full time)
 *  - Player striker + autonomous goalkeeper vs. AI striker + AI goalkeeper
 *  - Soft dribble magnetism, charged directional kicks, lunge tackles, goalpost bounces
 *  - Spaced-practice triggers:
 *      • Halftime Review (end of Half 1) -> +150 pts, +1 Super Shot charge, 10s Kickoff Surge
 *      • Super Shot Boost (manual, 2 charges) -> 12s blazing 2× goal points & high-velocity shot
 *      • VAR Save (automatic on conceded goal, 2 per match) -> overturns goal + 100 pts
 */

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 600;

export const PITCH_LEFT = 84;
export const PITCH_RIGHT = 876;
export const PITCH_TOP = 64;
export const PITCH_BOTTOM = 536;
export const PITCH_CENTER_X = ARENA_WIDTH * 0.5;
export const PITCH_CENTER_Y = ARENA_HEIGHT * 0.5;

export const GOAL_HALF_H = 84;
export const GOAL_TOP = PITCH_CENTER_Y - GOAL_HALF_H;
export const GOAL_BOTTOM = PITCH_CENTER_Y + GOAL_HALF_H;
export const GOAL_DEPTH = 40;

export const DEFAULT_HALF_SEC = 60;
export const OVERTIME_HALF_SEC = 30;
export const VAR_SAVES_PER_MATCH = 2;
export const INITIAL_SUPER_SHOTS = 2;

export const GOAL_BASE_POINTS = 150;
export const HALFTIME_BONUS_POINTS = 150;
export const VAR_SAVE_BONUS_POINTS = 100;
export const SUPER_SHOT_ACTIVATION_POINTS = 50;
export const SHOT_ON_TARGET_POINTS = 25;
export const TACKLE_STEAL_POINTS = 15;

export const SUPER_SHOT_DURATION_SEC = 12;
export const KICKOFF_SURGE_DURATION_SEC = 10;
export const AI_PRESS_DURATION_SEC = 8;
export const DEFAULT_STAMINA_CHECK_SEC = 30;
export const STAMINA_CHECK_BONUS_POINTS = 50;
export const STAMINA_BOOST_SEC = 6;
export const STAMINA_FATIGUE_SEC = 4;

const PLAYER_RADIUS = 17;
const KEEPER_RADIUS = 12;
const BALL_RADIUS = 10;
const POST_RADIUS = 5;

const GOAL_POSTS = [
  { x: PITCH_LEFT, y: GOAL_TOP },
  { x: PITCH_LEFT, y: GOAL_BOTTOM },
  { x: PITCH_RIGHT, y: GOAL_TOP },
  { x: PITCH_RIGHT, y: GOAL_BOTTOM },
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function hypot(dx, dy) {
  return Math.hypot(dx, dy);
}

function normalize(dx, dy, fallbackX = 1, fallbackY = 0) {
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) return { x: fallbackX, y: fallbackY };
  return { x: dx / len, y: dy / len };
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
  return 'Golden Goal';
}

function resetEntitiesForKickoff(game, kickOffTo = 'center') {
  const offset = kickOffTo === 'player' ? -36 : kickOffTo === 'ai' ? 36 : 0;

  game.player.x = PITCH_CENTER_X - 96;
  game.player.y = PITCH_CENTER_Y;
  game.player.vx = 0;
  game.player.vy = 0;
  game.player.facingX = 1;
  game.player.facingY = 0;
  game.player.kickCharge = 0;
  game.player.charging = false;
  game.player.tackleTimer = 0;
  game.player.tackleCooldown = 0;
  game.player.stunSec = 0;

  game.aiStriker.x = PITCH_CENTER_X + 96;
  game.aiStriker.y = PITCH_CENTER_Y;
  game.aiStriker.vx = 0;
  game.aiStriker.vy = 0;
  game.aiStriker.facingX = -1;
  game.aiStriker.facingY = 0;
  game.aiStriker.tackleCooldown = 0;
  game.aiStriker.stunSec = 0;
  game.aiStriker.shootCooldown = 0.4;

  game.playerKeeper.x = PITCH_LEFT + 22;
  game.playerKeeper.y = PITCH_CENTER_Y;
  game.playerKeeper.vy = 0;
  game.playerKeeper.diveTimer = 0;

  game.aiKeeper.x = PITCH_RIGHT - 22;
  game.aiKeeper.y = PITCH_CENTER_Y;
  game.aiKeeper.vy = 0;
  game.aiKeeper.diveTimer = 0;

  game.ball.x = PITCH_CENTER_X + offset;
  game.ball.y = PITCH_CENTER_Y;
  game.ball.vx = 0;
  game.ball.vy = 0;
  game.ball.spin = 0;
  game.ball.isSuperShot = false;
  game.ball.superShotTimer = 0;
  game.ball.trail = [];
  game.playerKickIgnoreSec = 0;
  game.aiKickIgnoreSec = 0;
}

export function createSoccerGame({
  halfDurationSec = DEFAULT_HALF_SEC,
  overtimeSec = OVERTIME_HALF_SEC,
  varSaves = VAR_SAVES_PER_MATCH,
  superShots = INITIAL_SUPER_SHOTS,
  staminaCheckSec = DEFAULT_STAMINA_CHECK_SEC,
  rng = Math.random,
} = {}) {
  const safeHalfSec = Math.max(3, Number(halfDurationSec) || DEFAULT_HALF_SEC);
  const safeOvertimeSec = Math.max(3, Number(overtimeSec) || OVERTIME_HALF_SEC);
  const safeStaminaCheckSec = Math.max(0, Number(staminaCheckSec) || 0);

  const game = {
    status: 'ready',
    prevStatusBeforePause: 'playing',
    half: 1,
    halfDurationSec: safeHalfSec,
    overtimeSec: safeOvertimeSec,
    halfClockSec: safeHalfSec,
    staminaCheckSec: safeStaminaCheckSec,
    sinceLastCheckSec: 0,
    staminaBoostSec: 0,
    staminaFatigueSec: 0,

    playerGoals: 0,
    aiGoals: 0,
    gamePoints: 0,
    shotsOnTarget: 0,
    saves: 0,
    tacklesWon: 0,

    varSavesLeft: Math.max(0, Math.floor(varSaves)),
    varSavesSuccess: 0,
    superShotCharges: Math.max(0, Math.floor(superShots)),
    superShotActiveSec: 0,
    kickoffSurgeSec: 0,
    aiPressSec: 0,

    questionsAnswered: 0,
    questionsCorrect: 0,

    goalPauseTimer: 0,
    lastScoringSide: null,
    matchEndReason: null,

    playerKickIgnoreSec: 0,
    aiKickIgnoreSec: 0,
    shotOnTargetCooldown: 0,
    netRipplePlayer: 0,
    netRippleAi: 0,

    rng,

    player: {
      x: PITCH_CENTER_X - 96,
      y: PITCH_CENTER_Y,
      vx: 0,
      vy: 0,
      radius: PLAYER_RADIUS,
      facingX: 1,
      facingY: 0,
      kickCharge: 0,
      charging: false,
      tackleTimer: 0,
      tackleCooldown: 0,
      stunSec: 0,
    },
    aiStriker: {
      x: PITCH_CENTER_X + 96,
      y: PITCH_CENTER_Y,
      vx: 0,
      vy: 0,
      radius: PLAYER_RADIUS,
      facingX: -1,
      facingY: 0,
      tackleCooldown: 0,
      stunSec: 0,
      shootCooldown: 0.4,
    },
    playerKeeper: {
      x: PITCH_LEFT + 22,
      y: PITCH_CENTER_Y,
      vy: 0,
      radius: KEEPER_RADIUS,
      diveTimer: 0,
    },
    aiKeeper: {
      x: PITCH_RIGHT - 22,
      y: PITCH_CENTER_Y,
      vy: 0,
      radius: KEEPER_RADIUS,
      diveTimer: 0,
    },
    ball: {
      x: PITCH_CENTER_X,
      y: PITCH_CENTER_Y,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      spin: 0,
      lastTouch: null,
      isSuperShot: false,
      superShotTimer: 0,
      trail: [],
    },
  };

  resetEntitiesForKickoff(game, 'center');
  return game;
}

export function startSoccerMatch(game) {
  if (!game || game.status !== 'ready') return false;
  game.status = 'playing';
  return true;
}

export function requestSuperShot(game) {
  if (!game) return false;
  if (game.superShotCharges <= 0 || game.superShotActiveSec > 0) return false;
  if (game.status !== 'ready' && game.status !== 'playing') return false;
  game.prevStatusBeforePause = game.status;
  game.status = 'super_shot_pending';
  return true;
}

export function resolveSuperShotOutcome(game, isCorrect) {
  if (!game || game.status !== 'super_shot_pending') {
    return { activated: false, bonusPoints: 0, aiPressSec: 0 };
  }
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.superShotCharges = Math.max(0, game.superShotCharges - 1);
  game.status = 'playing';

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.superShotActiveSec = SUPER_SHOT_DURATION_SEC;
    game.gamePoints += SUPER_SHOT_ACTIVATION_POINTS;
    return {
      activated: true,
      bonusPoints: SUPER_SHOT_ACTIVATION_POINTS,
      durationSec: SUPER_SHOT_DURATION_SEC,
    };
  }

  game.aiPressSec = AI_PRESS_DURATION_SEC;
  return {
    activated: false,
    bonusPoints: 0,
    aiPressSec: AI_PRESS_DURATION_SEC,
  };
}

export function resolveVarOutcome(game, isCorrect) {
  if (!game || game.status !== 'var_pending') {
    return { overturned: false, bonusPoints: 0, matchEnded: false };
  }
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.varSavesLeft = Math.max(0, game.varSavesLeft - 1);

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.varSavesSuccess += 1;
    game.gamePoints += VAR_SAVE_BONUS_POINTS;
    resetEntitiesForKickoff(game, 'player');
    game.status = 'playing';
    return {
      overturned: true,
      bonusPoints: VAR_SAVE_BONUS_POINTS,
      matchEnded: false,
    };
  }

  game.aiGoals += 1;
  game.lastScoringSide = 'ai';
  game.netRipplePlayer = 0.7;

  if (game.half === 3) {
    game.status = 'full_time';
    game.matchEndReason = 'golden_goal';
    return {
      overturned: false,
      bonusPoints: 0,
      matchEnded: true,
    };
  }

  game.status = 'goal_pause';
  game.goalPauseTimer = 1.35;
  return {
    overturned: false,
    bonusPoints: 0,
    matchEnded: false,
  };
}

export function resolveHalftimeOutcome(game, isCorrect) {
  if (!game || game.status !== 'halftime_pending') {
    return { bonusPoints: 0, chargeAwarded: false, surgeSec: 0, nextHalf: game?.half || 2 };
  }
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.half = 2;
  game.halfClockSec = game.halfDurationSec;
  resetEntitiesForKickoff(game, 'center');
  game.status = 'playing';

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.gamePoints += HALFTIME_BONUS_POINTS;
    game.superShotCharges += 1;
    game.kickoffSurgeSec = KICKOFF_SURGE_DURATION_SEC;
    return {
      bonusPoints: HALFTIME_BONUS_POINTS,
      chargeAwarded: true,
      surgeSec: KICKOFF_SURGE_DURATION_SEC,
      nextHalf: 2,
    };
  }

  return {
    bonusPoints: 0,
    chargeAwarded: false,
    surgeSec: 0,
    nextHalf: 2,
  };
}

export function resolveStaminaCheckOutcome(game, outcome = false) {
  if (!game || game.status !== 'stamina_check_pending') {
    return { boosted: false, salvaged: false, bonusPoints: 0 };
  }
  const isCorrect = typeof outcome === 'boolean' ? outcome : Boolean(outcome?.isCorrect);
  const salvaged = !isCorrect && Boolean(typeof outcome === 'object' && outcome?.salvaged);
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.status = 'playing';

  if (isCorrect) {
    game.questionsCorrect += 1;
    game.gamePoints += STAMINA_CHECK_BONUS_POINTS;
    game.staminaBoostSec = STAMINA_BOOST_SEC;
    game.staminaFatigueSec = 0;
    return { boosted: true, salvaged: false, bonusPoints: STAMINA_CHECK_BONUS_POINTS };
  }

  if (!salvaged) {
    game.staminaFatigueSec = STAMINA_FATIGUE_SEC;
    game.staminaBoostSec = 0;
  }
  return { boosted: false, salvaged, bonusPoints: 0 };
}

function isShotOnRightGoal(ball) {
  if (ball.vx <= 180) return false;
  const timeToLine = (PITCH_RIGHT - ball.x) / ball.vx;
  if (timeToLine < 0 || timeToLine > 1.3) return false;
  const projY = ball.y + ball.vy * timeToLine;
  return projY >= GOAL_TOP - 8 && projY <= GOAL_BOTTOM + 8;
}

function resolveCircleCollision(entityA, entityB, restitution = 0.65) {
  const dx = entityB.x - entityA.x;
  const dy = entityB.y - entityA.y;
  const dist = Math.hypot(dx, dy);
  const minDist = entityA.radius + entityB.radius;
  if (dist >= minDist || dist <= 1e-6) return false;

  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;

  entityB.x += nx * overlap * 0.72;
  entityB.y += ny * overlap * 0.72;
  entityA.x -= nx * overlap * 0.28;
  entityA.y -= ny * overlap * 0.28;

  const rvx = (entityB.vx || 0) - (entityA.vx || 0);
  const rvy = (entityB.vy || 0) - (entityA.vy || 0);
  const velAlongNormal = rvx * nx + rvy * ny;
  if (velAlongNormal < 0) {
    const impulse = -(1 + restitution) * velAlongNormal;
    entityB.vx = (entityB.vx || 0) + impulse * nx;
    entityB.vy = (entityB.vy || 0) + impulse * ny;
  }
  return true;
}

function clampEntityToPitch(entity, extraMargin = 0) {
  entity.x = clamp(entity.x, PITCH_LEFT + entity.radius + extraMargin, PITCH_RIGHT - entity.radius - extraMargin);
  entity.y = clamp(entity.y, PITCH_TOP + entity.radius + extraMargin, PITCH_BOTTOM - entity.radius - extraMargin);
}

function stepKeeper(keeper, ball, side, half, dt, events) {
  // Player's keeper reliably stops routine long shots; AI keeper leaves slightly wider angles
  const baseSpeed =
    side === 'player'
      ? half >= 2
        ? 142
        : 130
      : half >= 2
        ? 104
        : 92;
  const superPenalty = ball.isSuperShot && side === 'ai' ? 0.42 : 1;
  const maxSpeed = baseSpeed * superPenalty;

  const targetX = side === 'player' ? PITCH_LEFT + 20 : PITCH_RIGHT - 20;
  keeper.x += (targetX - keeper.x) * Math.min(1, dt * 7);

  const distFromGoalLine = side === 'player' ? ball.x - PITCH_LEFT : PITCH_RIGHT - ball.x;
  const ballApproaching =
    distFromGoalLine < 360 &&
    ((side === 'player' && ball.vx < -30) || (side === 'ai' && ball.vx > 30));

  const patrolMargin = side === 'player' ? 22 : 28;
  const desiredY = ballApproaching
    ? clamp(ball.y, GOAL_TOP + patrolMargin, GOAL_BOTTOM - patrolMargin)
    : clamp(PITCH_CENTER_Y + (ball.y - PITCH_CENTER_Y) * 0.32, GOAL_TOP + 28, GOAL_BOTTOM - 28);

  const dy = desiredY - keeper.y;
  const desiredVy = clamp(dy * 4.8, -maxSpeed, maxSpeed);
  const inertiaRate = side === 'player' ? 6.0 : 4.4;
  keeper.vy += (desiredVy - keeper.vy) * Math.min(1, dt * inertiaRate);
  keeper.y = clamp(keeper.y + keeper.vy * dt, GOAL_TOP + patrolMargin, GOAL_BOTTOM - patrolMargin);

  if (keeper.diveTimer > 0) keeper.diveTimer = Math.max(0, keeper.diveTimer - dt);

  const dx = ball.x - keeper.x;
  const kdy = ball.y - keeper.y;
  const dist = hypot(dx, kdy);
  const minDist = keeper.radius + ball.radius;
  if (dist < minDist && dist > 1e-5) {
    const nx = dx / dist;
    const ny = kdy / dist;
    const incomingSpeed = hypot(ball.vx, ball.vy);

    // Blazing Super Shot blasts past the AI keeper cleanly
    if (ball.isSuperShot && side === 'ai' && incomingSpeed > 500) {
      ball.vx *= 0.9;
      ball.vy += ny * 50;
      keeper.diveTimer = 0.35;
      return;
    }

    // Hard well-placed player shots grazing the AI keeper's fingertips still slip in
    if (side === 'ai' && incomingSpeed > 650 && Math.abs(kdy) > 8) {
      ball.vx *= 0.74;
      ball.vy += ny * 70;
      keeper.diveTimer = 0.32;
      return;
    }

    ball.x = keeper.x + nx * (minDist + 1);
    ball.y = keeper.y + ny * (minDist + 1);

    const clearDirX = side === 'player' ? 1 : -1;
    const deflectSpeed = Math.max(280, Math.min(480, incomingSpeed * 0.62));
    const deflectVec = normalize(clearDirX * 0.85 + nx * 0.4, ny * 0.75 + (keeper.vy / 240) * 0.25, clearDirX, 0);
    ball.vx = deflectVec.x * deflectSpeed;
    ball.vy = deflectVec.y * deflectSpeed;
    ball.isSuperShot = false;
    ball.lastTouch = side;
    keeper.diveTimer = 0.32;

    if (incomingSpeed > 230) {
      if (side === 'player') {
        gameAddSave(keeper, events, side);
      } else {
        events.push({ type: 'keeper_save', side: 'ai', x: keeper.x, y: keeper.y });
      }
    }
  }
}

function gameAddSave(keeper, events, side) {
  events.push({ type: 'keeper_save', side, x: keeper.x, y: keeper.y });
}

function stepAiStriker(game, dt, events) {
  const ai = game.aiStriker;
  const ball = game.ball;

  if (ai.tackleCooldown > 0) ai.tackleCooldown = Math.max(0, ai.tackleCooldown - dt);
  if (ai.shootCooldown > 0) ai.shootCooldown = Math.max(0, ai.shootCooldown - dt);

  if (ai.stunSec > 0) {
    ai.stunSec = Math.max(0, ai.stunSec - dt);
    ai.vx *= Math.pow(0.05, dt);
    ai.vy *= Math.pow(0.05, dt);
    ai.x += ai.vx * dt;
    ai.y += ai.vy * dt;
    clampEntityToPitch(ai);
    return;
  }

  const baseSpeed = game.half >= 2 ? 188 : 168;
  const pressBoost = game.aiPressSec > 0 ? 38 : 0;
  const maxSpeed = baseSpeed + pressBoost;

  const distToBall = hypot(ball.x - ai.x, ball.y - ai.y);
  const ballBehindAi = ball.x > ai.x + 24;

  let targetX;
  let targetY;

  if (ballBehindAi && distToBall > 52) {
    // Track back slightly behind the ball before challenging
    targetX = Math.min(PITCH_RIGHT - 42, ball.x + 36);
    targetY = ball.y;
  } else if (distToBall < 34 && game.aiKickIgnoreSec <= 0) {
    // Dribble toward player's goal
    targetX = PITCH_LEFT + 70;
    targetY = PITCH_CENTER_Y + Math.sin(game.halfClockSec * 1.8) * 58;
  } else {
    // Approach ball slightly from its right side to push toward player goal
    targetX = Math.min(PITCH_RIGHT - 36, ball.x + 14);
    targetY = ball.y;
  }

  const dir = normalize(targetX - ai.x, targetY - ai.y, -1, 0);
  const desiredVx = dir.x * maxSpeed;
  const desiredVy = dir.y * maxSpeed;
  const accel = Math.min(1, dt * 6.5);
  ai.vx += (desiredVx - ai.vx) * accel;
  ai.vy += (desiredVy - ai.vy) * accel;

  if (hypot(ai.vx, ai.vy) > 12) {
    const f = normalize(ai.vx, ai.vy, -1, 0);
    ai.facingX = f.x;
    ai.facingY = f.y;
  }

  ai.x += ai.vx * dt;
  ai.y += ai.vy * dt;
  clampEntityToPitch(ai);

  // Soft dribble + realistic shooting only inside attacking third
  const newDist = hypot(ball.x - ai.x, ball.y - ai.y);
  if (newDist < ai.radius + ball.radius + 14 && game.aiKickIgnoreSec <= 0) {
    const aimOffsetY = (game.rng() - 0.5) * 120;
    const shotTargetY = clamp(PITCH_CENTER_Y + aimOffsetY, GOAL_TOP + 12, GOAL_BOTTOM - 12);
    const goalDir = normalize(PITCH_LEFT - ball.x, shotTargetY - ball.y, -1, 0);

    // Only shoot once inside the attacking third (x < PITCH_LEFT + 225)
    if (ai.x < PITCH_LEFT + 225 && ai.shootCooldown <= 0) {
      const shotSpeed = game.half >= 2 ? 500 : 455;
      ball.vx = goalDir.x * shotSpeed;
      ball.vy = goalDir.y * shotSpeed;
      ball.lastTouch = 'ai';
      ball.isSuperShot = false;
      game.aiKickIgnoreSec = 0.28;
      ai.shootCooldown = game.half >= 2 ? 1.35 : 1.7;
      events.push({ type: 'kick', side: 'ai', power: 0.7, isSuperShot: false, x: ball.x, y: ball.y });
    } else {
      // Guide dribble at moderate pace toward left goal
      const dribbleSpotX = ai.x + goalDir.x * 22;
      const dribbleSpotY = ai.y + goalDir.y * 22;
      ball.x += (dribbleSpotX - ball.x) * Math.min(1, dt * 9);
      ball.y += (dribbleSpotY - ball.y) * Math.min(1, dt * 9);
      ball.vx = ai.vx * 1.04 + goalDir.x * 32;
      ball.vy = ai.vy * 1.04 + goalDir.y * 32;
      ball.lastTouch = 'ai';
    }
  }
}

export function stepSoccerGame(
  game,
  dt,
  { moveX = 0, moveY = 0, kickHeld = false, kickReleased = false, tacklePressed = false } = {}
) {
  const events = [];
  if (!game) return { status: 'ready', events };

  const safeDt = clamp(Number(dt) || 0, 0, 0.05);

  if (game.netRipplePlayer > 0) game.netRipplePlayer = Math.max(0, game.netRipplePlayer - safeDt);
  if (game.netRippleAi > 0) game.netRippleAi = Math.max(0, game.netRippleAi - safeDt);

  if (
    game.status === 'full_time' ||
    game.status === 'var_pending' ||
    game.status === 'halftime_pending' ||
    game.status === 'super_shot_pending' ||
    game.status === 'stamina_check_pending'
  ) {
    return { status: game.status, events };
  }

  if (game.status === 'goal_pause') {
    game.goalPauseTimer = Math.max(0, game.goalPauseTimer - safeDt);
    // Keep ball settling slightly inside net
    game.ball.x = clamp(
      game.ball.x + game.ball.vx * safeDt * 0.35,
      PITCH_LEFT - GOAL_DEPTH + BALL_RADIUS,
      PITCH_RIGHT + GOAL_DEPTH - BALL_RADIUS
    );
    game.ball.y = clamp(
      game.ball.y + game.ball.vy * safeDt * 0.35,
      GOAL_TOP + BALL_RADIUS,
      GOAL_BOTTOM - BALL_RADIUS
    );
    game.ball.vx *= Math.pow(0.05, safeDt);
    game.ball.vy *= Math.pow(0.05, safeDt);

    if (game.goalPauseTimer <= 0) {
      const kickoffSide = game.lastScoringSide === 'player' ? 'ai' : 'player';
      resetEntitiesForKickoff(game, kickoffSide);
      game.status = 'playing';
      events.push({ type: 'kickoff_reset' });
    }
    return { status: game.status, events };
  }

  // 'ready' -> transition to 'playing' on first player action
  const hasInput =
    Math.abs(moveX) > 0.05 ||
    Math.abs(moveY) > 0.05 ||
    kickHeld ||
    kickReleased ||
    tacklePressed;

  if (game.status === 'ready') {
    if (!hasInput) {
      return { status: game.status, events };
    }
    game.status = 'playing';
    events.push({ type: 'match_started' });
  }

  // Active timers
  if (game.playerKickIgnoreSec > 0) game.playerKickIgnoreSec = Math.max(0, game.playerKickIgnoreSec - safeDt);
  if (game.aiKickIgnoreSec > 0) game.aiKickIgnoreSec = Math.max(0, game.aiKickIgnoreSec - safeDt);
  if (game.shotOnTargetCooldown > 0) game.shotOnTargetCooldown = Math.max(0, game.shotOnTargetCooldown - safeDt);
  if (game.superShotActiveSec > 0) game.superShotActiveSec = Math.max(0, game.superShotActiveSec - safeDt);
  if (game.kickoffSurgeSec > 0) game.kickoffSurgeSec = Math.max(0, game.kickoffSurgeSec - safeDt);
  if (game.aiPressSec > 0) game.aiPressSec = Math.max(0, game.aiPressSec - safeDt);
  if (game.staminaBoostSec > 0) game.staminaBoostSec = Math.max(0, game.staminaBoostSec - safeDt);
  if (game.staminaFatigueSec > 0) game.staminaFatigueSec = Math.max(0, game.staminaFatigueSec - safeDt);

  game.halfClockSec = Math.max(0, game.halfClockSec - safeDt);
  game.sinceLastCheckSec += safeDt;

  const p = game.player;
  const ball = game.ball;

  if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - safeDt);
  if (p.tackleTimer > 0) p.tackleTimer = Math.max(0, p.tackleTimer - safeDt);
  if (p.stunSec > 0) p.stunSec = Math.max(0, p.stunSec - safeDt);

  // Player movement
  const inputLen = hypot(moveX, moveY);
  const normMove = inputLen > 0.05 ? { x: moveX / inputLen, y: moveY / inputLen } : { x: 0, y: 0 };

  if (inputLen > 0.05) {
    p.facingX = normMove.x;
    p.facingY = normMove.y;
  }

  const basePlayerSpeed = 278;
  const surgeBonus = game.kickoffSurgeSec > 0 ? 55 : 0;
  const superBonus = game.superShotActiveSec > 0 ? 38 : 0;
  const staminaDelta = game.staminaBoostSec > 0 ? 42 : game.staminaFatigueSec > 0 ? -36 : 0;
  const chargeSlow = p.charging ? 0.85 : 1;
  const tackleBoost = p.tackleTimer > 0 ? 175 : 0;
  const playerMaxSpeed = Math.max(150, (basePlayerSpeed + surgeBonus + superBonus + staminaDelta) * chargeSlow + tackleBoost);

  const targetVx = p.tackleTimer > 0 ? p.facingX * playerMaxSpeed : normMove.x * playerMaxSpeed;
  const targetVy = p.tackleTimer > 0 ? p.facingY * playerMaxSpeed : normMove.y * playerMaxSpeed;

  const accelRate = inputLen > 0.05 || p.tackleTimer > 0 ? 14 : 11;
  p.vx += (targetVx - p.vx) * Math.min(1, safeDt * accelRate);
  p.vy += (targetVy - p.vy) * Math.min(1, safeDt * accelRate);

  p.x += p.vx * safeDt;
  p.y += p.vy * safeDt;
  clampEntityToPitch(p);

  const distPlayerBall = hypot(ball.x - p.x, ball.y - p.y);
  const canKickBall = distPlayerBall <= p.radius + ball.radius + 22;

  // Charge kick / release / lunge tackle
  if (kickHeld && canKickBall) {
    p.charging = true;
    p.kickCharge = clamp(p.kickCharge + safeDt / 0.42, 0, 1);
  } else if (!kickHeld && !kickReleased) {
    if (!canKickBall) {
      p.charging = false;
      p.kickCharge = 0;
    }
  }

  if (kickReleased || tacklePressed) {
    if (canKickBall) {
      const power = clamp(Math.max(0.45, p.kickCharge), 0.45, 1);
      const isSuper = game.superShotActiveSec > 0;
      const aimDir = normalize(p.facingX, p.facingY, 1, 0);
      const launchSpeed = isSuper ? 980 : 540 + 340 * power;

      ball.vx = aimDir.x * launchSpeed;
      ball.vy = aimDir.y * launchSpeed;
      ball.lastTouch = 'player';
      game.playerKickIgnoreSec = 0.16;

      if (isSuper) {
        game.superShotActiveSec = 0;
        ball.isSuperShot = true;
        ball.superShotTimer = 1.4;
      } else {
        ball.isSuperShot = false;
      }

      p.charging = false;
      p.kickCharge = 0;

      if (isShotOnRightGoal(ball) && game.shotOnTargetCooldown <= 0) {
        game.shotsOnTarget += 1;
        game.gamePoints += SHOT_ON_TARGET_POINTS;
        game.shotOnTargetCooldown = 0.85;
      }

      events.push({
        type: 'kick',
        side: 'player',
        power,
        isSuperShot: isSuper,
        x: ball.x,
        y: ball.y,
      });
    } else if (p.tackleCooldown <= 0) {
      // Lunge tackle burst
      p.tackleTimer = 0.18;
      p.tackleCooldown = 0.85;
      p.charging = false;
      p.kickCharge = 0;
      events.push({ type: 'tackle_lunge', x: p.x, y: p.y });
    }
  }

  // Soft dribble magnetism when player moves near controllable ball
  const newDistPB = hypot(ball.x - p.x, ball.y - p.y);
  const ballSpeed = hypot(ball.vx, ball.vy);
  if (
    newDistPB < p.radius + ball.radius + 14 &&
    game.playerKickIgnoreSec <= 0 &&
    ballSpeed < 440
  ) {
    const dribbleX = p.x + p.facingX * 22;
    const dribbleY = p.y + p.facingY * 22;
    ball.x += (dribbleX - ball.x) * Math.min(1, safeDt * 13);
    ball.y += (dribbleY - ball.y) * Math.min(1, safeDt * 13);
    ball.vx = p.vx * 1.06 + p.facingX * 36;
    ball.vy = p.vy * 1.06 + p.facingY * 36;
    ball.lastTouch = 'player';
    ball.isSuperShot = false;
  }

  // Player vs AI striker collision & tackle steal
  const distBetweenStrikers = hypot(game.aiStriker.x - p.x, game.aiStriker.y - p.y);
  if (distBetweenStrikers < p.radius + game.aiStriker.radius) {
    resolveCircleCollision(p, game.aiStriker, 0.35);
    if (p.tackleTimer > 0 && game.aiStriker.stunSec <= 0) {
      game.aiStriker.stunSec = 0.58;
      game.aiKickIgnoreSec = 0.4;
      game.tacklesWon += 1;
      game.gamePoints += TACKLE_STEAL_POINTS;
      events.push({ type: 'tackle_steal', x: p.x, y: p.y, points: TACKLE_STEAL_POINTS });
    }
  }

  // Step AI Striker
  stepAiStriker(game, safeDt, events);

  // Player & AI body bumps with ball if moving fast
  if (game.playerKickIgnoreSec <= 0 && hypot(ball.x - p.x, ball.y - p.y) < p.radius + ball.radius) {
    resolveCircleCollision(p, ball, 0.55);
    ball.lastTouch = 'player';
  }
  if (game.aiKickIgnoreSec <= 0 && hypot(ball.x - game.aiStriker.x, ball.y - game.aiStriker.y) < game.aiStriker.radius + ball.radius) {
    resolveCircleCollision(game.aiStriker, ball, 0.55);
    ball.lastTouch = 'ai';
  }

  // Ball integration & friction
  if (ball.superShotTimer > 0) {
    ball.superShotTimer = Math.max(0, ball.superShotTimer - safeDt);
    if (ball.superShotTimer <= 0) ball.isSuperShot = false;
  }

  ball.x += ball.vx * safeDt;
  ball.y += ball.vy * safeDt;

  const frictionFactor = Math.pow(ball.isSuperShot ? 0.52 : 0.32, safeDt);
  ball.vx *= frictionFactor;
  ball.vy *= frictionFactor;
  if (hypot(ball.vx, ball.vy) < 8) {
    ball.vx = 0;
    ball.vy = 0;
    ball.isSuperShot = false;
  }

  // Keep ball trail for renderer
  if (hypot(ball.vx, ball.vy) > 95) {
    ball.trail.unshift({ x: ball.x, y: ball.y, super: ball.isSuperShot });
    if (ball.trail.length > 10) ball.trail.length = 10;
  } else if (ball.trail.length > 0) {
    ball.trail.pop();
  }

  // Goalpost circle bounces
  for (const post of GOAL_POSTS) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const d = hypot(dx, dy);
    const minD = ball.radius + POST_RADIUS;
    if (d < minD && d > 1e-6) {
      const nx = dx / d;
      const ny = dy / d;
      ball.x = post.x + nx * (minD + 0.5);
      ball.y = post.y + ny * (minD + 0.5);
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx = (ball.vx - 1.82 * vn * nx) * 0.92;
        ball.vy = (ball.vy - 1.82 * vn * ny) * 0.92;
        events.push({ type: 'post_hit', x: post.x, y: post.y });
      }
    }
  }

  // Top & bottom touchline bounces
  if (ball.y - ball.radius < PITCH_TOP) {
    ball.y = PITCH_TOP + ball.radius;
    ball.vy = Math.abs(ball.vy) * 0.82;
  } else if (ball.y + ball.radius > PITCH_BOTTOM) {
    ball.y = PITCH_BOTTOM - ball.radius;
    ball.vy = -Math.abs(ball.vy) * 0.82;
  }

  // Keepers step & saves
  const prevEventsLen = events.length;
  stepKeeper(game.playerKeeper, ball, 'player', game.half, safeDt, events);
  for (let i = prevEventsLen; i < events.length; i += 1) {
    if (events[i].type === 'keeper_save' && events[i].side === 'player') {
      game.saves += 1;
    }
  }
  stepKeeper(game.aiKeeper, ball, 'ai', game.half, safeDt, events);

  // Left & right goal-line / goal mouth check
  const inGoalMouthY = ball.y > GOAL_TOP + ball.radius * 0.35 && ball.y < GOAL_BOTTOM - ball.radius * 0.35;

  if (!inGoalMouthY) {
    if (ball.x - ball.radius < PITCH_LEFT) {
      ball.x = PITCH_LEFT + ball.radius;
      ball.vx = Math.abs(ball.vx) * 0.82;
    } else if (ball.x + ball.radius > PITCH_RIGHT) {
      ball.x = PITCH_RIGHT - ball.radius;
      ball.vx = -Math.abs(ball.vx) * 0.82;
    }
  } else {
    // Player scores in right goal!
    if (ball.x > PITCH_RIGHT + ball.radius * 0.45) {
      const wasSuper = Boolean(ball.isSuperShot);
      const pts = GOAL_BASE_POINTS * (wasSuper ? 2 : 1);
      game.playerGoals += 1;
      game.gamePoints += pts;
      game.lastScoringSide = 'player';
      game.netRippleAi = 0.8;
      ball.isSuperShot = false;

      events.push({
        type: 'goal_scored',
        points: pts,
        isSuperShot: wasSuper,
        x: PITCH_RIGHT + 14,
        y: ball.y,
      });

      if (game.half === 3) {
        game.status = 'full_time';
        game.matchEndReason = 'golden_goal';
        events.push({
          type: 'match_over',
          reason: 'golden_goal',
          playerGoals: game.playerGoals,
          aiGoals: game.aiGoals,
        });
        return { status: game.status, events };
      }

      game.status = 'goal_pause';
      game.goalPauseTimer = 1.4;
      return { status: game.status, events };
    }

    // AI scores in left goal -> trigger VAR if saves remain!
    if (ball.x < PITCH_LEFT - ball.radius * 0.45) {
      ball.isSuperShot = false;
      if (game.varSavesLeft > 0) {
        game.status = 'var_pending';
        events.push({ type: 'var_triggered', x: PITCH_LEFT, y: ball.y });
        return { status: game.status, events };
      }

      game.aiGoals += 1;
      game.lastScoringSide = 'ai';
      game.netRipplePlayer = 0.7;

      events.push({
        type: 'goal_conceded',
        x: PITCH_LEFT - 14,
        y: ball.y,
      });

      if (game.half === 3) {
        game.status = 'full_time';
        game.matchEndReason = 'golden_goal';
        events.push({
          type: 'match_over',
          reason: 'golden_goal',
          playerGoals: game.playerGoals,
          aiGoals: game.aiGoals,
        });
        return { status: game.status, events };
      }

      game.status = 'goal_pause';
      game.goalPauseTimer = 1.4;
      return { status: game.status, events };
    }
  }

  // Clock expiry checks
  if (game.halfClockSec <= 0) {
    if (game.half === 1) {
      game.status = 'halftime_pending';
      events.push({ type: 'halftime_triggered' });
      return { status: game.status, events };
    }

    if (game.half === 2) {
      if (game.playerGoals === game.aiGoals) {
        game.half = 3;
        game.halfClockSec = game.overtimeSec;
        resetEntitiesForKickoff(game, 'center');
        game.status = 'playing';
        events.push({ type: 'golden_goal_started' });
        return { status: game.status, events };
      }
      game.status = 'full_time';
      game.matchEndReason = 'full_time';
      events.push({
        type: 'match_over',
        reason: 'full_time',
        playerGoals: game.playerGoals,
        aiGoals: game.aiGoals,
      });
      return { status: game.status, events };
    }

    // Half 3 (Golden Goal) ended still tied
    game.status = 'full_time';
    game.matchEndReason = 'full_time';
    events.push({
      type: 'match_over',
      reason: 'full_time',
      playerGoals: game.playerGoals,
      aiGoals: game.aiGoals,
    });
    return { status: game.status, events };
  }

  if (
    game.status === 'playing' &&
    game.staminaCheckSec > 0 &&
    game.sinceLastCheckSec >= game.staminaCheckSec &&
    game.halfClockSec > 4
  ) {
    game.status = 'stamina_check_pending';
    game.sinceLastCheckSec = 0;
    events.push({ type: 'stamina_check_triggered' });
    return { status: game.status, events };
  }

  return { status: game.status, events };
}
