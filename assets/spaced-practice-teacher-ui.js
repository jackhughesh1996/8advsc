/**
 * Phase 5: Teacher Spaced Practice Dashboard, By-Question Analytics,
 * Class Misconceptions Ledger & Bank Settings
 *
 * Explicitly separates Science Performance (accuracy, plain vs. game science %, mastered/due
 * counts, weakest skills, misconceptions) from Game Performance (game runs, high score,
 * combo streak, response speed).
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  WEEKLY_ACTIVE_TARGET,
  createSharedPracticeBank,
  resolveClassPracticeBank,
  sanitizeClassGoal,
  summarizeStudentPractice,
  summarizeClassPracticeQuestions,
  summarizeClassMisconceptions,
  summarizeClassReactor,
  computeConsistencyClub,
  getMelbourneIsoWeekKey,
  computeScProgression,
} from './spaced-practice-engine.js';
import {
  getPracticeNowMs,
  loadClassPracticeConfig,
  saveClassPracticeConfig,
  listClassPracticeProgress,
  loadClassGoalContributions,
} from './spaced-practice-service.js';
import { loadUnitApprovedBankOverlays } from './question-bank-service.js';
import { getUnitSlideGroundingIndex } from './question-bank-engine.js';

export function createTeacherSpacedPracticeController() {
  let mountEl = null;
  let loadToken = 0;

  const state = {
    uid: null,
    classObj: null,
    rosterMemberships: [],
    loading: false,
    savingConfig: false,
    statusMsg: '',
    statusTone: 'neutral',
    viewMode: 'practice-insights', // 'practice-insights' | 'settings'
    analyticsTab: 'student', // 'student' | 'question' | 'misconceptions'
    questionFilter: 'all', // 'all' | 'reteach' | 'attempted' | 'custom'
    questionSearch: '',
    showConfig: false,
    selectedStudentUid: null,
    nowMs: Date.now(),
    config: null,
    approvedOverlays: null,
    bank: createSharedPracticeBank({ slideIndex: getUnitSlideGroundingIndex('elements-and-compounds') }),
    progressRows: [],
    contribRows: [],
    onPreviewAsStudent: null,
    onSummaryChange: null,
    onOpenSettings: null,
    onSubViewChange: null,
  };

  function destroy() {
    loadToken += 1;
    mountEl = null;
    state.onSummaryChange = null;
    state.onOpenSettings = null;
    state.onPreviewAsStudent = null;
    state.onSubViewChange = null;
  }

  function buildStudentSummaries() {
    const activeRoster = state.rosterMemberships.filter((m) => m.status === 'active');
    const byUid = new Map(state.progressRows.map((row) => [row.studentUid || row.id, row]));

    const entries = activeRoster.map((m) => {
      const progressDoc = byUid.get(m.studentUid) || null;
      const summary = summarizeStudentPractice({
        bank: state.bank,
        progressDoc,
        nowMs: state.nowMs,
      });
      return {
        studentUid: m.studentUid,
        displayName: m.displayName || progressDoc?.displayName || m.studentEmail,
        studentEmail: m.studentEmail || '',
        progressDoc,
        summary,
      };
    });

    const rosterSet = new Set(activeRoster.map((m) => m.studentUid));
    for (const row of state.progressRows) {
      const uid = row.studentUid || row.id;
      if (!rosterSet.has(uid)) {
        entries.push({
          studentUid: uid,
          displayName: `${row.displayName || 'Student'} (inactive)`,
          studentEmail: '',
          progressDoc: row,
          summary: summarizeStudentPractice({
            bank: state.bank,
            progressDoc: row,
            nowMs: state.nowMs,
          }),
        });
      }
    }

    return entries;
  }

  function computeCohortAggregates(entries) {
    let classSciCorrect = 0;
    let classSciTotal = 0;
    let plainCorrect = 0;
    let plainAnswered = 0;
    let gameCorrect = 0;
    let gameAnswered = 0;
    let classDueTotal = 0;
    let totalGamesPlayed = 0;
    let topGameScore = 0;

    for (const e of entries) {
      const sci = e.summary.science;
      const game = e.summary.game;
      classSciCorrect += sci.totalCorrect;
      classSciTotal += sci.totalAnswered;
      plainCorrect += sci.plainCorrect;
      plainAnswered += sci.plainAnswered;
      gameCorrect += sci.gameCorrect;
      gameAnswered += sci.gameAnswered;
      classDueTotal += sci.dueCount;
      totalGamesPlayed += game.gamesPlayed;
      topGameScore = Math.max(topGameScore, game.bestScore);
    }

    const pct = (c, n) => (n > 0 ? Math.round((c / n) * 100) : null);
    const classSciPct = pct(classSciCorrect, classSciTotal);
    const plainAccuracyPct = pct(plainCorrect, plainAnswered);
    const gameSciAccuracyPct = pct(gameCorrect, gameAnswered);

    const watchlistStudents = entries
      .filter((e) => {
        const sci = e.summary.science;
        return (
          (sci.totalAnswered > 0 && (sci.accuracyPct ?? 100) < 65) ||
          sci.dueCount >= 8 ||
          sci.topMisconceptions.length > 0
        );
      })
      .sort((a, b) => (a.summary.science.accuracyPct ?? 100) - (b.summary.science.accuracyPct ?? 100))
      .slice(0, 4)
      .map((e) => ({
        studentUid: e.studentUid,
        displayName: e.displayName,
        accuracyPct: e.summary.science.accuracyPct,
        dueCount: e.summary.science.dueCount,
        weakestSkill: e.summary.science.weakestSkill?.label || '',
        topMisc: e.summary.science.topMisconceptions[0]?.title || '',
      }));

    return {
      classSciCorrect,
      classSciTotal,
      classSciPct,
      plainAccuracyPct,
      gameSciAccuracyPct,
      classDueTotal,
      totalGamesPlayed,
      topGameScore,
      watchlistStudents,
    };
  }

  function emitSummary(entries = null, cohort = null, miscSummary = null) {
    if (typeof state.onSummaryChange !== 'function' || !state.classObj) return;
    const resolvedEntries = entries || buildStudentSummaries();
    const resolvedCohort = cohort || computeCohortAggregates(resolvedEntries);
    const resolvedMisc =
      miscSummary || summarizeClassMisconceptions({ bank: state.bank, studentEntries: resolvedEntries });
    const shared = createSharedPracticeBank({
      approvedOverlays: state.approvedOverlays,
      slideIndex: getUnitSlideGroundingIndex('elements-and-compounds'),
    });

    state.onSummaryChange({
      classId: state.classObj.id,
      loading: state.loading,
      bankEnabled: state.bank.enabled,
      enabledSkillCount: (state.bank.enabledSkillIds || []).length,
      totalSkillCount: shared.microSkills.length,
      totalBankItems: (state.bank.items || []).length,
      ...resolvedCohort,
      misconceptionCount: resolvedMisc.totalMisconceptions,
      totalSlips: resolvedMisc.totalSlips,
      topMisconception: resolvedMisc.rows[0] || null,
    });
  }

  async function refresh() {
    if (!state.classObj?.id || !state.uid) return;
    const token = ++loadToken;
    state.loading = true;
    state.statusMsg = '';
    render();
    try {
      const [nowMs, config, rows, approvedOverlays, contribRows] = await Promise.all([
        getPracticeNowMs(state.uid),
        loadClassPracticeConfig(state.classObj.id),
        listClassPracticeProgress(state.classObj.id),
        loadUnitApprovedBankOverlays('elements-and-compounds'),
        loadClassGoalContributions(state.classObj.id, { forceRefresh: true }),
      ]);
      if (token !== loadToken) return;
      state.nowMs = nowMs;
      state.config = config;
      state.approvedOverlays = approvedOverlays;
      state.bank = resolveClassPracticeBank(config, {
        approvedOverlays,
        slideIndex: getUnitSlideGroundingIndex('elements-and-compounds'),
      });
      state.progressRows = rows;
      state.contribRows = Array.isArray(contribRows) ? contribRows : [];
      state.loading = false;
      render();
    } catch (err) {
      if (token !== loadToken) return;
      state.loading = false;
      state.statusMsg = err?.message || 'Could not load class spaced practice analytics.';
      state.statusTone = 'error';
      render();
    }
  }

  function applyViewSelection(nextView, { subTab = undefined, inspectStudentUid = undefined } = {}) {
    if (nextView === 'settings') {
      state.viewMode = 'settings';
    } else if (nextView === 'misconceptions') {
      state.viewMode = 'practice-insights';
      state.analyticsTab = 'misconceptions';
    } else if (nextView === 'mastery' || nextView === 'practice-insights') {
      state.viewMode = 'practice-insights';
      if (subTab && ['student', 'question', 'misconceptions'].includes(subTab)) {
        state.analyticsTab = subTab;
      }
    } else if (subTab && ['student', 'question', 'misconceptions'].includes(subTab)) {
      state.analyticsTab = subTab;
    }
    if (inspectStudentUid !== undefined) {
      state.selectedStudentUid = inspectStudentUid;
      if (inspectStudentUid) state.analyticsTab = 'student';
    }
  }

  function mount({
    mountEl: el,
    uid,
    classObj,
    rosterMemberships,
    viewMode,
    analyticsTab,
    onPreviewAsStudent,
    onSummaryChange,
    onOpenSettings,
    onSubViewChange,
  }) {
    if (typeof onPreviewAsStudent === 'function') state.onPreviewAsStudent = onPreviewAsStudent;
    if (typeof onSummaryChange === 'function') state.onSummaryChange = onSummaryChange;
    if (typeof onOpenSettings === 'function') state.onOpenSettings = onOpenSettings;
    if (typeof onSubViewChange === 'function') state.onSubViewChange = onSubViewChange;
    mountEl = el;
    if (!mountEl) return;

    const classChanged = state.classObj?.id !== classObj?.id;
    state.uid = uid;
    state.classObj = classObj || null;
    state.rosterMemberships = Array.isArray(rosterMemberships) ? rosterMemberships : [];
    applyViewSelection(viewMode, { subTab: analyticsTab });

    if (classChanged) {
      state.selectedStudentUid = null;
      state.showConfig = false;
      state.config = null;
      state.progressRows = [];
      state.contribRows = [];
      refresh();
    } else {
      render();
    }
  }

  function setView(nextView, { subTab = undefined, inspectStudentUid = undefined } = {}) {
    applyViewSelection(nextView, { subTab, inspectStudentUid });
    render();
  }

  function renderConfigPanel({ embedded = false } = {}) {
    const shared = createSharedPracticeBank({ approvedOverlays: state.approvedOverlays });
    const enabledSet = new Set(state.bank.enabledSkillIds || []);
    const customItems = Array.isArray(state.config?.customItems) ? state.config.customItems : [];

    const goal = sanitizeClassGoal(state.config?.classGoal);
    return `
      <div class="pilot-subpanel ${embedded ? '' : 'sp-config-inline'}" ${embedded ? '' : 'style="margin-top: 14px;"'} data-sp-config-panel>
        <div class="pilot-header-row">
          <div>
            <h3>Class Practice Bank &amp; Sub-Skill Settings</h3>
            <p class="pilot-muted">Control which syllabus sub-skills enter ${escapeHtml(state.classObj.name)}'s active Spaced Practice and Science Arcade pool.</p>
          </div>
          <span class="meta-line mono tabular-nums">${enabledSet.size} / ${shared.microSkills.length} enabled</span>
        </div>

        <form class="pilot-form" id="sp-config-form" style="margin-top: 12px;">
          <label class="sp-checkbox-row">
            <input type="checkbox" name="enabled" ${state.bank.enabled ? 'checked' : ''} />
            <span>Enable Spaced Practice &amp; Science Arcade for ${escapeHtml(state.classObj.name)}</span>
          </label>
          <fieldset class="sp-skill-fieldset">
            <legend>Enabled sub-skills (${enabledSet.size}/${shared.microSkills.length})</legend>
            <div class="sp-skill-check-grid">
              ${shared.microSkills
                .map(
                  (sk) => `
                <label class="sp-checkbox-row">
                  <input type="checkbox" name="skillId" value="${escapeHtml(sk.skillId)}" ${enabledSet.has(sk.skillId) ? 'checked' : ''} />
                  <span><strong class="ft-tabular">${escapeHtml(sk.lessonRef)}${sk.scId ? ` ${escapeHtml(sk.scId.toUpperCase())}` : ''}</strong> · ${escapeHtml(sk.label)}</span>
                </label>`
                )
                .join('')}
            </div>
          </fieldset>
          <div class="pilot-btn-row">
            <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm" ${state.savingConfig ? 'disabled' : ''}>
              ${state.savingConfig ? 'Saving…' : 'Save bank settings'}
            </button>
          </div>
        </form>

        <form class="pilot-form sp-class-goal-form" id="sp-class-goal-form" style="margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--border-hairline);" data-sp-goal-form>
          <div class="pilot-header-row">
            <div>
              <h4>Weekly Class Co-op Goal (&ldquo;Class Reactor&rdquo;)</h4>
              <p class="pilot-muted">Everyone&rsquo;s daily reviews and in-lesson checks power a shared Monday&ndash;Sunday class battery. No individual leaderboards or accuracy shaming.</p>
            </div>
          </div>
          <label class="sp-checkbox-row">
            <input type="checkbox" name="goalEnabled" data-sp-goal-enabled ${goal.enabled ? 'checked' : ''} />
            <span>Enable Weekly Class Reactor goal for ${escapeHtml(state.classObj.name)}</span>
          </label>
          <div class="pilot-two-col">
            <div class="pilot-field">
              <label for="sp-goal-target">Weekly target reviews (20&ndash;5000)</label>
              <input id="sp-goal-target" name="targetReviews" data-sp-goal-target type="number" min="20" max="5000" step="10" value="${goal.targetReviews}" required />
            </div>
            <div class="pilot-field">
              <label for="sp-goal-reward">Class reward label (optional, max 80 chars)</label>
              <input id="sp-goal-reward" name="rewardLabel" data-sp-goal-reward type="text" maxlength="80" value="${escapeHtml(goal.rewardLabel)}" placeholder="e.g. 5-min Science Trivia on Friday" />
            </div>
          </div>
          <div class="pilot-btn-row">
            <button type="submit" class="pilot-btn pilot-btn-sm" id="sp-save-goal-btn" ${state.savingConfig ? 'disabled' : ''}>
              ${state.savingConfig ? 'Saving…' : 'Save co-op goal'}
            </button>
          </div>
        </form>

        <form class="pilot-form" id="sp-add-custom-item-form" style="margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--border-hairline);">
          <h4>Add custom MCQ to class bank (${customItems.length}/40)</h4>
          <div class="pilot-two-col">
            <div class="pilot-field">
              <label for="sp-custom-skill">Micro-skill</label>
              <select id="sp-custom-skill" name="skillId">
                ${shared.microSkills
                  .map((sk) => `<option value="${escapeHtml(sk.skillId)}">${escapeHtml(sk.lessonRef)}: ${escapeHtml(sk.label)}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="pilot-field">
              <label for="sp-custom-prompt">Question prompt</label>
              <input id="sp-custom-prompt" name="prompt" type="text" required maxlength="800" placeholder="e.g. Which particle determines an element's atomic number?" />
            </div>
          </div>
          <div class="pilot-two-col">
            <div class="pilot-field">
              <label for="sp-custom-opt0">Correct option</label>
              <input id="sp-custom-opt0" name="opt0" type="text" required maxlength="240" placeholder="Proton" />
            </div>
            <div class="pilot-field">
              <label for="sp-custom-opt1">Distractor option</label>
              <input id="sp-custom-opt1" name="opt1" type="text" required maxlength="240" placeholder="Neutron" />
            </div>
          </div>
          <button type="submit" class="pilot-btn pilot-btn-sm" ${state.savingConfig ? 'disabled' : ''}>Add question to class bank</button>
        </form>
      </div>
    `;
  }

  function renderStudentDetail(entry) {
    if (!entry) return '';
    const { science, game, recentRuns } = entry.summary;
    const scProgression = computeScProgression({
      bank: state.bank,
      progressDoc: entry.progressDoc,
      nowMs: state.nowMs,
    });
    return `
      <div class="pilot-subpanel" style="margin-top: 16px;" data-sp-student-detail="${escapeHtml(entry.studentUid)}">
        <div class="pilot-header-row">
          <div>
            <h4>${escapeHtml(entry.displayName)} — Science vs. Game Breakdown</h4>
            <p class="pilot-muted">Plain science accuracy: ${science.plainAccuracyPct === null ? '—' : `${science.plainAccuracyPct}% (${science.plainCorrect}/${science.plainAnswered})`} · Game science accuracy: ${science.gameScienceAccuracyPct === null ? '—' : `${science.gameScienceAccuracyPct}% (${science.gameCorrect}/${science.gameAnswered})`} · Best game score: ${game.bestScore} pts</p>
          </div>
          <button type="button" class="pilot-btn pilot-btn-sm" id="sp-close-detail-btn">Close detail</button>
        </div>

        <div class="pilot-two-col" style="margin-top: 12px;">
          <div>
            <strong>Science Mastery by Success Criterion &amp; Sub-Skill</strong>
            <div class="sp-teacher-sc-breakdown" style="margin-top: 6px;">
              ${
                scProgression.length > 0
                  ? scProgression
                      .map(
                        (lesson) => `
                      <div class="sp-teacher-lesson-block">
                        <div class="sp-teacher-lesson-head ft-tabular">
                          <strong>L${lesson.lessonNumber} · ${escapeHtml(lesson.title)}</strong>
                          <span class="pilot-muted">${lesson.masteredSubSkills}/${lesson.totalSubSkills} mastered</span>
                        </div>
                        <ul class="ft-skill-breakdown-list">
                          ${lesson.criteria
                            .flatMap((sc) =>
                              sc.subSkills.map(
                                (sk) => `
                              <li>
                                <div>
                                  <span>${escapeHtml(sk.label)}</span>
                                  <small class="pilot-muted ft-tabular">${escapeHtml(sc.scId.toUpperCase())} (Level ${sc.attainedLevel}/${sc.maxLevel}) · L${sk.level} · <span class="sp-stage-text is-${escapeHtml(sk.stage)}">${escapeHtml(sk.stageLabel)}</span></small>
                                </div>
                                <span class="ft-tabular">${sk.attempts > 0 ? `${sk.correct}/${sk.attempts} (${sk.accuracyPct}%)` : 'Not started'}</span>
                              </li>`
                              )
                            )
                            .join('')}
                        </ul>
                      </div>`
                      )
                      .join('')
                  : '<p class="pilot-muted">No enabled sub-skills yet.</p>'
              }
            </div>
          </div>
          <div>
            <strong>Recent Sessions (Plain vs. Game)</strong>
            ${
              recentRuns.length > 0
                ? `<ul class="pilot-list" style="margin-top: 6px;">
                    ${recentRuns
                      .slice(0, 6)
                      .map((r) => {
                        const sciAns = Number(r.scienceAnswered || 0);
                        const sciCor = Number(r.scienceCorrect || 0);
                        const freeAns = Number(r.freePlayAnswered || 0);
                        const freeCor = Number(r.freePlayCorrect || 0);
                        const pct = sciAns > 0 ? Math.round((sciCor / sciAns) * 100) : 0;
                        const sciText =
                          sciAns > 0
                            ? `Science: ${sciCor}/${sciAns} (${pct}%)${freeAns > 0 ? ` · +${freeAns} free play` : ''}`
                            : `Free Play: ${freeCor}/${freeAns} (schedule unchanged)`;
                        const badgeText =
                          r.mode === 'game' ? `Game: ${r.gameTitle || 'Science Arcade'}` : 'Plain Practice';
                        return `
                          <li class="pilot-row">
                            <div class="pilot-row-main">
                              <span class="pilot-badge ${r.mode === 'game' ? 'pilot-badge-private' : 'pilot-badge-public'}">${escapeHtml(badgeText)}</span>
                              <span class="pilot-muted">${escapeHtml(sciText)}</span>
                            </div>
                            <span class="ft-tabular pilot-muted">${r.mode === 'game' ? `${r.gameScore} pts · ${r.bestStreak}×` : `${(Number(r.avgResponseMs || 0) / 1000).toFixed(1)}s avg`}</span>
                          </li>`;
                      })
                      .join('')}
                  </ul>`
                : '<p class="pilot-muted" style="margin-top: 6px;">No completed sessions recorded yet.</p>'
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderByQuestionPanel(entries) {
    const qAnalytics = summarizeClassPracticeQuestions({
      bank: state.bank,
      studentEntries: entries,
      nowMs: state.nowMs,
    });
    const query = state.questionSearch.trim().toLowerCase();

    const filteredRows = qAnalytics.rows.filter((row) => {
      if (state.questionFilter === 'reteach' && !row.needsReteach) return false;
      if (state.questionFilter === 'attempted' && row.totalAttempts === 0) return false;
      if (state.questionFilter === 'custom' && !row.isCustom) return false;
      if (query) {
        const hay = `${row.prompt} ${row.skillLabel} ${row.lessonRef} ${row.scLabel} ${row.topMisconception?.title || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    return `
      <div class="sp-question-ledger" data-sp-question-analytics style="margin-top: 14px;">
        <div class="sn-toolbar" style="margin-bottom: 12px;">
          <div class="sn-filter-group" role="group" aria-label="Filter practice questions">
            <button type="button" class="sn-filter-btn ${state.questionFilter === 'all' ? 'is-active' : ''}" aria-pressed="${state.questionFilter === 'all'}" data-sp-q-filter="all">All (${qAnalytics.totalQuestions})</button>
            <button type="button" class="sn-filter-btn ${state.questionFilter === 'reteach' ? 'is-active' : ''}" aria-pressed="${state.questionFilter === 'reteach'}" data-sp-q-filter="reteach">Needs Reteach (${qAnalytics.reteachQuestions})</button>
            <button type="button" class="sn-filter-btn ${state.questionFilter === 'attempted' ? 'is-active' : ''}" aria-pressed="${state.questionFilter === 'attempted'}" data-sp-q-filter="attempted">Attempted (${qAnalytics.attemptedQuestions})</button>
            ${
              qAnalytics.customQuestions > 0
                ? `<button type="button" class="sn-filter-btn ${state.questionFilter === 'custom' ? 'is-active' : ''}" aria-pressed="${state.questionFilter === 'custom'}" data-sp-q-filter="custom">Custom (${qAnalytics.customQuestions})</button>`
                : ''
            }
          </div>
          <div class="sn-search-wrap">
            <input type="search" id="sp-q-search" class="sn-search-input" value="${escapeHtml(state.questionSearch)}" placeholder="Search prompt, skill, or misconception…" aria-label="Search practice questions" />
          </div>
        </div>

        ${
          filteredRows.length === 0
            ? '<p class="pilot-muted" style="padding: 16px 0;">No practice items match this filter yet.</p>'
            : `
              <div class="sp-table-wrap">
                <table class="sp-analytics-table">
                  <thead>
                    <tr>
                      <th style="width: 150px;">Lesson &amp; Skill</th>
                      <th>Question Prompt</th>
                      <th style="width: 115px;">Accuracy</th>
                      <th style="width: 130px;">Plain vs. Game</th>
                      <th style="width: 120px;">Lapses / Due</th>
                      <th style="width: 125px;">Reteach</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filteredRows
                      .map((r) => {
                        const accText = r.accuracyPct === null ? '—' : `${r.accuracyPct}%`;
                        const accCls =
                          r.accuracyPct === null
                            ? ''
                            : r.accuracyPct < 65
                              ? 'is-maroon'
                              : r.accuracyPct >= 80
                                ? 'is-green'
                                : '';
                        const plainTxt = r.plainAccuracyPct === null ? '—' : `${r.plainAccuracyPct}%`;
                        const gameTxt = r.gameAccuracyPct === null ? '—' : `${r.gameAccuracyPct}%`;
                        return `
                          <tr data-sp-question-row="${escapeHtml(r.itemId)}">
                            <td>
                              <strong class="ft-tabular">${escapeHtml(r.lessonRef || 'Class')}${r.scId ? ` · ${escapeHtml(r.scId.toUpperCase())}` : ''}</strong>
                              <div class="pilot-muted" style="font-size: 0.76rem;">${escapeHtml(r.skillLabel)}${r.isCustom ? ' · Custom' : ''}</div>
                            </td>
                            <td>
                              <div class="ft-q-prompt-cell">${escapeHtml(r.prompt)}</div>
                              ${
                                r.topMisconception
                                  ? `<div class="pilot-muted" style="font-size: 0.76rem; margin-top: 3px;">Top misconception: <strong>${escapeHtml(r.topMisconception.title)}</strong> (${r.topMisconception.count}×)</div>`
                                  : ''
                              }
                            </td>
                            <td class="ft-tabular">
                              <strong class="ft-q-pct ${accCls}">${escapeHtml(accText)}</strong>
                              <div class="pilot-muted" style="font-size: 0.76rem;">${r.totalCorrect}/${r.totalAttempts} · ${r.studentsSeen} student${r.studentsSeen === 1 ? '' : 's'}</div>
                            </td>
                            <td class="ft-tabular">
                              <span>Plain ${escapeHtml(plainTxt)}</span>
                              <div class="pilot-muted" style="font-size: 0.76rem;">Game ${escapeHtml(gameTxt)}</div>
                            </td>
                            <td class="ft-tabular">
                              <strong>${r.totalLapses} lapse${r.totalLapses === 1 ? '' : 's'}</strong>
                              <div class="pilot-muted" style="font-size: 0.76rem;">${r.currentlyDueCount} due · ${r.masteredStudents} mastered</div>
                            </td>
                            <td>
                              ${
                                r.reteachHref
                                  ? `<a class="text-action" href="${escapeHtml(r.reteachHref)}" title="${escapeHtml(r.slideTitle || 'Open grounded slide')}">Reteach Slide &rarr;</a>`
                                  : '<span class="pilot-muted">Class custom</span>'
                              }
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
        }
      </div>
    `;
  }

  function renderMisconceptionsPanel(entries, miscSummary) {
    return `
      <div data-teacher-misconceptions style="margin-top: 14px;">
        <p class="pilot-muted" style="margin-bottom: 12px;">Recurring diagnostic errors captured across Spaced Practice &amp; Science Arcade cards, mapped directly to affected students and the grounded lesson slide for reteaching.</p>
        ${
          state.loading && entries.length === 0
            ? '<p class="pilot-muted" style="margin-top: 14px;">Analysing class misconception records…</p>'
            : miscSummary.rows.length === 0
              ? `
                <div class="pilot-subpanel" style="margin-top: 14px;">
                  <strong>No recurring misconceptions flagged yet</strong>
                  <p class="pilot-muted" style="margin-top: 4px;">As students complete Spaced Practice and Science Arcade items in ${escapeHtml(state.classObj.name)}, diagnostic misconceptions appear here with direct links to the exact slide to reteach.</p>
                </div>
              `
              : `
                <div class="tcd-misc-list" style="margin-top: 14px;">
                  ${miscSummary.rows
                    .map(
                      (m) => `
                    <article class="tcd-misc-card" data-tcd-misconception="${escapeHtml(m.misconceptionId)}">
                      <div class="tcd-misc-head">
                        <div>
                          <div class="kicker">
                            ${m.lessonNumber ? `Lesson ${m.lessonNumber}` : 'Unit Bank'}${m.scId ? ` · ${escapeHtml(m.scId.toUpperCase())}` : ''}${m.skillLabel ? ` · ${escapeHtml(m.skillLabel)}` : ''}
                          </div>
                          <h4 class="tcd-misc-title">${escapeHtml(m.title)}</h4>
                        </div>
                        <div class="tcd-misc-counts ft-tabular">
                          <strong>${m.affectedCount} student${m.affectedCount === 1 ? '' : 's'}</strong>
                          <span class="pilot-muted">${m.totalSlips} slip${m.totalSlips === 1 ? '' : 's'}</span>
                        </div>
                      </div>
                      ${m.explanation ? `<p class="tcd-misc-exp">${escapeHtml(m.explanation)}</p>` : ''}
                      ${m.tip ? `<p class="pilot-muted" style="font-size: 0.84rem;"><strong>Teaching prompt:</strong> ${escapeHtml(m.tip)}</p>` : ''}
                      <div class="tcd-misc-footer">
                        <div class="tcd-misc-students">
                          <span class="pilot-muted" style="font-size: 0.78rem;">Affected students:</span>
                          ${m.affectedStudents
                            .map(
                              (st) => `
                            <button type="button" class="text-action" data-sp-inspect-from-misc="${escapeHtml(st.studentUid)}">
                              ${escapeHtml(st.displayName)} (${st.count}×)
                            </button>`
                            )
                            .join('<span class="meta-sep">·</span>')}
                        </div>
                        <div class="pilot-btn-row">
                          ${
                            m.reteachHref
                              ? `<a class="pilot-btn pilot-btn-primary pilot-btn-sm" href="${escapeHtml(m.reteachHref)}" data-tcd-reteach-link>${
                                  m.slideTitle ? `Reteach: ${escapeHtml(m.slideTitle)}` : 'Reteach Slide'
                                } &rarr;</a>`
                              : ''
                          }
                        </div>
                      </div>
                    </article>
                  `
                    )
                    .join('')}
                </div>
              `
        }
      </div>
    `;
  }

  function render() {
    if (!mountEl || !state.classObj) return;
    const entries = buildStudentSummaries();
    const cohort = computeCohortAggregates(entries);
    const miscSummary = summarizeClassMisconceptions({ bank: state.bank, studentEntries: entries });
    emitSummary(entries, cohort, miscSummary);

    const selectedEntry = entries.find((e) => e.studentUid === state.selectedStudentUid) || null;

    if (state.viewMode === 'settings') {
      mountEl.innerHTML = `
        <div data-teacher-spaced-practice data-teacher-bank-settings>
          ${
            state.statusMsg
              ? `<p class="pilot-status-msg" role="status" data-tone="${escapeHtml(state.statusTone)}" style="margin-bottom: 12px;">${escapeHtml(state.statusMsg)}</p>`
              : ''
          }
          ${renderConfigPanel({ embedded: true })}
        </div>
      `;
      wireEvents();
      return;
    }

    mountEl.innerHTML = `
      <div data-teacher-spaced-practice>
        <div class="pilot-header-row">
          <div>
            <p class="course-eyebrow">Retrieval Analytics &amp; Diagnostics · Science vs. Arcade</p>
            <h3>Practice Insights (${escapeHtml(state.classObj.name)})</h3>
            <p class="pilot-muted">Science understanding (accuracy, retention, misconceptions) is reported separately from game metrics (score, streak, speed).</p>
          </div>
          <div class="pilot-btn-row">
            ${state.onPreviewAsStudent ? '<button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="sp-preview-student-btn">Preview as Student</button>' : ''}
            <button type="button" class="pilot-btn pilot-btn-sm" id="sp-open-bank-settings-btn">Class Practice Settings</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="sp-teacher-refresh-btn">Refresh</button>
          </div>
        </div>

        ${
          state.statusMsg
            ? `<p class="pilot-status-msg" role="status" data-tone="${escapeHtml(state.statusTone)}" style="margin-top: 10px;">${escapeHtml(state.statusMsg)}</p>`
            : ''
        }

        <div class="sp-kpi-grid" style="margin-top: 14px;">
          <div class="sp-kpi-card">
            <span class="sp-kpi-label">Class Science Accuracy</span>
            <strong class="sp-kpi-val ft-tabular">${cohort.classSciPct === null ? '—' : `${cohort.classSciPct}%`}</strong>
            <span class="pilot-muted">${cohort.classSciCorrect}/${cohort.classSciTotal} answers · ${cohort.classDueTotal} items due across class</span>
          </div>
          <div class="sp-kpi-card">
            <span class="sp-kpi-label">Active Misconceptions</span>
            <strong class="sp-kpi-val ft-tabular">${miscSummary.totalMisconceptions}</strong>
            <span class="pilot-muted">${miscSummary.totalSlips} diagnostic slip${miscSummary.totalSlips === 1 ? '' : 's'} flagged</span>
          </div>
          <div class="sp-kpi-card sp-kpi-game">
            <span class="sp-kpi-label">Game Activity (separate)</span>
            <strong class="sp-kpi-val ft-tabular">${cohort.totalGamesPlayed} runs</strong>
            <span class="pilot-muted">Class high score: ${cohort.topGameScore} pts (Science Arcade)</span>
          </div>
        </div>

        <div class="ft-marking-view-bar" style="margin-top: 14px;">
          <div class="qb-segmented" role="tablist" aria-label="Practice insights view">
            <button type="button" class="qb-seg-btn ${state.analyticsTab === 'student' ? 'is-active' : ''}" role="tab" aria-selected="${state.analyticsTab === 'student'}" data-sp-teacher-tab="student">By Student (${entries.length})</button>
            <button type="button" class="qb-seg-btn ${state.analyticsTab === 'question' ? 'is-active' : ''}" role="tab" aria-selected="${state.analyticsTab === 'question'}" data-sp-teacher-tab="question">By Question (${state.bank.items.length})</button>
            <button type="button" class="qb-seg-btn ${state.analyticsTab === 'misconceptions' ? 'is-active' : ''}" role="tab" aria-selected="${state.analyticsTab === 'misconceptions'}" data-sp-teacher-tab="misconceptions">Class Misconceptions (${miscSummary.totalMisconceptions})</button>
          </div>
        </div>

        ${
          state.analyticsTab === 'misconceptions'
            ? renderMisconceptionsPanel(entries, miscSummary)
            : state.analyticsTab === 'question'
              ? renderByQuestionPanel(entries)
              : (() => {
                  const weekKey = getMelbourneIsoWeekKey(state.nowMs);
                  const reactor = summarizeClassReactor({
                    classGoal: state.config?.classGoal || state.bank?.classGoal,
                    contribDocs: state.contribRows,
                    weekKey,
                  });
                  const consistencyClub = computeConsistencyClub({
                    studentEntries: entries,
                    nowMs: state.nowMs,
                  });
                  const reactorBanner = reactor.enabled
                    ? `
                      <section class="sp-class-reactor ${reactor.goalMet ? 'is-unlocked' : ''}" data-sp-teacher-reactor style="margin-top: 14px;" aria-label="Weekly Class Reactor progress">
                        <div class="sp-reactor-head">
                          <div>
                            <div class="kicker">Class Reactor · ${escapeHtml(reactor.weekKey)}</div>
                            <strong class="sp-reactor-title">${
                              reactor.goalMet
                                ? 'Weekly Class Reactor Charged!'
                                : 'Class Co-op Progress This Week'
                            }</strong>
                          </div>
                          <span class="sp-reactor-count ft-tabular">${reactor.totalReviews} / ${reactor.targetReviews} reviews (${reactor.pct}%)</span>
                        </div>
                        <progress class="sp-reactor-progress" value="${reactor.totalReviews}" max="${reactor.targetReviews}" aria-label="Class Reactor weekly progress"></progress>
                        <div class="sp-reactor-meta">
                          <span>${reactor.contributorCount} contributor${reactor.contributorCount === 1 ? '' : 's'} this week</span>
                          ${reactor.rewardLabel ? `<span class="sp-reactor-reward">Reward: ${escapeHtml(reactor.rewardLabel)}</span>` : ''}
                        </div>
                      </section>
                    `
                    : '';
                  const clubHtml = `
                    <section class="sp-consistency-club" data-sp-consistency-club style="margin-top: 14px;" aria-label="Weekly Consistency Club">
                      <div class="sp-consistency-head">
                        <div>
                          <div class="kicker">Consistency Club · ${WEEKLY_ACTIVE_TARGET}+ Active Days This Week</div>
                          <h4>Steady Study Habits (${consistencyClub.length})</h4>
                        </div>
                        <span class="pilot-muted">Celebrates weekly persistence across days — no accuracy or grade ranking.</span>
                      </div>
                      ${
                        consistencyClub.length === 0
                          ? '<p class="pilot-muted" style="margin-top: 8px;">Students who practise on 4 or more separate days this week appear here.</p>'
                          : `<ul class="sp-consistency-list">
                              ${consistencyClub
                                .map(
                                  (m) => `
                                <li class="sp-consistency-chip" data-sp-club-member="${escapeHtml(m.studentUid)}">
                                  <strong>${escapeHtml(m.displayName)}</strong>
                                  <span class="ft-tabular">${m.activeDaysThisWeek}/7 days${m.dailyGoalMet ? ' · Today’s 8/8 done' : ''}</span>
                                </li>
                              `
                                )
                                .join('')}
                            </ul>`
                      }
                    </section>
                  `;

                  if (state.loading && entries.length === 0) {
                    return `${reactorBanner}${clubHtml}<p class="pilot-muted" style="margin-top: 12px;">Loading class practice records…</p>`;
                  }
                  if (entries.length === 0) {
                    return `${reactorBanner}${clubHtml}<p class="pilot-muted" style="margin-top: 12px;">Enrol students in this class to track their spaced practice progress.</p>`;
                  }
                  return `${reactorBanner}${clubHtml}`;
                })() +
                (state.analyticsTab === 'student' && !state.loading && entries.length > 0
                  ? `
                  <div class="sp-table-wrap" style="margin-top: 14px;">
                    <table class="sp-analytics-table">
                      <thead>
                        <tr>
                          <th rowspan="2">Student</th>
                          <th colspan="3" class="sp-group-science">Science Performance</th>
                          <th colspan="3" class="sp-group-game">Game Performance (Science Arcade)</th>
                          <th rowspan="2">Detail</th>
                        </tr>
                        <tr>
                          <th class="sp-group-science">Science Accuracy</th>
                          <th class="sp-group-science">Plain vs. Game %</th>
                          <th class="sp-group-science">Mastered / Due</th>
                          <th class="sp-group-game">Runs</th>
                          <th class="sp-group-game">Best Score</th>
                          <th class="sp-group-game">Best Streak / Pace</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${entries
                          .map((e) => {
                            const sci = e.summary.science;
                            const game = e.summary.game;
                            const plainText = sci.plainAccuracyPct === null ? '—' : `${sci.plainAccuracyPct}%`;
                            const gameSciText = sci.gameScienceAccuracyPct === null ? '—' : `${sci.gameScienceAccuracyPct}%`;
                            const paceText = game.avgResponseMs > 0 ? `${(game.avgResponseMs / 1000).toFixed(1)}s` : '—';
                            return `
                              <tr data-sp-teacher-student="${escapeHtml(e.studentUid)}">
                                <td>
                                  <strong>${escapeHtml(e.displayName)}</strong>
                                  ${sci.topMisconceptions[0] ? `<div class="pilot-muted" style="font-size: 0.78rem;">Watch: ${escapeHtml(sci.topMisconceptions[0].title)}</div>` : ''}
                                </td>
                                <td class="ft-tabular" data-sp-col="science-accuracy">
                                  <strong>${sci.accuracyPct === null ? '—' : `${sci.accuracyPct}%`}</strong>
                                  <span class="pilot-muted">(${sci.totalCorrect}/${sci.totalAnswered})</span>
                                </td>
                                <td class="ft-tabular" data-sp-col="mode-split">Plain ${plainText} · Game ${gameSciText}</td>
                                <td class="ft-tabular" data-sp-col="mastery-due">${sci.masteredCount} mastered · ${sci.dueCount} due</td>
                                <td class="ft-tabular" data-sp-col="game-runs">${game.gamesPlayed}</td>
                                <td class="ft-tabular" data-sp-col="game-score">${game.bestScore} pts</td>
                                <td class="ft-tabular" data-sp-col="game-streak">${game.bestStreak}× · ${paceText}</td>
                                <td>
                                  <button type="button" class="pilot-btn pilot-btn-sm" data-sp-inspect-student="${escapeHtml(e.studentUid)}">Inspect</button>
                                </td>
                              </tr>
                            `;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                `
                  : '')
        }

        ${state.analyticsTab === 'student' && selectedEntry ? renderStudentDetail(selectedEntry) : ''}
      </div>
    `;

    wireEvents();
  }

  function wireEvents() {
    if (!mountEl) return;

    mountEl.querySelector('#sp-open-bank-settings-btn')?.addEventListener('click', () => {
      if (typeof state.onOpenSettings === 'function') {
        state.onOpenSettings('bank', undefined, 'class-settings');
      } else {
        state.viewMode = 'settings';
        render();
      }
    });

    mountEl.querySelector('#sp-preview-student-btn')?.addEventListener('click', () => {
      state.onPreviewAsStudent?.();
    });

    mountEl.querySelector('#sp-teacher-refresh-btn')?.addEventListener('click', () => {
      refresh();
    });

    mountEl.querySelectorAll('[data-sp-teacher-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.spTeacherTab;
        const nextTab = raw === 'question' || raw === 'misconceptions' ? raw : 'student';
        if (state.analyticsTab !== nextTab) {
          state.analyticsTab = nextTab;
          state.onSubViewChange?.(nextTab);
          render();
        }
      });
    });

    mountEl.querySelectorAll('[data-sp-q-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.questionFilter = btn.dataset.spQFilter || 'all';
        render();
      });
    });

    mountEl.querySelector('#sp-q-search')?.addEventListener('input', (e) => {
      const caret = e.target.selectionStart ?? (e.target.value || '').length;
      state.questionSearch = e.target.value || '';
      render();
      const reopened = mountEl?.querySelector('#sp-q-search');
      if (reopened) {
        reopened.focus();
        try {
          reopened.setSelectionRange(caret, caret);
        } catch {
          // ignore
        }
      }
    });

    mountEl.querySelectorAll('[data-sp-inspect-from-misc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.spInspectFromMisc;
        state.viewMode = 'practice-insights';
        state.analyticsTab = 'student';
        state.selectedStudentUid = uid;
        state.onSubViewChange?.('student');
        render();
      });
    });

    mountEl.querySelectorAll('[data-sp-inspect-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.spInspectStudent;
        state.selectedStudentUid = state.selectedStudentUid === uid ? null : uid;
        render();
      });
    });

    mountEl.querySelector('#sp-close-detail-btn')?.addEventListener('click', () => {
      state.selectedStudentUid = null;
      render();
    });

    mountEl.querySelector('#sp-config-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.classObj?.id || state.savingConfig) return;
      const form = e.currentTarget;
      const enabled = Boolean(form.querySelector('input[name="enabled"]')?.checked);
      const checkedSkills = Array.from(form.querySelectorAll('input[name="skillId"]:checked')).map((el) => el.value);
      if (checkedSkills.length === 0) {
        state.statusMsg = 'Select at least one micro-skill for spaced practice.';
        state.statusTone = 'error';
        render();
        return;
      }
      const readGoalFromForm = () => {
        const goalForm = mountEl?.querySelector('#sp-class-goal-form');
        if (!goalForm) return sanitizeClassGoal(state.config?.classGoal);
        return sanitizeClassGoal({
          enabled: Boolean(goalForm.querySelector('[data-sp-goal-enabled]')?.checked),
          targetReviews: goalForm.querySelector('[data-sp-goal-target]')?.value,
          rewardLabel: goalForm.querySelector('[data-sp-goal-reward]')?.value,
        });
      };

      state.savingConfig = true;
      render();
      try {
        const saved = await saveClassPracticeConfig({
          classId: state.classObj.id,
          enabled,
          enabledSkillIds: checkedSkills,
          customItems: state.config?.customItems || [],
          classGoal: readGoalFromForm(),
          updatedByUid: state.uid,
        });
        state.config = saved;
        state.bank = resolveClassPracticeBank(saved, { approvedOverlays: state.approvedOverlays });
        state.statusMsg = 'Saved class spaced practice bank settings.';
        state.statusTone = 'ok';
      } catch (err) {
        state.statusMsg = err?.message || 'Could not save bank settings.';
        state.statusTone = 'error';
      } finally {
        state.savingConfig = false;
        render();
      }
    });

    mountEl.querySelector('#sp-class-goal-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.classObj?.id || state.savingConfig) return;
      const form = e.currentTarget;
      const nextGoal = sanitizeClassGoal({
        enabled: Boolean(form.querySelector('[data-sp-goal-enabled]')?.checked),
        targetReviews: form.querySelector('[data-sp-goal-target]')?.value,
        rewardLabel: form.querySelector('[data-sp-goal-reward]')?.value,
      });
      state.savingConfig = true;
      render();
      try {
        const saved = await saveClassPracticeConfig({
          classId: state.classObj.id,
          enabled: state.bank.enabled,
          enabledSkillIds: state.bank.enabledSkillIds,
          customItems: state.config?.customItems || [],
          classGoal: nextGoal,
          updatedByUid: state.uid,
        });
        state.config = saved;
        state.bank = resolveClassPracticeBank(saved, { approvedOverlays: state.approvedOverlays });
        state.contribRows = await loadClassGoalContributions(state.classObj.id, { forceRefresh: true });
        state.statusMsg = 'Saved Weekly Class Reactor goal settings.';
        state.statusTone = 'ok';
      } catch (err) {
        state.statusMsg = err?.message || 'Could not save Class Reactor settings.';
        state.statusTone = 'error';
      } finally {
        state.savingConfig = false;
        render();
      }
    });

    mountEl.querySelector('#sp-add-custom-item-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.classObj?.id || state.savingConfig) return;
      const form = e.currentTarget;
      const skillId = form.skillId.value;
      const prompt = form.prompt.value.trim();
      const opt0 = form.opt0.value.trim();
      const opt1 = form.opt1.value.trim();
      if (!prompt || !opt0 || !opt1) return;

      const existingCustom = Array.isArray(state.config?.customItems) ? [...state.config.customItems] : [];
      existingCustom.push({
        itemId: `custom_${Date.now().toString(36)}`,
        skillId,
        tier: 1,
        kind: 'static_mcq',
        prompt,
        options: [opt0, opt1],
        correctOptionIndex: 0,
      });

      state.savingConfig = true;
      render();
      try {
        const saved = await saveClassPracticeConfig({
          classId: state.classObj.id,
          enabled: state.bank.enabled,
          enabledSkillIds: state.bank.enabledSkillIds,
          customItems: existingCustom,
          classGoal: sanitizeClassGoal(state.config?.classGoal),
          updatedByUid: state.uid,
        });
        state.config = saved;
        state.bank = resolveClassPracticeBank(saved, { approvedOverlays: state.approvedOverlays });
        state.statusMsg = 'Added custom question to the class practice bank.';
        state.statusTone = 'ok';
      } catch (err) {
        state.statusMsg = err?.message || 'Could not add custom question.';
        state.statusTone = 'error';
      } finally {
        state.savingConfig = false;
        render();
      }
    });
  }

  return { mount, setView, refresh, destroy };
}
