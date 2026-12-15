import { test, expect } from '@playwright/test';
import {
  DAY_MS,
  toDayKey,
  createSharedPracticeBank,
  scheduleCardReview,
  applyPracticeReviewUpdate,
  applyPracticeSessionSummaryUpdate,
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
} from '../assets/spaced-practice-engine.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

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
    await teacherPage.locator('[data-teacher-tab="bank"]').click();
    await teacherPage.locator('[data-bank-subtab="class-settings"]').click();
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

    // Add a custom MCQ to the focused skill
    await teacherPage.locator('#sp-custom-skill').selectOption('l5-fission-fusion');
    await teacherPage.locator('#sp-custom-prompt').fill('Which nuclear reaction splits a heavy Uranium-235 nucleus?');
    await teacherPage.locator('#sp-custom-opt0').fill('Nuclear fission');
    await teacherPage.locator('#sp-custom-opt1').fill('Nuclear fusion');
    await teacherPage.locator('#sp-add-custom-item-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText('Added custom question');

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
    await answerActiveCard(device1Page, true);
    await expect(device1Page.locator('[data-sp-feedback]')).toContainText('Due again in 1 day');

    // Advance to item 2 and answer it correctly too
    await device1Page.locator('#sp-next-btn').click();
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
