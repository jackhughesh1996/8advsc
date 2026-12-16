/**
 * Student Live Classroom Games Controller
 *
 * Dual-surface controller:
 *  - Portal mode (standalone = false, inside my-classes.html):
 *    Shows active class lobbies ("Join in New Tab ↗") and code entry launching live-game.html.
 *  - Standalone mode (standalone = true, inside live-game.html):
 *    Daylight Science Arcade join screen (?code= prefill), waiting lobby with 14 SVG avatars
 *    & Arcade Blitz game selector, Gold Quest 2x2 tile / stimulus arena + animated 3-chest
 *    openings + target heist modal, Arcade Blitz embedded host, and Victory Podium + SRS sync.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { ARCADE_GAMES, loadArcadeGamePlugin } from './games/registry.js';
import { createArcadeHost } from './srs-arcade-host.js';
import { renderInteractiveStimulus, wireStimulusFallbacks } from './question-stimulus-renderer.js';
import {
  wireQuestionCardInputs,
  validateDraftAnswer,
  normalizeFieldResultsMap,
} from './srs-question-terminal.js';
import {
  LIVE_AVATARS,
  RARE_LIVE_AVATARS,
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
  CHEST_STYLES,
  TILE_PALETTES,
  renderDaylightCoinSvg,
  renderBrandAtomSvg,
  renderCrownSvg,
  renderHeistIconSvg,
  renderTileShapeSvg,
  renderFeedbackIconSvg,
  renderMysteryChestSvg,
  buildLiveGameStandaloneUrl,
} from './live-game-art.js';
import { loadStudentPracticeProgress } from './spaced-practice-service.js';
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

const RARE_AVATAR_ID_SET = new Set(RARE_LIVE_AVATARS.map((a) => a.id));

export function createStudentLiveGameController() {
  let mountEl = null;
  let studentUid = null;
  let studentDisplayName = 'Student';
  let classes = [];
  let summaryCallback = null;
  let standalone = false;
  let confetti = null;
  let destroyed = false;

  let view = 'join'; // 'join' | 'lobby' | 'play' | 'ended'
  let pendingCode = '';
  let portalJoinedUrl = '';
  let selectedAvatarId = 'atom';
  let unlockedRareAvatarIds = new Set();
  let progressionLoadedKey = '';
  let progressionLoadPromise = null;
  let userManuallyPickedAvatar = false;
  let activeLobbies = [];
  let joinError = '';
  let joinStatusTone = 'error';
  let busy = false;
  let muted = false;

  function isRareAvatarId(avatarId) {
    return RARE_AVATAR_ID_SET.has(String(avatarId || ''));
  }

  function getSelectableAvatars() {
    const unlockedRares = RARE_LIVE_AVATARS.filter((a) => unlockedRareAvatarIds.has(a.id));
    return [...unlockedRares, ...LIVE_AVATARS];
  }

  function loadStudentProgressionPrefs(targetClassId = null) {
    const cleanClassId =
      targetClassId || classes?.[0]?.classId || classes?.[0]?.id || '';
    if (!studentUid || !cleanClassId) return Promise.resolve();
    const key = `${studentUid}:${cleanClassId}`;
    if (progressionLoadedKey === key) return Promise.resolve();
    if (progressionLoadPromise && progressionLoadPromise.key === key) {
      return progressionLoadPromise.promise;
    }

    const promise = loadStudentPracticeProgress(cleanClassId, studentUid)
      .then((doc) => {
        if (destroyed) return;
        progressionLoadedKey = key;
        const prog = doc?.progression || null;
        if (!prog || typeof prog !== 'object') return;
        const unlocked = Array.isArray(prog.unlockedIds) ? prog.unlockedIds : [];
        const nextSet = new Set();
        for (const entry of unlocked) {
          const str = String(entry || '');
          if (str.startsWith('avatar:')) {
            const avId = str.slice('avatar:'.length);
            if (RARE_AVATAR_ID_SET.has(avId)) nextSet.add(avId);
          }
        }
        const equippedId = String(prog.equippedAvatarId || '').trim();
        if (RARE_AVATAR_ID_SET.has(equippedId)) {
          nextSet.add(equippedId);
        }
        unlockedRareAvatarIds = nextSet;
        if (!userManuallyPickedAvatar && equippedId) {
          const isValid =
            LIVE_AVATARS.some((a) => a.id === equippedId) || nextSet.has(equippedId);
          if (isValid) {
            selectedAvatarId = equippedId;
          }
        }
        if (standalone && (view === 'join' || view === 'lobby')) {
          const inputVal = mountEl?.querySelector('[data-lg-code-input]')?.value;
          if (view === 'join' && typeof inputVal === 'string' && inputVal.length > 0) {
            pendingCode = normalizeLiveJoinCode(inputVal);
          }
          render();
        }
      })
      .catch(() => {
        // Non-fatal: student can still play with starter avatars
      })
      .finally(() => {
        if (progressionLoadPromise?.key === key) {
          progressionLoadPromise = null;
        }
      });

    progressionLoadPromise = { key, promise };
    return promise;
  }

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
  let chestsRevealedAll = false;
  let chestAnimating = false;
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
  let mcqKeyHandler = null;
  let visibilityHandler = null;
  let pendingAvatarId = '';
  let pendingAvatarAt = 0;
  let renderedLobbyAvatarId = '';
  let pendingArcadeId = '';
  let pendingArcadeAt = 0;
  let renderedLobbyArcadeId = '';
  let wrongCooldownTimer = null;
  let wrongCooldownEndsAt = 0;

  function resolveGoldWrongDelayMs() {
    if (typeof window === 'undefined') return 2500;
    try {
      const raw = new URLSearchParams(window.location.search).get('lgWrongDelayMs');
      if (raw !== null && raw !== '') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          return Math.max(0, Math.min(5000, parsed));
        }
      }
    } catch {
      // Ignore malformed query strings
    }
    return 2500;
  }

  function clearWrongCooldown() {
    if (wrongCooldownTimer) {
      window.clearInterval(wrongCooldownTimer);
      wrongCooldownTimer = null;
    }
    wrongCooldownEndsAt = 0;
  }

  function syncWrongCooldownButton() {
    if (!mountEl) return;
    const btn = mountEl.querySelector('[data-lg-next-question]');
    if (!btn) return;
    const remainingMs = Math.max(0, wrongCooldownEndsAt - Date.now());
    if (remainingMs > 0) {
      btn.disabled = true;
      btn.textContent = `Read feedback (${Math.ceil(remainingMs / 1000)}s)…`;
    } else {
      btn.disabled = false;
      btn.innerHTML = 'Next Question &rarr;';
    }
  }

  function startWrongCooldown(delayMs) {
    clearWrongCooldown();
    if (!Number.isFinite(delayMs) || delayMs <= 0 || typeof window === 'undefined') return;
    wrongCooldownEndsAt = Date.now() + delayMs;
    wrongCooldownTimer = window.setInterval(() => {
      if (destroyed) {
        clearWrongCooldown();
        return;
      }
      if (Date.now() >= wrongCooldownEndsAt) {
        clearWrongCooldown();
      }
      syncWrongCooldownButton();
    }, 150);
  }

  function triggerAvatarPop(el) {
    if (!el) return;
    el.classList.remove('is-avatar-pop');
    void el.offsetWidth;
    el.classList.add('is-avatar-pop');
  }

  function detachVisibilityRefresh() {
    if (visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityHandler);
      visibilityHandler = null;
    }
  }

  function attachVisibilityRefresh() {
    detachVisibilityRefresh();
    if (standalone || typeof document === 'undefined') return;
    visibilityHandler = () => {
      if (!destroyed && !standalone && document.visibilityState === 'visible' && classes.length && !game) {
        refreshLobbies();
      }
    };
    document.addEventListener('visibilitychange', visibilityHandler);
  }

  function removeMcqKeyHandler() {
    if (mcqKeyHandler && typeof window !== 'undefined') {
      window.removeEventListener('keydown', mcqKeyHandler);
      mcqKeyHandler = null;
    }
  }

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
    removeMcqKeyHandler();
    clearWrongCooldown();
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
    removeMcqKeyHandler();
    clearWrongCooldown();
    goldPhase = 'question';
    currentEntry = null;
    draftChoice = null;
    draftText = '';
    draftBlanks = {};
    feedback = null;
    rolledChests = [];
    openedChestIndex = -1;
    chestsRevealedAll = false;
    chestAnimating = false;
    pendingAction = null;
    resultBanner = '';
    sessionReviewLog.length = 0;
    lastSyncedArcadeScore = 0;
    lastScoreSyncAt = 0;
    latestFeedId = '';
    endedSfxPlayed = false;
    srsSyncState = { status: 'idle', result: null };
    pendingAvatarId = '';
    pendingAvatarAt = 0;
    renderedLobbyAvatarId = '';
    pendingArcadeId = '';
    pendingArcadeAt = 0;
    renderedLobbyArcadeId = '';
    renderedViewKey = '';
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
      joinStatusTone = 'error';
      joinError = 'Enter a valid 6-character join code.';
      render();
      return;
    }

    if (!standalone) {
      const targetUrl = buildLiveGameStandaloneUrl({ code: clean });
      const win = typeof window !== 'undefined' ? window.open(targetUrl, '_blank') : null;
      portalJoinedUrl = targetUrl;
      joinStatusTone = 'ok';
      joinError =
        win && !win.closed
          ? `Opened Live Room ${clean} in a new tab.`
          : `Popup blocked — click "Open Live Room ↗" below to join ${clean}.`;
      render();
      return;
    }

    busy = true;
    joinError = '';
    joinStatusTone = 'error';
    render();
    try {
      const foundGame = await lookupLiveGameByCode(clean);
      if (destroyed) return;
      await loadStudentProgressionPrefs(foundGame.classId);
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
      playLiveSfx('join', muted);
      resetMatchRuntimeState();
      game = foundGame;
      player = joinedPlayer;
      pendingCode = '';
      await syncLiveServerClockOffset(studentUid).catch(() => {});
      await ensurePoolForGame(foundGame);
      if (destroyed) return;
      subscribeToJoinedRoom(foundGame.classId, foundGame.gameId);
    } catch (err) {
      joinStatusTone = 'error';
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
          if (nextGame.classId && progressionLoadedKey !== `${studentUid}:${nextGame.classId}`) {
            loadStudentProgressionPrefs(nextGame.classId);
          }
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
          removeMcqKeyHandler();
          stopClock();
          destroyArcadeHost();
          view = 'ended';
          if (!endedSfxPlayed) {
            endedSfxPlayed = true;
            playLiveSfx('victory', muted);
            confetti?.shower?.(110);
          }
          maybeRunSrsSync();
          render();
        }
      },
      onError: (err) => {
        joinStatusTone = 'error';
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
    clearWrongCooldown();
    currentEntry = feeder.next();
    draftChoice = null;
    draftText = '';
    draftBlanks = {};
    feedback = null;
    goldPhase = 'question';
    rolledChests = [];
    openedChestIndex = -1;
    chestsRevealedAll = false;
    chestAnimating = false;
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
      alertEl.dataset.tone =
        topFeed.kind === 'blocked' || topFeed.kind === 'shield'
          ? 'shield'
          : topFeed.kind === 'steal' || topFeed.kind === 'swap'
            ? 'bad'
            : 'ok';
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
    if (!currentEntry || !feeder || busy || feedback || game?.status !== 'live') return;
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

    if (isCorrect) {
      playLiveSfx('correct', muted);
      confetti?.burst?.(window.innerWidth / 2, window.innerHeight * 0.45, 55);
    } else {
      playLiveSfx('wrong', muted);
    }

    feedback = {
      isCorrect,
      expectedDisplay: evalRes.expectedDisplay || '',
      explanation: evalRes.explanation || '',
      fieldResults: fieldResultsMap,
      misconception: evalRes.misconception || null,
    };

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
      // Keep arena responsive
    } finally {
      busy = false;
    }

    if (destroyed) return;
    if (!isCorrect) {
      startWrongCooldown(resolveGoldWrongDelayMs());
    }
    patchGoldArenaHud();
    renderGoldBody();
  }

  function enterMysteryChestsPhase() {
    if (busy || !feedback?.isCorrect) return;
    removeMcqKeyHandler();
    playLiveSfx('chest', muted);
    rolledChests = rollGoldQuestChests();
    openedChestIndex = -1;
    chestsRevealedAll = false;
    chestAnimating = false;
    goldPhase = 'chests';
    renderGoldBody();
  }

  function waitMs(ms) {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  async function handleChestPick(idx) {
    if (goldPhase !== 'chests' || openedChestIndex >= 0 || busy || chestAnimating) return;
    const chest = rolledChests[idx];
    if (!chest) return;

    chestAnimating = true;
    openedChestIndex = idx;

    const pickedPedestal = mountEl?.querySelector(`[data-lg-chest="${idx}"]`);
    pickedPedestal?.classList.add('rattling');
    playLiveSfx('rattle', muted);

    await waitMs(260);
    if (destroyed) return;
    pickedPedestal?.classList.remove('rattling');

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
        playLiveSfx('chestOpen', muted);
        confetti?.burst?.(window.innerWidth / 2, window.innerHeight * 0.45, 50);
        resultBanner = 'No classmates to target — Vault Bonus +40 Gold!';
        chestsRevealedAll = true;
        goldPhase = 'result';
        chestAnimating = false;
        patchGoldArenaHud();
        renderGoldBody();
        return;
      }

      playLiveSfx('steal', muted);
      pendingAction = { actionType: effect.actionType, pct: effect.pct };
      resultBanner = effect.summary;
      chestsRevealedAll = true;
      goldPhase = 'target';
      chestAnimating = false;
      patchGoldArenaHud();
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

    if (destroyed) return;

    if (chest.kind === 'shield') {
      playLiveSfx('shield', muted);
      confetti?.burst?.(window.innerWidth / 2, window.innerHeight * 0.45, 45);
    } else if (chest.kind === 'hazard' || effect.deltaGold < 0) {
      playLiveSfx('wrong', muted);
    } else {
      playLiveSfx('chestOpen', muted);
      confetti?.burst?.(window.innerWidth / 2, window.innerHeight * 0.45, 70);
    }

    resultBanner = effect.summary;
    chestsRevealedAll = true;
    goldPhase = 'result';
    chestAnimating = false;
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
      playLiveSfx('heist', muted);
      confetti?.burst?.(window.innerWidth / 2, window.innerHeight * 0.4, 55);
      resultBanner =
        pendingAction.actionType === 'swap'
          ? `Sent Vault Swap targeting ${target.displayName}!`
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

  function chestToneClass(ch) {
    if (!ch) return 'tone-gold';
    if (ch.tone === 'boost' || ch.kind === 'multiplier') return 'tone-boost';
    if (ch.tone === 'shield' || ch.kind === 'shield') return 'tone-shield';
    if (ch.tone === 'heist' || ch.kind === 'steal') return 'tone-heist';
    if (ch.kind === 'swap') return 'tone-swap';
    if (ch.tone === 'hazard' || ch.kind === 'hazard') return 'tone-hazard';
    return 'tone-gold';
  }

  function renderGoldBody() {
    removeMcqKeyHandler();
    const bodyEl = mountEl?.querySelector('[data-lg-gold-body]');
    if (!bodyEl) return;

    if (goldPhase === 'question' && currentEntry) {
      const turn = currentEntry.turn;
      const item = currentEntry.item || {};
      const skillLabel =
        pool?.skillsById?.get(item.skillId)?.label || item.lessonId || 'Chemistry';

      const tableOpts =
        turn.renderedKind === 'multi_blank'
          ? {
              enabled: true,
              mode: 'multi_blank',
              fields: turn.fields || [],
              values: draftBlanks || {},
              fieldResults: feedback?.fieldResults || null,
              disabled: Boolean(feedback),
              idPrefix: 'sp-blank-',
              inputAttr: 'data-sp-blank-key',
            }
          : turn.renderedKind === 'structured'
            ? {
                enabled: true,
                mode: 'structured',
                value: draftText,
                placeholder: turn.inputPlaceholder || 'Enter your answer',
                ariaLabel: turn.renderedPrompt || 'Your answer',
                inputId: 'sp-structured-input',
                disabled: Boolean(feedback),
                structuredResult: feedback
                  ? {
                      isCorrect: feedback.isCorrect,
                      expectedDisplay: feedback.expectedDisplay || '',
                    }
                  : null,
              }
            : null;

      const stimRendered = renderInteractiveStimulus(turn.stimulus, tableOpts);
      const hasStimulus = Boolean(stimRendered.html);
      const isWideStimulus = hasStimulus && stimRendered.layoutMode === 'wide';
      const remainingFields =
        turn.renderedKind === 'multi_blank'
          ? (turn.fields || []).filter((f) => !stimRendered.renderedKeys.has(f.key))
          : [];
      const hasLowerInputs =
        turn.renderedKind === 'multi_blank'
          ? remainingFields.length > 0
          : turn.renderedKind === 'structured'
            ? !stimRendered.usedStructuredInput
            : false;
      const showInCardSubmit = turn.renderedKind !== 'mcq' && !hasLowerInputs;
      const cardLayoutCls = !hasStimulus
        ? 'is-text-only'
        : isWideStimulus
          ? 'is-wide-stimulus'
          : 'is-compact-stimulus';

      const locked = Boolean(feedback);
      const explainLine = feedback
        ? feedback.explanation ||
          (!feedback.isCorrect && feedback.expectedDisplay
            ? `Expected answer: ${feedback.expectedDisplay}`
            : feedback.isCorrect
              ? 'Vault unlocked — grab a mystery chest!'
              : '')
        : '';

      bodyEl.innerHTML = `
        <div class="question-arena">
          ${
            resultBanner
              ? `<div class="lg-alert-banner" role="alert">${escapeHtml(resultBanner)}</div>`
              : ''
          }

          <div class="question-card ${cardLayoutCls}" data-stimulus-layout="${hasStimulus ? escapeHtml(stimRendered.layoutMode) : 'none'}">
            <div class="question-copy">
              <div class="question-kicker">
                <span class="lg-d-pill pill-indigo">Tier ${Number(item.tier || 1)}</span>
                <span class="lg-d-pill pill-cream">${escapeHtml(skillLabel)}</span>
              </div>
              <h2 class="question-prompt">${escapeHtml(turn.renderedPrompt)}</h2>
              ${
                turn.inputHint
                  ? `<p class="question-hint">${escapeHtml(turn.inputHint)}</p>`
                  : ''
              }
            </div>

            ${hasStimulus ? `<div class="diagram-stage ${isWideStimulus ? 'is-wide-stage' : ''}">${stimRendered.html}</div>` : ''}

            ${
              showInCardSubmit && !feedback
                ? `<div class="question-card-actions" data-lg-in-card-actions>
                    <button type="button" class="lg-d-btn btn-emerald btn-sheen" id="sp-check-btn" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Submit Answer'}</button>
                  </div>`
                : ''
            }

            <div class="feedback-bar ${feedback ? `show ${feedback.isCorrect ? 'is-correct' : 'is-wrong'}` : ''}" role="status" data-sp-feedback>
              ${
                feedback
                  ? `
                    <div class="feedback-left">
                      <div class="feedback-badge">${renderFeedbackIconSvg(feedback.isCorrect)}</div>
                      <div>
                        <div class="feedback-title">${feedback.isCorrect ? 'Correct!' : 'Not quite!'}</div>
                        ${explainLine ? `<div class="feedback-explain">${escapeHtml(explainLine)}</div>` : ''}
                      </div>
                    </div>
                    <div class="feedback-actions">
                      ${(() => {
                        if (feedback.isCorrect) {
                          return `<button type="button" class="lg-d-btn btn-gold btn-sheen" data-lg-open-chests>Open Mystery Chest!</button>`;
                        }
                        const remainingMs = Math.max(0, wrongCooldownEndsAt - Date.now());
                        if (remainingMs > 0) {
                          return `<button type="button" class="lg-d-btn btn-cream" data-lg-next-question disabled>Read feedback (${Math.ceil(remainingMs / 1000)}s)&hellip;</button>`;
                        }
                        return `<button type="button" class="lg-d-btn btn-cream" data-lg-next-question>Next Question &rarr;</button>`;
                      })()}
                    </div>
                  `
                  : ''
              }
            </div>
          </div>

          ${
            turn.renderedKind === 'mcq'
              ? `<div class="answer-grid" role="group" aria-label="Answer choices">
                  ${(turn.renderedOptions || [])
                    .map((opt, idx) => {
                      const palette = TILE_PALETTES[idx % TILE_PALETTES.length];
                      const isCorrectOpt = locked && turn.evalMeta?.correctIndex === idx;
                      const isWrongChosen = locked && draftChoice === idx && !isCorrectOpt;
                      const dimCls = locked && !isCorrectOpt && !isWrongChosen ? 'dimmed' : '';
                      const hitCls = isCorrectOpt ? 'correct-hit' : isWrongChosen ? 'wrong-hit' : '';
                      return `
                        <button
                          type="button"
                          class="answer-tile ${palette.cls} ${hitCls} ${dimCls}"
                          data-lg-mcq-idx="${idx}"
                          ${locked || busy ? 'disabled' : ''}
                        >
                          <span class="tile-shape">${renderTileShapeSvg(idx)}</span>
                          <span class="tile-label">${escapeHtml(opt)}</span>
                          <span class="tile-key-hint">${palette.label}</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>`
              : hasLowerInputs
                ? `<div class="lg-structured-panel">
                    ${
                      turn.renderedKind === 'multi_blank'
                        ? `<div class="sp-multi-blank-grid" data-sp-multi-blank>
                            ${remainingFields
                              .map((f, fIdx) => {
                                const val = draftBlanks?.[f.key] ?? '';
                                const fRes = feedback?.fieldResults?.[f.key] || null;
                                const stateCls = fRes
                                  ? fRes.isCorrect
                                    ? 'is-blank-correct'
                                    : 'is-blank-wrong'
                                  : '';
                                return `
                                  <div class="pilot-field sp-blank-field ${stateCls}">
                                    <label for="sp-blank-${escapeHtml(f.key)}">${escapeHtml(f.label || f.key)}</label>
                                    <input
                                      id="sp-blank-${escapeHtml(f.key)}"
                                      type="text"
                                      class="ft-structured-input"
                                      maxlength="120"
                                      autocomplete="off"
                                      spellcheck="false"
                                      data-sp-blank-key="${escapeHtml(f.key)}"
                                      data-sp-blank-index="${fIdx}"
                                      value="${escapeHtml(val)}"
                                      placeholder="${escapeHtml(f.placeholder || 'Enter answer')}"
                                      ${feedback ? 'disabled' : ''}
                                    />
                                    ${
                                      fRes
                                        ? `<span class="sp-blank-result ${fRes.isCorrect ? 'is-ok' : 'is-err'}">${fRes.isCorrect ? '✓ Correct' : `✗ Expected: ${escapeHtml(fRes.expectedDisplay || '')}`}</span>`
                                        : ''
                                    }
                                  </div>
                                `;
                              })
                              .join('')}
                          </div>`
                        : `<div class="pilot-field">
                            <label for="sp-structured-input" class="field-label">Your Answer</label>
                            <input
                              id="sp-structured-input"
                              type="text"
                              class="ft-structured-input"
                              maxlength="120"
                              autocomplete="off"
                              spellcheck="false"
                              value="${escapeHtml(draftText)}"
                              placeholder="${escapeHtml(turn.inputPlaceholder || 'Enter your answer')}"
                              ${feedback ? 'disabled' : ''}
                            />
                          </div>`
                    }
                    ${
                      !feedback
                        ? `<div style="display:flex;justify-content:flex-end;">
                            <button type="button" class="lg-d-btn btn-emerald btn-sheen" id="sp-check-btn" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Submit Answer'}</button>
                          </div>`
                        : ''
                    }
                  </div>`
                : ''
          }
        </div>
      `;

      wireStimulusFallbacks(bodyEl);

      if (turn.renderedKind === 'mcq') {
        bodyEl.querySelectorAll('[data-lg-mcq-idx]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (feedback || busy || game?.status !== 'live') return;
            draftChoice = Number.parseInt(btn.dataset.lgMcqIdx || '0', 10);
            handleGoldQuestionSubmit();
          });
        });

        if (!feedback && game?.status === 'live' && typeof window !== 'undefined') {
          const optLen = (turn.renderedOptions || []).length;
          mcqKeyHandler = (ev) => {
            if (destroyed || feedback || busy || goldPhase !== 'question' || game?.status !== 'live') return;
            const tag = ev.target?.tagName?.toLowerCase() || '';
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            const keyMap = { '1': 0, a: 0, '2': 1, b: 1, '3': 2, c: 2, '4': 3, d: 3 };
            const mapped = keyMap[String(ev.key || '').toLowerCase()];
            if (mapped !== undefined && mapped < optLen) {
              ev.preventDefault();
              draftChoice = mapped;
              handleGoldQuestionSubmit();
            }
          };
          window.addEventListener('keydown', mcqKeyHandler);
        }
      } else {
        wireQuestionCardInputs({
          containerEl: bodyEl,
          isLocked: () => Boolean(feedback) || busy || game?.status === 'paused',
          onInputStructured: (val) => {
            draftText = val;
          },
          onInputBlank: (key, val) => {
            draftBlanks = { ...draftBlanks, [key]: val };
          },
          onCheck: handleGoldQuestionSubmit,
        });
      }

      bodyEl.querySelector('[data-lg-open-chests]')?.addEventListener('click', enterMysteryChestsPhase);
      bodyEl.querySelector('[data-lg-next-question]')?.addEventListener('click', () => {
        drawNextGoldQuestion();
        renderGoldBody();
      });
      return;
    }

    // Chests / Target Modal / Result Phase
    const isResolved = goldPhase === 'result' || goldPhase === 'target' || chestsRevealedAll;
    const targets =
      goldPhase === 'target' && pendingAction
        ? (Array.isArray(game?.leaderboard) ? game.leaderboard : [])
            .filter((t) => t.uid && t.uid !== studentUid)
            .sort((a, b) => b.gold - a.gold)
        : [];
    const nowMs = getLiveNowMs();

    bodyEl.innerHTML = `
      <div class="chest-stage">
        <div class="sunburst-backdrop" aria-hidden="true"></div>

        <div class="chest-header">
          <div class="chest-banner-pill">${isResolved ? 'Vault Unlocked!' : 'Correct Answer!'}</div>
          <h2 class="chest-headline">${isResolved ? escapeHtml(resultBanner || 'Vault Opened!') : 'Pick 1 of 3 Mystery Chests!'}</h2>
          <p class="chest-subline">${isResolved ? 'All three vaults revealed!' : 'Tap a glowing chest to claim your reward.'}</p>
        </div>

        <div class="chest-row">
          ${rolledChests
            .map((ch, idx) => {
              const st = CHEST_STYLES[idx % CHEST_STYLES.length];
              const isPicked = idx === openedChestIndex;
              const isOpen = isResolved && (isPicked || chestsRevealedAll);
              const pedestalCls = [
                'chest-pedestal',
                isOpen ? 'is-open' : '',
                isPicked ? 'picked' : '',
                isOpen && !isPicked ? 'unpicked-reveal' : '',
                isResolved ? 'locked' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return `
                <button
                  type="button"
                  class="${pedestalCls}"
                  data-lg-chest="${idx}"
                  ${isResolved ? 'disabled' : ''}
                >
                  <span class="pick-bubble">PICK ME!</span>
                  <div class="chest-svg-wrap">
                    <div class="chest-reward-pop ${chestToneClass(ch)}">
                      <div class="reward-main-txt">${escapeHtml(ch.label)}</div>
                      <div class="reward-sub-txt">${escapeHtml(ch.sub || (isPicked ? 'Claimed!' : 'Missed'))}</div>
                    </div>
                    ${renderMysteryChestSvg(st.emblem, st.color)}
                  </div>
                  <span class="chest-plate">${isPicked ? 'Claimed!' : escapeHtml(st.title)}</span>
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="chest-footer-actions">
          ${
            goldPhase === 'result'
              ? `
                <div class="lg-result-banner">${escapeHtml(resultBanner)}</div>
                <button type="button" class="lg-d-btn btn-gold btn-sheen" data-lg-next-question>Next Question &rarr;</button>
              `
              : ''
          }
        </div>
      </div>

      ${
        goldPhase === 'target' && pendingAction
          ? `
            <div class="steal-modal-backdrop open" role="dialog" aria-modal="true" aria-label="Choose a classmate target">
              <div class="steal-modal">
                <div class="chest-banner-pill" style="background:var(--coral);">${pendingAction.actionType === 'swap' ? 'Vault Swap Unlocked!' : `Steal ${pendingAction.pct}% Unlocked!`}</div>
                <h2 style="margin:4px 0 6px;font-family:var(--lg-font-display);font-size:1.7rem;">Pick a Classmate Target</h2>
                <p style="margin:0;color:var(--ink-soft);font-weight:800;">${escapeHtml(resultBanner)}</p>
                <div class="steal-targets">
                  ${targets
                    .map((t) => {
                      const shielded = t.shieldCount > 0 || t.shieldedUntilMs > nowMs;
                      const cooldown = t.lastStolenFromMs > 0 && nowMs - t.lastStolenFromMs < SHIELD_COOLDOWN_MS;
                      return `
                        <button type="button" class="steal-target-btn" data-lg-target-uid="${escapeHtml(t.uid)}">
                          <span style="display:flex;align-items:center;gap:10px;min-width:0;">
                            <span class="avatar-badge sm">${renderLiveAvatarSvg(t.avatarId, { size: 36 })}</span>
                            <span style="text-align:left;">
                              <strong style="display:block;font-family:var(--lg-font-display);font-size:1.05rem;">${escapeHtml(t.displayName)}</strong>
                              <span class="tabular" style="font-size:0.84rem;font-weight:800;color:var(--ink-soft);">${t.gold.toLocaleString()} Gold</span>
                            </span>
                          </span>
                          <span class="lg-d-pill ${shielded ? 'pill-emerald' : cooldown ? 'pill-cream' : 'pill-coral'}">
                            ${shielded ? 'Shielded' : cooldown ? 'Cooldown' : 'Target'}
                          </span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
                <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-skip-target>Skip &rarr; Next Question</button>
              </div>
            </div>
          `
          : ''
      }
    `;

    bodyEl.querySelectorAll('[data-lg-chest]').forEach((btn) => {
      btn.addEventListener('click', () => handleChestPick(Number(btn.dataset.lgChest)));
    });
    bodyEl.querySelectorAll('[data-lg-target-uid]').forEach((btn) => {
      btn.addEventListener('click', () => handlePickTarget(btn.dataset.lgTargetUid));
    });
    bodyEl.querySelector('[data-lg-skip-target]')?.addEventListener('click', () => {
      pendingAction = null;
      drawNextGoldQuestion();
      renderGoldBody();
    });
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
        unifiedScoring: game.arcadeGameId === 'student-choice',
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
    removeMcqKeyHandler();

    if (!standalone) {
      mountEl.innerHTML = `
        <div class="lg-student-join-shell">
          <header class="sn-page-head">
            <div class="sn-page-head-copy">
              <div class="kicker">Live Classroom Games</div>
              <h1 class="sn-page-title">Join a Live Match</h1>
              <p class="sn-page-sub">Enter the 6-character code projected by your teacher to launch Gold Quest or Arcade Blitz in a dedicated arena tab.</p>
            </div>
          </header>

          ${
            activeLobbies.length > 0
              ? `<section class="lg-active-lobbies-banner" aria-label="Active class live games">
                  <div class="lg-kicker-gold">Live Now In Your Class</div>
                  ${activeLobbies
                    .map((g) => {
                      const joinUrl = buildLiveGameStandaloneUrl({ code: g.code });
                      return `
                        <div class="lg-lobby-banner-row">
                          <div>
                            <strong>${escapeHtml(g.title || 'Live Match')}</strong>
                            <div class="list-row-meta">
                              ${escapeHtml(g.className || '')} &middot; Code <span class="mono">${escapeHtml(g.code)}</span>
                              &middot; ${g.mode === 'arcade-blitz' ? 'Arcade Blitz' : 'Gold Quest'}
                            </div>
                          </div>
                          <a
                            href="${escapeHtml(joinUrl)}"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="btn btn-primary btn-sm"
                            data-lg-quick-join="${escapeHtml(g.code)}"
                          >Join in New Tab &nearr;</a>
                        </div>
                      `;
                    })
                    .join('')}
                </section>`
              : ''
          }

          ${
            joinError
              ? `<div class="pilot-status-msg" role="alert" data-tone="${escapeHtml(joinStatusTone)}" style="margin-bottom:14px;">
                  <span>${escapeHtml(joinError)}</span>
                  ${
                    portalJoinedUrl
                      ? ` <a href="${escapeHtml(portalJoinedUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="margin-left:10px;" data-lg-open-join-tab>Open Live Room &nearr;</a>`
                      : ''
                  }
                </div>`
              : ''
          }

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

            <button type="submit" class="btn btn-primary" data-lg-join-submit ${busy ? 'disabled' : ''}>
              Join Match in New Tab &nearr;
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
      mountEl.querySelector('#lg-join-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        handleJoinByCode(codeInput?.value || pendingCode);
      });
      return;
    }

    // Standalone Daylight Science Arcade Join View
    mountEl.innerHTML = `
      <div class="lg-d-shell">
        <header class="lobby-topbar">
          <div class="game-brand">
            <div class="brand-icon">${renderBrandAtomSvg(30)}</div>
            <div class="brand-text">
              <div class="brand-title">SCIENCE <span>ARCADE LIVE</span></div>
              <div class="brand-sub">Gold Quest &amp; Arcade Blitz</div>
            </div>
          </div>
          <a class="lg-d-btn btn-cream btn-sm" href="./my-classes.html?view=student&tab=live-games">&larr; My Classes</a>
        </header>

        <div class="lg-student-join-wrap">
          ${
            activeLobbies.length > 0
              ? `<section class="lg-d-lobbies-banner" aria-label="Active class live games">
                  <div style="font-family:var(--lg-font-display);font-size:1.15rem;color:var(--gold-bright);">Live Now In Your Class</div>
                  ${activeLobbies
                    .map(
                      (g) => `
                    <div class="lg-d-lobby-banner-row">
                      <div>
                        <strong style="font-family:var(--lg-font-display);font-size:1.05rem;">${escapeHtml(g.title || 'Live Match')}</strong>
                        <div style="font-size:0.86rem;font-weight:800;opacity:0.9;">
                          ${escapeHtml(g.className || '')} &middot; Code <span class="tabular">${escapeHtml(g.code)}</span>
                          &middot; ${g.mode === 'arcade-blitz' ? 'Arcade Blitz' : 'Gold Quest'}
                        </div>
                      </div>
                      <button type="button" class="lg-d-btn btn-gold btn-sm" data-lg-quick-join="${escapeHtml(g.code)}" ${busy ? 'disabled' : ''}>Join Now &rarr;</button>
                    </div>
                  `
                    )
                    .join('')}
                </section>`
              : ''
          }

          ${joinError ? `<div class="lg-alert-banner" role="alert">${escapeHtml(joinError)}</div>` : ''}

          <form class="lg-d-join-card" id="lg-join-form">
            <div style="display:grid;gap:8px;justify-items:center;text-align:center;">
              <label for="lg-join-code-input" style="font-family:var(--lg-font-display);font-size:1.25rem;font-weight:700;">Enter 6-Character Join Code</label>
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

            <div style="display:grid;gap:10px;">
              <span style="font-family:var(--lg-font-display);font-size:1.05rem;font-weight:700;">Choose Your Lab Avatar</span>
              <div class="lg-avatar-grid" role="radiogroup" aria-label="Lab avatar">
                ${getSelectableAvatars()
                  .map(
                    (av) => `
                  <button
                    type="button"
                    class="lg-avatar-choice ${av.rare ? 'is-rare ' : ''}${selectedAvatarId === av.id ? 'is-selected' : ''}"
                    data-lg-pick-avatar="${escapeHtml(av.id)}"
                    ${av.rare ? 'data-lg-rare-avatar="true"' : ''}
                    aria-pressed="${selectedAvatarId === av.id}"
                    title="${escapeHtml(av.label)}${av.rare ? ' (Study-Earned Rare)' : ''}"
                  >
                    ${renderLiveAvatarSvg(av.id, { size: 32 })}
                    <span>${escapeHtml(av.label)}</span>
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>

            <button type="submit" class="lg-d-btn btn-emerald btn-sheen" style="width:100%;font-size:1.25rem;padding:15px 24px;" data-lg-join-submit ${busy ? 'disabled' : ''}>
              ${busy ? 'Joining Lobby…' : 'Join Match &rarr;'}
            </button>
          </form>
        </div>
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
        const nextAv = btn.dataset.lgPickAvatar || 'atom';
        userManuallyPickedAvatar = true;
        selectedAvatarId = nextAv;
        playLiveSfx('click', muted);
        mountEl.querySelectorAll('[data-lg-pick-avatar]').forEach((itemBtn) => {
          const isSel = itemBtn.dataset.lgPickAvatar === nextAv;
          itemBtn.classList.toggle('is-selected', isSel);
          itemBtn.setAttribute('aria-pressed', String(isSel));
        });
        triggerAvatarPop(btn);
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

  function resolveDisplayedLobbyAvatarId() {
    const now = Date.now();
    if (pendingAvatarId && (player?.avatarId === pendingAvatarId || now - pendingAvatarAt > 3000)) {
      pendingAvatarId = '';
      pendingAvatarAt = 0;
    }
    return pendingAvatarId || player?.avatarId || selectedAvatarId || 'atom';
  }

  function resolveDisplayedLobbyArcadeId() {
    const now = Date.now();
    if (pendingArcadeId && (player?.selectedArcadeGameId === pendingArcadeId || now - pendingArcadeAt > 3000)) {
      pendingArcadeId = '';
      pendingArcadeAt = 0;
    }
    return pendingArcadeId || player?.selectedArcadeGameId || 'quick-drill';
  }

  function patchLobbyViewInPlace({ animateBtn = null } = {}) {
    if (!mountEl || !game) return;
    const effectiveAvatarId = resolveDisplayedLobbyAvatarId();
    if (effectiveAvatarId !== renderedLobbyAvatarId) {
      renderedLobbyAvatarId = effectiveAvatarId;
      const badgeEl = mountEl.querySelector('[data-lg-lobby-badge]');
      if (badgeEl) {
        const isRare = isRareAvatarId(effectiveAvatarId);
        badgeEl.innerHTML = renderLiveAvatarSvg(effectiveAvatarId, { size: 62 });
        badgeEl.classList.toggle('is-rare', isRare);
        if (isRare) badgeEl.setAttribute('data-lg-rare-avatar', 'true');
        else badgeEl.removeAttribute('data-lg-rare-avatar');
        triggerAvatarPop(badgeEl);
      }
      mountEl.querySelectorAll('[data-lg-lobby-avatar]').forEach((btn) => {
        const isSel = btn.dataset.lgLobbyAvatar === effectiveAvatarId;
        btn.classList.toggle('is-selected', isSel);
        btn.setAttribute('aria-pressed', String(isSel));
      });
    }
    if (animateBtn) {
      triggerAvatarPop(animateBtn);
    }

    const effectiveArcadeId = resolveDisplayedLobbyArcadeId();
    if (effectiveArcadeId !== renderedLobbyArcadeId) {
      renderedLobbyArcadeId = effectiveArcadeId;
      mountEl.querySelectorAll('[data-lg-choose-arcade]').forEach((btn) => {
        const isSel = btn.dataset.lgChooseArcade === effectiveArcadeId;
        btn.classList.toggle('is-selected', isSel);
        btn.setAttribute('aria-pressed', String(isSel));
      });
    }

    const muteBtn = mountEl.querySelector('[data-lg-toggle-mute]');
    if (muteBtn) {
      const muteLabel = muted ? 'Sound Off' : 'Sound On';
      if (muteBtn.textContent !== muteLabel) muteBtn.textContent = muteLabel;
    }
    const nameEl = mountEl.querySelector('[data-lg-lobby-name]');
    const nextName = player?.displayName || studentDisplayName;
    if (nameEl && nameEl.textContent !== nextName) {
      nameEl.textContent = nextName;
    }
    const codeEl = mountEl.querySelector('[data-lg-lobby-code]');
    const nextCodeText = `Code ${game.code}`;
    if (codeEl && codeEl.textContent !== nextCodeText) {
      codeEl.textContent = nextCodeText;
    }
  }

  function renderLobbyView() {
    const isChoice = game.mode === 'arcade-blitz' && game.arcadeGameId === 'student-choice';
    const rareKey = [...unlockedRareAvatarIds].sort().join(',');
    const lobbyKey = `${game.gameId}:lobby:${isChoice ? 'choice' : 'fixed'}:${rareKey}`;
    if (renderedViewKey === lobbyKey && mountEl?.querySelector('[data-lg-student-lobby]')) {
      patchLobbyViewInPlace();
      return;
    }

    renderedViewKey = lobbyKey;
    removeMcqKeyHandler();
    const currentAvatarId = resolveDisplayedLobbyAvatarId();
    const currentIsRare = isRareAvatarId(currentAvatarId);
    const currentBlitzGame = resolveDisplayedLobbyArcadeId();
    renderedLobbyAvatarId = currentAvatarId;
    renderedLobbyArcadeId = currentBlitzGame;

    mountEl.innerHTML = `
      <div class="lg-d-shell" data-lg-student-lobby>
        <header class="lobby-topbar">
          <div class="game-brand">
            <div class="brand-icon">${renderBrandAtomSvg(30)}</div>
            <div class="brand-text">
              <div class="brand-title">${game.mode === 'arcade-blitz' ? 'ARCADE <span>BLITZ</span>' : 'GOLD <span>QUEST</span>'}</div>
              <div class="brand-sub">${escapeHtml(game.title)} &middot; Waiting Lobby</div>
            </div>
          </div>
          <div class="lobby-top-actions">
            <span class="lg-d-pill pill-indigo tabular" data-lg-lobby-code>Code ${escapeHtml(game.code)}</span>
            <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-toggle-mute>${muted ? 'Sound Off' : 'Sound On'}</button>
            <button type="button" class="lg-d-btn btn-coral btn-sm" data-lg-leave-room>Leave Lobby</button>
          </div>
        </header>

        <div class="lg-d-student-lobby-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:14px;">
              <div class="avatar-badge lg ${currentIsRare ? 'is-rare' : ''}" data-lg-lobby-badge ${currentIsRare ? 'data-lg-rare-avatar="true"' : ''}>${renderLiveAvatarSvg(currentAvatarId, { size: 62 })}</div>
              <div>
                <div style="font-family:var(--lg-font-display);font-size:1.5rem;font-weight:700;" data-lg-lobby-name>${escapeHtml(player?.displayName || studentDisplayName)}</div>
                <div style="font-weight:800;color:var(--ink-soft);">You're in! Watch the classroom screen for the countdown.</div>
              </div>
            </div>
            <span class="live-pulse-badge"><span class="pulse-dot"></span> Connected</span>
          </div>

          <div style="display:grid;gap:8px;">
            <span style="font-family:var(--lg-font-display);font-weight:700;">Switch Your Avatar</span>
            <div class="lg-avatar-grid" role="radiogroup" aria-label="Change avatar">
              ${getSelectableAvatars()
                .map(
                  (av) => `
                <button
                  type="button"
                  class="lg-avatar-choice ${av.rare ? 'is-rare ' : ''}${currentAvatarId === av.id ? 'is-selected' : ''}"
                  data-lg-lobby-avatar="${escapeHtml(av.id)}"
                  ${av.rare ? 'data-lg-rare-avatar="true"' : ''}
                  aria-pressed="${currentAvatarId === av.id}"
                  title="${escapeHtml(av.label)}${av.rare ? ' (Study-Earned Rare)' : ''}"
                >
                  ${renderLiveAvatarSvg(av.id, { size: 30 })}
                  <span>${escapeHtml(av.label)}</span>
                </button>
              `
                )
                .join('')}
            </div>
          </div>

          ${
            isChoice
              ? `
                <div style="display:grid;gap:10px;">
                  <h3 style="margin:0;font-family:var(--lg-font-display);font-size:1.25rem;">Pick Your Science Arcade Game</h3>
                  <p style="margin:0;font-size:0.9rem;color:var(--ink-soft);font-weight:700;" data-lg-choice-scoring-note>Student Choice scoring: Science points + up to 30% arcade skill bonus.</p>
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

    mountEl.querySelector('[data-lg-toggle-mute]')?.addEventListener('click', () => {
      muted = !muted;
      patchLobbyViewInPlace();
    });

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
        userManuallyPickedAvatar = true;
        selectedAvatarId = nextAv;
        pendingAvatarId = nextAv;
        pendingAvatarAt = Date.now();
        playLiveSfx('click', muted);
        patchLobbyViewInPlace({ animateBtn: btn });
        updateLivePlayerLobbyPrefs({
          classId: game.classId,
          gameId: game.gameId,
          studentUid,
          avatarId: nextAv,
        }).catch(() => {
          if (pendingAvatarId === nextAv) {
            pendingAvatarId = '';
            patchLobbyViewInPlace();
          }
        });
      });
    });

    mountEl.querySelectorAll('[data-lg-choose-arcade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosen = btn.dataset.lgChooseArcade || 'quick-drill';
        pendingArcadeId = chosen;
        pendingArcadeAt = Date.now();
        playLiveSfx('click', muted);
        patchLobbyViewInPlace();
        updateLivePlayerLobbyPrefs({
          classId: game.classId,
          gameId: game.gameId,
          studentUid,
          selectedArcadeGameId: chosen,
        }).catch(() => {
          if (pendingArcadeId === chosen) {
            pendingArcadeId = '';
            patchLobbyViewInPlace();
          }
        });
      });
    });
  }

  function renderPlayView() {
    if (player?.kicked) {
      renderedViewKey = `${game.gameId}:kicked`;
      removeMcqKeyHandler();
      destroyArcadeHost();
      mountEl.innerHTML = `
        <div class="lg-d-shell">
          <div class="lg-auth-center">
            <div class="lg-auth-card" style="text-align:center;">
              <h2>Removed From Match</h2>
              <p style="margin:0;color:var(--ink-soft);font-weight:800;">The teacher removed you from this live room.</p>
              <button type="button" class="lg-d-btn btn-gold" data-lg-leave-room>Back to Join</button>
            </div>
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
      removeMcqKeyHandler();
      mountEl.innerHTML = `
        <div class="lg-d-shell" data-lg-student-play="arcade-blitz">
          <header class="student-hud">
            <div class="hud-group">
              <div class="avatar-badge sm">${renderLiveAvatarSvg(player?.avatarId || selectedAvatarId, { size: 34 })}</div>
              <span class="hud-player-name">${escapeHtml(player?.displayName || studentDisplayName)}</span>
              <span class="lg-d-pill pill-cream tabular">Rank <strong data-lg-my-rank>${rank ? `#${rank}` : '—'}</strong></span>
            </div>
            <div class="hud-group">
              <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-toggle-mute>${muted ? 'Muted' : 'SFX'}</button>
              <span class="lg-d-pill pill-cobalt tabular" data-lg-student-clock>${formatClockMs(remaining)}</span>
              <button type="button" class="lg-d-btn btn-coral btn-sm" data-lg-leave-room>Leave</button>
            </div>
          </header>

          <div id="lg-arcade-host-mount"></div>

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

      mountArcadeBlitzHost();
      return;
    }

    // Gold Quest Play View
    const topFeed = Array.isArray(game.feed) && game.feed[0] ? game.feed[0] : null;
    mountEl.innerHTML = `
      <div class="lg-d-shell" data-lg-student-play="gold-quest">
        <header class="student-hud">
          <div class="hud-group">
            <div class="avatar-badge sm">${renderLiveAvatarSvg(player?.avatarId || selectedAvatarId, { size: 34 })}</div>
            <span class="hud-player-name">${escapeHtml(player?.displayName || studentDisplayName)}</span>
            <span class="lg-d-pill pill-cream tabular">Rank <strong data-lg-my-rank>${rank ? `#${rank}` : '—'}</strong></span>
            <span class="lg-d-pill pill-gold tabular">${renderDaylightCoinSvg(18)} <strong data-lg-my-gold>${Number(player?.gold || 0).toLocaleString()} G</strong></span>
            <span class="lg-d-pill pill-indigo tabular">Streak <strong data-lg-my-streak>${Number(player?.streak || 0)}×</strong></span>
            <span class="lg-d-pill pill-emerald tabular">Shields <strong data-lg-my-shields>${Number(player?.shieldCount || 0)}</strong></span>
          </div>
          <div class="hud-group">
            <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-toggle-mute>${muted ? 'Muted' : 'SFX'}</button>
            <span class="lg-d-pill pill-cobalt tabular" data-lg-student-clock>${formatClockMs(remaining)}</span>
            <button type="button" class="lg-d-btn btn-coral btn-sm" data-lg-leave-room>Leave</button>
          </div>
        </header>

        <div class="lg-heist-alert" data-lg-heist-alert ${topFeed ? '' : 'hidden'}>${topFeed ? escapeHtml(topFeed.text) : ''}</div>

        <div data-lg-gold-body style="flex:1;min-height:0;display:flex;flex-direction:column;"></div>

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

  function computeEndedModel() {
    const isBlitz = game.mode === 'arcade-blitz';
    const board = Array.isArray(game.leaderboard) ? game.leaderboard : [];
    const podium = board.slice(0, 3);
    const podiumOrder = [podium[1], podium[0], podium[2]].filter(Boolean);
    const myRank = getMyLeaderboardRank();
    const myScore = isBlitz ? Number(player?.arcadeScore || 0) : Number(player?.gold || 0);
    const ans = Number(player?.answeredCount || 0);
    const cor = Number(player?.correctCount || 0);
    const acc = ans > 0 ? Math.round((cor / ans) * 100) : null;
    const missed = sessionReviewLog.filter((r) => !r.isCorrect);
    const missedItemIds = [];
    const seenMissedIds = new Set();
    for (const m of missed) {
      const id = String(m?.item?.itemId || m?.itemId || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || seenMissedIds.has(id)) continue;
      seenMissedIds.add(id);
      missedItemIds.push(id);
      if (missedItemIds.length >= 20) break;
    }
    const reviseCount = missedItemIds.length;
    const reviseCapCredits = Math.min(10, reviseCount) * 15;
    let reviseHref = '';
    if (reviseCount > 0) {
      const reviseParams = new URLSearchParams({ view: 'student', tab: 'practice' });
      if (game.classId) reviseParams.set('classId', game.classId);
      reviseParams.set('reviseItems', missedItemIds.join(','));
      reviseHref = `./my-classes.html?${reviseParams.toString()}`;
    }

    const srsStatus = game.srsSyncEnabled
      ? srsSyncState.status === 'done' || player?.srsSynced
        ? 'Synced'
        : 'Ready'
      : 'Off';
    const srsLabel = !game.srsSyncEnabled
      ? 'Off for this match'
      : srsSyncState.status === 'syncing'
        ? 'Syncing cards…'
        : srsSyncState.status === 'done' || player?.srsSynced
          ? `Synced ${srsSyncState.result?.itemsUpdated || Object.keys(player?.itemOutcomes || {}).length} cards`
          : 'No answers recorded';

    return {
      isBlitz,
      board,
      podiumOrder,
      myRank,
      myScore,
      ans,
      cor,
      acc,
      missed,
      reviseCount,
      reviseCapCredits,
      reviseHref,
      srsStatus,
      srsLabel,
    };
  }

  function renderPodiumArenaHtml(model) {
    if (model.podiumOrder.length === 0) return '';
    return `
      <section class="podium-arena" data-lg-podium-arena>
        <div class="podium-sunbeam" aria-hidden="true"></div>
        ${model.podiumOrder
          .map((p) => {
            const colCls = p.rank === 1 ? 'p1' : p.rank === 2 ? 'p2' : 'p3';
            const badge = p.rank === 1 ? 'Champion' : p.rank === 2 ? '2nd Place' : '3rd Place';
            const val = model.isBlitz ? p.arcadeScore : p.gold;
            return `
              <div class="podium-col ${colCls}" data-lg-podium-rank="${p.rank}">
                <div class="podium-winner-head">
                  ${p.rank === 1 ? `<div class="crown-float">${renderCrownSvg()}</div>` : ''}
                  <div class="avatar-badge lg">${renderLiveAvatarSvg(p.avatarId, { size: 60 })}</div>
                  <div class="podium-name-card">
                    <div class="podium-student-name">${escapeHtml(p.displayName)}</div>
                    <div class="podium-gold-score tabular">
                      ${model.isBlitz ? '' : renderDaylightCoinSvg(18)}
                      <span data-lg-podium-score>${Number(val || 0).toLocaleString()} ${model.isBlitz ? 'pts' : 'G'}</span>
                    </div>
                  </div>
                </div>
                <div class="podium-block">
                  <div class="podium-rank-num tabular">#${p.rank}</div>
                  <span class="podium-superlative">${badge}</span>
                </div>
              </div>
            `;
          })
          .join('')}
      </section>
    `;
  }

  function renderEndedMissedSectionHtml(model) {
    if (model.missed.length === 0) return '';
    return `
      <section class="lg-d-report-card" data-lg-ended-missed-card data-missed-sig="${model.missed.length}:${escapeHtml(model.reviseHref)}">
        <div class="lg-report-head-row">
          <h3>Review Missed Questions (${model.missed.length})</h3>
          ${
            model.reviseHref
              ? `<a class="lg-d-btn lg-revise-cta" href="${escapeHtml(model.reviseHref)}" data-lg-revise-missed-cta>Fix your ${model.reviseCount} missed ${model.reviseCount === 1 ? 'question' : 'questions'} (+${model.reviseCapCredits} Lab Credits) &rarr;</a>`
              : ''
          }
        </div>
        <div class="lg-hardest-grid">
          ${model.missed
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
      </section>
    `;
  }

  function patchEndedViewInPlace(endedRoot) {
    const model = computeEndedModel();

    const rankEl = endedRoot.querySelector('[data-lg-ended-rank]');
    if (rankEl) rankEl.textContent = model.myRank ? `#${model.myRank}` : '—';

    const playersEl = endedRoot.querySelector('[data-lg-ended-players]');
    if (playersEl) playersEl.textContent = `${model.board.length} players`;

    const scoreEl = endedRoot.querySelector('[data-lg-ended-score]');
    if (scoreEl) {
      scoreEl.textContent = `${model.myScore.toLocaleString()} ${model.isBlitz ? 'pts' : 'G'}`;
    }

    const streakEl = endedRoot.querySelector('[data-lg-ended-streak]');
    if (streakEl) streakEl.textContent = `Best streak: ${Number(player?.bestStreak || 0)}×`;

    const accEl = endedRoot.querySelector('[data-lg-ended-accuracy]');
    if (accEl) accEl.textContent = model.acc !== null ? `${model.acc}%` : '—';

    const correctEl = endedRoot.querySelector('[data-lg-ended-correct]');
    if (correctEl) correctEl.textContent = `${model.cor}/${model.ans} correct`;

    const srsStatusEl = endedRoot.querySelector('[data-lg-srs-status]');
    if (srsStatusEl) srsStatusEl.textContent = model.srsStatus;

    const srsDetailEl = endedRoot.querySelector('[data-lg-srs-detail]');
    if (srsDetailEl) srsDetailEl.textContent = model.srsLabel;

    // Keep existing .podium-col nodes intact so lgPodiumRise never replays
    const arenaEl = endedRoot.querySelector('[data-lg-podium-arena]');
    if (!arenaEl && model.podiumOrder.length > 0) {
      const statStripEl = endedRoot.querySelector('.stat-strip');
      statStripEl?.insertAdjacentHTML('beforebegin', renderPodiumArenaHtml(model));
    } else if (arenaEl) {
      for (const p of model.podiumOrder) {
        const col = arenaEl.querySelector(`[data-lg-podium-rank="${p.rank}"]`);
        if (!col) continue;
        const nameEl = col.querySelector('.podium-student-name');
        if (nameEl) nameEl.textContent = p.displayName || '';
        const valEl = col.querySelector('[data-lg-podium-score]');
        if (valEl) {
          const val = model.isBlitz ? p.arcadeScore : p.gold;
          valEl.textContent = `${Number(val || 0).toLocaleString()} ${model.isBlitz ? 'pts' : 'G'}`;
        }
      }
    }

    const missedSlot = endedRoot.querySelector('[data-lg-ended-missed-slot]');
    if (missedSlot) {
      const nextSig = `${model.missed.length}:${model.reviseHref}`;
      const existingCard = missedSlot.querySelector('[data-lg-ended-missed-card]');
      if ((existingCard?.dataset.missedSig || '') !== nextSig) {
        missedSlot.innerHTML = renderEndedMissedSectionHtml(model);
      }
    }
  }

  function renderEndedView() {
    const endedKey = `${game.gameId}:ended`;
    removeMcqKeyHandler();
    const existingEnded = mountEl?.querySelector('[data-lg-student-ended]');
    if (renderedViewKey === endedKey && existingEnded) {
      patchEndedViewInPlace(existingEnded);
      return;
    }

    renderedViewKey = endedKey;
    const model = computeEndedModel();

    mountEl.innerHTML = `
      <div class="lg-d-shell">
        <div class="podium-view-wrap" data-lg-student-ended>
          <header class="podium-header">
            <div class="victory-title-badge">
              ${renderCrownSvg()}
              <div>
                <div style="font-size:0.75rem;font-weight:900;text-transform:uppercase;letter-spacing:0.08em;">Match Complete &middot; Code ${escapeHtml(game.code)}</div>
                <h1>${escapeHtml(game.title)}</h1>
              </div>
            </div>
            <div class="lobby-top-actions">
              <a class="lg-d-btn btn-cream btn-sm" href="./my-classes.html?view=student&tab=live-games">&larr; My Classes</a>
              <button type="button" class="lg-d-btn btn-gold" data-lg-play-again>Play Another Match &rarr;</button>
            </div>
          </header>

          ${renderPodiumArenaHtml(model)}

          <div class="stat-strip">
            <div class="stat-tile">
              <div class="stat-icon s-gold">${renderDaylightCoinSvg(24)}</div>
              <div>
                <div class="stat-kicker">Your Rank</div>
                <div class="stat-value tabular" data-lg-ended-rank>${model.myRank ? `#${model.myRank}` : '—'}</div>
                <div class="stat-detail" data-lg-ended-players>${model.board.length} players</div>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-icon s-indigo">${renderBrandAtomSvg(24)}</div>
              <div>
                <div class="stat-kicker">${model.isBlitz ? 'Arcade Score' : 'Vault Gold'}</div>
                <div class="stat-value tabular" data-lg-ended-score>${model.myScore.toLocaleString()} ${model.isBlitz ? 'pts' : 'G'}</div>
                <div class="stat-detail" data-lg-ended-streak>Best streak: ${Number(player?.bestStreak || 0)}×</div>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-icon s-emerald">${renderHeistIconSvg('shield')}</div>
              <div>
                <div class="stat-kicker">Accuracy</div>
                <div class="stat-value tabular" data-lg-ended-accuracy>${model.acc !== null ? `${model.acc}%` : '—'}</div>
                <div class="stat-detail" data-lg-ended-correct>${model.cor}/${model.ans} correct</div>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-icon s-coral">${renderHeistIconSvg('boost')}</div>
              <div>
                <div class="stat-kicker">Spaced Practice SRS</div>
                <div class="stat-value" data-lg-srs-status>${escapeHtml(model.srsStatus)}</div>
                <div class="stat-detail" data-lg-srs-detail>${escapeHtml(model.srsLabel)}</div>
              </div>
            </div>
          </div>

          <div data-lg-ended-missed-slot>${renderEndedMissedSectionHtml(model)}</div>
        </div>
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
    if (standalone && view === 'lobby' && game) {
      renderLobbyView();
      return;
    }
    if (standalone && view === 'play' && game) {
      renderPlayView();
      return;
    }
    if (standalone && view === 'ended' && game) {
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
      initialCode = '',
      standalone: isStandalone = false,
      confetti: nextConfetti = null,
      onSummaryChange = null,
    } = {}) {
      destroyed = false;
      mountEl = el;
      studentUid = uid;
      studentDisplayName = displayName || 'Student';
      classes = Array.isArray(nextClasses) ? nextClasses : [];
      standalone = Boolean(isStandalone);
      confetti = nextConfetti;
      summaryCallback = onSummaryChange;
      unlockedRareAvatarIds = new Set();
      progressionLoadedKey = '';
      progressionLoadPromise = null;
      userManuallyPickedAvatar = false;
      selectedAvatarId = 'atom';
      if (initialCode) {
        pendingCode = normalizeLiveJoinCode(initialCode);
      }
      attachVisibilityRefresh();
      refreshLobbies();
      if (standalone) {
        loadStudentProgressionPrefs();
      }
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
      clearWrongCooldown();
      detachVisibilityRefresh();
      clearRoom();
      resetMatchRuntimeState();
      unlockedRareAvatarIds = new Set();
      progressionLoadedKey = '';
      progressionLoadPromise = null;
      userManuallyPickedAvatar = false;
      selectedAvatarId = 'atom';
      game = null;
      player = null;
      view = 'join';
      if (mountEl) mountEl.innerHTML = '';
      mountEl = null;
    },
  };
}
