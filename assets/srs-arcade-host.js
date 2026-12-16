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
import { createArcadeMusicPlayer } from './games/music-engine.js';
import { getArcadeMusicTrack } from './games/music-tracks.js';
import {
  playSfxTone,
  playSfxNoise,
  playArcadeCommonSfx,
  unlockSfxContext,
} from './games/sfx-engine.js';
import { computeLiveBlitzScore } from './live-game-engine.js';

export { computeLiveBlitzScore };

const SOLO_MUSIC_MUTE_STORAGE_KEY = 'soc_arcade_music_muted';
const SOLO_SFX_MUTE_STORAGE_KEY = 'soc_practice_sfx_muted';
const SOLO_MUSIC_VOLUME = 0.58;
const SOLO_MUSIC_DUCKED_VOLUME = 0.22;

function readSavedSoloMusicMuted() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SOLO_MUSIC_MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSavedSoloMusicMuted(muted) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SOLO_MUSIC_MUTE_STORAGE_KEY, muted ? '1' : '0');
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function readSavedSoloSfxMuted() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SOLO_SFX_MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSavedSoloSfxMuted(muted) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SOLO_SFX_MUTE_STORAGE_KEY, muted ? '1' : '0');
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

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
  liveMode = null,
} = {}) {
  if (!mountEl || !gamePlugin) return null;

  const isLiveMode = Boolean(liveMode && typeof liveMode === 'object');
  const classId = cls?.id || cls?.classId || '';
  const displayName = cls?.displayName || 'Student';
  const runId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const feeder =
    liveMode?.customFeeder ||
    createPracticeFeeder({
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
  let fullscreenUnavailableTimer = null;

  // Live-hosted student screens MUST remain silent; music only plays on the teacher host
  // or when a student plays solo in Spaced Practice / Sandbox.
  const initialProg = !isLiveMode && typeof getProgress === 'function' ? getProgress()?.progression : null;
  const equippedThemeId = /^[a-zA-Z0-9_-]{1,32}$/.test(String(initialProg?.equippedThemeId || ''))
    ? String(initialProg.equippedThemeId)
    : 'default';
  const equippedTrackId = /^[a-zA-Z0-9_-]{1,40}$/.test(String(initialProg?.equippedTrackId || ''))
    ? String(initialProg.equippedTrackId)
    : '';
  const soloTrack = !isLiveMode
    ? (equippedTrackId ? getArcadeMusicTrack(equippedTrackId) : null) || getArcadeMusicTrack(gamePlugin.id)
    : null;
  let musicMuted = isLiveMode ? true : readSavedSoloMusicMuted();
  let sfxMuted = isLiveMode ? true : readSavedSoloSfxMuted();
  let musicPlayer = null;

  function readPreviousGameBestScore() {
    const prog = typeof getProgress === 'function' ? getProgress() : null;
    const persisted = Number(prog?.gameStats?.perGameBest?.[gamePlugin.id]?.bestScore || 0);
    let fromRuns = 0;
    const runs = Array.isArray(prog?.recentRuns) ? prog.recentRuns : [];
    for (const run of runs) {
      if (run?.mode === 'game' && (run.gameId || 'quick-drill') === gamePlugin.id) {
        fromRuns = Math.max(fromRuns, Number(run.gameScore || 0));
      }
    }
    return Math.max(persisted, fromRuns, 0);
  }

  const previousBestScore = !isLiveMode ? readPreviousGameBestScore() : 0;

  let gameScore = 0;
  let latestHudScore = 0;
  let bonusPoints = 0;
  let streak = 0;
  let bestStreak = 0;
  let scheduledAnswered = 0;
  let scheduledCorrect = 0;
  let freePlayAnswered = 0;
  let freePlayCorrect = 0;
  let runCreditsEarned = 0;
  let runRepairedCount = 0;
  let runDailyGoalCompleted = false;
  let runShieldEarned = false;
  const runMasteredSkillIds = [];
  const responseTimesMs = [];
  const sessionItems = [];

  function syncBodyFocusClass(active) {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.toggle('is-arcade-focus-open', Boolean(active));
  }

  syncBodyFocusClass(true);

  mountEl.innerHTML = `
    <div class="sp-session-wrap sp-game-theme sp-arcade-shell sp-arcade-focus-shell" data-sp-arcade-shell="${escapeHtml(gamePlugin.id)}" data-arcade-theme="${escapeHtml(equippedThemeId)}">
      <header class="sp-arcade-topbar">
        <div class="sp-arcade-topbar-left">
          <span class="sp-arcade-title" data-arcade-game-title>${escapeHtml(gamePlugin.title)}</span>
          <span class="sp-arcade-sep" aria-hidden="true">·</span>
          <span class="sp-arcade-queue" data-arcade-top-queue data-queue-tone="study">Loading queue…</span>
          ${isSandbox ? '<span class="sp-arcade-sep" aria-hidden="true">·</span><span class="sp-arcade-sandbox-tag">Sandbox Preview</span>' : ''}
        </div>
        <div class="sp-arcade-topbar-right">
          <div class="sp-arcade-metrics">
            <span class="sp-arcade-stat ft-tabular" data-sp-game-score>0 pts</span>
            <span class="sp-arcade-sep" aria-hidden="true">·</span>
            <span class="sp-arcade-stat ft-tabular" data-sp-game-streak>Streak 0×</span>
          </div>
          <span class="sp-arcade-divider" aria-hidden="true"></span>
          ${
            showPeriodicTable && typeof onOpenPeriodicTable === 'function'
              ? '<button type="button" class="sp-arcade-cmd-btn" data-sp-open-pt>Periodic Table</button>'
              : ''
          }
          ${
            soloTrack
              ? '<button type="button" class="sp-arcade-cmd-btn" data-sp-arcade-music aria-pressed="false">♪ Music</button>'
              : ''
          }
          ${
            !isLiveMode
              ? '<button type="button" class="sp-arcade-cmd-btn" data-sp-arcade-sfx aria-pressed="true" title="Toggle SFX (M)">SFX On</button>'
              : ''
          }
          <button type="button" class="sp-arcade-cmd-btn" data-sp-arcade-fullscreen aria-pressed="false">Fullscreen</button>
          <button type="button" class="sp-arcade-exit-btn" id="sp-exit-session-btn">${escapeHtml(liveMode?.exitLabel || 'End run')}</button>
        </div>
      </header>

      <div class="sp-arcade-stage" data-arcade-stage></div>
      <div class="sp-terminal-host" data-sp-terminal-host hidden></div>
    </div>
  `;

  const stageEl = mountEl.querySelector('[data-arcade-stage]');
  const overlayEl = mountEl.querySelector('[data-sp-terminal-host]');
  const topQueueEl = mountEl.querySelector('[data-arcade-top-queue]');
  const scoreBadgeEl = mountEl.querySelector('[data-sp-game-score]');
  const streakBadgeEl = mountEl.querySelector('[data-sp-game-streak]');
  const musicBtn = mountEl.querySelector('[data-sp-arcade-music]');
  const sfxBtn = mountEl.querySelector('[data-sp-arcade-sfx]');
  const fullscreenBtn = mountEl.querySelector('[data-sp-arcade-fullscreen]');

  function playHostTone(opts) {
    if (isLiveMode || sfxMuted || destroyed) return;
    playSfxTone(opts);
  }

  function playHostNoise(opts) {
    if (isLiveMode || sfxMuted || destroyed) return;
    playSfxNoise(opts);
  }

  function playHostCommonSfx(cue) {
    if (isLiveMode || sfxMuted || destroyed) return;
    playArcadeCommonSfx(cue);
  }

  function syncMusicButton() {
    if (!musicBtn || !soloTrack) return;
    const waiting = Boolean(musicPlayer?.isWaitingForGesture?.() && !musicMuted);
    const active = !musicMuted && !waiting;
    musicBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    musicBtn.classList.toggle('is-active', active);
    musicBtn.title = musicMuted
      ? `Unmute ${soloTrack.title}`
      : waiting
        ? `Click to start ${soloTrack.title}`
        : `Mute ${soloTrack.title}`;
    musicBtn.textContent = musicMuted ? '♪ Muted' : waiting ? '♪ Play Music' : '♪ Music On';
  }

  function syncSfxButton() {
    if (!sfxBtn || isLiveMode) return;
    const active = !sfxMuted;
    sfxBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    sfxBtn.classList.toggle('is-active', active);
    sfxBtn.title = active ? 'Mute sound effects (M)' : 'Unmute sound effects (M)';
    sfxBtn.textContent = active ? '🔊 SFX On' : '🔇 SFX Off';
  }

  function toggleSfxMuted() {
    if (isLiveMode || destroyed) return;
    sfxMuted = !sfxMuted;
    writeSavedSoloSfxMuted(sfxMuted);
    syncSfxButton();
    if (!sfxMuted) {
      unlockSfxContext();
      playArcadeCommonSfx('ui_click');
    }
  }

  if (soloTrack) {
    musicPlayer = createArcadeMusicPlayer({
      volume: SOLO_MUSIC_VOLUME,
      muted: musicMuted,
      onStateChange: syncMusicButton,
    });
    syncMusicButton();
  }
  syncSfxButton();

  const terminal = createQuestionTerminalModal({
    overlayEl,
    stageEl,
    bank,
    isSandbox,
    showPeriodicTable,
    onOpenPeriodicTable,
    onEndRun: () => finishRun({ outcome: 'ended' }),
  });

  function syncFullscreenButton() {
    if (!fullscreenBtn || typeof document === 'undefined') return;
    const isFs = Boolean(document.fullscreenElement);
    fullscreenBtn.setAttribute('aria-pressed', isFs ? 'true' : 'false');
    fullscreenBtn.classList.toggle('is-active', isFs);
    fullscreenBtn.textContent = isFs ? 'Exit Fullscreen' : 'Fullscreen';
  }

  async function toggleFullscreen() {
    if (typeof document === 'undefined') return;
    const rootEl = document.documentElement;
    try {
      if (!document.fullscreenElement) {
        if (typeof rootEl?.requestFullscreen !== 'function') {
          throw new Error('Fullscreen unavailable');
        }
        await rootEl.requestFullscreen();
      } else if (typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen();
      }
    } catch {
      if (fullscreenBtn) {
        fullscreenBtn.textContent = 'Unavailable';
        if (fullscreenUnavailableTimer) window.clearTimeout(fullscreenUnavailableTimer);
        fullscreenUnavailableTimer = window.setTimeout(() => {
          fullscreenUnavailableTimer = null;
          syncFullscreenButton();
        }, 1800);
      }
    }
  }

  function onFullscreenChange() {
    if (fullscreenUnavailableTimer) {
      window.clearTimeout(fullscreenUnavailableTimer);
      fullscreenUnavailableTimer = null;
    }
    syncFullscreenButton();
    if (!destroyed && stageEl) {
      gameInstance?.resize?.(stageEl.clientWidth, stageEl.clientHeight);
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('fullscreenchange', onFullscreenChange);
    syncFullscreenButton();
  }

  function resolveEffectiveScore(scoreCandidate = null) {
    const raw = Math.max(
      gameScore,
      latestHudScore,
      typeof scoreCandidate === 'number' && Number.isFinite(scoreCandidate) ? scoreCandidate : 0
    );
    if (liveMode?.unifiedScoring) {
      return computeLiveBlitzScore({ sciencePoints: gameScore, rawArcadeScore: raw });
    }
    return typeof scoreCandidate === 'number' && Number.isFinite(scoreCandidate)
      ? scoreCandidate
      : Math.max(gameScore, latestHudScore);
  }

  function syncTopbar({ score = resolveEffectiveScore(), currentStreak = streak, statusText = '' } = {}) {
    const status = feeder.getQueueStatus();
    const liveStatusText =
      typeof liveMode?.statusTextGetter === 'function' ? liveMode.statusTextGetter() : '';
    if (topQueueEl) {
      topQueueEl.textContent =
        statusText ||
        liveStatusText ||
        (status.isFreePlay
          ? 'Free Play · Schedule unchanged'
          : `${status.remainingStudyNeed} due/new left`);
      topQueueEl.dataset.queueTone = status.isFreePlay || isLiveMode ? 'free_play' : 'study';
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
    const totalMultiFields =
      entry.turn.renderedKind === 'multi_blank'
        ? Math.max(1, entry.turn.fields?.length || Object.keys(fieldResultsMap).length || 1)
        : 1;
    const correctMultiFields =
      entry.turn.renderedKind === 'multi_blank'
        ? Object.values(fieldResultsMap).filter((r) => Boolean(r?.isCorrect)).length
        : isCorrect
          ? 1
          : 0;
    const partialRatio = isCorrect
      ? 1
      : entry.turn.renderedKind === 'multi_blank'
        ? Number((correctMultiFields / totalMultiFields).toFixed(4))
        : 0;
    const salvaged = !isCorrect && entry.turn.renderedKind === 'multi_blank' && partialRatio >= 0.5;
    playHostCommonSfx(isCorrect ? 'question_correct' : salvaged ? 'question_salvaged' : 'question_wrong');
    const answerFields =
      entry.turn.renderedKind === 'multi_blank' ? { ...(response?.fields || {}) } : null;
    const fieldResultsBool =
      entry.turn.renderedKind === 'multi_blank'
        ? Object.fromEntries(
            Object.entries(fieldResultsMap).map(([k, r]) => [k, Boolean(r?.isCorrect)])
          )
        : null;

    let nextReviewLabel = liveMode?.disableSrsWrites
      ? 'Live Game · Syncs on match end'
      : 'Free Play · Schedule unchanged';
    if (entry.affectsSchedule && !liveMode?.disableSrsWrites) {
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
      const { progress, nextCard, progressionDelta } = await io.recordReview({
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
        bank,
      });
      setProgress(progress);
      if (progressionDelta) {
        runCreditsEarned += Number(progressionDelta.creditsEarned || 0);
        if (progressionDelta.repairedLapse) runRepairedCount += 1;
        if (progressionDelta.dailyGoalJustCompleted) runDailyGoalCompleted = true;
        if (progressionDelta.shieldEarned) runShieldEarned = true;
        if (
          progressionDelta.newlyMasteredSkillId &&
          !runMasteredSkillIds.includes(progressionDelta.newlyMasteredSkillId)
        ) {
          runMasteredSkillIds.push(progressionDelta.newlyMasteredSkillId);
        }
      }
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
      partialRatio,
      salvaged,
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

    const effectiveScore = resolveEffectiveScore();
    if (typeof liveMode?.onQuestionResult === 'function') {
      liveMode.onQuestionResult({
        item: entry.item,
        turn: entry.turn,
        isCorrect,
        partialRatio,
        salvaged,
        responseMs,
        pointsAwarded: reward.points,
      });
    }
    if (typeof liveMode?.onScoreChange === 'function') {
      liveMode.onScoreChange({
        score: effectiveScore,
        bestStreak,
        answered: scheduledAnswered + freePlayAnswered,
        correct: scheduledCorrect + freePlayCorrect,
      });
    }

    syncTopbar({ score: effectiveScore, currentStreak: streak });

    return {
      isCorrect,
      partialRatio,
      salvaged,
      affectsSchedule: entry.affectsSchedule,
      queueReason: entry.queueReason,
      reward,
      item: entry.item,
      feedback: {
        isCorrect,
        partialRatio,
        salvaged,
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
    syncBodyFocusClass(false);
    if (fullscreenUnavailableTimer) {
      window.clearTimeout(fullscreenUnavailableTimer);
      fullscreenUnavailableTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onWindowAudioKeyDown);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {});
      }
    }
    if (musicPlayer) {
      musicPlayer.destroy();
      musicPlayer = null;
    }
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
    isSfxMuted() {
      return isLiveMode || sfxMuted;
    },
    playTone(opts) {
      playHostTone(opts);
    },
    playNoise(opts) {
      playHostNoise(opts);
    },
    playSfx(cue) {
      playHostCommonSfx(cue);
    },
    getQueueStatus() {
      return feeder.getQueueStatus();
    },
    updateHud({ score, streak: nextStreak, bestStreak: nextBest, statusText = '' } = {}) {
      if (destroyed) return;
      if (typeof score === 'number' && Number.isFinite(score)) {
        latestHudScore = Math.max(latestHudScore, score);
      }
      if (typeof nextBest === 'number' && Number.isFinite(nextBest)) {
        bestStreak = Math.max(bestStreak, nextBest);
      }
      const effectiveScore = resolveEffectiveScore(score);
      if (typeof liveMode?.onScoreChange === 'function') {
        liveMode.onScoreChange({
          score: effectiveScore,
          bestStreak,
          answered: scheduledAnswered + freePlayAnswered,
          correct: scheduledCorrect + freePlayCorrect,
        });
      }
      syncTopbar({
        score: effectiveScore,
        currentStreak: typeof nextStreak === 'number' ? nextStreak : streak,
        statusText,
      });
    },
    async requestQuestion({
      title = gamePlugin.title,
      subtitle = '',
      count = 1,
      preferFastInput = false,
    } = {}) {
      if (destroyed || finished) return [];
      const totalWanted = Math.max(1, Math.min(5, Number(count || 1)));
      const outcomes = [];
      gameInstance?.pause?.();
      musicPlayer?.setVolume?.(SOLO_MUSIC_DUCKED_VOLUME);
      try {
        for (let i = 0; i < totalWanted; i += 1) {
          if (destroyed || finished) break;
          const entry = feeder.next({ allowFreePlay: true, preferFastInput });
          if (!entry) break;
          const tier = Math.max(1, Math.min(3, Number(entry.item.tier || 1)));
          const rewardHint = entry.affectsSchedule
            ? `Tier ${tier} · Updates review schedule`
            : 'Random Free Play · Schedule unchanged';
          const resolvedTitle =
            typeof title === 'function'
              ? title(i, totalWanted)
              : totalWanted > 1
                ? `${title} (${i + 1} of ${totalWanted})`
                : title;
          const resolvedSubtitle =
            typeof subtitle === 'function' ? subtitle(i, totalWanted) : subtitle;
          const outcome = await terminal.ask({
            entry,
            title: resolvedTitle,
            subtitle: resolvedSubtitle,
            rewardHint,
            continueLabel: i + 1 < totalWanted ? 'Next question →' : 'Continue →',
            onSubmitResponse: submitQuestionResponse,
            onFeedbackEvent: (evt) => {
              if (evt === 'spelling_nudge') {
                playHostCommonSfx('question_nudge');
              }
            },
          });
          if (!outcome) break;
          outcomes.push(outcome);
        }
      } finally {
        if (!destroyed && !finished) {
          musicPlayer?.setVolume?.(SOLO_MUSIC_VOLUME);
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
        : Math.max(gameScore, latestHudScore, Number(endSnapshot?.score || 0));
    const rawBonus =
      explicitBonus !== null && explicitBonus !== undefined
        ? explicitBonus
        : Math.max(bonusPoints, Number(endSnapshot?.bonusPoints || 0));
    const resolvedScore = liveMode?.unifiedScoring
      ? resolveEffectiveScore(Math.max(gameScore, latestHudScore, Number(rawScore || 0)))
      : rawScore;
    const finalScore = Math.max(0, Math.round(Number(resolvedScore || 0)));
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

    const beforeSummaryProg = getProgress()?.progression || {};
    const creditsBeforeSummary = Number(beforeSummaryProg.labCredits || 0);
    const shieldsBeforeSummary = Number(beforeSummaryProg.streakShields || 0);
    const lastDailyBeforeSummary = String(beforeSummaryProg.lastDailyBonusDayKey || '');

    if (!liveMode?.disableSrsWrites && totalAnswered > 0 && classId && studentUid) {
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
        const afterProg = nextProgress?.progression || {};
        const summaryCredits = Math.max(0, Number(afterProg.labCredits || 0) - creditsBeforeSummary);
        runCreditsEarned += summaryCredits;
        if (
          afterProg.lastDailyBonusDayKey &&
          afterProg.lastDailyBonusDayKey !== lastDailyBeforeSummary
        ) {
          runDailyGoalCompleted = true;
        }
        if (Number(afterProg.streakShields || 0) > shieldsBeforeSummary) {
          runShieldEarned = true;
        }
        setProgress(nextProgress);
        if (!isSandbox && typeof io.syncGoalContribution === 'function') {
          await io.syncGoalContribution({
            classId,
            studentUid,
            addedReviews: totalAnswered,
            dailyGoalJustHit: runDailyGoalCompleted,
            nowMs,
          }).catch(() => null);
        }
      } catch (err) {
        saveError = err?.message || 'Could not save session summary.';
      }
    }

    const missedItemIds = sessionItems.filter((x) => !x.isCorrect).map((x) => x.item.itemId);
    const isNewPersonalBest = !isLiveMode && finalScore > 0 && finalScore > previousBestScore;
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
        previousBestScore,
        isNewPersonalBest,
        bonusPoints: finalBonus,
        bestStreak: finalBestStreak,
        avgResponseMs,
        endedByTimer: false,
        saveError,
        goalContribSynced: Boolean(!isSandbox && !liveMode?.disableSrsWrites && totalAnswered > 0),
        sessionItems,
        missedItemIds,
        revisionSourceIds: [],
        progressionDelta: {
          creditsEarned: runCreditsEarned,
          repairedCount: runRepairedCount,
          dailyGoalJustCompleted: runDailyGoalCompleted,
          shieldEarned: runShieldEarned,
          newlyMasteredSkillIds: [...runMasteredSkillIds],
        },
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

  musicBtn?.addEventListener('click', () => {
    if (!musicPlayer || !soloTrack) return;
    if (!musicMuted && musicPlayer.isWaitingForGesture()) {
      musicPlayer.unlock();
      syncMusicButton();
      return;
    }
    musicMuted = !musicMuted;
    writeSavedSoloMusicMuted(musicMuted);
    musicPlayer.setMuted(musicMuted);
    if (!musicMuted) {
      musicPlayer.play(soloTrack);
    }
    syncMusicButton();
  });

  function onWindowAudioKeyDown(e) {
    if (isLiveMode || destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key !== 'm' && e.key !== 'M') return;
    const tag = String(e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
      return;
    }
    e.preventDefault();
    toggleSfxMuted();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onWindowAudioKeyDown);
  }

  sfxBtn?.addEventListener('click', toggleSfxMuted);

  fullscreenBtn?.addEventListener('click', toggleFullscreen);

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
  if (musicPlayer && soloTrack) {
    musicPlayer.play(soloTrack);
    syncMusicButton();
  }
  if (stageEl) {
    gameInstance?.resize?.(stageEl.clientWidth, stageEl.clientHeight);
  }

  return {
    destroy,
    finishRun,
    getQueueStatus: () => feeder.getQueueStatus(),
    pauseGame: () => gameInstance?.pause?.(),
    resumeGame: () => gameInstance?.resume?.(),
    updateLiveStatus: (statusText) => syncTopbar({ statusText }),
  };
}
