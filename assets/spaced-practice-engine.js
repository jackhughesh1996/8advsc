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

/**
 * SM-2 / Leitner-hybrid spaced-repetition transition for a single item card.
 * Updates shared review history identically whether reviewed in plain practice or game mode,
 * while recording separate mode counters so teachers can distinguish plain vs. game science accuracy.
 */
export function scheduleCardReview(prevCard, { itemId, skillId, isCorrect, nowMs = Date.now(), mode = 'plain' }) {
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

  return {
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
 * Materialize a practice item into a concrete rendered question using the unified engine.
 * Supports static_mcq, short_auto, parametric_mcq, and parametric_structured formats.
 */
export function materializePracticePrompt({ item, studentUid, reviewNumber = 1, dayKey = '' }) {
  return materializeUnifiedItemTurn({
    item,
    studentUid: studentUid || 'student',
    reviewNumber,
    dayKey: dayKey || 'session',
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
      const scSkills = skills
        .filter((sk) => sk.lessonId === lesson.lessonId && sk.scId === sc.id && enabledSet.has(sk.skillId))
        .sort((a, b) => Number(a.stageOrder || 99) - Number(b.stageOrder || 99) || String(a.label).localeCompare(String(b.label)));

      const subSkills = scSkills.map((sk) => {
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
          stageOrder: Number(sk.stageOrder || 1),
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

      const nextRecommended =
        [...subSkills]
          .filter((s) => s.totalItems > 0 && s.stage !== 'mastered')
          .sort((a, b) => STAGE_META[a.stage].order - STAGE_META[b.stage].order || a.stageOrder - b.stageOrder)[0] || null;

      return {
        lessonId: lesson.lessonId,
        scId: sc.id,
        label: sc.label,
        text: sc.text,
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
}) {
  const base = clonePracticeProgressBase({ classId, studentUid, displayName, existingProgress });
  const cleanMode = mode === 'game' ? 'game' : 'plain';
  const prevCard = base.cards[item.itemId] || null;
  const nextCard = scheduleCardReview(prevCard, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect,
    nowMs,
    mode: cleanMode,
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

  const dayKey = toDayKey(nowMs);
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
  scienceAnswered = 0,
  scienceCorrect = 0,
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
    gameScore: cleanMode === 'game' ? cleanScore : 0,
    bestStreak: cleanMode === 'game' ? cleanStreak : 0,
    avgResponseMs: cleanAvgMs,
  };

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

