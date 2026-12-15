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
  createEmptyPracticeProgress,
  applyPracticeReviewUpdate,
  applyPracticeSessionSummaryUpdate,
} from './spaced-practice-engine.js';
import { loadUnitApprovedBankOverlays } from './question-bank-service.js';

export { createEmptyPracticeProgress };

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
        .slice(0, 80)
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
  reviewSnapshot = null,
  bank = null,
}) {
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceProgress/${studentUid}`;
  const { progress, nextCard, progressionDelta } = applyPracticeReviewUpdate({
    classId,
    studentUid,
    displayName,
    existingProgress,
    item,
    isCorrect,
    misconceptionId,
    mode,
    nowMs,
    reviewSnapshot,
    bank,
  });

  const cleanPayload = {
    ...progress,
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

  return { progress: cleanPayload, nextCard, progressionDelta };
}

/**
 * Persist updated student progression (credits, unlocks, equipped items, badges) to Firestore.
 */
export async function saveStudentPracticeProgression({
  classId,
  studentUid,
  displayName,
  progress,
}) {
  if (!classId || !studentUid || !progress) return progress || null;
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceProgress/${studentUid}`;
  const cleanPayload = {
    ...progress,
    classId,
    studentUid,
    displayName: String(displayName || progress.displayName || 'Student').trim().slice(0, 120) || 'Student',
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
  gameId = '',
  gameTitle = '',
  scienceAnswered = 0,
  scienceCorrect = 0,
  freePlayAnswered = 0,
  freePlayCorrect = 0,
  gameScore = 0,
  bonusPoints = 0,
  bestStreak = 0,
  avgResponseMs = 0,
  nowMs = Date.now(),
}) {
  const store = await getPilotStore();
  const path = `classes/${classId}/practiceProgress/${studentUid}`;
  const progress = applyPracticeSessionSummaryUpdate({
    classId,
    studentUid,
    displayName,
    existingProgress,
    mode,
    gameId,
    gameTitle,
    scienceAnswered,
    scienceCorrect,
    freePlayAnswered,
    freePlayCorrect,
    gameScore,
    bonusPoints,
    bestStreak,
    avgResponseMs,
    nowMs,
  });

  const cleanPayload = {
    ...progress,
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
