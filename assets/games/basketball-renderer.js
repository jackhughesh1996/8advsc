/**
 * Neon Hoops — Midnight Street Court 2D Canvas Renderer
 *
 * Renders the 960×600 side-view 1v1 streetball court:
 *  - Deep twilight midnight sky, crescent moon, distant skyline silhouettes, and chain-link fence
 *  - Dual glowing streetlamp stanchions casting cool-warm light pools on dark court asphalt
 *  - Crisp court markings, 3-point arc markers, polycarbonate backboards, neon rims, and chain nets
 *  - Articulated player (cyan kit) & AI rival (crimson kit) with jump, dunk, steal, and fire/lockdown auras
 *  - Curved Shot Timing Meter with dynamic sweet-spot arc when charging jump shots
 *  - Tactile pebbled basketball shifting to shimmering Gold (Money Ball) or blazing Fire trail
 *  - Floating Gold Money Ball pickup, particles, popups, and court banners
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  COURT_LEFT,
  COURT_RIGHT,
  COURT_CENTER_X,
  FLOOR_Y,
  LEFT_BACKBOARD_X,
  RIGHT_BACKBOARD_X,
  BACKBOARD_TOP,
  BACKBOARD_BOTTOM,
  LEFT_RIM_X,
  RIGHT_RIM_X,
  RIM_Y,
  RIM_HALF_W,
  LEFT_THREE_PT_X,
  RIGHT_THREE_PT_X,
  getSweetSpotBounds,
} from './basketball-engine.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

const SKYLINE_BUILDINGS = [
  { x: 24, w: 68, h: 175 },
  { x: 96, w: 54, h: 132 },
  { x: 156, w: 78, h: 205 },
  { x: 242, w: 48, h: 118 },
  { x: 298, w: 86, h: 162 },
  { x: 392, w: 60, h: 138 },
  { x: 462, w: 72, h: 190 },
  { x: 542, w: 56, h: 148 },
  { x: 608, w: 82, h: 214 },
  { x: 698, w: 58, h: 126 },
  { x: 764, w: 74, h: 182 },
  { x: 846, w: 92, h: 155 },
];

export function createBasketballRenderer({ prefersReducedMotion = false } = {}) {
  function drawSkyAndSkyline(ctx, nowMs) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    skyGrad.addColorStop(0, '#040814');
    skyGrad.addColorStop(0.55, '#091228');
    skyGrad.addColorStop(1, '#101d3a');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, ARENA_WIDTH, FLOOR_Y);

    // Subtle stars
    ctx.save();
    for (let i = 0; i < 28; i += 1) {
      const sx = ((i * 137) % (ARENA_WIDTH - 40)) + 20;
      const sy = ((i * 73) % 185) + 18;
      const twinkle = prefersReducedMotion ? 0.35 : 0.2 + 0.25 * Math.sin(nowMs / 700 + i * 1.9);
      ctx.fillStyle = `rgba(226, 232, 240, ${twinkle.toFixed(2)})`;
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Crescent moon
    ctx.fillStyle = 'rgba(254, 240, 138, 0.86)';
    ctx.beginPath();
    ctx.arc(822, 74, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#060c1d';
    ctx.beginPath();
    ctx.arc(830, 68, 17, 0, Math.PI * 2);
    ctx.fill();

    // Distant urban skyline silhouettes
    for (let idx = 0; idx < SKYLINE_BUILDINGS.length; idx += 1) {
      const b = SKYLINE_BUILDINGS[idx];
      const topY = FLOOR_Y - 82 - b.h;
      ctx.fillStyle = '#070e1f';
      ctx.fillRect(b.x, topY, b.w, b.h + 82);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x, topY, b.w, b.h);

      // Sparse apartment window lights
      for (let wy = topY + 14; wy < FLOOR_Y - 125; wy += 22) {
        for (let wx = b.x + 10; wx < b.x + b.w - 14; wx += 16) {
          if (((wx * 7 + wy * 13 + idx) % 5) === 0) {
            ctx.fillStyle = (wx + wy) % 3 === 0 ? 'rgba(56, 189, 248, 0.18)' : 'rgba(250, 204, 21, 0.16)';
            ctx.fillRect(wx, wy, 5, 7);
          }
        }
      }
    }

    // Chain-link street court fence along lower background
    const fenceTop = FLOOR_Y - 118;
    ctx.fillStyle = 'rgba(7, 12, 24, 0.55)';
    ctx.fillRect(COURT_LEFT - 12, fenceTop, COURT_RIGHT - COURT_LEFT + 24, 118);

    ctx.strokeStyle = 'rgba(100, 116, 139, 0.17)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let fx = COURT_LEFT - 12; fx <= COURT_RIGHT + 12; fx += 22) {
      ctx.moveTo(fx, fenceTop);
      ctx.lineTo(fx + 22, FLOOR_Y);
      ctx.moveTo(fx + 22, fenceTop);
      ctx.lineTo(fx, FLOOR_Y);
    }
    ctx.stroke();

    // Top fence rail
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT - 14, fenceTop);
    ctx.lineTo(COURT_RIGHT + 14, fenceTop);
    ctx.stroke();

    // Streetlamps casting midnight court pools
    const lamps = [225, 735];
    for (const lx of lamps) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(lx, FLOOR_Y);
      ctx.lineTo(lx, 76);
      ctx.lineTo(lx + (lx < COURT_CENTER_X ? 28 : -28), 64);
      ctx.stroke();

      const headX = lx + (lx < COURT_CENTER_X ? 28 : -28);
      const coneGrad = ctx.createRadialGradient(headX, 68, 6, headX, FLOOR_Y - 10, 320);
      coneGrad.addColorStop(0, 'rgba(186, 230, 253, 0.22)');
      coneGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.05)');
      coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = coneGrad;
      ctx.fillRect(0, 50, ARENA_WIDTH, FLOOR_Y - 40);

      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.ellipse(headX, 66, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawAsphaltCourt(ctx, game) {
    // Ground apron
    const floorGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, ARENA_HEIGHT);
    floorGrad.addColorStop(0, '#0b1326');
    floorGrad.addColorStop(1, '#050914');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, FLOOR_Y, ARENA_WIDTH, ARENA_HEIGHT - FLOOR_Y);

    // Perspective court deck
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT - 8, FLOOR_Y);
    ctx.lineTo(COURT_RIGHT + 8, FLOOR_Y);
    ctx.lineTo(COURT_RIGHT + 34, ARENA_HEIGHT - 14);
    ctx.lineTo(COURT_LEFT - 34, ARENA_HEIGHT - 14);
    ctx.closePath();
    const deckGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, ARENA_HEIGHT);
    deckGrad.addColorStop(0, '#101b33');
    deckGrad.addColorStop(1, '#0a1224');
    ctx.fillStyle = deckGrad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Painted key zones (left & right)
    ctx.fillStyle = 'rgba(251, 113, 133, 0.14)';
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT, FLOOR_Y);
    ctx.lineTo(LEFT_RIM_X + 100, FLOOR_Y);
    ctx.lineTo(LEFT_RIM_X + 112, ARENA_HEIGHT - 14);
    ctx.lineTo(COURT_LEFT - 24, ARENA_HEIGHT - 14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.beginPath();
    ctx.moveTo(RIGHT_RIM_X - 100, FLOOR_Y);
    ctx.lineTo(COURT_RIGHT, FLOOR_Y);
    ctx.lineTo(COURT_RIGHT + 24, ARENA_HEIGHT - 14);
    ctx.lineTo(RIGHT_RIM_X - 112, ARENA_HEIGHT - 14);
    ctx.closePath();
    ctx.fill();

    // Half-court line & center circle perspective
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(COURT_CENTER_X, FLOOR_Y);
    ctx.lineTo(COURT_CENTER_X, ARENA_HEIGHT - 14);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(COURT_CENTER_X, FLOOR_Y + 34, 48, 14, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 3-Point line floor markers
    const threeMarkers = [
      { x: LEFT_THREE_PT_X, color: 'rgba(251, 113, 133, 0.8)', align: 'left' },
      { x: RIGHT_THREE_PT_X, color: 'rgba(56, 189, 248, 0.85)', align: 'right' },
    ];
    for (const m of threeMarkers) {
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(m.x, FLOOR_Y);
      ctx.lineTo(m.x + (m.align === 'left' ? -10 : 10), ARENA_HEIGHT - 14);
      ctx.stroke();

      ctx.fillStyle = m.color;
      ctx.font = '700 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('3PT', m.x, FLOOR_Y + 18);
    }

    // Active Fire Mode court edge glow
    if (game.fireActiveSec > 0) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.68)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(COURT_LEFT - 8, FLOOR_Y + 1);
      ctx.lineTo(COURT_RIGHT + 8, FLOOR_Y + 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHoop(ctx, side, sway) {
    const isLeft = side === 'left';
    const boardX = isLeft ? LEFT_BACKBOARD_X : RIGHT_BACKBOARD_X;
    const rimX = isLeft ? LEFT_RIM_X : RIGHT_RIM_X;
    const poleX = isLeft ? COURT_LEFT + 6 : COURT_RIGHT - 6;

    ctx.save();
    // Stanchion post
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(poleX, FLOOR_Y);
    ctx.lineTo(poleX, 215);
    ctx.lineTo(boardX, 234);
    ctx.stroke();

    // Base pad
    ctx.fillStyle = isLeft ? '#881337' : '#0c4a6e';
    ctx.fillRect(poleX - 10, FLOOR_Y - 54, 20, 54);
    ctx.strokeStyle = isLeft ? 'rgba(251, 113, 133, 0.55)' : 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(poleX - 10, FLOOR_Y - 54, 20, 54);

    // Polycarbonate backboard
    const boardW = 8;
    const boardDrawX = isLeft ? boardX - boardW : boardX;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.fillRect(boardDrawX, BACKBOARD_TOP, boardW, BACKBOARD_BOTTOM - BACKBOARD_TOP);
    ctx.strokeStyle = isLeft ? '#fb7185' : '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(boardDrawX, BACKBOARD_TOP, boardW, BACKBOARD_BOTTOM - BACKBOARD_TOP);

    // Illuminated shooter's square
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.fillRect(isLeft ? boardX - 3 : boardX, RIM_Y - 30, 3, 28);

    // Connector bracket
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(boardX, RIM_Y);
    ctx.lineTo(isLeft ? rimX - RIM_HALF_W : rimX + RIM_HALF_W, RIM_Y);
    ctx.stroke();

    // Chain-link net with spring sway
    const rimLeft = rimX - RIM_HALF_W;
    const rimRight = rimX + RIM_HALF_W;
    const netBottomY = RIM_Y + 38;
    const swayPx = clamp(sway * 1.4, -18, 18);

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const strands = 5;
    for (let i = 0; i <= strands; i += 1) {
      const t = i / strands;
      const topX = rimLeft + t * (RIM_HALF_W * 2);
      const botX = rimX - 11 + t * 22 + swayPx;
      ctx.moveTo(topX, RIM_Y + 2);
      ctx.lineTo(botX, netBottomY);
    }
    // Cross diamond lattice
    for (let row = 1; row <= 2; row += 1) {
      const f = row / 3;
      const rowY = RIM_Y + 2 + f * 36;
      const halfSpan = (RIM_HALF_W * (1 - f * 0.45));
      ctx.moveTo(rimX + swayPx * f - halfSpan, rowY);
      ctx.lineTo(rimX + swayPx * f + halfSpan, rowY);
    }
    ctx.stroke();

    // Neon rim
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rimLeft, RIM_Y);
    ctx.lineTo(rimRight, RIM_Y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(254, 215, 170, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rimLeft + 2, RIM_Y - 1);
    ctx.lineTo(rimRight - 2, RIM_Y - 1);
    ctx.stroke();

    ctx.restore();
  }

  function drawMoneyBallPickup(ctx, game, nowMs) {
    const pickup = game.moneyPickup;
    if (!pickup.active) return;
    const bobY = pickup.y + (prefersReducedMotion ? 0 : Math.sin(pickup.bobPhase) * 6);
    const pulse = prefersReducedMotion ? 0.5 : 0.4 + 0.35 * Math.sin(nowMs / 180);

    ctx.save();
    // Outer glow halo
    ctx.strokeStyle = `rgba(250, 204, 21, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(pickup.x, bobY, 22, 0, Math.PI * 2);
    ctx.stroke();

    // Gold Money Ball icon
    const grad = ctx.createRadialGradient(pickup.x - 4, bobY - 4, 2, pickup.x, bobY, 13);
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.55, '#facc15');
    grad.addColorStop(1, '#ca8a04');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pickup.x, bobY, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fde047';
    ctx.font = '800 10.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('2× MONEY', pickup.x, bobY - 26);
    ctx.restore();
  }

  function drawPlayerSprite(ctx, actor, isPlayer, game) {
    const x = actor.x;
    const y = actor.y;
    const dir = actor.facing >= 0 ? 1 : -1;
    const jersey = isPlayer ? '#0284c7' : '#e11d48';
    const trim = isPlayer ? '#38bdf8' : '#fb7185';
    const skin = isPlayer ? '#fed7aa' : '#fdba74';

    ctx.save();

    // Floor shadow
    const heightAbove = Math.max(0, FLOOR_Y - y);
    const shadowScale = clamp(1 - heightAbove / 220, 0.4, 1);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.beginPath();
    ctx.ellipse(x, FLOOR_Y + 4, 19 * shadowScale, 5.5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fire Mode / AI Lockdown aura
    if (isPlayer && game.fireActiveSec > 0) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y - 28, 24, 34, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (!isPlayer && game.aiLockdownSec > 0) {
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.62)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(x, y - 28, 22, 32, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Stun flash
    if (actor.stunSec > 0) {
      ctx.globalAlpha = 0.6;
    }

    const stride = Math.abs(actor.vx) > 25 && actor.grounded ? Math.sin(actor.stridePhase) * 9 : 0;

    // Legs & neon sneakers
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 4, y - 20);
    ctx.lineTo(x - 6 - stride, y - 3);
    ctx.moveTo(x + 4, y - 20);
    ctx.lineTo(x + 6 + stride, y - 3);
    ctx.stroke();

    ctx.fillStyle = trim;
    ctx.fillRect(x - 10 - stride, y - 5, 9, 5);
    ctx.fillRect(x + 2 + stride, y - 5, 9, 5);

    // Shorts
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - 10, y - 28, 20, 11);

    // Jersey torso
    ctx.fillStyle = jersey;
    ctx.beginPath();
    ctx.roundRect(x - 11, y - 46, 22, 20, 4);
    ctx.fill();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Jersey number
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isPlayer ? '1' : '99', x, y - 32);

    // Head + headband
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(x, y - 54, 8.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = trim;
    ctx.fillRect(x - 8.5, y - 59, 17, 3.5);

    // Eye direction cue
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(x + dir * 4, y - 54, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Arms (shooting raise, steal reach, or dribble arm)
    ctx.strokeStyle = skin;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (actor.shotCharging || actor.dunkingSec > 0) {
      ctx.moveTo(x + dir * 6, y - 42);
      ctx.lineTo(x + dir * 14, y - 58);
    } else if (actor.stealAnimSec > 0) {
      ctx.moveTo(x + dir * 6, y - 40);
      ctx.lineTo(x + dir * 24, y - 38);
    } else {
      ctx.moveTo(x + dir * 7, y - 41);
      ctx.lineTo(x + dir * 16, y - 28);
    }
    ctx.stroke();

    ctx.restore();
  }

  function drawShotTimingMeter(ctx, game) {
    const p = game.player;
    if (!p.shotCharging) return;

    const bounds = getSweetSpotBounds(game);
    const barX = clamp(p.x - 32, COURT_LEFT + 8, COURT_RIGHT - 48);
    const barY = clamp(p.y - 68, 86, FLOOR_Y - 82);
    const barH = 54;
    const barW = 10;

    ctx.save();
    // Track background
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4);
    ctx.fill();
    ctx.stroke();

    // Emerald sweet spot zone (bottom = 0, top = 1)
    const sweetTop = barY + (1 - clamp(bounds.max, 0, 1)) * barH;
    const sweetBot = barY + (1 - clamp(bounds.min, 0, 1)) * barH;
    ctx.fillStyle = '#34d399';
    ctx.fillRect(barX + 1.5, sweetTop, barW - 3, Math.max(4, sweetBot - sweetTop));

    // Current needle
    const ratio = clamp(p.shotMeter, 0, 1);
    const needleY = barY + (1 - ratio) * barH;
    const inSweet = ratio >= bounds.min && ratio <= bounds.max;
    ctx.fillStyle = inSweet ? '#fde047' : '#f8fafc';
    ctx.fillRect(barX - 3, needleY - 2, barW + 6, 4);
    ctx.restore();
  }

  function drawBasketball(ctx, game) {
    const ball = game.ball;
    const isGold = ball.isMoneyBallShot || (ball.owner === 'player' && game.moneyBallArmed);
    const isFire = ball.isFireShot || (ball.owner === 'player' && game.fireActiveSec > 0);

    ctx.save();

    // Comet / Flame Trail
    if (ball.trail && ball.trail.length > 1) {
      for (let i = 0; i < ball.trail.length; i += 1) {
        const t = (i + 1) / ball.trail.length;
        const pt = ball.trail[i];
        ctx.fillStyle = isFire
          ? `rgba(250, 204, 21, ${(t * 0.45).toFixed(2)})`
          : `rgba(253, 224, 71, ${(t * 0.35).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ball.radius * (0.4 + t * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Ground shadow when loose
    if (!ball.owner) {
      const distFloor = Math.max(0, FLOOR_Y - ball.y);
      const sScale = clamp(1 - distFloor / 360, 0.35, 1);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
      ctx.beginPath();
      ctx.ellipse(ball.x, FLOOR_Y + 3, 12 * sScale, 4 * sScale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isFire || isGold) {
      ctx.strokeStyle = isFire ? 'rgba(249, 115, 22, 0.8)' : 'rgba(250, 204, 21, 0.78)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ball body
    const bGrad = ctx.createRadialGradient(ball.x - 4, ball.y - 4, 2, ball.x, ball.y, ball.radius);
    if (isGold) {
      bGrad.addColorStop(0, '#fef08a');
      bGrad.addColorStop(0.55, '#facc15');
      bGrad.addColorStop(1, '#a16207');
    } else {
      bGrad.addColorStop(0, '#fdba74');
      bGrad.addColorStop(0.5, '#f97316');
      bGrad.addColorStop(1, '#9a3412');
    }
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();

    // Rotating seams
    ctx.translate(ball.x, ball.y);
    ctx.rotate(ball.spin);
    ctx.strokeStyle = isGold ? 'rgba(113, 63, 18, 0.75)' : 'rgba(41, 17, 6, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-ball.radius + 1, 0);
    ctx.lineTo(ball.radius - 1, 0);
    ctx.moveTo(0, -ball.radius + 1);
    ctx.lineTo(0, ball.radius - 1);
    ctx.arc(-ball.radius * 0.55, 0, ball.radius * 0.65, -0.95, 0.95);
    ctx.stroke();

    ctx.restore();
  }

  function drawScoreboardBanner(ctx, game, bannerFlash) {
    if (game.status === 'ready') {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 11, 24, 0.84)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(COURT_CENTER_X - 210, 128, 420, 68, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NEON HOOPS · TIP-OFF READY', COURT_CENTER_X, 157);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 12.5px system-ui, -apple-system, sans-serif';
      ctx.fillText('A / D move · W jump · Hold Space to shoot · E for Fire Mode', COURT_CENTER_X, 179);
      ctx.restore();
      return;
    }

    if (bannerFlash) {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 11, 24, 0.86)';
      ctx.strokeStyle = bannerFlash.color || '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(COURT_CENTER_X - 210, 88, 420, 56, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = bannerFlash.color || '#facc15';
      ctx.font = '800 17px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(bannerFlash.title, COURT_CENTER_X, 113);

      if (bannerFlash.subtitle) {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        ctx.fillText(bannerFlash.subtitle, COURT_CENTER_X, 132);
      }
      ctx.restore();
    }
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
      ctx.font = '800 14px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#020617';
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  function drawScene(ctx, game, fx = {}, nowMs = performance.now()) {
    if (!ctx || !game) return;
    ctx.save();

    if (fx.screenShakeSec > 0 && !prefersReducedMotion) {
      const mag = Math.min(6, fx.screenShakeSec * 22);
      const sx = (Math.random() - 0.5) * mag;
      const sy = (Math.random() - 0.5) * mag;
      ctx.translate(sx, sy);
    }

    drawSkyAndSkyline(ctx, nowMs);
    drawAsphaltCourt(ctx, game);
    drawHoop(ctx, 'left', game.nets.leftSway);
    drawHoop(ctx, 'right', game.nets.rightSway);
    drawMoneyBallPickup(ctx, game, nowMs);

    drawPlayerSprite(ctx, game.ai, false, game);
    drawPlayerSprite(ctx, game.player, true, game);
    drawBasketball(ctx, game);
    drawShotTimingMeter(ctx, game);

    drawParticlesAndPopups(ctx, fx.particles || [], fx.popups || []);
    drawScoreboardBanner(ctx, game, fx.bannerFlash || null);

    ctx.restore();
  }

  return {
    drawScene,
    destroy() {},
  };
}
