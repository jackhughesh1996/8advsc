/**
 * Phase 5: Student Spaced Practice UI
 *
 * Provides two modes backed by the exact same shared question bank & Firestore scheduler:
 *  1. Plain Practice — calm, untimed retrieval with immediate explanations & next review dates.
 *  2. Isotope Surge (Game Mode) — timed combo-multiplier challenge updating the same review
 *     schedule while keeping game score/streak metrics strictly separated from science mastery.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  buildDueQueue,
  materializePracticePrompt,
  evaluatePracticeResponse,
  summarizeStudentPractice,
  computeScProgression,
  formatNextReviewLabel,
  calculateGamePoints,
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

const GAME_DURATION_MS = 60_000;
const PLAIN_SESSION_LIMIT = 8;
const GAME_SESSION_LIMIT = 8;

const DEFAULT_ADAPTER = {
  isSandbox: false,
  getNowMs: (uid) => getPracticeNowMs(uid),
  loadWorkspace: (classId, uid) => loadPracticeWorkspaceForStudent(classId, uid),
  recordReview: (args) => recordPracticeReview(args),
  recordSessionSummary: (args) => recordPracticeSessionSummary(args),
  onStateChange: null,
};

export function createStudentSpacedPracticeController({ adapter = null } = {}) {
  const io = { ...DEFAULT_ADAPTER, ...(adapter || {}) };
  let mountEl = null;
  let loadToken = 0;
  let gameTimerHandle = null;

  const state = {
    uid: null,
    classes: [],
    selectedClassId: null,
    loading: false,
    error: '',
    nowMs: Date.now(),
    bank: null,
    progress: null,
    view: 'overview', // 'overview' | 'plain' | 'game' | 'summary'
    session: null,
    lastSummary: null,
  };

  function clearGameTimer() {
    if (gameTimerHandle) {
      window.clearInterval(gameTimerHandle);
      gameTimerHandle = null;
    }
  }

  function destroy() {
    clearGameTimer();
    loadToken += 1;
    mountEl = null;
  }

  function getClassId(c) {
    return c?.id || c?.classId || null;
  }

  function currentClassObj() {
    return state.classes.find((c) => getClassId(c) === state.selectedClassId) || state.classes[0] || null;
  }

  function notifyHost() {
    if (typeof io.onStateChange === 'function') {
      io.onStateChange({
        bank: state.bank,
        progress: state.progress,
        nowMs: state.nowMs,
        view: state.view,
      });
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
      clearGameTimer();
      state.view = 'overview';
      state.session = null;
      state.lastSummary = null;
    }
    return refreshClassData();
  }

  function setNowMs(nextNowMs, { resetView = false } = {}) {
    if (!Number.isFinite(Number(nextNowMs))) return;
    state.nowMs = Number(nextNowMs);
    if (resetView && (state.view === 'plain' || state.view === 'game')) {
      clearGameTimer();
      state.view = 'overview';
      state.session = null;
    }
    notifyHost();
    render();
  }

  function mount({ mountEl: el, uid, classes, forceReload = false }) {
    mountEl = el;
    if (!mountEl) return;
    const prevKey = `${state.uid}:${state.classes.map((c) => getClassId(c)).join(',')}`;
    state.uid = uid;
    state.classes = Array.isArray(classes) ? classes : [];
    if (!state.selectedClassId || !state.classes.some((c) => getClassId(c) === state.selectedClassId)) {
      state.selectedClassId = getClassId(state.classes[0]);
    }
    const nextKey = `${state.uid}:${state.classes.map((c) => getClassId(c)).join(',')}`;
    if (forceReload || prevKey !== nextKey || !state.bank) {
      state.view = 'overview';
      state.session = null;
      state.lastSummary = null;
      clearGameTimer();
      refreshClassData();
    } else {
      notifyHost();
      render();
    }
  }

  function startSession(mode, { includeAhead = false, lessonId = null, scId = null, skillId = null, focusLabel = '' } = {}) {
    if (!state.bank || !state.uid) return;
    clearGameTimer();
    const cards = state.progress?.cards || {};
    const limit = mode === 'game' ? GAME_SESSION_LIMIT : PLAIN_SESSION_LIMIT;
    const built = buildDueQueue({
      bank: state.bank,
      cards,
      nowMs: state.nowMs,
      limit,
      includeAhead: includeAhead || mode === 'game',
      lessonId,
      scId,
      skillId,
    });

    if (built.queue.length === 0) {
      state.error = focusLabel
        ? `No enabled spaced practice items are available yet for ${focusLabel}.`
        : 'No practice questions are enabled for this class yet.';
      render();
      return;
    }

    const dayKey = toDayKey(state.nowMs);
    const items = built.queue.map((entry) => {
      const reviewNumber = Number(entry.card?.totalAttempts || 0) + 1;
      const turn = materializePracticePrompt({
        item: entry.item,
        studentUid: state.uid,
        reviewNumber,
        dayKey,
      });
      return {
        ...entry,
        turn,
      };
    });

    const startedPerf = performance.now();
    state.session = {
      mode,
      focusLabel,
      items,
      index: 0,
      draftChoice: null,
      draftText: '',
      draftBlanks: {},
      feedback: null,
      saving: false,
      scienceAnswered: 0,
      scienceCorrect: 0,
      gameScore: 0,
      bonusPoints: 0,
      streak: 0,
      bestStreak: 0,
      responseTimesMs: [],
      questionStartedPerf: startedPerf,
      gameEndsPerf: mode === 'game' ? startedPerf + GAME_DURATION_MS : null,
      endedByTimer: false,
    };
    state.view = mode;
    state.error = '';
    render();

    if (mode === 'game') {
      gameTimerHandle = window.setInterval(() => {
        if (!state.session || state.view !== 'game') {
          clearGameTimer();
          return;
        }
        const rem = Math.max(0, state.session.gameEndsPerf - performance.now());
        const badge = mountEl?.querySelector('[data-sp-game-timer]');
        if (badge) {
          badge.textContent = `${Math.ceil(rem / 1000)}s`;
        }
        if (rem <= 0) {
          state.session.endedByTimer = true;
          finishSession();
        }
      }, 250);
    }
  }

  async function submitCurrentAnswer() {
    const sess = state.session;
    const cls = currentClassObj();
    if (!sess || !cls || sess.saving || sess.feedback) return;
    const current = sess.items[sess.index];
    if (!current) return;

    const turn = current.turn;
    if (turn.renderedKind === 'mcq' && !Number.isInteger(sess.draftChoice)) {
      state.error = 'Select an answer option before checking.';
      render();
      return;
    }
    if (turn.renderedKind === 'structured' && !String(sess.draftText || '').trim()) {
      state.error = 'Type an answer before checking.';
      render();
      return;
    }
    if (turn.renderedKind === 'multi_blank') {
      const fields = Array.isArray(turn.fields) ? turn.fields : [];
      const missing = fields.find((f) => !String(sess.draftBlanks?.[f.key] || '').trim());
      if (missing) {
        state.error = `Fill in "${missing.label || missing.key}" before checking.`;
        render();
        return;
      }
    }

    state.error = '';
    sess.saving = true;
    render();

    const responseMs = Math.max(250, Math.round(performance.now() - sess.questionStartedPerf));
    const response =
      turn.renderedKind === 'mcq'
        ? { selectedOption: sess.draftChoice }
        : turn.renderedKind === 'multi_blank'
          ? { fields: { ...(sess.draftBlanks || {}) } }
          : { text: sess.draftText };

    const evalResult = evaluatePracticeResponse({
      turn,
      response,
      bank: state.bank,
    });

    const isCorrect = Boolean(evalResult.isCorrect);
    sess.scienceAnswered += 1;
    if (isCorrect) sess.scienceCorrect += 1;
    sess.responseTimesMs.push(responseMs);

    let ptsInfo = { totalPoints: 0, basePoints: 0, speedBonus: 0, multiplier: 1 };
    if (sess.mode === 'game') {
      if (isCorrect) {
        sess.streak += 1;
        sess.bestStreak = Math.max(sess.bestStreak, sess.streak);
        ptsInfo = calculateGamePoints({ isCorrect: true, nextStreak: sess.streak, responseMs });
        sess.gameScore += ptsInfo.totalPoints;
        sess.bonusPoints += ptsInfo.speedBonus;
      } else {
        sess.streak = 0;
      }
    }

    try {
      const { progress, nextCard } = await io.recordReview({
        classId: getClassId(cls),
        studentUid: state.uid,
        displayName: cls.displayName,
        existingProgress: state.progress,
        item: current.item,
        isCorrect,
        misconceptionId: evalResult.misconceptionId,
        mode: sess.mode,
        nowMs: state.nowMs,
      });
      state.progress = progress;
      notifyHost();
      const rawFieldRes = evalResult.fieldResults;
      const fieldResultsMap = {};
      if (Array.isArray(rawFieldRes)) {
        for (const r of rawFieldRes) {
          if (r?.key) fieldResultsMap[r.key] = r;
        }
      } else if (rawFieldRes && typeof rawFieldRes === 'object') {
        for (const [k, r] of Object.entries(rawFieldRes)) {
          if (r && typeof r === 'object') {
            fieldResultsMap[k] = { key: k, ...r };
          }
        }
      }
      sess.feedback = {
        isCorrect,
        expectedDisplay: evalResult.expectedDisplay,
        explanation: evalResult.explanation || '',
        fieldResults: fieldResultsMap,
        misconception: evalResult.misconception,
        nextReviewLabel: formatNextReviewLabel(nextCard, state.nowMs),
        pointsAwarded: ptsInfo.totalPoints,
        speedBonus: ptsInfo.speedBonus,
        multiplier: ptsInfo.multiplier,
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
    clearGameTimer();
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

    if (sess.scienceAnswered > 0) {
      try {
        state.progress = await io.recordSessionSummary({
          classId: getClassId(cls),
          studentUid: state.uid,
          displayName: cls.displayName,
          existingProgress: state.progress,
          mode: sess.mode,
          scienceAnswered: sess.scienceAnswered,
          scienceCorrect: sess.scienceCorrect,
          gameScore: sess.gameScore,
          bonusPoints: sess.bonusPoints,
          bestStreak: sess.bestStreak,
          avgResponseMs,
          nowMs: state.nowMs,
        });
        notifyHost();
      } catch (err) {
        state.error = err?.message || 'Could not save session summary.';
      }
    }

    state.lastSummary = {
      mode: sess.mode,
      scienceAnswered: sess.scienceAnswered,
      scienceCorrect: sess.scienceCorrect,
      sciencePct: sess.scienceAnswered > 0 ? Math.round((sess.scienceCorrect / sess.scienceAnswered) * 100) : 0,
      gameScore: sess.gameScore,
      bonusPoints: sess.bonusPoints,
      bestStreak: sess.bestStreak,
      avgResponseMs,
      endedByTimer: sess.endedByTimer,
    };
    state.session = null;
    state.view = 'summary';
    render();
  }

  function renderOverview() {
    const cls = currentClassObj();
    if (!cls) {
      return `
        <h2 id="student-practice-heading">Spaced Practice &amp; Science Game</h2>
        <p class="pilot-muted" style="margin-top: 8px;">Join a class to unlock cross-device spaced practice and Isotope Surge.</p>
      `;
    }
    if (state.loading && !state.bank) {
      return `
        <h2 id="student-practice-heading">Spaced Practice &amp; Science Game</h2>
        <p class="pilot-muted" style="margin-top: 8px;">Loading your due review schedule…</p>
      `;
    }
    if (!state.bank?.enabled) {
      return `
        <h2 id="student-practice-heading">Spaced Practice &amp; Science Game</h2>
        <p class="pilot-muted" style="margin-top: 8px;">Spaced practice is currently paused for ${escapeHtml(cls.name)}.</p>
      `;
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
    const readyCount = dueInfo.dueCount + dueInfo.newCount;

    const classSelector =
      state.classes.length > 1
        ? `<div class="pilot-field" style="max-width: 260px;">
            <label for="sp-student-class-select">Practice class</label>
            <select id="sp-student-class-select">
              ${state.classes
                .map(
                  (c) =>
                    `<option value="${escapeHtml(getClassId(c))}" ${getClassId(c) === getClassId(cls) ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                )
                .join('')}
            </select>
          </div>`
        : `<span class="pilot-badge">${escapeHtml(cls.name)}</span>`;

    return `
      <div class="pilot-header-row">
        <div>
          <p class="course-eyebrow">${io.isSandbox ? 'Student Preview Sandbox · Local Mode' : 'Cross-Device Review Scheduler'}</p>
          <h2 id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">Spaced Practice &amp; Isotope Surge</h2>
          <p class="pilot-muted">${
            io.isSandbox
              ? 'Exact student review queue, visual stimuli, fill-in-the-blank grading, and SC checklist. Progress stays in your browser only.'
              : 'Due questions recur automatically across days and devices. Both modes update the same review history.'
          }</p>
        </div>
        ${io.isSandbox ? '' : classSelector}
      </div>

      ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-top: 10px;">${escapeHtml(state.error)}</p>` : ''}

      <div class="sp-kpi-grid" style="margin-top: 14px;">
        <div class="sp-kpi-card" data-sp-due-count>
          <span class="sp-kpi-label">Due for review</span>
          <strong class="sp-kpi-val ft-tabular">${summary.science.dueCount}</strong>
          <span class="pilot-muted">${summary.science.unseenCount} new · ${summary.science.masteredCount} mastered</span>
        </div>
        <div class="sp-kpi-card" data-sp-science-accuracy>
          <span class="sp-kpi-label">Science accuracy</span>
          <strong class="sp-kpi-val ft-tabular">${summary.science.accuracyPct === null ? '—' : `${summary.science.accuracyPct}%`}</strong>
          <span class="pilot-muted">${summary.science.totalCorrect}/${summary.science.totalAnswered} correct across ${summary.science.activeDaysCount} ${summary.science.activeDaysCount === 1 ? 'day' : 'days'}</span>
        </div>
        <div class="sp-kpi-card sp-kpi-game" data-sp-game-best>
          <span class="sp-kpi-label">Isotope Surge best (game)</span>
          <strong class="sp-kpi-val ft-tabular">${summary.game.bestScore} pts</strong>
          <span class="pilot-muted">${summary.game.gamesPlayed} ${summary.game.gamesPlayed === 1 ? 'run' : 'runs'} · Best streak ${summary.game.bestStreak}×</span>
        </div>
      </div>

      <div class="sp-mode-grid" style="margin-top: 16px;">
        <div class="pilot-subpanel sp-mode-card">
          <div class="pilot-role-row">
            <span class="pilot-badge pilot-badge-public">Untimed · Calm focus</span>
            ${dueInfo.dueCount > 0 ? `<span class="pilot-badge pilot-badge-warn">${dueInfo.dueCount} due now</span>` : ''}
          </div>
          <h3 style="margin-top: 8px;">Plain Practice</h3>
          <p class="pilot-muted">Work through due review questions at your own pace with immediate explanations and misconception tips.</p>
          <div class="pilot-btn-row" style="margin-top: 12px;">
            <button type="button" class="pilot-btn pilot-btn-primary" id="sp-start-plain-btn">
              ${readyCount > 0 ? `Start Plain Practice (${Math.min(PLAIN_SESSION_LIMIT, readyCount)} items)` : 'Practice ahead of schedule'}
            </button>
          </div>
        </div>

        <div class="pilot-subpanel sp-mode-card sp-mode-card-game">
          <div class="pilot-role-row">
            <span class="pilot-badge pilot-badge-private">60s Arcade · Same queue</span>
            <span class="pilot-badge">Combo multiplier up to 4×</span>
          </div>
          <h3 style="margin-top: 8px;">Isotope Surge</h3>
          <p class="pilot-muted">Charge the reactor core by answering due science questions accurately and quickly. Game score is tracked separately from science mastery.</p>
          <div class="pilot-btn-row" style="margin-top: 12px;">
            <button type="button" class="pilot-btn pilot-btn-primary" id="sp-start-game-btn">Play Isotope Surge</button>
          </div>
        </div>
      </div>

      ${renderScProgressionChecklist()}

      ${
        summary.science.topMisconceptions.length > 0
          ? `<div class="pilot-subpanel" style="margin-top: 14px;">
              <strong>Focus tips from your recent answers</strong>
              <ul class="pilot-list" style="margin-top: 8px;">
                ${summary.science.topMisconceptions
                  .map(
                    (m) => `
                  <li class="pilot-row">
                    <div class="pilot-row-main">
                      <span class="pilot-row-title">${escapeHtml(m.title)}</span>
                      ${m.tip ? `<span class="pilot-muted">${escapeHtml(m.tip)}</span>` : ''}
                    </div>
                    <span class="pilot-badge ft-tabular">${m.count}×</span>
                  </li>`
                  )
                  .join('')}
              </ul>
            </div>`
          : ''
      }
    `;
  }

  function renderScProgressionChecklist() {
    const lessons = computeScProgression({
      bank: state.bank,
      progressDoc: state.progress,
      nowMs: state.nowMs,
    });
    if (!lessons.length) return '';

    const stageGlyph = {
      mastered: '✓',
      building: '◐',
      practising: '●',
      due: '▲',
      not_started: '○',
    };

    return `
      <section class="sp-sc-checklist" data-sp-sc-checklist style="margin-top: 18px;" aria-label="Success Criteria Sub-Skill Progress">
        <div class="pilot-header-row">
          <div>
            <h3>Success Criteria &amp; Sub-Skill Progress</h3>
            <p class="pilot-muted">Each Success Criterion is broken into focused sub-skills so you can see exactly what you have mastered and practise one target at a time.</p>
          </div>
        </div>

        <div class="sp-sc-lesson-list">
          ${lessons
            .map(
              (lesson) => `
            <details class="sp-sc-lesson-group" ${lesson.dueSubSkills > 0 || lesson.lessonNumber <= 2 ? 'open' : ''} data-sp-lesson-group="${escapeHtml(lesson.lessonId)}">
              <summary class="sp-sc-lesson-summary">
                <span class="sp-sc-lesson-title">
                  <strong class="ft-tabular">Lesson ${lesson.lessonNumber}</strong> · ${escapeHtml(lesson.title)}
                </span>
                <span class="sp-sc-lesson-meta ft-tabular">
                  ${lesson.masteredSubSkills}/${lesson.totalSubSkills} mastered${lesson.dueSubSkills > 0 ? ` · <span class="sp-stage-text is-due">${lesson.dueSubSkills} due</span>` : ''}
                </span>
              </summary>
              <div class="sp-sc-criteria-grid">
                ${lesson.criteria
                  .map(
                    (sc) => `
                  <div class="sp-sc-card" data-sp-sc-card="${escapeHtml(lesson.lessonId)}::${escapeHtml(sc.scId)}">
                    <div class="sp-sc-card-head">
                      <div>
                        <div class="sp-sc-label-line">
                          <strong class="ft-tabular">${escapeHtml(sc.scId.toUpperCase())}</strong>
                          <span>· ${escapeHtml(sc.label)}</span>
                        </div>
                        <p class="pilot-muted sp-sc-summary-line ft-tabular">
                          ${sc.masteredSubSkills} of ${sc.totalSubSkills} sub-skills mastered${sc.dueSubSkills > 0 ? ` · ${sc.dueSubSkills} due` : ''}${sc.nextRecommended ? ` · Next: ${escapeHtml(sc.nextRecommended.label)}` : ''}
                        </p>
                      </div>
                      ${
                        sc.practiseItemCount > 0
                          ? `<button type="button" class="pilot-btn pilot-btn-sm" data-sp-practice-sc="${escapeHtml(lesson.lessonId)}::${escapeHtml(sc.scId)}" data-sp-practice-label="${escapeHtml(`L${lesson.lessonNumber} ${sc.scId.toUpperCase()} · ${sc.label}`)}">Practise this SC</button>`
                          : ''
                      }
                    </div>
                    <ul class="sp-subskill-list">
                      ${sc.subSkills
                        .map(
                          (sk) => `
                        <li class="sp-subskill-row" data-sp-subskill="${escapeHtml(sk.skillId)}" data-sp-stage="${escapeHtml(sk.stage)}">
                          <div class="sp-subskill-main">
                            <span class="sp-stage-text is-${escapeHtml(sk.stage)}">${stageGlyph[sk.stage] || '○'} ${escapeHtml(sk.stageLabel)}</span>
                            <span class="sp-subskill-name">${escapeHtml(sk.label)}</span>
                          </div>
                          <span class="pilot-muted ft-tabular sp-subskill-stat">${sk.attempts > 0 ? `${sk.correct}/${sk.attempts} (${sk.accuracyPct}%)` : `${sk.totalItems} ${sk.totalItems === 1 ? 'card' : 'cards'}`}</span>
                        </li>`
                        )
                        .join('')}
                    </ul>
                  </div>`
                  )
                  .join('')}
              </div>
            </details>`
            )
            .join('')}
        </div>
      </section>
    `;
  }

  function renderActiveSession() {
    const sess = state.session;
    if (!sess) return renderOverview();
    const current = sess.items[sess.index];
    if (!current) return renderOverview();
    const turn = current.turn;
    const isGame = sess.mode === 'game';
    const skillObj = state.bank.microSkills.find((s) => s.skillId === current.item.skillId);
    const reasonBadge =
      current.queueReason === 'lapse'
        ? { label: 'Retry missed item', cls: 'pilot-badge-warn' }
        : current.queueReason === 'due'
          ? { label: 'Due for review', cls: 'pilot-badge-private' }
          : current.queueReason === 'ahead'
            ? { label: 'Ahead of schedule', cls: '' }
            : { label: 'New skill', cls: 'pilot-badge-public' };

    const remSec = isGame ? Math.ceil(Math.max(0, sess.gameEndsPerf - performance.now()) / 1000) : null;
    const chargePct = isGame ? Math.min(100, Math.round((sess.scienceCorrect / Math.max(1, sess.items.length)) * 100)) : 0;

    const isDraftPreviewItem = Boolean(
      io.isSandbox && current.item.reviewStatus && current.item.reviewStatus !== 'approved'
    );

    return `
      <div class="sp-session-wrap ${isGame ? 'sp-game-theme' : ''}" data-sp-active-mode="${escapeHtml(sess.mode)}" data-sp-item-id="${escapeHtml(current.item.itemId)}" data-sp-review-status="${escapeHtml(current.item.reviewStatus || 'approved')}">
        <div class="pilot-header-row">
          <div>
            <div class="pilot-role-row">
              <span class="pilot-badge ${isGame ? 'pilot-badge-private' : 'pilot-badge-public'}">${isGame ? 'Isotope Surge · Game' : 'Plain Practice'}</span>
              <span class="pilot-badge ${reasonBadge.cls}" data-sp-queue-reason="${escapeHtml(current.queueReason)}">${escapeHtml(reasonBadge.label)}</span>
              <span class="pilot-muted ft-tabular">Item ${sess.index + 1} of ${sess.items.length}</span>
              ${isDraftPreviewItem ? '<span class="sp-sandbox-draft-inline" data-sp-draft-indicator>· Draft (unapproved)</span>' : ''}
            </div>
            <h3 style="margin-top: 6px;">${escapeHtml(skillObj?.label || current.item.skillId)}${sess.focusLabel ? ` <span class="pilot-muted" style="font-weight:400;font-size:0.86rem;">· ${escapeHtml(sess.focusLabel)}</span>` : ''}</h3>
          </div>
          <div class="pilot-btn-row">
            ${
              isGame
                ? `<span class="pilot-badge pilot-badge-warn ft-tabular" data-sp-game-timer>${remSec}s</span>
                   <span class="pilot-badge ft-tabular" data-sp-game-score>${sess.gameScore} pts</span>
                   <span class="pilot-badge ft-tabular" data-sp-game-streak>Streak ${sess.streak}×</span>`
                : `<span class="pilot-badge ft-tabular">${sess.scienceCorrect}/${sess.scienceAnswered} correct</span>`
            }
            <button type="button" class="pilot-btn pilot-btn-sm" id="sp-exit-session-btn">End session</button>
          </div>
        </div>

        ${
          isGame
            ? `<div class="sp-reactor-bar" aria-label="Reactor charge ${chargePct}%">
                <div class="sp-reactor-fill" style="width: ${chargePct}%;"></div>
              </div>`
            : ''
        }

        ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-top: 10px;">${escapeHtml(state.error)}</p>` : ''}

        ${(() => {
          const tableOpts =
            turn.renderedKind === 'multi_blank'
              ? {
                  enabled: true,
                  mode: 'multi_blank',
                  fields: turn.fields || [],
                  values: sess.draftBlanks || {},
                  fieldResults: sess.feedback?.fieldResults || null,
                  disabled: Boolean(sess.feedback),
                  idPrefix: 'sp-blank-',
                  inputAttr: 'data-sp-blank-key',
                }
              : turn.renderedKind === 'structured'
                ? {
                    enabled: true,
                    mode: 'structured',
                    value: sess.draftText,
                    placeholder: turn.inputPlaceholder || 'Enter your answer',
                    ariaLabel: turn.renderedPrompt || 'Your answer',
                    inputId: 'sp-structured-input',
                    disabled: Boolean(sess.feedback),
                    structuredResult: sess.feedback
                      ? {
                          isCorrect: sess.feedback.isCorrect,
                          expectedDisplay: sess.feedback.expectedDisplay || '',
                        }
                      : null,
                  }
                : null;
          const stimRendered = renderInteractiveStimulus(turn.stimulus, tableOpts);
          const remainingFields =
            turn.renderedKind === 'multi_blank'
              ? (turn.fields || []).filter((f) => !stimRendered.renderedKeys.has(f.key))
              : [];

          return `
        <article class="ft-question-card" style="margin-top: 14px;">
          ${stimRendered.html}
          <p class="ft-question-prompt">${escapeHtml(turn.renderedPrompt)}</p>
          ${
            turn.renderedKind === 'mcq'
              ? `<div class="ft-mcq-options" role="radiogroup" aria-label="Practice question options">
                  ${(turn.renderedOptions || [])
                    .map((opt, idx) => {
                      const checked = sess.draftChoice === idx;
                      const locked = Boolean(sess.feedback);
                      const isCorrectOpt = locked && turn.evalMeta?.correctIndex === idx;
                      const isWrongChosen = locked && checked && !isCorrectOpt;
                      return `
                        <label class="ft-mcq-option ${checked ? 'is-chosen' : ''} ${isCorrectOpt ? 'sp-opt-correct' : ''} ${isWrongChosen ? 'sp-opt-wrong' : ''}">
                          <input type="radio" name="sp-mcq" value="${idx}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''} data-sp-mcq="${idx}" />
                          <span>${escapeHtml(opt)}</span>
                        </label>
                      `;
                    })
                    .join('')}
                </div>`
              : turn.renderedKind === 'multi_blank'
                ? remainingFields.length > 0
                  ? `<div class="sp-multi-blank-grid" data-sp-multi-blank>
                      ${remainingFields
                        .map((f, fIdx) => {
                          const val = sess.draftBlanks?.[f.key] ?? '';
                          const fRes = sess.feedback?.fieldResults?.[f.key] || null;
                          const stateCls = fRes ? (fRes.isCorrect ? 'is-blank-correct' : 'is-blank-wrong') : '';
                          return `
                            <div class="pilot-field sp-blank-field ${stateCls}">
                              <label for="sp-blank-${escapeHtml(f.key)}">${escapeHtml(f.label || f.key)}</label>
                              <input
                                id="sp-blank-${escapeHtml(f.key)}"
                                type="text"
                                class="ft-structured-input"
                                maxlength="120"
                                data-sp-blank-key="${escapeHtml(f.key)}"
                                data-sp-blank-index="${fIdx}"
                                value="${escapeHtml(val)}"
                                placeholder="${escapeHtml(f.placeholder || 'Enter answer')}"
                                ${sess.feedback ? 'disabled' : ''}
                              />
                              ${
                                fRes
                                  ? `<span class="sp-blank-result ${fRes.isCorrect ? 'is-ok' : 'is-err'}">${fRes.isCorrect ? '✓ Correct' : `✗ Expected: ${escapeHtml(fRes.expectedDisplay || '')}`}</span>`
                                  : ''
                              }
                            </div>
                          `;
                        })
                        .join('')}
                    </div>`
                  : ''
                : stimRendered.usedStructuredInput
                  ? turn.inputHint
                    ? `<p class="pilot-muted qb-table-structured-hint">${escapeHtml(turn.inputHint)}</p>`
                    : ''
                  : `<div class="pilot-field" style="margin-top: 8px;">
                      <label for="sp-structured-input">Your answer</label>
                      <input id="sp-structured-input" type="text" class="ft-structured-input" maxlength="120" value="${escapeHtml(sess.draftText)}" placeholder="${escapeHtml(turn.inputPlaceholder || 'Enter your answer')}" ${sess.feedback ? 'disabled' : ''} />
                      ${turn.inputHint ? `<span class="pilot-muted">${escapeHtml(turn.inputHint)}</span>` : ''}
                    </div>`
          }`;
        })()}

          ${
            sess.feedback
              ? `<div class="sp-feedback-box ${sess.feedback.isCorrect ? 'is-correct' : 'is-wrong'}" role="status" data-sp-feedback>
                  <div class="pilot-header-row">
                    <strong>${sess.feedback.isCorrect ? 'Correct!' : 'Not quite yet'}</strong>
                    <span class="pilot-badge">${escapeHtml(sess.feedback.nextReviewLabel)}</span>
                  </div>
                  ${
                    sess.feedback.isCorrect && isGame
                      ? `<p class="pilot-muted" style="margin-top: 4px;">Game points: +${sess.feedback.pointsAwarded} pts (${sess.feedback.multiplier}× multiplier${sess.feedback.speedBonus ? `, +${sess.feedback.speedBonus} speed bonus` : ''})</p>`
                      : ''
                  }
                  ${
                    !sess.feedback.isCorrect && sess.feedback.expectedDisplay
                      ? `<p style="margin-top: 6px;"><strong>Expected answer:</strong> ${escapeHtml(sess.feedback.expectedDisplay)}</p>`
                      : ''
                  }
                  ${
                    sess.feedback.explanation
                      ? `<p style="margin-top: 6px;">${escapeHtml(sess.feedback.explanation)}</p>`
                      : ''
                  }
                  ${
                    sess.feedback.misconception
                      ? `<p style="margin-top: 6px;"><strong>${escapeHtml(sess.feedback.misconception.title)}:</strong> ${escapeHtml(sess.feedback.misconception.explanation)}</p>
                         ${sess.feedback.misconception.tip ? `<p class="pilot-muted" style="margin-top: 4px;"><strong>Tip:</strong> ${escapeHtml(sess.feedback.misconception.tip)}</p>` : ''}`
                      : ''
                  }
                </div>`
              : ''
          }

          <div class="pilot-btn-row" style="margin-top: 14px; justify-content: flex-end;">
            ${
              sess.feedback
                ? `<button type="button" class="pilot-btn pilot-btn-primary" id="sp-next-btn">${sess.index + 1 >= sess.items.length ? 'Finish session' : 'Next question →'}</button>`
                : `<button type="button" class="pilot-btn pilot-btn-primary" id="sp-check-btn" ${sess.saving ? 'disabled' : ''}>${sess.saving ? 'Saving…' : 'Check answer'}</button>`
            }
          </div>
        </article>
      </div>
    `;
  }

  function renderSummary() {
    const s = state.lastSummary;
    if (!s) return renderOverview();
    const isGame = s.mode === 'game';
    return `
      <div class="pilot-subpanel" data-sp-session-summary="${escapeHtml(s.mode)}">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge ${isGame ? 'pilot-badge-private' : 'pilot-badge-public'}">${isGame ? 'Isotope Surge Complete' : 'Plain Practice Complete'}</span>
            <h3 style="margin-top: 8px;">${
              s.endedByTimer
                ? io.isSandbox
                  ? 'Time up — Reactor cycle saved locally'
                  : 'Time up — Reactor cycle saved'
                : io.isSandbox
                  ? 'Session complete (local sandbox)'
                  : 'Session complete & synced'
            }</h3>
          </div>
          <button type="button" class="pilot-btn pilot-btn-primary" id="sp-back-overview-btn">Back to practice hub</button>
        </div>

        <div class="sp-kpi-grid" style="margin-top: 14px;">
          <div class="sp-kpi-card">
            <span class="sp-kpi-label">Science Performance</span>
            <strong class="sp-kpi-val ft-tabular">${s.sciencePct}%</strong>
            <span class="pilot-muted">${s.scienceCorrect}/${s.scienceAnswered} correct · Review dates updated</span>
          </div>
          ${
            isGame
              ? `<div class="sp-kpi-card sp-kpi-game">
                  <span class="sp-kpi-label">Game Performance (separate)</span>
                  <strong class="sp-kpi-val ft-tabular">${s.gameScore} pts</strong>
                  <span class="pilot-muted">Best streak ${s.bestStreak}× · Speed bonus +${s.bonusPoints} · Avg ${(s.avgResponseMs / 1000).toFixed(1)}s</span>
                </div>`
              : `<div class="sp-kpi-card">
                  <span class="sp-kpi-label">Average pace</span>
                  <strong class="sp-kpi-val ft-tabular">${(s.avgResponseMs / 1000).toFixed(1)}s</strong>
                  <span class="pilot-muted">Untimed retrieval mode</span>
                </div>`
          }
        </div>
      </div>
    `;
  }

  function render() {
    if (!mountEl) return;
    if (state.view === 'plain' || state.view === 'game') {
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

    mountEl.querySelector('#sp-start-plain-btn')?.addEventListener('click', () => {
      const dueInfo = buildDueQueue({
        bank: state.bank,
        cards: state.progress?.cards || {},
        nowMs: state.nowMs,
        limit: PLAIN_SESSION_LIMIT,
      });
      startSession('plain', { includeAhead: dueInfo.dueCount + dueInfo.newCount === 0 });
    });

    mountEl.querySelector('#sp-start-game-btn')?.addEventListener('click', () => {
      startSession('game', { includeAhead: true });
    });

    mountEl.querySelectorAll('[data-sp-practice-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lessonId, scId] = String(btn.dataset.spPracticeSc || '').split('::');
        const focusLabel = btn.dataset.spPracticeLabel || `${lessonId} ${scId}`;
        if (!lessonId || !scId) return;
        startSession('plain', { lessonId, scId, includeAhead: true, focusLabel });
      });
    });

    mountEl.querySelectorAll('[data-sp-mcq]').forEach((input) => {
      input.addEventListener('change', (e) => {
        if (!state.session || state.session.feedback) return;
        state.session.draftChoice = Number.parseInt(e.target.value, 10);
        render();
      });
    });

    const structInput = mountEl.querySelector('#sp-structured-input');
    if (structInput) {
      structInput.addEventListener('input', (e) => {
        if (state.session) state.session.draftText = e.target.value;
      });
      structInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !state.session?.feedback) {
          e.preventDefault();
          submitCurrentAnswer();
        }
      });
    }

    const blankInputs = Array.from(mountEl.querySelectorAll('[data-sp-blank-key]'));
    blankInputs.forEach((inp, idx) => {
      inp.addEventListener('input', (e) => {
        const key = inp.dataset.spBlankKey;
        if (state.session && key) {
          state.session.draftBlanks = { ...(state.session.draftBlanks || {}), [key]: e.target.value };
        }
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !state.session?.feedback) {
          e.preventDefault();
          const next = blankInputs[idx + 1];
          if (next) next.focus();
          else submitCurrentAnswer();
        }
      });
    });

    mountEl.querySelector('#sp-check-btn')?.addEventListener('click', () => {
      submitCurrentAnswer();
    });

    mountEl.querySelector('#sp-next-btn')?.addEventListener('click', () => {
      advanceQuestion();
    });

    mountEl.querySelector('#sp-exit-session-btn')?.addEventListener('click', () => {
      finishSession();
    });

    mountEl.querySelector('#sp-back-overview-btn')?.addEventListener('click', () => {
      state.view = 'overview';
      state.lastSummary = null;
      refreshClassData();
    });
  }

  return { mount, destroy, reload, setNowMs };
}
