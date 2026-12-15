/**
 * Firestore Sync & Persistence Service for Live Classroom Games
 *
 * Collections:
 *  - liveGameCodes/{code}
 *  - classes/{classId}/liveGames/{gameId}
 *  - classes/{classId}/liveGames/{gameId}/players/{studentUid}
 *  - classes/{classId}/liveGames/{gameId}/actions/{actionId}
 */

import { syncServerClock } from './pilot-service.js';
import { loadUnitApprovedBankOverlays } from './question-bank-service.js';
import {
  applyPracticeReviewUpdate,
  applyPracticeSessionSummaryUpdate,
} from './spaced-practice-engine.js';
import { loadStudentPracticeProgress } from './spaced-practice-service.js';
import {
  generateLiveJoinCode,
  normalizeLiveJoinCode,
  buildLeaderboardSnapshot,
  computeVaultAdjustment,
  timestampToMs,
  MAX_FEED_ENTRIES,
  SHIELD_COOLDOWN_MS,
} from './live-game-engine.js';

let storePromise = null;
async function getPilotStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

let serverClockOffsetMs = 0;

export async function syncLiveServerClockOffset(uid) {
  if (!uid) return serverClockOffsetMs;
  try {
    const syncedAt = await syncServerClock(uid);
    const serverMs = timestampToMs(syncedAt);
    if (serverMs !== null) {
      serverClockOffsetMs = serverMs - Date.now();
    }
  } catch {
    // Keep existing offset if clockSync is momentarily unavailable
  }
  return serverClockOffsetMs;
}

export function getLiveNowMs() {
  return Date.now() + serverClockOffsetMs;
}

function makeRoomId() {
  return `lg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function makeActionId(actorUid) {
  const safeActor = String(actorUid || 'stu').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return `act_${Date.now().toString(36)}_${safeActor}_${Math.random().toString(36).slice(2, 6)}`;
}

async function allocateUniqueJoinCode(store) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = generateLiveJoinCode(6);
    try {
      const snap = await store.getDoc(store.doc(store.db, 'liveGameCodes', candidate));
      if (!snap.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return generateLiveJoinCode(6);
}

export async function createLiveGameLobby({
  classId,
  teacherUid,
  title,
  mode = 'gold-quest',
  arcadeGameId = 'quick-drill',
  unitId = 'elements-and-compounds',
  lessonIds = ['lesson-1'],
  tiers = [1, 2, 3],
  kinds = ['static_mcq', 'short_auto', 'short_clozes', 'parametric_mcq', 'parametric_structured'],
  questionCount = 10,
  durationSec = 180,
  goldGoal = 500,
  srsSyncEnabled = true,
} = {}) {
  const store = await getPilotStore();
  const gameId = makeRoomId();
  const code = await allocateUniqueJoinCode(store);
  const cleanLessonIds = (Array.isArray(lessonIds) ? lessonIds : []).filter(Boolean).slice(0, 40);
  const cleanTiers = (Array.isArray(tiers) ? tiers : [1, 2, 3])
    .map((t) => Number(t))
    .filter((t) => [1, 2, 3].includes(t));
  const cleanKinds = (Array.isArray(kinds) ? kinds : []).filter(Boolean).slice(0, 10);

  const gameDoc = {
    gameId,
    classId,
    code,
    teacherUid,
    title: String(title || 'Live Science Match').trim().slice(0, 160) || 'Live Science Match',
    mode: mode === 'arcade-blitz' ? 'arcade-blitz' : 'gold-quest',
    arcadeGameId: String(arcadeGameId || 'quick-drill').slice(0, 40),
    unitId: String(unitId || 'elements-and-compounds').slice(0, 64),
    lessonIds: cleanLessonIds.length > 0 ? cleanLessonIds : ['lesson-1'],
    tiers: cleanTiers.length > 0 ? cleanTiers : [1, 2, 3],
    kinds: cleanKinds.length > 0 ? cleanKinds : ['static_mcq'],
    questionCount: Math.max(1, Math.min(500, Math.round(Number(questionCount || 1)))),
    durationSec: Math.max(30, Math.min(1800, Math.round(Number(durationSec || 180)))),
    goldGoal: Math.max(0, Math.min(100000, Math.round(Number(goldGoal || 0)))),
    srsSyncEnabled: Boolean(srsSyncEnabled),
    status: 'lobby',
    startedAt: null,
    endedAt: null,
    pausedAt: null,
    pausedAccumMs: 0,
    leaderboard: [],
    feed: [],
    createdAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
  };

  const codeDoc = {
    code,
    classId,
    gameId,
    teacherUid,
    mode: gameDoc.mode,
    status: 'lobby',
    createdAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
  };

  const batch = store.writeBatch(store.db);
  batch.set(store.doc(store.db, 'classes', classId, 'liveGames', gameId), gameDoc);
  batch.set(store.doc(store.db, 'liveGameCodes', code), codeDoc);
  try {
    await batch.commit();
    return { ...gameDoc, createdAt: Date.now(), updatedAt: Date.now() };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `classes/${classId}/liveGames/${gameId}`);
    return null;
  }
}

export async function startLiveGame({ classId, gameId, code }) {
  const store = await getPilotStore();
  const batch = store.writeBatch(store.db);
  batch.update(store.doc(store.db, 'classes', classId, 'liveGames', gameId), {
    status: 'live',
    startedAt: store.serverTimestamp(),
    pausedAt: null,
    pausedAccumMs: 0,
    updatedAt: store.serverTimestamp(),
  });
  if (code) {
    batch.update(store.doc(store.db, 'liveGameCodes', normalizeLiveJoinCode(code)), {
      status: 'live',
      updatedAt: store.serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/liveGames/${gameId}`);
  }
}

export async function pauseLiveGame({ classId, gameId, code }) {
  const store = await getPilotStore();
  const batch = store.writeBatch(store.db);
  batch.update(store.doc(store.db, 'classes', classId, 'liveGames', gameId), {
    status: 'paused',
    pausedAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
  });
  if (code) {
    batch.update(store.doc(store.db, 'liveGameCodes', normalizeLiveJoinCode(code)), {
      status: 'paused',
      updatedAt: store.serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/liveGames/${gameId}`);
  }
}

export async function resumeLiveGame({ classId, gameId, code, game }) {
  const store = await getPilotStore();
  const pausedAtMs = timestampToMs(game?.pausedAt);
  const deltaPaused = pausedAtMs !== null ? Math.max(0, getLiveNowMs() - pausedAtMs) : 0;
  const nextPausedAccum = Math.min(3600000, Math.max(0, Math.round(Number(game?.pausedAccumMs || 0) + deltaPaused)));

  const batch = store.writeBatch(store.db);
  batch.update(store.doc(store.db, 'classes', classId, 'liveGames', gameId), {
    status: 'live',
    pausedAt: null,
    pausedAccumMs: nextPausedAccum,
    updatedAt: store.serverTimestamp(),
  });
  if (code) {
    batch.update(store.doc(store.db, 'liveGameCodes', normalizeLiveJoinCode(code)), {
      status: 'live',
      updatedAt: store.serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/liveGames/${gameId}`);
  }
}

export async function endLiveGame({
  classId,
  gameId,
  code,
  mode = 'gold-quest',
  players = null,
  cancelLobby = false,
} = {}) {
  const store = await getPilotStore();
  const cleanCode = code ? normalizeLiveJoinCode(code) : '';

  if (cancelLobby) {
    const batch = store.writeBatch(store.db);
    batch.delete(store.doc(store.db, 'classes', classId, 'liveGames', gameId));
    if (cleanCode) {
      batch.delete(store.doc(store.db, 'liveGameCodes', cleanCode));
    }
    try {
      await batch.commit();
    } catch (err) {
      store.handleFirestoreError(err, store.OperationType.DELETE, `classes/${classId}/liveGames/${gameId}`);
    }
    return;
  }

  let resolvedPlayers = Array.isArray(players) ? players : null;
  if (!resolvedPlayers) {
    resolvedPlayers = await loadLiveGamePlayers(classId, gameId);
  }
  const finalLeaderboard = buildLeaderboardSnapshot({ mode, players: resolvedPlayers });

  const batch = store.writeBatch(store.db);
  batch.update(store.doc(store.db, 'classes', classId, 'liveGames', gameId), {
    status: 'ended',
    endedAt: store.serverTimestamp(),
    pausedAt: null,
    leaderboard: finalLeaderboard,
    updatedAt: store.serverTimestamp(),
  });
  if (cleanCode) {
    batch.update(store.doc(store.db, 'liveGameCodes', cleanCode), {
      status: 'ended',
      updatedAt: store.serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/liveGames/${gameId}`);
  }
}

export async function kickLiveGamePlayer({ classId, gameId, studentUid }) {
  const store = await getPilotStore();
  try {
    await store.updateDoc(store.doc(store.db, 'classes', classId, 'liveGames', gameId, 'players', studentUid), {
      kicked: true,
      updatedAt: store.serverTimestamp(),
    });
  } catch (err) {
    store.handleFirestoreError(
      err,
      store.OperationType.UPDATE,
      `classes/${classId}/liveGames/${gameId}/players/${studentUid}`
    );
  }
}

export async function listClassLiveGames(classId) {
  if (!classId) return [];
  const store = await getPilotStore();
  try {
    const q = store.query(
      store.collection(store.db, 'classes', classId, 'liveGames'),
      store.limit(40)
    );
    const snap = await store.getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (timestampToMs(b.createdAt) || 0) - (timestampToMs(a.createdAt) || 0));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, `classes/${classId}/liveGames`);
    return [];
  }
}

export async function loadLiveGamePlayers(classId, gameId) {
  if (!classId || !gameId) return [];
  const store = await getPilotStore();
  try {
    const q = store.query(
      store.collection(store.db, 'classes', classId, 'liveGames', gameId, 'players'),
      store.limit(100)
    );
    const snap = await store.getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    store.handleFirestoreError(
      err,
      store.OperationType.LIST,
      `classes/${classId}/liveGames/${gameId}/players`
    );
    return [];
  }
}

export async function loadApprovedOverlaysForLiveGame(unitId = 'elements-and-compounds') {
  try {
    return await loadUnitApprovedBankOverlays(unitId);
  } catch {
    return [];
  }
}

/**
 * Teacher live room subscription:
 *  - Watches liveGames/{gameId}, players, and pending vault actions
 *  - Processes steal/swap actions atomically via runTransaction
 *  - Syncs throttled leaderboard snapshots back onto liveGames/{gameId}
 */
export function subscribeTeacherLiveGame({ classId, gameId, onState, onError } = {}) {
  let active = true;
  let unsubs = [];
  let currentGame = null;
  let currentPlayers = [];
  let syncTimer = null;
  let lastLeaderboardJson = '';
  const processingActions = new Set();
  let recentFeed = [];

  function emit() {
    if (!active || !currentGame) return;
    onState?.({
      game: currentGame,
      players: currentPlayers,
      leaderboard: buildLeaderboardSnapshot({ mode: currentGame.mode, players: currentPlayers }),
      feed: Array.isArray(currentGame.feed) ? currentGame.feed : recentFeed,
    });
  }

  async function flushLeaderboard(store) {
    syncTimer = null;
    if (!active || !currentGame || currentGame.status === 'ended') return;
    const nextBoard = buildLeaderboardSnapshot({ mode: currentGame.mode, players: currentPlayers });
    const nextJson = JSON.stringify(nextBoard);
    if (nextJson === lastLeaderboardJson) return;
    lastLeaderboardJson = nextJson;
    try {
      await store.updateDoc(store.doc(store.db, 'classes', classId, 'liveGames', gameId), {
        leaderboard: nextBoard,
        updatedAt: store.serverTimestamp(),
      });
    } catch {
      // Next tick or action will retry
    }
  }

  function scheduleLeaderboardSync(store) {
    if (!active || !currentGame || currentGame.status === 'ended') return;
    if (syncTimer) return;
    syncTimer = window.setTimeout(() => flushLeaderboard(store), 450);
  }

  async function resolvePendingAction(store, actionDoc) {
    const actionId = actionDoc.actionId || actionDoc.id;
    if (!actionId || processingActions.has(actionId)) return;
    processingActions.add(actionId);

    const gameRef = store.doc(store.db, 'classes', classId, 'liveGames', gameId);
    const actionRef = store.doc(store.db, 'classes', classId, 'liveGames', gameId, 'actions', actionId);
    const actorRef = store.doc(
      store.db,
      'classes',
      classId,
      'liveGames',
      gameId,
      'players',
      actionDoc.actorUid
    );
    const targetRef = store.doc(
      store.db,
      'classes',
      classId,
      'liveGames',
      gameId,
      'players',
      actionDoc.targetUid
    );

    try {
      await store.runTransaction(store.db, async (tx) => {
        const [aSnap, tSnap, actSnap] = await Promise.all([
          tx.get(actorRef),
          tx.get(targetRef),
          tx.get(actionRef),
        ]);
        if (!actSnap.exists() || actSnap.data()?.status !== 'pending') return;
        if (!aSnap.exists() || aSnap.data()?.kicked) {
          tx.update(actionRef, {
            status: 'skipped',
            resolvedAmount: 0,
            blockedBy: 'kicked',
            resolvedAt: store.serverTimestamp(),
          });
          return;
        }
        const actor = aSnap.data();
        const target = tSnap.exists() ? tSnap.data() : null;
        const nowMs = getLiveNowMs();
        const adj = computeVaultAdjustment({
          actionType: actionDoc.actionType,
          pct: actionDoc.pct,
          actorPlayer: actor,
          targetPlayer: target,
          nowMs,
          cooldownMs: SHIELD_COOLDOWN_MS,
        });

        let feedMsg = '';
        if (adj.status === 'applied' && tSnap.exists()) {
          const nextActorGold = Math.max(0, Math.round(Number(actor.gold || 0) + adj.actorDelta));
          const nextTargetGold = Math.max(0, Math.round(Number(target.gold || 0) + adj.targetDelta));
          tx.update(actorRef, {
            gold: nextActorGold,
            updatedAt: store.serverTimestamp(),
          });
          tx.update(targetRef, {
            gold: nextTargetGold,
            lastStolenFromMs: nowMs,
            shieldedUntilMs: adj.nextShieldedUntilMs,
            updatedAt: store.serverTimestamp(),
          });
          feedMsg =
            actionDoc.actionType === 'swap'
              ? `${actor.displayName} swapped vaults with ${target.displayName}!`
              : `${actor.displayName} stole ${adj.resolvedAmount} Gold from ${target.displayName}!`;
        } else if (adj.status === 'blocked' && tSnap.exists()) {
          if (adj.consumeTargetShield) {
            tx.update(targetRef, {
              shieldCount: Math.max(0, Number(target.shieldCount || 0) - 1),
              shieldedUntilMs: adj.nextShieldedUntilMs,
              updatedAt: store.serverTimestamp(),
            });
          }
          feedMsg =
            adj.blockedBy === 'shield'
              ? `${target.displayName}'s Lab Shield blocked ${actor.displayName}'s ${actionDoc.actionType}!`
              : `${target.displayName}'s vault cooldown deflected ${actor.displayName}!`;
        }

        tx.update(actionRef, {
          status: adj.status,
          resolvedAmount: adj.resolvedAmount,
          blockedBy: adj.blockedBy,
          resolvedAt: store.serverTimestamp(),
        });

        if (feedMsg && currentGame && currentGame.status !== 'ended') {
          const item = {
            id: actionId,
            kind: adj.status === 'blocked' ? 'shield' : actionDoc.actionType,
            text: feedMsg,
            atMs: nowMs,
          };
          recentFeed = [item, ...(Array.isArray(currentGame.feed) ? currentGame.feed : recentFeed)].slice(
            0,
            MAX_FEED_ENTRIES
          );
          tx.update(gameRef, {
            feed: recentFeed,
            updatedAt: store.serverTimestamp(),
          });
        }
      });
    } catch (err) {
      console.warn('Live game action resolution deferred:', err?.message || err);
    } finally {
      processingActions.delete(actionId);
    }
  }

  getPilotStore()
    .then((store) => {
      if (!active) return;

      const gameUnsub = store.onSnapshot(
        store.doc(store.db, 'classes', classId, 'liveGames', gameId),
        (snap) => {
          if (!active) return;
          currentGame = snap.exists() ? { id: snap.id, ...snap.data() } : null;
          if (!lastLeaderboardJson && Array.isArray(currentGame?.leaderboard)) {
            lastLeaderboardJson = JSON.stringify(currentGame.leaderboard);
          }
          if (Array.isArray(currentGame?.feed)) recentFeed = currentGame.feed;
          emit();
        },
        (err) => {
          if (active) onError?.(err);
        }
      );

      const playersUnsub = store.onSnapshot(
        store.query(
          store.collection(store.db, 'classes', classId, 'liveGames', gameId, 'players'),
          store.limit(100)
        ),
        (snap) => {
          if (!active) return;
          currentPlayers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          scheduleLeaderboardSync(store);
          emit();
        },
        (err) => {
          if (active) onError?.(err);
        }
      );

      const actionsUnsub = store.onSnapshot(
        store.query(
          store.collection(store.db, 'classes', classId, 'liveGames', gameId, 'actions'),
          store.where('status', '==', 'pending'),
          store.limit(30)
        ),
        (snap) => {
          if (!active) return;
          for (const d of snap.docs) {
            resolvePendingAction(store, { id: d.id, ...d.data() });
          }
        },
        (err) => {
          if (active) onError?.(err);
        }
      );

      unsubs = [gameUnsub, playersUnsub, actionsUnsub];
    })
    .catch((err) => {
      if (active) onError?.(err);
    });

  return () => {
    active = false;
    if (syncTimer) window.clearTimeout(syncTimer);
    for (const u of unsubs) {
      if (typeof u === 'function') u();
    }
    unsubs = [];
  };
}

export async function lookupLiveGameByCode(rawCode) {
  const cleanCode = normalizeLiveJoinCode(rawCode);
  if (!cleanCode || cleanCode.length < 4) {
    throw new Error('Enter a valid 6-character join code.');
  }
  const store = await getPilotStore();
  let codeSnap;
  try {
    codeSnap = await store.getDoc(store.doc(store.db, 'liveGameCodes', cleanCode));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.GET, `liveGameCodes/${cleanCode}`);
    return null;
  }
  if (!codeSnap.exists()) {
    throw new Error(`No live game found with code ${cleanCode}.`);
  }
  const codeData = codeSnap.data();
  if (codeData.status === 'ended') {
    throw new Error(`Match ${cleanCode} has already ended.`);
  }
  const { classId, gameId } = codeData;
  let gameSnap;
  try {
    gameSnap = await store.getDoc(store.doc(store.db, 'classes', classId, 'liveGames', gameId));
  } catch (err) {
    throw new Error(
      err?.code === 'permission-denied'
        ? 'That join code belongs to another class you are not enrolled in.'
        : err?.message || 'Could not open that live game.'
    );
  }
  if (!gameSnap.exists()) {
    throw new Error(`Match ${cleanCode} is no longer available.`);
  }
  const game = { id: gameSnap.id, ...gameSnap.data() };
  if (game.status === 'ended') {
    throw new Error(`Match ${cleanCode} has already ended.`);
  }
  return game;
}

export async function findActiveClassLiveGames(classes = []) {
  const list = Array.isArray(classes) ? classes.filter((c) => c?.classId || c?.id) : [];
  if (list.length === 0) return [];
  const store = await getPilotStore();
  const results = [];
  await Promise.all(
    list.map(async (cls) => {
      const classId = cls.classId || cls.id;
      try {
        const q = store.query(
          store.collection(store.db, 'classes', classId, 'liveGames'),
          store.where('status', 'in', ['lobby', 'live', 'paused']),
          store.limit(5)
        );
        const snap = await store.getDocs(q);
        for (const d of snap.docs) {
          results.push({
            id: d.id,
            className: cls.className || cls.name || classId,
            ...d.data(),
          });
        }
      } catch {
        // Ignore classes where query fails cleanly
      }
    })
  );
  results.sort((a, b) => (timestampToMs(b.createdAt) || 0) - (timestampToMs(a.createdAt) || 0));
  return results;
}

export async function joinLiveGame({
  classId,
  gameId,
  studentUid,
  displayName,
  avatarId = 'atom',
  selectedArcadeGameId = '',
} = {}) {
  const store = await getPilotStore();
  const playerRef = store.doc(store.db, 'classes', classId, 'liveGames', gameId, 'players', studentUid);
  const path = `classes/${classId}/liveGames/${gameId}/players/${studentUid}`;
  try {
    const existing = await store.getDoc(playerRef);
    if (existing.exists()) {
      const data = existing.data();
      if (data.kicked) {
        throw new Error('You were removed from this live game room by the teacher.');
      }
      if (avatarId && data.avatarId !== avatarId) {
        await store.updateDoc(playerRef, {
          avatarId: String(avatarId).slice(0, 32),
          ...(selectedArcadeGameId ? { selectedArcadeGameId: String(selectedArcadeGameId).slice(0, 40) } : {}),
          updatedAt: store.serverTimestamp(),
        });
        return { ...data, avatarId };
      }
      return data;
    }
    const payload = {
      studentUid,
      classId,
      gameId,
      displayName: String(displayName || 'Student').trim().slice(0, 120) || 'Student',
      avatarId: String(avatarId || 'atom').slice(0, 32),
      gold: 0,
      arcadeScore: 0,
      correctCount: 0,
      answeredCount: 0,
      streak: 0,
      bestStreak: 0,
      shieldCount: 0,
      shieldedUntilMs: 0,
      lastStolenFromMs: 0,
      srsSynced: false,
      kicked: false,
      selectedArcadeGameId: String(selectedArcadeGameId || '').slice(0, 40),
      itemOutcomes: {},
      joinedAt: store.serverTimestamp(),
      updatedAt: store.serverTimestamp(),
    };
    await store.setDoc(playerRef, payload);
    return payload;
  } catch (err) {
    if (err?.code === 'permission-denied') {
      store.handleFirestoreError(err, store.OperationType.WRITE, path);
    }
    throw err;
  }
}

export async function updateLivePlayerLobbyPrefs({
  classId,
  gameId,
  studentUid,
  avatarId,
  selectedArcadeGameId,
} = {}) {
  const store = await getPilotStore();
  const playerRef = store.doc(store.db, 'classes', classId, 'liveGames', gameId, 'players', studentUid);
  const patch = { updatedAt: store.serverTimestamp() };
  if (avatarId) patch.avatarId = String(avatarId).slice(0, 32);
  if (typeof selectedArcadeGameId === 'string') {
    patch.selectedArcadeGameId = selectedArcadeGameId.slice(0, 40);
  }
  try {
    await store.updateDoc(playerRef, patch);
  } catch (err) {
    store.handleFirestoreError(
      err,
      store.OperationType.UPDATE,
      `classes/${classId}/liveGames/${gameId}/players/${studentUid}`
    );
  }
}

export function subscribeStudentLiveGame({ classId, gameId, studentUid, onState, onError } = {}) {
  let active = true;
  let unsubs = [];
  let gameDoc = null;
  let playerDoc = null;

  function emit() {
    if (!active || !gameDoc) return;
    onState?.({
      game: gameDoc,
      player: playerDoc,
    });
  }

  getPilotStore()
    .then((store) => {
      if (!active) return;

      const gameUnsub = store.onSnapshot(
        store.doc(store.db, 'classes', classId, 'liveGames', gameId),
        (snap) => {
          if (!active) return;
          gameDoc = snap.exists() ? { id: snap.id, ...snap.data() } : null;
          emit();
        },
        (err) => {
          if (active) onError?.(err);
        }
      );

      const playerUnsub = store.onSnapshot(
        store.doc(store.db, 'classes', classId, 'liveGames', gameId, 'players', studentUid),
        (snap) => {
          if (!active) return;
          playerDoc = snap.exists() ? { id: snap.id, ...snap.data() } : null;
          emit();
        },
        (err) => {
          if (active) onError?.(err);
        }
      );

      unsubs = [gameUnsub, playerUnsub];
    })
    .catch((err) => {
      if (active) onError?.(err);
    });

  return () => {
    active = false;
    for (const u of unsubs) {
      if (typeof u === 'function') u();
    }
    unsubs = [];
  };
}

export async function submitLivePlayerProgress({
  classId,
  gameId,
  studentUid,
  deltaGold = 0,
  nextArcadeScore = null,
  nextShieldCount = null,
  answeredDelta = 0,
  correctDelta = 0,
  isCorrect = null,
  itemId = '',
} = {}) {
  const store = await getPilotStore();
  const playerRef = store.doc(store.db, 'classes', classId, 'liveGames', gameId, 'players', studentUid);
  const path = `classes/${classId}/liveGames/${gameId}/players/${studentUid}`;

  try {
    return await store.runTransaction(store.db, async (tx) => {
      const snap = await tx.get(playerRef);
      if (!snap.exists()) throw new Error('Player record not found.');
      const prev = snap.data();
      if (prev.kicked) throw new Error('You have been removed from this room.');

      const nextAnswered = Math.min(5000, Math.max(0, Number(prev.answeredCount || 0) + Math.max(0, answeredDelta)));
      const nextCorrect = Math.min(nextAnswered, Math.max(0, Number(prev.correctCount || 0) + Math.max(0, correctDelta)));
      let nextStreak = Number(prev.streak || 0);
      if (isCorrect === true) nextStreak += 1;
      else if (isCorrect === false) nextStreak = 0;
      const nextBestStreak = Math.max(Number(prev.bestStreak || 0), nextStreak);

      const nextGold = Math.max(0, Math.min(10000000, Math.round(Number(prev.gold || 0) + Number(deltaGold || 0))));
      const nextArcade =
        nextArcadeScore !== null && nextArcadeScore !== undefined
          ? Math.max(0, Math.min(10000000, Math.round(Number(nextArcadeScore))))
          : Number(prev.arcadeScore || 0);
      const resolvedShields =
        nextShieldCount !== null && nextShieldCount !== undefined
          ? Math.max(0, Math.min(20, Math.round(Number(nextShieldCount))))
          : Number(prev.shieldCount || 0);

      const nextOutcomes = { ...(prev.itemOutcomes || {}) };
      if (itemId && answeredDelta > 0 && (Object.keys(nextOutcomes).length < 200 || itemId in nextOutcomes)) {
        const curOutcome = nextOutcomes[itemId] || { attempts: 0, correct: 0 };
        nextOutcomes[itemId] = {
          attempts: Math.max(0, Number(curOutcome.attempts || 0) + Math.max(0, answeredDelta)),
          correct: Math.max(0, Number(curOutcome.correct || 0) + Math.max(0, correctDelta)),
          lastCorrect: typeof isCorrect === 'boolean' ? isCorrect : Boolean(correctDelta > 0),
        };
      }

      const patch = {
        gold: nextGold,
        arcadeScore: nextArcade,
        answeredCount: nextAnswered,
        correctCount: nextCorrect,
        streak: nextStreak,
        bestStreak: nextBestStreak,
        shieldCount: resolvedShields,
        itemOutcomes: nextOutcomes,
        updatedAt: store.serverTimestamp(),
      };
      tx.update(playerRef, patch);
      return { ...prev, ...patch };
    });
  } catch (err) {
    if (err?.code === 'permission-denied') {
      store.handleFirestoreError(err, store.OperationType.UPDATE, path);
    }
    throw err;
  }
}

export async function submitVaultAction({
  classId,
  gameId,
  actorUid,
  actorName,
  targetUid,
  targetName,
  actionType = 'steal',
  pct = 20,
} = {}) {
  const store = await getPilotStore();
  const actionId = makeActionId(actorUid);
  const path = `classes/${classId}/liveGames/${gameId}/actions/${actionId}`;
  const payload = {
    actionId,
    classId,
    gameId,
    actorUid,
    actorName: String(actorName || 'Student').trim().slice(0, 120) || 'Student',
    targetUid,
    targetName: String(targetName || 'Classmate').trim().slice(0, 120) || 'Classmate',
    actionType: actionType === 'swap' ? 'swap' : 'steal',
    pct: Math.max(0, Math.min(100, Math.round(Number(pct || 0)))),
    status: 'pending',
    resolvedAmount: 0,
    blockedBy: 'none',
    createdAt: store.serverTimestamp(),
    resolvedAt: null,
  };
  try {
    await store.setDoc(store.doc(store.db, 'classes', classId, 'liveGames', gameId, 'actions', actionId), payload);
    return payload;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
    return null;
  }
}

/**
 * Fold a student's completed live-game item outcomes into their Spaced Practice progress
 * in a single end-of-match write (strictly matching firestore.rules `isValidPracticeProgress`).
 * Caps updates to at most 1 SRS transition per unique item per match so same-session repeats
 * cannot skip inter-day spacing and inflate Mastery.
 */
export async function syncLiveSessionToSrs({
  classId,
  gameId,
  studentUid,
  displayName,
  itemOutcomes = {},
  itemsById = new Map(),
  mode = 'game',
  gameTitle = 'Live Classroom Game',
  bestStreak = 0,
  score = 0,
  nowMs = getLiveNowMs(),
} = {}) {
  if (!classId || !studentUid || !itemOutcomes || typeof itemOutcomes !== 'object') {
    return { synced: false, itemsUpdated: 0 };
  }
  const itemLookup =
    itemsById instanceof Map ? itemsById : new Map(Object.entries(itemsById || {}));
  const entries = Object.entries(itemOutcomes).filter(([, v]) => Number(v?.attempts || 0) > 0);
  if (entries.length === 0) {
    return { synced: false, itemsUpdated: 0 };
  }

  let existingProgress = null;
  try {
    existingProgress = await loadStudentPracticeProgress(classId, studentUid);
  } catch {
    return { synced: false, itemsUpdated: 0 };
  }

  let workingProgress = existingProgress;
  let totalAnswered = 0;
  let totalCorrect = 0;
  let syncedCorrectCount = 0;
  let itemsUpdated = 0;

  for (const [itemId, stats] of entries) {
    const item = itemLookup.get(itemId);
    if (!item || item.kind === 'written_synthesis') continue;
    const attempts = Math.min(20, Math.max(0, Math.round(Number(stats.attempts || 0))));
    const correct = Math.min(attempts, Math.max(0, Math.round(Number(stats.correct || 0))));
    const wrong = attempts - correct;
    if (attempts <= 0) continue;

    itemsUpdated += 1;
    totalAnswered += attempts;
    totalCorrect += correct;

    const effectiveCorrect =
      typeof stats.lastCorrect === 'boolean'
        ? stats.lastCorrect && correct * 2 >= attempts
        : wrong === 0 && correct > 0;
    if (effectiveCorrect) syncedCorrectCount += 1;

    const res = applyPracticeReviewUpdate({
      classId,
      studentUid,
      displayName,
      existingProgress: workingProgress,
      item,
      isCorrect: effectiveCorrect,
      misconceptionId: effectiveCorrect ? null : (item.misconceptionId || null),
      mode: mode === 'game' ? 'game' : 'plain',
      nowMs,
    });
    workingProgress = res.progress;
  }

  if (itemsUpdated === 0 || !workingProgress) {
    return { synced: false, itemsUpdated: 0 };
  }

  const finalProgress = applyPracticeSessionSummaryUpdate({
    classId,
    studentUid,
    displayName,
    existingProgress: workingProgress,
    mode: 'game',
    gameId: 'live-game',
    gameTitle: String(gameTitle || 'Live Classroom Game').slice(0, 80),
    scienceAnswered: itemsUpdated,
    scienceCorrect: syncedCorrectCount,
    freePlayAnswered: 0,
    freePlayCorrect: 0,
    gameScore: Math.max(0, Math.min(100000, Math.round(Number(score || 0)))),
    bonusPoints: 0,
    bestStreak: Math.max(0, Math.min(200, Math.round(Number(bestStreak || 0)))),
    avgResponseMs: 0,
    nowMs,
  });

  const store = await getPilotStore();
  try {
    await store.setDoc(
      store.doc(store.db, 'classes', classId, 'practiceProgress', studentUid),
      {
        ...finalProgress,
        updatedAt: store.serverTimestamp(),
      }
    );
    if (gameId) {
      await store.updateDoc(
        store.doc(store.db, 'classes', classId, 'liveGames', gameId, 'players', studentUid),
        {
          srsSynced: true,
          updatedAt: store.serverTimestamp(),
        }
      ).catch(() => {});
    }
    return { synced: true, itemsUpdated, totalAnswered, totalCorrect };
  } catch (err) {
    if (err?.code === 'permission-denied') {
      return { synced: false, itemsUpdated: 0 };
    }
    throw err;
  }
}
