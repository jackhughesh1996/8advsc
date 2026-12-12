/**
 * Space Invaders — Neon CRT Arcade Canvas Renderer
 *
 * Renders the 960x600 widescreen arena with:
 *  - Deep cosmic backdrop + subtle CRT scanlines & vignette
 *  - Two-frame neon pixel-art invader sprites (Squid, Crab, Octopus)
 *  - Mystery UFO saucer with animated dome lights
 *  - Pixel-erodable defense bunkers with glowing outer rim
 *  - Tier-tinted player laser cannon, muzzle glow, and plasma bolts
 *  - Particle bursts, floating score/threat popups, and advance check warning
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  PLAY_LEFT,
  PLAY_RIGHT,
  DEFENSE_LINE_Y,
  BUNKER_COLS,
  BUNKER_ROWS,
  BUNKER_CELL_PX,
  WEAPON_TIERS,
  getThreatProfile,
} from './space-invaders-engine.js';

// Classic 2-frame pixel bitmaps ('.' = empty, '#' = pixel)
const SPRITE_FRAMES = {
  squid: [
    [
      '...##...',
      '..####..',
      '.######.',
      '##.##.##',
      '########',
      '..#..#..',
      '.#.##.#.',
      '#.#..#.#',
    ],
    [
      '...##...',
      '..####..',
      '.######.',
      '##.##.##',
      '########',
      '.#.##.#.',
      '#......#',
      '.#....#.',
    ],
  ],
  crab: [
    [
      '..#.....#..',
      '...#...#...',
      '..#######..',
      '.##.###.##.',
      '###########',
      '#.#######.#',
      '#.#.....#.#',
      '...##.##...',
    ],
    [
      '..#.....#..',
      '#..#...#..#',
      '#.#######.#',
      '###.###.###',
      '###########',
      '.#########.',
      '..#.....#..',
      '.#.......#.',
    ],
  ],
  octopus: [
    [
      '....####....',
      '.##########.',
      '############',
      '###..##..###',
      '############',
      '...##..##...',
      '..##.##.##..',
      '##........##',
    ],
    [
      '....####....',
      '.##########.',
      '############',
      '###..##..###',
      '############',
      '..###..###..',
      '.##..##..##.',
      '..##....##..',
    ],
  ],
  ufo: [
    '.....######.....',
    '...##########...',
    '..############..',
    '.##.##.##.##.##.',
    '################',
    '..###..##..###..',
    '...#........#...',
  ],
};

function drawBitmapSprite(ctx, rows, x, y, w, h, fill, glowColor, prefersReducedMotion) {
  const rowCount = rows.length;
  const colCount = rows[0].length;
  const cellW = w / colCount;
  const cellH = h / rowCount;

  ctx.save();
  if (!prefersReducedMotion && glowColor) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 9;
  }
  ctx.fillStyle = fill;
  for (let r = 0; r < rowCount; r += 1) {
    const line = rows[r];
    for (let c = 0; c < colCount; c += 1) {
      if (line[c] === '#') {
        ctx.fillRect(
          Math.floor(x + c * cellW),
          Math.floor(y + r * cellH),
          Math.ceil(cellW),
          Math.ceil(cellH)
        );
      }
    }
  }
  ctx.restore();
}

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

export function createSpaceInvadersRenderer({ prefersReducedMotion = false } = {}) {
  const stars = Array.from({ length: prefersReducedMotion ? 28 : 68 }, (_, i) => ({
    x: ((i * 173 + 31) % (ARENA_WIDTH - 24)) + 12,
    y: ((i * 97 + 19) % (ARENA_HEIGHT - 80)) + 16,
    r: i % 6 === 0 ? 1.7 : 1.0,
    phase: i * 0.65,
    tint: i % 5 === 0 ? '#7dd3fc' : i % 7 === 0 ? '#f9a8d4' : '#cbd5e1',
  }));

  function drawBackground(ctx, game, nowMs) {
    const grad = ctx.createRadialGradient(
      ARENA_WIDTH * 0.5,
      ARENA_HEIGHT * 0.38,
      40,
      ARENA_WIDTH * 0.5,
      ARENA_HEIGHT * 0.5,
      ARENA_WIDTH * 0.68
    );
    const threatProfile = getThreatProfile(game.threat);
    grad.addColorStop(0, threatProfile.tierId === 'overdrive' ? '#160b1d' : '#0b132b');
    grad.addColorStop(0.65, '#070c1a');
    grad.addColorStop(1, '#04060e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Subtle starfield
    const tSec = nowMs / 1000;
    for (const s of stars) {
      const alpha = prefersReducedMotion
        ? 0.4
        : 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(tSec * 1.8 + s.phase));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Subtle playfield boundary rails
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PLAY_LEFT - 8, 22);
    ctx.lineTo(PLAY_LEFT - 8, ARENA_HEIGHT - 16);
    ctx.moveTo(PLAY_RIGHT + 8, 22);
    ctx.lineTo(PLAY_RIGHT + 8, ARENA_HEIGHT - 16);
    ctx.stroke();

    // Defense breach line
    ctx.save();
    ctx.strokeStyle =
      threatProfile.tierId === 'overdrive' || threatProfile.tierId === 'hostile'
        ? 'rgba(244, 63, 94, 0.36)'
        : 'rgba(52, 211, 153, 0.22)';
    ctx.setLineDash([7, 7]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(PLAY_LEFT, DEFENSE_LINE_Y);
    ctx.lineTo(PLAY_RIGHT, DEFENSE_LINE_Y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.textAlign = 'left';
    ctx.fillText('DEFENSE LINE', PLAY_LEFT + 2, DEFENSE_LINE_Y - 5);
    ctx.restore();
  }

  function drawBunkers(ctx, game) {
    for (const bunker of game.bunkers) {
      for (let r = 0; r < BUNKER_ROWS; r += 1) {
        for (let c = 0; c < BUNKER_COLS; c += 1) {
          if (bunker.cells[r][c] !== 1) continue;
          const x = bunker.x + c * BUNKER_CELL_PX;
          const y = bunker.y + r * BUNKER_CELL_PX;
          const topExposed = r === 0 || bunker.cells[r - 1][c] === 0;
          ctx.fillStyle = topExposed ? '#6ee7b7' : '#10b981';
          ctx.fillRect(x, y, BUNKER_CELL_PX, BUNKER_CELL_PX);
        }
      }
    }
  }

  function drawInvaders(ctx, game) {
    const frameIdx = game.animFrame ? 1 : 0;
    for (const inv of game.invaders) {
      if (!inv.alive) continue;
      const frames = SPRITE_FRAMES[inv.type] || SPRITE_FRAMES.octopus;
      const bitmap = frames[frameIdx] || frames[0];
      drawBitmapSprite(
        ctx,
        bitmap,
        inv.x,
        inv.y,
        inv.width,
        inv.height,
        inv.color,
        inv.color,
        prefersReducedMotion
      );
    }
  }

  function drawUfo(ctx, game, nowMs) {
    if (!game.ufo) return;
    const ufo = game.ufo;
    drawBitmapSprite(
      ctx,
      SPRITE_FRAMES.ufo,
      ufo.x,
      ufo.y,
      ufo.width,
      ufo.height,
      '#fbbf24',
      '#f59e0b',
      prefersReducedMotion
    );
    // Pulsing porthole highlights
    const pulse = 0.55 + 0.45 * Math.sin(nowMs / 90);
    ctx.save();
    ctx.fillStyle = `rgba(254, 240, 138, ${pulse.toFixed(2)})`;
    for (let i = 0; i < 4; i += 1) {
      ctx.fillRect(ufo.x + 10 + i * 10, ufo.y + 9, 4, 4);
    }
    ctx.restore();
  }

  function drawPlayer(ctx, game, nowMs) {
    const p = game.player;
    if (p.respawnInvulnSec > 0 && Math.floor(nowMs / 80) % 2 === 0) {
      return;
    }

    const tier = WEAPON_TIERS[game.weaponTier] || WEAPON_TIERS.pulse;
    const accent = tier.color;
    const left = p.x - p.width / 2;
    const top = p.y - p.height / 2;

    ctx.save();
    if (!prefersReducedMotion) {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 12;
    }

    // Main armored hull
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(p.x, top);
    ctx.lineTo(p.x + 8, top + 8);
    ctx.lineTo(left + p.width, top + 12);
    ctx.lineTo(left + p.width, top + p.height);
    ctx.lineTo(left, top + p.height);
    ctx.lineTo(left, top + 12);
    ctx.lineTo(p.x - 8, top + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner glowing cockpit & emitter barrel
    ctx.fillStyle = accent;
    ctx.fillRect(p.x - 3, top - 4, 6, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(p.x - 5, top + 11, 10, 6);

    // Thruster flame
    const flameH = prefersReducedMotion ? 5 : 4 + ((Math.floor(nowMs / 75) % 3) * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(p.x - 12, top + p.height + 1, 5, flameH);
    ctx.fillRect(p.x + 7, top + p.height + 1, 5, flameH);

    ctx.restore();
  }

  function drawProjectiles(ctx, game, nowMs) {
    ctx.save();
    for (const b of game.playerBolts) {
      if (!prefersReducedMotion) {
        ctx.shadowColor = b.color || '#34d399';
        ctx.shadowBlur = 10;
      }
      // Subtle glow trail
      ctx.strokeStyle = b.color || '#34d399';
      ctx.lineWidth = b.tier === 'spread' ? 2.6 : 3;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.022, b.y + b.vy * 0.024);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(b.x - 1.5, b.y - 4, 3, 7);
    }

    // Enemy plasma bolts (zigzag or plunger)
    for (const b of game.enemyBolts) {
      if (!prefersReducedMotion) {
        ctx.shadowColor = '#fb7185';
        ctx.shadowBlur = 8;
      }
      ctx.strokeStyle = b.style === 'zigzag' ? '#fb7185' : '#fb923c';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      if (b.style === 'zigzag') {
        const flip = Math.floor(nowMs / 95 + b.phase) % 2 === 0 ? 1 : -1;
        ctx.moveTo(b.x - 3 * flip, b.y - 8);
        ctx.lineTo(b.x + 3 * flip, b.y - 3);
        ctx.lineTo(b.x - 3 * flip, b.y + 2);
        ctx.lineTo(b.x + 3 * flip, b.y + 7);
      } else {
        ctx.moveTo(b.x, b.y - 8);
        ctx.lineTo(b.x, b.y + 6);
        ctx.moveTo(b.x - 4, b.y + 6);
        ctx.lineTo(b.x + 4, b.y + 6);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticlesAndPopups(ctx, fx) {
    if (!prefersReducedMotion && Array.isArray(fx.particles)) {
      ctx.save();
      for (const pt of fx.particles) {
        const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.r / 2, pt.y - pt.r / 2, pt.r, pt.r);
      }
      ctx.restore();
    }

    if (Array.isArray(fx.popups)) {
      ctx.save();
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      for (const pop of fx.popups) {
        const alpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
        ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
        ctx.fillStyle = pop.color || '#fef08a';
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.restore();
    }
  }

  function drawCanvasOverlays(ctx, game, fx, nowMs) {
    // Advance heads-up countdown cue inside the arena before mid-wave Threat Check
    if (game.status === 'playing' && game.checkWarningActive) {
      const pulse = prefersReducedMotion ? 0.92 : 0.72 + 0.28 * Math.sin(nowMs / 100);
      ctx.save();
      ctx.globalAlpha = pulse;
      drawRoundedRect(ctx, ARENA_WIDTH - 216, 14, 186, 28, 6);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`THREAT CHECK IN ${Math.ceil(game.checkCountdownSec)}s`, ARENA_WIDTH - 123, 28);
      ctx.restore();
    }

    // Brief celebratory or alert banner flash
    if (fx.bannerFlash && fx.bannerFlash.timer > 0) {
      const b = fx.bannerFlash;
      const alpha = Math.min(1, b.timer / 0.45);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawRoundedRect(ctx, ARENA_WIDTH / 2 - 200, 56, 400, 54, 8);
      ctx.fillStyle = 'rgba(9, 14, 28, 0.92)';
      ctx.fill();
      ctx.strokeStyle = b.color || '#38bdf8';
      ctx.lineWidth = 1.75;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = b.color || '#f8fafc';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(b.title, ARENA_WIDTH / 2, 79);

      if (b.subtitle) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(b.subtitle, ARENA_WIDTH / 2, 98);
      }
      ctx.restore();
    }

    // Subtle CRT scanline texture across the arena
    if (!prefersReducedMotion) {
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.14)';
      for (let y = 0; y < ARENA_HEIGHT; y += 4) {
        ctx.fillRect(0, y, ARENA_WIDTH, 1);
      }
      ctx.restore();
    }
  }

  return {
    drawScene(ctx, game, fx = {}, nowMs = performance.now()) {
      if (!ctx || !game) return;
      ctx.save();

      if (!prefersReducedMotion && fx.screenShakeSec > 0) {
        const mag = Math.min(7, fx.screenShakeSec * 22);
        const ox = (Math.random() - 0.5) * mag;
        const oy = (Math.random() - 0.5) * mag;
        ctx.translate(ox, oy);
      }

      drawBackground(ctx, game, nowMs);
      drawBunkers(ctx, game);
      drawInvaders(ctx, game);
      drawUfo(ctx, game, nowMs);
      drawProjectiles(ctx, game, nowMs);
      drawPlayer(ctx, game, nowMs);
      drawParticlesAndPopups(ctx, fx);
      drawCanvasOverlays(ctx, game, fx, nowMs);

      ctx.restore();
    },
    destroy() {},
  };
}
