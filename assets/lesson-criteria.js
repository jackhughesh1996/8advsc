// @ts-check

/**
 * @typedef {{
 *   id: string,
 *   level: number,
 *   levelLabel?: string,
 *   maxLevel?: number,
 *   label: string,
 *   canDo: string,
 *   requiredModes: { spacedPractice: boolean, formative: boolean },
 *   recommendedFormats?: string[],
 * }} SubCriterion
 */

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   text: string,
 *   subCriteria?: SubCriterion[],
 * }} SuccessCriterion
 */

/**
 * @typedef {{
 *   id: string,
 *   number: number,
 *   status: "draft" | "published",
 *   href: string,
 *   title: string,
 *   summary: string,
 *   successCriteria: (string | SuccessCriterion)[],
 *   projectionDeck?: boolean,
 *   planHref?: string,
 *   worksheetHref?: string,
 *   contentId?: string,
 * }} Lesson
 */

/**
 * @typedef {{
 *   id: string,
 *   level: number,
 *   label: string,
 *   description: string,
 *   subCriteria: SubCriterion[],
 *   minAccuracyPct: number,
 *   minAvgTier: number,
 *   requireAllSkillsMet: boolean,
 * }} RubricBand
 */

/**
 * @typedef {{
 *   lessonId: string,
 *   scId: string,
 *   scLabel: string,
 *   scText: string,
 *   maxLevel: number,
 *   bands: RubricBand[],
 *   isExplicitSubCriteria: boolean,
 * }} ScRubric
 */

/** @type {Record<number, string[]>} */
const LEVEL_LABELS_BY_DEPTH = {
  1: ['Core'],
  2: ['Foundation', 'Proficient'],
  3: ['Developing', 'Proficient', 'Extending'],
  4: ['Emerging', 'Developing', 'Proficient', 'Extending'],
  5: ['Emerging', 'Developing', 'Consolidating', 'Proficient', 'Extending'],
};

/**
 * @param {number} level
 * @param {number} maxLevel
 * @returns {string}
 */
export function getDefaultLevelLabel(level, maxLevel = 1) {
  const k = Math.max(1, Number.parseInt(String(maxLevel || 1), 10) || 1);
  const lvl = Math.max(1, Math.min(k, Number.parseInt(String(level || 1), 10) || 1));
  const table = LEVEL_LABELS_BY_DEPTH[k];
  if (table && table[lvl - 1]) return table[lvl - 1];
  if (lvl === 1) return 'Emerging';
  if (lvl === k) return 'Extending';
  if (lvl === k - 1) return 'Proficient';
  return `Level ${lvl}`;
}

/**
 * Strip inline HTML script tags (e.g. <sub>2</sub>) when plain text is needed for rubrics/summaries.
 * @param {string} raw
 * @returns {string}
 */
function stripHtmlTags(raw) {
  return String(raw || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compute adaptive numeric rubric thresholds scaled cleanly across any depth K (1..6).
 * @param {number} level
 * @param {number} maxLevel
 * @returns {{ minAccuracyPct: number, minAvgTier: number, requireAllSkillsMet: boolean }}
 */
function getBandThresholds(level, maxLevel) {
  const k = Math.max(1, Number(maxLevel || 1));
  const lvl = Math.max(1, Math.min(k, Number(level || 1)));
  if (k === 1) {
    return { minAccuracyPct: 0, minAvgTier: 1.0, requireAllSkillsMet: false };
  }
  if (k === 2) {
    return lvl === 1
      ? { minAccuracyPct: 0, minAvgTier: 1.0, requireAllSkillsMet: false }
      : { minAccuracyPct: 70, minAvgTier: 1.5, requireAllSkillsMet: true };
  }
  if (k === 3) {
    if (lvl === 1) return { minAccuracyPct: 0, minAvgTier: 1.0, requireAllSkillsMet: false };
    if (lvl === 2) return { minAccuracyPct: 60, minAvgTier: 1.4, requireAllSkillsMet: false };
    return { minAccuracyPct: 80, minAvgTier: 1.9, requireAllSkillsMet: true };
  }
  if (k === 4) {
    if (lvl === 1) return { minAccuracyPct: 0, minAvgTier: 1.0, requireAllSkillsMet: false };
    if (lvl === 2) return { minAccuracyPct: 50, minAvgTier: 1.3, requireAllSkillsMet: false };
    if (lvl === 3) return { minAccuracyPct: 72, minAvgTier: 1.75, requireAllSkillsMet: true };
    return { minAccuracyPct: 85, minAvgTier: 2.25, requireAllSkillsMet: true };
  }
  if (lvl === 1) {
    return { minAccuracyPct: 0, minAvgTier: 1.0, requireAllSkillsMet: false };
  }
  const ratio = (lvl - 1) / (k - 1);
  return {
    minAccuracyPct: Math.round(40 + ratio * 48),
    minAvgTier: Number((1.2 + ratio * 1.1).toFixed(2)),
    requireAllSkillsMet: lvl >= k - 1,
  };
}

/**
 * @param {string[]} statements
 * @returns {string}
 */
function joinCanDoStatements(statements) {
  const cleaned = statements
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .map((s) => (/([.!?])$/.test(s) ? s : `${s}.`));
  return cleaned.join(' ');
}

/**
 * @param {string | SuccessCriterion} criterion
 * @returns {string}
 */
export function getCriterionText(criterion) {
  return typeof criterion === 'string' ? criterion : criterion.text;
}

/**
 * Normalize subCriteria for one Success Criterion, computing natural K and level labels.
 * @param {string | SuccessCriterion | undefined} criterion
 * @returns {SubCriterion[]}
 */
export function getSubCriteria(criterion) {
  if (!criterion || typeof criterion === 'string' || !Array.isArray(criterion.subCriteria)) {
    return [];
  }
  const rawList = criterion.subCriteria.filter((item) => item && typeof item === 'object');
  if (rawList.length === 0) return [];

  const maxLevel = Math.max(
    1,
    ...rawList.map((sub) => {
      const parsed = Number.parseInt(String(sub.level ?? 1), 10);
      return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
    })
  );

  return rawList
    .map((sub, idx) => {
      const parsedLvl = Number.parseInt(String(sub.level ?? 1), 10);
      const level = Number.isInteger(parsedLvl) && parsedLvl >= 1 ? parsedLvl : 1;
      const customLabel = typeof sub.levelLabel === 'string' && sub.levelLabel.trim() ? sub.levelLabel.trim() : '';
      return {
        id: String(sub.id || `sub-${idx + 1}`).trim(),
        level,
        levelLabel: customLabel || getDefaultLevelLabel(level, maxLevel),
        maxLevel,
        label: String(sub.label || '').trim(),
        canDo: String(sub.canDo || '').trim(),
        requiredModes: {
          spacedPractice: sub.requiredModes?.spacedPractice === true,
          formative: sub.requiredModes?.formative === true,
        },
        recommendedFormats: Array.isArray(sub.recommendedFormats)
          ? sub.recommendedFormats.map((f) => String(f || '').trim()).filter(Boolean)
          : [],
        _order: idx,
      };
    })
    .sort((a, b) => a.level - b.level || a._order - b._order)
    .map(({ _order, ...rest }) => rest);
}

/**
 * @param {Lesson | undefined} lesson
 * @returns {{ id: string, index: number, label: string, text: string, maxLevel: number, subCriteria: SubCriterion[] }[]}
 */
export function getLessonCriteria(lesson) {
  if (!lesson?.successCriteria) return [];
  return lesson.successCriteria.map((criterion, idx) => {
    if (typeof criterion === 'string') {
      return {
        id: `sc-${idx + 1}`,
        index: idx + 1,
        label: criterion,
        text: criterion,
        maxLevel: 1,
        subCriteria: [],
      };
    }
    const subCriteria = getSubCriteria(criterion);
    const maxLevel = subCriteria.length > 0 ? Math.max(...subCriteria.map((s) => s.level)) : 1;
    return {
      id: criterion.id,
      index: idx + 1,
      label: criterion.label,
      text: criterion.text,
      maxLevel,
      subCriteria,
    };
  });
}

/**
 * Derive a variable-depth mastery rubric (1..K bands) directly from an SC's subCriteria[].
 * @param {string | SuccessCriterion | { id?: string, label?: string, text?: string, subCriteria?: SubCriterion[] }} criterion
 * @param {{ lessonId?: string, id?: string } | null} [lesson]
 * @returns {ScRubric}
 */
export function deriveScRubric(criterion, lesson = null) {
  const lessonId = String(lesson?.lessonId || lesson?.id || '');
  const scId = typeof criterion === 'string' ? 'sc-1' : String(criterion?.id || 'sc-1');
  const scLabel = typeof criterion === 'string' ? criterion : String(criterion?.label || scId.toUpperCase());
  const scText = typeof criterion === 'string' ? criterion : String(criterion?.text || scLabel);
  const subCriteria = getSubCriteria(/** @type {SuccessCriterion} */ (criterion));

  if (subCriteria.length === 0) {
    const thresholds = getBandThresholds(1, 1);
    return {
      lessonId,
      scId,
      scLabel,
      scText,
      maxLevel: 1,
      isExplicitSubCriteria: false,
      bands: [
        {
          id: `${scId}-level-1`,
          level: 1,
          label: getDefaultLevelLabel(1, 1),
          description: stripHtmlTags(scText),
          subCriteria: [],
          ...thresholds,
        },
      ],
    };
  }

  /** @type {Map<number, SubCriterion[]>} */
  const byLevel = new Map();
  for (const sub of subCriteria) {
    if (!byLevel.has(sub.level)) byLevel.set(sub.level, []);
    byLevel.get(sub.level)?.push(sub);
  }
  const maxLevel = Math.max(1, ...byLevel.keys());
  /** @type {RubricBand[]} */
  const bands = [];

  for (let lvl = 1; lvl <= maxLevel; lvl += 1) {
    const subs = byLevel.get(lvl) || [];
    if (subs.length === 0) continue;
    const explicitLabel = subs.find((s) => s.levelLabel)?.levelLabel || getDefaultLevelLabel(lvl, maxLevel);
    const thresholds = getBandThresholds(lvl, maxLevel);
    const desc = joinCanDoStatements(subs.map((s) => s.canDo || s.label));
    bands.push({
      id: `${scId}-level-${lvl}`,
      level: lvl,
      label: explicitLabel,
      description: desc || stripHtmlTags(scText),
      subCriteria: subs,
      ...thresholds,
    });
  }

  return {
    lessonId,
    scId,
    scLabel,
    scText,
    maxLevel: bands.length > 0 ? Math.max(...bands.map((b) => b.level)) : 1,
    isExplicitSubCriteria: true,
    bands,
  };
}

/**
 * Derive all SC rubrics for a single lesson.
 * @param {Lesson | { lessonId?: string, id?: string, successCriteria?: (string | SuccessCriterion)[] } | undefined} lesson
 * @returns {ScRubric[]}
 */
export function deriveLessonRubrics(lesson) {
  if (!lesson?.successCriteria) return [];
  return lesson.successCriteria.map((criterion, idx) => {
    const normalized =
      typeof criterion === 'string'
        ? { id: `sc-${idx + 1}`, label: criterion, text: criterion }
        : criterion;
    return deriveScRubric(normalized, lesson);
  });
}

/**
 * Synthesise a variable-depth Adaptive Formative Test rubric from selected sub-criteria / micro-skills.
 * Respects natural K (1..6) rather than forcing 4 fixed bands.
 * @param {Array<{ skillId?: string, id?: string, lessonId?: string, scId?: string, lessonRef?: string, label?: string, level?: number, levelLabel?: string, canDo?: string }>} selectedSubCriteria
 * @returns {RubricBand[]}
 */
export function deriveTestRubric(selectedSubCriteria = []) {
  const entries = (Array.isArray(selectedSubCriteria) ? selectedSubCriteria : []).filter(Boolean);
  if (entries.length === 0) {
    return [
      {
        id: 'level-1',
        level: 1,
        label: getDefaultLevelLabel(1, 1),
        description: 'Demonstrates core mastery of the selected skills.',
        subCriteria: [],
        ...getBandThresholds(1, 1),
      },
    ];
  }

  const distinctLevels = [...new Set(entries.map((e) => Math.max(1, Number.parseInt(String(e.level ?? 1), 10) || 1)))].sort(
    (a, b) => a - b
  );
  const k = Math.max(1, Math.min(6, distinctLevels.length));

  // Map distinct occupied source levels cleanly to contiguous 1..K test rubric bands
  const levelBucketMap = new Map();
  distinctLevels.forEach((rawLvl, idx) => {
    const targetBand = k === distinctLevels.length ? idx + 1 : Math.min(k, Math.floor((idx * k) / distinctLevels.length) + 1);
    levelBucketMap.set(rawLvl, targetBand);
  });

  /** @type {Map<number, SubCriterion[]>} */
  const grouped = new Map();
  for (const raw of entries) {
    const rawLvl = Math.max(1, Number.parseInt(String(raw.level ?? 1), 10) || 1);
    const bandNum = levelBucketMap.get(rawLvl) || 1;
    if (!grouped.has(bandNum)) grouped.set(bandNum, []);
    grouped.get(bandNum)?.push({
      id: String(raw.id || raw.skillId || ''),
      level: bandNum,
      levelLabel: typeof raw.levelLabel === 'string' ? raw.levelLabel.trim() : '',
      label: String(raw.label || '').trim(),
      canDo: String(raw.canDo || raw.label || '').trim(),
      requiredModes: { spacedPractice: true, formative: true },
    });
  }

  /** @type {RubricBand[]} */
  const bands = [];
  for (let lvl = 1; lvl <= k; lvl += 1) {
    const subs = grouped.get(lvl) || [];
    if (subs.length === 0) continue;
    const customSameK = subs.find((s) => s.levelLabel && distinctLevels.length === k)?.levelLabel || '';
    const label = customSameK || getDefaultLevelLabel(lvl, k);
    const thresholds = getBandThresholds(lvl, k);
    const statements = [...new Set(subs.map((s) => s.canDo || s.label).filter(Boolean))];
    const baseDesc = joinCanDoStatements(statements);
    const prefix =
      lvl > 1 && k > 1
        ? `Demonstrates Level ${lvl} mastery (${subs.length} ${subs.length === 1 ? 'skill' : 'skills'}): `
        : '';
    bands.push({
      id: `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `level-${lvl}`}`,
      level: lvl,
      label,
      description: `${prefix}${baseDesc}`.slice(0, 400),
      subCriteria: subs,
      ...thresholds,
    });
  }

  return bands;
}

/**
 * Compute sequential student attainment across Level 1..K for an SC based on sub-skill mastery stages.
 * @param {Array<{ level?: number, stage?: string }>} subSkills
 * @param {ScRubric | null} [scRubric]
 * @returns {{ attainedLevel: number, maxLevel: number, attainedLevelLabel: string, buildingLevel: number | null }}
 */
export function computeScLevelAttainment(subSkills = [], scRubric = null) {
  const list = Array.isArray(subSkills) ? subSkills : [];
  const maxLevel = Math.max(
    1,
    Number(scRubric?.maxLevel || 0) || Math.max(1, ...list.map((s) => Number(s.level || 1)))
  );
  if (list.length === 0) {
    return {
      attainedLevel: 0,
      maxLevel,
      attainedLevelLabel: 'Not yet evidenced',
      buildingLevel: null,
    };
  }

  /** @type {Map<number, Array<{ level?: number, stage?: string }>>} */
  const byLevel = new Map();
  for (const sk of list) {
    const lvl = Math.max(1, Number.parseInt(String(sk.level ?? 1), 10) || 1);
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl)?.push(sk);
  }

  let attainedLevel = 0;
  let buildingLevel = null;
  for (let lvl = 1; lvl <= maxLevel; lvl += 1) {
    const bucket = byLevel.get(lvl) || [];
    if (bucket.length === 0) continue;
    const allMastered = bucket.every((s) => s.stage === 'mastered');
    if (allMastered) {
      attainedLevel = lvl;
    } else {
      const anyProgress = bucket.some((s) => s.stage === 'building' || s.stage === 'practising' || s.stage === 'due' || s.stage === 'mastered');
      if (anyProgress) buildingLevel = lvl;
      break;
    }
  }

  const matchedBand = scRubric?.bands?.find((b) => b.level === attainedLevel) || null;
  const attainedLevelLabel =
    attainedLevel > 0
      ? matchedBand?.label || getDefaultLevelLabel(attainedLevel, maxLevel)
      : 'Not yet evidenced';

  return {
    attainedLevel,
    maxLevel,
    attainedLevelLabel,
    buildingLevel,
  };
}

/**
 * Render clean copyable Markdown tables for all Lesson -> SC variable-depth rubrics.
 * @param {{ unitTitle?: string, lessons?: Array<{ lessonNumber?: number, lessonId?: string, title?: string, successCriteria?: any[] }> }} params
 * @returns {string}
 */
export function renderRubricsMarkdown({ unitTitle = 'Unit', lessons = [] } = {}) {
  const lines = [`# ${unitTitle} — Success Criteria & Variable-Depth Mastery Rubrics`, ''];
  const sorted = [...lessons].sort((a, b) => Number(a.lessonNumber || 0) - Number(b.lessonNumber || 0));

  for (const lesson of sorted) {
    lines.push(`## Lesson ${lesson.lessonNumber ?? ''}: ${lesson.title || lesson.lessonId || ''}`.trim());
    const rubrics = deriveLessonRubrics(lesson);
    for (const rubric of rubrics) {
      lines.push('');
      lines.push(
        `### ${rubric.scId.toUpperCase()} — ${stripHtmlTags(rubric.scLabel)} (${rubric.maxLevel} ${rubric.maxLevel === 1 ? 'level' : 'levels'})`
      );
      lines.push(`_${stripHtmlTags(rubric.scText)}_`);
      lines.push('');
      lines.push('| Level | Mastery Label | Sub-SC Can-Do Expectations |');
      lines.push('| --- | --- | --- |');
      for (const band of rubric.bands) {
        const safeDesc = String(band.description || '').replace(/\|/g, '\\|');
        lines.push(`| Level ${band.level} of ${rubric.maxLevel} | **${band.label}** | ${safeDesc} |`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * @param {number[]} indices
 * @returns {string}
 */
function formatCriterionRange(indices) {
  if (indices.length === 1) return `SC ${indices[0]}`;
  const isContiguous = indices.every((val, i) => i === 0 || val === indices[i - 1] + 1);
  if (isContiguous) {
    return `SC ${indices[0]}–${indices[indices.length - 1]}`;
  }
  return `SC ${indices.join(', ')}`;
}

/**
 * @param {Lesson | undefined} lesson
 * @param {string | undefined} scIdsAttr
 * @param {string | undefined} [scModeAttr]
 */
export function resolveSlideSection(lesson, scIdsAttr, scModeAttr) {
  const raw = (scIdsAttr || '').trim();
  if (!lesson || !raw) return null;
  const criteria = getLessonCriteria(lesson);
  const byId = new Map(criteria.map((item) => [item.id, item]));
  const ids = raw
    .split(/[,\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (ids.length === 0) return null;

  /** @type {{ id: string, index: number, label: string, text: string }[]} */
  const unique = [];
  const seen = new Set();
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) return null;
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }
  unique.sort((a, b) => a.index - b.index);

  const firstSc = unique[0];
  if (!firstSc) return null;

  if (unique.length === 1) {
    return {
      kind: 'single',
      ids: [firstSc.id],
      indices: [firstSc.index],
      primaryIndex: firstSc.index,
      total: criteria.length,
      shortLabel: `SC ${firstSc.index} of ${criteria.length} · ${firstSc.label}`,
      groupKey: firstSc.id,
      groupIds: [firstSc.id],
      groupTitle: `SC ${firstSc.index} of ${criteria.length} · ${firstSc.label}`,
      tone: `sc-${((firstSc.index - 1) % 4) + 1}`,
      fullText: firstSc.text,
    };
  }

  const indices = unique.map((item) => item.index);
  const isReview = (scModeAttr || '').trim().toLowerCase() === 'review';
  if (isReview) {
    const rangeLabel = formatCriterionRange(indices);
    return {
      kind: 'review',
      ids: unique.map((item) => item.id),
      indices,
      primaryIndex: firstSc.index,
      total: criteria.length,
      shortLabel: `Review · ${rangeLabel}`,
      groupKey: 'review',
      groupIds: ['review'],
      groupTitle: `Review & Synthesis (${rangeLabel})`,
      tone: 'review',
      fullText: unique.map((item) => `SC ${item.index}: ${item.text}`).join(' '),
    };
  }

  return {
    kind: 'multi-teaching',
    ids: unique.map((item) => item.id),
    indices,
    primaryIndex: firstSc.index,
    total: criteria.length,
    shortLabel: `SC ${indices.join(' + ')}`,
    groupKey: `sc-multi-${unique.map((item) => item.id).join('-')}`,
    groupIds: unique.map((item) => item.id),
    groupTitle: unique.map((item) => `SC ${item.index} of ${criteria.length} · ${item.label}`).join(' + '),
    tone: 'multi',
    fullText: unique.map((item) => `SC ${item.index}: ${item.text}`).join(' '),
  };
}
