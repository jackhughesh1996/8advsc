/**
 * Student Live Classroom Games Controller
 *
 * Mounts inside #student-live-games-mount in my-classes.html.
 * Supports:
 *  - Active class lobby auto-detection banner + 6-character code entry + 10 science avatars
 *  - ?liveCode=XXXXXX deep-link prefill via setPendingJoinCode()
 *  - Waiting Lobby with live avatar & Arcade Blitz Student Choice selection
 *  - Gold Quest arena (Question Bank card -> 3 Mystery Chests -> 1-tap Steal/Swap target picker)
 *  - Arcade Blitz arena (9 Science Arcade plugins via createArcadeHost in liveMode)
 *  - Pause overlay (.lg-pause-mask) synced with teacher room status
 *  - Post-match celebration, missed questions review & single-write SRS mastery sync
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { ARCADE_GAMES, getArcadeGame, loadArcadeGamePlugin } from './games/registry.js';
import { createArcadeHost } from './srs-arcade-host.js';
import { wireStimulusFallbacks } from './question-stimulus-renderer.js';
import {
  renderQuestionCardBody,
  wireQuestionCardInputs,
  validateDraftAnswer,
  normalizeFieldResultsMap,
} from './srs-question-terminal.js';
import {
  LIVE_AVATARS,
  SHIELD_COOLDOWN_MS,
  normalizeLiveJoinCode,
  renderLiveAvatarSvg,
  resolveFilteredLivePool,
  createLiveQuestionFeeder,
  rollGoldQuestChests,
  applySoloChestEffect,
  computeLiveRemainingMs,
  formatClockMs,
  playLiveSfx,
} from './live-game-engine.js';
import {
  syncLiveServerClockOffset,
  getLiveNowMs,
  lookupLiveGameByCode,
  findActiveClassLiveGames,
  joinLiveGame,
  updateLivePlayerLobbyPrefs,
  subscribeStudentLiveGame,
  submitLivePlayerProgress,
  submitVaultAction,
  loadApprovedOverlaysForLiveGame,
  syncLiveSessionToSrs,
} from './live-game-service.js';

export function createStudentLiveGameController() {
  let mountEl = null;
  let studentUid = null;
  let studentDisplayName = 'Student';
  let classes = [];
  let summaryCallback = null;
  let destroyed = false;

  let view = 'join'; // 'join' | 'lobby' | 'play' | 'ended'
  let pendingCode = '';
  let selectedAvatarId = 'atom';
  let activeLobbies = [];
  let joinError = '';
  let busy = false;
  let muted = false;

  let game = null;
  let player = null;
  let pool = null;
  let feeder = null;
  let unsub = null;
  let clockTimer = null;

  // Gold Quest turn state
  let goldPhase = 'question'; // 'question' | 'chests' | 'target' | 'result'
  let currentEntry = null;
  let draftChoice = null;
  let draftText = '';
  let draftBlanks = {};
  let feedback = null;
  let rolledChests = [];
  let openedChestIndex = -1;
  let pendingAction = null;
  let resultBanner = '';
  const sessionReviewLog = [];

  // Arcade Blitz host state
  let arcadeHost = null;
  let mountedArcadeKey = '';
  let lastSyncedArcadeScore = 0;
  let lastScoreSyncAt = 0;
  let latestFeedId = '';
  let endedSfxPlayed = false;
  let srsSyncState = { status: 'idle', result: null };
  let renderedViewKey = '';

  function stopClock() {
    if (clockTimer) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
  }

  function destroyArcadeHost() {
    if (arcadeHost) {
      arcadeHost.destroy();
      arcadeHost = null;
    }
    mountedArcadeKey = '';
  }

  function clearRoom() {
    if (typeof unsub === 'function') {
      unsub();
      unsub = null;
    }
    stopClock();
    destroyArcadeHost();
    renderedViewKey = '';
  }

  function notifySummary() {
    if (typeof summaryCallback !== 'function') return;
    summaryCallback({
      hasActiveLobbies: activeLobbies.length > 0 || Boolean(game && game.status !== 'ended'),
      lobbyCount: activeLobbies.length,
    });
  }

  function resetMatchRuntimeState() {
    goldPhase = 'question';
    currentEntry = null;
    draftChoice = null;
    draftText = '';
    draftBlanks = {};
    feedback = null;
    rolledChests = [];
    openedChestIndex = -1;
    pendingAction = null;
    resultBanner = '';
    sessionReviewLog.length = 0;
    lastSyncedArcadeScore = 0;
    lastScoreSyncAt = 0;
    latestFeedId = '';
    endedSfxPlayed = false;
    srsSyncState = { status: 'idle', result: null };
    pool = null;
    feeder = null;
  }

  async function refreshLobbies() {
    if (!classes.length || game) return;
    try {
      const found = await findActiveClassLiveGames(classes);
      if (destroyed) return;
      activeLobbies = found;
      notifySummary();
      if (view === 'join') render();
    } catch {
      // Soft failure when offline
    }
  }

  async function ensurePoolForGame(g) {
    if (!g) return null;
    if (pool && pool.unitId === g.unitId && feeder) return pool;
    const overlays = await loadApprovedOverlaysForLiveGame(g.unitId || 'elements-and-compounds');
    if (destroyed) return null;
    pool = resolveFilteredLivePool({
      unitId: g.unitId || 'elements-and-compounds',
      lessonIds: g.lessonIds || [],
      tiers: g.tiers || [1, 2, 3],
      kinds: g.kinds || [],
      approvedOverlays: overlays,
    });
    feeder = createLiveQuestionFeeder({
      bank: pool.bank,
      items: pool.items,
      studentUid: studentUid || 'student',
      runId: g.gameId || 'live',
    });
    return pool;
  }

  function startClockTicker() {
    stopClock();
    clockTimer = window.setInterval(() => {
      if (destroyed || !mountEl || !game) return;
      const remaining = computeLiveRemainingMs(game, getLiveNowMs());
      mountEl.querySelectorAll('[data-lg-student-clock]').forEach((el) => {
        el.textContent = formatClockMs(remaining);
        el.classList.toggle('is-urgent', game.status === 'live' && remaining <= 15_000);
      });
    }, 250);
  }

  function getMyLeaderboardRank() {
    const board = Array.isArray(game?.leaderboard) ? game.leaderboard : [];
    const hit = board.find((e) => e.uid === studentUid);
    return hit ? hit.rank : null;
  }

  async function handleJoinByCode(rawCode) {
    if (busy || !studentUid) return;
    const clean = normalizeLiveJoinCode(rawCode);
    if (clean.length < 4) {
      joinError = 'Enter a valid 6-character join code.';
      render();
      return;
    }
    busy = true;
    joinError = '';
    render();
    try {
      const foundGame = await lookupLiveGameByCode(clean);
      if (destroyed) return;
      const clsMatch = classes.find((c) => (c.classId || c.id) === foundGame.classId);
      const effectiveName = clsMatch?.displayName || studentDisplayName || 'Student';
      const defaultBlitzGame =
        foundGame.mode === 'arcade-blitz'
          ? foundGame.arcadeGameId === 'student-choice'
            ? 'quick-drill'
            : foundGame.arcadeGameId
          : '';
      const joinedPlayer = await joinLiveGame({
        classId: foundGame.classId,
        gameId: foundGame.gameId,
        studentUid,
        displayName: effectiveName,
        avatarId: selectedAvatarId,
        selectedArcadeGameId: defaultBlitzGame,
      });
      if (destroyed) return;
      resetMatchRuntimeState();
      game = foundGame;
      player = joinedPlayer;
      pendingCode = '';
      await syncLiveServerClockOffset(studentUid).catch(() => {});
      await ensurePoolForGame(foundGame);
      if (destroyed) return;
      subscribeToJoinedRoom(foundGame.classId, foundGame.gameId);
    } catch (err) {
      joinError = err?.message || 'Could not join that live game.';
      render();
    } finally {
      busy = false;
    }
  }

  function subscribeToJoinedRoom(classId, gameId) {
    clearRoom();
    unsub = subscribeStudentLiveGame({
      classId,
      gameId,
      studentUid,
      onState: async ({ game: nextGame, player: nextPlayer }) => {
        if (destroyed) return;
        const prevStatus = game?.status || '';
        game = nextGame;
        player = nextPlayer || player;

        if (!pool) {
          await ensurePoolForGame(nextGame);
          if (destroyed) return;
        }

        if (nextGame.status === 'lobby') {
          view = 'lobby';
          render();
          return;
        }

        if (nextGame.status === 'live' || nextGame.status === 'paused') {
          view = 'play';
          startClockTicker();
          const key = `${nextGame.gameId}:${nextGame.mode}:play`;
          if (nextGame.mode === 'arcade-blitz') {
            if (renderedViewKey !== key) {
              render();
            } else {
              updateArcadeArenaLiveState(prevStatus);
            }
          } else {
            if (renderedViewKey !== key) {
              if (!currentEntry && feeder) drawNextGoldQuestion();
              render();
            } else {
              patchGoldArenaHud();
            }
          }
          return;
        }

        if (nextGame.status === 'ended') {
          stopClock();
          destroyArcadeHost();
          view = 'ended';
          if (!endedSfxPlayed) {
            endedSfxPlayed = true;
            playLiveSfx('podium', muted);
          }
          maybeRunSrsSync();
          render();
        }
      },
      onError: (err) => {
        joinError = err?.message || 'Lost connection to live room.';
        render();
      },
    });
  }

  async function maybeRunSrsSync() {
    if (!game || !player || !game.srsSyncEnabled) return;
    if (player.srsSynced || srsSyncState.status !== 'idle') return;
    const outcomes = player.itemOutcomes || {};
    if (Object.keys(outcomes).length === 0) {
      srsSyncState = { status: 'skipped', result: null };
      return;
    }
    srsSyncState = { status: 'syncing', result: null };
    try {
      const clsMatch = classes.find((c) => (c.classId || c.id) === game.classId);
      const res = await syncLiveSessionToSrs({
        classId: game.classId,
        gameId: game.gameId,
        studentUid,
        displayName: clsMatch?.displayName || player.displayName || studentDisplayName,
        itemOutcomes: outcomes,
        itemsById: pool?.itemsById || new Map(),
        mode: 'game',
        gameTitle: game.title || 'Live Classroom Game',
        bestStreak: Number(player.bestStreak || 0),
        score:
          game.mode === 'arcade-blitz'
            ? Number(player.arcadeScore || 0)
            : Number(player.gold || 0),
        nowMs: getLiveNowMs(),
      });
      if (destroyed) return;
      srsSyncState = {
        status: res?.synced ? 'done' : 'skipped',
        result: res,
      };
      if (view === 'ended') render();
    } catch {
      if (!destroyed) {
        srsSyncState = { status: 'skipped', result: null };
        if (view === 'ended') render();
      }
    }
  }

  function drawNextGoldQuestion() {
    if (!feeder) return;
    currentEntry = feeder.next();
    draftChoice = null;
    draftText = '';
    draftBlanks = {};
    feedback = null;
    goldPhase = 'question';
    rolledChests = [];
    openedChestIndex = -1;
    pendingAction = null;
    resultBanner = '';
  }

  function patchGoldArenaHud() {
    if (!mountEl || !game || !player) return;
    const goldEl = mountEl.querySelector('[data-lg-my-gold]');
    if (goldEl) goldEl.textContent = `${Number(player.gold || 0).toLocaleString()} G`;
    const streakEl = mountEl.querySelector('[data-lg-my-streak]');
    if (streakEl) streakEl.textContent = `${Number(player.streak || 0)}×`;
    const shieldEl = mountEl.querySelector('[data-lg-my-shields]');
    if (shieldEl) shieldEl.textContent = String(Number(player.shieldCount || 0));
    const rankEl = mountEl.querySelector('[data-lg-my-rank]');
    if (rankEl) {
      const rank = getMyLeaderboardRank();
      rankEl.textContent = rank ? `#${rank}` : '—';
    }
    const pauseMask = mountEl.querySelector('.lg-pause-mask');
    if (pauseMask) {
      pauseMask.hidden = game.status !== 'paused';
    }
    const topFeed = Array.isArray(game.feed) && game.feed[0] ? game.feed[0] : null;
    const alertEl = mountEl.querySelector('[data-lg-heist-alert]');
    if (alertEl && topFeed && topFeed.id !== latestFeedId) {
      latestFeedId = topFeed.id;
      alertEl.textContent = topFeed.text;
      alertEl.hidden = false;
    }
  }

  function updateArcadeArenaLiveState(prevStatus) {
    if (!mountEl || !game) return;
    const pauseMask = mountEl.querySelector('.lg-pause-mask');
    if (pauseMask) {
      pauseMask.hidden = game.status !== 'paused';
    }
    if (prevStatus !== game.status && arcadeHost) {
      if (game.status === 'paused') arcadeHost.pauseGame?.();
      else if (game.status === 'live') arcadeHost.resumeGame?.();
    }
    const rankEl = mountEl.querySelector('[data-lg-my-rank]');
    if (rankEl) {
      const rank = getMyLeaderboardRank();
      rankEl.textContent = rank ? `#${rank}` : '—';
    }
  }

  async function handleGoldQuestionSubmit() {
    if (!currentEntry || !feeder || busy || game?.status !== 'live') return;
    const check = validateDraftAnswer({
      turn: currentEntry.turn,
      draftChoice,
      draftText,
      draftBlanks,
    });
    if (!check.ok) {
      resultBanner = check.error;
      renderGoldBody();
      return;
    }
    resultBanner = '';
    busy = true;
    const evalRes = feeder.evaluate({
      turn: currentEntry.turn,
      response: check.response,
    });
    const isCorrect = Boolean(evalRes.isCorrect);
    const fieldResultsMap = normalizeFieldResultsMap(evalRes.fieldResults);

    sessionReviewLog.push({
      item: currentEntry.item,
      turn: currentEntry.turn,
      isCorrect,
      studentAnswerDisplay: evalRes.studentAnswerDisplay || '',
      expectedDisplay: evalRes.expectedDisplay || '',
      explanation: evalRes.explanation || '',
    });

    try {
      const updated = await submitLivePlayerProgress({
        classId: game.classId,
        gameId: game.gameId,
        studentUid,
        answeredDelta: 1,
        correctDelta: isCorrect ? 1 : 0,
        isCorrect,
        itemId: currentEntry.item.itemId,
      });
      if (updated) player = updated;
    } catch {
      // Keep UI responsive
    } finally {
      busy = false;
    }

    if (destroyed) return;
    if (isCorrect) {
      playLiveSfx('chest', muted);
      rolledChests = rollGoldQuestChests();
      openedChestIndex = -1;
      goldPhase = 'chests';
    } else {
      playLiveSfx('wrong', muted);
      feedback = {
        isCorrect: false,
        nextReviewLabel: 'Keep going',
        expectedDisplay: evalRes.expectedDisplay || '',
        explanation: evalRes.explanation || '',
        fieldResults: fieldResultsMap,
        misconception: evalRes.misconception || null,
      };
    }
    patchGoldArenaHud();
    renderGoldBody();
  }

  async function handleChestPick(idx) {
    if (goldPhase !== 'chests' || openedChestIndex >= 0 || busy) return;
    const chest = rolledChests[idx];
    if (!chest) return;
    openedChestIndex = idx;

    const effect = applySoloChestEffect({
      chest,
      currentGold: Number(player?.gold || 0),
      currentShields: Number(player?.shieldCount || 0),
    });

    if (effect.requiresTarget) {
      const targets = (Array.isArray(game?.leaderboard) ? game.leaderboard : []).filter(
        (t) => t.uid && t.uid !== studentUid
      );
      if (targets.length === 0) {
        // Solo test or no classmates to steal from: award flat 40 Gold fallback
        busy = true;
        try {
          const updated = await submitLivePlayerProgress({
            classId: game.classId,
            gameId: game.gameId,
            studentUid,
            deltaGold: 40,
          });
          if (updated) player = updated;
        } finally {
          busy = false;
        }
        resultBanner = 'No classmates available to target — Vault Bonus +40 Gold!';
        goldPhase = 'result';
        patchGoldArenaHud();
        renderGoldBody();
        return;
      }
      pendingAction = { actionType: effect.actionType, pct: effect.pct };
      resultBanner = effect.summary;
      goldPhase = 'target';
      renderGoldBody();
      return;
    }

    busy = true;
    try {
      const updated = await submitLivePlayerProgress({
        classId: game.classId,
        gameId: game.gameId,
        studentUid,
        deltaGold: effect.deltaGold,
        nextShieldCount: effect.nextShields,
      });
      if (updated) player = updated;
    } finally {
      busy = false;
    }
    if (chest.kind === 'shield') playLiveSfx('shield', muted);
    else if (effect.deltaGold > 0) playLiveSfx('correct', muted);
    resultBanner = effect.summary;
    goldPhase = 'result';
    patchGoldArenaHud();
    renderGoldBody();
  }

  async function handlePickTarget(targetUid) {
    if (goldPhase !== 'target' || !pendingAction || busy) return;
    const target = (game?.leaderboard || []).find((t) => t.uid === targetUid);
    if (!target) return;
    busy = true;
    try {
      await submitVaultAction({
        classId: game.classId,
        gameId: game.gameId,
        actorUid: studentUid,
        actorName: player?.displayName || studentDisplayName,
        targetUid: target.uid,
        targetName: target.displayName,
        actionType: pendingAction.actionType,
        pct: pendingAction.pct,
      });
      playLiveSfx('steal', muted);
      resultBanner =
        pendingAction.actionType === 'swap'
          ? `Sent Vault Swap request targeting ${target.displayName}!`
          : `Sent Steal ${pendingAction.pct}% raid against ${target.displayName}!`;
    } catch (err) {
      resultBanner = err?.message || 'Could not send vault action.';
    } finally {
      busy = false;
    }
    pendingAction = null;
    goldPhase = 'result';
    renderGoldBody();
  }

  function renderGoldBody() {
    const bodyEl = mountEl?.querySelector('[data-lg-gold-body]');
    if (!bodyEl) return;

    if (goldPhase === 'question' && currentEntry) {
      bodyEl.innerHTML = `
        <div class="lg-question-card-wrap">
          ${resultBanner ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom:10px;">${escapeHtml(resultBanner)}</p>` : ''}
          ${renderQuestionCardBody({
            turn: currentEntry.turn,
            draftChoice,
            draftText,
            draftBlanks,
            feedback,
            saving: busy,
            continueLabel: 'Next Question →',
            checkLabel: 'Submit Answer',
          })}
        </div>
      `;
      wireStimulusFallbacks(bodyEl);
      wireQuestionCardInputs({
        containerEl: bodyEl,
        isLocked: () => Boolean(feedback) || busy || game?.status === 'paused',
        onSelectMcq: (choice) => {
          draftChoice = choice;
        },
        onInputStructured: (val) => {
          draftText = val;
        },
        onInputBlank: (key, val) => {
          draftBlanks = { ...draftBlanks, [key]: val };
        },
        onCheck: handleGoldQuestionSubmit,
        onNext: () => {
          drawNextGoldQuestion();
          renderGoldBody();
        },
      });
      return;
    }

    if (goldPhase === 'chests') {
      bodyEl.innerHTML = `
        <div class="lg-chest-stage">
          <div class="lg-kicker-gold">Correct! Pick 1 of 3 Mystery Chests</div>
          <h3 class="lg-stage-h-dark">Open Your Lab Vault</h3>
          <div class="lg-chests-grid">
            ${rolledChests
              .map(
                (ch, idx) => `
              <button type="button" class="lg-chest-btn" data-lg-chest="${idx}">
                <span class="lg-chest-num ft-tabular">Vault 0${idx + 1}</span>
                <strong>Mystery Chest</strong>
                <span>Tap to unlock</span>
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      `;
      bodyEl.querySelectorAll('[data-lg-chest]').forEach((btn) => {
        btn.addEventListener('click', () => handleChestPick(Number(btn.dataset.lgChest)));
      });
      return;
    }

    if (goldPhase === 'target' && pendingAction) {
      const nowMs = getLiveNowMs();
      const targets = (Array.isArray(game?.leaderboard) ? game.leaderboard : [])
        .filter((t) => t.uid && t.uid !== studentUid)
        .sort((a, b) => b.gold - a.gold);
      bodyEl.innerHTML = `
        <div class="lg-target-stage">
          <div class="lg-kicker-gold">${pendingAction.actionType === 'swap' ? 'Vault Swap Unlocked!' : `Steal ${pendingAction.pct}% Unlocked!`}</div>
          <h3 class="lg-stage-h-dark">${escapeHtml(resultBanner)}</h3>
          <div class="lg-target-grid">
            ${targets
              .map((t) => {
                const shielded = t.shieldCount > 0 || t.shieldedUntilMs > nowMs;
                const cooldown = t.lastStolenFromMs > 0 && nowMs - t.lastStolenFromMs < SHIELD_COOLDOWN_MS;
                return `
                  <button type="button" class="lg-target-btn" data-lg-target-uid="${escapeHtml(t.uid)}">
                    ${renderLiveAvatarSvg(t.avatarId, { size: 36 })}
                    <span class="lg-target-info">
                      <strong>${escapeHtml(t.displayName)}</strong>
                      <span class="ft-tabular">${t.gold.toLocaleString()} Gold</span>
                    </span>
                    ${
                      shielded
                        ? '<span class="lg-chip-shield">Shielded</span>'
                        : cooldown
                          ? '<span class="lg-chip-dark">Cooldown</span>'
                          : '<span class="lg-chip-gold">Target</span>'
                    }
                  </button>
                `;
              })
              .join('')}
          </div>
          <button type="button" class="lg-btn-dark" style="margin-top:14px;" data-lg-skip-target>Skip &rarr; Next Question</button>
        </div>
      `;
      bodyEl.querySelectorAll('[data-lg-target-uid]').forEach((btn) => {
        btn.addEventListener('click', () => handlePickTarget(btn.dataset.lgTargetUid));
      });
      bodyEl.querySelector('[data-lg-skip-target]')?.addEventListener('click', () => {
        pendingAction = null;
        drawNextGoldQuestion();
        renderGoldBody();
      });
      return;
    }

    // goldPhase === 'result'
    bodyEl.innerHTML = `
      <div class="lg-result-stage">
        <div class="lg-chests-reveal-row">
          ${rolledChests
            .map(
              (ch, idx) => `
            <div class="lg-chest-revealed ${idx === openedChestIndex ? 'is-chosen' : ''} is-${escapeHtml(ch.tone || 'gold')}">
              <span class="lg-chest-tag">${idx === openedChestIndex ? 'Picked' : 'Missed'}</span>
              <strong>${escapeHtml(ch.label)}</strong>
              <span>${escapeHtml(ch.sub || '')}</span>
            </div>
          `
            )
            .join('')}
        </div>
        <div class="lg-result-banner">${escapeHtml(resultBanner)}</div>
        <button type="button" class="lg-btn-gold" data-lg-next-question>Next Question &rarr;</button>
      </div>
    `;
    bodyEl.querySelector('[data-lg-next-question]')?.addEventListener('click', () => {
      drawNextGoldQuestion();
      renderGoldBody();
    });
  }

  async function mountArcadeBlitzHost() {
    const arcadeMount = mountEl?.querySelector('#lg-arcade-host-mount');
    if (!arcadeMount || !game || !feeder) return;
    const chosenId =
      game.arcadeGameId === 'student-choice'
        ? player?.selectedArcadeGameId || 'quick-drill'
        : game.arcadeGameId || 'quick-drill';
    const hostKey = `${game.gameId}:${chosenId}`;
    if (mountedArcadeKey === hostKey && arcadeHost) return;
    destroyArcadeHost();
    mountedArcadeKey = hostKey;

    const plugin = await loadArcadeGamePlugin(chosenId);
    if (destroyed || !plugin || !mountEl?.contains(arcadeMount)) return;

    arcadeHost = createArcadeHost({
      mountEl: arcadeMount,
      gamePlugin: plugin,
      bank: pool.bank,
      studentUid,
      cls: { id: game.classId, displayName: player?.displayName || studentDisplayName },
      getProgress: () => null,
      setProgress: () => {},
      getNowMs: getLiveNowMs,
      io: {},
      showPeriodicTable: true,
      liveMode: {
        customFeeder: feeder,
        disableSrsWrites: true,
        exitLabel: 'Leave Match',
        statusTextGetter: () => `Live Code ${game?.code || ''} · Leaderboard Active`,
        onQuestionResult: async ({ item, turn, isCorrect }) => {
          sessionReviewLog.push({
            item,
            turn,
            isCorrect,
            studentAnswerDisplay: '',
            expectedDisplay: '',
            explanation: item?.explanation || '',
          });
          try {
            const updated = await submitLivePlayerProgress({
              classId: game.classId,
              gameId: game.gameId,
              studentUid,
              answeredDelta: 1,
              correctDelta: isCorrect ? 1 : 0,
              isCorrect,
              itemId: item.itemId,
            });
            if (updated) player = updated;
          } catch {
            // Keep arcade canvas uninterrupted
          }
        },
        onScoreChange: async ({ score }) => {
          const clean = Math.max(0, Math.round(Number(score || 0)));
          const now = Date.now();
          if (clean <= lastSyncedArcadeScore || now - lastScoreSyncAt < 1100) return;
          lastSyncedArcadeScore = clean;
          lastScoreSyncAt = now;
          try {
            const updated = await submitLivePlayerProgress({
              classId: game.classId,
              gameId: game.gameId,
              studentUid,
              nextArcadeScore: clean,
            });
            if (updated) player = updated;
          } catch {
            // Will sync on next tick
          }
        },
      },
      onComplete: () => {
        clearRoom();
        game = null;
        player = null;
        view = 'join';
        refreshLobbies();
        render();
      },
    });
    if (game.status === 'paused') {
      arcadeHost?.pauseGame?.();
    }
  }

  function renderJoinView() {
    renderedViewKey = 'join';
    mountEl.innerHTML = `
      <div class="lg-student-join-shell">
        <header class="sn-page-head">
          <div class="sn-page-head-copy">
            <div class="kicker">Live Classroom Games</div>
            <h1 class="sn-page-title">Join a Live Match</h1>
            <p class="sn-page-sub">Enter the 6-character code projected by your teacher to play Gold Quest or Arcade Blitz.</p>
          </div>
        </header>

        ${
          activeLobbies.length > 0
            ? `<section class="lg-active-lobbies-banner" aria-label="Active class live games">
                <div class="lg-kicker-gold">Live Now In Your Class</div>
                ${activeLobbies
                  .map(
                    (g) => `
                  <div class="lg-lobby-banner-row">
                    <div>
                      <strong>${escapeHtml(g.title || 'Live Match')}</strong>
                      <div class="list-row-meta">
                        ${escapeHtml(g.className || '')} &middot; Code <span class="mono">${escapeHtml(g.code)}</span>
                        &middot; ${g.mode === 'arcade-blitz' ? 'Arcade Blitz' : 'Gold Quest'}
                      </div>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" data-lg-quick-join="${escapeHtml(g.code)}" ${busy ? 'disabled' : ''}>Join Now &rarr;</button>
                  </div>
                `
                  )
                  .join('')}
              </section>`
            : ''
        }

        ${joinError ? `<div class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom:14px;">${escapeHtml(joinError)}</div>` : ''}

        <form class="lg-join-card" id="lg-join-form">
          <div class="lg-join-code-row">
            <label class="field-label" for="lg-join-code-input">Join Code</label>
            <input
              id="lg-join-code-input"
              type="text"
              class="lg-code-input"
              maxlength="12"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              placeholder="ABCDEF"
              value="${escapeHtml(pendingCode)}"
              data-lg-code-input
            />
          </div>

          <div class="lg-avatar-picker-block">
            <span class="field-label">Choose Your Lab Avatar</span>
            <div class="lg-avatar-grid" role="radiogroup" aria-label="Lab avatar">
              ${LIVE_AVATARS.map(
                (av) => `
                <button
                  type="button"
                  class="lg-avatar-choice ${selectedAvatarId === av.id ? 'is-selected' : ''}"
                  data-lg-pick-avatar="${escapeHtml(av.id)}"
                  aria-pressed="${selectedAvatarId === av.id}"
                  title="${escapeHtml(av.label)}"
                >
                  ${renderLiveAvatarSvg(av.id, { size: 36 })}
                  <span>${escapeHtml(av.label)}</span>
                </button>
              `
              ).join('')}
            </div>
          </div>

          <button type="submit" class="btn btn-primary" data-lg-join-submit ${busy ? 'disabled' : ''}>
            ${busy ? 'Joining…' : 'Join Match →'}
          </button>
        </form>
      </div>
    `;

    const codeInput = mountEl.querySelector('[data-lg-code-input]');
    codeInput?.addEventListener('input', (e) => {
      const clean = normalizeLiveJoinCode(e.target.value);
      e.target.value = clean;
      pendingCode = clean;
    });
    mountEl.querySelectorAll('[data-lg-pick-avatar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedAvatarId = btn.dataset.lgPickAvatar || 'atom';
        renderJoinView();
      });
    });
    mountEl.querySelectorAll('[data-lg-quick-join]').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleJoinByCode(btn.dataset.lgQuickJoin);
      });
    });
    mountEl.querySelector('#lg-join-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      handleJoinByCode(codeInput?.value || pendingCode);
    });
  }

  function renderLobbyView() {
    renderedViewKey = `${game.gameId}:lobby`;
    const isChoice = game.mode === 'arcade-blitz' && game.arcadeGameId === 'student-choice';
    const currentBlitzGame = player?.selectedArcadeGameId || 'quick-drill';

    mountEl.innerHTML = `
      <div class="lg-arena-shell" data-lg-student-lobby>
        <header class="lg-projector-topbar">
          <div>
            <div class="lg-kicker-gold">Waiting For Teacher To Start &middot; Code ${escapeHtml(game.code)}</div>
            <h2 class="lg-projector-title">${escapeHtml(game.title)}</h2>
          </div>
          <button type="button" class="lg-btn-dark" data-lg-leave-room>Leave Lobby</button>
        </header>

        <div class="lg-student-lobby-card">
          <div class="lg-my-badge">
            ${renderLiveAvatarSvg(player?.avatarId || selectedAvatarId, { size: 54 })}
            <div>
              <strong>${escapeHtml(player?.displayName || studentDisplayName)}</strong>
              <span>You're in! Watch the projector screen.</span>
            </div>
          </div>

          <div class="lg-avatar-grid is-dark" role="radiogroup" aria-label="Change avatar">
            ${LIVE_AVATARS.map(
              (av) => `
              <button
                type="button"
                class="lg-avatar-choice is-dark ${(player?.avatarId || selectedAvatarId) === av.id ? 'is-selected' : ''}"
                data-lg-lobby-avatar="${escapeHtml(av.id)}"
              >
                ${renderLiveAvatarSvg(av.id, { size: 30 })}
                <span>${escapeHtml(av.label)}</span>
              </button>
            `
            ).join('')}
          </div>

          ${
            isChoice
              ? `
                <div class="lg-student-arcade-choice">
                  <h3 class="lg-card-h-dark">Pick Your Science Arcade Game</h3>
                  <div class="lg-choice-grid">
                    ${ARCADE_GAMES.map(
                      (ag) => `
                      <button
                        type="button"
                        class="lg-choice-card ${currentBlitzGame === ag.id ? 'is-selected' : ''}"
                        data-lg-choose-arcade="${escapeHtml(ag.id)}"
                        aria-pressed="${currentBlitzGame === ag.id}"
                      >
                        <strong>${escapeHtml(ag.title)}</strong>
                        <span>${escapeHtml(ag.genre)}</span>
                      </button>
                    `
                    ).join('')}
                  </div>
                </div>
              `
              : ''
          }
        </div>
      </div>
    `;

    mountEl.querySelector('[data-lg-leave-room]')?.addEventListener('click', () => {
      clearRoom();
      game = null;
      player = null;
      view = 'join';
      refreshLobbies();
      render();
    });

    mountEl.querySelectorAll('[data-lg-lobby-avatar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextAv = btn.dataset.lgLobbyAvatar || 'atom';
        selectedAvatarId = nextAv;
        updateLivePlayerLobbyPrefs({
          classId: game.classId,
          gameId: game.gameId,
          studentUid,
          avatarId: nextAv,
        }).catch(() => {});
      });
    });

    mountEl.querySelectorAll('[data-lg-choose-arcade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosen = btn.dataset.lgChooseArcade || 'quick-drill';
        updateLivePlayerLobbyPrefs({
          classId: game.classId,
          gameId: game.gameId,
          studentUid,
          selectedArcadeGameId: chosen,
        }).catch(() => {});
      });
    });
  }

  function renderPlayView() {
    if (player?.kicked) {
      renderedViewKey = `${game.gameId}:kicked`;
      destroyArcadeHost();
      mountEl.innerHTML = `
        <div class="lg-arena-shell">
          <div class="lg-student-lobby-card">
            <h2 class="lg-projector-title">Removed From Match</h2>
            <p class="lg-muted-dark">The teacher removed you from this live room.</p>
            <button type="button" class="lg-btn-gold" data-lg-leave-room>Back to Join</button>
          </div>
        </div>
      `;
      mountEl.querySelector('[data-lg-leave-room]')?.addEventListener('click', () => {
        clearRoom();
        game = null;
        player = null;
        view = 'join';
        render();
      });
      return;
    }

    renderedViewKey = `${game.gameId}:${game.mode}:play`;
    const isPaused = game.status === 'paused';
    const rank = getMyLeaderboardRank();
    const remaining = computeLiveRemainingMs(game, getLiveNowMs());

    if (game.mode === 'arcade-blitz') {
      mountEl.innerHTML = `
        <div class="lg-arena-shell lg-arcade-arena" data-lg-student-play="arcade-blitz">
          <div class="lg-student-hud">
            <div class="lg-hud-left">
              ${renderLiveAvatarSvg(player?.avatarId || selectedAvatarId, { size: 30 })}
              <strong>${escapeHtml(player?.displayName || studentDisplayName)}</strong>
              <span class="lg-hud-pill ft-tabular">Rank <span data-lg-my-rank>${rank ? `#${rank}` : '—'}</span></span>
            </div>
            <div class="lg-hud-right">
              <div class="lg-clock-pill ft-tabular" data-lg-student-clock>${formatClockMs(remaining)}</div>
            </div>
          </div>
          <div id="lg-arcade-host-mount"></div>
          <div class="lg-pause-mask" ${isPaused ? '' : 'hidden'}>
            <div class="lg-pause-box">
              <h2>Match Paused</h2>
              <p>Hold tight — your teacher paused the game.</p>
            </div>
          </div>
        </div>
      `;
      mountArcadeBlitzHost();
      return;
    }

    // Gold Quest Play View
    const topFeed = Array.isArray(game.feed) && game.feed[0] ? game.feed[0] : null;
    mountEl.innerHTML = `
      <div class="lg-arena-shell" data-lg-student-play="gold-quest">
        <div class="lg-student-hud">
          <div class="lg-hud-left">
            ${renderLiveAvatarSvg(player?.avatarId || selectedAvatarId, { size: 32 })}
            <span class="lg-hud-pill ft-tabular">Rank <strong data-lg-my-rank>${rank ? `#${rank}` : '—'}</strong></span>
            <span class="lg-hud-pill is-gold ft-tabular"><strong data-lg-my-gold>${Number(player?.gold || 0).toLocaleString()} G</strong></span>
            <span class="lg-hud-pill ft-tabular">Streak <strong data-lg-my-streak>${Number(player?.streak || 0)}×</strong></span>
            <span class="lg-hud-pill is-shield ft-tabular">Shields <strong data-lg-my-shields>${Number(player?.shieldCount || 0)}</strong></span>
          </div>
          <div class="lg-hud-right">
            <button type="button" class="lg-btn-dark" data-lg-toggle-mute>${muted ? 'Muted' : 'SFX'}</button>
            <div class="lg-clock-pill ft-tabular" data-lg-student-clock>${formatClockMs(remaining)}</div>
            <button type="button" class="lg-btn-dark" data-lg-leave-room>Leave</button>
          </div>
        </div>

        <div class="lg-heist-alert" data-lg-heist-alert ${topFeed ? '' : 'hidden'}>${topFeed ? escapeHtml(topFeed.text) : ''}</div>

        <div class="lg-gold-body" data-lg-gold-body></div>

        <div class="lg-pause-mask" ${isPaused ? '' : 'hidden'}>
          <div class="lg-pause-box">
            <h2>Match Paused</h2>
            <p>Hold tight — your teacher paused the game.</p>
          </div>
        </div>
      </div>
    `;

    mountEl.querySelector('[data-lg-toggle-mute]')?.addEventListener('click', () => {
      muted = !muted;
      const btn = mountEl.querySelector('[data-lg-toggle-mute]');
      if (btn) btn.textContent = muted ? 'Muted' : 'SFX';
    });
    mountEl.querySelector('[data-lg-leave-room]')?.addEventListener('click', () => {
      clearRoom();
      game = null;
      player = null;
      view = 'join';
      refreshLobbies();
      render();
    });

    if (!currentEntry && feeder) drawNextGoldQuestion();
    renderGoldBody();
  }

  function renderEndedView() {
    renderedViewKey = `${game.gameId}:ended`;
    const isBlitz = game.mode === 'arcade-blitz';
    const board = Array.isArray(game.leaderboard) ? game.leaderboard : [];
    const podium = board.slice(0, 3);
    const myRank = getMyLeaderboardRank();
    const myScore = isBlitz ? Number(player?.arcadeScore || 0) : Number(player?.gold || 0);
    const ans = Number(player?.answeredCount || 0);
    const cor = Number(player?.correctCount || 0);
    const acc = ans > 0 ? Math.round((cor / ans) * 100) : null;
    const missed = sessionReviewLog.filter((r) => !r.isCorrect);

    const srsLabel = !game.srsSyncEnabled
      ? 'SRS mastery sync was turned off by your teacher for this match.'
      : srsSyncState.status === 'syncing'
        ? 'Syncing answered questions into your Spaced Practice schedule…'
        : srsSyncState.status === 'done' || player?.srsSynced
          ? `Synced ${srsSyncState.result?.itemsUpdated || Object.keys(player?.itemOutcomes || {}).length} question cards into your Spaced Practice schedule!`
          : 'No answered questions recorded to sync.';

    mountEl.innerHTML = `
      <div class="lg-report-shell" data-lg-student-ended>
        <header class="lg-projector-topbar">
          <div>
            <div class="lg-kicker-gold">Match Complete &middot; Code ${escapeHtml(game.code)}</div>
            <h2 class="lg-projector-title">${escapeHtml(game.title)}</h2>
          </div>
          <button type="button" class="lg-btn-gold" data-lg-play-again>Play Another Match &rarr;</button>
        </header>

        <div class="lg-kpi-strip" style="margin-top:16px;">
          <div class="lg-kpi-card">
            <span class="lg-kpi-label">Your Rank</span>
            <strong class="ft-tabular">${myRank ? `#${myRank}` : '—'}</strong>
            <span class="lg-kpi-sub">${board.length} players</span>
          </div>
          <div class="lg-kpi-card">
            <span class="lg-kpi-label">${isBlitz ? 'Arcade Score' : 'Vault Gold'}</span>
            <strong class="ft-tabular">${myScore.toLocaleString()} ${isBlitz ? 'pts' : 'G'}</strong>
            <span class="lg-kpi-sub">Best streak: ${Number(player?.bestStreak || 0)}×</span>
          </div>
          <div class="lg-kpi-card">
            <span class="lg-kpi-label">Accuracy</span>
            <strong class="ft-tabular">${acc !== null ? `${acc}%` : '—'}</strong>
            <span class="lg-kpi-sub">${cor}/${ans} correct</span>
          </div>
          <div class="lg-kpi-card">
            <span class="lg-kpi-label">Spaced Practice SRS</span>
            <strong>${game.srsSyncEnabled ? (srsSyncState.status === 'done' || player?.srsSynced ? 'Synced' : 'Ready') : 'Off'}</strong>
            <span class="lg-kpi-sub">${escapeHtml(srsLabel)}</span>
          </div>
        </div>

        ${
          podium.length > 0
            ? `<section class="lg-podium-stage" style="margin-top:16px;">
                ${podium
                  .map(
                    (p) => `
                  <div class="lg-podium-col ${p.rank === 1 ? 'is-first' : p.rank === 2 ? 'is-second' : 'is-third'}">
                    ${renderLiveAvatarSvg(p.avatarId, { size: 46 })}
                    <strong class="lg-podium-name">${escapeHtml(p.displayName)}</strong>
                    <span class="lg-podium-score ft-tabular">${(isBlitz ? p.arcadeScore : p.gold).toLocaleString()} ${isBlitz ? 'pts' : 'G'}</span>
                    <div class="lg-podium-pedestal ft-tabular">#${p.rank}</div>
                  </div>
                `
                  )
                  .join('')}
              </section>`
            : ''
        }

        ${
          missed.length > 0
            ? `<section class="lg-report-section" style="margin-top:18px;">
                <h3 class="lg-card-h">Review Missed Questions (${missed.length})</h3>
                <div class="lg-hardest-grid">
                  ${missed
                    .map(
                      (m) => `
                    <article class="lg-hardest-card">
                      <p class="lg-hardest-prompt">${escapeHtml(m.turn?.renderedPrompt || m.item?.prompt || '')}</p>
                      ${m.expectedDisplay ? `<p class="lg-hardest-exp"><strong>Answer:</strong> ${escapeHtml(m.expectedDisplay)}</p>` : ''}
                      ${m.explanation ? `<p class="lg-hardest-exp">${escapeHtml(m.explanation)}</p>` : ''}
                    </article>
                  `
                    )
                    .join('')}
                </div>
              </section>`
            : ''
        }
      </div>
    `;

    mountEl.querySelector('[data-lg-play-again]')?.addEventListener('click', () => {
      clearRoom();
      resetMatchRuntimeState();
      game = null;
      player = null;
      view = 'join';
      refreshLobbies();
      render();
    });
  }

  function render() {
    if (!mountEl || destroyed) return;
    if (view === 'lobby' && game) {
      renderLobbyView();
      return;
    }
    if (view === 'play' && game) {
      renderPlayView();
      return;
    }
    if (view === 'ended' && game) {
      renderEndedView();
      return;
    }
    renderJoinView();
  }

  return {
    mount({
      mountEl: el,
      uid,
      displayName = 'Student',
      classes: nextClasses = [],
      onSummaryChange = null,
    } = {}) {
      destroyed = false;
      mountEl = el;
      studentUid = uid;
      studentDisplayName = displayName || 'Student';
      classes = Array.isArray(nextClasses) ? nextClasses : [];
      summaryCallback = onSummaryChange;
      refreshLobbies();
      render();
    },
    setPendingJoinCode(rawCode) {
      const clean = normalizeLiveJoinCode(rawCode);
      if (!clean) return;
      pendingCode = clean;
      if (view === 'join' && mountEl) {
        const input = mountEl.querySelector('[data-lg-code-input]');
        if (input) input.value = clean;
        else render();
      }
    },
    refreshLobbies,
    destroy() {
      destroyed = true;
      clearRoom();
      resetMatchRuntimeState();
      game = null;
      player = null;
      view = 'join';
      if (mountEl) mountEl.innerHTML = '';
      mountEl = null;
    },
  };
}
