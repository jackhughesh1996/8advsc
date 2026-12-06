// @ts-check

/** @typedef {{ id: string, label: string, text: string }} SuccessCriterion */
/** @typedef {{ id: string, number: number, status: "draft" | "published", href: string, title: string, summary: string, successCriteria: (string | SuccessCriterion)[], projectionDeck?: boolean, planHref?: string, worksheetHref?: string, contentId?: string }} Lesson */

/**
 * @param {string | SuccessCriterion} criterion
 * @returns {string}
 */
export function getCriterionText(criterion) {
  return typeof criterion === 'string' ? criterion : criterion.text;
}

/**
 * @param {Lesson | undefined} lesson
 * @returns {{ id: string, index: number, label: string, text: string }[]}
 */
export function getLessonCriteria(lesson) {
  if (!lesson?.successCriteria) return [];
  return lesson.successCriteria.map((criterion, idx) =>
    typeof criterion === 'string'
      ? { id: `sc-${idx + 1}`, index: idx + 1, label: criterion, text: criterion }
      : { id: criterion.id, index: idx + 1, label: criterion.label, text: criterion.text }
  );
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
