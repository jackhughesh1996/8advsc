// @ts-check
import {
  DEFAULT_TIMELINE_SCHOOL_YEAR,
  TIMELINE_SCHEMA_VERSION,
  TIMELINE_TIMEZONE,
  createDefaultTerms,
  createDefaultHolidays,
  createDefaultTimetableSlots,
  createDefaultYearlyTimelinePlan,
  isLegacyPresetTimelinePlan,
  upgradeLegacyTimelinePlan,
} from './timeline-seed.js';

/** @type {Promise<any> | null} */
let storePromise = null;
async function getPilotStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

const CACHE_TTL_MS = 30_000;
const planCache = new Map();
const planInFlight = new Map();
const notesCache = new Map();
const notesInFlight = new Map();

export function invalidateTimelineCaches(classId = null) {
  if (classId) {
    planCache.delete(classId);
    planInFlight.delete(classId);
    notesCache.delete(classId);
    notesInFlight.delete(classId);
    return;
  }
  planCache.clear();
  planInFlight.clear();
  notesCache.clear();
  notesInFlight.clear();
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
 * Sanitize and bound a timeline plan payload so it strictly matches firebase-blueprint.json & firestore.rules.
 * @param {string} classId
 * @param {any} rawPlan
 */
export function sanitizeTimelinePlan(classId, rawPlan) {
  const schoolYear = Math.min(2035, Math.max(2024, Number.parseInt(String(rawPlan?.schoolYear || DEFAULT_TIMELINE_SCHOOL_YEAR), 10) || DEFAULT_TIMELINE_SCHOOL_YEAR));
  const fallbackTerms = createDefaultTerms(schoolYear);
  const rawTerms = Array.isArray(rawPlan?.terms) ? rawPlan.terms : [];
  const terms = fallbackTerms.map((def, idx) => {
    const t = rawTerms[idx] || {};
    const startDate = isSafeDate(t.startDate) ? String(t.startDate).trim() : def.startDate;
    const endDate = isSafeDate(t.endDate) ? String(t.endDate).trim() : def.endDate;
    return {
      id: String(t.id || def.id).trim().slice(0, 24) || def.id,
      name: String(t.name || def.name).trim().slice(0, 40) || def.name,
      startDate,
      endDate: endDate >= startDate ? endDate : startDate,
      startCycle: t.startCycle === 'B' ? 'B' : 'A',
    };
  });

  const rawSlots = Array.isArray(rawPlan?.timetableSlots) ? rawPlan.timetableSlots : [];
  let timetableSlots = rawSlots
    .slice(0, 30)
    .filter((/** @type {any} */ s) => s && typeof s === 'object')
    .map((/** @type {any} */ s, /** @type {number} */ idx) => ({
      id: String(s.id || `slot-${idx + 1}`).trim().slice(0, 40) || `slot-${idx + 1}`,
      cycle: s.cycle === 'B' ? 'B' : 'A',
      weekday: Math.min(5, Math.max(1, Number.parseInt(String(s.weekday || 1), 10) || 1)),
      periodLabel: String(s.periodLabel || 'Period').trim().slice(0, 24) || 'Period',
      startTime: /^\d{2}:\d{2}$/.test(String(s.startTime || '').trim()) ? String(s.startTime).trim() : '09:00',
      weight: Math.min(4, Math.max(1, Number.parseInt(String(s.weight || 1), 10) || 1)),
    }));
  if (timetableSlots.length === 0) {
    timetableSlots = createDefaultTimetableSlots();
  }

  const rawHolidays = Array.isArray(rawPlan?.holidays) ? rawPlan.holidays : [];
  const seenHolidayDates = new Set();
  const holidays = [];
  for (const h of rawHolidays) {
    const date = String(h?.date || '').trim();
    if (!isSafeDate(date) || seenHolidayDates.has(date)) continue;
    seenHolidayDates.add(date);
    const rawCat = String(h?.category || '').trim();
    const category = ['non-school', 'whole-school-event', 'camp', 'exam-period'].includes(rawCat)
      ? rawCat
      : 'non-school';
    holidays.push({
      date,
      name: String(h?.name || 'Holiday').trim().slice(0, 80) || 'Holiday',
      category,
    });
    if (holidays.length >= 60) break;
  }

  const rawMissed = Array.isArray(rawPlan?.missedSlots) ? rawPlan.missedSlots : [];
  const seenMissed = new Set();
  const missedSlots = [];
  for (const m of rawMissed) {
    const slotKey = String(m?.slotKey || '').trim().slice(0, 96);
    const date = String(m?.date || '').trim();
    if (!slotKey || !isSafeDate(date) || seenMissed.has(slotKey)) continue;
    seenMissed.add(slotKey);
    missedSlots.push({
      slotKey,
      date,
      slotId: String(m?.slotId || '').trim().slice(0, 40),
      periodLabel: String(m?.periodLabel || '').trim().slice(0, 24),
      reason: String(m?.reason || 'other').trim().slice(0, 40),
      note: String(m?.note || '').trim().slice(0, 160),
    });
    if (missedSlots.length >= 120) break;
  }

  const rawUnits = Array.isArray(rawPlan?.units) ? rawPlan.units : [];
  let units = rawUnits
    .slice(0, 20)
    .filter((/** @type {any} */ u) => u && String(u.title || '').trim())
    .map((/** @type {any} */ u, /** @type {number} */ idx) => ({
      id: String(u.id || `unit-${idx + 1}`).trim().slice(0, 48) || `unit-${idx + 1}`,
      order: idx + 1,
      title: String(u.title).trim().slice(0, 120),
      preferredTermId: String(u.preferredTermId || 't1').trim().slice(0, 24) || 't1',
      targetPeriods: u.targetPeriods == null || u.targetPeriods === ''
        ? null
        : Math.min(60, Math.max(0, Number.parseInt(String(u.targetPeriods), 10) || 0)),
      bufferPeriods: Math.min(20, Math.max(0, Number.parseInt(String(u.bufferPeriods ?? 3), 10) || 0)),
      bufferNote: String(u.bufferNote || '').trim().slice(0, 180),
    }));
  if (units.length === 0) {
    units = createDefaultYearlyTimelinePlan({ classId, schoolYear }).units;
  }
  const unitIds = new Set(units.map((/** @type {any} */ u) => u.id));

  const rawItems = Array.isArray(rawPlan?.items) ? rawPlan.items : [];
  const items = rawItems
    .slice(0, 250)
    .filter((/** @type {any} */ it) => it && String(it.title || '').trim())
    .map((/** @type {any} */ it, /** @type {number} */ idx) => {
      const unitId = unitIds.has(String(it.unitId || '')) ? String(it.unitId) : units[0].id;
      const pinnedDate = it.pinnedDate && isSafeDate(it.pinnedDate) ? String(it.pinnedDate).trim() : null;
      const completedDate = it.completedDate && isSafeDate(it.completedDate) ? String(it.completedDate).trim() : null;
      const kind = ['lesson', 'practical', 'revision', 'assessment'].includes(String(it.kind))
        ? String(it.kind)
        : 'lesson';
      const status = pinnedDate
        ? 'pinned-assessment'
        : it.status === 'completed'
          ? 'completed'
          : it.status === 'ready'
            ? 'ready'
            : 'draft';
      return {
        id: String(it.id || `item-${idx + 1}`).trim().slice(0, 64) || `item-${idx + 1}`,
        unitId,
        order: Number.isFinite(Number(it.order)) ? Number(it.order) : idx + 1,
        title: String(it.title).trim().slice(0, 160),
        kind,
        periodsNeeded: Math.min(8, Math.max(1, Number.parseInt(String(it.periodsNeeded || 1), 10) || 1)),
        pinnedDate,
        pinnedSlotId: it.pinnedSlotId ? String(it.pinnedSlotId).trim().slice(0, 40) : null,
        completedDate,
        status,
        unitRepoId: String(it.unitRepoId || '').trim().slice(0, 64),
        resourceId: String(it.resourceId || '').trim().slice(0, 64),
        publicLessonHref: String(it.publicLessonHref || '').trim().slice(0, 256),
        planHref: String(it.planHref || '').trim().slice(0, 256),
        worksheetHref: String(it.worksheetHref || '').trim().slice(0, 256),
        sourceSummary: String(it.sourceSummary || '').trim().slice(0, 300),
      };
    });

  return {
    classId: String(classId),
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    schoolYear,
    timezone: TIMELINE_TIMEZONE,
    terms,
    timetableSlots,
    holidays,
    missedSlots,
    units,
    items,
  };
}

/**
 * Load class yearly timeline plan from Firestore. Returns `{ exists, plan }` where missing doc
 * returns `{ exists: false, plan: createDefaultYearlyTimelinePlan({ classId }) }`.
 * @param {string} classId
 * @param {{ forceRefresh?: boolean }} [opts]
 */
export async function loadClassTimelinePlan(classId, opts = {}) {
  if (!classId) {
    return { exists: false, plan: createDefaultYearlyTimelinePlan({ classId: 'default' }) };
  }
  if (!opts.forceRefresh) {
    const cached = planCache.get(classId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }
    if (planInFlight.has(classId)) {
      return planInFlight.get(classId);
    }
  }

  const req = (async () => {
    const store = await getPilotStore();
    const path = `classes/${classId}/timeline/plan`;
    try {
      const snap = await store.getDoc(store.doc(store.db, 'classes', classId, 'timeline', 'plan'));
      if (!snap.exists()) {
        const result = {
          exists: false,
          plan: createDefaultYearlyTimelinePlan({ classId }),
        };
        planCache.set(classId, { at: Date.now(), value: result });
        return result;
      }
      const data = snap.data();
      const needsLegacyUpgrade = isLegacyPresetTimelinePlan(data);
      const nextPlan = needsLegacyUpgrade
        ? sanitizeTimelinePlan(classId, upgradeLegacyTimelinePlan(classId, data))
        : sanitizeTimelinePlan(classId, data);
      const result = {
        exists: true,
        upgradedFromLegacyPreset: needsLegacyUpgrade,
        plan: nextPlan,
        updatedAt: data?.updatedAt || null,
      };
      planCache.set(classId, { at: Date.now(), value: result });
      return result;
    } catch (err) {
      if (isPermissionDenied(err)) {
        store.handleFirestoreError(err, store.OperationType.GET, path);
      }
      throw err;
    } finally {
      planInFlight.delete(classId);
    }
  })();

  planInFlight.set(classId, req);
  return req;
}

/**
 * Save class yearly timeline plan to Firestore (Teacher/Admin only).
 * @param {{ classId: string, plan: any, updatedByUid: string }} opts
 */
export async function saveClassTimelinePlan({ classId, plan, updatedByUid }) {
  const store = await getPilotStore();
  const path = `classes/${classId}/timeline/plan`;
  const clean = sanitizeTimelinePlan(classId, plan);
  try {
    await store.setDoc(store.doc(store.db, 'classes', classId, 'timeline', 'plan'), {
      ...clean,
      updatedByUid,
      updatedAt: store.serverTimestamp(),
    });
    const value = { exists: true, plan: clean, updatedAt: new Date() };
    planCache.set(classId, { at: Date.now(), value });
    return value;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }
}

/**
 * Load teacher-private timeline notes (`/classes/{classId}/timeline/notes`).
 * @param {string} classId
 * @param {{ forceRefresh?: boolean }} [opts]
 * @returns {Promise<Record<string, string>>}
 */
export async function loadClassTimelineNotes(classId, opts = {}) {
  if (!classId) return {};
  if (!opts.forceRefresh) {
    const cached = notesCache.get(classId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }
    if (notesInFlight.has(classId)) {
      return notesInFlight.get(classId);
    }
  }

  const req = (async () => {
    const store = await getPilotStore();
    const path = `classes/${classId}/timeline/notes`;
    try {
      const snap = await store.getDoc(store.doc(store.db, 'classes', classId, 'timeline', 'notes'));
      const rawMap = snap.exists() && snap.data()?.notesByItemId && typeof snap.data().notesByItemId === 'object'
        ? snap.data().notesByItemId
        : {};
      /** @type {Record<string, string>} */
      const clean = {};
      for (const [k, v] of Object.entries(rawMap).slice(0, 250)) {
        const key = String(k || '').trim().slice(0, 64);
        const val = String(v || '').trim().slice(0, 600);
        if (key && val) clean[key] = val;
      }
      notesCache.set(classId, { at: Date.now(), value: clean });
      return clean;
    } catch (err) {
      if (isPermissionDenied(err)) {
        store.handleFirestoreError(err, store.OperationType.GET, path);
      }
      throw err;
    } finally {
      notesInFlight.delete(classId);
    }
  })();

  notesInFlight.set(classId, req);
  return req;
}

/**
 * Save teacher-private timeline notes (`/classes/{classId}/timeline/notes`).
 * @param {{ classId: string, notesByItemId: Record<string, string>, updatedByUid: string }} opts
 */
export async function saveClassTimelineNotes({ classId, notesByItemId, updatedByUid }) {
  const store = await getPilotStore();
  const path = `classes/${classId}/timeline/notes`;
  /** @type {Record<string, string>} */
  const clean = {};
  for (const [k, v] of Object.entries(notesByItemId || {})) {
    const key = String(k || '').trim().slice(0, 64);
    const val = String(v || '').trim().slice(0, 600);
    if (key && val) {
      clean[key] = val;
      if (Object.keys(clean).length >= 250) break;
    }
  }
  try {
    await store.setDoc(store.doc(store.db, 'classes', classId, 'timeline', 'notes'), {
      classId,
      notesByItemId: clean,
      updatedByUid,
      updatedAt: store.serverTimestamp(),
    });
    notesCache.set(classId, { at: Date.now(), value: clean });
    return clean;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }
}

export { createDefaultHolidays, createDefaultYearlyTimelinePlan };
