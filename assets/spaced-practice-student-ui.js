/**
 * Phase 5: Student Spaced Practice UI
 *
 * Provides two paths backed by the exact same shared question bank & Firestore scheduler:
 *  1. Plain Practice — calm, untimed retrieval with immediate explanations & next review dates,
 *     switching to schedule-safe random Free Play when all due/new cards are caught up.
 *  2. Science Arcade — plug-in games fed one question at a time in strict study-need order
 *     (lapses -> due -> new), seamlessly overflowing into random Free Play without mutating
 *     SM-2 schedules or science accuracy.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  buildDueQueue,
  createPracticeFeeder,
  buildMissedRevisionQueue,
  buildReviewedQuestionsList,
  reconstructReviewedTurn,
  evaluatePracticeResponse,
  summarizeStudentPractice,
  computeScProgression,
  formatNextReviewLabel,
  toDayKey,
} from './spaced-practice-engine.js';
import {
  getPracticeNowMs,
  loadPracticeWorkspaceForStudent,
  recordPracticeReview,
  recordPracticeSessionSummary,
} from './spaced-practice-service.js';
import {
  renderInteractiveStimulus,
  wireStimulusFallbacks,
} from './question-stimulus-renderer.js';
import { openPeriodicTableModal } from './periodic-table-modal.js';
import { ARCADE_GAMES, DEFAULT_GAME_ID, getArcadeGame } from './games/registry.js';
import { createArcadeHost } from './srs-arcade-host.js';
import {
  normalizeFieldResultsMap,
  getReasonBadgeMeta,
  validateDraftAnswer,
  renderQuestionCardBody,
  wireQuestionCardInputs,
} from './srs-question-terminal.js';

const PLAIN_SESSION_LIMIT = 8;

const DEFAULT_ADAPTER = {
  isSandbox: false,
  getNowMs: (uid) => getPracticeNowMs(uid),
  loadWorkspace: (classId, uid) => loadPracticeWorkspaceForStudent(classId, uid),
  recordReview: (args) => recordPracticeReview(args),
  recordSessionSummary: (args) => recordPracticeSessionSummary(args),
  onStateChange: null,
  onNavigateSection: null,
};

function parseControlKeycaps(hint = '') {
  const raw = String(hint || '').trim();
  if (!raw) return ['KEYS'];
  const tokens = raw
    .split(/\s*(?:·|,|\/|\+|\bor\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return tokens.length > 0 ? tokens.slice(0, 4) : [raw];
}

function computePerGameBestMap(progressDoc) {
  const map = new Map();
  const runs = Array.isArray(progressDoc?.recentRuns) ? progressDoc.recentRuns : [];
  for (const run of runs) {
    if (!run || run.mode !== 'game') continue;
    const gid = run.gameId || 'quick-drill';
    const prev = map.get(gid) || { bestScore: 0, runs: 0, bestStreak: 0 };
    map.set(gid, {
      bestScore: Math.max(prev.bestScore, Number(run.gameScore || 0)),
      runs: prev.runs + 1,
      bestStreak: Math.max(prev.bestStreak, Number(run.bestStreak || 0)),
    });
  }
  return map;
}

export function createStudentSpacedPracticeController({ adapter = null } = {}) {
  const io = { ...DEFAULT_ADAPTER, ...(adapter || {}) };
  let mountEl = null;
  let loadToken = 0;
  let activeArcadeHost = null;

  const state = {
    uid: null,
    classes: [],
    selectedClassId: null,
    loading: false,
    error: '',
    nowMs: Date.now(),
    bank: null,
    progress: null,
    view: 'overview', // 'overview' | 'plain' | 'arcade' | 'revision' | 'summary'
    section: 'practice', // 'practice' | 'arcade' | 'mastery'
    masteryTab: 'sc', // 'sc' | 'history'
    scLessonFilter: 'all',
    scOpenLessonIds: null, // Set of expanded lessonIds (initialized once bank loads)
    plainScope: 'due', // 'due' | lessonId
    arcadeDeckScope: 'due', // 'due' | 'missed' | lessonId
    activeGameId: DEFAULT_GAME_ID,
    session: null,
    lastSummary: null,
    reviewFilter: 'needs_revision', // 'needs_revision' | 'last_wrong' | 'all'
    reviewLessonFilter: '',
    reviewSearch: '',
    expandedReviewIds: new Set(),
  };

  function teardownArcade() {
    if (activeArcadeHost) {
      activeArcadeHost.destroy();
      activeArcadeHost = null;
    }
  }

  function destroy() {
    teardownArcade();
    loadToken += 1;
    mountEl = null;
  }

  function getClassId(c) {
    return c?.id || c?.classId || null;
  }

  function currentClassObj() {
    return state.classes.find((c) => getClassId(c) === state.selectedClassId) || state.classes[0] || null;
  }

  function ensureScOpenDefaults(scLessons) {
    if (state.scOpenLessonIds instanceof Set) return;
    const defaults = new Set();
    for (const lesson of scLessons || []) {
      if (lesson.dueSubSkills > 0 || lesson.lessonNumber <= 2) {
        defaults.add(lesson.lessonId);
      }
    }
    if (defaults.size === 0 && scLessons?.length > 0) {
      defaults.add(scLessons[0].lessonId);
    }
    state.scOpenLessonIds = defaults;
  }

  function pickNextRecommendedSc(scLessons) {
    let bestDue = null;
    let bestProgress = null;
    let bestUnstarted = null;
    for (const lesson of scLessons || []) {
      for (const sc of lesson.criteria || []) {
        if (sc.practiseItemCount <= 0) continue;
        const candidate = {
          lessonId: lesson.lessonId,
          lessonNumber: lesson.lessonNumber,
          lessonTitle: lesson.title,
          ...sc,
        };
        if (sc.dueSubSkills > 0 && !bestDue) {
          bestDue = candidate;
        } else if (sc.masteredSubSkills < sc.totalSubSkills && sc.attainedLevel > 0 && !bestProgress) {
          bestProgress = candidate;
        } else if (sc.masteredSubSkills < sc.totalSubSkills && !bestUnstarted) {
          bestUnstarted = candidate;
        }
      }
    }
    return bestDue || bestProgress || bestUnstarted || null;
  }

  function buildSnapshot() {
    const bankEnabled = Boolean(state.bank?.enabled);
    if (!state.bank || !bankEnabled) {
      return {
        bank: state.bank,
        progress: state.progress,
        nowMs: state.nowMs,
        view: state.view,
        section: state.section,
        loading: state.loading,
        bankEnabled,
        hasClass: Boolean(currentClassObj()),
        selectedClassId: state.selectedClassId,
        summary: null,
        dueCount: 0,
        newCount: 0,
        readyCount: 0,
        needsRevisionCount: 0,
        dueQueueEntries: [],
        scLessons: [],
        totalSubSkills: 0,
        masteredSubSkills: 0,
        nextRecommendedSc: null,
        needsRevisionEntries: [],
        perGameBest: new Map(),
      };
    }
    const summary = summarizeStudentPractice({
      bank: state.bank,
      progressDoc: state.progress,
      nowMs: state.nowMs,
    });
    const dueInfo = buildDueQueue({
      bank: state.bank,
      cards: state.progress?.cards || {},
      nowMs: state.nowMs,
      limit: PLAIN_SESSION_LIMIT,
    });
    const revInfo = buildReviewedQuestionsList({
      bank: state.bank,
      progressDoc: state.progress,
      filter: 'needs_revision',
      nowMs: state.nowMs,
    });
    const scLessons = computeScProgression({
      bank: state.bank,
      progressDoc: state.progress,
      nowMs: state.nowMs,
    });
    ensureScOpenDefaults(scLessons);

    let totalSubSkills = 0;
    let masteredSubSkills = 0;
    for (const l of scLessons) {
      totalSubSkills += Number(l.totalSubSkills || 0);
      masteredSubSkills += Number(l.masteredSubSkills || 0);
    }

    const skillsById = new Map((state.bank.microSkills || []).map((s) => [s.skillId, s]));
    const cards = state.progress?.cards || {};
    const dueQueueEntries = (dueInfo.queue || []).slice(0, 6).map((entry) => {
      const item = entry.item;
      const card = cards[item.itemId] || null;
      const skill = skillsById.get(item.skillId) || null;
      const lessonNum = Number(String(item.lessonId || '').replace(/[^0-9]/g, '')) || null;
      const intervalLabel =
        entry.queueReason === 'new'
          ? 'New'
          : card?.intervalDays
            ? `${card.intervalDays} ${card.intervalDays === 1 ? 'day' : 'days'}`
            : 'Repair';
      return {
        item,
        queueReason: entry.queueReason,
        skill,
        lessonId: item.lessonId || '',
        lessonNumber: lessonNum,
        scId: item.scId || '',
        intervalLabel,
      };
    });

    return {
      bank: state.bank,
      progress: state.progress,
      nowMs: state.nowMs,
      view: state.view,
      section: state.section,
      loading: state.loading,
      bankEnabled: true,
      hasClass: Boolean(currentClassObj()),
      selectedClassId: state.selectedClassId,
      summary,
      dueCount: dueInfo.dueCount,
      newCount: dueInfo.newCount,
      readyCount: dueInfo.dueCount + dueInfo.newCount,
      needsRevisionCount: revInfo.counts.needsRevisionCount,
      dueQueueEntries,
      scLessons,
      totalSubSkills,
      masteredSubSkills,
      nextRecommendedSc: pickNextRecommendedSc(scLessons),
      needsRevisionEntries: (revInfo.entries || []).slice(0, 3),
      perGameBest: computePerGameBestMap(state.progress),
    };
  }

  function notifyHost() {
    if (typeof io.onStateChange === 'function') {
      io.onStateChange(buildSnapshot());
    }
  }

  async function refreshClassData() {
    const cls = currentClassObj();
    const classId = getClassId(cls);
    if (!cls || !classId || !state.uid) {
      state.bank = null;
      state.progress = null;
      notifyHost();
      render();
      return;
    }
    const token = ++loadToken;
    state.loading = true;
    state.error = '';
    render();
    try {
      const [nowMs, workspace] = await Promise.all([
        io.getNowMs(state.uid),
        io.loadWorkspace(classId, state.uid),
      ]);
      if (token !== loadToken) return;
      state.nowMs = nowMs;
      state.bank = workspace.bank;
      state.progress = workspace.progress;
      state.loading = false;
      notifyHost();
      render();
    } catch (err) {
      if (token !== loadToken) return;
      state.loading = false;
      state.error = err?.message || 'Could not load spaced practice progress.';
      notifyHost();
      render();
    }
  }

  function reload({ resetView = true } = {}) {
    if (resetView) {
      teardownArcade();
      state.view = 'overview';
      state.session = null;
      state.lastSummary = null;
    }
    return refreshClassData();
  }

  function setNowMs(nextNowMs, { resetView = false } = {}) {
    if (!Number.isFinite(Number(nextNowMs))) return;
    state.nowMs = Number(nextNowMs);
    if (resetView && (state.view === 'plain' || state.view === 'arcade' || state.view === 'revision')) {
      teardownArcade();
      state.view = 'overview';
      state.session = null;
    }
    notifyHost();
    render();
  }

  function setSection(nextSection, { resetActive = false, masteryTab = null } = {}) {
    const valid = ['practice', 'arcade', 'mastery'].includes(nextSection) ? nextSection : 'practice';
    state.section = valid;
    if (masteryTab === 'sc' || masteryTab === 'history') {
      state.masteryTab = masteryTab;
    }
    if (resetActive && state.view !== 'overview') {
      teardownArcade();
      state.view = 'overview';
      state.session = null;
      state.lastSummary = null;
    }
    notifyHost();
    render();
  }

  function setSelectedClass(classId) {
    if (!classId || classId === state.selectedClassId) return;
    if (!state.classes.some((c) => getClassId(c) === classId)) return;
    teardownArcade();
    state.selectedClassId = classId;
    state.view = 'overview';
    state.session = null;
    state.lastSummary = null;
    state.scOpenLessonIds = null;
    refreshClassData();
  }

  function mount({ mountEl: el, uid, classes, selectedClassId = null, section = null, forceReload = false }) {
    mountEl = el;
    if (!mountEl) return;
    const prevKey = `${state.uid}:${state.classes.map((c) => getClassId(c)).join(',')}`;
    state.uid = uid;
    state.classes = Array.isArray(classes) ? classes : [];
    if (selectedClassId && state.classes.some((c) => getClassId(c) === selectedClassId)) {
      state.selectedClassId = selectedClassId;
    } else if (!state.selectedClassId || !state.classes.some((c) => getClassId(c) === state.selectedClassId)) {
      state.selectedClassId = getClassId(state.classes[0]);
    }
    if (section && ['practice', 'arcade', 'mastery'].includes(section)) {
      state.section = section;
    }
    const nextKey = `${state.uid}:${state.classes.map((c) => getClassId(c)).join(',')}`;
    if (forceReload || prevKey !== nextKey || !state.bank) {
      teardownArcade();
      state.view = 'overview';
      state.session = null;
      state.lastSummary = null;
      state.scOpenLessonIds = null;
      refreshClassData();
    } else {
      notifyHost();
      render();
    }
  }

  function startPlainSession({ lessonId = null, scId = null, skillId = null, focusLabel = '' } = {}) {
    if (!state.bank || !state.uid) return;
    teardownArcade();

    const feeder = createPracticeFeeder({
      bank: state.bank,
      getCards: () => state.progress?.cards || {},
      getNowMs: () => state.nowMs,
      studentUid: state.uid,
      runId: `plain_${Date.now().toString(36)}`,
      lessonId,
      scId,
      skillId,
    });
    const status = feeder.getQueueStatus();
    if (status.totalEligible === 0) {
      state.error = focusLabel
        ? `No enabled spaced practice items are available yet for ${focusLabel}.`
        : 'No practice questions are enabled for this class yet.';
      render();
      return;
    }

    const items = [];
    const drawnIds = new Set();
    while (items.length < PLAIN_SESSION_LIMIT) {
      const entry = feeder.next({ allowFreePlay: false, excludeItemIds: drawnIds });
      if (!entry) break;
      drawnIds.add(entry.item.itemId);
      items.push(entry);
    }

    if (items.length === 0) {
      const freeLimit = Math.min(PLAIN_SESSION_LIMIT, status.totalEligible);
      while (items.length < freeLimit) {
        const entry = feeder.next({ allowFreePlay: true, excludeItemIds: drawnIds });
        if (!entry) break;
        drawnIds.add(entry.item.itemId);
        items.push(entry);
      }
    }

    if (items.length === 0) {
      state.error = 'No practice questions are available right now.';
      render();
      return;
    }

    const startedPerf = performance.now();
    state.session = {
      mode: 'plain',
      focusLabel,
      items,
      sessionItems: [],
      revisionSourceIds: [],
      index: 0,
      draftChoice: null,
      draftText: '',
      draftBlanks: {},
      feedback: null,
      saving: false,
      scienceAnswered: 0,
      scienceCorrect: 0,
      freePlayAnswered: 0,
      freePlayCorrect: 0,
      gameScore: 0,
      bonusPoints: 0,
      streak: 0,
      bestStreak: 0,
      responseTimesMs: [],
      questionStartedPerf: startedPerf,
    };
    state.view = 'plain';
    state.error = '';
    render();
  }

  function startArcadeGame(gameId = DEFAULT_GAME_ID) {
    if (!state.bank || !state.uid) return;
    const cls = currentClassObj();
    if (!cls) return;
    const gamePlugin = getArcadeGame(gameId);
    if (!gamePlugin) return;
    if (!Array.isArray(state.bank.items) || state.bank.items.length === 0) {
      state.error = 'No practice questions are enabled for this class yet.';
      render();
      return;
    }

    teardownArcade();
    state.session = null;
    state.lastSummary = null;
    state.activeGameId = gamePlugin.id;
    state.view = 'arcade';
    state.error = '';
    render();

    const arcadeHostEl = mountEl?.querySelector('[data-sp-arcade-mount]');
    if (!arcadeHostEl) return;

    activeArcadeHost = createArcadeHost({
      mountEl: arcadeHostEl,
      gamePlugin,
      bank: state.bank,
      studentUid: state.uid,
      cls,
      getProgress: () => state.progress,
      setProgress: (nextProgress) => {
        state.progress = nextProgress;
        notifyHost();
      },
      getNowMs: () => state.nowMs,
      io,
      isSandbox: io.isSandbox,
      showPeriodicTable: true,
      onOpenPeriodicTable: () => openPeriodicTableModal({ showTimerButton: false }),
      onComplete: (summary) => {
        teardownArcade();
        if (summary?.saveError) {
          state.error = summary.saveError;
        }
        state.lastSummary = summary;
        state.view = 'summary';
        render();
      },
    });
  }

  function startRevisionSession({ itemIds = null, lessonId = null, scId = null, focusLabel = '' } = {}) {
    if (!state.bank || !state.uid) return;
    teardownArcade();
    const cards = state.progress?.cards || {};
    const built = buildMissedRevisionQueue({
      bank: state.bank,
      cards,
      studentUid: state.uid,
      itemIds,
      lessonId,
      scId,
    });

    if (built.queue.length === 0) {
      state.error = 'No missed or lapsed questions are currently in your revision queue.';
      render();
      return;
    }

    const startedPerf = performance.now();
    state.session = {
      mode: 'revision',
      focusLabel: focusLabel || 'Missed & lapsed questions (practice only)',
      items: built.queue.map((entry) => ({ ...entry, affectsSchedule: false })),
      sessionItems: [],
      revisionSourceIds: built.queue.map((q) => q.item.itemId),
      index: 0,
      draftChoice: null,
      draftText: '',
      draftBlanks: {},
      feedback: null,
      saving: false,
      scienceAnswered: 0,
      scienceCorrect: 0,
      freePlayAnswered: 0,
      freePlayCorrect: 0,
      gameScore: 0,
      bonusPoints: 0,
      streak: 0,
      bestStreak: 0,
      responseTimesMs: [],
      questionStartedPerf: startedPerf,
    };
    state.view = 'revision';
    state.error = '';
    render();
  }

  async function submitCurrentAnswer() {
    const sess = state.session;
    const cls = currentClassObj();
    if (!sess || !cls || sess.saving || sess.feedback) return;
    const current = sess.items[sess.index];
    if (!current) return;

    const turn = current.turn;
    const validation = validateDraftAnswer({
      turn,
      draftChoice: sess.draftChoice,
      draftText: sess.draftText,
      draftBlanks: sess.draftBlanks,
    });
    if (!validation.ok) {
      state.error = validation.error;
      render();
      return;
    }

    state.error = '';
    sess.saving = true;
    render();

    const responseMs = Math.max(250, Math.round(performance.now() - sess.questionStartedPerf));
    const evalResult = evaluatePracticeResponse({
      turn,
      response: validation.response,
      bank: state.bank,
    });

    const isCorrect = Boolean(evalResult.isCorrect);
    const isRevision = sess.mode === 'revision';
    const affectsSchedule = !isRevision && current.affectsSchedule !== false;
    sess.responseTimesMs.push(responseMs);

    const fieldResultsMap = normalizeFieldResultsMap(evalResult.fieldResults);
    const answerFields = turn.renderedKind === 'multi_blank' ? { ...(sess.draftBlanks || {}) } : null;
    const fieldResultsBool =
      turn.renderedKind === 'multi_blank'
        ? Object.fromEntries(Object.entries(fieldResultsMap).map(([k, r]) => [k, Boolean(r?.isCorrect)]))
        : null;

    try {
      let nextReviewLabel = isRevision
        ? 'Practice only · Due date unchanged'
        : 'Free Play · Schedule unchanged';

      if (affectsSchedule) {
        const reviewSnapshot = {
          lastPrompt: turn.renderedPrompt || current.item.prompt || '',
          lastAnswerDisplay: evalResult.studentAnswerDisplay || '',
          lastExpectedDisplay: evalResult.expectedDisplay || '',
          lastAnswerFields: answerFields,
          lastFieldResults: fieldResultsBool,
          lastMisconceptionId: isCorrect ? null : (evalResult.misconceptionId || null),
          lastReviewNumber: current.reviewNumber,
          lastDayKey: current.dayKey,
        };
        const { progress, nextCard } = await io.recordReview({
          classId: getClassId(cls),
          studentUid: state.uid,
          displayName: cls.displayName,
          existingProgress: state.progress,
          item: current.item,
          isCorrect,
          misconceptionId: evalResult.misconceptionId,
          mode: 'plain',
          nowMs: state.nowMs,
          reviewSnapshot,
        });
        state.progress = progress;
        notifyHost();
        sess.scienceAnswered += 1;
        if (isCorrect) sess.scienceCorrect += 1;
        nextReviewLabel = formatNextReviewLabel(nextCard, state.nowMs);
      } else if (isRevision) {
        sess.scienceAnswered += 1;
        if (isCorrect) sess.scienceCorrect += 1;
      } else {
        sess.freePlayAnswered += 1;
        if (isCorrect) sess.freePlayCorrect += 1;
      }

      sess.sessionItems.push({
        item: current.item,
        turn,
        isCorrect,
        queueReason: current.queueReason,
        affectsSchedule,
        studentAnswerDisplay: evalResult.studentAnswerDisplay || '',
        expectedDisplay: evalResult.expectedDisplay || '',
        explanation: evalResult.explanation || '',
        misconception: evalResult.misconception || null,
        fieldResults: fieldResultsMap,
        answerFields,
        responseText: turn.renderedKind === 'structured' ? String(sess.draftText || '') : '',
      });

      sess.feedback = {
        isCorrect,
        expectedDisplay: evalResult.expectedDisplay,
        explanation: evalResult.explanation || '',
        fieldResults: fieldResultsMap,
        misconception: evalResult.misconception,
        nextReviewLabel,
        pointsAwarded: 0,
        multiplier: 1,
        complexityWeight: 1,
      };
    } catch (err) {
      state.error = err?.message || 'Could not save review progress. Check your connection.';
    } finally {
      sess.saving = false;
      render();
    }
  }

  function advanceQuestion() {
    const sess = state.session;
    if (!sess) return;
    if (sess.index + 1 >= sess.items.length) {
      finishSession();
      return;
    }
    sess.index += 1;
    sess.draftChoice = null;
    sess.draftText = '';
    sess.draftBlanks = {};
    sess.feedback = null;
    sess.questionStartedPerf = performance.now();
    render();
  }

  async function finishSession() {
    teardownArcade();
    const sess = state.session;
    const cls = currentClassObj();
    if (!sess || !cls) {
      state.view = 'overview';
      state.session = null;
      render();
      return;
    }

    const avgResponseMs =
      sess.responseTimesMs.length > 0
        ? Math.round(sess.responseTimesMs.reduce((a, b) => a + b, 0) / sess.responseTimesMs.length)
        : 0;

    const totalAnswered = sess.scienceAnswered + (sess.freePlayAnswered || 0);
    if (sess.mode !== 'revision' && totalAnswered > 0) {
      try {
        state.progress = await io.recordSessionSummary({
          classId: getClassId(cls),
          studentUid: state.uid,
          displayName: cls.displayName,
          existingProgress: state.progress,
          mode: sess.mode,
          scienceAnswered: sess.scienceAnswered,
          scienceCorrect: sess.scienceCorrect,
          freePlayAnswered: sess.freePlayAnswered || 0,
          freePlayCorrect: sess.freePlayCorrect || 0,
          gameScore: 0,
          bonusPoints: 0,
          bestStreak: 0,
          avgResponseMs,
          nowMs: state.nowMs,
        });
        notifyHost();
      } catch (err) {
        state.error = err?.message || 'Could not save session summary.';
      }
    }

    const missedItemIds = sess.sessionItems.filter((x) => !x.isCorrect).map((x) => x.item.itemId);
    state.lastSummary = {
      mode: sess.mode,
      focusLabel: sess.focusLabel || '',
      scienceAnswered: sess.scienceAnswered,
      scienceCorrect: sess.scienceCorrect,
      sciencePct:
        sess.scienceAnswered > 0
          ? Math.round((sess.scienceCorrect / sess.scienceAnswered) * 100)
          : null,
      freePlayAnswered: sess.freePlayAnswered || 0,
      freePlayCorrect: sess.freePlayCorrect || 0,
      gameScore: 0,
      bonusPoints: 0,
      bestStreak: 0,
      avgResponseMs,
      endedByTimer: false,
      sessionItems: sess.sessionItems,
      missedItemIds,
      revisionSourceIds: sess.revisionSourceIds || [],
    };
    state.session = null;
    state.view = 'summary';
    render();
  }

  function buildReviewTableInteractiveOptions({ turn, answerFields, fieldResults, responseText, isCorrect, expectedDisplay, idSuffix }) {
    if (!turn || turn.stimulus?.kind !== 'data_table') return null;
    if (turn.renderedKind === 'multi_blank' && answerFields) {
      const normalizedRes = {};
      for (const f of turn.fields || []) {
        const raw = fieldResults?.[f.key];
        const ok = typeof raw === 'boolean' ? raw : Boolean(raw?.isCorrect);
        const exp =
          (typeof raw === 'object' && raw?.expectedDisplay) ||
          turn.evalMeta?.fields?.find((mf) => mf.key === f.key)?.expectedDisplay ||
          '';
        normalizedRes[f.key] = {
          key: f.key,
          isCorrect: ok,
          expectedDisplay: exp,
        };
      }
      return {
        enabled: true,
        mode: 'multi_blank',
        fields: turn.fields || [],
        values: answerFields,
        fieldResults: normalizedRes,
        disabled: true,
        idPrefix: `sp-rev-${idSuffix}-`,
        inputAttr: 'data-sp-rev-blank',
      };
    }
    if (turn.renderedKind === 'structured' && responseText) {
      return {
        enabled: true,
        mode: 'structured',
        value: responseText,
        disabled: true,
        inputId: `sp-rev-struct-${idSuffix}`,
        structuredResult: {
          isCorrect: Boolean(isCorrect),
          expectedDisplay: expectedDisplay || '',
        },
      };
    }
    return null;
  }

  function renderReviewedEntryDetail({
    item,
    turn,
    isCorrect,
    studentAnswerDisplay,
    expectedDisplay,
    explanation,
    misconception,
    fieldResults = null,
    answerFields = null,
    responseText = '',
    idSuffix = '0',
    showReviseButton = true,
  }) {
    const resolvedTurn = turn || reconstructReviewedTurn({ item, studentUid: state.uid });
    const tableOpts = buildReviewTableInteractiveOptions({
      turn: resolvedTurn,
      answerFields,
      fieldResults,
      responseText: responseText || (!answerFields ? studentAnswerDisplay : ''),
      isCorrect,
      expectedDisplay,
      idSuffix,
    });
    const stim = renderInteractiveStimulus(resolvedTurn.stimulus, tableOpts);
    const nonTableFields =
      resolvedTurn.renderedKind === 'multi_blank'
        ? (resolvedTurn.fields || []).filter((f) => !stim.renderedKeys.has(f.key))
        : [];
    const resolvedExplanation = explanation || resolvedTurn.evalMeta?.explanation || item.explanation || '';

    return `
      <div class="sp-rev-detail">
        ${stim.html}
        <p class="sp-rev-prompt">${escapeHtml(resolvedTurn.renderedPrompt || item.prompt || '')}</p>

        ${
          nonTableFields.length > 0 && answerFields
            ? `<div class="sp-rev-field-grid">
                ${nonTableFields
                  .map((f) => {
                    const rawVal = answerFields[f.key] ?? '';
                    const rawRes = fieldResults?.[f.key];
                    const ok = typeof rawRes === 'boolean' ? rawRes : Boolean(rawRes?.isCorrect);
                    const exp =
                      (typeof rawRes === 'object' && rawRes?.expectedDisplay) ||
                      resolvedTurn.evalMeta?.fields?.find((mf) => mf.key === f.key)?.expectedDisplay ||
                      '';
                    return `
                      <div class="sp-rev-field-chip ${ok ? 'is-ok' : 'is-err'}">
                        <span class="sp-rev-field-label">${escapeHtml(f.label || f.key)}</span>
                        <span class="sp-rev-field-val">${ok ? '✓' : '✗'} ${escapeHtml(rawVal || '—')}${!ok && exp ? ` · Expected: ${escapeHtml(exp)}` : ''}</span>
                      </div>`;
                  })
                  .join('')}
              </div>`
            : `<div class="sp-rev-compare-grid">
                <div class="sp-rev-answer-box ${isCorrect ? 'is-ok' : 'is-err'}">
                  <span class="sp-rev-box-label">Your answer</span>
                  <span class="sp-rev-box-val">${isCorrect ? '✓ ' : '✗ '}${escapeHtml(studentAnswerDisplay || 'Not recorded on earlier attempt')}</span>
                </div>
                <div class="sp-rev-answer-box is-expected">
                  <span class="sp-rev-box-label">Expected answer</span>
                  <span class="sp-rev-box-val">${escapeHtml(expectedDisplay || resolvedTurn.evalMeta?.expectedDisplay || '—')}</span>
                </div>
              </div>`
        }

        ${resolvedExplanation ? `<p class="sp-rev-explanation">${escapeHtml(resolvedExplanation)}</p>` : ''}

        ${
          misconception
            ? `<div class="sp-rev-tip-box">
                <p><strong>${escapeHtml(misconception.title)}:</strong> ${escapeHtml(misconception.explanation)}</p>
                ${misconception.tip ? `<p class="pilot-muted" style="margin-top: 3px;"><strong>Tip:</strong> ${escapeHtml(misconception.tip)}</p>` : ''}
              </div>`
            : ''
        }

        ${
          showReviseButton
            ? `<div class="sp-rev-detail-actions">
                <button type="button" class="pilot-btn pilot-btn-sm" data-sp-revise-item="${escapeHtml(item.itemId)}">Revise this question (practice only)</button>
              </div>`
            : ''
        }
      </div>
    `;
  }

  function renderReviewedListMarkup(reviewData) {
    const { counts, entries } = reviewData;
    if (counts.totalReviewed === 0) {
      return `
        <p class="pilot-muted sp-rev-empty" data-sp-reviewed-empty>
          Questions you answer in Plain Practice or the Science Arcade will appear here so you can review your answers, tips, and revise missed questions anytime.
        </p>
      `;
    }

    if (entries.length === 0) {
      return `
        <p class="pilot-muted sp-rev-empty" data-sp-reviewed-empty>
          ${
            state.reviewFilter === 'needs_revision' && !state.reviewLessonFilter && !state.reviewSearch.trim()
              ? 'No missed or lapsed questions right now — switch to All reviewed to look back over completed items.'
              : 'No reviewed questions match the current filter or search.'
          }
        </p>
      `;
    }

    return `
      <div class="sp-rev-list" data-sp-reviewed-list>
        ${entries
          .map((entry, idx) => {
            const isOpen = state.expandedReviewIds.has(entry.item.itemId);
            const statusText = entry.isLastWrong
              ? '✗ Last attempt wrong'
              : entry.lapses > 0
                ? `▲ Prior lapse (${entry.lapses}×)`
                : '✓ Latest correct';
            const statusCls = entry.isLastWrong ? 'is-wrong' : entry.lapses > 0 ? 'is-lapse' : 'is-correct';
            const dateStr = entry.lastReviewedAtMs ? toDayKey(entry.lastReviewedAtMs) : '';
            const turn = isOpen
              ? reconstructReviewedTurn({ item: entry.item, card: entry.card, studentUid: state.uid })
              : null;

            return `
              <details class="sp-rev-row" data-sp-reviewed-item="${escapeHtml(entry.item.itemId)}" data-sp-rev-status="${entry.isLastWrong ? 'last_wrong' : entry.lapses > 0 ? 'prior_lapse' : 'correct'}" ${isOpen ? 'open' : ''}>
                <summary class="sp-rev-row-summary">
                  <div class="sp-rev-row-main">
                    <div class="sp-rev-row-meta">
                      <span class="sp-rev-status ${statusCls}">${escapeHtml(statusText)}</span>
                      <span aria-hidden="true">·</span>
                      <span>${entry.lessonNumber ? `Lesson ${entry.lessonNumber}` : 'Unit'}</span>
                      ${entry.scId ? `<span aria-hidden="true">·</span><span>${escapeHtml(entry.scId.toUpperCase())}</span>` : ''}
                      ${entry.skill?.label ? `<span aria-hidden="true">·</span><span>${escapeHtml(entry.skill.label)}</span>` : ''}
                    </div>
                    <div class="sp-rev-row-title">${escapeHtml(entry.lastPrompt || entry.item.prompt || entry.item.itemId)}</div>
                  </div>
                  <div class="sp-rev-row-right ft-tabular">
                    <span>${entry.correct}/${entry.attempts} (${entry.accuracyPct}%)</span>
                    ${dateStr ? `<span aria-hidden="true">·</span><span>${escapeHtml(dateStr)}</span>` : ''}
                  </div>
                </summary>
                ${
                  isOpen
                    ? renderReviewedEntryDetail({
                        item: entry.item,
                        turn,
                        isCorrect: !entry.isLastWrong,
                        studentAnswerDisplay: entry.lastAnswerDisplay,
                        expectedDisplay: entry.lastExpectedDisplay,
                        explanation: entry.item.explanation || '',
                        misconception: entry.misconception,
                        fieldResults: entry.lastFieldResults,
                        answerFields: entry.lastAnswerFields,
                        responseText: entry.lastAnswerDisplay,
                        idSuffix: `hub-${idx}`,
                        showReviseButton: true,
                      })
                    : '<div class="sp-rev-detail-placeholder"></div>'
                }
              </details>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderReviewedQuestionsSection() {
    const reviewData = buildReviewedQuestionsList({
      bank: state.bank,
      progressDoc: state.progress,
      filter: state.reviewFilter,
      lessonId: state.reviewLessonFilter || null,
      search: state.reviewSearch,
      nowMs: state.nowMs,
    });
    const { counts, lessons } = reviewData;

    return `
      <section class="sp-rev-section" data-sp-reviewed-section style="margin-top: 18px;" aria-label="Reviewed Questions and Mistake Revision">
        <div class="pilot-header-row">
          <div>
            <h3>Reviewed Questions &amp; Mistakes</h3>
            <p class="pilot-muted">Inspect what you answered, compare against the worked solution, and practise missed questions without changing due dates.</p>
          </div>
          ${
            counts.needsRevisionCount > 0
              ? `<button type="button" class="pilot-btn pilot-btn-primary" id="sp-revise-missed-btn">Revise missed questions (${counts.needsRevisionCount})</button>`
              : ''
          }
        </div>

        <div class="sp-rev-toolbar">
          <div class="qb-segmented" role="group" aria-label="Filter reviewed questions">
            <button type="button" class="qb-seg-btn ${state.reviewFilter === 'needs_revision' ? 'is-active' : ''}" aria-pressed="${state.reviewFilter === 'needs_revision'}" data-sp-review-filter="needs_revision">Needs revision (${counts.needsRevisionCount})</button>
            <button type="button" class="qb-seg-btn ${state.reviewFilter === 'last_wrong' ? 'is-active' : ''}" aria-pressed="${state.reviewFilter === 'last_wrong'}" data-sp-review-filter="last_wrong">Last wrong (${counts.lastWrongCount})</button>
            <button type="button" class="qb-seg-btn ${state.reviewFilter === 'all' ? 'is-active' : ''}" aria-pressed="${state.reviewFilter === 'all'}" data-sp-review-filter="all">All reviewed (${counts.totalReviewed})</button>
          </div>

          ${
            counts.totalReviewed > 0
              ? `<div class="sp-rev-filters-right">
                  <select id="sp-review-lesson-select" class="sp-sandbox-select" aria-label="Filter reviewed questions by lesson">
                    <option value="">All lessons</option>
                    ${lessons
                      .map(
                        (l) =>
                          `<option value="${escapeHtml(l.lessonId)}" ${state.reviewLessonFilter === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber} · ${escapeHtml(l.title)}</option>`
                      )
                      .join('')}
                  </select>
                  <input id="sp-review-search" type="search" class="sp-rev-search-input" value="${escapeHtml(state.reviewSearch)}" placeholder="Search reviewed questions…" aria-label="Search reviewed questions" />
                </div>`
              : ''
          }
        </div>

        <div data-sp-reviewed-list-wrap>
          ${renderReviewedListMarkup(reviewData)}
        </div>
      </section>
    `;
  }

  function renderEmptyOrLoadingHeader(title, subtitle) {
    return `
      <div class="sn-page-header">
        <div class="sn-page-header-left">
          <span class="kicker">${io.isSandbox ? 'Student Preview Sandbox · Local Mode' : 'Elements &amp; Compounds'}</span>
          <h1 class="sn-page-title" id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">${title}</h1>
          <p class="sn-page-subtitle">${subtitle}</p>
        </div>
      </div>
    `;
  }

  function renderPracticeSection(snap) {
    const { summary, dueCount, newCount, readyCount, needsRevisionCount, dueQueueEntries, scLessons, needsRevisionEntries } = snap;
    const accText = summary.science.accuracyPct === null ? '—' : `${summary.science.accuracyPct}%`;
    const activeDaysLabel = `${summary.science.activeDaysCount} ${summary.science.activeDaysCount === 1 ? 'day' : 'days'}`;
    const lessonOptions = (scLessons || [])
      .map(
        (l) =>
          `<option value="${escapeHtml(l.lessonId)}" ${state.plainScope === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber}: ${escapeHtml(l.title)}</option>`
      )
      .join('');

    const queueReasonMeta = (reason) => {
      if (reason === 'lapsed') return { label: 'Lapsed (Missed)', cls: 'sn-tag-maroon' };
      if (reason === 'due') return { label: 'Scheduled Due', cls: 'sn-tag-green' };
      return { label: 'New Ready', cls: '' };
    };

    const missedPreviewList =
      needsRevisionEntries.length > 0
        ? needsRevisionEntries
            .map((entry, idx) => {
              const label = entry.skill?.label || entry.lastPrompt || entry.item.itemId;
              const prefix = entry.lessonNumber ? `L${entry.lessonNumber}` : 'Unit';
              return `${idx + 1}. ${prefix} · ${label}`;
            })
            .join('\n')
        : 'All reviewed items are currently clean.\nMissed questions will queue here automatically.';

    return `
      <div class="sn-page-header">
        <div class="sn-page-header-left">
          <span class="kicker">${io.isSandbox ? 'Student Preview Sandbox · Local Mode' : 'Retrieval Engine · Elements &amp; Compounds'}</span>
          <h1 class="sn-page-title" id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">Spaced Practice</h1>
          <p class="sn-page-subtitle">${
            io.isSandbox
              ? 'Exact student retrieval queue, visual stimuli, and fill-in-the-blank grading. Progress stays in this browser only.'
              : 'Due questions recur automatically across days and devices. Both modes clear your study queue first, then switch to schedule-safe Free Play.'
          }</p>
        </div>
        <button type="button" class="btn btn-green" id="sp-start-plain-btn">
          ${readyCount > 0 ? `Start Plain Practice (${Math.min(PLAIN_SESSION_LIMIT, readyCount)}) &rarr;` : 'Start Free Play &rarr;'}
        </button>
      </div>

      ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom: 18px;">${escapeHtml(state.error)}</p>` : ''}

      <div class="sn-queue-ledger" role="region" aria-label="Spaced practice queue summary">
        <div class="sn-ledger-cell" data-sp-due-count>
          <span class="kicker">Due today</span>
          <strong class="sn-ledger-num sp-kpi-val is-green tabular-nums">${summary.science.dueCount}</strong>
          <span class="sn-ledger-sub">${
            summary.science.unseenCount > 0
              ? `${summary.science.unseenCount} new ready`
              : needsRevisionCount > 0
                ? `${needsRevisionCount} retry pending`
                : summary.science.masteredCount > 0
                  ? `${summary.science.masteredCount} mastered`
                  : 'Scheduled review'
          }</span>
        </div>
        <div class="sn-ledger-cell">
          <span class="kicker">New ready</span>
          <strong class="sn-ledger-num tabular-nums">${summary.science.unseenCount}</strong>
          <span class="sn-ledger-sub">Unseen cards</span>
        </div>
        <div class="sn-ledger-cell">
          <span class="kicker">Mastered</span>
          <strong class="sn-ledger-num tabular-nums">${summary.science.masteredCount}</strong>
          <span class="sn-ledger-sub">Stable recall</span>
        </div>
        <div class="sn-ledger-cell">
          <span class="kicker">Missed / Lapsed</span>
          <strong class="sn-ledger-num ${needsRevisionCount > 0 ? 'is-maroon' : ''} tabular-nums">${needsRevisionCount}</strong>
          <span class="sn-ledger-sub">Priority repair</span>
        </div>
      </div>

      <div class="sn-separation-banner" role="note" aria-label="Science accuracy separated from arcade game scores">
        <div class="sn-sep-col" data-sp-science-accuracy>
          <span class="kicker is-green">Science Accuracy (Academic Mastery)</span>
          <div class="sn-sep-val-row">
            <strong class="sn-sep-val tabular-nums">${escapeHtml(accText)}</strong>
            <span class="mono sn-sep-ratio tabular-nums">${summary.science.totalCorrect} / ${summary.science.totalAnswered} correct across ${escapeHtml(activeDaysLabel)}</span>
          </div>
          <span class="sn-sep-note">Updates your Success Criteria progress and spaced repetition intervals.</span>
        </div>
        <div class="sn-sep-col" data-sp-game-best>
          <span class="kicker">Science Arcade Score (Separate Telemetry)</span>
          <div class="sn-sep-val-row">
            <strong class="sn-sep-val tabular-nums">${summary.game.bestScore} pts</strong>
            <span class="mono sn-sep-ratio tabular-nums">${summary.game.gamesPlayed} ${summary.game.gamesPlayed === 1 ? 'run' : 'runs'} · Best streak ${summary.game.bestStreak}×</span>
          </div>
          <span class="sn-sep-note">Arcade scores track game performance only and never inflate science mastery.</span>
        </div>
      </div>

      <div class="sn-section-head">
        <h2 class="sn-section-title">Choose a Practice Mode</h2>
        <span class="kicker">Study-need-first order</span>
      </div>

      <div class="sn-modes-grid">
        <article class="sn-card sn-card-accent-green">
          <div>
            <div class="sn-card-meta-top">
              <span class="kicker is-green">Recommended</span>
              <span class="sn-meta-inline">Untimed · Calm focus</span>
            </div>
            <h3 class="sn-card-title">Plain Practice</h3>
            <p class="sn-card-desc">Work through due review questions at your own pace with immediate explanations and misconception tips.</p>
          </div>
          <div class="sn-card-controls">
            <label class="kicker" for="sp-plain-scope-select">Queue scope</label>
            <select id="sp-plain-scope-select" class="sn-select-mono">
              <option value="due" ${state.plainScope === 'due' ? 'selected' : ''}>${
                readyCount > 0
                  ? `Due &amp; New Queue (${Math.min(PLAIN_SESSION_LIMIT, readyCount)} items)`
                  : 'Free Play (All enabled items)'
              }</option>
              ${lessonOptions}
            </select>
            <button type="button" class="btn btn-green" id="sp-start-plain-scoped-btn" style="width: 100%;">
              ${readyCount > 0 ? 'Start Plain Practice &rarr;' : 'Start Free Play &rarr;'}
            </button>
          </div>
        </article>

        <article class="sn-card sn-card-accent-maroon">
          <div>
            <div class="sn-card-meta-top">
              <span class="kicker is-maroon">Repair Queue</span>
              <span class="sn-meta-inline tabular-nums">${needsRevisionCount} ${needsRevisionCount === 1 ? 'item' : 'items'}</span>
            </div>
            <h3 class="sn-card-title">Revise Missed (${needsRevisionCount})</h3>
            <p class="sn-card-desc">Practise recently missed or lapsed items without altering your spaced repetition due dates.</p>
          </div>
          <div class="sn-card-controls">
            <pre class="sn-mono-preview">${escapeHtml(missedPreviewList)}</pre>
            <button
              type="button"
              class="btn btn-outline"
              id="sp-revise-missed-btn"
              style="width: 100%;"
              ${needsRevisionCount === 0 ? 'disabled' : ''}
            >${needsRevisionCount > 0 ? `Revise missed questions (${needsRevisionCount}) &rarr;` : 'No missed items to revise'}</button>
          </div>
        </article>

        <article class="sn-card sn-card-accent-dark">
          <div>
            <div class="sn-card-meta-top">
              <span class="kicker">${ARCADE_GAMES.length} Classic Games</span>
              <span class="sn-meta-inline">Study-need first</span>
            </div>
            <h3 class="sn-card-title">Science Arcade</h3>
            <p class="sn-card-desc">Answer your due science items to power runs across ${ARCADE_GAMES.length} classic arcade games, then seamlessly enter Free Play.</p>
          </div>
          <div class="sn-card-controls">
            <div class="sn-mono-preview tabular-nums">Best Score: ${summary.game.bestScore} pts&#10;Runs logged: ${summary.game.gamesPlayed} · Best streak: ${summary.game.bestStreak}×&#10;Quick Drill, Minesweeper, Tetris +${Math.max(0, ARCADE_GAMES.length - 3)}</div>
            <button type="button" class="btn btn-primary" data-sp-goto-section="arcade" style="width: 100%;">Open Science Arcade &rarr;</button>
          </div>
        </article>
      </div>

      <div class="sn-section-head">
        <h2 class="sn-section-title">Today's Scheduled Queue</h2>
        <span class="kicker">${
          dueQueueEntries.length > 0
            ? `Next ${dueQueueEntries.length} ${dueQueueEntries.length === 1 ? 'item' : 'items'} in retrieval order`
            : 'All due items caught up'
        }</span>
      </div>

      ${
        dueQueueEntries.length > 0
          ? `<div class="sn-table-wrap">
              <table class="sn-table">
                <thead>
                  <tr>
                    <th>Lesson / SC</th>
                    <th>Sub-Skill Concept</th>
                    <th>Queue Reason</th>
                    <th>Interval</th>
                    <th style="text-align: right;">Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${dueQueueEntries
                    .map((row) => {
                      const rm = queueReasonMeta(row.queueReason);
                      const code = `${row.lessonNumber ? `L${row.lessonNumber}` : 'Unit'}${row.scId ? ` · ${row.scId.toUpperCase()}` : ''}`;
                      const label = row.skill?.label || row.item.prompt || row.item.itemId;
                      return `
                        <tr>
                          <td class="mono" style="font-size: 12px; font-weight: 500; white-space: nowrap;">${escapeHtml(code)}</td>
                          <td>${escapeHtml(label)}</td>
                          <td><span class="sn-tag ${rm.cls}">${escapeHtml(rm.label)}</span></td>
                          <td class="mono" style="font-size: 12px; color: var(--ink-muted); white-space: nowrap;">${escapeHtml(row.intervalLabel)}</td>
                          <td style="text-align: right; white-space: nowrap;">
                            <button
                              type="button"
                              class="text-action"
                              data-sp-practice-sc="${escapeHtml(row.lessonId)}::${escapeHtml(row.scId)}"
                              data-sp-practice-label="${escapeHtml(`${code} · ${label}`)}"
                            >Review &rarr;</button>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>`
          : `<div class="sn-empty-panel">
              <div>
                <h3 style="font-size: 17px; font-weight: 700;">Your scheduled queue is clear.</h3>
                <p class="sn-card-desc" style="margin-top: 4px;">You can still run schedule-safe Free Play or practise a specific Success Criterion in Mastery &amp; Review.</p>
              </div>
              <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                <button type="button" class="btn btn-green btn-sm" data-sp-start-freeplay>Start Free Play &rarr;</button>
                <button type="button" class="btn btn-outline btn-sm" data-sp-goto-section="mastery">Open Mastery &amp; Review</button>
              </div>
            </div>`
      }
    `;
  }

  function renderArcadeSection(snap) {
    const { summary, readyCount, perGameBest } = snap;
    const accText = summary.science.accuracyPct === null ? '—' : `${summary.science.accuracyPct}%`;
    const featured = ARCADE_GAMES[0];
    const featuredBest = perGameBest.get(featured.id);
    const featuredKeycaps = parseControlKeycaps(featured.controlsHint);

    return `
      <div class="sn-page-header">
        <div class="sn-page-header-left">
          <span class="kicker">Exhibition Catalogue · ${ARCADE_GAMES.length} Study-Need-First Games</span>
          <h1 class="sn-page-title" id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">Science Arcade</h1>
          <p class="sn-page-subtitle">${
            readyCount > 0
              ? `${readyCount} study-need ${readyCount === 1 ? 'item' : 'items'} cleared first, then random Free Play. Game scores remain strictly separate from Science Accuracy.`
              : 'All due items caught up — every title runs on schedule-safe Free Play without changing your review dates.'
          }</p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-sp-goto-section="practice">&larr; Back to Plain Practice</button>
      </div>

      ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom: 18px;">${escapeHtml(state.error)}</p>` : ''}

      <div class="sn-arcade-telemetry" data-sp-arcade-panel>
        <div class="sn-telemetry-group">
          <div class="sn-telemetry-item" data-sp-game-best>
            <span class="kicker">Game Best Score</span>
            <span class="sn-telemetry-val tabular-nums">${summary.game.bestScore} pts</span>
          </div>
          <div class="sn-telemetry-item">
            <span class="kicker">Total Runs</span>
            <span class="sn-telemetry-val tabular-nums">${summary.game.gamesPlayed} ${summary.game.gamesPlayed === 1 ? 'run' : 'runs'}</span>
          </div>
          <div class="sn-telemetry-item">
            <span class="kicker">Best Streak</span>
            <span class="sn-telemetry-val tabular-nums">${summary.game.bestStreak}×</span>
          </div>
        </div>
        <div class="sn-telemetry-group sn-telemetry-divider" data-sp-science-accuracy>
          <div class="sn-telemetry-item">
            <span class="kicker is-green">Science Accuracy (Separate)</span>
            <span class="sn-telemetry-val tabular-nums">${escapeHtml(accText)} (${summary.science.totalCorrect}/${summary.science.totalAnswered})</span>
          </div>
          <span class="sn-tag">Game score &ne; mastery</span>
        </div>
      </div>

      <div class="sn-arcade-featured">
        <div>
          <div class="sn-card-meta-top" style="margin-bottom: 6px;">
            <span class="sn-tag sn-tag-green">Featured · Quick Launch</span>
            <span class="kicker">01 / ${String(ARCADE_GAMES.length).padStart(2, '0')} · ${escapeHtml(featured.genre)}</span>
          </div>
          <h2 class="sn-featured-title">${escapeHtml(featured.title)}</h2>
          <p class="sn-card-desc" style="max-width: 56ch;">${escapeHtml(featured.tagline)}</p>
          <div class="sn-featured-meta-row">
            ${featuredKeycaps.map((k) => `<span class="sn-keycap">${escapeHtml(k)}</span>`).join('')}
            <span class="mono sn-meta-inline tabular-nums">${
              featuredBest
                ? `Best: ${featuredBest.bestScore} pts · ${featuredBest.runs} ${featuredBest.runs === 1 ? 'run' : 'runs'}`
                : 'Ready to play'
            }</span>
          </div>
        </div>
        <div class="sn-featured-launch-box">
          <span class="kicker">Active Queue</span>
          <p class="mono sn-meta-inline tabular-nums">${
            readyCount > 0 ? `${readyCount} study-need items first` : 'Schedule-safe Free Play'
          }</p>
          <button
            type="button"
            class="btn btn-green"
            id="sp-start-game-btn"
            data-sp-launch-game="${escapeHtml(featured.id)}"
            style="width: 100%;"
          >Launch ${escapeHtml(featured.title)} &rarr;</button>
        </div>
      </div>

      <div class="sn-section-head">
        <h2 class="sn-section-title">All ${ARCADE_GAMES.length} Arcade Titles</h2>
        <span class="kicker">Keyboard Controls · Study-Need-First</span>
      </div>

      <div class="sn-catalogue-grid" data-sp-arcade-grid>
        ${ARCADE_GAMES.map((g, idx) => {
          const bestInfo = perGameBest.get(g.id);
          const keys = parseControlKeycaps(g.controlsHint);
          return `
            <article class="sn-catalogue-cell" data-sp-arcade-card="${escapeHtml(g.id)}">
              <div>
                <div class="sn-cat-top">
                  <span class="sn-cat-index">${String(idx + 1).padStart(2, '0')}</span>
                  <span class="sn-tag">${escapeHtml(g.genre)}</span>
                </div>
                <h3 class="sn-cat-title">${escapeHtml(g.title)}</h3>
                <p class="sn-cat-desc">${escapeHtml(g.tagline)}</p>
                <div class="sn-cat-keys" aria-label="Controls">
                  ${keys.map((k) => `<span class="sn-keycap">${escapeHtml(k)}</span>`).join('')}
                </div>
              </div>
              <div class="sn-cat-footer">
                <span class="tabular-nums">${
                  bestInfo
                    ? `Best: <strong style="color: var(--ink-obsidian);">${bestInfo.bestScore} pts</strong>`
                    : 'Not played yet'
                }</span>
                <button
                  type="button"
                  class="text-action"
                  data-sp-launch-game="${escapeHtml(g.id)}"
                >Play &rarr;</button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderScProgressionChecklist(scLessons) {
    if (!scLessons.length) {
      return `<p class="sn-card-desc">No Success Criteria sub-skills are enabled for this class yet.</p>`;
    }

    const stageGlyph = {
      mastered: '✓',
      building: '◐',
      practising: '●',
      due: '▲',
      not_started: '○',
    };

    const filteredLessons =
      state.scLessonFilter === 'all'
        ? scLessons
        : scLessons.filter((l) => l.lessonId === state.scLessonFilter);

    const allOpen = scLessons.every((l) => state.scOpenLessonIds?.has(l.lessonId));

    return `
      <section class="sp-sc-checklist" data-sp-sc-checklist aria-label="Success Criteria Sub-Skill Progress">
        <div class="sn-filter-toolbar">
          <div class="sn-filter-group" role="group" aria-label="Filter Success Criteria by lesson">
            <button type="button" class="sn-filter-btn ${state.scLessonFilter === 'all' ? 'is-active' : ''}" data-sp-sc-lesson-filter="all">All Lessons</button>
            ${scLessons
              .map(
                (l) =>
                  `<button type="button" class="sn-filter-btn ${state.scLessonFilter === l.lessonId ? 'is-active' : ''}" data-sp-sc-lesson-filter="${escapeHtml(l.lessonId)}">L${l.lessonNumber}</button>`
              )
              .join('')}
          </div>
          <button type="button" class="btn btn-subtle btn-sm" id="sp-toggle-all-sc-btn">${allOpen ? 'Collapse All' : 'Expand All'}</button>
        </div>

        <div class="sn-status-legend" aria-label="Sub-skill status legend">
          <span class="sp-stage-text is-mastered">✓ Mastered</span>
          <span class="sp-stage-text is-building">◐ Building</span>
          <span class="sp-stage-text is-practising">● Practising</span>
          <span class="sp-stage-text is-due">▲ Due</span>
          <span class="sp-stage-text is-not_started">○ Not started</span>
        </div>

        <div class="sn-sc-lesson-list">
          ${filteredLessons
            .map((lesson) => {
              const isOpen =
                state.scLessonFilter !== 'all' || Boolean(state.scOpenLessonIds?.has(lesson.lessonId));
              return `
                <details class="sn-sc-lesson-block" ${isOpen ? 'open' : ''} data-sp-lesson-group="${escapeHtml(lesson.lessonId)}">
                  <summary class="sn-sc-lesson-summary">
                    <span class="sn-sc-lesson-left">
                      <span class="sn-tag sn-tag-dark">L${lesson.lessonNumber}</span>
                      <span class="sn-sc-lesson-title">${escapeHtml(lesson.title)}</span>
                    </span>
                    <span class="mono sn-sc-lesson-meta tabular-nums">
                      ${lesson.masteredSubSkills} / ${lesson.totalSubSkills} mastered${
                        lesson.dueSubSkills > 0
                          ? ` · <span class="sp-stage-text is-due">${lesson.dueSubSkills} due</span>`
                          : ''
                      }
                    </span>
                  </summary>
                  <div class="sn-sc-lesson-body">
                    ${lesson.criteria
                      .map(
                        (sc) => `
                      <div class="sn-sc-group" data-sp-sc-card="${escapeHtml(lesson.lessonId)}::${escapeHtml(sc.scId)}">
                        <div class="sn-sc-group-head">
                          <div>
                            <div class="sn-sc-group-title">
                              <strong class="mono tabular-nums">${escapeHtml(sc.scId.toUpperCase())}</strong>
                              <span>— ${escapeHtml(sc.label)}</span>
                            </div>
                            <p class="mono sn-sc-group-meta tabular-nums">
                              ${
                                sc.attainedLevel > 0
                                  ? `Level ${sc.attainedLevel} of ${sc.maxLevel} (${escapeHtml(sc.attainedLevelLabel)})`
                                  : `Level 0 of ${sc.maxLevel}`
                              } · ${sc.masteredSubSkills} of ${sc.totalSubSkills} sub-skills mastered${
                                sc.dueSubSkills > 0 ? ` · ${sc.dueSubSkills} due` : ''
                              }${sc.nextRecommended ? ` · Next: ${escapeHtml(sc.nextRecommended.label)}` : ''}
                            </p>
                          </div>
                          ${
                            sc.practiseItemCount > 0
                              ? `<button type="button" class="btn btn-outline btn-sm" data-sp-practice-sc="${escapeHtml(lesson.lessonId)}::${escapeHtml(sc.scId)}" data-sp-practice-label="${escapeHtml(`L${lesson.lessonNumber} ${sc.scId.toUpperCase()} · ${sc.label}`)}">Practise this SC &rarr;</button>`
                              : ''
                          }
                        </div>
                        <table class="sn-subskill-table">
                          <tbody>
                            ${sc.subSkills
                              .map(
                                (sk) => `
                              <tr data-sp-subskill="${escapeHtml(sk.skillId)}" data-sp-stage="${escapeHtml(sk.stage)}">
                                <td class="sn-subskill-code sp-subskill-level tabular-nums">L${sk.level}</td>
                                <td class="sn-subskill-name">${escapeHtml(sk.label)}</td>
                                <td class="sn-subskill-status">
                                  <span class="sp-stage-text is-${escapeHtml(sk.stage)}">${stageGlyph[sk.stage] || '○'} ${escapeHtml(sk.stageLabel)}</span>
                                </td>
                                <td class="sn-subskill-acc tabular-nums">${
                                  sk.attempts > 0
                                    ? `${sk.correct}/${sk.attempts} (${sk.accuracyPct}%)`
                                    : `${sk.totalItems} ${sk.totalItems === 1 ? 'card' : 'cards'}`
                                }</td>
                              </tr>`
                              )
                              .join('')}
                          </tbody>
                        </table>
                      </div>`
                      )
                      .join('')}
                  </div>
                </details>
              `;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  function renderMasterySection(snap) {
    const { summary, scLessons, totalSubSkills, masteredSubSkills, needsRevisionCount } = snap;
    const accText = summary.science.accuracyPct === null ? '—' : `${summary.science.accuracyPct}%`;
    const tips = (summary.science.topMisconceptions || []).slice(0, 2);

    return `
      <div class="sn-page-header">
        <div class="sn-page-header-left">
          <span class="kicker">Diagnostic Ledger · Elements &amp; Compounds</span>
          <h1 class="sn-page-title" id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">Mastery &amp; Review</h1>
          <p class="sn-page-subtitle">Success Criteria sub-skill progress, reviewed question history, and recurring misconceptions.</p>
        </div>
        <div class="mono sn-header-stat tabular-nums" data-sp-science-accuracy>${masteredSubSkills} / ${totalSubSkills} mastered · ${escapeHtml(accText)} accuracy</div>
      </div>

      ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom: 18px;">${escapeHtml(state.error)}</p>` : ''}

      ${
        tips.length > 0
          ? `<div class="sn-tips-grid" style="margin-bottom: 24px;">
              ${tips
                .map(
                  (m, idx) => `
                <div class="sn-tip-card">
                  <div class="sn-card-meta-top">
                    <span class="kicker is-maroon">Focus Tip 0${idx + 1} · ${m.count}× recurring</span>
                    ${
                      needsRevisionCount > 0
                        ? `<button type="button" class="text-action" style="font-size: 12px;" data-sp-start-revision-inline>Practise &rarr;</button>`
                        : ''
                    }
                  </div>
                  <div class="sn-tip-title">${escapeHtml(m.title)}</div>
                  ${m.tip ? `<div class="sn-tip-body">${escapeHtml(m.tip)}</div>` : ''}
                </div>`
                )
                .join('')}
            </div>`
          : ''
      }

      <div class="sn-editorial-tabs" role="tablist" aria-label="Mastery and review sections">
        <button
          type="button"
          class="sn-editorial-tab ${state.masteryTab === 'sc' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${state.masteryTab === 'sc' ? 'true' : 'false'}"
          data-sp-mastery-tab="sc"
        >
          Success Criteria &amp; Sub-Skills
          <span class="sn-tag tabular-nums">${scLessons.length} ${scLessons.length === 1 ? 'lesson' : 'lessons'}</span>
        </button>
        <button
          type="button"
          class="sn-editorial-tab ${state.masteryTab === 'history' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${state.masteryTab === 'history' ? 'true' : 'false'}"
          data-sp-mastery-tab="history"
        >
          Reviewed Questions
          <span class="sn-tag ${needsRevisionCount > 0 ? 'sn-tag-maroon' : ''} tabular-nums">${needsRevisionCount} needs revision</span>
        </button>
      </div>

      <div data-sp-mastery-panel="sc" ${state.masteryTab === 'sc' ? '' : 'hidden'}>
        ${renderScProgressionChecklist(scLessons)}
      </div>

      <div data-sp-mastery-panel="history" ${state.masteryTab === 'history' ? '' : 'hidden'}>
        ${renderReviewedQuestionsSection()}
      </div>
    `;
  }

  function renderOverview() {
    const cls = currentClassObj();
    if (!cls) {
      return renderEmptyOrLoadingHeader(
        'Spaced Practice',
        'Join a class to unlock cross-device spaced practice, the Science Arcade, and Success Criteria mastery tracking.'
      );
    }
    if (state.loading && !state.bank) {
      return renderEmptyOrLoadingHeader('Spaced Practice', 'Loading your due review schedule and mastery progress…');
    }
    if (!state.bank?.enabled) {
      return renderEmptyOrLoadingHeader(
        'Spaced Practice',
        `Spaced practice is currently paused for ${escapeHtml(cls.name)}.`
      );
    }

    const snap = buildSnapshot();
    if (state.section === 'arcade') {
      return renderArcadeSection(snap);
    }
    if (state.section === 'mastery') {
      return renderMasterySection(snap);
    }
    return renderPracticeSection(snap);
  }

  function renderActiveSession() {
    const sess = state.session;
    if (!sess) return renderOverview();
    const current = sess.items[sess.index];
    if (!current) return renderOverview();
    const turn = current.turn;
    const isRevision = sess.mode === 'revision';
    const isFreePlayItem = !isRevision && current.queueReason === 'free_play';
    const skillObj = state.bank.microSkills.find((s) => s.skillId === current.item.skillId);
    const reasonBadge = getReasonBadgeMeta({ mode: sess.mode, queueReason: current.queueReason });

    const isDraftPreviewItem = Boolean(
      io.isSandbox && current.item.reviewStatus && current.item.reviewStatus !== 'approved'
    );

    const modeBadgeLabel = isRevision
      ? 'Practice-Only Revision'
      : isFreePlayItem
        ? 'Free Play Practice'
        : 'Plain Practice';

    const counterLabel = isRevision
      ? `Due dates unchanged · ${sess.scienceCorrect}/${sess.scienceAnswered} correct`
      : isFreePlayItem
        ? `Free Play · ${sess.freePlayCorrect}/${sess.freePlayAnswered} correct`
        : `${sess.scienceCorrect}/${sess.scienceAnswered} correct`;

    const continueLabel =
      sess.index + 1 >= sess.items.length
        ? isRevision
          ? 'Finish revision'
          : 'Finish session'
        : 'Next question →';

    return `
      <div class="sp-session-wrap ${isRevision ? 'sp-revision-theme' : ''}" data-sp-active-mode="${escapeHtml(sess.mode)}" data-sp-item-id="${escapeHtml(current.item.itemId)}" data-sp-review-status="${escapeHtml(current.item.reviewStatus || 'approved')}">
        <div class="pilot-header-row">
          <div>
            <div class="pilot-role-row">
              <span class="pilot-badge ${isRevision ? 'pilot-badge-warn' : 'pilot-badge-public'}">${modeBadgeLabel}</span>
              <span class="pilot-badge ${reasonBadge.cls}" data-sp-queue-reason="${escapeHtml(current.queueReason)}">${escapeHtml(reasonBadge.label)}</span>
              <span class="pilot-muted ft-tabular">Item ${sess.index + 1} of ${sess.items.length}</span>
              ${isDraftPreviewItem ? '<span class="sp-sandbox-draft-inline" data-sp-draft-indicator>· Draft (unapproved)</span>' : ''}
            </div>
            <h3 style="margin-top: 6px;">${escapeHtml(skillObj?.label || current.item.skillId)}${sess.focusLabel ? ` <span class="pilot-muted" style="font-weight:400;font-size:0.86rem;">· ${escapeHtml(sess.focusLabel)}</span>` : ''}</h3>
          </div>
          <div class="pilot-btn-row">
            <span class="pilot-badge ft-tabular">${escapeHtml(counterLabel)}</span>
            <button type="button" class="pilot-btn pilot-btn-sm" data-sp-open-pt>Periodic Table</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="sp-exit-session-btn">${isRevision ? 'End revision' : 'End session'}</button>
          </div>
        </div>

        ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-top: 10px;">${escapeHtml(state.error)}</p>` : ''}

        ${renderQuestionCardBody({
          turn,
          draftChoice: sess.draftChoice,
          draftText: sess.draftText,
          draftBlanks: sess.draftBlanks,
          feedback: sess.feedback,
          saving: sess.saving,
          continueLabel,
          checkLabel: 'Check answer',
          showRewardLine: false,
        })}
      </div>
    `;
  }

  function renderSummary() {
    const s = state.lastSummary;
    if (!s) return renderOverview();
    const isGame = s.mode === 'game';
    const isRevision = s.mode === 'revision';
    const freePlayAnswered = Number(s.freePlayAnswered || 0);
    const freePlayCorrect = Number(s.freePlayCorrect || 0);
    const isPureFreePlay = !isGame && !isRevision && s.scienceAnswered === 0 && freePlayAnswered > 0;
    const sessionItems = Array.isArray(s.sessionItems) ? s.sessionItems : [];
    const missedEntries = sessionItems.filter((x) => !x.isCorrect);
    const correctEntries = sessionItems.filter((x) => x.isCorrect);
    const orderedEntries = [...missedEntries, ...correctEntries];
    const skillsById = new Map((state.bank?.microSkills || []).map((sk) => [sk.skillId, sk]));

    const badgeText = isRevision
      ? 'Practice-Only Revision Complete'
      : isGame
        ? `${s.gameTitle || 'Science Game'} Complete`
        : isPureFreePlay
          ? 'Free Play Complete'
          : 'Plain Practice Complete';

    let firstKpiLabel = 'Science Performance';
    let firstKpiVal = '—';
    let firstKpiSub = 'No questions answered';
    if (isRevision) {
      firstKpiLabel = 'Revision Practice';
      firstKpiVal = `${s.sciencePct ?? 0}%`;
      firstKpiSub = `${s.scienceCorrect}/${s.scienceAnswered} correct · Due dates & stats unchanged`;
    } else if (s.scienceAnswered > 0) {
      firstKpiLabel = 'Science Performance';
      firstKpiVal = `${s.sciencePct}%`;
      firstKpiSub = `${s.scienceCorrect}/${s.scienceAnswered} correct · Review dates updated${freePlayAnswered > 0 ? ` · +${freePlayCorrect}/${freePlayAnswered} free play` : ''}`;
    } else if (freePlayAnswered > 0) {
      const freePct = Math.round((freePlayCorrect / freePlayAnswered) * 100);
      firstKpiLabel = 'Free Play Practice';
      firstKpiVal = `${freePct}%`;
      firstKpiSub = `${freePlayCorrect}/${freePlayAnswered} correct · Schedule & stats unchanged`;
    }

    return `
      <div class="pilot-subpanel" data-sp-session-summary="${escapeHtml(s.mode)}">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge ${isRevision ? 'pilot-badge-warn' : isGame ? 'pilot-badge-private' : 'pilot-badge-public'}">${escapeHtml(badgeText)}</span>
            <h3 style="margin-top: 8px;">${
              isRevision
                ? 'Practice-only revision complete'
                : io.isSandbox
                  ? isGame
                    ? 'Run complete (local sandbox)'
                    : 'Session complete (local sandbox)'
                  : isGame
                    ? 'Run complete & synced'
                    : 'Session complete & synced'
            }</h3>
          </div>
          <div class="pilot-btn-row">
            ${
              isRevision && s.revisionSourceIds?.length > 0
                ? `<button type="button" class="pilot-btn" id="sp-summary-revise-again-btn">Revise again (${s.revisionSourceIds.length})</button>`
                : !isRevision && missedEntries.length > 0
                  ? `<button type="button" class="pilot-btn pilot-btn-primary" id="sp-summary-revise-missed-btn">Revise missed questions (${missedEntries.length})</button>`
                  : ''
            }
            <button type="button" class="pilot-btn ${(!isRevision && missedEntries.length > 0) ? '' : 'pilot-btn-primary'}" id="sp-back-overview-btn">Back to practice hub</button>
          </div>
        </div>

        <div class="sp-kpi-grid" style="margin-top: 14px;">
          <div class="sp-kpi-card">
            <span class="sp-kpi-label">${escapeHtml(firstKpiLabel)}</span>
            <strong class="sp-kpi-val ft-tabular">${escapeHtml(firstKpiVal)}</strong>
            <span class="pilot-muted">${escapeHtml(firstKpiSub)}</span>
          </div>
          ${
            isGame
              ? `<div class="sp-kpi-card sp-kpi-game">
                  <span class="sp-kpi-label">Game Performance (separate)</span>
                  <strong class="sp-kpi-val ft-tabular">${s.gameScore} pts</strong>
                  <span class="pilot-muted">Best streak ${s.bestStreak}× · Bonus +${s.bonusPoints} · Avg ${(s.avgResponseMs / 1000).toFixed(1)}s</span>
                </div>`
              : `<div class="sp-kpi-card">
                  <span class="sp-kpi-label">Average pace</span>
                  <strong class="sp-kpi-val ft-tabular">${(s.avgResponseMs / 1000).toFixed(1)}s</strong>
                  <span class="pilot-muted">${isRevision ? 'Practice-only mode' : 'Untimed retrieval mode'}</span>
                </div>`
          }
        </div>

        ${
          orderedEntries.length > 0
            ? `<section class="sp-summary-review" data-sp-summary-review-list style="margin-top: 18px;" aria-label="Questions reviewed this session">
                <div class="pilot-header-row">
                  <div>
                    <h4>Questions Reviewed This Session</h4>
                    <p class="pilot-muted ft-tabular">${missedEntries.length} ${missedEntries.length === 1 ? 'needs revision' : 'need revision'} · ${correctEntries.length} correct</p>
                  </div>
                </div>
                <div class="sp-rev-list" style="margin-top: 10px;">
                  ${orderedEntries
                    .map((entry, idx) => {
                      const sk = skillsById.get(entry.item.skillId);
                      return `
                        <div class="sp-summary-item-card ${entry.isCorrect ? 'is-correct' : 'is-wrong'}" data-sp-summary-item="${escapeHtml(entry.item.itemId)}" data-sp-summary-correct="${entry.isCorrect ? 'true' : 'false'}">
                          <div class="sp-rev-row-meta" style="margin-bottom: 6px;">
                            <span class="sp-rev-status ${entry.isCorrect ? 'is-correct' : 'is-wrong'}">${entry.isCorrect ? '✓ Correct' : '✗ Incorrect'}</span>
                            <span aria-hidden="true">·</span>
                            <span>${escapeHtml(sk?.label || entry.item.skillId)}</span>
                            ${entry.queueReason === 'free_play' ? '<span class="pilot-badge">Free Play</span>' : ''}
                          </div>
                          ${renderReviewedEntryDetail({
                            item: entry.item,
                            turn: entry.turn,
                            isCorrect: entry.isCorrect,
                            studentAnswerDisplay: entry.studentAnswerDisplay,
                            expectedDisplay: entry.expectedDisplay,
                            explanation: entry.explanation,
                            misconception: entry.misconception,
                            fieldResults: entry.fieldResults,
                            answerFields: entry.answerFields,
                            responseText: entry.responseText,
                            idSuffix: `sum-${idx}`,
                            showReviseButton: !entry.isCorrect,
                          })}
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </section>`
            : ''
        }
      </div>
    `;
  }

  function wireReviewedListEvents(containerEl) {
    if (!containerEl) return;
    containerEl.querySelectorAll('[data-sp-reviewed-item]').forEach((detailsEl) => {
      detailsEl.addEventListener('toggle', () => {
        const itemId = detailsEl.dataset.spReviewedItem;
        if (!itemId) return;
        const wasOpen = state.expandedReviewIds.has(itemId);
        if (detailsEl.open) {
          state.expandedReviewIds.add(itemId);
        } else {
          state.expandedReviewIds.delete(itemId);
        }
        if (detailsEl.open && !wasOpen) {
          refreshReviewedListDom();
        }
      });
    });

    containerEl.querySelectorAll('[data-sp-revise-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.dataset.spReviseItem;
        if (!itemId) return;
        startRevisionSession({ itemIds: [itemId], focusLabel: 'Single question revision' });
      });
    });
  }

  function refreshReviewedListDom() {
    const wrap = mountEl?.querySelector('[data-sp-reviewed-list-wrap]');
    if (!wrap || !state.bank) return;
    const reviewData = buildReviewedQuestionsList({
      bank: state.bank,
      progressDoc: state.progress,
      filter: state.reviewFilter,
      lessonId: state.reviewLessonFilter || null,
      search: state.reviewSearch,
      nowMs: state.nowMs,
    });
    wrap.innerHTML = renderReviewedListMarkup(reviewData);
    wireStimulusFallbacks(wrap);
    wireReviewedListEvents(wrap);
  }

  function render() {
    if (!mountEl) return;
    if (state.view === 'arcade') {
      if (activeArcadeHost && mountEl.querySelector('[data-sp-arcade-mount]')) {
        return;
      }
      mountEl.innerHTML = '<div class="sp-arcade-host-wrap" data-sp-arcade-mount></div>';
      return;
    }
    if (state.view === 'plain' || state.view === 'revision') {
      mountEl.innerHTML = renderActiveSession();
    } else if (state.view === 'summary') {
      mountEl.innerHTML = renderSummary();
    } else {
      mountEl.innerHTML = renderOverview();
    }
    wireStimulusFallbacks(mountEl);
    wireEvents();
  }

  function wireEvents() {
    if (!mountEl) return;

    mountEl.querySelector('#sp-student-class-select')?.addEventListener('change', (e) => {
      state.selectedClassId = e.target.value;
      refreshClassData();
    });

    mountEl.querySelector('#sp-plain-scope-select')?.addEventListener('change', (e) => {
      state.plainScope = e.target.value || 'due';
    });

    mountEl.querySelector('#sp-start-plain-btn')?.addEventListener('click', () => {
      startPlainSession();
    });

    mountEl.querySelector('#sp-start-plain-scoped-btn')?.addEventListener('click', () => {
      const scope = mountEl?.querySelector('#sp-plain-scope-select')?.value || state.plainScope || 'due';
      state.plainScope = scope;
      if (scope === 'due') {
        startPlainSession();
      } else {
        startPlainSession({ lessonId: scope, focusLabel: `Lesson ${scope.replace(/[^0-9]/g, '')}` });
      }
    });

    mountEl.querySelector('[data-sp-start-freeplay]')?.addEventListener('click', () => {
      startPlainSession();
    });

    mountEl.querySelectorAll('[data-sp-goto-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSec = btn.dataset.spGotoSection;
        if (!nextSec) return;
        if (typeof io.onNavigateSection === 'function') {
          io.onNavigateSection(nextSec);
        } else {
          setSection(nextSec);
        }
      });
    });

    mountEl.querySelectorAll('[data-sp-mastery-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.spMasteryTab;
        if (!nextTab || state.masteryTab === nextTab) return;
        state.masteryTab = nextTab;
        render();
      });
    });

    mountEl.querySelectorAll('[data-sp-sc-lesson-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLesson = btn.dataset.spScLessonFilter || 'all';
        if (state.scLessonFilter === nextLesson) return;
        state.scLessonFilter = nextLesson;
        render();
      });
    });

    mountEl.querySelector('#sp-toggle-all-sc-btn')?.addEventListener('click', () => {
      const scLessons = computeScProgression({
        bank: state.bank,
        progressDoc: state.progress,
        nowMs: state.nowMs,
      });
      ensureScOpenDefaults(scLessons);
      const allOpen = scLessons.every((l) => state.scOpenLessonIds.has(l.lessonId));
      if (allOpen) {
        state.scOpenLessonIds.clear();
      } else {
        scLessons.forEach((l) => state.scOpenLessonIds.add(l.lessonId));
      }
      render();
    });

    mountEl.querySelectorAll('[data-sp-lesson-group]').forEach((detailsEl) => {
      detailsEl.addEventListener('toggle', () => {
        const lid = detailsEl.dataset.spLessonGroup;
        if (!lid) return;
        if (!(state.scOpenLessonIds instanceof Set)) state.scOpenLessonIds = new Set();
        if (detailsEl.open) state.scOpenLessonIds.add(lid);
        else state.scOpenLessonIds.delete(lid);
      });
    });

    mountEl.querySelectorAll('[data-sp-launch-game]').forEach((btn) => {
      btn.addEventListener('click', () => {
        startArcadeGame(btn.dataset.spLaunchGame || DEFAULT_GAME_ID);
      });
    });

    mountEl.querySelector('#sp-revise-missed-btn')?.addEventListener('click', () => {
      startRevisionSession({
        lessonId: state.reviewLessonFilter || null,
        focusLabel: 'Missed & lapsed questions (practice only)',
      });
    });

    mountEl.querySelectorAll('[data-sp-start-revision-inline]').forEach((btn) => {
      btn.addEventListener('click', () => {
        startRevisionSession({
          focusLabel: 'Missed & lapsed questions (practice only)',
        });
      });
    });

    mountEl.querySelector('#sp-summary-revise-missed-btn')?.addEventListener('click', () => {
      const missedIds = state.lastSummary?.missedItemIds || [];
      if (missedIds.length === 0) return;
      startRevisionSession({
        itemIds: missedIds,
        focusLabel: 'Session missed questions (practice only)',
      });
    });

    mountEl.querySelector('#sp-summary-revise-again-btn')?.addEventListener('click', () => {
      const ids = state.lastSummary?.revisionSourceIds || [];
      if (ids.length === 0) return;
      startRevisionSession({
        itemIds: ids,
        focusLabel: state.lastSummary?.focusLabel || 'Practice-only revision',
      });
    });

    mountEl.querySelectorAll('[data-sp-review-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextFilter = btn.dataset.spReviewFilter;
        if (!nextFilter || state.reviewFilter === nextFilter) return;
        state.reviewFilter = nextFilter;
        render();
      });
    });

    mountEl.querySelector('#sp-review-lesson-select')?.addEventListener('change', (e) => {
      state.reviewLessonFilter = e.target.value || '';
      refreshReviewedListDom();
    });

    mountEl.querySelector('#sp-review-search')?.addEventListener('input', (e) => {
      state.reviewSearch = e.target.value || '';
      refreshReviewedListDom();
    });

    wireReviewedListEvents(mountEl);

    mountEl.querySelectorAll('[data-sp-practice-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lessonId, scId] = String(btn.dataset.spPracticeSc || '').split('::');
        const focusLabel = btn.dataset.spPracticeLabel || `${lessonId} ${scId}`;
        if (!lessonId) return;
        startPlainSession({ lessonId, scId: scId || null, focusLabel });
      });
    });

    mountEl.querySelector('[data-sp-open-pt]')?.addEventListener('click', () => {
      openPeriodicTableModal({ showTimerButton: false });
    });

    wireQuestionCardInputs({
      containerEl: mountEl,
      isLocked: () => Boolean(state.session?.feedback || state.session?.saving),
      onSelectMcq: (choice) => {
        if (state.session) state.session.draftChoice = choice;
      },
      onInputStructured: (val) => {
        if (state.session) state.session.draftText = val;
      },
      onInputBlank: (key, val) => {
        if (state.session) {
          state.session.draftBlanks = { ...(state.session.draftBlanks || {}), [key]: val };
        }
      },
      onCheck: () => submitCurrentAnswer(),
      onNext: () => advanceQuestion(),
    });

    mountEl.querySelector('#sp-exit-session-btn')?.addEventListener('click', () => {
      finishSession();
    });

    mountEl.querySelector('#sp-back-overview-btn')?.addEventListener('click', () => {
      teardownArcade();
      state.view = 'overview';
      state.lastSummary = null;
      refreshClassData();
    });
  }

  function startPlain(opts = {}) {
    if (!state.bank || !state.bank.enabled) return;
    startPlainSession(opts);
  }

  function startGame(gameId = DEFAULT_GAME_ID) {
    if (!state.bank || !state.bank.enabled) return;
    startArcadeGame(gameId || DEFAULT_GAME_ID);
  }

  function startRevision(opts = {}) {
    if (!state.bank || !state.bank.enabled) return;
    startRevisionSession({
      lessonId: opts.lessonId ?? (state.reviewLessonFilter || null),
      itemIds: opts.itemIds ?? null,
      scId: opts.scId ?? null,
      focusLabel: opts.focusLabel || 'Missed & lapsed questions (practice only)',
    });
  }

  return {
    mount,
    destroy,
    reload,
    setNowMs,
    setSection,
    setSelectedClass,
    startPlain,
    startGame,
    startRevision,
    getSnapshot: buildSnapshot,
  };
}
