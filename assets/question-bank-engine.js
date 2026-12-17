/**
 * Unified Slide-Grounded Question Bank Engine (Full Teacher + Grounding API)
 *
 * Extends ./question-bank-core.js with the generated SLIDE_GROUNDING_INDEX,
 * drift-aware coverage matrices, and Phase 4 Formative Test bank converters.
 */

import { UNIT_TEACHER_REGISTRY } from './unit-teacher-registry.js';
import {
  deriveScRubric,
  deriveBlueprintTargetStatus,
  getSubCriteria,
  getDefaultLevelLabel,
} from './lesson-criteria.js';
import {
  registerQuestionBankUnit,
  listRegisteredQuestionBankUnits,
  getUnitCanonicalQuestionBank,
  getParametricTemplates,
  resolveItemSlideGrounding,
  normalizeWrittenParts,
  resolveUnifiedQuestionBank as resolveCoreUnifiedQuestionBank,
  materializeUnifiedItemTurn,
  evaluateUnifiedItemResponse,
} from './question-bank-core.js';

export {
  registerQuestionBankUnit,
  listRegisteredQuestionBankUnits,
  getUnitCanonicalQuestionBank,
  getParametricTemplates,
  resolveItemSlideGrounding,
  normalizeWrittenParts,
  materializeUnifiedItemTurn,
  evaluateUnifiedItemResponse,
};

const UNIT_SLIDE_INDICES = {};
const UNIT_BLUEPRINTS = {};
for (const [unitId, entry] of Object.entries(UNIT_TEACHER_REGISTRY || {})) {
  UNIT_SLIDE_INDICES[unitId] = entry.slideIndex || {};
  UNIT_BLUEPRINTS[unitId] = entry.blueprint || null;
}

export function getUnitSlideGroundingIndex(unitId = 'elements-and-compounds') {
  return (
    UNIT_SLIDE_INDICES[unitId] ||
    UNIT_SLIDE_INDICES['elements-and-compounds'] ||
    Object.values(UNIT_SLIDE_INDICES)[0] ||
    {}
  );
}

export function getUnitBlueprint(unitId = 'elements-and-compounds') {
  if (Object.prototype.hasOwnProperty.call(UNIT_BLUEPRINTS, unitId)) {
    return UNIT_BLUEPRINTS[unitId] || null;
  }
  return UNIT_BLUEPRINTS['elements-and-compounds'] || null;
}

function summarizePartsMarkingGuide(parts) {
  return parts
    .map((p) => `(${p.label}) [${p.maxMarks} mark${p.maxMarks === 1 ? '' : 's'}]: ${p.markingGuide}`)
    .join(' ')
    .trim();
}

/**
 * Merge canonical JSON bank + Slide Grounding Index + Firestore teacher reviews (or student approvedBank overlays).
 */
export function resolveUnifiedQuestionBank(options = {}) {
  const unitId = options.unitId || 'elements-and-compounds';
  return resolveCoreUnifiedQuestionBank({
    ...options,
    slideIndex: options.slideIndex || getUnitSlideGroundingIndex(unitId),
  });
}

export function groupItemsByLessonAndSc({ items = [], slideIndex = {}, includeDrafts = false }) {
  const lessons = Object.values(slideIndex)
    .filter((l) => (includeDrafts ? true : l.status === 'published'))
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
        lessonStatus: lesson.status || 'published',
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
      lessonStatus: slideIndex?.[first.lessonId]?.status || 'draft',
      scId: first.scId,
      scLabel: first.groundingMeta?.scMeta?.label || String(first.scId || '').toUpperCase(),
      scText: first.groundingMeta?.scMeta?.text || '',
      items: [...list].sort((a, b) => String(a.itemId || '').localeCompare(String(b.itemId || ''))),
      verifiedCount: list.filter((x) => x.auditState === 'verified').length,
      flaggedCount: list.filter((x) => x.auditState === 'needs_ai_revision').length,
    });
  }

  groups.sort((a, b) =>
    a.lessonNumber !== b.lessonNumber
      ? a.lessonNumber - b.lessonNumber
      : String(a.scId || '').localeCompare(String(b.scId || ''), undefined, { numeric: true })
  );

  return groups;
}

function isItemSlideGrounded(item) {
  if (item?.groundingMeta) {
    return Boolean(item.groundingMeta.isSlideGrounded);
  }
  return Array.isArray(item?.grounding?.sourceSlideIds) && item.grounding.sourceSlideIds.length > 0;
}

/**
 * Compute per-lesson, per-SC coverage matrix for the Teacher Review Studio.
 */
export function computeCoverageMatrix({
  items = [],
  slideIndex = {},
  auditNotes = [],
  unitBlueprint = null,
  includeDrafts = false,
}) {
  const lessons = Object.values(slideIndex)
    .filter((l) => (includeDrafts ? true : l.status === 'published'))
    .sort((a, b) => a.lessonNumber - b.lessonNumber);

  const blueprintTargets = Array.isArray(unitBlueprint?.targetQuestions) ? unitBlueprint.targetQuestions : [];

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
      const groundedCount = list.filter(isItemSlideGrounded).length;
      const ungroundedCount = list.length - groundedCount;
      const gapCount = notesByKey.get(key) || 0;
      const autoMarked = list.filter((x) => x.kind !== 'written_synthesis').length;
      const written = list.filter((x) => x.kind === 'written_synthesis').length;

      const rubric = deriveScRubric(sc, lesson, { items, blueprintTargets });
      const declaredSubs = getSubCriteria(sc);
      const subCriteria = declaredSubs.map((sub) => {
        const subItems = list.filter((x) => x.skillId === sub.id);
        const srsCount = subItems.filter(
          (x) => x.kind !== 'written_synthesis' && x.eligibility?.spacedPractice !== false
        ).length;
        const formativeCount = subItems.filter((x) => x.eligibility?.formative !== false).length;
        const subGroundedCount = subItems.filter(isItemSlideGrounded).length;
        const missingSrs = Boolean(sub.requiredModes?.spacedPractice) && srsCount === 0;
        const missingFmt = Boolean(sub.requiredModes?.formative) && formativeCount === 0;
        const hasSlideGap = subItems.length > 0 && subGroundedCount === 0;
        let gapReason = 'Complete';
        if (missingSrs && missingFmt) gapReason = 'Missing SRS & Formative';
        else if (missingSrs) gapReason = 'Missing SRS';
        else if (missingFmt) gapReason = 'Missing Formative';
        else if (hasSlideGap) gapReason = 'Needs Slides';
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
          groundedCount: subGroundedCount,
          approved: subItems.filter((x) => x.reviewStatus === 'approved' && !x.needsRecheck).length,
          draft: subItems.filter((x) => x.reviewStatus === 'draft').length,
          needsRecheck: subItems.filter((x) => x.needsRecheck).length,
          srsCount,
          formativeCount,
          hasSlideGap,
          hasGap: missingSrs || missingFmt || hasSlideGap,
          gapReason,
        };
      });

      const subGapCount = subCriteria.filter((s) => s.hasGap).length;
      const slideGapCount = subCriteria.filter((s) => s.hasSlideGap).length;

      return {
        lessonId: lesson.lessonId,
        scId: sc.id,
        label: sc.label,
        text: sc.text,
        maxLevel: rubric.maxLevel,
        rubric,
        subCriteria,
        subGapCount,
        slideGapCount,
        total: list.length,
        groundedCount,
        ungroundedCount,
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

    const mappedTargets = blueprintTargets.filter((t) => t.mapping?.lessonId === lesson.lessonId);
    const targetStatuses = mappedTargets.map((t) => deriveBlueprintTargetStatus(t, items, slideIndex));
    const slideCount = Array.isArray(lesson.slides) ? lesson.slides.length : 0;

    return {
      lessonId: lesson.lessonId,
      lessonNumber: lesson.lessonNumber,
      title: lesson.title,
      lessonStatus: lesson.status || 'published',
      isDraftLesson: (lesson.status || 'published') !== 'published',
      deckExists: lesson.deckExists !== undefined ? Boolean(lesson.deckExists) : slideCount > 0,
      slideCount,
      criteria,
      totalItems: criteria.reduce((s, c) => s + c.total, 0),
      totalGrounded: criteria.reduce((s, c) => s + c.groundedCount, 0),
      totalUngrounded: criteria.reduce((s, c) => s + c.ungroundedCount, 0),
      totalApproved: criteria.reduce((s, c) => s + c.approved + c.needsRecheck, 0),
      totalDraft: criteria.reduce((s, c) => s + c.draft, 0),
      totalRecheck: criteria.reduce((s, c) => s + c.needsRecheck, 0),
      totalVerified: criteria.reduce((s, c) => s + c.verified, 0),
      totalFlagged: criteria.reduce((s, c) => s + c.flagged, 0),
      blueprintTargetCount: mappedTargets.length,
      ungroundedTargetCount: targetStatuses.filter((s) => s.status !== 'complete').length,
    };
  });
}

/**
 * Compute Step 1 blueprint target traceability against Lesson SCs, bank items, and slide grounding.
 */
export function computeBlueprintTraceability({ unitBlueprint = null, items = [], slideIndex = {} }) {
  const unitGoals = Array.isArray(unitBlueprint?.unitGoals) ? unitBlueprint.unitGoals : [];
  const rawTargets = Array.isArray(unitBlueprint?.targetQuestions) ? unitBlueprint.targetQuestions : [];

  const targets = rawTargets.map((target) => {
    const statusInfo = deriveBlueprintTargetStatus(target, items, slideIndex);
    const mappedLesson = target.mapping?.lessonId ? slideIndex?.[target.mapping.lessonId] || null : null;
    const mappedSc = target.mapping?.scId
      ? (mappedLesson?.successCriteria || []).find((sc) => sc.id === target.mapping.scId) || null
      : null;
    const mappedSub = target.mapping?.skillId
      ? (mappedSc?.subCriteria || []).find((sub) => sub.id === target.mapping.skillId) || null
      : null;
    return {
      ...target,
      ...statusInfo,
      lessonTitle: mappedLesson?.title || target.mapping?.lessonId || '',
      lessonNumber: mappedLesson?.lessonNumber || 0,
      lessonStatus: mappedLesson?.status || '',
      scLabel: mappedSc?.label || (target.mapping?.scId ? target.mapping.scId.toUpperCase() : ''),
      subLabel: mappedSub?.label || target.mapping?.skillId || '',
      subLevel: mappedSub?.level || target.mapping?.rubricLevel || null,
    };
  });

  const counts = {
    total: targets.length,
    unmapped: targets.filter((t) => t.status === 'unmapped').length,
    mappedNeedsItems: targets.filter((t) => t.status === 'mapped_needs_items').length,
    needsSlides: targets.filter((t) => t.status === 'needs_slides').length,
    complete: targets.filter((t) => t.status === 'complete').length,
  };

  return { unitGoals, targets, counts };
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
