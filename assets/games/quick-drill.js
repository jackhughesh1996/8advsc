/**
 * Quick Drill — Untimed SRS Arcade Plug-In Harness (Option B)
 *
 * Demonstrates the clean plugin boundary between game stage rendering and the
 * shared SRS feeder / Question Terminal:
 *  - Persistent stage DOM + requestAnimationFrame reactor pulse canvas
 *  - Clean pause() / resume() while Question Terminal opens
 *  - Study-need-first queue countdown -> seamless Free Play overflow
 *  - Zero Firestore, SM-2, or bank parsing code inside the game module
 */

import { escapeHtml } from '../../elements-and-compounds/assets/modal.js';

export const quickDrillPlugin = {
  id: 'quick-drill',
  title: 'Quick Drill',
  tagline:
    'Untimed study-need-first drill. Answer due & new items to clear your queue, then keep rolling in schedule-safe Free Play.',
  genre: 'Arcade Harness',
  badge: 'Untimed · Plug-in',
  controlsHint: 'Keyboard / Mouse',

  create({ stageEl, host }) {
    let destroyed = false;
    let paused = false;
    let asking = false;
    let rafId = null;
    let pulseBoost = 0;
    let phase = 0;
    let lastTime = 0;

    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let scheduledCount = 0;
    let freePlayCount = 0;
    let lastOutcomeText = 'Ready — answer your next queued question to power the ring.';

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    stageEl.innerHTML = `
      <div class="sp-qd-stage">
        <div class="sp-qd-visual-col">
          <canvas class="sp-qd-canvas" width="260" height="260" aria-label="Reactor energy ring visualisation"></canvas>
          <p class="sp-qd-state-pill ft-tabular" data-qd-state-label>Active</p>
        </div>

        <div class="sp-qd-info-col">
          <div class="sp-qd-queue-banner" data-arcade-queue-status>Checking study queue…</div>
          <p class="pilot-muted sp-qd-last-outcome" data-qd-last-outcome>${escapeHtml(lastOutcomeText)}</p>

          <div class="sp-qd-metrics">
            <div class="sp-qd-metric">
              <span class="sp-kpi-label">Scheduled SRS</span>
              <strong class="ft-tabular" data-qd-scheduled>0</strong>
            </div>
            <div class="sp-qd-metric">
              <span class="sp-kpi-label">Free Play</span>
              <strong class="ft-tabular" data-qd-freeplay>0</strong>
            </div>
            <div class="sp-qd-metric">
              <span class="sp-kpi-label">Arcade Score</span>
              <strong class="ft-tabular" data-qd-score>0 pts</strong>
            </div>
            <div class="sp-qd-metric">
              <span class="sp-kpi-label">Best Streak</span>
              <strong class="ft-tabular" data-qd-best-streak>0×</strong>
            </div>
          </div>

          <div class="pilot-btn-row" style="margin-top: 14px;">
            <button type="button" class="pilot-btn pilot-btn-primary" data-arcade-next-question>Answer Next Question</button>
            <button type="button" class="pilot-btn" data-arcade-finish-run>Finish Run</button>
          </div>
        </div>
      </div>
    `;

    const canvas = stageEl.querySelector('.sp-qd-canvas');
    const ctx = canvas?.getContext('2d') || null;
    const stateLabelEl = stageEl.querySelector('[data-qd-state-label]');
    const queueBannerEl = stageEl.querySelector('[data-arcade-queue-status]');
    const outcomeEl = stageEl.querySelector('[data-qd-last-outcome]');
    const scheduledEl = stageEl.querySelector('[data-qd-scheduled]');
    const freePlayEl = stageEl.querySelector('[data-qd-freeplay]');
    const scoreEl = stageEl.querySelector('[data-qd-score]');
    const bestStreakEl = stageEl.querySelector('[data-qd-best-streak]');
    const nextBtn = stageEl.querySelector('[data-arcade-next-question]');
    const finishBtn = stageEl.querySelector('[data-arcade-finish-run]');

    function drawCanvas() {
      if (!ctx || !canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = canvas.clientWidth || 220;
      const cssH = canvas.clientHeight || 220;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const cx = cssW / 2;
      const cy = cssH / 2;
      const baseR = Math.min(cssW, cssH) * 0.34;
      const status = host.getQueueStatus();
      const ringRadius = baseR + (prefersReducedMotion ? 0 : Math.sin(phase) * 4 + pulseBoost * 10);

      // Outer subtle orbit track
      ctx.beginPath();
      ctx.arc(cx, cy, baseR + 14, 0, Math.PI * 2);
      ctx.strokeStyle = status.isFreePlay ? 'rgba(52, 211, 153, 0.28)' : 'rgba(245, 158, 11, 0.34)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Main ring
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
      ctx.fillStyle = paused
        ? 'rgba(148, 163, 184, 0.14)'
        : status.isFreePlay
          ? 'rgba(16, 185, 129, 0.18)'
          : 'rgba(245, 158, 11, 0.18)';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = paused ? '#64748b' : status.isFreePlay ? '#34d399' : '#f59e0b';
      ctx.stroke();

      // Orbiting electron nodes
      const nodeCount = Math.max(3, Math.min(8, 3 + streak));
      for (let i = 0; i < nodeCount; i += 1) {
        const angle = (i / nodeCount) * Math.PI * 2 + (prefersReducedMotion ? 0 : phase * 0.85);
        const nx = cx + Math.cos(angle) * (baseR + 14);
        const ny = cy + Math.sin(angle) * (baseR + 14);
        ctx.beginPath();
        ctx.arc(nx, ny, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = status.isFreePlay ? '#34d399' : '#f87171';
        ctx.fill();
      }

      // Center core readout
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(status.isFreePlay ? 'FREE' : `${status.remainingStudyNeed}`, cx, cy - 8);
      ctx.font = '600 11px ui-monospace, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(status.isFreePlay ? 'PLAY MODE' : 'DUE / NEW', cx, cy + 14);

      ctx.restore();
    }

    function stepAnimation(nowMs) {
      if (destroyed || paused) {
        rafId = null;
        return;
      }
      const dt = lastTime ? Math.min(0.05, (nowMs - lastTime) / 1000) : 0.016;
      lastTime = nowMs;
      if (!prefersReducedMotion) {
        phase += dt * (1.2 + Math.min(2.5, streak * 0.25));
        pulseBoost = Math.max(0, pulseBoost - dt * 1.8);
      }
      drawCanvas();
      rafId = window.requestAnimationFrame(stepAnimation);
    }

    function startRaf() {
      if (destroyed || paused || rafId !== null) return;
      if (prefersReducedMotion) {
        drawCanvas();
        return;
      }
      lastTime = 0;
      rafId = window.requestAnimationFrame(stepAnimation);
    }

    function stopRaf() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function syncStageView() {
      if (destroyed) return;
      const status = host.getQueueStatus();
      if (stateLabelEl) {
        stateLabelEl.textContent = paused ? 'Paused for Question' : 'Active';
      }
      if (queueBannerEl) {
        if (status.isFreePlay) {
          queueBannerEl.textContent =
            'All due & new items caught up · Free Play active (schedule unchanged)';
          queueBannerEl.dataset.queueMode = 'free_play';
        } else {
          const needParts = [];
          if (status.lapseCount > 0) needParts.push(`${status.lapseCount} retry`);
          if (status.dueCount > 0) needParts.push(`${status.dueCount} due`);
          if (status.newCount > 0) needParts.push(`${status.newCount} new`);
          queueBannerEl.textContent = `Study need remaining: ${status.remainingStudyNeed} (${needParts.join(' · ')})`;
          queueBannerEl.dataset.queueMode = 'study';
        }
      }
      if (outcomeEl) outcomeEl.textContent = lastOutcomeText;
      if (scheduledEl) scheduledEl.textContent = String(scheduledCount);
      if (freePlayEl) freePlayEl.textContent = String(freePlayCount);
      if (scoreEl) scoreEl.textContent = `${score} pts`;
      if (bestStreakEl) bestStreakEl.textContent = `${bestStreak}×`;

      host.updateHud({
        score,
        bonusPoints,
        streak,
        bestStreak,
      });
      drawCanvas();
    }

    async function triggerQuestion() {
      if (destroyed || asking) return;
      asking = true;
      try {
        const statusBefore = host.getQueueStatus();
        const outcomes = await host.requestQuestion({
          title: 'Quick Drill',
          subtitle: statusBefore.isFreePlay
            ? 'All caught up — random Free Play question (schedule unchanged).'
            : `${statusBefore.remainingStudyNeed} study-need ${statusBefore.remainingStudyNeed === 1 ? 'item' : 'items'} left before Free Play.`,
          count: 1,
        });
        if (destroyed || !Array.isArray(outcomes) || outcomes.length === 0) return;
        const outcome = outcomes[0];
        if (!outcome) return;

        if (outcome.affectsSchedule) scheduledCount += 1;
        else freePlayCount += 1;

        if (outcome.isCorrect) {
          streak += 1;
          bestStreak = Math.max(bestStreak, streak);
          score += Number(outcome.reward?.points || 0);
          bonusPoints += Number(outcome.reward?.bonusPoints || 0);
          pulseBoost = 1;
          const statusAfter = host.getQueueStatus();
          if (!statusBefore.isFreePlay && statusAfter.isFreePlay) {
            host.playSfx?.('free_play_unlocked');
          } else if (streak > 0 && streak % 5 === 0) {
            host.playSfx?.('streak_milestone');
          }
          lastOutcomeText = outcome.affectsSchedule
            ? `Correct (+${outcome.reward?.points || 0} pts) — schedule updated.`
            : `Correct (+${outcome.reward?.points || 0} pts) — Free Play, schedule unchanged.`;
        } else {
          streak = 0;
          lastOutcomeText = outcome.affectsSchedule
            ? 'Missed — queued for a 10-minute retry.'
            : 'Missed in Free Play — schedule unchanged.';
        }
        syncStageView();
      } finally {
        asking = false;
      }
    }

    function onNextClick() {
      triggerQuestion();
    }

    function onFinishClick() {
      host.playSfx?.('run_complete');
      host.finishRun({
        score,
        bonusPoints,
        outcome: 'completed',
      });
    }

    nextBtn?.addEventListener('click', onNextClick);
    finishBtn?.addEventListener('click', onFinishClick);

    return {
      start() {
        paused = false;
        syncStageView();
        startRaf();
        triggerQuestion();
      },
      pause() {
        paused = true;
        stopRaf();
        if (stateLabelEl) stateLabelEl.textContent = 'Paused for Question';
        drawCanvas();
      },
      resume() {
        if (destroyed) return;
        paused = false;
        if (stateLabelEl) stateLabelEl.textContent = 'Active';
        startRaf();
        drawCanvas();
      },
      resize() {
        drawCanvas();
      },
      endRun() {
        return { score, bonusPoints, bestStreak };
      },
      destroy() {
        destroyed = true;
        stopRaf();
        nextBtn?.removeEventListener('click', onNextClick);
        finishBtn?.removeEventListener('click', onFinishClick);
        stageEl.innerHTML = '';
      },
    };
  },
};
