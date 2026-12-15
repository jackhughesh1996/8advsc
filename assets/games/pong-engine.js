/**
 * Pong — Headless Neon CRT Arcade Simulation Engine
 *
 * Pure deterministic state + physics for endless escalating AI sets (first to 5):
 *  - 960x600 widescreen court with predictive, set-scaled AI opponent
 *  - Off-center paddle angle control, subtle paddle-velocity spin, and rally acceleration
 *  - Spaced-practice Science Question hooks:
 *      1. Mid-Court Power-Up Orbs -> Correct activates Wide Paddle / Cryo AI / Overdrive / Backstop;
 *         Wrong fizzles the orb and triggers a 4s AI Surge (1.18x speed)
 *      2. Goal-Line Concede Save -> 1 Save Shield per set; Correct cancels the AI point,
 *         deflects the ball back (+75 pts), and resumes; Wrong concedes the point
 *      3. Set Clear -> Reaching 5 points triggers a Set Clear Bonus question (+300 x Set),
 *         refreshes the Save Shield, and escalates to Set N + 1
 */

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 600;
export const COURT_TOP = 24;
export const COURT_BOTTOM = 576;
export const COURT_HEIGHT = COURT_BOTTOM - COURT_TOP; // 552

export const PLAYER_X = 44;
export const AI_X = 902;
export const PADDLE_WIDTH = 14;
export const BASE_PADDLE_HEIGHT = 74;
export const WIDE_PADDLE_SCALE = 1.55;

export const BALL_RADIUS = 8;
export const MAX_BALL_SPIN = 340;
export const POINTS_TO_WIN_SET = 5;
export const DEFAULT_ORB_SPAWN_SEC = 7.5;
export const ORB_RADIUS = 20;
export const ORB_TTL_SEC = 13.0;

export const PLAYER_PADDLE_SPEED = 510;
export const READY_DELAY_SEC = 0.75;
export const POINT_PAUSE_SEC = 0.65;
export const AI_SURGE_DURATION_SEC = 4.0;
export const AI_SURGE_SPEED_MULT = 1.18;

export const POINT_SCORED_POINTS = 100;
export const RALLY_HIT_POINTS = 10;
export const SHARP_SHOT_BONUS_POINTS = 10;
export const SAVE_BONUS_POINTS = 75;
export const POWERUP_COLLECT_POINTS = 50;
export const DEFAULT_COURT_CHECK_SEC = 30;
export const COURT_CHECK_BONUS_POINTS = 75;
export const COURT_CHECK_BOOST_SEC = 6;

export const POWERUP_DEFS = [
  {
    type: 'wide',
    label: 'Wide Paddle',
    shortTag: 'WIDE',
    symbol: 'W',
    color: '#38bdf8',
    durationSec: 10.0,
  },
  {
    type: 'cryo',
    label: 'Cryo AI',
    shortTag: 'CRYO',
    symbol: 'C',
    color: '#22d3ee',
    durationSec: 10.0,
  },
  {
    type: 'overdrive',
    label: 'Overdrive',
    shortTag: 'OVERDRIVE',
    symbol: '⚡',
    color: '#fbbf24',
    durationSec: 10.0,
  },
  {
    type: 'barrier',
    label: 'Backstop',
    shortTag: 'BACKSTOP',
    symbol: 'B',
    color: '#34d399',
    durationSec: 12.0,
  },
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function getSetProfile(setNumber = 1) {
  const s = Math.max(1, Math.floor(Number(setNumber) || 1));
  const tier = s - 1;
  return {
    setNumber: s,
    baseBallSpeed: Math.min(680, 460 + tier * 32),
    maxBallSpeed: Math.min(1260, 1080 + tier * 36),
    rallyAccelPerHit: Math.min(66, 48 + tier * 2.5),
    aiSpeed: Math.min(540, 345 + tier * 26),
    aiReactionSec: Math.max(0.08, 0.21 - tier * 0.018),
    aiErrorMargin: Math.max(12, 34 - tier * 2.4),
    aiSightlineX: Math.max(200, 430 - tier * 28),
  };
}

export function getAiFatigue(rallyCount = 0, setNumber = 1) {
  const hits = Math.max(0, Number(rallyCount) || 0);
  if (hits < 4) return 0;
  const s = Math.max(1, Math.floor(Number(setNumber) || 1));
  const stepPerHit = Math.max(0.09, 0.14 - (s - 1) * 0.006);
  return clamp((hits - 3) * stepPerHit, 0, 0.65);
}

export function getPlayerPaddleHeight(game) {
  if (game?.activePowerUp?.type === 'wide' && game.activePowerUp.remainingSec > 0) {
    return Math.round(BASE_PADDLE_HEIGHT * WIDE_PADDLE_SCALE);
  }
  return BASE_PADDLE_HEIGHT;
}

function createInitialBall(setNumber = 1, serveDir = 1, rng = Math.random) {
  const profile = getSetProfile(setNumber);
  const angleDeg = (rng() * 2 - 1) * 28;
  const angleRad = (angleDeg * Math.PI) / 180;
  const speed = profile.baseBallSpeed;
  const dir = serveDir >= 0 ? 1 : -1;
  return {
    x: ARENA_WIDTH / 2,
    y: COURT_TOP + COURT_HEIGHT / 2 + (rng() * 2 - 1) * 70,
    vx: Math.cos(angleRad) * speed * dir,
    vy: Math.sin(angleRad) * speed,
    speed,
    spin: 0,
    isSharpShot: false,
    radius: BALL_RADIUS,
    lastHitBy: dir > 0 ? 'player' : 'ai',
    trail: [],
  };
}

function resetRoundPositions(game, serveDir = 1) {
  const paddleH = getPlayerPaddleHeight(game);
  game.player.y = clamp(
    COURT_TOP + COURT_HEIGHT / 2 - paddleH / 2,
    COURT_TOP + 4,
    COURT_BOTTOM - paddleH - 4
  );
  game.player.vy = 0;
  game.ai.y = COURT_TOP + COURT_HEIGHT / 2 - game.ai.height / 2;
  game.ai.vy = 0;
  game.ai.fatigue = 0;
  game.ai.targetY = COURT_TOP + COURT_HEIGHT / 2;
  game.ball = createInitialBall(game.setNumber, serveDir, game._rng);
}

export function createPongGame({
  orbSpawnSec = DEFAULT_ORB_SPAWN_SEC,
  courtCheckSec = DEFAULT_COURT_CHECK_SEC,
  rng = Math.random,
} = {}) {
  const cleanSpawnSec =
    Number.isFinite(Number(orbSpawnSec)) && Number(orbSpawnSec) > 0
      ? Number(orbSpawnSec)
      : DEFAULT_ORB_SPAWN_SEC;
  const parsedCourtCheck = Number(courtCheckSec);
  const cleanCourtCheckSec =
    Number.isFinite(parsedCourtCheck) && parsedCourtCheck >= 0
      ? parsedCourtCheck
      : DEFAULT_COURT_CHECK_SEC;

  const game = {
    status: 'ready',
    readyTimerSec: READY_DELAY_SEC,
    readyLabel: 'SET 1 · READY',
    pointPauseSec: 0,
    pendingServeDir: 1,

    setNumber: 1,
    setsWon: 0,
    playerScore: 0,
    aiScore: 0,
    saveShieldReady: true,

    rallyCount: 0,
    bestRally: 0,
    totalRallies: 0,
    gamePoints: 0,
    questionsAnswered: 0,

    orbSpawnIntervalSec: cleanSpawnSec,
    orbSpawnTimerSec: Math.min(cleanSpawnSec, cleanSpawnSec * 0.75),
    courtCheckSec: cleanCourtCheckSec,
    sinceLastCheckSec: 0,
    orbCounter: 0,
    powerUpOrb: null,
    pendingPowerUp: null,
    activePowerUp: null,
    aiSurgeSec: 0,

    gameoverReason: '',

    player: {
      x: PLAYER_X,
      y: COURT_TOP + COURT_HEIGHT / 2 - BASE_PADDLE_HEIGHT / 2,
      width: PADDLE_WIDTH,
      height: BASE_PADDLE_HEIGHT,
      vy: 0,
      hitFlashSec: 0,
    },
    ai: {
      x: AI_X,
      y: COURT_TOP + COURT_HEIGHT / 2 - BASE_PADDLE_HEIGHT / 2,
      width: PADDLE_WIDTH,
      height: BASE_PADDLE_HEIGHT,
      vy: 0,
      hitFlashSec: 0,
      fatigue: 0,
      targetY: COURT_TOP + COURT_HEIGHT / 2,
      reactionTimerSec: 0,
      aimOffset: 0,
    },
    ball: null,
    _rng: typeof rng === 'function' ? rng : Math.random,
  };

  game.ball = createInitialBall(1, 1, game._rng);
  return game;
}

export function spawnPowerUpOrb(game, forcedType = null) {
  const rng = game._rng || Math.random;
  const def = forcedType
    ? POWERUP_DEFS.find((d) => d.type === forcedType) || POWERUP_DEFS[0]
    : POWERUP_DEFS[Math.floor(rng() * POWERUP_DEFS.length) % POWERUP_DEFS.length];

  game.orbCounter += 1;
  const x = Math.round(ARENA_WIDTH * 0.37 + rng() * (ARENA_WIDTH * 0.26));
  const y = Math.round(COURT_TOP + 86 + rng() * (COURT_HEIGHT - 172));

  game.powerUpOrb = {
    id: `orb-${game.orbCounter}`,
    type: def.type,
    label: def.label,
    shortTag: def.shortTag,
    symbol: def.symbol,
    color: def.color,
    x,
    y,
    radius: ORB_RADIUS,
    ttlSec: ORB_TTL_SEC,
    pulsePhase: rng() * Math.PI * 2,
  };
  return game.powerUpOrb;
}

function predictBallInterceptY(ball, targetX) {
  if (!ball || ball.vx === 0) return COURT_TOP + COURT_HEIGHT / 2;
  const timeToX = (targetX - ball.x) / ball.vx;
  if (timeToX <= 0) return ball.y;

  const minY = COURT_TOP + ball.radius;
  const maxY = COURT_BOTTOM - ball.radius;
  const span = maxY - minY;
  if (span <= 0) return minY;

  let projected = ball.y + ball.vy * timeToX - minY;
  const period = span * 2;
  projected = ((projected % period) + period) % period;
  if (projected > span) {
    projected = period - projected;
  }
  return minY + projected;
}

function updatePlayerPaddle(game, dt, input = {}) {
  const prevHeight = game.player.height;
  const nextHeight = getPlayerPaddleHeight(game);
  if (prevHeight !== nextHeight) {
    const center = game.player.y + prevHeight / 2;
    game.player.height = nextHeight;
    game.player.y = center - nextHeight / 2;
  }

  const prevY = game.player.y;
  const minY = COURT_TOP + 4;
  const maxY = COURT_BOTTOM - game.player.height - 4;

  if (typeof input.pointerY === 'number' && Number.isFinite(input.pointerY)) {
    const desiredTop = clamp(input.pointerY - game.player.height / 2, minY, maxY);
    const diff = desiredTop - game.player.y;
    const maxStep = PLAYER_PADDLE_SPEED * 1.45 * dt;
    game.player.y += clamp(diff, -maxStep, maxStep);
  } else {
    const dir = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    game.player.y = clamp(game.player.y + dir * PLAYER_PADDLE_SPEED * dt, minY, maxY);
  }

  game.player.vy = dt > 0 ? (game.player.y - prevY) / dt : 0;
}

function updateAiPaddle(game, dt) {
  const profile = getSetProfile(game.setNumber);
  const ai = game.ai;
  const ball = game.ball;
  const minY = COURT_TOP + 4;
  const maxY = COURT_BOTTOM - ai.height - 4;

  const fatigue = getAiFatigue(game.rallyCount, game.setNumber);
  ai.fatigue = fatigue;

  ai.reactionTimerSec -= dt;
  if (ai.reactionTimerSec <= 0) {
    ai.reactionTimerSec = profile.aiReactionSec * (1 + fatigue * 0.85);
    const effectiveError = profile.aiErrorMargin * (1 + fatigue * 1.15);

    if (ball.vx > 0 && ball.x >= profile.aiSightlineX) {
      const intercept = predictBallInterceptY(ball, ai.x - ball.radius);
      const sharpPenalty = ball.isSharpShot ? 1.35 : 1;
      ai.aimOffset = (game._rng() * 2 - 1) * effectiveError * sharpPenalty;
      ai.targetY = clamp(intercept + ai.aimOffset, COURT_TOP + 24, COURT_BOTTOM - 24);
    } else if (ball.vx > 0) {
      // Track rough lane before ball crosses mid-court sightline
      const roughY = COURT_TOP + COURT_HEIGHT / 2 + (ball.y - (COURT_TOP + COURT_HEIGHT / 2)) * 0.45;
      ai.aimOffset = (game._rng() * 2 - 1) * (effectiveError * 0.8);
      ai.targetY = clamp(roughY + ai.aimOffset, COURT_TOP + 36, COURT_BOTTOM - 36);
    } else {
      ai.aimOffset = (game._rng() * 2 - 1) * (effectiveError * 0.55);
      ai.targetY = COURT_TOP + COURT_HEIGHT / 2 + ai.aimOffset;
    }
  }

  let speedMult = 1 - fatigue * 0.42;
  if (game.activePowerUp?.type === 'cryo' && game.activePowerUp.remainingSec > 0) {
    speedMult *= 0.62;
  }
  if (game.aiSurgeSec > 0) {
    speedMult *= AI_SURGE_SPEED_MULT;
  }

  const maxAiSpeed = profile.aiSpeed * speedMult;
  const center = ai.y + ai.height / 2;
  const delta = ai.targetY - center;
  const deadZone = 5;
  const prevY = ai.y;

  if (Math.abs(delta) > deadZone) {
    const step = clamp(delta, -maxAiSpeed * dt, maxAiSpeed * dt);
    ai.y = clamp(ai.y + step, minY, maxY);
  }

  ai.vy = dt > 0 ? (ai.y - prevY) / dt : 0;
}

function handlePaddleDeflection(game, paddle, side, events) {
  const ball = game.ball;
  const profile = getSetProfile(game.setNumber);
  const paddleCenter = paddle.y + paddle.height / 2;
  const rel = clamp((ball.y - paddleCenter) / (paddle.height / 2), -1, 1);

  const maxAngleRad = (64 * Math.PI) / 180;
  let bounceAngle = rel * maxAngleRad;
  let isSharpShot = false;
  let nextSpin = 0;

  if (side === 'player') {
    isSharpShot = Math.abs(rel) >= 0.65;
    const spinBias = clamp(paddle.vy / 640, -0.26, 0.26);
    bounceAngle = clamp(bounceAngle + spinBias, -maxAngleRad, maxAngleRad);
    nextSpin = clamp((paddle.vy / 520) * 240 + rel * 55, -MAX_BALL_SPIN, MAX_BALL_SPIN);
  } else {
    // AI corner-aiming: aim toward the vertical half away from the player's current position
    const playerCenter = game.player.y + game.player.height / 2;
    const courtMid = COURT_TOP + COURT_HEIGHT / 2;
    const aimDown = playerCenter < courtMid;
    const cornerDir = aimDown ? 1 : -1;
    const cornerStrength = clamp(0.45 + (game.setNumber - 1) * 0.08 + game._rng() * 0.28, 0.42, 0.88);
    const cornerAngle = cornerDir * cornerStrength * maxAngleRad;
    bounceAngle = clamp(bounceAngle * 0.25 + cornerAngle * 0.75, -maxAngleRad, maxAngleRad);

    // AI applies curve spin on rallies/higher sets so player must read bending returns
    const spinMag = Math.min(MAX_BALL_SPIN * 0.85, 90 + game.rallyCount * 22 + (game.setNumber - 1) * 18);
    nextSpin = cornerDir * spinMag;
  }

  const overdriveActive =
    side === 'player' &&
    game.activePowerUp?.type === 'overdrive' &&
    game.activePowerUp.remainingSec > 0;

  const sharpBoost = isSharpShot ? 1.14 : 1;
  const overdriveBoost = overdriveActive ? 1.15 : 1;

  const nextSpeed = Math.min(
    profile.maxBallSpeed * (overdriveActive ? 1.15 : isSharpShot ? 1.08 : 1),
    Math.max(profile.baseBallSpeed, ball.speed + profile.rallyAccelPerHit) *
      sharpBoost *
      overdriveBoost
  );

  const dirX = side === 'player' ? 1 : -1;
  ball.speed = nextSpeed;
  ball.vx = Math.cos(bounceAngle) * nextSpeed * dirX;
  ball.vy = Math.sin(bounceAngle) * nextSpeed;
  ball.spin = nextSpin;
  ball.isSharpShot = isSharpShot;
  ball.lastHitBy = side;
  paddle.hitFlashSec = 0.16;

  if (side === 'player') {
    ball.x = paddle.x + paddle.width + ball.radius + 0.5;
    game.rallyCount += 1;
    game.bestRally = Math.max(game.bestRally, game.rallyCount);
    game.totalRallies += 1;
    const baseHitPts = RALLY_HIT_POINTS + (isSharpShot ? SHARP_SHOT_BONUS_POINTS : 0);
    const hitPts = overdriveActive ? baseHitPts * 2 : baseHitPts;
    game.gamePoints += hitPts;
    events.push({
      type: 'paddle_hit',
      side: 'player',
      x: ball.x,
      y: ball.y,
      rally: game.rallyCount,
      points: hitPts,
      overdrive: overdriveActive,
      sharpShot: isSharpShot,
      spin: nextSpin,
    });
  } else {
    ball.x = paddle.x - ball.radius - 0.5;
    game.rallyCount += 1;
    game.bestRally = Math.max(game.bestRally, game.rallyCount);
    events.push({
      type: 'paddle_hit',
      side: 'ai',
      x: ball.x,
      y: ball.y,
      rally: game.rallyCount,
      points: 0,
      overdrive: false,
      sharpShot: false,
      spin: nextSpin,
    });
  }
}

export function stepPong(game, dtRaw, input = {}) {
  const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
  const events = [];

  if (game.status === 'gameover') {
    return { status: game.status, events };
  }

  // Always let paddle flash decay smoothly
  if (game.player.hitFlashSec > 0) game.player.hitFlashSec = Math.max(0, game.player.hitFlashSec - dt);
  if (game.ai.hitFlashSec > 0) game.ai.hitFlashSec = Math.max(0, game.ai.hitFlashSec - dt);

  if (
    game.status === 'powerup_pending' ||
    game.status === 'concede_save_pending' ||
    game.status === 'set_clear_pending' ||
    game.status === 'court_check_pending'
  ) {
    return { status: game.status, events };
  }

  // Allow player to position paddle smoothly during ready countdown too
  if (game.status === 'ready') {
    updatePlayerPaddle(game, dt, input);
    game.readyTimerSec -= dt;
    if (game.readyTimerSec <= 0) {
      game.readyTimerSec = 0;
      game.status = 'playing';
      events.push({ type: 'serve', setNumber: game.setNumber });
    }
    return { status: game.status, events };
  }

  if (game.status === 'point_pause') {
    updatePlayerPaddle(game, dt, input);
    game.pointPauseSec -= dt;
    if (game.pointPauseSec <= 0) {
      game.pointPauseSec = 0;
      resetRoundPositions(game, game.pendingServeDir);
      game.status = 'ready';
      game.readyTimerSec = READY_DELAY_SEC;
      game.readyLabel = `SET ${game.setNumber} · READY`;
    }
    return { status: game.status, events };
  }

  // Active 'playing' state
  game.sinceLastCheckSec = (game.sinceLastCheckSec || 0) + dt;
  if (game.activePowerUp) {
    game.activePowerUp.remainingSec -= dt;
    if (game.activePowerUp.remainingSec <= 0) {
      events.push({ type: 'powerup_expired', powerType: game.activePowerUp.type });
      game.activePowerUp = null;
    }
  }
  if (game.aiSurgeSec > 0) {
    game.aiSurgeSec = Math.max(0, game.aiSurgeSec - dt);
  }

  if (game.powerUpOrb) {
    game.powerUpOrb.ttlSec -= dt;
    if (game.powerUpOrb.ttlSec <= 0) {
      game.powerUpOrb = null;
      game.orbSpawnTimerSec = game.orbSpawnIntervalSec;
    }
  } else {
    game.orbSpawnTimerSec -= dt;
    if (game.orbSpawnTimerSec <= 0) {
      const spawned = spawnPowerUpOrb(game);
      game.orbSpawnTimerSec = game.orbSpawnIntervalSec;
      events.push({ type: 'orb_spawned', orb: spawned });
    }
  }

  updatePlayerPaddle(game, dt, input);
  updateAiPaddle(game, dt);

  const ball = game.ball;
  const subSteps = Math.max(1, Math.ceil((ball.speed * dt) / 10));
  const subDt = dt / subSteps;

  for (let stepIdx = 0; stepIdx < subSteps; stepIdx += 1) {
    if (ball.spin) {
      ball.vy += ball.spin * subDt;
      const dirX = ball.vx >= 0 ? 1 : -1;
      const minVx = ball.speed * 0.42;
      const maxVy = Math.sqrt(Math.max(0, ball.speed * ball.speed - minVx * minVx));
      ball.vy = clamp(ball.vy, -maxVy, maxVy);
      ball.vx = dirX * Math.sqrt(Math.max(minVx * minVx, ball.speed * ball.speed - ball.vy * ball.vy));
    }

    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;

    // Top / Bottom court wall collisions
    if (ball.y - ball.radius <= COURT_TOP) {
      ball.y = COURT_TOP + ball.radius;
      ball.vy = Math.abs(ball.vy);
      ball.spin *= 0.45;
      events.push({ type: 'wall_bounce', x: ball.x, y: COURT_TOP });
    } else if (ball.y + ball.radius >= COURT_BOTTOM) {
      ball.y = COURT_BOTTOM - ball.radius;
      ball.vy = -Math.abs(ball.vy);
      ball.spin *= 0.45;
      events.push({ type: 'wall_bounce', x: ball.x, y: COURT_BOTTOM });
    }

    // Player paddle collision (left)
    if (
      ball.vx < 0 &&
      ball.x - ball.radius <= game.player.x + game.player.width &&
      ball.x + ball.radius >= game.player.x &&
      ball.y + ball.radius >= game.player.y &&
      ball.y - ball.radius <= game.player.y + game.player.height
    ) {
      handlePaddleDeflection(game, game.player, 'player', events);
    }

    // AI paddle collision (right)
    if (
      ball.vx > 0 &&
      ball.x + ball.radius >= game.ai.x &&
      ball.x - ball.radius <= game.ai.x + game.ai.width &&
      ball.y + ball.radius >= game.ai.y &&
      ball.y - ball.radius <= game.ai.y + game.ai.height
    ) {
      handlePaddleDeflection(game, game.ai, 'ai', events);
    }

    // Mid-court Power-Up Orb collection
    if (game.powerUpOrb) {
      const dx = ball.x - game.powerUpOrb.x;
      const dy = ball.y - game.powerUpOrb.y;
      const hitDist = ball.radius + game.powerUpOrb.radius;
      if (dx * dx + dy * dy <= hitDist * hitDist) {
        const collected = game.powerUpOrb;
        game.powerUpOrb = null;
        game.pendingPowerUp = collected;
        game.gamePoints += POWERUP_COLLECT_POINTS;
        game.status = 'powerup_pending';
        events.push({
          type: 'orb_collected',
          orb: collected,
          x: collected.x,
          y: collected.y,
        });
        break;
      }
    }

    // Left goal line (Player side)
    if (ball.x - ball.radius <= 0) {
      // Backstop Barrier power-up gives a free automatic rebound without burning Save Shield
      if (game.activePowerUp?.type === 'barrier' && game.activePowerUp.remainingSec > 0) {
        ball.x = ball.radius + 4;
        ball.vx = Math.abs(ball.vx);
        ball.lastHitBy = 'player';
        game.activePowerUp = null;
        events.push({ type: 'barrier_deflect', x: 8, y: ball.y });
        continue;
      }

      if (game.saveShieldReady) {
        ball.x = ball.radius + 2;
        game.status = 'concede_save_pending';
        events.push({ type: 'concede_save_triggered', x: ball.x, y: ball.y });
        break;
      }

      // Clean AI point
      game.aiScore += 1;
      game.rallyCount = 0;
      events.push({
        type: 'ai_scored',
        aiScore: game.aiScore,
        playerScore: game.playerScore,
        x: 16,
        y: ball.y,
      });

      if (game.aiScore >= POINTS_TO_WIN_SET) {
        game.status = 'gameover';
        game.gameoverReason = 'set_lost';
        events.push({
          type: 'gameover',
          setNumber: game.setNumber,
          setsWon: game.setsWon,
          bestRally: game.bestRally,
        });
      } else {
        game.status = 'point_pause';
        game.pointPauseSec = POINT_PAUSE_SEC;
        game.pendingServeDir = 1;
      }
      break;
    }

    // Right goal line (AI side — Player scores!)
    if (ball.x + ball.radius >= ARENA_WIDTH) {
      game.playerScore += 1;
      game.rallyCount = 0;
      game.gamePoints += POINT_SCORED_POINTS;
      events.push({
        type: 'player_scored',
        playerScore: game.playerScore,
        aiScore: game.aiScore,
        points: POINT_SCORED_POINTS,
        x: ARENA_WIDTH - 16,
        y: ball.y,
      });

      if (game.playerScore >= POINTS_TO_WIN_SET) {
        game.status = 'set_clear_pending';
        events.push({
          type: 'set_clear_triggered',
          setNumber: game.setNumber,
        });
      } else {
        game.status = 'point_pause';
        game.pointPauseSec = POINT_PAUSE_SEC;
        game.pendingServeDir = -1;
      }
      break;
    }
  }

  // Record crisp ball motion trail and enforce max study-check interval
  if (game.status === 'playing') {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 10) {
      ball.trail.shift();
    }
    if (game.courtCheckSec > 0 && game.sinceLastCheckSec >= game.courtCheckSec) {
      game.status = 'court_check_pending';
      game.sinceLastCheckSec = 0;
      events.push({ type: 'court_check_triggered' });
      return { status: game.status, events };
    }
  }

  return { status: game.status, events };
}

export function resolvePowerUpOutcome(game, isCorrect, streak = 0) {
  const orb = game.pendingPowerUp;
  game.pendingPowerUp = null;
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.orbSpawnTimerSec = game.orbSpawnIntervalSec;

  if (!orb) {
    game.status = 'ready';
    game.readyTimerSec = READY_DELAY_SEC;
    game.readyLabel = 'RESUME · READY';
    return { activated: false, powerUp: null, aiSurgeSec: 0 };
  }

  if (isCorrect) {
    const streakBonus = Math.max(0, Number(streak || 0)) * 1.5;
    const durationSec = Math.min(16, orb.durationSec || 10) + (streakBonus > 0 ? Math.min(6, streakBonus) : 0);
    const clampedDuration = Math.min(16, durationSec);
    game.activePowerUp = {
      type: orb.type,
      label: orb.label,
      shortTag: orb.shortTag,
      symbol: orb.symbol,
      color: orb.color,
      remainingSec: clampedDuration,
      maxSec: clampedDuration,
    };
    game.status = 'ready';
    game.readyTimerSec = READY_DELAY_SEC;
    game.readyLabel = `${orb.shortTag} ACTIVE`;
    return {
      activated: true,
      powerUp: { ...game.activePowerUp },
      aiSurgeSec: 0,
    };
  }

  // Wrong answer -> orb fizzles and AI gets a 4s speed surge
  game.aiSurgeSec = AI_SURGE_DURATION_SEC;
  game.status = 'ready';
  game.readyTimerSec = READY_DELAY_SEC;
  game.readyLabel = 'AI SURGE · READY';
  return {
    activated: false,
    powerUp: null,
    aiSurgeSec: AI_SURGE_DURATION_SEC,
  };
}

export function resolveConcedeSaveOutcome(game, isCorrect) {
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.saveShieldReady = false;

  if (isCorrect) {
    const profile = getSetProfile(game.setNumber);
    game.gamePoints += SAVE_BONUS_POINTS;
    const ball = game.ball;
    ball.x = game.player.x + game.player.width + ball.radius + 8;
    ball.y = clamp(ball.y, COURT_TOP + 36, COURT_BOTTOM - 36);
    const returnSpeed = Math.max(profile.baseBallSpeed, ball.speed * 0.96);
    const aimAngle = ((COURT_TOP + COURT_HEIGHT / 2 - ball.y) / COURT_HEIGHT) * 0.45;
    ball.speed = returnSpeed;
    ball.vx = Math.cos(aimAngle) * returnSpeed;
    ball.vy = Math.sin(aimAngle) * returnSpeed;
    ball.spin = 0;
    ball.isSharpShot = false;
    ball.lastHitBy = 'player';
    ball.trail = [];
    game.player.hitFlashSec = 0.25;
    game.status = 'ready';
    game.readyTimerSec = READY_DELAY_SEC;
    game.readyLabel = 'SAVE SHIELD DEFLECT!';
    return {
      saved: true,
      saveBonus: SAVE_BONUS_POINTS,
      aiScore: game.aiScore,
      gameover: false,
    };
  }

  game.aiScore += 1;
  game.rallyCount = 0;

  if (game.aiScore >= POINTS_TO_WIN_SET) {
    game.status = 'gameover';
    game.gameoverReason = 'set_lost';
    return {
      saved: false,
      saveBonus: 0,
      aiScore: game.aiScore,
      gameover: true,
    };
  }

  resetRoundPositions(game, 1);
  game.status = 'ready';
  game.readyTimerSec = READY_DELAY_SEC;
  game.readyLabel = `SET ${game.setNumber} · READY`;
  return {
    saved: false,
    saveBonus: 0,
    aiScore: game.aiScore,
    gameover: false,
  };
}

export function resolveSetClearOutcome(game, isCorrect) {
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  const clearedSet = game.setNumber;
  const setBonus = (isCorrect ? 300 : 75) * clearedSet;

  game.gamePoints += setBonus;
  game.setsWon += 1;
  game.setNumber += 1;
  game.playerScore = 0;
  game.aiScore = 0;
  game.saveShieldReady = true;
  game.powerUpOrb = null;
  game.pendingPowerUp = null;
  game.activePowerUp = null;
  game.aiSurgeSec = 0;
  game.orbSpawnTimerSec = Math.min(game.orbSpawnIntervalSec, game.orbSpawnIntervalSec * 0.75);

  resetRoundPositions(game, 1);
  game.status = 'ready';
  game.readyTimerSec = READY_DELAY_SEC + 0.15;
  game.readyLabel = `SET ${game.setNumber} · READY`;

  return {
    clearedSet,
    nextSet: game.setNumber,
    setBonus,
    saveShieldRefreshed: true,
    nextProfile: getSetProfile(game.setNumber),
  };
}

export function resolveCourtCheckOutcome(game, outcome = false) {
  if (!game || game.status !== 'court_check_pending') {
    return { boosted: false, salvaged: false, bonusPoints: 0, aiSurgeSec: 0 };
  }
  const isCorrect = typeof outcome === 'boolean' ? outcome : Boolean(outcome?.isCorrect);
  const salvaged = !isCorrect && Boolean(typeof outcome === 'object' && outcome?.salvaged);
  game.questionsAnswered += 1;
  game.sinceLastCheckSec = 0;
  game.status = 'playing';

  if (isCorrect) {
    game.gamePoints += COURT_CHECK_BONUS_POINTS;
    if (game.activePowerUp && game.activePowerUp.remainingSec > 0) {
      game.activePowerUp.remainingSec = Math.min(18, game.activePowerUp.remainingSec + COURT_CHECK_BOOST_SEC);
      game.activePowerUp.maxSec = Math.max(game.activePowerUp.maxSec || 10, game.activePowerUp.remainingSec);
    } else {
      const overdrive = POWERUP_DEFS.find((d) => d.type === 'overdrive') || {
        type: 'overdrive',
        label: 'Overdrive',
        shortTag: 'DRIVE',
        symbol: 'O',
        color: '#facc15',
      };
      game.activePowerUp = {
        ...overdrive,
        remainingSec: COURT_CHECK_BOOST_SEC,
        maxSec: COURT_CHECK_BOOST_SEC,
      };
    }
    return {
      boosted: true,
      salvaged: false,
      bonusPoints: COURT_CHECK_BONUS_POINTS,
      aiSurgeSec: 0,
    };
  }

  if (!salvaged) {
    game.aiSurgeSec = Math.max(game.aiSurgeSec || 0, AI_SURGE_DURATION_SEC);
  }
  return {
    boosted: false,
    salvaged,
    bonusPoints: 0,
    aiSurgeSec: salvaged ? 0 : game.aiSurgeSec,
  };
}
