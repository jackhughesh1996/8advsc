import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { toDateValue, formatMelbourneDateTime } from './pilot-time.js';
import {
  DEFAULT_ADAPTIVE_CONFIG,
  DEFAULT_RUBRIC_LEVELS,
  PARAMETRIC_TEMPLATE_CATALOG,
  materializeAdaptiveTurn,
  evaluateTurnResponse,
  selectNextAdaptiveTurn,
  evaluateAdaptiveOutcome,
  createLessons1To4AdaptiveSampleDraft,
} from './adaptive-engine.js';
import {
  resolveUnifiedQuestionBank,
  getUnitSlideGroundingIndex,
  convertBankItemToFixedQuestion,
  convertBankItemToAdaptiveItem,
} from './question-bank-engine.js';
import { deriveTestRubric, getDefaultLevelLabel } from './lesson-criteria.js';
import { renderStimulusHtml } from './question-stimulus-renderer.js';
import { loadUnitQuestionReviews } from './question-bank-service.js';
import {
  calibrateServerClock,
  estimateServerNowMs,
  getTestDeadlineMs,
  getEffectiveTestEndMs,
  isTestEndedByClock,
  formatCountdownMmSs,
  formatObservedAwayDuration,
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
  buildFormativeQuestionAnalytics,
  saveStudentTeacherMarks,
  releaseFormativeTestResults,
  formatFormativeErrorMessage,
} from './formative-test-service.js';

const STALE_HEARTBEAT_MS = 45_000;

function makeBlankQuestion(type = 'mcq', order = 1) {
  return {
    id: `q${order}_${Math.random().toString(36).slice(2, 7)}`,
    order,
    type,
    prompt: '',
    maxMarks: 1,
    parts: [],
    options: type === 'mcq' ? ['Option A', 'Option B'] : [],
    correctOptionIndex: 0,
    markingGuide: '',
  };
}

function makeBlankAdaptiveItem(kind = 'static_mcq', order = 1, defaultSkillId = 'skill-1') {
  const base = {
    itemId: `ad_${order}_${Math.random().toString(36).slice(2, 6)}`,
    skillId: defaultSkillId,
    tier: kind === 'written_synthesis' ? 3 : 1,
    kind,
  };
  if (kind === 'parametric_mcq' || kind === 'parametric_structured') {
    const first = PARAMETRIC_TEMPLATE_CATALOG[0];
    return {
      ...base,
      templateKey: first.key,
    };
  }
  if (kind === 'written_synthesis') {
    return {
      ...base,
      maxMarks: 2,
      parts: [],
      prompt: '',
      markingGuide: '',
    };
  }
  return {
    ...base,
    prompt: '',
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    correctOptionIndex: 0,
    optionMisconceptions: [null, null, null, null],
    shuffleOptions: true,
  };
}

function makeDefaultDraft(mode = 'fixed') {
  const sampleAdaptive = createLessons1To4AdaptiveSampleDraft();
  return {
    mode,
    title: '',
    durationMinutes: mode === 'adaptive' ? 10 : 5,
    questions: [makeBlankQuestion('mcq', 1)],
    adaptiveConfig: { ...DEFAULT_ADAPTIVE_CONFIG },
    rubricLevels: DEFAULT_RUBRIC_LEVELS.map((l) => ({ ...l })),
    microSkills: [
      { skillId: 'skill-1', lessonRef: 'Lesson 1', label: 'Core skill 1', minChecks: 1 },
    ],
    misconceptions: { ...sampleAdaptive.misconceptions },
    items: [makeBlankAdaptiveItem('static_mcq', 1, 'skill-1')],
  };
}

export function makeLessons1To4SampleDraft() {
  const base = makeDefaultDraft('fixed');
  return {
    ...base,
    mode: 'fixed',
    title: 'Lessons 1–4 Check: Elements, Atoms, Origins & Radiation (Sample)',
    durationMinutes: 10,
    questions: [
      {
        id: 'l1_mix',
        order: 1,
        type: 'mcq',
        prompt: 'Lesson 1 · Which statement best describes a container holding both O₂ molecules and H₂O molecules with no chemical bonds between them?',
        maxMarks: 1,
        options: [
          'A pure element made of oxygen and hydrogen atoms',
          'A pure compound because H₂O contains bonded atoms',
          'A mixture of two different molecular substances',
          'A metallic lattice of oxygen and hydrogen',
        ],
        correctOptionIndex: 2,
        markingGuide: '',
      },
      {
        id: 'l1_sym',
        order: 2,
        type: 'mcq',
        prompt: 'Lesson 1 · Which chemical symbol correctly represents the element potassium (from its Latin name kalium)?',
        maxMarks: 1,
        options: ['P', 'K', 'Po', 'Pt'],
        correctOptionIndex: 1,
        markingGuide: '',
      },
      {
        id: 'l2_shells',
        order: 3,
        type: 'mcq',
        prompt: 'Lesson 2 · A neutral calcium atom has atomic number Z = 20. Using the shell-filling pattern for the first 20 elements, what is its electron arrangement?',
        maxMarks: 1,
        options: ['2, 8, 10', '2, 8, 8, 2', '2, 8, 9, 1', '2, 10, 8'],
        correctOptionIndex: 1,
        markingGuide: '',
      },
      {
        id: 'l2_forces_ion',
        order: 4,
        type: 'written',
        prompt: 'Lesson 2 · Explain why an atomic nucleus does not fly apart even though protons repel one another, and state the net charge of a fluoride ion with 9 protons and 10 electrons.',
        maxMarks: 2,
        options: [],
        correctOptionIndex: 0,
        markingGuide:
          '1 mark: Strong nuclear force (aided by neutrons) overcomes electrostatic repulsion between protons over short nuclear distances. 1 mark: Net charge = 9 − 10 = −1 (1−).',
      },
      {
        id: 'l3_iron',
        order: 5,
        type: 'mcq',
        prompt: 'Lesson 3 · Why are elements heavier than iron (Z > 26) much rarer in the Universe than lighter, even-atomic-number elements such as carbon and oxygen?',
        maxMarks: 1,
        options: [
          'Iron atoms cannot react with oxygen in Earth’s crust',
          'Stellar core fusion stops releasing energy at iron, so heavier elements require supernova or neutron-star collision events',
          'Hydrogen and helium formed after iron during Big Bang cooling',
          'Earth’s core fuses silicon directly into uranium',
        ],
        correctOptionIndex: 1,
        markingGuide: '',
      },
      {
        id: 'l3_abundance',
        order: 6,
        type: 'written',
        prompt: 'Lesson 3 · Compare the most abundant elements in the Universe with those in Earth’s crust, and give one reason why they differ.',
        maxMarks: 2,
        options: [],
        correctOptionIndex: 0,
        markingGuide:
          '1 mark: Universe is mostly hydrogen (~75%) and helium (~25%), whereas Earth’s crust is dominated by heavier elements such as oxygen, silicon, aluminium, and iron. 1 mark: Earth’s gravity was too weak to hold light H/He gas (or solar heating/rocky differentiation concentrated silicate and oxide minerals in the crust).',
      },
      {
        id: 'l4_alpha',
        order: 7,
        type: 'mcq',
        prompt: 'Lesson 4 · When Uranium-238 (A = 238, Z = 92) undergoes alpha (α) decay by emitting a helium-4 nucleus (A = 4, Z = 2), what are the mass number A and atomic number Z of the daughter nucleus?',
        maxMarks: 1,
        options: [
          'A = 234, Z = 90 (Thorium-234)',
          'A = 238, Z = 93 (Neptunium-238)',
          'A = 234, Z = 92 (Uranium-234)',
          'A = 236, Z = 90 (Thorium-236)',
        ],
        correctOptionIndex: 0,
        markingGuide: '',
      },
      {
        id: 'l4_tissue',
        order: 8,
        type: 'written',
        prompt: 'Lesson 4 · A sheet of paper stops alpha particles outside the body while gamma rays pass through. Answer parts (a)–(c) about radiation hazards:',
        maxMarks: 3,
        parts: [
          {
            label: 'a',
            prompt: 'Explain why an external alpha source is much less hazardous outside the body than an external gamma source.',
            maxMarks: 1,
            markingGuide: 'External alpha particles are stopped by air or the dead outer layer of skin, whereas gamma rays penetrate into tissues.',
          },
          {
            label: 'b',
            prompt: 'Explain why inhaling alpha-emitting dust removes this protection.',
            maxMarks: 1,
            markingGuide: 'When inhaled, the alpha-emitting source sits directly next to unprotected living cells inside the lungs.',
          },
          {
            label: 'c',
            prompt: 'Explain why alpha radiation causes severe biological damage once inside the lungs.',
            maxMarks: 1,
            markingGuide: 'Alpha particles are strongly ionising and deposit concentrated energy over a short range, increasing DNA damage.',
          },
        ],
        options: [],
        correctOptionIndex: 0,
        markingGuide:
          '1 mark: (a) External alpha stopped by air/dead outer skin while gamma penetrates. 1 mark: (b) Inhaled source sits directly next to living lung cells. 1 mark: (c) Strongly ionising alpha deposits concentrated energy over a short range, damaging DNA.',
      },
    ],
  };
}

function makeAdaptiveL1To4Draft() {
  const base = makeDefaultDraft('adaptive');
  const sample = createLessons1To4AdaptiveSampleDraft();
  return {
    ...base,
    ...sample,
    mode: 'adaptive',
  };
}

function statusBadgeMeta(test, serverNowMs) {
  if (!test) return { label: 'Draft', cls: '' };
  if (test.status === 'released' || test.resultsReleased) {
    return { label: 'Results released', cls: 'pilot-badge-public' };
  }
  if (test.status === 'ended' || isTestEndedByClock(test, serverNowMs)) {
    return { label: 'Ended', cls: 'pilot-badge-withdrawn' };
  }
  if (test.status === 'live') {
    return { label: 'Live', cls: 'pilot-badge-private' };
  }
  if (test.status === 'waiting') {
    return { label: 'Waiting room open', cls: 'pilot-badge-warn' };
  }
  return { label: 'Draft', cls: '' };
}

function formatAdaptiveRosterSummary(attempt, test) {
  const adaptive = attempt?.adaptive;
  if (!adaptive) return 'Waiting to draw first question';
  const hist = Array.isArray(adaptive.turnHistory) ? adaptive.turnHistory : [];
  const tier = adaptive.currentTier || 1;
  const skillCount = new Set(hist.map((t) => t.skillId).filter(Boolean)).size;
  const correctCount = hist.filter((t) => t.isCorrect === true).length;
  const autoCount = hist.filter((t) => t.isAutoMarked !== false && t.kind !== 'written_synthesis').length;
  const label = adaptive.summary?.rubricLabel
    ? `${adaptive.summary.rubricLabel}`
    : `Tier ${tier}`;
  const writtenCount = hist.filter((t) => t.kind === 'written_synthesis').length;
  const extraWritten = writtenCount > 0 ? ` · ${writtenCount} written` : '';
  const totalSkills = test?.adaptiveConfig ? '' : '';
  return `${label} · ${correctCount}/${autoCount} checks · ${skillCount} skills${extraWritten}${totalSkills}`;
}

function formatRosterStudentRow(member, attempt, test, serverNowMs) {
  const status = test?.status;
  const expired = isTestEndedByClock(test, serverNowMs);
  const isAdaptive = test?.mode === 'adaptive';

  if (!attempt) {
    return {
      statusLabel: 'No recorded activity',
      statusCls: '',
      tabLabel: '—',
      tabNote: 'No check-in or attempt recorded',
      adaptiveProgress: isAdaptive ? 'No recorded activity' : '',
    };
  }

  if (attempt.status === 'waiting') {
    if (status === 'waiting') {
      return {
        statusLabel: 'Waiting',
        statusCls: 'pilot-badge-warn',
        tabLabel: 'Waiting room',
        tabNote: 'Ready for Start',
        adaptiveProgress: isAdaptive ? 'In waiting room' : '',
      };
    }
    return {
      statusLabel: expired ? 'No attempt submitted' : 'Waiting (not started)',
      statusCls: '',
      tabLabel: '0 departures',
      tabNote: 'Entered waiting room only',
      adaptiveProgress: isAdaptive ? 'Did not start' : '',
    };
  }

  const count = Number(attempt.tabHiddenCount || 0);
  const awayText = formatObservedAwayDuration(attempt.tabHiddenMs || 0);
  const departureWord = count === 1 ? 'departure' : 'departures';
  const lastSeenMs = toDateValue(attempt.lastSeenAt)?.getTime() ?? 0;
  const isStale = !lastSeenMs || serverNowMs - lastSeenMs > STALE_HEARTBEAT_MS;
  const adaptiveProgress = isAdaptive ? formatAdaptiveRosterSummary(attempt, test) : '';

  if (attempt.status === 'submitted') {
    const tabLabel =
      attempt.visibilityStatus === 'unknown'
        ? `${count} ${departureWord} · Unknown`
        : `${count} ${departureWord} · ${awayText} away`;
    return {
      statusLabel: 'Submitted',
      statusCls: 'pilot-badge-public',
      tabLabel,
      tabNote: attempt.submittedAt ? `Submitted ${formatMelbourneDateTime(attempt.submittedAt)}` : 'Submitted',
      adaptiveProgress,
    };
  }

  if (expired || status === 'ended' || status === 'released') {
    return {
      statusLabel: 'Locked (not submitted)',
      statusCls: 'pilot-badge-withdrawn',
      tabLabel:
        attempt.visibilityStatus === 'unknown' || isStale
          ? `${count} ${departureWord} · Unknown`
          : `${count} ${departureWord} · ${awayText} away`,
      tabNote: 'Ended before explicit submission; saved answers preserved',
      adaptiveProgress,
    };
  }

  if (attempt.visibilityStatus === 'unknown' || isStale) {
    return {
      statusLabel: 'Taking test',
      statusCls: 'pilot-badge-private',
      tabLabel: 'Unknown',
      tabNote: lastSeenMs
        ? `Connection unconfirmed (last seen ${formatObservedAwayDuration(serverNowMs - lastSeenMs)} ago)`
        : 'Connection unconfirmed',
      adaptiveProgress,
    };
  }

  if (attempt.visibilityStatus === 'hidden') {
    return {
      statusLabel: 'Taking test',
      statusCls: 'pilot-badge-private',
      tabLabel: `${count} ${departureWord} · Away now (${awayText} prior)`,
      tabNote: 'Tab currently hidden',
      adaptiveProgress,
    };
  }

  return {
    statusLabel: 'Taking test',
    statusCls: 'pilot-badge-private',
    tabLabel: `${count} ${departureWord} · ${awayText} away`,
    tabNote: 'Active in test tab',
    adaptiveProgress,
  };
}

export function createTeacherFormativeController() {
  const state = {
    uid: null,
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

  function cleanupSubscriptions() {
    if (typeof state.unsubTests === 'function') {
      state.unsubTests();
      state.unsubTests = null;
    }
    if (typeof state.unsubRoster === 'function') {
      state.unsubRoster();
      state.unsubRoster = null;
    }
    cleanupAttemptSubscription();
    stopTick();
  }

  function cleanupAttemptSubscription() {
    if (typeof state.unsubAttempts === 'function') {
      state.unsubAttempts();
      state.unsubAttempts = null;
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

  function formatBankKindShort(kind) {
    if (kind === 'static_mcq') return 'MCQ';
    if (kind === 'short_auto') return 'Short auto';
    if (kind === 'parametric_mcq') return 'Parametric MCQ';
    if (kind === 'parametric_structured') return 'Parametric input';
    if (kind === 'written_synthesis') return 'Written';
    return kind;
  }

  function renderApprovedBankDrawerHtml(mode) {
    if (!state.bankPickerOpen) return '';
    const bank = getResolvedApprovedBank();
    const lessons = Object.values(bank.slideIndex || {})
      .filter((l) => l.status === 'published')
      .sort((a, b) => a.lessonNumber - b.lessonNumber);
    const searchLower = state.bankSearch.trim().toLowerCase();

    const approvedItems = (bank.items || []).filter((item) => {
      if (item.eligibility?.formative === false) return false;
      if (state.bankLessonFilter !== 'all' && item.lessonId !== state.bankLessonFilter) return false;
      if (state.bankFormatFilter !== 'all') {
        if (state.bankFormatFilter === 'parametric') {
          if (item.kind !== 'parametric_mcq' && item.kind !== 'parametric_structured') return false;
        } else if (item.kind !== state.bankFormatFilter) {
          return false;
        }
      }
      if (searchLower) {
        const hay = `${item.itemId} ${item.prompt || ''} ${item.templateKey || ''} ${item.lessonId} ${item.scId} ${item.grounding?.groundingNote || ''}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    return `
      <div class="qb-bank-drawer" data-ft-bank-drawer>
        <div class="pilot-header-row" style="margin-bottom: 10px;">
          <div>
            <strong>Add from Approved Slide-Grounded Bank</strong>
            <p class="pilot-muted">Only teacher-approved items appear here (Draft and Archived items stay hidden until approved in Question Bank &amp; Review).</p>
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" id="ft-bank-refresh-btn" ${state.bankPickerLoading ? 'disabled' : ''}>${state.bankPickerLoading ? 'Loading…' : 'Refresh'}</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="ft-bank-close-btn">Close</button>
          </div>
        </div>

        ${state.bankPickerError ? `<p class="pilot-status-msg" data-tone="error" style="margin-bottom: 8px;">${escapeHtml(state.bankPickerError)}</p>` : ''}

        <div class="qb-filter-bar" style="margin-bottom: 10px;">
          <select id="ft-bank-lesson-filter" aria-label="Filter approved bank by lesson">
            <option value="all" ${state.bankLessonFilter === 'all' ? 'selected' : ''}>All lessons (${bank.items.length} approved)</option>
            ${lessons
              .map(
                (l) =>
                  `<option value="${escapeHtml(l.lessonId)}" ${state.bankLessonFilter === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber} · ${escapeHtml(l.title)}</option>`
              )
              .join('')}
          </select>
          <select id="ft-bank-format-filter" aria-label="Filter approved bank by format">
            <option value="all" ${state.bankFormatFilter === 'all' ? 'selected' : ''}>All formats</option>
            <option value="static_mcq" ${state.bankFormatFilter === 'static_mcq' ? 'selected' : ''}>Static MCQ</option>
            <option value="short_auto" ${state.bankFormatFilter === 'short_auto' ? 'selected' : ''}>Short Auto-Mark</option>
            <option value="parametric" ${state.bankFormatFilter === 'parametric' ? 'selected' : ''}>Parametric</option>
            <option value="written_synthesis" ${state.bankFormatFilter === 'written_synthesis' ? 'selected' : ''}>Written Extended</option>
          </select>
          <input id="ft-bank-search-input" type="search" value="${escapeHtml(state.bankSearch)}" placeholder="Search approved questions…" aria-label="Search approved questions" />
        </div>

        <div class="qb-bank-drawer-list">
          ${
            approvedItems.length === 0
              ? '<p class="pilot-muted">No approved items match this filter.</p>'
              : approvedItems
                  .map((item) => {
                    const slideSummary = (item.groundingMeta?.linkedSlides || [])
                      .map((s) => `Slide ${String(s.slideNumber).padStart(2, '0')}`)
                      .join(', ');
                    const titleText =
                      item.prompt ||
                      (item.templateKey ? `Parametric template: ${item.templateKey}` : item.itemId);
                    return `
                      <div class="qb-bank-drawer-item" data-ft-bank-item="${escapeHtml(item.itemId)}">
                        <div>
                          <div class="qb-queue-meta">Lesson ${item.groundingMeta?.lessonNumber || '?'} · ${escapeHtml(item.scId.toUpperCase())} · ${escapeHtml(formatBankKindShort(item.kind))} · Tier ${item.tier}${slideSummary ? ` · ${escapeHtml(slideSummary)}` : ''}</div>
                          <div class="qb-queue-prompt">${escapeHtml(titleText)}</div>
                        </div>
                        <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-bank-add="${escapeHtml(item.itemId)}" data-ft-bank-mode="${escapeHtml(mode)}">Add to test</button>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>
    `;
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
      rosterMount.innerHTML = renderRosterHtml(test);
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

  function renderRosterHtml(test) {
    const activeStudents = (state.rosterMemberships || []).filter((m) => m.status === 'active');
    const attemptByUid = new Map((state.attempts || []).map((a) => [a.studentUid || a.id, a]));
    const serverNowMs = estimateServerNowMs(state.clockState);
    const isAdaptive = test?.mode === 'adaptive';

    if (activeStudents.length === 0) {
      return '<p class="pilot-muted">No active students are enrolled in this class yet.</p>';
    }

    const rows = activeStudents
      .map((student) => {
        const attempt = attemptByUid.get(student.studentUid) || null;
        const meta = formatRosterStudentRow(student, attempt, test, serverNowMs);
        return `
          <tr data-ft-roster-student="${escapeHtml(student.studentUid)}">
            <td>
              <strong>${escapeHtml(student.displayName)}</strong>
              <div class="pilot-muted">${escapeHtml(student.studentEmail)}</div>
            </td>
            <td><span class="pilot-badge ${meta.statusCls}">${escapeHtml(meta.statusLabel)}</span></td>
            ${
              isAdaptive
                ? `<td class="ft-tabular">${escapeHtml(meta.adaptiveProgress)}</td>`
                : ''
            }
            <td>
              <span class="ft-tabular">${escapeHtml(meta.tabLabel)}</span>
              <div class="pilot-muted">${escapeHtml(meta.tabNote)}</div>
            </td>
          </tr>
        `;
      })
      .join('');

    return `
      <div class="ft-table-wrap">
        <table class="ft-roster-table">
          <thead>
            <tr>
              <th>Student</th>
              <th>Session status</th>
              ${isAdaptive ? '<th>Adaptive progress</th>' : ''}
              <th>Tab visibility</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAdaptiveEditorHtml(d) {
    const cfg = d.adaptiveConfig || DEFAULT_ADAPTIVE_CONFIG;
    const rubric = d.rubricLevels || DEFAULT_RUBRIC_LEVELS;
    const miscEntries = Object.entries(d.misconceptions || {});
    const skillOptions = (d.microSkills || []).map((s) => ({
      id: s.skillId,
      label: s.lessonRef ? `${s.lessonRef}: ${s.label}` : s.label,
    }));

    return `
      <div class="ft-adaptive-editor-sections">
        <section class="ft-builder-card" aria-label="Adaptive timing and evidence rules">
          <div class="pilot-header-row">
            <strong>Evidence thresholds &amp; written gate</strong>
            <span class="pilot-muted">Students adapt continuously until the timer ends</span>
          </div>
          <div class="ft-adaptive-config-grid">
            <div class="pilot-field">
              <label for="ft-ad-min-auto">Min auto checks for rubric</label>
              <input id="ft-ad-min-auto" type="number" min="2" max="40" value="${escapeHtml(String(cfg.minTotalAutoChecks))}" />
            </div>
            <div class="pilot-field">
              <label for="ft-ad-min-skill">Min checks per micro-skill</label>
              <input id="ft-ad-min-skill" type="number" min="1" max="5" value="${escapeHtml(String(cfg.minChecksPerSkill))}" />
            </div>
            <div class="pilot-field">
              <label for="ft-ad-written-gate">Written unlock after N checks</label>
              <input id="ft-ad-written-gate" type="number" min="1" max="40" value="${escapeHtml(String(cfg.minAutoGateForWritten))}" />
            </div>
            <div class="pilot-field">
              <label for="ft-ad-written-sec">Min seconds left for written</label>
              <input id="ft-ad-written-sec" type="number" min="30" max="600" value="${escapeHtml(String(cfg.writtenMinRemainingSec))}" />
            </div>
          </div>
          <label class="ft-inline-check">
            <input id="ft-ad-show-diag" type="checkbox" ${cfg.showDiagnosticAtEnd !== false ? 'checked' : ''} />
            <span>Immediately show Rubric Mastery Tier &amp; misconception feedback when the timer finishes</span>
          </label>
        </section>

        <section class="ft-builder-card" aria-label="Mastery rubric levels">
          <div class="pilot-header-row">
            <div>
              <strong>Mastery rubric (assigned automatically from evidence)</strong>
              <span class="pilot-muted" style="margin-left: 6px;">Provisional if evidence thresholds are not yet met</span>
            </div>
            <div class="pilot-btn-row">
              <span id="ft-generate-rubric-status" class="pilot-muted ft-tabular">${rubric.length} ${rubric.length === 1 ? 'level' : 'levels'}</span>
              <button type="button" class="pilot-btn pilot-btn-sm" id="ft-generate-subsc-rubric-btn">Generate Rubric from Sub-SCs</button>
              <button type="button" class="pilot-btn pilot-btn-sm" id="ft-add-rubric-band-btn" ${rubric.length >= 6 ? 'disabled' : ''}>+ Add level</button>
            </div>
          </div>
          <div class="ft-rubric-editor-grid">
            ${rubric
              .map(
                (lvl, i) => `
                <div class="ft-rubric-tier-box" data-ft-rubric-idx="${i}">
                  <div class="pilot-header-row">
                    <strong class="ft-tabular">Level ${escapeHtml(String(lvl.level))}</strong>
                    <div class="pilot-btn-row">
                      <label class="ft-inline-check" style="font-size: 0.78rem;">
                        <input type="checkbox" data-ft-rubric-req="${i}" ${lvl.requireAllSkillsMet ? 'checked' : ''} />
                        <span>All skills met</span>
                      </label>
                      ${
                        rubric.length > 1
                          ? `<button type="button" class="pilot-btn pilot-btn-sm" data-ft-remove-rubric="${i}" aria-label="Remove level ${escapeHtml(String(lvl.level))}">Remove</button>`
                          : ''
                      }
                    </div>
                  </div>
                  <div class="pilot-field">
                    <label for="ft-rubric-label-${i}">Label</label>
                    <input id="ft-rubric-label-${i}" type="text" maxlength="60" value="${escapeHtml(lvl.label)}" data-ft-rubric-label="${i}" />
                  </div>
                  <div class="pilot-two-col">
                    <div class="pilot-field">
                      <label for="ft-rubric-acc-${i}">Min accuracy %</label>
                      <input id="ft-rubric-acc-${i}" type="number" min="0" max="100" value="${escapeHtml(String(lvl.minAccuracyPct))}" data-ft-rubric-acc="${i}" />
                    </div>
                    <div class="pilot-field">
                      <label for="ft-rubric-tier-${i}">Min avg tier (1–3)</label>
                      <input id="ft-rubric-tier-${i}" type="number" min="1" max="3" step="0.05" value="${escapeHtml(String(lvl.minAvgTier))}" data-ft-rubric-tier="${i}" />
                    </div>
                  </div>
                  <div class="pilot-field">
                    <label for="ft-rubric-desc-${i}">Descriptor</label>
                    <input id="ft-rubric-desc-${i}" type="text" maxlength="400" value="${escapeHtml(lvl.description || '')}" data-ft-rubric-desc="${i}" />
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </section>

        <section class="ft-builder-card" aria-label="Fine-grained micro-skills">
          <div class="pilot-header-row">
            <strong>Fine-grained micro-skills</strong>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="add-skill">+ Add micro-skill</button>
          </div>
          <p class="pilot-muted">Separate distinct skills (e.g. losing 1 e⁻ vs. losing 2 e⁻ vs. gaining 1 e⁻) so the engine ensures breadth and reports per-skill accuracy.</p>
          <div class="ft-skills-editor-list">
            ${(d.microSkills || [])
              .map(
                (sk, sIdx) => `
                <div class="ft-skill-edit-row" data-ft-skill-row="${sIdx}">
                  <input type="text" maxlength="32" value="${escapeHtml(sk.lessonRef || '')}" data-ft-skill-lesson="${sIdx}" placeholder="Lesson (e.g. Lesson 2)" aria-label="Micro-skill ${sIdx + 1} lesson reference" />
                  <input type="text" required maxlength="120" value="${escapeHtml(sk.label)}" data-ft-skill-label="${sIdx}" placeholder="Micro-skill label" aria-label="Micro-skill ${sIdx + 1} label" />
                  <input type="number" min="1" max="5" value="${escapeHtml(String(sk.minChecks || 1))}" data-ft-skill-min="${sIdx}" title="Minimum checks required" aria-label="Micro-skill ${sIdx + 1} minimum checks" />
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-remove-skill="${sIdx}" ${d.microSkills.length <= 1 ? 'disabled' : ''}>Remove</button>
                </div>
              `
              )
              .join('')}
          </div>
        </section>

        <section class="ft-adaptive-items-wrap" aria-label="Adaptive question bank">
          <div class="pilot-header-row">
            <strong>Adaptive item bank (${d.items.length} items)</strong>
            <span class="pilot-muted">Tier 1 = Foundational · Tier 2 = Core · Tier 3 = Extending</span>
          </div>

          ${(d.items || [])
            .map((item, idx) => {
              const isParam = item.kind === 'parametric_mcq' || item.kind === 'parametric_structured';
              const isWritten = item.kind === 'written_synthesis';
              const samples = state.variantSamples.get(idx) || [];
              return `
                <article class="ft-builder-card ft-adaptive-item-card" data-ft-ad-item="${idx}">
                  <div class="pilot-header-row">
                    <strong>Item ${idx + 1}</strong>
                    <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-ft-ad-remove="${idx}" ${d.items.length <= 1 ? 'disabled' : ''}>Remove</button>
                  </div>

                  <div class="ft-adaptive-item-meta">
                    <div class="pilot-field">
                      <label for="ft-ad-kind-${idx}">Item format</label>
                      <select id="ft-ad-kind-${idx}" data-ft-ad-kind="${idx}">
                        <option value="static_mcq" ${item.kind === 'static_mcq' ? 'selected' : ''}>Static MCQ (with misconception tags)</option>
                        <option value="parametric_mcq" ${item.kind === 'parametric_mcq' ? 'selected' : ''}>Parametric variant MCQ (auto-generated)</option>
                        <option value="parametric_structured" ${item.kind === 'parametric_structured' ? 'selected' : ''}>Parametric structured input (charge / shells)</option>
                        <option value="written_synthesis" ${item.kind === 'written_synthesis' ? 'selected' : ''}>Post-gate written synthesis</option>
                      </select>
                    </div>
                    <div class="pilot-field">
                      <label for="ft-ad-skill-${idx}">Micro-skill</label>
                      <select id="ft-ad-skill-${idx}" data-ft-ad-skill="${idx}">
                        ${skillOptions
                          .map(
                            (sk) =>
                              `<option value="${escapeHtml(sk.id)}" ${item.skillId === sk.id ? 'selected' : ''}>${escapeHtml(sk.label)}</option>`
                          )
                          .join('')}
                      </select>
                    </div>
                    <div class="pilot-field">
                      <label for="ft-ad-tier-${idx}">Difficulty tier</label>
                      <select id="ft-ad-tier-${idx}" data-ft-ad-tier="${idx}">
                        <option value="1" ${Number(item.tier) === 1 ? 'selected' : ''}>Tier 1 · Foundational</option>
                        <option value="2" ${Number(item.tier) === 2 ? 'selected' : ''}>Tier 2 · Core</option>
                        <option value="3" ${Number(item.tier) === 3 ? 'selected' : ''}>Tier 3 · Extending</option>
                      </select>
                    </div>
                  </div>

                  ${
                    isParam
                      ? `
                        <div class="ft-param-box">
                          <div class="pilot-header-row">
                            <div class="pilot-field" style="flex: 1;">
                              <label for="ft-ad-template-${idx}">Parametric question template</label>
                              <select id="ft-ad-template-${idx}" data-ft-ad-template="${idx}">
                                ${PARAMETRIC_TEMPLATE_CATALOG.filter((tpl) => !tpl.writtenOnly).map(
                                  (tpl) =>
                                    `<option value="${escapeHtml(tpl.key)}" ${item.templateKey === tpl.key ? 'selected' : ''}>${escapeHtml(tpl.label)}</option>`
                                ).join('')}
                              </select>
                            </div>
                            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-test-variants="${idx}" style="margin-top: 18px;">Preview 3 variants</button>
                          </div>
                          ${
                            samples.length > 0
                              ? `<ul class="ft-variant-preview-list">
                                  ${samples
                                    .map(
                                      (s, sIdx) => `
                                      <li>
                                        <strong>Variant ${sIdx + 1} (${escapeHtml(s.variantKey)}):</strong>
                                        <span>${escapeHtml(s.renderedPrompt)}</span>
                                      </li>
                                    `
                                    )
                                    .join('')}
                                </ul>`
                              : ''
                          }
                        </div>
                      `
                      : isWritten
                        ? `
                          <div class="pilot-field" style="margin-bottom: 10px;">
                            <label for="ft-ad-template-${idx}">Parametric written template (optional)</label>
                            <select id="ft-ad-template-${idx}" data-ft-ad-template="${idx}">
                              <option value="">Custom static written prompt</option>
                              ${PARAMETRIC_TEMPLATE_CATALOG.filter((tpl) => tpl.writtenOnly).map(
                                (tpl) =>
                                  `<option value="${escapeHtml(tpl.key)}" ${item.templateKey === tpl.key ? 'selected' : ''}>${escapeHtml(tpl.label)}</option>`
                              ).join('')}
                            </select>
                          </div>
                          ${
                            item.templateKey
                              ? `<p class="pilot-muted">Prompt, stimulus, and marking guide are generated deterministically per student turn from <code>${escapeHtml(item.templateKey)}</code>.</p>`
                              : (() => {
                                  const parts = Array.isArray(item.parts) ? item.parts : [];
                                  const effectiveMax = parts.length > 0
                                    ? parts.reduce((sum, p) => sum + Math.max(1, Number(p.maxMarks || 1)), 0)
                                    : Number(item.maxMarks || 2);
                                  return `
                                    <div class="pilot-two-col">
                                      <div class="pilot-field">
                                        <label for="ft-ad-prompt-${idx}">Synthesis prompt / stem (unlocked after baseline auto checks)</label>
                                        <textarea id="ft-ad-prompt-${idx}" required maxlength="1000" data-ft-ad-prompt="${idx}" placeholder="Full-sentence scientific explanation prompt">${escapeHtml(item.prompt || '')}</textarea>
                                      </div>
                                      <div>
                                        <div class="pilot-field">
                                          <label for="ft-ad-marks-${idx}">Maximum marks${parts.length > 0 ? ' (sum of parts)' : ''}</label>
                                          <input id="ft-ad-marks-${idx}" type="number" min="1" max="20" value="${escapeHtml(String(effectiveMax))}" data-ft-ad-marks="${idx}" ${parts.length > 0 ? 'readonly' : ''} />
                                        </div>
                                        <div class="pilot-field" style="margin-top: 8px;">
                                          <label for="ft-ad-guide-${idx}">Teacher marking guide (private)</label>
                                          <input id="ft-ad-guide-${idx}" type="text" maxlength="500" value="${escapeHtml(item.markingGuide || '')}" data-ft-ad-guide="${idx}" placeholder="Key ideas expected for full marks" />
                                        </div>
                                      </div>
                                    </div>
                                    <div class="ft-written-parts-editor" style="margin-top: 10px;">
                                      <div class="pilot-header-row">
                                        <strong>Structured sub-parts (${parts.length > 0 ? `${parts.length} parts · ${effectiveMax} marks` : 'required for 3+ marks'})</strong>
                                        <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add-part="${idx}" ${parts.length >= 6 ? 'disabled' : ''}>+ Add sub-part</button>
                                      </div>
                                      <p class="pilot-status-msg" data-tone="error" data-ft-ad-marks-warn="${idx}" style="margin-top: 6px;" ${parts.length === 0 && effectiveMax >= 3 ? '' : 'hidden'}>SAQs worth 3+ marks require at least 2 structured sub-parts (1–2 marks each) summing to the total marks.</p>
                                      ${
                                        parts.length > 0
                                          ? `<div class="ft-written-parts" style="margin-top: 8px;">
                                              ${parts
                                                .map((p, pIdx) => {
                                                  const lbl = p.label || String.fromCharCode(97 + pIdx);
                                                  return `
                                                    <div class="ft-written-part-card" data-ft-ad-part-row="${idx}:${pIdx}">
                                                      <div class="ft-written-part-head">
                                                        <strong>Part (${escapeHtml(lbl)})</strong>
                                                        <div class="pilot-btn-row">
                                                          <label class="ft-inline-check" style="font-size: 0.8rem;">
                                                            <span>Marks</span>
                                                            <select data-ft-ad-part-marks="${idx}:${pIdx}" aria-label="Adaptive item ${idx + 1} part (${escapeHtml(lbl)}) marks">
                                                              <option value="1" ${Number(p.maxMarks) === 1 ? 'selected' : ''}>1</option>
                                                              <option value="2" ${Number(p.maxMarks) === 2 ? 'selected' : ''}>2</option>
                                                            </select>
                                                          </label>
                                                          <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-remove-part="${idx}:${pIdx}">Remove</button>
                                                        </div>
                                                      </div>
                                                      <div class="pilot-two-col" style="margin-top: 6px;">
                                                        <div class="pilot-field">
                                                          <label for="ft-ad-part-prompt-${idx}-${pIdx}">Part (${escapeHtml(lbl)}) prompt</label>
                                                          <input id="ft-ad-part-prompt-${idx}-${pIdx}" type="text" required maxlength="500" value="${escapeHtml(p.prompt || '')}" data-ft-ad-part-prompt="${idx}:${pIdx}" placeholder="Prompt for part (${escapeHtml(lbl)})" />
                                                        </div>
                                                        <div class="pilot-field">
                                                          <label for="ft-ad-part-guide-${idx}-${pIdx}">Part (${escapeHtml(lbl)}) marking guide (private)</label>
                                                          <input id="ft-ad-part-guide-${idx}-${pIdx}" type="text" maxlength="500" value="${escapeHtml(p.markingGuide || '')}" data-ft-ad-part-guide="${idx}:${pIdx}" placeholder="Expected criteria for this mark" />
                                                        </div>
                                                      </div>
                                                    </div>
                                                  `;
                                                })
                                                .join('')}
                                            </div>`
                                          : ''
                                      }
                                    </div>
                                  `;
                                })()
                          }
                        `
                        : `
                          <div class="pilot-field">
                            <label for="ft-ad-prompt-${idx}">Question prompt</label>
                            <textarea id="ft-ad-prompt-${idx}" required maxlength="1000" data-ft-ad-prompt="${idx}" placeholder="Enter question prompt">${escapeHtml(item.prompt || '')}</textarea>
                          </div>
                          <div class="ft-options-block">
                            <p class="pilot-muted" style="margin-bottom: 6px;">Options (mark the correct answer and tag plausible misconceptions on wrong options):</p>
                            ${(item.options || [])
                              .map((opt, oIdx) => {
                                const curMisc = Array.isArray(item.optionMisconceptions)
                                  ? item.optionMisconceptions[oIdx] || ''
                                  : '';
                                return `
                                  <div class="ft-option-edit-row ft-option-misc-row">
                                    <label class="ft-correct-radio">
                                      <input type="radio" name="ft-ad-correct-${idx}" value="${oIdx}" ${item.correctOptionIndex === oIdx ? 'checked' : ''} data-ft-ad-correct="${idx}" />
                                      <span>Correct</span>
                                    </label>
                                    <input type="text" required maxlength="300" value="${escapeHtml(opt)}" data-ft-ad-opt="${idx}:${oIdx}" aria-label="Item ${idx + 1} option ${oIdx + 1}" />
                                    <select data-ft-ad-misc="${idx}:${oIdx}" ${item.correctOptionIndex === oIdx ? 'disabled' : ''} aria-label="Distractor misconception tag">
                                      <option value="">No misconception tag</option>
                                      ${miscEntries
                                        .map(
                                          ([mId, meta]) =>
                                            `<option value="${escapeHtml(mId)}" ${curMisc === mId ? 'selected' : ''}>${escapeHtml(meta.title)}</option>`
                                        )
                                        .join('')}
                                    </select>
                                    <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-remove-opt="${idx}:${oIdx}" ${(item.options || []).length <= 2 ? 'disabled' : ''}>Delete</button>
                                  </div>
                                `;
                              })
                              .join('')}
                            <button type="button" class="pilot-btn pilot-btn-sm" style="margin-top: 6px;" data-ft-ad-add-opt="${idx}" ${(item.options || []).length >= 6 ? 'disabled' : ''}>+ Add option</button>
                          </div>
                        `
                  }
                </article>
              `;
            })
            .join('')}

          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add="static_mcq">+ Add MCQ item</button>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add="parametric_mcq">+ Add parametric generator</button>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add="parametric_structured">+ Add structured input</button>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add="written_synthesis">+ Add post-gate written</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="ft-toggle-bank-picker-btn">${state.bankPickerOpen ? 'Hide Approved Bank' : 'Add from Approved Bank'}</button>
          </div>
          ${renderApprovedBankDrawerHtml('adaptive')}
        </section>
      </div>
    `;
  }

  function renderDraftEditorHtml() {
    const d = state.draft;
    const isWaitingEdit =
      state.editingTestId && getActiveTestFromList(state.editingTestId)?.status === 'waiting';
    const isAdaptive = d.mode === 'adaptive';

    return `
      <div class="pilot-subpanel ft-editor-panel">
        <div class="pilot-header-row" style="margin-bottom: 12px;">
          <div>
            <h3>${state.editingTestId ? 'Edit formative test' : 'New formative test'}</h3>
            <p class="pilot-muted">${
              isWaitingEdit
                ? 'Waiting room is open—questions and key stay editable until you select Start for class.'
                : isAdaptive
                  ? 'Build a timed adaptive bank across difficulty tiers, micro-skills, and parametric variants.'
                  : 'Add single-answer multiple choice and short written questions for your class.'
            }</p>
          </div>
          <div class="pilot-btn-row">
            ${
              !state.editingTestId
                ? `
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="load-sample-l1-4">Load fixed sample (Lessons 1–4)</button>
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="load-adaptive-l1-4">Load adaptive sample (Lessons 1–4)</button>
                `
                : ''
            }
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-list">Back to tests</button>
          </div>
        </div>

        <div class="ft-mode-switch-bar" role="group" aria-label="Formative test mode">
          <button type="button" class="pilot-btn pilot-btn-sm ${!isAdaptive ? 'pilot-btn-primary' : ''}" data-ft-set-mode="fixed">Fixed order</button>
          <button type="button" class="pilot-btn pilot-btn-sm ${isAdaptive ? 'pilot-btn-primary' : ''}" data-ft-set-mode="adaptive">Timed adaptive (rubric &amp; tiers)</button>
        </div>

        <form class="pilot-form" id="ft-draft-form" style="margin-top: 12px;">
          <div class="pilot-two-col">
            <div class="pilot-field">
              <label for="ft-draft-title">Test title</label>
              <input id="ft-draft-title" name="title" type="text" required maxlength="160" value="${escapeHtml(d.title)}" placeholder="e.g. Week 4 Atomic Structure Check" />
            </div>
            <div class="pilot-field">
              <label for="ft-draft-duration">Duration (minutes)</label>
              <input id="ft-draft-duration" name="durationMinutes" type="number" min="1" max="180" step="1" required value="${escapeHtml(String(d.durationMinutes))}" />
            </div>
          </div>

          ${
            isAdaptive
              ? renderAdaptiveEditorHtml(d)
              : `
                <div class="ft-question-builder-list">
                  ${d.questions
                    .map((q, qIdx) => {
                      const isMcq = q.type === 'mcq';
                      return `
                        <article class="ft-builder-card" data-ft-q-idx="${qIdx}">
                          <div class="pilot-header-row">
                            <strong>Question ${qIdx + 1}</strong>
                            <div class="pilot-btn-row">
                              <button type="button" class="pilot-btn pilot-btn-sm" data-ft-move-up="${qIdx}" ${qIdx === 0 ? 'disabled' : ''}>Move up</button>
                              <button type="button" class="pilot-btn pilot-btn-sm" data-ft-move-down="${qIdx}" ${qIdx === d.questions.length - 1 ? 'disabled' : ''}>Move down</button>
                              <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-ft-remove-q="${qIdx}" ${d.questions.length <= 1 ? 'disabled' : ''}>Remove</button>
                            </div>
                          </div>

                          <div class="pilot-two-col" style="margin-top: 10px;">
                            <div class="pilot-field">
                              <label for="ft-q-type-${qIdx}">Question type</label>
                              <select id="ft-q-type-${qIdx}" data-ft-q-type="${qIdx}">
                                <option value="mcq" ${isMcq ? 'selected' : ''}>Multiple choice (single answer)</option>
                                <option value="written" ${!isMcq ? 'selected' : ''}>Short written answer</option>
                              </select>
                            </div>
                            <div class="pilot-field">
                              <label for="ft-q-marks-${qIdx}">Maximum marks${!isMcq && Array.isArray(q.parts) && q.parts.length > 0 ? ' (sum of parts)' : ''}</label>
                              <input id="ft-q-marks-${qIdx}" type="number" min="1" max="50" step="1" required value="${escapeHtml(String(!isMcq && Array.isArray(q.parts) && q.parts.length > 0 ? q.parts.reduce((sum, p) => sum + Math.max(1, Number(p.maxMarks || 1)), 0) : q.maxMarks))}" data-ft-q-marks="${qIdx}" ${!isMcq && Array.isArray(q.parts) && q.parts.length > 0 ? 'readonly' : ''} />
                            </div>
                          </div>

                          <div class="pilot-field" style="margin-top: 10px;">
                            <label for="ft-q-prompt-${qIdx}">Question prompt</label>
                            <textarea id="ft-q-prompt-${qIdx}" required maxlength="1000" data-ft-q-prompt="${qIdx}" placeholder="Enter question prompt for students">${escapeHtml(q.prompt)}</textarea>
                          </div>

                          ${
                            isMcq
                              ? `
                                <div class="ft-options-block" style="margin-top: 10px;">
                                  <p class="pilot-muted" style="margin-bottom: 6px;">Answer options (select the single correct option):</p>
                                  <div class="ft-options-list">
                                    ${q.options
                                      .map(
                                        (opt, optIdx) => `
                                          <div class="ft-option-edit-row">
                                            <label class="ft-correct-radio">
                                              <input type="radio" name="ft-correct-${qIdx}" value="${optIdx}" ${q.correctOptionIndex === optIdx ? 'checked' : ''} data-ft-q-correct="${qIdx}" />
                                              <span>Correct</span>
                                            </label>
                                            <input type="text" required maxlength="300" value="${escapeHtml(opt)}" data-ft-q-opt="${qIdx}:${optIdx}" aria-label="Question ${qIdx + 1} option ${optIdx + 1}" />
                                            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-remove-opt="${qIdx}:${optIdx}" ${q.options.length <= 2 ? 'disabled' : ''}>Delete</button>
                                          </div>
                                        `
                                      )
                                      .join('')}
                                  </div>
                                  <button type="button" class="pilot-btn pilot-btn-sm" style="margin-top: 8px;" data-ft-add-opt="${qIdx}" ${q.options.length >= 6 ? 'disabled' : ''}>+ Add option</button>
                                </div>
                              `
                              : (() => {
                                  const parts = Array.isArray(q.parts) ? q.parts : [];
                                  const effectiveMax = parts.length > 0
                                    ? parts.reduce((sum, p) => sum + Math.max(1, Number(p.maxMarks || 1)), 0)
                                    : Number(q.maxMarks || 1);
                                  return `
                                    <div class="pilot-field" style="margin-top: 10px;">
                                      <label for="ft-q-guide-${qIdx}">Teacher marking note (optional, never shown to students)</label>
                                      <input id="ft-q-guide-${qIdx}" type="text" maxlength="500" value="${escapeHtml(q.markingGuide || '')}" data-ft-q-guide="${qIdx}" placeholder="Expected key idea or criteria" />
                                    </div>
                                    <div class="ft-written-parts-editor" style="margin-top: 10px;">
                                      <div class="pilot-header-row">
                                        <strong>Structured sub-parts (${parts.length > 0 ? `${parts.length} parts · ${effectiveMax} marks` : 'required for 3+ marks'})</strong>
                                        <button type="button" class="pilot-btn pilot-btn-sm" data-ft-add-q-part="${qIdx}" ${parts.length >= 6 ? 'disabled' : ''}>+ Add sub-part</button>
                                      </div>
                                      <p class="pilot-status-msg" data-tone="error" data-ft-q-marks-warn="${qIdx}" style="margin-top: 6px;" ${parts.length === 0 && effectiveMax >= 3 ? '' : 'hidden'}>Written questions worth 3+ marks require at least 2 structured sub-parts (1–2 marks each) summing to the total marks.</p>
                                      ${
                                        parts.length > 0
                                          ? `<div class="ft-written-parts" style="margin-top: 8px;">
                                              ${parts
                                                .map((p, pIdx) => {
                                                  const lbl = p.label || String.fromCharCode(97 + pIdx);
                                                  return `
                                                    <div class="ft-written-part-card" data-ft-q-part-row="${qIdx}:${pIdx}">
                                                      <div class="ft-written-part-head">
                                                        <strong>Part (${escapeHtml(lbl)})</strong>
                                                        <div class="pilot-btn-row">
                                                          <label class="ft-inline-check" style="font-size: 0.8rem;">
                                                            <span>Marks</span>
                                                            <select data-ft-q-part-marks="${qIdx}:${pIdx}" aria-label="Question ${qIdx + 1} part (${escapeHtml(lbl)}) marks">
                                                              <option value="1" ${Number(p.maxMarks) === 1 ? 'selected' : ''}>1</option>
                                                              <option value="2" ${Number(p.maxMarks) === 2 ? 'selected' : ''}>2</option>
                                                            </select>
                                                          </label>
                                                          <button type="button" class="pilot-btn pilot-btn-sm" data-ft-remove-q-part="${qIdx}:${pIdx}">Remove</button>
                                                        </div>
                                                      </div>
                                                      <div class="pilot-two-col" style="margin-top: 6px;">
                                                        <div class="pilot-field">
                                                          <label for="ft-q-part-prompt-${qIdx}-${pIdx}">Part (${escapeHtml(lbl)}) prompt</label>
                                                          <input id="ft-q-part-prompt-${qIdx}-${pIdx}" type="text" required maxlength="500" value="${escapeHtml(p.prompt || '')}" data-ft-q-part-prompt="${qIdx}:${pIdx}" placeholder="Prompt for part (${escapeHtml(lbl)})" />
                                                        </div>
                                                        <div class="pilot-field">
                                                          <label for="ft-q-part-guide-${qIdx}-${pIdx}">Part (${escapeHtml(lbl)}) marking note (private)</label>
                                                          <input id="ft-q-part-guide-${qIdx}-${pIdx}" type="text" maxlength="500" value="${escapeHtml(p.markingGuide || '')}" data-ft-q-part-guide="${qIdx}:${pIdx}" placeholder="Expected criteria for this mark" />
                                                        </div>
                                                      </div>
                                                    </div>
                                                  `;
                                                })
                                                .join('')}
                                            </div>`
                                          : ''
                                      }
                                    </div>
                                  `;
                                })()
                          }
                        </article>
                      `;
                    })
                    .join('')}
                </div>

                <div class="pilot-btn-row">
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="add-mcq">+ Add multiple choice</button>
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="add-written">+ Add written question</button>
                  <button type="button" class="pilot-btn pilot-btn-sm" id="ft-toggle-bank-picker-btn">${state.bankPickerOpen ? 'Hide Approved Bank' : 'Add from Approved Bank'}</button>
                </div>
                ${renderApprovedBankDrawerHtml('fixed')}
              `
          }

          <div class="pilot-btn-row" style="padding-top: 8px; border-top: 1px solid var(--border-hairline);">
            <button type="submit" class="pilot-btn pilot-btn-primary" ${state.savingBusy ? 'disabled' : ''}>Save draft</button>
            <button type="button" class="pilot-btn" data-ft-action="preview-draft" ${state.savingBusy ? 'disabled' : ''}>Preview student view</button>
            <button type="button" class="pilot-btn" data-ft-action="save-and-open-waiting" ${state.savingBusy ? 'disabled' : ''}>Open waiting room</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderAdaptivePreviewHtml(d) {
    if (!state.adaptivePreviewSim) resetAdaptivePreviewSimulation();
    const sim = state.adaptivePreviewSim;
    const turn = sim.activeTurn;
    const skillLabel =
      (d.microSkills || []).find((s) => s.skillId === turn?.skillId)?.label || turn?.skillId || '';
    const outcome = evaluateAdaptiveOutcome({
      bank: { microSkills: d.microSkills, items: d.items, misconceptions: d.misconceptions },
      adaptiveConfig: d.adaptiveConfig,
      rubricLevels: d.rubricLevels,
      turnHistory: sim.turnHistory,
    });

    return `
      <div class="pilot-subpanel">
        <div class="pilot-header-row" style="margin-bottom: 12px;">
          <div>
            <span class="pilot-badge pilot-badge-warn">Adaptive Preview — Test Branching &amp; Variants</span>
            <h3 style="margin-top: 6px;">${escapeHtml(d.title || 'Untitled adaptive test')}</h3>
            <p class="pilot-muted">Students answer one adaptive question at a time until the ${d.durationMinutes}-minute server timer ends. Use Simulate Right / Wrong below to test tier movement and rubric thresholds.</p>
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-editor">Back to editor</button>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-action="save-and-open-waiting" ${state.savingBusy ? 'disabled' : ''}>Open waiting room</button>
          </div>
        </div>

        <div class="ft-sticky-header ft-preview-sticky">
          <div>
            <strong>${escapeHtml(d.title || 'Untitled adaptive test')}</strong>
            <div class="pilot-muted ft-tabular">Turn ${sim.turnHistory.length + 1} · Tier ${sim.currentTier} · ${d.microSkills.length} micro-skills</div>
          </div>
          <div class="ft-header-right">
            <span class="ft-countdown-pill ft-tabular">${escapeHtml(formatCountdownMmSs(sim.remainingSec * 1000))}</span>
            <span class="pilot-badge">Live branching simulation</span>
          </div>
        </div>

        <div class="ft-adaptive-sim-bar">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="ft-preview-sim-right">Simulate right answer</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="ft-preview-sim-wrong">Simulate wrong answer</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="ft-preview-reset">Reset simulation</button>
          <span class="pilot-muted ft-tabular" style="margin-left: auto;">
            Rubric so far: <strong>${escapeHtml(outcome.rubricLabel)}</strong> · ${outcome.accuracyPct}% · Avg Tier ${outcome.avgTier}
          </span>
        </div>

        ${
          turn
            ? `
              <div class="ft-question-card" style="margin-top: 12px;" data-ft-preview-turn>
                <div class="pilot-header-row">
                  <strong>Turn ${turn.turnIndex} · Tier ${turn.tier} · ${escapeHtml(skillLabel)}</strong>
                  <span class="pilot-muted ft-tabular">${escapeHtml(turn.kind)} · ${escapeHtml(turn.variantKey || 'static')}</span>
                </div>
                ${turn.stimulus ? renderStimulusHtml(turn.stimulus) : ''}
                <p class="ft-question-prompt">${escapeHtml(turn.renderedPrompt)}</p>
                ${
                  turn.renderedKind === 'mcq'
                    ? `<ul class="ft-mcq-options">
                        ${(turn.renderedOptions || [])
                          .map(
                            (opt) => `
                            <li class="ft-mcq-option">
                              <input type="radio" disabled />
                              <span>${escapeHtml(opt)}</span>
                            </li>
                          `
                          )
                          .join('')}
                      </ul>`
                    : turn.renderedKind === 'structured'
                      ? `<input type="text" disabled class="ft-structured-input" placeholder="${escapeHtml(turn.inputPlaceholder || 'Enter answer')}" />`
                      : Array.isArray(turn.parts) && turn.parts.length > 0
                        ? `<div class="ft-written-parts">
                            ${turn.parts
                              .map(
                                (p) => `
                                <div class="ft-written-part-card">
                                  <div class="ft-written-part-head">
                                    <strong>(${escapeHtml(p.label)})</strong>
                                    <span class="pilot-badge ft-tabular">${escapeHtml(String(p.maxMarks))} ${Number(p.maxMarks) === 1 ? 'mark' : 'marks'}</span>
                                  </div>
                                  ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                                  <textarea class="ft-written-box" disabled placeholder="Student response for part (${escapeHtml(p.label)}) (preview)"></textarea>
                                </div>
                              `
                              )
                              .join('')}
                          </div>`
                        : `<textarea class="ft-written-box" disabled placeholder="Post-gate written synthesis response"></textarea>`
                }
              </div>
            `
            : '<p class="pilot-muted">No adaptive items available in bank.</p>'
        }

        ${
          sim.turnHistory.length > 0
            ? `<div class="ft-adaptive-history-box" style="margin-top: 12px;">
                <strong>Simulated branch trail (${sim.turnHistory.length} turns)</strong>
                <p class="pilot-muted">${escapeHtml(outcome.evidenceNote)}</p>
                ${
                  outcome.topMisconceptions.length > 0
                    ? `<p class="pilot-muted">Detected error patterns: ${escapeHtml(outcome.topMisconceptions.map((m) => m.title).join('; '))}</p>`
                    : ''
                }
              </div>`
            : ''
        }
      </div>
    `;
  }

  function renderPreviewHtml() {
    const d = state.draft;
    if (d.mode === 'adaptive') return renderAdaptivePreviewHtml(d);

    const totalMarks = d.questions.reduce((s, q) => s + Math.max(1, Number(q.maxMarks || 1)), 0);
    return `
      <div class="pilot-subpanel">
        <div class="pilot-header-row" style="margin-bottom: 12px;">
          <div>
            <span class="pilot-badge pilot-badge-warn">Teacher Preview — Not Started</span>
            <h3 style="margin-top: 6px;">${escapeHtml(d.title || 'Untitled formative test')}</h3>
            <p class="pilot-muted">Students see this layout only after you select Start for class. Correct answers are hidden.</p>
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-editor">Back to editor</button>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-action="save-and-open-waiting" ${state.savingBusy ? 'disabled' : ''}>Open waiting room</button>
          </div>
        </div>

        <div class="ft-sticky-header ft-preview-sticky">
          <div>
            <strong>${escapeHtml(d.title || 'Untitled formative test')}</strong>
            <div class="pilot-muted">${d.questions.length} questions · ${totalMarks} marks</div>
          </div>
          <div class="ft-header-right">
            <span class="ft-countdown-pill ft-tabular">${String(d.durationMinutes).padStart(2, '0')}:00</span>
            <span class="pilot-badge">Autosave preview</span>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" disabled>Submit test</button>
          </div>
        </div>

        <ol class="ft-question-list" style="margin-top: 14px;">
          ${d.questions
            .map(
              (q, idx) => `
              <li class="ft-question-card">
                <div class="pilot-header-row">
                  <strong>Question ${idx + 1}</strong>
                  <span class="pilot-badge ft-tabular">${Number(q.maxMarks || 1)} ${Number(q.maxMarks || 1) === 1 ? 'mark' : 'marks'}</span>
                </div>
                ${q.stimulus ? renderStimulusHtml(q.stimulus) : ''}
                <p class="ft-question-prompt">${escapeHtml(q.prompt || '(Prompt not entered yet)')}</p>
                ${
                  q.type === 'mcq'
                    ? `<ul class="ft-mcq-options">
                        ${q.options
                          .map(
                            (opt) => `
                            <li class="ft-mcq-option">
                              <input type="radio" disabled />
                              <span>${escapeHtml(opt)}</span>
                            </li>`
                          )
                          .join('')}
                      </ul>`
                    : Array.isArray(q.parts) && q.parts.length > 0
                      ? `<div class="ft-written-parts">
                          ${q.parts
                            .map(
                              (p) => `
                              <div class="ft-written-part-card">
                                <div class="ft-written-part-head">
                                  <strong>(${escapeHtml(p.label)})</strong>
                                  <span class="pilot-badge ft-tabular">${escapeHtml(String(p.maxMarks))} ${Number(p.maxMarks) === 1 ? 'mark' : 'marks'}</span>
                                </div>
                                ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                                <textarea class="ft-written-box" disabled placeholder="Student response for part (${escapeHtml(p.label)}) (preview)"></textarea>
                              </div>
                            `
                            )
                            .join('')}
                        </div>`
                      : `<textarea class="ft-written-box" disabled placeholder="Student short written answer field (preview)"></textarea>`
                }
              </li>
            `
            )
            .join('')}
        </ol>
      </div>
    `;
  }

  function renderLiveMonitorHtml() {
    const test = getActiveTestFromList(state.activeTestId) || state.activeTestDetails?.test;
    if (!test) {
      return '<p class="pilot-muted">Loading session details…</p>';
    }

    const nowMs = estimateServerNowMs(state.clockState);
    const meta = statusBadgeMeta(test, nowMs);
    const deadlineMs = getTestDeadlineMs(test);
    const expired = isTestEndedByClock(test, nowMs);
    const countdownText =
      test.status === 'waiting'
        ? `${String(test.durationMinutes).padStart(2, '0')}:00`
        : test.status === 'live' && !expired && deadlineMs !== null
          ? formatCountdownMmSs(deadlineMs - nowMs)
          : '00:00 (Ended)';

    const isConfirmingEnd = state.confirmEndTestId === test.testId;
    const isAdaptive = test.mode === 'adaptive';

    return `
      <div class="pilot-subpanel">
        <div class="pilot-header-row">
          <div>
            <div class="pilot-role-row">
              <span class="pilot-badge ${meta.cls}">${escapeHtml(meta.label)}</span>
              ${
                test.status !== 'waiting'
                  ? '<span class="pilot-badge">Questions &amp; marking key frozen</span>'
                  : '<span class="pilot-badge">Questions hidden from students</span>'
              }
            </div>
            <h3 style="margin-top: 6px;">${escapeHtml(test.title)}</h3>
            <p class="pilot-muted">${
              isAdaptive
                ? `Timed adaptive · ${test.questionCount} bank items · Duration: ${test.durationMinutes} min`
                : `${test.questionCount} questions · ${test.totalMarks} marks · Duration: ${test.durationMinutes} min`
            }</p>
          </div>
          <div class="ft-header-right">
            <span class="ft-countdown-pill ft-tabular" data-ft-teacher-countdown>${escapeHtml(countdownText)}</span>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-list">Back to tests</button>
          </div>
        </div>

        <div class="pilot-btn-row" style="margin-top: 12px;">
          ${
            test.status === 'waiting'
              ? `
                <button type="button" class="pilot-btn pilot-btn-primary" id="ft-start-for-class-btn" data-ft-start="${escapeHtml(test.testId)}" ${state.savingBusy ? 'disabled' : ''}>Start for class</button>
                <button type="button" class="pilot-btn pilot-btn-sm" data-ft-edit="${escapeHtml(test.testId)}">Edit before start</button>
                <button type="button" class="pilot-btn pilot-btn-sm" data-ft-close-waiting="${escapeHtml(test.testId)}">Return to draft</button>
              `
              : ''
          }
          <div data-ft-teacher-end-controls ${test.status === 'live' && !expired ? '' : 'hidden'}>
            ${
              isConfirmingEnd
                ? `
                  <div class="ft-confirm-inline">
                    <span>End this test immediately for everyone in ${escapeHtml(state.classObj?.name || 'the class')}?</span>
                    <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" id="ft-confirm-end-btn" data-ft-confirm-end="${escapeHtml(test.testId)}" ${state.savingBusy ? 'disabled' : ''}>Confirm end for everyone</button>
                    <button type="button" class="pilot-btn pilot-btn-sm" data-ft-cancel-end>Cancel</button>
                  </div>
                `
                : `<button type="button" class="pilot-btn pilot-btn-danger" id="ft-end-for-everyone-btn" data-ft-request-end="${escapeHtml(test.testId)}">End for everyone</button>`
            }
          </div>
          <div data-ft-teacher-expired-bar ${test.status === 'ended' || test.status === 'released' || expired ? '' : 'hidden'}>
            <button type="button" class="pilot-btn pilot-btn-primary" data-ft-open-marking="${escapeHtml(test.testId)}">${
              isAdaptive ? 'Review diagnostics &amp; mark written' : 'Mark &amp; release results'
            }</button>
          </div>
        </div>

        <div style="margin-top: 16px;">
          <h4>Live class roster</h4>
          <p class="pilot-muted" style="margin-bottom: 8px;">Visibility shows observed tab departures while connected, or Unknown if connection drops. Never used for automatic penalties.</p>
          <div id="teacher-ft-roster">${renderRosterHtml(test)}</div>
        </div>
      </div>
    `;
  }

  function renderClassAdaptiveOverview(details) {
    const bank = details.adaptiveBank;
    const rubric = new Map();
    const miscAgg = new Map();
    const reg = bank?.misconceptions || {};

    for (const sheet of state.markingDrafts.values()) {
      const sum = sheet?.adaptiveSummary;
      if (!sum) continue;
      rubric.set(sum.rubricLabel, (rubric.get(sum.rubricLabel) || 0) + 1);
      for (const m of sum.topMisconceptions || []) {
        const cur = miscAgg.get(m.misconceptionId) || {
          id: m.misconceptionId,
          title: reg[m.misconceptionId]?.title || m.title,
          students: 0,
          occurrences: 0,
        };
        cur.students += 1;
        cur.occurrences += Number(m.count || 1);
        miscAgg.set(m.misconceptionId, cur);
      }
    }

    const distItems = [...rubric.entries()];
    const topClassMisc = [...miscAgg.values()].sort((a, b) => b.occurrences - a.occurrences).slice(0, 5);

    return `
      <div class="ft-adaptive-class-summary" data-ft-class-adaptive-summary style="margin-top: 14px;">
        <div class="ft-summary-split">
          <div class="ft-summary-panel">
            <strong>Class rubric distribution</strong>
            <div class="ft-rubric-counts-row">
              ${
                distItems.length > 0
                  ? distItems
                      .map(([lbl, cnt]) => `<span class="ft-stat-line ft-tabular">${escapeHtml(lbl)}: <strong>${cnt}</strong></span>`)
                      .join('')
                  : '<span class="pilot-muted">No adaptive attempts recorded.</span>'
              }
            </div>
          </div>
          <div class="ft-summary-panel">
            <strong>Top misconceptions across class</strong>
            ${
              topClassMisc.length > 0
                ? `<ul class="ft-class-misc-list">
                    ${topClassMisc
                      .map(
                        (m) => `
                        <li>
                          <strong>${escapeHtml(m.title)}</strong>
                          <span class="pilot-muted ft-tabular">${m.students} student${m.students === 1 ? '' : 's'} · ${m.occurrences} slip${m.occurrences === 1 ? '' : 's'}</span>
                        </li>
                      `
                      )
                      .join('')}
                  </ul>`
                : '<p class="pilot-muted" style="margin-top: 6px;">No recurring misconception patterns tagged yet.</p>'
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderQuestionAnalyticsHtml(details, studentList) {
    const { test } = details;
    const isAdaptive = test.mode === 'adaptive';
    const analytics = buildFormativeQuestionAnalytics({
      test,
      questions: details.questions || [],
      adaptiveBank: details.adaptiveBank || null,
      answerKey: details.answerKey || [],
      studentList,
      markingDrafts: state.markingDrafts,
      existingMarksByUid: state.existingMarksByUid,
    });

    if (analytics.rows.length === 0) {
      return '<p class="pilot-muted" style="margin-top: 14px;">No questions or bank items found for this test.</p>';
    }

    return `
      <div class="ft-question-analytics-wrap" data-ft-question-analytics style="margin-top: 14px;">
        <div class="pilot-header-row" style="margin-bottom: 10px;">
          <div class="pilot-muted ft-tabular">
            Showing <strong>${analytics.rows.length}</strong> ${isAdaptive ? 'adaptive bank items' : 'questions'} ·
            <strong>${analytics.attemptedQuestions}</strong> with student responses ·
            <strong>${analytics.totalStudents}</strong> student${analytics.totalStudents === 1 ? '' : 's'}
          </div>
          <span class="pilot-muted">${isAdaptive ? 'Sorted lowest accuracy first' : 'Sorted in test order'}</span>
        </div>

        <div class="sp-table-wrap">
          <table class="sp-analytics-table ft-question-table">
            <thead>
              <tr>
                <th style="width: 68px;">${isAdaptive ? 'Item' : 'Q#'}</th>
                <th>Prompt &amp; Response Breakdown</th>
                <th style="width: 120px;">Responses</th>
                <th style="width: 120px;">Avg Score</th>
                <th style="width: 120px;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${analytics.rows
                .map((row) => {
                  const isExpanded = state.expandedQuestionId === row.questionId;
                  const typeLabel = isAdaptive
                    ? `Tier ${row.tier} · ${row.kind === 'written_synthesis' ? 'Written' : 'Auto'}`
                    : row.type === 'mcq'
                      ? `MCQ · ${row.maxMarks} mk`
                      : `Written · ${row.maxMarks} mk${row.maxMarks === 1 ? '' : 's'}`;
                  const accuracyCls =
                    row.avgPct === null
                      ? ''
                      : row.avgPct < 60
                        ? 'is-maroon'
                        : row.avgPct >= 80
                          ? 'is-green'
                          : '';

                  return `
                    <tr data-ft-question-row="${escapeHtml(row.questionId)}">
                      <td class="ft-tabular">
                        <strong>${isAdaptive ? `#${row.order}` : `Q${row.order}`}</strong>
                        <div class="pilot-muted" style="font-size: 0.72rem;">${escapeHtml(typeLabel)}</div>
                      </td>
                      <td>
                        <div class="ft-q-prompt-cell">${escapeHtml(row.prompt)}</div>
                        ${
                          row.skillLabel
                            ? `<div class="pilot-muted" style="font-size: 0.76rem; margin-top: 3px;">Skill: ${escapeHtml(row.skillLabel)}</div>`
                            : ''
                        }
                        ${
                          Array.isArray(row.optionBreakdown) && row.optionBreakdown.length > 0
                            ? `<div class="ft-opt-breakdown-list">
                                ${row.optionBreakdown
                                  .map(
                                    (opt) => `
                                  <div class="ft-opt-bar-row ${opt.isCorrect ? 'is-correct' : ''}">
                                    <span class="ft-opt-letter ft-tabular">${escapeHtml(opt.letter)}</span>
                                    <span class="ft-opt-text">${escapeHtml(opt.text)}${opt.isCorrect ? ' <em>(Key)</em>' : ''}</span>
                                    <span class="ft-opt-bar-track" aria-hidden="true">
                                      <span class="ft-opt-bar-fill ${opt.isCorrect ? 'is-correct' : opt.count > 0 ? 'is-distractor' : ''}" style="width: ${opt.pct}%;"></span>
                                    </span>
                                    <span class="ft-opt-pct ft-tabular">${opt.count} (${opt.pct}%)</span>
                                  </div>`
                                  )
                                  .join('')}
                              </div>`
                            : ''
                        }
                        ${
                          Array.isArray(row.topMisconceptions) && row.topMisconceptions.length > 0
                            ? `<div class="pilot-muted" style="font-size: 0.76rem; margin-top: 4px;">Misconceptions: ${row.topMisconceptions.map((m) => `${m.title} (${m.count}×)`).map(escapeHtml).join(' · ')}</div>`
                            : ''
                        }
                        ${
                          row.needsMarkingCount > 0
                            ? `<div class="ft-needs-mark-note">${row.needsMarkingCount} written response${row.needsMarkingCount === 1 ? '' : 's'} at 0 / ${row.maxMarks} — check in By Student</div>`
                            : ''
                        }
                        ${
                          isExpanded
                            ? `<div class="ft-q-student-drawer">
                                ${
                                  row.studentInstances.length === 0
                                    ? '<p class="pilot-muted">No student responses recorded.</p>'
                                    : row.studentInstances
                                        .map(
                                          (inst) => `
                                        <div class="ft-q-student-inst">
                                          <div>
                                            <strong>${escapeHtml(inst.displayName)}</strong>
                                            <span class="ft-tabular pilot-muted"> · ${inst.earnedMarks} / ${inst.maxMarks}</span>
                                            <div class="pilot-muted" style="white-space: pre-line;">${escapeHtml(inst.studentAnswerText)}</div>
                                          </div>
                                          <button type="button" class="pilot-btn pilot-btn-sm" data-ft-jump-student-mark="${escapeHtml(inst.uid)}">Mark student</button>
                                        </div>`
                                        )
                                        .join('')
                                }
                              </div>`
                            : ''
                        }
                      </td>
                      <td class="ft-tabular">
                        <strong>${row.attemptedCount}</strong>${isAdaptive ? ` turns` : ` / ${analytics.totalStudents}`}
                        ${isAdaptive && row.distinctStudents ? `<div class="pilot-muted" style="font-size: 0.75rem;">${row.distinctStudents} student${row.distinctStudents === 1 ? '' : 's'}</div>` : ''}
                      </td>
                      <td class="ft-tabular">
                        <strong class="ft-q-pct ${accuracyCls}">${row.avgPct === null ? '—' : `${row.avgPct}%`}</strong>
                        ${row.avgMark !== null ? `<div class="pilot-muted" style="font-size: 0.75rem;">${row.avgMark} / ${row.maxMarks}</div>` : ''}
                      </td>
                      <td>
                        <button type="button" class="pilot-btn pilot-btn-sm" data-ft-toggle-q-detail="${escapeHtml(row.questionId)}" ${row.studentInstances.length === 0 ? 'disabled' : ''}>
                          ${isExpanded ? 'Hide answers' : `Answers (${row.studentInstances.length})`}
                        </button>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderMarkingHtml() {
    const details = state.activeTestDetails;
    if (!details) return '<p class="pilot-muted">Loading responses and answer key…</p>';
    const { test } = details;
    const isAdaptive = test.mode === 'adaptive';
    const enrolled = (state.rosterMemberships || []).filter((m) => m.status === 'active');
    const attemptByUid = new Map((details.attempts || []).map((a) => [a.studentUid || a.id, a]));

    const studentList = [];
    const seen = new Set();
    for (const m of enrolled) {
      seen.add(m.studentUid);
      studentList.push({
        uid: m.studentUid,
        displayName: m.displayName,
        email: m.studentEmail,
        attempt: attemptByUid.get(m.studentUid) || null,
      });
    }
    for (const att of details.attempts || []) {
      const uid = att.studentUid || att.id;
      if (!seen.has(uid)) {
        seen.add(uid);
        studentList.push({
          uid,
          displayName: att.displayName || uid,
          email: '',
          attempt: att,
        });
      }
    }

    if (!state.selectedMarkUid || !seen.has(state.selectedMarkUid)) {
      state.selectedMarkUid = studentList[0]?.uid || null;
    }

    const activeStudent = studentList.find((s) => s.uid === state.selectedMarkUid) || null;
    const markSheet = activeStudent ? state.markingDrafts.get(activeStudent.uid) : null;
    const isConfirmingRelease = state.confirmReleaseTestId === test.testId;
    const endMs = getEffectiveTestEndMs(test);

    return `
      <div class="pilot-subpanel">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge ${test.resultsReleased ? 'pilot-badge-public' : 'pilot-badge-warn'}">${
              test.resultsReleased ? 'Results released to students' : isAdaptive ? 'Adaptive diagnostics ready' : 'Ready for marking'
            }</span>
            <h3 style="margin-top: 6px;">${isAdaptive ? 'Adaptive review &amp; written marking' : 'Mark &amp; release'}: ${escapeHtml(test.title)}</h3>
            <p class="pilot-muted">${
              isAdaptive
                ? 'Auto-marked adaptive turns calculate each student’s Rubric Mastery Tier and misconception patterns automatically. Switch between By Student and By Question below.'
                : 'Multiple choice items are auto-marked against your frozen answer key. Switch between By Student marking and By Question item analysis below.'
            }</p>
            ${endMs ? `<p class="pilot-muted">Session closed: ${escapeHtml(formatMelbourneDateTime(new Date(endMs)))}</p>` : ''}
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-list">Back to tests</button>
            ${
              isConfirmingRelease
                ? `
                  <div class="ft-confirm-inline">
                    <span>Release prompts, saved answers, marks, and feedback to students?</span>
                    <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="ft-confirm-release-btn" data-ft-confirm-release="${escapeHtml(test.testId)}" ${state.savingBusy ? 'disabled' : ''}>Confirm release results</button>
                    <button type="button" class="pilot-btn pilot-btn-sm" data-ft-cancel-release>Cancel</button>
                  </div>
                `
                : `<button type="button" class="pilot-btn pilot-btn-primary" id="ft-release-results-btn" data-ft-request-release="${escapeHtml(test.testId)}" ${studentList.length === 0 ? 'disabled' : ''}>${
                    test.resultsReleased ? 'Update released results' : 'Release results'
                  }</button>`
            }
          </div>
        </div>

        ${isAdaptive ? renderClassAdaptiveOverview(details) : ''}

        <div class="ft-marking-view-bar" style="margin-top: 14px;">
          <div class="qb-segmented" role="tablist" aria-label="Marking and diagnostic view">
            <button type="button" class="qb-seg-btn ${state.markingTab === 'student' ? 'is-active' : ''}" role="tab" aria-selected="${state.markingTab === 'student'}" data-ft-marking-tab="student">By Student (${studentList.length})</button>
            <button type="button" class="qb-seg-btn ${state.markingTab === 'question' ? 'is-active' : ''}" role="tab" aria-selected="${state.markingTab === 'question'}" data-ft-marking-tab="question">By Question</button>
          </div>
        </div>

        ${
          state.markingTab === 'question'
            ? renderQuestionAnalyticsHtml(details, studentList)
            : studentList.length === 0
              ? '<p class="pilot-muted" style="margin-top: 14px;">No enrolled students in this class.</p>'
              : `
              <div class="ft-marking-layout" style="margin-top: 16px;">
                <div class="ft-student-picker" role="tablist" aria-label="Students to mark">
                  ${studentList
                    .map((st) => {
                      const sheet = state.markingDrafts.get(st.uid);
                      const statusLabel =
                        isAdaptive && sheet?.adaptiveSummary
                          ? `${sheet.adaptiveSummary.rubricLabel} · ${sheet.adaptiveSummary.accuracyPct}%`
                          : st.attempt?.status === 'submitted'
                            ? 'Submitted'
                            : st.attempt
                              ? 'Locked (not submitted)'
                              : 'No activity';
                      return `
                        <button type="button" class="pilot-class-btn ${st.uid === state.selectedMarkUid ? 'is-selected' : ''}" data-ft-mark-student="${escapeHtml(st.uid)}">
                          <div class="pilot-header-row">
                            <strong>${escapeHtml(st.displayName)}</strong>
                            <span class="pilot-badge ft-tabular">${sheet ? `${sheet.totalEarnedMarks} / ${sheet.totalMaxMarks}` : '0 / 0'}</span>
                          </div>
                          <span class="pilot-muted">${escapeHtml(statusLabel)}</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>

                <div class="ft-marking-detail">
                  ${
                    activeStudent && markSheet
                      ? `
                        <form class="pilot-form" id="ft-marking-form" data-ft-mark-uid="${escapeHtml(activeStudent.uid)}">
                          <div class="pilot-header-row">
                            <div>
                              <h4>${escapeHtml(activeStudent.displayName)}</h4>
                              <span class="pilot-muted">${escapeHtml(activeStudent.email)}</span>
                            </div>
                            <strong class="ft-tabular" data-ft-mark-total>Total: ${markSheet.totalEarnedMarks} / ${markSheet.totalMaxMarks}</strong>
                          </div>

                          ${
                            isAdaptive && markSheet.adaptiveSummary
                              ? `
                                <div class="ft-adaptive-student-summary">
                                  <div class="pilot-header-row">
                                    <strong>${escapeHtml(markSheet.adaptiveSummary.rubricLabel)}</strong>
                                    <span class="pilot-muted ft-tabular">${markSheet.adaptiveSummary.totalCorrect}/${markSheet.adaptiveSummary.totalAutoAnswered} checks (${markSheet.adaptiveSummary.accuracyPct}%) · Avg Tier ${markSheet.adaptiveSummary.avgTier}</span>
                                  </div>
                                  <p class="pilot-muted">${escapeHtml(markSheet.adaptiveSummary.evidenceNote)}</p>
                                  ${
                                    markSheet.adaptiveSummary.topMisconceptions.length > 0
                                      ? `<div class="ft-misc-inline-list">
                                          <strong>Detected patterns:</strong>
                                          ${markSheet.adaptiveSummary.topMisconceptions.map((m) => `${m.title} (${m.count}×)`).map(escapeHtml).join(' · ')}
                                        </div>`
                                      : ''
                                  }
                                </div>
                              `
                              : ''
                          }

                          ${markSheet.items
                            .map((item, idx) => {
                              const isWritten = item.type === 'written';
                              const hasParts = isWritten && Array.isArray(item.parts) && item.parts.length > 0;
                              return `
                                <div class="ft-mark-item-card">
                                  <div class="pilot-header-row">
                                    <strong>${isAdaptive ? `Turn ${item.order} (Tier ${item.tier || 1})` : `Q${item.order}`}. ${escapeHtml(item.prompt)}</strong>
                                    <span class="pilot-badge">${
                                      item.type === 'mcq'
                                        ? 'Auto-marked MCQ'
                                        : item.type === 'adaptive_auto'
                                          ? 'Adaptive auto-marked'
                                          : 'Written response'
                                    }</span>
                                  </div>
                                  ${
                                    hasParts
                                      ? `<div class="ft-mark-parts-grid">
                                          ${item.parts
                                            .map(
                                              (p, pIdx) => `
                                              <div class="ft-written-part-card">
                                                <div class="ft-written-part-head">
                                                  <strong>(${escapeHtml(p.label)}) ${escapeHtml(p.prompt || '')}</strong>
                                                  <span class="pilot-badge ft-tabular">${escapeHtml(String(p.maxMarks))} ${Number(p.maxMarks) === 1 ? 'mark' : 'marks'}</span>
                                                </div>
                                                <div class="ft-mark-answer-box">
                                                  <span class="pilot-muted">Student answer:</span>
                                                  <p>${escapeHtml(p.studentAnswerText || 'No answer submitted')}</p>
                                                  ${
                                                    p.markingGuide
                                                      ? `<p class="pilot-muted">Marking note (private): ${escapeHtml(p.markingGuide)}</p>`
                                                      : ''
                                                  }
                                                </div>
                                                <div class="pilot-field" style="margin-top: 6px;">
                                                  <label for="ft-mark-part-${idx}-${pIdx}">Part (${escapeHtml(p.label)}) mark (out of ${escapeHtml(String(p.maxMarks))})</label>
                                                  <input id="ft-mark-part-${idx}-${pIdx}" type="number" min="0" max="${escapeHtml(String(p.maxMarks))}" step="0.5" value="${escapeHtml(String(p.earnedMarks))}" data-ft-mark-part="${escapeHtml(item.questionId)}::${escapeHtml(p.label)}" data-q-id="${escapeHtml(item.questionId)}" data-part-label="${escapeHtml(p.label)}" />
                                                </div>
                                              </div>
                                            `
                                            )
                                            .join('')}
                                        </div>`
                                      : `<div class="ft-mark-answer-box">
                                          <span class="pilot-muted">Student answer:</span>
                                          <p style="white-space: pre-line;">${escapeHtml(item.studentAnswerText)}</p>
                                          ${
                                            item.type === 'mcq'
                                              ? `<p class="pilot-muted">Teacher key (private): <strong>${escapeHtml(item.correctAnswerText)}</strong></p>`
                                              : item.type === 'written' && item.markingGuide
                                                ? `<p class="pilot-muted">Marking note (private): ${escapeHtml(item.markingGuide)}</p>`
                                                : item.misconceptionId
                                                  ? `<p class="pilot-muted">Misconception tagged: <strong>${escapeHtml(item.misconceptionId)}</strong></p>`
                                                  : ''
                                          }
                                        </div>`
                                  }
                                  <div class="pilot-two-col">
                                    <div class="pilot-field">
                                      <label for="ft-mark-score-${idx}">Mark (out of ${item.maxMarks})${hasParts ? ' · sum of parts' : ''}</label>
                                      ${
                                        !isWritten
                                          ? `<input id="ft-mark-score-${idx}" type="text" readonly class="ft-tabular" value="${item.earnedMarks} / ${item.maxMarks}" />`
                                          : `<input id="ft-mark-score-${idx}" type="number" min="0" max="${item.maxMarks}" step="0.5" value="${escapeHtml(String(item.earnedMarks))}" data-ft-mark-input="${escapeHtml(item.questionId)}" ${hasParts ? 'readonly' : ''} />`
                                      }
                                    </div>
                                    <div class="pilot-field">
                                      <label for="ft-mark-fb-${idx}">Question feedback (optional)</label>
                                      <input id="ft-mark-fb-${idx}" type="text" maxlength="500" value="${escapeHtml(item.feedback || '')}" data-ft-feedback-input="${escapeHtml(item.questionId)}" placeholder="Feedback shown to student after release" />
                                    </div>
                                  </div>
                                </div>
                              `;
                            })
                            .join('')}

                          <div class="pilot-field">
                            <label for="ft-overall-feedback">Overall feedback (optional)</label>
                            <textarea id="ft-overall-feedback" maxlength="1000" placeholder="Summary comment for this student">${escapeHtml(markSheet.overallFeedback || '')}</textarea>
                          </div>

                          <div class="pilot-btn-row">
                            <button type="submit" class="pilot-btn pilot-btn-primary" ${state.savingBusy ? 'disabled' : ''}>Save marks for ${escapeHtml(activeStudent.displayName)}</button>
                          </div>
                        </form>
                      `
                      : ''
                  }
                </div>
              </div>
            `
        }
      </div>
    `;
  }

  function renderListHtml() {
    const serverNowMs = estimateServerNowMs(state.clockState);
    if (state.tests.length === 0) {
      return `
        <div class="pilot-subpanel">
          <p class="pilot-muted">No formative tests in ${escapeHtml(state.classObj?.name || 'this class')} yet. Create a fixed-order or timed adaptive test to open a live waiting room.</p>
        </div>
      `;
    }

    return `
      <ul class="pilot-list">
        ${state.tests
          .map((t) => {
            const meta = statusBadgeMeta(t, serverNowMs);
            const expired = isTestEndedByClock(t, serverNowMs);
            const isAdaptive = t.mode === 'adaptive';
            const specLabel = isAdaptive
              ? `Timed adaptive · ${t.durationMinutes} min · ${t.questionCount} bank items`
              : `${t.durationMinutes} min · ${t.questionCount} Qs · ${t.totalMarks} marks`;
            return `
              <li class="pilot-row" data-teacher-formative-test="${escapeHtml(t.testId)}">
                <div class="pilot-row-main">
                  <div class="pilot-role-row">
                    <span class="pilot-badge ${meta.cls}">${escapeHtml(meta.label)}</span>
                    <span class="pilot-badge ft-tabular">${escapeHtml(specLabel)}</span>
                  </div>
                  <span class="pilot-row-title">${escapeHtml(t.title)}</span>
                </div>
                <div class="pilot-btn-row">
                  ${
                    t.status === 'draft'
                      ? `
                        <button type="button" class="pilot-btn pilot-btn-sm" data-ft-edit="${escapeHtml(t.testId)}">Edit draft</button>
                        <button type="button" class="pilot-btn pilot-btn-sm" data-ft-preview="${escapeHtml(t.testId)}">Preview</button>
                        <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-open-waiting="${escapeHtml(t.testId)}">Open waiting room</button>
                      `
                      : t.status === 'waiting'
                        ? `
                          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-monitor="${escapeHtml(t.testId)}">Monitor waiting room</button>
                          <button type="button" class="pilot-btn pilot-btn-sm" data-ft-edit="${escapeHtml(t.testId)}">Edit</button>
                        `
                        : t.status === 'live' && !expired
                          ? `<button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-monitor="${escapeHtml(t.testId)}">Monitor live session</button>`
                          : `<button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-open-marking="${escapeHtml(t.testId)}">${
                              t.resultsReleased
                                ? 'Review / update marks'
                                : isAdaptive
                                  ? 'Review diagnostics &amp; release'
                                  : 'Mark &amp; release results'
                            }</button>`
                  }
                </div>
              </li>
            `;
          })
          .join('')}
      </ul>
      ${state.moreHistory ? '<button type="button" class="pilot-btn" data-ft-older>Load older tests</button>' : ''}
    `;
  }

  function render() {
    if (!state.mountEl || !state.classObj) return;

    let body = '';
    if (state.mode === 'editor') body = renderDraftEditorHtml();
    else if (state.mode === 'preview') body = renderPreviewHtml();
    else if (state.mode === 'live') body = renderLiveMonitorHtml();
    else if (state.mode === 'marking') body = renderMarkingHtml();
    else body = renderListHtml();

    state.mountEl.innerHTML = `
      <div class="ft-section-wrap" data-teacher-formative-section>
        <div class="pilot-header-row" style="margin-bottom: 12px;">
          <div>
            <h3>Formative tests</h3>
            <p class="pilot-muted">Live class formative checks for ${escapeHtml(state.classObj.name)}. Not shown on public course pages.</p>
          </div>
          ${
            state.mode === 'list'
              ? `<div class="pilot-btn-row">
                  <button type="button" class="pilot-btn pilot-btn-sm" id="ft-load-sample-btn" data-ft-action="load-sample-l1-4">Load sample (Lessons 1–4)</button>
                  <button type="button" class="pilot-btn pilot-btn-sm" id="ft-load-adaptive-sample-btn" data-ft-action="load-adaptive-l1-4">Load adaptive sample (Lessons 1–4)</button>
                  <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="ft-new-test-btn">+ New formative test</button>
                </div>`
              : ''
          }
        </div>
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
      state.classObj = classObj;
      if (classChanged || (Array.isArray(rosterMemberships) && rosterMemberships.length > 0 && state.rosterMemberships.length === 0)) {
        state.rosterMemberships = rosterMemberships || [];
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

        state.unsubRoster = subscribeClassRosterMemberships(
          classObj.id,
          classObj.teacherUid || uid,
          isAdmin,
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
