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
} from './question-bank-engine.js';
import {
  deriveScRubric,
  computeScLevelAttainment,
  getDefaultLevelLabel,
} from './lesson-criteria.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const LAPSE_RETRY_MS = 10 * 60 * 1000;
export const MAX_INTERVAL_DAYS = 90;
export const MIN_EASE = 1.3;
export const MAX_EASE = 2.8;
export const DEFAULT_EASE = 2.3;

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
} = {}) {
  const unified = resolveUnifiedQuestionBank({
    unitId,
    approvedOverlays,
    reviewOverlays,
    includeUnapproved: Boolean(includeUnapproved),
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
  { approvedOverlays = null, reviewOverlays = null, includeUnapproved = false } = {}
) {
  const shared = createSharedPracticeBank({
    approvedOverlays,
    reviewOverlays,
    includeUnapproved: Boolean(includeUnapproved),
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
    enabledSkillIds,
    allItems,
    items: allItems.filter((item) => enabledSet.has(item.skillId)),
  };
}

/**
 * Day key in YYYY-MM-DD (local / UTC-safe) for active-day tracking.
 */
export function toDayKey(nowMs) {
  const d = new Date(Number(nowMs || Date.now()));
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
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

  function next({ allowFreePlay = true, excludeItemIds = null } = {}) {
    if (eligibleItems.length === 0) return null;
    const excludeSet =
      excludeItemIds instanceof Set
        ? excludeItemIds
        : Array.isArray(excludeItemIds) && excludeItemIds.length > 0
          ? new Set(excludeItemIds)
          : null;

    const { nowMs, cards, lapses, dues, unseen } = classifyLivePool(excludeSet);
    const dayKey = toDayKey(nowMs);
    const chosen = lapses[0] || dues[0] || unseen[0] || null;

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
    let nextItem = freePlayBag.shift();
    if (excludeSet && nextItem && excludeSet.has(nextItem.itemId)) {
      freePlayBag = shuffleBag(candidatePool);
      nextItem = freePlayBag.shift();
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
    },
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
    },
    recentRuns: [],
  };
}

function clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress }) {
  const empty = createEmptyPracticeProgress({ classId, studentUid, displayName });
  if (!existingProgress || typeof existingProgress !== 'object') return empty;
  return {
    ...empty,
    ...existingProgress,
    classId,
    studentUid,
    displayName: String(displayName || existingProgress.displayName || 'Student').trim().slice(0, 120) || 'Student',
    cards: { ...(existingProgress.cards || {}) },
    misconceptionCounts: { ...(existingProgress.misconceptionCounts || {}) },
    scienceStats: { ...empty.scienceStats, ...(existingProgress.scienceStats || {}) },
    gameStats: { ...empty.gameStats, ...(existingProgress.gameStats || {}) },
    recentRuns: Array.isArray(existingProgress.recentRuns) ? [...existingProgress.recentRuns] : [],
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
}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const cleanMode = mode === 'game' ? 'game' : 'plain';
  const prevCard = base.cards[item.itemId] || null;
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

  if (!isCorrect && misconceptionId && /^[a-zA-Z0-9_-]{1,64}$/.test(misconceptionId)) {
    const cur = Number(base.misconceptionCounts[misconceptionId] || 0);
    if (Object.keys(base.misconceptionCounts).length < 60 || misconceptionId in base.misconceptionCounts) {
      base.misconceptionCounts[misconceptionId] = Math.min(1000, cur + 1);
    }
  }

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

  return {
    progress: {
      classId,
      studentUid,
      displayName: base.displayName,
      cards: base.cards,
      misconceptionCounts: base.misconceptionCounts,
      scienceStats: sci,
      gameStats: base.gameStats,
      recentRuns: base.recentRuns.slice(0, 15),
    },
    nextCard,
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
  const cleanScore = Math.max(0, Math.min(100000, Math.round(Number(gameScore || 0))));
  const cleanBonus = Math.max(0, Math.min(100000, Math.round(Number(bonusPoints || 0))));
  const cleanStreak = Math.max(0, Math.min(200, Math.round(Number(bestStreak || 0))));
  const cleanAvgMs = Math.max(0, Math.min(600000, Math.round(Number(avgResponseMs || 0))));
  const cleanFreeAnswered = Math.max(0, Math.min(500, Math.round(Number(freePlayAnswered || 0))));
  const cleanFreeCorrect = Math.max(0, Math.min(500, Math.round(Number(freePlayCorrect || 0))));
  const rawGameId = String(gameId || '').trim();
  const cleanGameId = /^[a-zA-Z0-9_-]{1,48}$/.test(rawGameId) ? rawGameId : '';
  const cleanGameTitle = String(gameTitle || '').trim().slice(0, 80);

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
  }

  const runEntry = {
    runId: `run_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    mode: cleanMode,
    finishedAtMs: nowMs,
    scienceAnswered: Math.max(0, Math.min(200, Math.round(Number(scienceAnswered || 0)))),
    scienceCorrect: Math.max(0, Math.min(200, Math.round(Number(scienceCorrect || 0)))),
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
    scienceStats: base.scienceStats,
    gameStats: base.gameStats,
    recentRuns: base.recentRuns,
  };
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
    const seen = new Set();
    for (const id of itemIds) {
      if (seen.has(id)) continue;
      const item = itemsById.get(id);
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

/**
 * Compute a real N-day activity consistency heatmap and consecutive active-day streak
 * strictly from persisted practiceProgress card timestamps and session run logs.
 */
export function computePracticeActivityHeatmap({ progressDoc = null, nowMs = Date.now(), days = 21 } = {}) {
  const safeDays = Math.max(7, Math.min(42, Number.parseInt(String(days || 21), 10) || 21));
  const countsByDay = new Map();
  const cards = progressDoc?.cards && typeof progressDoc.cards === 'object' ? progressDoc.cards : {};
  const recentRuns = Array.isArray(progressDoc?.recentRuns) ? progressDoc.recentRuns : [];

  const cardHitsByDay = new Map();
  for (const card of Object.values(cards)) {
    if (!card || typeof card !== 'object') continue;
    const key =
      (typeof card.lastDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(card.lastDayKey) && card.lastDayKey) ||
      (card.lastReviewedAtMs ? toDayKey(card.lastReviewedAtMs) : '');
    if (!key) continue;
    cardHitsByDay.set(key, (cardHitsByDay.get(key) || 0) + 1);
  }

  const runHitsByDay = new Map();
  for (const run of recentRuns) {
    if (!run || !run.finishedAtMs) continue;
    const key = toDayKey(run.finishedAtMs);
    const weight = Math.max(1, (Number(run.scienceAnswered || 0) + Number(run.freePlayAnswered || 0)) || 1);
    runHitsByDay.set(key, (runHitsByDay.get(key) || 0) + weight);
  }

  const allKeys = new Set([...cardHitsByDay.keys(), ...runHitsByDay.keys()]);
  const lastActiveDayKey = progressDoc?.scienceStats?.lastActiveDayKey;
  if (typeof lastActiveDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastActiveDayKey)) {
    allKeys.add(lastActiveDayKey);
  }

  for (const key of allKeys) {
    const count = Math.max(cardHitsByDay.get(key) || 0, runHitsByDay.get(key) || 0, 1);
    countsByDay.set(key, count);
  }

  const todayKey = toDayKey(nowMs);
  const cells = [];
  const fmtDayLabel = (ms) => {
    try {
      return new Intl.DateTimeFormat('en-AU', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(new Date(ms));
    } catch {
      return toDayKey(ms);
    }
  };
  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const cellMs = Number(nowMs) - offset * DAY_MS;
    const dayKey = toDayKey(cellMs);
    const count = countsByDay.get(dayKey) || 0;
    const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4;
    cells.push({
      dayKey,
      dayLabel: fmtDayLabel(cellMs),
      count,
      level,
      isToday: dayKey === todayKey,
    });
  }

  // Consecutive active days ending today (or yesterday if today hasn't started yet)
  let streakDays = 0;
  const startOffset = (countsByDay.get(todayKey) || 0) > 0 ? 0 : 1;
  for (let offset = startOffset; offset < 90; offset += 1) {
    const key = toDayKey(Number(nowMs) - offset * DAY_MS);
    if ((countsByDay.get(key) || 0) > 0) {
      streakDays += 1;
    } else {
      break;
    }
  }

  const activeDaysInWindow = cells.filter((c) => c.count > 0).length;
  const firstDayLabel = cells[0]?.dayLabel || '';
  const lastDayLabel = cells[cells.length - 1]?.dayLabel || '';

  return {
    days: safeDays,
    todayKey,
    firstDayLabel,
    lastDayLabel,
    streakDays,
    activeDaysInWindow,
    todayActive: (countsByDay.get(todayKey) || 0) > 0,
    cells,
  };
}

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



