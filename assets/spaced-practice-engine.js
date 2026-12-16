/**
 * Phase 5: Shared Spaced Practice Question Bank, SM-2 / Leitner-Hybrid Scheduler,
 * and Separated Science vs. Game Performance Analytics.
 *
 * Reuses Phase 4's micro-skills, misconceptions, parametric generators, and
 * turn evaluator from ./adaptive-engine.js without duplicating domain logic.
 */

import {
  resolveUnifiedQuestionBank,
  materializeUnifiedItemTurn,
  evaluateUnifiedItemResponse,
} from './question-bank-core.js';
import {
  deriveScRubric,
  computeScLevelAttainment,
  getDefaultLevelLabel,
} from './lesson-criteria.js';
import {
  DAY_MS,
  PRACTICE_TIMEZONE,
  DEFAULT_DAILY_GOAL,
  WEEKLY_ACTIVE_TARGET,
  toDayKey,
  addDaysToDayKey,
  getMelbourneWeekStartDayKey,
  getMelbourneIsoWeekKey,
  computePracticeActivityHeatmap,
} from './practice-heatmap.js';

export {
  DAY_MS,
  PRACTICE_TIMEZONE,
  DEFAULT_DAILY_GOAL,
  WEEKLY_ACTIVE_TARGET,
  toDayKey,
  addDaysToDayKey,
  getMelbourneWeekStartDayKey,
  getMelbourneIsoWeekKey,
  computePracticeActivityHeatmap,
};
export const LAPSE_RETRY_MS = 10 * 60 * 1000;
export const MAX_INTERVAL_DAYS = 90;
export const MIN_EASE = 1.3;
export const MAX_EASE = 2.8;
export const DEFAULT_EASE = 2.3;

export const CREDIT_SCHEDULED_CORRECT = 10;
export const CREDIT_SCHEDULED_EFFORT = 3;
export const CREDIT_REPAIR_BONUS_CORRECT = 15;
export const CREDIT_DAILY_GOAL_BONUS = 40;
export const CREDIT_SUBSKILL_MASTERED = 25;
export const CREDIT_FREE_PLAY_CORRECT = 3;
export const CREDIT_LESSON_ACTIVITY = 10;
export const FREE_PLAY_DAILY_CREDIT_CAP = 30;
export const DAILY_GOALS_PER_SHIELD = 4;
export const MAX_STREAK_SHIELDS = 2;
export const MAX_FROZEN_DAY_KEYS = 14;
export const MAX_UNLOCKED_IDS = 60;

export const DEFAULT_CLASS_GOAL = Object.freeze({
  enabled: false,
  targetReviews: 250,
  rewardLabel: '',
});

export function sanitizeClassGoal(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CLASS_GOAL };
  }
  const parsedTarget = Number.parseInt(String(raw.targetReviews ?? DEFAULT_CLASS_GOAL.targetReviews), 10);
  const targetReviews = Number.isFinite(parsedTarget)
    ? Math.max(20, Math.min(5000, parsedTarget))
    : DEFAULT_CLASS_GOAL.targetReviews;
  const rewardLabel = String(raw.rewardLabel || '').trim().slice(0, 80);
  return {
    enabled: Boolean(raw.enabled),
    targetReviews,
    rewardLabel,
  };
}

/**
 * Shared course-level practice question bank for Elements & Compounds.
 * Reads strictly approved, auto-marked, spaced-practice-eligible items from the
 * canonical slide-grounded unit bank merged with Firestore approval overlays.
 */
export function createSharedPracticeBank({
  unitId = 'elements-and-compounds',
  approvedOverlays = null,
  reviewOverlays = null,
  includeUnapproved = false,
  slideIndex = null,
} = {}) {
  const unified = resolveUnifiedQuestionBank({
    unitId,
    approvedOverlays,
    reviewOverlays,
    includeUnapproved: Boolean(includeUnapproved),
    slideIndex,
  });

  const practiceItems = (unified.items || []).filter(
    (item) =>
      item.kind !== 'written_synthesis' &&
      item.eligibility?.spacedPractice !== false &&
      item.reviewStatus !== 'archived'
  );

  return {
    bankId: unified.bankId || 'elements-and-compounds-shared-v1',
    unitId: unified.unitId || unitId,
    title: unified.title || 'Elements & Compounds — Shared Spaced Practice Bank',
    microSkills: unified.microSkills || [],
    misconceptions: unified.misconceptions || {},
    slideIndex: unified.slideIndex || {},
    items: practiceItems,
    includeUnapproved: Boolean(includeUnapproved),
  };
}

/**
 * Merge the shared course bank with optional class-level config (enabled skills + custom MCQs)
 * and Firestore teacher approval overlays.
 */
export function resolveClassPracticeBank(
  classConfig = null,
  { approvedOverlays = null, reviewOverlays = null, includeUnapproved = false, slideIndex = null } = {}
) {
  const shared = createSharedPracticeBank({
    approvedOverlays,
    reviewOverlays,
    includeUnapproved: Boolean(includeUnapproved),
    slideIndex,
  });
  const validSkillIds = new Set(shared.microSkills.map((s) => s.skillId));

  const customItems = Array.isArray(classConfig?.customItems)
    ? classConfig.customItems
        .slice(0, 40)
        .filter((it) => it && typeof it.prompt === 'string' && Array.isArray(it.options) && it.options.length >= 2)
        .map((it, idx) => ({
          itemId: /^[a-zA-Z0-9_-]{1,40}$/.test(String(it.itemId || '')) ? String(it.itemId) : `custom_${idx + 1}`,
          skillId: validSkillIds.has(it.skillId) ? it.skillId : shared.microSkills[0].skillId,
          tier: Math.max(1, Math.min(3, Number.parseInt(String(it.tier || 1), 10) || 1)),
          kind: 'static_mcq',
          prompt: String(it.prompt).trim().slice(0, 800),
          options: it.options.slice(0, 6).map((o) => String(o).trim().slice(0, 240)).filter(Boolean),
          correctOptionIndex: Math.max(
            0,
            Math.min(it.options.length - 1, Number.parseInt(String(it.correctOptionIndex ?? 0), 10) || 0)
          ),
          optionMisconceptions: Array.isArray(it.optionMisconceptions) ? it.optionMisconceptions : [],
          isCustom: true,
        }))
    : [];

  const allItems = [...shared.items, ...customItems];
  const configuredSkills = Array.isArray(classConfig?.enabledSkillIds)
    ? classConfig.enabledSkillIds.filter((sid) => validSkillIds.has(sid))
    : [];
  const enabledSkillIds = configuredSkills.length > 0 ? configuredSkills : shared.microSkills.map((s) => s.skillId);
  const enabledSet = new Set(enabledSkillIds);

  return {
    ...shared,
    enabled: classConfig?.enabled !== false,
    classGoal: sanitizeClassGoal(classConfig?.classGoal),
    enabledSkillIds,
    allItems,
    items: allItems.filter((item) => enabledSet.has(item.skillId)),
  };
}

function sanitizeReviewSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const out = {};
  if (typeof snapshot.lastPrompt === 'string' && snapshot.lastPrompt.trim()) {
    out.lastPrompt = snapshot.lastPrompt.trim().slice(0, 360);
  }
  if (typeof snapshot.lastAnswerDisplay === 'string' && snapshot.lastAnswerDisplay.trim()) {
    out.lastAnswerDisplay = snapshot.lastAnswerDisplay.trim().slice(0, 300);
  }
  if (typeof snapshot.lastExpectedDisplay === 'string' && snapshot.lastExpectedDisplay.trim()) {
    out.lastExpectedDisplay = snapshot.lastExpectedDisplay.trim().slice(0, 300);
  }
  if (snapshot.lastAnswerFields && typeof snapshot.lastAnswerFields === 'object' && !Array.isArray(snapshot.lastAnswerFields)) {
    const cleanFields = {};
    for (const [k, v] of Object.entries(snapshot.lastAnswerFields).slice(0, 6)) {
      const cleanKey = String(k || '').trim().slice(0, 40);
      if (!cleanKey) continue;
      cleanFields[cleanKey] = String(v ?? '').trim().slice(0, 100);
    }
    if (Object.keys(cleanFields).length > 0) {
      out.lastAnswerFields = cleanFields;
    }
  }
  if (snapshot.lastFieldResults && typeof snapshot.lastFieldResults === 'object' && !Array.isArray(snapshot.lastFieldResults)) {
    const cleanRes = {};
    for (const [k, v] of Object.entries(snapshot.lastFieldResults).slice(0, 6)) {
      const cleanKey = String(k || '').trim().slice(0, 40);
      if (!cleanKey) continue;
      cleanRes[cleanKey] = Boolean(v);
    }
    if (Object.keys(cleanRes).length > 0) {
      out.lastFieldResults = cleanRes;
    }
  }
  if (typeof snapshot.lastMisconceptionId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(snapshot.lastMisconceptionId)) {
    out.lastMisconceptionId = snapshot.lastMisconceptionId;
  } else if ('lastMisconceptionId' in snapshot && snapshot.lastMisconceptionId === null) {
    out.lastMisconceptionId = null;
  }
  const revNum = Number.parseInt(String(snapshot.lastReviewNumber ?? ''), 10);
  if (Number.isInteger(revNum) && revNum >= 1 && revNum <= 100000) {
    out.lastReviewNumber = revNum;
  }
  if (typeof snapshot.lastDayKey === 'string' && snapshot.lastDayKey.trim()) {
    out.lastDayKey = snapshot.lastDayKey.trim().slice(0, 24);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * SM-2 / Leitner-hybrid spaced-repetition transition for a single item card.
 * Updates shared review history identically whether reviewed in plain practice or game mode,
 * while recording separate mode counters so teachers can distinguish plain vs. game science accuracy.
 */
export function scheduleCardReview(
  prevCard,
  { itemId, skillId, isCorrect, nowMs = Date.now(), mode = 'plain', reviewSnapshot = null }
) {
  const cleanMode = mode === 'game' ? 'game' : 'plain';
  const prev = prevCard || {
    itemId,
    skillId,
    reps: 0,
    lapses: 0,
    ease: DEFAULT_EASE,
    intervalDays: 0,
    dueAtMs: nowMs,
    lastReviewedAtMs: null,
    lastCorrect: null,
    lastMode: null,
    totalAttempts: 0,
    totalCorrect: 0,
    plainAttempts: 0,
    plainCorrect: 0,
    gameAttempts: 0,
    gameCorrect: 0,
  };

  let reps = Number(prev.reps || 0);
  let lapses = Number(prev.lapses || 0);
  let ease = Number(prev.ease || DEFAULT_EASE);
  let intervalDays = Number(prev.intervalDays || 0);
  let dueAtMs;

  if (isCorrect) {
    if (reps === 0) {
      intervalDays = 1;
    } else if (reps === 1) {
      intervalDays = 3;
    } else {
      intervalDays = Math.min(MAX_INTERVAL_DAYS, Math.max(4, Math.round(Math.max(1, intervalDays) * ease)));
    }
    reps = Math.min(100, reps + 1);
    ease = Number(Math.min(MAX_EASE, ease + 0.1).toFixed(2));
    dueAtMs = nowMs + intervalDays * DAY_MS;
  } else {
    reps = 0;
    lapses = Math.min(1000, lapses + 1);
    ease = Number(Math.max(MIN_EASE, ease - 0.2).toFixed(2));
    intervalDays = 0;
    dueAtMs = nowMs + LAPSE_RETRY_MS;
  }

  const next = {
    itemId: prev.itemId || itemId,
    skillId: skillId || prev.skillId,
    reps,
    lapses,
    ease,
    intervalDays,
    dueAtMs,
    lastReviewedAtMs: nowMs,
    lastCorrect: Boolean(isCorrect),
    lastMode: cleanMode,
    totalAttempts: Number(prev.totalAttempts || 0) + 1,
    totalCorrect: Number(prev.totalCorrect || 0) + (isCorrect ? 1 : 0),
    plainAttempts: Number(prev.plainAttempts || 0) + (cleanMode === 'plain' ? 1 : 0),
    plainCorrect: Number(prev.plainCorrect || 0) + (cleanMode === 'plain' && isCorrect ? 1 : 0),
    gameAttempts: Number(prev.gameAttempts || 0) + (cleanMode === 'game' ? 1 : 0),
    gameCorrect: Number(prev.gameCorrect || 0) + (cleanMode === 'game' && isCorrect ? 1 : 0),
  };

  const cleanSnap = sanitizeReviewSnapshot(reviewSnapshot);
  if (cleanSnap) {
    Object.assign(next, cleanSnap);
  } else {
    for (const k of [
      'lastPrompt',
      'lastAnswerDisplay',
      'lastExpectedDisplay',
      'lastAnswerFields',
      'lastFieldResults',
      'lastMisconceptionId',
      'lastReviewNumber',
      'lastDayKey',
    ]) {
      if (prev[k] !== undefined) next[k] = prev[k];
    }
  }

  return next;
}

/**
 * Format a human-readable next-review interval label.
 */
export function formatNextReviewLabel(card, nowMs = Date.now()) {
  if (!card) return 'Due now';
  if (card.intervalDays === 0) return 'Review again in 10 min';
  if (card.intervalDays === 1) return 'Due again in 1 day';
  if (card.intervalDays < 14) return `Due again in ${card.intervalDays} days`;
  const weeks = Math.round(card.intervalDays / 7);
  return `Due again in ${weeks} weeks (${card.intervalDays} days)`;
}

/**
 * Build the prioritized spaced-practice queue for a student at `nowMs`.
 * Priority:
 *  1. Overdue / due items (card.dueAtMs <= nowMs), most overdue & lapsed first
 *  2. Unseen items (no card yet), ordered Tier 1 -> 2 -> 3 across diverse skills
 *  3. Optional ahead-of-schedule items (card.dueAtMs > nowMs), soonest due first
 */
export function buildDueQueue({
  bank,
  cards = {},
  nowMs = Date.now(),
  limit = 10,
  includeAhead = false,
  lessonId = null,
  scId = null,
  skillId = null,
}) {
  const skillMap = new Map((bank?.microSkills || []).map((s) => [s.skillId, s]));
  const rawItems = Array.isArray(bank?.items) ? bank.items : [];
  const items = rawItems.filter((item) => {
    if (skillId && item.skillId !== skillId) return false;
    if (lessonId || scId) {
      const sk = skillMap.get(item.skillId);
      const itemLesson = item.lessonId || sk?.lessonId || null;
      const itemSc = item.scId || sk?.scId || null;
      if (lessonId && itemLesson !== lessonId) return false;
      if (scId && itemSc !== scId) return false;
    }
    return true;
  });
  const dueEntries = [];
  const newEntries = [];
  const aheadEntries = [];

  for (const item of items) {
    const card = cards[item.itemId] || null;
    if (!card) {
      newEntries.push({ item, card: null, queueReason: 'new', overdueMs: 0 });
    } else if (Number(card.dueAtMs || 0) <= nowMs) {
      dueEntries.push({
        item,
        card,
        queueReason: card.lastCorrect === false ? 'lapse' : 'due',
        overdueMs: nowMs - Number(card.dueAtMs || 0),
      });
    } else {
      aheadEntries.push({
        item,
        card,
        queueReason: 'ahead',
        overdueMs: Number(card.dueAtMs || 0) - nowMs,
      });
    }
  }

  // Most overdue first; tie-break by lapses descending then tier ascending
  dueEntries.sort((a, b) => {
    if (b.overdueMs !== a.overdueMs) return b.overdueMs - a.overdueMs;
    const lapseDiff = Number(b.card?.lapses || 0) - Number(a.card?.lapses || 0);
    if (lapseDiff !== 0) return lapseDiff;
    return Number(a.item.tier || 1) - Number(b.item.tier || 1);
  });

  // Balance new items by tier then round-robin across skills
  newEntries.sort((a, b) => {
    const tierDiff = Number(a.item.tier || 1) - Number(b.item.tier || 1);
    if (tierDiff !== 0) return tierDiff;
    return String(a.item.skillId).localeCompare(String(b.item.skillId));
  });

  aheadEntries.sort((a, b) => a.overdueMs - b.overdueMs);

  const combined = [...dueEntries, ...newEntries];
  if (includeAhead && combined.length < limit) {
    combined.push(...aheadEntries);
  }

  return {
    dueCount: dueEntries.length,
    newCount: newEntries.length,
    aheadCount: aheadEntries.length,
    queue: combined.slice(0, Math.max(1, limit)),
  };
}

/**
 * Interleave items across distinct skillIds in round-robin order so consecutive
 * draws vary concepts rather than hammering one skill back-to-back.
 */
function interleaveBySkill(entries) {
  const buckets = new Map();
  for (const entry of entries) {
    const sk = String(entry.item?.skillId || '');
    if (!buckets.has(sk)) buckets.set(sk, []);
    buckets.get(sk).push(entry);
  }
  const skillKeys = [...buckets.keys()].sort((a, b) => a.localeCompare(b));
  const out = [];
  let added = true;
  let idx = 0;
  while (added) {
    added = false;
    for (const sk of skillKeys) {
      const list = buckets.get(sk);
      if (idx < list.length) {
        out.push(list[idx]);
        added = true;
      }
    }
    idx += 1;
  }
  return out;
}

/**
 * Dynamic one-at-a-time practice feeder enforcing strict study-need priority:
 *  1. Overdue / due items with lastCorrect === false ('lapse', affectsSchedule: true)
 *  2. Overdue / due items ('due', affectsSchedule: true)
 *  3. Unseen items ordered Tier 1 -> 2 -> 3 interleaved by skill ('new', affectsSchedule: true)
 *  4. Seamless random overflow once study debt hits 0 ('free_play', affectsSchedule: false)
 */
export function createPracticeFeeder({
  bank,
  getCards = null,
  getNowMs = null,
  studentUid = 'student',
  runId = '',
  lessonId = null,
  scId = null,
  skillId = null,
  rng = Math.random,
} = {}) {
  const skillMap = new Map((bank?.microSkills || []).map((s) => [s.skillId, s]));
  const rawItems = Array.isArray(bank?.items) ? bank.items : [];
  const eligibleItems = rawItems.filter((item) => {
    if (skillId && item.skillId !== skillId) return false;
    if (lessonId || scId) {
      const sk = skillMap.get(item.skillId);
      const itemLesson = item.lessonId || sk?.lessonId || null;
      const itemSc = item.scId || sk?.scId || null;
      if (lessonId && itemLesson !== lessonId) return false;
      if (scId && itemSc !== scId) return false;
    }
    return true;
  });

  let freePlayBag = [];
  let lastFreePlayItemId = null;
  let drawSeq = 0;

  function shuffleBag(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const rawRand = Number(rng());
      const bounded = Number.isFinite(rawRand) ? Math.min(0.9999999, Math.max(0, rawRand)) : 0;
      const j = Math.floor(bounded * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    if (arr.length > 1 && arr[0]?.itemId === lastFreePlayItemId) {
      const first = arr[0];
      arr[0] = arr[1];
      arr[1] = first;
    }
    return arr;
  }

  function classifyLivePool(excludeSet = null) {
    const cards = (typeof getCards === 'function' ? getCards() : {}) || {};
    const nowMs = typeof getNowMs === 'function' ? Number(getNowMs()) : Date.now();
    const lapses = [];
    const dues = [];
    const unseenByTier = { 1: [], 2: [], 3: [] };

    for (const item of eligibleItems) {
      if (excludeSet && excludeSet.has(item.itemId)) continue;
      const card = cards[item.itemId] || null;
      if (!card) {
        const tier = Math.max(1, Math.min(3, Number(item.tier || 1)));
        unseenByTier[tier].push({
          item,
          card: null,
          queueReason: 'new',
          affectsSchedule: true,
          overdueMs: 0,
        });
      } else if (Number(card.dueAtMs || 0) <= nowMs) {
        const overdueMs = nowMs - Number(card.dueAtMs || 0);
        if (card.lastCorrect === false) {
          lapses.push({ item, card, queueReason: 'lapse', affectsSchedule: true, overdueMs });
        } else {
          dues.push({ item, card, queueReason: 'due', affectsSchedule: true, overdueMs });
        }
      }
    }

    const byUrgency = (a, b) => {
      if (b.overdueMs !== a.overdueMs) return b.overdueMs - a.overdueMs;
      const lapseDiff = Number(b.card?.lapses || 0) - Number(a.card?.lapses || 0);
      if (lapseDiff !== 0) return lapseDiff;
      return Number(a.item.tier || 1) - Number(b.item.tier || 1);
    };
    lapses.sort(byUrgency);
    dues.sort(byUrgency);

    const unseen = [
      ...interleaveBySkill(unseenByTier[1]),
      ...interleaveBySkill(unseenByTier[2]),
      ...interleaveBySkill(unseenByTier[3]),
    ];

    return { nowMs, cards, lapses, dues, unseen };
  }

  function getQueueStatus() {
    const { lapses, dues, unseen } = classifyLivePool(null);
    const lapseCount = lapses.length;
    const dueCount = dues.length;
    const newCount = unseen.length;
    const remainingStudyNeed = lapseCount + dueCount + newCount;
    return {
      totalEligible: eligibleItems.length,
      lapseCount,
      dueCount,
      newCount,
      remainingStudyNeed,
      isFreePlay: eligibleItems.length > 0 && remainingStudyNeed === 0,
    };
  }

  function isFastInputItem(item) {
    if (!item || typeof item !== 'object') return false;
    if (item.kind === 'short_clozes') return false;
    if (Array.isArray(item.fields) && item.fields.length > 2) return false;
    return true;
  }

  function pickEntryFromBucket(bucket, preferFastInput) {
    if (!Array.isArray(bucket) || bucket.length === 0) return null;
    if (preferFastInput && bucket.length > 1) {
      const fast = bucket.find((e) => isFastInputItem(e.item));
      if (fast) return fast;
    }
    return bucket[0];
  }

  function next({ allowFreePlay = true, excludeItemIds = null, preferFastInput = false } = {}) {
    if (eligibleItems.length === 0) return null;
    const excludeSet =
      excludeItemIds instanceof Set
        ? excludeItemIds
        : Array.isArray(excludeItemIds) && excludeItemIds.length > 0
          ? new Set(excludeItemIds)
          : null;

    const { nowMs, cards, lapses, dues, unseen } = classifyLivePool(excludeSet);
    const dayKey = toDayKey(nowMs);
    const chosen =
      pickEntryFromBucket(lapses, preferFastInput) ||
      pickEntryFromBucket(dues, preferFastInput) ||
      pickEntryFromBucket(unseen, preferFastInput) ||
      null;

    if (chosen) {
      const reviewNumber = Number(chosen.card?.totalAttempts || 0) + 1;
      const turn = materializePracticePrompt({
        item: chosen.item,
        studentUid,
        reviewNumber,
        dayKey,
      });
      return {
        item: chosen.item,
        card: chosen.card,
        queueReason: chosen.queueReason,
        affectsSchedule: true,
        reviewNumber,
        dayKey,
        seedSalt: '',
        turn,
      };
    }

    if (!allowFreePlay) return null;

    const candidatePool = excludeSet
      ? eligibleItems.filter((it) => !excludeSet.has(it.itemId))
      : eligibleItems;
    if (candidatePool.length === 0) return null;

    if (freePlayBag.length === 0) {
      freePlayBag = shuffleBag(candidatePool);
    }
    let nextItem = null;
    if (preferFastInput) {
      const fastIdx = freePlayBag.findIndex((it) => isFastInputItem(it) && (!excludeSet || !excludeSet.has(it.itemId)));
      if (fastIdx >= 0) {
        nextItem = freePlayBag.splice(fastIdx, 1)[0];
      }
    }
    if (!nextItem) {
      nextItem = freePlayBag.shift();
    }
    if (excludeSet && nextItem && excludeSet.has(nextItem.itemId)) {
      freePlayBag = shuffleBag(candidatePool);
      if (preferFastInput) {
        const fastIdx = freePlayBag.findIndex((it) => isFastInputItem(it));
        nextItem = fastIdx >= 0 ? freePlayBag.splice(fastIdx, 1)[0] : freePlayBag.shift();
      } else {
        nextItem = freePlayBag.shift();
      }
    }
    if (!nextItem) return null;

    lastFreePlayItemId = nextItem.itemId;
    drawSeq += 1;
    const seedSalt = `freeplay_${runId || 'run'}_${drawSeq}`;
    const turn = materializePracticePrompt({
      item: nextItem,
      studentUid,
      reviewNumber: drawSeq,
      dayKey,
      seedSalt,
    });
    return {
      item: nextItem,
      card: cards[nextItem.itemId] || null,
      queueReason: 'free_play',
      affectsSchedule: false,
      reviewNumber: drawSeq,
      dayKey,
      seedSalt,
      turn,
    };
  }

  return {
    getQueueStatus,
    next,
  };
}

/**
 * Materialize a practice item into a concrete rendered question using the unified engine.
 * Supports static_mcq, short_auto, parametric_mcq, and parametric_structured formats.
 */
export function materializePracticePrompt({ item, studentUid, reviewNumber = 1, dayKey = '', seedSalt = '' }) {
  return materializeUnifiedItemTurn({
    item,
    studentUid: studentUid || 'student',
    reviewNumber,
    dayKey: dayKey || 'session',
    seedSalt,
  });
}

function normalizeProseText(raw) {
  return String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isProseAlphaTarget(raw) {
  const s = String(raw || '').trim();
  if (s.length < 5) return false;
  if (!/^[a-zA-Z]+(?:[\s'-][a-zA-Z]+)*$/.test(s)) return false;
  if (/[a-z][A-Z]/.test(s)) return false;
  if (/^[A-Z]{2,}$/.test(s)) return false;
  return true;
}

function damerauLevenshtein(a, b) {
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > 1) return 99;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i += 1) dp[i][0] = i;
  for (let j = 0; j <= m; j += 1) dp[0][j] = j;
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = best;
    }
  }
  return dp[n][m];
}

/**
 * Detect a 1-edit spelling typo on alphabetic prose targets (>= 5 chars) in Spaced Practice / Arcade.
 * Strictly ignores formulas (H2O, NaCl), ions, element symbols, numbers, and case-sensitive fields.
 */
export function detectNearSpellingMiss({ turn, response } = {}) {
  const empty = { isNearMiss: false, fieldKeys: [] };
  if (!turn || !response) return empty;
  const meta = turn.evalMeta || {};
  const mode = meta.mode || '';
  const isMultiBlank = turn.renderedKind === 'multi_blank' || mode === 'multi_blank';

  if (isMultiBlank) {
    const fields = Array.isArray(meta.fields)
      ? meta.fields
      : Array.isArray(turn.fields)
        ? turn.fields
        : [];
    const submitted =
      response?.fields && typeof response.fields === 'object'
        ? response.fields
        : response?.blanks && typeof response.blanks === 'object'
          ? response.blanks
          : {};
    const fieldKeys = [];
    for (const f of fields) {
      if (!f || f.caseSensitive || f.numericAnswer != null) continue;
      const rawUser = String(submitted[f.key] ?? '').trim();
      if (!rawUser || !/^[a-zA-Z]+(?:[\s'-][a-zA-Z]+)*$/.test(rawUser)) continue;
      const normUser = normalizeProseText(rawUser);
      const accepted = Array.isArray(f.acceptedAnswers) ? f.acceptedAnswers : [];
      if (accepted.some((ans) => normalizeProseText(ans) === normUser)) continue;
      const nearMatch = accepted.some(
        (ans) => isProseAlphaTarget(ans) && damerauLevenshtein(normUser, normalizeProseText(ans)) === 1
      );
      if (nearMatch && f.key) fieldKeys.push(f.key);
    }
    return { isNearMiss: fieldKeys.length > 0, fieldKeys };
  }

  const isStructuredSingle =
    mode === 'short_auto' ||
    mode === 'short-text' ||
    (turn.renderedKind === 'structured' &&
      (Array.isArray(meta.acceptedAnswers) || Array.isArray(turn.acceptedAnswers)));
  if (!isStructuredSingle || meta.caseSensitive || meta.numericAnswer != null) {
    return empty;
  }

  const rawUser = String(response?.text ?? '').trim();
  if (!rawUser || !/^[a-zA-Z]+(?:[\s'-][a-zA-Z]+)*$/.test(rawUser)) return empty;
  const normUser = normalizeProseText(rawUser);
  const accepted = Array.isArray(meta.acceptedAnswers)
    ? meta.acceptedAnswers
    : Array.isArray(turn.acceptedAnswers)
      ? turn.acceptedAnswers
      : [];
  if (accepted.some((ans) => normalizeProseText(ans) === normUser)) return empty;
  const hasNearMiss = accepted.some(
    (ans) => isProseAlphaTarget(ans) && damerauLevenshtein(normUser, normalizeProseText(ans)) === 1
  );
  return { isNearMiss: hasNearMiss, fieldKeys: [] };
}

/**
 * Evaluate a student's response using the unified evaluator and enrich with
 * worked answer + misconception feedback from the bank.
 */
export function evaluatePracticeResponse({ turn, response, bank }) {
  return evaluateUnifiedItemResponse({ turn, response, bank });
}

/**
 * Compute cleanly separated Science Performance and Game Performance summaries
 * from a student's Firestore practiceProgress document.
 */
export function summarizeStudentPractice({ bank, progressDoc = null, nowMs = Date.now() }) {
  const items = Array.isArray(bank?.items) ? bank.items : [];
  const skills = Array.isArray(bank?.microSkills) ? bank.microSkills : [];
  const cards = progressDoc?.cards && typeof progressDoc.cards === 'object' ? progressDoc.cards : {};
  const misconceptionsMap =
    progressDoc?.misconceptionCounts && typeof progressDoc.misconceptionCounts === 'object'
      ? progressDoc.misconceptionCounts
      : {};
  const rawSci = progressDoc?.scienceStats || {};
  const rawGame = progressDoc?.gameStats || {};

  let dueCount = 0;
  let masteredCount = 0;
  let learningCount = 0;
  let unseenCount = 0;

  const skillBuckets = new Map();
  for (const sk of skills) {
    skillBuckets.set(sk.skillId, {
      skillId: sk.skillId,
      label: sk.label,
      lessonRef: sk.lessonRef || '',
      attempts: 0,
      correct: 0,
      dueCount: 0,
      masteredCount: 0,
      totalItems: 0,
    });
  }

  for (const item of items) {
    const card = cards[item.itemId] || null;
    const bucket = skillBuckets.get(item.skillId);
    if (bucket) bucket.totalItems += 1;

    if (!card) {
      unseenCount += 1;
      continue;
    }

    const isDue = Number(card.dueAtMs || 0) <= nowMs;
    const isMastered = Number(card.reps || 0) >= 2 && Number(card.intervalDays || 0) >= 3 && !isDue;
    if (isDue) {
      dueCount += 1;
      if (bucket) bucket.dueCount += 1;
    } else if (isMastered) {
      masteredCount += 1;
      if (bucket) bucket.masteredCount += 1;
    } else {
      learningCount += 1;
    }

    if (bucket) {
      bucket.attempts += Number(card.totalAttempts || 0);
      bucket.correct += Number(card.totalCorrect || 0);
    }
  }

  const totalAnswered = Number(rawSci.totalAnswered || 0);
  const totalCorrect = Number(rawSci.totalCorrect || 0);
  const plainAnswered = Number(rawSci.plainAnswered || 0);
  const plainCorrect = Number(rawSci.plainCorrect || 0);
  const gameAnswered = Number(rawSci.gameAnswered || 0);
  const gameCorrect = Number(rawSci.gameCorrect || 0);

  const pct = (c, n) => (n > 0 ? Math.round((c / n) * 100) : null);

  const perSkillStats = [...skillBuckets.values()].map((b) => ({
    ...b,
    accuracyPct: pct(b.correct, b.attempts),
  }));

  const weakestSkill =
    perSkillStats
      .filter((s) => s.attempts > 0)
      .sort((a, b) => (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100))[0] || null;

  const topMisconceptions = Object.entries(misconceptionsMap)
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 4)
    .map(([id, count]) => ({
      id,
      count: Number(count),
      title: bank?.misconceptions?.[id]?.title || id,
      tip: bank?.misconceptions?.[id]?.tip || '',
    }));

  const scienceAccuracyPct = pct(totalCorrect, totalAnswered);
  const plainAccuracyPct = pct(plainCorrect, plainAnswered);
  const gameScienceAccuracyPct = pct(gameCorrect, gameAnswered);

  return {
    science: {
      totalAnswered,
      totalCorrect,
      accuracyPct: scienceAccuracyPct,
      plainAnswered,
      plainCorrect,
      plainAccuracyPct,
      gameAnswered,
      gameCorrect,
      gameScienceAccuracyPct,
      dueCount,
      masteredCount,
      learningCount,
      unseenCount,
      activeDaysCount: Number(rawSci.activeDaysCount || 0),
      lastActiveDayKey: rawSci.lastActiveDayKey || null,
      weakestSkill,
      perSkillStats,
      topMisconceptions,
    },
    game: {
      gamesPlayed: Number(rawGame.gamesPlayed || 0),
      bestScore: Number(rawGame.bestScore || 0),
      lastScore: Number(rawGame.lastScore || 0),
      bestStreak: Number(rawGame.bestStreak || 0),
      totalBonusPoints: Number(rawGame.totalBonusPoints || 0),
      avgResponseMs: Number(rawGame.avgResponseMs || 0),
      lastGameAtMs: rawGame.lastGameAtMs ? Number(rawGame.lastGameAtMs) : null,
      perGameBest:
        rawGame.perGameBest && typeof rawGame.perGameBest === 'object' && !Array.isArray(rawGame.perGameBest)
          ? rawGame.perGameBest
          : {},
    },
    progression: sanitizeProgression(progressDoc?.progression),
    recentRuns: Array.isArray(progressDoc?.recentRuns) ? progressDoc.recentRuns : [],
  };
}

/**
 * Pure game-scoring helper for "Isotope Surge" so game points stay strictly separated
 * from science accuracy (speed bonuses & combo multipliers only affect gameScore).
 */
export function calculateGamePoints({ isCorrect, nextStreak, responseMs }) {
  if (!isCorrect) {
    return { totalPoints: 0, basePoints: 0, speedBonus: 0, multiplier: 1 };
  }
  const multiplier = Math.min(4, 1 + Math.floor(Math.max(0, nextStreak - 1) / 2));
  const basePoints = 100 * multiplier;
  const clampedMs = Math.max(500, Math.min(15_000, Number(responseMs || 15_000)));
  const speedBonus = Math.round(((15_000 - clampedMs) / 15_000) * 60) * multiplier;
  return {
    totalPoints: basePoints + speedBonus,
    basePoints,
    speedBonus,
    multiplier,
  };
}

/**
 * Complexity-weighted, streak-scaled arcade reward helper with zero speed penalty.
 * Keeps arcade rewards strictly decoupled from SM-2 mastery and science accuracy.
 */
export function calculateQuestionReward({ isCorrect, tier = 1, fieldCount = 1, nextStreak = 0 } = {}) {
  if (!isCorrect) {
    return { points: 0, bonusPoints: 0, multiplier: 1, complexityWeight: 1, salvageRatio: 0.2 };
  }
  const cleanTier = Math.max(1, Math.min(3, Number(tier || 1)));
  const cleanFields = Math.max(1, Number(fieldCount || 1));
  const complexityWeight =
    cleanTier >= 3 || cleanFields >= 3 ? 1.5 : cleanTier === 2 || cleanFields === 2 ? 1.25 : 1.0;
  const cleanStreak = Math.max(0, Number(nextStreak || 0));
  const multiplier = Math.min(3, 1 + Math.floor(Math.max(0, cleanStreak - 1) / 2) * 0.5);
  const basePoints = Math.round(100 * complexityWeight);
  const points = Math.round(basePoints * multiplier);
  const bonusPoints = Math.max(0, points - 100);
  return {
    points,
    bonusPoints,
    multiplier,
    complexityWeight,
    salvageRatio: 0,
  };
}

const STAGE_META = {
  due: { label: 'Due for review', order: 0 },
  practising: { label: 'Practising', order: 1 },
  not_started: { label: 'Not started', order: 2 },
  building: { label: 'Building', order: 3 },
  mastered: { label: 'Mastered', order: 4 },
};

/**
 * Compute student progression broken down by Lesson -> Success Criterion -> Granular Sub-Skill,
 * assigning a clear mastery stage to each sub-skill so students see exactly what they have
 * mastered and what to practise next within every SC.
 */
export function computeScProgression({ bank, slideIndex = null, progressDoc = null, nowMs = Date.now() }) {
  const resolvedSlideIndex = slideIndex || bank?.slideIndex || {};
  const skills = Array.isArray(bank?.microSkills) ? bank.microSkills : [];
  const items = Array.isArray(bank?.items) ? bank.items : [];
  const enabledSet = new Set(
    Array.isArray(bank?.enabledSkillIds) && bank.enabledSkillIds.length > 0
      ? bank.enabledSkillIds
      : skills.map((s) => s.skillId)
  );
  const cards = progressDoc?.cards && typeof progressDoc.cards === 'object' ? progressDoc.cards : {};

  const itemsBySkill = new Map();
  for (const item of items) {
    if (!itemsBySkill.has(item.skillId)) itemsBySkill.set(item.skillId, []);
    itemsBySkill.get(item.skillId).push(item);
  }

  const lessons = Object.values(resolvedSlideIndex)
    .filter((l) => l && l.status === 'published')
    .sort((a, b) => Number(a.lessonNumber || 0) - Number(b.lessonNumber || 0));

  return lessons.map((lesson) => {
    const criteria = (lesson.successCriteria || []).map((sc) => {
      const scRubric = deriveScRubric(sc, lesson);
      const subById = new Map((sc.subCriteria || []).map((sub) => [sub.id, sub]));

      const scSkills = skills
        .filter((sk) => sk.lessonId === lesson.lessonId && sk.scId === sc.id && enabledSet.has(sk.skillId))
        .sort((a, b) => {
          const lvlA = Number(subById.get(a.skillId)?.level || a.level || a.stageOrder || 1);
          const lvlB = Number(subById.get(b.skillId)?.level || b.level || b.stageOrder || 1);
          if (lvlA !== lvlB) return lvlA - lvlB;
          return Number(a.stageOrder || 99) - Number(b.stageOrder || 99) || String(a.label).localeCompare(String(b.label));
        });

      const subSkills = scSkills.map((sk) => {
        const subMeta = subById.get(sk.skillId) || null;
        const level = Number(subMeta?.level || sk.level || 1);
        const maxLevel = Number(scRubric.maxLevel || subMeta?.maxLevel || sk.maxLevel || 1);
        const levelLabel = subMeta?.levelLabel || sk.levelLabel || getDefaultLevelLabel(level, maxLevel);
        const canDo = subMeta?.canDo || sk.canDo || sk.description || '';

        const skItems = itemsBySkill.get(sk.skillId) || [];
        let attempts = 0;
        let correct = 0;
        let dueCount = 0;
        let masteredCount = 0;
        let buildingCount = 0;
        let practisingCount = 0;
        let unseenCount = 0;

        for (const it of skItems) {
          const card = cards[it.itemId] || null;
          if (!card) {
            unseenCount += 1;
            continue;
          }
          attempts += Number(card.totalAttempts || 0);
          correct += Number(card.totalCorrect || 0);
          const isDue = Number(card.dueAtMs || 0) <= nowMs;
          const isMastered = Number(card.reps || 0) >= 2 && Number(card.intervalDays || 0) >= 3 && !isDue;
          const isBuilding = Number(card.reps || 0) >= 1 && card.lastCorrect === true && !isDue && !isMastered;
          if (isDue) {
            dueCount += 1;
          } else if (isMastered) {
            masteredCount += 1;
          } else if (isBuilding) {
            buildingCount += 1;
          } else {
            practisingCount += 1;
          }
        }

        let stage = 'not_started';
        if (dueCount > 0) {
          stage = 'due';
        } else if (skItems.length > 0 && masteredCount === skItems.length) {
          stage = 'mastered';
        } else if (masteredCount > 0 || buildingCount > 0) {
          stage = 'building';
        } else if (attempts > 0 || practisingCount > 0) {
          stage = 'practising';
        }

        const accuracyPct = attempts > 0 ? Math.round((correct / attempts) * 100) : null;
        return {
          skillId: sk.skillId,
          lessonId: lesson.lessonId,
          scId: sc.id,
          label: sk.label,
          description: sk.description || '',
          canDo,
          level,
          levelLabel,
          maxLevel,
          stageOrder: Number(sk.stageOrder || level || 1),
          stage,
          stageLabel: STAGE_META[stage].label,
          totalItems: skItems.length,
          dueCount,
          masteredCount,
          buildingCount,
          unseenCount,
          attempts,
          correct,
          accuracyPct,
        };
      });

      const masteredSubSkills = subSkills.filter((s) => s.stage === 'mastered').length;
      const buildingSubSkills = subSkills.filter((s) => s.stage === 'building').length;
      const dueSubSkills = subSkills.filter((s) => s.stage === 'due').length;
      const practiseItemCount = subSkills.reduce((acc, s) => acc + s.totalItems, 0);
      const attainment = computeScLevelAttainment(subSkills, scRubric);

      const nextRecommended =
        [...subSkills]
          .filter((s) => s.totalItems > 0 && s.stage !== 'mastered')
          .sort((a, b) => STAGE_META[a.stage].order - STAGE_META[b.stage].order || a.level - b.level || a.stageOrder - b.stageOrder)[0] || null;

      return {
        lessonId: lesson.lessonId,
        scId: sc.id,
        label: sc.label,
        text: sc.text,
        maxLevel: attainment.maxLevel,
        attainedLevel: attainment.attainedLevel,
        attainedLevelLabel: attainment.attainedLevelLabel,
        buildingLevel: attainment.buildingLevel,
        rubricBands: scRubric.bands,
        subSkills,
        totalSubSkills: subSkills.length,
        masteredSubSkills,
        buildingSubSkills,
        dueSubSkills,
        practiseItemCount,
        nextRecommended,
      };
    });

    const activeCriteria = criteria.filter((c) => c.totalSubSkills > 0);
    return {
      lessonId: lesson.lessonId,
      lessonNumber: lesson.lessonNumber,
      title: lesson.title,
      criteria: activeCriteria,
      totalSubSkills: activeCriteria.reduce((s, c) => s + c.totalSubSkills, 0),
      masteredSubSkills: activeCriteria.reduce((s, c) => s + c.masteredSubSkills, 0),
      dueSubSkills: activeCriteria.reduce((s, c) => s + c.dueSubSkills, 0),
    };
  }).filter((l) => l.totalSubSkills > 0);
}

const VALID_DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAILY_ACTIVITY_DAYS = 60;
const MAX_PER_GAME_BEST = 16;

function clampInt(raw, min, max, fallback = 0) {
  const n = Math.round(Number(raw ?? fallback));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function createDefaultProgression() {
  return {
    labCredits: 0,
    lifetimeCredits: 0,
    dailyGoalDays: 0,
    streakShields: 0,
    frozenDayKeys: [],
    lastDailyBonusDayKey: '',
    freePlayCreditDayKey: '',
    freePlayCreditsToday: 0,
    equippedAvatarId: 'atom',
    equippedThemeId: 'default',
    equippedTrackId: '',
    unlockedIds: [],
  };
}

export function sanitizeProgression(raw) {
  const base = createDefaultProgression();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const rawFrozen = Array.isArray(raw.frozenDayKeys) ? raw.frozenDayKeys : [];
  const frozenDayKeys = [
    ...new Set(rawFrozen.map((k) => String(k || '').trim()).filter((k) => VALID_DAY_KEY_RE.test(k))),
  ]
    .sort()
    .slice(-MAX_FROZEN_DAY_KEYS);

  const rawUnlocked = Array.isArray(raw.unlockedIds) ? raw.unlockedIds : [];
  const unlockedIds = [
    ...new Set(
      rawUnlocked
        .map((id) => String(id || '').trim())
        .filter((id) => /^[a-zA-Z0-9:_-]{1,48}$/.test(id))
    ),
  ].slice(0, MAX_UNLOCKED_IDS);

  const lastDaily = String(raw.lastDailyBonusDayKey || '').trim();
  const freeDay = String(raw.freePlayCreditDayKey || '').trim();
  const avatarId = String(raw.equippedAvatarId || '').trim();
  const themeId = String(raw.equippedThemeId || '').trim();
  const trackId = String(raw.equippedTrackId || '').trim();

  return {
    labCredits: clampInt(raw.labCredits, 0, 100000, 0),
    lifetimeCredits: clampInt(raw.lifetimeCredits, 0, 1000000, 0),
    dailyGoalDays: clampInt(raw.dailyGoalDays, 0, 5000, 0),
    streakShields: clampInt(raw.streakShields, 0, MAX_STREAK_SHIELDS, 0),
    frozenDayKeys,
    lastDailyBonusDayKey: VALID_DAY_KEY_RE.test(lastDaily) ? lastDaily : '',
    freePlayCreditDayKey: VALID_DAY_KEY_RE.test(freeDay) ? freeDay : '',
    freePlayCreditsToday: clampInt(raw.freePlayCreditsToday, 0, FREE_PLAY_DAILY_CREDIT_CAP, 0),
    equippedAvatarId: /^[a-zA-Z0-9_-]{1,32}$/.test(avatarId) ? avatarId : 'atom',
    equippedThemeId: /^[a-zA-Z0-9_-]{1,32}$/.test(themeId) ? themeId : 'default',
    equippedTrackId: /^[a-zA-Z0-9_-]{1,40}$/.test(trackId) ? trackId : '',
    unlockedIds,
  };
}

function sanitizeDailyActivityMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const keys = Object.keys(raw)
    .filter((k) => VALID_DAY_KEY_RE.test(k) && Math.round(Number(raw[k] || 0)) > 0)
    .sort()
    .slice(-MAX_DAILY_ACTIVITY_DAYS);
  for (const k of keys) {
    out[k] = Math.min(500, Math.max(1, Math.round(Number(raw[k] || 0))));
  }
  return out;
}

function sanitizePerGameBestMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [gid, entry] of Object.entries(raw).slice(0, MAX_PER_GAME_BEST)) {
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(gid) || !entry || typeof entry !== 'object') continue;
    out[gid] = {
      bestScore: Math.max(0, Math.min(100000, Math.round(Number(entry.bestScore || 0)))),
      bestStreak: Math.max(0, Math.min(200, Math.round(Number(entry.bestStreak || 0)))),
      runs: Math.max(0, Math.min(10000, Math.round(Number(entry.runs || 0)))),
    };
  }
  return out;
}

function bumpDailyActivity(dailyActivity, dayKey, delta = 1) {
  if (!dailyActivity || !VALID_DAY_KEY_RE.test(String(dayKey || ''))) return;
  const amount = Math.max(0, Math.round(Number(delta || 0)));
  if (amount <= 0) return;
  const prev = Math.max(0, Math.round(Number(dailyActivity[dayKey] || 0)));
  dailyActivity[dayKey] = Math.min(500, prev + amount);
  const keys = Object.keys(dailyActivity).filter((k) => VALID_DAY_KEY_RE.test(k)).sort();
  if (keys.length > MAX_DAILY_ACTIVITY_DAYS) {
    for (const oldKey of keys.slice(0, keys.length - MAX_DAILY_ACTIVITY_DAYS)) {
      delete dailyActivity[oldKey];
    }
  }
}

function hasActivityOnDay(base, targetDayKey) {
  if (!base || !VALID_DAY_KEY_RE.test(String(targetDayKey || ''))) return false;
  if (Number(base.dailyActivity?.[targetDayKey] || 0) > 0) return true;
  if (base.scienceStats?.lastActiveDayKey === targetDayKey) return true;
  for (const card of Object.values(base.cards || {})) {
    if (!card || typeof card !== 'object') continue;
    const key =
      (typeof card.lastDayKey === 'string' && VALID_DAY_KEY_RE.test(card.lastDayKey) && card.lastDayKey) ||
      (card.lastReviewedAtMs ? toDayKey(card.lastReviewedAtMs) : '');
    if (key === targetDayKey) return true;
  }
  for (const run of Array.isArray(base.recentRuns) ? base.recentRuns : []) {
    if (run?.finishedAtMs && toDayKey(run.finishedAtMs) === targetDayKey) return true;
  }
  return false;
}

function applyAutoStreakShield(base, dayKey) {
  const prog = base?.progression;
  if (!prog || !VALID_DAY_KEY_RE.test(String(dayKey || '')) || prog.streakShields < 1) {
    return '';
  }
  const yesterday = addDaysToDayKey(dayKey, -1);
  if (hasActivityOnDay(base, yesterday) || prog.frozenDayKeys.includes(yesterday)) {
    return '';
  }
  const twoDaysAgo = addDaysToDayKey(dayKey, -2);
  if (!hasActivityOnDay(base, twoDaysAgo)) {
    return '';
  }
  prog.streakShields = Math.max(0, prog.streakShields - 1);
  prog.frozenDayKeys = [...new Set([...prog.frozenDayKeys, yesterday])]
    .sort()
    .slice(-MAX_FROZEN_DAY_KEYS);
  return yesterday;
}

function addLabCredits(prog, amount) {
  const delta = Math.max(0, Math.round(Number(amount || 0)));
  if (!prog || delta <= 0) return 0;
  prog.labCredits = Math.min(100000, Number(prog.labCredits || 0) + delta);
  prog.lifetimeCredits = Math.min(1000000, Number(prog.lifetimeCredits || 0) + delta);
  return delta;
}

function maybeAwardDailyGoal(base, dayKey) {
  const prog = base?.progression;
  if (!prog || !VALID_DAY_KEY_RE.test(String(dayKey || ''))) {
    return { dailyGoalJustCompleted: false, bonusCredits: 0, shieldEarned: false };
  }
  const countToday = Number(base.dailyActivity?.[dayKey] || 0);
  if (countToday < DEFAULT_DAILY_GOAL || prog.lastDailyBonusDayKey === dayKey) {
    return { dailyGoalJustCompleted: false, bonusCredits: 0, shieldEarned: false };
  }
  prog.lastDailyBonusDayKey = dayKey;
  prog.dailyGoalDays = Math.min(5000, Number(prog.dailyGoalDays || 0) + 1);
  const bonusCredits = addLabCredits(prog, CREDIT_DAILY_GOAL_BONUS);
  let shieldEarned = false;
  if (prog.dailyGoalDays % DAILY_GOALS_PER_SHIELD === 0 && prog.streakShields < MAX_STREAK_SHIELDS) {
    prog.streakShields += 1;
    shieldEarned = true;
  }
  return { dailyGoalJustCompleted: true, bonusCredits, shieldEarned };
}

function isSkillMasteredWithCards({ bank, skillId, cards, nowMs }) {
  if (!bank || !Array.isArray(bank.items) || !skillId) return false;
  const skillItems = bank.items.filter((it) => it && it.skillId === skillId);
  if (skillItems.length === 0) return false;
  for (const it of skillItems) {
    const c = cards?.[it.itemId] || null;
    if (!c) return false;
    const isDue = Number(c.dueAtMs || 0) <= nowMs;
    const isMastered = Number(c.reps || 0) >= 2 && Number(c.intervalDays || 0) >= 3 && !isDue;
    if (!isMastered) return false;
  }
  return true;
}

/**
 * Create a clean empty student practice progress document shape.
 * Shared by Firestore student persistence and the local Teacher Student Preview Sandbox.
 */
export function createEmptyPracticeProgress({ classId, studentUid, displayName = 'Student' }) {
  return {
    classId,
    studentUid,
    displayName: String(displayName || 'Student').trim().slice(0, 120) || 'Student',
    cards: {},
    misconceptionCounts: {},
    dailyActivity: {},
    progression: createDefaultProgression(),
    scienceStats: {
      totalAnswered: 0,
      totalCorrect: 0,
      plainAnswered: 0,
      plainCorrect: 0,
      gameAnswered: 0,
      gameCorrect: 0,
      activeDaysCount: 0,
      lastActiveDayKey: '',
    },
    gameStats: {
      gamesPlayed: 0,
      bestScore: 0,
      lastScore: 0,
      bestStreak: 0,
      totalBonusPoints: 0,
      avgResponseMs: 0,
      lastGameAtMs: null,
      perGameBest: {},
    },
    recentRuns: [],
  };
}

function clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress }) {
  const empty = createEmptyPracticeProgress({ classId, studentUid, displayName });
  if (!existingProgress || typeof existingProgress !== 'object') return empty;
  const rawSci = existingProgress.scienceStats && typeof existingProgress.scienceStats === 'object'
    ? existingProgress.scienceStats
    : {};
  const rawGame = existingProgress.gameStats && typeof existingProgress.gameStats === 'object'
    ? existingProgress.gameStats
    : {};
  const cleanSci = {
    totalAnswered: clampInt(rawSci.totalAnswered, 0, 1000000, 0),
    totalCorrect: clampInt(rawSci.totalCorrect, 0, 1000000, 0),
    plainAnswered: clampInt(rawSci.plainAnswered, 0, 1000000, 0),
    plainCorrect: clampInt(rawSci.plainCorrect, 0, 1000000, 0),
    gameAnswered: clampInt(rawSci.gameAnswered, 0, 1000000, 0),
    gameCorrect: clampInt(rawSci.gameCorrect, 0, 1000000, 0),
    activeDaysCount: clampInt(rawSci.activeDaysCount, 0, 100000, 0),
    lastActiveDayKey: typeof rawSci.lastActiveDayKey === 'string' ? rawSci.lastActiveDayKey.trim().slice(0, 24) : '',
  };
  const cleanGame = {
    gamesPlayed: clampInt(rawGame.gamesPlayed, 0, 1000000, 0),
    bestScore: clampInt(rawGame.bestScore, 0, 1000000, 0),
    lastScore: clampInt(rawGame.lastScore, 0, 1000000, 0),
    bestStreak: clampInt(rawGame.bestStreak, 0, 10000, 0),
    totalBonusPoints: clampInt(rawGame.totalBonusPoints, 0, 10000000, 0),
    avgResponseMs: clampInt(rawGame.avgResponseMs, 0, 6000000, 0),
    lastGameAtMs: Number.isFinite(Number(rawGame.lastGameAtMs)) && rawGame.lastGameAtMs !== null
      ? Number(rawGame.lastGameAtMs)
      : null,
    perGameBest: sanitizePerGameBestMap(rawGame.perGameBest),
  };
  const cleanMisc = {};
  if (existingProgress.misconceptionCounts && typeof existingProgress.misconceptionCounts === 'object') {
    for (const [k, v] of Object.entries(existingProgress.misconceptionCounts).slice(0, 60)) {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(k)) continue;
      cleanMisc[k] = clampInt(v, 0, 100000, 0);
    }
  }
  return {
    classId,
    studentUid,
    displayName: String(displayName || existingProgress.displayName || 'Student').trim().slice(0, 120) || 'Student',
    cards: { ...(existingProgress.cards || {}) },
    misconceptionCounts: cleanMisc,
    dailyActivity: sanitizeDailyActivityMap(existingProgress.dailyActivity),
    progression: sanitizeProgression(existingProgress.progression),
    scienceStats: cleanSci,
    gameStats: cleanGame,
    recentRuns: Array.isArray(existingProgress.recentRuns)
      ? existingProgress.recentRuns.slice(0, 15)
      : [],
  };
}

/**
 * Pure deterministic transition applying one answered spaced-practice item to a progress document.
 */
export function applyPracticeReviewUpdate({
  classId,
  studentUid,
  displayName,
  existingProgress,
  item,
  isCorrect,
  misconceptionId = null,
  mode = 'plain',
  nowMs = Date.now(),
  reviewSnapshot = null,
  bank = null,
}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const cleanMode = mode === 'game' ? 'game' : 'plain';
  const prevCard = base.cards[item.itemId] || null;
  const wasLapsed = Boolean(prevCard && prevCard.lastCorrect === false);
  const wasSkillMastered = bank
    ? isSkillMasteredWithCards({ bank, skillId: item.skillId, cards: base.cards, nowMs })
    : false;

  const dayKey = toDayKey(nowMs);
  const enrichedSnapshot = reviewSnapshot
    ? {
        ...reviewSnapshot,
        lastReviewNumber: reviewSnapshot.lastReviewNumber ?? Number(prevCard?.totalAttempts || 0) + 1,
        lastDayKey: reviewSnapshot.lastDayKey || dayKey,
      }
    : null;
  const nextCard = scheduleCardReview(prevCard, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect,
    nowMs,
    mode: cleanMode,
    reviewSnapshot: enrichedSnapshot,
  });

  base.cards[item.itemId] = nextCard;
  const cardKeys = Object.keys(base.cards);
  if (cardKeys.length > 200) {
    const oldest = cardKeys
      .sort((a, b) => Number(base.cards[a]?.lastReviewedAtMs || 0) - Number(base.cards[b]?.lastReviewedAtMs || 0))
      .slice(0, cardKeys.length - 200);
    for (const k of oldest) delete base.cards[k];
  }

  const isSkillNowMastered =
    bank && isCorrect
      ? isSkillMasteredWithCards({ bank, skillId: item.skillId, cards: base.cards, nowMs })
      : false;
  const newlyMasteredSkillId = !wasSkillMastered && isSkillNowMastered ? item.skillId : null;

  if (!isCorrect && misconceptionId && /^[a-zA-Z0-9_-]{1,64}$/.test(misconceptionId)) {
    const cur = Number(base.misconceptionCounts[misconceptionId] || 0);
    if (Object.keys(base.misconceptionCounts).length < 60 || misconceptionId in base.misconceptionCounts) {
      base.misconceptionCounts[misconceptionId] = Math.min(1000, cur + 1);
    }
  }

  const shieldConsumedDayKey = applyAutoStreakShield(base, dayKey);

  const sci = base.scienceStats;
  sci.totalAnswered = Number(sci.totalAnswered || 0) + 1;
  sci.totalCorrect = Number(sci.totalCorrect || 0) + (isCorrect ? 1 : 0);
  if (cleanMode === 'game') {
    sci.gameAnswered = Number(sci.gameAnswered || 0) + 1;
    sci.gameCorrect = Number(sci.gameCorrect || 0) + (isCorrect ? 1 : 0);
  } else {
    sci.plainAnswered = Number(sci.plainAnswered || 0) + 1;
    sci.plainCorrect = Number(sci.plainCorrect || 0) + (isCorrect ? 1 : 0);
  }
  if (sci.lastActiveDayKey !== dayKey) {
    sci.activeDaysCount = Number(sci.activeDaysCount || 0) + 1;
    sci.lastActiveDayKey = dayKey;
  }
  bumpDailyActivity(base.dailyActivity, dayKey, 1);

  const repairedLapse = Boolean(isCorrect && wasLapsed);
  let reviewCredits = isCorrect
    ? repairedLapse
      ? CREDIT_REPAIR_BONUS_CORRECT
      : CREDIT_SCHEDULED_CORRECT
    : CREDIT_SCHEDULED_EFFORT;
  if (newlyMasteredSkillId) {
    reviewCredits += CREDIT_SUBSKILL_MASTERED;
  }
  addLabCredits(base.progression, reviewCredits);
  const dailyRes = maybeAwardDailyGoal(base, dayKey);
  const creditsEarned = reviewCredits + dailyRes.bonusCredits;

  return {
    progress: {
      classId,
      studentUid,
      displayName: base.displayName,
      cards: base.cards,
      misconceptionCounts: base.misconceptionCounts,
      dailyActivity: base.dailyActivity,
      progression: base.progression,
      scienceStats: sci,
      gameStats: base.gameStats,
      recentRuns: base.recentRuns.slice(0, 15),
    },
    nextCard,
    progressionDelta: {
      creditsEarned,
      repairedLapse,
      newlyMasteredSkillId,
      dailyGoalJustCompleted: dailyRes.dailyGoalJustCompleted,
      shieldEarned: dailyRes.shieldEarned,
      shieldConsumedDayKey,
    },
  };
}

/**
 * Pure deterministic transition applying a finished plain or game session summary.
 */
export function applyPracticeSessionSummaryUpdate({
  classId,
  studentUid,
  displayName,
  existingProgress,
  mode = 'plain',
  gameId = '',
  gameTitle = '',
  scienceAnswered = 0,
  scienceCorrect = 0,
  freePlayAnswered = 0,
  freePlayCorrect = 0,
  gameScore = 0,
  bonusPoints = 0,
  bestStreak = 0,
  avgResponseMs = 0,
  nowMs = Date.now(),
}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const cleanMode = mode === 'game' ? 'game' : 'plain';
  const cleanScienceAnswered = Math.max(0, Math.min(200, Math.round(Number(scienceAnswered || 0))));
  const cleanScienceCorrect = Math.max(0, Math.min(200, Math.round(Number(scienceCorrect || 0))));
  const cleanScore = Math.max(0, Math.min(100000, Math.round(Number(gameScore || 0))));
  const cleanBonus = Math.max(0, Math.min(100000, Math.round(Number(bonusPoints || 0))));
  const cleanStreak = Math.max(0, Math.min(200, Math.round(Number(bestStreak || 0))));
  const cleanAvgMs = Math.max(0, Math.min(600000, Math.round(Number(avgResponseMs || 0))));
  const cleanFreeAnswered = Math.max(0, Math.min(500, Math.round(Number(freePlayAnswered || 0))));
  const cleanFreeCorrect = Math.max(0, Math.min(500, Math.round(Number(freePlayCorrect || 0))));
  const rawGameId = String(gameId || '').trim();
  const cleanGameId = /^[a-zA-Z0-9_-]{1,48}$/.test(rawGameId) ? rawGameId : '';
  const cleanGameTitle = String(gameTitle || '').trim().slice(0, 80);
  const dayKey = toDayKey(nowMs);

  if (cleanFreeAnswered > 0 || cleanScienceAnswered > 0) {
    applyAutoStreakShield(base, dayKey);
  }
  if (cleanFreeAnswered > 0) {
    bumpDailyActivity(base.dailyActivity, dayKey, cleanFreeAnswered);
  }
  if (cleanScienceAnswered > 0 && !base.dailyActivity[dayKey]) {
    bumpDailyActivity(base.dailyActivity, dayKey, cleanScienceAnswered);
  }

  const prog = base.progression;
  if (prog.freePlayCreditDayKey !== dayKey) {
    prog.freePlayCreditDayKey = dayKey;
    prog.freePlayCreditsToday = 0;
  }
  if (cleanFreeCorrect > 0) {
    const rawFreeCredits = cleanFreeCorrect * CREDIT_FREE_PLAY_CORRECT;
    const roomLeft = Math.max(0, FREE_PLAY_DAILY_CREDIT_CAP - Number(prog.freePlayCreditsToday || 0));
    const awardedFree = Math.min(roomLeft, rawFreeCredits);
    if (awardedFree > 0) {
      prog.freePlayCreditsToday = Math.min(FREE_PLAY_DAILY_CREDIT_CAP, Number(prog.freePlayCreditsToday || 0) + awardedFree);
      addLabCredits(prog, awardedFree);
    }
  }
  maybeAwardDailyGoal(base, dayKey);

  if (cleanMode === 'game') {
    const g = base.gameStats;
    const prevGames = Number(g.gamesPlayed || 0);
    const prevAvg = Number(g.avgResponseMs || 0);
    g.gamesPlayed = prevGames + 1;
    g.lastScore = cleanScore;
    g.bestScore = Math.max(Number(g.bestScore || 0), cleanScore);
    g.bestStreak = Math.max(Number(g.bestStreak || 0), cleanStreak);
    g.totalBonusPoints = Number(g.totalBonusPoints || 0) + cleanBonus;
    g.avgResponseMs = cleanAvgMs > 0 ? Math.round((prevAvg * prevGames + cleanAvgMs) / (prevGames + 1)) : prevAvg;
    g.lastGameAtMs = nowMs;

    if (cleanGameId) {
      const curMap = g.perGameBest && typeof g.perGameBest === 'object' ? { ...g.perGameBest } : {};
      const prevBest = curMap[cleanGameId] || { bestScore: 0, bestStreak: 0, runs: 0 };
      curMap[cleanGameId] = {
        bestScore: Math.max(Number(prevBest.bestScore || 0), cleanScore),
        bestStreak: Math.max(Number(prevBest.bestStreak || 0), cleanStreak),
        runs: Math.min(10000, Math.max(0, Number(prevBest.runs || 0)) + 1),
      };
      const gidKeys = Object.keys(curMap);
      if (gidKeys.length > MAX_PER_GAME_BEST) {
        for (const dropKey of gidKeys.slice(0, gidKeys.length - MAX_PER_GAME_BEST)) {
          delete curMap[dropKey];
        }
      }
      g.perGameBest = curMap;
    }
  }

  const runEntry = {
    runId: `run_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    mode: cleanMode,
    finishedAtMs: nowMs,
    scienceAnswered: cleanScienceAnswered,
    scienceCorrect: cleanScienceCorrect,
    freePlayAnswered: cleanFreeAnswered,
    freePlayCorrect: cleanFreeCorrect,
    gameScore: cleanMode === 'game' ? cleanScore : 0,
    bestStreak: cleanMode === 'game' ? cleanStreak : 0,
    avgResponseMs: cleanAvgMs,
  };
  if (cleanMode === 'game' && cleanGameId) {
    runEntry.gameId = cleanGameId;
  }
  if (cleanMode === 'game' && cleanGameTitle) {
    runEntry.gameTitle = cleanGameTitle;
  }

  base.recentRuns = [runEntry, ...base.recentRuns].slice(0, 15);

  return {
    classId,
    studentUid,
    displayName: base.displayName,
    cards: base.cards,
    misconceptionCounts: base.misconceptionCounts,
    dailyActivity: base.dailyActivity,
    progression: base.progression,
    scienceStats: base.scienceStats,
    gameStats: base.gameStats,
    recentRuns: base.recentRuns,
  };
}

/**
 * Award repair Lab Credits upon finishing practice-only Revision without altering cards or scienceStats.
 */
export function applyRevisionRepairCredits({
  classId,
  studentUid,
  displayName,
  existingProgress,
  repairedCorrectCount = 0,
  nowMs = Date.now(),
}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const cappedCount = Math.min(10, Math.max(0, Math.round(Number(repairedCorrectCount || 0))));
  const creditsEarned = cappedCount * CREDIT_REPAIR_BONUS_CORRECT;
  if (creditsEarned > 0 && nowMs >= 0) {
    addLabCredits(base.progression, creditsEarned);
  }
  return {
    progress: {
      classId,
      studentUid,
      displayName: base.displayName,
      cards: base.cards,
      misconceptionCounts: base.misconceptionCounts,
      dailyActivity: base.dailyActivity,
      progression: base.progression,
      scienceStats: base.scienceStats,
      gameStats: base.gameStats,
      recentRuns: base.recentRuns,
    },
    creditsEarned,
  };
}

/**
 * Unlock a catalog item by spending Lab Credits (never reducing lifetimeCredits) and optionally equip it.
 */
export function applyProgressionUnlock({
  classId,
  studentUid,
  displayName,
  existingProgress,
  unlockId,
  costCredits = 0,
  equipSlot = null,
  equipValue = null,
}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const cleanId = String(unlockId || '').trim();
  const safeCost = Math.max(0, Math.round(Number(costCredits || 0)));
  if (!/^[a-zA-Z0-9:_-]{1,48}$/.test(cleanId)) {
    return { ok: false, error: 'Invalid unlock identifier.', progress: base };
  }
  const prog = base.progression;
  const alreadyUnlocked = prog.unlockedIds.includes(cleanId);
  if (!alreadyUnlocked) {
    if (prog.labCredits < safeCost) {
      return { ok: false, error: `Need ${safeCost} Lab Credits to unlock.`, progress: base };
    }
    if (prog.unlockedIds.length >= MAX_UNLOCKED_IDS) {
      return { ok: false, error: 'Unlock storage limit reached.', progress: base };
    }
    prog.labCredits = Math.max(0, prog.labCredits - safeCost);
    prog.unlockedIds = [...prog.unlockedIds, cleanId];
  }
  if (equipSlot && equipValue !== null && equipValue !== undefined) {
    if (equipSlot === 'avatar' && /^[a-zA-Z0-9_-]{1,32}$/.test(String(equipValue))) {
      prog.equippedAvatarId = String(equipValue);
    } else if (equipSlot === 'theme' && /^[a-zA-Z0-9_-]{1,32}$/.test(String(equipValue))) {
      prog.equippedThemeId = String(equipValue);
    } else if (equipSlot === 'track') {
      const cleanTrack = String(equipValue || '').trim();
      prog.equippedTrackId = /^[a-zA-Z0-9_-]{1,40}$/.test(cleanTrack) ? cleanTrack : '';
    }
  }
  return { ok: true, error: '', progress: base };
}

/**
 * Equip an already-available avatar, arcade visual theme, or bonus chiptune soundtrack.
 */
export function applyProgressionEquip({
  classId,
  studentUid,
  displayName,
  existingProgress,
  slot,
  value,
}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const prog = base.progression;
  const cleanVal = String(value ?? '').trim();
  if (slot === 'avatar' && /^[a-zA-Z0-9_-]{1,32}$/.test(cleanVal)) {
    prog.equippedAvatarId = cleanVal;
  } else if (slot === 'theme' && /^[a-zA-Z0-9_-]{1,32}$/.test(cleanVal)) {
    prog.equippedThemeId = cleanVal;
  } else if (slot === 'track') {
    prog.equippedTrackId = /^[a-zA-Z0-9_-]{1,40}$/.test(cleanVal) ? cleanVal : '';
  } else {
    return { ok: false, error: 'Invalid cosmetic option.', progress: base };
  }
  return { ok: true, error: '', progress: base };
}

/**
 * Synchronize deterministically earned milestone badges/avatar unlock IDs without spending credits.
 */
export function syncEarnedMilestoneUnlocks({
  classId,
  studentUid,
  displayName,
  existingProgress,
  earnedIds = [],
}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const prog = base.progression;
  const seen = new Set(prog.unlockedIds);
  const newlyUnlockedIds = [];
  for (const rawId of Array.isArray(earnedIds) ? earnedIds : []) {
    const cleanId = String(rawId || '').trim();
    if (!/^[a-zA-Z0-9:_-]{1,48}$/.test(cleanId)) continue;
    if (seen.has(cleanId)) continue;
    if (seen.size >= MAX_UNLOCKED_IDS) break;
    seen.add(cleanId);
    prog.unlockedIds.push(cleanId);
    newlyUnlockedIds.push(cleanId);
  }
  return { progress: base, newlyUnlockedIds };
}

/**
 * Re-materialize the exact turn a student last answered using stored seed coordinates
 * (or deterministic fallback from totalAttempts/lastReviewedAtMs).
 */
export function reconstructReviewedTurn({ item, card = null, studentUid = 'student', fallbackDayKey = '' }) {
  const reviewNumber = Math.max(1, Number(card?.lastReviewNumber || card?.totalAttempts || 1));
  const dayKey = card?.lastDayKey || fallbackDayKey || toDayKey(card?.lastReviewedAtMs || Date.now());
  return materializePracticePrompt({
    item,
    studentUid: studentUid || 'student',
    reviewNumber,
    dayKey,
  });
}

function getCardExpectedFallback(item) {
  if (item.kind === 'static_mcq') {
    return item.options?.[Number(item.correctOptionIndex || 0)] || '';
  }
  if (item.kind === 'short_auto') {
    return (item.acceptedAnswers || [])[0] || (item.numericAnswer != null ? String(item.numericAnswer) : '');
  }
  if (item.kind === 'short_clozes') {
    return (item.fields || [])
      .map((f) => `${f.label || f.key}: ${(f.acceptedAnswers || [])[0] ?? f.numericAnswer ?? ''}`)
      .join(' · ');
  }
  return '';
}

/**
 * Build filterable, mistake-prioritized review history list for the Spaced Practice hub.
 * Missed criterion matches the confirmed rule: last attempt wrong OR any prior lapse.
 */
export function buildReviewedQuestionsList({
  bank,
  progressDoc = null,
  filter = 'needs_revision',
  lessonId = null,
  scId = null,
  search = '',
  nowMs = Date.now(),
}) {
  const items = Array.isArray(bank?.items) ? bank.items : [];
  const skillsById = new Map((bank?.microSkills || []).map((s) => [s.skillId, s]));
  const slideIndex = bank?.slideIndex || {};
  const cards = progressDoc?.cards && typeof progressDoc.cards === 'object' ? progressDoc.cards : {};
  const query = String(search || '').trim().toLowerCase();

  const allReviewed = [];
  const lessonOptionsMap = new Map();

  for (const item of items) {
    const card = cards[item.itemId] || null;
    if (!card || (Number(card.totalAttempts || 0) <= 0 && card.lastReviewedAtMs == null)) {
      continue;
    }

    const skill = skillsById.get(item.skillId) || null;
    const resolvedLessonId = item.lessonId || skill?.lessonId || '';
    const resolvedScId = item.scId || skill?.scId || '';
    const lessonMeta = slideIndex[resolvedLessonId] || null;
    const scMeta = (lessonMeta?.successCriteria || []).find((sc) => sc.id === resolvedScId) || null;

    if (lessonMeta && !lessonOptionsMap.has(resolvedLessonId)) {
      lessonOptionsMap.set(resolvedLessonId, {
        lessonId: resolvedLessonId,
        lessonNumber: Number(lessonMeta.lessonNumber || 0),
        title: lessonMeta.title || resolvedLessonId,
      });
    }

    const lapses = Number(card.lapses || 0);
    const isLastWrong = card.lastCorrect === false;
    const needsRevision = isLastWrong || lapses > 0;
    const attempts = Math.max(1, Number(card.totalAttempts || 0));
    const correct = Number(card.totalCorrect || 0);
    const accuracyPct = Math.round((correct / attempts) * 100);
    const miscId = card.lastMisconceptionId || (isLastWrong ? item.misconceptionId : null);
    const misconception =
      miscId && bank?.misconceptions?.[miscId]
        ? { id: miscId, ...bank.misconceptions[miscId] }
        : null;

    allReviewed.push({
      item,
      card,
      skill,
      lessonId: resolvedLessonId,
      lessonNumber: Number(lessonMeta?.lessonNumber || 0),
      lessonTitle: lessonMeta?.title || '',
      scId: resolvedScId,
      scLabel: scMeta?.label || '',
      attempts,
      correct,
      accuracyPct,
      lapses,
      isLastWrong,
      needsRevision,
      lastReviewedAtMs: Number(card.lastReviewedAtMs || 0),
      dueAtMs: Number(card.dueAtMs || 0),
      nextReviewLabel: formatNextReviewLabel(card, nowMs),
      lastPrompt: card.lastPrompt || item.prompt || '',
      lastAnswerDisplay: card.lastAnswerDisplay || '',
      lastExpectedDisplay: card.lastExpectedDisplay || getCardExpectedFallback(item),
      lastAnswerFields: card.lastAnswerFields || null,
      lastFieldResults: card.lastFieldResults || null,
      misconception,
    });
  }

  allReviewed.sort((a, b) => {
    if (a.isLastWrong !== b.isLastWrong) return a.isLastWrong ? -1 : 1;
    if ((a.lapses > 0) !== (b.lapses > 0)) return a.lapses > 0 ? -1 : 1;
    if (b.lapses !== a.lapses) return b.lapses - a.lapses;
    return b.lastReviewedAtMs - a.lastReviewedAtMs;
  });

  const totalReviewed = allReviewed.length;
  const lastWrongCount = allReviewed.filter((e) => e.isLastWrong).length;
  const needsRevisionCount = allReviewed.filter((e) => e.needsRevision).length;
  const priorLapseOnlyCount = allReviewed.filter((e) => !e.isLastWrong && e.lapses > 0).length;

  const filtered = allReviewed.filter((entry) => {
    if (filter === 'needs_revision' && !entry.needsRevision) return false;
    if (filter === 'last_wrong' && !entry.isLastWrong) return false;
    if (lessonId && entry.lessonId !== lessonId) return false;
    if (scId && entry.scId !== scId) return false;
    if (query) {
      const haystack = [
        entry.lastPrompt,
        entry.skill?.label,
        entry.scLabel,
        entry.lessonTitle,
        entry.lastAnswerDisplay,
        entry.lastExpectedDisplay,
        entry.misconception?.title,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const lessons = [...lessonOptionsMap.values()].sort((a, b) => a.lessonNumber - b.lessonNumber);

  return {
    counts: {
      totalReviewed,
      needsRevisionCount,
      lastWrongCount,
      priorLapseOnlyCount,
    },
    lessons,
    entries: filtered,
  };
}

/**
 * Build a practice-only revision queue from missed/lapsed items (or explicit itemIds).
 * Re-materializes each item's exact missed attempt turn when seed coordinates exist.
 */
export function buildMissedRevisionQueue({
  bank,
  cards = {},
  studentUid = 'student',
  itemIds = null,
  lessonId = null,
  scId = null,
  limit = 24,
}) {
  const items = Array.isArray(bank?.items) ? bank.items : [];
  const skillsById = new Map((bank?.microSkills || []).map((s) => [s.skillId, s]));
  const itemsById = new Map(items.map((it) => [it.itemId, it]));

  let selected = [];
  if (Array.isArray(itemIds) && itemIds.length > 0) {
    const allItemsById = new Map(
      (Array.isArray(bank?.allItems) ? bank.allItems : []).map((it) => [it.itemId, it])
    );
    let unifiedById = null;
    const resolveExplicitItem = (id) => {
      if (itemsById.has(id)) return itemsById.get(id);
      if (allItemsById.has(id)) return allItemsById.get(id);
      if (!unifiedById) {
        const unified = resolveUnifiedQuestionBank({
          unitId: bank?.unitId || 'elements-and-compounds',
          includeUnapproved: false,
        });
        unifiedById = new Map(
          (unified?.items || [])
            .filter((it) => it && it.kind !== 'written_synthesis' && it.reviewStatus !== 'archived')
            .map((it) => [it.itemId, it])
        );
      }
      return unifiedById.get(id) || null;
    };
    const seen = new Set();
    for (const id of itemIds) {
      if (seen.has(id)) continue;
      const item = resolveExplicitItem(id);
      if (!item) continue;
      seen.add(id);
      const card = cards[id] || null;
      selected.push({ item, card });
    }
  } else {
    for (const item of items) {
      const card = cards[item.itemId] || null;
      if (!card) continue;
      if (card.lastCorrect !== false && Number(card.lapses || 0) <= 0) continue;
      if (lessonId || scId) {
        const sk = skillsById.get(item.skillId);
        const itemLesson = item.lessonId || sk?.lessonId || null;
        const itemSc = item.scId || sk?.scId || null;
        if (lessonId && itemLesson !== lessonId) continue;
        if (scId && itemSc !== scId) continue;
      }
      selected.push({ item, card });
    }
    selected.sort((a, b) => {
      const aWrong = a.card?.lastCorrect === false ? 0 : 1;
      const bWrong = b.card?.lastCorrect === false ? 0 : 1;
      if (aWrong !== bWrong) return aWrong - bWrong;
      const lapseDiff = Number(b.card?.lapses || 0) - Number(a.card?.lapses || 0);
      if (lapseDiff !== 0) return lapseDiff;
      return Number(b.card?.lastReviewedAtMs || 0) - Number(a.card?.lastReviewedAtMs || 0);
    });
  }

  const totalMissed = selected.length;
  const queue = selected.slice(0, Math.max(1, limit)).map(({ item, card }) => ({
    item,
    card,
    queueReason: card?.lastCorrect === false ? 'last_wrong' : 'prior_lapse',
    turn: reconstructReviewedTurn({ item, card, studentUid }),
  }));

  return { totalMissed, queue };
}

// Activity heatmap computation lives in ./practice-heatmap.js and is re-exported above.

function resolveUnitSlideTarget(bank, lessonId, slideId) {
  const slideIndex = bank?.slideIndex || {};
  const unitDir = bank?.unitId || 'elements-and-compounds';
  const lessonMeta = lessonId ? slideIndex[lessonId] || null : null;
  const rawHref = String(lessonMeta?.href || '').trim();
  let lessonHref = '';
  if (rawHref) {
    const cleanRel = rawHref.replace(/^\.\//, '');
    lessonHref = `./${unitDir}/${cleanRel}`;
  }
  const slides = Array.isArray(lessonMeta?.slides) ? lessonMeta.slides : [];
  const matchedSlide =
    (slideId ? slides.find((s) => s.slideId === slideId) : null) || slides[0] || null;
  const resolvedSlideId = matchedSlide?.slideId || slideId || '';
  const reteachHref =
    lessonHref && resolvedSlideId
      ? `${lessonHref}#slide=${encodeURIComponent(resolvedSlideId)}`
      : lessonHref || '';
  return {
    lessonHref,
    slideId: resolvedSlideId,
    slideTitle: matchedSlide?.title || '',
    reteachHref,
    lessonTitle: lessonMeta?.title || '',
    lessonNumber: lessonMeta?.lessonNumber ?? null,
    successCriteria: Array.isArray(lessonMeta?.successCriteria) ? lessonMeta.successCriteria : [],
  };
}

/**
 * Aggregate Spaced Practice & Science Arcade item telemetry across enrolled students
 * so teachers can inspect By Question accuracy, lapses, due queues, and misconceptions.
 */
export function summarizeClassPracticeQuestions({
  bank,
  studentEntries = [],
  nowMs = Date.now(),
} = {}) {
  const items = Array.isArray(bank?.items) ? bank.items : [];
  const skillsById = new Map((bank?.microSkills || []).map((s) => [s.skillId, s]));
  const misconceptionsReg = bank?.misconceptions || {};
  const slideIndex = bank?.slideIndex || {};

  const rows = items.map((item, idx) => {
    const sk = skillsById.get(item.skillId) || null;
    const lessonId = item.lessonId || sk?.lessonId || '';
    const scId = item.scId || sk?.scId || '';
    const lessonMeta = lessonId ? slideIndex[lessonId] || null : null;
    const lessonNumber = Number(lessonMeta?.lessonNumber || 0) || null;
    const scMeta = (lessonMeta?.successCriteria || []).find((c) => c.id === scId) || null;
    const firstSlideId = Array.isArray(item.grounding?.sourceSlideIds)
      ? item.grounding.sourceSlideIds[0] || ''
      : '';
    const slideTarget = resolveUnitSlideTarget(bank, lessonId, firstSlideId);

    let studentsSeen = 0;
    let totalAttempts = 0;
    let totalCorrect = 0;
    let plainAttempts = 0;
    let plainCorrect = 0;
    let gameAttempts = 0;
    let gameCorrect = 0;
    let totalLapses = 0;
    let currentlyDueCount = 0;
    let masteredStudents = 0;
    let lastReviewedAtMs = 0;
    const miscCounts = new Map();
    const strugglingStudents = [];

    for (const entry of studentEntries) {
      const card = entry?.progressDoc?.cards?.[item.itemId] || null;
      if (!card) continue;
      const att = Number(card.totalAttempts || 0);
      const cor = Number(card.totalCorrect || 0);
      const lapses = Number(card.lapses || 0);
      const isDue = Number(card.dueAtMs || 0) <= nowMs;
      const isMastered = Number(card.reps || 0) >= 2 && Number(card.intervalDays || 0) >= 3 && !isDue;
      studentsSeen += 1;
      totalAttempts += att;
      totalCorrect += cor;
      plainAttempts += Number(card.plainAttempts || 0);
      plainCorrect += Number(card.plainCorrect || 0);
      gameAttempts += Number(card.gameAttempts || 0);
      gameCorrect += Number(card.gameCorrect || 0);
      totalLapses += lapses;
      if (isDue) currentlyDueCount += 1;
      if (isMastered) masteredStudents += 1;
      lastReviewedAtMs = Math.max(lastReviewedAtMs, Number(card.lastReviewedAtMs || 0));

      if (card.lastMisconceptionId) {
        miscCounts.set(card.lastMisconceptionId, (miscCounts.get(card.lastMisconceptionId) || 0) + 1);
      }
      if (card.lastCorrect === false || lapses > 0) {
        strugglingStudents.push({
          studentUid: entry.studentUid,
          displayName: entry.displayName || 'Student',
          lapses,
          lastCorrect: card.lastCorrect,
        });
      }
    }

    const accuracyPct = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;
    const plainAccuracyPct = plainAttempts > 0 ? Math.round((plainCorrect / plainAttempts) * 100) : null;
    const gameAccuracyPct = gameAttempts > 0 ? Math.round((gameCorrect / gameAttempts) * 100) : null;
    const topMiscEntry = [...miscCounts.entries()].sort((a, b) => b[1] - a[1])[0] || null;
    const topMisconception = topMiscEntry
      ? {
          id: topMiscEntry[0],
          count: topMiscEntry[1],
          title: misconceptionsReg[topMiscEntry[0]]?.title || topMiscEntry[0],
        }
      : null;

    const needsReteach =
      totalAttempts > 0 && ((accuracyPct !== null && accuracyPct < 65) || totalLapses >= 2);

    return {
      order: idx + 1,
      itemId: item.itemId,
      kind: item.kind || 'static_mcq',
      tier: Number(item.tier || 1),
      isCustom: Boolean(item.isCustom),
      prompt: item.prompt || '(Parametric question template)',
      skillId: item.skillId || '',
      skillLabel: sk?.label || item.skillId || '',
      lessonId,
      lessonNumber,
      lessonRef: sk?.lessonRef || (lessonNumber ? `Lesson ${lessonNumber}` : ''),
      scId,
      scLabel: scMeta?.label || '',
      studentsSeen,
      totalAttempts,
      totalCorrect,
      accuracyPct,
      plainAttempts,
      plainCorrect,
      plainAccuracyPct,
      gameAttempts,
      gameCorrect,
      gameAccuracyPct,
      totalLapses,
      currentlyDueCount,
      masteredStudents,
      lastReviewedAtMs,
      needsReteach,
      topMisconception,
      strugglingStudents: strugglingStudents.slice(0, 6),
      reteachHref: slideTarget.reteachHref,
      slideTitle: slideTarget.slideTitle,
    };
  });

  rows.sort((a, b) => {
    const aHas = a.totalAttempts > 0 ? 0 : 1;
    const bHas = b.totalAttempts > 0 ? 0 : 1;
    if (aHas !== bHas) return aHas - bHas;
    if (aHas === 0) {
      if ((a.accuracyPct ?? 100) !== (b.accuracyPct ?? 100)) {
        return (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100);
      }
      if (b.totalLapses !== a.totalLapses) return b.totalLapses - a.totalLapses;
    }
    if ((a.lessonNumber || 99) !== (b.lessonNumber || 99)) {
      return (a.lessonNumber || 99) - (b.lessonNumber || 99);
    }
    return a.order - b.order;
  });

  return {
    totalQuestions: rows.length,
    attemptedQuestions: rows.filter((r) => r.totalAttempts > 0).length,
    reteachQuestions: rows.filter((r) => r.needsReteach).length,
    customQuestions: rows.filter((r) => r.isCustom).length,
    rows,
  };
}

/**
 * Aggregate class-wide misconceptions from Spaced Practice cards & misconceptionCounts,
 * linked directly to affected students and the exact reteach slide in the unit deck.
 */
export function summarizeClassMisconceptions({
  bank,
  studentEntries = [],
} = {}) {
  const items = Array.isArray(bank?.items) ? bank.items : [];
  const skillsById = new Map((bank?.microSkills || []).map((s) => [s.skillId, s]));
  const misconceptionsReg = bank?.misconceptions || {};
  const slideIndex = bank?.slideIndex || {};

  // Map misconceptionId -> linked bank items (and infer from card snapshots too)
  const itemsByMisc = new Map();
  const addMiscItem = (miscId, item) => {
    if (!miscId || !item) return;
    if (!itemsByMisc.has(miscId)) itemsByMisc.set(miscId, []);
    const list = itemsByMisc.get(miscId);
    if (!list.some((x) => x.itemId === item.itemId)) list.push(item);
  };

  for (const item of items) {
    if (item.misconceptionId) addMiscItem(item.misconceptionId, item);
    if (Array.isArray(item.optionMisconceptions)) {
      for (const mId of item.optionMisconceptions) {
        if (mId) addMiscItem(mId, item);
      }
    }
  }

  const itemsById = new Map(items.map((it) => [it.itemId, it]));
  const agg = new Map();

  for (const entry of studentEntries) {
    const doc = entry?.progressDoc || null;
    if (!doc) continue;
    const studentUid = entry.studentUid;
    const displayName = entry.displayName || 'Student';

    const perStudentCounts = new Map();
    const rawCounts = doc.misconceptionCounts && typeof doc.misconceptionCounts === 'object'
      ? doc.misconceptionCounts
      : {};
    for (const [mId, rawCount] of Object.entries(rawCounts)) {
      const c = Number(rawCount || 0);
      if (c > 0) perStudentCounts.set(mId, c);
    }

    const cards = doc.cards && typeof doc.cards === 'object' ? doc.cards : {};
    for (const card of Object.values(cards)) {
      if (!card?.lastMisconceptionId) continue;
      const mId = card.lastMisconceptionId;
      const matchedItem = itemsById.get(card.itemId);
      if (matchedItem) addMiscItem(mId, matchedItem);
      if (!perStudentCounts.has(mId)) {
        perStudentCounts.set(mId, Math.max(1, Number(card.lapses || 1)));
      }
    }

    for (const [mId, count] of perStudentCounts.entries()) {
      if (!agg.has(mId)) {
        agg.set(mId, {
          misconceptionId: mId,
          totalSlips: 0,
          affectedStudents: [],
        });
      }
      const bucket = agg.get(mId);
      bucket.totalSlips += count;
      bucket.affectedStudents.push({ studentUid, displayName, count });
    }
  }

  const rows = [...agg.values()].map((bucket) => {
    const meta = misconceptionsReg[bucket.misconceptionId] || {};
    const linked = itemsByMisc.get(bucket.misconceptionId) || [];
    const primaryItem = linked[0] || null;
    const sk = primaryItem ? skillsById.get(primaryItem.skillId) || null : null;
    const lessonId = primaryItem?.lessonId || sk?.lessonId || '';
    const scId = primaryItem?.scId || sk?.scId || '';
    const lessonMeta = lessonId ? slideIndex[lessonId] || null : null;
    const lessonNumber = Number(lessonMeta?.lessonNumber || 0) || null;
    const scMeta = (lessonMeta?.successCriteria || []).find((c) => c.id === scId) || null;
    const firstSlideId = Array.isArray(primaryItem?.grounding?.sourceSlideIds)
      ? primaryItem.grounding.sourceSlideIds[0] || ''
      : '';
    const slideTarget = resolveUnitSlideTarget(bank, lessonId, firstSlideId);

    bucket.affectedStudents.sort((a, b) => b.count - a.count || a.displayName.localeCompare(b.displayName));

    return {
      misconceptionId: bucket.misconceptionId,
      title: meta.title || bucket.misconceptionId,
      explanation: meta.explanation || '',
      tip: meta.tip || '',
      totalSlips: bucket.totalSlips,
      affectedCount: bucket.affectedStudents.length,
      affectedStudents: bucket.affectedStudents,
      lessonId,
      lessonNumber,
      lessonTitle: lessonMeta?.title || '',
      scId,
      scLabel: scMeta?.label || '',
      skillLabel: sk?.label || '',
      linkedItemIds: linked.map((it) => it.itemId),
      reteachHref: slideTarget.reteachHref,
      slideId: slideTarget.slideId,
      slideTitle: slideTarget.slideTitle,
    };
  });

  rows.sort((a, b) => b.affectedCount - a.affectedCount || b.totalSlips - a.totalSlips || a.title.localeCompare(b.title));

  return {
    totalMisconceptions: rows.length,
    totalSlips: rows.reduce((s, r) => s + r.totalSlips, 0),
    rows,
  };
}

/**
 * Award +10 Lab Credits and bump dailyActivity once per distinct interactive lesson activity.
 */
export function applyLessonActivityCredit({
  classId,
  studentUid,
  displayName,
  existingProgress,
  lessonId,
  activityId,
  nowMs = Date.now(),
} = {}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const cleanLesson = String(lessonId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 16);
  const cleanActivity = String(activityId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 26);
  if (!cleanLesson || !cleanActivity) {
    return {
      awarded: false,
      reason: 'invalid_activity',
      creditsEarned: 0,
      unlockId: '',
      dailyGoalJustCompleted: false,
      shieldEarned: false,
      progress: base,
    };
  }
  const unlockId = `act:${cleanLesson}:${cleanActivity}`;
  if (!/^[a-zA-Z0-9:_-]{1,48}$/.test(unlockId)) {
    return {
      awarded: false,
      reason: 'invalid_activity',
      creditsEarned: 0,
      unlockId: '',
      dailyGoalJustCompleted: false,
      shieldEarned: false,
      progress: base,
    };
  }
  const prog = base.progression;
  if (prog.unlockedIds.includes(unlockId)) {
    return {
      awarded: false,
      reason: 'already_awarded',
      creditsEarned: 0,
      unlockId,
      dailyGoalJustCompleted: false,
      shieldEarned: false,
      progress: base,
    };
  }
  if (prog.unlockedIds.length >= MAX_UNLOCKED_IDS) {
    return {
      awarded: false,
      reason: 'unlock_cap',
      creditsEarned: 0,
      unlockId,
      dailyGoalJustCompleted: false,
      shieldEarned: false,
      progress: base,
    };
  }

  const dayKey = toDayKey(nowMs);
  applyAutoStreakShield(base, dayKey);
  prog.unlockedIds = [...prog.unlockedIds, unlockId];
  bumpDailyActivity(base.dailyActivity, dayKey, 1);
  const baseCredits = addLabCredits(prog, CREDIT_LESSON_ACTIVITY);
  const dailyRes = maybeAwardDailyGoal(base, dayKey);

  return {
    awarded: true,
    reason: 'ok',
    creditsEarned: baseCredits + dailyRes.bonusCredits,
    unlockId,
    dailyGoalJustCompleted: Boolean(dailyRes.dailyGoalJustCompleted),
    shieldEarned: Boolean(dailyRes.shieldEarned),
    progress: {
      classId,
      studentUid,
      displayName: base.displayName,
      cards: base.cards,
      misconceptionCounts: base.misconceptionCounts,
      dailyActivity: base.dailyActivity,
      progression: base.progression,
      scienceStats: base.scienceStats,
      gameStats: base.gameStats,
      recentRuns: base.recentRuns,
    },
  };
}

/**
 * Derive current Melbourne Mon-Sun weekly review & daily-goal totals from a student's progress doc.
 */
export function computeWeeklyStudentContrib({ progressDoc = null, nowMs = Date.now() } = {}) {
  const todayKey = toDayKey(nowMs);
  const weekKey = getMelbourneIsoWeekKey(todayKey);
  const weekStartKey = getMelbourneWeekStartDayKey(todayKey);
  const daily = progressDoc?.dailyActivity && typeof progressDoc.dailyActivity === 'object' ? progressDoc.dailyActivity : {};
  let reviewCount = 0;
  let dailyGoalsHit = 0;
  for (let i = 0; i < 7; i += 1) {
    const dk = addDaysToDayKey(weekStartKey, i);
    const c = Math.max(0, Math.round(Number(daily[dk] || 0)));
    reviewCount += c;
    if (c >= DEFAULT_DAILY_GOAL) {
      dailyGoalsHit += 1;
    }
  }
  return {
    weekKey,
    reviewCount: Math.max(0, Math.min(2000, reviewCount)),
    dailyGoalsHit: Math.max(0, Math.min(7, dailyGoalsHit)),
  };
}

/**
 * Summarize anonymous weekly class contributions toward the Class Reactor target.
 */
export function summarizeClassReactor({
  classGoal = null,
  contribDocs = [],
  weekKey = getMelbourneIsoWeekKey(Date.now()),
  currentStudentUid = null,
} = {}) {
  const goal = sanitizeClassGoal(classGoal);
  const cleanWeekKey = /^\d{4}-W\d{2}$/.test(String(weekKey || ''))
    ? String(weekKey)
    : getMelbourneIsoWeekKey(Date.now());
  const docs = Array.isArray(contribDocs) ? contribDocs : [];

  let totalReviews = 0;
  let contributorCount = 0;
  let myContribution = 0;
  let myDailyGoalsHit = 0;

  for (const doc of docs) {
    if (!doc || doc.weekKey !== cleanWeekKey) continue;
    const count = Math.max(0, Math.min(2000, Math.round(Number(doc.reviewCount || 0))));
    const hits = Math.max(0, Math.min(7, Math.round(Number(doc.dailyGoalsHit || 0))));
    totalReviews += count;
    if (count > 0) {
      contributorCount += 1;
    }
    const docUid = doc.studentUid || doc.id || '';
    if (currentStudentUid && docUid === currentStudentUid) {
      myContribution = count;
      myDailyGoalsHit = hits;
    }
  }

  const pct = goal.targetReviews > 0 ? Math.min(100, Math.round((totalReviews / goal.targetReviews) * 100)) : 0;
  return {
    enabled: goal.enabled,
    weekKey: cleanWeekKey,
    targetReviews: goal.targetReviews,
    rewardLabel: goal.rewardLabel,
    totalReviews,
    pct,
    goalMet: goal.enabled && totalReviews >= goal.targetReviews,
    contributorCount,
    myContribution,
    myDailyGoalsHit,
  };
}

/**
 * Compute Teacher-facing Consistency Club: students meeting the 4+ active days/week habit target
 * without displaying grades, percentages, or accuracy rankings.
 */
export function computeConsistencyClub({ studentEntries = [], nowMs = Date.now() } = {}) {
  const list = Array.isArray(studentEntries) ? studentEntries : [];
  const club = [];
  for (const entry of list) {
    if (!entry) continue;
    const heatmap = computePracticeActivityHeatmap({
      progressDoc: entry.progressDoc || null,
      nowMs,
    });
    if (heatmap.activeDaysThisWeek >= WEEKLY_ACTIVE_TARGET) {
      club.push({
        studentUid: entry.studentUid || entry.id || '',
        displayName: entry.displayName || 'Student',
        activeDaysThisWeek: heatmap.activeDaysThisWeek,
        todayCount: heatmap.todayCount,
        streakDays: heatmap.streakDays,
        dailyGoalMet: heatmap.dailyGoalMet,
      });
    }
  }
  club.sort(
    (a, b) =>
      b.activeDaysThisWeek - a.activeDaysThisWeek ||
      b.todayCount - a.todayCount ||
      String(a.displayName).localeCompare(String(b.displayName))
  );
  return club;
}




