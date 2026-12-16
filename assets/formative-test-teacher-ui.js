import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  DEFAULT_ADAPTIVE_CONFIG,
  DEFAULT_RUBRIC_LEVELS,
  materializeAdaptiveTurn,
  evaluateTurnResponse,
  selectNextAdaptiveTurn,
} from './adaptive-engine.js';
import {
  resolveUnifiedQuestionBank,
  getUnitSlideGroundingIndex,
  convertBankItemToFixedQuestion,
  convertBankItemToAdaptiveItem,
} from './question-bank-engine.js';
import { deriveTestRubric, getDefaultLevelLabel } from './lesson-criteria.js';
import { loadUnitQuestionReviews } from './question-bank-service.js';
import {
  calibrateServerClock,
  estimateServerNowMs,
  getTestDeadlineMs,
  isTestEndedByClock,
  formatCountdownMmSs,
  subscribeClassFormativeTests,
  subscribeClassRosterMemberships,
  subscribeTestAttempts,
  loadTeacherTestDetails,
  saveTeacherDraftTest,
  saveAdaptiveTeacherDraftTest,
  setFormativeTestWaitingRoom,
  startFormativeTestForClass,
  endFormativeTestForEveryone,
  buildStudentMarkingSheet,
  buildStudentAdaptiveMarkingSheet,
  saveStudentTeacherMarks,
  releaseFormativeTestResults,
  formatFormativeErrorMessage,
} from './formative-test-service.js';
import {
  makeBlankQuestion,
  makeBlankAdaptiveItem,
  makeDefaultDraft,
  makeLessons1To4SampleDraft,
  makeAdaptiveL1To4Draft,
} from './formative-test-teacher-templates.js';
import {
  renderDraftEditorHtml,
  renderPreviewHtml,
} from './formative-test-teacher-editor-views.js';
import {
  renderRosterHtml,
  renderLiveMonitorHtml,
  renderMarkingHtml,
  renderListHtml,
} from './formative-test-teacher-monitor-views.js';

export { makeLessons1To4SampleDraft };

export function createTeacherFormativeController() {
  const state = {
    uid: null,
    isAdmin: false,
    classObj: null,
    rosterMemberships: [],
    mountEl: null,
    clockState: null,
    tests: [],
    mode: 'list', // 'list' | 'editor' | 'preview' | 'live' | 'marking'
    editingTestId: null,
    draft: makeDefaultDraft('fixed'),
    variantSamples: new Map(), // itemIdx -> array of materialized preview turns
    adaptivePreviewSim: null, // { turnHistory, activeTurn, currentTier, remainingSec }
    activeTestId: null,
    activeTestDetails: null,
    attempts: [],
    markingDrafts: new Map(),
    existingMarksByUid: new Map(),
    markingTab: 'student', // 'student' | 'question'
    expandedQuestionId: null,
    selectedMarkUid: null,
    confirmEndTestId: null,
    confirmReleaseTestId: null,
    savingBusy: false,
    status: null,
    error: null,
    unsubTests: null,
    moreHistory: false,
    unsubRoster: null,
    unsubAttempts: null,
    tickTimer: null,
    onSummaryChange: null,
    bankPickerOpen: false,
    bankPickerLoading: false,
    bankPickerError: null,
    bankReviews: null,
    bankLessonFilter: 'all',
    bankFormatFilter: 'all',
    bankSearch: '',
  };

  function emitSummary() {
    if (typeof state.onSummaryChange !== 'function') return;
    const nowMs = estimateServerNowMs(state.clockState);
    const liveTest =
      state.tests.find((t) => t.status === 'live' && !isTestEndedByClock(t, nowMs)) || null;
    const waitingTest = state.tests.find((t) => t.status === 'waiting') || null;
    const endedUnmarkedTest =
      state.tests.find(
        (t) =>
          (t.status === 'ended' || (t.status === 'live' && isTestEndedByClock(t, nowMs))) &&
          !t.resultsReleased
      ) || null;
    const latestTest = state.tests[0] || null;
    state.onSummaryChange({
      totalTests: state.tests.length,
      liveTest,
      waitingTest,
      endedUnmarkedTest,
      latestTest,
      hasLiveOrWaiting: Boolean(liveTest || waitingTest),
    });
  }

  function ensureRosterSubscription() {
    if (state.unsubRoster || !state.classObj?.id || !state.uid) return;
    state.unsubRoster = subscribeClassRosterMemberships(
      state.classObj.id,
      state.classObj.teacherUid || state.uid,
      state.isAdmin,
      (members) => {
        state.rosterMemberships = members;
        if (state.mode === 'live') {
          updateCountdownAndRosterInPlace();
        }
      },
      (err) => {
        if (!state.error) {
          state.error = formatFormativeErrorMessage(err, 'Could not sync class roster for formative tests.', 'teacher');
          render();
        }
      }
    );
  }

  function cleanupSubscriptions() {
    if (typeof state.unsubTests === 'function') {
      state.unsubTests();
      state.unsubTests = null;
    }
    cleanupAttemptSubscription();
    stopTick();
  }

  function cleanupAttemptSubscription() {
    if (typeof state.unsubAttempts === 'function') {
      state.unsubAttempts();
      state.unsubAttempts = null;
    }
    if (typeof state.unsubRoster === 'function') {
      state.unsubRoster();
      state.unsubRoster = null;
    }
  }

  function stopTick() {
    if (state.tickTimer) {
      clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
  }

  function startTick() {
    stopTick();
    state.tickTimer = setInterval(() => {
      updateCountdownAndRosterInPlace();
    }, 500);
  }

  function setSectionStatus(text, tone = 'info') {
    state.status = text ? { text, tone } : null;
  }

  function getActiveTestFromList(testId) {
    return state.tests.find((t) => t.testId === testId || t.id === testId) || null;
  }

  async function refreshApprovedBankForPicker() {
    state.bankPickerLoading = true;
    state.bankPickerError = null;
    render();
    try {
      state.bankReviews = await loadUnitQuestionReviews('elements-and-compounds');
    } catch (err) {
      state.bankPickerError = err?.message || 'Could not load approved question bank reviews.';
    }
    state.bankPickerLoading = false;
    render();
  }

  function getResolvedApprovedBank() {
    return resolveUnifiedQuestionBank({
      unitId: 'elements-and-compounds',
      reviewOverlays: Array.isArray(state.bankReviews) ? state.bankReviews : [],
      includeUnapproved: false,
    });
  }

  function resetAdaptivePreviewSimulation() {
    const d = state.draft;
    const bank = {
      microSkills: d.microSkills,
      items: d.items,
      misconceptions: d.misconceptions,
    };
    const remainingSec = Number(d.durationMinutes || 10) * 60;
    const firstTurn = selectNextAdaptiveTurn({
      bank,
      adaptiveConfig: d.adaptiveConfig,
      turnHistory: [],
      studentUid: 'teacher-preview',
      testId: state.editingTestId || 'preview',
      remainingMs: remainingSec * 1000,
    });
    state.adaptivePreviewSim = {
      turnHistory: [],
      activeTurn: firstTurn,
      currentTier: firstTurn?.tier || 1,
      remainingSec,
    };
  }

  function advanceAdaptivePreviewSimulation(simulateRight) {
    const d = state.draft;
    if (!state.adaptivePreviewSim) resetAdaptivePreviewSimulation();
    const sim = state.adaptivePreviewSim;
    const turn = sim.activeTurn;
    if (!turn) return;

    const bank = {
      microSkills: d.microSkills,
      items: d.items,
      misconceptions: d.misconceptions,
    };

    let completed;
    if (turn.renderedKind === 'written') {
      completed = {
        ...turn,
        isAutoMarked: false,
        isCorrect: null,
        misconceptionId: null,
        studentAnswerDisplay: 'Sample full-sentence explanation referencing protons and electron loss/gain.',
      };
    } else if (turn.evalMeta?.mode === 'multi_blank') {
      const sampleFields = {};
      for (const f of turn.evalMeta.fields || []) {
        sampleFields[f.key] = simulateRight
          ? (f.acceptedAnswers?.[0] ?? (f.numericAnswer != null ? String(f.numericAnswer) : f.expectedDisplay || 'answer'))
          : 'incorrect';
      }
      const evalRes = evaluateTurnResponse(turn, { fields: sampleFields });
      completed = { ...turn, ...evalRes };
    } else if (turn.evalMeta?.mode === 'short-text') {
      const sampleText = simulateRight
        ? (turn.evalMeta.acceptedAnswers?.[0] ?? (turn.evalMeta.numericAnswer != null ? String(turn.evalMeta.numericAnswer) : turn.evalMeta.expectedDisplay || 'answer'))
        : 'incorrect';
      const evalRes = evaluateTurnResponse(turn, { text: sampleText });
      completed = { ...turn, ...evalRes };
    } else if (turn.evalMeta?.mode === 'signed-charge') {
      const expected = turn.evalMeta.expectedCharge;
      const sampleText = simulateRight ? (expected > 0 ? `+${expected}` : String(expected)) : expected > 0 ? `-${expected}` : '+1';
      const evalRes = evaluateTurnResponse(turn, { text: sampleText });
      completed = { ...turn, ...evalRes };
    } else if (turn.evalMeta?.mode === 'shell-config') {
      const sampleText = simulateRight ? turn.evalMeta.expectedShells : turn.evalMeta.wrongOverflow || '2, 8, 9';
      const evalRes = evaluateTurnResponse(turn, { text: sampleText });
      completed = { ...turn, ...evalRes };
    } else {
      const correctIdx = Number(turn.evalMeta?.correctIndex ?? 0);
      const wrongIdx = (turn.evalMeta?.optionMisconceptions || []).findIndex((m, i) => i !== correctIdx && Boolean(m));
      const fallbackWrong = correctIdx === 0 ? 1 : 0;
      const chosen = simulateRight ? correctIdx : wrongIdx >= 0 ? wrongIdx : fallbackWrong;
      const evalRes = evaluateTurnResponse(turn, { selectedOption: chosen });
      completed = { ...turn, ...evalRes };
    }

    const nextHistory = [...sim.turnHistory, completed];
    const nextRemainingSec = Math.max(30, sim.remainingSec - 40);
    const nextTurn = selectNextAdaptiveTurn({
      bank,
      adaptiveConfig: d.adaptiveConfig,
      turnHistory: nextHistory,
      studentUid: 'teacher-preview',
      testId: state.editingTestId || 'preview',
      remainingMs: nextRemainingSec * 1000,
    });

    state.adaptivePreviewSim = {
      turnHistory: nextHistory,
      activeTurn: nextTurn,
      currentTier: nextTurn?.tier || sim.currentTier,
      remainingSec: nextRemainingSec,
    };
  }

  function updateCountdownAndRosterInPlace() {
    if (!state.mountEl || state.mode !== 'live' || !state.activeTestId) return;
    const test = getActiveTestFromList(state.activeTestId) || state.activeTestDetails?.test;
    if (!test) return;

    const nowMs = estimateServerNowMs(state.clockState);
    const countdownEl = state.mountEl.querySelector('[data-ft-teacher-countdown]');
    const deadlineMs = getTestDeadlineMs(test);
    if (countdownEl) {
      if (test.status === 'waiting') {
        countdownEl.textContent = `${String(test.durationMinutes).padStart(2, '0')}:00`;
      } else if (test.status === 'live' && deadlineMs !== null) {
        const rem = Math.max(0, deadlineMs - nowMs);
        countdownEl.textContent = rem > 0 ? formatCountdownMmSs(rem) : '00:00 (Ended)';
      } else {
        countdownEl.textContent = 'Ended';
      }
    }

    const rosterMount = state.mountEl.querySelector('#teacher-ft-roster');
    if (rosterMount) {
      rosterMount.innerHTML = renderRosterHtml({ state, test });
    }

    const expiredNotice = state.mountEl.querySelector('[data-ft-teacher-expired-bar]');
    const endControls = state.mountEl.querySelector('[data-ft-teacher-end-controls]');
    const expired = test.status === 'live' && isTestEndedByClock(test, nowMs);
    if (expiredNotice && endControls) {
      if (expired || test.status === 'ended' || test.status === 'released') {
        expiredNotice.hidden = false;
        endControls.hidden = true;
      } else {
        expiredNotice.hidden = true;
        endControls.hidden = test.status !== 'live';
      }
    }
  }

  function render() {
    if (!state.mountEl || !state.classObj) return;

    let body = '';
    if (state.mode === 'editor') {
      const bank = state.bankPickerOpen ? getResolvedApprovedBank() : null;
      const activeTest = state.editingTestId ? getActiveTestFromList(state.editingTestId) : null;
      body = renderDraftEditorHtml({ state, activeTest, bank });
    } else if (state.mode === 'preview') {
      if (state.draft.mode === 'adaptive' && !state.adaptivePreviewSim) {
        resetAdaptivePreviewSimulation();
      }
      body = renderPreviewHtml({ state });
    } else if (state.mode === 'live') {
      const test = getActiveTestFromList(state.activeTestId) || state.activeTestDetails?.test;
      body = renderLiveMonitorHtml({ state, test });
    } else if (state.mode === 'marking') {
      body = renderMarkingHtml({ state });
    } else {
      body = renderListHtml({ state });
    }

    state.mountEl.innerHTML = `
      <div class="ft-section-wrap" data-teacher-formative-section>
        <header class="sn-page-head">
          <div class="sn-page-head-copy">
            <div class="kicker">Live Assessments · ${escapeHtml(state.classObj.name)}</div>
            <h1 class="sn-page-title">Formative Tests</h1>
            <p class="sn-page-sub">Live class formative checks for ${escapeHtml(state.classObj.name)}. Not shown on public course pages.</p>
          </div>
          ${
            state.mode === 'list'
              ? `<div class="pilot-btn-row">
                  <button type="button" class="btn btn-outline btn-sm" id="ft-load-sample-btn" data-ft-action="load-sample-l1-4">Load sample (Lessons 1–4)</button>
                  <button type="button" class="btn btn-outline btn-sm" id="ft-load-adaptive-sample-btn" data-ft-action="load-adaptive-l1-4">Load adaptive sample (Lessons 1–4)</button>
                  <button type="button" class="btn btn-primary btn-sm" id="ft-new-test-btn">+ New formative test</button>
                </div>`
              : ''
          }
        </header>
        ${
          state.error
            ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom: 12px;">${escapeHtml(state.error)}</p>`
            : ''
        }
        ${
          state.status
            ? `<p class="pilot-status-msg" role="status" aria-live="polite" data-tone="${escapeHtml(state.status.tone)}" style="margin-bottom: 12px;">${escapeHtml(state.status.text)}</p>`
            : ''
        }
        ${body}
      </div>
    `;

    wireEvents();
  }

  function syncDraftInputsFromDom() {
    if (!state.mountEl || state.mode !== 'editor') return;
    const titleEl = state.mountEl.querySelector('#ft-draft-title');
    const durEl = state.mountEl.querySelector('#ft-draft-duration');
    if (titleEl) state.draft.title = titleEl.value;
    if (durEl) state.draft.durationMinutes = Number.parseInt(durEl.value || '5', 10) || 5;

    if (state.draft.mode === 'adaptive') {
      const cfg = state.draft.adaptiveConfig;
      const minAutoEl = state.mountEl.querySelector('#ft-ad-min-auto');
      const minSkillEl = state.mountEl.querySelector('#ft-ad-min-skill');
      const gateEl = state.mountEl.querySelector('#ft-ad-written-gate');
      const secEl = state.mountEl.querySelector('#ft-ad-written-sec');
      const diagEl = state.mountEl.querySelector('#ft-ad-show-diag');
      if (minAutoEl) cfg.minTotalAutoChecks = Number.parseInt(minAutoEl.value || '6', 10) || 6;
      if (minSkillEl) cfg.minChecksPerSkill = Number.parseInt(minSkillEl.value || '1', 10) || 1;
      if (gateEl) cfg.minAutoGateForWritten = Number.parseInt(gateEl.value || '6', 10) || 6;
      if (secEl) cfg.writtenMinRemainingSec = Number.parseInt(secEl.value || '90', 10) || 90;
      if (diagEl) cfg.showDiagnosticAtEnd = Boolean(diagEl.checked);

      (state.draft.rubricLevels || []).forEach((lvl, i) => {
        const lblEl = state.mountEl.querySelector(`[data-ft-rubric-label="${i}"]`);
        const accEl = state.mountEl.querySelector(`[data-ft-rubric-acc="${i}"]`);
        const tierEl = state.mountEl.querySelector(`[data-ft-rubric-tier="${i}"]`);
        const reqEl = state.mountEl.querySelector(`[data-ft-rubric-req="${i}"]`);
        const descEl = state.mountEl.querySelector(`[data-ft-rubric-desc="${i}"]`);
        if (lblEl) lvl.label = lblEl.value;
        if (accEl) lvl.minAccuracyPct = Number.parseFloat(accEl.value || '0') || 0;
        if (tierEl) lvl.minAvgTier = Number.parseFloat(tierEl.value || '1') || 1;
        if (reqEl) lvl.requireAllSkillsMet = Boolean(reqEl.checked);
        if (descEl) lvl.description = descEl.value;
      });

      (state.draft.microSkills || []).forEach((sk, sIdx) => {
        const lesEl = state.mountEl.querySelector(`[data-ft-skill-lesson="${sIdx}"]`);
        const lblEl = state.mountEl.querySelector(`[data-ft-skill-label="${sIdx}"]`);
        const minEl = state.mountEl.querySelector(`[data-ft-skill-min="${sIdx}"]`);
        if (lesEl) sk.lessonRef = lesEl.value;
        if (lblEl) sk.label = lblEl.value;
        if (minEl) sk.minChecks = Number.parseInt(minEl.value || '1', 10) || 1;
      });

      (state.draft.items || []).forEach((item, idx) => {
        const skillEl = state.mountEl.querySelector(`[data-ft-ad-skill="${idx}"]`);
        const tierEl = state.mountEl.querySelector(`[data-ft-ad-tier="${idx}"]`);
        const tplEl = state.mountEl.querySelector(`[data-ft-ad-template="${idx}"]`);
        const promptEl = state.mountEl.querySelector(`[data-ft-ad-prompt="${idx}"]`);
        const marksEl = state.mountEl.querySelector(`[data-ft-ad-marks="${idx}"]`);
        const guideEl = state.mountEl.querySelector(`[data-ft-ad-guide="${idx}"]`);
        if (skillEl) item.skillId = skillEl.value;
        if (tierEl) item.tier = Number.parseInt(tierEl.value || '1', 10) || 1;
        if (tplEl) item.templateKey = tplEl.value;
        if (promptEl) item.prompt = promptEl.value;
        if (marksEl) item.maxMarks = Number.parseInt(marksEl.value || '2', 10) || 2;
        if (guideEl) item.markingGuide = guideEl.value;

        if (item.kind === 'written_synthesis') {
          const parts = Array.isArray(item.parts) ? item.parts : [];
          if (parts.length > 0) {
            item.parts = parts.map((p, pIdx) => {
              const pPrompt = state.mountEl.querySelector(`[data-ft-ad-part-prompt="${idx}:${pIdx}"]`);
              const pMarks = state.mountEl.querySelector(`[data-ft-ad-part-marks="${idx}:${pIdx}"]`);
              const pGuide = state.mountEl.querySelector(`[data-ft-ad-part-guide="${idx}:${pIdx}"]`);
              return {
                label: String.fromCharCode(97 + pIdx),
                prompt: pPrompt ? pPrompt.value : p.prompt || '',
                maxMarks: pMarks ? (Number.parseInt(pMarks.value || '1', 10) === 2 ? 2 : 1) : (Number(p.maxMarks) === 2 ? 2 : 1),
                markingGuide: pGuide ? pGuide.value : p.markingGuide || '',
              };
            });
            item.maxMarks = item.parts.reduce((sum, p) => sum + p.maxMarks, 0);
          }
        }

        if (item.kind === 'static_mcq') {
          item.options = (item.options || []).map((opt, oIdx) => {
            const inp = state.mountEl.querySelector(`[data-ft-ad-opt="${idx}:${oIdx}"]`);
            return inp ? inp.value : opt;
          });
          const checked = state.mountEl.querySelector(`input[name="ft-ad-correct-${idx}"]:checked`);
          if (checked) item.correctOptionIndex = Number.parseInt(checked.value, 10) || 0;
          item.optionMisconceptions = (item.options || []).map((_, oIdx) => {
            const sel = state.mountEl.querySelector(`[data-ft-ad-misc="${idx}:${oIdx}"]`);
            return sel && sel.value ? sel.value : null;
          });
        }
      });
      return;
    }

    state.draft.questions.forEach((q, idx) => {
      const promptEl = state.mountEl.querySelector(`[data-ft-q-prompt="${idx}"]`);
      const marksEl = state.mountEl.querySelector(`[data-ft-q-marks="${idx}"]`);
      const guideEl = state.mountEl.querySelector(`[data-ft-q-guide="${idx}"]`);
      if (promptEl) q.prompt = promptEl.value;
      if (marksEl) q.maxMarks = Number.parseInt(marksEl.value || '1', 10) || 1;
      if (guideEl) q.markingGuide = guideEl.value;
      if (q.type === 'mcq') {
        q.options = q.options.map((opt, optIdx) => {
          const inp = state.mountEl.querySelector(`[data-ft-q-opt="${idx}:${optIdx}"]`);
          return inp ? inp.value : opt;
        });
        const checked = state.mountEl.querySelector(`input[name="ft-correct-${idx}"]:checked`);
        if (checked) q.correctOptionIndex = Number.parseInt(checked.value, 10) || 0;
      } else if (Array.isArray(q.parts) && q.parts.length > 0) {
        q.parts = q.parts.map((p, pIdx) => {
          const pPrompt = state.mountEl.querySelector(`[data-ft-q-part-prompt="${idx}:${pIdx}"]`);
          const pMarks = state.mountEl.querySelector(`[data-ft-q-part-marks="${idx}:${pIdx}"]`);
          const pGuide = state.mountEl.querySelector(`[data-ft-q-part-guide="${idx}:${pIdx}"]`);
          return {
            label: String.fromCharCode(97 + pIdx),
            prompt: pPrompt ? pPrompt.value : p.prompt || '',
            maxMarks: pMarks ? (Number.parseInt(pMarks.value || '1', 10) === 2 ? 2 : 1) : (Number(p.maxMarks) === 2 ? 2 : 1),
            markingGuide: pGuide ? pGuide.value : p.markingGuide || '',
          };
        });
        q.maxMarks = q.parts.reduce((sum, p) => sum + p.maxMarks, 0);
      }
    });
  }

  async function openDraftEditorForTest(testId) {
    setSectionStatus('');
    state.error = null;
    state.variantSamples.clear();
    try {
      const details = await loadTeacherTestDetails(state.classObj.id, testId);
      const keyById = new Map((details.answerKey || []).map((k) => [k.questionId, k]));
      state.editingTestId = testId;

      if (details.test.mode === 'adaptive' && details.adaptiveBank) {
        const base = makeDefaultDraft('adaptive');
        const bank = details.adaptiveBank;
        state.draft = {
          ...base,
          mode: 'adaptive',
          title: details.test.title,
          durationMinutes: details.test.durationMinutes,
          adaptiveConfig: { ...DEFAULT_ADAPTIVE_CONFIG, ...(details.test.adaptiveConfig || {}) },
          rubricLevels:
            Array.isArray(details.test.rubricLevels) && details.test.rubricLevels.length > 0
              ? details.test.rubricLevels.map((l) => ({ ...l }))
              : DEFAULT_RUBRIC_LEVELS.map((l) => ({ ...l })),
          microSkills:
            Array.isArray(bank.microSkills) && bank.microSkills.length > 0
              ? bank.microSkills.map((s) => ({ ...s }))
              : base.microSkills,
          misconceptions: { ...(bank.misconceptions || base.misconceptions) },
          items: (bank.items || []).map((it) => {
            if (it.kind === 'written_synthesis') {
              const k = keyById.get(it.itemId);
              const kPartsByLbl = new Map((Array.isArray(k?.parts) ? k.parts : []).map((kp) => [kp.label, kp]));
              const mergedParts = Array.isArray(it.parts) && it.parts.length > 0
                ? it.parts.map((p) => ({
                    ...p,
                    markingGuide: kPartsByLbl.get(p.label)?.markingGuide || p.markingGuide || '',
                  }))
                : Array.isArray(k?.parts)
                  ? k.parts.map((kp) => ({ ...kp }))
                  : [];
              return { ...it, markingGuide: k?.markingGuide || '', parts: mergedParts };
            }
            return { ...it };
          }),
        };
      } else {
        const base = makeDefaultDraft('fixed');
        state.draft = {
          ...base,
          mode: 'fixed',
          title: details.test.title,
          durationMinutes: details.test.durationMinutes,
          questions: details.questions.map((q, idx) => {
            const k = keyById.get(q.id);
            const kPartsByLbl = new Map((Array.isArray(k?.parts) ? k.parts : []).map((kp) => [kp.label, kp]));
            const mergedParts = Array.isArray(q.parts) && q.parts.length > 0
              ? q.parts.map((p) => ({
                  ...p,
                  markingGuide: kPartsByLbl.get(p.label)?.markingGuide || p.markingGuide || '',
                }))
              : Array.isArray(k?.parts)
                ? k.parts.map((kp) => ({ ...kp }))
                : [];
            return {
              id: q.id,
              order: q.order || idx + 1,
              type: q.type,
              prompt: q.prompt,
              stimulus: q.stimulus || null,
              maxMarks: q.maxMarks,
              parts: mergedParts,
              options: q.type === 'mcq' ? [...(q.options || ['Option A', 'Option B'])] : [],
              correctOptionIndex: Number.isInteger(k?.correctOptionIndex) ? k.correctOptionIndex : 0,
              markingGuide: k?.markingGuide || '',
            };
          }),
        };
        if (state.draft.questions.length === 0) {
          state.draft.questions = [makeBlankQuestion('mcq', 1)];
        }
      }
      state.mode = 'editor';
    } catch (err) {
      state.error = formatFormativeErrorMessage(err, 'Could not load draft test.', 'teacher');
    }
    render();
  }

  async function openLiveMonitor(testId, { preserveStatus = false } = {}) {
    cleanupAttemptSubscription();
    if (!preserveStatus) setSectionStatus('');
    state.error = null;
    state.activeTestId = testId;
    state.confirmEndTestId = null;
    state.mode = 'live';
    state.attempts = [];
    render();

    if (state.uid && !state.clockState) {
      calibrateServerClock(state.uid)
        .then((cs) => {
          state.clockState = cs;
          updateCountdownAndRosterInPlace();
        })
        .catch(() => {});
    }

    ensureRosterSubscription();

    state.unsubAttempts = subscribeTestAttempts(
      state.classObj.id,
      testId,
      (attempts) => {
        state.error = null;
        state.attempts = attempts;
        updateCountdownAndRosterInPlace();
      },
      (err) => {
        state.error = formatFormativeErrorMessage(err, 'Could not listen to live roster updates.', 'teacher');
        render();
      }
    );
    startTick();
  }

  async function openMarkingWorkspace(testId, { preserveStatus = false } = {}) {
    cleanupAttemptSubscription();
    stopTick();
    if (!preserveStatus) setSectionStatus('');
    state.error = null;
    state.activeTestId = testId;
    state.confirmReleaseTestId = null;
    state.mode = 'marking';
    state.markingTab = 'student';
    state.expandedQuestionId = null;
    state.activeTestDetails = null;
    state.markingDrafts = new Map();
    state.existingMarksByUid = new Map();
    render();

    try {
      const details = await loadTeacherTestDetails(state.classObj.id, testId);
      state.activeTestDetails = details;
      const attemptByUid = new Map((details.attempts || []).map((a) => [a.studentUid || a.id, a]));
      const markByUid = new Map((details.marks || []).map((m) => [m.studentUid || m.id, m]));
      state.existingMarksByUid = markByUid;
      const activeUids = new Set(
        (state.rosterMemberships || []).filter((m) => m.status === 'active').map((m) => m.studentUid)
      );
      for (const att of details.attempts || []) {
        activeUids.add(att.studentUid || att.id);
      }

      for (const uid of activeUids) {
        const sheet =
          details.test.mode === 'adaptive'
            ? buildStudentAdaptiveMarkingSheet({
                test: details.test,
                adaptiveBank: details.adaptiveBank,
                answerKey: details.answerKey,
                attempt: attemptByUid.get(uid) || null,
                existingMark: markByUid.get(uid) || null,
              })
            : buildStudentMarkingSheet({
                questions: details.questions,
                answerKey: details.answerKey,
                attempt: attemptByUid.get(uid) || null,
                existingMark: markByUid.get(uid) || null,
              });
        state.markingDrafts.set(uid, sheet);
      }
    } catch (err) {
      state.error = formatFormativeErrorMessage(err, 'Could not load responses and answer key.', 'teacher');
    }
    render();
  }

  async function handleSaveDraft({ openWaiting = false, goPreview = false } = {}) {
    syncDraftInputsFromDom();
    state.error = null;
    state.savingBusy = true;
    render();
    try {
      const savedId =
        state.draft.mode === 'adaptive'
          ? await saveAdaptiveTeacherDraftTest({
              classObj: state.classObj,
              testId: state.editingTestId,
              title: state.draft.title,
              durationMinutes: state.draft.durationMinutes,
              adaptiveConfig: state.draft.adaptiveConfig,
              rubricLevels: state.draft.rubricLevels,
              microSkills: state.draft.microSkills,
              items: state.draft.items,
              misconceptions: state.draft.misconceptions,
            })
          : await saveTeacherDraftTest({
              classObj: state.classObj,
              testId: state.editingTestId,
              title: state.draft.title,
              durationMinutes: state.draft.durationMinutes,
              questions: state.draft.questions,
            });
      state.editingTestId = savedId;
      if (openWaiting) {
        await setFormativeTestWaitingRoom(state.classObj.id, savedId, true);
        state.savingBusy = false;
        setSectionStatus('Waiting room opened for your class.', 'ok');
        await openLiveMonitor(savedId, { preserveStatus: true });
        return;
      }
      if (goPreview) {
        if (state.draft.mode === 'adaptive') {
          resetAdaptivePreviewSimulation();
        }
        state.mode = 'preview';
        setSectionStatus('Draft saved. Showing student preview.', 'ok');
      } else {
        setSectionStatus('Draft test saved.', 'ok');
      }
    } catch (err) {
      state.error = formatFormativeErrorMessage(err, 'Could not save draft test.', 'teacher');
    }
    state.savingBusy = false;
    render();
  }

  function wireEvents() {
    if (!state.mountEl) return;

    state.mountEl.querySelector('#ft-new-test-btn')?.addEventListener('click', () => {
      cleanupAttemptSubscription();
      stopTick();
      state.editingTestId = null;
      state.draft = makeDefaultDraft('fixed');
      state.variantSamples.clear();
      state.mode = 'editor';
      setSectionStatus('');
      state.error = null;
      render();
    });

    state.mountEl.querySelectorAll('[data-ft-action="load-sample-l1-4"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cleanupAttemptSubscription();
        stopTick();
        state.editingTestId = null;
        state.draft = makeLessons1To4SampleDraft();
        state.variantSamples.clear();
        state.mode = 'editor';
        state.error = null;
        setSectionStatus(
          'Loaded sample test covering Lessons 1–4 (8 questions, 12 marks). Review or edit, then save draft or open the waiting room.',
          'info'
        );
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-action="load-adaptive-l1-4"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cleanupAttemptSubscription();
        stopTick();
        state.editingTestId = null;
        state.draft = makeAdaptiveL1To4Draft();
        state.variantSamples.clear();
        state.mode = 'editor';
        state.error = null;
        setSectionStatus(
          'Loaded timed adaptive sample covering Lessons 1–4 (9 fine-grained micro-skills, parametric ion/shell/decay generators, 4-level rubric, and post-gate synthesis).',
          'info'
        );
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-set-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const nextMode = btn.dataset.ftSetMode === 'adaptive' ? 'adaptive' : 'fixed';
        if (state.draft.mode !== nextMode) {
          state.draft.mode = nextMode;
          if (nextMode === 'adaptive' && state.draft.durationMinutes < 10) {
            state.draft.durationMinutes = 10;
          }
          render();
        }
      });
    });

    state.mountEl.querySelector('[data-ft-older]')?.addEventListener('click', () => state.unsubTests?.loadOlder());
    state.mountEl.querySelector('[data-ft-action="back-to-list"]')?.addEventListener('click', () => {
      cleanupAttemptSubscription();
      stopTick();
      state.mode = 'list';
      state.bankPickerOpen = false;
      state.confirmEndTestId = null;
      state.confirmReleaseTestId = null;
      setSectionStatus('');
      state.error = null;
      render();
    });

    state.mountEl.querySelector('[data-ft-action="back-to-editor"]')?.addEventListener('click', () => {
      state.mode = 'editor';
      render();
    });

    // Adaptive preview controls
    state.mountEl.querySelector('#ft-preview-sim-right')?.addEventListener('click', () => {
      advanceAdaptivePreviewSimulation(true);
      render();
    });
    state.mountEl.querySelector('#ft-preview-sim-wrong')?.addEventListener('click', () => {
      advanceAdaptivePreviewSimulation(false);
      render();
    });
    state.mountEl.querySelector('#ft-preview-reset')?.addEventListener('click', () => {
      resetAdaptivePreviewSimulation();
      render();
    });

    // Adaptive editor events
    state.mountEl.querySelector('#ft-generate-subsc-rubric-btn')?.addEventListener('click', () => {
      syncDraftInputsFromDom();
      const slideIndex = getUnitSlideGroundingIndex('elements-and-compounds') || {};
      const subById = new Map();
      for (const lesson of Object.values(slideIndex)) {
        for (const sc of lesson.successCriteria || []) {
          for (const sub of sc.subCriteria || []) {
            if (sub?.id) subById.set(sub.id, sub);
          }
        }
      }
      const enrichedSkills = (state.draft.microSkills || []).map((sk) => {
        const matched = subById.get(sk.skillId);
        return matched
          ? {
              ...sk,
              level: matched.level,
              levelLabel: matched.levelLabel,
              canDo: matched.canDo || sk.canDo || sk.label,
            }
          : {
              ...sk,
              level: Number.isInteger(sk.level) && sk.level >= 1 ? sk.level : 1,
            };
      });
      const generated = deriveTestRubric(enrichedSkills);
      state.draft.rubricLevels = generated.map((b) => ({
        level: b.level,
        label: b.label,
        minAccuracyPct: b.minAccuracyPct,
        minAvgTier: b.minAvgTier,
        requireAllSkillsMet: Boolean(b.requireAllSkillsMet),
        description: b.description || '',
      }));
      setSectionStatus(
        `Generated ${generated.length}-level rubric from ${enrichedSkills.length} Sub-SC${enrichedSkills.length === 1 ? '' : 's'}.`,
        'ok'
      );
      render();
    });

    state.mountEl.querySelector('#ft-add-rubric-band-btn')?.addEventListener('click', () => {
      syncDraftInputsFromDom();
      const current = Array.isArray(state.draft.rubricLevels) ? state.draft.rubricLevels : [];
      if (current.length >= 6) return;
      const nextCount = current.length + 1;
      current.push({
        level: nextCount,
        label: getDefaultLevelLabel(nextCount, nextCount),
        minAccuracyPct: Math.min(95, Math.max(0, Math.round(((nextCount - 1) / Math.max(1, nextCount)) * 90))),
        minAvgTier: Math.min(2.8, Math.round((1 + (nextCount - 1) * 0.35) * 100) / 100),
        requireAllSkillsMet: nextCount === 1 ? false : true,
        description: '',
      });
      state.draft.rubricLevels = current.map((lvl, idx) => ({ ...lvl, level: idx + 1 }));
      render();
    });

    state.mountEl.querySelectorAll('[data-ft-remove-rubric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftRemoveRubric, 10);
        const current = Array.isArray(state.draft.rubricLevels) ? state.draft.rubricLevels : [];
        if (current.length <= 1 || idx < 0 || idx >= current.length) return;
        current.splice(idx, 1);
        state.draft.rubricLevels = current.map((lvl, i) => ({ ...lvl, level: i + 1 }));
        render();
      });
    });

    state.mountEl.querySelector('[data-ft-action="add-skill"]')?.addEventListener('click', () => {
      syncDraftInputsFromDom();
      const n = state.draft.microSkills.length + 1;
      state.draft.microSkills.push({
        skillId: `skill-${n}-${Math.random().toString(36).slice(2, 5)}`,
        lessonRef: '',
        label: `Micro-skill ${n}`,
        minChecks: 1,
      });
      render();
    });

    state.mountEl.querySelectorAll('[data-ft-remove-skill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const sIdx = Number.parseInt(btn.dataset.ftRemoveSkill, 10);
        if (state.draft.microSkills.length <= 1) return;
        const removedId = state.draft.microSkills[sIdx]?.skillId;
        state.draft.microSkills.splice(sIdx, 1);
        const fallback = state.draft.microSkills[0].skillId;
        state.draft.items.forEach((it) => {
          if (it.skillId === removedId) it.skillId = fallback;
        });
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-kind]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(sel.dataset.ftAdKind, 10);
        const cur = state.draft.items[idx];
        if (!cur) return;
        const replacement = makeBlankAdaptiveItem(e.target.value, idx + 1, cur.skillId);
        replacement.itemId = cur.itemId;
        replacement.tier = cur.tier;
        state.draft.items[idx] = replacement;
        state.variantSamples.delete(idx);
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-template]').forEach((sel) => {
      sel.addEventListener('change', () => {
        syncDraftInputsFromDom();
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const kind = btn.dataset.ftAdAdd;
        const firstSkill = state.draft.microSkills[0]?.skillId || 'skill-1';
        state.draft.items.push(makeBlankAdaptiveItem(kind, state.draft.items.length + 1, firstSkill));
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftAdRemove, 10);
        if (state.draft.items.length <= 1) return;
        state.draft.items.splice(idx, 1);
        state.variantSamples.clear();
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-add-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftAdAddOpt, 10);
        const item = state.draft.items[idx];
        if (!item || (item.options || []).length >= 6) return;
        item.options.push(`Option ${String.fromCharCode(65 + item.options.length)}`);
        item.optionMisconceptions = [...(item.optionMisconceptions || []), null];
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-remove-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const [idxStr, oIdxStr] = btn.dataset.ftAdRemoveOpt.split(':');
        const idx = Number.parseInt(idxStr, 10);
        const oIdx = Number.parseInt(oIdxStr, 10);
        const item = state.draft.items[idx];
        if (!item || (item.options || []).length <= 2) return;
        item.options.splice(oIdx, 1);
        if (Array.isArray(item.optionMisconceptions)) item.optionMisconceptions.splice(oIdx, 1);
        if (item.correctOptionIndex >= item.options.length) {
          item.correctOptionIndex = item.options.length - 1;
        }
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-correct]').forEach((radio) => {
      radio.addEventListener('change', () => {
        syncDraftInputsFromDom();
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-test-variants]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftTestVariants, 10);
        const item = state.draft.items[idx];
        if (!item) return;
        const samples = [1, 2, 3].map((turnIndex) =>
          materializeAdaptiveTurn({
            item,
            turnIndex: turnIndex + Math.floor(Math.random() * 50),
            studentUid: `sample-${turnIndex}`,
            testId: state.editingTestId || 'preview',
          })
        );
        state.variantSamples.set(idx, samples);
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-add-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftAdAddPart, 10);
        const item = state.draft.items[idx];
        if (!item) return;
        const parts = Array.isArray(item.parts) ? [...item.parts] : [];
        if (parts.length >= 6) return;
        parts.push({ label: String.fromCharCode(97 + parts.length), prompt: '', maxMarks: 1, markingGuide: '' });
        if (parts.length === 1) {
          parts.push({ label: 'b', prompt: '', maxMarks: 1, markingGuide: '' });
        }
        item.parts = parts;
        item.maxMarks = parts.reduce((sum, p) => sum + p.maxMarks, 0);
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-remove-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const [idxStr, pIdxStr] = btn.dataset.ftAdRemovePart.split(':');
        const idx = Number.parseInt(idxStr, 10);
        const pIdx = Number.parseInt(pIdxStr, 10);
        const item = state.draft.items[idx];
        if (!item || !Array.isArray(item.parts)) return;
        item.parts.splice(pIdx, 1);
        item.parts = item.parts.map((p, i) => ({ ...p, label: String.fromCharCode(97 + i) }));
        if (item.parts.length > 0) {
          item.maxMarks = item.parts.reduce((sum, p) => sum + Math.max(1, Number(p.maxMarks || 1)), 0);
        }
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-part-marks]').forEach((sel) => {
      sel.addEventListener('change', () => {
        syncDraftInputsFromDom();
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-ad-marks]').forEach((inp) => {
      const updateWarn = () => {
        const idx = inp.dataset.ftAdMarks;
        const item = state.draft.items?.[Number.parseInt(idx, 10)];
        const val = Number.parseInt(inp.value || '2', 10) || 2;
        if (item) item.maxMarks = val;
        const warn = state.mountEl?.querySelector(`[data-ft-ad-marks-warn="${idx}"]`);
        if (warn) warn.hidden = !(!(item?.parts?.length > 0) && val >= 3);
      };
      inp.addEventListener('input', updateWarn);
      inp.addEventListener('change', updateWarn);
    });

    // Fixed-order draft builder field controls
    state.mountEl.querySelectorAll('[data-ft-q-type]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(sel.dataset.ftQType, 10);
        const q = state.draft.questions[idx];
        if (!q) return;
        q.type = e.target.value === 'written' ? 'written' : 'mcq';
        if (q.type === 'mcq' && (!q.options || q.options.length < 2)) {
          q.options = ['Option A', 'Option B'];
          q.correctOptionIndex = 0;
        }
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-q-marks]').forEach((inp) => {
      const updateWarn = () => {
        const idx = inp.dataset.ftQMarks;
        const q = state.draft.questions?.[Number.parseInt(idx, 10)];
        const val = Number.parseInt(inp.value || '1', 10) || 1;
        if (q) q.maxMarks = val;
        const warn = state.mountEl?.querySelector(`[data-ft-q-marks-warn="${idx}"]`);
        if (warn) warn.hidden = !(!(q?.parts?.length > 0) && val >= 3);
      };
      inp.addEventListener('input', updateWarn);
      inp.addEventListener('change', updateWarn);
    });

    state.mountEl.querySelectorAll('[data-ft-add-q-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftAddQPart, 10);
        const q = state.draft.questions[idx];
        if (!q) return;
        const parts = Array.isArray(q.parts) ? [...q.parts] : [];
        if (parts.length >= 6) return;
        parts.push({ label: String.fromCharCode(97 + parts.length), prompt: '', maxMarks: 1, markingGuide: '' });
        if (parts.length === 1) {
          parts.push({ label: 'b', prompt: '', maxMarks: 1, markingGuide: '' });
        }
        q.parts = parts;
        q.maxMarks = parts.reduce((sum, p) => sum + p.maxMarks, 0);
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-remove-q-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const [idxStr, pIdxStr] = btn.dataset.ftRemoveQPart.split(':');
        const idx = Number.parseInt(idxStr, 10);
        const pIdx = Number.parseInt(pIdxStr, 10);
        const q = state.draft.questions[idx];
        if (!q || !Array.isArray(q.parts)) return;
        q.parts.splice(pIdx, 1);
        q.parts = q.parts.map((p, i) => ({ ...p, label: String.fromCharCode(97 + i) }));
        if (q.parts.length > 0) {
          q.maxMarks = q.parts.reduce((sum, p) => sum + Math.max(1, Number(p.maxMarks || 1)), 0);
        }
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-q-part-marks]').forEach((sel) => {
      sel.addEventListener('change', () => {
        syncDraftInputsFromDom();
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-add-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftAddOpt, 10);
        const q = state.draft.questions[idx];
        if (!q || q.options.length >= 6) return;
        q.options.push(`Option ${String.fromCharCode(65 + q.options.length)}`);
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-remove-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const [qIdxStr, optIdxStr] = btn.dataset.ftRemoveOpt.split(':');
        const qIdx = Number.parseInt(qIdxStr, 10);
        const optIdx = Number.parseInt(optIdxStr, 10);
        const q = state.draft.questions[qIdx];
        if (!q || q.options.length <= 2) return;
        q.options.splice(optIdx, 1);
        if (q.correctOptionIndex >= q.options.length) {
          q.correctOptionIndex = q.options.length - 1;
        }
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-move-up]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftMoveUp, 10);
        if (idx <= 0) return;
        const arr = state.draft.questions;
        [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-move-down]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftMoveDown, 10);
        const arr = state.draft.questions;
        if (idx >= arr.length - 1) return;
        [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-remove-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const idx = Number.parseInt(btn.dataset.ftRemoveQ, 10);
        if (state.draft.questions.length <= 1) return;
        state.draft.questions.splice(idx, 1);
        render();
      });
    });

    state.mountEl.querySelector('[data-ft-action="add-mcq"]')?.addEventListener('click', () => {
      syncDraftInputsFromDom();
      state.draft.questions.push(makeBlankQuestion('mcq', state.draft.questions.length + 1));
      render();
    });

    state.mountEl.querySelector('[data-ft-action="add-written"]')?.addEventListener('click', () => {
      syncDraftInputsFromDom();
      state.draft.questions.push(makeBlankQuestion('written', state.draft.questions.length + 1));
      render();
    });

    // Approved Slide-Grounded Bank Picker controls
    state.mountEl.querySelector('#ft-toggle-bank-picker-btn')?.addEventListener('click', () => {
      syncDraftInputsFromDom();
      state.bankPickerOpen = !state.bankPickerOpen;
      if (state.bankPickerOpen) {
        refreshApprovedBankForPicker();
      } else {
        render();
      }
    });

    state.mountEl.querySelector('#ft-bank-close-btn')?.addEventListener('click', () => {
      syncDraftInputsFromDom();
      state.bankPickerOpen = false;
      render();
    });

    state.mountEl.querySelector('#ft-bank-refresh-btn')?.addEventListener('click', () => {
      syncDraftInputsFromDom();
      refreshApprovedBankForPicker();
    });

    state.mountEl.querySelector('#ft-bank-lesson-filter')?.addEventListener('change', (e) => {
      syncDraftInputsFromDom();
      state.bankLessonFilter = e.target.value;
      render();
    });

    state.mountEl.querySelector('#ft-bank-format-filter')?.addEventListener('change', (e) => {
      syncDraftInputsFromDom();
      state.bankFormatFilter = e.target.value;
      render();
    });

    state.mountEl.querySelector('#ft-bank-search-input')?.addEventListener('input', (e) => {
      syncDraftInputsFromDom();
      state.bankSearch = e.target.value;
      render();
      const inp = state.mountEl?.querySelector('#ft-bank-search-input');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });

    state.mountEl.querySelectorAll('[data-ft-bank-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftInputsFromDom();
        const itemId = btn.dataset.ftBankAdd;
        const bank = getResolvedApprovedBank();
        const item = (bank.items || []).find((it) => it.itemId === itemId);
        if (!item) return;

        if (state.draft.mode === 'adaptive') {
          const converted = convertBankItemToAdaptiveItem(item);
          // Ensure micro-skill and misconceptions exist on draft
          const bankSkill = (bank.microSkills || []).find((s) => s.skillId === converted.skillId);
          if (bankSkill && !state.draft.microSkills.some((s) => s.skillId === bankSkill.skillId)) {
            state.draft.microSkills.push({ ...bankSkill });
          }
          state.draft.misconceptions = { ...(bank.misconceptions || {}), ...(state.draft.misconceptions || {}) };
          if (
            state.draft.items.length === 1 &&
            state.draft.items[0].kind === 'static_mcq' &&
            !String(state.draft.items[0].prompt || '').trim()
          ) {
            state.draft.items[0] = converted;
          } else {
            state.draft.items.push(converted);
          }
        } else {
          const order = state.draft.questions.length + 1;
          const converted = convertBankItemToFixedQuestion(item, order);
          if (
            state.draft.questions.length === 1 &&
            !String(state.draft.questions[0].prompt || '').trim()
          ) {
            converted.order = 1;
            state.draft.questions[0] = converted;
          } else {
            state.draft.questions.push(converted);
          }
        }

        setSectionStatus(`Added approved item ${item.itemId} (${item.lessonId}, ${item.scId.toUpperCase()}) to this test.`, 'ok');
        render();
      });
    });

    state.mountEl.querySelector('#ft-draft-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      handleSaveDraft();
    });

    state.mountEl.querySelector('[data-ft-action="preview-draft"]')?.addEventListener('click', () => {
      handleSaveDraft({ goPreview: true });
    });

    state.mountEl.querySelector('[data-ft-action="save-and-open-waiting"]')?.addEventListener('click', () => {
      if (state.mode === 'preview') {
        setFormativeTestWaitingRoom(state.classObj.id, state.editingTestId, true)
          .then(() => {
            setSectionStatus('Waiting room opened for your class.', 'ok');
            return openLiveMonitor(state.editingTestId);
          })
          .catch((err) => {
            state.error = formatFormativeErrorMessage(err, 'Could not open waiting room.', 'teacher');
            render();
          });
        return;
      }
      handleSaveDraft({ openWaiting: true });
    });

    // List item buttons
    state.mountEl.querySelectorAll('[data-ft-edit]').forEach((btn) => {
      btn.addEventListener('click', () => openDraftEditorForTest(btn.dataset.ftEdit));
    });

    state.mountEl.querySelectorAll('[data-ft-preview]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await openDraftEditorForTest(btn.dataset.ftPreview);
        if (!state.error) {
          if (state.draft.mode === 'adaptive') {
            resetAdaptivePreviewSimulation();
          }
          state.mode = 'preview';
          render();
        }
      });
    });

    state.mountEl.querySelectorAll('[data-ft-open-waiting]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const testId = btn.dataset.ftOpenWaiting;
        state.error = null;
        try {
          await setFormativeTestWaitingRoom(state.classObj.id, testId, true);
          setSectionStatus('Waiting room opened.', 'ok');
          await openLiveMonitor(testId);
        } catch (err) {
          state.error = formatFormativeErrorMessage(err, 'Could not open waiting room.', 'teacher');
          render();
        }
      });
    });

    state.mountEl.querySelectorAll('[data-ft-close-waiting]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const testId = btn.dataset.ftCloseWaiting;
        try {
          await setFormativeTestWaitingRoom(state.classObj.id, testId, false);
          cleanupAttemptSubscription();
          stopTick();
          state.mode = 'list';
          setSectionStatus('Returned test to draft.', 'ok');
        } catch (err) {
          state.error = formatFormativeErrorMessage(err, 'Could not return test to draft.', 'teacher');
        }
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-monitor]').forEach((btn) => {
      btn.addEventListener('click', () => openLiveMonitor(btn.dataset.ftMonitor));
    });

    state.mountEl.querySelectorAll('[data-ft-start]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (state.savingBusy) return;
        const testId = btn.dataset.ftStart;
        state.savingBusy = true;
        state.error = null;
        render();
        try {
          if (state.uid) {
            state.clockState = await calibrateServerClock(state.uid);
          }
          const res = await startFormativeTestForClass(state.classObj.id, testId);
          setSectionStatus(
            res.alreadyLive ? 'Session is already live.' : 'Live test started for the whole class.',
            'ok'
          );
        } catch (err) {
          state.error = formatFormativeErrorMessage(err, 'Could not start formative test.', 'teacher');
        }
        state.savingBusy = false;
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-request-end]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.confirmEndTestId = btn.dataset.ftRequestEnd;
        render();
      });
    });

    state.mountEl.querySelector('[data-ft-cancel-end]')?.addEventListener('click', () => {
      state.confirmEndTestId = null;
      render();
    });

    state.mountEl.querySelectorAll('[data-ft-confirm-end]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (state.savingBusy) return;
        const testId = btn.dataset.ftConfirmEnd;
        state.savingBusy = true;
        state.error = null;
        render();
        try {
          const res = await endFormativeTestForEveryone(state.classObj.id, testId);
          state.confirmEndTestId = null;
          setSectionStatus(
            res.alreadyEnded ? 'Session was already ended.' : 'Session ended for all students.',
            'ok'
          );
        } catch (err) {
          state.error = formatFormativeErrorMessage(err, 'Could not end session.', 'teacher');
        }
        state.savingBusy = false;
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-open-marking]').forEach((btn) => {
      btn.addEventListener('click', () => openMarkingWorkspace(btn.dataset.ftOpenMarking));
    });

    // Marking workspace events
    state.mountEl.querySelectorAll('[data-ft-marking-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.markingTab === 'student') {
          syncMarkingInputsFromDom();
        }
        const nextTab = btn.dataset.ftMarkingTab === 'question' ? 'question' : 'student';
        if (state.markingTab !== nextTab) {
          state.markingTab = nextTab;
          render();
        }
      });
    });

    state.mountEl.querySelectorAll('[data-ft-toggle-q-detail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qId = btn.dataset.ftToggleQDetail;
        state.expandedQuestionId = state.expandedQuestionId === qId ? null : qId;
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-jump-student-mark]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedMarkUid = btn.dataset.ftJumpStudentMark;
        state.markingTab = 'student';
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-mark-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncMarkingInputsFromDom();
        state.selectedMarkUid = btn.dataset.ftMarkStudent;
        state.markingTab = 'student';
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-mark-input]').forEach((inp) => {
      inp.addEventListener('input', () => {
        syncMarkingInputsFromDom();
        const sheet = state.markingDrafts.get(state.selectedMarkUid);
        const totalEl = state.mountEl.querySelector('[data-ft-mark-total]');
        if (sheet && totalEl) {
          totalEl.textContent = `Total: ${sheet.totalEarnedMarks} / ${sheet.totalMaxMarks}`;
        }
      });
    });

    state.mountEl.querySelectorAll('[data-ft-mark-part]').forEach((inp) => {
      inp.addEventListener('input', () => {
        syncMarkingInputsFromDom();
        const sheet = state.markingDrafts.get(state.selectedMarkUid);
        const totalEl = state.mountEl.querySelector('[data-ft-mark-total]');
        if (sheet && totalEl) {
          totalEl.textContent = `Total: ${sheet.totalEarnedMarks} / ${sheet.totalMaxMarks}`;
        }
      });
    });

    state.mountEl.querySelector('#ft-marking-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      syncMarkingInputsFromDom();
      const uid = state.selectedMarkUid;
      const sheet = state.markingDrafts.get(uid);
      if (!uid || !sheet || !state.activeTestDetails?.test) return;
      state.savingBusy = true;
      state.error = null;
      render();
      try {
        await saveStudentTeacherMarks(state.classObj.id, state.activeTestDetails.test.testId, uid, sheet);
        setSectionStatus('Saved marks privately.', 'ok');
      } catch (err) {
        state.error = formatFormativeErrorMessage(err, 'Could not save marks.', 'teacher');
      }
      state.savingBusy = false;
      render();
    });

    state.mountEl.querySelectorAll('[data-ft-request-release]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncMarkingInputsFromDom();
        state.confirmReleaseTestId = btn.dataset.ftRequestRelease;
        render();
      });
    });

    state.mountEl.querySelector('[data-ft-cancel-release]')?.addEventListener('click', () => {
      state.confirmReleaseTestId = null;
      render();
    });

    state.mountEl.querySelectorAll('[data-ft-confirm-release]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (state.savingBusy) return;
        syncMarkingInputsFromDom();
        const test = state.activeTestDetails?.test;
        if (!test) return;
        state.savingBusy = true;
        state.error = null;
        render();
        try {
          const entries = Array.from(state.markingDrafts.entries()).map(([studentUid, markSheet]) => ({
            studentUid,
            markSheet,
            ...(markSheet.adaptiveSummary ? { adaptiveSummary: markSheet.adaptiveSummary } : {}),
          }));
          await releaseFormativeTestResults({
            classId: state.classObj.id,
            test,
            studentMarkEntries: entries,
          });
          state.confirmReleaseTestId = null;
          state.savingBusy = false;
          setSectionStatus('Results released to students.', 'ok');
          await openMarkingWorkspace(test.testId, { preserveStatus: true });
          return;
        } catch (err) {
          state.error = formatFormativeErrorMessage(err, 'Could not release results.', 'teacher');
        }
        state.savingBusy = false;
        render();
      });
    });
  }

  function syncMarkingInputsFromDom() {
    if (!state.mountEl || state.mode !== 'marking' || !state.selectedMarkUid) return;
    const sheet = state.markingDrafts.get(state.selectedMarkUid);
    if (!sheet) return;

    sheet.items.forEach((item) => {
      if (item.type === 'written') {
        const markInp = state.mountEl.querySelector(`[data-ft-mark-input="${item.questionId}"]`);
        if (Array.isArray(item.parts) && item.parts.length > 0) {
          const partMarks = {};
          let partSum = 0;
          item.parts.forEach((p) => {
            const pInp = state.mountEl.querySelector(
              `[data-ft-mark-part="${item.questionId}::${p.label}"]`
            );
            const rawVal = pInp ? Number.parseFloat(pInp.value) : Number(p.earnedMarks || 0);
            const clamped = Number.isFinite(rawVal) ? Math.max(0, Math.min(p.maxMarks, rawVal)) : 0;
            p.earnedMarks = clamped;
            partMarks[p.label] = clamped;
            partSum += clamped;
          });
          item.partMarks = partMarks;
          item.earnedMarks = Math.max(0, Math.min(item.maxMarks, partSum));
          if (markInp) {
            markInp.value = String(item.earnedMarks);
          }
        } else if (markInp) {
          const val = Number.parseFloat(markInp.value);
          item.earnedMarks = Number.isFinite(val) ? Math.max(0, Math.min(item.maxMarks, val)) : 0;
        }
      }
      const fbInp = state.mountEl.querySelector(`[data-ft-feedback-input="${item.questionId}"]`);
      if (fbInp) item.feedback = fbInp.value;
    });

    const overallEl = state.mountEl.querySelector('#ft-overall-feedback');
    if (overallEl) sheet.overallFeedback = overallEl.value;
    sheet.totalEarnedMarks = sheet.items.reduce((sum, it) => sum + Number(it.earnedMarks || 0), 0);
  }

  return {
    mount({ mountEl, uid, isAdmin = false, classObj, rosterMemberships, onSummaryChange }) {
      if (typeof onSummaryChange === 'function') {
        state.onSummaryChange = onSummaryChange;
      }
      if (!mountEl) {
        cleanupSubscriptions();
        state.mountEl = null;
        return;
      }

      const classChanged = state.classObj?.id !== classObj?.id || state.uid !== uid;
      state.mountEl = mountEl;
      state.uid = uid;
      state.isAdmin = Boolean(isAdmin);
      state.classObj = classObj;
      if (Array.isArray(rosterMemberships) && (classChanged || !state.unsubRoster)) {
        state.rosterMemberships = rosterMemberships;
      } else if (classChanged) {
        state.rosterMemberships = [];
      }

      if (!classObj) {
        cleanupSubscriptions();
        state.tests = [];
        emitSummary();
        return;
      }

      if (classChanged) {
        cleanupSubscriptions();
        state.tests = [];
        state.mode = 'list';
        state.bankPickerOpen = false;
        state.editingTestId = null;
        state.activeTestId = null;
        state.activeTestDetails = null;
        state.attempts = [];
        state.error = null;
        state.status = null;

        if (uid) {
          calibrateServerClock(uid)
            .then((cs) => {
              state.clockState = cs;
              emitSummary();
              if (state.mode === 'list') render();
              else updateCountdownAndRosterInPlace();
            })
            .catch(() => {});
        }

        state.unsubTests = subscribeClassFormativeTests(
          classObj.id,
          (tests, more) => {
            state.moreHistory = more;
            const prevStatus = state.activeTestId ? getActiveTestFromList(state.activeTestId)?.status : null;
            state.error = null;
            state.tests = tests;
            emitSummary();
            const nextStatus = state.activeTestId ? getActiveTestFromList(state.activeTestId)?.status : null;
            if (state.mode === 'list' || (state.mode === 'live' && prevStatus !== nextStatus)) {
              render();
            } else if (state.mode === 'live') {
              updateCountdownAndRosterInPlace();
            }
          },
          (err) => {
            state.error = formatFormativeErrorMessage(err, 'Could not load formative tests for this class.', 'teacher');
            render();
          }
        );
      } else if (state.mode === 'live') {
        updateCountdownAndRosterInPlace();
      } else if ((state.mode === 'editor' || state.mode === 'marking') && state.mountEl.innerHTML) {
        emitSummary();
        return;
      }

      emitSummary();
      render();
    },
    openNewTest() {
      cleanupAttemptSubscription();
      stopTick();
      state.editingTestId = null;
      state.draft = makeDefaultDraft('fixed');
      state.variantSamples.clear();
      state.mode = 'editor';
      setSectionStatus('');
      state.error = null;
      render();
    },
    openTestMonitor(testId) {
      if (testId) openLiveMonitor(testId);
    },
    openTestMarking(testId) {
      if (testId) openMarkingWorkspace(testId);
    },
    destroy() {
      cleanupSubscriptions();
      state.mountEl = null;
      state.onSummaryChange = null;
    },
  };
}
