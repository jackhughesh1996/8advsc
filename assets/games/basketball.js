/**
 * Neon Hoops — 1v1 Midnight Streetball Plug-In for the Science Arcade
 *
 * Rules:
 *  - Two 75s halves (+ 30s Sudden-Death Overtime if tied) on a neon midnight street court.
 *  - Move with A/D or Left/Right Arrows, Jump with W/Up Arrow, hold/release Space to Shoot (or tap Space to Dunk/Steal/Block), E or Shift for Fire Mode.
 *  - Spaced-practice Question Terminal triggers:
 *      • Gold Money Ball (midcourt collectible & Halftime) -> Correct arms 2× basket value + 150 bonus pts
 *      • Fire Mode (E / Shift / Fire Mode button) -> Correct ignites 14s ON FIRE! boost (speed, jump, wider sweet spot, 1.5× arcade score); wrong triggers 8s Rival Lockdown
 *      • Clutch Moments (2 per match) -> Rejects rival lead-taking shots or drains trailing buzzer-beaters (+120 bonus pts)
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  DEFAULT_HALF_SEC,
  OVERTIME_HALF_SEC,
  DEFAULT_ENERGY_CHECK_SEC,
  HALFTIME_BONUS_POINTS,
  MONEY_BALL_BONUS_POINTS,
  CLUTCH_SAVE_BONUS_POINTS,
  createBasketballGame,
  formatMatchClock,
  formatHalfLabel,
  startBasketballMatch,
  requestFireMode,
  resolveFireOutcome,
  resolveMoneyBallOutcome,
  resolveHalftimeOutcome,
  resolveClutchOutcome,
  resolveEnergyCheckOutcome,
  stepBasketballGame,
} from './basketball-engine.js';
import { createBasketballRenderer } from './basketball-renderer.js';
import { createGameSound } from './sfx-engine.js';

function resolveQueryOverrides() {
  const result = {
    halfDurationSec: DEFAULT_HALF_SEC,
    overtimeSec: OVERTIME_HALF_SEC,
    energyCheckSec: DEFAULT_ENERGY_CHECK_SEC,
  };
  if (typeof window === 'undefined') return result;
  try {
    const params = new URLSearchParams(window.location.search);
    const rawHalf = Number(params.get('bkHalfSec'));
    if (Number.isFinite(rawHalf) && rawHalf >= 3 && rawHalf <= 180) {
      result.halfDurationSec = rawHalf;
    }
    const rawOt = Number(params.get('bkOvertimeSec'));
    if (Number.isFinite(rawOt) && rawOt >= 3 && rawOt <= 120) {
      result.overtimeSec = rawOt;
    }
    const rawCheck = Number(params.get('bkCheckSec'));
    if (Number.isFinite(rawCheck) && rawCheck >= 1 && rawCheck <= 120) {
      result.energyCheckSec = rawCheck;
    }
  } catch {
    // Ignore malformed query string
  }
  return result;
}

function createBasketballSound(host) {
  return createGameSound(host, (cue, { playTone, playNoise, extra }) => {
    if (cue === 'tipoff') {
      playTone({ freq: 2300, endFreq: 2520, duration: 0.12, type: 'sine', gain: 0.028 });
    } else if (cue === 'jump') {
      playTone({ freq: 190, endFreq: 340, duration: 0.055, type: 'triangle', gain: 0.024 });
    } else if (cue === 'shot') {
      playNoise({ duration: 0.065, filterType: 'bandpass', freq: 1100, endFreq: 650, gain: 0.024 });
      if (extra?.quality === 'perfect' || extra?.quality === 'great') {
        playTone({ freq: 740, endFreq: 980, duration: 0.06, type: 'sine', gain: 0.028 });
      }
    } else if (cue === 'dribble' || cue === 'bounce') {
      playTone({ freq: 135, endFreq: 75, duration: 0.055, type: 'sine', gain: 0.025 });
    } else if (cue === 'rebound') {
      playTone({ freq: 165, endFreq: 105, duration: 0.065, type: 'triangle', gain: 0.034 });
    } else if (cue === 'swish') {
      playNoise({ duration: 0.09, filterType: 'bandpass', freq: 2200, endFreq: 1100, gain: 0.032 });
      playTone({ freq: 620, endFreq: 1120, duration: 0.11, type: 'sine', gain: 0.035 });
      playTone({ freq: 880, duration: 0.14, type: 'triangle', gain: 0.04, delay: 0.06 });
    } else if (cue === 'basket') {
      playTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.04, delay: 0 });
      playTone({ freq: 659.25, duration: 0.09, type: 'triangle', gain: 0.04, delay: 0.06 });
      playTone({ freq: 783.99, duration: 0.14, type: 'sine', gain: 0.045, delay: 0.12 });
    } else if (cue === 'dunk') {
      playTone({ freq: 140, endFreq: 52, duration: 0.18, type: 'sawtooth', gain: 0.05 });
      playNoise({ duration: 0.09, filterType: 'lowpass', freq: 520, endFreq: 180, gain: 0.036 });
      playTone({ freq: 587.33, duration: 0.14, type: 'triangle', gain: 0.045, delay: 0.08 });
    } else if (cue === 'ai_dunk') {
      playTone({ freq: 130, endFreq: 52, duration: 0.16, type: 'sawtooth', gain: 0.045 });
      playNoise({ duration: 0.08, filterType: 'lowpass', freq: 440, endFreq: 150, gain: 0.03 });
    } else if (cue === 'rim' || cue === 'backboard') {
      playTone({ freq: 510, endFreq: 380, duration: 0.09, type: 'triangle', gain: 0.035 });
    } else if (cue === 'steal' || cue === 'block') {
      playTone({ freq: 340, endFreq: 680, duration: 0.09, type: 'triangle', gain: 0.04 });
    } else if (cue === 'steal_whiff') {
      playNoise({ duration: 0.065, filterType: 'bandpass', freq: 820, endFreq: 320, gain: 0.024 });
    } else if (cue === 'ai_steal') {
      playTone({ freq: 290, endFreq: 175, duration: 0.09, type: 'sawtooth', gain: 0.034 });
    } else if (cue === 'fire') {
      playTone({ freq: 440, duration: 0.06, type: 'triangle', gain: 0.04, delay: 0 });
      playTone({ freq: 659.25, duration: 0.07, type: 'triangle', gain: 0.045, delay: 0.05 });
      playTone({ freq: 987.77, duration: 0.16, type: 'sine', gain: 0.05, delay: 0.1 });
    } else if (cue === 'money_pickup_spawned') {
      playTone({ freq: 880, duration: 0.06, type: 'sine', gain: 0.034, delay: 0 });
      playTone({ freq: 1174.66, duration: 0.09, type: 'sine', gain: 0.038, delay: 0.05 });
    } else if (cue === 'money_ball') {
      playTone({ freq: 783.99, duration: 0.08, type: 'sine', gain: 0.045, delay: 0 });
      playTone({ freq: 1046.5, duration: 0.16, type: 'sine', gain: 0.05, delay: 0.07 });
    } else if (cue === 'money_missed') {
      playTone({ freq: 320, endFreq: 180, duration: 0.12, type: 'triangle', gain: 0.032 });
    } else if (cue === 'clutch_alert') {
      playTone({ freq: 660, duration: 0.08, type: 'triangle', gain: 0.04, delay: 0 });
      playTone({ freq: 880, duration: 0.12, type: 'triangle', gain: 0.045, delay: 0.09 });
    } else if (cue === 'buzzer') {
      playTone({ freq: 220, endFreq: 185, duration: 0.28, type: 'sawtooth', gain: 0.045 });
    } else if (cue === 'match_win') {
      playTone({ freq: 220, endFreq: 195, duration: 0.18, type: 'sawtooth', gain: 0.032, delay: 0 });
      playTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0.18 });
      playTone({ freq: 659.25, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0.25 });
      playTone({ freq: 783.99, duration: 0.09, type: 'triangle', gain: 0.05, delay: 0.32 });
      playTone({ freq: 1046.5, duration: 0.22, type: 'sine', gain: 0.055, delay: 0.4 });
    } else if (cue === 'lockdown') {
      playTone({ freq: 250, endFreq: 130, duration: 0.18, type: 'sawtooth', gain: 0.04 });
    }
  });
}

export const basketballPlugin = {
  id: 'basketball',
  title: 'Neon Hoops',
  tagline:
    '1v1 midnight streetball vs AI. Drain 3s and slams, claim Gold Money Balls, ignite Fire Mode, and win Clutch moments.',
  genre: 'Neon Sports Arcade',
  badge: '1v1 Streetball · Fire · Clutch',
  controlsHint: 'A/D move · W jump · Hold Space shoot · E Fire Mode',

  create({ stageEl, host }) {
    const overrides = resolveQueryOverrides();
    let destroyed = false;
    let hostPaused = false;
    let userPaused = false;
    let asking = false;

    let game = createBasketballGame({
      halfDurationSec: overrides.halfDurationSec,
      overtimeSec: overrides.overtimeSec,
      energyCheckSec: overrides.energyCheckSec,
    });

    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let lastGamePointsSynced = 0;

    let srStatusMessage =
      'Neon Hoops ready. Use A and D or Arrow keys to move, W or Up to jump, hold Space to shoot, and E for Fire Mode.';

    let rafId = null;
    let lastFrameMs = 0;
    let screenShakeSec = 0;
    let bannerFlash = null;
    const particles = [];
    const popups = [];

    const heldKeys = new Set();
    let touchMoveX = 0;
    let pendingJumpPress = false;
    let actionHeld = false;
    let pendingActionPress = false;
    let pendingActionRelease = false;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sound = createBasketballSound(host);
    const renderer = createBasketballRenderer({ prefersReducedMotion });

    stageEl.innerHTML = `
      <div class="bk-arena" data-bk-arena>
        <div class="bk-toolbar" data-bk-toolbar>
          <div class="bk-telemetry" aria-live="polite">
            <span class="bk-metric">
              <span class="bk-metric-label">Score</span>
              <strong class="ft-tabular" data-bk-score>0 – 0</strong>
            </span>
            <span class="bk-sep" aria-hidden="true">·</span>
            <span class="bk-metric">
              <span class="bk-metric-label">Clock</span>
              <strong class="ft-tabular" data-bk-clock>${formatMatchClock(overrides.halfDurationSec)}</strong>
            </span>
            <span class="bk-sep" aria-hidden="true">·</span>
            <span class="bk-metric">
              <span class="bk-metric-label">Half</span>
              <strong class="ft-tabular" data-bk-half>1st Half</strong>
            </span>
            <span class="bk-sep" aria-hidden="true">·</span>
            <span class="bk-metric">
              <span class="bk-metric-label">Clutch</span>
              <strong class="ft-tabular" data-bk-clutch>2 left</strong>
            </span>
            <span class="bk-sep" aria-hidden="true">·</span>
            <span class="bk-metric">
              <span class="bk-metric-label">Fire</span>
              <strong class="ft-tabular" data-bk-fire>Ready (2)</strong>
            </span>
            <span class="bk-sep" data-bk-money-sep aria-hidden="true" hidden>·</span>
            <span class="bk-metric" data-bk-money-wrap hidden>
              <strong class="ft-tabular" style="color: #facc15;">Money Ball 2×</strong>
            </span>
          </div>

          <div class="bk-toolbar-actions">
            <button type="button" class="sp-hud-btn bk-fire-btn" data-bk-fire-btn>Fire Mode</button>
            <button type="button" class="sp-hud-btn" data-bk-pause aria-pressed="false">Pause</button>
            <button type="button" class="sp-hud-btn" data-bk-new-match>New Match</button>
          </div>
        </div>

        <div class="sr-only" data-bk-sr-status role="status" aria-live="polite"></div>

        <div class="bk-board-frame" data-bk-board-frame>
          <canvas
            class="bk-board-canvas"
            data-bk-canvas
            width="${ARENA_WIDTH}"
            height="${ARENA_HEIGHT}"
            aria-label="Neon Hoops midnight streetball court"
          ></canvas>

          <div class="bk-pause-overlay" data-bk-pause-overlay hidden>
            <p class="bk-pause-title">Match Paused</p>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-bk-resume-btn>Resume</button>
          </div>

          <div class="bk-gameover-overlay" data-bk-gameover-overlay hidden>
            <p class="bk-gameover-title" data-bk-gameover-title>Final Buzzer</p>
            <p class="bk-gameover-stats ft-tabular" data-bk-gameover-stats></p>
            <div class="pilot-btn-row">
              <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-bk-play-again>Play Again</button>
              <button type="button" class="pilot-btn pilot-btn-sm" data-bk-end-run>End Run</button>
            </div>
          </div>
        </div>

        <div class="bk-touch-controls" data-bk-touch-controls role="group" aria-label="Basketball court controls">
          <button type="button" class="pilot-btn pilot-btn-sm bk-ctrl-btn" data-bk-move="left">←</button>
          <button type="button" class="pilot-btn pilot-btn-sm bk-ctrl-btn" data-bk-move="right">→</button>
          <button type="button" class="pilot-btn pilot-btn-sm bk-ctrl-btn" data-bk-touch-jump>Jump</button>
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm bk-ctrl-btn" data-bk-touch-shoot>Shoot / Steal</button>
          <button type="button" class="pilot-btn pilot-btn-sm bk-ctrl-btn" data-bk-touch-fire>Fire</button>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-bk-arena]');
    const toolbarEl = stageEl.querySelector('[data-bk-toolbar]');
    const scoreEl = stageEl.querySelector('[data-bk-score]');
    const clockEl = stageEl.querySelector('[data-bk-clock]');
    const halfEl = stageEl.querySelector('[data-bk-half]');
    const clutchEl = stageEl.querySelector('[data-bk-clutch]');
    const fireEl = stageEl.querySelector('[data-bk-fire]');
    const moneySepEl = stageEl.querySelector('[data-bk-money-sep]');
    const moneyWrapEl = stageEl.querySelector('[data-bk-money-wrap]');
    const fireBtn = stageEl.querySelector('[data-bk-fire-btn]');
    const pauseBtn = stageEl.querySelector('[data-bk-pause]');
    const newMatchBtn = stageEl.querySelector('[data-bk-new-match]');
    const srStatusEl = stageEl.querySelector('[data-bk-sr-status]');
    const pauseOverlayEl = stageEl.querySelector('[data-bk-pause-overlay]');
    const resumeBtn = stageEl.querySelector('[data-bk-resume-btn]');
    const gameoverOverlayEl = stageEl.querySelector('[data-bk-gameover-overlay]');
    const gameoverTitleEl = stageEl.querySelector('[data-bk-gameover-title]');
    const gameoverStatsEl = stageEl.querySelector('[data-bk-gameover-stats]');
    const playAgainBtn = stageEl.querySelector('[data-bk-play-again]');
    const endRunBtn = stageEl.querySelector('[data-bk-end-run]');
    const boardCanvas = stageEl.querySelector('[data-bk-canvas]');
    const touchControlsEl = stageEl.querySelector('[data-bk-touch-controls]');
    const touchMoveBtns = Array.from(stageEl.querySelectorAll('[data-bk-move]'));
    const touchJumpBtn = stageEl.querySelector('[data-bk-touch-jump]');
    const touchShootBtn = stageEl.querySelector('[data-bk-touch-shoot]');
    const touchFireBtn = stageEl.querySelector('[data-bk-touch-fire]');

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
      boardCanvas.style.setProperty('--bk-board-h', `${boardH}px`);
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
      if (srStatusEl) srStatusEl.textContent = text;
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
      host.updateHud({ score, streak, bestStreak });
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

    function canTriggerFireNow() {
      if (destroyed || asking || userPaused || hostPaused) return false;
      if (game.fireCharges <= 0 || game.fireActiveSec > 0) return false;
      return game.status === 'ready' || game.status === 'playing';
    }

    function clearInputs() {
      heldKeys.clear();
      touchMoveX = 0;
      pendingJumpPress = false;
      actionHeld = false;
      pendingActionPress = false;
      pendingActionRelease = false;
    }

    function renderHud() {
      if (destroyed) return;

      if (scoreEl) scoreEl.textContent = `${game.playerPoints} – ${game.aiPoints}`;
      if (clockEl) clockEl.textContent = formatMatchClock(game.halfClockSec);
      if (halfEl) halfEl.textContent = formatHalfLabel(game.half);

      if (clutchEl) {
        clutchEl.textContent = `${game.clutchSavesLeft} left`;
        clutchEl.style.color = game.clutchSavesLeft > 0 ? '#38bdf8' : '#94a3b8';
      }

      if (fireEl) {
        if (game.fireActiveSec > 0) {
          fireEl.textContent = `ON FIRE (${Math.ceil(game.fireActiveSec)}s)`;
          fireEl.style.color = '#facc15';
        } else if (game.fireCharges > 0) {
          fireEl.textContent = `Ready (${game.fireCharges})`;
          fireEl.style.color = '#34d399';
        } else {
          fireEl.textContent = 'Used';
          fireEl.style.color = '#94a3b8';
        }
      }

      if (moneySepEl) moneySepEl.hidden = !game.moneyBallArmed;
      if (moneyWrapEl) moneyWrapEl.hidden = !game.moneyBallArmed;

      const fireReady = canTriggerFireNow();
      if (fireBtn) {
        fireBtn.disabled = !fireReady;
        fireBtn.classList.toggle('is-ready', fireReady);
      }
      if (touchFireBtn) {
        touchFireBtn.disabled = !fireReady;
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
            if (game.playerPoints > game.aiPoints) {
              gameoverTitleEl.textContent =
                game.matchEndReason === 'buzzer_beater'
                  ? 'Buzzer-Beater Victory!'
                  : game.matchEndReason === 'sudden_death'
                    ? 'Sudden-Death Victory!'
                    : 'Final Buzzer — Victory!';
            } else if (game.playerPoints < game.aiPoints) {
              gameoverTitleEl.textContent = 'Final Buzzer — Rival Wins';
            } else {
              gameoverTitleEl.textContent = 'Final Buzzer — Draw';
            }
          }
          if (gameoverStatsEl) {
            gameoverStatsEl.textContent = `Final ${game.playerPoints} – ${game.aiPoints} · ${game.threePointers} threes · ${game.dunks} dunks · ${game.swishes} swishes · ${game.clutchSavesSuccess} clutch saves`;
          }
        }
      }

      if (srStatusEl && srStatusEl.textContent !== srStatusMessage) {
        srStatusEl.textContent = srStatusMessage;
      }

      if (arenaEl) {
        arenaEl.dataset.bkStatus = game.status;
        arenaEl.dataset.bkPlayerPoints = String(game.playerPoints);
        arenaEl.dataset.bkAiPoints = String(game.aiPoints);
        arenaEl.dataset.bkCurrentHalf = String(game.half);
        arenaEl.dataset.bkClutchLeft = String(game.clutchSavesLeft);
        arenaEl.dataset.bkFireCharges = String(game.fireCharges);
        arenaEl.dataset.bkFireActive = game.fireActiveSec > 0 ? 'true' : 'false';
        arenaEl.dataset.bkMoneyArmed = game.moneyBallArmed ? 'true' : 'false';
        arenaEl.dataset.bkPaused = isEffectivelyPaused() ? 'true' : 'false';
      }

      syncHostHud();
    }

    function drawCanvas(nowMs = performance.now()) {
      renderer.drawScene(
        ctx,
        game,
        { particles, popups, screenShakeSec, bannerFlash },
        nowMs
      );
    }

    function renderAll(nowMs = performance.now()) {
      renderHud();
      fitArenaToViewport();
      drawCanvas(nowMs);
    }

    async function handleMoneyBallPickup() {
      if (destroyed || asking || game.status !== 'money_ball_pending') return;
      asking = true;
      clearInputs();
      sound.play('money_ball');
      setSrStatus('Gold Money Ball collected! Answer correctly to arm 2× basket points.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: 'GOLD MONEY BALL — 2× Basket Challenge',
          subtitle: buildQueueSubtitle(
            `Correct arms a Gold Money Ball (2× basket points) + ${MONEY_BALL_BONUS_POINTS} bonus pts.`
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveMoneyBallOutcome(game, isCorrect);
        syncGamePointsIntoScore();

        if (res.armed) {
          sound.play('money_ball');
          spawnParticles(game.player.x, game.player.y - 32, 20, '#facc15', 180);
          spawnPopup(game.player.x, game.player.y - 72, `MONEY BALL 2×! +${res.bonusPoints}`, '#facc15');
          bannerFlash = {
            title: 'MONEY BALL ARMED · 2× BASKET!',
            subtitle: 'Next made shot scores double points (4 or 6 pts)',
            color: '#facc15',
            timer: 2.1,
          };
          setSrStatus('Money Ball armed! Your next made basket scores double points.');
        } else {
          sound.play('money_missed');
          bannerFlash = {
            title: 'MONEY BALL MISSED',
            subtitle: 'Play resumes with standard ball',
            color: '#94a3b8',
            timer: 1.5,
          };
          setSrStatus('Money Ball missed. Play resumes.');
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
      sound.play('buzzer');
      setSrStatus('Halftime! Answer correctly for a Gold Money Ball, Fire charge, and bonus points.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: 'Halftime Challenge — 1st Half Complete',
          subtitle: buildQueueSubtitle(
            `Correct awards +${HALFTIME_BONUS_POINTS} pts, +1 Fire Mode charge, and an armed Gold Money Ball.`
          ),
          count: 1,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveHalftimeOutcome(game, isCorrect);
        syncGamePointsIntoScore();

        sound.play(isCorrect ? 'money_ball' : 'buzzer');
        bannerFlash = {
          title: '2ND HALF TIP-OFF',
          subtitle: isCorrect
            ? `+${res.bonusPoints} Bonus · +1 Fire Charge · Gold Money Ball Armed!`
            : 'Second half underway — lock in!',
          color: isCorrect ? '#facc15' : '#38bdf8',
          timer: 2.3,
        };
        setSrStatus(
          isCorrect
            ? `Second half underway with +${res.bonusPoints} bonus points and a Gold Money Ball!`
            : 'Second half underway.'
        );
        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function handleEnergyCheck() {
      if (destroyed || asking || game.status !== 'energy_check_pending') return;
      asking = true;
      clearInputs();
      sound.play('buzzer');
      setSrStatus('Energy Check! Answer correctly for a shot sweet-spot boost and bonus points.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Court Energy Check — ${formatHalfLabel(game.half)}`,
          subtitle: buildQueueSubtitle(
            'Correct gives +50 pts and a 6s Energy Boost (wider sweet spot + speed); wrong narrows sweet spot briefly.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const res = resolveEnergyCheckOutcome(game, outcome || false);
        syncGamePointsIntoScore();

        sound.play(res.boosted ? 'fire' : 'buzzer');
        bannerFlash = {
          title: res.boosted
            ? 'ENERGY BOOST · 6 SECONDS!'
            : res.salvaged
              ? 'PARTIAL CREDIT · STEADY SHOT'
              : 'COLD HAND · 4 SECONDS',
          subtitle: res.boosted
            ? `+${res.bonusPoints} Bonus · Wider Sweet Spot + Speed Boost!`
            : res.salvaged
              ? 'Good effort — no shooting penalty applied.'
              : 'Sweet spot narrowed briefly — lock back in!',
          color: res.boosted ? '#34d399' : res.salvaged ? '#38bdf8' : '#f59e0b',
          timer: 1.9,
        };
        setSrStatus(
          res.boosted
            ? `Energy Boost active with +${res.bonusPoints} bonus points!`
            : res.salvaged
              ? 'Partial credit earned. Play resumes normally.'
              : 'Energy check missed; brief cold hand applied.'
        );
        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function handleClutchMoment() {
      if (destroyed || asking || game.status !== 'clutch_pending' || !game.pendingClutch) return;
      const clutchType = game.pendingClutch.type;
      asking = true;
      clearInputs();
      sound.play('clutch_alert');
      setSrStatus(
        clutchType === 'buzzer_beater'
          ? 'Buzzer-beater opportunity! Answer correctly to drain a clutch 3-pointer.'
          : 'Clutch defense! Answer correctly to reject the rival shot.'
      );
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title:
            clutchType === 'buzzer_beater'
              ? 'CLUTCH BUZZER-BEATER — Final Shot'
              : 'CLUTCH DEFENSE — Block the Shot',
          subtitle: buildQueueSubtitle(
            clutchType === 'buzzer_beater'
              ? `Correct splashes a clutch 3-pointer (+${CLUTCH_SAVE_BONUS_POINTS} bonus pts)!`
              : `Correct swats away the rival basket (+${CLUTCH_SAVE_BONUS_POINTS} bonus pts + possession).`
          ),
          count: 1,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveClutchOutcome(game, isCorrect);
        syncGamePointsIntoScore();

        if (res.saved) {
          sound.play(res.type === 'buzzer_beater' ? 'swish' : 'block');
          screenShakeSec = 0.22;
          spawnParticles(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.45, 22, '#34d399', 185);
          if (res.type === 'buzzer_beater') {
            bannerFlash = {
              title: res.enteredOvertime ? 'BUZZER-BEATER TIES IT!' : 'BUZZER-BEATER WINNER!!',
              subtitle: `+${res.ptsWorth} pts · Sudden-Death Overtime!`,
              color: '#facc15',
              timer: 2.3,
            };
          } else {
            bannerFlash = {
              title: 'REJECTED! CLUTCH BLOCK!',
              subtitle: `Rival basket erased · +${res.bonusPoints} pts · Your ball`,
              color: '#34d399',
              timer: 2.1,
            };
          }
          setSrStatus(`Clutch success! Score is ${game.playerPoints} to ${game.aiPoints}.`);
        } else {
          sound.play('buzzer');
          bannerFlash = {
            title: res.type === 'buzzer_beater' ? 'SHOT RIMMED OUT' : 'RIVAL BUCKET COUNTS',
            subtitle: `Score ${game.playerPoints} – ${game.aiPoints}`,
            color: '#fb7185',
            timer: 1.9,
          };
          setSrStatus(`Clutch missed. Score ${game.playerPoints} to ${game.aiPoints}.`);
        }
        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    async function triggerFireMode() {
      if (!canTriggerFireNow()) return;
      if (!requestFireMode(game)) return;
      asking = true;
      clearInputs();
      setSrStatus('Fire Mode requested. Answer correctly to ignite 14 seconds of Fire Mode.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `FIRE MODE IGNITION — ${formatHalfLabel(game.half)}`,
          subtitle: buildQueueSubtitle(
            'Correct ignites 14s ON FIRE! (speed, leap, wider sweet spot, 1.5× score); wrong triggers Rival Lockdown.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (outcome) recordQuestionReward(outcome);

        const isCorrect = Boolean(outcome?.isCorrect);
        const res = resolveFireOutcome(game, isCorrect);
        syncGamePointsIntoScore();

        if (res.activated) {
          sound.play('fire');
          spawnParticles(game.player.x, game.player.y - 32, 22, '#facc15', 180);
          bannerFlash = {
            title: 'ON FIRE!! · 14 SECONDS',
            subtitle: 'Speed + Jump Boost · Wide Sweet Spot · 1.5× Arcade Score',
            color: '#facc15',
            timer: 2.1,
          };
          setSrStatus('Fire Mode ignited! Speed, jump, sweet spot, and arcade score boosted.');
        } else {
          sound.play('lockdown');
          screenShakeSec = 0.18;
          bannerFlash = {
            title: 'FIRE CHECK MISSED · LOCKDOWN!',
            subtitle: 'Rival defense intensifies for 8 seconds',
            color: '#fb7185',
            timer: 1.9,
          };
          setSrStatus('Fire Mode missed. Rival Lockdown active.');
        }
        renderAll(performance.now());
      } finally {
        asking = false;
        lastFrameMs = performance.now();
      }
    }

    function processEngineEvents(events) {
      for (const ev of events) {
        if (ev.type === 'tipoff') {
          sound.play('tipoff');
          setSrStatus('Tip-off! Match underway.');
        } else if (ev.type === 'jump') {
          sound.play('jump');
        } else if (ev.type === 'shot') {
          sound.play('shot', { quality: ev.quality });
        } else if (ev.type === 'dribble' || ev.type === 'bounce') {
          sound.play('dribble');
        } else if (ev.type === 'rim_hit' || ev.type === 'backboard_hit') {
          sound.play('rim');
        } else if (ev.type === 'dunk') {
          if (ev.by === 'player') {
            sound.play('dunk');
            screenShakeSec = 0.18;
            spawnParticles(ev.x, ev.y, 18, '#facc15', 180);
          } else {
            sound.play('ai_dunk');
            screenShakeSec = 0.14;
          }
        } else if (ev.type === 'steal') {
          sound.play('steal');
          spawnPopup(ev.x, ev.y - 16, `STEAL +${ev.points}`, '#38bdf8');
        } else if (ev.type === 'steal_whiff') {
          sound.play('steal_whiff');
        } else if (ev.type === 'ai_steal') {
          sound.play('ai_steal');
        } else if (ev.type === 'block') {
          sound.play('block');
          screenShakeSec = 0.14;
          spawnParticles(ev.x, ev.y, 14, '#34d399', 155);
          spawnPopup(ev.x, ev.y - 18, `BLOCK! +${ev.points}`, '#34d399');
        } else if (ev.type === 'rebound') {
          sound.play('rebound');
          spawnPopup(ev.x, ev.y - 20, 'REBOUND!', '#38bdf8');
        } else if (ev.type === 'money_pickup_spawned') {
          sound.play('money_pickup_spawned');
          spawnParticles(ev.x, ev.y, 14, '#facc15', 130);
        } else if (ev.type === 'basket_player') {
          if (ev.isDunk) {
            sound.play('dunk');
            screenShakeSec = 0.24;
          } else if (ev.isSwish) {
            sound.play('swish');
          } else {
            sound.play('basket');
          }
          spawnParticles(ev.x, ev.y, 22, ev.isMoneyBall ? '#facc15' : '#38bdf8', 200);
          const tag = ev.isMoneyBall
            ? `MONEY BALL ${ev.ptsWorth} PTS!`
            : ev.isDunk
              ? `SLAM DUNK! +${ev.ptsWorth}`
              : ev.isSwish
                ? `SWISH! +${ev.ptsWorth}`
                : `BUCKET! +${ev.ptsWorth}`;
          spawnPopup(ev.x - 40, ev.y - 24, `${tag} (+${ev.arcadePts})`, ev.isMoneyBall ? '#facc15' : '#38bdf8');
          bannerFlash = {
            title: tag,
            subtitle: `You ${game.playerPoints} – ${game.aiPoints} Rival`,
            color: ev.isMoneyBall ? '#facc15' : '#38bdf8',
            timer: 1.35,
          };
          setSrStatus(`You scored ${ev.ptsWorth}! Score is ${game.playerPoints} to ${game.aiPoints}.`);
        } else if (ev.type === 'basket_ai') {
          sound.play('lockdown');
          spawnParticles(ev.x, ev.y, 14, '#fb7185', 150);
          bannerFlash = {
            title: ev.isThree ? 'RIVAL 3-POINTER' : 'RIVAL BUCKET',
            subtitle: `You ${game.playerPoints} – ${game.aiPoints} Rival`,
            color: '#fb7185',
            timer: 1.25,
          };
          setSrStatus(`Rival scored ${ev.ptsWorth}. Score is ${game.playerPoints} to ${game.aiPoints}.`);
        } else if (ev.type === 'overtime_started') {
          sound.play('buzzer');
          bannerFlash = {
            title: 'SUDDEN-DEATH OVERTIME!',
            subtitle: 'Next basket wins the game',
            color: '#facc15',
            timer: 2.2,
          };
          setSrStatus('Scores tied! Sudden-death overtime underway.');
        } else if (ev.type === 'match_over') {
          sound.play(game.playerPoints > game.aiPoints ? 'match_win' : 'buzzer');
          setSrStatus(`Final buzzer! Score ${game.playerPoints} to ${game.aiPoints}.`);
        }
      }
    }

    function readMoveInput() {
      let mx = touchMoveX;
      if (heldKeys.has('ArrowLeft') || heldKeys.has('KeyA')) mx -= 1;
      if (heldKeys.has('ArrowRight') || heldKeys.has('KeyD')) mx += 1;
      return mx;
    }

    function resetGame() {
      if (destroyed || asking) return;
      game = createBasketballGame({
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
      setSrStatus('New Neon Hoops match ready.');
      lastFrameMs = performance.now();
      renderAll(lastFrameMs);
    }

    function toggleUserPause() {
      if (destroyed || asking || hostPaused || game.status === 'full_time') return;
      userPaused = !userPaused;
      if (userPaused) clearInputs();
      lastFrameMs = performance.now();
      setSrStatus(userPaused ? 'Neon Hoops paused.' : 'Neon Hoops resumed.');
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
        const moveX = readMoveInput();
        const stepRes = stepBasketballGame(game, dt, {
          moveX,
          jumpPressed: pendingJumpPress,
          actionHeld,
          actionPressed: pendingActionPress,
          actionReleased: pendingActionRelease,
        });
        pendingJumpPress = false;
        pendingActionPress = false;
        pendingActionRelease = false;

        if (stepRes.events.length > 0) {
          processEngineEvents(stepRes.events);
        }

        if (stepRes.status === 'money_ball_pending') {
          renderAll(nowMs);
          handleMoneyBallPickup();
          return;
        }
        if (stepRes.status === 'halftime_pending') {
          renderAll(nowMs);
          handleHalftime();
          return;
        }
        if (stepRes.status === 'clutch_pending') {
          renderAll(nowMs);
          handleClutchMoment();
          return;
        }
        if (stepRes.status === 'energy_check_pending') {
          renderAll(nowMs);
          handleEnergyCheck();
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
      if (userPaused || game.status === 'full_time') return;

      if (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD') {
        e.preventDefault();
        heldKeys.add(code);
      } else if (code === 'ArrowUp' || code === 'KeyW') {
        e.preventDefault();
        if (!heldKeys.has(code)) {
          heldKeys.add(code);
          pendingJumpPress = true;
        }
      } else if (code === 'Space') {
        e.preventDefault();
        if (!actionHeld) {
          actionHeld = true;
          pendingActionPress = true;
        }
      } else if (key === 'e' || key === 'E' || code === 'ShiftLeft' || code === 'ShiftRight') {
        if (canTriggerFireNow()) {
          e.preventDefault();
          triggerFireMode();
        }
      }
    }

    function onWindowKeyUp(e) {
      const code = e.code;
      heldKeys.delete(code);
      if (code === 'Space' && actionHeld) {
        actionHeld = false;
        pendingActionRelease = true;
      }
    }

    function onWindowBlur() {
      clearInputs();
    }

    function onCanvasPointerDown() {
      if (destroyed || asking || hostPaused || userPaused || game.status === 'full_time') return;
      if (game.status === 'ready') {
        startBasketballMatch(game);
        sound.play('tipoff');
        renderHud();
      } else {
        pendingJumpPress = true;
      }
    }

    function onFireClick(e) {
      e.currentTarget?.blur?.();
      triggerFireMode();
    }

    function onPauseClick(e) {
      e.currentTarget?.blur?.();
      toggleUserPause();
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
      const dir = btn.dataset.bkMove;
      const dx = dir === 'left' ? -1 : 1;
      const onDown = (e) => {
        e.preventDefault();
        btn.classList.add('is-held');
        touchMoveX = dx;
      };
      const onUp = () => {
        btn.classList.remove('is-held');
        if (touchMoveX === dx) touchMoveX = 0;
      };
      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('pointerleave', onUp);
      touchHandlers.push({ btn, onDown, onUp });
    }

    const onTouchJumpDown = (e) => {
      e.preventDefault();
      touchJumpBtn?.classList.add('is-held');
      pendingJumpPress = true;
    };
    const onTouchJumpUp = () => {
      touchJumpBtn?.classList.remove('is-held');
    };
    touchJumpBtn?.addEventListener('pointerdown', onTouchJumpDown);
    touchJumpBtn?.addEventListener('pointerup', onTouchJumpUp);
    touchJumpBtn?.addEventListener('pointercancel', onTouchJumpUp);
    touchJumpBtn?.addEventListener('pointerleave', onTouchJumpUp);

    const onTouchShootDown = (e) => {
      e.preventDefault();
      touchShootBtn?.classList.add('is-held');
      actionHeld = true;
      pendingActionPress = true;
    };
    const onTouchShootUp = () => {
      touchShootBtn?.classList.remove('is-held');
      if (actionHeld) {
        actionHeld = false;
        pendingActionRelease = true;
      }
    };
    touchShootBtn?.addEventListener('pointerdown', onTouchShootDown);
    touchShootBtn?.addEventListener('pointerup', onTouchShootUp);
    touchShootBtn?.addEventListener('pointercancel', onTouchShootUp);
    touchShootBtn?.addEventListener('pointerleave', onTouchShootUp);

    boardCanvas?.addEventListener('pointerdown', onCanvasPointerDown);
    fireBtn?.addEventListener('click', onFireClick);
    touchFireBtn?.addEventListener('click', onFireClick);
    pauseBtn?.addEventListener('click', onPauseClick);
    resumeBtn?.addEventListener('click', onPauseClick);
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
        if (arenaEl) arenaEl.dataset.bkPaused = 'true';
      },
      resume() {
        if (destroyed) return;
        hostPaused = false;
        lastFrameMs = performance.now();
        if (arenaEl) arenaEl.dataset.bkPaused = isEffectivelyPaused() ? 'true' : 'false';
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
          playerPoints: game.playerPoints,
          aiPoints: game.aiPoints,
          threePointers: game.threePointers,
          dunks: game.dunks,
          swishes: game.swishes,
          steals: game.steals,
          blocks: game.blocks,
          clutchSavesSuccess: game.clutchSavesSuccess,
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
        fireBtn?.removeEventListener('click', onFireClick);
        touchFireBtn?.removeEventListener('click', onFireClick);
        pauseBtn?.removeEventListener('click', onPauseClick);
        resumeBtn?.removeEventListener('click', onPauseClick);
        newMatchBtn?.removeEventListener('click', onNewMatchClick);
        playAgainBtn?.removeEventListener('click', onPlayAgainClick);
        endRunBtn?.removeEventListener('click', onEndRunClick);
        touchJumpBtn?.removeEventListener('pointerdown', onTouchJumpDown);
        touchJumpBtn?.removeEventListener('pointerup', onTouchJumpUp);
        touchJumpBtn?.removeEventListener('pointercancel', onTouchJumpUp);
        touchJumpBtn?.removeEventListener('pointerleave', onTouchJumpUp);
        touchShootBtn?.removeEventListener('pointerdown', onTouchShootDown);
        touchShootBtn?.removeEventListener('pointerup', onTouchShootUp);
        touchShootBtn?.removeEventListener('pointercancel', onTouchShootUp);
        touchShootBtn?.removeEventListener('pointerleave', onTouchShootUp);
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
