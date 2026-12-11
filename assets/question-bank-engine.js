/**
 * Unified Slide-Grounded Question Bank Engine
 *
 * Bridges versioned unit JSON question banks, auto-extracted Slide Grounding Indices,
 * and Firestore teacher review/approval overlays into one shared engine powering:
 *  - Teacher Question Bank & Review Studio (side-by-side slide verification + drift detection)
 *  - Phase 4 Formative Tests ("Add from Approved Bank" for fixed & adaptive tests)
 *  - Phase 5 Spaced Practice (Plain Practice & Isotope Surge — approved auto-marked items only)
 */

import {
  QUESTION_BANK as EC_QUESTION_BANK,
  SLIDE_GROUNDING_INDEX as EC_SLIDE_INDEX,
} from '../elements-and-compounds/assets/question-bank-data.js';
import {
  PARAMETRIC_TEMPLATE_CATALOG,
  materializeAdaptiveTurn,
  evaluateTurnResponse,
} from './adaptive-engine.js';
import { decodeStimulusFromFirestore } from './question-stimulus-renderer.js';
import { deriveScRubric, getSubCriteria, getDefaultLevelLabel } from './lesson-criteria.js';

const UNIT_BANKS = {
  'elements-and-compounds': {
    unitId: 'elements-and-compounds',
    unitTitle: 'Elements & Compounds',
    unitDir: 'elements-and-compounds',
    bank: EC_QUESTION_BANK,
    slideIndex: EC_SLIDE_INDEX,
  },
};

export function listRegisteredQuestionBankUnits() {
  return Object.values(UNIT_BANKS).map((u) => ({
    unitId: u.unitId,
    unitTitle: u.unitTitle,
    unitDir: u.unitDir,
  }));
}

export function getUnitCanonicalQuestionBank(unitId = 'elements-and-compounds') {
  return UNIT_BANKS[unitId]?.bank || EC_QUESTION_BANK;
}

export function getUnitSlideGroundingIndex(unitId = 'elements-and-compounds') {
  return UNIT_BANKS[unitId]?.slideIndex || EC_SLIDE_INDEX;
}

export function getParametricTemplates() {
  return PARAMETRIC_TEMPLATE_CATALOG;
}

/**
 * Normalize text for short auto-mark comparisons (supports subscripts like H₂O -> H2O, spacing, dashes).
 */
function normalizeShortAnswer(raw, caseSensitive = false) {
  const subscriptMap = {
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
    '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
    '⁻': '-', '−': '-', '–': '-', '—': '-', '⁺': '+',
  };
  let s = String(raw || '')
    .trim()
    .replace(/[₀₁₂₃₄₅₆₇₈₉⁻−–—⁺]/g, (ch) => subscriptMap[ch] || ch)
    .replace(/\s+/g, ' ')
    .replace(/(^|\s)([+-])\s+(\d)/g, '$1$2$3')
    .replace(/[.,;]+$/g, '')
    .trim();
  if (!caseSensitive) s = s.toLowerCase();
  return s;
}

function parseLeadingNumber(raw) {
  const cleaned = normalizeShortAnswer(raw, false).replace(/,/g, '');
  const m = cleaned.match(/^([+-]?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Resolve linked slides and live slide drift status for an item against SLIDE_GROUNDING_INDEX.
 */
export function resolveItemSlideGrounding({ item, unitDir = 'elements-and-compounds', slideIndex, approvedSlideHashes = null }) {
  const lessonInfo = slideIndex?.[item.lessonId] || null;
  const slidesById = new Map((lessonInfo?.slides || []).map((s) => [s.slideId, s]));
  const sourceSlideIds = Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds : [];
  const baselineHashes = approvedSlideHashes || item.grounding?.sourceSlideHashes || {};

  const linkedSlides = [];
  const changedSlideIds = [];
  const missingSlideIds = [];

  for (const sid of sourceSlideIds) {
    const slide = slidesById.get(sid);
    if (!slide) {
      missingSlideIds.push(sid);
      continue;
    }
    const prevHash = baselineHashes?.[sid] || null;
    const isChanged = Boolean(prevHash && prevHash !== slide.textHash);
    if (isChanged) changedSlideIds.push(sid);
    const relHref = lessonInfo?.href ? `./${unitDir}/${lessonInfo.href.replace(/^\.\//, '')}#slide=${encodeURIComponent(sid)}` : '';
    linkedSlides.push({
      ...slide,
      isChanged,
      previousHash: prevHash,
      href: relHref,
    });
  }

  const scMeta =
    (lessonInfo?.successCriteria || []).find((sc) => sc.id === item.scId) || null;

  return {
    lessonTitle: lessonInfo?.title || item.lessonId,
    lessonNumber: lessonInfo?.lessonNumber || 0,
    scMeta,
    linkedSlides,
    changedSlideIds,
    missingSlideIds,
    hasSlideDrift: changedSlideIds.length > 0 || missingSlideIds.length > 0,
  };
}

export function normalizeWrittenParts(rawParts) {
  if (!Array.isArray(rawParts) || rawParts.length === 0) return [];
  return rawParts.slice(0, 8).map((p, idx) => {
    const rawLabel = String(p?.label || '').trim().toLowerCase();
    const label = /^[a-z]$/.test(rawLabel) ? rawLabel : String.fromCharCode(97 + idx);
    const parsedMarks = Number.parseInt(String(p?.maxMarks ?? 1), 10);
    const maxMarks = Number.isInteger(parsedMarks) ? Math.max(1, Math.min(2, parsedMarks)) : 1;
    return {
      label,
      prompt: String(p?.prompt || '').trim(),
      maxMarks,
      markingGuide: String(p?.markingGuide || '').trim(),
    };
  });
}

function summarizePartsMarkingGuide(parts) {
  return parts
    .map((p) => `(${p.label}) [${p.maxMarks} mark${p.maxMarks === 1 ? '' : 's'}]: ${p.markingGuide}`)
    .join(' ')
    .trim();
}

function stableCompareSnapshot(item) {
  if (!item || typeof item !== 'object') return {};
  const snap = {
    lessonId: item.lessonId || '',
    scId: item.scId || '',
    skillId: item.skillId || '',
    tier: Number(item.tier || 1),
    kind: item.kind || '',
    prompt: String(item.prompt || '').trim(),
    explanation: String(item.explanation || '').trim(),
    templateKey: String(item.templateKey || '').trim(),
    maxMarks: item.kind === 'written_synthesis' ? Number(item.maxMarks || 2) : undefined,
    markingGuide: item.kind === 'written_synthesis' ? String(item.markingGuide || '').trim() : undefined,
    parts: Array.isArray(item.parts) && item.parts.length > 0 ? normalizeWrittenParts(item.parts) : undefined,
    options: Array.isArray(item.options) ? item.options.map((o) => String(o || '').trim()) : undefined,
    correctOptionIndex: Number.isInteger(item.correctOptionIndex) ? item.correctOptionIndex : undefined,
    acceptedAnswers: Array.isArray(item.acceptedAnswers) ? item.acceptedAnswers.map((a) => String(a || '').trim()) : undefined,
    numericAnswer: typeof item.numericAnswer === 'number' ? item.numericAnswer : undefined,
    caseSensitive: typeof item.caseSensitive === 'boolean' ? item.caseSensitive : undefined,
    inputHint: item.kind === 'short_auto' ? String(item.inputHint || '').trim() : undefined,
    fields: Array.isArray(item.fields)
      ? item.fields.map((f) => ({
          key: f.key || '',
          label: f.label || '',
          acceptedAnswers: Array.isArray(f.acceptedAnswers) ? f.acceptedAnswers : [],
          numericAnswer: typeof f.numericAnswer === 'number' ? f.numericAnswer : null,
        }))
      : undefined,
    stimulus: item.stimulus || null,
    eligibility: {
      formative: item.eligibility?.formative !== false,
      spacedPractice: item.kind === 'written_synthesis' ? false : item.eligibility?.spacedPractice !== false,
    },
    sourceSlideIds: Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds : [],
  };
  return snap;
}

function applyOverridesToItem(baseItem, overrides) {
  if (!overrides || typeof overrides !== 'object' || Object.keys(overrides).length === 0) return baseItem;
  const next = { ...baseItem };
  if (typeof overrides.prompt === 'string' && overrides.prompt.trim()) next.prompt = overrides.prompt.trim();
  if (typeof overrides.explanation === 'string') next.explanation = overrides.explanation.trim();
  if (typeof overrides.markingGuide === 'string') next.markingGuide = overrides.markingGuide.trim();
  if (Number.isInteger(overrides.maxMarks) && overrides.maxMarks >= 1 && overrides.maxMarks <= 6) {
    next.maxMarks = overrides.maxMarks;
  }
  if ('parts' in overrides) {
    if (Array.isArray(overrides.parts) && overrides.parts.length > 0) {
      next.parts = normalizeWrittenParts(overrides.parts);
      next.maxMarks = next.parts.reduce((sum, p) => sum + p.maxMarks, 0);
      if (!String(overrides.markingGuide || '').trim()) {
        next.markingGuide = summarizePartsMarkingGuide(next.parts);
      }
    } else {
      delete next.parts;
    }
  } else if (next.kind === 'written_synthesis' && Array.isArray(next.parts) && next.parts.length > 0 && 'markingGuide' in overrides && !('parts' in overrides)) {
    // Legacy Firestore save before parts support shouldn't accidentally leave stale canonical parts misaligned
  }
  if ([1, 2, 3].includes(Number(overrides.tier))) next.tier = Number(overrides.tier);
  if (typeof overrides.skillId === 'string' && overrides.skillId.trim()) next.skillId = overrides.skillId.trim();
  if (typeof overrides.lessonId === 'string' && overrides.lessonId.trim()) next.lessonId = overrides.lessonId.trim();
  if (typeof overrides.scId === 'string' && overrides.scId.trim()) next.scId = overrides.scId.trim();
  if (Array.isArray(overrides.options) && overrides.options.length >= 2) {
    next.options = overrides.options.map((o) => String(o || '').trim()).filter(Boolean);
    const maxIdx = Math.max(0, next.options.length - 1);
    next.correctOptionIndex = Math.max(
      0,
      Math.min(maxIdx, Number.isInteger(overrides.correctOptionIndex) ? overrides.correctOptionIndex : (next.correctOptionIndex || 0))
    );
  }
  if (Array.isArray(overrides.optionMisconceptions)) {
    next.optionMisconceptions = overrides.optionMisconceptions;
  }
  if (Array.isArray(overrides.acceptedAnswers) && overrides.acceptedAnswers.length > 0) {
    next.acceptedAnswers = overrides.acceptedAnswers.map((a) => String(a || '').trim()).filter(Boolean);
  }
  if (typeof overrides.numericAnswer === 'number' && Number.isFinite(overrides.numericAnswer)) {
    next.numericAnswer = overrides.numericAnswer;
  } else if (overrides.numericAnswer === null) {
    delete next.numericAnswer;
  }
  if (typeof overrides.numericTolerance === 'number' && Number.isFinite(overrides.numericTolerance)) {
    next.numericTolerance = Math.max(0, overrides.numericTolerance);
  }
  if (typeof overrides.caseSensitive === 'boolean') next.caseSensitive = overrides.caseSensitive;
  if (typeof overrides.inputHint === 'string') next.inputHint = overrides.inputHint.trim();
  if (typeof overrides.misconceptionId === 'string' || overrides.misconceptionId === null) {
    next.misconceptionId = overrides.misconceptionId;
  }
  if (typeof overrides.templateKey === 'string' && overrides.templateKey.trim()) {
    next.templateKey = overrides.templateKey.trim();
  }
  if (overrides.grounding && typeof overrides.grounding === 'object') {
    next.grounding = {
      ...(next.grounding || {}),
      ...(Array.isArray(overrides.grounding.sourceSlideIds) && overrides.grounding.sourceSlideIds.length > 0
        ? { sourceSlideIds: overrides.grounding.sourceSlideIds }
        : {}),
      ...(typeof overrides.grounding.groundingNote === 'string' && overrides.grounding.groundingNote.trim()
        ? { groundingNote: overrides.grounding.groundingNote.trim() }
        : {}),
    };
  }
  if (overrides.eligibility && typeof overrides.eligibility === 'object') {
    next.eligibility = {
      formative: overrides.eligibility.formative !== false,
      spacedPractice: next.kind === 'written_synthesis' ? false : overrides.eligibility.spacedPractice !== false,
    };
  }
  if ('stimulus' in overrides) {
    next.stimulus =
      overrides.stimulus && typeof overrides.stimulus === 'object'
        ? decodeStimulusFromFirestore(overrides.stimulus)
        : null;
  }
  if (Array.isArray(overrides.fields) && overrides.fields.length > 0) {
    next.fields = overrides.fields;
  }
  return next;
}

/**
 * Merge canonical JSON bank + Slide Grounding Index + Firestore teacher reviews (or student approvedBank overlays).
 */
export function resolveUnifiedQuestionBank({
  unitId = 'elements-and-compounds',
  reviewOverlays = [],
  approvedOverlays = null,
  includeUnapproved = false,
} = {}) {
  const unitEntry = UNIT_BANKS[unitId] || UNIT_BANKS['elements-and-compounds'];
  const canonical = unitEntry.bank;
  const slideIndex = unitEntry.slideIndex;

  const overlayMap = new Map();
  if (Array.isArray(approvedOverlays)) {
    for (const doc of approvedOverlays) {
      if (doc?.itemId || doc?.id) overlayMap.set(doc.itemId || doc.id, doc);
    }
  } else if (Array.isArray(reviewOverlays)) {
    for (const doc of reviewOverlays) {
      if (doc?.itemId || doc?.id) overlayMap.set(doc.itemId || doc.id, doc);
    }
  }

  const canonicalIds = new Set();
  const mergedItems = [];

  for (const rawItem of canonical.items || []) {
    canonicalIds.add(rawItem.itemId);
    const overlay = overlayMap.get(rawItem.itemId) || null;
    const rawOverlayObj =
      overlay?.overrides && typeof overlay.overrides === 'object' && Object.keys(overlay.overrides).length > 0
        ? overlay.overrides
        : overlay?.itemPayload && typeof overlay.itemPayload === 'object' && Object.keys(overlay.itemPayload).length > 0
          ? overlay.itemPayload
          : null;
    const item = rawOverlayObj ? applyOverridesToItem(rawItem, rawOverlayObj) : { ...rawItem };
    const hasCanonicalOverride = Boolean(
      rawOverlayObj && JSON.stringify(stableCompareSnapshot(rawItem)) !== JSON.stringify(stableCompareSnapshot(item))
    );

    const effectiveStatus = overlay?.status || item.defaultReviewStatus || 'draft';
    const validAuditStates = new Set(['unreviewed', 'verified', 'needs_ai_revision']);
    const auditState = validAuditStates.has(overlay?.auditState) ? overlay.auditState : 'unreviewed';
    const aiFeedbackTags = Array.isArray(overlay?.aiFeedbackTags) ? overlay.aiFeedbackTags : [];
    const aiFeedbackText = typeof overlay?.aiFeedbackText === 'string' ? overlay.aiFeedbackText : '';
    const aiFeedbackTargetScId = typeof overlay?.aiFeedbackTargetScId === 'string' ? overlay.aiFeedbackTargetScId : '';
    const groundingMeta = resolveItemSlideGrounding({
      item,
      unitDir: unitEntry.unitDir,
      slideIndex,
      approvedSlideHashes: overlay?.approvedSlideHashes || item.grounding?.sourceSlideHashes || null,
    });
    const needsRecheck = effectiveStatus === 'approved' && groundingMeta.hasSlideDrift;

    mergedItems.push({
      ...item,
      source: 'canonical',
      canonicalItem: rawItem,
      hasCanonicalOverride,
      reviewStatus: effectiveStatus,
      needsRecheck,
      reviewNote: overlay?.reviewNote || '',
      reviewedByUid: overlay?.reviewedByUid || null,
      reviewedByEmail: overlay?.reviewedByEmail || '',
      reviewedAt: overlay?.reviewedAt || null,
      auditState,
      aiFeedbackTags,
      aiFeedbackText,
      aiFeedbackTargetScId,
      auditedByUid: overlay?.auditedByUid || null,
      auditedAt: overlay?.auditedAt || null,
      approvedSlideHashes: overlay?.approvedSlideHashes || item.grounding?.sourceSlideHashes || {},
      groundingMeta,
    });
  }

  // Append custom teacher-authored grounded items from Firestore overlays
  for (const [id, overlay] of overlayMap.entries()) {
    if (canonicalIds.has(id)) continue;
    const payload = overlay?.overrides || overlay?.itemPayload;
    if (!payload || !payload.kind) continue;
    const item = {
      itemId: id,
      unitId: unitEntry.unitId,
      lessonId: payload.lessonId || 'lesson-1',
      scId: payload.scId || 'sc-1',
      skillId: payload.skillId || canonical.microSkills[0]?.skillId || 'l1-particles',
      tier: [1, 2, 3].includes(Number(payload.tier)) ? Number(payload.tier) : 1,
      kind: payload.kind,
      prompt: payload.prompt || '',
      options: payload.options,
      correctOptionIndex: payload.correctOptionIndex,
      optionMisconceptions: payload.optionMisconceptions,
      acceptedAnswers: payload.acceptedAnswers,
      numericAnswer: payload.numericAnswer,
      numericTolerance: payload.numericTolerance,
      caseSensitive: payload.caseSensitive,
      inputHint: payload.inputHint,
      misconceptionId: payload.misconceptionId,
      templateKey: payload.templateKey,
      maxMarks: payload.maxMarks,
      parts: normalizeWrittenParts(payload.parts),
      markingGuide: payload.markingGuide,
      explanation: payload.explanation || '',
      stimulus:
        payload.stimulus && typeof payload.stimulus === 'object'
          ? decodeStimulusFromFirestore(payload.stimulus)
          : null,
      fields: Array.isArray(payload.fields) ? payload.fields : undefined,
      eligibility: {
        formative: payload.eligibility?.formative !== false,
        spacedPractice: payload.kind === 'written_synthesis' ? false : payload.eligibility?.spacedPractice !== false,
      },
      grounding: payload.grounding || { sourceSlideIds: [], groundingNote: '' },
      defaultReviewStatus: 'draft',
    };
    if (item.kind === 'written_synthesis' && item.parts.length > 0) {
      item.maxMarks = item.parts.reduce((sum, p) => sum + p.maxMarks, 0);
      item.markingGuide = summarizePartsMarkingGuide(item.parts) || item.markingGuide;
    }
    const effectiveStatus = overlay?.status || 'draft';
    const validAuditStates = new Set(['unreviewed', 'verified', 'needs_ai_revision']);
    const auditState = validAuditStates.has(overlay?.auditState) ? overlay.auditState : 'unreviewed';
    const aiFeedbackTags = Array.isArray(overlay?.aiFeedbackTags) ? overlay.aiFeedbackTags : [];
    const aiFeedbackText = typeof overlay?.aiFeedbackText === 'string' ? overlay.aiFeedbackText : '';
    const aiFeedbackTargetScId = typeof overlay?.aiFeedbackTargetScId === 'string' ? overlay.aiFeedbackTargetScId : '';
    const groundingMeta = resolveItemSlideGrounding({
      item,
      unitDir: unitEntry.unitDir,
      slideIndex,
      approvedSlideHashes: overlay?.approvedSlideHashes || null,
    });
    const needsRecheck = effectiveStatus === 'approved' && groundingMeta.hasSlideDrift;
    mergedItems.push({
      ...item,
      source: 'custom',
      reviewStatus: effectiveStatus,
      needsRecheck,
      reviewNote: overlay?.reviewNote || '',
      reviewedByUid: overlay?.reviewedByUid || null,
      reviewedByEmail: overlay?.reviewedByEmail || '',
      reviewedAt: overlay?.reviewedAt || null,
      auditState,
      aiFeedbackTags,
      aiFeedbackText,
      aiFeedbackTargetScId,
      auditedByUid: overlay?.auditedByUid || null,
      auditedAt: overlay?.auditedAt || null,
      approvedSlideHashes: overlay?.approvedSlideHashes || {},
      groundingMeta,
    });
  }

  const visibleItems = includeUnapproved
    ? mergedItems
    : mergedItems.filter((it) => it.reviewStatus === 'approved');

  return {
    ...canonical,
    unitId: unitEntry.unitId,
    unitTitle: unitEntry.unitTitle,
    unitDir: unitEntry.unitDir,
    slideIndex,
    allBankItems: mergedItems,
    items: visibleItems,
  };
}

export function groupItemsByLessonAndSc({ items = [], slideIndex = {} }) {
  const lessons = Object.values(slideIndex)
    .filter((l) => l.status === 'published')
    .sort((a, b) => a.lessonNumber - b.lessonNumber);

  const byKey = new Map();
  for (const it of items) {
    const key = `${it.lessonId}::${it.scId}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(it);
  }

  const groups = [];
  const usedKeys = new Set();

  for (const lesson of lessons) {
    for (const sc of lesson.successCriteria || []) {
      const key = `${lesson.lessonId}::${sc.id}`;
      usedKeys.add(key);
      const groupItems = [...(byKey.get(key) || [])].sort((a, b) =>
        String(a.itemId || '').localeCompare(String(b.itemId || ''))
      );
      if (groupItems.length === 0) continue;
      groups.push({
        key,
        lessonId: lesson.lessonId,
        lessonNumber: lesson.lessonNumber,
        lessonTitle: lesson.title,
        scId: sc.id,
        scLabel: sc.label || sc.id.toUpperCase(),
        scText: sc.text || '',
        items: groupItems,
        verifiedCount: groupItems.filter((x) => x.auditState === 'verified').length,
        flaggedCount: groupItems.filter((x) => x.auditState === 'needs_ai_revision').length,
      });
    }
  }

  for (const [key, list] of byKey.entries()) {
    if (usedKeys.has(key) || list.length === 0) continue;
    const first = list[0];
    groups.push({
      key,
      lessonId: first.lessonId,
      lessonNumber: first.groundingMeta?.lessonNumber || 99,
      lessonTitle: first.groundingMeta?.lessonTitle || first.lessonId,
      scId: first.scId,
      scLabel: first.groundingMeta?.scMeta?.label || String(first.scId || '').toUpperCase(),
      scText: first.groundingMeta?.scMeta?.text || '',
      items: [...list].sort((a, b) => String(a.itemId || '').localeCompare(String(b.itemId || ''))),
      verifiedCount: list.filter((x) => x.auditState === 'verified').length,
      flaggedCount: list.filter((x) => x.auditState === 'needs_ai_revision').length,
    });
  }

  return groups;
}

/**
 * Compute per-lesson, per-SC coverage matrix for the Teacher Review Studio.
 */
export function computeCoverageMatrix({ items = [], slideIndex = {}, auditNotes = [] }) {
  const lessons = Object.values(slideIndex)
    .filter((l) => l.status === 'published')
    .sort((a, b) => a.lessonNumber - b.lessonNumber);

  const byKey = new Map();
  for (const it of items) {
    if (it.reviewStatus === 'archived') continue;
    const key = `${it.lessonId}::${it.scId}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(it);
  }

  const notesByKey = new Map();
  for (const note of auditNotes) {
    const key = `${note.lessonId}::${note.scId}`;
    notesByKey.set(key, (notesByKey.get(key) || 0) + 1);
  }

  return lessons.map((lesson) => {
    const criteria = (lesson.successCriteria || []).map((sc) => {
      const key = `${lesson.lessonId}::${sc.id}`;
      const list = byKey.get(key) || [];
      const approved = list.filter((x) => x.reviewStatus === 'approved' && !x.needsRecheck).length;
      const needsRecheck = list.filter((x) => x.needsRecheck).length;
      const draft = list.filter((x) => x.reviewStatus === 'draft').length;
      const verified = list.filter((x) => x.auditState === 'verified').length;
      const flagged = list.filter((x) => x.auditState === 'needs_ai_revision').length;
      const unreviewed = list.filter((x) => !x.auditState || x.auditState === 'unreviewed').length;
      const gapCount = notesByKey.get(key) || 0;
      const autoMarked = list.filter((x) => x.kind !== 'written_synthesis').length;
      const written = list.filter((x) => x.kind === 'written_synthesis').length;

      const rubric = deriveScRubric(sc, lesson);
      const declaredSubs = getSubCriteria(sc);
      const subCriteria = declaredSubs.map((sub) => {
        const subItems = list.filter((x) => x.skillId === sub.id);
        const srsCount = subItems.filter(
          (x) => x.kind !== 'written_synthesis' && x.eligibility?.spacedPractice !== false
        ).length;
        const formativeCount = subItems.filter((x) => x.eligibility?.formative !== false).length;
        const missingSrs = Boolean(sub.requiredModes?.spacedPractice) && srsCount === 0;
        const missingFmt = Boolean(sub.requiredModes?.formative) && formativeCount === 0;
        const gapReason =
          missingSrs && missingFmt
            ? 'Missing SRS & Formative'
            : missingSrs
              ? 'Missing SRS'
              : missingFmt
                ? 'Missing Formative'
                : 'Complete';
        return {
          skillId: sub.id,
          level: sub.level,
          levelLabel: sub.levelLabel || getDefaultLevelLabel(sub.level, rubric.maxLevel),
          maxLevel: rubric.maxLevel,
          label: sub.label,
          canDo: sub.canDo,
          requiredModes: sub.requiredModes,
          recommendedFormats: sub.recommendedFormats || [],
          total: subItems.length,
          approved: subItems.filter((x) => x.reviewStatus === 'approved' && !x.needsRecheck).length,
          draft: subItems.filter((x) => x.reviewStatus === 'draft').length,
          needsRecheck: subItems.filter((x) => x.needsRecheck).length,
          srsCount,
          formativeCount,
          hasGap: missingSrs || missingFmt,
          gapReason,
        };
      });

      const subGapCount = subCriteria.filter((s) => s.hasGap).length;

      return {
        lessonId: lesson.lessonId,
        scId: sc.id,
        label: sc.label,
        text: sc.text,
        maxLevel: rubric.maxLevel,
        rubric,
        subCriteria,
        subGapCount,
        total: list.length,
        approved,
        needsRecheck,
        draft,
        verified,
        flagged,
        unreviewed,
        gapCount,
        autoMarked,
        written,
      };
    });
    return {
      lessonId: lesson.lessonId,
      lessonNumber: lesson.lessonNumber,
      title: lesson.title,
      criteria,
      totalApproved: criteria.reduce((s, c) => s + c.approved + c.needsRecheck, 0),
      totalDraft: criteria.reduce((s, c) => s + c.draft, 0),
      totalRecheck: criteria.reduce((s, c) => s + c.needsRecheck, 0),
      totalVerified: criteria.reduce((s, c) => s + c.verified, 0),
      totalFlagged: criteria.reduce((s, c) => s + c.flagged, 0),
    };
  });
}

/**
 * Materialize ANY unified bank item (static_mcq, short_auto, parametric_mcq, parametric_structured, written_synthesis)
 * into a rendered turn ready for student response or live teacher preview.
 */
export function materializeUnifiedItemTurn({ item, studentUid = 'student', reviewNumber = 1, dayKey = '', seedSalt = '' }) {
  if (item.kind === 'short_auto') {
    const accepted = Array.isArray(item.acceptedAnswers) ? item.acceptedAnswers : [];
    const expectedDisplay = accepted[0] || (item.numericAnswer != null ? String(item.numericAnswer) : '');
    return {
      turnIndex: reviewNumber,
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 1),
      kind: 'short_auto',
      renderedKind: 'structured',
      seed: reviewNumber,
      variantKey: 'short_auto',
      renderedPrompt: String(item.prompt || ''),
      renderedOptions: [],
      stimulus: item.stimulus || null,
      inputPlaceholder: item.inputHint || 'Type your short answer',
      inputHint: item.inputHint || '',
      evalMeta: {
        mode: 'short_auto',
        acceptedAnswers: accepted,
        numericAnswer: typeof item.numericAnswer === 'number' ? item.numericAnswer : null,
        numericTolerance: typeof item.numericTolerance === 'number' ? item.numericTolerance : 0,
        caseSensitive: Boolean(item.caseSensitive),
        expectedDisplay,
        misconceptionId: item.misconceptionId || null,
        explanation: item.explanation || '',
      },
    };
  }

  const turn = materializeAdaptiveTurn({
    item,
    turnIndex: reviewNumber,
    studentUid: studentUid || 'student',
    testId: `unified_${dayKey || 'preview'}${seedSalt ? `_${seedSalt}` : ''}`,
  });

  if (item.explanation && turn?.evalMeta && !turn.evalMeta.explanation) {
    turn.evalMeta.explanation = item.explanation;
  }
  return turn;
}

/**
 * Evaluate a response against a materialized unified turn across all 4 formats.
 */
export function evaluateUnifiedItemResponse({ turn, response, bank }) {
  const meta = turn?.evalMeta || {};
  let result;

  if (meta.mode === 'short_auto') {
    const rawText = String(response?.text || '').trim();
    const normStudent = normalizeShortAnswer(rawText, meta.caseSensitive);
    let isCorrect = false;

    if (normStudent) {
      if (Array.isArray(meta.acceptedAnswers)) {
        for (const ans of meta.acceptedAnswers) {
          if (normalizeShortAnswer(ans, meta.caseSensitive) === normStudent) {
            isCorrect = true;
            break;
          }
        }
      }
      if (!isCorrect && typeof meta.numericAnswer === 'number' && Number.isFinite(meta.numericAnswer)) {
        const parsedNum = parseLeadingNumber(rawText);
        if (parsedNum !== null && Math.abs(parsedNum - meta.numericAnswer) <= Number(meta.numericTolerance || 0)) {
          isCorrect = true;
        }
      }
    }

    result = {
      isAutoMarked: true,
      isCorrect,
      misconceptionId: isCorrect ? null : (meta.misconceptionId || null),
      studentAnswerDisplay: rawText || 'No answer entered',
    };
  } else {
    result = evaluateTurnResponse(turn, response);
  }

  const misconception =
    !result.isCorrect && result.misconceptionId && bank?.misconceptions?.[result.misconceptionId]
      ? {
          id: result.misconceptionId,
          ...bank.misconceptions[result.misconceptionId],
        }
      : null;

  let expectedDisplay = '';
  if (turn?.renderedKind === 'mcq') {
    const idx = turn?.evalMeta?.correctIndex;
    expectedDisplay = Number.isInteger(idx) ? turn.renderedOptions?.[idx] || '' : '';
  } else if (turn?.evalMeta?.expectedDisplay) {
    expectedDisplay = turn.evalMeta.expectedDisplay;
  }

  return {
    ...result,
    expectedDisplay,
    explanation: meta.explanation || '',
    misconception,
  };
}

/**
 * Convert an approved bank item into a Phase 4 fixed-order formative question.
 */
export function convertBankItemToFixedQuestion(item, order = 1, seedSalt = 'fixed') {
  if (item.kind === 'static_mcq') {
    return {
      id: `${item.itemId}_${order}`,
      order,
      type: 'mcq',
      prompt: item.prompt,
      stimulus: item.stimulus || null,
      maxMarks: 1,
      options: [...(item.options || [])],
      correctOptionIndex: Number(item.correctOptionIndex || 0),
      markingGuide: item.explanation || '',
      sourceBankItemId: item.itemId,
    };
  }
  if (item.kind === 'parametric_mcq') {
    const sample = materializeUnifiedItemTurn({ item, studentUid: 'teacher', reviewNumber: order, dayKey: seedSalt });
    return {
      id: `${item.itemId}_${order}`,
      order,
      type: 'mcq',
      prompt: sample.renderedPrompt,
      stimulus: sample.stimulus || item.stimulus || null,
      maxMarks: 1,
      options: [...(sample.renderedOptions || [])],
      correctOptionIndex: Number(sample.evalMeta?.correctIndex || 0),
      markingGuide: item.explanation || '',
      sourceBankItemId: item.itemId,
    };
  }
  if (item.kind === 'short_auto') {
    const expected = (item.acceptedAnswers || [])[0] || String(item.numericAnswer ?? '');
    return {
      id: `${item.itemId}_${order}`,
      order,
      type: 'written',
      prompt: item.prompt,
      stimulus: item.stimulus || null,
      maxMarks: 1,
      options: [],
      correctOptionIndex: 0,
      markingGuide: `Expected: ${expected}.${item.explanation ? ` ${item.explanation}` : ''}`,
      sourceBankItemId: item.itemId,
    };
  }
  if (item.kind === 'short_clozes') {
    const expectedSummary = (item.fields || [])
      .map((f) => `${f.label || f.key}: ${(f.acceptedAnswers || [])[0] ?? f.numericAnswer ?? ''}`)
      .join(' · ');
    return {
      id: `${item.itemId}_${order}`,
      order,
      type: 'written',
      prompt: item.prompt,
      stimulus: item.stimulus || null,
      maxMarks: Math.max(1, Math.min(4, (item.fields || []).length || 1)),
      options: [],
      correctOptionIndex: 0,
      markingGuide: `Expected: ${expectedSummary}.${item.explanation ? ` ${item.explanation}` : ''}`,
      sourceBankItemId: item.itemId,
    };
  }
  if (item.kind === 'parametric_structured') {
    const sample = materializeUnifiedItemTurn({ item, studentUid: 'teacher', reviewNumber: order, dayKey: seedSalt });
    return {
      id: `${item.itemId}_${order}`,
      order,
      type: 'written',
      prompt: sample.renderedPrompt,
      stimulus: sample.stimulus || item.stimulus || null,
      maxMarks: 1,
      options: [],
      correctOptionIndex: 0,
      markingGuide: `Expected: ${sample.evalMeta?.expectedDisplay || ''}`,
      sourceBankItemId: item.itemId,
    };
  }
  // written_synthesis (supports both static and parametric templateKey, and structured parts[])
  if (item.templateKey) {
    const sample = materializeUnifiedItemTurn({ item, studentUid: 'teacher', reviewNumber: order, dayKey: seedSalt });
    const parts = normalizeWrittenParts(sample?.parts?.length ? sample.parts : item.parts);
    const computedMarks = parts.length > 0 ? parts.reduce((sum, p) => sum + p.maxMarks, 0) : Number(item.maxMarks || sample?.maxMarks || 2);
    const guide = parts.length > 0 ? summarizePartsMarkingGuide(parts) : (sample?.markingGuide || item.markingGuide || '');
    return {
      id: `${item.itemId}_${order}`,
      order,
      type: 'written',
      prompt: sample?.renderedPrompt || item.prompt || '',
      stimulus: sample?.stimulus || item.stimulus || null,
      maxMarks: computedMarks,
      parts,
      options: [],
      correctOptionIndex: 0,
      markingGuide: guide,
      sourceBankItemId: item.itemId,
    };
  }
  const staticParts = normalizeWrittenParts(item.parts);
  const staticMaxMarks = staticParts.length > 0 ? staticParts.reduce((sum, p) => sum + p.maxMarks, 0) : Number(item.maxMarks || 2);
  const staticGuide = staticParts.length > 0 ? summarizePartsMarkingGuide(staticParts) : (item.markingGuide || '');
  return {
    id: `${item.itemId}_${order}`,
    order,
    type: 'written',
    prompt: item.prompt,
    stimulus: item.stimulus || null,
    maxMarks: staticMaxMarks,
    parts: staticParts,
    options: [],
    correctOptionIndex: 0,
    markingGuide: staticGuide,
    sourceBankItemId: item.itemId,
  };
}

/**
 * Convert an approved bank item into a Phase 4 adaptive bank item.
 */
export function convertBankItemToAdaptiveItem(item) {
  if (item.kind === 'short_auto') {
    const expected = (item.acceptedAnswers || [])[0] || String(item.numericAnswer ?? '');
    return {
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 2),
      kind: 'written_synthesis',
      maxMarks: 1,
      prompt: item.prompt,
      stimulus: item.stimulus || null,
      markingGuide: `Exact answer: ${expected}.${item.explanation ? ` ${item.explanation}` : ''}`,
    };
  }
  if (item.kind === 'short_clozes') {
    return {
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 2),
      kind: 'short_clozes',
      prompt: item.prompt,
      fields: Array.isArray(item.fields) ? item.fields : [],
      stimulus: item.stimulus || null,
      misconceptionId: item.misconceptionId || null,
      explanation: item.explanation || '',
    };
  }
  if (item.kind === 'parametric_mcq' || item.kind === 'parametric_structured') {
    return {
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 1),
      kind: item.kind,
      templateKey: item.templateKey,
      stimulus: item.stimulus || null,
    };
  }
  if (item.kind === 'written_synthesis') {
    const parts = normalizeWrittenParts(item.parts);
    const maxMarks = parts.length > 0 ? parts.reduce((sum, p) => sum + p.maxMarks, 0) : Number(item.maxMarks || 2);
    const markingGuide = parts.length > 0 ? summarizePartsMarkingGuide(parts) : (item.markingGuide || '');
    return {
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 3),
      kind: 'written_synthesis',
      ...(item.templateKey ? { templateKey: item.templateKey } : {}),
      maxMarks,
      ...(parts.length > 0 ? { parts } : {}),
      prompt: item.prompt || '',
      stimulus: item.stimulus || null,
      markingGuide,
    };
  }
  return {
    itemId: item.itemId,
    skillId: item.skillId,
    tier: Number(item.tier || 1),
    kind: 'static_mcq',
    prompt: item.prompt,
    stimulus: item.stimulus || null,
    options: [...(item.options || [])],
    correctOptionIndex: Number(item.correctOptionIndex || 0),
    optionMisconceptions: Array.isArray(item.optionMisconceptions) ? [...item.optionMisconceptions] : [],
    shuffleOptions: true,
  };
}
