/**
 * Pong — Neon CRT Arcade Canvas Renderer
 *
 * Renders the 960x600 widescreen court with:
 *  - Deep radial CRT backdrop, subtle scanlines, court rails, and dashed center net
 *  - Upper-court tabular scoreboard digits and set watermark
 *  - Cyan Goal-Line Save Shield and Emerald Backstop Barrier indicators
 *  - Mid-court Power-Up Orb with pulsing ring, symbol, and explicit text tag
 *  - Cyan player paddle, Rose/Cryo/Surge AI paddle, and plasma ball with trail
 *  - Serve/resume trajectory arrow, particle bursts, popups, and flash banners
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  COURT_TOP,
  COURT_BOTTOM,
  COURT_HEIGHT,
} from './pong-engine.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function createPongRenderer({ prefersReducedMotion = false } = {}) {
  function drawCourtBackdrop(ctx, game) {
    const grad = ctx.createRadialGradient(
      ARENA_WIDTH * 0.5,
      ARENA_HEIGHT * 0.48,
      40,
      ARENA_WIDTH * 0.5,
      ARENA_HEIGHT * 0.5,
      ARENA_WIDTH * 0.68
    );
    if (game.aiSurgeSec > 0) {
      grad.addColorStop(0, '#1a0c1e');
    } else if (game.activePowerUp?.type === 'cryo') {
      grad.addColorStop(0, '#091b2d');
    } else {
      grad.addColorStop(0, '#0b142c');
    }
    grad.addColorStop(0.65, '#070c1a');
    grad.addColorStop(1, '#04060e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Top & bottom neon court boundary rails
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    if (!prefersReducedMotion) {
      ctx.shadowColor = 'rgba(56, 189, 248, 0.45)';
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.moveTo(16, COURT_TOP);
    ctx.lineTo(ARENA_WIDTH - 16, COURT_TOP);
    ctx.moveTo(16, COURT_BOTTOM);
    ctx.lineTo(ARENA_WIDTH - 16, COURT_BOTTOM);
    ctx.stroke();
    ctx.restore();

    // Dashed center net & subtle center circle
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ARENA_WIDTH / 2, COURT_TOP + COURT_HEIGHT / 2, 68, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([10, 10]);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ARENA_WIDTH / 2, COURT_TOP + 6);
    ctx.lineTo(ARENA_WIDTH / 2, COURT_BOTTOM - 6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Upper-court scoreboard digits (player left, AI right)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '700 68px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fillText(String(game.playerScore), ARENA_WIDTH * 0.28, COURT_TOP + 22);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
    ctx.fillText(String(game.aiScore), ARENA_WIDTH * 0.72, COURT_TOP + 22);

    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.36)';
    ctx.fillText(`YOU`, ARENA_WIDTH * 0.28, COURT_TOP + 96);
    ctx.fillText(`AI · SET ${game.setNumber}`, ARENA_WIDTH * 0.72, COURT_TOP + 96);
    ctx.restore();
  }

  function drawGoalDefenses(ctx, game, nowMs) {
    // Player Goal-Line Save Shield indicator (x = 12)
    ctx.save();
    if (game.saveShieldReady) {
      const pulse = prefersReducedMotion ? 0.7 : 0.55 + 0.25 * Math.sin(nowMs / 240);
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      if (!prefersReducedMotion) {
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      ctx.moveTo(12, COURT_TOP + 6);
      ctx.lineTo(12, COURT_BOTTOM - 6);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.24)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.moveTo(12, COURT_TOP + 6);
      ctx.lineTo(12, COURT_BOTTOM - 6);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Active Backstop Barrier power-up wall (x = 20)
    if (game.activePowerUp?.type === 'barrier' && game.activePowerUp.remainingSec > 0) {
      ctx.save();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 4;
      if (!prefersReducedMotion) {
        ctx.shadowColor = '#34d399';
        ctx.shadowBlur = 14;
      }
      ctx.beginPath();
      ctx.moveTo(22, COURT_TOP + 4);
      ctx.lineTo(22, COURT_BOTTOM - 4);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPowerUpOrb(ctx, orb, nowMs) {
    if (!orb) return;
    const pulse = prefersReducedMotion ? 1 : 1 + 0.08 * Math.sin(nowMs / 150 + orb.pulsePhase);
    const r = orb.radius * pulse;

    ctx.save();
    // Outer pulsing halo
    ctx.strokeStyle = orb.color;
    ctx.lineWidth = 2.2;
    if (!prefersReducedMotion) {
      ctx.shadowColor = orb.color;
      ctx.shadowBlur = 14;
    }
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, r, 0, Math.PI * 2);
    ctx.stroke();

    // Translucent core
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = orb.color;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, r - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Symbol inside orb
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(orb.symbol, orb.x, orb.y + 0.5);

    // Explicit readable label below orb (no hue-only signaling)
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = orb.color;
    ctx.textBaseline = 'top';
    ctx.fillText(orb.shortTag, orb.x, orb.y + r + 5);
    ctx.restore();
  }

  function drawPaddle(ctx, paddle, primaryColor, innerColor, glowColor) {
    ctx.save();
    if (!prefersReducedMotion) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = paddle.hitFlashSec > 0 ? 18 : 11;
    }
    ctx.fillStyle = paddle.hitFlashSec > 0 ? '#ffffff' : primaryColor;
    drawRoundedRect(ctx, paddle.x, paddle.y, paddle.width, paddle.height, 6);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = innerColor;
    drawRoundedRect(
      ctx,
      paddle.x + 3,
      paddle.y + 4,
      Math.max(2, paddle.width - 6),
      Math.max(4, paddle.height - 8),
      3
    );
    ctx.fill();
    ctx.restore();
  }

  function drawBall(ctx, game) {
    const ball = game.ball;
    if (!ball) return;
    const isOverdrive =
      game.activePowerUp?.type === 'overdrive' && game.activePowerUp.remainingSec > 0;
    const hasCurve = Math.abs(Number(ball.spin || 0)) >= 70;
    const isSharp = Boolean(ball.isSharpShot);
    const ballColor = isOverdrive ? '#fde047' : isSharp ? '#fef9c3' : '#f8fafc';
    const glowColor = isOverdrive
      ? '#fbbf24'
      : isSharp
        ? '#facc15'
        : hasCurve
          ? '#c084fc'
          : '#38bdf8';

    // Fading velocity trail (tinted violet when curve spin is active)
    if (!prefersReducedMotion && Array.isArray(ball.trail) && ball.trail.length > 0) {
      for (let i = 0; i < ball.trail.length; i += 1) {
        const pt = ball.trail[i];
        const ratio = (i + 1) / (ball.trail.length + 1);
        ctx.save();
        ctx.globalAlpha = ratio * (hasCurve || isSharp ? 0.36 : 0.28);
        ctx.fillStyle = glowColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(2, ball.radius * ratio * 0.92), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Serve / resume trajectory guide during 'ready' beat
    if (game.status === 'ready') {
      const len = 46;
      const mag = Math.hypot(ball.vx, ball.vy) || 1;
      const dx = (ball.vx / mag) * len;
      const dy = (ball.vy / mag) * len;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(ball.x + dx, ball.y + dy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    if (!prefersReducedMotion) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = isOverdrive ? 16 : 12;
    }
    ctx.fillStyle = ballColor;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticlesAndPopups(ctx, particles, popups) {
    for (const pt of particles) {
      const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const pop of popups) {
      const alpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  function drawOverlays(ctx, game, bannerFlash) {
    if (game.status === 'ready' && game.readyLabel) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      drawRoundedRect(ctx, ARENA_WIDTH / 2 - 148, COURT_TOP + 124, 296, 36, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(game.readyLabel, ARENA_WIDTH / 2, COURT_TOP + 142);
      ctx.restore();
    }

    if (bannerFlash && bannerFlash.timer > 0) {
      const fade = Math.min(1, bannerFlash.timer / 0.35);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      drawRoundedRect(ctx, ARENA_WIDTH / 2 - 210, COURT_TOP + 12, 420, 50, 8);
      ctx.fill();
      ctx.strokeStyle = bannerFlash.color || '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = bannerFlash.color || '#38bdf8';
      ctx.fillText(bannerFlash.title, ARENA_WIDTH / 2, COURT_TOP + 20);
      if (bannerFlash.subtitle) {
        ctx.font = '500 11px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(bannerFlash.subtitle, ARENA_WIDTH / 2, COURT_TOP + 40);
      }
      ctx.restore();
    }
  }

  function drawScanlines(ctx) {
    if (prefersReducedMotion) return;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.022)';
    for (let y = 0; y < ARENA_HEIGHT; y += 4) {
      ctx.fillRect(0, y, ARENA_WIDTH, 1);
    }
    ctx.restore();
  }

  return {
    drawScene(ctx, game, fx = {}, nowMs = 0) {
      if (!ctx || !game) return;
      const {
        particles = [],
        popups = [],
        screenShakeSec = 0,
        bannerFlash = null,
      } = fx;

      ctx.save();
      if (!prefersReducedMotion && screenShakeSec > 0) {
        const mag = Math.min(6, screenShakeSec * 22);
        const ox = Math.sin(nowMs * 0.08) * mag;
        const oy = Math.cos(nowMs * 0.11) * mag;
        ctx.translate(ox, oy);
      }

      drawCourtBackdrop(ctx, game);
      drawGoalDefenses(ctx, game, nowMs);
      drawPowerUpOrb(ctx, game.powerUpOrb, nowMs);

      const playerPrimary =
        game.activePowerUp?.type === 'wide' ? '#67e8f9' : '#38bdf8';
      drawPaddle(ctx, game.player, playerPrimary, '#e0f2fe', '#38bdf8');

      let aiPrimary = '#f43f5e';
      let aiInner = '#fecdd3';
      let aiGlow = '#f43f5e';
      if (game.activePowerUp?.type === 'cryo') {
        aiPrimary = '#67e8f9';
        aiInner = '#ecfeff';
        aiGlow = '#22d3ee';
      } else if (game.aiSurgeSec > 0) {
        aiPrimary = '#fb7185';
        aiInner = '#fff1f2';
        aiGlow = '#ef4444';
      } else if (Number(game.ai?.fatigue || 0) >= 0.14) {
        const flicker = prefersReducedMotion ? true : Math.floor(nowMs / 110) % 2 === 0;
        aiPrimary = flicker ? '#fb923c' : '#f43f5e';
        aiInner = '#fef3c7';
        aiGlow = '#f59e0b';
      }
      drawPaddle(ctx, game.ai, aiPrimary, aiInner, aiGlow);

      drawBall(ctx, game);
      drawParticlesAndPopups(ctx, particles, popups);
      drawOverlays(ctx, game, bannerFlash);
      drawScanlines(ctx);
      ctx.restore();
    },
    destroy() {
      // Stateless per-frame renderer
    },
  };
}
