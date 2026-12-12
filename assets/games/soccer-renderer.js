/**
 * Neon Soccer — Dark Neon Floodlit Stadium Canvas Renderer
 *
 * Renders the 960×600 top-down 2D soccer stadium:
 *  - Obsidian stadium surround & corner floodlight beams
 *  - Alternating dark emerald-slate mowed grass bands & crisp pitch lines
 *  - Left & right neon goal frames with dynamic net ripple on goals
 *  - Player striker (cyan kit, aim cone, kick charge arc, kickoff/super aura),
 *    AI striker (crimson kit, stun indicator), and agile goalkeepers
 *  - Ball shadow, hexagonal seam pattern, and blazing gold comet trail on Super Shot
 *  - Center kickoff prompt, goal/VAR/Halftime stadium banners, particles, and popups
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  PITCH_LEFT,
  PITCH_RIGHT,
  PITCH_TOP,
  PITCH_BOTTOM,
  PITCH_CENTER_X,
  PITCH_CENTER_Y,
  GOAL_TOP,
  GOAL_BOTTOM,
  GOAL_DEPTH,
} from './soccer-engine.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function createSoccerRenderer({ prefersReducedMotion = false } = {}) {
  function drawStadiumBackdrop(ctx, game, nowMs) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
    bgGrad.addColorStop(0, '#040814');
    bgGrad.addColorStop(0.5, '#070f20');
    bgGrad.addColorStop(1, '#040814');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Subtle dark stadium seating perimeter + floodlight glow cones
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(22, 18, ARENA_WIDTH - 44, ARENA_HEIGHT - 36);

    // Crowd twinkle dots along upper & lower stands
    for (let i = 0; i < 42; i += 1) {
      const cx = 64 + i * 20.5;
      const pulse = prefersReducedMotion ? 0.32 : 0.18 + 0.24 * Math.sin(nowMs / 360 + i * 1.3);
      const color =
        i % 5 === 0
          ? `rgba(250, 204, 21, ${pulse.toFixed(2)})`
          : i % 2 === 0
            ? `rgba(56, 189, 248, ${pulse.toFixed(2)})`
            : `rgba(251, 113, 133, ${pulse.toFixed(2)})`;
      ctx.fillStyle = color;
      ctx.fillRect(cx, 32 + (i % 2) * 8, 3, 3);
      ctx.fillRect(cx, ARENA_HEIGHT - 36 - ((i + 1) % 2) * 8, 3, 3);
    }

    // 4 Corner Floodlight Towers + Diagonal Light Cones
    const corners = [
      { x: 26, y: 22, tx: 290, ty: 200 },
      { x: ARENA_WIDTH - 26, y: 22, tx: ARENA_WIDTH - 290, ty: 200 },
      { x: 26, y: ARENA_HEIGHT - 22, tx: 290, ty: ARENA_HEIGHT - 200 },
      { x: ARENA_WIDTH - 26, y: ARENA_HEIGHT - 22, tx: ARENA_WIDTH - 290, ty: ARENA_HEIGHT - 200 },
    ];
    for (const c of corners) {
      const cone = ctx.createRadialGradient(c.x, c.y, 4, c.tx, c.ty, 360);
      cone.addColorStop(0, 'rgba(186, 230, 253, 0.22)');
      cone.addColorStop(0.45, 'rgba(56, 189, 248, 0.05)');
      cone.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = cone;
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Pitch Base & Mowed Stripes
    const pitchW = PITCH_RIGHT - PITCH_LEFT;
    const pitchH = PITCH_BOTTOM - PITCH_TOP;
    ctx.save();
    ctx.beginPath();
    ctx.rect(PITCH_LEFT - 10, PITCH_TOP - 10, pitchW + 20, pitchH + 20);
    ctx.fillStyle = '#081d18';
    ctx.fill();

    ctx.beginPath();
    ctx.rect(PITCH_LEFT, PITCH_TOP, pitchW, pitchH);
    ctx.clip();

    const stripeCount = 10;
    const stripeW = pitchW / stripeCount;
    for (let i = 0; i < stripeCount; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#0b2721' : '#0e3028';
      ctx.fillRect(PITCH_LEFT + i * stripeW, PITCH_TOP, stripeW + 0.5, pitchH);
    }

    // Center stadium spotlight radial sheen
    const centerGlow = ctx.createRadialGradient(
      PITCH_CENTER_X,
      PITCH_CENTER_Y,
      20,
      PITCH_CENTER_X,
      PITCH_CENTER_Y,
      430
    );
    centerGlow.addColorStop(0, 'rgba(52, 211, 153, 0.09)');
    centerGlow.addColorStop(1, 'rgba(6, 20, 18, 0.25)');
    ctx.fillStyle = centerGlow;
    ctx.fillRect(PITCH_LEFT, PITCH_TOP, pitchW, pitchH);
    ctx.restore();

    // Pitch White / Mint Chalk Lines
    ctx.save();
    const superActive = game.superShotActiveSec > 0;
    ctx.strokeStyle = superActive
      ? 'rgba(250, 204, 21, 0.68)'
      : 'rgba(226, 252, 240, 0.72)';
    ctx.lineWidth = 2.2;

    // Outer touchline & goal lines
    ctx.strokeRect(PITCH_LEFT, PITCH_TOP, pitchW, pitchH);

    // Halfway line & center circle
    ctx.beginPath();
    ctx.moveTo(PITCH_CENTER_X, PITCH_TOP);
    ctx.lineTo(PITCH_CENTER_X, PITCH_BOTTOM);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(PITCH_CENTER_X, PITCH_CENTER_Y, 66, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(226, 252, 240, 0.85)';
    ctx.beginPath();
    ctx.arc(PITCH_CENTER_X, PITCH_CENTER_Y, 4, 0, Math.PI * 2);
    ctx.fill();

    // Left & Right Penalty Boxes + 6-yard boxes + Penalty arcs
    const penW = 116;
    const penH = 304;
    const sixW = 48;
    const sixH = 204;
    ctx.strokeRect(PITCH_LEFT, PITCH_CENTER_Y - penH * 0.5, penW, penH);
    ctx.strokeRect(PITCH_LEFT, PITCH_CENTER_Y - sixH * 0.5, sixW, sixH);
    ctx.beginPath();
    ctx.arc(PITCH_LEFT + 78, PITCH_CENTER_Y, 50, -0.78, 0.78);
    ctx.stroke();

    ctx.strokeRect(PITCH_RIGHT - penW, PITCH_CENTER_Y - penH * 0.5, penW, penH);
    ctx.strokeRect(PITCH_RIGHT - sixW, PITCH_CENTER_Y - sixH * 0.5, sixW, sixH);
    ctx.beginPath();
    ctx.arc(PITCH_RIGHT - 78, PITCH_CENTER_Y, 50, Math.PI - 0.78, Math.PI + 0.78);
    ctx.stroke();

    // Corner arcs
    for (const [cx, cy, sa, ea] of [
      [PITCH_LEFT, PITCH_TOP, 0, Math.PI * 0.5],
      [PITCH_RIGHT, PITCH_TOP, Math.PI * 0.5, Math.PI],
      [PITCH_RIGHT, PITCH_BOTTOM, Math.PI, Math.PI * 1.5],
      [PITCH_LEFT, PITCH_BOTTOM, Math.PI * 1.5, Math.PI * 2],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 14, sa, ea);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawGoal(ctx, side, ripple, nowMs) {
    const isLeft = side === 'left';
    const x0 = isLeft ? PITCH_LEFT - GOAL_DEPTH : PITCH_RIGHT;
    const x1 = isLeft ? PITCH_LEFT : PITCH_RIGHT + GOAL_DEPTH;
    const goalH = GOAL_BOTTOM - GOAL_TOP;
    const accent = isLeft ? '#38bdf8' : '#fb7185';
    const meshGlow = isLeft ? 'rgba(56, 189, 248, 0.16)' : 'rgba(251, 113, 133, 0.16)';

    ctx.save();
    const sway =
      !prefersReducedMotion && ripple > 0 ? Math.sin(nowMs / 35) * ripple * 6 * (isLeft ? -1 : 1) : 0;

    ctx.fillStyle = meshGlow;
    ctx.fillRect(x0 + (isLeft ? sway : 0), GOAL_TOP, GOAL_DEPTH + Math.abs(sway), goalH);

    // Net grid lines
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 1;
    for (let x = x0; x <= x1; x += 9.5) {
      ctx.beginPath();
      ctx.moveTo(x + sway * 0.4, GOAL_TOP);
      ctx.lineTo(x + sway * 0.4, GOAL_BOTTOM);
      ctx.stroke();
    }
    for (let y = GOAL_TOP; y <= GOAL_BOTTOM; y += 13.6) {
      ctx.beginPath();
      ctx.moveTo(x0 + (isLeft ? sway : 0), y);
      ctx.lineTo(x1 + (isLeft ? 0 : sway), y);
      ctx.stroke();
    }

    // Outer Goal Frame
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (isLeft) {
      ctx.moveTo(PITCH_LEFT, GOAL_TOP);
      ctx.lineTo(PITCH_LEFT - GOAL_DEPTH + sway, GOAL_TOP);
      ctx.lineTo(PITCH_LEFT - GOAL_DEPTH + sway, GOAL_BOTTOM);
      ctx.lineTo(PITCH_LEFT, GOAL_BOTTOM);
    } else {
      ctx.moveTo(PITCH_RIGHT, GOAL_TOP);
      ctx.lineTo(PITCH_RIGHT + GOAL_DEPTH + sway, GOAL_TOP);
      ctx.lineTo(PITCH_RIGHT + GOAL_DEPTH + sway, GOAL_BOTTOM);
      ctx.lineTo(PITCH_RIGHT, GOAL_BOTTOM);
    }
    ctx.stroke();

    // Glowing Goalposts
    const postX = isLeft ? PITCH_LEFT : PITCH_RIGHT;
    for (const postY of [GOAL_TOP, GOAL_BOTTOM]) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(postX, postY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawKeeper(ctx, keeper, color, label) {
    ctx.save();
    // Shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.ellipse(keeper.x, keeper.y + 5, keeper.radius * 0.95, keeper.radius * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gloves / extended reach arms
    const reach = keeper.diveTimer > 0 ? 11 : 7;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(keeper.x, keeper.y - keeper.radius - reach * 0.45);
    ctx.lineTo(keeper.x, keeper.y + keeper.radius + reach * 0.45);
    ctx.stroke();

    // Keeper body
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(keeper.x, keeper.y, keeper.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner GK badge
    ctx.fillStyle = color;
    ctx.font = '700 9px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, keeper.x, keeper.y + 0.5);
    ctx.restore();
  }

  function drawStriker(ctx, striker, opts) {
    const {
      kitColor,
      ringColor,
      label,
      isPlayer,
      superActive,
      surgeActive,
      nowMs,
    } = opts;

    ctx.save();

    // Super Shot or Kickoff Surge aura for player
    if (isPlayer && (superActive || surgeActive) && !prefersReducedMotion) {
      const pulse = 1 + 0.12 * Math.sin(nowMs / 95);
      ctx.strokeStyle = superActive ? 'rgba(250, 204, 21, 0.72)' : 'rgba(52, 211, 153, 0.6)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(striker.x, striker.y, (striker.radius + 9) * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Stunned indicator on tackled AI
    if (striker.stunSec > 0) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(striker.x, striker.y, striker.radius + 7, nowMs / 180, nowMs / 180 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
    ctx.beginPath();
    ctx.ellipse(striker.x, striker.y + 6, striker.radius * 0.95, striker.radius * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Aim direction chevron / dribble arc
    const angle = Math.atan2(striker.facingY, striker.facingX);
    ctx.strokeStyle = superActive && isPlayer ? '#facc15' : ringColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(striker.x, striker.y, striker.radius + 5, angle - 0.55, angle + 0.55);
    ctx.stroke();

    // Kick Charge Arc (when holding Space)
    if (isPlayer && striker.charging && striker.kickCharge > 0) {
      ctx.strokeStyle = striker.kickCharge > 0.75 ? '#facc15' : '#38bdf8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(
        striker.x,
        striker.y,
        striker.radius + 10,
        -Math.PI * 0.5,
        -Math.PI * 0.5 + Math.PI * 2 * clamp(striker.kickCharge, 0, 1)
      );
      ctx.stroke();
    }

    // Kit disc
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = kitColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(striker.x, striker.y, striker.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner stripe & label
    ctx.fillStyle = kitColor;
    ctx.beginPath();
    ctx.arc(striker.x, striker.y, striker.radius * 0.56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#040814';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, striker.x, striker.y + 0.5);

    ctx.restore();
  }

  function drawBall(ctx, ball, superArmed) {
    ctx.save();

    // Motion comet trail
    for (let i = ball.trail.length - 1; i >= 0; i -= 1) {
      const t = ball.trail[i];
      const alpha = ((ball.trail.length - i) / ball.trail.length) * 0.35;
      const r = ball.radius * (0.45 + 0.45 * ((ball.trail.length - i) / ball.trail.length));
      ctx.fillStyle = t.super
        ? `rgba(250, 204, 21, ${alpha.toFixed(2)})`
        : `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
    ctx.beginPath();
    ctx.ellipse(ball.x + 1, ball.y + 4, ball.radius * 0.9, ball.radius * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    // Super shot aura
    if (ball.isSuperShot || superArmed) {
      ctx.strokeStyle = ball.isSuperShot ? 'rgba(250, 204, 21, 0.9)' : 'rgba(250, 204, 21, 0.35)';
      ctx.lineWidth = ball.isSuperShot ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ball body
    ctx.fillStyle = ball.isSuperShot ? '#fef08a' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();

    // Classic pentagon seam mark
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 3.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = ball.isSuperShot ? '#f59e0b' : '#334155';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawTopBroadcastBug(ctx, game) {
    ctx.save();
    const boxW = 290;
    const boxH = 34;
    const boxX = PITCH_CENTER_X - boxW * 0.5;
    const boxY = 14;

    ctx.fillStyle = 'rgba(7, 15, 32, 0.88)';
    ctx.strokeStyle = game.superShotActiveSec > 0 ? 'rgba(250, 204, 21, 0.65)' : 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textBaseline = 'middle';
    const midY = boxY + boxH * 0.5;

    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('YOU', PITCH_CENTER_X - 44, midY);

    ctx.textAlign = 'center';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${game.playerGoals}  –  ${game.aiGoals}`, PITCH_CENTER_X, midY);

    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fb7185';
    ctx.fillText('RIVAL', PITCH_CENTER_X + 44, midY);

    ctx.restore();
  }

  function drawParticlesAndPopups(ctx, particles, popups) {
    ctx.save();
    for (const pt of particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const pop of popups) {
      const alpha = clamp(pop.life / pop.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.font = '800 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#020617';
      ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  function drawStatusBanner(ctx, game, bannerFlash) {
    if (game.status === 'ready') {
      ctx.save();
      const w = 440;
      const h = 42;
      const x = PITCH_CENTER_X - w * 0.5;
      const y = PITCH_BOTTOM - 58;
      ctx.fillStyle = 'rgba(7, 15, 32, 0.88)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Move (WASD / Arrows) to Kick Off · Hold Space to Shoot · E Super Shot', PITCH_CENTER_X, y + h * 0.5);
      ctx.restore();
      return;
    }

    if (!bannerFlash) return;

    ctx.save();
    const alpha = clamp(bannerFlash.timer / 0.35, 0, 1);
    ctx.globalAlpha = alpha;
    const w = 390;
    const h = 58;
    const x = PITCH_CENTER_X - w * 0.5;
    const y = 78;

    ctx.fillStyle = 'rgba(5, 10, 24, 0.92)';
    ctx.strokeStyle = bannerFlash.color || '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 9);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = bannerFlash.color || '#f8fafc';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(bannerFlash.title, PITCH_CENTER_X, y + 21);

    if (bannerFlash.subtitle) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      ctx.fillText(bannerFlash.subtitle, PITCH_CENTER_X, y + 41);
    }
    ctx.restore();
  }

  return {
    drawScene(ctx, game, fx = {}, nowMs = 0) {
      if (!ctx || !game) return;
      const { particles = [], popups = [], screenShakeSec = 0, bannerFlash = null } = fx;

      ctx.save();
      if (!prefersReducedMotion && screenShakeSec > 0) {
        const mag = Math.min(8, screenShakeSec * 28);
        const sx = (Math.sin(nowMs * 0.09) * 0.5 + Math.cos(nowMs * 0.14) * 0.5) * mag;
        const sy = (Math.cos(nowMs * 0.11) * 0.5 + Math.sin(nowMs * 0.17) * 0.5) * mag;
        ctx.translate(sx, sy);
      }

      drawStadiumBackdrop(ctx, game, nowMs);
      drawGoal(ctx, 'left', game.netRipplePlayer, nowMs);
      drawGoal(ctx, 'right', game.netRippleAi, nowMs);

      drawKeeper(ctx, game.playerKeeper, '#38bdf8', 'GK');
      drawKeeper(ctx, game.aiKeeper, '#fb7185', 'GK');

      drawStriker(ctx, game.aiStriker, {
        kitColor: '#fb7185',
        ringColor: 'rgba(251, 113, 133, 0.72)',
        label: 'AI',
        isPlayer: false,
        superActive: false,
        surgeActive: false,
        nowMs,
      });

      drawStriker(ctx, game.player, {
        kitColor: '#38bdf8',
        ringColor: 'rgba(56, 189, 248, 0.88)',
        label: '9',
        isPlayer: true,
        superActive: game.superShotActiveSec > 0,
        surgeActive: game.kickoffSurgeSec > 0,
        nowMs,
      });

      drawBall(ctx, game.ball, game.superShotActiveSec > 0);
      drawTopBroadcastBug(ctx, game);
      drawParticlesAndPopups(ctx, particles, popups);
      drawStatusBanner(ctx, game, bannerFlash);

      ctx.restore();
    },
    destroy() {},
  };
}
