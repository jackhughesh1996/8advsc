/**
 * Persistent SRS Arcade Host
 *
 * Bridges any plug-in game with the dynamic Study-Need-First + Free-Play-Overflow
 * feeder, the sibling Question Terminal modal, and Firestore/Sandbox persistence:
 *  - Never re-renders or resets the game's stageEl while questions open.
 *  - Only writes SM-2 review updates when entry.affectsSchedule === true.
 *  - Saves run summary into gameStats + recentRuns even on pure Free Play runs.
 *  - Guarantees cleanup of rAF loops, ResizeObserver, and pending overlays on exit.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  createPracticeFeeder,
  evaluatePracticeResponse,
  formatNextReviewLabel,
  calculateQuestionReward,
} from './spaced-practice-engine.js';
import {
  createQuestionTerminalModal,
  normalizeFieldResultsMap,
} from './srs-question-terminal.js';

export function createArcadeHost({
  mountEl,
  gamePlugin,
  bank,
  studentUid,
  cls,
  getProgress,
  setProgress,
  getNowMs,
  io,
  isSandbox = false,
  showPeriodicTable = true,
  onOpenPeriodicTable = null,
  onComplete = null,
} = {}) {
  if (!mountEl || !gamePlugin) return null;

  const classId = cls?.id || cls?.classId || '';
  const displayName = cls?.displayName || 'Student';
  const runId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const feeder = createPracticeFeeder({
    bank,
    getCards: () => getProgress()?.cards || {},
    getNowMs,
    studentUid,
    runId,
  });

  let destroyed = false;
  let finished = false;
  let gameInstance = null;
  let resizeObserver = null;

  let gameScore = 0;
  let bonusPoints = 0;
  let streak = 0;
  let bestStreak = 0;
  let scheduledAnswered = 0;
  let scheduledCorrect = 0;
  let freePlayAnswered = 0;
  let freePlayCorrect = 0;
  const responseTimesMs = [];
  const sessionItems = [];

  mountEl.innerHTML = `
    <div class="sp-session-wrap sp-game-theme sp-arcade-shell" data-sp-arcade-shell="${escapeHtml(gamePlugin.id)}">
      <div class="pilot-header-row sp-arcade-topbar">
        <div>
          <div class="pilot-role-row">
            <span class="pilot-badge pilot-badge-private" data-arcade-game-title>${escapeHtml(gamePlugin.title)}</span>
            <span class="pilot-badge ft-tabular" data-arcade-top-queue>Loading queue…</span>
          </div>
        </div>
        <div class="pilot-btn-row">
          <span class="pilot-badge ft-tabular" data-sp-game-score>0 pts</span>
          <span class="pilot-badge ft-tabular" data-sp-game-streak>Streak 0×</span>
          ${
            showPeriodicTable && typeof onOpenPeriodicTable === 'function'
              ? '<button type="button" class="pilot-btn pilot-btn-sm" data-sp-open-pt>Periodic Table</button>'
              : ''
          }
          <button type="button" class="pilot-btn pilot-btn-sm" id="sp-exit-session-btn">End run</button>
        </div>
      </div>

      <div class="sp-arcade-stage" data-arcade-stage></div>
      <div class="sp-terminal-host" data-sp-terminal-host hidden></div>
    </div>
  `;

  const stageEl = mountEl.querySelector('[data-arcade-stage]');
  const overlayEl = mountEl.querySelector('[data-sp-terminal-host]');
  const topQueueEl = mountEl.querySelector('[data-arcade-top-queue]');
  const scoreBadgeEl = mountEl.querySelector('[data-sp-game-score]');
  const streakBadgeEl = mountEl.querySelector('[data-sp-game-streak]');

  const terminal = createQuestionTerminalModal({
    overlayEl,
    stageEl,
    bank,
    isSandbox,
    showPeriodicTable,
    onOpenPeriodicTable,
    onEndRun: () => finishRun({ outcome: 'ended' }),
  });

  function syncTopbar({ score = gameScore, currentStreak = streak, statusText = '' } = {}) {
    const status = feeder.getQueueStatus();
    if (topQueueEl) {
      topQueueEl.textContent =
        statusText ||
        (status.isFreePlay
          ? 'Free Play · Schedule unchanged'
          : `${status.remainingStudyNeed} due/new left`);
      topQueueEl.classList.toggle('pilot-badge-public', status.isFreePlay);
      topQueueEl.classList.toggle('pilot-badge-warn', !status.isFreePlay);
    }
    if (scoreBadgeEl) {
      scoreBadgeEl.textContent = `${Math.round(Number(score || 0))} pts`;
    }
    if (streakBadgeEl) {
      streakBadgeEl.textContent = `Streak ${Math.max(0, Number(currentStreak || 0))}×`;
    }
  }

  async function submitQuestionResponse({ entry, response, responseMs }) {
    const nowMs = typeof getNowMs === 'function' ? Number(getNowMs()) : Date.now();
    const evalResult = evaluatePracticeResponse({
      turn: entry.turn,
      response,
      bank,
    });
    const isCorrect = Boolean(evalResult.isCorrect);

    if (isCorrect) {
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
    } else {
      streak = 0;
    }

    const fieldCount =
      entry.turn.renderedKind === 'multi_blank' ? entry.turn.fields?.length || 1 : 1;
    const reward = calculateQuestionReward({
      isCorrect,
      tier: entry.item.tier,
      fieldCount,
      nextStreak: streak,
    });

    gameScore += reward.points;
    bonusPoints += reward.bonusPoints;
    responseTimesMs.push(responseMs);

    const fieldResultsMap = normalizeFieldResultsMap(evalResult.fieldResults);
    const answerFields =
      entry.turn.renderedKind === 'multi_blank' ? { ...(response?.fields || {}) } : null;
    const fieldResultsBool =
      entry.turn.renderedKind === 'multi_blank'
        ? Object.fromEntries(
            Object.entries(fieldResultsMap).map(([k, r]) => [k, Boolean(r?.isCorrect)])
          )
        : null;

    let nextReviewLabel = 'Free Play · Schedule unchanged';
    if (entry.affectsSchedule) {
      const reviewSnapshot = {
        lastPrompt: entry.turn.renderedPrompt || entry.item.prompt || '',
        lastAnswerDisplay: evalResult.studentAnswerDisplay || '',
        lastExpectedDisplay: evalResult.expectedDisplay || '',
        lastAnswerFields: answerFields,
        lastFieldResults: fieldResultsBool,
        lastMisconceptionId: isCorrect ? null : evalResult.misconceptionId || null,
        lastReviewNumber: entry.reviewNumber,
        lastDayKey: entry.dayKey,
      };
      const { progress, nextCard } = await io.recordReview({
        classId,
        studentUid,
        displayName,
        existingProgress: getProgress(),
        item: entry.item,
        isCorrect,
        misconceptionId: evalResult.misconceptionId,
        mode: 'game',
        nowMs,
        reviewSnapshot,
      });
      setProgress(progress);
      scheduledAnswered += 1;
      if (isCorrect) scheduledCorrect += 1;
      nextReviewLabel = formatNextReviewLabel(nextCard, nowMs);
    } else {
      freePlayAnswered += 1;
      if (isCorrect) freePlayCorrect += 1;
    }

    sessionItems.push({
      item: entry.item,
      turn: entry.turn,
      isCorrect,
      queueReason: entry.queueReason,
      affectsSchedule: entry.affectsSchedule,
      studentAnswerDisplay: evalResult.studentAnswerDisplay || '',
      expectedDisplay: evalResult.expectedDisplay || '',
      explanation: evalResult.explanation || '',
      misconception: evalResult.misconception || null,
      fieldResults: fieldResultsMap,
      answerFields,
      responseText:
        entry.turn.renderedKind === 'structured' ? String(response?.text || '') : '',
    });

    syncTopbar({ score: gameScore, currentStreak: streak });

    return {
      isCorrect,
      affectsSchedule: entry.affectsSchedule,
      queueReason: entry.queueReason,
      reward,
      item: entry.item,
      feedback: {
        isCorrect,
        expectedDisplay: evalResult.expectedDisplay || '',
        explanation: evalResult.explanation || '',
        fieldResults: fieldResultsMap,
        misconception: evalResult.misconception || null,
        nextReviewLabel,
        pointsAwarded: reward.points,
        bonusPoints: reward.bonusPoints,
        multiplier: reward.multiplier,
        complexityWeight: reward.complexityWeight,
      },
    };
  }

  function cleanupInternals() {
    terminal.destroy();
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (gameInstance && typeof gameInstance.destroy === 'function') {
      gameInstance.destroy();
    }
    gameInstance = null;
  }

  const hostApi = {
    getQueueStatus() {
      return feeder.getQueueStatus();
    },
    updateHud({ score, streak: nextStreak, bestStreak: nextBest, statusText = '' } = {}) {
      if (destroyed) return;
      if (typeof nextBest === 'number' && Number.isFinite(nextBest)) {
        bestStreak = Math.max(bestStreak, nextBest);
      }
      syncTopbar({
        score: typeof score === 'number' ? score : gameScore,
        currentStreak: typeof nextStreak === 'number' ? nextStreak : streak,
        statusText,
      });
    },
    async requestQuestion({ title = gamePlugin.title, subtitle = '', count = 1 } = {}) {
      if (destroyed || finished) return [];
      const totalWanted = Math.max(1, Math.min(5, Number(count || 1)));
      const outcomes = [];
      gameInstance?.pause?.();
      try {
        for (let i = 0; i < totalWanted; i += 1) {
          if (destroyed || finished) break;
          const entry = feeder.next({ allowFreePlay: true });
          if (!entry) break;
          const tier = Math.max(1, Math.min(3, Number(entry.item.tier || 1)));
          const rewardHint = entry.affectsSchedule
            ? `Tier ${tier} · Updates review schedule`
            : 'Random Free Play · Schedule unchanged';
          const outcome = await terminal.ask({
            entry,
            title,
            subtitle,
            rewardHint,
            continueLabel: i + 1 < totalWanted ? 'Next question →' : 'Continue →',
            onSubmitResponse: submitQuestionResponse,
          });
          if (!outcome) break;
          outcomes.push(outcome);
        }
      } finally {
        if (!destroyed && !finished) {
          gameInstance?.resume?.();
        }
      }
      return outcomes;
    },
    finishRun(override = {}) {
      return finishRun(override);
    },
  };

  async function finishRun({ score = null, bonusPoints: explicitBonus = null, outcome = 'completed' } = {}) {
    if (finished || destroyed) return;
    finished = true;

    const endSnapshot = gameInstance?.endRun?.() || null;
    const rawScore =
      score !== null && score !== undefined
        ? score
        : Math.max(gameScore, Number(endSnapshot?.score || 0));
    const rawBonus =
      explicitBonus !== null && explicitBonus !== undefined
        ? explicitBonus
        : Math.max(bonusPoints, Number(endSnapshot?.bonusPoints || 0));
    const finalScore = Math.max(0, Math.round(Number(rawScore || 0)));
    const finalBonus = Math.max(0, Math.round(Number(rawBonus || 0)));
    const finalBestStreak = Math.max(bestStreak, Number(endSnapshot?.bestStreak || 0));

    cleanupInternals();

    const avgResponseMs =
      responseTimesMs.length > 0
        ? Math.round(responseTimesMs.reduce((a, b) => a + b, 0) / responseTimesMs.length)
        : 0;
    const totalAnswered = scheduledAnswered + freePlayAnswered;
    const nowMs = typeof getNowMs === 'function' ? Number(getNowMs()) : Date.now();
    let saveError = '';

    if (totalAnswered > 0 && classId && studentUid) {
      try {
        const nextProgress = await io.recordSessionSummary({
          classId,
          studentUid,
          displayName,
          existingProgress: getProgress(),
          mode: 'game',
          gameId: gamePlugin.id,
          gameTitle: gamePlugin.title,
          scienceAnswered: scheduledAnswered,
          scienceCorrect: scheduledCorrect,
          freePlayAnswered,
          freePlayCorrect,
          gameScore: finalScore,
          bonusPoints: finalBonus,
          bestStreak: finalBestStreak,
          avgResponseMs,
          nowMs,
        });
        setProgress(nextProgress);
      } catch (err) {
        saveError = err?.message || 'Could not save session summary.';
      }
    }

    const missedItemIds = sessionItems.filter((x) => !x.isCorrect).map((x) => x.item.itemId);
    if (typeof onComplete === 'function') {
      onComplete({
        mode: 'game',
        gameId: gamePlugin.id,
        gameTitle: gamePlugin.title,
        outcome,
        focusLabel: gamePlugin.title,
        scienceAnswered: scheduledAnswered,
        scienceCorrect: scheduledCorrect,
        sciencePct:
          scheduledAnswered > 0
            ? Math.round((scheduledCorrect / scheduledAnswered) * 100)
            : null,
        freePlayAnswered,
        freePlayCorrect,
        gameScore: finalScore,
        bonusPoints: finalBonus,
        bestStreak: finalBestStreak,
        avgResponseMs,
        endedByTimer: false,
        saveError,
        sessionItems,
        missedItemIds,
        revisionSourceIds: [],
      });
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cleanupInternals();
    mountEl.innerHTML = '';
  }

  mountEl.querySelector('[data-sp-open-pt]')?.addEventListener('click', () => {
    if (typeof onOpenPeriodicTable === 'function') {
      onOpenPeriodicTable();
    }
  });

  mountEl.querySelector('#sp-exit-session-btn')?.addEventListener('click', () => {
    finishRun({ outcome: 'ended' });
  });

  syncTopbar();
  gameInstance = gamePlugin.create({ stageEl, host: hostApi });

  if (typeof ResizeObserver === 'function' && stageEl) {
    resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && !destroyed) {
        gameInstance?.resize?.(rect.width, rect.height);
      }
    });
    resizeObserver.observe(stageEl);
  }

  gameInstance?.start?.();

  return {
    destroy,
    finishRun,
    getQueueStatus: () => feeder.getQueueStatus(),
  };
}
