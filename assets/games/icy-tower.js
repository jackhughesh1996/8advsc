/**
 * Icy Tower — Question-Gated Widescreen Climber Plug-In for the Science Arcade
 *
 * Rules:
 *  - Run, build horizontal speed, wall-bounce, and chain multi-floor combo leaps
 *    up a full-width vertical shaft with 7 escalating classic Icy Tower floor tiers:
 *    Stone -> Ice -> Wood -> Metal -> Slime -> Bone -> Cosmic.
 *  - Every 15 floors ends in a sealed Level Gate with 1–3 locks (Relaxed / Standard / Fast).
 *  - Reaching the Level Gate pauses the tower safely and opens the shared SRS Question Terminal:
 *      • Each correct answer permanently breaks 1 gate lock.
 *      • Breaking all locks shatters the gate, awards a Level Clear bonus, and unlocks
 *        the next tower level with a new floor tier, platform mechanics, and scroll speed.
 *      • Missing a question keeps remaining lock(s) sealed and safely bounces the climber
 *        down 4 floors so they must climb back up to finish unlocking the level.
 */

import {
  TOWER_WIDTH,
  TOWER_HEIGHT,
  PLAY_LEFT,
  PLAY_RIGHT,
  PLAY_WIDTH,
  SPEED_PRESETS,
  SPEED_PRESET_ORDER,
  createIcyTowerGame,
  stepIcyTower,
  resolveGateQuestions,
  getThemeForLevel,
  getFloorWorldY,
} from './icy-tower-engine.js';
import { createIcyTowerRenderer } from './icy-tower-renderer.js';
import { escapeHtml } from '../../elements-and-compounds/assets/modal.js';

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
      } else if (cue === 'slime') {
        playTone({ freq: 220, endFreq: 480, duration: 0.1, type: 'sine', gain: 0.04 });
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

export const icyTowerPlugin = {
  id: 'icy-tower',
  title: 'Icy Tower',
  tagline:
    'Climb wide tower floors using momentum jumps and wall bounces. Answer spaced-practice questions at every 15th-floor Level Gate to advance.',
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

    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let bestFloorOverall = 0;
    let bestLevelOverall = 1;
    let totalLevelsCleared = 0;
    let questionsAnswered = 0;
    let lastGamePointsSynced = 0;

    let srStatusMessage = 'Icy Tower ready. Climb to Floor 15 to reach the Level 1 Gate.';

    const keys = {
      left: false,
      right: false,
      jumpHeld: false,
      jumpJustPressed: false,
    };

    let rafId = null;
    let lastFrameMs = 0;
    let scrollFreezeSec = 0;
    let screenShakeSec = 0;
    let bannerFlash = null;

    const particles = [];
    const popups = [];

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const ambientMotes = Array.from({ length: prefersReducedMotion ? 14 : 42 }, (_, i) => ({
      x: PLAY_LEFT + ((i * 89 + 23) % PLAY_WIDTH),
      y: (i * 67 + 19) % TOWER_HEIGHT,
      r: 1.1 + (i % 3) * 0.7,
      speed: 14 + (i % 5) * 6,
      drift: (i % 2 === 0 ? 1 : -1) * (5 + (i % 4) * 3.2),
    }));

    const cosmicStars = Array.from({ length: 56 }, (_, i) => ({
      x: PLAY_LEFT + ((i * 137 + 41) % PLAY_WIDTH),
      y: (i * 97 + 17) % TOWER_HEIGHT,
      r: i % 5 === 0 ? 1.8 : 1.0,
      phase: i * 0.7,
    }));

    const sound = createSoundPlayer();
    const renderer = createIcyTowerRenderer({ prefersReducedMotion });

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
              <span class="it-tier-label" data-it-tier>Stone</span>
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
              <span class="it-metric-label">Locks</span>
              <strong class="ft-tabular" data-it-locks>2 left</strong>
            </span>
          </div>

          <div class="it-toolbar-actions">
            <button type="button" class="sp-hud-btn" data-it-pause aria-pressed="false">Pause</button>
            <button type="button" class="sp-hud-btn" data-it-mute aria-pressed="false">Sound On</button>
            <button type="button" class="sp-hud-btn" data-it-new-game>New Climb</button>
          </div>
        </div>

        <div class="sr-only" data-it-sr-status role="status" aria-live="polite"></div>

        <div class="it-board-frame" data-it-board-frame>
          <canvas
            class="it-board-canvas"
            data-it-canvas
            width="${TOWER_WIDTH}"
            height="${TOWER_HEIGHT}"
            aria-label="Icy Tower widescreen vertical climbing arena"
          ></canvas>

          <div class="it-pause-overlay" data-it-pause-overlay hidden>
            <p class="it-pause-title">Paused</p>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-it-resume-btn>Resume</button>
          </div>

          <div class="it-gameover-overlay" data-it-gameover-overlay hidden>
            <p class="it-gameover-title">Climb Over</p>
            <p class="it-gameover-stats ft-tabular" data-it-gameover-stats></p>
            <div class="pilot-btn-row">
              <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-it-play-again>Play Again</button>
              <button type="button" class="pilot-btn pilot-btn-sm" data-it-end-run>End Run</button>
            </div>
          </div>
        </div>

        <div class="it-touch-controls" data-it-touch-controls role="group" aria-label="Icy Tower controls">
          <button type="button" class="pilot-btn pilot-btn-sm it-ctrl-btn" data-it-hold="left" aria-label="Move left">← Left</button>
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm it-ctrl-btn" data-it-hold="jump" aria-label="Jump">↑ Jump</button>
          <button type="button" class="pilot-btn pilot-btn-sm it-ctrl-btn" data-it-hold="right" aria-label="Move right">Right →</button>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-it-arena]');
    const toolbarEl = stageEl.querySelector('[data-it-toolbar]');
    const presetButtons = Array.from(stageEl.querySelectorAll('[data-it-preset]'));
    const levelEl = stageEl.querySelector('[data-it-level]');
    const tierEl = stageEl.querySelector('[data-it-tier]');
    const floorEl = stageEl.querySelector('[data-it-floor]');
    const bestFloorEl = stageEl.querySelector('[data-it-best-floor]');
    const locksEl = stageEl.querySelector('[data-it-locks]');
    const pauseBtn = stageEl.querySelector('[data-it-pause]');
    const muteBtn = stageEl.querySelector('[data-it-mute]');
    const newGameBtn = stageEl.querySelector('[data-it-new-game]');
    const srStatusEl = stageEl.querySelector('[data-it-sr-status]');
    const pauseOverlayEl = stageEl.querySelector('[data-it-pause-overlay]');
    const resumeBtn = stageEl.querySelector('[data-it-resume-btn]');
    const gameoverOverlayEl = stageEl.querySelector('[data-it-gameover-overlay]');
    const gameoverStatsEl = stageEl.querySelector('[data-it-gameover-stats]');
    const playAgainBtn = stageEl.querySelector('[data-it-play-again]');
    const endRunBtn = stageEl.querySelector('[data-it-end-run]');
    const boardCanvas = stageEl.querySelector('[data-it-canvas]');
    const touchControlsEl = stageEl.querySelector('[data-it-touch-controls]');
    const touchButtons = Array.from(stageEl.querySelectorAll('[data-it-hold]'));

    function fitTowerToViewport() {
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
      const boardH = Math.floor(Math.min(availH, (maxBoardW * TOWER_HEIGHT) / TOWER_WIDTH));
      boardCanvas.style.setProperty('--it-board-h', `${boardH}px`);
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
      const cap = Math.min(count, 26);
      for (let i = 0; i < cap; i += 1) {
        const angle = (Math.PI * 2 * i) / cap + Math.random() * 0.5;
        const mag = speed * (0.45 + Math.random() * 0.75);
        particles.push({
          x: worldX,
          y: worldY,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag + 45,
          r: 2 + Math.random() * 2.5,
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

    function renderHud() {
      if (destroyed) return;

      bestFloorOverall = Math.max(bestFloorOverall, game.highestFloor);
      bestLevelOverall = Math.max(bestLevelOverall, game.level);

      for (const btn of presetButtons) {
        const active = btn.dataset.itPreset === presetKey;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      }

      const theme = getThemeForLevel(game.level);

      if (levelEl) levelEl.textContent = String(game.level);
      if (tierEl) tierEl.textContent = theme.name;
      if (floorEl) floorEl.textContent = `${game.currentFloor} / ${game.gateFloor}`;
      if (bestFloorEl) bestFloorEl.textContent = String(bestFloorOverall);
      if (locksEl) locksEl.textContent = `${game.gateLocksRemaining} left`;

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
        if (isOver && gameoverStatsEl) {
          gameoverStatsEl.textContent = `Level ${game.level} (${theme.name}) · Floor ${game.highestFloor} · ${game.levelsCleared} ${game.levelsCleared === 1 ? 'gate' : 'gates'} cleared · Best combo ${game.bestCombo}`;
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

      syncHostHud();
    }

    function drawCanvas(nowMs = performance.now()) {
      renderer.drawScene(
        ctx,
        game,
        {
          ambientMotes,
          cosmicStars,
          particles,
          popups,
          scrollFreezeSec,
          screenShakeSec,
          bannerFlash,
        },
        nowMs
      );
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
      setSrStatus(`Level ${currentLevel} Gate reached. Answer ${locksNeeded} questions to advance.`);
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
                ? `Break lock ${idx + 1} of ${total} to enter Level ${currentLevel + 1}.`
                : `Answer correctly to unlock Level ${currentLevel + 1}.`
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
          spawnParticles(TOWER_WIDTH / 2, gateY + 12, 26, '#fde047', 220);
          spawnParticles(TOWER_WIDTH / 2, gateY + 12, 16, res.theme.accent, 180);
          spawnPopup(TOWER_WIDTH / 2, gateY + 46, `LEVEL ${res.nextLevel} UNLOCKED! +${res.levelBonus}`, '#fde047');
          bannerFlash = {
            title: `LEVEL ${res.nextLevel} — ${res.theme.name.toUpperCase()}`,
            subtitle: `${res.theme.subtitle} · +${res.levelBonus} pts`,
            color: res.theme.accent || '#4ade80',
            timer: 2.3,
            maxTimer: 2.3,
          };
          scrollFreezeSec = 1.25;
          setSrStatus(`Level ${res.clearedLevel} Gate unlocked! Welcome to Level ${res.nextLevel}: ${res.theme.name}.`);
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
          setSrStatus(
            `Gate stays sealed (${res.locksRemaining} remaining) — bounced back to Floor ${res.recoveryFloor}.`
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
      const theme = getThemeForLevel(game.level);
      const tierBurstColors = {
        stone: '#e2e8f0',
        ice: '#7dd3fc',
        wood: '#fbbf24',
        metal: '#fb923c',
        slime: '#a3e635',
        bone: '#f5f5f4',
        cosmic: '#e879f9',
      };
      const burstColor = tierBurstColors[theme.id] || '#cbd5e1';

      for (const ev of events) {
        if (ev.type === 'jump') {
          sound.play('jump', muted);
          spawnParticles(ev.x, ev.y, 6, burstColor, 78);
        } else if (ev.type === 'super_jump') {
          sound.play('super_jump', muted);
          spawnParticles(ev.x, ev.y, 12, '#38bdf8', 120);
        } else if (ev.type === 'wall_bounce') {
          sound.play('wall_bounce', muted);
          spawnParticles(ev.x, ev.y, 12, '#7dd3fc', 135);
          spawnPopup(ev.x + (ev.side === 'left' ? 50 : -50), ev.y + 10, 'WALL BOUNCE!', '#7dd3fc');
        } else if (ev.type === 'land') {
          if (ev.kind === 'slime') {
            sound.play('slime', muted);
            spawnParticles(ev.x, ev.y, 8, '#a3e635', 90);
          } else {
            sound.play('land', muted);
            spawnParticles(ev.x, ev.y, 5, ev.kind === 'ice' ? '#bae6fd' : burstColor, 62);
          }
        } else if (ev.type === 'crumble_break') {
          sound.play('crumble', muted);
          spawnParticles(ev.x, ev.y, 14, '#94a3b8', 115);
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
          setSrStatus(`Climb over at Level ${ev.level}, Floor ${ev.highestFloor}.`);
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
      renderer.resetTrail();
      clearHeldKeys();
      const p = SPEED_PRESETS[presetKey];
      setSrStatus(`${p.label} tower ready — ${p.gateQuestions} locks at each Level Gate.`);
      lastFrameMs = performance.now();
      renderAll(lastFrameMs);
    }

    function toggleUserPause() {
      if (destroyed || asking || hostPaused || game.status !== 'playing') return;
      userPaused = !userPaused;
      clearHeldKeys();
      lastFrameMs = performance.now();
      setSrStatus(userPaused ? 'Tower paused.' : `Resumed on Level ${game.level}.`);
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

      if (!isEffectivelyPaused()) {
        for (const m of ambientMotes) {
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

        if (scrollFreezeSec > 0 && savedScrollStarted) {
          game.scrollStarted = true;
        }

        renderer.updateEffects(game, dt);

        if (arenaEl) {
          arenaEl.dataset.itStatus = game.status;
          arenaEl.dataset.itFloorNum = String(game.currentFloor);
          arenaEl.dataset.itOnGround = game.player.onGround ? 'true' : 'false';
          const nextPlat = game.platforms.find((pl) => pl.floor === game.currentFloor + 1);
          if (nextPlat) {
            const targetX = nextPlat.x + nextPlat.width / 2;
            const dx = targetX - game.player.x;
            arenaEl.dataset.itSteer = Math.abs(dx) < 28 ? 'align' : dx > 0 ? 'right' : 'left';
          }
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

    function onPlayAgainClick() {
      resetClimb(presetKey);
    }

    function onEndRunClick() {
      finishArcadeRun();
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
