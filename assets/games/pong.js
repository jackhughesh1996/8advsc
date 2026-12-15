/**
 * Pong — Neon CRT Arcade Plug-In for the Science Arcade
 *
 * Rules:
 *  - Compete in endless escalating first-to-5 sets against a predictive neon AI.
 *  - Control the left cyan paddle with Arrow Up/Down, W/S, pointer drag, or touch pads.
 *  - Spaced-practice Question Terminal triggers:
 *      • Mid-Court Power-Up Orbs -> Correct activates Wide Paddle, Cryo AI, Overdrive,
 *        or Backstop Barrier (10s–16s); wrong fizzles the orb and triggers a 4s AI Surge.
 *      • Goal-Line Concede Save -> 1 Save Shield per set. Correct deflects the ball back
 *        (+75 pts) and cancels the AI point; wrong concedes the point.
 *      • Set Clear -> First to 5 wins the set, opens a Set Clear Bonus question (+300 × Set),
 *        refreshes the Save Shield, and escalates to Set N + 1.
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  COURT_TOP,
  DEFAULT_ORB_SPAWN_SEC,
  DEFAULT_COURT_CHECK_SEC,
  createPongGame,
  stepPong,
  resolvePowerUpOutcome,
  resolveConcedeSaveOutcome,
  resolveSetClearOutcome,
  resolveCourtCheckOutcome,
} from './pong-engine.js';
import { createPongRenderer } from './pong-renderer.js';

function resolveOrbSpawnSec() {
  if (typeof window === 'undefined') return DEFAULT_ORB_SPAWN_SEC;
  try {
    const raw = new URLSearchParams(window.location.search).get('pgOrbSec');
    if (!raw) return DEFAULT_ORB_SPAWN_SEC;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 30) {
      return parsed;
    }
  } catch {
    // Ignore invalid query strings
  }
  return DEFAULT_ORB_SPAWN_SEC;
}

function resolveCourtCheckSec() {
  if (typeof window === 'undefined') return DEFAULT_COURT_CHECK_SEC;
  try {
    const raw = new URLSearchParams(window.location.search).get('pgCheckSec');
    if (!raw) return DEFAULT_COURT_CHECK_SEC;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 120) {
      return parsed;
    }
  } catch {
    // Ignore invalid query strings
  }
  return DEFAULT_COURT_CHECK_SEC;
}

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
      amp.gain.exponentialRampToValueAtTime(gain, start + 0.005);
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
    play(cue, muted, opts = {}) {
      if (muted) return;
      if (cue === 'paddle_player') {
        const rallyBoost = Math.min(200, Number(opts.rally || 0) * 16);
        const spinBoost = Math.min(60, Math.abs(Number(opts.spin || 0)) * 0.15);
        playTone({ freq: 520 + rallyBoost + spinBoost, duration: 0.055, type: 'square', gain: 0.024 });
        if (opts.sharpShot) {
          playTone({ freq: 820 + rallyBoost * 0.4, endFreq: 1080, duration: 0.08, type: 'triangle', gain: 0.03 });
        }
      } else if (cue === 'paddle_ai') {
        const rallyBoost = Math.min(160, Number(opts.rally || 0) * 12);
        playTone({ freq: 390 + rallyBoost, duration: 0.055, type: 'square', gain: 0.022 });
      } else if (cue === 'wall') {
        playTone({ freq: 270, duration: 0.04, type: 'triangle', gain: 0.02 });
      } else if (cue === 'orb_spawn') {
        playTone({ freq: 640, endFreq: 860, duration: 0.1, type: 'sine', gain: 0.025 });
      } else if (cue === 'orb_on') {
        playTone({ freq: 523, duration: 0.06, type: 'triangle', gain: 0.04, delay: 0 });
        playTone({ freq: 659, duration: 0.07, type: 'triangle', gain: 0.045, delay: 0.055 });
        playTone({ freq: 880, duration: 0.12, type: 'triangle', gain: 0.045, delay: 0.11 });
      } else if (cue === 'surge') {
        playTone({ freq: 240, endFreq: 120, duration: 0.18, type: 'sawtooth', gain: 0.04 });
      } else if (cue === 'save_ok') {
        playTone({ freq: 440, duration: 0.06, type: 'sine', gain: 0.04, delay: 0 });
        playTone({ freq: 659, duration: 0.08, type: 'sine', gain: 0.045, delay: 0.06 });
        playTone({ freq: 987, duration: 0.13, type: 'sine', gain: 0.05, delay: 0.12 });
      } else if (cue === 'barrier') {
        playTone({ freq: 587, endFreq: 784, duration: 0.11, type: 'triangle', gain: 0.04 });
      } else if (cue === 'score') {
        playTone({ freq: 587, duration: 0.07, type: 'triangle', gain: 0.04, delay: 0 });
        playTone({ freq: 880, duration: 0.14, type: 'triangle', gain: 0.045, delay: 0.07 });
      } else if (cue === 'concede') {
        playTone({ freq: 260, endFreq: 140, duration: 0.18, type: 'sawtooth', gain: 0.04 });
      } else if (cue === 'set_clear') {
        playTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0 });
        playTone({ freq: 659.25, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0.07 });
        playTone({ freq: 783.99, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0.14 });
        playTone({ freq: 1046.5, duration: 0.18, type: 'triangle', gain: 0.05, delay: 0.21 });
      } else if (cue === 'gameover') {
        playTone({ freq: 290, endFreq: 95, duration: 0.42, type: 'sawtooth', gain: 0.045 });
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

export const pongPlugin = {
  id: 'pong',
  title: 'Pong',
  tagline:
    'Battle an escalating neon AI in first-to-5 sets. Catch mid-court Power-Up Orbs, pull off Goal-Line Saves, and answer checks for Set Clear bonuses.',
  genre: 'Neon CRT Arcade',
  badge: 'Power Orbs · Save Shield',
  controlsHint: '↑ ↓ / W S or Drag · P pause',

  create({ stageEl, host }) {
    const orbSpawnSec = resolveOrbSpawnSec();
    const courtCheckSec = resolveCourtCheckSec();
    let destroyed = false;
    let hostPaused = false;
    let userPaused = false;
    let asking = false;
    let muted = false;

    let game = createPongGame({ orbSpawnSec, courtCheckSec });

    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let lastGamePointsSynced = 0;

    let srStatusMessage =
      'Pong ready. Move your paddle with Arrow Up/Down, W/S, or pointer drag to beat the AI to 5 points.';

    const keys = {
      up: false,
      down: false,
    };
    let pointerActive = false;
    let pointerTargetY = null;

    let rafId = null;
    let lastFrameMs = 0;
    let screenShakeSec = 0;
    let bannerFlash = null;
    const particles = [];
    const popups = [];

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sound = createSoundPlayer();
    const renderer = createPongRenderer({ prefersReducedMotion });

    stageEl.innerHTML = `
      <div class="pg-arena" data-pg-arena>
        <div class="pg-toolbar" data-pg-toolbar>
          <div class="pg-telemetry" aria-live="polite">
            <span class="pg-metric">
              <span class="pg-metric-label">Set</span>
              <strong class="ft-tabular" data-pg-set>1</strong>
            </span>
            <span class="pg-sep" aria-hidden="true">·</span>
            <span class="pg-metric">
              <span class="pg-metric-label">Match</span>
              <strong class="ft-tabular" data-pg-match>0 - 0</strong>
            </span>
            <span class="pg-sep" aria-hidden="true">·</span>
            <span class="pg-metric">
              <span class="pg-metric-label">Save</span>
              <strong data-pg-save>Ready</strong>
            </span>
            <span class="pg-sep" aria-hidden="true">·</span>
            <span class="pg-metric">
              <span class="pg-metric-label">Power</span>
              <strong class="ft-tabular" data-pg-power>None</strong>
            </span>
            <span class="pg-sep" aria-hidden="true">·</span>
            <span class="pg-metric">
              <span class="pg-metric-label">Rally</span>
              <strong class="ft-tabular" data-pg-rally>0</strong>
            </span>
          </div>

          <div class="pg-toolbar-actions">
            <button type="button" class="sp-hud-btn" data-pg-pause aria-pressed="false">Pause</button>
            <button type="button" class="sp-hud-btn" data-pg-mute aria-pressed="false">Sound On</button>
            <button type="button" class="sp-hud-btn" data-pg-new-game>New Game</button>
          </div>
        </div>

        <div class="sr-only" data-pg-sr-status role="status" aria-live="polite"></div>

        <div class="pg-board-frame" data-pg-board-frame>
          <canvas
            class="pg-board-canvas"
            data-pg-canvas
            width="${ARENA_WIDTH}"
            height="${ARENA_HEIGHT}"
            aria-label="Pong Neon CRT court"
          ></canvas>

          <div class="pg-pause-overlay" data-pg-pause-overlay hidden>
            <p class="pg-pause-title">Paused</p>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-pg-resume-btn>Resume</button>
          </div>

          <div class="pg-gameover-overlay" data-pg-gameover-overlay hidden>
            <p class="pg-gameover-title" data-pg-gameover-title>Set Lost</p>
            <p class="pg-gameover-stats ft-tabular" data-pg-gameover-stats></p>
            <div class="pilot-btn-row">
              <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-pg-play-again>Play Again</button>
              <button type="button" class="pilot-btn pilot-btn-sm" data-pg-end-run>End Run</button>
            </div>
          </div>
        </div>

        <div class="pg-touch-controls" data-pg-touch-controls role="group" aria-label="Pong paddle controls">
          <button type="button" class="pilot-btn pilot-btn-sm pg-ctrl-btn" data-pg-hold="up" aria-label="Move paddle up">↑ Up</button>
          <button type="button" class="pilot-btn pilot-btn-sm pg-ctrl-btn" data-pg-hold="down" aria-label="Move paddle down">↓ Down</button>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-pg-arena]');
    const toolbarEl = stageEl.querySelector('[data-pg-toolbar]');
    const setEl = stageEl.querySelector('[data-pg-set]');
    const matchEl = stageEl.querySelector('[data-pg-match]');
    const saveEl = stageEl.querySelector('[data-pg-save]');
    const powerEl = stageEl.querySelector('[data-pg-power]');
    const rallyEl = stageEl.querySelector('[data-pg-rally]');
    const pauseBtn = stageEl.querySelector('[data-pg-pause]');
    const muteBtn = stageEl.querySelector('[data-pg-mute]');
    const newGameBtn = stageEl.querySelector('[data-pg-new-game]');
    const srStatusEl = stageEl.querySelector('[data-pg-sr-status]');
    const pauseOverlayEl = stageEl.querySelector('[data-pg-pause-overlay]');
    const resumeBtn = stageEl.querySelector('[data-pg-resume-btn]');
    const gameoverOverlayEl = stageEl.querySelector('[data-pg-gameover-overlay]');
    const gameoverStatsEl = stageEl.querySelector('[data-pg-gameover-stats]');
    const playAgainBtn = stageEl.querySelector('[data-pg-play-again]');
    const endRunBtn = stageEl.querySelector('[data-pg-end-run]');
    const boardCanvas = stageEl.querySelector('[data-pg-canvas]');
    const touchControlsEl = stageEl.querySelector('[data-pg-touch-controls]');
    const touchButtons = Array.from(stageEl.querySelectorAll('[data-pg-hold]'));

    function fitArenaToViewport() {
      if (!boardCanvas || !stageEl) return;
      const cs = window.getComputedStyle(stageEl);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const stageH = Math.max(200, (stageEl.clientHeight || window.innerHeight - 64) - padY);
      const stageW = Math.max(240, (stageEl.clientWidth || window.innerWidth - 32) - padX);
      const toolbarH = toolbarEl?.offsetHeight || 46;
      const touchH =
        touchControlsEl && window.getComputedStyle(touchControlsEl).display !== 'none'
          ? (touchControlsEl.offsetHeight || 48) + 12
          : 0;
      const availH = Math.max(200, stageH - toolbarH - touchH - 28);
      const maxBoardW = Math.max(240, Math.min(stageW - 20, 1340));
      const boardH = Math.floor(Math.min(availH, (maxBoardW * ARENA_HEIGHT) / ARENA_WIDTH));
      boardCanvas.style.setProperty('--pg-board-h', `${boardH}px`);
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

    function clearHeldInputs() {
      keys.up = false;
      keys.down = false;
      pointerActive = false;
      pointerTargetY = null;
      touchButtons.forEach((btn) => btn.classList.remove('is-held'));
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

    function spawnParticles(worldX, worldY, count, color, speed = 150) {
      if (prefersReducedMotion) return;
      const cap = Math.min(count, 22);
      for (let i = 0; i < cap; i += 1) {
        const angle = (Math.PI * 2 * i) / cap + Math.random() * 0.45;
        const mag = speed * (0.4 + Math.random() * 0.75);
        particles.push({
          x: worldX,
          y: worldY,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag,
          r: 2 + Math.random() * 2.2,
          color,
          life: 0.32 + Math.random() * 0.24,
          maxLife: 0.56,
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

    function computePowerSummary() {
      if (game.activePowerUp && game.activePowerUp.remainingSec > 0) {
        return {
          key: game.activePowerUp.type,
          label: `${game.activePowerUp.label} ${game.activePowerUp.remainingSec.toFixed(1)}s`,
          color: game.activePowerUp.color,
        };
      }
      if (game.aiSurgeSec > 0) {
        return {
          key: 'surge',
          label: `AI Surge ${game.aiSurgeSec.toFixed(1)}s`,
          color: '#fb7185',
        };
      }
      return {
        key: 'none',
        label: 'None',
        color: '#94a3b8',
      };
    }

    function renderHud() {
      if (destroyed) return;

      const powerInfo = computePowerSummary();

      if (setEl) setEl.textContent = String(game.setNumber);
      if (matchEl) matchEl.textContent = `${game.playerScore} - ${game.aiScore}`;
      if (saveEl) {
        saveEl.textContent = game.saveShieldReady ? 'Ready' : 'Used';
        saveEl.style.color = game.saveShieldReady ? '#38bdf8' : '#94a3b8';
      }
      if (powerEl) {
        powerEl.textContent = powerInfo.label;
        powerEl.style.color = powerInfo.color;
      }
      if (rallyEl) rallyEl.textContent = String(game.rallyCount);

      if (pauseBtn) {
        pauseBtn.textContent = userPaused ? 'Resume' : 'Pause';
        pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
        pauseBtn.disabled = game.status === 'gameover' || asking;
      }

      if (pauseOverlayEl) {
        const showPause =
          userPaused &&
          (game.status === 'playing' || game.status === 'ready' || game.status === 'point_pause') &&
          !asking;
        pauseOverlayEl.hidden = !showPause;
      }

      if (gameoverOverlayEl) {
        const isOver = game.status === 'gameover';
        gameoverOverlayEl.hidden = !isOver;
        if (isOver && gameoverStatsEl) {
          gameoverStatsEl.textContent = `Set ${game.setNumber} · ${game.setsWon} ${
            game.setsWon === 1 ? 'set' : 'sets'
          } won · Best rally ${game.bestRally} · Best streak ${bestStreak}×`;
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
        arenaEl.dataset.pgStatus = game.status;
        arenaEl.dataset.pgCurrentSet = String(game.setNumber);
        arenaEl.dataset.pgSetsWon = String(game.setsWon);
        arenaEl.dataset.pgPlayerScore = String(game.playerScore);
        arenaEl.dataset.pgAiScore = String(game.aiScore);
        arenaEl.dataset.pgSaveShield = game.saveShieldReady ? 'ready' : 'used';
        arenaEl.dataset.pgActivePower = powerInfo.key;
        arenaEl.dataset.pgPaused = isEffectivelyPaused() ? 'true' : 'false';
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

    async function handlePowerUpOrb() {
      if (destroyed || asking || game.status !== 'powerup_pending') return;
      const orb = game.pendingPowerUp;
      asking = true;
      clearHeldInputs();
      setSrStatus(`Power-Up Orb (${orb?.label || 'Boost'}) caught. Answer correctly to activate.`);
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Power-Up Orb: ${orb?.label || 'Boost'} — Pong Set ${game.setNumber}`,
          subtitle: buildQueueSubtitle(
            'Correct activates the power-up; wrong triggers a 4s AI Surge.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolvePowerUpOutcome(game, isCorrect, streak);

        if (res.activated && res.powerUp) {
          sound.play('orb_on', muted);
          spawnParticles(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 18, res.powerUp.color, 165);
          spawnPopup(
            ARENA_WIDTH / 2,
            ARENA_HEIGHT / 2 - 20,
            `${res.powerUp.shortTag} ONLINE!`,
            res.powerUp.color
          );
          bannerFlash = {
            title: `${res.powerUp.label.toUpperCase()} · ${res.powerUp.remainingSec.toFixed(1)}s`,
            subtitle: `Power-up active · Streak ${streak}×`,
            color: res.powerUp.color,
            timer: 2.0,
          };
          setSrStatus(
            `${res.powerUp.label} activated for ${res.powerUp.remainingSec.toFixed(1)} seconds.`
          );
        } else {
          sound.play('surge', muted);
          screenShakeSec = 0.2;
          bannerFlash = {
            title: 'ORB FIZZLED · AI SURGE',
            subtitle: 'AI tracking boosted to 1.18× speed for 4.0s',
            color: '#fb7185',
            timer: 2.0,
          };
          setSrStatus('Power-Up Orb fizzled! AI surging for 4 seconds.');
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        clearHeldInputs();
        lastFrameMs = performance.now();
      }
    }

    async function handleCourtCheck() {
      if (destroyed || asking || game.status !== 'court_check_pending') return;
      asking = true;
      clearHeldInputs();
      setSrStatus('Court Surge Check! Answer correctly for Overdrive power-up and bonus points.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Court Surge Check — Pong Set ${game.setNumber}`,
          subtitle: buildQueueSubtitle(
            'Correct awards +75 pts and 6s Overdrive; wrong triggers a 4s AI Surge.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const res = resolveCourtCheckOutcome(game, outcome || false);

        if (res.boosted) {
          sound.play('orb_on', muted);
          spawnParticles(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 18, '#facc15', 165);
          bannerFlash = {
            title: 'OVERDRIVE SURGE!',
            subtitle: `+${res.bonusPoints} Bonus · +6s Overdrive Power!`,
            color: '#facc15',
            timer: 1.9,
          };
          setSrStatus(`Court check cleared! +${res.bonusPoints} pts and Overdrive active.`);
        } else if (res.salvaged) {
          sound.play('orb_on', muted);
          bannerFlash = {
            title: 'PARTIAL CREDIT · STEADY PLAY',
            subtitle: 'Good effort — AI Surge avoided!',
            color: '#38bdf8',
            timer: 1.8,
          };
          setSrStatus('Partial credit earned. Play resumes without AI surge.');
        } else {
          sound.play('surge', muted);
          screenShakeSec = 0.2;
          bannerFlash = {
            title: 'COURT CHECK MISSED · AI SURGE',
            subtitle: 'AI tracking boosted to 1.18× speed for 4.0s',
            color: '#fb7185',
            timer: 1.9,
          };
          setSrStatus('Court check missed! AI surging for 4 seconds.');
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        clearHeldInputs();
        lastFrameMs = performance.now();
      }
    }

    async function handleConcedeSave() {
      if (destroyed || asking || game.status !== 'concede_save_pending') return;
      asking = true;
      clearHeldInputs();
      setSrStatus('Ball reached your goal line! Answer the Goal-Line Save question to deflect it.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Goal-Line Save — Pong Set ${game.setNumber}`,
          subtitle: buildQueueSubtitle(
            'Correct uses your Save Shield to deflect the ball (+75 pts); wrong concedes the point.'
          ),
          count: 1,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveConcedeSaveOutcome(game, isCorrect);

        if (res.saved) {
          sound.play('save_ok', muted);
          spawnParticles(game.player.x + 14, game.ball.y, 18, '#38bdf8', 175);
          spawnPopup(game.player.x + 56, game.ball.y - 14, `SAVE +${res.saveBonus}`, '#38bdf8');
          bannerFlash = {
            title: 'GOAL-LINE SAVE!',
            subtitle: `Save Shield deflected the shot · +${res.saveBonus} pts`,
            color: '#38bdf8',
            timer: 2.0,
          };
          setSrStatus(`Goal-Line Save succeeded! Ball deflected back (+${res.saveBonus} pts).`);
        } else {
          sound.play(res.gameover ? 'gameover' : 'concede', muted);
          screenShakeSec = 0.24;
          setSrStatus(
            res.gameover
              ? `Goal-Line Save missed. AI won Set ${game.setNumber}.`
              : `Goal-Line Save missed. Score is ${game.playerScore} to ${game.aiScore}.`
          );
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        clearHeldInputs();
        lastFrameMs = performance.now();
      }
    }

    async function handleSetClear() {
      if (destroyed || asking || game.status !== 'set_clear_pending') return;
      const clearedSet = game.setNumber;
      asking = true;
      clearHeldInputs();
      sound.play('set_clear', muted);
      setSrStatus(`Set ${clearedSet} won! Answer for a Set Clear bonus before Set ${clearedSet + 1}.`);
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Set ${clearedSet} Cleared — Bonus Check`,
          subtitle: buildQueueSubtitle(
            'Correct awards +300 × Set bonus points and refreshes your Save Shield for the next set.'
          ),
          count: 1,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveSetClearOutcome(game, isCorrect);
        bonusPoints += res.setBonus;
        syncGamePointsIntoScore();

        bannerFlash = {
          title: `SET ${res.nextSet} · AI ESCALATED`,
          subtitle: `+${res.setBonus} Set Bonus · Save Shield Refreshed`,
          color: isCorrect ? '#34d399' : '#fbbf24',
          timer: 2.3,
        };
        setSrStatus(
          `Set ${res.clearedSet} complete (+${res.setBonus} pts). Starting Set ${res.nextSet} with Save Shield ready.`
        );

        renderAll(performance.now());
      } finally {
        asking = false;
        clearHeldInputs();
        lastFrameMs = performance.now();
      }
    }

    function processEngineEvents(events) {
      for (const ev of events) {
        if (ev.type === 'paddle_hit') {
          sound.play(ev.side === 'player' ? 'paddle_player' : 'paddle_ai', muted, {
            rally: ev.rally,
            sharpShot: ev.sharpShot,
            spin: ev.spin,
          });
          spawnParticles(
            ev.x,
            ev.y,
            ev.overdrive || ev.sharpShot ? 14 : 8,
            ev.overdrive
              ? '#fbbf24'
              : ev.sharpShot
                ? '#fde047'
                : ev.side === 'player'
                  ? '#38bdf8'
                  : '#f43f5e',
            ev.sharpShot ? 165 : 135
          );
          if (ev.sharpShot && ev.points > 0) {
            spawnPopup(ev.x + 34, ev.y - 14, `SHARP +${ev.points}`, '#fde047');
          } else if (ev.points > 0 && ev.rally % 3 === 0) {
            spawnPopup(ev.x + 28, ev.y - 12, `${ev.rally}× RALLY`, '#7dd3fc');
          }
        } else if (ev.type === 'wall_bounce') {
          sound.play('wall', muted);
          spawnParticles(ev.x, ev.y, 5, '#94a3b8', 85);
        } else if (ev.type === 'orb_spawned') {
          sound.play('orb_spawn', muted);
          spawnParticles(ev.orb.x, ev.orb.y, 10, ev.orb.color, 95);
        } else if (ev.type === 'barrier_deflect') {
          sound.play('barrier', muted);
          spawnParticles(ev.x + 12, ev.y, 14, '#34d399', 155);
          spawnPopup(ev.x + 62, ev.y - 10, 'BACKSTOP!', '#34d399');
          setSrStatus('Backstop Barrier deflected the ball cleanly!');
        } else if (ev.type === 'player_scored') {
          sound.play('score', muted);
          spawnParticles(ev.x, ev.y, 18, '#38bdf8', 175);
          spawnPopup(ARENA_WIDTH * 0.72, COURT_TOP + 120, `+${ev.points} POINT!`, '#38bdf8');
          setSrStatus(`Point scored! You lead ${ev.playerScore} to ${ev.aiScore}.`);
        } else if (ev.type === 'ai_scored') {
          sound.play('concede', muted);
          screenShakeSec = 0.2;
          spawnParticles(ev.x, ev.y, 16, '#f43f5e', 165);
          setSrStatus(`AI scored. Match is ${ev.playerScore} to ${ev.aiScore}.`);
        } else if (ev.type === 'gameover') {
          sound.play('gameover', muted);
          screenShakeSec = 0.28;
          setSrStatus(`Set ${ev.setNumber} lost. Sets won: ${ev.setsWon}.`);
        }
      }
    }

    function resetGame() {
      if (destroyed || asking) return;
      game = createPongGame({ orbSpawnSec });
      lastGamePointsSynced = 0;
      userPaused = false;
      screenShakeSec = 0;
      bannerFlash = null;
      particles.length = 0;
      popups.length = 0;
      clearHeldInputs();
      setSrStatus('New Pong match started.');
      lastFrameMs = performance.now();
      renderAll(lastFrameMs);
    }

    function toggleUserPause() {
      if (destroyed || asking || hostPaused || game.status === 'gameover') return;
      userPaused = !userPaused;
      clearHeldInputs();
      lastFrameMs = performance.now();
      setSrStatus(userPaused ? 'Pong paused.' : `Resumed Set ${game.setNumber}.`);
      renderAll();
    }

    function finishArcadeRun() {
      syncGamePointsIntoScore();
      host.finishRun({
        score,
        bonusPoints,
        outcome: game.setsWon > 0 ? 'completed' : 'ended',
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
        if (bannerFlash) {
          bannerFlash.timer -= dt;
          if (bannerFlash.timer <= 0) bannerFlash = null;
        }
      }

      if (!isEffectivelyPaused() && game.status !== 'gameover') {
        const stepRes = stepPong(game, dt, {
          up: keys.up,
          down: keys.down,
          pointerY: pointerActive ? pointerTargetY : null,
        });

        if (stepRes.events.length > 0) {
          processEngineEvents(stepRes.events);
        }

        if (stepRes.status === 'powerup_pending') {
          renderAll(nowMs);
          handlePowerUpOrb();
          return;
        }
        if (stepRes.status === 'concede_save_pending') {
          renderAll(nowMs);
          handleConcedeSave();
          return;
        }
        if (stepRes.status === 'set_clear_pending') {
          renderAll(nowMs);
          handleSetClear();
          return;
        }
        if (stepRes.status === 'court_check_pending') {
          renderAll(nowMs);
          handleCourtCheck();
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
      if (userPaused || game.status === 'gameover') return;

      if (key === 'ArrowUp' || key === 'w' || key === 'W') {
        e.preventDefault();
        keys.up = true;
        pointerActive = false;
      } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
        e.preventDefault();
        keys.down = true;
        pointerActive = false;
      }
    }

    function onWindowKeyUp(e) {
      const key = e.key;
      if (key === 'ArrowUp' || key === 'w' || key === 'W') {
        keys.up = false;
      } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
        keys.down = false;
      }
    }

    function onWindowBlur() {
      clearHeldInputs();
    }

    function updatePointerFromEvent(e) {
      if (!boardCanvas) return;
      const rect = boardCanvas.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      const relY = ((e.clientY - rect.top) / rect.height) * ARENA_HEIGHT;
      pointerTargetY = relY;
    }

    function onCanvasPointerDown(e) {
      if (destroyed || asking || hostPaused || userPaused || game.status === 'gameover') return;
      pointerActive = true;
      updatePointerFromEvent(e);
      boardCanvas.setPointerCapture?.(e.pointerId);
    }

    function onCanvasPointerMove(e) {
      if (!pointerActive || isEffectivelyPaused()) return;
      updatePointerFromEvent(e);
    }

    function onCanvasPointerUp(e) {
      pointerActive = false;
      pointerTargetY = null;
      boardCanvas?.releasePointerCapture?.(e.pointerId);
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

    function setTouchAction(act, isDown, btn) {
      if (btn) btn.classList.toggle('is-held', isDown);
      if (act === 'up') keys.up = isDown;
      else if (act === 'down') keys.down = isDown;
    }

    const touchHandlers = [];
    for (const btn of touchButtons) {
      const act = btn.dataset.pgHold;
      const onDown = (e) => {
        e.preventDefault();
        if (destroyed || asking || hostPaused || userPaused || game.status === 'gameover') return;
        pointerActive = false;
        setTouchAction(act, true, btn);
      };
      const onUp = () => setTouchAction(act, false, btn);
      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('pointerleave', onUp);
      touchHandlers.push({ btn, onDown, onUp });
    }

    boardCanvas?.addEventListener('pointerdown', onCanvasPointerDown);
    boardCanvas?.addEventListener('pointermove', onCanvasPointerMove);
    boardCanvas?.addEventListener('pointerup', onCanvasPointerUp);
    boardCanvas?.addEventListener('pointercancel', onCanvasPointerUp);

    pauseBtn?.addEventListener('click', onPauseClick);
    resumeBtn?.addEventListener('click', onPauseClick);
    muteBtn?.addEventListener('click', onMuteClick);
    newGameBtn?.addEventListener('click', onNewGameClick);
    playAgainBtn?.addEventListener('click', onPlayAgainClick);
    endRunBtn?.addEventListener('click', onEndRunClick);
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
        clearHeldInputs();
        if (arenaEl) arenaEl.dataset.pgPaused = 'true';
      },
      resume() {
        if (destroyed) return;
        hostPaused = false;
        lastFrameMs = performance.now();
        if (arenaEl) arenaEl.dataset.pgPaused = isEffectivelyPaused() ? 'true' : 'false';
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
          setNumber: game.setNumber,
          setsWon: game.setsWon,
          bestRally: game.bestRally,
          questionsAnswered: game.questionsAnswered,
        };
      },
      destroy() {
        destroyed = true;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        clearHeldInputs();
        boardCanvas?.removeEventListener('pointerdown', onCanvasPointerDown);
        boardCanvas?.removeEventListener('pointermove', onCanvasPointerMove);
        boardCanvas?.removeEventListener('pointerup', onCanvasPointerUp);
        boardCanvas?.removeEventListener('pointercancel', onCanvasPointerUp);
        pauseBtn?.removeEventListener('click', onPauseClick);
        resumeBtn?.removeEventListener('click', onPauseClick);
        muteBtn?.removeEventListener('click', onMuteClick);
        newGameBtn?.removeEventListener('click', onNewGameClick);
        playAgainBtn?.removeEventListener('click', onPlayAgainClick);
        endRunBtn?.removeEventListener('click', onEndRunClick);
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
        renderer.destroy();
        stageEl.innerHTML = '';
      },
    };
  },
};
