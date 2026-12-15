/**
 * Tetris — Question-Gated Block Puzzle Plug-In for the Science Arcade
 *
 * Rules:
 *  - Classic 10x20 Tetris with 7-bag pieces, SRS wall-kick rotation, Hold piece,
 *    ghost landing guide, and Relaxed / Standard / Fast speed presets.
 *  - Row Clear Gate:
 *      • Clearing K rows at once (1..4) pauses the board and asks K spaced-practice
 *        questions (1 per completed row).
 *      • Each correct answer clears its corresponding row for Tetris line points.
 *      • Each wrong answer bricks that row into permanent solid stone blocks.
 *  - Row Drought Surprise Check:
 *      • Going too long without clearing any rows randomly triggers a surprise
 *        spaced-practice question while a piece is falling.
 *      • Correct answer -> resume with your falling piece untouched.
 *      • Wrong answer -> the falling block is reset to unrotated (rotation 0) and
 *        automatically dropped straight into the middle of the board.
 */

import { escapeHtml } from '../../elements-and-compounds/assets/modal.js';
import {
  BOARD_COLS,
  BOARD_ROWS,
  PIECE_SHAPES,
  SPEED_PRESETS,
  SPEED_PRESET_ORDER,
  createTetrisGame,
  computeDropIntervalMs,
  getNextQueue,
  getPieceCells,
  getGhostPiece,
  movePiece,
  rotatePiece,
  holdActivePiece,
  hardDropPiece,
  stepGravity,
  resolvePendingRows,
  shatterBottomBrickedRow,
  advanceDroughtClock,
  resolveDroughtQuestion,
  getDroughtStatus,
} from './tetris-engine.js';

const CELL_PX = 34;
const BOARD_W = BOARD_COLS * CELL_PX;
const BOARD_H = BOARD_ROWS * CELL_PX;

const PIECE_PALETTE = {
  I: { fill: '#0891b2', light: '#67e8f9', dark: '#155e75', border: '#0e7490' },
  O: { fill: '#d97706', light: '#fcd34d', dark: '#92400e', border: '#b45309' },
  T: { fill: '#7c3aed', light: '#c4b5fd', dark: '#4c1d95', border: '#6d28d9' },
  S: { fill: '#059669', light: '#6ee7b7', dark: '#065f46', border: '#047857' },
  Z: { fill: '#dc2626', light: '#fca5a5', dark: '#7f1d1d', border: '#b91c1c' },
  J: { fill: '#2563eb', light: '#93c5fd', dark: '#1e3a8a', border: '#1d4ed8' },
  L: { fill: '#ea580c', light: '#fdba74', dark: '#9a3412', border: '#c2410c' },
  BRICK: { fill: '#475569', light: '#64748b', dark: '#1e293b', border: '#334155' },
};

const CLEAR_LABELS = ['', 'Single', 'Double', 'Triple', 'Tetris'];

function createSoundPlayer() {
  let audioCtx = null;

  function getContext() {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      try {
        audioCtx = new Ctx();
      } catch {
        return null;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone({ freq, endFreq = null, duration = 0.08, type = 'sine', gain = 0.05, delay = 0 }) {
    const ctx = getContext();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
      }
      amp.gain.setValueAtTime(0.0001, start);
      amp.gain.exponentialRampToValueAtTime(gain, start + 0.01);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch {
      // Ignore blocked audio context cleanly
    }
  }

  return {
    getContext,
    play(cue, muted) {
      if (muted) return;
      if (cue === 'move') {
        playTone({ freq: 290, endFreq: 320, duration: 0.032, type: 'triangle', gain: 0.022 });
      } else if (cue === 'rotate') {
        playTone({ freq: 410, endFreq: 510, duration: 0.045, type: 'triangle', gain: 0.03 });
      } else if (cue === 'hold') {
        playTone({ freq: 360, endFreq: 480, duration: 0.06, type: 'sine', gain: 0.035 });
      } else if (cue === 'lock') {
        playTone({ freq: 180, endFreq: 115, duration: 0.065, type: 'triangle', gain: 0.045 });
      } else if (cue === 'clear') {
        playTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.055, delay: 0 });
        playTone({ freq: 659.25, duration: 0.09, type: 'triangle', gain: 0.055, delay: 0.07 });
        playTone({ freq: 783.99, duration: 0.14, type: 'triangle', gain: 0.06, delay: 0.14 });
      } else if (cue === 'brick') {
        playTone({ freq: 150, endFreq: 78, duration: 0.2, type: 'sawtooth', gain: 0.05 });
        playTone({ freq: 110, endFreq: 68, duration: 0.18, type: 'square', gain: 0.03, delay: 0.08 });
      } else if (cue === 'drought_alert') {
        playTone({ freq: 493.88, duration: 0.08, type: 'triangle', gain: 0.048, delay: 0 });
        playTone({ freq: 392.0, duration: 0.1, type: 'triangle', gain: 0.048, delay: 0.085 });
      } else if (cue === 'penalty_drop') {
        playTone({ freq: 260, endFreq: 95, duration: 0.22, type: 'sawtooth', gain: 0.05 });
      } else if (cue === 'gameover') {
        playTone({ freq: 330, duration: 0.12, type: 'sawtooth', gain: 0.045, delay: 0 });
        playTone({ freq: 261.6, duration: 0.14, type: 'sawtooth', gain: 0.045, delay: 0.11 });
        playTone({ freq: 196.0, duration: 0.26, type: 'sawtooth', gain: 0.05, delay: 0.24 });
      }
    },
    destroy() {
      if (audioCtx && typeof audioCtx.close === 'function') {
        audioCtx.close().catch(() => {});
      }
      audioCtx = null;
    },
  };
}

function createTetrisMusic(getContext) {
  const F = {
    'G#4': 415.3,
    A4: 440,
    B4: 493.9,
    C5: 523.3,
    D5: 587.3,
    E5: 659.3,
    F5: 698.5,
    G5: 784,
    'G#5': 830.6,
    A5: 880,
  };
  const A = [
    ['E5', 1], ['B4', 0.5], ['C5', 0.5], ['D5', 1], ['C5', 0.5], ['B4', 0.5],
    ['A4', 1], ['A4', 0.5], ['C5', 0.5], ['E5', 1], ['D5', 0.5], ['C5', 0.5],
    ['B4', 1.5], ['C5', 0.5], ['D5', 1], ['E5', 1], ['C5', 1], ['A4', 1], ['A4', 1], [0, 1],
    [0, 0.5], ['D5', 1], ['F5', 0.5], ['A5', 1], ['G5', 0.5], ['F5', 0.5],
    ['E5', 1.5], ['C5', 0.5], ['E5', 1], ['D5', 0.5], ['C5', 0.5],
    ['B4', 1], ['B4', 0.5], ['C5', 0.5], ['D5', 1], ['E5', 1], ['C5', 1], ['A4', 1], ['A4', 1], [0, 1],
  ];
  const B = [
    ['E5', 2], ['C5', 2], ['D5', 2], ['B4', 2], ['C5', 2], ['A4', 2], ['G#4', 2], ['B4', 1], [0, 1],
    ['E5', 2], ['C5', 2], ['D5', 2], ['B4', 2], ['C5', 1], ['E5', 1], ['A5', 2], ['G#5', 3], [0, 1],
  ];
  const song = [...A, ...A, ...B];
  let timer = null;
  let curOsc = null;
  let i = 0;
  let bpm = 144;
  let playing = false;

  function step() {
    if (!playing) return;
    const ctx = getContext();
    if (!ctx || ctx.state !== 'running') {
      timer = null;
      return;
    }
    const [note, beats] = song[i];
    const sec = beats * (60 / bpm);
    if (note && F[note]) {
      try {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const t = ctx.currentTime;
        const end = t + Math.max(0.05, sec - 0.03);
        o.type = 'square';
        o.frequency.value = F[note];
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.08, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, end);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(end + 0.01);
        curOsc = o;
      } catch {
        // Ignore blocked audio context cleanly
      }
    }
    i = (i + 1) % song.length;
    timer = window.setTimeout(step, sec * 1000);
  }

  function kickStepIfReady(ctx) {
    if (!playing || timer !== null || !ctx) return;
    if (ctx.state === 'running') {
      step();
    } else if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume()
        .then(() => {
          if (playing && timer === null && ctx.state === 'running') {
            step();
          }
        })
        .catch(() => {});
    }
  }

  return {
    start() {
      const ctx = getContext();
      if (!ctx) return;
      if (!playing) {
        playing = true;
        i = 0;
      }
      kickStepIfReady(ctx);
    },
    stop() {
      playing = false;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      try {
        curOsc?.stop();
      } catch {
        // Ignore already-stopped oscillator
      }
      curOsc = null;
    },
    setBpm(v) {
      const next = Number(v);
      if (Number.isFinite(next) && next > 0) {
        bpm = next;
      }
    },
  };
}

function drawBlockCell(ctx, x, y, size, type, kind = 'block') {
  const pal = kind === 'brick' ? PIECE_PALETTE.BRICK : PIECE_PALETTE[type] || PIECE_PALETTE.I;
  const pad = 1;
  const bx = x + pad;
  const by = y + pad;
  const bw = size - pad * 2;
  const bh = size - pad * 2;

  ctx.fillStyle = pal.fill;
  ctx.fillRect(bx, by, bw, bh);

  if (kind === 'brick') {
    // Chiseled stone-brick mortar pattern so bricked rows are immediately distinct without relying on hue
    ctx.fillStyle = pal.dark;
    ctx.fillRect(bx, by + bh - 3, bw, 3);
    ctx.fillRect(bx + bw - 3, by, 3, bh);

    ctx.fillStyle = pal.light;
    ctx.fillRect(bx, by, bw, 2);
    ctx.fillRect(bx, by, 2, bh);

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    // Horizontal mortar seam
    ctx.moveTo(bx + 1, by + Math.round(bh * 0.5));
    ctx.lineTo(bx + bw - 1, by + Math.round(bh * 0.5));
    // Staggered vertical mortar joints
    ctx.moveTo(bx + Math.round(bw * 0.5), by + 1);
    ctx.lineTo(bx + Math.round(bw * 0.5), by + Math.round(bh * 0.5));
    ctx.moveTo(bx + Math.round(bw * 0.25), by + Math.round(bh * 0.5));
    ctx.lineTo(bx + Math.round(bw * 0.25), by + bh - 1);
    ctx.moveTo(bx + Math.round(bw * 0.78), by + Math.round(bh * 0.5));
    ctx.lineTo(bx + Math.round(bw * 0.78), by + bh - 1);
    ctx.stroke();

    // Subtle diagonal stone grain line for accessibility contrast
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bx + 4, by + 4);
    ctx.lineTo(bx + bw - 4, by + bh - 4);
    ctx.stroke();
    return;
  }

  // Crisp beveled gemstone tile
  const bevel = Math.max(2, Math.round(size * 0.13));
  ctx.fillStyle = pal.light;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx + bw, by);
  ctx.lineTo(bx + bw - bevel, by + bevel);
  ctx.lineTo(bx + bevel, by + bevel);
  ctx.lineTo(bx + bevel, by + bh - bevel);
  ctx.lineTo(bx, by + bh);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = pal.dark;
  ctx.beginPath();
  ctx.moveTo(bx + bw, by);
  ctx.lineTo(bx + bw, by + bh);
  ctx.lineTo(bx, by + bh);
  ctx.lineTo(bx + bevel, by + bh - bevel);
  ctx.lineTo(bx + bw - bevel, by + bh - bevel);
  ctx.lineTo(bx + bw - bevel, by + bevel);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
}

function drawMiniPiece(ctx, type, boxX, boxY, boxW, boxH, cellSize = 18) {
  if (!type || !PIECE_SHAPES[type]) return;
  const cells = PIECE_SHAPES[type][0];
  let minR = Infinity;
  let maxR = -Infinity;
  let minC = Infinity;
  let maxC = -Infinity;
  for (const [r, c] of cells) {
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
    minC = Math.min(minC, c);
    maxC = Math.max(maxC, c);
  }
  const shapeW = (maxC - minC + 1) * cellSize;
  const shapeH = (maxR - minR + 1) * cellSize;
  const startX = boxX + Math.round((boxW - shapeW) / 2);
  const startY = boxY + Math.round((boxH - shapeH) / 2);

  for (const [r, c] of cells) {
    drawBlockCell(
      ctx,
      startX + (c - minC) * cellSize,
      startY + (r - minR) * cellSize,
      cellSize,
      type,
      'block'
    );
  }
}

export const tetrisPlugin = {
  id: 'tetris',
  title: 'Tetris',
  tagline:
    'Answer a spaced-practice question for every row you clear — wrong answers brick the row. Go too long without a clear and a surprise check threatens a center drop.',
  genre: 'Block Puzzle',
  badge: 'Row Gate · Brick Risk',
  controlsHint: 'Arrow keys · Space drop · C hold',

  create({ stageEl, host }) {
    let destroyed = false;
    let hostPaused = false;
    let userPaused = false;
    let asking = false;
    let muted = false;
    let musicEnabled = true;
    let presetKey = 'standard';

    let game = createTetrisGame({ presetKey });

    // Cumulative run metrics across resets within the same arcade session
    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let totalLinesCleared = 0;
    let totalRowsBricked = 0;
    let questionsAnswered = 0;

    let statusTone = 'neutral';
    let statusMessage =
      'Stack blocks to complete rows. Each cleared row opens a question — get it right to clear, or wrong to brick the row!';

    // Frame timing & short visual effects
    let rafId = null;
    let lastFrameMs = 0;
    let dropAccumulatorMs = 0;
    let resumeGraceMs = 0;
    let effectFlash = null; // { kind: 'penalty'|'brick'|'clear', cells?: [], rows?: [], expiresAt: number }

    const sound = createSoundPlayer();
    const music = createTetrisMusic(() => sound.getContext());

    stageEl.innerHTML = `
      <div class="tt-arena" data-tt-arena>
        <div class="tt-toolbar" data-tt-toolbar>
          <div class="tt-control-group" role="group" aria-label="Game speed">
            ${SPEED_PRESET_ORDER.map((key) => {
              const p = SPEED_PRESETS[key];
              return `<button type="button" class="tt-seg-btn" data-tt-preset="${key}" aria-pressed="${key === presetKey ? 'true' : 'false'}">${escapeHtml(p.label)}</button>`;
            }).join('')}
          </div>

          <div class="tt-telemetry" aria-live="polite">
            <span class="tt-metric">
              <span class="tt-metric-label">Lines</span>
              <strong class="ft-tabular" data-tt-lines>0</strong>
            </span>
            <span class="tt-sep" aria-hidden="true">·</span>
            <span class="tt-metric">
              <span class="tt-metric-label">Level</span>
              <strong class="ft-tabular" data-tt-level>1</strong>
            </span>
            <span class="tt-sep" aria-hidden="true">·</span>
            <span class="tt-metric tt-metric-bricked" data-tt-bricked-wrap>
              <span class="tt-metric-label">Bricked</span>
              <strong class="ft-tabular" data-tt-bricked>0</strong>
            </span>
          </div>

          <div class="tt-toolbar-actions">
            <button type="button" class="sp-hud-btn" data-tt-pause aria-pressed="false">Pause</button>
            <button type="button" class="sp-hud-btn" data-tt-music aria-pressed="false">Music On</button>
            <button type="button" class="sp-hud-btn" data-tt-mute aria-pressed="false">Sound On</button>
            <button type="button" class="sp-hud-btn" data-tt-new-game>New Game</button>
            <button type="button" class="sp-hud-btn" data-tt-rules-toggle aria-expanded="false">Rules</button>
          </div>
        </div>

        <div class="sp-rules-popover tt-rules-panel" data-tt-rules-panel hidden>
          <p><strong>Row Clear:</strong> 1 question per completed row. Wrong answers brick that row into solid stone.</p>
          <p><strong>Drought Check:</strong> Going too long without clearing triggers a surprise question; a wrong answer drops your block unrotated in the middle.</p>
          <p><strong>Controls:</strong> <kbd>←</kbd> <kbd>→</kbd> move · <kbd>↑</kbd>/<kbd>Z</kbd> rotate · <kbd>↓</kbd> soft drop · <kbd>Space</kbd> hard drop · <kbd>C</kbd> hold · <kbd>P</kbd> pause</p>
        </div>

        <div class="tt-status-bar" data-tt-status-bar data-tone="neutral" role="status" aria-live="polite"></div>

        <div class="tt-outcome-banner" data-tt-outcome-banner hidden></div>

        <div class="tt-stage-layout" data-tt-stage-layout>
          <div class="tt-board-col">
            <div class="tt-board-frame" data-tt-board-frame>
              <canvas
                class="tt-board-canvas"
                data-tt-canvas
                width="${BOARD_W}"
                height="${BOARD_H}"
                aria-label="Tetris playfield"
              ></canvas>
              <div class="tt-pause-overlay" data-tt-pause-overlay hidden>
                <p class="tt-pause-title">Paused</p>
                <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-tt-resume-btn>Resume</button>
              </div>
            </div>

            <div class="tt-touch-controls" data-tt-touch-controls role="group" aria-label="Tetris controls">
              <button type="button" class="pilot-btn pilot-btn-sm tt-ctrl-btn" data-tt-act="left" aria-label="Move left">← Left</button>
              <button type="button" class="pilot-btn pilot-btn-sm tt-ctrl-btn" data-tt-act="rotate-cw" aria-label="Rotate clockwise">↻ Rotate</button>
              <button type="button" class="pilot-btn pilot-btn-sm tt-ctrl-btn" data-tt-act="right" aria-label="Move right">Right →</button>
              <button type="button" class="pilot-btn pilot-btn-sm tt-ctrl-btn" data-tt-act="down" aria-label="Soft drop">↓ Down</button>
              <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm tt-ctrl-btn" data-tt-act="drop" aria-label="Hard drop">⤓ Drop</button>
              <button type="button" class="pilot-btn pilot-btn-sm tt-ctrl-btn" data-tt-act="hold" aria-label="Hold piece">Hold</button>
            </div>
          </div>

          <aside class="tt-sidebar" aria-label="Piece queue and row drought status">
            <div class="tt-side-section">
              <div class="tt-side-head">
                <span class="tt-side-title">Hold</span>
                <span class="tt-side-key">C / Shift</span>
              </div>
              <canvas class="tt-mini-canvas" data-tt-hold-canvas width="112" height="68" aria-label="Held piece"></canvas>
            </div>

            <div class="tt-side-section">
              <div class="tt-side-head">
                <span class="tt-side-title">Next</span>
                <span class="tt-side-key">Queue</span>
              </div>
              <canvas class="tt-mini-canvas tt-next-canvas" data-tt-next-canvas width="112" height="196" aria-label="Next pieces"></canvas>
            </div>

            <div class="tt-side-section tt-drought-section" data-tt-drought-box data-level="calm">
              <div class="tt-side-head">
                <span class="tt-side-title">Row Drought</span>
                <strong class="tt-drought-state" data-tt-drought-label>Safe</strong>
              </div>
              <div class="tt-drought-track" aria-hidden="true">
                <div class="tt-drought-fill" data-tt-drought-bar style="transform: scaleX(0);"></div>
              </div>
              <p class="tt-drought-meta ft-tabular" data-tt-drought-meta>0s · 0 pieces since clear</p>
            </div>
          </aside>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-tt-arena]');
    const toolbarEl = stageEl.querySelector('[data-tt-toolbar]');
    const presetButtons = Array.from(stageEl.querySelectorAll('[data-tt-preset]'));
    const linesEl = stageEl.querySelector('[data-tt-lines]');
    const levelEl = stageEl.querySelector('[data-tt-level]');
    const brickedEl = stageEl.querySelector('[data-tt-bricked]');
    const brickedWrapEl = stageEl.querySelector('[data-tt-bricked-wrap]');
    const pauseBtn = stageEl.querySelector('[data-tt-pause]');
    const musicBtn = stageEl.querySelector('[data-tt-music]');
    const muteBtn = stageEl.querySelector('[data-tt-mute]');
    const newGameBtn = stageEl.querySelector('[data-tt-new-game]');
    const rulesToggleBtn = stageEl.querySelector('[data-tt-rules-toggle]');
    const rulesPanelEl = stageEl.querySelector('[data-tt-rules-panel]');
    const statusBarEl = stageEl.querySelector('[data-tt-status-bar]');
    const outcomeBannerEl = stageEl.querySelector('[data-tt-outcome-banner]');
    const pauseOverlayEl = stageEl.querySelector('[data-tt-pause-overlay]');
    const resumeBtn = stageEl.querySelector('[data-tt-resume-btn]');
    const boardCanvas = stageEl.querySelector('[data-tt-canvas]');
    const touchControlsEl = stageEl.querySelector('[data-tt-touch-controls]');
    const holdCanvas = stageEl.querySelector('[data-tt-hold-canvas]');
    const nextCanvas = stageEl.querySelector('[data-tt-next-canvas]');
    const droughtBoxEl = stageEl.querySelector('[data-tt-drought-box]');
    const droughtLabelEl = stageEl.querySelector('[data-tt-drought-label]');
    const droughtBarEl = stageEl.querySelector('[data-tt-drought-bar]');
    const droughtMetaEl = stageEl.querySelector('[data-tt-drought-meta]');
    const touchButtons = Array.from(stageEl.querySelectorAll('[data-tt-act]'));

    let rulesOpen = false;

    function fitBoardToViewport() {
      if (!boardCanvas || !stageEl) return;
      const cs = window.getComputedStyle(stageEl);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const stageH = Math.max(200, (stageEl.clientHeight || window.innerHeight - 64) - padY);
      const stageW = Math.max(240, (stageEl.clientWidth || window.innerWidth - 32) - padX);
      const toolbarH = toolbarEl?.offsetHeight || 44;
      const statusH = statusBarEl?.offsetHeight || 34;
      const outcomeH = outcomeBannerEl && !outcomeBannerEl.hidden ? outcomeBannerEl.offsetHeight + 10 : 0;
      const rulesH = rulesPanelEl && !rulesPanelEl.hidden ? rulesPanelEl.offsetHeight + 10 : 0;
      const touchH =
        touchControlsEl && window.getComputedStyle(touchControlsEl).display !== 'none'
          ? (touchControlsEl.offsetHeight || 86) + 12
          : 0;
      const availH = Math.max(200, stageH - toolbarH - statusH - outcomeH - rulesH - touchH - 38);
      const isStacked = stageW <= 720;
      const maxBoardW = isStacked ? Math.max(180, stageW - 24) : Math.max(180, stageW - 270);
      const boardH = Math.floor(Math.min(availH, maxBoardW * 2, 780));
      boardCanvas.style.setProperty('--tt-board-h', `${boardH}px`);
    }

    const boardCtx = configureHiDpiCanvas(boardCanvas, BOARD_W, BOARD_H);
    const holdCtx = configureHiDpiCanvas(holdCanvas, 112, 68);
    const nextCtx = configureHiDpiCanvas(nextCanvas, 112, 196);

    function configureHiDpiCanvas(canvas, logicalW, logicalH) {
      if (!canvas) return null;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(logicalH * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return ctx;
    }

    function isEffectivelyPaused() {
      return hostPaused || userPaused || asking;
    }

    function shouldPlayMusic() {
      if (destroyed || muted || !musicEnabled || userPaused) return false;
      if (asking || game.status === 'pending_rows' || game.status === 'pending_drought') {
        return true;
      }
      return !hostPaused && game.status === 'playing';
    }

    function syncMusicState() {
      music.setBpm(144 + Math.min(36, Math.max(0, (game.level || 1) - 1) * 4));
      if (shouldPlayMusic()) {
        music.start();
      } else {
        music.stop();
      }
    }

    function setStatus(text, tone = 'neutral') {
      statusMessage = text;
      statusTone = tone;
    }

    function syncHostHud() {
      host.updateHud({
        score,
        streak,
        bestStreak,
      });
    }

    function recordQuestionReward(outcome) {
      questionsAnswered += 1;
      if (outcome.isCorrect) {
        streak += 1;
        bestStreak = Math.max(bestStreak, streak);
        score += Number(outcome.reward?.points || 0);
        bonusPoints += Number(outcome.reward?.bonusPoints || 0);
      } else {
        streak = 0;
      }
    }

    function buildQueueSubtitle(prefix) {
      const status = host.getQueueStatus();
      const queueSuffix = status.isFreePlay
        ? 'Free Play active (schedule unchanged).'
        : `${status.remainingStudyNeed} study-need ${status.remainingStudyNeed === 1 ? 'item' : 'items'} left before Free Play.`;
      return `${prefix} ${queueSuffix}`;
    }

    function renderOutcomeBanner() {
      if (!outcomeBannerEl) return;
      if (game.status !== 'gameover') {
        outcomeBannerEl.hidden = true;
        outcomeBannerEl.innerHTML = '';
        return;
      }

      outcomeBannerEl.hidden = false;
      outcomeBannerEl.dataset.outcome = 'gameover';
      outcomeBannerEl.innerHTML = `
        <div class="tt-outcome-copy">
          <strong>Board Topped Out — Game Over</strong>
          <span class="ft-tabular">
            Cleared ${game.linesCleared} ${game.linesCleared === 1 ? 'row' : 'rows'} · ${game.rowsBricked} ${game.rowsBricked === 1 ? 'row' : 'rows'} bricked · Level ${game.level}
          </span>
        </div>
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-tt-play-again>Play Again</button>
          <button type="button" class="pilot-btn pilot-btn-sm" data-tt-end-run>End Run</button>
        </div>
      `;

      outcomeBannerEl.querySelector('[data-tt-play-again]')?.addEventListener('click', () => {
        resetBoard(presetKey);
      });
      outcomeBannerEl.querySelector('[data-tt-end-run]')?.addEventListener('click', () => {
        finishArcadeRun();
      });
    }

    function renderHud() {
      if (destroyed) return;

      for (const btn of presetButtons) {
        const active = btn.dataset.ttPreset === presetKey;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      }

      if (linesEl) linesEl.textContent = String(game.linesCleared);
      if (levelEl) levelEl.textContent = String(game.level);
      if (brickedEl) brickedEl.textContent = String(game.rowsBricked);
      if (brickedWrapEl) {
        brickedWrapEl.dataset.hasBricked = game.rowsBricked > 0 ? 'true' : 'false';
      }

      if (pauseBtn) {
        pauseBtn.textContent = userPaused ? 'Resume' : 'Pause';
        pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
        pauseBtn.disabled = game.status === 'gameover' || asking;
      }

      if (pauseOverlayEl) {
        pauseOverlayEl.hidden = !(userPaused && game.status === 'playing' && !asking);
      }

      if (musicBtn) {
        const musicOff = muted || !musicEnabled;
        musicBtn.textContent = musicOff ? 'Music Off' : 'Music On';
        musicBtn.setAttribute('aria-pressed', musicOff ? 'true' : 'false');
      }

      if (muteBtn) {
        muteBtn.textContent = muted ? 'Sound Off' : 'Sound On';
        muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      }

      if (statusBarEl) {
        statusBarEl.textContent = statusMessage;
        statusBarEl.dataset.tone = statusTone;
      }

      const drought = getDroughtStatus(game);
      if (droughtBoxEl) droughtBoxEl.dataset.level = drought.level;
      if (droughtLabelEl) droughtLabelEl.textContent = drought.label;
      if (droughtBarEl) {
        droughtBarEl.style.transform = `scaleX(${drought.displayProgress.toFixed(3)})`;
      }
      if (droughtMetaEl) {
        droughtMetaEl.textContent = `${drought.elapsedSec}s · ${drought.piecesSinceClear} ${drought.piecesSinceClear === 1 ? 'piece' : 'pieces'} since clear`;
      }

      if (arenaEl) {
        arenaEl.dataset.ttStatus = game.status;
        arenaEl.dataset.ttPaused = isEffectivelyPaused() ? 'true' : 'false';
      }

      renderOutcomeBanner();
      fitBoardToViewport();
      syncHostHud();
    }

    function renderSideCanvases() {
      if (holdCtx) {
        holdCtx.fillStyle = '#16202e';
        holdCtx.fillRect(0, 0, 112, 68);
        if (game.holdType) {
          holdCtx.save();
          if (game.holdUsedThisTurn) {
            holdCtx.globalAlpha = 0.45;
          }
          drawMiniPiece(holdCtx, game.holdType, 0, 0, 112, 68, 18);
          holdCtx.restore();
        }
      }

      if (nextCtx) {
        nextCtx.fillStyle = '#16202e';
        nextCtx.fillRect(0, 0, 112, 196);
        const upcoming = getNextQueue(game, 3);
        const slotH = 62;
        for (let i = 0; i < upcoming.length; i += 1) {
          if (i > 0) {
            nextCtx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
            nextCtx.lineWidth = 1;
            nextCtx.beginPath();
            nextCtx.moveTo(10, i * slotH + 4);
            nextCtx.lineTo(102, i * slotH + 4);
            nextCtx.stroke();
          }
          drawMiniPiece(nextCtx, upcoming[i], 0, i * slotH + 5, 112, slotH - 6, 17);
        }
      }
    }

    function renderBoardCanvas(nowMs = performance.now()) {
      if (!boardCtx) return;

      // Dark slate playfield background
      boardCtx.fillStyle = '#16202e';
      boardCtx.fillRect(0, 0, BOARD_W, BOARD_H);

      // Subtle 1px grid lines
      boardCtx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
      boardCtx.lineWidth = 1;
      boardCtx.beginPath();
      for (let c = 1; c < BOARD_COLS; c += 1) {
        const x = c * CELL_PX + 0.5;
        boardCtx.moveTo(x, 0);
        boardCtx.lineTo(x, BOARD_H);
      }
      for (let r = 1; r < BOARD_ROWS; r += 1) {
        const y = r * CELL_PX + 0.5;
        boardCtx.moveTo(0, y);
        boardCtx.lineTo(BOARD_W, y);
      }
      boardCtx.stroke();

      // Subtle center-lane guide marks at the top so the "middle" zone is visually legible
      boardCtx.fillStyle = 'rgba(194, 155, 39, 0.12)';
      boardCtx.fillRect(3 * CELL_PX, 0, 4 * CELL_PX, 4);

      // Locked cells & permanent bricked rows
      for (let r = 0; r < BOARD_ROWS; r += 1) {
        for (let c = 0; c < BOARD_COLS; c += 1) {
          const cell = game.grid[r][c];
          if (!cell) continue;
          drawBlockCell(boardCtx, c * CELL_PX, r * CELL_PX, CELL_PX, cell.type, cell.kind);
        }
      }

      // Highlight rows awaiting row-clear questions
      if (game.status === 'pending_rows' && game.pendingRowIndices.length > 0) {
        for (const r of game.pendingRowIndices) {
          boardCtx.fillStyle = 'rgba(250, 204, 21, 0.24)';
          boardCtx.fillRect(0, r * CELL_PX, BOARD_W, CELL_PX);
          boardCtx.strokeStyle = '#facc15';
          boardCtx.lineWidth = 2;
          boardCtx.strokeRect(1, r * CELL_PX + 1, BOARD_W - 2, CELL_PX - 2);
        }
      }

      // Ghost piece & active falling piece
      if (game.activePiece && game.status !== 'pending_rows') {
        const ghost = getGhostPiece(game);
        if (ghost && ghost.row !== game.activePiece.row) {
          const pal = PIECE_PALETTE[ghost.type] || PIECE_PALETTE.I;
          for (const { row, col } of getPieceCells(ghost)) {
            if (row < 0) continue;
            const gx = col * CELL_PX + 2;
            const gy = row * CELL_PX + 2;
            const gs = CELL_PX - 4;
            boardCtx.fillStyle = 'rgba(255, 255, 255, 0.06)';
            boardCtx.fillRect(gx, gy, gs, gs);
            boardCtx.strokeStyle = pal.light;
            boardCtx.globalAlpha = 0.52;
            boardCtx.lineWidth = 1.5;
            boardCtx.strokeRect(gx + 0.5, gy + 0.5, gs - 1, gs - 1);
            boardCtx.globalAlpha = 1;
          }
        }

        for (const { row, col } of getPieceCells(game.activePiece)) {
          if (row < 0) continue;
          drawBlockCell(
            boardCtx,
            col * CELL_PX,
            row * CELL_PX,
            CELL_PX,
            game.activePiece.type,
            'block'
          );
        }
      }

      // Transient visual flashes (bricked row impact, penalty center drop, clear flash)
      if (effectFlash && nowMs < effectFlash.expiresAt) {
        const remaining = Math.max(0, (effectFlash.expiresAt - nowMs) / effectFlash.durationMs);
        if (effectFlash.kind === 'penalty' && Array.isArray(effectFlash.cells)) {
          boardCtx.save();
          boardCtx.strokeStyle = `rgba(248, 113, 113, ${(0.35 + remaining * 0.65).toFixed(2)})`;
          boardCtx.fillStyle = `rgba(239, 68, 68, ${(remaining * 0.3).toFixed(2)})`;
          boardCtx.lineWidth = 2.5;
          for (const { row, col } of effectFlash.cells) {
            if (row < 0) continue;
            boardCtx.fillRect(col * CELL_PX, row * CELL_PX, CELL_PX, CELL_PX);
            boardCtx.strokeRect(
              col * CELL_PX + 1.5,
              row * CELL_PX + 1.5,
              CELL_PX - 3,
              CELL_PX - 3
            );
          }
          boardCtx.restore();
        } else if (effectFlash.kind === 'brick' && Array.isArray(effectFlash.rows)) {
          boardCtx.save();
          boardCtx.fillStyle = `rgba(239, 68, 68, ${(remaining * 0.34).toFixed(2)})`;
          for (const r of effectFlash.rows) {
            boardCtx.fillRect(0, r * CELL_PX, BOARD_W, CELL_PX);
          }
          boardCtx.restore();
        } else if (effectFlash.kind === 'clear') {
          boardCtx.save();
          boardCtx.fillStyle = `rgba(52, 211, 153, ${(remaining * 0.2).toFixed(2)})`;
          boardCtx.fillRect(0, 0, BOARD_W, BOARD_H);
          boardCtx.restore();
        }
      } else if (effectFlash && nowMs >= effectFlash.expiresAt) {
        effectFlash = null;
      }

      // Subtle dim scrim on game over
      if (game.status === 'gameover') {
        boardCtx.fillStyle = 'rgba(15, 23, 42, 0.42)';
        boardCtx.fillRect(0, 0, BOARD_W, BOARD_H);
      }
    }

    function renderAll(nowMs = performance.now()) {
      renderHud();
      renderSideCanvases();
      renderBoardCanvas(nowMs);
    }

    async function handlePendingRows() {
      if (destroyed || asking || game.status !== 'pending_rows') return;
      const count = game.pendingRowIndices.length;
      if (count <= 0) return;

      asking = true;
      syncMusicState();
      const clearName = CLEAR_LABELS[Math.min(4, count)] || `${count}-Row`;
      setStatus(
        `${clearName} ready! Answer ${count} ${count === 1 ? 'question' : 'questions'} — each correct answer clears a row, each miss bricks it into stone.`,
        'warn'
      );
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: (idx, total) =>
            total > 1
              ? `${clearName} Clear (${idx + 1} of ${total}) — Tetris`
              : 'Row Clear — Tetris',
          subtitle: (idx, total) =>
            buildQueueSubtitle(
              total > 1
                ? `Row ${idx + 1} of ${total}: answer correctly to clear this row, or a wrong answer turns it into solid brick.`
                : 'Answer correctly to clear this row. A wrong answer bricks the row into solid stone.'
            ),
          count,
        });

        if (destroyed) return;
        if (!Array.isArray(outcomes) || outcomes.length === 0) {
          renderAll();
          return;
        }

        let shatteredInfo = null;
        for (const o of outcomes) {
          recordQuestionReward(o);
          if (o?.isCorrect && streak > 0 && streak % 3 === 0) {
            const shatterRes = shatterBottomBrickedRow(game);
            if (shatterRes.shattered) {
              score += shatterRes.bonusPoints;
              bonusPoints += shatterRes.bonusPoints;
              shatteredInfo = shatterRes;
            }
          }
        }
        if (shatteredInfo) {
          syncHostHud();
        }

        const pendingSnapshot = game.pendingRowIndices.slice();
        const res = resolvePendingRows(game, outcomes);
        totalLinesCleared += res.clearedCount;
        totalRowsBricked += res.brickedCount;

        if (res.linePoints > 0) {
          score += res.linePoints;
          bonusPoints += res.linePoints;
        }

        const shatterSuffix = shatteredInfo
          ? ` 3× streak shattered a bottom brick row (+${shatteredInfo.bonusPoints} pts)!`
          : '';
        const now = performance.now();
        if (res.kind === 'gameover') {
          sound.play('gameover', muted);
          setStatus(
            `Board topped out after resolving rows (${res.clearedCount} cleared, ${res.brickedCount} bricked).`,
            'err'
          );
        } else if (res.clearedCount > 0 && res.brickedCount === 0 && res.salvagedCount === 0) {
          sound.play('clear', muted);
          effectFlash = { kind: 'clear', durationMs: 360, expiresAt: now + 360 };
          const label = CLEAR_LABELS[Math.min(4, res.clearedCount)] || `${res.clearedCount} rows`;
          setStatus(
            `${label} cleared! +${res.linePoints} line bonus pts. Row drought timer reset.${shatterSuffix}`,
            'ok'
          );
        } else if (res.salvagedCount > 0 && res.brickedCount === 0) {
          sound.play('clear', muted);
          effectFlash = { kind: 'clear', durationMs: 320, expiresAt: now + 320 };
          setStatus(
            `Partial credit saved ${res.salvagedCount === 1 ? 'a row' : `${res.salvagedCount} rows`} from bricking!${res.clearedCount > 0 ? ` +${res.linePoints} line pts.` : ''}${shatterSuffix}`,
            'warn'
          );
        } else if (res.clearedCount === 0 && res.brickedCount > 0) {
          sound.play('brick', muted);
          effectFlash = {
            kind: 'brick',
            rows: pendingSnapshot,
            durationMs: 520,
            expiresAt: now + 520,
          };
          setStatus(
            `${res.brickedCount === 1 ? 'Row bricked!' : `${res.brickedCount} rows bricked!`} Bricked rows turn to solid stone and cannot be cleared.${shatterSuffix}`,
            'err'
          );
        } else {
          sound.play('brick', muted);
          effectFlash = {
            kind: 'brick',
            rows: pendingSnapshot,
            durationMs: 480,
            expiresAt: now + 480,
          };
          setStatus(
            `${res.clearedCount} ${res.clearedCount === 1 ? 'row' : 'rows'} cleared (+${res.linePoints} pts), and ${res.brickedCount} ${res.brickedCount === 1 ? 'row' : 'rows'} bricked into stone.${shatterSuffix}`,
            'warn'
          );
        }

        dropAccumulatorMs = 0;
        resumeGraceMs = 350;
        renderAll(now);
      } finally {
        asking = false;
        lastFrameMs = performance.now();
        syncMusicState();
      }
    }

    async function handleDroughtSurprise() {
      if (destroyed || asking || game.status !== 'pending_drought') return;
      asking = true;
      syncMusicState();
      sound.play('drought_alert', muted);
      setStatus(
        'Row drought check! Answer correctly to keep control — a wrong answer drops your block unrotated in the middle.',
        'warn'
      );
      renderAll();

      let shouldChainRows = false;
      try {
        const outcomes = await host.requestQuestion({
          title: 'Row Drought — Surprise Check',
          subtitle: buildQueueSubtitle(
            'You went a while without clearing a row. Answer correctly to keep your falling piece, or a wrong answer drops it unrotated into the middle.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (!outcome) {
          renderAll();
          return;
        }

        recordQuestionReward(outcome);
        const res = resolveDroughtQuestion(game, { isCorrect: outcome.isCorrect });
        const now = performance.now();

        if (res.kind === 'survived') {
          sound.play('clear', muted);
          setStatus(
            `Nice save (+${outcome.reward?.points || 0} pts)! Your piece stays under your control.`,
            'ok'
          );
        } else if (res.kind === 'penalty_placed') {
          sound.play('penalty_drop', muted);
          effectFlash = {
            kind: 'penalty',
            cells: res.placedCells || [],
            durationMs: 700,
            expiresAt: now + 700,
          };
          setStatus(
            'Missed the drought check — your block was placed unrotated in the middle!',
            'err'
          );
        } else if (res.kind === 'penalty_rows_pending') {
          sound.play('penalty_drop', muted);
          effectFlash = {
            kind: 'penalty',
            cells: res.placedCells || [],
            durationMs: 700,
            expiresAt: now + 700,
          };
          setStatus(
            'Missed the drought check — block dropped unrotated in the middle and completed a row! Answer to clear it.',
            'warn'
          );
          shouldChainRows = true;
        } else if (res.kind === 'penalty_gameover') {
          sound.play('gameover', muted);
          setStatus(
            'Missed the drought check — unrotated middle drop topped out the board! Game Over.',
            'err'
          );
        }

        dropAccumulatorMs = 0;
        resumeGraceMs = 380;
        renderAll(now);
      } finally {
        asking = false;
        lastFrameMs = performance.now();
        syncMusicState();
      }

      if (shouldChainRows && !destroyed) {
        await handlePendingRows();
      }
    }

    function handlePostLockOutcome(res) {
      if (!res) return;
      if (res.kind === 'rows_pending') {
        sound.play('lock', muted);
        syncMusicState();
        renderAll();
        handlePendingRows();
      } else if (res.kind === 'drought_triggered') {
        sound.play('lock', muted);
        syncMusicState();
        renderAll();
        handleDroughtSurprise();
      } else if (res.kind === 'gameover') {
        sound.play('gameover', muted);
        syncMusicState();
        setStatus('Board topped out — Game Over! Start a new board or end your arcade run.', 'err');
        renderAll();
      } else if (res.kind === 'locked') {
        sound.play('lock', muted);
        dropAccumulatorMs = 0;
        renderAll();
      }
    }

    function performAction(action) {
      if (destroyed || asking || hostPaused || userPaused || game.status !== 'playing') return;

      if (action === 'left') {
        if (movePiece(game, 0, -1)) {
          sound.play('move', muted);
          renderBoardCanvas();
        }
      } else if (action === 'right') {
        if (movePiece(game, 0, 1)) {
          sound.play('move', muted);
          renderBoardCanvas();
        }
      } else if (action === 'rotate-cw') {
        if (rotatePiece(game, 1)) {
          sound.play('rotate', muted);
          renderBoardCanvas();
        }
      } else if (action === 'rotate-ccw') {
        if (rotatePiece(game, -1)) {
          sound.play('rotate', muted);
          renderBoardCanvas();
        }
      } else if (action === 'down') {
        const res = stepGravity(game);
        if (res.kind === 'moved') {
          score += 1;
          dropAccumulatorMs = 0;
          renderAll();
        } else {
          handlePostLockOutcome(res);
        }
      } else if (action === 'drop') {
        const prevPts = game.gamePoints;
        const res = hardDropPiece(game);
        const dropPts = Math.max(0, game.gamePoints - prevPts);
        if (dropPts > 0) {
          score += dropPts;
        }
        handlePostLockOutcome(res);
      } else if (action === 'hold') {
        if (holdActivePiece(game)) {
          sound.play('hold', muted);
          dropAccumulatorMs = 0;
          renderAll();
        }
      }
    }

    function resetBoard(nextPresetKey = presetKey) {
      if (destroyed || asking) return;
      presetKey = SPEED_PRESETS[nextPresetKey] ? nextPresetKey : 'standard';
      game = createTetrisGame({ presetKey });
      userPaused = false;
      dropAccumulatorMs = 0;
      resumeGraceMs = 200;
      effectFlash = null;
      music.stop();
      setStatus(
        `${game.preset.label} speed ready — complete rows to answer questions and clear them. Wrong answers brick rows!`,
        'neutral'
      );
      lastFrameMs = performance.now();
      renderAll(lastFrameMs);
      syncMusicState();
    }

    function toggleUserPause() {
      if (destroyed || asking || hostPaused || game.status !== 'playing') return;
      userPaused = !userPaused;
      lastFrameMs = performance.now();
      if (userPaused) {
        setStatus('Game paused — press P or Resume to continue.', 'neutral');
      } else {
        setStatus('Resumed! Complete rows to clear them and reset the drought clock.', 'neutral');
      }
      renderAll();
      syncMusicState();
    }

    function finishArcadeRun() {
      host.finishRun({
        score,
        bonusPoints,
        outcome: totalLinesCleared > 0 ? 'completed' : 'ended',
      });
    }

    let lastDroughtUiSec = -1;

    function tick(nowMs) {
      if (destroyed) return;
      rafId = window.requestAnimationFrame(tick);

      if (!lastFrameMs) {
        lastFrameMs = nowMs;
      }
      const dt = Math.min(120, Math.max(0, nowMs - lastFrameMs));
      lastFrameMs = nowMs;

      if (!isEffectivelyPaused() && game.status === 'playing') {
        if (resumeGraceMs > 0) {
          resumeGraceMs = Math.max(0, resumeGraceMs - dt);
        } else {
          // Advance drought timer during active play
          const droughtTick = advanceDroughtClock(game, dt);
          if (droughtTick.triggered) {
            renderAll(nowMs);
            handleDroughtSurprise();
            return;
          }

          // Gravity step
          dropAccumulatorMs += dt;
          const intervalMs = computeDropIntervalMs(game.preset, game.level);
          if (dropAccumulatorMs >= intervalMs) {
            dropAccumulatorMs -= intervalMs;
            const res = stepGravity(game);
            if (res.kind !== 'moved') {
              handlePostLockOutcome(res);
              return;
            }
          }

          // Refresh drought meter UI at ~4Hz / second tick without thrashing DOM every frame
          const secBucket = Math.floor(game.droughtElapsedMs / 250);
          if (secBucket !== lastDroughtUiSec) {
            lastDroughtUiSec = secBucket;
            const drought = getDroughtStatus(game);
            if (droughtBoxEl) droughtBoxEl.dataset.level = drought.level;
            if (droughtLabelEl) droughtLabelEl.textContent = drought.label;
            if (droughtBarEl) {
              droughtBarEl.style.transform = `scaleX(${drought.displayProgress.toFixed(3)})`;
            }
            if (droughtMetaEl) {
              droughtMetaEl.textContent = `${drought.elapsedSec}s · ${drought.piecesSinceClear} ${drought.piecesSinceClear === 1 ? 'piece' : 'pieces'} since clear`;
            }
          }
        }
      }

      renderBoardCanvas(nowMs);
    }

    function onWindowKeyDown(e) {
      if (destroyed || asking || hostPaused) return;
      const tag = String(e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key;
      if (key === 'p' || key === 'P') {
        e.preventDefault();
        toggleUserPause();
        return;
      }
      if (userPaused || game.status !== 'playing') return;

      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        e.preventDefault();
        syncMusicState();
        performAction('left');
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        e.preventDefault();
        syncMusicState();
        performAction('right');
      } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
        e.preventDefault();
        syncMusicState();
        performAction('down');
      } else if (key === 'ArrowUp' || key === 'x' || key === 'X' || key === 'w' || key === 'W') {
        e.preventDefault();
        syncMusicState();
        performAction('rotate-cw');
      } else if (key === 'z' || key === 'Z') {
        e.preventDefault();
        syncMusicState();
        performAction('rotate-ccw');
      } else if (key === ' ' || e.code === 'Space') {
        e.preventDefault();
        syncMusicState();
        performAction('drop');
      } else if (key === 'c' || key === 'C' || key === 'Shift') {
        e.preventDefault();
        syncMusicState();
        performAction('hold');
      }
    }

    function onPresetClick(e) {
      const next = e.currentTarget?.dataset?.ttPreset;
      e.currentTarget?.blur?.();
      if (!next) return;
      resetBoard(next);
    }

    function onPauseClick(e) {
      e.currentTarget?.blur?.();
      toggleUserPause();
    }

    function onMusicClick(e) {
      e.currentTarget?.blur?.();
      if (muted) {
        muted = false;
        musicEnabled = true;
      } else {
        musicEnabled = !musicEnabled;
      }
      renderHud();
      syncMusicState();
    }

    function onMuteClick(e) {
      e.currentTarget?.blur?.();
      muted = !muted;
      renderHud();
      syncMusicState();
    }

    function onNewGameClick(e) {
      e.currentTarget?.blur?.();
      resetBoard(presetKey);
    }

    function onRulesToggleClick(e) {
      e.currentTarget?.blur?.();
      rulesOpen = !rulesOpen;
      if (rulesPanelEl) rulesPanelEl.hidden = !rulesOpen;
      if (rulesToggleBtn) {
        rulesToggleBtn.setAttribute('aria-expanded', rulesOpen ? 'true' : 'false');
        rulesToggleBtn.classList.toggle('is-active', rulesOpen);
      }
      fitBoardToViewport();
    }

    function onTouchActionClick(e) {
      e.currentTarget?.blur?.();
      syncMusicState();
      const act = e.currentTarget?.dataset?.ttAct;
      if (act) performAction(act);
    }

    presetButtons.forEach((btn) => btn.addEventListener('click', onPresetClick));
    pauseBtn?.addEventListener('click', onPauseClick);
    resumeBtn?.addEventListener('click', onPauseClick);
    musicBtn?.addEventListener('click', onMusicClick);
    muteBtn?.addEventListener('click', onMuteClick);
    newGameBtn?.addEventListener('click', onNewGameClick);
    rulesToggleBtn?.addEventListener('click', onRulesToggleClick);
    touchButtons.forEach((btn) => btn.addEventListener('click', onTouchActionClick));
    window.addEventListener('keydown', onWindowKeyDown);

    return {
      start() {
        hostPaused = false;
        lastFrameMs = performance.now();
        renderAll(lastFrameMs);
        syncMusicState();
        if (rafId === null) {
          rafId = window.requestAnimationFrame(tick);
        }
      },
      pause() {
        hostPaused = true;
        if (arenaEl) arenaEl.dataset.ttPaused = 'true';
        syncMusicState();
      },
      resume() {
        if (destroyed) return;
        hostPaused = false;
        lastFrameMs = performance.now();
        if (arenaEl) arenaEl.dataset.ttPaused = isEffectivelyPaused() ? 'true' : 'false';
        syncMusicState();
      },
      resize() {
        fitBoardToViewport();
      },
      endRun() {
        return {
          score,
          bonusPoints,
          bestStreak,
          linesCleared: totalLinesCleared,
          rowsBricked: totalRowsBricked,
          questionsAnswered,
        };
      },
      destroy() {
        destroyed = true;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        presetButtons.forEach((btn) => btn.removeEventListener('click', onPresetClick));
        pauseBtn?.removeEventListener('click', onPauseClick);
        resumeBtn?.removeEventListener('click', onPauseClick);
        musicBtn?.removeEventListener('click', onMusicClick);
        muteBtn?.removeEventListener('click', onMuteClick);
        newGameBtn?.removeEventListener('click', onNewGameClick);
        rulesToggleBtn?.removeEventListener('click', onRulesToggleClick);
        touchButtons.forEach((btn) => btn.removeEventListener('click', onTouchActionClick));
        window.removeEventListener('keydown', onWindowKeyDown);
        music.stop();
        sound.destroy();
        stageEl.innerHTML = '';
      },
    };
  },
};
