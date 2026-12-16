import { test, expect } from '@playwright/test';
import {
  DAY_MS,
  DEFAULT_DAILY_GOAL,
  WEEKLY_ACTIVE_TARGET,
  CREDIT_SCHEDULED_CORRECT,
  CREDIT_SCHEDULED_EFFORT,
  CREDIT_REPAIR_BONUS_CORRECT,
  CREDIT_DAILY_GOAL_BONUS,
  CREDIT_SUBSKILL_MASTERED,
  CREDIT_LESSON_ACTIVITY,
  FREE_PLAY_DAILY_CREDIT_CAP,
  MAX_STREAK_SHIELDS,
  DEFAULT_CLASS_GOAL,
  toDayKey,
  getMelbourneIsoWeekKey,
  sanitizeClassGoal,
  createSharedPracticeBank,
  createEmptyPracticeProgress,
  createDefaultProgression,
  scheduleCardReview,
  applyPracticeReviewUpdate,
  applyPracticeSessionSummaryUpdate,
  applyRevisionRepairCredits,
  applyLessonActivityCredit,
  applyProgressionUnlock,
  applyProgressionEquip,
  syncEarnedMilestoneUnlocks,
  buildDueQueue,
  createPracticeFeeder,
  detectNearSpellingMiss,
  summarizeStudentPractice,
  computeScProgression,
  calculateGamePoints,
  calculateQuestionReward,
  reconstructReviewedTurn,
  buildReviewedQuestionsList,
  buildMissedRevisionQueue,
  computePracticeActivityHeatmap,
  computeWeeklyStudentContrib,
  summarizeClassReactor,
  computeConsistencyClub,
} from '../assets/spaced-practice-engine.js';
import {
  RARE_AVATARS,
  ARCADE_THEMES,
  BONUS_ARCADE_TRACKS,
  MILESTONE_BADGES,
  getStudentRank,
  evaluateGamificationState,
} from '../assets/gamification-catalog.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase, mountVirtualFirebaseContext, shaHex } from './helpers/virtual-firebase.mjs';

test('Phase 5 scheduler progresses intervals across days, resets lapses, and separates science vs game summaries', () => {
  const bank = createSharedPracticeBank();
  expect(bank.microSkills.length).toBeGreaterThanOrEqual(12);
  expect(bank.items.length).toBeGreaterThanOrEqual(16);

  const day1 = Date.UTC(2026, 4, 1, 9, 0, 0);
  const item = bank.items[0];

  // Day 1: First correct review schedules +1 day
  const card1 = scheduleCardReview(null, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect: true,
    nowMs: day1,
    mode: 'plain',
  });
  expect(card1.reps).toBe(1);
  expect(card1.intervalDays).toBe(1);
  expect(card1.dueAtMs).toBe(day1 + DAY_MS);

  // 12 hours later: NOT due yet
  const midDay = buildDueQueue({ bank, cards: { [item.itemId]: card1 }, nowMs: day1 + 12 * 3600_000, limit: 5 });
  expect(midDay.dueCount).toBe(0);

  // Day 2 (+25 hours): Recurs at top of due queue!
  const day2 = day1 + 25 * 3600_000;
  const dueDay2 = buildDueQueue({ bank, cards: { [item.itemId]: card1 }, nowMs: day2, limit: 5 });
  expect(dueDay2.dueCount).toBe(1);
  expect(dueDay2.queue[0].item.itemId).toBe(item.itemId);
  expect(dueDay2.queue[0].queueReason).toBe('due');

  // Day 2 reviewed via Game mode (correct) -> advances to 3 days while preserving plain vs game breakdown
  const card2 = scheduleCardReview(card1, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect: true,
    nowMs: day2,
    mode: 'game',
  });
  expect(card2.reps).toBe(2);
  expect(card2.intervalDays).toBe(3);
  expect(card2.plainCorrect).toBe(1);
  expect(card2.gameCorrect).toBe(1);

  // Lapse resets reps and schedules short retry
  const lapsed = scheduleCardReview(card2, {
    itemId: item.itemId,
    skillId: item.skillId,
    isCorrect: false,
    nowMs: day2 + 3 * DAY_MS,
    mode: 'game',
  });
  expect(lapsed.reps).toBe(0);
  expect(lapsed.lapses).toBe(1);
  expect(lapsed.intervalDays).toBe(0);

  // Game points increase with streak & speed without mutating science accuracy
  const fastStreak = calculateGamePoints({ isCorrect: true, nextStreak: 5, responseMs: 2000 });
  const wrongPts = calculateGamePoints({ isCorrect: false, nextStreak: 0, responseMs: 2000 });
  expect(fastStreak.totalPoints).toBeGreaterThan(200);
  expect(wrongPts.totalPoints).toBe(0);

  // Summary keeps science accuracy strictly distinct from game score
  const summary = summarizeStudentPractice({
    bank,
    progressDoc: {
      cards: { [item.itemId]: card2 },
      misconceptionCounts: { 'electron-loss-negative-sign': 2 },
      scienceStats: {
        totalAnswered: 4,
        totalCorrect: 3,
        plainAnswered: 2,
        plainCorrect: 2,
        gameAnswered: 2,
        gameCorrect: 1,
        activeDaysCount: 2,
        lastActiveDayKey: '2026-05-02',
      },
      gameStats: {
        gamesPlayed: 1,
        bestScore: 840,
        lastScore: 840,
        bestStreak: 3,
        totalBonusPoints: 140,
        avgResponseMs: 3200,
      },
      recentRuns: [],
    },
    nowMs: day2,
  });

  expect(summary.science.accuracyPct).toBe(75);
  expect(summary.science.plainAccuracyPct).toBe(100);
  expect(summary.science.gameScienceAccuracyPct).toBe(50);
  expect(summary.game.bestScore).toBe(840);
  expect(summary.game.bestStreak).toBe(3);

  // SC Sub-Skill Progression groups granular single-SC sub-skills with mastery stages
  const progDay1 = computeScProgression({
    bank,
    slideIndex: bank.slideIndex,
    progressDoc: { cards: { [item.itemId]: card1 } },
    nowMs: day1 + 1000,
  });
  const subDay1 = progDay1
    .flatMap((l) => l.criteria)
    .flatMap((c) => c.subSkills)
    .find((sk) => sk.skillId === item.skillId);
  expect(subDay1).toBeTruthy();
  expect(subDay1.stage).toBe('building');

  const progDay2 = computeScProgression({
    bank,
    slideIndex: bank.slideIndex,
    progressDoc: { cards: { [item.itemId]: card2 } },
    nowMs: day2 + 1000,
  });
  expect(progDay2.length).toBeGreaterThanOrEqual(8);
  const subDay2 = progDay2
    .flatMap((l) => l.criteria)
    .flatMap((c) => c.subSkills)
    .find((sk) => sk.skillId === item.skillId);
  expect(subDay2).toBeTruthy();
  expect(subDay2.stage).toBe('mastered');

  // Variable-depth SC level progression (L2 SC-4 has K=3: L1 +1 -> L2 +2 -> L3 -1)
  const l2Prog0 = progDay1.find((l) => l.lessonId === 'lesson-2')?.criteria.find((c) => c.scId === 'sc-4');
  expect(l2Prog0).toBeTruthy();
  expect(l2Prog0.maxLevel).toBe(3);
  expect(l2Prog0.subSkills.map((s) => s.level)).toEqual([1, 2, 3, 3]);
  expect(l2Prog0.attainedLevel).toBe(0);

  // Master L1 + L3 items on L2 SC-4 while L2 remains unstarted -> sequential attainment stops at Level 1
  const l2Cards = {};
  for (const it of bank.items.filter((i) => i.lessonId === 'lesson-2' && i.scId === 'sc-4' && (i.skillId === 'l2-ion-loss-1e' || i.skillId === 'l2-ion-gain-1e'))) {
    l2Cards[it.itemId] = { ...card2, itemId: it.itemId, skillId: it.skillId };
  }
  const l2ProgBlocked = computeScProgression({
    bank,
    slideIndex: bank.slideIndex,
    progressDoc: { cards: l2Cards },
    nowMs: day2 + 1000,
  })
    .find((l) => l.lessonId === 'lesson-2')
    ?.criteria.find((c) => c.scId === 'sc-4');
  expect(l2ProgBlocked.attainedLevel).toBe(1);
  expect(l2ProgBlocked.maxLevel).toBe(3);

  // Reviewed questions log & missed-question revision queue helpers
  const tableItem = bank.items.find((it) => it.itemId === 'sp_l6_sc1_conservation_clozes') || bank.items[1];
  let progressDoc = null;
  progressDoc = applyPracticeReviewUpdate({
    classId: 'c1',
    studentUid: 'stu-1',
    displayName: 'Maya',
    existingProgress: progressDoc,
    item,
    isCorrect: true,
    mode: 'plain',
    nowMs: day1,
    reviewSnapshot: {
      lastPrompt: item.prompt || 'Prompt 1',
      lastAnswerDisplay: 'Nuclear fusion',
      lastExpectedDisplay: 'Nuclear fusion',
    },
  }).progress;
  // Lapse on item -> now has 1 lapse even if answered right later
  progressDoc = applyPracticeReviewUpdate({
    classId: 'c1',
    studentUid: 'stu-1',
    displayName: 'Maya',
    existingProgress: progressDoc,
    item,
    isCorrect: false,
    mode: 'game',
    nowMs: day1 + 60_000,
    reviewSnapshot: {
      lastPrompt: item.prompt || 'Prompt 1',
      lastAnswerDisplay: 'Nuclear fission',
      lastExpectedDisplay: 'Nuclear fusion',
    },
  }).progress;
  progressDoc = applyPracticeReviewUpdate({
    classId: 'c1',
    studentUid: 'stu-1',
    displayName: 'Maya',
    existingProgress: progressDoc,
    item,
    isCorrect: true,
    mode: 'plain',
    nowMs: day1 + 120_000,
    reviewSnapshot: {
      lastPrompt: item.prompt || 'Prompt 1',
      lastAnswerDisplay: 'Nuclear fusion',
      lastExpectedDisplay: 'Nuclear fusion',
    },
  }).progress;
  // Table item answered partially wrong (lastCorrect = false)
  progressDoc = applyPracticeReviewUpdate({
    classId: 'c1',
    studentUid: 'stu-1',
    displayName: 'Maya',
    existingProgress: progressDoc,
    item: tableItem,
    isCorrect: false,
    mode: 'plain',
    nowMs: day1 + 180_000,
    reviewSnapshot: {
      lastPrompt: tableItem.prompt,
      lastAnswerDisplay: 'Parent: 100 · Daughter: 250',
      lastExpectedDisplay: 'Parent: 100 · Daughter: 300',
      lastAnswerFields: { parent: '100', daughter: '250' },
      lastFieldResults: { parent: true, daughter: false },
    },
  }).progress;

  const needsRev = buildReviewedQuestionsList({ bank, progressDoc, filter: 'needs_revision', nowMs: day1 + 200_000 });
  expect(needsRev.counts.totalReviewed).toBe(2);
  expect(needsRev.counts.needsRevisionCount).toBe(2);
  expect(needsRev.counts.lastWrongCount).toBe(1);
  expect(needsRev.counts.priorLapseOnlyCount).toBe(1);
  expect(needsRev.entries[0].item.itemId).toBe(tableItem.itemId);
  expect(needsRev.entries[0].lastAnswerFields).toEqual({ parent: '100', daughter: '250' });
  expect(needsRev.entries[0].lastFieldResults).toEqual({ parent: true, daughter: false });
  expect(needsRev.entries[1].item.itemId).toBe(item.itemId);

  const lastWrongOnly = buildReviewedQuestionsList({ bank, progressDoc, filter: 'last_wrong', nowMs: day1 + 200_000 });
  expect(lastWrongOnly.entries.map((e) => e.item.itemId)).toEqual([tableItem.itemId]);

  const revQueue = buildMissedRevisionQueue({ bank, cards: progressDoc.cards, studentUid: 'stu-1' });
  expect(revQueue.totalMissed).toBe(2);
  expect(revQueue.queue[0].queueReason).toBe('last_wrong');
  expect(revQueue.queue[1].queueReason).toBe('prior_lapse');
  const rebuilt = reconstructReviewedTurn({ item: tableItem, card: progressDoc.cards[tableItem.itemId], studentUid: 'stu-1' });
  expect(rebuilt.renderedPrompt).toBeTruthy();

  // Practice activity heatmap & real consecutive active-day streak
  const emptyMap = computePracticeActivityHeatmap({ progressDoc: null, nowMs: day2, days: 21 });
  expect(emptyMap.streakDays).toBe(0);
  expect(emptyMap.activeDaysInWindow).toBe(0);
  expect(emptyMap.cells).toHaveLength(21);

  const day3 = day1 + 2 * DAY_MS;
  const twoDayProgress = {
    cards: {
      c1: { lastDayKey: '2026-05-01', lastReviewedAtMs: day1 },
      c2: { lastDayKey: '2026-05-02', lastReviewedAtMs: day2 },
    },
    recentRuns: [{ finishedAtMs: day2, scienceAnswered: 3 }],
  };
  // Active today (May 2) + yesterday (May 1) -> 2-day streak
  const streakToday = computePracticeActivityHeatmap({ progressDoc: twoDayProgress, nowMs: day2, days: 21 });
  expect(streakToday.streakDays).toBe(2);
  expect(streakToday.activeDaysInWindow).toBe(2);
  expect(streakToday.todayActive).toBe(true);
  // Active yesterday (May 2) and day before (May 1), not yet today (May 3) -> still 2-day streak
  const streakYesterday = computePracticeActivityHeatmap({ progressDoc: twoDayProgress, nowMs: day3, days: 21 });
  expect(streakYesterday.streakDays).toBe(2);
  expect(streakYesterday.todayActive).toBe(false);
  // Gap day (May 4 with no May 3 activity) resets streak to 0
  const streakReset = computePracticeActivityHeatmap({ progressDoc: twoDayProgress, nowMs: day1 + 3 * DAY_MS, days: 21 });
  expect(streakReset.streakDays).toBe(0);
});

test('Phase 5 feeder serves lapse -> due -> skill-interleaved new -> schedule-safe randomized free_play overflow', () => {
  const bank = createSharedPracticeBank();
  const paramItems = bank.items.filter((it) => it.kind === 'parametric_structured');
  expect(paramItems.length).toBeGreaterThanOrEqual(3);

  // Build focused 4-item sub-bank across 3 distinct skills (including 2 Tier-1 items in different skills + 1 parametric)
  const itemA1 = paramItems[0];
  const itemB1 = bank.items.find((it) => it.skillId !== itemA1.skillId && Number(it.tier || 1) === 1) || bank.items[1];
  const itemC1 = bank.items.find((it) => it.skillId !== itemA1.skillId && it.skillId !== itemB1.skillId) || bank.items[2];
  const itemA2 = bank.items.find((it) => it.itemId !== itemA1.itemId && it.skillId === itemA1.skillId) || bank.items[3];
  const miniBank = {
    ...bank,
    items: [
      { ...itemA1, tier: 1 },
      { ...itemB1, tier: 1 },
      { ...itemC1, tier: 1 },
      { ...itemA2, tier: 2 },
    ],
  };

  const nowMs = Date.UTC(2026, 4, 10, 9, 0, 0);
  const cards = {
    [itemA2.itemId]: {
      itemId: itemA2.itemId,
      skillId: itemA2.skillId,
      reps: 0,
      lapses: 1,
      intervalDays: 0,
      dueAtMs: nowMs - 60_000,
      lastCorrect: false,
      totalAttempts: 1,
      totalCorrect: 0,
    },
    [itemB1.itemId]: {
      itemId: itemB1.itemId,
      skillId: itemB1.skillId,
      reps: 1,
      lapses: 0,
      intervalDays: 1,
      dueAtMs: nowMs - 120_000,
      lastCorrect: true,
      totalAttempts: 1,
      totalCorrect: 1,
    },
  };

  let randStep = 0;
  const feeder = createPracticeFeeder({
    bank: miniBank,
    getCards: () => cards,
    getNowMs: () => nowMs,
    studentUid: 'stu-feeder',
    runId: 'run_unit',
    rng: () => {
      randStep = (randStep + 0.37) % 1;
      return randStep;
    },
  });

  expect(feeder.getQueueStatus()).toMatchObject({
    totalEligible: 4,
    lapseCount: 1,
    dueCount: 1,
    newCount: 2,
    remainingStudyNeed: 4,
    isFreePlay: false,
  });

  // 1. Lapse comes first even though itemB1 was slightly more overdue
  const first = feeder.next();
  expect(first.queueReason).toBe('lapse');
  expect(first.affectsSchedule).toBe(true);
  expect(first.item.itemId).toBe(itemA2.itemId);
  cards[itemA2.itemId] = scheduleCardReview(cards[itemA2.itemId], {
    itemId: itemA2.itemId,
    skillId: itemA2.skillId,
    isCorrect: true,
    nowMs,
  });

  // 2. Due item comes second
  const second = feeder.next();
  expect(second.queueReason).toBe('due');
  expect(second.affectsSchedule).toBe(true);
  expect(second.item.itemId).toBe(itemB1.itemId);
  cards[itemB1.itemId] = scheduleCardReview(cards[itemB1.itemId], {
    itemId: itemB1.itemId,
    skillId: itemB1.skillId,
    isCorrect: true,
    nowMs,
  });

  // 3. Unseen Tier 1 items (itemA1, itemC1) come next, sorted/interleaved across skills
  const third = feeder.next();
  expect(third.queueReason).toBe('new');
  expect(third.affectsSchedule).toBe(true);
  cards[third.item.itemId] = scheduleCardReview(null, {
    itemId: third.item.itemId,
    skillId: third.item.skillId,
    isCorrect: true,
    nowMs,
  });

  const fourth = feeder.next();
  expect(fourth.queueReason).toBe('new');
  expect(fourth.affectsSchedule).toBe(true);
  expect(fourth.item.itemId).not.toBe(third.item.itemId);
  cards[fourth.item.itemId] = scheduleCardReview(null, {
    itemId: fourth.item.itemId,
    skillId: fourth.item.skillId,
    isCorrect: true,
    nowMs,
  });

  // 4. All caught up -> feeder seamlessly switches to randomized Free Play overflow!
  expect(feeder.getQueueStatus()).toMatchObject({
    remainingStudyNeed: 0,
    isFreePlay: true,
  });
  expect(feeder.next({ allowFreePlay: false })).toBeNull();

  const snapshotBeforeFreePlay = JSON.stringify(cards);
  const freeDraws = [];
  for (let i = 0; i < 8; i += 1) {
    const draw = feeder.next({ allowFreePlay: true });
    expect(draw.queueReason).toBe('free_play');
    expect(draw.affectsSchedule).toBe(false);
    expect(draw.seedSalt).toBe(`freeplay_run_unit_${i + 1}`);
    freeDraws.push(draw);
    if (i > 0) {
      expect(draw.item.itemId).not.toBe(freeDraws[i - 1].item.itemId);
    }
  }
  expect(JSON.stringify(cards)).toBe(snapshotBeforeFreePlay);

  // Verify complexity-weighted, speed-penalty-free rewards
  const t1 = calculateQuestionReward({ isCorrect: true, tier: 1, fieldCount: 1, nextStreak: 1 });
  const t3 = calculateQuestionReward({ isCorrect: true, tier: 3, fieldCount: 4, nextStreak: 3 });
  const miss = calculateQuestionReward({ isCorrect: false, tier: 2, fieldCount: 2, nextStreak: 0 });
  expect(t1).toMatchObject({ points: 100, multiplier: 1, complexityWeight: 1 });
  expect(t3).toMatchObject({ points: 225, multiplier: 1.5, complexityWeight: 1.5 });
  expect(miss).toMatchObject({ points: 0, salvageRatio: 0.2 });

  // Verify applyPracticeSessionSummaryUpdate preserves strict Firestore gameStats keys & stores Free Play metadata in recentRuns
  const summaryDoc = applyPracticeSessionSummaryUpdate({
    classId: 'c1',
    studentUid: 'stu-feeder',
    displayName: 'Maya',
    existingProgress: null,
    mode: 'game',
    gameId: 'quick-drill',
    gameTitle: 'Quick Drill',
    scienceAnswered: 0,
    scienceCorrect: 0,
    freePlayAnswered: 4,
    freePlayCorrect: 3,
    gameScore: 325,
    bonusPoints: 125,
    bestStreak: 3,
    avgResponseMs: 9500,
    nowMs,
  });
  expect(Object.keys(summaryDoc.gameStats).sort()).toEqual([
    'avgResponseMs',
    'bestScore',
    'bestStreak',
    'gamesPlayed',
    'lastGameAtMs',
    'lastScore',
    'perGameBest',
    'totalBonusPoints',
  ]);
  expect(summaryDoc.gameStats.perGameBest['quick-drill']).toMatchObject({
    bestScore: 325,
    bestStreak: 3,
    runs: 1,
  });
  expect(Object.keys(summaryDoc.dailyActivity || {}).length).toBeLessThanOrEqual(60);
  expect(summaryDoc.scienceStats.totalAnswered).toBe(0);
  expect(summaryDoc.recentRuns[0]).toMatchObject({
    mode: 'game',
    gameId: 'quick-drill',
    gameTitle: 'Quick Drill',
    scienceAnswered: 0,
    freePlayAnswered: 4,
    freePlayCorrect: 3,
    gameScore: 325,
  });

  // Pure Free Play session still counts as an active day in heatmap
  const freePlayHeatmap = computePracticeActivityHeatmap({ progressDoc: summaryDoc, nowMs, days: 7 });
  expect(freePlayHeatmap.streakDays).toBe(1);
  expect(freePlayHeatmap.todayActive).toBe(true);
  expect(freePlayHeatmap.weekdayHeaders).toEqual(
    freePlayHeatmap.cells.slice(0, 7).map((c) => c.weekdayInitial)
  );
});

test('Phase 1 & 2 gamification mechanics: Melbourne day keys, persistent dailyActivity/perGameBest, near-miss spelling nudge, and preferFastInput routing', () => {
  // 1. Australia/Melbourne day-key boundaries (AEST = UTC+10 in June)
  expect(toDayKey(Date.UTC(2026, 5, 14, 15, 0, 0))).toBe('2026-06-15'); // 01:00 AEST
  expect(toDayKey(Date.UTC(2026, 5, 15, 13, 30, 0))).toBe('2026-06-15'); // 23:30 AEST
  expect(toDayKey(Date.UTC(2026, 5, 15, 14, 30, 0))).toBe('2026-06-16'); // 00:30 AEST next day

  // 2. Dynamic weekdayHeaders track the actual starting weekday of the 21-day grid
  const sunMap = computePracticeActivityHeatmap({ progressDoc: null, nowMs: Date.UTC(2026, 5, 20, 9, 0, 0), days: 21 });
  expect(sunMap.weekdayHeaders).toHaveLength(7);
  expect(sunMap.weekdayHeaders).toEqual(sunMap.cells.slice(0, 7).map((c) => c.weekdayInitial));
  const monMap = computePracticeActivityHeatmap({ progressDoc: null, nowMs: Date.UTC(2026, 5, 21, 9, 0, 0), days: 21 });
  expect(monMap.weekdayHeaders).toEqual(monMap.cells.slice(0, 7).map((c) => c.weekdayInitial));
  expect(monMap.weekdayHeaders[0]).not.toBe(sunMap.weekdayHeaders[0]);

  // 3. Persistent dailyActivity & perGameBest survive >15 runs pushing old recentRuns out
  let prog = null;
  const earlyMs = Date.UTC(2026, 5, 1, 9, 0, 0);
  prog = applyPracticeSessionSummaryUpdate({
    classId: 'c1',
    studentUid: 'stu-p1',
    displayName: 'Maya',
    existingProgress: prog,
    mode: 'game',
    gameId: 'soccer',
    gameTitle: 'Neon Soccer',
    scienceAnswered: 2,
    scienceCorrect: 2,
    freePlayAnswered: 0,
    freePlayCorrect: 0,
    gameScore: 910,
    bonusPoints: 150,
    bestStreak: 2,
    nowMs: earlyMs,
  });
  for (let i = 0; i < 16; i += 1) {
    prog = applyPracticeSessionSummaryUpdate({
      classId: 'c1',
      studentUid: 'stu-p1',
      displayName: 'Maya',
      existingProgress: prog,
      mode: 'game',
      gameId: 'quick-drill',
      gameTitle: 'Quick Drill',
      scienceAnswered: 0,
      scienceCorrect: 0,
      freePlayAnswered: 1,
      freePlayCorrect: 1,
      gameScore: 100 + i,
      bonusPoints: 0,
      bestStreak: 1,
      nowMs: Date.UTC(2026, 5, 2 + Math.floor(i / 2), 9, 0, 0),
    });
  }
  expect(prog.recentRuns).toHaveLength(15);
  expect(prog.recentRuns.some((r) => r.gameId === 'soccer')).toBe(false);
  expect(prog.gameStats.perGameBest.soccer).toMatchObject({ bestScore: 910, runs: 1 });
  expect(prog.dailyActivity['2026-06-01']).toBe(2);
  const laterHeatmap = computePracticeActivityHeatmap({
    progressDoc: prog,
    nowMs: Date.UTC(2026, 5, 10, 9, 0, 0),
    days: 21,
  });
  expect(laterHeatmap.cells.find((c) => c.dayKey === '2026-06-01')?.count).toBe(2);

  // 4. detectNearSpellingMiss: 1-edit prose >=5 chars triggers; formulas, symbols & short words ignored
  const proseTurn = {
    renderedKind: 'structured',
    evalMeta: { mode: 'short_auto', acceptedAnswers: ['photosynthesis'] },
  };
  expect(detectNearSpellingMiss({ turn: proseTurn, response: { text: 'photosyntheis' } })).toEqual({
    isNearMiss: true,
    fieldKeys: [],
  });
  expect(detectNearSpellingMiss({ turn: proseTurn, response: { text: 'photosynthesis' } }).isNearMiss).toBe(false);
  expect(detectNearSpellingMiss({ turn: proseTurn, response: { text: 'cellular' } }).isNearMiss).toBe(false);

  const formulaTurn = {
    renderedKind: 'structured',
    evalMeta: { mode: 'short_auto', acceptedAnswers: ['H2O', 'NaCl', 'Mg2+', 'Fe', 'atom'] },
  };
  expect(detectNearSpellingMiss({ turn: formulaTurn, response: { text: 'NaCll' } }).isNearMiss).toBe(false);
  expect(detectNearSpellingMiss({ turn: formulaTurn, response: { text: 'Fe2' } }).isNearMiss).toBe(false);
  expect(detectNearSpellingMiss({ turn: formulaTurn, response: { text: 'atmo' } }).isNearMiss).toBe(false);

  const clozeTurn = {
    renderedKind: 'multi_blank',
    fields: [
      { key: 'shells', numericAnswer: 2, acceptedAnswers: ['2'] },
      { key: 'bond', acceptedAnswers: ['covalent'] },
    ],
  };
  expect(
    detectNearSpellingMiss({ turn: clozeTurn, response: { fields: { shells: '2', bond: 'covlent' } } })
  ).toEqual({ isNearMiss: true, fieldKeys: ['bond'] });

  // 5. preferFastInput selects fast input within same SRS priority bucket without bypassing lapses/dues
  const baseBank = createSharedPracticeBank();
  const clozeItem = baseBank.items.find((it) => it.kind === 'short_clozes') || {
    itemId: 'u_cloze',
    skillId: 'l1-atoms',
    kind: 'short_clozes',
    tier: 1,
    prompt: 'Cloze',
    enabled: true,
    reviewStatus: 'approved',
    fields: [{ key: 'a', label: 'A', acceptedAnswers: ['covalent'] }, { key: 'b', label: 'B', acceptedAnswers: ['ionic'] }],
  };
  const mcqItem = baseBank.items.find((it) => it.kind === 'static_mcq') || {
    itemId: 'u_mcq',
    skillId: 'l2-ions',
    kind: 'static_mcq',
    tier: 1,
    prompt: 'MCQ',
    enabled: true,
    reviewStatus: 'approved',
    options: ['A', 'B'],
    correctIndex: 0,
  };
  const tempoNow = Date.UTC(2026, 5, 10, 9, 0, 0);
  const tempoCards = {
    [clozeItem.itemId]: {
      itemId: clozeItem.itemId,
      skillId: clozeItem.skillId,
      dueAtMs: tempoNow - 10_000,
      lastCorrect: true,
      lapses: 0,
      totalAttempts: 1,
    },
    [mcqItem.itemId]: {
      itemId: mcqItem.itemId,
      skillId: mcqItem.skillId,
      dueAtMs: tempoNow - 5_000,
      lastCorrect: true,
      lapses: 0,
      totalAttempts: 1,
    },
  };
  const fastFeeder = createPracticeFeeder({
    bank: { ...baseBank, items: [clozeItem, mcqItem] },
    getCards: () => tempoCards,
    getNowMs: () => tempoNow,
    studentUid: 'stu-tempo',
  });
  expect(fastFeeder.next({ preferFastInput: false }).item.itemId).toBe(clozeItem.itemId);
  expect(fastFeeder.next({ preferFastInput: true }).item.itemId).toBe(mcqItem.itemId);

  // Even with preferFastInput, a lapse cloze NEVER yields to a non-lapse due MCQ
  tempoCards[clozeItem.itemId].lastCorrect = false;
  tempoCards[clozeItem.itemId].lapses = 1;
  expect(fastFeeder.next({ preferFastInput: true }).item.itemId).toBe(clozeItem.itemId);
});

test('Phase 5 E2E: due questions recur across days and devices, Quick Drill shares SRS + Free Play overflow, and teachers separate science vs game performance', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const initialNowMs = Date.UTC(2026, 4, 1, 9, 0, 0);
  const harness = createVirtualFirebaseHarness({ initialNowMs });
  // Keep l5-fission-fusion at 1 canonical approved item (+1 custom MCQ = 2 total) for deterministic recurrence checks
  harness.applyOps({ uid: 'admin-uid', email: 'jackhughes.h@gmail.com', emailVerified: true }, [
    {
      type: 'set',
      path: 'units/elements-and-compounds/questionReviews/qb_l5_sc3_balance_fission_draft',
      data: {
        unitId: 'elements-and-compounds',
        itemId: 'qb_l5_sc3_balance_fission_draft',
        status: 'draft',
        overrides: {},
        approvedSlideHashes: {},
      },
    },
    {
      type: 'set',
      path: 'units/elements-and-compounds/approvedBank/qb_l5_sc3_balance_fission_draft',
      data: {
        unitId: 'elements-and-compounds',
        itemId: 'qb_l5_sc3_balance_fission_draft',
        status: 'draft',
        spacedPractice: false,
        itemPayload: null,
      },
    },
  ]);

  const teacherCtx = await browser.newContext({ baseURL });
  const device1Ctx = await browser.newContext({ baseURL });
  const device2Ctx = await browser.newContext({ baseURL });

  const teacherPage = await teacherCtx.newPage();
  const device1Page = await device1Ctx.newPage();
  const device2Page = await device2Ctx.newPage();

  try {
    for (const p of [teacherPage, device1Page, device2Page]) {
      p.setDefaultTimeout(10_000);
      await mountVirtualFirebase(p, harness);
    }

    // 1. Admin/Teacher creates 8A, enrols Student A, and focuses the class bank on Lesson 5 (1 item) + adds 1 custom MCQ
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('8A Spaced Practice');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8A Spaced Practice');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-sp@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Maya L.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Configure class bank to focus on Lesson 5 so recurrence is deterministic and fast to verify
    await teacherPage.locator('[data-teacher-tab="practice-insights"]').click();
    await teacherPage.locator('[data-sp-teacher-tab="settings"]').click();
    const skillBoxes = teacherPage.locator('#sp-config-form input[name="skillId"]');
    const count = await skillBoxes.count();
    for (let i = 0; i < count; i += 1) {
      const box = skillBoxes.nth(i);
      const val = await box.getAttribute('value');
      if (val === 'l5-fission-fusion') await box.check();
      else await box.uncheck();
    }
    await teacherPage.locator('#sp-config-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText('Saved class spaced practice bank');
    await expect(teacherPage.locator('[data-sp-open-question-studio]')).toBeVisible();

    // Attach a deterministic legacy custom MCQ to the class bank config to test 2-item recurrence & backwards-compatible customItems
    for (const [docPath, docData] of harness.getState().subDocs.entries()) {
      if (docPath.endsWith('/practiceConfig/settings')) {
        docData.customItems = [
          {
            itemId: 'custom_l5_fission_mcq',
            skillId: 'l5-fission-fusion',
            lessonId: 'lesson-5',
            scId: 'sc-3',
            tier: 1,
            kind: 'static_mcq',
            prompt: 'Which nuclear reaction splits a heavy Uranium-235 nucleus?',
            options: ['Nuclear fission', 'Nuclear fusion'],
            correctOptionIndex: 0,
            explanation: 'Nuclear fission splits a heavy nucleus such as Uranium-235 into lighter nuclei.',
          },
        ];
      }
    }

    // 2. Device 1 (Day 1): Signed-out view shows Design 5 split sign-in grid, then Student A accepts invite
    await device1Page.goto('/my-classes.html');
    await expect(device1Page.locator('.signin-grid')).toBeVisible();
    await device1Page.locator('#pilot-auth-email').fill('student-sp@pilot.test');
    await device1Page.locator('#pilot-auth-password').fill('pilot-pass');
    await device1Page.locator('#pilot-email-submit').click();
    await device1Page.getByRole('button', { name: 'Accept invite' }).click();
    await expect(device1Page.locator('[data-portal-streak-widget]')).toContainText('0 Days');
    await expect(device1Page.locator('[data-focus-lesson]')).toBeVisible();
    await expect(device1Page.locator('[data-focus-practice]')).toBeVisible();

    // Verify Student SC Sub-Skill Progress Checklist is visible under Mastery & Review
    await device1Page.locator('[data-student-tab="mastery"]').click();
    await expect(device1Page.locator('[data-sp-sc-checklist]')).toBeVisible();
    await expect(device1Page.locator('[data-sp-subskill="l5-fission-fusion"]')).toContainText('Not started');

    // Return to Overview and start Plain Practice from the Continue Learning card
    await device1Page.locator('[data-student-tab="overview"]').click();
    await device1Page.locator('[data-focus-start-plain]').click();
    await expect(device1Page.locator('[data-sp-active-mode="plain"]')).toBeVisible();
    const firstItemId = await device1Page.locator('[data-sp-active-mode="plain"]').getAttribute('data-sp-item-id');
    expect(firstItemId).toBeTruthy();

    async function answerActiveCard(page, wantCorrect) {
      const prompt = (await page.locator('.ft-question-prompt').textContent()) || '';
      const isFusion = /Sun|fusion|combin/i.test(prompt);
      const targetText = wantCorrect
        ? (isFusion ? 'Nuclear fusion' : 'Nuclear fission')
        : (isFusion ? 'Nuclear fission' : 'Nuclear fusion');
      const structInput = page.locator('#sp-structured-input');
      if (await structInput.isVisible()) {
        await structInput.fill(targetText);
      } else {
        await page.locator('.ft-mcq-option', { hasText: targetText }).first().click();
      }
      await page.locator('#sp-check-btn').click();
    }

    // Answer item 1 correctly (handles both fill-in-the-blank canonical item and custom MCQ)
    await device1Page.setViewportSize({ width: 1280, height: 720 });
    await answerActiveCard(device1Page, true);
    await expect(device1Page.locator('[data-sp-feedback]')).toContainText('Due again in 1 day');
    const stickyMetrics = await device1Page.evaluate(() => {
      const bar = document.querySelector('[data-sp-actions-bar]');
      const btn = document.querySelector('#sp-next-btn');
      if (!bar || !btn) return null;
      const rect = btn.getBoundingClientRect();
      return {
        position: getComputedStyle(bar).position,
        top: rect.top,
        bottom: rect.bottom,
        innerHeight: window.innerHeight,
      };
    });
    expect(stickyMetrics).not.toBeNull();
    expect(stickyMetrics.position).toBe('sticky');
    expect(stickyMetrics.top).toBeGreaterThanOrEqual(0);
    expect(stickyMetrics.bottom).toBeLessThanOrEqual(stickyMetrics.innerHeight + 2);

    // Press Enter to advance cleanly from item 1 to item 2 (no double-skip)
    await device1Page.keyboard.press('Enter');
    await expect(device1Page.locator('[data-sp-session-progress-label]')).toContainText('Question 2 of 2');
    await answerActiveCard(device1Page, true);
    await expect(device1Page.locator('[data-sp-feedback]')).toContainText('Due again in 1 day');
    await device1Page.locator('#sp-next-btn').click();
    await expect(device1Page.locator('[data-sp-session-summary="plain"]')).toContainText('100%');

    // Return to hub and verify SC checklist stage updated & sidebar streak incremented to 1 Day
    await device1Page.locator('#sp-back-overview-btn').click();
    await device1Page.locator('[data-student-tab="mastery"]').click();
    await expect(device1Page.locator('[data-sp-subskill="l5-fission-fusion"]')).toContainText('Building');
    await expect(device1Page.locator('[data-portal-streak-widget]')).toContainText('1 Day');

    // 3. Advance clock by 25 hours (Day 2) and sign in on Device 2 (completely separate context/storage!)
    harness.advanceTime(25 * 3600_000);

    await device2Page.goto('/my-classes.html');
    await device2Page.locator('#pilot-auth-email').fill('student-sp@pilot.test');
    await device2Page.locator('#pilot-auth-password').fill('pilot-pass');
    await device2Page.locator('#pilot-email-submit').click();

    // Both Day-1 items are now due again on Device 2! Focus card + streak reflect Day 1
    await expect(device2Page.locator('[data-focus-practice]')).toContainText('2 questions due today');
    await expect(device2Page.locator('[data-portal-streak-widget]')).toContainText('1 Day');

    await device2Page.locator('[data-student-tab="practice"]').click();
    await expect(device2Page.locator('[data-sp-due-count]')).toContainText('2');
    await expect(device2Page.locator('[data-sp-science-accuracy]')).toContainText('100%');

    await device2Page.locator('[data-student-tab="mastery"]').click();
    await expect(device2Page.locator('[data-sp-subskill="l5-fission-fusion"]')).toContainText('Due for review');

    // Launch Quick Drill (Science Arcade) on Device 2 — draws due items first, then seamlessly switches to Free Play!
    await device2Page.locator('[data-student-tab="arcade"]').click();
    await device2Page.locator('#sp-start-game-btn').click();
    await expect(device2Page.locator('[data-sp-active-mode="game"]')).toBeVisible();
    await expect(device2Page.locator('[data-arcade-stage]')).toBeVisible();
    await expect(device2Page.locator('[data-sp-queue-reason="due"]')).toBeVisible();

    // Answer due item 1 right in Quick Drill -> shows Correct celebration & auto-returns to stage!
    await answerActiveCard(device2Page, true);
    await expect(device2Page.locator('[data-sp-feedback]')).toContainText('Due again in 3 days');
    await expect(device2Page.locator('[data-sp-terminal-host]')).toBeHidden();

    // Back on persistent stage -> ask due item 2 and answer WRONG (10-min retry; stays open until Continue)
    await expect(device2Page.locator('[data-arcade-queue-status]')).toContainText('1');
    await device2Page.locator('[data-arcade-next-question]').click();
    await expect(device2Page.locator('[data-sp-queue-reason="due"]')).toBeVisible();
    await answerActiveCard(device2Page, false);
    await expect(device2Page.locator('[data-sp-feedback]')).toContainText('Review again in 10 min');
    await device2Page.locator('#sp-next-btn').click();

    // All study-need items cleared -> stage enters Free Play, 3rd question is schedule-safe Free Play!
    await expect(device2Page.locator('[data-arcade-queue-status]')).toHaveAttribute('data-queue-mode', 'free_play');
    await device2Page.locator('[data-arcade-next-question]').click();
    await expect(device2Page.locator('[data-sp-queue-reason="free_play"]')).toBeVisible();
    await answerActiveCard(device2Page, true);
    await expect(device2Page.locator('[data-sp-feedback]')).toContainText('Free Play · Schedule unchanged');
    await expect(device2Page.locator('[data-sp-terminal-host]')).toBeHidden();

    // End run cleanly via topbar button -> Science Performance stays 50% (1/2 scheduled), Free Play separated!
    await device2Page.locator('#sp-exit-session-btn').click();
    await expect(device2Page.locator('[data-sp-session-summary="game"]')).toContainText('Quick Drill Complete');
    await expect(device2Page.locator('[data-sp-session-summary="game"]')).toContainText('Science Performance');
    await expect(device2Page.locator('[data-sp-session-summary="game"]')).toContainText('50%');
    await expect(device2Page.locator('[data-sp-session-summary="game"]')).toContainText('+1/1 free play');
    await expect(device2Page.locator('[data-sp-session-summary="game"]')).toContainText('Game Performance (separate)');
    await expect(device2Page.locator('[data-sp-new-best]')).toContainText('New Personal Best!');

    // Post-session summary shows all 3 items (missed first) and practice-only revision CTA
    const summaryCards = device2Page.locator('[data-sp-summary-review-list] [data-sp-summary-item]');
    await expect(summaryCards).toHaveCount(3);
    await expect(summaryCards.nth(0)).toHaveAttribute('data-sp-summary-correct', 'false');
    await expect(summaryCards.nth(1)).toHaveAttribute('data-sp-summary-correct', 'true');
    await expect(summaryCards.nth(2)).toHaveAttribute('data-sp-summary-correct', 'true');
    await expect(device2Page.locator('#sp-summary-revise-missed-btn')).toContainText('Revise missed questions (1)');

    // Launch practice-only revision from summary — verify due dates & science stats remain untouched
    await device2Page.locator('#sp-summary-revise-missed-btn').click();
    await expect(device2Page.locator('[data-sp-active-mode="revision"]')).toBeVisible();
    await answerActiveCard(device2Page, true);
    await expect(device2Page.locator('[data-sp-feedback]')).toContainText('Correct!');
    await expect(device2Page.locator('[data-sp-feedback]')).toContainText('Practice only · Due date unchanged');
    await device2Page.locator('#sp-next-btn').click();
    await expect(device2Page.locator('[data-sp-session-summary="revision"]')).toContainText('Due dates & stats unchanged');

    await device2Page.locator('#sp-back-overview-btn').click();
    await expect(device2Page.locator('.tcd-ledger-list')).toContainText('100% / 50%');
    await device2Page.locator('[data-student-tab="practice"]').click();
    // Return to Spaced Practice: 1 due, science accuracy stays 75% (Free Play did not inflate 3/4!), consecutive streak is now 2 Days
    await expect(device2Page.locator('[data-sp-due-count]')).toContainText('1');
    await expect(device2Page.locator('[data-sp-science-accuracy]')).toContainText('75%');
    await expect(device2Page.locator('#sp-revise-missed-btn')).toContainText('Revise missed questions (1)');
    await expect(device2Page.locator('[data-portal-streak-widget]')).toContainText('2 Days');

    // Mobile drawer toggles cleanly on Student portal without horizontal overflow
    await device2Page.setViewportSize({ width: 390, height: 844 });
    const mobileMenuBtn = device2Page.locator('[data-portal-drawer-open]');
    await expect(mobileMenuBtn).toBeVisible();
    await mobileMenuBtn.click();
    await expect(device2Page.locator('[data-portal-sidebar]')).toHaveClass(/is-open/);
    await device2Page.locator('[data-portal-drawer-close]').click();
    await expect(device2Page.locator('[data-portal-sidebar]')).not.toHaveClass(/is-open/);
    const studentMobileOverflow = await device2Page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(studentMobileOverflow).toBe(false);
    await device2Page.setViewportSize({ width: 1280, height: 800 });

    // Inspect reviewed questions & mistakes log under Mastery & Review -> Reviewed Questions tab
    await device2Page.locator('[data-student-tab="mastery"]').click();
    await device2Page.locator('[data-sp-mastery-tab="history"]').click();
    const revSection = device2Page.locator('[data-sp-reviewed-section]');
    await expect(revSection).toContainText('Needs revision (1)');
    await expect(revSection).toContainText('All reviewed (2)');
    const missedRow = revSection.locator('[data-sp-reviewed-item]').first();
    await missedRow.locator('summary').click();
    await expect(missedRow.locator('.sp-rev-compare-grid')).toBeVisible();
    await expect(missedRow.locator('[data-sp-revise-item]')).toBeVisible();
    await revSection.locator('[data-sp-review-filter="all"]').click();
    await expect(revSection.locator('[data-sp-reviewed-item]')).toHaveCount(2);

    // 4. Teacher refreshes dashboard and sees Science Performance clearly separated from Game Performance
    await teacherPage.getByRole('button', { name: 'Refresh classes' }).click();
    await teacherPage.locator('[data-teacher-tab="practice-insights"]').click();
    await teacherPage.locator('#sp-teacher-refresh-btn').click();

    const studentRow = teacherPage.locator('[data-sp-teacher-student]').filter({ hasText: 'Maya L.' });
    await expect(studentRow.locator('[data-sp-col="science-accuracy"]')).toContainText('75%');
    await expect(studentRow.locator('[data-sp-col="mode-split"]')).toContainText('Plain 100% · Game 50%');
    await expect(studentRow.locator('[data-sp-col="game-runs"]')).toHaveText('1');
    await expect(studentRow.locator('[data-sp-col="game-score"]')).not.toHaveText('0 pts');

    // Expand student detail to inspect per-skill mastery and Plain vs. Game session log
    await studentRow.locator('[data-sp-inspect-student]').click();
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('Plain science accuracy: 100%');
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('Game science accuracy: 50%');
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('Game: Quick Drill');
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('+1 free play');
    await expect(teacherPage.locator('[data-sp-student-detail]')).toContainText('Plain Practice');

    // Switch to By Question tab in Spaced Practice & verify question accuracy, filters & Reteach Slide deep-link
    await teacherPage.locator('[data-sp-teacher-tab="question"]').click();
    await expect(teacherPage.locator('[data-sp-question-analytics]')).toBeVisible();
    await expect(teacherPage.locator('[data-sp-question-row]')).toHaveCount(2);
    await expect(teacherPage.locator('[data-sp-question-row="sp_l5_fission_vs_fusion"] a[href*="#slide="]')).toBeVisible();
    await teacherPage.locator('[data-sp-q-filter="custom"]').click();
    await expect(teacherPage.locator('[data-sp-question-row]')).toHaveCount(1);
    await expect(teacherPage.locator('[data-sp-question-row]').first()).toContainText('splits a heavy Uranium-235');

    // Verify Class Misconceptions & Today's Desk views render live cohort data cleanly
    await teacherPage.locator('[data-sp-teacher-tab="misconceptions"]').click();
    await expect(teacherPage.locator('[data-teacher-misconceptions]')).toBeVisible();
    await teacherPage.locator('[data-teacher-tab="desk"]').click();
    await expect(teacherPage.locator('#teacher-desk-slot')).toContainText('75%');
    await expect(teacherPage.locator('#teacher-desk-slot')).toContainText('Class Retrieval Snapshot');

    // 4b. Caught-up Plain Practice enters schedule-safe random Free Play without mutating cards or science accuracy
    await device2Page.locator('[data-student-tab="practice"]').click();
    await expect(device2Page.locator('#sp-start-plain-btn')).toContainText('Start Free Play');
    await device2Page.locator('#sp-start-plain-btn').click();
    await expect(device2Page.locator('[data-sp-active-mode="plain"]')).toBeVisible();
    await expect(device2Page.locator('[data-sp-queue-reason="free_play"]')).toBeVisible();
    await answerActiveCard(device2Page, false);
    await expect(device2Page.locator('[data-sp-feedback]')).toContainText('Free Play · Schedule unchanged');
    await device2Page.locator('#sp-exit-session-btn').click();
    await expect(device2Page.locator('[data-sp-session-summary="plain"]')).toContainText('Free Play Complete');
    await expect(device2Page.locator('[data-sp-session-summary="plain"]')).toContainText('Schedule & stats unchanged');
    await device2Page.locator('#sp-back-overview-btn').click();
    await expect(device2Page.locator('[data-sp-science-accuracy]')).toContainText('75%');

    // 5. Public lesson page stays completely free of spaced practice UI
    await device2Page.goto('/elements-and-compounds/what-is-an-element.html');
    await expect(device2Page.locator('#student-practice-mount')).toHaveCount(0);
    await expect(device2Page.locator('.slide.is-active')).toContainText('Do Now');
  } finally {
    await Promise.all([teacherCtx, device1Ctx, device2Ctx].map((c) => c.close().catch(() => {})));
  }
});

test('Phase 3 progression unit logic: daily goal 8/8 bonus, Lab Shields & 1-day bridging, 30/day Free Play cap, repair & mastery credits, and Lab Locker unlocks', () => {
  const bank = createSharedPracticeBank();
  expect(DEFAULT_DAILY_GOAL).toBe(8);
  expect(WEEKLY_ACTIVE_TARGET).toBe(4);
  expect(RARE_AVATARS).toHaveLength(6);
  expect(ARCADE_THEMES).toHaveLength(4);
  expect(BONUS_ARCADE_TRACKS).toHaveLength(14);
  expect(MILESTONE_BADGES).toHaveLength(10);
  expect(getStudentRank(0).level).toBe(1);
  expect(getStudentRank(500).title).toBe('Bond Architect');

  // 1. Daily Goal (8/8) awards +40 bonus once per day, grants +1 Lab Shield every 4 goals (capped at 2)
  const day1 = Date.UTC(2026, 4, 4, 2, 0, 0); // Mon 2026-05-04 12:00 AEST
  let progDoc = createEmptyPracticeProgress({
    classId: 'cls-p3',
    studentUid: 'stu-p3',
    displayName: 'Sam',
  });

  for (let i = 0; i < 7; i += 1) {
    const res = applyPracticeReviewUpdate({
      classId: 'cls-p3',
      studentUid: 'stu-p3',
      displayName: 'Sam',
      existingProgress: progDoc,
      item: { itemId: `u_goal_1_${i}`, skillId: 'sk-a' },
      isCorrect: true,
      nowMs: day1 + i * 1000,
    });
    progDoc = res.progress;
    expect(res.progressionDelta.dailyGoalJustCompleted).toBe(false);
    expect(res.progressionDelta.creditsEarned).toBe(CREDIT_SCHEDULED_CORRECT);
  }
  expect(progDoc.progression.labCredits).toBe(70);

  const eighthRes = applyPracticeReviewUpdate({
    classId: 'cls-p3',
    studentUid: 'stu-p3',
    displayName: 'Sam',
    existingProgress: progDoc,
    item: { itemId: 'u_goal_1_7', skillId: 'sk-a' },
    isCorrect: true,
    nowMs: day1 + 8000,
  });
  progDoc = eighthRes.progress;
  expect(eighthRes.progressionDelta.dailyGoalJustCompleted).toBe(true);
  expect(eighthRes.progressionDelta.creditsEarned).toBe(CREDIT_SCHEDULED_CORRECT + CREDIT_DAILY_GOAL_BONUS);
  expect(progDoc.progression.labCredits).toBe(120);
  expect(progDoc.progression.dailyGoalDays).toBe(1);
  expect(progDoc.progression.streakShields).toBe(0);

  // 9th review same day does not double-award Daily Goal bonus; effort on miss awards +3
  const ninthRes = applyPracticeReviewUpdate({
    classId: 'cls-p3',
    studentUid: 'stu-p3',
    displayName: 'Sam',
    existingProgress: progDoc,
    item: { itemId: 'u_goal_1_8', skillId: 'sk-a' },
    isCorrect: false,
    nowMs: day1 + 9000,
  });
  progDoc = ninthRes.progress;
  expect(ninthRes.progressionDelta.dailyGoalJustCompleted).toBe(false);
  expect(ninthRes.progressionDelta.creditsEarned).toBe(CREDIT_SCHEDULED_EFFORT);

  // Complete 11 more daily goals (days 2..12) -> shield at 4th goal, 2nd shield at 8th goal, capped at MAX_STREAK_SHIELDS (2)
  for (let d = 1; d < 12; d += 1) {
    const dMs = day1 + d * DAY_MS;
    let lastDelta = null;
    for (let q = 0; q < DEFAULT_DAILY_GOAL; q += 1) {
      const r = applyPracticeReviewUpdate({
        classId: 'cls-p3',
        studentUid: 'stu-p3',
        displayName: 'Sam',
        existingProgress: progDoc,
        item: { itemId: `u_goal_${d}_${q}`, skillId: 'sk-a' },
        isCorrect: true,
        nowMs: dMs + q * 1000,
      });
      progDoc = r.progress;
      lastDelta = r.progressionDelta;
    }
    if (d === 3) {
      expect(progDoc.progression.dailyGoalDays).toBe(4);
      expect(progDoc.progression.streakShields).toBe(1);
      expect(lastDelta.shieldEarned).toBe(true);
    }
    if (d === 7) {
      expect(progDoc.progression.dailyGoalDays).toBe(8);
      expect(progDoc.progression.streakShields).toBe(MAX_STREAK_SHIELDS);
      expect(lastDelta.shieldEarned).toBe(true);
    }
    if (d === 11) {
      expect(progDoc.progression.dailyGoalDays).toBe(12);
      expect(progDoc.progression.streakShields).toBe(MAX_STREAK_SHIELDS);
      expect(lastDelta.shieldEarned).toBe(false);
    }
  }

  // 2. Lab Shield auto-consumes across a 1-day gap, preserving streak & frozenDayKeys; 2-day gap does NOT consume shield
  const may1 = Date.UTC(2026, 4, 1, 2, 0, 0);
  const may3 = Date.UTC(2026, 4, 3, 2, 0, 0);
  const may4 = Date.UTC(2026, 4, 4, 2, 0, 0);
  let gapDoc = createEmptyPracticeProgress({
    classId: 'cls-gap',
    studentUid: 'stu-gap',
    displayName: 'Gap',
  });
  gapDoc.progression.streakShields = 1;
  gapDoc = applyPracticeReviewUpdate({
    classId: 'cls-gap',
    studentUid: 'stu-gap',
    displayName: 'Gap',
    existingProgress: gapDoc,
    item: { itemId: 'g1', skillId: 'sk-a' },
    isCorrect: true,
    nowMs: may1,
  }).progress;

  const bridged = applyPracticeReviewUpdate({
    classId: 'cls-gap',
    studentUid: 'stu-gap',
    displayName: 'Gap',
    existingProgress: gapDoc,
    item: { itemId: 'g2', skillId: 'sk-a' },
    isCorrect: true,
    nowMs: may3,
  });
  expect(bridged.progressionDelta.shieldConsumedDayKey).toBe('2026-05-02');
  expect(bridged.progress.progression.streakShields).toBe(0);
  expect(bridged.progress.progression.frozenDayKeys).toEqual(['2026-05-02']);
  const bridgedMap = computePracticeActivityHeatmap({ progressDoc: bridged.progress, nowMs: may3 });
  expect(bridgedMap.streakDays).toBe(2);
  expect(bridgedMap.shieldProtected).toBe(true);
  expect(bridgedMap.cells.find((c) => c.dayKey === '2026-05-02')?.isFrozen).toBe(true);

  let twoGapDoc = createEmptyPracticeProgress({
    classId: 'cls-gap2',
    studentUid: 'stu-gap2',
    displayName: 'Gap2',
  });
  twoGapDoc.progression.streakShields = 1;
  twoGapDoc = applyPracticeReviewUpdate({
    classId: 'cls-gap2',
    studentUid: 'stu-gap2',
    displayName: 'Gap2',
    existingProgress: twoGapDoc,
    item: { itemId: 'g1', skillId: 'sk-a' },
    isCorrect: true,
    nowMs: may1,
  }).progress;
  const unbridged = applyPracticeReviewUpdate({
    classId: 'cls-gap2',
    studentUid: 'stu-gap2',
    displayName: 'Gap2',
    existingProgress: twoGapDoc,
    item: { itemId: 'g2', skillId: 'sk-a' },
    isCorrect: true,
    nowMs: may4,
  });
  expect(unbridged.progressionDelta.shieldConsumedDayKey).toBe('');
  expect(unbridged.progress.progression.streakShields).toBe(1);
  expect(
    computePracticeActivityHeatmap({ progressDoc: unbridged.progress, nowMs: may4 }).streakDays
  ).toBe(1);

  // 3. Free Play credits hard-cap at 30/day
  let freeDoc = createEmptyPracticeProgress({ classId: 'cls-fp', studentUid: 'stu-fp', displayName: 'FP' });
  freeDoc = applyPracticeSessionSummaryUpdate({
    classId: 'cls-fp',
    studentUid: 'stu-fp',
    displayName: 'FP',
    existingProgress: freeDoc,
    mode: 'game',
    gameId: 'quick-drill',
    freePlayAnswered: 15,
    freePlayCorrect: 15,
    nowMs: may1,
  });
  expect(freeDoc.progression.freePlayCreditsToday).toBe(FREE_PLAY_DAILY_CREDIT_CAP);
  // 15 questions also satisfies the 8/8 Daily Goal (+40) once on that day -> 30 + 40 = 70
  expect(freeDoc.progression.labCredits).toBe(
    FREE_PLAY_DAILY_CREDIT_CAP + CREDIT_DAILY_GOAL_BONUS
  );
  freeDoc = applyPracticeSessionSummaryUpdate({
    classId: 'cls-fp',
    studentUid: 'stu-fp',
    displayName: 'FP',
    existingProgress: freeDoc,
    mode: 'plain',
    freePlayAnswered: 5,
    freePlayCorrect: 5,
    nowMs: may1 + 60_000,
  });
  expect(freeDoc.progression.labCredits).toBe(
    FREE_PLAY_DAILY_CREDIT_CAP + CREDIT_DAILY_GOAL_BONUS
  );

  // 4. Lapse repair (1.5x = +15), Sub-skill Mastery (+25), & Practice-Only Revision repair credits
  const skillItem = bank.items.find((it) => it.skillId);
  const siblingItems = bank.items.filter((it) => it.skillId === skillItem.skillId);
  let bonusDoc = createEmptyPracticeProgress({ classId: 'cls-bon', studentUid: 'stu-bon', displayName: 'Bon' });
  for (const sib of siblingItems) {
    bonusDoc.cards[sib.itemId] = {
      itemId: sib.itemId,
      skillId: sib.skillId,
      reps: sib.itemId === skillItem.itemId ? 1 : 2,
      intervalDays: sib.itemId === skillItem.itemId ? 1 : 5,
      ease: 2.3,
      dueAtMs: sib.itemId === skillItem.itemId ? may1 - 1000 : may1 + 5 * DAY_MS,
      lastReviewedAtMs: may1 - DAY_MS,
      lastCorrect: sib.itemId === skillItem.itemId ? false : true,
      lapses: sib.itemId === skillItem.itemId ? 1 : 0,
      totalAttempts: 1,
      totalCorrect: sib.itemId === skillItem.itemId ? 0 : 1,
    };
  }
  // Repair the lapsed sibling; reps 1 + correct schedules >= 1 day, or master when reps>=2 & interval>=3
  const repairRes = applyPracticeReviewUpdate({
    classId: 'cls-bon',
    studentUid: 'stu-bon',
    displayName: 'Bon',
    existingProgress: bonusDoc,
    item: skillItem,
    isCorrect: true,
    nowMs: may1,
    bank,
  });
  expect(repairRes.progressionDelta.repairedLapse).toBe(true);
  expect(repairRes.progressionDelta.creditsEarned).toBeGreaterThanOrEqual(CREDIT_REPAIR_BONUS_CORRECT);

  // Now set skillItem to reps=1, interval=1, due now, clean (not lapsed), answer correctly -> reaches reps=2, interval=3 -> Mastered (+25)
  const masteryDoc = createEmptyPracticeProgress({ classId: 'cls-mast', studentUid: 'stu-mast', displayName: 'Mast' });
  for (const sib of siblingItems) {
    masteryDoc.cards[sib.itemId] = {
      itemId: sib.itemId,
      skillId: sib.skillId,
      reps: sib.itemId === skillItem.itemId ? 1 : 2,
      intervalDays: sib.itemId === skillItem.itemId ? 1 : 5,
      ease: 2.3,
      dueAtMs: sib.itemId === skillItem.itemId ? may1 - 1000 : may1 + 5 * DAY_MS,
      lastReviewedAtMs: may1 - DAY_MS,
      lastCorrect: true,
      lapses: 0,
      totalAttempts: 1,
      totalCorrect: 1,
    };
  }
  const mastRes = applyPracticeReviewUpdate({
    classId: 'cls-mast',
    studentUid: 'stu-mast',
    displayName: 'Mast',
    existingProgress: masteryDoc,
    item: skillItem,
    isCorrect: true,
    nowMs: may1,
    bank,
  });
  expect(mastRes.progressionDelta.newlyMasteredSkillId).toBe(skillItem.skillId);
  expect(mastRes.progressionDelta.creditsEarned).toBe(CREDIT_SCHEDULED_CORRECT + CREDIT_SUBSKILL_MASTERED);

  const revCreditsRes = applyRevisionRepairCredits({
    classId: 'cls-mast',
    studentUid: 'stu-mast',
    displayName: 'Mast',
    existingProgress: mastRes.progress,
    repairedCorrectCount: 3,
    nowMs: may1,
  });
  expect(revCreditsRes.creditsEarned).toBe(3 * CREDIT_REPAIR_BONUS_CORRECT);
  expect(revCreditsRes.progress.scienceStats.totalAnswered).toBe(mastRes.progress.scienceStats.totalAnswered);

  // 5. Unlock, Equip & Catalog Milestone Evaluator
  const failUnlock = applyProgressionUnlock({
    classId: 'cls-mast',
    studentUid: 'stu-mast',
    displayName: 'Mast',
    existingProgress: revCreditsRes.progress,
    unlockId: 'avatar:quantum-cat',
    costCredits: 200,
    equipSlot: 'avatar',
    equipValue: 'quantum-cat',
  });
  expect(failUnlock.ok).toBe(false);

  const richProg = {
    ...revCreditsRes.progress,
    progression: { ...revCreditsRes.progress.progression, labCredits: 220, lifetimeCredits: 220 },
  };
  const okUnlock = applyProgressionUnlock({
    classId: 'cls-mast',
    studentUid: 'stu-mast',
    displayName: 'Mast',
    existingProgress: richProg,
    unlockId: 'theme:synthwave',
    costCredits: 60,
    equipSlot: 'theme',
    equipValue: 'synthwave',
  });
  expect(okUnlock.ok).toBe(true);
  expect(okUnlock.progress.progression.labCredits).toBe(160);
  expect(okUnlock.progress.progression.lifetimeCredits).toBe(220);
  expect(okUnlock.progress.progression.equippedThemeId).toBe('synthwave');
  expect(okUnlock.progress.progression.unlockedIds).toContain('theme:synthwave');

  const equippedTrack = applyProgressionEquip({
    classId: 'cls-mast',
    studentUid: 'stu-mast',
    displayName: 'Mast',
    existingProgress: okUnlock.progress,
    slot: 'track',
    value: 'quick-drill',
  });
  expect(equippedTrack.ok).toBe(true);
  expect(equippedTrack.progress.progression.equippedTrackId).toBe('quick-drill');

  const mockScLessons = [
    { lessonNumber: 4, totalSubSkills: 2, masteredSubSkills: 2 },
  ];
  const gamEval = evaluateGamificationState({
    progressDoc: equippedTrack.progress,
    scLessons: mockScLessons,
    nowMs: may1,
  });
  expect(gamEval.earnedMilestoneIds).toContain('avatar:radioactive');
  expect(gamEval.earnedMilestoneIds).toContain('badge:lesson-ace');
  const synced = syncEarnedMilestoneUnlocks({
    classId: 'cls-mast',
    studentUid: 'stu-mast',
    displayName: 'Mast',
    existingProgress: equippedTrack.progress,
    earnedIds: gamEval.earnedMilestoneIds,
  });
  expect(synced.newlyUnlockedIds).toContain('avatar:radioactive');
  expect(synced.progress.progression.unlockedIds).toContain('avatar:radioactive');
});

test('Phase 3 E2E: Desk & rail habit indicators, Plain Practice progress & celebrations, Lab Locker unlock/equip, and Element Synthesis Grid jump', async ({ page, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const bank = createSharedPracticeBank();
  const targetMcq = {
    itemId: 'custom_p3_mcq',
    skillId: bank.microSkills[0].skillId,
    tier: 1,
    kind: 'static_mcq',
    prompt: 'Which subatomic particle carries a positive charge?',
    options: ['Proton', 'Neutron', 'Electron'],
    correctOptionIndex: 0,
  };

  const initialNowMs = Date.UTC(2026, 4, 4, 2, 0, 0); // Mon 2026-05-04 12:00 AEST
  const todayKey = toDayKey(initialNowMs);
  const yesterdayKey = toDayKey(initialNowMs - DAY_MS);
  const studentEmail = 'noah-p3@pilot.test';
  const studentUid = `uid-${shaHex(studentEmail).slice(0, 12)}`;
  const studentUser = {
    uid: studentUid,
    email: studentEmail,
    emailVerified: true,
    displayName: 'Noah K.',
    providerData: [],
  };
  const ownerUser = {
    uid: 'owner-uid',
    email: 'jackhughes.h@gmail.com',
    emailVerified: true,
    displayName: 'Mr Hughes',
    providerData: [],
  };

  const seededProgress = createEmptyPracticeProgress({
    classId: 'cls-p3',
    studentUid,
    displayName: 'Noah K.',
  });
  seededProgress.dailyActivity = { [yesterdayKey]: 8, [todayKey]: 7 };
  seededProgress.scienceStats = {
    totalAnswered: 15,
    totalCorrect: 13,
    plainAnswered: 15,
    plainCorrect: 13,
    gameAnswered: 0,
    gameCorrect: 0,
    activeDaysCount: 2,
    lastActiveDayKey: todayKey,
  };
  seededProgress.progression = {
    ...createDefaultProgression(),
    labCredits: 95,
    lifetimeCredits: 195,
    dailyGoalDays: 1,
    streakShields: 1,
    lastDailyBonusDayKey: yesterdayKey,
  };
  // Seed a lapsed MCQ item so it is guaranteed to queue first for repair + hitting 8/8 goal
  seededProgress.cards[targetMcq.itemId] = {
    itemId: targetMcq.itemId,
    skillId: targetMcq.skillId,
    reps: 0,
    intervalDays: 0,
    ease: 2.3,
    dueAtMs: initialNowMs - 5_000,
    lastReviewedAtMs: initialNowMs - DAY_MS,
    lastDayKey: yesterdayKey,
    lastCorrect: false,
    lapses: 1,
    totalAttempts: 1,
    totalCorrect: 0,
    plainAttempts: 1,
    plainCorrect: 0,
    gameAttempts: 0,
    gameCorrect: 0,
    lastPrompt: targetMcq.prompt,
    lastAnswerDisplay: 'Neutron',
    lastExpectedDisplay: 'Proton',
  };

  const harness = createVirtualFirebaseHarness({ initialNowMs });
  harness.applyOps(ownerUser, [
    {
      type: 'set',
      path: 'classes/cls-p3',
      data: {
        classId: 'cls-p3',
        name: '8C Phase 3',
        teacherUid: 'owner-uid',
        unitId: 'elements-and-compounds',
      },
    },
    {
      type: 'update',
      path: 'classMemberships/cls-p3__' + studentUid,
      data: {
        classId: 'cls-p3',
        studentUid,
        role: 'student',
        status: 'active',
        displayName: 'Noah K.',
      },
    },
    {
      type: 'set',
      path: 'classes/cls-p3/practiceConfig/settings',
      data: {
        classId: 'cls-p3',
        enabled: true,
        enabledSkillIds: bank.microSkills.map((s) => s.skillId),
        customItems: [targetMcq],
        updatedByUid: 'owner-uid',
      },
    },
  ]);
  harness.applyOps(studentUser, [
    {
      type: 'set',
      path: `classes/cls-p3/practiceProgress/${studentUid}`,
      data: seededProgress,
    },
  ]);

  await mountVirtualFirebase(page, harness, studentUser);
  await page.goto('/my-classes.html');

  // 1. Left-rail habit indicators show 7/8 daily goal, shield & credits (habit bar is mobile-only on desktop)
  await expect(page.locator('[data-portal-habit-strip]')).toContainText('Today: 7/8');
  await expect(page.locator('[data-portal-shields]')).toContainText('1/2');
  await expect(page.locator('[data-rail-locker-badge]')).toContainText('95');
  await expect(page.locator('[data-desk-habit-bar]')).toBeHidden();

  // 2. Start Plain Practice, verify session progress bar + sound mute toggle + answer lapsed card to hit 8/8 goal
  await page.locator('[data-focus-start-plain]').click();
  await expect(page.locator('[data-sp-active-mode="plain"]')).toBeVisible();
  await expect(page.locator('[data-sp-session-progress]')).toBeVisible();
  await expect(page.locator('[data-sp-session-progress-label]')).toContainText('Question 1 of');

  const sfxBtn = page.locator('[data-sp-toggle-sfx]');
  await expect(sfxBtn).toHaveAttribute('aria-pressed', 'true');
  await sfxBtn.click();
  await expect(sfxBtn).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('soc_practice_sfx_muted'))).toBe('1');
  await sfxBtn.click();
  await expect(sfxBtn).toHaveAttribute('aria-pressed', 'true');

  const correctLabel = targetMcq.options[targetMcq.correctOptionIndex];
  await page.locator('.ft-mcq-option', { hasText: correctLabel }).first().click();
  await page.locator('#sp-check-btn').click();
  await expect(page.locator('[data-sp-feedback]')).toContainText('Correct!');

  await page.locator('#sp-exit-session-btn').click();
  const celebrations = page.locator('[data-sp-celebrations]');
  await expect(celebrations).toBeVisible();
  await expect(celebrations.locator('[data-sp-credits-highlight]')).toContainText('+55 Lab Credits');
  await expect(celebrations.locator('.sp-achievement-ledger')).toContainText('Daily Study Goal Complete!');
  await expect(celebrations.locator('.sp-achievement-ledger')).toContainText('Comeback!');

  // 3. Open Lab Locker from Summary, verify credits (95 + 55 = 150), unlock Synthwave theme (60), close
  await page.locator('[data-sp-open-locker]').first().click();
  const lockerDlg = page.locator('dialog.sp-locker-dialog');
  await expect(lockerDlg).toHaveJSProperty('open', true);
  await expect(lockerDlg.locator('[data-sp-locker-credits]')).toContainText('150 Credits');

  await lockerDlg.locator('[data-sp-locker-tab="themes"]').click();
  await lockerDlg.locator('[data-sp-unlock-item="theme:synthwave"]').click();
  await expect(lockerDlg.locator('[data-sp-locker-credits]')).toContainText('90 Credits');
  await expect(lockerDlg.locator('[data-sp-locker-item="synthwave"]')).toContainText('Equipped');

  // Verify expanded 14-track Soundtracks tab and in-Locker audio preview toggle
  await lockerDlg.locator('[data-sp-locker-tab="tracks"]').click();
  await expect(lockerDlg.locator('[data-sp-locker-panel="tracks"] [data-sp-locker-item]')).toHaveCount(14);
  await expect(lockerDlg.locator('[data-sp-preview-track]')).toHaveCount(13);
  const korobeinikiPreview = lockerDlg.locator('[data-sp-preview-track="korobeiniki"]');
  await expect(korobeinikiPreview).toHaveAttribute('aria-pressed', 'false');
  await korobeinikiPreview.click();
  await expect(lockerDlg.locator('[data-sp-preview-track="korobeiniki"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(lockerDlg.locator('[data-sp-preview-track="korobeiniki"]')).toContainText('Stop');
  await lockerDlg.locator('[data-sp-preview-track="korobeiniki"]').click();
  await expect(lockerDlg.locator('[data-sp-preview-track="korobeiniki"]')).toHaveAttribute('aria-pressed', 'false');
  await lockerDlg.locator('[data-sp-preview-track="can-can-blitz"]').click();
  await expect(lockerDlg.locator('[data-sp-preview-track="can-can-blitz"]')).toHaveAttribute('aria-pressed', 'true');

  await lockerDlg.getByRole('button', { name: 'Close' }).click();
  await expect(lockerDlg).toHaveJSProperty('open', false);

  // 4. Mastery & Review -> Element Synthesis Grid click expands closed lesson and highlights target SC card
  await page.locator('[data-student-tab="mastery"]').click();
  await expect(page.locator('[data-sp-element-grid]')).toBeVisible();
  await expect(page.locator('[data-sp-tile-sc="lesson-5::sc-1"]')).toContainText('E = mc²');
  await expect(page.locator('[data-sp-element-grid]')).not.toContainText('<sup>');
  await expect(page.locator('[data-sp-element-grid]')).not.toContainText('mc^2');
  const l6Group = page.locator('[data-sp-lesson-group="lesson-6"]');
  if ((await l6Group.getAttribute('open')) !== null) {
    await l6Group.locator('summary').click();
  }
  await expect(l6Group).not.toHaveAttribute('open', '');
  await page.locator('[data-sp-tile-sc="lesson-6::sc-1"]').click();
  await expect(l6Group).toHaveAttribute('open', '');
  await expect(page.locator('[data-sp-sc-card="lesson-6::sc-1"]')).toHaveClass(/is-highlighted/);

  // 5. Reload Desk -> Daily Goal 8/8 & updated Lab Credits (90) persisted cleanly in left rail
  await page.reload();
  await expect(page.locator('[data-portal-habit-strip]')).toContainText('8/8');
  await expect(page.locator('[data-portal-habit-strip]')).toContainText('Daily goal met!');
  await expect(page.locator('[data-rail-locker-badge]')).toContainText('90');
});

test('Phase 4 engine helpers: ISO week keys, Class Reactor summary, Consistency Club & idempotent lesson activity credit', () => {
  // 1. ISO week key aligns Mon–Sun in Australia/Melbourne & handles year boundary
  expect(getMelbourneIsoWeekKey('2026-06-08')).toBe('2026-W24'); // Monday
  expect(getMelbourneIsoWeekKey('2026-06-14')).toBe('2026-W24'); // Sunday
  expect(getMelbourneIsoWeekKey('2026-06-15')).toBe('2026-W25'); // Next Monday
  expect(getMelbourneIsoWeekKey('2026-12-28')).toBe('2026-W53');
  expect(getMelbourneIsoWeekKey('2027-01-03')).toBe('2026-W53');
  expect(getMelbourneIsoWeekKey('2027-01-04')).toBe('2027-W01');

  // 2. sanitizeClassGoal clamps bounds & reward length
  expect(sanitizeClassGoal(null)).toEqual(DEFAULT_CLASS_GOAL);
  expect(sanitizeClassGoal({ enabled: true, targetReviews: 5, rewardLabel: '  Trivia   ' })).toEqual({
    enabled: true,
    targetReviews: 20,
    rewardLabel: 'Trivia',
  });
  expect(sanitizeClassGoal({ enabled: 1, targetReviews: 99999, rewardLabel: 'a'.repeat(100) })).toEqual({
    enabled: true,
    targetReviews: 5000,
    rewardLabel: 'a'.repeat(80),
  });

  // 3. computeWeeklyStudentContrib & summarizeClassReactor
  const nowMs = Date.UTC(2026, 5, 11, 2, 0, 0); // 2026-06-11 Thu Melbourne (W24)
  const docA = createEmptyPracticeProgress({ classId: 'cls-1', studentUid: 'stu-a', displayName: 'Alex' });
  docA.dailyActivity = {
    '2026-06-07': 20, // Previous week Sun (excluded)
    '2026-06-08': 9,  // Mon (+1 goal)
    '2026-06-09': 8,  // Tue (+1 goal)
    '2026-06-10': 4,  // Wed
    '2026-06-11': 10, // Thu (+1 goal)
  };
  const contribA = computeWeeklyStudentContrib({ progressDoc: docA, nowMs });
  expect(contribA).toEqual({ weekKey: '2026-W24', reviewCount: 31, dailyGoalsHit: 3 });

  const summary = summarizeClassReactor({
    classGoal: { enabled: true, targetReviews: 50, rewardLabel: '5-min Trivia' },
    contribDocs: [
      { studentUid: 'stu-a', weekKey: '2026-W24', reviewCount: 31, dailyGoalsHit: 3 },
      { studentUid: 'stu-b', weekKey: '2026-W24', reviewCount: 25, dailyGoalsHit: 2 },
      { studentUid: 'stu-c', weekKey: '2026-W23', reviewCount: 99, dailyGoalsHit: 5 }, // Stale week ignored
    ],
    weekKey: '2026-W24',
    currentStudentUid: 'stu-a',
  });
  expect(summary).toEqual({
    enabled: true,
    weekKey: '2026-W24',
    targetReviews: 50,
    rewardLabel: '5-min Trivia',
    totalReviews: 56,
    pct: 100,
    goalMet: true,
    contributorCount: 2,
    myContribution: 31,
    myDailyGoalsHit: 3,
  });

  // 4. computeConsistencyClub sorts 4+ active-day students by activeDaysThisWeek desc then todayCount desc
  const docB = createEmptyPracticeProgress({ classId: 'cls-1', studentUid: 'stu-b', displayName: 'Blair' });
  docB.dailyActivity = { '2026-06-08': 5, '2026-06-09': 5, '2026-06-10': 5, '2026-06-11': 12 }; // 4 days, today=12
  const docC = createEmptyPracticeProgress({ classId: 'cls-1', studentUid: 'stu-c', displayName: 'Casey' });
  docC.dailyActivity = { '2026-06-08': 5, '2026-06-09': 5, '2026-06-10': 5 }; // 3 days (<4 excluded)
  const club = computeConsistencyClub({
    studentEntries: [
      { studentUid: 'stu-a', displayName: 'Alex', progressDoc: docA },
      { studentUid: 'stu-b', displayName: 'Blair', progressDoc: docB },
      { studentUid: 'stu-c', displayName: 'Casey', progressDoc: docC },
    ],
    nowMs,
  });
  expect(club.map((m) => m.studentUid)).toEqual(['stu-b', 'stu-a']);
  expect(Object.keys(club[0])).not.toContain('accuracyPct');

  // 5. applyLessonActivityCredit awards +10 once, triggers 8/8 daily goal bonus, and blocks duplicates
  const baseDoc = createEmptyPracticeProgress({ classId: 'cls-1', studentUid: 'stu-a', displayName: 'Alex' });
  baseDoc.dailyActivity['2026-06-11'] = DEFAULT_DAILY_GOAL - 1;
  const firstAward = applyLessonActivityCredit({
    existingProgress: baseDoc,
    classId: 'cls-1',
    studentUid: 'stu-a',
    lessonId: 'lesson-2',
    activityId: 'l2-atom-sea',
    nowMs,
  });
  expect(firstAward.awarded).toBe(true);
  expect(firstAward.dailyGoalJustCompleted).toBe(true);
  expect(firstAward.creditsEarned).toBe(CREDIT_LESSON_ACTIVITY + CREDIT_DAILY_GOAL_BONUS);
  expect(firstAward.progress.dailyActivity['2026-06-11']).toBe(DEFAULT_DAILY_GOAL);
  expect(firstAward.progress.progression.unlockedIds).toContain('act:lesson-2:l2-atom-sea');

  const secondAward = applyLessonActivityCredit({
    existingProgress: firstAward.progress,
    classId: 'cls-1',
    studentUid: 'stu-a',
    lessonId: 'lesson-2',
    activityId: 'l2-atom-sea',
    nowMs,
  });
  expect(secondAward.awarded).toBe(false);
  expect(secondAward.reason).toBe('already_awarded');
  expect(secondAward.creditsEarned).toBe(0);
});

test('Phase 4 E2E: Weekly Class Reactor teacher config preserves skills, Consistency Club & student Desk progress @core', async ({
  browser,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const initialNowMs = Date.UTC(2026, 5, 11, 2, 0, 0);
  const todayKey = toDayKey(initialNowMs);
  const bank = createSharedPracticeBank();
  const targetMcq = {
    itemId: 'custom_p4_reactor_mcq',
    skillId: bank.microSkills[0].skillId,
    tier: 1,
    kind: 'static_mcq',
    prompt: 'Which subatomic particle carries a positive charge?',
    options: ['Proton', 'Neutron', 'Electron'],
    correctOptionIndex: 0,
  };

  const ownerUser = {
    uid: 'owner-uid',
    email: 'jackhughes.h@gmail.com',
    emailVerified: true,
    displayName: 'Mr Hughes',
    providerData: [],
  };
  const studentEmail = 'reactor-stu@pilot.test';
  const studentUid = `uid-${shaHex(studentEmail).slice(0, 12)}`;
  const studentUser = {
    uid: studentUid,
    email: studentEmail,
    emailVerified: true,
    displayName: 'Mia L.',
    providerData: [],
  };
  const peerUid = 'uid-peer-club';
  const peerProgress = createEmptyPracticeProgress({
    classId: 'cls-p4-reactor',
    studentUid: peerUid,
    displayName: 'Zoe Club',
  });
  peerProgress.dailyActivity = {
    '2026-06-08': 8,
    '2026-06-09': 8,
    '2026-06-10': 8,
    [todayKey]: 9,
  };

  const harness = createVirtualFirebaseHarness({ initialNowMs });
  harness.applyOps(ownerUser, [
    {
      type: 'set',
      path: 'classes/cls-p4-reactor',
      data: {
        classId: 'cls-p4-reactor',
        name: '8D Reactor Lab',
        teacherUid: 'owner-uid',
        unitId: 'elements-and-compounds',
      },
    },
    {
      type: 'update',
      path: 'classMemberships/cls-p4-reactor__' + studentUid,
      data: {
        classId: 'cls-p4-reactor',
        studentUid,
        role: 'student',
        status: 'active',
        displayName: 'Mia L.',
      },
    },
    {
      type: 'update',
      path: 'classMemberships/cls-p4-reactor__' + peerUid,
      data: {
        classId: 'cls-p4-reactor',
        studentUid: peerUid,
        role: 'student',
        status: 'active',
        displayName: 'Zoe Club',
      },
    },
    {
      type: 'set',
      path: 'classes/cls-p4-reactor/practiceConfig/settings',
      data: {
        classId: 'cls-p4-reactor',
        enabled: true,
        enabledSkillIds: [targetMcq.skillId],
        customItems: [targetMcq],
        updatedByUid: 'owner-uid',
      },
    },
  ]);
  harness.applyOps(
    { uid: peerUid, email: 'zoe@pilot.test', emailVerified: true, displayName: 'Zoe Club' },
    [
      {
        type: 'set',
        path: `classes/cls-p4-reactor/practiceProgress/${peerUid}`,
        data: peerProgress,
      },
      {
        type: 'set',
        path: `classes/cls-p4-reactor/practiceGoalContrib/${peerUid}`,
        data: {
          classId: 'cls-p4-reactor',
          studentUid: peerUid,
          weekKey: getMelbourneIsoWeekKey(initialNowMs),
          reviewCount: 20,
          dailyGoalsHit: 1,
          updatedAt: initialNowMs,
        },
      },
      {
        type: 'update',
        path: `classes/cls-p4-reactor/practiceGoalContrib/${peerUid}`,
        data: {
          reviewCount: 33,
          dailyGoalsHit: 2,
          updatedAt: initialNowMs + 60_000,
        },
      },
    ]
  );

  const studentProgress = createEmptyPracticeProgress({
    classId: 'cls-p4-reactor',
    studentUid,
    displayName: 'Mia L.',
  });
  studentProgress.cards[targetMcq.itemId] = {
    itemId: targetMcq.itemId,
    skillId: targetMcq.skillId,
    reps: 0,
    intervalDays: 0,
    ease: 2.3,
    dueAtMs: initialNowMs - 5_000,
    lastReviewedAtMs: initialNowMs - DAY_MS,
    lastDayKey: toDayKey(initialNowMs - DAY_MS),
    lastCorrect: false,
    lapses: 1,
    totalAttempts: 1,
    totalCorrect: 0,
    plainAttempts: 1,
    plainCorrect: 0,
    gameAttempts: 0,
    gameCorrect: 0,
    lastPrompt: targetMcq.prompt,
    lastAnswerDisplay: 'Neutron',
    lastExpectedDisplay: 'Proton',
  };
  harness.applyOps(studentUser, [
    {
      type: 'set',
      path: `classes/cls-p4-reactor/practiceProgress/${studentUid}`,
      data: studentProgress,
    },
  ]);

  const teacherCtx = await browser.newContext({ baseURL });
  const studentCtx = await browser.newContext({ baseURL });
  await Promise.all([
    mountVirtualFirebaseContext(teacherCtx, harness, ownerUser),
    mountVirtualFirebaseContext(studentCtx, harness, studentUser),
  ]);
  const teacherPage = await teacherCtx.newPage();
  const studentPage = await studentCtx.newPage();

  try {
    // 1. Teacher sees Consistency Club in Practice Insights, then enables Weekly Class Reactor in Question Bank -> Class Settings
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('[data-teacher-tab="practice-insights"]').click();
    await expect(teacherPage.locator('[data-sp-consistency-club]')).toContainText('Zoe Club');
    await expect(teacherPage.locator('[data-sp-consistency-club]')).toContainText('4/7 days');
    await expect(teacherPage.locator('[data-sp-teacher-reactor-setup]')).toBeVisible();

    await teacherPage.locator('[data-sp-open-reactor-settings]').click();
    await teacherPage.locator('[data-sp-goal-enabled]').check();
    await teacherPage.locator('[data-sp-goal-target]').fill('200');
    await teacherPage.locator('[data-sp-goal-reward]').fill('Trivia Friday');
    await teacherPage.locator('#sp-save-goal-btn').click();
    await expect(teacherPage.locator('[data-teacher-bank-settings] .pilot-status-msg')).toContainText(/saved/i);

    const savedCfg = harness.getState().subDocs.get('classes/cls-p4-reactor/practiceConfig/settings');
    expect(savedCfg.classGoal).toEqual({
      enabled: true,
      targetReviews: 200,
      rewardLabel: 'Trivia Friday',
    });
    expect(savedCfg.enabledSkillIds).toEqual([targetMcq.skillId]);

    await teacherPage.locator('[data-sp-teacher-tab="student"]').click();
    await expect(teacherPage.locator('[data-sp-teacher-reactor]')).toContainText('33 / 200');

    // 2. Student opens Today's Desk, sees [data-class-reactor], checks Mastery grid, and finishes a review
    await studentPage.goto('/my-classes.html');
    const reactor = studentPage.locator('[data-class-reactor]');
    await expect(reactor).toBeVisible();
    await expect(reactor).toContainText('33 / 200');
    await expect(reactor).toContainText('Trivia Friday');
    await expect(reactor).not.toContainText('Zoe Club');
    await expect(studentPage.locator('[data-desk-synthesis-shortcut]')).toHaveCount(0);
    await studentPage.locator('[data-student-tab="mastery"]').click();
    await expect(studentPage.locator('[data-sp-element-grid]')).toBeVisible();
    await studentPage.locator('[data-student-tab="overview"]').click();

    await studentPage.locator('[data-focus-start-plain]').click();
    await expect(studentPage.locator('[data-sp-active-mode="plain"]')).toBeVisible();
    const correctLabel = targetMcq.options[targetMcq.correctOptionIndex];
    await studentPage.locator('.ft-mcq-option', { hasText: correctLabel }).first().click();
    await studentPage.locator('#sp-check-btn').click();
    await studentPage.locator('#sp-exit-session-btn').click();

    await studentPage.locator('[data-student-tab="overview"]').click();
    await expect(studentPage.locator('[data-class-reactor]')).toContainText('34 / 200');
    await expect(studentPage.locator('[data-class-reactor]')).toContainText('Your weekly contribution: 1');

    // Reload preserves synced Class Reactor progress
    await studentPage.reload();
    await expect(studentPage.locator('[data-class-reactor]')).toContainText('34 / 200');
  } finally {
    await Promise.all([teacherCtx.close(), studentCtx.close()].map((p) => p.catch(() => {})));
  }
});

test('Phase 4.3 E2E: In-lesson interactive activity completion awards +10 Lab Credits once with subtle toast', async ({
  page,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');

  const ownerUser = {
    uid: 'owner-uid',
    email: 'jackhughes.h@gmail.com',
    emailVerified: true,
    displayName: 'Mr Hughes',
    providerData: [],
  };
  const studentEmail = 'lesson-bridge@pilot.test';
  const studentUid = `uid-${shaHex(studentEmail).slice(0, 12)}`;
  const studentUser = {
    uid: studentUid,
    email: studentEmail,
    emailVerified: true,
    displayName: 'Sam B.',
    providerData: [],
  };

  const harness = createVirtualFirebaseHarness({ initialNowMs: Date.UTC(2026, 5, 11, 2, 0, 0) });
  harness.applyOps(ownerUser, [
    {
      type: 'set',
      path: 'classes/cls-p4-l2',
      data: {
        classId: 'cls-p4-l2',
        name: '8E Lesson Bridge',
        teacherUid: 'owner-uid',
        unitId: 'elements-and-compounds',
      },
    },
    {
      type: 'update',
      path: 'classMemberships/cls-p4-l2__' + studentUid,
      data: {
        classId: 'cls-p4-l2',
        studentUid,
        role: 'student',
        status: 'active',
        displayName: 'Sam B.',
      },
    },
    {
      type: 'set',
      path: 'classes/cls-p4-l2/assignments/asg-l2',
      data: {
        assignmentId: 'asg-l2',
        classId: 'cls-p4-l2',
        teacherUid: 'owner-uid',
        resourceVisibility: 'public',
        unitId: 'elements-and-compounds',
        resourceId: 'lesson-2',
        status: 'active',
      },
    },
  ]);

  await mountVirtualFirebase(page, harness, studentUser);
  await page.goto('/elements-and-compounds/inside-the-atom.html?classId=cls-p4-l2&assignmentId=asg-l2');

  // Advance to Slide 05 (Build the Atom & Release the Sea of Electrons) and complete l2-atom-sea
  const atomSlide = page.locator('section[data-slide-id="build-the-atom-sea-of-electrons"]');
  while (!(await atomSlide.evaluate((el) => el.classList.contains('is-active')))) {
    await page.locator('#proj-next-slide').click();
  }
  await atomSlide.locator('[data-sea-preset="2:2"]').click();
  await atomSlide.locator('[data-sea-release]').click();

  const toast = page.locator('[data-soc-activity-toast]');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('+10 Lab Credits');

  // Repeating interaction does not double-award credits
  await atomSlide.locator('[data-sea-preset="6:6"]').click();
  await atomSlide.locator('[data-sea-release]').click();
  await page.waitForTimeout(300);

  const savedProg = harness.getState().subDocs.get(`classes/cls-p4-l2/practiceProgress/${studentUid}`);
  expect(savedProg.progression.labCredits).toBe(CREDIT_LESSON_ACTIVITY);
  expect(savedProg.progression.unlockedIds).toContain('act:lesson-2:l2-atom-sea');
});

test('Phase 4 fix: clonePracticeProgressBase strips stale legacy fields and hierarchical skill tree bulk toggles Lesson/SC groups', async ({
  page,
  baseURL,
}) => {
  const bank = createSharedPracticeBank();
  const legacyDoc = {
    classId: 'cls-legacy',
    studentUid: 'stu-legacy',
    displayName: 'Legacy Student',
    cards: {},
    misconceptionCounts: { 'bad-key!': 99, 'valid-misc': 2 },
    scienceStats: { totalAnswered: 5, totalCorrect: 4, deprecatedMetric: 123 },
    gameStats: { gamesPlayed: 1, bestScore: 300, deprecatedGameField: 'old' },
    recentRuns: [],
  };
  const { progress } = applyPracticeReviewUpdate({
    classId: 'cls-legacy',
    studentUid: 'stu-legacy',
    displayName: 'Legacy Student',
    existingProgress: legacyDoc,
    item: bank.items[0],
    isCorrect: true,
    nowMs: Date.UTC(2026, 5, 11, 2, 0, 0),
  });
  expect('deprecatedMetric' in progress.scienceStats).toBe(false);
  expect('deprecatedGameField' in progress.gameStats).toBe(false);
  expect('bad-key!' in progress.misconceptionCounts).toBe(false);
  expect(progress.misconceptionCounts['valid-misc']).toBe(2);

  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');

  const ownerUser = {
    uid: 'owner-uid',
    email: 'jackhughes.h@gmail.com',
    emailVerified: true,
    displayName: 'Mr Hughes',
    providerData: [],
  };
  const harness = createVirtualFirebaseHarness({ initialNowMs: Date.UTC(2026, 5, 11, 2, 0, 0) });
  harness.applyOps(ownerUser, [
    {
      type: 'set',
      path: 'classes/cls-hier',
      data: {
        classId: 'cls-hier',
        name: '8F Skill Tree',
        teacherUid: 'owner-uid',
        unitId: 'elements-and-compounds',
      },
    },
  ]);

  await mountVirtualFirebase(page, harness, ownerUser);
  await page.goto('/my-classes.html?view=teacher&tab=bank&sub=class-settings');

  const tree = page.locator('[data-sp-skill-tree]');
  await expect(tree).toBeVisible();
  const totalSkills = bank.microSkills.length;
  await expect(page.locator('[data-sp-settings-total-count]')).toContainText(`${totalSkills} / ${totalSkills} enabled`);

  // Clear all, then enable just Lesson 1 via its Lesson-level checkbox and Lesson 2 SC-1 via its SC-level checkbox
  await page.locator('[data-sp-skills-clear-all]').click();
  await expect(page.locator('[data-sp-settings-total-count]')).toContainText(`0 / ${totalSkills} enabled`);

  const l1Toggle = page.locator('[data-sp-toggle-lesson="lesson-1"]');
  await l1Toggle.check();
  await expect(l1Toggle).toBeChecked();

  const l2Toggle = page.locator('[data-sp-toggle-lesson="lesson-2"]');
  const l2Sc1Toggle = page.locator('[data-sp-toggle-sc="lesson-2::sc-1"]');
  await l2Sc1Toggle.check();
  await expect(l2Sc1Toggle).toBeChecked();
  await expect(l2Toggle).toHaveJSProperty('indeterminate', true);

  // Collapse Lesson 3 cleanly without affecting selection
  const l3Body = page.locator('[data-sp-skill-lesson="lesson-3"] .sp-skill-lesson-body');
  await page.locator('[data-sp-collapse-lesson="lesson-3"]').click();
  await expect(l3Body).toBeHidden();

  await page.locator('#sp-config-form button[type="submit"]').click();
  await expect(page.locator('[data-teacher-bank-settings] .pilot-status-msg')).toContainText(/Saved class spaced practice bank/i);

  const savedCfg = harness.getState().subDocs.get('classes/cls-hier/practiceConfig/settings');
  const expectedIds = bank.microSkills
    .filter((sk) => sk.lessonId === 'lesson-1' || (sk.lessonId === 'lesson-2' && sk.scId === 'sc-1'))
    .map((sk) => sk.skillId);
  expect(savedCfg.enabledSkillIds.sort()).toEqual(expectedIds.sort());
});

test('Plain Practice zero-scroll input fit: tall stimulus questions keep all answer inputs and Check button visible above the fold at 1280x720', async ({
  page,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');

  const nowMs = Date.UTC(2026, 5, 11, 2, 0, 0);
  const ownerUser = {
    uid: 'owner-uid',
    email: 'jackhughes.h@gmail.com',
    emailVerified: true,
    displayName: 'Mr Hughes',
    providerData: [],
  };
  const studentEmail = 'student.fit@soc.edu.au';
  const studentUid = `uid-${shaHex(studentEmail).slice(0, 12)}`;
  const studentUser = {
    uid: studentUid,
    email: studentEmail,
    emailVerified: true,
    displayName: 'Student Fit',
    providerData: [],
  };

  const tallItemIds = [
    'sp_l7_sc3_predict_clozes',
    'sp_l2_sc4_pne_param',
    'sp_l5_sc2_be_regions_clozes',
    'sp_l1_sc2_structures_clozes',
    'qb_l7_sc2_period_radius_mcq',
    'qb_l5_sc2_be_reversal_mcq',
  ];

  const harness = createVirtualFirebaseHarness({ initialNowMs: nowMs });
  harness.applyOps(ownerUser, [
    {
      type: 'set',
      path: 'classes/cls-fit',
      data: {
        classId: 'cls-fit',
        name: '8ADVSC',
        teacherUid: ownerUser.uid,
        teacherName: ownerUser.displayName,
        unitId: 'elements-and-compounds',
      },
    },
    {
      type: 'update',
      path: `classMemberships/cls-fit__${studentUid}`,
      data: {
        classId: 'cls-fit',
        studentUid,
        role: 'student',
        status: 'active',
        displayName: studentUser.displayName,
      },
    },
  ]);

  await page.setViewportSize({ width: 1280, height: 720 });
  await mountVirtualFirebase(page, harness, studentUser);

  for (const itemId of tallItemIds) {
    await page.goto(`/my-classes.html?view=student&tab=practice&reviseItems=${encodeURIComponent(itemId)}`);
    await expect(page.locator(`[data-sp-item-id="${itemId}"]`)).toBeVisible();
    await expect(page.locator('#sp-check-btn')).toBeVisible();

    const metrics = await page.evaluate(() => {
      const card = document.querySelector('.sp-inline-question-card');
      const bar = document.querySelector('[data-sp-actions-bar]');
      const checkBtn = document.querySelector('#sp-check-btn');
      const controls = Array.from(
        document.querySelectorAll(
          '.sp-inline-question-card input[type="text"], .sp-inline-question-card .ft-mcq-option'
        )
      );
      const barRect = bar?.getBoundingClientRect() || null;
      const checkRect = checkBtn?.getBoundingClientRect() || null;
      const cardRect = card?.getBoundingClientRect() || null;
      const controlRects = controls.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          height: Math.round(r.height),
        };
      });
      return {
        innerHeight: window.innerHeight,
        scrollY: window.scrollY,
        cardBottom: cardRect ? Math.round(cardRect.bottom) : 0,
        barTop: barRect ? Math.round(barRect.top) : 0,
        barBottom: barRect ? Math.round(barRect.bottom) : 0,
        checkBottom: checkRect ? Math.round(checkRect.bottom) : 0,
        controlCount: controlRects.length,
        maxControlBottom: controlRects.reduce((m, r) => Math.max(m, r.bottom), 0),
        minControlTop: controlRects.reduce((m, r) => Math.min(m, r.top), Infinity),
        controlRects,
      };
    });

    expect(metrics.controlCount, `${itemId} should render interactive controls`).toBeGreaterThan(0);
    expect(
      metrics.maxControlBottom,
      `${itemId} inputs must fit above sticky bar (${JSON.stringify(metrics)})`
    ).toBeLessThanOrEqual(metrics.barTop + 1);
    expect(
      metrics.maxControlBottom,
      `${itemId} inputs must fit inside 1280x720 viewport without scrolling (${JSON.stringify(metrics)})`
    ).toBeLessThanOrEqual(metrics.innerHeight);
    expect(
      metrics.checkBottom,
      `${itemId} Check button must fit inside 1280x720 viewport (${JSON.stringify(metrics)})`
    ).toBeLessThanOrEqual(metrics.innerHeight + 1);
  }
});

test('Science Arcade unified audio controls: topbar SFX/Music toggles, M hotkey persistence, and zero legacy per-game mute buttons across all 9 plugins', async ({
  page,
}) => {
  const sourceBase = 'http://127.0.0.1:4174';
  await page.route('https://www.gstatic.com/**', (route) => route.abort());
  await page.route('**/assets/my-classes.js', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.goto(`${sourceBase}/my-classes.html`, { waitUntil: 'domcontentloaded' });

  const result = await page.evaluate(async () => {
    const { ARCADE_GAMES, loadArcadeGamePlugin } = await import('/assets/games/registry.js');
    const { createArcadeHost } = await import('/assets/srs-arcade-host.js');

    localStorage.removeItem('soc_practice_sfx_muted');
    localStorage.removeItem('soc_arcade_music_muted');

    const root = document.createElement('div');
    document.body.appendChild(root);

    const legacySelector =
      '[data-ms-mute], [data-tt-mute], [data-tt-music], [data-it-mute], [data-si-mute], [data-pm-mute], [data-pg-mute], [data-sc-mute], [data-bk-mute]';
    const perGameChecks = [];
    let sfxButtonToggleWorked = false;
    let mHotkeyToggleWorked = false;

    for (const meta of ARCADE_GAMES) {
      root.innerHTML = '';
      const plugin = await loadArcadeGamePlugin(meta.id);
      const host = createArcadeHost({
        mountEl: root,
        gamePlugin: plugin,
        bank: { items: [], microSkills: [] },
        studentUid: 'stu-audio',
        cls: { id: 'cls-audio', displayName: 'Audio Test' },
        getProgress: () => null,
        setProgress: () => {},
        getNowMs: () => Date.now(),
        io: {},
        isSandbox: true,
      });

      const sfxBtn = root.querySelector('[data-sp-arcade-sfx]');
      const musicBtn = root.querySelector('[data-sp-arcade-music]');
      const legacyCount = root.querySelectorAll(legacySelector).length;

      if (meta.id === 'tetris' && sfxBtn) {
        sfxBtn.click();
        const mutedAfterClick = localStorage.getItem('soc_practice_sfx_muted') === '1';
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
        const unmutedAfterM = localStorage.getItem('soc_practice_sfx_muted') === '0';
        sfxButtonToggleWorked = mutedAfterClick;
        mHotkeyToggleWorked = unmutedAfterM;
      }

      perGameChecks.push({
        id: meta.id,
        hasSfxBtn: Boolean(sfxBtn),
        hasMusicBtn: Boolean(musicBtn),
        legacyCount,
      });
      host.destroy();
    }

    root.remove();
    return { perGameChecks, sfxButtonToggleWorked, mHotkeyToggleWorked };
  });

  expect(result.perGameChecks).toHaveLength(9);
  for (const check of result.perGameChecks) {
    expect(check.hasSfxBtn, `${check.id} has unified topbar SFX toggle`).toBe(true);
    expect(check.hasMusicBtn, `${check.id} has unified topbar Music toggle`).toBe(true);
    expect(check.legacyCount, `${check.id} has zero legacy per-game mute buttons`).toBe(0);
  }
  expect(result.sfxButtonToggleWorked).toBe(true);
  expect(result.mHotkeyToggleWorked).toBe(true);
});




