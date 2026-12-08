/**
 * Phase 5: Shared Spaced Practice Question Bank, SM-2 / Leitner-Hybrid Scheduler,
 * and Separated Science vs. Game Performance Analytics.
 *
 * Reuses Phase 4's micro-skills, misconceptions, parametric generators, and
 * turn evaluator from ./adaptive-engine.js without duplicating domain logic.
 */

import {
  createLessons1To4AdaptiveSampleDraft,
  materializeAdaptiveTurn,
  evaluateTurnResponse,
} from './adaptive-engine.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const LAPSE_RETRY_MS = 10 * 60 * 1000;
export const MAX_INTERVAL_DAYS = 90;
export const MIN_EASE = 1.3;
export const MAX_EASE = 2.8;
export const DEFAULT_EASE = 2.3;

/**
 * Shared course-level practice question bank for Elements & Compounds.
 * Combines the Phase 4 Lessons 1–4 micro-skills, misconceptions, and auto-marked items
 * with additional Lessons 5–8 retrieval items so the whole published unit is covered.
 */
export function createSharedPracticeBank() {
  const phase4Base = createLessons1To4AdaptiveSampleDraft();
  const autoItems = (phase4Base.items || []).filter((item) => item.kind !== 'written_synthesis');

  const extraSkills = [
    { skillId: 'l5-fission-fusion', lessonRef: 'Lesson 5', label: 'Nuclear fission vs. fusion', minChecks: 1 },
    { skillId: 'l6-half-life', lessonRef: 'Lesson 6', label: 'Half-life & exponential decay', minChecks: 1 },
    { skillId: 'l7-periodic-trends', lessonRef: 'Lesson 7', label: 'Periodic trends & valence electrons', minChecks: 1 },
    { skillId: 'l8-bonding', lessonRef: 'Lesson 8', label: 'Metallic, ionic & covalent bonding', minChecks: 1 },
  ];

  const extraMisconceptions = {
    'fission-fusion-reversed': {
      title: 'Swapping nuclear fission and nuclear fusion',
      explanation: 'Fission splits a heavy nucleus (like U-235) into lighter nuclei; fusion combines light nuclei (like hydrogen isotopes) into a heavier nucleus.',
      tip: 'Remember: Fission = splitting apart; Fusion = fusing together.',
    },
    'linear-half-life-subtraction': {
      title: 'Treating half-life as linear subtraction instead of repeated halving',
      explanation: 'Each half-life halves whatever undecayed sample remains (100% → 50% → 25% → 12.5%), rather than subtracting the same amount every time.',
      tip: 'After 2 half-lives, 25% remains (not 0%).',
    },
    'group-vs-period-swapped': {
      title: 'Confusing Periodic Table groups (columns) with periods (rows)',
      explanation: 'Elements in the same vertical group share valence electron counts and chemical reactivity; horizontal periods indicate the number of occupied electron shells.',
      tip: 'Group = vertical column (valence e⁻); Period = horizontal row (shells).',
    },
    'ionic-vs-covalent-swap': {
      title: 'Confusing electron transfer (ionic) with electron sharing (covalent)',
      explanation: 'Ionic bonds form when metals transfer electrons to non-metals creating oppositely charged ions; covalent bonds form when non-metals share electron pairs.',
      tip: 'Metal + non-metal → ionic transfer; non-metal + non-metal → covalent sharing.',
    },
  };

  const extraItems = [
    {
      itemId: 'sp_l5_fission_vs_fusion',
      skillId: 'l5-fission-fusion',
      tier: 1,
      kind: 'static_mcq',
      prompt: 'Which nuclear process powers the Sun’s core by combining light hydrogen nuclei into helium?',
      options: [
        'Nuclear fusion',
        'Nuclear fission',
        'Alpha decay',
        'Chemical combustion',
      ],
      correctOptionIndex: 0,
      optionMisconceptions: [null, 'fission-fusion-reversed', 'alpha-confused-with-beta', null],
    },
    {
      itemId: 'sp_l6_halflife_two',
      skillId: 'l6-half-life',
      tier: 2,
      kind: 'static_mcq',
      prompt: 'A 80 g radioactive sample has a half-life of 6 hours. How much of the original radioactive isotope remains after 12 hours?',
      options: [
        '20 g (two half-lives: 80 → 40 → 20 g)',
        '0 g (all of it decays after two half-lives)',
        '40 g (only one half-life has passed)',
        '60 g (20 g decays every 12 hours)',
      ],
      correctOptionIndex: 0,
      optionMisconceptions: [null, 'linear-half-life-subtraction', null, 'linear-half-life-subtraction'],
    },
    {
      itemId: 'sp_l7_group_valence',
      skillId: 'l7-periodic-trends',
      tier: 2,
      kind: 'static_mcq',
      prompt: 'Why do lithium (Li), sodium (Na), and potassium (K) react similarly with water?',
      options: [
        'They are in the same vertical group and each has 1 valence electron',
        'They are in the same horizontal period and have the same number of shells',
        'They all have the exact same atomic mass',
        'They are all noble gases with full outer shells',
      ],
      correctOptionIndex: 0,
      optionMisconceptions: [null, 'group-vs-period-swapped', null, null],
    },
    {
      itemId: 'sp_l8_ionic_vs_covalent',
      skillId: 'l8-bonding',
      tier: 2,
      kind: 'static_mcq',
      prompt: 'Sodium (a metal) reacts with chlorine (a non-metal) to form NaCl. What type of bonding holds NaCl together?',
      options: [
        'Ionic bonding via electron transfer and attraction between Na⁺ and Cl⁻ ions',
        'Covalent bonding via equal sharing of electrons between two non-metals',
        'Metallic bonding via a sea of delocalised electrons around metal cations only',
        'Nuclear bonding inside a single combined nucleus',
      ],
      correctOptionIndex: 0,
      optionMisconceptions: [null, 'ionic-vs-covalent-swap', 'ionic-vs-covalent-swap', null],
    },
  ];

  return {
    bankId: 'elements-and-compounds-shared-v1',
    unitId: 'elements-and-compounds',
    title: 'Elements & Compounds — Shared Spaced Practice Bank',
    microSkills: [...phase4Base.microSkills, ...extraSkills],
    misconceptions: { ...phase4Base.misconceptions, ...extraMisconceptions },
    items: [...autoItems, ...extraItems],
  };
}

/**
 * Merge the shared course bank with optional class-level config (enabled skills + custom MCQs).
 */
export function resolveClassPracticeBank(classConfig = null) {
  const shared = createSharedPracticeBank();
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
export function buildDueQueue({ bank, cards = {}, nowMs = Date.now(), limit = 10, includeAhead = false }) {
  const items = Array.isArray(bank?.items) ? bank.items : [];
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
 * Materialize a practice item into a concrete rendered question using the Phase 4 generator.
 * Uses the review count + day key in the seed so recurring reviews across days receive fresh
 * parametric variants (e.g. different elements/isotopes) while remaining deterministic per attempt.
 */
export function materializePracticePrompt({ item, studentUid, reviewNumber = 1, dayKey = '' }) {
  const turn = materializeAdaptiveTurn({
    item,
    turnIndex: reviewNumber,
    studentUid: studentUid || 'student',
    testId: `practice_${dayKey || 'session'}`,
  });
  return turn;
}

/**
 * Evaluate a student's response using the shared Phase 4 evaluator and enrich with
 * worked answer + misconception feedback from the bank.
 */
export function evaluatePracticeResponse({ turn, response, bank }) {
  const result = evaluateTurnResponse(turn, response);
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
    misconception,
  };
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
