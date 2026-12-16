/**
 * Space Invaders — Neon CRT Arcade Plug-In for the Science Arcade
 *
 * Rules:
 *  - Pilot the defense cannon across a 960x600 Neon CRT arena, shielding behind
 *    4 pixel-destructible bunkers while eliminating 5x11 marching alien waves
 *    and passing Mystery Bonus UFOs.
 *  - Mid-Wave Threat Checks (every 20s with a 3s heads-up) & Wave Clear
 *    calibration checks pause combat safely to open the shared Question Terminal:
 *      • Correct answer -> Live Threat Meter drops (-20), slowing alien march
 *        and enemy fire rate, building your streak to unlock Rapid (2+) and
 *        Triple Spread (4+) weapons, and repairing bunkers between waves.
 *      • Incorrect answer -> Live Threat Meter spikes (+24), accelerating alien
 *        march and enemy fire rate, forcing an immediate step-down surge, and
 *        resetting your weapon back to standard Pulse.
 */

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  DEFAULT_CHECK_INTERVAL_SEC,
  WEAPON_TIERS,
  createSpaceInvadersGame,
  stepSpaceInvaders,
  resolveQuestionOutcomes,
  getThreatProfile,
} from './space-invaders-engine.js';
import { createSpaceInvadersRenderer } from './space-invaders-renderer.js';
import { createGameSound } from './sfx-engine.js';
import { escapeHtml } from '../../elements-and-compounds/assets/modal.js';

const MARCH_NOTES_HZ = [98.0, 87.31, 82.41, 73.42];

function resolveCheckIntervalSec() {
  if (typeof window === 'undefined') return DEFAULT_CHECK_INTERVAL_SEC;
  try {
    const raw = new URLSearchParams(window.location.search).get('siCheckSec');
    if (!raw) return DEFAULT_CHECK_INTERVAL_SEC;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 4 && parsed <= 60) {
      return parsed;
    }
  } catch {
    // Ignore invalid query strings
  }
  return DEFAULT_CHECK_INTERVAL_SEC;
}

function playSpaceInvadersCue(cue, { playTone, playNoise, extra }) {
  if (cue === 'march') {
    const hz = MARCH_NOTES_HZ[Number(extra?.noteIndex || 0) % MARCH_NOTES_HZ.length];
    playTone({ freq: hz, endFreq: hz * 0.92, duration: 0.065, type: 'triangle', gain: 0.04 });
  } else if (cue === 'fire_pulse') {
    playTone({ freq: 720, endFreq: 260, duration: 0.075, type: 'square', gain: 0.024 });
  } else if (cue === 'fire_rapid') {
    playTone({ freq: 880, endFreq: 340, duration: 0.06, type: 'square', gain: 0.022 });
  } else if (cue === 'fire_spread') {
    playTone({ freq: 960, endFreq: 320, duration: 0.08, type: 'sawtooth', gain: 0.024 });
  } else if (cue === 'enemy_fire') {
    playTone({ freq: 440, endFreq: 185, duration: 0.07, type: 'sawtooth', gain: 0.018 });
  } else if (cue === 'bunker_hit') {
    playTone({ freq: 240, endFreq: 120, duration: 0.04, type: 'square', gain: 0.02 });
  } else if (cue === 'alien_hit') {
    playTone({ freq: 340, endFreq: 110, duration: 0.09, type: 'sawtooth', gain: 0.032 });
  } else if (cue === 'ufo_spawn') {
    playTone({ freq: 520, endFreq: 690, duration: 0.14, type: 'sine', gain: 0.03 });
    playTone({ freq: 690, endFreq: 520, duration: 0.14, type: 'sine', gain: 0.03, delay: 0.14 });
  } else if (cue === 'ufo_warble') {
    playTone({ freq: 560, endFreq: 720, duration: 0.14, type: 'sine', gain: 0.02 });
    playTone({ freq: 720, endFreq: 560, duration: 0.14, type: 'sine', gain: 0.02, delay: 0.14 });
  } else if (cue === 'ufo_hit') {
    playTone({ freq: 880, endFreq: 220, duration: 0.22, type: 'sawtooth', gain: 0.045 });
    playTone({ freq: 1174, duration: 0.14, type: 'triangle', gain: 0.045, delay: 0.08 });
  } else if (cue === 'player_hit') {
    playTone({ freq: 190, endFreq: 55, duration: 0.26, type: 'sawtooth', gain: 0.055 });
    playNoise({ duration: 0.2, filterType: 'lowpass', freq: 650, endFreq: 140, gain: 0.055 });
  } else if (cue === 'threat_check_due') {
    playTone({ freq: 587.33, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0 });
    playTone({ freq: 440, duration: 0.1, type: 'triangle', gain: 0.045, delay: 0.085 });
  } else if (cue === 'weapon_upgrade') {
    playTone({ freq: 523.25, duration: 0.07, type: 'square', gain: 0.032, delay: 0 });
    playTone({ freq: 659.25, duration: 0.07, type: 'square', gain: 0.032, delay: 0.06 });
    playTone({ freq: 783.99, duration: 0.08, type: 'square', gain: 0.035, delay: 0.12 });
    playTone({ freq: 1046.5, duration: 0.16, type: 'triangle', gain: 0.05, delay: 0.18 });
  } else if (cue === 'threat_down') {
    playTone({ freq: 440, duration: 0.08, type: 'triangle', gain: 0.045, delay: 0 });
    playTone({ freq: 587.33, duration: 0.09, type: 'triangle', gain: 0.045, delay: 0.07 });
    playTone({ freq: 783.99, duration: 0.14, type: 'triangle', gain: 0.05, delay: 0.14 });
  } else if (cue === 'threat_surge') {
    playTone({ freq: 240, endFreq: 120, duration: 0.14, type: 'sawtooth', gain: 0.05, delay: 0 });
    playTone({ freq: 190, endFreq: 90, duration: 0.18, type: 'sawtooth', gain: 0.05, delay: 0.13 });
  } else if (cue === 'bunker_repair') {
    playTone({ freq: 440, endFreq: 660, duration: 0.1, type: 'sine', gain: 0.038, delay: 0 });
    playTone({ freq: 660, endFreq: 880, duration: 0.12, type: 'sine', gain: 0.038, delay: 0.08 });
  } else if (cue === 'wave_clear') {
    playTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.05, delay: 0 });
    playTone({ freq: 659.25, duration: 0.08, type: 'triangle', gain: 0.05, delay: 0.07 });
    playTone({ freq: 783.99, duration: 0.09, type: 'triangle', gain: 0.05, delay: 0.14 });
    playTone({ freq: 1046.5, duration: 0.18, type: 'triangle', gain: 0.055, delay: 0.21 });
  } else if (cue === 'gameover') {
    playTone({ freq: 300, endFreq: 75, duration: 0.36, type: 'sawtooth', gain: 0.055 });
    playNoise({ duration: 0.26, filterType: 'lowpass', freq: 480, endFreq: 100, gain: 0.055 });
  }
}

export const spaceInvadersPlugin = {
  id: 'space-invaders',
  title: 'Space Invaders',
  tagline:
    'Defend against marching neon invaders. Correct answers drop Threat to slow alien speed and upgrade your cannon; misses surge the fleet faster.',
  genre: 'Neon CRT Shooter',
  badge: 'Threat Meter · Upgrades',
  controlsHint: '← → / A D move · Space / ↑ fire',

  create({ stageEl, host }) {
    const checkIntervalSec = resolveCheckIntervalSec();
    let destroyed = false;
    let hostPaused = false;
    let userPaused = false;
    let asking = false;

    let game = createSpaceInvadersGame({ checkIntervalSec });

    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let lastGamePointsSynced = 0;

    let srStatusMessage =
      'Space Invaders ready. Defeat the alien wave and answer Threat Checks to keep fleet speed low.';

    const keys = {
      left: false,
      right: false,
      fireHeld: false,
      fireJustPressed: false,
    };

    let rafId = null;
    let lastFrameMs = 0;
    let screenShakeSec = 0;
    let bannerFlash = null;
    let lastBunkerHitSoundMs = 0;
    let ufoWarbleTimerSec = 0;

    const particles = [];
    const popups = [];

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sound = createGameSound(host, playSpaceInvadersCue);
    const renderer = createSpaceInvadersRenderer({ prefersReducedMotion });

    stageEl.innerHTML = `
      <div class="si-arena" data-si-arena>
        <div class="si-toolbar" data-si-toolbar>
          <div class="si-telemetry" aria-live="polite">
            <span class="si-metric">
              <span class="si-metric-label">Wave</span>
              <strong class="ft-tabular" data-si-wave>1</strong>
            </span>
            <span class="si-sep" aria-hidden="true">·</span>
            <span class="si-metric">
              <span class="si-metric-label">Lives</span>
              <strong class="ft-tabular" data-si-lives>3</strong>
            </span>
            <span class="si-sep" aria-hidden="true">·</span>
            <span class="si-metric si-threat-metric">
              <span class="si-metric-label">Threat</span>
              <span class="si-threat-track" aria-hidden="true">
                <span class="si-threat-fill" data-si-threat-fill></span>
              </span>
              <strong class="ft-tabular" data-si-threat-label>Steady 1.05×</strong>
            </span>
            <span class="si-sep" aria-hidden="true">·</span>
            <span class="si-metric">
              <span class="si-metric-label">Weapon</span>
              <strong data-si-weapon>Pulse</strong>
            </span>
            <span class="si-sep" aria-hidden="true">·</span>
            <span class="si-metric">
              <span class="si-metric-label">Check</span>
              <strong class="ft-tabular" data-si-check>${Math.ceil(checkIntervalSec)}s</strong>
            </span>
          </div>

          <div class="si-toolbar-actions">
            <button type="button" class="sp-hud-btn" data-si-pause aria-pressed="false">Pause</button>
            <button type="button" class="sp-hud-btn" data-si-new-game>New Game</button>
          </div>
        </div>

        <div class="sr-only" data-si-sr-status role="status" aria-live="polite"></div>

        <div class="si-board-frame" data-si-board-frame>
          <canvas
            class="si-board-canvas"
            data-si-canvas
            width="${ARENA_WIDTH}"
            height="${ARENA_HEIGHT}"
            aria-label="Space Invaders Neon CRT defense arena"
          ></canvas>

          <div class="si-pause-overlay" data-si-pause-overlay hidden>
            <p class="si-pause-title">Paused</p>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-si-resume-btn>Resume</button>
          </div>

          <div class="si-gameover-overlay" data-si-gameover-overlay hidden>
            <p class="si-gameover-title" data-si-gameover-title>Defense Overrun</p>
            <p class="si-gameover-stats ft-tabular" data-si-gameover-stats></p>
            <div class="pilot-btn-row">
              <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-si-play-again>Play Again</button>
              <button type="button" class="pilot-btn pilot-btn-sm" data-si-end-run>End Run</button>
            </div>
          </div>
        </div>

        <div class="si-touch-controls" data-si-touch-controls role="group" aria-label="Space Invaders controls">
          <button type="button" class="pilot-btn pilot-btn-sm si-ctrl-btn" data-si-hold="left" aria-label="Move left">← Left</button>
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm si-ctrl-btn" data-si-hold="fire" aria-label="Fire laser">Fire</button>
          <button type="button" class="pilot-btn pilot-btn-sm si-ctrl-btn" data-si-hold="right" aria-label="Move right">Right →</button>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-si-arena]');
    const toolbarEl = stageEl.querySelector('[data-si-toolbar]');
    const waveEl = stageEl.querySelector('[data-si-wave]');
    const livesEl = stageEl.querySelector('[data-si-lives]');
    const threatFillEl = stageEl.querySelector('[data-si-threat-fill]');
    const threatLabelEl = stageEl.querySelector('[data-si-threat-label]');
    const weaponEl = stageEl.querySelector('[data-si-weapon]');
    const checkEl = stageEl.querySelector('[data-si-check]');
    const pauseBtn = stageEl.querySelector('[data-si-pause]');
    const newGameBtn = stageEl.querySelector('[data-si-new-game]');
    const srStatusEl = stageEl.querySelector('[data-si-sr-status]');
    const pauseOverlayEl = stageEl.querySelector('[data-si-pause-overlay]');
    const resumeBtn = stageEl.querySelector('[data-si-resume-btn]');
    const gameoverOverlayEl = stageEl.querySelector('[data-si-gameover-overlay]');
    const gameoverTitleEl = stageEl.querySelector('[data-si-gameover-title]');
    const gameoverStatsEl = stageEl.querySelector('[data-si-gameover-stats]');
    const playAgainBtn = stageEl.querySelector('[data-si-play-again]');
    const endRunBtn = stageEl.querySelector('[data-si-end-run]');
    const boardCanvas = stageEl.querySelector('[data-si-canvas]');
    const touchControlsEl = stageEl.querySelector('[data-si-touch-controls]');
    const touchButtons = Array.from(stageEl.querySelectorAll('[data-si-hold]'));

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
      boardCanvas.style.setProperty('--si-board-h', `${boardH}px`);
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

    function clearHeldKeys() {
      keys.left = false;
      keys.right = false;
      keys.fireHeld = false;
      keys.fireJustPressed = false;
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
        const mag = speed * (0.4 + Math.random() * 0.75);
        particles.push({
          x: worldX,
          y: worldY,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag,
          r: 2.2 + Math.random() * 2.4,
          color,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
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

    function renderHud() {
      if (destroyed) return;

      const threatProfile = getThreatProfile(game.threat);
      const weaponSpec = WEAPON_TIERS[game.weaponTier] || WEAPON_TIERS.pulse;

      if (waveEl) waveEl.textContent = String(game.wave);
      if (livesEl) livesEl.textContent = String(game.lives);

      if (threatFillEl) {
        threatFillEl.style.width = `${threatProfile.threat}%`;
        threatFillEl.style.backgroundColor = threatProfile.color;
      }
      if (threatLabelEl) {
        threatLabelEl.textContent = `${threatProfile.label} ${threatProfile.speedMultiplier.toFixed(2)}×`;
        threatLabelEl.style.color = threatProfile.color;
      }
      if (weaponEl) {
        weaponEl.textContent = weaponSpec.label;
        weaponEl.style.color = weaponSpec.color;
      }
      if (checkEl) {
        checkEl.textContent = `${Math.max(0, Math.ceil(game.checkCountdownSec))}s`;
      }

      if (pauseBtn) {
        pauseBtn.textContent = userPaused ? 'Resume' : 'Pause';
        pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
        pauseBtn.disabled = game.status === 'gameover' || asking;
      }

      if (pauseOverlayEl) {
        pauseOverlayEl.hidden = !(userPaused && game.status === 'playing' && !asking);
      }

      if (gameoverOverlayEl) {
        const isOver = game.status === 'gameover';
        gameoverOverlayEl.hidden = !isOver;
        if (isOver) {
          if (gameoverTitleEl) {
            gameoverTitleEl.textContent =
              game.gameoverReason === 'breach' ? 'Defense Line Breached' : 'Out of Lives';
          }
          if (gameoverStatsEl) {
            gameoverStatsEl.textContent = `Wave ${game.wave} · ${game.aliensDefeated} invaders defeated · Best streak ${bestStreak}×`;
          }
        }
      }

      if (srStatusEl && srStatusEl.textContent !== srStatusMessage) {
        srStatusEl.textContent = srStatusMessage;
      }

      if (arenaEl) {
        arenaEl.dataset.siStatus = game.status;
        arenaEl.dataset.siCurrentWave = String(game.wave);
        arenaEl.dataset.siThreat = String(threatProfile.threat);
        arenaEl.dataset.siThreatTier = threatProfile.tierId;
        arenaEl.dataset.siSpeedMult = threatProfile.speedMultiplier.toFixed(2);
        arenaEl.dataset.siActiveWeapon = weaponSpec.id;
        arenaEl.dataset.siPaused = isEffectivelyPaused() ? 'true' : 'false';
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

    async function handleThreatCheck() {
      if (destroyed || asking || game.status !== 'check_pending') return;
      asking = true;
      clearHeldKeys();
      sound.play('threat_check_due');
      setSrStatus('Threat Check triggered. Answer correctly to slow the alien fleet.');
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Wave ${game.wave} Threat Check — Space Invaders`,
          subtitle: buildQueueSubtitle(
            'Correct lowers Threat & upgrades weapons; wrong spikes Threat and surges aliens down.'
          ),
          count: 1,
          preferFastInput: true,
        });

        if (destroyed) return;
        if (!Array.isArray(outcomes) || outcomes.length === 0) {
          resolveQuestionOutcomes(game, [], { kind: 'mid_wave' });
          renderAll();
          return;
        }

        for (const o of outcomes) {
          recordQuestionReward(o);
        }

        const res = resolveQuestionOutcomes(game, outcomes, { kind: 'mid_wave' });
        const profile = getThreatProfile(game.threat);
        const weapon = WEAPON_TIERS[game.weaponTier] || WEAPON_TIERS.pulse;

        if (res.kind === 'breach_gameover') {
          sound.play('gameover');
          screenShakeSec = 0.28;
          setSrStatus('Incorrect surge pushed the alien fleet across the defense line.');
        } else if (res.correctCount > 0) {
          sound.play(res.weaponUpgraded ? 'weapon_upgrade' : 'threat_down');
          spawnParticles(game.player.x, game.player.y - 12, 16, weapon.color, 150);
          spawnPopup(
            game.player.x,
            game.player.y - 36,
            res.weaponUpgraded ? `${weapon.label.toUpperCase()} ONLINE!` : `THREAT ${res.threatDelta}`,
            weapon.color
          );
          bannerFlash = {
            title: res.weaponUpgraded
              ? `${weapon.label.toUpperCase()} CANNON UNLOCKED`
              : `THREAT COOLED · ${profile.label.toUpperCase()} (${profile.speedMultiplier.toFixed(2)}×)`,
            subtitle: `Alien speed & attack rate reduced · Streak ${streak}×`,
            color: weapon.color,
            timer: 2.1,
            maxTimer: 2.1,
          };
          setSrStatus(
            `Threat reduced to ${profile.threat}% (${profile.label}, ${profile.speedMultiplier.toFixed(2)}x speed). Weapon: ${weapon.label}.`
          );
        } else if (res.salvagedCount > 0) {
          sound.play('threat_surge');
          spawnPopup(ARENA_WIDTH / 2, 120, `SALVAGED +${res.threatDelta} THREAT`, '#facc15');
          bannerFlash = {
            title: `PARTIAL CREDIT · WEAPON HELD (${weapon.label.toUpperCase()})`,
            subtitle: `Minor Threat drift (+${res.threatDelta}) — no alien drop and weapon preserved!`,
            color: '#facc15',
            timer: 2.0,
            maxTimer: 2.0,
          };
          setSrStatus(
            `Partial credit salvaged. Weapon held at ${weapon.label}; threat is ${profile.threat}%.`
          );
        } else {
          sound.play('threat_surge');
          screenShakeSec = 0.22;
          spawnPopup(ARENA_WIDTH / 2, 120, `THREAT SURGE +${res.threatDelta}!`, '#fb7185');
          bannerFlash = {
            title: `THREAT SURGE · ${profile.label.toUpperCase()} (${profile.speedMultiplier.toFixed(2)}×)`,
            subtitle: `Fleet accelerated and surged downward · Weapon at ${weapon.label}`,
            color: '#fb7185',
            timer: 2.2,
            maxTimer: 2.2,
          };
          setSrStatus(
            `Threat spiked to ${profile.threat}% (${profile.label}, ${profile.speedMultiplier.toFixed(2)}x speed). Fleet surged downward.`
          );
        }

        renderAll(performance.now());
      } finally {
        asking = false;
        clearHeldKeys();
        lastFrameMs = performance.now();
      }
    }

    async function handleWaveClear() {
      if (destroyed || asking || game.status !== 'wave_clear_pending') return;
      const clearedWave = game.wave;
      const questionCount = clearedWave % 3 === 0 ? 2 : 1;

      asking = true;
      clearHeldKeys();
      sound.play('wave_clear');
      setSrStatus(`Wave ${clearedWave} cleared! Answer to calibrate defenses for Wave ${clearedWave + 1}.`);
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: `Wave ${clearedWave} Cleared — Calibration Check`,
          subtitle: buildQueueSubtitle(
            'Correct answers repair defense bunkers, earn Wave Bonus, and cool Threat.'
          ),
          count: questionCount,
        });

        if (destroyed) return;
        for (const o of outcomes || []) {
          recordQuestionReward(o);
        }

        const res = resolveQuestionOutcomes(game, outcomes || [], { kind: 'wave_clear' });
        bonusPoints += res.waveBonus;
        syncGamePointsIntoScore();
        if (res.repairedCells > 0) {
          sound.play('bunker_repair');
        }

        const profile = getThreatProfile(game.threat);
        const repairNote = res.repairedCells > 0 ? ' · Bunkers repaired' : '';
        bannerFlash = {
          title: `WAVE ${res.nextWave} INCOMING`,
          subtitle: `+${res.waveBonus} Wave Bonus · Threat ${profile.label} (${profile.speedMultiplier.toFixed(2)}×)${repairNote}`,
          color: res.correctCount > 0 ? '#34d399' : '#fbbf24',
          timer: 2.4,
          maxTimer: 2.4,
        };
        setSrStatus(
          `Wave ${res.clearedWave} cleared (+${res.waveBonus} pts). Starting Wave ${res.nextWave} at ${profile.label} threat.`
        );

        renderAll(performance.now());
      } finally {
        asking = false;
        clearHeldKeys();
        lastFrameMs = performance.now();
      }
    }

    function processEngineEvents(events) {
      for (const ev of events) {
        if (ev.type === 'march_step') {
          sound.play('march', { noteIndex: ev.noteIndex });
        } else if (ev.type === 'player_fire') {
          sound.play(`fire_${ev.tier}`);
        } else if (ev.type === 'enemy_fire') {
          sound.play('enemy_fire');
        } else if (ev.type === 'alien_hit') {
          sound.play('alien_hit');
          spawnParticles(ev.x, ev.y, 12, ev.color || '#38bdf8', 135);
          spawnPopup(ev.x, ev.y - 8, `+${ev.points}`, ev.color || '#f8fafc');
        } else if (ev.type === 'ufo_spawn') {
          ufoWarbleTimerSec = 0.36;
          sound.play('ufo_spawn');
        } else if (ev.type === 'ufo_hit') {
          ufoWarbleTimerSec = 0;
          sound.play('ufo_hit');
          spawnParticles(ev.x, ev.y, 20, '#fbbf24', 180);
          spawnPopup(ev.x, ev.y + 10, `UFO +${ev.points} · THREAT ${ev.threatDelta}`, '#fde047');
        } else if (ev.type === 'bunker_hit') {
          const now = performance.now();
          if (now - lastBunkerHitSoundMs >= 65) {
            lastBunkerHitSoundMs = now;
            sound.play('bunker_hit');
          }
          spawnParticles(ev.x, ev.y, 4, '#34d399', 65);
        } else if (ev.type === 'player_hit') {
          sound.play('player_hit');
          screenShakeSec = 0.24;
          spawnParticles(ev.x, ev.y, 18, '#fb7185', 165);
          spawnPopup(ev.x, ev.y - 22, 'HULL HIT!', '#fb7185');
          setSrStatus(`Cannon hit! ${ev.livesRemaining} ${ev.livesRemaining === 1 ? 'life' : 'lives'} left.`);
        } else if (ev.type === 'gameover') {
          sound.play('gameover');
          screenShakeSec = 0.3;
          setSrStatus(`Game over on Wave ${ev.wave}.`);
        }
      }
    }

    function resetGame() {
      if (destroyed || asking) return;
      game = createSpaceInvadersGame({ checkIntervalSec });
      lastGamePointsSynced = 0;
      userPaused = false;
      screenShakeSec = 0;
      bannerFlash = null;
      particles.length = 0;
      popups.length = 0;
      clearHeldKeys();
      setSrStatus('New Space Invaders wave started.');
      lastFrameMs = performance.now();
      renderAll(lastFrameMs);
    }

    function toggleUserPause() {
      if (destroyed || asking || hostPaused || game.status !== 'playing') return;
      userPaused = !userPaused;
      clearHeldKeys();
      lastFrameMs = performance.now();
      setSrStatus(userPaused ? 'Space Invaders paused.' : `Resumed Wave ${game.wave}.`);
      renderAll();
    }

    function finishArcadeRun() {
      syncGamePointsIntoScore();
      host.finishRun({
        score,
        bonusPoints,
        outcome: game.wavesCleared > 0 ? 'completed' : 'ended',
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
        if (screenShakeSec > 0) {
          screenShakeSec = Math.max(0, screenShakeSec - dt);
        }
        if (bannerFlash) {
          bannerFlash.timer -= dt;
          if (bannerFlash.timer <= 0) bannerFlash = null;
        }
      }

      if (!isEffectivelyPaused() && game.status === 'playing') {
        const stepRes = stepSpaceInvaders(game, dt, {
          left: keys.left,
          right: keys.right,
          firePressed: keys.fireJustPressed,
          fireHeld: keys.fireHeld,
        });
        keys.fireJustPressed = false;

        if (stepRes.events.length > 0) {
          processEngineEvents(stepRes.events);
        }

        if (game.ufo) {
          ufoWarbleTimerSec -= dt;
          if (ufoWarbleTimerSec <= 0) {
            ufoWarbleTimerSec = 0.38;
            sound.play('ufo_warble');
          }
        } else {
          ufoWarbleTimerSec = 0;
        }

        if (stepRes.status === 'check_pending') {
          renderAll(nowMs);
          handleThreatCheck();
          return;
        }
        if (stepRes.status === 'wave_clear_pending') {
          renderAll(nowMs);
          handleWaveClear();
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
        keys.fireJustPressed = false;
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
        if (!keys.fireHeld) {
          keys.fireJustPressed = true;
        }
        keys.fireHeld = true;
      }
    }

    function onWindowKeyUp(e) {
      const key = e.key;
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        keys.left = false;
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        keys.right = false;
      } else if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === ' ' || e.code === 'Space') {
        keys.fireHeld = false;
      }
    }

    function onWindowBlur() {
      clearHeldKeys();
    }

    function onPauseClick(e) {
      e.currentTarget?.blur?.();
      toggleUserPause();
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
      if (act === 'left') keys.left = isDown;
      else if (act === 'right') keys.right = isDown;
      else if (act === 'fire') {
        if (isDown && !keys.fireHeld) keys.fireJustPressed = true;
        keys.fireHeld = isDown;
      }
    }

    const touchHandlers = [];
    for (const btn of touchButtons) {
      const act = btn.dataset.siHold;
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

    pauseBtn?.addEventListener('click', onPauseClick);
    resumeBtn?.addEventListener('click', onPauseClick);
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
        clearHeldKeys();
        if (arenaEl) arenaEl.dataset.siPaused = 'true';
      },
      resume() {
        if (destroyed) return;
        hostPaused = false;
        lastFrameMs = performance.now();
        if (arenaEl) arenaEl.dataset.siPaused = isEffectivelyPaused() ? 'true' : 'false';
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
          wave: game.wave,
          wavesCleared: game.wavesCleared,
          aliensDefeated: game.aliensDefeated,
          questionsAnswered: game.questionsAnswered,
        };
      },
      destroy() {
        destroyed = true;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        clearHeldKeys();
        pauseBtn?.removeEventListener('click', onPauseClick);
        resumeBtn?.removeEventListener('click', onPauseClick);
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
