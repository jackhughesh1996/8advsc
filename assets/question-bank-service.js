/**
 * Firestore Service for Unified Question Bank Reviews & Student-Safe Approved Overlays
 *
 * Collections:
 *  - units/{unitId}/questionReviews/{itemId}  (Teacher/Admin-only: draft/approved/archived, edits, notes, slide hashes)
 *  - units/{unitId}/approvedBank/{itemId}     (Teacher/Admin write; verified signed-in read: approved auto-marked items or status tombstones)
 */

import { validateStimulus } from './question-stimulus-renderer.js';

let storePromise = null;
async function getPilotStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function sanitizeStimulusPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const errs = validateStimulus(raw);
  if (errs.length > 0) return null;
  // Deep-clone plain JSON data safely
  try {
    return JSON.parse(JSON.stringify(raw));
  } catch {
    return null;
  }
}

function sanitizeItemPayload(item) {
  const kind = item.kind;
  const clean = {
    lessonId: String(item.lessonId || 'lesson-1').trim().slice(0, 64),
    scId: String(item.scId || 'sc-1').trim().slice(0, 32),
    skillId: String(item.skillId || 'l1-particles').trim().slice(0, 64),
    tier: [1, 2, 3].includes(Number(item.tier)) ? Number(item.tier) : 1,
    kind,
    explanation: String(item.explanation || '').trim().slice(0, 1200),
    stimulus: sanitizeStimulusPayload(item.stimulus),
    eligibility: {
      formative: item.eligibility?.formative !== false,
      spacedPractice: kind === 'written_synthesis' ? false : item.eligibility?.spacedPractice !== false,
    },
    grounding: {
      sourceSlideIds: Array.isArray(item.grounding?.sourceSlideIds)
        ? item.grounding.sourceSlideIds
            .map((s) => String(s || '').trim())
            .filter((s) => SAFE_ID_RE.test(s))
            .slice(0, 10)
        : [],
      groundingNote: String(item.grounding?.groundingNote || '').trim().slice(0, 800),
    },
  };

  if (kind === 'static_mcq') {
    const opts = (Array.isArray(item.options) ? item.options : [])
      .map((o) => String(o || '').trim().slice(0, 320))
      .filter(Boolean)
      .slice(0, 6);
    clean.prompt = String(item.prompt || '').trim().slice(0, 1200);
    clean.options = opts;
    clean.correctOptionIndex = Math.max(0, Math.min(Math.max(0, opts.length - 1), Number(item.correctOptionIndex || 0)));
    clean.optionMisconceptions = Array.isArray(item.optionMisconceptions)
      ? item.optionMisconceptions.slice(0, opts.length).map((m) => (m && SAFE_ID_RE.test(String(m)) ? String(m) : null))
      : opts.map(() => null);
  } else if (kind === 'short_auto') {
    clean.prompt = String(item.prompt || '').trim().slice(0, 1200);
    clean.acceptedAnswers = (Array.isArray(item.acceptedAnswers) ? item.acceptedAnswers : [])
      .map((a) => String(a || '').trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 12);
    if (typeof item.numericAnswer === 'number' && Number.isFinite(item.numericAnswer)) {
      clean.numericAnswer = item.numericAnswer;
      clean.numericTolerance = Math.max(0, Number(item.numericTolerance || 0));
    }
    clean.caseSensitive = Boolean(item.caseSensitive);
    clean.inputHint = String(item.inputHint || '').trim().slice(0, 200);
    clean.misconceptionId =
      item.misconceptionId && SAFE_ID_RE.test(String(item.misconceptionId)) ? String(item.misconceptionId) : null;
  } else if (kind === 'short_clozes') {
    clean.prompt = String(item.prompt || '').trim().slice(0, 1200);
    clean.fields = (Array.isArray(item.fields) ? item.fields : [])
      .slice(0, 6)
      .filter((f) => f && typeof f.key === 'string' && f.key.trim())
      .map((f) => {
        const entry = {
          key: String(f.key).trim().slice(0, 32),
          label: String(f.label || f.key).trim().slice(0, 80),
          placeholder: String(f.placeholder || '').trim().slice(0, 80),
          acceptedAnswers: (Array.isArray(f.acceptedAnswers) ? f.acceptedAnswers : [])
            .map((a) => String(a || '').trim().slice(0, 120))
            .filter(Boolean)
            .slice(0, 8),
          caseSensitive: Boolean(f.caseSensitive),
        };
        if (typeof f.numericAnswer === 'number' && Number.isFinite(f.numericAnswer)) {
          entry.numericAnswer = f.numericAnswer;
          entry.numericTolerance = Math.max(0, Number(f.numericTolerance || 0));
        }
        return entry;
      });
    clean.misconceptionId =
      item.misconceptionId && SAFE_ID_RE.test(String(item.misconceptionId)) ? String(item.misconceptionId) : null;
  } else if (kind === 'parametric_mcq' || kind === 'parametric_structured') {
    clean.templateKey = String(item.templateKey || '').trim().slice(0, 64);
  } else if (kind === 'written_synthesis') {
    clean.prompt = String(item.prompt || '').trim().slice(0, 1200);
    clean.maxMarks = Math.max(1, Math.min(6, Number.parseInt(String(item.maxMarks || 2), 10) || 2));
    clean.markingGuide = String(item.markingGuide || '').trim().slice(0, 1500);
  }

  return clean;
}

/**
 * Load all teacher review overlays for a unit (Teacher / Admin only).
 */
export async function loadUnitQuestionReviews(unitId = 'elements-and-compounds') {
  if (!unitId || !SAFE_ID_RE.test(unitId)) return [];
  const store = await getPilotStore();
  const path = `units/${unitId}/questionReviews`;
  try {
    const q = store.query(
      store.collection(store.db, 'units', unitId, 'questionReviews'),
      store.limit(300)
    );
    const snap = await store.getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, path);
    return [];
  }
}

/**
 * Load student-safe approved bank overlays for a unit (used by Phase 5 Spaced Practice).
 * Fails softly to [] if no overlays exist yet so canonical approved items still load.
 */
export async function loadUnitApprovedBankOverlays(unitId = 'elements-and-compounds') {
  if (!unitId || !SAFE_ID_RE.test(unitId)) return [];
  const store = await getPilotStore();
  try {
    const q = store.query(
      store.collection(store.db, 'units', unitId, 'approvedBank'),
      store.limit(300)
    );
    const snap = await store.getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    if (err?.code === 'permission-denied') {
      store.handleFirestoreError(err, store.OperationType.LIST, `units/${unitId}/approvedBank`);
    }
    return [];
  }
}

/**
 * Atomically persist a teacher's per-item review decision, optional edits, slide hashes,
 * and synchronized student-safe approvedBank entry.
 */
export async function saveQuestionBankReview({
  unitId = 'elements-and-compounds',
  item,
  status,
  reviewNote = '',
  slideHashes = {},
  reviewerUid,
  reviewerEmail = '',
}) {
  if (!unitId || !SAFE_ID_RE.test(unitId)) throw new Error('Invalid unit ID.');
  const itemId = String(item?.itemId || '').trim();
  if (!SAFE_ID_RE.test(itemId)) throw new Error('Invalid question item ID.');
  const cleanStatus = ['draft', 'approved', 'archived'].includes(status) ? status : 'draft';

  const store = await getPilotStore();
  const sanitizedPayload = sanitizeItemPayload(item);
  const cleanHashes = {};
  if (slideHashes && typeof slideHashes === 'object') {
    for (const [k, v] of Object.entries(slideHashes)) {
      if (SAFE_ID_RE.test(k) && typeof v === 'string' && v.length <= 64) {
        cleanHashes[k] = v;
      }
    }
  }

  const reviewDoc = {
    unitId,
    itemId,
    status: cleanStatus,
    overrides: sanitizedPayload,
    approvedSlideHashes: cleanStatus === 'approved' ? cleanHashes : {},
    reviewNote: String(reviewNote || '').trim().slice(0, 600),
    reviewedByUid: String(reviewerUid || ''),
    reviewedByEmail: String(reviewerEmail || '').trim().slice(0, 254),
    reviewedAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
  };

  // Student-safe approvedBank projection:
  // - Never stores reviewNote or written markingGuide
  // - Only exposes itemPayload when status === 'approved' AND spacedPractice === true
  const isApprovedPracticeItem =
    cleanStatus === 'approved' &&
    sanitizedPayload.kind !== 'written_synthesis' &&
    sanitizedPayload.eligibility?.spacedPractice !== false;

  const approvedDoc = isApprovedPracticeItem
    ? {
        unitId,
        itemId,
        status: 'approved',
        spacedPractice: true,
        itemPayload: sanitizedPayload,
        updatedByUid: String(reviewerUid || ''),
        updatedAt: store.serverTimestamp(),
      }
    : {
        unitId,
        itemId,
        status: cleanStatus,
        spacedPractice: false,
        itemPayload: null,
        updatedByUid: String(reviewerUid || ''),
        updatedAt: store.serverTimestamp(),
      };

  const batch = store.writeBatch(store.db);
  batch.set(store.doc(store.db, 'units', unitId, 'questionReviews', itemId), reviewDoc);
  batch.set(store.doc(store.db, 'units', unitId, 'approvedBank', itemId), approvedDoc);

  try {
    await batch.commit();
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `units/${unitId}/questionReviews/${itemId}`);
  }

  return { reviewDoc, approvedDoc };
}
