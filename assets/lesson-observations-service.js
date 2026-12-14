// @ts-check
import {
  SOC_REPORT_CRITERIA,
  VALID_REPORT_PERIOD_IDS,
  normalizeReportLevel,
  sanitizeLessonLogId,
} from './reporting-rubric.js';

/** @type {Promise<any> | null} */
let storePromise = null;
async function getPilotStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

const CACHE_TTL_MS = 30_000;
const logsCache = new Map();
const logsInFlight = new Map();
const draftsCache = new Map();
const draftsInFlight = new Map();

export function invalidateObservationCaches(classId = null) {
  if (classId) {
    logsCache.delete(classId);
    logsInFlight.delete(classId);
    for (const key of draftsCache.keys()) {
      if (key.startsWith(`${classId}__`)) draftsCache.delete(key);
    }
    for (const key of draftsInFlight.keys()) {
      if (key.startsWith(`${classId}__`)) draftsInFlight.delete(key);
    }
    return;
  }
  logsCache.clear();
  logsInFlight.clear();
  draftsCache.clear();
  draftsInFlight.clear();
}

/** @param {any} err */
function isPermissionDenied(err) {
  const code = String(err?.code || err?.message || '').toLowerCase();
  return code.includes('permission-denied') || code.includes('permission_denied') || code.includes('missing or insufficient permissions');
}

/** @param {unknown} str */
function isSafeDate(str) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(str || '').trim());
}

/**
 * Sanitize an observation log payload strictly matching firebase-blueprint.json & firestore.rules.
 * @param {string} classId
 * @param {any} raw
 */
export function sanitizeLessonObservationLog(classId, raw) {
  const slotKey = String(raw?.slotKey || '').trim().slice(0, 96) || 'session';
  const logId = sanitizeLessonLogId(raw?.logId || slotKey);
  const date = isSafeDate(raw?.date) ? String(raw.date).trim() : new Date().toISOString().slice(0, 10);
  const termId = String(raw?.termId || 't1').trim().slice(0, 24) || 't1';
  const unitId = String(raw?.unitId || '').trim().slice(0, 64);
  const itemId = String(raw?.itemId || '').trim().slice(0, 64);
  const lessonTitle = String(raw?.lessonTitle || 'Class session').trim().slice(0, 180) || 'Class session';
  const baselineLevel = normalizeReportLevel(raw?.baselineLevel) || 3;
  const classNote = String(raw?.classNote || '').trim().slice(0, 600);

  /** @type {Record<string, any>} */
  const entries = {};
  const rawEntries = raw?.entries && typeof raw.entries === 'object' ? raw.entries : {};
  for (const [uidRaw, val] of Object.entries(rawEntries)) {
    const uid = String(uidRaw || '').trim().slice(0, 64);
    if (!uid || !val || typeof val !== 'object') continue;
    const absent = Boolean(val.absent);
    /** @type {Record<string, any>} */
    const cleanEntry = {
      absent,
      note: String(val.note || '').trim().slice(0, 400),
    };
    for (const crit of SOC_REPORT_CRITERIA) {
      cleanEntry[crit.key] = absent ? null : normalizeReportLevel(val[crit.key]);
    }
    entries[uid] = cleanEntry;
    if (Object.keys(entries).length >= 60) break;
  }

  return {
    logId,
    classId: String(classId).trim().slice(0, 64),
    slotKey,
    date,
    termId,
    unitId,
    itemId,
    lessonTitle,
    baselineLevel,
    classNote,
    entries,
  };
}

/**
 * Sanitize a Mid-Semester Report draft payload strictly matching firebase-blueprint.json & firestore.rules.
 * @param {string} classId
 * @param {string} periodId
 * @param {any} raw
 */
export function sanitizeClassReportDraft(classId, periodId, raw) {
  const safePeriod = VALID_REPORT_PERIOD_IDS.includes(periodId) ? periodId : 'sem1';
  /** @type {Record<string, any>} */
  const students = {};
  const rawStudents = raw?.students && typeof raw.students === 'object' ? raw.students : {};

  for (const [uidRaw, val] of Object.entries(rawStudents)) {
    const uid = String(uidRaw || '').trim().slice(0, 64);
    if (!uid || !val || typeof val !== 'object') continue;
    /** @type {Record<string, number>} */
    const overrides = {};
    const rawOverrides = val.overrides && typeof val.overrides === 'object' ? val.overrides : {};
    for (const crit of SOC_REPORT_CRITERIA) {
      const lvl = normalizeReportLevel(rawOverrides[crit.key]);
      if (lvl !== null) {
        overrides[crit.key] = lvl;
      }
    }
    students[uid] = {
      overrides,
      comment: String(val.comment || '').trim().slice(0, 1200),
      finalised: Boolean(val.finalised),
    };
    if (Object.keys(students).length >= 60) break;
  }

  return {
    periodId: safePeriod,
    classId: String(classId).trim().slice(0, 64),
    students,
  };
}

/**
 * Load all teacher-private lesson observation logs for a class (`/classes/{classId}/lessonLogs`).
 * @param {string} classId
 * @param {{ forceRefresh?: boolean }} [opts]
 * @returns {Promise<Array<any>>}
 */
export async function loadClassLessonLogs(classId, opts = {}) {
  if (!classId) return [];
  if (!opts.forceRefresh) {
    const cached = logsCache.get(classId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }
    if (logsInFlight.has(classId)) {
      return logsInFlight.get(classId);
    }
  }

  const req = (async () => {
    const store = await getPilotStore();
    const path = `classes/${classId}/lessonLogs`;
    try {
      const snap = await store.getDocs(
        store.query(store.collection(store.db, 'classes', classId, 'lessonLogs'), store.limit(200))
      );
      const list = snap.docs
        .map((/** @type {any} */ d) => sanitizeLessonObservationLog(classId, { ...d.data(), logId: d.id }))
        .sort((/** @type {any} */ a, /** @type {any} */ b) => String(b.date || '').localeCompare(String(a.date || '')));
      logsCache.set(classId, { at: Date.now(), value: list });
      return list;
    } catch (err) {
      if (isPermissionDenied(err)) {
        store.handleFirestoreError(err, store.OperationType.LIST, path);
      }
      throw err;
    } finally {
      logsInFlight.delete(classId);
    }
  })();

  logsInFlight.set(classId, req);
  return req;
}

/**
 * Save (create or update) a teacher-private lesson observation log (`/classes/{classId}/lessonLogs/{logId}`).
 * @param {{ classId: string, log: any, updatedByUid: string }} opts
 */
export async function saveLessonObservationLog({ classId, log, updatedByUid }) {
  const store = await getPilotStore();
  const clean = sanitizeLessonObservationLog(classId, log);
  const path = `classes/${classId}/lessonLogs/${clean.logId}`;
  try {
    await store.setDoc(store.doc(store.db, 'classes', classId, 'lessonLogs', clean.logId), {
      ...clean,
      updatedByUid,
      updatedAt: store.serverTimestamp(),
    });
    logsCache.delete(classId);
    return clean;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }
}

/**
 * Delete a teacher-private lesson observation log (`/classes/{classId}/lessonLogs/{logId}`).
 * @param {{ classId: string, logId: string }} opts
 */
export async function deleteLessonObservationLog({ classId, logId }) {
  const store = await getPilotStore();
  const safeId = sanitizeLessonLogId(logId);
  const path = `classes/${classId}/lessonLogs/${safeId}`;
  try {
    await store.deleteDoc(store.doc(store.db, 'classes', classId, 'lessonLogs', safeId));
    logsCache.delete(classId);
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.DELETE, path);
  }
}

/**
 * Load a class's teacher-private report draft (`/classes/{classId}/reportDrafts/{periodId}`).
 * @param {string} classId
 * @param {string} periodId
 * @param {{ forceRefresh?: boolean }} [opts]
 */
export async function loadClassReportDraft(classId, periodId, opts = {}) {
  const safePeriod = VALID_REPORT_PERIOD_IDS.includes(periodId) ? periodId : 'sem1';
  if (!classId) {
    return sanitizeClassReportDraft('default', safePeriod, {});
  }
  const cacheKey = `${classId}__${safePeriod}`;
  if (!opts.forceRefresh) {
    const cached = draftsCache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }
    if (draftsInFlight.has(cacheKey)) {
      return draftsInFlight.get(cacheKey);
    }
  }

  const req = (async () => {
    const store = await getPilotStore();
    const path = `classes/${classId}/reportDrafts/${safePeriod}`;
    try {
      const snap = await store.getDoc(store.doc(store.db, 'classes', classId, 'reportDrafts', safePeriod));
      const clean = snap.exists()
        ? sanitizeClassReportDraft(classId, safePeriod, snap.data())
        : sanitizeClassReportDraft(classId, safePeriod, {});
      draftsCache.set(cacheKey, { at: Date.now(), value: clean });
      return clean;
    } catch (err) {
      if (isPermissionDenied(err)) {
        store.handleFirestoreError(err, store.OperationType.GET, path);
      }
      throw err;
    } finally {
      draftsInFlight.delete(cacheKey);
    }
  })();

  draftsInFlight.set(cacheKey, req);
  return req;
}

/**
 * Save a class's teacher-private report draft (`/classes/{classId}/reportDrafts/{periodId}`).
 * @param {{ classId: string, periodId: string, students: Record<string, any>, updatedByUid: string }} opts
 */
export async function saveClassReportDraft({ classId, periodId, students, updatedByUid }) {
  const store = await getPilotStore();
  const clean = sanitizeClassReportDraft(classId, periodId, { students });
  const path = `classes/${classId}/reportDrafts/${clean.periodId}`;
  try {
    await store.setDoc(store.doc(store.db, 'classes', classId, 'reportDrafts', clean.periodId), {
      ...clean,
      updatedByUid,
      updatedAt: store.serverTimestamp(),
    });
    draftsCache.set(`${classId}__${clean.periodId}`, { at: Date.now(), value: clean });
    return clean;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }
}
