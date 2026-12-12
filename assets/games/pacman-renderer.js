/**
 * Pac-Man — Classic Neon Arcade Cabinet Canvas Renderer
 *
 * Renders the 672x744 (28x31 tiles @ 24px) neon arcade maze:
 *  - Cached HiDPI wall layer with cobalt double-line rounded corridors & glowing ghost gate
 *  - Warm peach dots, pulsing corner Power Pellets, and classic level fruits
 *  - Directional Pac-Man with mouth chomp, rescue-shield aura, and collapse animation
 *  - 4 distinct ghosts (Blinky, Pinky, Inky, Clyde) with directional pupils,
 *    frightened cobalt/flash mode, and floating eaten eyes
 *  - Particle bursts, floating score popups, "READY!" banner, and subtle CRT scanlines
 */

import {
  MAZE_COLS,
  MAZE_ROWS,
  TILE_SIZE,
  ARENA_WIDTH,
  ARENA_HEIGHT,
  BASE_MAZE_ROWS,
  DIR_VECTORS,
} from './pacman-engine.js';

function isWallTile(c, r) {
  if (r < 0 || r >= MAZE_ROWS || c < 0 || c >= MAZE_COLS) return false;
  return BASE_MAZE_ROWS[r][c] === '#';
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

function buildWallLayer(dpr = 1, wallColor = '#2563eb', highlightColor = '#60a5fa', prefersReducedMotion = false) {
  if (typeof document === 'undefined') return null;
  const off = document.createElement('canvas');
  off.width = Math.round(ARENA_WIDTH * dpr);
  off.height = Math.round(ARENA_HEIGHT * dpr);
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Subtle dark slate interior fill for solid wall blocks
  ctx.fillStyle = '#09122b';
  for (let r = 0; r < MAZE_ROWS; r += 1) {
    for (let c = 0; c < MAZE_COLS; c += 1) {
      if (!isWallTile(c, r)) continue;
      ctx.fillRect(c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }
  }

  // Draw double-line cobalt arcade perimeter around wall regions
  const drawWallBorders = (strokeStyle, lineWidth, blur = 0) => {
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (!prefersReducedMotion && blur > 0) {
      ctx.shadowColor = strokeStyle;
      ctx.shadowBlur = blur;
    }

    const pad = 3.5;
    ctx.beginPath();
    for (let r = 0; r < MAZE_ROWS; r += 1) {
      for (let c = 0; c < MAZE_COLS; c += 1) {
        if (!isWallTile(c, r)) continue;
        const x0 = c * TILE_SIZE;
        const y0 = r * TILE_SIZE;
        const x1 = x0 + TILE_SIZE;
        const y1 = y0 + TILE_SIZE;

        const nUp = isWallTile(c, r - 1);
        const nDown = isWallTile(c, r + 1);
        const nLeft = isWallTile(c - 1, r);
        const nRight = isWallTile(c + 1, r);

        if (!nUp) {
          const sx = nLeft ? x0 : x0 + pad;
          const ex = nRight ? x1 : x1 - pad;
          ctx.moveTo(sx, y0 + pad);
          ctx.lineTo(ex, y0 + pad);
        }
        if (!nDown) {
          const sx = nLeft ? x0 : x0 + pad;
          const ex = nRight ? x1 : x1 - pad;
          ctx.moveTo(sx, y1 - pad);
          ctx.lineTo(ex, y1 - pad);
        }
        if (!nLeft) {
          const sy = nUp ? y0 : y0 + pad;
          const ey = nDown ? y1 : y1 - pad;
          ctx.moveTo(x0 + pad, sy);
          ctx.lineTo(x0 + pad, ey);
        }
        if (!nRight) {
          const sy = nUp ? y0 : y0 + pad;
          const ey = nDown ? y1 : y1 - pad;
          ctx.moveTo(x1 - pad, sy);
          ctx.lineTo(x1 - pad, ey);
        }

        // Inner concave corner connectors so double-wall joints connect cleanly
        if (nUp && nLeft && !isWallTile(c - 1, r - 1)) {
          ctx.moveTo(x0, y0 + pad);
          ctx.lineTo(x0 + pad, y0 + pad);
          ctx.lineTo(x0 + pad, y0);
        }
        if (nUp && nRight && !isWallTile(c + 1, r - 1)) {
          ctx.moveTo(x1, y0 + pad);
          ctx.lineTo(x1 - pad, y0 + pad);
          ctx.lineTo(x1 - pad, y0);
        }
        if (nDown && nLeft && !isWallTile(c - 1, r + 1)) {
          ctx.moveTo(x0, y1 - pad);
          ctx.lineTo(x0 + pad, y1 - pad);
          ctx.lineTo(x0 + pad, y1);
        }
        if (nDown && nRight && !isWallTile(c + 1, r + 1)) {
          ctx.moveTo(x1, y1 - pad);
          ctx.lineTo(x1 - pad, y1 - pad);
          ctx.lineTo(x1 - pad, y1);
        }
      }
    }
    ctx.stroke();
    ctx.restore();
  };

  drawWallBorders(wallColor, 3.6, 10);
  drawWallBorders(highlightColor, 1.35, 0);

  // Ghost house gate (row 12, cols 13..14)
  ctx.save();
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  if (!prefersReducedMotion) {
    ctx.shadowColor = '#f472b6';
    ctx.shadowBlur = 8;
  }
  ctx.beginPath();
  ctx.moveTo(13 * TILE_SIZE + 2, 12 * TILE_SIZE + TILE_SIZE * 0.52);
  ctx.lineTo(15 * TILE_SIZE - 2, 12 * TILE_SIZE + TILE_SIZE * 0.52);
  ctx.stroke();
  ctx.restore();

  return off;
}

function drawBonusFruit(ctx, fruit, nowMs, prefersReducedMotion) {
  if (!fruit) return;
  const cx = fruit.x * TILE_SIZE;
  const cy = fruit.y * TILE_SIZE;
  const bob = prefersReducedMotion ? 0 : Math.sin(nowMs / 160) * 1.5;

  ctx.save();
  ctx.translate(cx, cy + bob);
  if (!prefersReducedMotion) {
    ctx.shadowColor = fruit.color;
    ctx.shadowBlur = 10;
  }

  if (fruit.id === 'cherry') {
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, 2);
    ctx.quadraticCurveTo(0, -9, 6, -8);
    ctx.moveTo(4, 3);
    ctx.quadraticCurveTo(3, -5, 6, -8);
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(-4.5, 4, 4.4, 0, Math.PI * 2);
    ctx.arc(4.5, 5, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fecaca';
    ctx.fillRect(-6, 2, 2, 2);
    ctx.fillRect(3, 3, 2, 2);
  } else if (fruit.id === 'bell') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-7, 6);
    ctx.quadraticCurveTo(-7, -7, 0, -8);
    ctx.quadraticCurveTo(7, -7, 7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 7.5, 2.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (fruit.id === 'key') {
    ctx.strokeStyle = '#a5f3fc';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -5, 4, 0, Math.PI * 2);
    ctx.moveTo(0, -1);
    ctx.lineTo(0, 9);
    ctx.moveTo(0, 4);
    ctx.lineTo(4, 4);
    ctx.moveTo(0, 8);
    ctx.lineTo(4, 8);
    ctx.stroke();
  } else {
    // Classic bright orb fruit (Strawberry, Orange, Apple, Melon, Galaxian)
    ctx.fillStyle = fruit.color;
    ctx.beginPath();
    ctx.arc(0, 1, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(-2, -9, 4, 4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(-2.5, -1.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawPacmanSprite(ctx, game, nowMs, prefersReducedMotion) {
  const p = game.player;
  const cx = p.x * TILE_SIZE;
  const cy = p.y * TILE_SIZE;
  const radius = TILE_SIZE * 0.44;

  // Blink during post-rescue invulnerability
  if (p.invulnSec > 0 && Math.floor(nowMs / 75) % 2 === 0 && game.status === 'playing') {
    return;
  }

  ctx.save();
  ctx.translate(cx, cy);

  if (game.status === 'dying') {
    const progress = Math.max(0, Math.min(1, 1 - game.dyingTimerSec / 1.05));
    const open = Math.PI * (0.12 + progress * 0.88);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#facc15';
    if (progress < 0.96) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, open, Math.PI * 2 - open);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Subtle Rescue Shield ring when charged
  if (game.rescueShieldReady && game.status !== 'gameover') {
    ctx.save();
    ctx.strokeStyle = prefersReducedMotion
      ? 'rgba(56, 189, 248, 0.55)'
      : `rgba(56, 189, 248, ${(0.45 + 0.25 * Math.sin(nowMs / 220)).toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  let rot = 0;
  if (p.dir === 'right') rot = 0;
  else if (p.dir === 'down') rot = Math.PI / 2;
  else if (p.dir === 'left') rot = Math.PI;
  else if (p.dir === 'up') rot = -Math.PI / 2;

  ctx.rotate(rot);

  const mouth =
    game.status === 'ready'
      ? 0.22
      : 0.08 + 0.34 * (0.5 + 0.5 * Math.sin(p.mouthPhase));

  if (!prefersReducedMotion) {
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 10;
  }
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, radius, mouth, Math.PI * 2 - mouth);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawGhostSprite(ctx, ghost, game, nowMs, prefersReducedMotion) {
  const cx = ghost.x * TILE_SIZE;
  const cy = ghost.y * TILE_SIZE;
  const r = TILE_SIZE * 0.44;

  const isFrightened = ghost.mode === 'frightened';
  const isEaten = ghost.mode === 'eaten';
  const isFlashing =
    isFrightened &&
    game.frightenedSec > 0 &&
    game.frightenedSec <= 2.1 &&
    Math.floor(nowMs / 130) % 2 === 0;

  ctx.save();
  ctx.translate(cx, cy);

  if (!isEaten) {
    const bodyColor = isFrightened ? (isFlashing ? '#f8fafc' : '#2563eb') : ghost.color;
    if (!prefersReducedMotion) {
      ctx.shadowColor = bodyColor;
      ctx.shadowBlur = isFrightened ? 8 : 9;
    }

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(0, -1.5, r, Math.PI, 0, false);
    ctx.lineTo(r, r * 0.86);

    // 3 scalloped feet
    const waveOffset = prefersReducedMotion ? 0 : Math.floor(nowMs / 120) % 2 === 0 ? 1.5 : -1.5;
    const step = (r * 2) / 3;
    for (let i = 0; i < 3; i += 1) {
      const rightX = r - i * step;
      const midX = rightX - step / 2;
      const leftX = rightX - step;
      const tipY = r * 0.86 + (i % 2 === 0 ? waveOffset : -waveOffset);
      ctx.quadraticCurveTo(midX, tipY + 2.8, leftX, r * 0.86);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  if (isFrightened) {
    // Classic frightened eyes + wavy mouth
    const faceColor = isFlashing ? '#ef4444' : '#fef08a';
    ctx.fillStyle = faceColor;
    ctx.fillRect(-4.5, -4, 2.8, 3);
    ctx.fillRect(1.7, -4, 2.8, 3);

    ctx.strokeStyle = faceColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-6, 3);
    ctx.lineTo(-3, 1);
    ctx.lineTo(0, 3);
    ctx.lineTo(3, 1);
    ctx.lineTo(6, 3);
    ctx.stroke();
  } else {
    // Crisp white eyes + directional pupils
    const vec = DIR_VECTORS[ghost.dir] || { dx: 0, dy: 0 };
    const eyeY = -2.2;
    const eyeOffsets = [-3.8, 3.8];

    for (const ex of eyeOffsets) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 3.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex + vec.dx * 1.4, eyeY + vec.dy * 1.6, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function createPacmanRenderer({ prefersReducedMotion = false } = {}) {
  let cachedDpr = 0;
  let cachedWallLayer = null;

  function ensureWallLayer(dpr) {
    if (!cachedWallLayer || cachedDpr !== dpr) {
      cachedDpr = dpr;
      cachedWallLayer = buildWallLayer(dpr, '#2563eb', '#60a5fa', prefersReducedMotion);
    }
    return cachedWallLayer;
  }

  return {
    drawScene(ctx, game, fx = {}, nowMs = performance.now()) {
      if (!ctx || !game) return;
      const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);

      ctx.save();

      // Screen shake on capture or surge
      if (!prefersReducedMotion && fx.screenShakeSec > 0) {
        const mag = Math.min(6, fx.screenShakeSec * 20);
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Deep cabinet background
      ctx.fillStyle = game.surgeSec > 0 ? '#140814' : '#050811';
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      // Cached neon walls
      const wallCanvas = ensureWallLayer(dpr);
      if (wallCanvas) {
        ctx.drawImage(wallCanvas, 0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      }

      // Level-clear wall celebration flash
      if (fx.wallFlashSec > 0 && Math.floor(nowMs / 110) % 2 === 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, 4, 4, ARENA_WIDTH - 8, ARENA_HEIGHT - 8, 8);
        ctx.stroke();
        ctx.restore();
      }

      // Dots & Power Pellets
      const pelletPulse = prefersReducedMotion ? 1 : 0.78 + 0.22 * Math.sin(nowMs / 120);
      for (let r = 0; r < MAZE_ROWS; r += 1) {
        for (let c = 0; c < MAZE_COLS; c += 1) {
          const ch = game.tiles[r][c];
          if (ch === '.') {
            ctx.fillStyle = '#fde68a';
            ctx.beginPath();
            ctx.arc((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 2.7, 0, Math.PI * 2);
            ctx.fill();
          } else if (ch === 'o') {
            ctx.save();
            if (!prefersReducedMotion) {
              ctx.shadowColor = '#fef08a';
              ctx.shadowBlur = 10;
            }
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.arc(
              (c + 0.5) * TILE_SIZE,
              (r + 0.5) * TILE_SIZE,
              6.8 * pelletPulse,
              0,
              Math.PI * 2
            );
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // Bonus fruit
      drawBonusFruit(ctx, game.fruit, nowMs, prefersReducedMotion);

      // Pac-Man & Ghosts
      drawPacmanSprite(ctx, game, nowMs, prefersReducedMotion);
      for (const ghost of game.ghosts) {
        drawGhostSprite(ctx, ghost, game, nowMs, prefersReducedMotion);
      }

      // Particles
      if (!prefersReducedMotion && Array.isArray(fx.particles)) {
        ctx.save();
        for (const pt of fx.particles) {
          ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
          ctx.fillStyle = pt.color;
          ctx.fillRect(pt.x - pt.r / 2, pt.y - pt.r / 2, pt.r, pt.r);
        }
        ctx.restore();
      }

      // Floating score / status popups
      if (Array.isArray(fx.popups)) {
        ctx.save();
        ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        for (const pop of fx.popups) {
          ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
          ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
          ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
          ctx.fillStyle = pop.color || '#fef08a';
          ctx.fillText(pop.text, pop.x, pop.y);
        }
        ctx.restore();
      }

      // "READY!" prompt under ghost house
      if (game.status === 'ready') {
        ctx.save();
        ctx.font = '800 18px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#facc15';
        ctx.fillText('READY!', 14 * TILE_SIZE, 17.5 * TILE_SIZE);
        ctx.restore();
      }

      // Surge / Frightened banner flash
      if (fx.bannerFlash && fx.bannerFlash.timer > 0) {
        const b = fx.bannerFlash;
        ctx.save();
        ctx.globalAlpha = Math.min(1, b.timer / 0.45);
        drawRoundedRect(ctx, ARENA_WIDTH / 2 - 175, 22, 350, 48, 8);
        ctx.fillStyle = 'rgba(7, 11, 22, 0.94)';
        ctx.fill();
        ctx.strokeStyle = b.color || '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = b.color || '#f8fafc';
        ctx.font = '700 14px system-ui, -apple-system, sans-serif';
        ctx.fillText(b.title, ARENA_WIDTH / 2, 42);
        if (b.subtitle) {
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '500 11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText(b.subtitle, ARENA_WIDTH / 2, 59);
        }
        ctx.restore();
      }

      // Subtle CRT scanlines
      if (!prefersReducedMotion) {
        ctx.save();
        ctx.fillStyle = 'rgba(2, 6, 23, 0.14)';
        for (let y = 0; y < ARENA_HEIGHT; y += 4) {
          ctx.fillRect(0, y, ARENA_WIDTH, 1);
        }
        ctx.restore();
      }

      ctx.restore();
    },
    destroy() {
      cachedWallLayer = null;
    },
  };
}
