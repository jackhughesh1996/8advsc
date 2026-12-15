/**
 * Neon Soccer — Top-Down 2D Dark Neon Stadium Plug-In for the Science Arcade
 *
 * Rules:
 *  - 2 × 60s halves (+ 30s Golden Goal overtime if tied) in a 2v2 dark neon stadium.
 *  - Move with WASD / Arrow Keys, hold/tap Space to shoot or lunge tackle, E / Shift for Super Shot.
 *  - Spaced-practice Question Terminal triggers:
 *      • Halftime Review (end of Half 1) -> Correct awards +150 pts, +1 Super Shot charge, and a 10s Kickoff Surge.
 *      • Tactical Super Shot Boost (E / Shift / Super Shot button) -> Correct arms a 12s blazing 2× goal Super Shot;
 *        wrong triggers an Opponent Counter-Press surge.
 *      • VAR Goal Save (2 per match) -> Correct overturns a conceded goal (+100 pts) and clears to midfield;
 *        wrong confirms the goal.
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  DEFAULT_HALF_SEC,
  OVERTIME_HALF_SEC,
  DEFAULT_STAMINA_CHECK_SEC,
  HALFTIME_BONUS_POINTS,
  VAR_SAVE_BONUS_POINTS,
  createSoccerGame,
  formatMatchClock,
  formatHalfLabel,
  requestSuperShot,
  resolveSuperShotOutcome,
  resolveVarOutcome,
  resolveHalftimeOutcome,
  resolveStaminaCheckOutcome,
  stepSoccerGame,
} from './soccer-engine.js';
import { createSoccerRenderer } from './soccer-renderer.js';

function resolveQueryOverrides() {
  const result = {
    halfDurationSec: DEFAULT_HALF_SEC,
    overtimeSec: OVERTIME_HALF_SEC,
    staminaCheckSec: DEFAULT_STAMINA_CHECK_SEC,
  };
  if (typeof window === 'undefined') return result;
  try {
    const params = new URLSearchParams(window.location.search);
    const rawHalf = Number(params.get('scHalfSec'));
    if (Number.isFinite(rawHalf) && rawHalf >= 3 && rawHalf <= 180) {
      result.halfDurationSec = rawHalf;
    }
    const rawOt = Number(params.get('scOvertimeSec'));
    if (Number.isFinite(rawOt) && rawOt >= 3 && rawOt <= 120) {
      result.overtimeSec = rawOt;
    }
    const rawCheck = Number(params.get('scCheckSec'));
    if (Number.isFinite(rawCheck) && rawCheck >= 1 && rawCheck <= 120) {
      result.staminaCheckSec = rawCheck;
    }
  } catch {
    // Ignore malformed query string
  }
  return result;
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
      if (cue === 'whistle') {
        playTone({ freq: 2450, endFreq: 2580, duration: 0.14, type: 'sine', gain: 0.03 });
        playTone({ freq: 2580, endFreq: 2400, duration: 0.16, type: 'sine', gain: 0.025, delay: 0.12 });
      } else if (cue === 'kick') {
        playTone({ freq: 170, endFreq: 68, duration: 0.07, type: 'triangle', gain: 0.045 });
      } else if (cue === 'super_kick') {
        playTone({ freq: 240, endFreq: 680, duration: 0.12, type: 'sawtooth', gain: 0.04 });
        playTone({ freq: 140, endFreq: 55, duration: 0.14, type: 'triangle', gain: 0.05 });
      } else if (cue === 'post') {
        playTone({ freq: 740, endFreq: 690, duration: 0.16, type: 'sine', gain: 0.045 });
      } else if (cue === 'save') {
        playTone({ freq: 320, endFreq: 190, duration: 0.09, type: 'triangle', gain: 0.035 });
      } else if (cue === 'goal') {
        playTone({ freq: 523.25, duration: 0.09, type: 'triangle', gain: 0.045, delay: 0 });
        playTone({ freq: 659.25, duration: 0.09, type: 'triangle', gain: 0.045, delay: 0.07 });
        playTone({ freq: 783.99, duration: 0.11, type: 'triangle', gain: 0.05, delay: 0.14 });
        playTone({ freq: 1046.5, duration: 0.2, type: 'sine', gain: 0.05, delay: 0.22 });
      } else if (cue === 'conceded') {
        playTone({ freq: 310, endFreq: 140, duration: 0.24, type: 'sawtooth', gain: 0.04 });
      } else if (cue === 'var_alert') {
        playTone({ freq: 660, duration: 0.08, type: 'triangle', gain: 0.04, delay: 0 });
        playTone({ freq: 880, duration: 0.11, type: 'triangle', gain: 0.04, delay: 0.09 });
      } else if (cue === 'var_ok') {
        playTone({ freq: 523.25, duration: 0.07, type: 'sine', gain: 0.045, delay: 0 });
        playTone({ freq: 659.25, duration: 0.08, type: 'sine', gain: 0.045, delay: 0.06 });
        playTone({ freq: 987.77, duration: 0.15, type: 'sine', gain: 0.05, delay: 0.12 });
      } else if (cue === 'super_armed') {
        playTone({ freq: 440, duration: 0.06, type: 'triangle', gain: 0.04, delay: 0 });
        playTone({ freq: 587.33, duration: 0.07, type: 'triangle', gain: 0.045, delay: 0.05 });
        playTone({ freq: 880, duration: 0.14, type: 'triangle', gain: 0.05, delay: 0.11 });
      } else if (cue === 'pressure') {
        playTone({ freq: 240, endFreq: 120, duration: 0.18, type: 'sawtooth', gain: 0.04 });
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

export const soccerPlugin = {
  id: 'soccer',
  title: 'Neon Soccer',
  tagline:
    'Outscore your rival across two floodlit halves. Trigger Halftime bonuses, blazing Super Shots, and VAR goal saves.',
  genre: 'Neon Sports Arcade',
  badge: '2 Halves · VAR · Super Shot',
  controlsHint: 'WASD / Arrows move · Space kick/tackle · E Super Shot',

  create({ stageEl, host }) {
    const overrides = resolveQueryOverrides();
    let destroyed = false;
    let hostPaused = false;
    let userPaused = false;
    let asking = false;
    let muted = false;

    let game = createSoccerGame({
      halfDurationSec: overrides.halfDurationSec,
      overtimeSec: overrides.overtimeSec,
      staminaCheckSec: overrides.staminaCheckSec,
    });

    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let lastGamePointsSynced = 0;

    let srStatusMessage =
      'Neon Soccer ready. Use WASD or Arrow keys to kick off, Space to shoot or tackle, and E for Super Shot.';

    let rafId = null;
    let lastFrameMs = 0;
    let screenShakeSec = 0;
    let bannerFlash = null;
    const particles = [];
    const popups = [];

    const heldKeys = new Set();
    let touchMoveX = 0;
    let touchMoveY = 0;
    let kickHeld = false;
    let pendingKickRelease = false;
    let pendingTacklePress = false;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sound = createSoundPlayer();
    const renderer = createSoccerRenderer({ prefersReducedMotion });

    stageEl.innerHTML = `
      <div class="sc-arena" data-sc-arena>
        <div class="sc-toolbar" data-sc-toolbar>
          <div class="sc-telemetry" aria-live="polite">
            <span class="sc-metric">
              <span class="sc-metric-label">Score</span>
              <strong class="ft-tabular" data-sc-score>0 – 0</strong>
            </span>
            <span class="sc-sep" aria-hidden="true">·</span>
            <span class="sc-metric">
              <span class="sc-metric-label">Clock</span>
              <strong class="ft-tabular" data-sc-clock>${formatMatchClock(overrides.halfDurationSec)}</strong>
            </span>
            <span class="sc-sep" aria-hidden="true">·</span>
            <span class="sc-metric">
              <span class="sc-metric-label">Half</span>
              <strong class="ft-tabular" data-sc-half>1st Half</strong>
            </span>
            <span class="sc-sep" aria-hidden="true">·</span>
            <span class="sc-metric">
              <span class="sc-metric-label">VAR</span>
              <strong class="ft-tabular" data-sc-var>2 left</strong>
            </span>
            <span class="sc-sep" aria-hidden="true">·</span>
            <span class="sc-metric">
              <span class="sc-metric-label">Super Shot</span>
              <strong class="ft-tabular" data-sc-super>Ready (2)</strong>
            </span>
          </div>

          <div class="sc-toolbar-actions">
            <button type="button" class="sp-hud-btn sc-super-btn" data-sc-super-btn>Super Shot</button>
            <button type="button" class="sp-hud-btn" data-sc-pause aria-pressed="false">Pause</button>
            <button type="button" class="sp-hud-btn" data-sc-mute aria-pressed="false">Sound On</button>
            <button type="button" class="sp-hud-btn" data-sc-new-match>New Match</button>
          </div>
        </div>

        <div class="sr-only" data-sc-sr-status role="status" aria-live="polite"></div>

        <div class="sc-board-frame" data-sc-board-frame>
          <canvas
            class="sc-board-canvas"
            data-sc-canvas
            width="${ARENA_WIDTH}"
            height="${ARENA_HEIGHT}"
            aria-label="Neon Soccer dark floodlit stadium"
          ></canvas>

          <div class="sc-pause-overlay" data-sc-pause-overlay hidden>
            <p class="sc-pause-title">Match Paused</p>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-sc-resume-btn>Resume</button>
          </div>

          <div class="sc-gameover-overlay" data-sc-gameover-overlay hidden>
            <p class="sc-gameover-title" data-sc-gameover-title>Full Time</p>
            <p class="sc-gameover-stats ft-tabular" data-sc-gameover-stats></p>
            <div class="pilot-btn-row">
              <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-sc-play-again>Play Again</button>
              <button type="button" class="pilot-btn pilot-btn-sm" data-sc-end-run>End Run</button>
            </div>
          </div>
        </div>

        <div class="sc-touch-controls" data-sc-touch-controls role="group" aria-label="Soccer pitch controls">
          <button type="button" class="pilot-btn pilot-btn-sm sc-ctrl-btn" data-sc-move="left">←</button>
          <button type="button" class="pilot-btn pilot-btn-sm sc-ctrl-btn" data-sc-move="up">↑</button>
          <button type="button" class="pilot-btn pilot-btn-sm sc-ctrl-btn" data-sc-move="down">↓</button>
          <button type="button" class="pilot-btn pilot-btn-sm sc-ctrl-btn" data-sc-move="right">→</button>
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm sc-ctrl-btn" data-sc-touch-kick>Kick</button>
          <button type="button" class="pilot-btn pilot-btn-sm sc-ctrl-btn" data-sc-touch-super>Super</button>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-sc-arena]');
    const toolbarEl = stageEl.querySelector('[data-sc-toolbar]');
    const scoreEl = stageEl.querySelector('[data-sc-score]');
    const clockEl = stageEl.querySelector('[data-sc-clock]');
    const halfEl = stageEl.querySelector('[data-sc-half]');
    const varEl = stageEl.querySelector('[data-sc-var]');
    const superEl = stageEl.querySelector('[data-sc-super]');
    const superBtn = stageEl.querySelector('[data-sc-super-btn]');
    const pauseBtn = stageEl.querySelector('[data-sc-pause]');
    const muteBtn = stageEl.querySelector('[data-sc-mute]');
    const newMatchBtn = stageEl.querySelector('[data-sc-new-match]');
    const srStatusEl = stageEl.querySelector('[data-sc-sr-status]');
    const pauseOverlayEl = stageEl.querySelector('[data-sc-pause-overlay]');
    const resumeBtn = stageEl.querySelector('[data-sc-resume-btn]');
    const gameoverOverlayEl = stageEl.querySelector('[data-sc-gameover-overlay]');
    const gameoverTitleEl = stageEl.querySelector('[data-sc-gameover-title]');
    const gameoverStatsEl = stageEl.querySelector('[data-sc-gameover-stats]');
    const playAgainBtn = stageEl.querySelector('[data-sc-play-again]');
    const endRunBtn = stageEl.querySelector('[data-sc-end-run]');
    const boardCanvas = stageEl.querySelector('[data-sc-canvas]');
    const touchControlsEl = stageEl.querySelector('[data-sc-touch-controls]');
    const touchMoveBtns = Array.from(stageEl.querySelectorAll('[data-sc-move]'));
    const touchKickBtn = stageEl.querySelector('[data-sc-touch-kick]');
    const touchSuperBtn = stageEl.querySelector('[data-sc-touch-super]');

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
      boardCanvas.style.setProperty('--sc-board-h', `${boardH}px`);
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

    function spawnParticles(worldX, worldY, count, color, speed = 160) {
      if (prefersReducedMotion) return;
      const cap = Math.min(count, 24);
      for (let i = 0; i < cap; i += 1) {
        const angle = (Math.PI * 2 * i) / cap + Math.random() * 0.45;
        const mag = speed * (0.4 + Math.random() * 0.75);
        particles.push({
          x: worldX,
          y: worldY,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag,
          r: 2 + Math.random() * 2.4,
          color,
          life: 0.34 + Math.random() * 0.25,
          maxLife: 0.59,
        });
      }
    }

    function spawnPopup(worldX, worldY, text, color = '#fde047') {
      popups.push({
        x: worldX,
        y: worldY,
        text,
        color,
        life: 1.05,
        maxLife: 1.05,
      });
    }

    function canTriggerSuperShotNow() {
      if (destroyed || asking || userPaused || hostPaused) return false;
      if (game.superShotCharges <= 0 || game.superShotActiveSec > 0) return false;
      return game.status === 'ready' || game.status === 'playing';
    }

    function clearInputs() {
      heldKeys.clear();
      touchMoveX = 0;
      touchMoveY = 0;
      kickHeld = false;
      pendingKickRelease = false;
      pendingTacklePress = false;
    }

    function renderHud() {
      if (destroyed) return;

      if (scoreEl) scoreEl.textContent = `${game.playerGoals} – ${game.aiGoals}`;
      if (clockEl) clockEl.textContent = formatMatchClock(game.halfClockSec);
      if (halfEl) halfEl.textContent = formatHalfLabel(game.half);

      if (varEl) {
        varEl.textContent = `${game.varSavesLeft} left`;
        varEl.style.color = game.varSavesLeft > 0 ? '#38bdf8' : '#94a3b8';
      }

      if (superEl) {
        if (game.superShotActiveSec > 0) {
          superEl.textContent = `2× (${Math.ceil(game.superShotActiveSec)}s)`;
          superEl.style.color = '#facc15';
        } else if (game.superShotCharges > 0) {
          superEl.textContent = `Ready (${game.superShotCharges})`;
          superEl.style.color = '#34d399';
        } else {
          superEl.textContent = 'Used';
          superEl.style.color = '#94a3b8';
        }
      }

      const superReady = canTriggerSuperShotNow();
      if (superBtn) {
        superBtn.disabled = !superReady;
        superBtn.classList.toggle('is-ready', superReady);
      }
      if (touchSuperBtn) {
        touchSuperBtn.disabled = !superReady;
      }

      if (pauseBtn) {
        pauseBtn.textContent = userPaused ? 'Resume' : 'Pause';
        pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
        pauseBtn.disabled = game.status === 'full_time' || asking;
      }

      if (pauseOverlayEl) {
        const showPause = userPaused && game.status !== 'full_time' && !asking;
        pauseOverlayEl.hidden = !showPause;
      }

      if (gameoverOverlayEl) {
        const isOver = game.status === 'full_time';
        gameoverOverlayEl.hidden = !isOver;
        if (isOver) {
          if (gameoverTitleEl) {
            if (game.playerGoals > game.aiGoals) {
              gameoverTitleEl.textContent =
                game.matchEndReason === 'golden_goal' ? 'Golden Goal Victory!' : 'Full Time — Victory!';
            } else if (game.playerGoals < game.aiGoals) {
              gameoverTitleEl.textContent =
                game.matchEndReason === 'golden_goal' ? 'Golden Goal Defeat' : 'Full Time';
            } else {
              gameoverTitleEl.textContent = 'Full Time — Draw';
            }
          }
          if (gameoverStatsEl) {
            gameoverStatsEl.textContent = `Final ${game.playerGoals} – ${game.aiGoals} · ${game.shotsOnTarget} shots · ${game.saves} saves · ${game.varSavesSuccess} VAR overturned`;
          }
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
        arenaEl.dataset.scStatus = game.status;
        arenaEl.dataset.scPlayerGoals = String(game.playerGoals);
        arenaEl.dataset.scAiGoals = String(game.aiGoals);
        arenaEl.dataset.scCurrentHalf = String(game.half);
        arenaEl.dataset.scVarLeft = String(game.varSavesLeft);
        arenaEl.dataset.scSuperCharges = String(game.superShotCharges);
        arenaEl.dataset.scSuperActive = game.superShotActiveSec > 0 ? 'true' : 'false';
        arenaEl.dataset.scPaused = isEffectivelyPaused() ? 'true' : 'false';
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

    async function handleVarCheck() {
      if (destroyed || asking || game.status !== 'var_pending') return;
      asking = true;
      clearInputs();
      sound.play('var_alert', muted);
      setSrStatus('VAR Check! Answer correctly to overturn the rival goal.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: 'VAR CHECK — Goal Review',
          subtitle: buildQueueSubtitle(
            `Correct overturns the goal (NO GOAL + ${VAR_SAVE_BONUS_POINTS} pts); wrong confirms the goal.`
          ),
          count: 1,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveVarOutcome(game, isCorrect);
        syncGamePointsIntoScore();

        if (res.overturned) {
          sound.play('var_ok', muted);
          spawnParticles(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.5, 20, '#34d399', 175);
          spawnPopup(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.44, `NO GOAL! +${res.bonusPoints}`, '#34d399');
          bannerFlash = {
            title: 'VAR OVERTURNED · NO GOAL!',
            subtitle: `Ball cleared to midfield · +${res.bonusPoints} pts`,
            color: '#34d399',
            timer: 2.1,
          };
          setSrStatus(`VAR overturned! No goal. Score remains ${game.playerGoals} to ${game.aiGoals}.`);
        } else {
          sound.play('conceded', muted);
          screenShakeSec = 0.25;
          bannerFlash = {
            title: 'VAR CONFIRMED · GOAL STANDS',
            subtitle: `Score ${game.playerGoals} – ${game.aiGoals}`,
            color: '#fb7185',
            timer: 2.0,
          };
          setSrStatus(`VAR upheld. Rival goal stands. Score ${game.playerGoals} to ${game.aiGoals}.`);
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function handleHalftime() {
      if (destroyed || asking || game.status !== 'halftime_pending') return;
      asking = true;
      clearInputs();
      sound.play('whistle', muted);
      setSrStatus('Halftime! Answer the Team Talk question for a bonus and Super Shot charge.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: 'Halftime Team Talk — Half 1 Complete',
          subtitle: buildQueueSubtitle(
            `Correct awards +${HALFTIME_BONUS_POINTS} pts, +1 Super Shot charge, and a 10s Kickoff Surge.`
          ),
          count: 1,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveHalftimeOutcome(game, isCorrect);
        syncGamePointsIntoScore();

        sound.play(isCorrect ? 'super_armed' : 'whistle', muted);
        bannerFlash = {
          title: '2ND HALF KICKOFF',
          subtitle: isCorrect
            ? `+${res.bonusPoints} Halftime Bonus · +1 Super Shot · 10s Surge!`
            : 'Second half underway — press hard!',
          color: isCorrect ? '#facc15' : '#38bdf8',
          timer: 2.3,
        };
        setSrStatus(
          isCorrect
            ? `Second half underway with +${res.bonusPoints} bonus points and a Kickoff Surge!`
            : 'Second half underway.'
        );

        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function handleStaminaCheck() {
      if (destroyed || asking || game.status !== 'stamina_check_pending') return;
      asking = true;
      clearInputs();
      sound.play('whistle', muted);
      setSrStatus('Mid-Match Stamina Check! Answer correctly for a speed surge and bonus points.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Mid-Match Stamina Check — ${formatHalfLabel(game.half)}`,
          subtitle: buildQueueSubtitle(
            'Correct gives +50 pts and a 6s Sprint Boost; wrong causes brief fatigue.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const res = resolveStaminaCheckOutcome(game, outcome || false);
        syncGamePointsIntoScore();

        sound.play(res.boosted ? 'super_armed' : 'whistle', muted);
        bannerFlash = {
          title: res.boosted
            ? 'SPRINT BOOST ACTIVE!'
            : res.salvaged
              ? 'PARTIAL CREDIT · STEADY PACE'
              : 'SHORT BREATHER · FATIGUE',
          subtitle: res.boosted
            ? `+${res.bonusPoints} Stamina Bonus · 6s Sprint Speed!`
            : res.salvaged
              ? 'Good effort — no stamina penalty applied.'
              : '4s slight fatigue — regain momentum!',
          color: res.boosted ? '#34d399' : res.salvaged ? '#38bdf8' : '#f59e0b',
          timer: 1.9,
        };
        setSrStatus(
          res.boosted
            ? `Sprint Boost active with +${res.bonusPoints} bonus points!`
            : res.salvaged
              ? 'Partial credit earned. Play resumes at steady pace.'
              : 'Stamina check missed; brief fatigue applied.'
        );
        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function triggerSuperShot() {
      if (!canTriggerSuperShotNow()) return;
      if (!requestSuperShot(game)) return;
      asking = true;
      clearInputs();
      setSrStatus('Super Shot Boost requested. Answer correctly to unleash a blazing 2× shot.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Super Shot Boost — ${formatHalfLabel(game.half)}`,
          subtitle: buildQueueSubtitle(
            'Correct arms a 12s blazing Super Shot (2× goal points); wrong triggers an Opponent Counter-Press.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveSuperShotOutcome(game, isCorrect);
        syncGamePointsIntoScore();

        if (res.activated) {
          sound.play('super_armed', muted);
          spawnParticles(game.player.x, game.player.y, 20, '#facc15', 175);
          bannerFlash = {
            title: 'SUPER SHOT ARMED · 2× GOAL POINTS!',
            subtitle: '12 seconds to unleash a blazing strike',
            color: '#facc15',
            timer: 2.1,
          };
          setSrStatus('Super Shot armed! Next strike flies at blazing speed for double goal points.');
        } else {
          sound.play('pressure', muted);
          screenShakeSec = 0.2;
          bannerFlash = {
            title: 'SUPER SHOT MISSED · RIVAL PRESS!',
            subtitle: 'Opponent surges forward for 8 seconds',
            color: '#fb7185',
            timer: 2.0,
          };
          setSrStatus('Super Shot check missed. Opponent counter-press active.');
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    function processEngineEvents(events) {
      for (const ev of events) {
        if (ev.type === 'match_started') {
          sound.play('whistle', muted);
          setSrStatus('Kickoff! Match underway.');
        } else if (ev.type === 'kick') {
          sound.play(ev.isSuperShot ? 'super_kick' : 'kick', muted);
          if (ev.isSuperShot) {
            spawnParticles(ev.x, ev.y, 16, '#facc15', 165);
          }
        } else if (ev.type === 'tackle_steal') {
          sound.play('save', muted);
          spawnPopup(ev.x, ev.y - 18, `STEAL +${ev.points}`, '#38bdf8');
        } else if (ev.type === 'post_hit') {
          sound.play('post', muted);
          screenShakeSec = 0.14;
          spawnParticles(ev.x, ev.y, 12, '#f8fafc', 140);
          spawnPopup(ev.x, ev.y - 16, 'CLANG!', '#f8fafc');
        } else if (ev.type === 'keeper_save') {
          sound.play('save', muted);
          spawnParticles(ev.x, ev.y, 10, '#38bdf8', 120);
          if (ev.side === 'player') {
            spawnPopup(ev.x + 24, ev.y - 18, 'SAVE!', '#38bdf8');
          }
        } else if (ev.type === 'goal_scored') {
          sound.play('goal', muted);
          screenShakeSec = 0.24;
          spawnParticles(ev.x, ev.y, 24, ev.isSuperShot ? '#facc15' : '#38bdf8', 210);
          spawnPopup(ARENA_WIDTH * 0.5, 210, `${ev.isSuperShot ? 'SUPER GOAL!' : 'GOAL!'} +${ev.points}`, '#facc15');
          bannerFlash = {
            title: ev.isSuperShot ? 'SUPER GOAL!!' : 'GOAL!!',
            subtitle: `You ${game.playerGoals} – ${game.aiGoals} Rival (+${ev.points} pts)`,
            color: '#facc15',
            timer: 1.5,
          };
          setSrStatus(`Goal! Score is now ${game.playerGoals} to ${game.aiGoals}.`);
        } else if (ev.type === 'goal_conceded') {
          sound.play('conceded', muted);
          screenShakeSec = 0.22;
          spawnParticles(ev.x, ev.y, 18, '#fb7185', 170);
          bannerFlash = {
            title: 'RIVAL GOAL',
            subtitle: `You ${game.playerGoals} – ${game.aiGoals} Rival`,
            color: '#fb7185',
            timer: 1.4,
          };
          setSrStatus(`Rival scored. Score is ${game.playerGoals} to ${game.aiGoals}.`);
        } else if (ev.type === 'golden_goal_started') {
          sound.play('whistle', muted);
          bannerFlash = {
            title: 'GOLDEN GOAL OVERTIME!',
            subtitle: 'Next goal wins the match',
            color: '#facc15',
            timer: 2.2,
          };
          setSrStatus('Scores tied at full time! Golden Goal overtime underway.');
        } else if (ev.type === 'match_over') {
          sound.play('whistle', muted);
          setSrStatus(
            `Full time! Final score ${game.playerGoals} to ${game.aiGoals}.`
          );
        }
      }
    }

    function readMoveInput() {
      let mx = touchMoveX;
      let my = touchMoveY;
      if (heldKeys.has('ArrowLeft') || heldKeys.has('KeyA')) mx -= 1;
      if (heldKeys.has('ArrowRight') || heldKeys.has('KeyD')) mx += 1;
      if (heldKeys.has('ArrowUp') || heldKeys.has('KeyW')) my -= 1;
      if (heldKeys.has('ArrowDown') || heldKeys.has('KeyS')) my += 1;
      return { moveX: mx, moveY: my };
    }

    function resetGame() {
      if (destroyed || asking) return;
      game = createSoccerGame({
        halfDurationSec: overrides.halfDurationSec,
        overtimeSec: overrides.overtimeSec,
      });
      lastGamePointsSynced = 0;
      userPaused = false;
      screenShakeSec = 0;
      bannerFlash = null;
      particles.length = 0;
      popups.length = 0;
      clearInputs();
      setSrStatus('New Neon Soccer match ready.');
      lastFrameMs = performance.now();
      renderAll(lastFrameMs);
    }

    function toggleUserPause() {
      if (destroyed || asking || hostPaused || game.status === 'full_time') return;
      userPaused = !userPaused;
      if (userPaused) clearInputs();
      lastFrameMs = performance.now();
      setSrStatus(userPaused ? 'Neon Soccer paused.' : 'Neon Soccer resumed.');
      renderAll();
    }

    function finishArcadeRun() {
      syncGamePointsIntoScore();
      host.finishRun({
        score,
        bonusPoints,
        outcome: game.status === 'full_time' ? 'completed' : 'ended',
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
          pop.y -= 28 * dt;
        }
        if (screenShakeSec > 0) screenShakeSec = Math.max(0, screenShakeSec - dt);
        if (bannerFlash) {
          bannerFlash.timer -= dt;
          if (bannerFlash.timer <= 0) bannerFlash = null;
        }
      }

      if (!isEffectivelyPaused() && game.status !== 'full_time') {
        const { moveX, moveY } = readMoveInput();
        const stepRes = stepSoccerGame(game, dt, {
          moveX,
          moveY,
          kickHeld,
          kickReleased: pendingKickRelease,
          tacklePressed: pendingTacklePress,
        });
        pendingKickRelease = false;
        pendingTacklePress = false;

        if (stepRes.events.length > 0) {
          processEngineEvents(stepRes.events);
        }

        if (stepRes.status === 'var_pending') {
          renderAll(nowMs);
          handleVarCheck();
          return;
        }
        if (stepRes.status === 'halftime_pending') {
          renderAll(nowMs);
          handleHalftime();
          return;
        }
        if (stepRes.status === 'stamina_check_pending') {
          renderAll(nowMs);
          handleStaminaCheck();
          return;
        }
        if (stepRes.status === 'full_time') {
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

      const code = e.code;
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
      if (userPaused || game.status === 'full_time') return;

      if (
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'KeyA' ||
        code === 'KeyD' ||
        code === 'KeyW' ||
        code === 'KeyS'
      ) {
        e.preventDefault();
        heldKeys.add(code);
      } else if (code === 'Space') {
        e.preventDefault();
        if (!kickHeld) {
          kickHeld = true;
        }
      } else if (key === 'e' || key === 'E' || code === 'ShiftLeft' || code === 'ShiftRight') {
        if (canTriggerSuperShotNow()) {
          e.preventDefault();
          triggerSuperShot();
        }
      }
    }

    function onWindowKeyUp(e) {
      const code = e.code;
      heldKeys.delete(code);
      if (code === 'Space' && kickHeld) {
        kickHeld = false;
        pendingKickRelease = true;
      }
    }

    function onWindowBlur() {
      clearInputs();
    }

    function onCanvasPointerDown(e) {
      if (destroyed || asking || hostPaused || userPaused || game.status === 'full_time') return;
      if (!boardCanvas) return;
      const rect = boardCanvas.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const worldX = ((e.clientX - rect.left) / rect.width) * ARENA_WIDTH;
      const worldY = ((e.clientY - rect.top) / rect.height) * ARENA_HEIGHT;
      const dx = worldX - game.player.x;
      const dy = worldY - game.player.y;
      const len = Math.hypot(dx, dy);
      if (len > 4) {
        game.player.facingX = dx / len;
        game.player.facingY = dy / len;
      }
      if (game.status === 'ready') {
        game.status = 'playing';
      }
      pendingTacklePress = true;
    }

    function onSuperClick(e) {
      e.currentTarget?.blur?.();
      triggerSuperShot();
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

    function onNewMatchClick(e) {
      e.currentTarget?.blur?.();
      resetGame();
    }

    function onPlayAgainClick() {
      resetGame();
    }

    function onEndRunClick() {
      finishArcadeRun();
    }

    const touchHandlers = [];
    for (const btn of touchMoveBtns) {
      const dir = btn.dataset.scMove;
      const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
      const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
      const onDown = (e) => {
        e.preventDefault();
        btn.classList.add('is-held');
        touchMoveX = dx;
        touchMoveY = dy;
      };
      const onUp = () => {
        btn.classList.remove('is-held');
        if (touchMoveX === dx) touchMoveX = 0;
        if (touchMoveY === dy) touchMoveY = 0;
      };
      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('pointerleave', onUp);
      touchHandlers.push({ btn, onDown, onUp });
    }

    const onTouchKickDown = (e) => {
      e.preventDefault();
      touchKickBtn?.classList.add('is-held');
      kickHeld = true;
    };
    const onTouchKickUp = () => {
      touchKickBtn?.classList.remove('is-held');
      if (kickHeld) {
        kickHeld = false;
        pendingKickRelease = true;
      }
    };
    touchKickBtn?.addEventListener('pointerdown', onTouchKickDown);
    touchKickBtn?.addEventListener('pointerup', onTouchKickUp);
    touchKickBtn?.addEventListener('pointercancel', onTouchKickUp);
    touchKickBtn?.addEventListener('pointerleave', onTouchKickUp);

    boardCanvas?.addEventListener('pointerdown', onCanvasPointerDown);
    superBtn?.addEventListener('click', onSuperClick);
    touchSuperBtn?.addEventListener('click', onSuperClick);
    pauseBtn?.addEventListener('click', onPauseClick);
    resumeBtn?.addEventListener('click', onPauseClick);
    muteBtn?.addEventListener('click', onMuteClick);
    newMatchBtn?.addEventListener('click', onNewMatchClick);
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
        clearInputs();
        if (arenaEl) arenaEl.dataset.scPaused = 'true';
      },
      resume() {
        if (destroyed) return;
        hostPaused = false;
        lastFrameMs = performance.now();
        if (arenaEl) arenaEl.dataset.scPaused = isEffectivelyPaused() ? 'true' : 'false';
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
          playerGoals: game.playerGoals,
          aiGoals: game.aiGoals,
          shotsOnTarget: game.shotsOnTarget,
          saves: game.saves,
          varSavesSuccess: game.varSavesSuccess,
          questionsAnswered: game.questionsAnswered,
        };
      },
      destroy() {
        destroyed = true;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        boardCanvas?.removeEventListener('pointerdown', onCanvasPointerDown);
        superBtn?.removeEventListener('click', onSuperClick);
        touchSuperBtn?.removeEventListener('click', onSuperClick);
        pauseBtn?.removeEventListener('click', onPauseClick);
        resumeBtn?.removeEventListener('click', onPauseClick);
        muteBtn?.removeEventListener('click', onMuteClick);
        newMatchBtn?.removeEventListener('click', onNewMatchClick);
        playAgainBtn?.removeEventListener('click', onPlayAgainClick);
        endRunBtn?.removeEventListener('click', onEndRunClick);
        touchKickBtn?.removeEventListener('pointerdown', onTouchKickDown);
        touchKickBtn?.removeEventListener('pointerup', onTouchKickUp);
        touchKickBtn?.removeEventListener('pointercancel', onTouchKickUp);
        touchKickBtn?.removeEventListener('pointerleave', onTouchKickUp);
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
