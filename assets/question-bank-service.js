/**
 * Firestore Service for Unified Question Bank Reviews & Student-Safe Approved Overlays
 *
 * Collections:
 *  - units/{unitId}/questionReviews/{itemId}  (Teacher/Admin-only: draft/approved/archived, edits, notes, slide hashes)
 *  - units/{unitId}/approvedBank/{itemId}     (Teacher/Admin write; verified signed-in read: approved auto-marked items or status tombstones)
 */

import { encodeStimulusForFirestore } from './question-stimulus-renderer.js';

let storePromise = null;
async function getPilotStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export const AI_FEEDBACK_TAGS = [
  { id: 'wrong_sc', label: 'Wrong SC' },
  { id: 'off_curriculum', label: 'Off-curriculum' },
  { id: 'wording_unclear', label: 'Wording unclear' },
  { id: 'answer_or_distractors', label: 'Answer / distractors' },
  { id: 'needs_visual', label: 'Needs visual' },
  { id: 'parametric_bug', label: 'Parametric bug' },
  { id: 'difficulty_tier', label: 'Difficulty / tier' },
  { id: 'change_format', label: 'Change format' },
];

const VALID_AUDIT_STATES = new Set(['unreviewed', 'verified', 'needs_ai_revision']);
const VALID_TAG_IDS = new Set(AI_FEEDBACK_TAGS.map((t) => t.id));

function sanitizeStimulusPayload(raw) {
  return encodeStimulusForFirestore(raw);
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
    if (item.templateKey) {
      clean.templateKey = String(item.templateKey).trim().slice(0, 64);
    }
    clean.prompt = String(item.prompt || '').trim().slice(0, 1200);
    if (Array.isArray(item.parts) && item.parts.length > 0) {
      clean.parts = item.parts.slice(0, 8).map((p, idx) => {
        const rawLabel = String(p?.label || '').trim().toLowerCase();
        const label = /^[a-z]$/.test(rawLabel) ? rawLabel : String.fromCharCode(97 + idx);
        const parsed = Number.parseInt(String(p?.maxMarks ?? 1), 10);
        const pm = Number.isInteger(parsed) ? Math.max(1, Math.min(2, parsed)) : 1;
        return {
          label,
          prompt: String(p?.prompt || '').trim().slice(0, 800),
          maxMarks: pm,
          markingGuide: String(p?.markingGuide || '').trim().slice(0, 1000),
        };
      });
      clean.maxMarks = clean.parts.reduce((s, p) => s + p.maxMarks, 0);
      clean.markingGuide =
        String(item.markingGuide || '').trim().slice(0, 1500) ||
        clean.parts
          .map((p) => `(${p.label}) [${p.maxMarks} mark${p.maxMarks === 1 ? '' : 's'}]: ${p.markingGuide}`)
          .join(' ')
          .slice(0, 1500);
    } else {
      clean.maxMarks = Math.max(1, Math.min(6, Number.parseInt(String(item.maxMarks || 2), 10) || 2));
      clean.markingGuide = String(item.markingGuide || '').trim().slice(0, 1500);
    }
  }

  return clean;
}

const UNIT_BANK_CACHE_TTL_MS = 30_000;
const reviewsCache = new Map();
const reviewsInFlight = new Map();
const approvedBankCache = new Map();
const approvedBankInFlight = new Map();

export function invalidateUnitBankCache(unitId = null) {
  if (unitId) {
    reviewsCache.delete(unitId);
    reviewsInFlight.delete(unitId);
    approvedBankCache.delete(unitId);
    approvedBankInFlight.delete(unitId);
    return;
  }
  reviewsCache.clear();
  reviewsInFlight.clear();
  approvedBankCache.clear();
  approvedBankInFlight.clear();
}

/**
 * Load all teacher review overlays for a unit (Teacher / Admin only).
 */
export async function loadUnitQuestionReviews(unitId = 'elements-and-compounds', { force = false } = {}) {
  if (!unitId || !SAFE_ID_RE.test(unitId)) return [];
  if (!force) {
    const cached = reviewsCache.get(unitId);
    if (cached && Date.now() - cached.fetchedAt < UNIT_BANK_CACHE_TTL_MS) {
      return cached.rows;
    }
    if (reviewsInFlight.has(unitId)) {
      return reviewsInFlight.get(unitId);
    }
  }

  const task = (async () => {
    const store = await getPilotStore();
    const path = `units/${unitId}/questionReviews`;
    try {
      const q = store.query(
        store.collection(store.db, 'units', unitId, 'questionReviews'),
        store.limit(300)
      );
      const snap = await store.getDocs(q);
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      reviewsCache.set(unitId, { rows, fetchedAt: Date.now() });
      return rows;
    } catch (err) {
      store.handleFirestoreError(err, store.OperationType.LIST, path);
      return [];
    }
  })().finally(() => {
    if (reviewsInFlight.get(unitId) === task) {
      reviewsInFlight.delete(unitId);
    }
  });

  if (!force) reviewsInFlight.set(unitId, task);
  return task;
}

/**
 * Load student-safe approved bank overlays for a unit (used by Phase 5 Spaced Practice).
 * Fails softly to [] if no overlays exist yet so canonical approved items still load.
 */
export async function loadUnitApprovedBankOverlays(unitId = 'elements-and-compounds', { force = false } = {}) {
  if (!unitId || !SAFE_ID_RE.test(unitId)) return [];
  if (!force) {
    const cached = approvedBankCache.get(unitId);
    if (cached && Date.now() - cached.fetchedAt < UNIT_BANK_CACHE_TTL_MS) {
      return cached.rows;
    }
    if (approvedBankInFlight.has(unitId)) {
      return approvedBankInFlight.get(unitId);
    }
  }

  const task = (async () => {
    const store = await getPilotStore();
    try {
      const q = store.query(
        store.collection(store.db, 'units', unitId, 'approvedBank'),
        store.limit(300)
      );
      const snap = await store.getDocs(q);
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      approvedBankCache.set(unitId, { rows, fetchedAt: Date.now() });
      return rows;
    } catch (err) {
      if (err?.code === 'permission-denied') {
        store.handleFirestoreError(err, store.OperationType.LIST, `units/${unitId}/approvedBank`);
      }
      return [];
    }
  })().finally(() => {
    if (approvedBankInFlight.get(unitId) === task) {
      approvedBankInFlight.delete(unitId);
    }
  });

  if (!force) approvedBankInFlight.set(unitId, task);
  return task;
}

/**
 * Atomically persist a teacher's per-item review decision, optional edits, slide hashes,
 * audit checkmark / AI revision feedback, and synchronized student-safe approvedBank entry.
 */
export async function saveQuestionBankReview({
  unitId = 'elements-and-compounds',
  item,
  status,
  reviewNote = '',
  slideHashes = {},
  reviewerUid,
  reviewerEmail = '',
  auditState,
  aiFeedbackTags,
  aiFeedbackText,
  aiFeedbackTargetScId,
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

  const rawAuditState = auditState !== undefined ? auditState : item?.auditState;
  const cleanAuditState = VALID_AUDIT_STATES.has(rawAuditState) ? rawAuditState : 'unreviewed';
  const rawTags = aiFeedbackTags !== undefined ? aiFeedbackTags : item?.aiFeedbackTags;
  const cleanTags = Array.isArray(rawTags)
    ? [...new Set(rawTags.map((t) => String(t || '').trim()).filter((t) => VALID_TAG_IDS.has(t)))].slice(0, 8)
    : [];
  const rawFeedbackText = aiFeedbackText !== undefined ? aiFeedbackText : item?.aiFeedbackText;
  const cleanFeedbackText = String(rawFeedbackText || '').trim().slice(0, 1200);
  const rawTargetSc = aiFeedbackTargetScId !== undefined ? aiFeedbackTargetScId : item?.aiFeedbackTargetScId;
  const cleanTargetSc = String(rawTargetSc || '').trim().slice(0, 32);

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
    auditState: cleanAuditState,
    aiFeedbackTags: cleanTags,
    aiFeedbackText: cleanFeedbackText,
    aiFeedbackTargetScId: cleanTargetSc,
    auditedByUid: String(reviewerUid || ''),
    auditedAt: store.serverTimestamp(),
  };

  // Student-safe approvedBank projection:
  // - Never stores reviewNote, teacher auditState/AI feedback, or written markingGuide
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

  try {
    const batch = store.writeBatch(store.db);
    batch.set(store.doc(store.db, 'units', unitId, 'questionReviews', itemId), reviewDoc);
    batch.set(store.doc(store.db, 'units', unitId, 'approvedBank', itemId), approvedDoc);
    await batch.commit();
    invalidateUnitBankCache(unitId);
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `units/${unitId}/questionReviews/${itemId}`);
  }

  return { reviewDoc, approvedDoc };
}

/**
 * Reset a canonical item's Firestore overrides map back to empty `{}` so canonical JSON applies cleanly,
 * while preserving review status, audit state, and reviewer metadata.
 */
export async function resetQuestionBankOverrides({
  unitId = 'elements-and-compounds',
  canonicalItem,
  status,
  reviewNote = '',
  slideHashes = {},
  reviewerUid,
  reviewerEmail = '',
  auditState,
  aiFeedbackTags,
  aiFeedbackText,
  aiFeedbackTargetScId,
}) {
  if (!unitId || !SAFE_ID_RE.test(unitId)) throw new Error('Invalid unit ID.');
  const itemId = String(canonicalItem?.itemId || '').trim();
  if (!SAFE_ID_RE.test(itemId)) throw new Error('Invalid question item ID.');
  const cleanStatus = ['draft', 'approved', 'archived'].includes(status)
    ? status
    : canonicalItem?.defaultReviewStatus || 'draft';

  const store = await getPilotStore();
  const cleanHashes = {};
  if (slideHashes && typeof slideHashes === 'object') {
    for (const [k, v] of Object.entries(slideHashes)) {
      if (SAFE_ID_RE.test(k) && typeof v === 'string' && v.length <= 64) {
        cleanHashes[k] = v;
      }
    }
  }

  const cleanAuditState = VALID_AUDIT_STATES.has(auditState) ? auditState : 'unreviewed';
  const cleanTags = Array.isArray(aiFeedbackTags)
    ? [...new Set(aiFeedbackTags.map((t) => String(t || '').trim()).filter((t) => VALID_TAG_IDS.has(t)))].slice(0, 8)
    : [];

  const reviewDoc = {
    unitId,
    itemId,
    status: cleanStatus,
    overrides: {},
    approvedSlideHashes: cleanStatus === 'approved' ? cleanHashes : {},
    reviewNote: String(reviewNote || '').trim().slice(0, 600),
    reviewedByUid: String(reviewerUid || ''),
    reviewedByEmail: String(reviewerEmail || '').trim().slice(0, 254),
    reviewedAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
    auditState: cleanAuditState,
    aiFeedbackTags: cleanTags,
    aiFeedbackText: String(aiFeedbackText || '').trim().slice(0, 1200),
    aiFeedbackTargetScId: String(aiFeedbackTargetScId || '').trim().slice(0, 32),
    auditedByUid: String(reviewerUid || ''),
    auditedAt: store.serverTimestamp(),
  };

  const sanitizedCanonical = sanitizeItemPayload(canonicalItem);
  const isApprovedPracticeItem =
    cleanStatus === 'approved' &&
    sanitizedCanonical.kind !== 'written_synthesis' &&
    sanitizedCanonical.eligibility?.spacedPractice !== false;

  const approvedDoc = isApprovedPracticeItem
    ? {
        unitId,
        itemId,
        status: 'approved',
        spacedPractice: true,
        itemPayload: sanitizedCanonical,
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

  try {
    const batch = store.writeBatch(store.db);
    batch.set(store.doc(store.db, 'units', unitId, 'questionReviews', itemId), reviewDoc);
    batch.set(store.doc(store.db, 'units', unitId, 'approvedBank', itemId), approvedDoc);
    await batch.commit();
    invalidateUnitBankCache(unitId);
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `units/${unitId}/questionReviews/${itemId}`);
  }

  return { reviewDoc, approvedDoc };
}

/**
 * Clear flagged AI revision state across a batch of items (e.g. after AI finishes a revision pass).
 */
export async function clearFlaggedItemFeedbackBatch({
  unitId = 'elements-and-compounds',
  items = [],
  reviewerUid,
  reviewerEmail = '',
  slideHashesByItemId = {},
}) {
  if (!unitId || !SAFE_ID_RE.test(unitId)) throw new Error('Invalid unit ID.');
  if (!Array.isArray(items) || items.length === 0) return;
  const store = await getPilotStore();

  for (let i = 0; i < items.length; i += 200) {
    const chunk = items.slice(i, i + 200);
    try {
      const batch = store.writeBatch(store.db);
      for (const item of chunk) {
        const itemId = String(item?.itemId || '').trim();
        if (!SAFE_ID_RE.test(itemId)) continue;
        const cleanStatus = ['draft', 'approved', 'archived'].includes(item.reviewStatus)
          ? item.reviewStatus
          : item.defaultReviewStatus || 'draft';
        const sanitizedPayload = sanitizeItemPayload(item);
        const rawHashes = slideHashesByItemId[itemId] || item.approvedSlideHashes || {};
        const cleanHashes = {};
        for (const [k, v] of Object.entries(rawHashes)) {
          if (SAFE_ID_RE.test(k) && typeof v === 'string' && v.length <= 64) {
            cleanHashes[k] = v;
          }
        }
        batch.set(store.doc(store.db, 'units', unitId, 'questionReviews', itemId), {
          unitId,
          itemId,
          status: cleanStatus,
          overrides: sanitizedPayload,
          approvedSlideHashes: cleanStatus === 'approved' ? cleanHashes : {},
          reviewNote: String(item.reviewNote || '').trim().slice(0, 600),
          reviewedByUid: String(reviewerUid || ''),
          reviewedByEmail: String(reviewerEmail || '').trim().slice(0, 254),
          reviewedAt: store.serverTimestamp(),
          updatedAt: store.serverTimestamp(),
          auditState: 'unreviewed',
          aiFeedbackTags: [],
          aiFeedbackText: '',
          aiFeedbackTargetScId: '',
          auditedByUid: String(reviewerUid || ''),
          auditedAt: store.serverTimestamp(),
        });
      }
      await batch.commit();
      invalidateUnitBankCache(unitId);
    } catch (err) {
      store.handleFirestoreError(err, store.OperationType.WRITE, `units/${unitId}/questionReviews`);
    }
  }
}

/**
 * Load all teacher SC-level gap requests for a unit (Teacher / Admin only).
 */
export async function loadUnitAuditNotes(unitId = 'elements-and-compounds') {
  if (!unitId || !SAFE_ID_RE.test(unitId)) return [];
  const store = await getPilotStore();
  const path = `units/${unitId}/auditNotes`;
  try {
    const q = store.query(
      store.collection(store.db, 'units', unitId, 'auditNotes'),
      store.limit(100)
    );
    const snap = await store.getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, path);
    return [];
  }
}

/**
 * Create a new SC-level missing question or gap note (Teacher / Admin only).
 */
export async function createUnitAuditNote({
  unitId = 'elements-and-compounds',
  lessonId,
  scId,
  noteText,
  userUid,
  userEmail = '',
}) {
  if (!unitId || !SAFE_ID_RE.test(unitId)) throw new Error('Invalid unit ID.');
  const cleanLessonId = String(lessonId || '').trim().slice(0, 64);
  const cleanScId = String(scId || '').trim().slice(0, 32);
  const cleanNoteText = String(noteText || '').trim().slice(0, 1200);
  if (!cleanLessonId || !cleanScId || !cleanNoteText) {
    throw new Error('Lesson, Success Criterion, and request note are required.');
  }
  const noteId = `gap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const store = await getPilotStore();
  const docData = {
    unitId,
    noteId,
    lessonId: cleanLessonId,
    scId: cleanScId,
    noteText: cleanNoteText,
    createdByUid: String(userUid || ''),
    createdByEmail: String(userEmail || '').trim().slice(0, 254),
    createdAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
  };
  try {
    await store.setDoc(store.doc(store.db, 'units', unitId, 'auditNotes', noteId), docData);
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.CREATE, `units/${unitId}/auditNotes/${noteId}`);
  }
  return docData;
}

/**
 * Delete a resolved SC-level gap note (Teacher / Admin only).
 */
export async function deleteUnitAuditNote({ unitId = 'elements-and-compounds', noteId }) {
  if (!unitId || !SAFE_ID_RE.test(unitId)) throw new Error('Invalid unit ID.');
  if (!noteId || !SAFE_ID_RE.test(noteId)) throw new Error('Invalid note ID.');
  const store = await getPilotStore();
  try {
    await store.deleteDoc(store.doc(store.db, 'units', unitId, 'auditNotes', noteId));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.DELETE, `units/${unitId}/auditNotes/${noteId}`);
  }
}
