/**
 * Pac-Man — Classic Neon Arcade Plug-In for the Science Arcade
 *
 * Rules:
 *  - Navigate a symmetrical 28x31 neon arcade maze using Arrow keys, WASD,
 *    swipe gestures, or the touch D-pad with responsive turn buffering.
 *  - Power Pellets pause the maze to open the shared Question Terminal:
 *      • Correct -> Activates Frightened Mode (with streak time bonus) so you
 *        can chomp ghosts for 200 -> 400 -> 800 -> 1600 pt combos.
 *      • Wrong -> Pellet fizzles and ghosts Surge at 1.16x speed for 4s.
 *  - Each life includes 1 Rescue Shield: colliding with an active ghost opens
 *    a Ghost Rescue check to escape intact and repel nearby ghosts.
 *  - Clearing all dots triggers a Level Clear Bonus question for +500 x level
 *    points and +1 life (up to 4 max) before advancing to the next level.
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  DEFAULT_RADAR_CHECK_SEC,
  createPacmanGame,
  stepPacman,
  resolvePowerPelletOutcome,
  resolveGhostRescueOutcome,
  resolveLevelClearOutcome,
  resolveRadarCheckOutcome,
} from './pacman-engine.js';
import { createPacmanRenderer } from './pacman-renderer.js';

function resolveRadarCheckSec() {
  if (typeof window === 'undefined') return DEFAULT_RADAR_CHECK_SEC;
  try {
    const raw = new URLSearchParams(window.location.search).get('pmCheckSec');
    if (!raw) return DEFAULT_RADAR_CHECK_SEC;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 120) {
      return parsed;
    }
  } catch {
    // Ignore malformed query strings
  }
  return DEFAULT_RADAR_CHECK_SEC;
}

function createSoundPlayer() {
  let audioCtx = null;
  let wakaToggle = false;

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

  function playTone({ freq, endFreq = null, duration = 0.08, type = 'triangle', gain = 0.035, delay = 0 }) {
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
      amp.gain.exponentialRampToValueAtTime(gain, start + 0.006);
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
      if (cue === 'dot') {
        wakaToggle = !wakaToggle;
        playTone({
          freq: wakaToggle ? 460 : 340,
          endFreq: wakaToggle ? 540 : 410,
          duration: 0.045,
          type: 'triangle',
          gain: 0.022,
        });
      } else if (cue === 'power_pellet') {
        playTone({ freq: 520, endFreq: 880, duration: 0.14, type: 'sine', gain: 0.045 });
      } else if (cue === 'frightened_on') {
        playTone({ freq: 440, duration: 0.07, type: 'triangle', gain: 0.04, delay: 0 });
        playTone({ freq: 587, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0.06 });
        playTone({ freq: 784, duration: 0.12, type: 'triangle', gain: 0.045, delay: 0.12 });
      } else if (cue === 'surge') {
        playTone({ freq: 260, endFreq: 130, duration: 0.16, type: 'sawtooth', gain: 0.045 });
        playTone({ freq: 210, endFreq: 100, duration: 0.18, type: 'sawtooth', gain: 0.045, delay: 0.12 });
      } else if (cue === 'ghost_eaten') {
        playTone({ freq: 520, endFreq: 1120, duration: 0.14, type: 'square', gain: 0.032 });
      } else if (cue === 'fruit_eaten') {
        playTone({ freq: 659, duration: 0.07, type: 'triangle', gain: 0.045, delay: 0 });
        playTone({ freq: 987, duration: 0.12, type: 'triangle', gain: 0.045, delay: 0.06 });
      } else if (cue === 'rescue_ok') {
        playTone({ freq: 523, duration: 0.07, type: 'sine', gain: 0.045, delay: 0 });
        playTone({ freq: 659, duration: 0.08, type: 'sine', gain: 0.045, delay: 0.06 });
        playTone({ freq: 1046, duration: 0.14, type: 'sine', gain: 0.05, delay: 0.13 });
      } else if (cue === 'dying') {
        playTone({ freq: 440, endFreq: 110, duration: 0.45, type: 'sawtooth', gain: 0.045 });
      } else if (cue === 'level_clear') {
        playTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0 });
        playTone({ freq: 659.25, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0.07 });
        playTone({ freq: 783.99, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0.14 });
        playTone({ freq: 1046.5, duration: 0.18, type: 'triangle', gain: 0.05, delay: 0.21 });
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

export const pacmanPlugin = {
  id: 'pacman',
  title: 'Pac-Man',
  tagline:
    'Outsmart 4 neon ghosts across a classic arcade maze. Answer questions to charge Power Pellets, trigger Ghost Rescues, and earn Level Clear bonuses.',
  genre: 'Neon Maze Arcade',
  badge: 'Power Pellets · Rescue',
  controlsHint: 'Arrows / WASD move · Swipe',

  create({ stageEl, host }) {
    const radarCheckSec = resolveRadarCheckSec();
    let destroyed = false;
    let hostPaused = false;
    let userPaused = false;
    let asking = false;
    let muted = false;

    let game = createPacmanGame({ radarCheckSec });

    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let lastGamePointsSynced = 0;

    let pendingDir = null;
    let hasManualInput = false;

    let rafId = null;
    let lastFrameMs = 0;
    let screenShakeSec = 0;
    let wallFlashSec = 0;
    let bannerFlash = null;
    const particles = [];
    const popups = [];

    let srStatusMessage =
      'Pac-Man ready. Use arrow keys or WASD to clear dots and reach Power Pellets.';

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sound = createSoundPlayer();
    const renderer = createPacmanRenderer({ prefersReducedMotion });

    stageEl.innerHTML = `
      <div class="pm-arena" data-pm-arena>
        <div class="pm-toolbar" data-pm-toolbar>
          <div class="pm-telemetry" aria-live="polite">
            <span class="pm-metric">
              <span class="pm-metric-label">Level</span>
              <strong class="ft-tabular" data-pm-level>1</strong>
            </span>
            <span class="pm-sep" aria-hidden="true">·</span>
            <span class="pm-metric">
              <span class="pm-metric-label">Lives</span>
              <strong class="ft-tabular" data-pm-lives>3</strong>
            </span>
            <span class="pm-sep" aria-hidden="true">·</span>
            <span class="pm-metric">
              <span class="pm-metric-label">Rescue</span>
              <strong data-pm-rescue>Ready</strong>
            </span>
            <span class="pm-sep" aria-hidden="true">·</span>
            <span class="pm-metric">
              <span class="pm-metric-label">Mode</span>
              <strong class="ft-tabular" data-pm-mode>Scatter</strong>
            </span>
            <span class="pm-sep" aria-hidden="true">·</span>
            <span class="pm-metric">
              <span class="pm-metric-label">Dots</span>
              <strong class="ft-tabular" data-pm-dots>0</strong>
            </span>
          </div>

          <div class="pm-toolbar-actions">
            <button type="button" class="sp-hud-btn" data-pm-pause aria-pressed="false">Pause</button>
            <button type="button" class="sp-hud-btn" data-pm-mute aria-pressed="false">Sound On</button>
            <button type="button" class="sp-hud-btn" data-pm-new-game>New Game</button>
          </div>
        </div>

        <div class="sr-only" data-pm-sr-status role="status" aria-live="polite"></div>

        <div class="pm-board-frame" data-pm-board-frame>
          <canvas
            class="pm-board-canvas"
            data-pm-canvas
            width="${ARENA_WIDTH}"
            height="${ARENA_HEIGHT}"
            aria-label="Pac-Man Neon Arcade maze"
          ></canvas>

          <div class="pm-pause-overlay" data-pm-pause-overlay hidden>
            <p class="pm-pause-title">Paused</p>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-pm-resume-btn>Resume</button>
          </div>

          <div class="pm-gameover-overlay" data-pm-gameover-overlay hidden>
            <p class="pm-gameover-title" data-pm-gameover-title>Game Over</p>
            <p class="pm-gameover-stats ft-tabular" data-pm-gameover-stats></p>
            <div class="pilot-btn-row">
              <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-pm-play-again>Play Again</button>
              <button type="button" class="pilot-btn pilot-btn-sm" data-pm-end-run>End Run</button>
            </div>
          </div>
        </div>

        <div class="pm-touch-controls" data-pm-touch-controls role="group" aria-label="Pac-Man movement pad">
          <button type="button" class="pilot-btn pilot-btn-sm pm-dpad-btn pm-dpad-up" data-pm-dir="up" aria-label="Move up">↑</button>
          <button type="button" class="pilot-btn pilot-btn-sm pm-dpad-btn pm-dpad-left" data-pm-dir="left" aria-label="Move left">←</button>
          <button type="button" class="pilot-btn pilot-btn-sm pm-dpad-btn pm-dpad-down" data-pm-dir="down" aria-label="Move down">↓</button>
          <button type="button" class="pilot-btn pilot-btn-sm pm-dpad-btn pm-dpad-right" data-pm-dir="right" aria-label="Move right">→</button>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-pm-arena]');
    const toolbarEl = stageEl.querySelector('[data-pm-toolbar]');
    const levelEl = stageEl.querySelector('[data-pm-level]');
    const livesEl = stageEl.querySelector('[data-pm-lives]');
    const rescueEl = stageEl.querySelector('[data-pm-rescue]');
    const modeEl = stageEl.querySelector('[data-pm-mode]');
    const dotsEl = stageEl.querySelector('[data-pm-dots]');
    const pauseBtn = stageEl.querySelector('[data-pm-pause]');
    const muteBtn = stageEl.querySelector('[data-pm-mute]');
    const newGameBtn = stageEl.querySelector('[data-pm-new-game]');
    const srStatusEl = stageEl.querySelector('[data-pm-sr-status]');
    const pauseOverlayEl = stageEl.querySelector('[data-pm-pause-overlay]');
    const resumeBtn = stageEl.querySelector('[data-pm-resume-btn]');
    const gameoverOverlayEl = stageEl.querySelector('[data-pm-gameover-overlay]');
    const gameoverStatsEl = stageEl.querySelector('[data-pm-gameover-stats]');
    const playAgainBtn = stageEl.querySelector('[data-pm-play-again]');
    const endRunBtn = stageEl.querySelector('[data-pm-end-run]');
    const boardCanvas = stageEl.querySelector('[data-pm-canvas]');
    const touchControlsEl = stageEl.querySelector('[data-pm-touch-controls]');
    const dpadButtons = Array.from(stageEl.querySelectorAll('[data-pm-dir]'));

    function fitArenaToViewport() {
      if (!boardCanvas || !stageEl) return;
      const cs = window.getComputedStyle(stageEl);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const stageH = Math.max(200, (stageEl.clientHeight || window.innerHeight - 64) - padY);
      const stageW = Math.max(240, (stageEl.clientWidth || window.innerWidth - 32) - padX);
      const toolbarH = toolbarEl?.offsetHeight || 46;
      const touchVisible =
        touchControlsEl && window.getComputedStyle(touchControlsEl).display !== 'none';
      const touchH = touchVisible ? (touchControlsEl.offsetHeight || 96) + 12 : 0;
      const availH = Math.max(200, stageH - toolbarH - touchH - 28);
      const maxBoardW = Math.max(220, Math.min(stageW - 20, 720));
      const boardH = Math.floor(Math.min(availH, (maxBoardW * ARENA_HEIGHT) / ARENA_WIDTH));
      boardCanvas.style.setProperty('--pm-board-h', `${boardH}px`);
    }

    function configureHiDpiCanvas(canvas, logicalW, logicalH) {
      if (!canvas) return null;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(logicalH * dpr);
      const c = canvas.getContext('2d');
      if (c) {
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return c;
    }

    const ctx = configureHiDpiCanvas(boardCanvas, ARENA_WIDTH, ARENA_HEIGHT);

    function isEffectivelyPaused() {
      return hostPaused || userPaused || asking;
    }

    function setSrStatus(text) {
      srStatusMessage = text;
      if (srStatusEl) {
        srStatusEl.textContent = text;
      }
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
      if (outcome?.isCorrect) {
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

    function spawnParticles(worldX, worldY, count, color, speed = 130) {
      if (prefersReducedMotion) return;
      const cap = Math.min(count, 20);
      for (let i = 0; i < cap; i += 1) {
        const angle = (Math.PI * 2 * i) / cap + Math.random() * 0.4;
        const mag = speed * (0.4 + Math.random() * 0.7);
        particles.push({
          x: worldX,
          y: worldY,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag,
          r: 2 + Math.random() * 2.2,
          color,
          life: 0.32 + Math.random() * 0.22,
          maxLife: 0.54,
        });
      }
    }

    function spawnPopup(worldX, worldY, text, color = '#fef08a') {
      popups.push({
        x: worldX,
        y: worldY,
        text,
        color,
        life: 1.0,
        maxLife: 1.0,
      });
    }

    function computeModeSummary() {
      if (game.frightenedSec > 0) {
        return {
          key: 'frightened',
          label: `Frightened ${game.frightenedSec.toFixed(1)}s`,
          color: '#38bdf8',
        };
      }
      if (game.surgeSec > 0) {
        return {
          key: 'surge',
          label: `Surge ${game.surgeSec.toFixed(1)}s`,
          color: '#fb7185',
        };
      }
      if (game.globalGhostMode === 'chase') {
        return { key: 'chase', label: 'Chase', color: '#fbbf24' };
      }
      return { key: 'scatter', label: 'Scatter', color: '#cbd5e1' };
    }

    function renderHud() {
      if (destroyed) return;

      const modeInfo = computeModeSummary();
      if (levelEl) levelEl.textContent = String(game.level);
      if (livesEl) livesEl.textContent = String(game.lives);
      if (rescueEl) {
        rescueEl.textContent = game.rescueShieldReady ? 'Ready' : 'Used';
        rescueEl.style.color = game.rescueShieldReady ? '#38bdf8' : '#94a3b8';
      }
      if (modeEl) {
        modeEl.textContent = modeInfo.label;
        modeEl.style.color = modeInfo.color;
      }
      if (dotsEl) {
        dotsEl.textContent = String(game.dotsRemaining);
      }

      if (pauseBtn) {
        pauseBtn.textContent = userPaused ? 'Resume' : 'Pause';
        pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
        pauseBtn.disabled = game.status === 'gameover' || asking;
      }

      if (pauseOverlayEl) {
        const showPause =
          userPaused && (game.status === 'playing' || game.status === 'ready') && !asking;
        pauseOverlayEl.hidden = !showPause;
      }

      if (gameoverOverlayEl) {
        const isOver = game.status === 'gameover';
        gameoverOverlayEl.hidden = !isOver;
        if (isOver && gameoverStatsEl) {
          gameoverStatsEl.textContent = `Level ${game.level} · ${game.dotsEatenTotal} pellets eaten · ${game.ghostsEatenTotal} ghosts chomped`;
        }
      }

      if (muteBtn) {
        muteBtn.textContent = muted ? 'Sound Off' : 'Sound On';
        muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      }

      if (srStatusEl && srStatusEl.textContent !== srStatusMessage) {
        srStatusEl.textContent = srStatusMessage;
      }

      if (arenaEl) {
        arenaEl.dataset.pmStatus = game.status;
        arenaEl.dataset.pmCurrentLevel = String(game.level);
        arenaEl.dataset.pmCurrentLives = String(game.lives);
        arenaEl.dataset.pmRescueState = game.rescueShieldReady ? 'ready' : 'used';
        arenaEl.dataset.pmActiveMode = modeInfo.key;
        arenaEl.dataset.pmDotsLeft = String(game.dotsRemaining);
        arenaEl.dataset.pmPaused = isEffectivelyPaused() ? 'true' : 'false';
      }

      syncHostHud();
    }

    function drawCanvas(nowMs = performance.now()) {
      renderer.drawScene(
        ctx,
        game,
        {
          particles,
          popups,
          screenShakeSec,
          wallFlashSec,
          bannerFlash,
        },
        nowMs
      );
    }

    function renderAll(nowMs = performance.now()) {
      renderHud();
      fitArenaToViewport();
      drawCanvas(nowMs);
    }

    async function handlePowerPellet() {
      if (destroyed || asking || game.status !== 'power_pellet_pending') return;
      asking = true;
      sound.play('power_pellet', muted);
      setSrStatus('Power Pellet collected. Answer correctly to frighten the ghosts.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Power Pellet Charge — Pac-Man Level ${game.level}`,
          subtitle: buildQueueSubtitle(
            'Correct activates Frightened Mode; wrong triggers a 4s ghost Surge.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolvePowerPelletOutcome(game, isCorrect, streak);

        if (res.frightenedActivated) {
          sound.play('frightened_on', muted);
          spawnParticles(game.player.x * 24, game.player.y * 24, 16, '#38bdf8', 150);
          bannerFlash = {
            title: `FRIGHTENED MODE · ${res.frightenedSec.toFixed(1)}s`,
            subtitle: `Chase the ghosts for 200 → 1600 pt combos · Streak ${streak}×`,
            color: '#38bdf8',
            timer: 2.0,
          };
          setSrStatus(`Power Pellet charged! Ghosts frightened for ${res.frightenedSec.toFixed(1)} seconds.`);
        } else {
          sound.play('surge', muted);
          screenShakeSec = 0.18;
          bannerFlash = {
            title: 'POWER FIZZLED · GHOST SURGE',
            subtitle: 'Ghosts boosted to 1.16× speed for 4.0s',
            color: '#fb7185',
            timer: 2.0,
          };
          setSrStatus('Power Pellet fizzled! Ghosts surging for 4 seconds.');
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function handleRadarCheck() {
      if (destroyed || asking || game.status !== 'radar_check_pending') return;
      asking = true;
      sound.play('power_pellet', muted);
      setSrStatus('Maze Radar Check! Answer correctly to frighten ghosts and score bonus points.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Maze Radar Check — Pac-Man Level ${game.level}`,
          subtitle: buildQueueSubtitle(
            'Correct awards +75 pts and 5s Frightened Mode; wrong triggers a 4s ghost Surge.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const res = resolveRadarCheckOutcome(game, outcome || false);

        if (res.boosted) {
          sound.play('frightened_on', muted);
          spawnParticles(game.player.x * 24, game.player.y * 24, 16, '#38bdf8', 150);
          bannerFlash = {
            title: `RADAR OVERCHARGE · +${res.bonusPoints}`,
            subtitle: `Ghosts frightened for ${res.frightenedSec.toFixed(1)}s!`,
            color: '#38bdf8',
            timer: 1.9,
          };
          setSrStatus(`Radar Check cleared! +${res.bonusPoints} pts and ghosts frightened.`);
        } else if (res.salvaged) {
          sound.play('frightened_on', muted);
          bannerFlash = {
            title: 'PARTIAL CREDIT · GHOSTS STEADY',
            subtitle: 'Good effort — ghost Surge avoided!',
            color: '#facc15',
            timer: 1.8,
          };
          setSrStatus('Partial credit earned. Play resumes without ghost surge.');
        } else {
          sound.play('surge', muted);
          screenShakeSec = 0.18;
          bannerFlash = {
            title: 'RADAR MISSED · GHOST SURGE',
            subtitle: 'Ghosts boosted to 1.16× speed for 4.0s',
            color: '#fb7185',
            timer: 1.9,
          };
          setSrStatus('Radar Check missed! Ghosts surging for 4 seconds.');
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function handleGhostRescue() {
      if (destroyed || asking || game.status !== 'ghost_rescue_pending') return;
      asking = true;
      setSrStatus('Ghost caught you! Answer the Ghost Rescue question to survive.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Ghost Rescue — Pac-Man Level ${game.level}`,
          subtitle: buildQueueSubtitle(
            'Correct uses your Rescue Shield to escape safely; wrong costs 1 life.'
          ),
          count: 1,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveGhostRescueOutcome(game, isCorrect);

        if (res.rescued) {
          sound.play('rescue_ok', muted);
          spawnParticles(game.player.x * 24, game.player.y * 24, 18, '#38bdf8', 165);
          spawnPopup(game.player.x * 24, game.player.y * 24 - 16, 'RESCUED!', '#38bdf8');
          bannerFlash = {
            title: 'RESCUE SHIELD TRIGGERED',
            subtitle: 'Ghosts repelled · 2.5s escape protection',
            color: '#38bdf8',
            timer: 2.0,
          };
          setSrStatus('Ghost Rescue succeeded! Escaped with 2.5 seconds of protection.');
        } else {
          sound.play('dying', muted);
          screenShakeSec = 0.25;
          setSrStatus('Ghost Rescue missed. Lost one life.');
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function handleLevelClear() {
      if (destroyed || asking || game.status !== 'level_clear_pending') return;
      const clearedLevel = game.level;
      asking = true;
      wallFlashSec = 0.9;
      sound.play('level_clear', muted);
      setSrStatus(`Level ${clearedLevel} maze cleared! Answer for a Level Clear bonus.`);
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Level ${clearedLevel} Cleared — Bonus Check`,
          subtitle: buildQueueSubtitle(
            'Correct earns +500 × level bonus points and restores +1 life (up to 4).'
          ),
          count: 1,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveLevelClearOutcome(game, isCorrect);
        bonusPoints += res.levelBonus;
        syncGamePointsIntoScore();
        wallFlashSec = 0;

        bannerFlash = {
          title: `LEVEL ${res.nextLevel} READY`,
          subtitle: `+${res.levelBonus} Clear Bonus${res.extraLifeGranted ? ' · +1 Extra Life' : ''}`,
          color: isCorrect ? '#34d399' : '#fbbf24',
          timer: 2.2,
        };
        setSrStatus(
          `Level ${res.clearedLevel} complete (+${res.levelBonus} pts). Starting Level ${res.nextLevel}.`
        );

        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    function processEngineEvents(events) {
      for (const ev of events) {
        if (ev.type === 'dot_eaten') {
          sound.play('dot', muted);
        } else if (ev.type === 'ghost_eaten') {
          sound.play('ghost_eaten', muted);
          spawnParticles(ev.x, ev.y, 14, '#38bdf8', 145);
          spawnPopup(ev.x, ev.y - 10, `+${ev.points}`, '#67e8f9');
          setSrStatus(`Chomped ${ev.ghostName} for +${ev.points} points.`);
        } else if (ev.type === 'fruit_eaten') {
          sound.play('fruit_eaten', muted);
          spawnParticles(ev.x, ev.y, 14, ev.fruit?.color || '#facc15', 140);
          spawnPopup(ev.x, ev.y - 10, `${ev.fruit?.label || 'BONUS'} +${ev.points}`, '#fde047');
        } else if (ev.type === 'player_caught') {
          sound.play('dying', muted);
          screenShakeSec = 0.25;
          setSrStatus(`Caught by ghost. ${ev.livesAfter} ${ev.livesAfter === 1 ? 'life' : 'lives'} left.`);
        } else if (ev.type === 'gameover') {
          setSrStatus(`Game over on Level ${ev.level}.`);
        }
      }
    }

    function resetGame() {
      if (destroyed || asking) return;
      game = createPacmanGame();
      lastGamePointsSynced = 0;
      userPaused = false;
      pendingDir = null;
      hasManualInput = false;
      screenShakeSec = 0;
      wallFlashSec = 0;
      bannerFlash = null;
      particles.length = 0;
      popups.length = 0;
      setSrStatus('New Pac-Man maze started.');
      lastFrameMs = performance.now();
      renderAll(lastFrameMs);
    }

    function toggleUserPause() {
      if (destroyed || asking || hostPaused || game.status === 'gameover') return;
      userPaused = !userPaused;
      lastFrameMs = performance.now();
      setSrStatus(userPaused ? 'Pac-Man paused.' : `Resumed Level ${game.level}.`);
      renderAll();
    }

    function finishArcadeRun() {
      syncGamePointsIntoScore();
      host.finishRun({
        score,
        bonusPoints,
        outcome: game.levelsCleared > 0 ? 'completed' : 'ended',
      });
    }

    let lastHudSyncBucket = -1;

    function tick(nowMs) {
      if (destroyed) return;
      rafId = window.requestAnimationFrame(tick);

      if (!lastFrameMs) lastFrameMs = nowMs;
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;

      if (!isEffectivelyPaused()) {
        for (let i = particles.length - 1; i >= 0; i -= 1) {
          const pt = particles[i];
          pt.life -= dt;
          if (pt.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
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
          pop.y -= 26 * dt;
        }
        if (screenShakeSec > 0) screenShakeSec = Math.max(0, screenShakeSec - dt);
        if (wallFlashSec > 0) wallFlashSec = Math.max(0, wallFlashSec - dt);
        if (bannerFlash) {
          bannerFlash.timer -= dt;
          if (bannerFlash.timer <= 0) bannerFlash = null;
        }
      }

      if (!isEffectivelyPaused() && game.status !== 'gameover') {
        const stepRes = stepPacman(game, dt, {
          nextDir: pendingDir,
          hasManualInput,
        });
        hasManualInput = false;

        if (stepRes.events.length > 0) {
          processEngineEvents(stepRes.events);
        }

        if (stepRes.status === 'power_pellet_pending') {
          renderAll(nowMs);
          handlePowerPellet();
          return;
        }
        if (stepRes.status === 'radar_check_pending') {
          renderAll(nowMs);
          handleRadarCheck();
          return;
        }
        if (stepRes.status === 'ghost_rescue_pending') {
          renderAll(nowMs);
          handleGhostRescue();
          return;
        }
        if (stepRes.status === 'level_clear_pending') {
          renderAll(nowMs);
          handleLevelClear();
          return;
        }
        if (stepRes.status === 'gameover') {
          renderAll(nowMs);
          return;
        }

        const hudBucket = Math.floor(nowMs / 150);
        if (hudBucket !== lastHudSyncBucket) {
          lastHudSyncBucket = hudBucket;
          renderHud();
        }
      } else {
        hasManualInput = false;
      }

      drawCanvas(nowMs);
    }

    function queueDirection(dir) {
      if (destroyed || asking || hostPaused || userPaused || game.status === 'gameover') return;
      pendingDir = dir;
      hasManualInput = true;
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
      if (key === 'm' || key === 'M') {
        e.preventDefault();
        muted = !muted;
        renderHud();
        return;
      }
      if (userPaused || game.status === 'gameover') return;

      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        e.preventDefault();
        queueDirection('left');
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        e.preventDefault();
        queueDirection('right');
      } else if (key === 'ArrowUp' || key === 'w' || key === 'W') {
        e.preventDefault();
        queueDirection('up');
      } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
        e.preventDefault();
        queueDirection('down');
      }
    }

    // Touch D-pad & Canvas swipe support
    const dpadHandlers = [];
    for (const btn of dpadButtons) {
      const dir = btn.dataset.pmDir;
      const onDown = (e) => {
        e.preventDefault();
        btn.classList.add('is-held');
        queueDirection(dir);
      };
      const onUp = () => btn.classList.remove('is-held');
      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('pointerleave', onUp);
      dpadHandlers.push({ btn, onDown, onUp });
    }

    let swipeOrigin = null;
    function onCanvasPointerDown(e) {
      swipeOrigin = { x: e.clientX, y: e.clientY };
    }
    function onCanvasPointerMove(e) {
      if (!swipeOrigin) return;
      const dx = e.clientX - swipeOrigin.x;
      const dy = e.clientY - swipeOrigin.y;
      if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        queueDirection(dx > 0 ? 'right' : 'left');
      } else {
        queueDirection(dy > 0 ? 'down' : 'up');
      }
      swipeOrigin = { x: e.clientX, y: e.clientY };
    }
    function onCanvasPointerUp() {
      swipeOrigin = null;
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
      resetGame();
    }

    function onPlayAgainClick() {
      resetGame();
    }

    function onEndRunClick() {
      finishArcadeRun();
    }

    pauseBtn?.addEventListener('click', onPauseClick);
    resumeBtn?.addEventListener('click', onPauseClick);
    muteBtn?.addEventListener('click', onMuteClick);
    newGameBtn?.addEventListener('click', onNewGameClick);
    playAgainBtn?.addEventListener('click', onPlayAgainClick);
    endRunBtn?.addEventListener('click', onEndRunClick);
    boardCanvas?.addEventListener('pointerdown', onCanvasPointerDown);
    boardCanvas?.addEventListener('pointermove', onCanvasPointerMove);
    boardCanvas?.addEventListener('pointerup', onCanvasPointerUp);
    boardCanvas?.addEventListener('pointercancel', onCanvasPointerUp);
    window.addEventListener('keydown', onWindowKeyDown);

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
        if (arenaEl) arenaEl.dataset.pmPaused = 'true';
      },
      resume() {
        if (destroyed) return;
        hostPaused = false;
        lastFrameMs = performance.now();
        if (arenaEl) arenaEl.dataset.pmPaused = isEffectivelyPaused() ? 'true' : 'false';
      },
      resize() {
        fitArenaToViewport();
      },
      endRun() {
        syncGamePointsIntoScore();
        return {
          score,
          bonusPoints,
          bestStreak,
          level: game.level,
          levelsCleared: game.levelsCleared,
          dotsEatenTotal: game.dotsEatenTotal,
          ghostsEatenTotal: game.ghostsEatenTotal,
          questionsAnswered: game.questionsAnswered,
        };
      },
      destroy() {
        destroyed = true;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        pauseBtn?.removeEventListener('click', onPauseClick);
        resumeBtn?.removeEventListener('click', onPauseClick);
        muteBtn?.removeEventListener('click', onMuteClick);
        newGameBtn?.removeEventListener('click', onNewGameClick);
        playAgainBtn?.removeEventListener('click', onPlayAgainClick);
        endRunBtn?.removeEventListener('click', onEndRunClick);
        boardCanvas?.removeEventListener('pointerdown', onCanvasPointerDown);
        boardCanvas?.removeEventListener('pointermove', onCanvasPointerMove);
        boardCanvas?.removeEventListener('pointerup', onCanvasPointerUp);
        boardCanvas?.removeEventListener('pointercancel', onCanvasPointerUp);
        for (const h of dpadHandlers) {
          h.btn.removeEventListener('pointerdown', h.onDown);
          h.btn.removeEventListener('pointerup', h.onUp);
          h.btn.removeEventListener('pointercancel', h.onUp);
          h.btn.removeEventListener('pointerleave', h.onUp);
        }
        window.removeEventListener('keydown', onWindowKeyDown);
        sound.destroy();
        renderer.destroy();
        stageEl.innerHTML = '';
      },
    };
  },
};
