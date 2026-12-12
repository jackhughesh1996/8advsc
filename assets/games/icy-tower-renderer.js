/**
 * Icy Tower — Classic Arcade Sprite & Tile Renderer
 *
 * Pre-bakes repeating brick/material tile patterns and beveled tower pillar strips
 * into offscreen canvases per tier for smooth 60fps rendering, then layers:
 *   1. Parallax interior walls, arched windows, flickering torches & tier props
 *   2. Recessed inner-shaft vignette + ambient drifting motes
 *   3. Beveled 3D left & right tower walls with wall-bounce flash highlights
 *   4. Sculpted 3D floor slabs (Stone, Ice, Wood, Metal, Slime, Bone, Cosmic)
 *      plus Level Gate portcullis barriers and milestone floor plaques
 *   5. Projected ground contact shadows, combo afterimages, and multi-pose climber
 */

import {
  TOWER_WIDTH,
  TOWER_HEIGHT,
  WALL_WIDTH,
  PLAY_LEFT,
  PLAY_RIGHT,
  PLAY_WIDTH,
  PLATFORM_HEIGHT,
  PLAYER_WIDTH,
  PLAYER_HEIGHT,
  COMBO_TIMEOUT_S,
  MAX_RUN_SPEED,
  getThemeForLevel,
  getComboRankLabel,
} from './icy-tower-engine.js';

function hashInt(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

export function drawRoundedRect(ctx, x, y, w, h, r) {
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

function drawLockGlyph(ctx, cx, cy, locked) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = locked ? '#fef3c7' : 'rgba(148, 163, 184, 0.52)';
  ctx.fillStyle = locked ? '#f59e0b' : 'rgba(30, 41, 59, 0.65)';
  ctx.lineWidth = 2;

  ctx.beginPath();
  if (locked) {
    ctx.arc(0, -4.5, 4.8, Math.PI, 0, false);
    ctx.lineTo(4.8, 0);
    ctx.moveTo(-4.8, -4.5);
    ctx.lineTo(-4.8, 0);
  } else {
    ctx.arc(2.6, -5.8, 4.6, Math.PI * 1.05, Math.PI * 0.05, false);
  }
  ctx.stroke();

  drawRoundedRect(ctx, -7, -0.5, 14, 11, 2.5);
  ctx.fill();
  ctx.stroke();

  if (locked) {
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.arc(0, 4.8, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function createOffscreen(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Build a 128x128 seamless background masonry/interior tile per tier.
 */
function buildBgTile(tierId) {
  const size = 128;
  const c = createOffscreen(size, size);
  if (!c) return null;
  const g = c.getContext('2d');
  if (!g) return null;

  const palettes = {
    stone: { base: '#121926', bricks: ['#172030', '#1c2638', '#151d2b', '#202b3f'], hi: 'rgba(148,163,184,0.1)', mortar: '#0b1018', speck: 'rgba(203,213,225,0.06)' },
    ice: { base: '#071d31', bricks: ['#0a2842', '#0d3252', '#09233a', '#113c61'], hi: 'rgba(186,230,253,0.14)', mortar: '#041220', speck: 'rgba(224,242,254,0.1)' },
    wood: { base: '#1e120a', bricks: ['#27170d', '#2f1c10', '#23140b', '#362013'], hi: 'rgba(217,119,6,0.1)', mortar: '#120a05', speck: 'rgba(251,191,36,0.05)' },
    metal: { base: '#131820', bricks: ['#19202b', '#1e2734', '#161c26', '#232e3d'], hi: 'rgba(203,213,225,0.11)', mortar: '#0a0e14', speck: 'rgba(251,146,60,0.06)' },
    slime: { base: '#081b12', bricks: ['#0c2519', '#102e20', '#0a1f15', '#133626'], hi: 'rgba(132,204,22,0.12)', mortar: '#04100a', speck: 'rgba(163,230,53,0.08)' },
    bone: { base: '#1a0e15', bricks: ['#23131d', '#2b1824', '#1e1019', '#321c2a'], hi: 'rgba(231,229,228,0.09)', mortar: '#0f070c', speck: 'rgba(248,113,113,0.06)' },
    cosmic: { base: '#09071a', bricks: ['#0f0c29', '#141036', '#0c0921', '#1a1542'], hi: 'rgba(192,132,252,0.12)', mortar: '#050310', speck: 'rgba(240,171,252,0.08)' },
  };
  const pal = palettes[tierId] || palettes.stone;

  g.fillStyle = pal.base;
  g.fillRect(0, 0, size, size);

  if (tierId === 'wood') {
    // Vertical timber wainscoting & woodgrain streaks
    const plankW = 32;
    for (let px = 0; px < size; px += plankW) {
      const idx = (px / plankW) | 0;
      g.fillStyle = pal.bricks[idx % pal.bricks.length];
      g.fillRect(px + 1, 0, plankW - 2, size);
      g.fillStyle = pal.hi;
      g.fillRect(px + 1, 0, 2, size);
      g.fillStyle = pal.mortar;
      g.fillRect(px, 0, 1, size);

      // Subtle woodgrain waves
      g.strokeStyle = 'rgba(0,0,0,0.22)';
      g.lineWidth = 1;
      for (let k = 0; k < 3; k += 1) {
        const gx = px + 7 + k * 8;
        g.beginPath();
        g.moveTo(gx, 0);
        g.bezierCurveTo(gx + 3, 40, gx - 3, 88, gx, size);
        g.stroke();
      }
    }
    // Horizontal cross rail at y=0 and y=64
    for (const ry of [0, 64]) {
      g.fillStyle = '#1b1008';
      g.fillRect(0, ry, size, 10);
      g.fillStyle = pal.hi;
      g.fillRect(0, ry + 1, size, 1.5);
    }
    return c;
  }

  if (tierId === 'metal') {
    // 64x64 bolted steel bulkhead hull plates
    const plate = 64;
    for (let py = 0; py < size; py += plate) {
      for (let px = 0; px < size; px += plate) {
        const idx = ((px / plate) + (py / plate) * 2) | 0;
        g.fillStyle = pal.bricks[idx % pal.bricks.length];
        g.fillRect(px + 1, py + 1, plate - 2, plate - 2);
        // Top-left plate highlight & bottom-right shadow
        g.fillStyle = pal.hi;
        g.fillRect(px + 1, py + 1, plate - 2, 2);
        g.fillRect(px + 1, py + 1, 2, plate - 2);
        g.fillStyle = pal.mortar;
        g.fillRect(px, py + plate - 1, plate, 1);
        g.fillRect(px + plate - 1, py, 1, plate);
        // 4 corner rivets
        g.fillStyle = 'rgba(148,163,184,0.26)';
        for (const [rx, ry] of [[6, 6], [plate - 6, 6], [6, plate - 6], [plate - 6, plate - 6]]) {
          g.beginPath();
          g.arc(px + rx, py + ry, 1.6, 0, Math.PI * 2);
          g.fill();
        }
        // Subtle brushed diagonal sheen
        g.strokeStyle = 'rgba(255,255,255,0.03)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(px + 14, py + plate - 10);
        g.lineTo(px + plate - 12, py + 12);
        g.stroke();
      }
    }
    return c;
  }

  // Brick/masonry courses for stone, ice, slime, bone, cosmic
  const rowH = 32;
  const colW = 64;
  for (let row = 0; row < size / rowH; row += 1) {
    const y = row * rowH;
    const offset = row % 2 === 1 ? colW / 2 : 0;
    for (let col = -1; col <= size / colW; col += 1) {
      const x = col * colW + offset;
      const seed = hashInt(row * 31 + col * 17 + tierId.charCodeAt(0));
      g.fillStyle = pal.bricks[seed % pal.bricks.length];
      g.fillRect(x + 1, y + 1, colW - 2, rowH - 2);

      // Top & left chiseled bevel highlight
      g.fillStyle = pal.hi;
      g.fillRect(x + 1, y + 1, colW - 2, 2);
      g.fillRect(x + 1, y + 1, 2, rowH - 2);

      // Bottom & right mortar shadow
      g.fillStyle = pal.mortar;
      g.fillRect(x, y + rowH - 1.5, colW, 1.5);
      g.fillRect(x + colW - 1.5, y, 1.5, rowH);

      // Stone surface texture specks & micro-fractures
      g.fillStyle = pal.speck;
      for (let s = 0; s < 3; s += 1) {
        const sx = x + 6 + (hashInt(seed + s * 7) % (colW - 14));
        const sy = y + 6 + (hashInt(seed + s * 13) % (rowH - 12));
        g.fillRect(sx, sy, 3, 2);
      }

      if (tierId === 'ice') {
        g.strokeStyle = 'rgba(224,242,254,0.12)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x + 10, y + rowH - 6);
        g.lineTo(x + 24, y + 6);
        g.stroke();
      } else if (tierId === 'slime' && seed % 3 === 0) {
        g.fillStyle = 'rgba(132,204,22,0.2)';
        g.fillRect(x + 4, y + 1, 14, 3);
        g.fillRect(x + 8, y + 4, 3, 5);
      } else if (tierId === 'cosmic' && seed % 2 === 0) {
        g.strokeStyle = 'rgba(192,132,252,0.12)';
        g.lineWidth = 1;
        g.strokeRect(x + 8, y + 6, colW - 16, rowH - 12);
      }
    }
  }

  return c;
}

/**
 * Build a 40x128 repeating beveled wall pillar strip for left or right side.
 */
function buildWallTile(tierId, side) {
  const w = WALL_WIDTH;
  const h = 128;
  const c = createOffscreen(w, h);
  if (!c) return null;
  const g = c.getContext('2d');
  if (!g) return null;

  const isLeft = side === 'left';
  const innerX = isLeft ? w - 4 : 0;

  const styles = {
    stone: { base: '#334155', dark: '#1e293b', light: '#64748b', edge: '#cbd5e1' },
    ice: { base: '#1e4e79', dark: '#0f2f4f', light: '#38bdf8', edge: '#e0f2fe' },
    wood: { base: '#5c3419', dark: '#361c0b', light: '#9a5b2d', edge: '#d97706' },
    metal: { base: '#374151', dark: '#1f2937', light: '#6b7280', edge: '#fb923c' },
    slime: { base: '#1e3a2b', dark: '#0f2218', light: '#4ade80', edge: '#a3e635' },
    bone: { base: '#442632', dark: '#28141d', light: '#9d7c86', edge: '#f5f5f4' },
    cosmic: { base: '#2b1957', dark: '#160c33', light: '#a855f7', edge: '#f0abfc' },
  };
  const st = styles[tierId] || styles.stone;

  // Cylindrical depth gradient across wall thickness
  const grad = g.createLinearGradient(0, 0, w, 0);
  if (isLeft) {
    grad.addColorStop(0, st.dark);
    grad.addColorStop(0.55, st.base);
    grad.addColorStop(0.88, st.light);
    grad.addColorStop(1, st.dark);
  } else {
    grad.addColorStop(0, st.dark);
    grad.addColorStop(0.12, st.light);
    grad.addColorStop(0.45, st.base);
    grad.addColorStop(1, st.dark);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  if (tierId === 'wood') {
    // Timber grain + heavy riveted iron straps every 64px
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 1.2;
    for (const gx of [10, 20, 30]) {
      g.beginPath();
      g.moveTo(gx, 0);
      g.lineTo(gx, h);
      g.stroke();
    }
    for (const sy of [26, 90]) {
      g.fillStyle = '#1f2937';
      g.fillRect(0, sy, w, 10);
      g.fillStyle = '#9ca3af';
      g.fillRect(0, sy + 1, w, 2);
      g.fillStyle = '#e5e7eb';
      g.beginPath();
      g.arc(9, sy + 5, 2, 0, Math.PI * 2);
      g.arc(w - 9, sy + 5, 2, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // Chiseled block courses
    const courseH = 32;
    for (let i = 0; i < 4; i += 1) {
      const y = i * courseH;
      g.fillStyle = st.dark;
      g.fillRect(0, y + courseH - 2, w, 2);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(0, y + 1, w, 1.5);
      const jointX = i % 2 === 0 ? w * 0.42 : w * 0.64;
      g.fillStyle = st.dark;
      g.fillRect(jointX, y, 2, courseH);

      if (tierId === 'metal') {
        g.fillStyle = '#cbd5e1';
        g.beginPath();
        g.arc(9, y + courseH / 2, 2, 0, Math.PI * 2);
        g.arc(w - 9, y + courseH / 2, 2, 0, Math.PI * 2);
        g.fill();
      } else if (tierId === 'slime' && i % 2 === 0) {
        // Neon slime vein running down inner wall
        g.fillStyle = '#84cc16';
        const vx = isLeft ? w - 9 : 5;
        g.fillRect(vx, y + 2, 4, 18);
        g.beginPath();
        g.arc(vx + 2, y + 22, 2.5, 0, Math.PI * 2);
        g.fill();
      } else if (tierId === 'bone' && i % 2 === 1) {
        // Carved ivory skull/knuckle stud
        g.fillStyle = '#e7e5e4';
        g.beginPath();
        g.arc(w / 2, y + courseH / 2, 4.5, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // Crisp luminous inner rail + dark shaft outline
  g.fillStyle = st.edge;
  g.fillRect(innerX, 0, 2.5, h);
  g.fillStyle = '#090d16';
  g.fillRect(isLeft ? w - 1.5 : 0, 0, 1.5, h);

  return c;
}

/**
 * Pre-bake the detailed parallax window/alcove sprite (100x116) once per tier.
 */
function buildWindowSprite(tierId) {
  const w = 100;
  const h = 116;
  const c = createOffscreen(w, h);
  if (!c) return null;
  const g = c.getContext('2d');
  if (!g) return null;

  const winW = 72;
  const winH = 98;
  const x = (w - winW) / 2;
  const topY = 8;
  const cx = w / 2;

  if (tierId === 'stone') {
    g.fillStyle = '#090f1a';
    g.beginPath();
    g.arc(cx, topY + 36, winW / 2, Math.PI, 0, false);
    g.lineTo(x + winW, topY + winH);
    g.lineTo(x, topY + winH);
    g.closePath();
    g.fill();

    g.save();
    g.clip();
    const sky = g.createLinearGradient(0, topY, 0, topY + winH);
    sky.addColorStop(0, '#0c1c36');
    sky.addColorStop(1, '#1e3a5f');
    g.fillStyle = sky;
    g.fillRect(x, topY, winW, winH);
    g.fillStyle = '#475569';
    g.beginPath();
    g.moveTo(x, topY + winH);
    g.lineTo(x + 22, topY + 58);
    g.lineTo(x + 42, topY + 74);
    g.lineTo(x + 58, topY + 50);
    g.lineTo(x + winW, topY + winH);
    g.closePath();
    g.fill();
    g.fillStyle = '#cbd5e1';
    g.beginPath();
    g.moveTo(x + 22, topY + 58);
    g.lineTo(x + 15, topY + 67);
    g.lineTo(x + 29, topY + 66);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(15,23,42,0.85)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx, topY);
    g.lineTo(cx, topY + winH);
    g.moveTo(x, topY + 54);
    g.lineTo(x + winW, topY + 54);
    g.stroke();
    g.restore();

    g.strokeStyle = 'rgba(100,116,139,0.48)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, topY + 36, winW / 2, Math.PI, 0, false);
    g.lineTo(x + winW, topY + winH);
    g.lineTo(x, topY + winH);
    g.closePath();
    g.stroke();
  } else if (tierId === 'ice') {
    g.fillStyle = '#041222';
    g.beginPath();
    g.moveTo(cx, topY);
    g.quadraticCurveTo(x + winW, topY + 26, x + winW, topY + winH);
    g.lineTo(x, topY + winH);
    g.quadraticCurveTo(x, topY + 26, cx, topY);
    g.closePath();
    g.fill();

    g.save();
    g.clip();
    const sky = g.createLinearGradient(0, topY, 0, topY + winH);
    sky.addColorStop(0, '#04243e');
    sky.addColorStop(1, '#0d4f78');
    g.fillStyle = sky;
    g.fillRect(x, topY, winW, winH);
    g.fillStyle = 'rgba(52, 211, 153, 0.34)';
    g.beginPath();
    g.moveTo(x, topY + 54);
    g.quadraticCurveTo(cx, topY + 28, x + winW, topY + 46);
    g.lineTo(x + winW, topY + 68);
    g.quadraticCurveTo(cx, topY + 52, x, topY + 72);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(186,230,253,0.38)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx, topY);
    g.lineTo(cx, topY + winH);
    g.stroke();
    g.restore();

    g.strokeStyle = 'rgba(125,211,252,0.42)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(cx, topY);
    g.quadraticCurveTo(x + winW, topY + 26, x + winW, topY + winH);
    g.lineTo(x, topY + winH);
    g.quadraticCurveTo(x, topY + 26, cx, topY);
    g.closePath();
    g.stroke();
  } else if (tierId === 'wood') {
    g.fillStyle = '#140b06';
    g.fillRect(x, topY + 10, winW, winH - 10);
    g.fillStyle = 'rgba(245, 158, 11, 0.26)';
    g.fillRect(x + 5, topY + 15, winW - 10, winH - 20);
    g.strokeStyle = '#3b2112';
    g.lineWidth = 4;
    g.strokeRect(x, topY + 10, winW, winH - 10);
    g.beginPath();
    g.moveTo(cx, topY + 10);
    g.lineTo(cx, topY + winH);
    g.moveTo(x, topY + 54);
    g.lineTo(x + winW, topY + 54);
    g.stroke();
  } else if (tierId === 'metal') {
    const gx = x + 6;
    const gw = winW - 12;
    g.fillStyle = '#0b0f15';
    drawRoundedRect(g, gx, topY + 12, gw, winH - 20, 8);
    g.fill();
    const glow = g.createLinearGradient(0, topY + 18, 0, topY + winH);
    glow.addColorStop(0, 'rgba(234, 88, 12, 0.08)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0.36)');
    g.fillStyle = glow;
    drawRoundedRect(g, gx + 4, topY + 16, gw - 8, winH - 28, 5);
    g.fill();
    g.fillStyle = '#273242';
    for (let ly = topY + 24; ly < topY + winH - 16; ly += 12) {
      g.fillRect(gx + 4, ly, gw - 8, 4);
    }
    g.strokeStyle = '#475569';
    g.lineWidth = 2.5;
    drawRoundedRect(g, gx, topY + 12, gw, winH - 20, 8);
    g.stroke();
  } else if (tierId === 'slime') {
    g.fillStyle = '#04120b';
    g.beginPath();
    g.arc(cx, topY + 40, winW / 2, Math.PI, 0, false);
    g.lineTo(x + winW, topY + winH);
    g.lineTo(x, topY + winH);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(74, 222, 128, 0.32)';
    g.lineWidth = 2;
    g.stroke();

    g.strokeStyle = 'rgba(132, 204, 22, 0.45)';
    g.lineWidth = 2;
    for (const vx of [x + 18, x + 36, x + 54]) {
      const len = 34 + (hashInt(vx) % 34);
      g.beginPath();
      g.moveTo(vx, topY + 12);
      g.quadraticCurveTo(vx + 4, topY + 12 + len / 2, vx - 2, topY + 12 + len);
      g.stroke();
    }
    g.fillStyle = 'rgba(163, 230, 53, 0.48)';
    g.beginPath();
    g.arc(cx - 10, topY + winH - 8, 8, Math.PI, 0, false);
    g.arc(cx + 10, topY + winH - 5, 6, Math.PI, 0, false);
    g.fill();
  } else if (tierId === 'bone') {
    g.fillStyle = '#12070d';
    g.beginPath();
    g.arc(cx, topY + 36, winW / 2, Math.PI, 0, false);
    g.lineTo(x + winW, topY + winH);
    g.lineTo(x, topY + winH);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(214, 211, 209, 0.28)';
    g.lineWidth = 2.5;
    g.stroke();

    g.fillStyle = 'rgba(231, 229, 228, 0.3)';
    g.beginPath();
    g.arc(cx, topY + 52, 13, 0, Math.PI * 2);
    g.fill();
    g.fillRect(cx - 7, topY + 60, 14, 9);
    g.fillStyle = '#12070d';
    g.beginPath();
    g.arc(cx - 4.5, topY + 53, 3, 0, Math.PI * 2);
    g.arc(cx + 4.5, topY + 53, 3, 0, Math.PI * 2);
    g.fill();
  } else if (tierId === 'cosmic') {
    g.fillStyle = '#050312';
    g.beginPath();
    g.arc(cx, topY + 36, winW / 2, Math.PI, 0, false);
    g.lineTo(x + winW, topY + winH);
    g.lineTo(x, topY + winH);
    g.closePath();
    g.fill();

    g.save();
    g.clip();
    const neb = g.createRadialGradient(cx, topY + 46, 4, cx, topY + 46, 48);
    neb.addColorStop(0, 'rgba(232, 121, 249, 0.38)');
    neb.addColorStop(1, 'rgba(30, 27, 75, 0.1)');
    g.fillStyle = neb;
    g.fillRect(x, topY, winW, winH);
    g.fillStyle = 'rgba(103, 232, 249, 0.55)';
    g.beginPath();
    g.arc(cx + 4, topY + 48, 12, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(240, 171, 252, 0.6)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(cx + 4, topY + 48, 23, 5.5, -0.32, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    g.strokeStyle = 'rgba(192, 132, 252, 0.48)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(cx, topY + 36, winW / 2, Math.PI, 0, false);
    g.lineTo(x + winW, topY + winH);
    g.lineTo(x, topY + winH);
    g.closePath();
    g.stroke();
  }

  return c;
}

function buildHaloSprite(colorInner) {
  const size = 96;
  const c = createOffscreen(size, size);
  if (!c) return null;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(size / 2, size / 2, 3, size / 2, size / 2, size / 2);
  grad.addColorStop(0, colorInner);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function buildAoStrip() {
  const c = createOffscreen(PLAY_WIDTH, 1);
  if (!c) return null;
  const g = c.getContext('2d');
  if (!g) return null;
  const aoLeft = g.createLinearGradient(0, 0, 56, 0);
  aoLeft.addColorStop(0, 'rgba(2, 6, 23, 0.54)');
  aoLeft.addColorStop(1, 'rgba(2, 6, 23, 0)');
  g.fillStyle = aoLeft;
  g.fillRect(0, 0, 56, 1);

  const aoRight = g.createLinearGradient(PLAY_WIDTH - 56, 0, PLAY_WIDTH, 0);
  aoRight.addColorStop(0, 'rgba(2, 6, 23, 0)');
  aoRight.addColorStop(1, 'rgba(2, 6, 23, 0.54)');
  g.fillStyle = aoRight;
  g.fillRect(PLAY_WIDTH - 56, 0, 56, 1);
  return c;
}

export function createIcyTowerRenderer({ prefersReducedMotion = false } = {}) {
  const tierCache = new Map();
  const trailHistory = [];
  let trailSampleTimer = 0;
  const amberHalo = buildHaloSprite('rgba(249, 115, 22, 0.28)');
  const crimsonHalo = buildHaloSprite('rgba(225, 29, 72, 0.28)');
  const aoStrip = buildAoStrip();

  function getAtlas(ctx, tierId) {
    let entry = tierCache.get(tierId);
    if (!entry) {
      const bgTile = buildBgTile(tierId);
      const wallLeftTile = buildWallTile(tierId, 'left');
      const wallRightTile = buildWallTile(tierId, 'right');
      const windowSprite = buildWindowSprite(tierId);
      entry = {
        bgTile,
        bgPattern: bgTile && ctx ? ctx.createPattern(bgTile, 'repeat') : null,
        wallLeftTile,
        wallLeftPattern: wallLeftTile && ctx ? ctx.createPattern(wallLeftTile, 'repeat') : null,
        wallRightTile,
        wallRightPattern: wallRightTile && ctx ? ctx.createPattern(wallRightTile, 'repeat') : null,
        windowSprite,
      };
      tierCache.set(tierId, entry);
    }
    return entry;
  }

  function drawTorch(ctx, x, y, nowMs, colorCore = '#fde047', haloCanvas = amberHalo) {
    const flicker = prefersReducedMotion ? 1 : 0.88 + 0.14 * Math.sin(nowMs * 0.014 + x * 0.1);
    if (haloCanvas) {
      const r = 46 * flicker;
      ctx.drawImage(haloCanvas, x - r, y - 6 - r, r * 2, r * 2);
    }

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - 3, y, 6, 12);
    ctx.fillStyle = '#475569';
    ctx.fillRect(x - 5, y - 2, 10, 4);

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(x - 5, y - 2);
    ctx.quadraticCurveTo(x - 6, y - 12, x + (flicker - 0.95) * 8, y - 18 * flicker);
    ctx.quadraticCurveTo(x + 6, y - 12, x + 5, y - 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = colorCore;
    ctx.beginPath();
    ctx.arc(x, y - 6, 3.2 * flicker, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawParallaxWindowAndProps(ctx, atlas, theme, cx, topY, rowIdx, nowMs) {
    if (atlas.windowSprite) {
      ctx.drawImage(atlas.windowSprite, cx - 50, topY - 8);
    }

    const sideX = rowIdx % 2 === 0 ? cx - 62 : cx + 62;
    if (theme.id === 'stone') {
      drawTorch(ctx, sideX, topY + 56, nowMs, '#fde047', amberHalo);
    } else if (theme.id === 'ice') {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.36)';
      ctx.beginPath();
      ctx.moveTo(sideX - 8, topY + 12);
      ctx.lineTo(sideX + 8, topY + 12);
      ctx.lineTo(sideX, topY + 44);
      ctx.closePath();
      ctx.fill();
    } else if (theme.id === 'wood') {
      const sway = prefersReducedMotion ? 0 : Math.sin(nowMs * 0.002 + rowIdx) * 3;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sideX, topY);
      ctx.lineTo(sideX + sway, topY + 26);
      ctx.stroke();
      drawTorch(ctx, sideX + sway, topY + 34, nowMs, '#fef08a', amberHalo);
    } else if (theme.id === 'metal') {
      const gearY = topY + 52;
      const rot = prefersReducedMotion ? 0 : nowMs * 0.0008 * (rowIdx % 2 === 0 ? 1 : -1);
      ctx.save();
      ctx.translate(sideX, gearY);
      ctx.rotate(rot);
      ctx.fillStyle = 'rgba(71, 85, 105, 0.45)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.5;
      for (let t = 0; t < 8; t += 1) {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3.5, -20, 7, 6);
      }
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#131820';
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (theme.id === 'bone') {
      drawTorch(ctx, sideX, topY + 56, nowMs, '#fda4af', crimsonHalo);
    }
  }

  function drawTowerBackdrop(ctx, game, theme, ambientMotes, cosmicStars, nowMs) {
    const atlas = getAtlas(ctx, theme.id);
    const tileParallaxY = game.cameraY * 0.45;

    if (atlas.bgPattern) {
      ctx.save();
      const patternOffset = ((tileParallaxY % 128) + 128) % 128;
      ctx.translate(PLAY_LEFT, patternOffset);
      ctx.fillStyle = atlas.bgPattern;
      ctx.fillRect(0, -128, PLAY_WIDTH, TOWER_HEIGHT + 256);
      ctx.restore();
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, TOWER_HEIGHT);
      grad.addColorStop(0, theme.skyTop);
      grad.addColorStop(1, theme.skyBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(PLAY_LEFT, 0, PLAY_WIDTH, TOWER_HEIGHT);
    }

    if (theme.id === 'cosmic') {
      ctx.save();
      for (const s of cosmicStars) {
        const sy = (((s.y + game.cameraY * 0.22) % TOWER_HEIGHT) + TOWER_HEIGHT) % TOWER_HEIGHT;
        const twinkle = prefersReducedMotion ? 0.65 : 0.35 + 0.55 * Math.sin(nowMs * 0.003 + s.phase);
        ctx.fillStyle = `rgba(243, 232, 255, ${twinkle.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const rowSpacing = 210;
    const startWorldRow = Math.floor((tileParallaxY - 140) / rowSpacing);
    const endWorldRow = Math.ceil((tileParallaxY + TOWER_HEIGHT + 140) / rowSpacing);
    const colXs = [
      PLAY_LEFT + PLAY_WIDTH * 0.2,
      PLAY_LEFT + PLAY_WIDTH * 0.5,
      PLAY_LEFT + PLAY_WIDTH * 0.8,
    ];

    for (let row = startWorldRow; row <= endWorldRow; row += 1) {
      const screenTopY = TOWER_HEIGHT - (row * rowSpacing - tileParallaxY) - 110;
      if (screenTopY > TOWER_HEIGHT + 130 || screenTopY < -160) continue;
      for (let c = 0; c < colXs.length; c += 1) {
        if ((row + c) % 2 === 0 || c === 1) {
          drawParallaxWindowAndProps(ctx, atlas, theme, colXs[c], screenTopY, row + c, nowMs);
        }
      }
    }

    if (aoStrip) {
      ctx.drawImage(aoStrip, PLAY_LEFT, 0, PLAY_WIDTH, TOWER_HEIGHT);
    }

    const moteColors = {
      stone: 'rgba(226, 244, 255, 0.34)',
      ice: 'rgba(186, 230, 253, 0.48)',
      wood: 'rgba(253, 224, 71, 0.28)',
      metal: 'rgba(251, 146, 60, 0.36)',
      slime: 'rgba(163, 230, 53, 0.42)',
      bone: 'rgba(254, 202, 202, 0.3)',
      cosmic: 'rgba(240, 171, 252, 0.5)',
    };
    ctx.fillStyle = moteColors[theme.id] || moteColors.stone;
    for (const m of ambientMotes) {
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTowerWalls(ctx, game, theme) {
    const atlas = getAtlas(ctx, theme.id);
    const offsetY = ((game.cameraY % 128) + 128) % 128;

    if (atlas.wallLeftPattern) {
      ctx.save();
      ctx.translate(0, offsetY);
      ctx.fillStyle = atlas.wallLeftPattern;
      ctx.fillRect(0, -128, WALL_WIDTH, TOWER_HEIGHT + 256);
      ctx.restore();
    } else {
      ctx.fillStyle = theme.wallBase;
      ctx.fillRect(0, 0, WALL_WIDTH, TOWER_HEIGHT);
    }

    if (atlas.wallRightPattern) {
      ctx.save();
      ctx.translate(PLAY_RIGHT, offsetY);
      ctx.fillStyle = atlas.wallRightPattern;
      ctx.fillRect(0, -128, WALL_WIDTH, TOWER_HEIGHT + 256);
      ctx.restore();
    } else {
      ctx.fillStyle = theme.wallBase;
      ctx.fillRect(PLAY_RIGHT, 0, WALL_WIDTH, TOWER_HEIGHT);
    }
  }

  function drawTierSlabCraft(ctx, tier, px, py, pw, ph, floorSeed, nowMs) {
    // Grounded soft drop shadow beneath every floor slab
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    drawRoundedRect(ctx, px + 2, py + 4, pw, ph, 5);
    ctx.fill();

    if (tier === 'ice') {
      const grad = ctx.createLinearGradient(px, py, px, py + ph);
      grad.addColorStop(0, '#7dd3fc');
      grad.addColorStop(0.35, '#0284c7');
      grad.addColorStop(1, '#0c4a6e');
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, px, py, pw, ph, 5);
      ctx.fill();

      // Glossy top frost lip
      ctx.fillStyle = '#f0f9ff';
      drawRoundedRect(ctx, px + 1.5, py + 1.5, pw - 3, 5, 3);
      ctx.fill();

      // Internal crystal facet streaks
      ctx.fillStyle = 'rgba(224, 242, 254, 0.32)';
      for (let fx = px + 18; fx < px + pw - 22; fx += 44) {
        ctx.beginPath();
        ctx.moveTo(fx, py + ph - 2);
        ctx.lineTo(fx + 10, py + 5);
        ctx.lineTo(fx + 17, py + 5);
        ctx.lineTo(fx + 7, py + ph - 2);
        ctx.closePath();
        ctx.fill();
      }

      // Deterministic dark-outlined hanging icicles
      const step = Math.max(24, Math.floor(pw / 6));
      for (let ix = px + 16; ix < px + pw - 14; ix += step) {
        const drop = 6 + (hashInt(floorSeed + Math.round(ix)) % 7);
        ctx.fillStyle = '#7dd3fc';
        ctx.strokeStyle = '#082f49';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ix - 4.5, py + ph - 1);
        ctx.lineTo(ix + 4.5, py + ph - 1);
        ctx.lineTo(ix, py + ph + drop);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, px, py, pw, ph, 5);
      ctx.stroke();
      return;
    }

    if (tier === 'wood') {
      // Rich jointed oak plank with shaded bevel + iron brackets
      const grad = ctx.createLinearGradient(px, py, px, py + ph);
      grad.addColorStop(0, '#b45309');
      grad.addColorStop(0.55, '#92400e');
      grad.addColorStop(1, '#5c2808');
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, px, py, pw, ph, 4);
      ctx.fill();

      // Top sunlit highlight edge
      ctx.fillStyle = '#fbbf24';
      ctx.globalAlpha = 0.45;
      ctx.fillRect(px + 3, py + 1.5, pw - 6, 2.5);
      ctx.globalAlpha = 1;

      // Center plank split & woodgrain arcs
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + 12, py + ph * 0.55);
      ctx.lineTo(px + pw - 12, py + ph * 0.55);
      ctx.stroke();

      // Riveted iron end brackets
      for (const bx of [px + 1, px + pw - 13]) {
        ctx.fillStyle = '#334155';
        drawRoundedRect(ctx, bx, py + 1, 12, ph - 2, 2);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(bx + 6, py + 5.5, 1.7, 0, Math.PI * 2);
        ctx.arc(bx + 6, py + ph - 5.5, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = '#1c0a00';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, px, py, pw, ph, 4);
      ctx.stroke();
      return;
    }

    if (tier === 'metal') {
      // Brushed steel I-beam girder with top/bottom flanges + rivets + hazard endplates
      ctx.fillStyle = '#334155';
      drawRoundedRect(ctx, px, py, pw, ph, 3);
      ctx.fill();

      // Top steel flange highlight
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(px + 1, py + 1, pw - 2, 4.5);
      // Recessed girder web channel
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 10, py + 6, pw - 20, ph - 10);
      // Bottom flange
      ctx.fillStyle = '#475569';
      ctx.fillRect(px + 1, py + ph - 4, pw - 2, 3);

      // Subtle caution stripe endcaps
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px + 2, py + 5.5, 6, ph - 9);
      ctx.fillRect(px + pw - 8, py + 5.5, 6, ph - 9);

      // Raised steel rivets
      ctx.fillStyle = '#94a3b8';
      for (let rx = px + 18; rx <= px + pw - 18; rx += 26) {
        ctx.beginPath();
        ctx.arc(rx, py + ph / 2 + 0.5, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, px, py, pw, ph, 3);
      ctx.stroke();
      return;
    }

    if (tier === 'slime') {
      // Mossy cavern stone base
      ctx.fillStyle = '#14532d';
      drawRoundedRect(ctx, px, py + 3, pw, ph - 3, 5);
      ctx.fill();

      // Thick glossy neon-lime ooze cap
      const ooze = ctx.createLinearGradient(px, py, px, py + 10);
      ooze.addColorStop(0, '#bef264');
      ooze.addColorStop(1, '#65a30d');
      ctx.fillStyle = ooze;
      drawRoundedRect(ctx, px, py, pw, 9, 4);
      ctx.fill();

      // Specular slime bubbles
      ctx.fillStyle = '#ecfccb';
      for (let bx = px + 14; bx < px + pw - 14; bx += 34) {
        ctx.beginPath();
        ctx.arc(bx, py + 3.5, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Deterministic swaying ooze drips beneath slab
      const sway = prefersReducedMotion ? 0 : Math.sin(nowMs * 0.004 + floorSeed) * 1.4;
      const step = Math.max(28, Math.floor(pw / 5));
      for (let dx = px + 18; dx < px + pw - 18; dx += step) {
        const dripH = 5 + (hashInt(floorSeed + Math.round(dx)) % 6);
        ctx.fillStyle = '#84cc16';
        ctx.strokeStyle = '#14532d';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(dx - 3, py + ph - 1);
        ctx.quadraticCurveTo(dx + sway, py + ph + dripH, dx + 3, py + ph - 1);
        ctx.fill();
        ctx.stroke();
      }

      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, px, py, pw, ph, 5);
      ctx.stroke();
      return;
    }

    if (tier === 'bone') {
      // Sculpted ivory bone shaft with dark rib notches & rounded knuckle-joint endcaps
      const grad = ctx.createLinearGradient(px, py, px, py + ph);
      grad.addColorStop(0, '#fafaf9');
      grad.addColorStop(0.5, '#e7e5e4');
      grad.addColorStop(1, '#a8a29e');
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, px + 5, py + 2, pw - 10, ph - 4, 4);
      ctx.fill();

      // Anatomical rib notches & leather binding strap
      ctx.strokeStyle = '#78716c';
      ctx.lineWidth = 1.4;
      for (let nx = px + 26; nx < px + pw - 22; nx += 34) {
        ctx.beginPath();
        ctx.moveTo(nx, py + 4);
        ctx.lineTo(nx, py + ph - 4);
        ctx.stroke();
      }
      // Leather strap wraps
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(px + 18, py + 2, 7, ph - 4);
      ctx.fillRect(px + pw - 25, py + 2, 7, ph - 4);

      // Knuckle-joint endcaps
      for (const kx of [px + 6, px + pw - 6]) {
        ctx.fillStyle = '#e7e5e4';
        ctx.strokeStyle = '#292524';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(kx, py + 5, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(kx, py + ph - 5, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 1.4;
      drawRoundedRect(ctx, px + 5, py + 2, pw - 10, ph - 4, 4);
      ctx.stroke();
      return;
    }

    if (tier === 'cosmic') {
      const shift = prefersReducedMotion ? 0.5 : (Math.sin(nowMs * 0.0028 + floorSeed) + 1) * 0.5;
      const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
      grad.addColorStop(0, '#3b0764');
      grad.addColorStop(0.25 + shift * 0.5, '#7e22ce');
      grad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, px, py, pw, ph, 6);
      ctx.fill();

      // Animated prismatic aurora top rim
      const rim = ctx.createLinearGradient(px, py, px + pw, py);
      rim.addColorStop(0, '#67e8f9');
      rim.addColorStop(0.5, '#f0abfc');
      rim.addColorStop(1, '#a855f7');
      ctx.fillStyle = rim;
      drawRoundedRect(ctx, px + 2, py + 1.5, pw - 4, 4.5, 3);
      ctx.fill();

      // Carved glowing constellation lines inside crystal
      ctx.strokeStyle = 'rgba(240, 171, 252, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + 18, py + ph - 5);
      ctx.lineTo(px + 34, py + 8);
      ctx.lineTo(px + 52, py + ph - 5);
      ctx.moveTo(px + pw - 52, py + ph - 5);
      ctx.lineTo(px + pw - 34, py + 8);
      ctx.lineTo(px + pw - 18, py + ph - 5);
      ctx.stroke();

      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 1.4;
      drawRoundedRect(ctx, px, py, pw, ph, 6);
      ctx.stroke();
      return;
    }

    // Classic Stone tier: sculpted chiseled grey masonry + overhanging billowy snowdrift cap
    const grad = ctx.createLinearGradient(px, py, px, py + ph);
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.45, '#475569');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    drawRoundedRect(ctx, px, py, pw, ph, 4);
    ctx.fill();

    // Deterministic stone block mortar seams
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.3;
    for (let mx = px + 34; mx < px + pw - 22; mx += 42) {
      ctx.beginPath();
      ctx.moveTo(mx, py + 6);
      ctx.lineTo(mx, py + ph - 1);
      ctx.stroke();
    }

    // Billowy overhanging snowdrift cap (classic Icy Tower signature!)
    ctx.fillStyle = '#bae6fd';
    drawRoundedRect(ctx, px + 1, py + 3, pw - 2, 5.5, 3);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    drawRoundedRect(ctx, px + 1, py + 1, pw - 2, 4.5, 3);
    ctx.fill();
    // Soft snow scallops overhanging bottom of cap
    for (let sx = px + 14; sx < px + pw - 14; sx += 26) {
      const r = 3.2 + (hashInt(floorSeed + Math.round(sx)) % 2);
      ctx.beginPath();
      ctx.arc(sx, py + 6.5, r, 0, Math.PI);
      ctx.fill();
    }

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, px, py, pw, ph, 4);
    ctx.stroke();
  }

  function drawPlatform(ctx, game, plat, nowMs) {
    if (plat.crumbleState === 'broken') return;
    const sy = TOWER_HEIGHT - (plat.y - game.cameraY);
    if (sy < -52 || sy > TOWER_HEIGHT + 52) return;

    const shakeX =
      plat.crumbleState === 'shaking' && !prefersReducedMotion
        ? Math.sin(nowMs * 0.08) * 3.2
        : 0;
    const px = plat.x + shakeX;
    const py = sy;
    const pw = plat.width;
    const ph = PLATFORM_HEIGHT;

    if (plat.kind === 'gate') {
      const isLocked = plat.floor === game.gateFloor && game.gateLocksRemaining > 0;
      const isClearedGate = plat.gateUnlocked || plat.floor < game.gateFloor;

      // Fortified balcony masonry
      ctx.fillStyle = isClearedGate ? '#14532d' : '#78350f';
      ctx.fillRect(px, py, pw, ph + 6);
      ctx.fillStyle = isClearedGate ? '#4ade80' : '#fbbf24';
      ctx.fillRect(px, py, pw, 4.5);
      // Crenellated gold/emerald trim blocks along bottom
      ctx.fillStyle = isClearedGate ? '#166534' : '#92400e';
      for (let bx = px + 12; bx < px + pw - 24; bx += 44) {
        ctx.fillRect(bx, py + 6, 22, ph - 2);
      }
      ctx.strokeStyle = isClearedGate ? '#86efac' : '#fde68a';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph + 5);

      ctx.fillStyle = '#fefce8';
      ctx.font = '800 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        isClearedGate ? `LEVEL ${plat.level} CLEARED` : `LEVEL ${plat.level} GATE · FLOOR ${plat.floor}`,
        px + pw / 2,
        py + ph / 2 + 2.5
      );

      if (isLocked) {
        const pulse = prefersReducedMotion ? 0.55 : 0.45 + 0.25 * Math.sin(nowMs * 0.006);
        const beamTop = py - 54;
        const beamGrad = ctx.createLinearGradient(0, beamTop, 0, py);
        beamGrad.addColorStop(0, 'rgba(245, 158, 11, 0)');
        beamGrad.addColorStop(0.55, `rgba(245, 158, 11, ${(pulse * 0.34).toFixed(2)})`);
        beamGrad.addColorStop(1, `rgba(251, 191, 36, ${(pulse * 0.58).toFixed(2)})`);
        ctx.fillStyle = beamGrad;
        ctx.fillRect(px, beamTop, pw, 54);

        // Energy portcullis vertical bars across the full shaft
        ctx.strokeStyle = `rgba(253, 224, 71, ${(0.24 + pulse * 0.25).toFixed(2)})`;
        ctx.lineWidth = 2;
        for (let barX = px + 36; barX < px + pw - 24; barX += 48) {
          ctx.beginPath();
          ctx.moveTo(barX, py - 46);
          ctx.lineTo(barX, py);
          ctx.stroke();
        }

        ctx.strokeStyle = `rgba(253, 224, 71, ${(0.65 + pulse * 0.35).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.moveTo(px + 8, py - 24);
        ctx.lineTo(px + pw - 8, py - 24);
        ctx.stroke();
        ctx.setLineDash([]);

        const total = Math.max(1, game.gateLocksTotal);
        const broken = total - game.gateLocksRemaining;
        const spacing = 30;
        const startX = px + pw / 2 - ((total - 1) * spacing) / 2;
        for (let i = 0; i < total; i += 1) {
          drawLockGlyph(ctx, startX + i * spacing, py - 25, i >= broken);
        }
      }
      return;
    }

    if (plat.kind === 'ground') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px, py, pw, ph + 10);
      ctx.fillStyle = '#334155';
      for (let bx = px; bx < px + pw; bx += 48) {
        ctx.fillRect(bx + 2, py + 5, 44, ph);
      }
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px, py, pw, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '800 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FLOOR 0 · TOWER BASE', px + pw / 2, py + ph / 2 + 4);
      return;
    }

    ctx.save();
    const tier = plat.tier || getThemeForLevel(plat.level || 1).id;
    const effectiveTier =
      plat.kind === 'ice' && tier !== 'ice'
        ? 'ice'
        : plat.kind === 'slime' && tier !== 'slime'
          ? 'slime'
          : tier;

    drawTierSlabCraft(ctx, effectiveTier, px, py, pw, ph, plat.floor * 17, nowMs);

    // Moving lift mechanical cue: motorized end rollers + glowing track chevron badge
    if (plat.kind === 'moving') {
      ctx.fillStyle = '#a78bfa';
      drawRoundedRect(ctx, px + 2, py + 3, 6, ph - 6, 2);
      ctx.fill();
      drawRoundedRect(ctx, px + pw - 8, py + 3, 6, ph - 6, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      drawRoundedRect(ctx, px + pw / 2 - 21, py + 2.5, 42, ph - 5, 4);
      ctx.fill();
      ctx.fillStyle = '#ede9fe';
      ctx.font = '800 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('◂  ▸', px + pw / 2, py + ph / 2 + 0.5);
    }

    // Crumble fracture lines + red shake aura
    if (plat.kind === 'crumble') {
      if (plat.crumbleState === 'shaking') {
        ctx.fillStyle = 'rgba(220, 38, 38, 0.45)';
        drawRoundedRect(ctx, px, py, pw, ph, 4);
        ctx.fill();
      }
      ctx.strokeStyle = plat.crumbleState === 'shaking' ? '#fef2f2' : '#090d16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px + pw * 0.28, py + 2);
      ctx.lineTo(px + pw * 0.34, py + 9);
      ctx.lineTo(px + pw * 0.26, py + ph - 1);
      ctx.moveTo(px + pw * 0.72, py + 2);
      ctx.lineTo(px + pw * 0.66, py + 10);
      ctx.lineTo(px + pw * 0.74, py + ph - 1);
      ctx.stroke();
    }

    // Embossed milestone floor plaque every 5 floors
    if (plat.floor > 0 && plat.floor % 5 === 0) {
      const badgeX = plat.kind === 'moving' ? px + pw - 38 : px + pw / 2 - 16;
      ctx.fillStyle = '#0f172a';
      drawRoundedRect(ctx, badgeX, py + 2, 32, 14, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.font = '800 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(plat.floor), badgeX + 16, py + 9.5);
    }

    ctx.restore();
  }

  /**
   * Project a crisp soft shadow onto the nearest platform directly beneath the climber.
   */
  function drawClimberContactShadow(ctx, game) {
    const p = game.player;
    let nearestPlat = null;
    for (const plat of game.platforms) {
      if (plat.crumbleState === 'broken') continue;
      if (p.x + 8 >= plat.x && p.x - 8 <= plat.x + plat.width && plat.y <= p.y + 4) {
        if (!nearestPlat || plat.y > nearestPlat.y) {
          nearestPlat = plat;
        }
      }
    }
    if (!nearestPlat) return;

    const dist = Math.max(0, p.y - nearestPlat.y);
    if (dist > 190) return;

    const t = 1 - dist / 190;
    const sy = TOWER_HEIGHT - (nearestPlat.y - game.cameraY) + 1.5;
    if (sy < -10 || sy > TOWER_HEIGHT + 10) return;

    const rx = Math.max(6, (PLAYER_WIDTH * 0.55) * (0.45 + 0.55 * t));
    ctx.save();
    ctx.fillStyle = `rgba(2, 6, 23, ${(0.45 * t).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, sy, rx, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawClimberPose(ctx, p, elapsedSec, comboCount, alpha = 1, isGhost = false) {
    const sx = p.x;
    const sy = p.screenY;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy - PLAYER_HEIGHT / 2);

    // Multi-segment dynamic scarf fluttering behind climber
    if (!isGhost) {
      const dir = -Math.sign(p.vx || p.facing);
      const speedRatio = Math.min(1, Math.abs(p.vx) / MAX_RUN_SPEED);
      const wave = Math.sin(elapsedSec * (12 + speedRatio * 10)) * 3;
      const scarfLen = 12 + speedRatio * 20;
      const liftY = Math.min(12, Math.max(-10, -p.vy * 0.018));

      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.quadraticCurveTo(dir * scarfLen * 0.55, -5 + wave * 0.5 + liftY * 0.4, dir * scarfLen, 1 + wave + liftY);
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.quadraticCurveTo(dir * scarfLen * 0.55, -5 + wave * 0.5 + liftY * 0.4, dir * scarfLen, 1 + wave + liftY);
      ctx.stroke();
    }

    // Pose transforms: lean while sprinting, breathe while idle, spin in super-jump
    const runLean = p.onGround ? (p.vx / MAX_RUN_SPEED) * 0.14 : 0;
    const breatheY = p.onGround && Math.abs(p.vx) < 20 ? Math.sin(elapsedSec * 4.5) * 0.8 : 0;
    ctx.translate(0, breatheY);
    if (p.isSpinning && !prefersReducedMotion) {
      ctx.rotate(p.spinAngle);
    } else {
      ctx.rotate(runLean);
    }
    ctx.scale(p.squashX, p.squashY);

    if (!isGhost && (p.isSpinning || comboCount >= 2)) {
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fillStyle = comboCount >= 4 ? 'rgba(250, 204, 21, 0.24)' : 'rgba(56, 189, 248, 0.22)';
      ctx.fill();
    }

    // Back arm (raised on jump/fall)
    const isFalling = !p.onGround && p.vy < -20;
    const armY = isFalling ? -4 : !p.onGround ? -6 : 1;
    ctx.fillStyle = isGhost ? '#38bdf8' : '#0d9488';
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.4;
    drawRoundedRect(ctx, p.facing * -12, armY, 5, 10, 2.5);
    ctx.fill();
    if (!isGhost) ctx.stroke();

    // Shaded parka torso
    const coatGrad = ctx.createLinearGradient(-10, -4, 10, 14);
    coatGrad.addColorStop(0, isGhost ? '#7dd3fc' : '#14b8a6');
    coatGrad.addColorStop(1, isGhost ? '#0284c7' : '#0f766e');
    ctx.fillStyle = coatGrad;
    drawRoundedRect(ctx, -10.5, -4, 21, 17, 6);
    ctx.fill();
    if (!isGhost) {
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Parka rim highlight & zipper seam
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.facing * 2, -2);
      ctx.lineTo(p.facing * 2, 12);
      ctx.stroke();
    }

    // Scarf collar
    ctx.fillStyle = isGhost ? '#fde047' : '#f59e0b';
    drawRoundedRect(ctx, -9.5, -5.5, 19, 4.8, 2.2);
    ctx.fill();

    // Head with warm cheek shading
    ctx.fillStyle = isGhost ? '#bae6fd' : '#fde68a';
    ctx.beginPath();
    ctx.arc(0, -10.5, 8.8, 0, Math.PI * 2);
    ctx.fill();
    if (!isGhost) {
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Knit alpine beanie + white rim + bobbing pom-pom
    ctx.fillStyle = isGhost ? '#38bdf8' : '#dc2626';
    ctx.beginPath();
    ctx.arc(0, -12.5, 8.8, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();
    if (!isGhost) {
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = '#f8fafc';
    drawRoundedRect(ctx, -9, -13.8, 18, 3.2, 1.5);
    ctx.fill();
    const pomLag = -Math.sign(p.vx || p.facing) * Math.min(2.5, Math.abs(p.vx) * 0.005);
    ctx.beginPath();
    ctx.arc(pomLag, -22, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // Expressive eyes
    if (!isGhost) {
      const eyeShift = p.facing * 2.4;
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(-2.4 + eyeShift, -9.8, 1.5, 0, Math.PI * 2);
      ctx.arc(2.4 + eyeShift, -9.8, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2.7 + eyeShift, -10.5, 0.9, 0.9);
      ctx.fillRect(2.1 + eyeShift, -10.5, 0.9, 0.9);
    }

    // Animated boots
    ctx.fillStyle = isGhost ? '#0284c7' : '#1e293b';
    const stepOffset = p.onGround && Math.abs(p.vx) > 25 ? Math.sin(elapsedSec * 22) * 3 : 0;
    const tuckY = !p.onGround && p.vy > 80 ? -2 : 0;
    drawRoundedRect(ctx, -8.5, 12 + tuckY + stepOffset * 0.45, 7, 5.2, 2);
    ctx.fill();
    drawRoundedRect(ctx, 1.5, 12 + tuckY - stepOffset * 0.45, 7, 5.2, 2);
    ctx.fill();

    ctx.restore();
  }

  function updateTrail(game, dt) {
    const p = game.player;
    trailSampleTimer += dt;
    if ((p.isSpinning || game.comboCount >= 2) && game.status === 'playing') {
      if (trailSampleTimer >= 0.032) {
        trailSampleTimer = 0;
        trailHistory.unshift({
          x: p.x,
          y: p.y,
          vx: p.vx,
          vy: p.vy,
          facing: p.facing,
          onGround: p.onGround,
          spinAngle: p.spinAngle,
          isSpinning: p.isSpinning,
          squashX: p.squashX,
          squashY: p.squashY,
        });
        if (trailHistory.length > 5) trailHistory.pop();
      }
    } else if (trailHistory.length > 0 && trailSampleTimer >= 0.04) {
      trailSampleTimer = 0;
      trailHistory.pop();
    }
  }

  return {
    resetTrail() {
      trailHistory.length = 0;
      trailSampleTimer = 0;
    },

    updateEffects(game, dt) {
      if (!prefersReducedMotion) {
        updateTrail(game, dt);
      }
    },

    drawScene(ctx, game, { ambientMotes, cosmicStars, particles, popups, scrollFreezeSec, screenShakeSec, bannerFlash }, nowMs) {
      if (!ctx) return;

      const theme = getThemeForLevel(game.level);
      ctx.save();

      if (screenShakeSec > 0 && !prefersReducedMotion) {
        const mag = Math.min(5, screenShakeSec * 18);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      drawTowerBackdrop(ctx, game, theme, ambientMotes, cosmicStars, nowMs);
      drawTowerWalls(ctx, game, theme);

      for (const plat of game.platforms) {
        drawPlatform(ctx, game, plat, nowMs);
      }

      // Projected ground shadow beneath climber
      drawClimberContactShadow(ctx, game);

      // Combo / super-jump afterimage ghosts
      if (!prefersReducedMotion) {
        for (let i = trailHistory.length - 1; i >= 0; i -= 1) {
          const snap = trailHistory[i];
          const ghostAlpha = 0.08 + ((trailHistory.length - i) / trailHistory.length) * 0.16;
          drawClimberPose(
            ctx,
            { ...snap, screenY: TOWER_HEIGHT - (snap.y - game.cameraY) },
            game.elapsedSec,
            game.comboCount,
            ghostAlpha,
            true
          );
        }
      }

      // Particles
      for (const pt of particles) {
        const sy = TOWER_HEIGHT - (pt.y - game.cameraY);
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(pt.x, sy, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Active climber
      const p = game.player;
      drawClimberPose(
        ctx,
        { ...p, screenY: TOWER_HEIGHT - (p.y - game.cameraY) },
        game.elapsedSec,
        game.comboCount,
        1,
        false
      );

      // Floating callout popups
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const pop of popups) {
        const sy = TOWER_HEIGHT - (pop.y - game.cameraY);
        const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '800 15px system-ui, -apple-system, sans-serif';
        ctx.strokeStyle = 'rgba(9, 13, 22, 0.9)';
        ctx.lineWidth = 4;
        ctx.strokeText(pop.text, pop.x, sy);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, sy);
        ctx.restore();
      }

      // Unobtrusive on-canvas classic combo gauge
      if (game.comboCount >= 2) {
        ctx.save();
        drawRoundedRect(ctx, PLAY_LEFT + 12, 12, 156, 36, 6);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#fde047';
        ctx.font = '800 12px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${getComboRankLabel(game.comboCount)} ×${game.comboCount}`, PLAY_LEFT + 22, 24);

        const pct = Math.max(0, Math.min(1, game.comboTimer / COMBO_TIMEOUT_S));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fillRect(PLAY_LEFT + 22, 36, 136, 4.5);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(PLAY_LEFT + 22, 36, 136 * pct, 4.5);
        ctx.restore();
      }

      if (scrollFreezeSec > 0 && game.status === 'playing' && game.scrollStarted) {
        ctx.save();
        drawRoundedRect(ctx, PLAY_RIGHT - 138, 12, 126, 26, 5);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('READY TO CLIMB', PLAY_RIGHT - 75, 25);
        ctx.restore();
      }

      if (bannerFlash && bannerFlash.timer > 0) {
        const alpha = Math.min(1, bannerFlash.timer * 2.2);
        ctx.save();
        ctx.globalAlpha = alpha;
        const bw = Math.min(460, PLAY_WIDTH - 80);
        const bx = TOWER_WIDTH / 2 - bw / 2;
        drawRoundedRect(ctx, bx, 64, bw, 58, 8);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fill();
        ctx.strokeStyle = bannerFlash.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = bannerFlash.color;
        ctx.font = '800 16px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(bannerFlash.title, TOWER_WIDTH / 2, 85);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        ctx.fillText(bannerFlash.subtitle, TOWER_WIDTH / 2, 106);
        ctx.restore();
      }

      if (game.status === 'gameover') {
        ctx.fillStyle = 'rgba(9, 13, 22, 0.56)';
        ctx.fillRect(0, 0, TOWER_WIDTH, TOWER_HEIGHT);
      }

      ctx.restore();
    },

    destroy() {
      tierCache.clear();
      trailHistory.length = 0;
    },
  };
}
