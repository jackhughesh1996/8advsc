// @ts-check
import {
  CAT_CRITERION_PRESETS,
  DEFAULT_CAT_THRESHOLDS,
  normalizeCompassLevel,
  normalizeThresholds,
} from './cat-marking-engine.js';

/** @type {Promise<any> | null} */
let storePromise = null;
async function getPilotStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

const CACHE_TTL_MS = 30_000;
const catsCache = new Map();
const catsInFlight = new Map();
const markbookCache = new Map();
const markbookInFlight = new Map();
const formativeOverviewCache = new Map();
const formativeOverviewInFlight = new Map();

export function invalidateCatMarkingCaches(classId = null) {
  if (classId) {
    catsCache.delete(classId);
    catsInFlight.delete(classId);
    formativeOverviewCache.delete(classId);
    formativeOverviewInFlight.delete(classId);
    for (const key of markbookCache.keys()) {
      if (key.startsWith(`${classId}__`)) markbookCache.delete(key);
    }
    for (const key of markbookInFlight.keys()) {
      if (key.startsWith(`${classId}__`)) markbookInFlight.delete(key);
    }
    return;
  }
  catsCache.clear();
  catsInFlight.clear();
  markbookCache.clear();
  markbookInFlight.clear();
  formativeOverviewCache.clear();
  formativeOverviewInFlight.clear();
}

/** @param {any} err */
function isPermissionDenied(err) {
  const code = String(err?.code || err?.message || '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    code.includes('permission_denied') ||
    code.includes('missing or insufficient permissions')
  );
}

/** @param {unknown} raw */
function isSafeDate(raw) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(raw || '').trim());
}

/** @param {unknown} raw */
function sanitizeSafeId(raw, fallback = 'item') {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || fallback;
}

/**
 * Sanitize a CAT Assessment payload matching firebase-blueprint.json & firestore.rules.
 * @param {string} classId
 * @param {any} raw
 */
export function sanitizeCatAssessment(classId, raw) {
  const catId = sanitizeSafeId(raw?.catId, 'cat-task');
  const cleanClassId = sanitizeSafeId(classId, 'class');
  const timelineItemId = String(raw?.timelineItemId || '').trim().slice(0, 64);
  const title = String(raw?.title || 'CAT Assessment').trim().slice(0, 160) || 'CAT Assessment';
  const unitId = String(raw?.unitId || '').trim().slice(0, 64);
  const rawTerm = String(raw?.termId || 't1').trim();
  const termId = ['t1', 't2', 't3', 't4'].includes(rawTerm) ? rawTerm : 't1';
  const dueDate = isSafeDate(raw?.dueDate) ? String(raw.dueDate).trim() : '';
  const mode = raw?.mode === 'direct_rubric' ? 'direct_rubric' : 'question_test';
  const archived = Boolean(raw?.archived);

  const rawCriteria = Array.isArray(raw?.criteria) ? raw.criteria : [];
  const seenCritIds = new Set();
  const criteria = [];
  for (let i = 0; i < rawCriteria.length && criteria.length < 12; i += 1) {
    const c = rawCriteria[i];
    if (!c || typeof c !== 'object') continue;
    let cid = sanitizeSafeId(c.id || `crit-${i + 1}`, `crit-${i + 1}`).slice(0, 40);
    while (seenCritIds.has(cid)) {
      cid = `${cid.slice(0, 34)}-${i + 1}`;
    }
    seenCritIds.add(cid);
    const label = String(c.label || `Criterion ${i + 1}`).trim().slice(0, 80) || `Criterion ${i + 1}`;
    const weight = Math.min(100, Math.max(1, Number(c.weight || 1) || 1));
    const thresholds = normalizeThresholds(c.thresholds || DEFAULT_CAT_THRESHOLDS);
    const rawDesc = c.descriptors && typeof c.descriptors === 'object' ? c.descriptors : {};
    /** @type {Record<string, string>} */
    const descriptors = {};
    for (let lvl = 1; lvl <= 5; lvl += 1) {
      descriptors[String(lvl)] = String(rawDesc[lvl] ?? rawDesc[String(lvl)] ?? '')
        .trim()
        .slice(0, 400);
    }
    criteria.push({ id: cid, label, weight, thresholds, descriptors });
  }
  if (criteria.length === 0) {
    const preset = CAT_CRITERION_PRESETS[0];
    criteria.push({
      id: 'crit-knowledge',
      label: preset.label,
      weight: 1,
      thresholds: { ...DEFAULT_CAT_THRESHOLDS },
      descriptors: {
        '1': preset.descriptors[1],
        '2': preset.descriptors[2],
        '3': preset.descriptors[3],
        '4': preset.descriptors[4],
        '5': preset.descriptors[5],
      },
    });
  }
  const critIdSet = new Set(criteria.map((c) => c.id));
  const fallbackCritId = criteria[0].id;

  const rawQuestions = Array.isArray(raw?.questions) ? raw.questions : [];
  const seenQIds = new Set();
  const questions = [];
  if (mode === 'question_test') {
    for (let i = 0; i < rawQuestions.length && questions.length < 80; i += 1) {
      const q = rawQuestions[i];
      if (!q || typeof q !== 'object') continue;
      let qid = sanitizeSafeId(q.id || `q-${i + 1}`, `q-${i + 1}`).slice(0, 40);
      while (seenQIds.has(qid)) {
        qid = `${qid.slice(0, 34)}-${i + 1}`;
      }
      seenQIds.add(qid);
      const label = String(q.label || `Q${i + 1}`).trim().slice(0, 32) || `Q${i + 1}`;
      const maxMarksRaw = Number(q.maxMarks);
      const maxMarks =
        Number.isFinite(maxMarksRaw) && maxMarksRaw > 0
          ? Math.min(200, Math.round(maxMarksRaw * 100) / 100)
          : 1;
      const criterionId = critIdSet.has(String(q.criterionId || '')) ? String(q.criterionId) : fallbackCritId;
      const topic = String(q.topic || '').trim().slice(0, 100);
      questions.push({ id: qid, label, maxMarks, criterionId, topic });
    }
  }

  const rawTpl = raw?.commentTemplate && typeof raw.commentTemplate === 'object' ? raw.commentTemplate : {};
  const commentTemplate = {
    includePercentage: rawTpl.includePercentage !== false,
    includeQuestionTopics: rawTpl.includeQuestionTopics !== false,
    verbosity: rawTpl.verbosity === 'concise' ? 'concise' : 'standard',
  };

  return {
    catId,
    classId: cleanClassId,
    timelineItemId,
    title,
    unitId,
    termId,
    dueDate,
    mode,
    archived,
    criteria,
    questions,
    commentTemplate,
  };
}

/**
 * Sanitize a CAT Markbook document strictly matching firebase-blueprint.json & firestore.rules.
 * @param {string} classId
 * @param {string} catId
 * @param {Record<string, any>} rawStudents
 */
export function sanitizeCatMarkbook(classId, catId, rawStudents) {
  const cleanClassId = sanitizeSafeId(classId, 'class');
  const cleanCatId = sanitizeSafeId(catId, 'cat');
  /** @type {Record<string, any>} */
  const students = {};
  const source = rawStudents && typeof rawStudents === 'object' ? rawStudents : {};

  for (const [uidRaw, val] of Object.entries(source)) {
    const uid = String(uidRaw || '').trim().slice(0, 64);
    if (!uid || !val || typeof val !== 'object') continue;

    const rawStatus = String(val.status || '').trim();
    const status = ['marked', 'absent', 'exempt', 'unmarked'].includes(rawStatus) ? rawStatus : 'unmarked';

    /** @type {Record<string, number>} */
    const questionMarks = {};
    const rawQMarks = val.questionMarks && typeof val.questionMarks === 'object' ? val.questionMarks : {};
    for (const [qIdRaw, markRaw] of Object.entries(rawQMarks)) {
      const qId = String(qIdRaw || '').trim().slice(0, 40);
      if (!qId) continue;
      if (markRaw === null || markRaw === undefined || markRaw === '') continue;
      const num = Number(markRaw);
      if (!Number.isFinite(num) || num < 0) continue;
      questionMarks[qId] = Math.min(200, Math.round(num * 100) / 100);
      if (Object.keys(questionMarks).length >= 80) break;
    }

    /** @type {Record<string, number>} */
    const criterionLevels = {};
    const rawCLevels = val.criterionLevels && typeof val.criterionLevels === 'object' ? val.criterionLevels : {};
    for (const [cIdRaw, lvlRaw] of Object.entries(rawCLevels)) {
      const cId = String(cIdRaw || '').trim().slice(0, 40);
      if (!cId) continue;
      const lvl = normalizeCompassLevel(lvlRaw);
      if (lvl !== null) {
        criterionLevels[cId] = lvl;
      }
      if (Object.keys(criterionLevels).length >= 12) break;
    }

    const overallOverride = normalizeCompassLevel(val.overallOverride);
    const teacherNote = String(val.teacherNote || '').trim().slice(0, 400);
    const compassComment = String(val.compassComment || '').trim().slice(0, 1500);
    const finalised = Boolean(val.finalised);

    students[uid] = {
      status,
      questionMarks,
      criterionLevels,
      overallOverride,
      teacherNote,
      compassComment,
      finalised,
    };
    if (Object.keys(students).length >= 60) break;
  }

  return {
    catId: cleanCatId,
    classId: cleanClassId,
    students,
  };
}

/**
 * Load all teacher-private CAT assessments for a class.
 * @param {string} classId
 * @param {{ forceRefresh?: boolean }} [opts]
 * @returns {Promise<Array<any>>}
 */
export async function loadClassCatAssessments(classId, opts = {}) {
  if (!classId) return [];
  if (!opts.forceRefresh) {
    const cached = catsCache.get(classId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }
    if (catsInFlight.has(classId)) {
      return catsInFlight.get(classId);
    }
  }

  const req = (async () => {
    const store = await getPilotStore();
    const path = `classes/${classId}/catAssessments`;
    try {
      const snap = await store.getDocs(
        store.query(store.collection(store.db, 'classes', classId, 'catAssessments'), store.limit(50)),
      );
      const list = snap.docs
        .map((/** @type {any} */ d) => sanitizeCatAssessment(classId, { ...d.data(), catId: d.id }))
        .sort((/** @type {any} */ a, /** @type {any} */ b) => {
          const tDiff = String(a.termId || '').localeCompare(String(b.termId || ''));
          if (tDiff !== 0) return tDiff;
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          return String(a.title || '').localeCompare(String(b.title || ''));
        });
      catsCache.set(classId, { at: Date.now(), value: list });
      return list;
    } catch (err) {
      if (isPermissionDenied(err)) {
        store.handleFirestoreError(err, store.OperationType.LIST, path);
      }
      throw err;
    } finally {
      catsInFlight.delete(classId);
    }
  })();

  catsInFlight.set(classId, req);
  return req;
}

/**
 * Create or update a teacher-private CAT assessment definition.
 * @param {{ classId: string, cat: any, updatedByUid: string }} opts
 */
export async function saveCatAssessment({ classId, cat, updatedByUid }) {
  const store = await getPilotStore();
  const clean = sanitizeCatAssessment(classId, cat);
  const path = `classes/${classId}/catAssessments/${clean.catId}`;
  try {
    await store.setDoc(store.doc(store.db, 'classes', classId, 'catAssessments', clean.catId), {
      ...clean,
      updatedByUid,
      updatedAt: store.serverTimestamp(),
    });
    catsCache.delete(classId);
    return clean;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }
}

/**
 * Delete a teacher-private CAT assessment and its markbook document.
 * @param {{ classId: string, catId: string }} opts
 */
export async function deleteCatAssessment({ classId, catId }) {
  const store = await getPilotStore();
  const cleanCatId = sanitizeSafeId(catId, 'cat');
  const path = `classes/${classId}/catAssessments/${cleanCatId}`;
  try {
    await Promise.all([
      store.deleteDoc(store.doc(store.db, 'classes', classId, 'catAssessments', cleanCatId)),
      store.deleteDoc(store.doc(store.db, 'classes', classId, 'catMarkbooks', cleanCatId)).catch(() => null),
    ]);
    catsCache.delete(classId);
    markbookCache.delete(`${classId}__${cleanCatId}`);
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.DELETE, path);
  }
}

/**
 * Load all CAT markbook documents for a class in a single bounded collection query.
 * @param {string} classId
 * @param {{ forceRefresh?: boolean }} [opts]
 * @returns {Promise<Record<string, any>>}
 */
export async function loadAllClassCatMarkbooks(classId, opts = {}) {
  if (!classId) return {};
  const cacheKey = `${classId}__ALL`;
  if (!opts.forceRefresh) {
    const cached = markbookCache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }
    if (markbookInFlight.has(cacheKey)) {
      return markbookInFlight.get(cacheKey);
    }
  }

  const req = (async () => {
    const store = await getPilotStore();
    const path = `classes/${classId}/catMarkbooks`;
    try {
      const snap = await store.getDocs(
        store.query(store.collection(store.db, 'classes', classId, 'catMarkbooks'), store.limit(50)),
      );
      /** @type {Record<string, any>} */
      const byCatId = {};
      for (const d of snap.docs) {
        const clean = sanitizeCatMarkbook(classId, d.id, d.data()?.students);
        byCatId[clean.catId] = clean;
        markbookCache.set(`${classId}__${clean.catId}`, { at: Date.now(), value: clean });
      }
      markbookCache.set(cacheKey, { at: Date.now(), value: byCatId });
      return byCatId;
    } catch (err) {
      if (isPermissionDenied(err)) {
        store.handleFirestoreError(err, store.OperationType.LIST, path);
      }
      throw err;
    } finally {
      markbookInFlight.delete(cacheKey);
    }
  })();

  markbookInFlight.set(cacheKey, req);
  return req;
}

/**
 * Save a single CAT's markbook document (`/classes/{classId}/catMarkbooks/{catId}`).
 * @param {{ classId: string, catId: string, students: Record<string, any>, updatedByUid: string }} opts
 */
export async function saveCatMarkbook({ classId, catId, students, updatedByUid }) {
  const store = await getPilotStore();
  const clean = sanitizeCatMarkbook(classId, catId, students);
  const path = `classes/${classId}/catMarkbooks/${clean.catId}`;
  try {
    await store.setDoc(store.doc(store.db, 'classes', classId, 'catMarkbooks', clean.catId), {
      ...clean,
      updatedByUid,
      updatedAt: store.serverTimestamp(),
    });
    markbookCache.set(`${classId}__${clean.catId}`, { at: Date.now(), value: clean });
    markbookCache.delete(`${classId}__ALL`);
    return clean;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }
}

/**
 * Read-only cached summary of class Formative Tests and per-student marks/results
 * for the single-page Marking & Reports Overview matrix.
 * @param {string} classId
 * @param {{ forceRefresh?: boolean }} [opts]
 * @returns {Promise<{ tests: Array<any>, byTestId: Record<string, Record<string, { earned: number, max: number, pct: number, adaptiveLevel: string }>> }>}
 */
export async function loadClassFormativeOverview(classId, opts = {}) {
  if (!classId) return { tests: [], byTestId: {} };
  if (!opts.forceRefresh) {
    const cached = formativeOverviewCache.get(classId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }
    if (formativeOverviewInFlight.has(classId)) {
      return formativeOverviewInFlight.get(classId);
    }
  }

  const req = (async () => {
    const store = await getPilotStore();
    const path = `classes/${classId}/formativeTests`;
    try {
      const testsSnap = await store.getDocs(
        store.query(store.collection(store.db, 'classes', classId, 'formativeTests'), store.limit(40)),
      );
      const tests = testsSnap.docs
        .map((/** @type {any} */ d) => ({ testId: d.id, ...d.data() }))
        .filter((/** @type {any} */ t) => t.status !== 'draft')
        .sort((/** @type {any} */ a, /** @type {any} */ b) => {
          const at = a.updatedAt?.seconds || 0;
          const bt = b.updatedAt?.seconds || 0;
          return at - bt;
        })
        .slice(0, 20);

      /** @type {Record<string, Record<string, { earned: number, max: number, pct: number, adaptiveLevel: string }>>} */
      const byTestId = {};

      await Promise.all(
        tests.map(async (/** @type {any} */ test) => {
          const testId = test.testId;
          /** @type {Record<string, { earned: number, max: number, pct: number, adaptiveLevel: string }>} */
          const studentMap = {};
          const [marksSnap, resultsSnap, attemptsSnap] = await Promise.all([
            store
              .getDocs(
                store.query(
                  store.collection(store.db, 'classes', classId, 'formativeTests', testId, 'marks'),
                  store.limit(150),
                ),
              )
              .catch(() => null),
            store
              .getDocs(
                store.query(
                  store.collection(store.db, 'classes', classId, 'formativeTests', testId, 'results'),
                  store.limit(150),
                ),
              )
              .catch(() => null),
            test.mode === 'adaptive'
              ? store
                  .getDocs(
                    store.query(
                      store.collection(store.db, 'classes', classId, 'formativeTests', testId, 'attempts'),
                      store.limit(150),
                    ),
                  )
                  .catch(() => null)
              : Promise.resolve(null),
          ]);

          if (attemptsSnap) {
            for (const d of attemptsSnap.docs) {
              const data = d.data();
              const summary = data?.adaptive?.summary;
              if (summary && typeof summary.totalMarksMax === 'number' && summary.totalMarksMax > 0) {
                const earned = Number(summary.totalMarksEarned || 0);
                const max = Number(summary.totalMarksMax || 1);
                studentMap[d.id] = {
                  earned: Math.round(earned * 100) / 100,
                  max,
                  pct: Math.round((earned / max) * 100),
                  adaptiveLevel: String(summary.rubricLabel || ''),
                };
              }
            }
          }

          if (resultsSnap) {
            for (const d of resultsSnap.docs) {
              const data = d.data();
              const max = Math.max(1, Number(data?.totalMaxMarks || test.totalMarks || 1));
              const earned = Number(data?.totalEarnedMarks || 0);
              studentMap[d.id] = {
                earned: Math.round(earned * 100) / 100,
                max,
                pct: Math.round((earned / max) * 100),
                adaptiveLevel: String(data?.adaptiveSummary?.rubricLabel || studentMap[d.id]?.adaptiveLevel || ''),
              };
            }
          }

          if (marksSnap) {
            for (const d of marksSnap.docs) {
              const data = d.data();
              const max = Math.max(1, Number(data?.totalMaxMarks || test.totalMarks || 1));
              const earned = Number(data?.totalEarnedMarks || 0);
              studentMap[d.id] = {
                earned: Math.round(earned * 100) / 100,
                max,
                pct: Math.round((earned / max) * 100),
                adaptiveLevel: String(studentMap[d.id]?.adaptiveLevel || ''),
              };
            }
          }

          byTestId[testId] = studentMap;
        }),
      );

      const out = { tests, byTestId };
      formativeOverviewCache.set(classId, { at: Date.now(), value: out });
      return out;
    } catch (err) {
      if (isPermissionDenied(err)) {
        store.handleFirestoreError(err, store.OperationType.LIST, path);
      }
      throw err;
    } finally {
      formativeOverviewInFlight.delete(classId);
    }
  })();

  formativeOverviewInFlight.set(classId, req);
  return req;
}
