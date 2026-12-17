// @ts-check
import { escapeCsvCell } from './reporting-rubric.js';

/**
 * Compass 5-level CAT Rubric Scale, Question-Mapped & Direct Rubric Scoring,
 * Yearly Timeline CAT Sync, Question Analytics, and Instant Rule-Based Compass Comment Engine.
 */

export const CAT_COMPASS_LEVELS = [
  {
    level: 1,
    label: 'Requires Support',
    shortLabel: '1 · Req. Support',
    compactLabel: 'Req. Supp.',
    code: 'RS',
    benchmarkNote: '1 year below expected level or more',
  },
  {
    level: 2,
    label: 'Developing',
    shortLabel: '2 · Developing',
    compactLabel: 'Developing',
    code: 'Dev',
    benchmarkNote: 'Working towards expected year level',
  },
  {
    level: 3,
    label: 'Established',
    shortLabel: '3 · Established',
    compactLabel: 'Established',
    code: 'Est',
    benchmarkNote: 'At expected level for the year level',
  },
  {
    level: 4,
    label: 'Highly Developed',
    shortLabel: '4 · High Dev.',
    compactLabel: 'High Dev.',
    code: 'HD',
    benchmarkNote: 'Above expected year level',
  },
  {
    level: 5,
    label: 'Exceeding',
    shortLabel: '5 · Exceeding',
    compactLabel: 'Exceeding',
    code: 'Exc',
    benchmarkNote: '1 year above expected level or more',
  },
];

export const DEFAULT_CAT_THRESHOLDS = {
  l2: 40,
  l3: 55,
  l4: 75,
  l5: 90,
};

export const CAT_CRITERION_PRESETS = [
  {
    key: 'knowledge',
    label: 'Knowledge & Understanding',
    descriptors: {
      1: 'Recalls isolated scientific terms with significant support; needs scaffolded prompts to link key concepts.',
      2: 'Identifies foundational science concepts with occasional gaps in accuracy or scientific vocabulary.',
      3: 'Explains core scientific concepts accurately using appropriate year-level terminology.',
      4: 'Demonstrates thorough understanding by connecting concepts clearly across familiar and modified contexts.',
      5: 'Applies deep conceptual understanding with precision across unfamiliar and complex scenarios.',
    },
  },
  {
    key: 'application',
    label: 'Application & Problem Solving',
    descriptors: {
      1: 'Requires step-by-step guidance to apply formulas, models, or learned routines to basic questions.',
      2: 'Solves familiar routine problems with partial accuracy; still developing multi-step strategies.',
      3: 'Applies scientific models, rules, and calculations reliably to solve standard year-level problems.',
      4: 'Selects and adapts appropriate scientific strategies effectively in multi-step or unfamiliar tasks.',
      5: 'Synthesises ideas fluently to solve complex, non-routine problems and justify conclusions rigorously.',
    },
  },
  {
    key: 'inquiry',
    label: 'Scientific Inquiry & Analysis',
    descriptors: {
      1: 'Records basic observations with teacher direction; requires support to identify variables or patterns.',
      2: 'Describes simple trends in data and follows investigation steps with partial control of variables.',
      3: 'Designs fair tests, organises data accurately, and draws valid conclusions linked to evidence.',
      4: 'Analyses trends, evaluates reliability or errors thoughtfully, and supports claims with clear data.',
      5: 'Critically evaluates experimental design, uncertainty, and evidence to refine scientific investigations.',
    },
  },
  {
    key: 'communication',
    label: 'Scientific Communication',
    descriptors: {
      1: 'Communicates ideas briefly using everyday language; diagrams, units, or structure are often missing.',
      2: 'Presents responses using some scientific terms and basic formatting with occasional omissions.',
      3: 'Communicates scientific explanations clearly using correct units, symbols, and structured reasoning.',
      4: 'Presents well-structured, concise explanations with accurate representations, diagrams, and conventions.',
      5: 'Communicates sophisticated scientific arguments clearly and persuasively using exact conventions.',
    },
  },
];

export const CAT_TERM_OPTIONS = [
  { id: 't1', label: 'Term 1' },
  { id: 't2', label: 'Term 2' },
  { id: 't3', label: 'Term 3' },
  { id: 't4', label: 'Term 4' },
];

/**
 * Clamp/parse a 5-level Compass band (1..5) or return null.
 * @param {unknown} val
 * @returns {1 | 2 | 3 | 4 | 5 | null}
 */
export function normalizeCompassLevel(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number.parseInt(String(val), 10);
  if (n >= 1 && n <= 5) return /** @type {1 | 2 | 3 | 4 | 5} */ (n);
  return null;
}

/**
 * Lookup 5-level Compass metadata.
 * @param {number | null | undefined} level
 */
export function getCompassLevelMeta(level) {
  const n = normalizeCompassLevel(level);
  if (!n) return null;
  return CAT_COMPASS_LEVELS.find((item) => item.level === n) || null;
}

/**
 * Normalize percentage threshold cutoffs `{ l2, l3, l4, l5 }`.
 * Ensures monotonically non-decreasing integer bounds in 1..100.
 * @param {any} raw
 * @returns {{ l2: number, l3: number, l4: number, l5: number }}
 */
export function normalizeThresholds(raw) {
  const l2 = Math.min(96, Math.max(1, Number.parseInt(String(raw?.l2 ?? DEFAULT_CAT_THRESHOLDS.l2), 10) || DEFAULT_CAT_THRESHOLDS.l2));
  const l3 = Math.min(97, Math.max(l2 + 1, Number.parseInt(String(raw?.l3 ?? DEFAULT_CAT_THRESHOLDS.l3), 10) || DEFAULT_CAT_THRESHOLDS.l3));
  const l4 = Math.min(98, Math.max(l3 + 1, Number.parseInt(String(raw?.l4 ?? DEFAULT_CAT_THRESHOLDS.l4), 10) || DEFAULT_CAT_THRESHOLDS.l4));
  const l5 = Math.min(100, Math.max(l4 + 1, Number.parseInt(String(raw?.l5 ?? DEFAULT_CAT_THRESHOLDS.l5), 10) || DEFAULT_CAT_THRESHOLDS.l5));
  return { l2, l3, l4, l5 };
}

/**
 * Convert a percentage (0..100) into a 5-level Compass band (1..5).
 * @param {number | null | undefined} pct
 * @param {{ l2?: number, l3?: number, l4?: number, l5?: number }} [rawThresholds]
 * @returns {1 | 2 | 3 | 4 | 5 | null}
 */
export function scorePercentageToCompassLevel(pct, rawThresholds) {
  if (pct === null || pct === undefined || Number.isNaN(Number(pct))) return null;
  const val = Number(pct);
  const t = normalizeThresholds(rawThresholds);
  if (val >= t.l5) return 5;
  if (val >= t.l4) return 4;
  if (val >= t.l3) return 3;
  if (val >= t.l2) return 2;
  return 1;
}

/**
 * Generate a safe Firestore ID for a CAT assessment.
 * @param {string} title
 * @returns {string}
 */
export function makeCatId(title = 'cat') {
  const slug = String(title || 'cat')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const rand =
    typeof crypto !== 'undefined' && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint8Array(3)))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
      : Math.random().toString(36).slice(2, 8);
  return `${slug || 'cat'}-${rand}`;
}

/**
 * Build a criterion object from one of the SOC science presets.
 * @param {string} presetKey
 * @param {Partial<{ id: string, label: string, weight: number, thresholds: any, descriptors: Record<number, string> }>} [overrides]
 */
export function makeCriterionFromPreset(presetKey = 'knowledge', overrides = {}) {
  const preset = CAT_CRITERION_PRESETS.find((p) => p.key === presetKey) || CAT_CRITERION_PRESETS[0];
  const id = String(overrides.id || `${preset.key}-${Math.random().toString(36).slice(2, 6)}`)
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .slice(0, 40);
  /** @type {Record<number, string>} */
  const presetDesc = preset.descriptors;
  /** @type {Record<number, string>} */
  const descriptors = {};
  for (let lvl = 1; lvl <= 5; lvl += 1) {
    descriptors[lvl] = String(overrides.descriptors?.[lvl] ?? presetDesc[lvl] ?? '').trim().slice(0, 400);
  }
  return {
    id,
    label: String(overrides.label || preset.label).trim().slice(0, 80) || preset.label,
    weight: Math.min(100, Math.max(1, Number(overrides.weight ?? 1) || 1)),
    thresholds: normalizeThresholds(overrides.thresholds),
    descriptors,
  };
}

/**
 * Default criteria set for Question-Mapped Tests vs. Direct Rubric Tasks.
 * @param {'question_test' | 'direct_rubric'} mode
 */
export function createDefaultCriteriaForMode(mode) {
  if (mode === 'direct_rubric') {
    return [
      makeCriterionFromPreset('inquiry', { id: 'crit-inquiry', weight: 1 }),
      makeCriterionFromPreset('knowledge', { id: 'crit-knowledge', weight: 1 }),
      makeCriterionFromPreset('communication', { id: 'crit-communication', weight: 1 }),
    ];
  }
  return [
    makeCriterionFromPreset('knowledge', { id: 'crit-knowledge', weight: 1 }),
    makeCriterionFromPreset('application', { id: 'crit-application', weight: 1 }),
  ];
}

/**
 * Generate a batch of sequential questions linked to a default criterion.
 * @param {number} count
 * @param {number} defaultMaxMarks
 * @param {string} criterionId
 * @param {number} [startNum]
 */
export function generateBatchQuestions(count, defaultMaxMarks, criterionId, startNum = 1) {
  const safeCount = Math.min(60, Math.max(1, Number.parseInt(String(count || 1), 10) || 1));
  const safeMax = Math.min(100, Math.max(0.5, Number(defaultMaxMarks || 1) || 1));
  const list = [];
  for (let i = 0; i < safeCount; i += 1) {
    const num = startNum + i;
    list.push({
      id: `q-${num}-${Math.random().toString(36).slice(2, 6)}`,
      label: `Q${num}`,
      maxMarks: safeMax,
      criterionId: String(criterionId || 'crit-knowledge'),
      topic: '',
    });
  }
  return list;
}

/**
 * Infer whether a timeline assessment item is likely a direct rubric task or a question-mapped test.
 * @param {string} title
 * @returns {'question_test' | 'direct_rubric'}
 */
export function inferCatModeFromTitle(title) {
  const t = String(title || '').toLowerCase();
  if (/\b(test|exam|quiz|assessment test)\b/.test(t)) return 'question_test';
  if (/\b(project|poster|practical|prac|investigation|lab report|experiment|model|research)\b/.test(t)) {
    return 'direct_rubric';
  }
  return 'question_test';
}

/**
 * Infer termId ('t1'..'t4') from timeline item, parent unit, and term date bounds.
 * @param {any} item
 * @param {any} unit
 * @param {Array<any>} terms
 * @returns {'t1' | 't2' | 't3' | 't4'}
 */
export function inferCatTermId(item, unit, terms = []) {
  const date = String(item?.pinnedDate || '').trim();
  if (date && Array.isArray(terms)) {
    const matched = terms.find((t) => t?.startDate && t?.endDate && date >= t.startDate && date <= t.endDate);
    if (matched && ['t1', 't2', 't3', 't4'].includes(matched.id)) {
      return /** @type {'t1' | 't2' | 't3' | 't4'} */ (matched.id);
    }
  }
  const pref = String(unit?.preferredTermId || '').trim();
  if (['t1', 't2', 't3', 't4'].includes(pref)) {
    return /** @type {'t1' | 't2' | 't3' | 't4'} */ (pref);
  }
  return 't1';
}

/**
 * Check if a termId matches a reporting period ('t1', 'sem1', 't3', 'sem2', 'year').
 * @param {string} termId
 * @param {string} periodId
 * @returns {boolean}
 */
export function termMatchesReportPeriod(termId, periodId) {
  if (!periodId || periodId === 'year') return true;
  if (periodId === 't1') return termId === 't1';
  if (periodId === 'sem1') return termId === 't1' || termId === 't2';
  if (periodId === 't3') return termId === 't3';
  if (periodId === 'sem2') return termId === 't3' || termId === 't4';
  return true;
}

/**
 * Discover Yearly Timeline assessment items and match them against saved CATs.
 * @param {any} plan
 * @param {Array<any>} savedCats
 */
export function discoverTimelineCats(plan, savedCats = []) {
  const units = Array.isArray(plan?.units) ? plan.units : [];
  const terms = Array.isArray(plan?.terms) ? plan.terms : [];
  const items = Array.isArray(plan?.items) ? plan.items : [];
  const byTimelineId = new Map();
  for (const cat of savedCats) {
    if (cat?.timelineItemId) byTimelineId.set(cat.timelineItemId, cat);
  }

  return items
    .filter((/** @type {any} */ it) => it?.kind === 'assessment')
    .map((/** @type {any} */ it) => {
      const unit = units.find((/** @type {any} */ u) => u.id === it.unitId) || null;
      const termId = inferCatTermId(it, unit, terms);
      const linkedCat = byTimelineId.get(it.id) || null;
      return {
        timelineItemId: String(it.id),
        title: String(it.title || 'CAT Assessment').trim(),
        unitId: String(it.unitId || ''),
        unitTitle: String(unit?.title || ''),
        termId,
        dueDate: String(it.pinnedDate || '').trim(),
        suggestedMode: inferCatModeFromTitle(it.title),
        linkedCat,
      };
    });
}

/**
 * Build a ready-to-save CAT assessment object from a Yearly Timeline assessment item.
 * @param {string} classId
 * @param {any} timelineRef
 */
export function createCatDraftFromTimeline(classId, timelineRef) {
  const mode = timelineRef?.suggestedMode === 'direct_rubric' ? 'direct_rubric' : 'question_test';
  const criteria = createDefaultCriteriaForMode(mode);
  const questions =
    mode === 'question_test'
      ? [
          ...generateBatchQuestions(5, 1, criteria[0].id, 1),
          ...generateBatchQuestions(5, 2, criteria[1]?.id || criteria[0].id, 6),
        ]
      : [];
  return {
    catId: makeCatId(timelineRef?.title || 'cat'),
    classId,
    timelineItemId: String(timelineRef?.timelineItemId || ''),
    title: String(timelineRef?.title || 'New CAT').trim().slice(0, 160),
    unitId: String(timelineRef?.unitId || '').slice(0, 64),
    termId: ['t1', 't2', 't3', 't4'].includes(timelineRef?.termId) ? timelineRef.termId : 't1',
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(timelineRef?.dueDate || '')) ? String(timelineRef.dueDate) : '',
    mode,
    archived: false,
    criteria,
    questions,
    commentTemplate: {
      includePercentage: true,
      includeQuestionTopics: true,
      verbosity: 'standard',
    },
  };
}

/**
 * Build a blank custom CAT assessment object.
 * @param {string} classId
 * @param {{ title?: string, termId?: string, mode?: 'question_test' | 'direct_rubric', dueDate?: string }} [opts]
 */
export function createCustomCatDraft(classId, opts = {}) {
  const mode = opts.mode === 'direct_rubric' ? 'direct_rubric' : 'question_test';
  const title = String(opts.title || 'Custom CAT Assessment').trim().slice(0, 160) || 'Custom CAT Assessment';
  const criteria = createDefaultCriteriaForMode(mode);
  const questions =
    mode === 'question_test'
      ? generateBatchQuestions(8, 2, criteria[0].id, 1)
      : [];
  return {
    catId: makeCatId(title),
    classId,
    timelineItemId: '',
    title,
    unitId: '',
    termId: ['t1', 't2', 't3', 't4'].includes(String(opts.termId || '')) ? String(opts.termId) : 't1',
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(opts.dueDate || '')) ? String(opts.dueDate) : '',
    mode,
    archived: false,
    criteria,
    questions,
    commentTemplate: {
      includePercentage: true,
      includeQuestionTopics: true,
      verbosity: 'standard',
    },
  };
}

/**
 * Compute full student evaluation (marks, %, per-criterion Compass bands, overrides, question performance).
 * @param {any} cat
 * @param {any} rawEntry
 */
export function computeStudentCatEvaluation(cat, rawEntry) {
  const criteria = Array.isArray(cat?.criteria) ? cat.criteria : [];
  const questions = Array.isArray(cat?.questions) ? cat.questions : [];
  const mode = cat?.mode === 'direct_rubric' ? 'direct_rubric' : 'question_test';
  const entry = rawEntry && typeof rawEntry === 'object' ? rawEntry : {};

  const rawStatus = String(entry.status || '').trim();
  const questionMarks = entry.questionMarks && typeof entry.questionMarks === 'object' ? entry.questionMarks : {};
  const criterionLevels = entry.criterionLevels && typeof entry.criterionLevels === 'object' ? entry.criterionLevels : {};
  const overallOverride = normalizeCompassLevel(entry.overallOverride);
  const teacherNote = String(entry.teacherNote || '').trim();
  const compassComment = String(entry.compassComment || '');
  const finalised = Boolean(entry.finalised);

  let hasAnyQuestionMark = false;
  let totalEarned = 0;
  let totalMax = 0;
  /** @type {Array<{ questionId: string, label: string, topic: string, criterionId: string, maxMarks: number, earned: number | null, pct: number | null }>} */
  const questionResults = [];

  for (const q of questions) {
    const maxMarks = Math.max(0.5, Number(q?.maxMarks || 1) || 1);
    totalMax += maxMarks;
    const rawVal = questionMarks[q.id];
    const hasVal = rawVal !== null && rawVal !== undefined && rawVal !== '' && !Number.isNaN(Number(rawVal));
    const earned = hasVal ? Math.max(0, Math.min(maxMarks, Number(rawVal))) : null;
    if (earned !== null) {
      hasAnyQuestionMark = true;
      totalEarned += earned;
    }
    questionResults.push({
      questionId: String(q.id),
      label: String(q.label || 'Q'),
      topic: String(q.topic || '').trim(),
      criterionId: String(q.criterionId || ''),
      maxMarks,
      earned,
      pct: earned !== null ? Math.round((earned / maxMarks) * 1000) / 10 : null,
    });
  }

  let hasAnyDirectLevel = false;
  for (const crit of criteria) {
    if (normalizeCompassLevel(criterionLevels[crit.id]) !== null) {
      hasAnyDirectLevel = true;
      break;
    }
  }

  /** @type {'marked' | 'absent' | 'exempt' | 'unmarked'} */
  let status = 'unmarked';
  if (rawStatus === 'absent' || rawStatus === 'exempt') {
    status = rawStatus;
  } else if (rawStatus === 'marked' || hasAnyQuestionMark || hasAnyDirectLevel || overallOverride !== null) {
    status = 'marked';
  }

  const isCounted = status === 'marked';
  const totalPct =
    isCounted && mode === 'question_test' && hasAnyQuestionMark && totalMax > 0
      ? Math.round((totalEarned / totalMax) * 1000) / 10
      : null;

  /** @type {Record<string, {
   *   criterionId: string,
   *   label: string,
   *   weight: number,
   *   earned: number,
   *   max: number,
   *   pct: number | null,
   *   autoLevel: 1 | 2 | 3 | 4 | 5 | null,
   *   overrideLevel: 1 | 2 | 3 | 4 | 5 | null,
   *   effectiveLevel: 1 | 2 | 3 | 4 | 5 | null,
   *   overridden: boolean,
   *   meta: any,
   * }>} */
  const criteriaBreakdown = {};
  let weightedSum = 0;
  let totalWeight = 0;

  for (const crit of criteria) {
    const cid = String(crit.id);
    const weight = Math.max(1, Number(crit.weight || 1) || 1);
    const overrideLevel = isCounted ? normalizeCompassLevel(criterionLevels[cid]) : null;
    let earned = 0;
    let max = 0;
    let answeredInCrit = 0;

    if (mode === 'question_test') {
      for (const qr of questionResults) {
        if (qr.criterionId === cid) {
          max += qr.maxMarks;
          if (qr.earned !== null) {
            earned += qr.earned;
            answeredInCrit += 1;
          }
        }
      }
    }

    const pct =
      isCounted && mode === 'question_test' && max > 0 && answeredInCrit > 0
        ? Math.round((earned / max) * 1000) / 10
        : null;
    const autoLevel =
      mode === 'question_test' && pct !== null
        ? scorePercentageToCompassLevel(pct, crit.thresholds)
        : null;
    const effectiveLevel = mode === 'direct_rubric' ? overrideLevel : (overrideLevel ?? autoLevel);

    if (effectiveLevel !== null) {
      weightedSum += effectiveLevel * weight;
      totalWeight += weight;
    }

    criteriaBreakdown[cid] = {
      criterionId: cid,
      label: String(crit.label || 'Criterion'),
      weight,
      earned: Math.round(earned * 100) / 100,
      max: Math.round(max * 100) / 100,
      pct,
      autoLevel,
      overrideLevel,
      effectiveLevel,
      overridden: mode === 'question_test' && overrideLevel !== null,
      meta: getCompassLevelMeta(effectiveLevel),
    };
  }

  let overallAutoLevel = null;
  if (isCounted) {
    if (totalWeight > 0) {
      overallAutoLevel = /** @type {1 | 2 | 3 | 4 | 5} */ (
        Math.min(5, Math.max(1, Math.round(weightedSum / totalWeight)))
      );
    } else if (totalPct !== null) {
      overallAutoLevel = scorePercentageToCompassLevel(totalPct, criteria[0]?.thresholds);
    }
  }

  const effectiveOverride = isCounted ? overallOverride : null;
  const overallLevel = effectiveOverride ?? overallAutoLevel;
  const overallMeta = getCompassLevelMeta(overallLevel);

  return {
    status,
    isCounted,
    mode,
    hasAnyQuestionMark,
    totalEarned: Math.round(totalEarned * 100) / 100,
    totalMax: Math.round(totalMax * 100) / 100,
    totalPct,
    questionResults,
    criteriaBreakdown,
    overallAutoLevel,
    overallOverride: effectiveOverride,
    overallLevel,
    overallOverridden: effectiveOverride !== null,
    overallMeta,
    teacherNote,
    compassComment,
    finalised,
  };
}

/**
 * Compute per-question and cohort-wide CAT analytics from evaluated student rows.
 * @param {any} cat
 * @param {Array<{ uid: string, studentName: string, evaluation: any }>} studentRows
 */
export function computeCatAnalytics(cat, studentRows = []) {
  const questions = Array.isArray(cat?.questions) ? cat.questions : [];
  const counted = studentRows.filter((r) => r.evaluation?.status === 'marked');
  const absentCount = studentRows.filter((r) => r.evaluation?.status === 'absent').length;
  const exemptCount = studentRows.filter((r) => r.evaluation?.status === 'exempt').length;

  /** @type {Record<number, number>} */
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const pctValues = [];
  let establishedPlusCount = 0;

  for (const row of counted) {
    const lvl = row.evaluation.overallLevel;
    if (lvl && lvl >= 1 && lvl <= 5) {
      distribution[lvl] = (distribution[lvl] || 0) + 1;
      if (lvl >= 3) establishedPlusCount += 1;
    }
    if (row.evaluation.totalPct !== null && row.evaluation.totalPct !== undefined) {
      pctValues.push(row.evaluation.totalPct);
    }
  }

  pctValues.sort((a, b) => a - b);
  const classAveragePct =
    pctValues.length > 0
      ? Math.round((pctValues.reduce((sum, v) => sum + v, 0) / pctValues.length) * 10) / 10
      : null;
  const medianPct =
    pctValues.length > 0
      ? pctValues.length % 2 === 1
        ? pctValues[(pctValues.length - 1) / 2]
        : Math.round(((pctValues[pctValues.length / 2 - 1] + pctValues[pctValues.length / 2]) / 2) * 10) / 10
      : null;

  const questionStats = questions.map((/** @type {any} */ q) => {
    const maxMarks = Math.max(0.5, Number(q?.maxMarks || 1) || 1);
    const marks = [];
    for (const row of counted) {
      const qr = row.evaluation.questionResults?.find((/** @type {any} */ item) => item.questionId === q.id);
      if (qr && qr.earned !== null) {
        marks.push(qr.earned);
      }
    }
    const avgMarks =
      marks.length > 0 ? Math.round((marks.reduce((s, v) => s + v, 0) / marks.length) * 100) / 100 : null;
    const avgPct = avgMarks !== null ? Math.round((avgMarks / maxMarks) * 1000) / 10 : null;
    return {
      questionId: String(q.id),
      label: String(q.label || 'Q'),
      topic: String(q.topic || '').trim(),
      criterionId: String(q.criterionId || ''),
      maxMarks,
      markedCount: marks.length,
      avgMarks,
      avgPct,
      isLowPerformance: avgPct !== null && avgPct < 50,
    };
  });

  return {
    totalStudents: studentRows.length,
    markedCount: counted.length,
    absentCount,
    exemptCount,
    unmarkedCount: Math.max(0, studentRows.length - counted.length - absentCount - exemptCount),
    establishedPlusCount,
    classAveragePct,
    medianPct,
    distribution,
    questionStats,
  };
}

/**
 * Format a list of topic strings nicely in English prose.
 * @param {string[]} items
 * @returns {string}
 */
function joinNaturalList(items) {
  const unique = [...new Set(items.map((s) => s.trim()).filter(Boolean))];
  if (unique.length === 0) return '';
  if (unique.length === 1) return unique[0];
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
  return `${unique.slice(0, -1).join(', ')}, and ${unique[unique.length - 1]}`;
}

/**
 * Instant deterministic rule-based Compass comment generator grounded in:
 * - Official 5-level Compass scale (Requires Support -> Exceeding relative to year-level expectation)
 * - Criterion-level rubric descriptors
 * - Question-level topic strengths and growth areas
 * @param {{
 *   studentName: string,
 *   cat: any,
 *   evaluation: any,
 *   includePercentage?: boolean,
 *   includeQuestionTopics?: boolean,
 *   verbosity?: 'concise' | 'standard',
 * }} opts
 * @returns {string}
 */
export function generateCompassComment({
  studentName,
  cat,
  evaluation,
  includePercentage = true,
  includeQuestionTopics = true,
  verbosity = 'standard',
}) {
  const firstName = String(studentName || 'Student').trim().split(/\s+/)[0] || 'Student';
  const title = String(cat?.title || 'this assessment').trim();

  if (!evaluation || evaluation.status === 'unmarked') {
    return `${firstName} has not yet been assessed for ${title}.`;
  }
  if (evaluation.status === 'absent') {
    return `${firstName} was absent for ${title} and will complete or receive follow-up support as arranged.`;
  }
  if (evaluation.status === 'exempt') {
    return `${firstName} was exempt from ${title} due to modified assessment arrangements.`;
  }

  const overallMeta = evaluation.overallMeta || getCompassLevelMeta(evaluation.overallLevel || 3);
  const overallLevel = evaluation.overallLevel || 3;
  const pctSuffix =
    includePercentage && evaluation.totalPct !== null && evaluation.totalPct !== undefined
      ? ` (${Math.round(evaluation.totalPct)}%)`
      : '';

  /** @type {Record<number, string>} */
  const levelOutcomePhrase = {
    1: 'requiring targeted support to build foundational understanding (one year or more below expected year-level standard)',
    2: 'working towards the expected year-level standard',
    3: 'demonstrating understanding at the expected year-level standard',
    4: 'performing above the expected year-level standard',
    5: 'working one year or more above the expected year-level standard',
  };

  /** @type {string[]} */
  const sentences = [];
  sentences.push(
    `In ${title}, ${firstName} achieved an overall standard of ${overallMeta?.label || 'Established'}${pctSuffix}, ${levelOutcomePhrase[overallLevel] || levelOutcomePhrase[3]}.`,
  );

  const criteria = Array.isArray(cat?.criteria) ? cat.criteria : [];
  const scoredCriteria = criteria
    .map((/** @type {any} */ c) => ({
      criterion: c,
      breakdown: evaluation.criteriaBreakdown?.[c.id],
    }))
    .filter((/** @type {any} */ entry) => entry.breakdown && entry.breakdown.effectiveLevel !== null);

  if (scoredCriteria.length > 0) {
    const sortedBest = [...scoredCriteria].sort(
      (a, b) => (b.breakdown.effectiveLevel || 0) - (a.breakdown.effectiveLevel || 0),
    );
    const top = sortedBest[0];
    const topLevel = top.breakdown.effectiveLevel;
    const topDesc = String(top.criterion?.descriptors?.[topLevel] || '').trim().replace(/\.$/, '');
    if (topDesc) {
      sentences.push(
        `In ${top.criterion.label} (${getCompassLevelMeta(topLevel)?.label || ''}), ${firstName} ${topDesc.charAt(0).toLowerCase()}${topDesc.slice(1)}.`,
      );
    }

    if (verbosity === 'standard' && includeQuestionTopics && evaluation.mode === 'question_test') {
      const withTopics = (evaluation.questionResults || []).filter(
        (/** @type {any} */ qr) => qr.topic && qr.pct !== null,
      );
      const strongTopics = withTopics.filter((/** @type {any} */ qr) => qr.pct >= 75).map((/** @type {any} */ qr) => qr.topic);
      const growthTopics = withTopics.filter((/** @type {any} */ qr) => qr.pct < 55).map((/** @type {any} */ qr) => qr.topic);
      if (strongTopics.length > 0) {
        sentences.push(`Particular strengths were evident in ${joinNaturalList(strongTopics.slice(0, 3))}.`);
      }
      if (growthTopics.length > 0) {
        sentences.push(
          `A focused next step is revising ${joinNaturalList(growthTopics.slice(0, 3))} and applying feedback to similar questions.`,
        );
      }
    }

    const needsGrowth = sortedBest.filter((entry) => (entry.breakdown.effectiveLevel || 0) <= 2);
    if (needsGrowth.length > 0 && sentences.length < 4) {
      const target = needsGrowth[needsGrowth.length - 1];
      const targetLvl = target.breakdown.effectiveLevel;
      const targetDesc = String(target.criterion?.descriptors?.[targetLvl] || '').trim().replace(/\.$/, '');
      if (targetDesc) {
        sentences.push(
          `To progress in ${target.criterion.label}, ${firstName} should focus on building consistency where they currently ${targetDesc.charAt(0).toLowerCase()}${targetDesc.slice(1)}.`,
        );
      }
    } else if (overallLevel >= 4 && sentences.length < 4) {
      sentences.push(
        `To extend further, ${firstName} is encouraged to justify reasoning with concise scientific evidence in unfamiliar contexts.`,
      );
    }
  }

  if (verbosity === 'standard' && evaluation.teacherNote) {
    sentences.push(evaluation.teacherNote.replace(/\.$/, '') + '.');
  }

  return sentences.join(' ').slice(0, 1500);
}

/**
 * Build RFC-4180 CSV export for a single CAT's Compass marks, rubric levels, and comments.
 * @param {{ className: string, cat: any, rows: Array<any> }} opts
 * @returns {string}
 */
export function buildCatCompassCsv({ className, cat, rows }) {
  const criteria = Array.isArray(cat?.criteria) ? cat.criteria : [];
  const questions = cat?.mode === 'question_test' && Array.isArray(cat?.questions) ? cat.questions : [];

  const headers = [
    'Class',
    'CAT',
    'Term',
    'Due Date',
    'Student',
    'Email',
    'Status',
    ...(cat?.mode === 'question_test' ? ['Total Earned', 'Total Max', 'Percentage'] : []),
    ...questions.map((/** @type {any} */ q) => `${q.label} (/${q.maxMarks})`),
    ...criteria.flatMap((/** @type {any} */ c) => [`${c.label} Level`, `${c.label} Band`]),
    'Overall Level',
    'Overall Compass Band',
    'Finalised',
    'Compass Comment',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows || []) {
    const ev = row.evaluation;
    const cols = [
      className,
      cat?.title || 'CAT',
      String(cat?.termId || '').toUpperCase(),
      cat?.dueDate || '',
      row.studentName,
      row.studentEmail || '',
      ev.status,
    ];
    if (cat?.mode === 'question_test') {
      cols.push(ev.isCounted && ev.hasAnyQuestionMark ? ev.totalEarned : '');
      cols.push(ev.totalMax || '');
      cols.push(ev.totalPct !== null ? `${ev.totalPct}%` : '');
    }
    for (const q of questions) {
      const qr = ev.questionResults?.find((/** @type {any} */ item) => item.questionId === q.id);
      cols.push(qr && qr.earned !== null ? qr.earned : '');
    }
    for (const c of criteria) {
      const cell = ev.criteriaBreakdown?.[c.id];
      cols.push(cell?.effectiveLevel ?? '');
      cols.push(cell?.meta?.label || '');
    }
    cols.push(ev.overallLevel ?? '');
    cols.push(ev.overallMeta?.label || '');
    cols.push(ev.finalised ? 'Finalised' : 'Draft');
    cols.push(ev.compassComment || '');
    lines.push(cols.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}

/**
 * Build RFC-4180 CSV export for the unified single-page Overview Matrix (CATs + Formative Tests + Mid-Semester Status).
 * @param {{ className: string, periodLabel: string, cats: Array<any>, formativeTests: Array<any>, rows: Array<any> }} opts
 * @returns {string}
 */
export function buildUnifiedOverviewCsv({ className, periodLabel, cats, formativeTests, rows }) {
  const headers = [
    'Class',
    'Period',
    'Student',
    'Email',
    ...cats.flatMap((c) => [`${c.title} Score`, `${c.title} Compass Band`]),
    ...formativeTests.map((t) => `${t.title} (Formative)`),
    'Mid-Semester Status',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows || []) {
    const cols = [className, periodLabel, row.studentName, row.studentEmail || ''];
    for (const cat of cats) {
      const ev = row.catEvaluations?.[cat.catId];
      if (!ev || ev.status === 'unmarked') {
        cols.push('', '');
      } else if (ev.status !== 'marked') {
        cols.push(ev.status, ev.status);
      } else {
        const scoreStr =
          ev.mode === 'question_test' && ev.totalPct !== null
            ? `${ev.totalEarned}/${ev.totalMax} (${Math.round(ev.totalPct)}%)`
            : 'Rubric';
        cols.push(scoreStr, ev.overallMeta ? `${ev.overallLevel} · ${ev.overallMeta.label}` : '');
      }
    }
    for (const ft of formativeTests) {
      const res = row.formativeByTestId?.[ft.testId];
      if (!res) {
        cols.push('');
      } else {
        const lvl = res.adaptiveLevel ? ` · ${res.adaptiveLevel}` : '';
        cols.push(`${res.earned}/${res.max} (${res.pct}%)${lvl}`);
      }
    }
    cols.push(row.midSemesterFinalised ? 'Finalised' : 'Draft');
    lines.push(cols.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}
