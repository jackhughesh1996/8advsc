/**
 * Icy Tower — Question-Gated Vertical Climber Plug-In for the Science Arcade
 *
 * Rules:
 *  - Run, build horizontal speed, wall-bounce, and chain multi-floor combo leaps
 *    up a vertical rising tower.
 *  - Every 15 floors ends in a sealed Level Gate with 1–3 locks (Relaxed / Standard / Fast).
 *  - Reaching the Level Gate pauses the tower safely and opens the shared SRS Question Terminal:
 *      • Each correct answer permanently breaks 1 gate lock.
 *      • Breaking all locks shatters the gate, awards a Level Clear bonus, and unlocks
 *        the next tower level with a new biome, platform mechanics, and scroll speed.
 *      • Missing a question keeps the remaining lock(s) sealed and safely bounces the climber
 *        down 4 floors so they must climb back up to finish unlocking the level.
 */

import { escapeHtml } from '../../elements-and-compounds/assets/modal.js';
import {
  TOWER_WIDTH,
  TOWER_HEIGHT,
  WALL_WIDTH,
  PLAY_LEFT,
  PLAY_RIGHT,
  PLAY_WIDTH,
  PLATFORM_HEIGHT,
  FLOORS_PER_LEVEL,
  PLAYER_WIDTH,
  PLAYER_HEIGHT,
  MAX_RUN_SPEED,
  SPEED_PRESETS,
  SPEED_PRESET_ORDER,
  createIcyTowerGame,
  stepIcyTower,
  resolveGateQuestions,
  getLevelProgress,
  getThemeForLevel,
  getFloorWorldY,
  getComboRankLabel,
} from './icy-tower-engine.js';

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

  function playTone({ freq, endFreq = null, duration = 0.08, type = 'sine', gain = 0.045, delay = 0 }) {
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
    play(cue, muted) {
      if (muted) return;
      if (cue === 'jump') {
        playTone({ freq: 290, endFreq: 520, duration: 0.085, type: 'triangle', gain: 0.04 });
      } else if (cue === 'super_jump') {
        playTone({ freq: 370, endFreq: 760, duration: 0.13, type: 'triangle', gain: 0.05 });
        playTone({ freq: 560, endFreq: 980, duration: 0.11, type: 'sine', gain: 0.032, delay: 0.04 });
      } else if (cue === 'wall_bounce') {
        playTone({ freq: 440, endFreq: 690, duration: 0.075, type: 'triangle', gain: 0.045 });
      } else if (cue === 'land') {
        playTone({ freq: 165, endFreq: 110, duration: 0.04, type: 'sine', gain: 0.025 });
      } else if (cue === 'combo') {
        playTone({ freq: 587.33, duration: 0.08, type: 'triangle', gain: 0.05, delay: 0 });
        playTone({ freq: 783.99, duration: 0.11, type: 'triangle', gain: 0.05, delay: 0.06 });
      } else if (cue === 'crumble') {
        playTone({ freq: 190, endFreq: 85, duration: 0.12, type: 'sawtooth', gain: 0.03 });
      } else if (cue === 'gate_reached') {
        playTone({ freq: 440, duration: 0.09, type: 'triangle', gain: 0.05, delay: 0 });
        playTone({ freq: 554.37, duration: 0.11, type: 'triangle', gain: 0.05, delay: 0.08 });
      } else if (cue === 'level_unlocked') {
        playTone({ freq: 523.25, duration: 0.09, type: 'triangle', gain: 0.055, delay: 0 });
        playTone({ freq: 659.25, duration: 0.09, type: 'triangle', gain: 0.055, delay: 0.08 });
        playTone({ freq: 783.99, duration: 0.1, type: 'triangle', gain: 0.055, delay: 0.16 });
        playTone({ freq: 1046.5, duration: 0.22, type: 'triangle', gain: 0.06, delay: 0.24 });
      } else if (cue === 'gate_locked') {
        playTone({ freq: 240, endFreq: 120, duration: 0.2, type: 'sawtooth', gain: 0.048 });
      } else if (cue === 'gameover') {
        playTone({ freq: 340, endFreq: 110, duration: 0.34, type: 'sawtooth', gain: 0.05 });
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

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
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
  ctx.strokeStyle = locked ? '#fef3c7' : 'rgba(148, 163, 184, 0.5)';
  ctx.fillStyle = locked ? '#f59e0b' : 'rgba(51, 65, 85, 0.55)';
  ctx.lineWidth = 2;

  // Shackle
  ctx.beginPath();
  if (locked) {
    ctx.arc(0, -4, 4.5, Math.PI, 0, false);
    ctx.lineTo(4.5, 0);
    ctx.moveTo(-4.5, -4);
    ctx.lineTo(-4.5, 0);
  } else {
    ctx.arc(2.5, -5.5, 4.5, Math.PI * 1.05, Math.PI * 0.05, false);
  }
  ctx.stroke();

  // Body
  drawRoundedRect(ctx, -6.5, -0.5, 13, 10, 2.5);
  ctx.fill();
  ctx.stroke();

  if (locked) {
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.arc(0, 4.2, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export const icyTowerPlugin = {
  id: 'icy-tower',
  title: 'Icy Tower',
  tagline:
    'Climb 15 icy floors per level using momentum jumps and wall bounces. Answer spaced-practice questions at each Level Gate to unlock the next level.',
  genre: 'Vertical Climber',
  badge: 'Level Gates · Combos',
  controlsHint: '← → / A D move · Space / ↑ jump',

  create({ stageEl, host }) {
    let destroyed = false;
    let hostPaused = false;
    let userPaused = false;
    let asking = false;
    let muted = false;
    let presetKey = 'standard';

    let game = createIcyTowerGame({ presetKey });

    // Cumulative arcade session metrics across runs
    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let bestFloorOverall = 0;
    let bestLevelOverall = 1;
    let totalLevelsCleared = 0;
    let questionsAnswered = 0;
    let lastGamePointsSynced = 0;

    let statusTone = 'neutral';
    let statusMessage =
      'Build horizontal speed to jump higher and bounce off walls. Reach Floor 15 to unlock the Level 1 Gate!';

    // Input state
    const keys = {
      left: false,
      right: false,
      jumpHeld: false,
      jumpJustPressed: false,
    };

    // Frame timing, visual particles, floating popups, snow & grace timer
    let rafId = null;
    let lastFrameMs = 0;
    let scrollFreezeSec = 0; // brief grace pause on camera scroll after gate modal closes
    let screenShakeSec = 0;
    let bannerFlash = null; // { title, subtitle, color, timer, maxTimer }

    const particles = [];
    const popups = [];

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const snowMotes = Array.from({ length: prefersReducedMotion ? 10 : 28 }, (_, i) => ({
      x: PLAY_LEFT + ((i * 53) % PLAY_WIDTH),
      y: (i * 71) % TOWER_HEIGHT,
      r: 1.1 + (i % 3) * 0.65,
      speed: 14 + (i % 5) * 6,
      drift: ((i % 2 === 0 ? 1 : -1) * (5 + (i % 4) * 3)),
    }));

    const sound = createSoundPlayer();

    stageEl.innerHTML = `
      <div class="it-arena" data-it-arena>
        <div class="it-toolbar" data-it-toolbar>
          <div class="it-control-group" role="group" aria-label="Tower speed and gate locks">
            ${SPEED_PRESET_ORDER.map((key) => {
              const p = SPEED_PRESETS[key];
              return `<button type="button" class="it-seg-btn" data-it-preset="${key}" aria-pressed="${key === presetKey ? 'true' : 'false'}">${escapeHtml(p.label)}</button>`;
            }).join('')}
          </div>

          <div class="it-telemetry" aria-live="polite">
            <span class="it-metric">
              <span class="it-metric-label">Level</span>
              <strong class="ft-tabular" data-it-level>1</strong>
            </span>
            <span class="it-sep" aria-hidden="true">·</span>
            <span class="it-metric">
              <span class="it-metric-label">Floor</span>
              <strong class="ft-tabular" data-it-floor>0 / 15</strong>
            </span>
            <span class="it-sep" aria-hidden="true">·</span>
            <span class="it-metric">
              <span class="it-metric-label">Best</span>
              <strong class="ft-tabular" data-it-best-floor>0</strong>
            </span>
            <span class="it-sep" aria-hidden="true">·</span>
            <span class="it-metric it-metric-locks" data-it-locks-wrap>
              <span class="it-metric-label">Gate Locks</span>
              <strong class="ft-tabular" data-it-locks>2 left</strong>
            </span>
          </div>

          <div class="it-toolbar-actions">
            <button type="button" class="sp-hud-btn" data-it-pause aria-pressed="false">Pause</button>
            <button type="button" class="sp-hud-btn" data-it-mute aria-pressed="false">Sound On</button>
            <button type="button" class="sp-hud-btn" data-it-new-game>New Climb</button>
            <button type="button" class="sp-hud-btn" data-it-rules-toggle aria-expanded="false">Rules</button>
          </div>
        </div>

        <div class="sp-rules-popover it-rules-panel" data-it-rules-panel hidden>
          <p><strong>Super Jumps:</strong> Build horizontal speed before jumping, or bounce off stone walls mid-air to leap 2–4 floors at once.</p>
          <p><strong>Level Gates:</strong> Every 15th floor is sealed. Each correct answer breaks 1 lock; missed answers bounce you 4 floors down while broken locks stay broken.</p>
          <p><strong>Controls:</strong> <kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd> run · <kbd>Space</kbd>/<kbd>↑</kbd>/<kbd>W</kbd> jump · <kbd>P</kbd> pause</p>
        </div>

        <div class="it-status-bar" data-it-status-bar data-tone="neutral" role="status" aria-live="polite"></div>

        <div class="it-outcome-banner" data-it-outcome-banner hidden></div>

        <div class="it-stage-layout">
          <div class="it-tower-col">
            <div class="it-board-frame" data-it-board-frame>
              <canvas
                class="it-board-canvas"
                data-it-canvas
                width="${TOWER_WIDTH}"
                height="${TOWER_HEIGHT}"
                aria-label="Icy Tower vertical climbing arena"
              ></canvas>
              <div class="it-pause-overlay" data-it-pause-overlay hidden>
                <p class="it-pause-title">Paused</p>
                <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-it-resume-btn>Resume</button>
              </div>
            </div>

            <div class="it-touch-controls" data-it-touch-controls role="group" aria-label="Icy Tower controls">
              <button type="button" class="pilot-btn pilot-btn-sm it-ctrl-btn" data-it-hold="left" aria-label="Move left">← Left</button>
              <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm it-ctrl-btn" data-it-hold="jump" aria-label="Jump">↑ Jump</button>
              <button type="button" class="pilot-btn pilot-btn-sm it-ctrl-btn" data-it-hold="right" aria-label="Move right">Right →</button>
            </div>
          </div>

          <aside class="it-sidebar" aria-label="Level progress, momentum and tower status">
            <div class="it-side-section">
              <div class="it-side-head">
                <span class="it-side-title" data-it-biome-name>Frost Courtyard</span>
                <strong class="it-side-badge ft-tabular" data-it-level-chip>Level 1</strong>
              </div>
              <p class="it-side-desc" data-it-biome-sub>Sturdy snow-capped ledges</p>
              <div class="it-meter-track" aria-hidden="true">
                <div class="it-meter-fill it-meter-climb" data-it-climb-bar style="transform: scaleX(0);"></div>
              </div>
              <p class="it-side-meta ft-tabular" data-it-climb-meta>Floor 0 of 15 to Level 1 Gate</p>
            </div>

            <div class="it-side-section">
              <div class="it-side-head">
                <span class="it-side-title">Momentum &amp; Combo</span>
                <strong class="it-combo-state ft-tabular" data-it-combo-label>Ready</strong>
              </div>
              <div class="it-meter-track" aria-hidden="true">
                <div class="it-meter-fill it-meter-speed" data-it-speed-bar style="transform: scaleX(0);"></div>
              </div>
              <p class="it-side-meta ft-tabular" data-it-combo-meta>Best combo: 0 floors</p>
            </div>

            <div class="it-side-section">
              <div class="it-side-head">
                <span class="it-side-title">Next Level Gate</span>
                <strong class="it-gate-state ft-tabular" data-it-gate-state>Sealed · 2 locks</strong>
              </div>
              <p class="it-side-meta" data-it-gate-note>Reach Floor 15 and answer 2 questions to unlock Level 2.</p>
            </div>
          </aside>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-it-arena]');
    const toolbarEl = stageEl.querySelector('[data-it-toolbar]');
    const presetButtons = Array.from(stageEl.querySelectorAll('[data-it-preset]'));
    const levelEl = stageEl.querySelector('[data-it-level]');
    const floorEl = stageEl.querySelector('[data-it-floor]');
    const bestFloorEl = stageEl.querySelector('[data-it-best-floor]');
    const locksEl = stageEl.querySelector('[data-it-locks]');
    const pauseBtn = stageEl.querySelector('[data-it-pause]');
    const muteBtn = stageEl.querySelector('[data-it-mute]');
    const newGameBtn = stageEl.querySelector('[data-it-new-game]');
    const rulesToggleBtn = stageEl.querySelector('[data-it-rules-toggle]');
    const rulesPanelEl = stageEl.querySelector('[data-it-rules-panel]');
    const statusBarEl = stageEl.querySelector('[data-it-status-bar]');
    const outcomeBannerEl = stageEl.querySelector('[data-it-outcome-banner]');
    const pauseOverlayEl = stageEl.querySelector('[data-it-pause-overlay]');
    const resumeBtn = stageEl.querySelector('[data-it-resume-btn]');
    const boardCanvas = stageEl.querySelector('[data-it-canvas]');
    const touchControlsEl = stageEl.querySelector('[data-it-touch-controls]');
    const touchButtons = Array.from(stageEl.querySelectorAll('[data-it-hold]'));

    const biomeNameEl = stageEl.querySelector('[data-it-biome-name]');
    const levelChipEl = stageEl.querySelector('[data-it-level-chip]');
    const biomeSubEl = stageEl.querySelector('[data-it-biome-sub]');
    const climbBarEl = stageEl.querySelector('[data-it-climb-bar]');
    const climbMetaEl = stageEl.querySelector('[data-it-climb-meta]');
    const comboLabelEl = stageEl.querySelector('[data-it-combo-label]');
    const speedBarEl = stageEl.querySelector('[data-it-speed-bar]');
    const comboMetaEl = stageEl.querySelector('[data-it-combo-meta]');
    const gateStateEl = stageEl.querySelector('[data-it-gate-state]');
    const gateNoteEl = stageEl.querySelector('[data-it-gate-note]');

    let rulesOpen = false;

    function fitTowerToViewport() {
      if (!boardCanvas || !stageEl) return;
      const stageH = stageEl.clientHeight || window.innerHeight - 64;
      const stageW = stageEl.clientWidth || window.innerWidth - 32;
      const toolbarH = toolbarEl?.offsetHeight || 44;
      const statusH = statusBarEl?.offsetHeight || 34;
      const outcomeH = outcomeBannerEl && !outcomeBannerEl.hidden ? outcomeBannerEl.offsetHeight + 10 : 0;
      const rulesH = rulesPanelEl && !rulesPanelEl.hidden ? rulesPanelEl.offsetHeight + 10 : 0;
      const touchH =
        touchControlsEl && window.getComputedStyle(touchControlsEl).display !== 'none'
          ? (touchControlsEl.offsetHeight || 48) + 12
          : 0;
      const availH = Math.max(300, stageH - toolbarH - statusH - outcomeH - rulesH - touchH - 44);
      const isStacked = stageW <= 780;
      const maxBoardW = isStacked ? Math.max(220, stageW - 36) : Math.max(240, stageW - 310);
      const boardH = Math.floor(Math.min(availH, (maxBoardW * 4) / 3, 760));
      boardCanvas.style.setProperty('--it-board-h', `${boardH}px`);
    }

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

    const ctx = configureHiDpiCanvas(boardCanvas, TOWER_WIDTH, TOWER_HEIGHT);

    function isEffectivelyPaused() {
      return hostPaused || userPaused || asking;
    }

    function clearHeldKeys() {
      keys.left = false;
      keys.right = false;
      keys.jumpHeld = false;
      keys.jumpJustPressed = false;
      touchButtons.forEach((btn) => btn.classList.remove('is-held'));
    }

    function setStatus(text, tone = 'neutral') {
      statusMessage = text;
      statusTone = tone;
    }

    function syncGamePointsIntoScore() {
      const delta = Math.max(0, game.gamePoints - lastGamePointsSynced);
      if (delta > 0) {
        score += delta;
        lastGamePointsSynced = game.gamePoints;
      }
    }

    function syncHostHud() {
      syncGamePointsIntoScore();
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

    function spawnParticles(worldX, worldY, count, color, speed = 150) {
      if (prefersReducedMotion) return;
      const cap = Math.min(count, 24);
      for (let i = 0; i < cap; i += 1) {
        const angle = (Math.PI * 2 * i) / cap + Math.random() * 0.5;
        const mag = speed * (0.45 + Math.random() * 0.75);
        particles.push({
          x: worldX,
          y: worldY,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag + 40,
          r: 2 + Math.random() * 2.4,
          color,
          life: 0.42 + Math.random() * 0.28,
          maxLife: 0.7,
        });
      }
    }

    function spawnPopup(worldX, worldY, text, color = '#fef08a') {
      popups.push({
        x: worldX,
        y: worldY,
        text,
        color,
        life: 1.05,
        maxLife: 1.05,
      });
    }

    function worldToScreenY(worldY) {
      return TOWER_HEIGHT - (worldY - game.cameraY);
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
        <div class="it-outcome-copy">
          <strong>Fell Off the Tower — Climb Over</strong>
          <span class="ft-tabular">
            Reached Level ${game.level} · Floor ${game.highestFloor} · ${game.levelsCleared} ${game.levelsCleared === 1 ? 'level' : 'levels'} unlocked · Best combo ${game.bestCombo} floors
          </span>
        </div>
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-it-play-again>Play Again</button>
          <button type="button" class="pilot-btn pilot-btn-sm" data-it-end-run>End Run</button>
        </div>
      `;

      outcomeBannerEl.querySelector('[data-it-play-again]')?.addEventListener('click', () => {
        resetClimb(presetKey);
      });
      outcomeBannerEl.querySelector('[data-it-end-run]')?.addEventListener('click', () => {
        finishArcadeRun();
      });
    }

    function renderHud() {
      if (destroyed) return;

      bestFloorOverall = Math.max(bestFloorOverall, game.highestFloor);
      bestLevelOverall = Math.max(bestLevelOverall, game.level);

      for (const btn of presetButtons) {
        const active = btn.dataset.itPreset === presetKey;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      }

      const prog = getLevelProgress(game);

      if (levelEl) levelEl.textContent = String(game.level);
      if (floorEl) floorEl.textContent = `${game.currentFloor} / ${game.gateFloor}`;
      if (bestFloorEl) bestFloorEl.textContent = String(bestFloorOverall);
      if (locksEl) {
        locksEl.textContent = `${game.gateLocksRemaining} left`;
      }

      if (pauseBtn) {
        pauseBtn.textContent = userPaused ? 'Resume' : 'Pause';
        pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
        pauseBtn.disabled = game.status === 'gameover' || asking;
      }

      if (pauseOverlayEl) {
        pauseOverlayEl.hidden = !(userPaused && game.status === 'playing' && !asking);
      }

      if (muteBtn) {
        muteBtn.textContent = muted ? 'Sound Off' : 'Sound On';
        muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      }

      if (statusBarEl) {
        statusBarEl.textContent = statusMessage;
        statusBarEl.dataset.tone = statusTone;
      }

      if (biomeNameEl) biomeNameEl.textContent = prog.theme.name;
      if (levelChipEl) levelChipEl.textContent = `Level ${game.level}`;
      if (biomeSubEl) biomeSubEl.textContent = prog.theme.subtitle;
      if (climbBarEl) {
        climbBarEl.style.transform = `scaleX(${prog.pct.toFixed(3)})`;
      }
      if (climbMetaEl) {
        const floorsLeft = Math.max(0, game.gateFloor - game.currentFloor);
        climbMetaEl.textContent =
          floorsLeft === 0
            ? `At Level ${game.level} Gate!`
            : `${floorsLeft} ${floorsLeft === 1 ? 'floor' : 'floors'} to Level ${game.level} Gate (Floor ${game.gateFloor})`;
      }

      if (comboLabelEl) {
        if (game.comboCount >= 2) {
          comboLabelEl.textContent = `${getComboRankLabel(game.comboCount)} (${game.comboCount})`;
          comboLabelEl.dataset.active = 'true';
        } else {
          const speedPct = Math.round((Math.abs(game.player.vx) / MAX_RUN_SPEED) * 100);
          comboLabelEl.textContent = speedPct >= 65 ? 'Super Jump!' : `${speedPct}% speed`;
          comboLabelEl.dataset.active = 'false';
        }
      }
      if (speedBarEl) {
        const speedRatio = Math.min(1, Math.abs(game.player.vx) / MAX_RUN_SPEED);
        speedBarEl.style.transform = `scaleX(${speedRatio.toFixed(3)})`;
      }
      if (comboMetaEl) {
        comboMetaEl.textContent = `Best combo: ${game.bestCombo} floors · Levels cleared: ${totalLevelsCleared}`;
      }

      if (gateStateEl) {
        gateStateEl.textContent = `Sealed · ${game.gateLocksRemaining} ${game.gateLocksRemaining === 1 ? 'lock' : 'locks'}`;
      }
      if (gateNoteEl) {
        gateNoteEl.textContent = `Reach Floor ${game.gateFloor} and answer ${game.gateLocksRemaining} ${game.gateLocksRemaining === 1 ? 'question' : 'questions'} correctly to unlock Level ${game.level + 1}.`;
      }

      if (arenaEl) {
        arenaEl.dataset.itStatus = game.status;
        arenaEl.dataset.itCurrentLevel = String(game.level);
        arenaEl.dataset.itFloorNum = String(game.currentFloor);
        arenaEl.dataset.itOnGround = game.player.onGround ? 'true' : 'false';
        arenaEl.dataset.itPaused = isEffectivelyPaused() ? 'true' : 'false';
        const nextPlat = game.platforms.find((pl) => pl.floor === game.currentFloor + 1);
        if (nextPlat) {
          const targetX = nextPlat.x + nextPlat.width / 2;
          const dx = targetX - game.player.x;
          arenaEl.dataset.itSteer = Math.abs(dx) < 28 ? 'align' : dx > 0 ? 'right' : 'left';
        }
      }

      renderOutcomeBanner();
      syncHostHud();
    }

    function drawTowerBackdrop(theme) {
      // Sky / tower interior vertical gradient
      const grad = ctx.createLinearGradient(0, 0, 0, TOWER_HEIGHT);
      grad.addColorStop(0, theme.skyTop);
      grad.addColorStop(1, theme.skyBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, TOWER_WIDTH, TOWER_HEIGHT);

      // Parallax gothic stone arches in background
      const parallaxY = ((game.cameraY * 0.35) % 140 + 140) % 140;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.lineWidth = 1.5;
      for (let sy = -140 + parallaxY; sy < TOWER_HEIGHT + 140; sy += 140) {
        for (const cx of [PLAY_LEFT + PLAY_WIDTH * 0.27, PLAY_LEFT + PLAY_WIDTH * 0.73]) {
          ctx.beginPath();
          ctx.arc(cx, sy + 28, 26, Math.PI, 0, false);
          ctx.lineTo(cx + 26, sy + 92);
          ctx.lineTo(cx - 26, sy + 92);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // Subtle snow motes drifting in shaft
      ctx.fillStyle = 'rgba(226, 244, 255, 0.34)';
      for (const m of snowMotes) {
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawTowerWalls(theme) {
      const brickH = 28;
      const offsetY = ((game.cameraY) % brickH + brickH) % brickH;

      for (const side of ['left', 'right']) {
        const wx = side === 'left' ? 0 : PLAY_RIGHT;
        ctx.fillStyle = theme.wallBase;
        ctx.fillRect(wx, 0, WALL_WIDTH, TOWER_HEIGHT);

        // Staggered stone brick courses
        ctx.strokeStyle = theme.wallBrick;
        ctx.lineWidth = 1.5;
        let rowIdx = Math.floor(game.cameraY / brickH);
        for (let y = TOWER_HEIGHT + offsetY; y > -brickH; y -= brickH) {
          ctx.beginPath();
          ctx.moveTo(wx, y);
          ctx.lineTo(wx + WALL_WIDTH, y);
          const seamX = rowIdx % 2 === 0 ? wx + WALL_WIDTH * 0.45 : wx + WALL_WIDTH * 0.68;
          ctx.moveTo(seamX, y);
          ctx.lineTo(seamX, y - brickH);
          ctx.stroke();
          rowIdx += 1;
        }

        // Inner bevel frost trim
        ctx.fillStyle = theme.wallHighlight;
        const trimX = side === 'left' ? WALL_WIDTH - 3 : PLAY_RIGHT;
        ctx.fillRect(trimX, 0, 3, TOWER_HEIGHT);
      }
    }

    function drawPlatform(plat, nowMs) {
      if (plat.crumbleState === 'broken') return;
      const sy = worldToScreenY(plat.y);
      if (sy < -40 || sy > TOWER_HEIGHT + 40) return;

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

        // Golden-trimmed stone gate slab
        ctx.fillStyle = isClearedGate ? '#14532d' : '#78350f';
        ctx.fillRect(px, py, pw, ph + 4);
        ctx.fillStyle = isClearedGate ? '#22c55e' : '#f59e0b';
        ctx.fillRect(px, py, pw, 4);
        ctx.strokeStyle = isClearedGate ? '#86efac' : '#fde68a';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph + 3);

        // Etched label on the gate floor
        ctx.fillStyle = '#fefce8';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          isClearedGate
            ? `LEVEL ${plat.level} CLEARED`
            : `LEVEL ${plat.level} GATE · FLOOR ${plat.floor}`,
          px + pw / 2,
          py + ph / 2 + 2
        );

        // Sealed glowing frost/gold barrier above the gate floor
        if (isLocked) {
          const pulse = prefersReducedMotion ? 0.55 : 0.45 + 0.25 * Math.sin(nowMs * 0.006);
          const beamTop = py - 50;
          const beamGrad = ctx.createLinearGradient(0, beamTop, 0, py);
          beamGrad.addColorStop(0, 'rgba(245, 158, 11, 0)');
          beamGrad.addColorStop(0.5, `rgba(245, 158, 11, ${(pulse * 0.34).toFixed(2)})`);
          beamGrad.addColorStop(1, `rgba(251, 191, 36, ${(pulse * 0.55).toFixed(2)})`);
          ctx.fillStyle = beamGrad;
          ctx.fillRect(px, beamTop, pw, 50);

          // Horizontal laser/seal line
          ctx.strokeStyle = `rgba(253, 224, 71, ${(0.65 + pulse * 0.35).toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(px + 6, py - 24);
          ctx.lineTo(px + pw - 6, py - 24);
          ctx.stroke();
          ctx.setLineDash([]);

          // Lock glyphs representing total locks (broken vs remaining)
          const total = Math.max(1, game.gateLocksTotal);
          const broken = total - game.gateLocksRemaining;
          const spacing = 26;
          const startX = px + pw / 2 - ((total - 1) * spacing) / 2;
          for (let i = 0; i < total; i += 1) {
            drawLockGlyph(ctx, startX + i * spacing, py - 25, i >= broken);
          }
        }
        return;
      }

      if (plat.kind === 'ground') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(px, py, pw, ph + 8);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(px, py, pw, 4);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FLOOR 0 · TOWER BASE', px + pw / 2, py + ph / 2 + 3);
        return;
      }

      // Standard, Ice, Moving, Crumble ledges with distinct shape/pattern cues
      ctx.save();
      drawRoundedRect(ctx, px, py, pw, ph, 5);

      if (plat.kind === 'ice') {
        ctx.fillStyle = '#0284c7';
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        drawRoundedRect(ctx, px + 1, py + 1, pw - 2, 5, 3);
        ctx.fill();
        // Diagonal crystal gleam
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + 12, py + ph - 3);
        ctx.lineTo(px + 22, py + 3);
        ctx.moveTo(px + pw - 26, py + ph - 3);
        ctx.lineTo(px + pw - 16, py + 3);
        ctx.stroke();
      } else if (plat.kind === 'moving') {
        ctx.fillStyle = '#5b21b6';
        ctx.fill();
        ctx.fillStyle = '#c4b5fd';
        drawRoundedRect(ctx, px + 1, py + 1, pw - 2, 4, 2);
        ctx.fill();
        // Directional chevron cues so moving ledges are recognizable without hue alone
        ctx.fillStyle = '#ede9fe';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('◂  ▸', px + pw / 2, py + ph / 2 + 1.5);
      } else if (plat.kind === 'crumble') {
        ctx.fillStyle = plat.crumbleState === 'shaking' ? '#991b1b' : '#475569';
        ctx.fill();
        ctx.fillStyle = plat.crumbleState === 'shaking' ? '#fca5a5' : '#cbd5e1';
        drawRoundedRect(ctx, px + 1, py + 1, pw - 2, 4, 2);
        ctx.fill();
        // Jagged crack marks
        ctx.strokeStyle = plat.crumbleState === 'shaking' ? '#fef2f2' : '#1e293b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + pw * 0.32, py + 2);
        ctx.lineTo(px + pw * 0.36, py + 9);
        ctx.lineTo(px + pw * 0.3, py + ph - 1);
        ctx.moveTo(px + pw * 0.68, py + 2);
        ctx.lineTo(px + pw * 0.63, py + 10);
        ctx.lineTo(px + pw * 0.7, py + ph - 1);
        ctx.stroke();
      } else {
        // Classic stone ledge with crisp snow cap
        ctx.fillStyle = '#475569';
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        drawRoundedRect(ctx, px + 1, py + 1, pw - 2, 5, 3);
        ctx.fill();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Milestone floor badge every 5 floors
      if (plat.floor > 0 && plat.floor % 5 === 0) {
        ctx.fillStyle = '#0f172a';
        drawRoundedRect(ctx, px + pw / 2 - 14, py + 2, 28, 12, 3);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(plat.floor), px + pw / 2, py + 8.5);
      }

      ctx.restore();
    }

    function drawClimber() {
      const p = game.player;
      const sx = p.x;
      const sy = worldToScreenY(p.y); // bottom of feet

      ctx.save();
      ctx.translate(sx, sy - PLAYER_HEIGHT / 2);

      // Trailing scarf behind climber proportional to horizontal velocity
      const scarfDir = -Math.sign(p.vx || p.facing);
      const scarfLen = 10 + Math.min(16, Math.abs(p.vx) * 0.045);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.quadraticCurveTo(
        scarfDir * scarfLen * 0.6,
        -4 + Math.min(8, Math.max(-8, p.vy * 0.015)),
        scarfDir * scarfLen,
        2 + Math.min(10, Math.max(-6, p.vy * 0.02))
      );
      ctx.stroke();

      if (p.isSpinning && !prefersReducedMotion) {
        ctx.rotate(p.spinAngle);
      }
      ctx.scale(p.squashX, p.squashY);

      // Subtle glow ring while super-jumping / combo active
      if (p.isSpinning || game.comboCount >= 2) {
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, Math.PI * 2);
        ctx.fillStyle = game.comboCount >= 4 ? 'rgba(250, 204, 21, 0.22)' : 'rgba(56, 189, 248, 0.2)';
        ctx.fill();
      }

      // Parka torso (South Oakleigh green / teal alpine jacket)
      ctx.fillStyle = '#0f766e';
      drawRoundedRect(ctx, -10, -4, 20, 17, 6);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Scarf collar
      ctx.fillStyle = '#f59e0b';
      drawRoundedRect(ctx, -9, -5, 18, 4.5, 2);
      ctx.fill();

      // Head
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(0, -10, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Knit alpine beanie + pom-pom
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(0, -12, 8.5, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-8.5, -13, 17, 2.8);
      ctx.beginPath();
      ctx.arc(0, -21, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Eyes looking in facing direction
      const eyeShift = p.facing * 2.2;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-2.4 + eyeShift, -9.5, 1.4, 0, Math.PI * 2);
      ctx.arc(2.4 + eyeShift, -9.5, 1.4, 0, Math.PI * 2);
      ctx.fill();

      // Boots
      ctx.fillStyle = '#1e293b';
      const stepOffset = p.onGround && Math.abs(p.vx) > 25 ? Math.sin(game.elapsedSec * 22) * 2.5 : 0;
      drawRoundedRect(ctx, -8.5, 12 + stepOffset * 0.4, 6.5, 5, 2);
      ctx.fill();
      drawRoundedRect(ctx, 2, 12 - stepOffset * 0.4, 6.5, 5, 2);
      ctx.fill();

      ctx.restore();
    }

    function drawCanvas(nowMs = performance.now()) {
      if (!ctx) return;

      const theme = getThemeForLevel(game.level);
      ctx.save();

      if (screenShakeSec > 0 && !prefersReducedMotion) {
        const mag = Math.min(5, screenShakeSec * 18);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      drawTowerBackdrop(theme);
      drawTowerWalls(theme);

      // Platforms
      for (const plat of game.platforms) {
        drawPlatform(plat, nowMs);
      }

      // Particles
      for (const pt of particles) {
        const sy = worldToScreenY(pt.y);
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(pt.x, sy, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Climber
      drawClimber();

      // Floating callout popups (combos, wall bounces, gate unlocks)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const pop of popups) {
        const sy = worldToScreenY(pop.y);
        const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '800 14px system-ui, -apple-system, sans-serif';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.lineWidth = 3.5;
        ctx.strokeText(pop.text, pop.x, sy);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, sy);
        ctx.restore();
      }

      // On-canvas compact top-right altitude & combo badge (unobtrusive)
      if (game.comboCount >= 2) {
        ctx.save();
        drawRoundedRect(ctx, PLAY_LEFT + 10, 10, 128, 30, 6);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '800 12px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${getComboRankLabel(game.comboCount)} ×${game.comboCount}`, PLAY_LEFT + 20, 25);
        ctx.restore();
      }

      // Top-right scroll grace indicator when safely paused after gate
      if (scrollFreezeSec > 0 && game.status === 'playing' && game.scrollStarted) {
        ctx.save();
        drawRoundedRect(ctx, PLAY_RIGHT - 134, 10, 124, 24, 5);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        ctx.font = '600 11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('READY TO CLIMB', PLAY_RIGHT - 72, 22);
        ctx.restore();
      }

      // Celebratory Level Unlocked banner
      if (bannerFlash && bannerFlash.timer > 0) {
        const alpha = Math.min(1, bannerFlash.timer * 2.2);
        ctx.save();
        ctx.globalAlpha = alpha;
        drawRoundedRect(ctx, PLAY_LEFT + 28, 76, PLAY_WIDTH - 56, 62, 8);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fill();
        ctx.strokeStyle = bannerFlash.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = bannerFlash.color;
        ctx.font = '800 16px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(bannerFlash.title, TOWER_WIDTH / 2, 99);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        ctx.fillText(bannerFlash.subtitle, TOWER_WIDTH / 2, 121);
        ctx.restore();
      }

      // Subtle scrim on game over
      if (game.status === 'gameover') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
        ctx.fillRect(0, 0, TOWER_WIDTH, TOWER_HEIGHT);
      }

      ctx.restore();
    }

    function renderAll(nowMs = performance.now()) {
      renderHud();
      fitTowerToViewport();
      drawCanvas(nowMs);
    }

    async function handleLevelGate() {
      if (destroyed || asking || game.status !== 'gate_pending') return;
      const locksNeeded = Math.max(1, game.gateLocksRemaining);
      const currentLevel = game.level;

      asking = true;
      clearHeldKeys();
      sound.play('gate_reached', muted);
      setStatus(
        `Level ${currentLevel} Gate reached! Answer ${locksNeeded} ${locksNeeded === 1 ? 'question' : 'questions'} to unlock Level ${currentLevel + 1}.`,
        'warn'
      );
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: (idx, total) =>
            total > 1
              ? `Level ${currentLevel} Gate (Lock ${idx + 1} of ${total}) — Icy Tower`
              : `Level ${currentLevel} Gate — Icy Tower`,
          subtitle: (idx, total) =>
            buildQueueSubtitle(
              total > 1
                ? `Break lock ${idx + 1} of ${total} to enter Level ${currentLevel + 1}. Correct answers stay unlocked even if you miss one.`
                : `Answer correctly to shatter the Level ${currentLevel} Gate and advance to Level ${currentLevel + 1}.`
            ),
          count: locksNeeded,
        });

        if (destroyed) return;
        if (!Array.isArray(outcomes) || outcomes.length === 0) {
          renderAll();
          return;
        }

        for (const o of outcomes) {
          recordQuestionReward(o);
        }

        const gateY = getFloorWorldY(game.gateFloor);
        const res = resolveGateQuestions(game, outcomes);
        syncGamePointsIntoScore();

        if (res.kind === 'level_unlocked') {
          totalLevelsCleared += 1;
          bonusPoints += res.levelBonus;
          sound.play('level_unlocked', muted);
          spawnParticles(TOWER_WIDTH / 2, gateY + 12, 24, '#fde047', 210);
          spawnParticles(TOWER_WIDTH / 2, gateY + 12, 16, '#38bdf8', 170);
          spawnPopup(TOWER_WIDTH / 2, gateY + 46, `LEVEL ${res.nextLevel} UNLOCKED! +${res.levelBonus}`, '#fde047');
          bannerFlash = {
            title: `LEVEL ${res.nextLevel} — ${res.theme.name.toUpperCase()}`,
            subtitle: `${res.theme.subtitle} · +${res.levelBonus} level bonus pts`,
            color: '#4ade80',
            timer: 2.3,
            maxTimer: 2.3,
          };
          scrollFreezeSec = 1.25;
          setStatus(
            `Level ${res.clearedLevel} Gate unlocked (+${res.levelBonus} bonus pts)! Welcome to Level ${res.nextLevel}: ${res.theme.name}.`,
            'ok'
          );
        } else if (res.kind === 'gate_locked') {
          sound.play('gate_locked', muted);
          screenShakeSec = 0.22;
          spawnParticles(game.player.x, game.player.y + 16, 14, '#f87171', 140);
          spawnPopup(
            game.player.x,
            game.player.y + 44,
            `${res.locksRemaining} ${res.locksRemaining === 1 ? 'LOCK' : 'LOCKS'} LEFT`,
            '#fca5a5'
          );
          scrollFreezeSec = 1.2;
          const brokenNote =
            res.locksBroken > 0
              ? `You broke ${res.locksBroken} ${res.locksBroken === 1 ? 'lock' : 'locks'}! `
              : '';
          setStatus(
            `${brokenNote}Gate stays sealed (${res.locksRemaining} ${res.locksRemaining === 1 ? 'lock' : 'locks'} remaining) — bounced back to Floor ${res.recoveryFloor}. Climb back up to unlock Level ${game.level + 1}!`,
            'warn'
          );
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        clearHeldKeys();
        lastFrameMs = performance.now();
      }
    }

    function processEngineEvents(events) {
      for (const ev of events) {
        if (ev.type === 'jump') {
          sound.play('jump', muted);
          spawnParticles(ev.x, ev.y, 5, '#e0f2fe', 70);
        } else if (ev.type === 'super_jump') {
          sound.play('super_jump', muted);
          spawnParticles(ev.x, ev.y, 10, '#38bdf8', 110);
        } else if (ev.type === 'wall_bounce') {
          sound.play('wall_bounce', muted);
          spawnParticles(ev.x, ev.y, 10, '#7dd3fc', 125);
          spawnPopup(ev.x + (ev.side === 'left' ? 44 : -44), ev.y + 10, 'WALL BOUNCE!', '#7dd3fc');
        } else if (ev.type === 'land') {
          sound.play('land', muted);
          spawnParticles(ev.x, ev.y, 4, '#cbd5e1', 55);
        } else if (ev.type === 'crumble_break') {
          sound.play('crumble', muted);
          spawnParticles(ev.x, ev.y, 12, '#94a3b8', 110);
        } else if (ev.type === 'combo_hit') {
          sound.play('combo', muted);
          spawnPopup(ev.x, ev.y + 10, `${ev.label} +${ev.delta}`, '#fde047');
        } else if (ev.type === 'combo_cashout') {
          bonusPoints += ev.points;
          sound.play('combo', muted);
          spawnPopup(ev.x, ev.y + 22, `${ev.label} +${ev.points} pts`, '#4ade80');
        } else if (ev.type === 'gameover') {
          sound.play('gameover', muted);
          screenShakeSec = 0.25;
          setStatus(
            `Fell off the tower at Level ${ev.level} (Floor ${ev.highestFloor}). Hit Play Again to climb higher!`,
            'err'
          );
        }
      }
    }

    function resetClimb(nextPresetKey = presetKey) {
      if (destroyed || asking) return;
      presetKey = SPEED_PRESETS[nextPresetKey] ? nextPresetKey : 'standard';
      game = createIcyTowerGame({ presetKey });
      lastGamePointsSynced = 0;
      userPaused = false;
      scrollFreezeSec = 0;
      screenShakeSec = 0;
      bannerFlash = null;
      particles.length = 0;
      popups.length = 0;
      clearHeldKeys();
      const p = SPEED_PRESETS[presetKey];
      setStatus(
        `${p.label} tower ready — climb ${FLOORS_PER_LEVEL} floors and answer ${p.gateQuestions} ${p.gateQuestions === 1 ? 'question' : 'questions'} at the Level 1 Gate to advance!`,
        'neutral'
      );
      lastFrameMs = performance.now();
      renderAll(lastFrameMs);
    }

    function toggleUserPause() {
      if (destroyed || asking || hostPaused || game.status !== 'playing') return;
      userPaused = !userPaused;
      clearHeldKeys();
      lastFrameMs = performance.now();
      if (userPaused) {
        setStatus('Tower paused — press P or Resume to continue climbing.', 'neutral');
      } else {
        setStatus(`Resumed on Level ${game.level} (Floor ${game.currentFloor}).`, 'neutral');
      }
      renderAll();
    }

    function finishArcadeRun() {
      syncGamePointsIntoScore();
      host.finishRun({
        score,
        bonusPoints,
        outcome: totalLevelsCleared > 0 ? 'completed' : 'ended',
      });
    }

    let lastHudSyncBucket = -1;

    function tick(nowMs) {
      if (destroyed) return;
      rafId = window.requestAnimationFrame(tick);

      if (!lastFrameMs) lastFrameMs = nowMs;
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;

      // Ambient snow & particles update even gently when not hard-paused
      if (!isEffectivelyPaused()) {
        for (const m of snowMotes) {
          m.y += m.speed * dt;
          m.x += m.drift * dt;
          if (m.y > TOWER_HEIGHT) m.y = -4;
          if (m.x < PLAY_LEFT) m.x = PLAY_RIGHT;
          if (m.x > PLAY_RIGHT) m.x = PLAY_LEFT;
        }
        for (let i = particles.length - 1; i >= 0; i -= 1) {
          const pt = particles[i];
          pt.life -= dt;
          if (pt.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          pt.vy -= 420 * dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
        }
        for (let i = popups.length - 1; i >= 0; i -= 1) {
          const pop = popups[i];
          pop.life -= dt;
          if (pop.life <= 0) {
            popups.splice(i, 1);
            continue;
          }
          pop.y += 38 * dt;
        }
        if (screenShakeSec > 0) {
          screenShakeSec = Math.max(0, screenShakeSec - dt);
        }
        if (bannerFlash) {
          bannerFlash.timer -= dt;
          if (bannerFlash.timer <= 0) bannerFlash = null;
        }
      }

      if (!isEffectivelyPaused() && game.status === 'playing') {
        const savedScrollStarted = game.scrollStarted;
        if (scrollFreezeSec > 0) {
          scrollFreezeSec = Math.max(0, scrollFreezeSec - dt);
          // End grace early once player actively jumps to resume climbing
          if (keys.jumpJustPressed) {
            scrollFreezeSec = 0;
          } else {
            game.scrollStarted = false;
          }
        }

        const stepRes = stepIcyTower(game, dt, {
          left: keys.left,
          right: keys.right,
          jumpPressed: keys.jumpJustPressed,
          jumpHeld: keys.jumpHeld,
        });
        keys.jumpJustPressed = false;

        // Restore scrollStarted flag if temporarily frozen during post-gate grace
        if (scrollFreezeSec > 0 && savedScrollStarted) {
          game.scrollStarted = true;
        }

        if (stepRes.events.length > 0) {
          processEngineEvents(stepRes.events);
        }

        if (stepRes.status === 'gate_pending') {
          renderAll(nowMs);
          handleLevelGate();
          return;
        }
        if (stepRes.status === 'gameover') {
          renderAll(nowMs);
          return;
        }

        // Throttle HUD DOM updates to ~8Hz during smooth 60fps canvas animation
        const hudBucket = Math.floor(nowMs / 120);
        if (hudBucket !== lastHudSyncBucket) {
          lastHudSyncBucket = hudBucket;
          renderHud();
        }
      } else {
        keys.jumpJustPressed = false;
      }

      drawCanvas(nowMs);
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
        keys.left = true;
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        e.preventDefault();
        keys.right = true;
      } else if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (!keys.jumpHeld) {
          keys.jumpJustPressed = true;
        }
        keys.jumpHeld = true;
      }
    }

    function onWindowKeyUp(e) {
      const key = e.key;
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        keys.left = false;
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        keys.right = false;
      } else if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === ' ' || e.code === 'Space') {
        keys.jumpHeld = false;
      }
    }

    function onWindowBlur() {
      clearHeldKeys();
    }

    function onPresetClick(e) {
      const next = e.currentTarget?.dataset?.itPreset;
      e.currentTarget?.blur?.();
      if (!next) return;
      resetClimb(next);
    }

    function onPauseClick(e) {
      e.currentTarget?.blur?.();
      toggleUserPause();
    }

    function onMuteClick(e) {
      e.currentTarget?.blur?.();
      muted = !muted;
      renderHud();
    }

    function onNewGameClick(e) {
      e.currentTarget?.blur?.();
      resetClimb(presetKey);
    }

    function onRulesToggleClick(e) {
      e.currentTarget?.blur?.();
      rulesOpen = !rulesOpen;
      if (rulesPanelEl) rulesPanelEl.hidden = !rulesOpen;
      if (rulesToggleBtn) {
        rulesToggleBtn.setAttribute('aria-expanded', rulesOpen ? 'true' : 'false');
        rulesToggleBtn.classList.toggle('is-active', rulesOpen);
      }
      fitTowerToViewport();
    }

    function setTouchAction(act, isDown, btn) {
      if (btn) btn.classList.toggle('is-held', isDown);
      if (act === 'left') keys.left = isDown;
      else if (act === 'right') keys.right = isDown;
      else if (act === 'jump') {
        if (isDown && !keys.jumpHeld) keys.jumpJustPressed = true;
        keys.jumpHeld = isDown;
      }
    }

    const touchHandlers = [];
    for (const btn of touchButtons) {
      const act = btn.dataset.itHold;
      const onDown = (e) => {
        e.preventDefault();
        if (destroyed || asking || hostPaused || userPaused || game.status !== 'playing') return;
        setTouchAction(act, true, btn);
      };
      const onUp = () => setTouchAction(act, false, btn);
      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('pointerleave', onUp);
      touchHandlers.push({ btn, onDown, onUp });
    }

    presetButtons.forEach((btn) => btn.addEventListener('click', onPresetClick));
    pauseBtn?.addEventListener('click', onPauseClick);
    resumeBtn?.addEventListener('click', onPauseClick);
    muteBtn?.addEventListener('click', onMuteClick);
    newGameBtn?.addEventListener('click', onNewGameClick);
    rulesToggleBtn?.addEventListener('click', onRulesToggleClick);
    window.addEventListener('keydown', onWindowKeyDown);
    window.addEventListener('keyup', onWindowKeyUp);
    window.addEventListener('blur', onWindowBlur);

    return {
      start() {
        hostPaused = false;
        lastFrameMs = performance.now();
        renderAll(lastFrameMs);
        if (rafId === null) {
          rafId = window.requestAnimationFrame(tick);
        }
      },
      pause() {
        hostPaused = true;
        clearHeldKeys();
        if (arenaEl) arenaEl.dataset.itPaused = 'true';
      },
      resume() {
        if (destroyed) return;
        hostPaused = false;
        lastFrameMs = performance.now();
        if (arenaEl) arenaEl.dataset.itPaused = isEffectivelyPaused() ? 'true' : 'false';
      },
      resize() {
        fitTowerToViewport();
      },
      endRun() {
        syncGamePointsIntoScore();
        return {
          score,
          bonusPoints,
          bestStreak,
          highestFloor: bestFloorOverall,
          highestLevel: bestLevelOverall,
          levelsCleared: totalLevelsCleared,
          questionsAnswered,
        };
      },
      destroy() {
        destroyed = true;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        clearHeldKeys();
        presetButtons.forEach((btn) => btn.removeEventListener('click', onPresetClick));
        pauseBtn?.removeEventListener('click', onPauseClick);
        resumeBtn?.removeEventListener('click', onPauseClick);
        muteBtn?.removeEventListener('click', onMuteClick);
        newGameBtn?.removeEventListener('click', onNewGameClick);
        rulesToggleBtn?.removeEventListener('click', onRulesToggleClick);
        for (const h of touchHandlers) {
          h.btn.removeEventListener('pointerdown', h.onDown);
          h.btn.removeEventListener('pointerup', h.onUp);
          h.btn.removeEventListener('pointercancel', h.onUp);
          h.btn.removeEventListener('pointerleave', h.onUp);
        }
        window.removeEventListener('keydown', onWindowKeyDown);
        window.removeEventListener('keyup', onWindowKeyUp);
        window.removeEventListener('blur', onWindowBlur);
        sound.destroy();
        stageEl.innerHTML = '';
      },
    };
  },
};
