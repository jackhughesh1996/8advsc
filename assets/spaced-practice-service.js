/**
 * Phase 5: Firestore Service Layer for Spaced Practice
 *
 * Collections under existing class RBAC hierarchy:
 *  - classes/{classId}/practiceConfig/settings      (teacher-managed bank config)
 *  - classes/{classId}/practiceProgress/{studentUid} (per-student cross-device scheduler + separated metrics)
 */

import { syncServerClock } from './pilot-service.js';
import {
  resolveClassPracticeBank,
  scheduleCardReview,
  toDayKey,
} from './spaced-practice-engine.js';
import { loadUnitApprovedBankOverlays } from './question-bank-service.js';

let storePromise = null;
async function getPilotStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

function timestampToMs(val) {
  if (val == null) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val instanceof Date && Number.isFinite(val.getTime())) return val.getTime();
  if (typeof val.toMillis === 'function') {
    const ms = val.toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof val.toDate === 'function') {
    const ms = val.toDate().getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof val.__ts === 'number' && Number.isFinite(val.__ts)) return val.__ts;
  if (typeof val.seconds === 'number' && Number.isFinite(val.seconds)) {
    return val.seconds * 1000 + Math.floor(Number(val.nanoseconds || 0) / 1e6);
  }
  return null;
}

export async function getPracticeNowMs(uid) {
  if (!uid) return Date.now();
  try {
    const syncedAt = await syncServerClock(uid);
    const ms = timestampToMs(syncedAt);
    if (ms !== null) return ms;
  } catch {
    // Fall back to local clock if clockSync is momentarily unavailable
  }
  return Date.now();
}

export function createEmptyPracticeProgress({ classId, studentUid, displayName = 'Student' }) {
  return {
    classId,
    studentUid,
    displayName: String(displayName || 'Student').trim().slice(0, 120) || 'Student',
    cards: {},
    misconceptionCounts: {},
    scienceStats: {
      totalAnswered: 0,
      totalCorrect: 0,
      plainAnswered: 0,
      plainCorrect: 0,
      gameAnswered: 0,
      gameCorrect: 0,
      activeDaysCount: 0,
      lastActiveDayKey: '',
    },
    gameStats: {
      gamesPlayed: 0,
      bestScore: 0,
      lastScore: 0,
      bestStreak: 0,
      totalBonusPoints: 0,
      avgResponseMs: 0,
      lastGameAtMs: null,
    },
    recentRuns: [],
  };
}

export async function loadClassPracticeConfig(classId) {
  if (!classId) return null;
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceConfig/settings`;
  try {
    const snap = await store.getDoc(store.doc(store.db, 'classes', classId, 'practiceConfig', 'settings'));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    // Missing config or temporary error degrades cleanly to the shared default bank
    if (err?.code === 'permission-denied') {
      store.handleFirestoreError(err, store.OperationType.GET, path);
    }
    return null;
  }
}

export async function saveClassPracticeConfig({ classId, enabled = true, enabledSkillIds = [], customItems = [], updatedByUid }) {
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceConfig/settings`;
  const cleanSkills = Array.isArray(enabledSkillIds)
    ? enabledSkillIds
        .map((s) => String(s || '').trim())
        .filter((s) => /^[a-zA-Z0-9_-]{1,64}$/.test(s))
        .slice(0, 30)
    : [];
  const cleanCustom = Array.isArray(customItems)
    ? customItems
        .slice(0, 40)
        .filter((it) => it && String(it.prompt || '').trim() && Array.isArray(it.options) && it.options.length >= 2)
        .map((it, idx) => {
          const opts = it.options.slice(0, 6).map((o) => String(o || '').trim().slice(0, 240)).filter(Boolean);
          const correctOptionIndex = Math.max(0, Math.min(opts.length - 1, Number.parseInt(String(it.correctOptionIndex ?? 0), 10) || 0));
          return {
            itemId: /^[a-zA-Z0-9_-]{1,40}$/.test(String(it.itemId || '')) ? String(it.itemId) : `custom_${idx + 1}`,
            skillId: /^[a-zA-Z0-9_-]{1,64}$/.test(String(it.skillId || '')) ? String(it.skillId) : 'l1-particles',
            tier: Math.max(1, Math.min(3, Number.parseInt(String(it.tier || 1), 10) || 1)),
            kind: 'static_mcq',
            prompt: String(it.prompt).trim().slice(0, 800),
            options: opts,
            correctOptionIndex,
          };
        })
    : [];

  const payload = {
    classId,
    enabled: Boolean(enabled),
    enabledSkillIds: cleanSkills,
    customItems: cleanCustom,
    updatedByUid,
    updatedAt: store.serverTimestamp(),
  };

  try {
    await store.setDoc(store.doc(store.db, 'classes', classId, 'practiceConfig', 'settings'), payload);
    return payload;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
    return null;
  }
}

export async function loadStudentPracticeProgress(classId, studentUid) {
  if (!classId || !studentUid) return null;
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceProgress/${studentUid}`;
  try {
    const snap = await store.getDoc(store.doc(store.db, 'classes', classId, 'practiceProgress', studentUid));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.GET, path);
    return null;
  }
}

export async function listClassPracticeProgress(classId) {
  if (!classId) return [];
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceProgress`;
  try {
    const q = store.query(
      store.collection(store.db, 'classes', classId, 'practiceProgress'),
      store.limit(150)
    );
    const snap = await store.getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, path);
    return [];
  }
}

/**
 * Apply one answered item to an in-memory progress document and persist it to Firestore.
 * Keeps documents compact (cards <= 120, misconceptions <= 60, recentRuns <= 15).
 */
export async function recordPracticeReview({
  classId,
  studentUid,
  displayName,
  existingProgress,
  item,
  isCorrect,
  misconceptionId = null,
  mode = 'plain',
  nowMs = Date.now(),
}) {
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceProgress/${studentUid}`;
  const base = existingProgress
    ? {
        ...createEmptyPracticeProgress({ classId, studentUid, displayName }),
        ...existingProgress,
        cards: { ...(existingProgress.cards || {}) },
        misconceptionCounts: { ...(existingProgress.misconceptionCounts || {}) },
        scienceStats: {
          ...createEmptyPracticeProgress({ classId, studentUid, displayName }).scienceStats,
          ...(existingProgress.scienceStats || {}),
        },
        gameStats: {
          ...createEmptyPracticeProgress({ classId, studentUid, displayName }).gameStats,
          ...(existingProgress.gameStats || {}),
        },
        recentRuns: Array.isArray(existingProgress.recentRuns) ? [...existingProgress.recentRuns] : [],
      }
    : createEmptyPracticeProgress({ classId, studentUid, displayName });

  const cleanMode = mode === 'game' ? 'game' : 'plain';
  const prevCard = base.cards[item.itemId] || null;
  const nextCard = scheduleCardReview(prevCard, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect,
    nowMs,
    mode: cleanMode,
  });

  base.cards[item.itemId] = nextCard;
  // Enforce bounded card map (<= 120)
  const cardKeys = Object.keys(base.cards);
  if (cardKeys.length > 120) {
    const oldest = cardKeys
      .sort((a, b) => Number(base.cards[a]?.lastReviewedAtMs || 0) - Number(base.cards[b]?.lastReviewedAtMs || 0))
      .slice(0, cardKeys.length - 120);
    for (const k of oldest) delete base.cards[k];
  }

  if (!isCorrect && misconceptionId && /^[a-zA-Z0-9_-]{1,64}$/.test(misconceptionId)) {
    const cur = Number(base.misconceptionCounts[misconceptionId] || 0);
    if (Object.keys(base.misconceptionCounts).length < 60 || misconceptionId in base.misconceptionCounts) {
      base.misconceptionCounts[misconceptionId] = Math.min(1000, cur + 1);
    }
  }

  const dayKey = toDayKey(nowMs);
  const sci = base.scienceStats;
  sci.totalAnswered = Number(sci.totalAnswered || 0) + 1;
  sci.totalCorrect = Number(sci.totalCorrect || 0) + (isCorrect ? 1 : 0);
  if (cleanMode === 'game') {
    sci.gameAnswered = Number(sci.gameAnswered || 0) + 1;
    sci.gameCorrect = Number(sci.gameCorrect || 0) + (isCorrect ? 1 : 0);
  } else {
    sci.plainAnswered = Number(sci.plainAnswered || 0) + 1;
    sci.plainCorrect = Number(sci.plainCorrect || 0) + (isCorrect ? 1 : 0);
  }
  if (sci.lastActiveDayKey !== dayKey) {
    sci.activeDaysCount = Number(sci.activeDaysCount || 0) + 1;
    sci.lastActiveDayKey = dayKey;
  }

  const cleanPayload = {
    classId,
    studentUid,
    displayName: String(displayName || base.displayName || 'Student').trim().slice(0, 120) || 'Student',
    cards: base.cards,
    misconceptionCounts: base.misconceptionCounts,
    scienceStats: sci,
    gameStats: base.gameStats,
    recentRuns: base.recentRuns.slice(0, 15),
    updatedAt: store.serverTimestamp(),
  };

  try {
    await store.setDoc(
      store.doc(store.db, 'classes', classId, 'practiceProgress', studentUid),
      cleanPayload
    );
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }

  return { progress: cleanPayload, nextCard };
}

/**
 * Finalize a completed plain or game session, recording separated game metrics
 * (score, best streak, speed bonus, response pace) without altering science accuracy.
 */
export async function recordPracticeSessionSummary({
  classId,
  studentUid,
  displayName,
  existingProgress,
  mode = 'plain',
  scienceAnswered = 0,
  scienceCorrect = 0,
  gameScore = 0,
  bonusPoints = 0,
  bestStreak = 0,
  avgResponseMs = 0,
  nowMs = Date.now(),
}) {
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceProgress/${studentUid}`;
  const base = existingProgress
    ? {
        ...createEmptyPracticeProgress({ classId, studentUid, displayName }),
        ...existingProgress,
        cards: { ...(existingProgress.cards || {}) },
        misconceptionCounts: { ...(existingProgress.misconceptionCounts || {}) },
        scienceStats: {
          ...createEmptyPracticeProgress({ classId, studentUid, displayName }).scienceStats,
          ...(existingProgress.scienceStats || {}),
        },
        gameStats: {
          ...createEmptyPracticeProgress({ classId, studentUid, displayName }).gameStats,
          ...(existingProgress.gameStats || {}),
        },
        recentRuns: Array.isArray(existingProgress.recentRuns) ? [...existingProgress.recentRuns] : [],
      }
    : createEmptyPracticeProgress({ classId, studentUid, displayName });

  const cleanMode = mode === 'game' ? 'game' : 'plain';
  const cleanScore = Math.max(0, Math.min(100000, Math.round(Number(gameScore || 0))));
  const cleanBonus = Math.max(0, Math.min(100000, Math.round(Number(bonusPoints || 0))));
  const cleanStreak = Math.max(0, Math.min(200, Math.round(Number(bestStreak || 0))));
  const cleanAvgMs = Math.max(0, Math.min(600000, Math.round(Number(avgResponseMs || 0))));

  if (cleanMode === 'game') {
    const g = base.gameStats;
    const prevGames = Number(g.gamesPlayed || 0);
    const prevAvg = Number(g.avgResponseMs || 0);
    g.gamesPlayed = prevGames + 1;
    g.lastScore = cleanScore;
    g.bestScore = Math.max(Number(g.bestScore || 0), cleanScore);
    g.bestStreak = Math.max(Number(g.bestStreak || 0), cleanStreak);
    g.totalBonusPoints = Number(g.totalBonusPoints || 0) + cleanBonus;
    g.avgResponseMs = cleanAvgMs > 0
      ? Math.round((prevAvg * prevGames + cleanAvgMs) / (prevGames + 1))
      : prevAvg;
    g.lastGameAtMs = nowMs;
  }

  const runEntry = {
    runId: `run_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    mode: cleanMode,
    finishedAtMs: nowMs,
    scienceAnswered: Math.max(0, Math.min(200, Math.round(Number(scienceAnswered || 0)))),
    scienceCorrect: Math.max(0, Math.min(200, Math.round(Number(scienceCorrect || 0)))),
    gameScore: cleanMode === 'game' ? cleanScore : 0,
    bestStreak: cleanMode === 'game' ? cleanStreak : 0,
    avgResponseMs: cleanAvgMs,
  };

  base.recentRuns = [runEntry, ...base.recentRuns].slice(0, 15);

  const cleanPayload = {
    classId,
    studentUid,
    displayName: String(displayName || base.displayName || 'Student').trim().slice(0, 120) || 'Student',
    cards: base.cards,
    misconceptionCounts: base.misconceptionCounts,
    scienceStats: base.scienceStats,
    gameStats: base.gameStats,
    recentRuns: base.recentRuns,
    updatedAt: store.serverTimestamp(),
  };

  try {
    await store.setDoc(
      store.doc(store.db, 'classes', classId, 'practiceProgress', studentUid),
      cleanPayload
    );
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }

  return cleanPayload;
}

export async function loadPracticeWorkspaceForStudent(classId, studentUid) {
  const [config, progress, approvedOverlays] = await Promise.all([
    loadClassPracticeConfig(classId),
    loadStudentPracticeProgress(classId, studentUid),
    loadUnitApprovedBankOverlays('elements-and-compounds'),
  ]);
  const bank = resolveClassPracticeBank(config, { approvedOverlays });
  return { config, bank, progress };
}
