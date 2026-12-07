import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { formatMelbourneDateTime } from './pilot-time.js';
import {
  isPermissionOrCutoffError,
  calibrateServerClock,
  estimateServerNowMs,
  getTestDeadlineMs,
  isTestEndedByClock,
  formatCountdownMmSs,
  subscribeStudentClassFormativeTests,
  loadStudentQuestionSheet,
  loadStudentAttempt,
  loadStudentReleasedResult,
  recordWaitingRoomCheckIn,
  persistStudentLiveAttempt,
} from './formative-test-service.js';

const HEARTBEAT_MS = 20_000;
const DEBOUNCE_SAVE_MS = 550;

function cloneAnswers(ans) {
  return JSON.parse(JSON.stringify(ans || {}));
}

function answersEqual(a, b) {
  const keysA = Object.keys(a || {});
  const keysB = Object.keys(b || {});
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    const va = a[k];
    const vb = b[k];
    if (!va || !vb || va.type !== vb.type) return false;
    if (va.type === 'mcq' && va.selectedOption !== vb.selectedOption) return false;
    if (va.type === 'written' && String(va.text || '') !== String(vb.text || '')) return false;
  }
  return true;
}

function formatAnswerDisplay(q, entry) {
  if (!entry) return 'No answer saved';
  if (q.type === 'mcq') {
    if (!Number.isInteger(entry.selectedOption) || !Array.isArray(q.options)) {
      return 'No option selected';
    }
    return q.options[entry.selectedOption] ?? 'No option selected';
  }
  const txt = String(entry.text || '').trim();
  return txt || 'No written answer entered';
}

function prioritizeTests(list) {
  const rank = { live: 4, waiting: 3, ended: 2, released: 1 };
  return [...list].sort((a, b) => {
    const diff = (rank[b.status] || 0) - (rank[a.status] || 0);
    if (diff !== 0) return diff;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}

function phaseBadge(test, attempt, serverNowMs) {
  if (!test) return { label: 'None', cls: '' };
  if (test.status === 'released' || test.resultsReleased) {
    return { label: 'Results released', cls: 'pilot-badge-public' };
  }
  if (test.status === 'ended' || isTestEndedByClock(test, serverNowMs)) {
    return { label: attempt?.status === 'submitted' ? 'Submitted · Ended' : 'Ended', cls: 'pilot-badge-withdrawn' };
  }
  if (test.status === 'live') {
    if (attempt?.status === 'submitted') return { label: 'Submitted', cls: 'pilot-badge-public' };
    return { label: 'Live now', cls: 'pilot-badge-private' };
  }
  if (test.status === 'waiting') {
    return { label: 'Waiting room open', cls: 'pilot-badge-warn' };
  }
  return { label: test.status, cls: '' };
}

export function createStudentFormativeController() {
  const state = {
    uid: null,
    classes: [], // [{ id, name, displayName }]
    mountEl: null,
    classUnsubs: new Map(), // classId -> unsub
    testsByClass: new Map(), // classId -> test[]
    selectedKey: null, // `${classId}::${testId}`
    loadedKey: null,
    renderedPhaseKey: null, // tracks `${key}:${phase}` to avoid destructive re-renders
    questions: [],
    attempt: null,
    releasedResult: null,
    draftAnswers: {},
    serverAcceptedAnswers: {},
    saveState: 'idle', // 'idle' | 'saving' | 'saved' | 'error' | 'cutoff'
    saveNote: '',
    lastSavedAtLabel: '',
    confirmSubmit: false,
    clipboardHint: '',
    clockState: null,
    error: null,
    // Visibility & timer tracking strictly scoped to active live test
    visibilityActiveForKey: null,
    tabHiddenCount: 0,
    tabHiddenMs: 0,
    hiddenStartedPerfMs: null,
    // Timers & serialization
    countdownTimer: null,
    heartbeatTimer: null,
    debounceTimer: null,
    saveChain: Promise.resolve(),
    isLoadingSelection: false,
    selectionToken: 0,
    visibilityHandler: null,
    onlineHandler: null,
    offlineHandler: null,
    pagehideHandler: null,
  };

  function getAllTests() {
    const combined = [];
    for (const cls of state.classes) {
      const items = state.testsByClass.get(cls.id) || [];
      for (const item of items) {
        combined.push({
          ...item,
          classId: cls.id,
          className: item.className || cls.name,
          studentDisplayName: cls.displayName,
          _key: `${cls.id}::${item.testId || item.id}`,
        });
      }
    }
    return prioritizeTests(combined);
  }

  function getSelectedTest() {
    const all = getAllTests();
    if (all.length === 0) return null;
    if (state.selectedKey) {
      const match = all.find((t) => t._key === state.selectedKey);
      if (match) return match;
    }
    return all[0];
  }

  function clearDebounce() {
    if (state.debounceTimer) {
      clearTimeout(state.debounceTimer);
      state.debounceTimer = null;
    }
  }

  function stopLiveTimersAndListeners() {
    clearDebounce();
    if (state.countdownTimer) {
      clearInterval(state.countdownTimer);
      state.countdownTimer = null;
    }
    if (state.heartbeatTimer) {
      clearInterval(state.heartbeatTimer);
      state.heartbeatTimer = null;
    }
    if (state.visibilityHandler) {
      document.removeEventListener('visibilitychange', state.visibilityHandler);
      state.visibilityHandler = null;
    }
    if (state.onlineHandler) {
      window.removeEventListener('online', state.onlineHandler);
      state.onlineHandler = null;
    }
    if (state.offlineHandler) {
      window.removeEventListener('offline', state.offlineHandler);
      state.offlineHandler = null;
    }
    if (state.pagehideHandler) {
      window.removeEventListener('pagehide', state.pagehideHandler);
      state.pagehideHandler = null;
    }
    state.visibilityActiveForKey = null;
    state.hiddenStartedPerfMs = null;
  }

  function unsubscribeAllClasses() {
    for (const unsub of state.classUnsubs.values()) {
      if (typeof unsub === 'function') unsub();
    }
    state.classUnsubs.clear();
    state.testsByClass.clear();
  }

  function computePhase(test) {
    if (!test) return 'empty';
    if (test.status === 'released' || test.resultsReleased) return 'released';
    if (test.status === 'waiting') return 'waiting';
    if (state.attempt?.status === 'submitted') return 'submitted';
    const nowMs = estimateServerNowMs(state.clockState);
    if (isTestEndedByClock(test, nowMs)) return 'ended-locked';
    if (test.status === 'live') return 'live';
    return 'ended-locked';
  }

  function updateSaveStatusBadgeInPlace() {
    if (!state.mountEl) return;
    const badge = state.mountEl.querySelector('[data-ft-save-status]');
    if (!badge) return;
    if (state.saveState === 'saving') {
      badge.textContent = 'Saving…';
      badge.className = 'pilot-badge pilot-badge-warn';
    } else if (state.saveState === 'saved') {
      badge.textContent = state.lastSavedAtLabel ? `Saved · ${state.lastSavedAtLabel}` : 'Saved';
      badge.className = 'pilot-badge pilot-badge-public';
    } else if (state.saveState === 'error') {
      badge.textContent = 'Couldn’t save';
      badge.className = 'pilot-badge pilot-badge-withdrawn';
    } else if (state.saveState === 'cutoff') {
      badge.textContent = 'Locked at cut-off';
      badge.className = 'pilot-badge pilot-badge-withdrawn';
    } else {
      badge.textContent = 'Autosave ready';
      badge.className = 'pilot-badge';
    }
    const noteEl = state.mountEl.querySelector('[data-ft-save-note]');
    if (noteEl) {
      noteEl.textContent = state.saveNote || '';
      noteEl.hidden = !state.saveNote;
    }
  }

  function updateCountdownInPlace() {
    const test = getSelectedTest();
    if (!test || !state.mountEl) return;
    const phase = computePhase(test);

    // If natural timer crossed deadline while active, immediately lock view & stop writes
    if (state.renderedPhaseKey?.startsWith(`${test._key}:live:`) && phase !== 'live') {
      stopLiveTimersAndListeners();
      render(true);
      return;
    }

    const countdownEl = state.mountEl.querySelector('[data-ft-student-countdown]');
    if (!countdownEl) return;
    const nowMs = estimateServerNowMs(state.clockState);
    const deadlineMs = getTestDeadlineMs(test);
    if (phase === 'waiting') {
      countdownEl.textContent = `${String(test.durationMinutes).padStart(2, '0')}:00`;
    } else if (phase === 'live' && deadlineMs !== null) {
      countdownEl.textContent = formatCountdownMmSs(Math.max(0, deadlineMs - nowMs));
    } else {
      countdownEl.textContent = '00:00';
    }
  }

  function enqueueWrite(taskFn) {
    const next = state.saveChain.then(taskFn, taskFn);
    state.saveChain = next.catch(() => {});
    return next;
  }

  async function saveAttemptToServer({
    test,
    includeAnswers = false,
    submit = false,
    visibilityStatusOverride = null,
  }) {
    if (!state.uid || !test) return null;
    if (state.attempt?.status === 'submitted') return state.attempt;
    const nowMs = estimateServerNowMs(state.clockState);
    if (isTestEndedByClock(test, nowMs)) {
      state.saveState = 'cutoff';
      stopLiveTimersAndListeners();
      render(true);
      return null;
    }

    const snapshotAnswers = includeAnswers
      ? cloneAnswers(state.draftAnswers)
      : cloneAnswers(state.serverAcceptedAnswers);

    const hasPending = !answersEqual(state.draftAnswers, state.serverAcceptedAnswers);
    const visStatus =
      visibilityStatusOverride ||
      (navigator.onLine === false
        ? 'unknown'
        : document.visibilityState === 'hidden'
          ? 'hidden'
          : 'active');

    if (includeAnswers || submit) {
      state.saveState = 'saving';
      state.saveNote = '';
      updateSaveStatusBadgeInPlace();
    }

    try {
      const updated = await enqueueWrite(() =>
        persistStudentLiveAttempt({
          classId: test.classId,
          testId: test.testId,
          studentUid: state.uid,
          displayName: test.studentDisplayName,
          existingAttempt: state.attempt,
          answers: snapshotAnswers,
          submit,
          tabHiddenCount: state.tabHiddenCount,
          tabHiddenMs: state.tabHiddenMs,
          visibilityStatus: visStatus,
          answersUpdated: includeAnswers || submit,
        })
      );

      if (updated) {
        state.attempt = updated;
        state.serverAcceptedAnswers = cloneAnswers(updated.answers || {});
        if (updated.lastSavedAt || includeAnswers || submit) {
          state.lastSavedAtLabel = formatMelbourneDateTime(updated.lastSavedAt || new Date()).split(', ').pop() || '';
        }
        if (submit || updated.status === 'submitted') {
          state.draftAnswers = cloneAnswers(updated.answers || {});
          state.saveState = 'saved';
          state.saveNote = '';
          stopLiveTimersAndListeners();
          render(true);
        } else if (includeAnswers) {
          const syncedAll = answersEqual(state.draftAnswers, state.serverAcceptedAnswers);
          state.saveState = syncedAll ? 'saved' : 'saving';
          state.saveNote = syncedAll ? '' : 'Newer edits pending save…';
          updateSaveStatusBadgeInPlace();
        }
      }
      return updated;
    } catch (err) {
      if (isPermissionOrCutoffError(err) || isTestEndedByClock(test, estimateServerNowMs(state.clockState))) {
        state.saveState = 'cutoff';
        state.saveNote =
          hasPending || includeAnswers
            ? 'The test closed before your latest edit reached the server.'
            : '';
        stopLiveTimersAndListeners();
        render(true);
        return null;
      }

      if (includeAnswers || submit) {
        state.saveState = 'error';
        state.saveNote =
          'Could not reach server (check connection). Local edits stay on screen and will retry automatically.';
        updateSaveStatusBadgeInPlace();
      }
      return null;
    }
  }

  function scheduleAutosave(delayMs = DEBOUNCE_SAVE_MS) {
    clearDebounce();
    state.debounceTimer = setTimeout(() => {
      const test = getSelectedTest();
      if (!test || computePhase(test) !== 'live') return;
      saveAttemptToServer({ test, includeAnswers: true, submit: false });
    }, delayMs);
  }

  function attachLiveSessionMonitoring(test) {
    if (state.visibilityActiveForKey === test._key) return;
    stopLiveTimersAndListeners();
    state.visibilityActiveForKey = test._key;
    state.tabHiddenCount = Number(state.attempt?.tabHiddenCount || 0);
    state.tabHiddenMs = Number(state.attempt?.tabHiddenMs || 0);
    state.hiddenStartedPerfMs = document.visibilityState === 'hidden' ? performance.now() : null;

    state.visibilityHandler = () => {
      const current = getSelectedTest();
      if (!current || current._key !== test._key || computePhase(current) !== 'live') {
        stopLiveTimersAndListeners();
        return;
      }
      if (document.visibilityState === 'hidden') {
        if (state.hiddenStartedPerfMs === null) {
          state.tabHiddenCount += 1;
          state.hiddenStartedPerfMs = performance.now();
        }
        saveAttemptToServer({
          test: current,
          includeAnswers: !answersEqual(state.draftAnswers, state.serverAcceptedAnswers),
          visibilityStatusOverride: navigator.onLine === false ? 'unknown' : 'hidden',
        });
      } else {
        if (state.hiddenStartedPerfMs !== null) {
          state.tabHiddenMs += Math.max(0, Math.round(performance.now() - state.hiddenStartedPerfMs));
          state.hiddenStartedPerfMs = null;
        }
        saveAttemptToServer({
          test: current,
          includeAnswers: !answersEqual(state.draftAnswers, state.serverAcceptedAnswers),
          visibilityStatusOverride: navigator.onLine === false ? 'unknown' : 'active',
        });
      }
    };

    state.onlineHandler = () => {
      const current = getSelectedTest();
      if (!current || current._key !== test._key || computePhase(current) !== 'live') return;
      const pending = !answersEqual(state.draftAnswers, state.serverAcceptedAnswers);
      saveAttemptToServer({
        test: current,
        includeAnswers: pending,
        visibilityStatusOverride: document.visibilityState === 'hidden' ? 'hidden' : 'active',
      });
    };

    state.offlineHandler = () => {
      if (state.hiddenStartedPerfMs !== null) {
        // Stop accumulating away duration on disconnect so connectivity drops are never overstated
        state.tabHiddenMs += Math.max(0, Math.round(performance.now() - state.hiddenStartedPerfMs));
        state.hiddenStartedPerfMs = null;
      }
      if (!answersEqual(state.draftAnswers, state.serverAcceptedAnswers)) {
        state.saveState = 'error';
        state.saveNote = 'Offline — recent edits are kept locally until reconnected.';
        updateSaveStatusBadgeInPlace();
      }
    };

    state.pagehideHandler = () => {
      const current = getSelectedTest();
      if (!current || current._key !== test._key || computePhase(current) !== 'live') return;
      if (state.hiddenStartedPerfMs !== null) {
        state.tabHiddenMs += Math.max(0, Math.round(performance.now() - state.hiddenStartedPerfMs));
        state.hiddenStartedPerfMs = null;
      }
      saveAttemptToServer({
        test: current,
        includeAnswers: !answersEqual(state.draftAnswers, state.serverAcceptedAnswers),
        visibilityStatusOverride: 'unknown',
      });
    };

    document.addEventListener('visibilitychange', state.visibilityHandler);
    window.addEventListener('online', state.onlineHandler);
    window.addEventListener('offline', state.offlineHandler);
    window.addEventListener('pagehide', state.pagehideHandler);

    state.countdownTimer = setInterval(updateCountdownInPlace, 250);
    state.heartbeatTimer = setInterval(() => {
      const current = getSelectedTest();
      if (!current || current._key !== test._key || computePhase(current) !== 'live') {
        stopLiveTimersAndListeners();
        return;
      }
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        const pending = !answersEqual(state.draftAnswers, state.serverAcceptedAnswers);
        saveAttemptToServer({
          test: current,
          includeAnswers: pending,
          visibilityStatusOverride: 'active',
        });
      }
    }, HEARTBEAT_MS);
  }

  async function syncSelectedTestResources(forceReload = false) {
    const test = getSelectedTest();
    if (!test || !state.uid) {
      stopLiveTimersAndListeners();
      state.loadedKey = null;
      state.questions = [];
      state.attempt = null;
      state.releasedResult = null;
      render(true);
      return;
    }

    const token = ++state.selectionToken;
    const isNewTest = state.loadedKey !== test._key;
    const currentPhase = computePhase(test);

    if (!forceReload && !isNewTest && state.renderedPhaseKey === `${test._key}:${currentPhase}`) {
      return;
    }

    state.isLoadingSelection = true;
    state.error = null;
    if (isNewTest) {
      stopLiveTimersAndListeners();
      state.loadedKey = test._key;
      state.questions = [];
      state.attempt = null;
      state.releasedResult = null;
      state.draftAnswers = {};
      state.serverAcceptedAnswers = {};
      state.saveState = 'idle';
      state.saveNote = '';
      state.confirmSubmit = false;
      state.clipboardHint = '';
    }
    render(true);

    try {
      if (!state.clockState) {
        state.clockState = await calibrateServerClock(state.uid).catch(() => null);
      }

      const phaseAfterClock = computePhase(test);
      if (phaseAfterClock === 'waiting') {
        const att = await recordWaitingRoomCheckIn({
          classId: test.classId,
          testId: test.testId,
          studentUid: state.uid,
          displayName: test.studentDisplayName,
        });
        if (token !== state.selectionToken) return;
        state.attempt = att;
        state.isLoadingSelection = false;
        render(true);
        return;
      }

      if (phaseAfterClock === 'released') {
        const [result, att] = await Promise.all([
          loadStudentReleasedResult(test.classId, test.testId, state.uid),
          loadStudentAttempt(test.classId, test.testId, state.uid).catch(() => null),
        ]);
        if (token !== state.selectionToken) return;
        stopLiveTimersAndListeners();
        state.releasedResult = result;
        state.attempt = att;
        state.isLoadingSelection = false;
        render(true);
        return;
      }

      // Live, Submitted, or Ended-locked
      const [questions, attempt] = await Promise.all([
        state.questions.length > 0 && !isNewTest
          ? Promise.resolve(state.questions)
          : loadStudentQuestionSheet(test.classId, test.testId).catch(() => []),
        loadStudentAttempt(test.classId, test.testId, state.uid).catch(() => state.attempt),
      ]);
      if (token !== state.selectionToken) return;

      state.questions = questions;
      if (attempt) {
        state.attempt = attempt;
        state.serverAcceptedAnswers = cloneAnswers(attempt.answers || {});
        // Preserve unaccepted local draft edits if we just locked at cutoff; otherwise hydrate from server
        const finalPhase = computePhase(test);
        if (isNewTest || finalPhase === 'submitted' || Object.keys(state.draftAnswers).length === 0) {
          state.draftAnswers = cloneAnswers(attempt.answers || {});
        }
      }

      const finalPhase = computePhase(test);
      state.isLoadingSelection = false;
      render(true);

      if (finalPhase === 'live') {
        attachLiveSessionMonitoring(test);
        // Mark student as actively taking the test immediately if still waiting or fresh
        if (!state.attempt || state.attempt.status === 'waiting') {
          await saveAttemptToServer({
            test,
            includeAnswers: false,
            visibilityStatusOverride: document.visibilityState === 'hidden' ? 'hidden' : 'active',
          });
        }
      } else {
        stopLiveTimersAndListeners();
      }
    } catch (err) {
      if (token !== state.selectionToken) return;
      state.isLoadingSelection = false;
      state.error = err?.message || 'Could not load formative test details.';
      render(true);
    }
  }

  function renderTestSwitcher(allTests, selected) {
    if (allTests.length <= 1) return '';
    return `
      <div class="ft-student-switcher" role="tablist" aria-label="Class formative tests">
        ${allTests
          .map((t) => {
            const meta = phaseBadge(t, t._key === selected?._key ? state.attempt : null, estimateServerNowMs(state.clockState));
            return `
              <button type="button" class="pilot-btn pilot-btn-sm ${t._key === selected?._key ? 'pilot-btn-primary' : ''}" data-ft-select-student-test="${escapeHtml(t._key)}">
                <span>${escapeHtml(t.title)}</span>
                <span class="pilot-badge ${meta.cls}">${escapeHtml(meta.label)}</span>
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderWaitingRoom(test) {
    return `
      <div class="pilot-subpanel ft-waiting-panel">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge pilot-badge-warn">Waiting room open</span>
            <h3 style="margin-top: 8px;">${escapeHtml(test.title)}</h3>
            <p class="pilot-muted">${escapeHtml(test.className)} · Duration: <strong class="ft-tabular">${test.durationMinutes} minutes</strong> · ${test.questionCount} questions (${test.totalMarks} marks)</p>
          </div>
          <span class="ft-countdown-pill ft-tabular" data-ft-student-countdown>${String(test.durationMinutes).padStart(2, '0')}:00</span>
        </div>
        <p style="margin-top: 12px;">You are checked in. Questions stay locked until your teacher selects <strong>Start for class</strong>, and this page will open automatically when the timer starts.</p>
      </div>
    `;
  }

  function renderLiveTest(test) {
    const deadlineMs = getTestDeadlineMs(test);
    const nowMs = estimateServerNowMs(state.clockState);
    const remainingMs = deadlineMs !== null ? Math.max(0, deadlineMs - nowMs) : test.durationMinutes * 60_000;

    return `
      <div class="ft-live-test-wrap" data-ft-student-live="${escapeHtml(test.testId)}">
        <div class="ft-sticky-header" role="region" aria-label="Live formative test timer and status">
          <div>
            <div class="pilot-role-row">
              <span class="pilot-badge">${escapeHtml(test.className)}</span>
              <span class="pilot-badge pilot-badge-private">Live</span>
            </div>
            <h3 style="margin-top: 4px;">${escapeHtml(test.title)}</h3>
          </div>
          <div class="ft-header-right">
            <div class="ft-timer-block">
              <span class="pilot-muted" style="font-size: 0.75rem;">Time remaining</span>
              <span class="ft-countdown-pill ft-tabular" data-ft-student-countdown>${escapeHtml(formatCountdownMmSs(remainingMs))}</span>
            </div>
            <span class="pilot-badge" data-ft-save-status>Autosave ready</span>
            ${
              state.confirmSubmit
                ? `
                  <div class="ft-confirm-inline">
                    <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="ft-student-confirm-submit-btn">Confirm submit</button>
                    <button type="button" class="pilot-btn pilot-btn-sm" id="ft-student-cancel-submit-btn">Cancel</button>
                  </div>
                `
                : `<button type="button" class="pilot-btn pilot-btn-primary" id="ft-student-submit-btn">Submit test</button>`
            }
          </div>
        </div>

        <p class="pilot-status-msg" data-tone="error" data-ft-save-note ${state.saveNote ? '' : 'hidden'} style="margin-top: 10px;">${escapeHtml(state.saveNote || '')}</p>
        <p class="ft-clipboard-hint" role="status" aria-live="polite" data-ft-clipboard-hint ${state.clipboardHint ? '' : 'hidden'}>${escapeHtml(state.clipboardHint || '')}</p>

        <div data-test-answer-area style="margin-top: 14px;">
          <ol class="ft-question-list">
            ${state.questions
              .map((q, idx) => {
                const ans = state.draftAnswers[q.id];
                return `
                  <li class="ft-question-card" data-ft-student-question="${escapeHtml(q.id)}">
                    <div class="pilot-header-row">
                      <strong>Question ${idx + 1}</strong>
                      <span class="pilot-badge ft-tabular">${q.maxMarks} ${q.maxMarks === 1 ? 'mark' : 'marks'}</span>
                    </div>
                    <p class="ft-question-prompt">${escapeHtml(q.prompt)}</p>
                    ${
                      q.type === 'mcq'
                        ? `<div class="ft-mcq-options" role="radiogroup" aria-label="Question ${idx + 1} options">
                            ${(q.options || [])
                              .map((opt, optIdx) => {
                                const checked = ans?.type === 'mcq' && ans.selectedOption === optIdx;
                                return `
                                  <label class="ft-mcq-option ${checked ? 'is-chosen' : ''}">
                                    <input type="radio" name="ft-ans-${escapeHtml(q.id)}" value="${optIdx}" ${checked ? 'checked' : ''} data-ft-mcq-input="${escapeHtml(q.id)}" data-test-answer-control="true" />
                                    <span>${escapeHtml(opt)}</span>
                                  </label>
                                `;
                              })
                              .join('')}
                          </div>`
                        : `<div class="pilot-field" style="margin-top: 8px;">
                            <label for="ft-written-${escapeHtml(q.id)}">Your answer</label>
                            <textarea id="ft-written-${escapeHtml(q.id)}" class="ft-written-box" maxlength="2000" data-ft-written-input="${escapeHtml(q.id)}" data-test-answer-control="true" placeholder="Type your response here">${escapeHtml(ans?.text || '')}</textarea>
                          </div>`
                    }
                  </li>
                `;
              })
              .join('')}
          </ol>
        </div>
      </div>
    `;
  }

  function renderLockedEndedOrSubmitted(test, phase) {
    const isSubmitted = phase === 'submitted';
    const hasUnsavedCutOffEdits = !isSubmitted && !answersEqual(state.draftAnswers, state.serverAcceptedAnswers);

    return `
      <div class="pilot-subpanel ft-locked-panel">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge ${isSubmitted ? 'pilot-badge-public' : 'pilot-badge-withdrawn'}">${
              isSubmitted ? 'Submitted' : 'Session ended — Locked'
            }</span>
            <h3 style="margin-top: 8px;">${escapeHtml(test.title)}</h3>
            <p class="pilot-muted">${
              isSubmitted
                ? `Submitted${state.attempt?.submittedAt ? ` at ${formatMelbourneDateTime(state.attempt.submittedAt)}` : ''}. Answers are locked while your teacher reviews and releases results.`
                : 'The test cut-off has passed. Answers are now read-only; any responses accepted by the server before cut-off remain saved for marking.'
            }</p>
          </div>
          <span class="ft-countdown-pill ft-tabular" data-ft-student-countdown>00:00</span>
        </div>

        ${
          hasUnsavedCutOffEdits
            ? `<div class="ft-cutoff-warning" role="alert" style="margin-top: 12px;">
                <strong>Not saved to server before cut-off:</strong> One or more local edits were made offline or after the test closed and could not be accepted by the server. Saved server responses and unaccepted local edits are shown clearly below.
              </div>`
            : ''
        }

        <ol class="ft-question-list" style="margin-top: 14px;">
          ${state.questions
            .map((q, idx) => {
              const savedEntry = state.serverAcceptedAnswers[q.id] || null;
              const draftEntry = state.draftAnswers[q.id] || null;
              const savedText = formatAnswerDisplay(q, savedEntry);
              const draftText = formatAnswerDisplay(q, draftEntry);
              const differs = !isSubmitted && !answersEqual({ [q.id]: savedEntry }, { [q.id]: draftEntry });
              return `
                <li class="ft-question-card">
                  <div class="pilot-header-row">
                    <strong>Question ${idx + 1}</strong>
                    <span class="pilot-badge ft-tabular">${q.maxMarks} ${q.maxMarks === 1 ? 'mark' : 'marks'}</span>
                  </div>
                  <p class="ft-question-prompt">${escapeHtml(q.prompt)}</p>
                  <div class="ft-locked-answer">
                    <span class="pilot-badge pilot-badge-public">Saved on server</span>
                    <p>${escapeHtml(savedText)}</p>
                  </div>
                  ${
                    differs
                      ? `<div class="ft-locked-answer ft-locked-unsaved">
                          <span class="pilot-badge pilot-badge-withdrawn">Not saved to server before cut-off</span>
                          <p>${escapeHtml(draftText)}</p>
                        </div>`
                      : ''
                  }
                </li>
              `;
            })
            .join('')}
        </ol>
      </div>
    `;
  }

  function renderReleasedResults(test) {
    const res = state.releasedResult;
    if (!res) {
      return `
        <div class="pilot-subpanel">
          <h3>${escapeHtml(test.title)}</h3>
          <p class="pilot-muted">Results have been released, but no individual result sheet was found for your account.</p>
        </div>
      `;
    }

    return `
      <div class="pilot-subpanel ft-results-panel" data-ft-released-result="${escapeHtml(test.testId)}">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge pilot-badge-public">Results released</span>
            <h3 style="margin-top: 8px;">${escapeHtml(res.testTitle || test.title)}</h3>
            <p class="pilot-muted">${escapeHtml(test.className)}</p>
          </div>
          <div class="ft-total-score-pill ft-tabular">
            Score: ${escapeHtml(String(res.totalEarnedMarks))} / ${escapeHtml(String(res.totalMaxMarks))}
          </div>
        </div>

        ${
          res.overallFeedback
            ? `<div class="ft-feedback-box" style="margin-top: 12px;">
                <strong>Teacher feedback</strong>
                <p>${escapeHtml(res.overallFeedback)}</p>
              </div>`
            : ''
        }

        <ol class="ft-question-list" style="margin-top: 14px;">
          ${(res.items || [])
            .map(
              (item) => `
              <li class="ft-question-card">
                <div class="pilot-header-row">
                  <strong>Question ${escapeHtml(String(item.order))}</strong>
                  <span class="pilot-badge ft-tabular">${escapeHtml(String(item.earnedMarks))} / ${escapeHtml(String(item.maxMarks))} marks</span>
                </div>
                <p class="ft-question-prompt">${escapeHtml(item.prompt)}</p>
                <div class="ft-locked-answer">
                  <span class="pilot-muted">Your answer:</span>
                  <p>${escapeHtml(item.studentAnswerText || 'No answer saved')}</p>
                </div>
                ${
                  item.feedback
                    ? `<div class="ft-feedback-box">
                        <span class="pilot-muted">Teacher feedback:</span>
                        <p>${escapeHtml(item.feedback)}</p>
                      </div>`
                    : ''
                }
              </li>
            `
            )
            .join('')}
        </ol>
      </div>
    `;
  }

  function wireEvents(test, phase) {
    if (!state.mountEl) return;

    state.mountEl.querySelectorAll('[data-ft-select-student-test]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedKey = btn.dataset.ftSelectStudentTest;
        syncSelectedTestResources(true);
      });
    });

    if (!test || phase !== 'live') return;

    // Scoped copy/cut/paste/drag-drop prevention ONLY inside the live student test answer area
    const answerArea = state.mountEl.querySelector('[data-test-answer-area]');
    if (answerArea) {
      const showHint = () => {
        state.clipboardHint = 'Copy, cut, paste, and drag-and-drop are disabled while answering this live test.';
        const hintEl = state.mountEl?.querySelector('[data-ft-clipboard-hint]');
        if (hintEl) {
          hintEl.textContent = state.clipboardHint;
          hintEl.hidden = false;
        }
      };

      for (const evtName of ['copy', 'cut', 'paste', 'dragstart', 'dragover', 'drop']) {
        answerArea.addEventListener(evtName, (e) => {
          if (e.target.closest('[data-test-answer-control]') || e.target.closest('[data-test-answer-area]')) {
            e.preventDefault();
            showHint();
          }
        });
      }

      answerArea.addEventListener('beforeinput', (e) => {
        if (
          e.target.closest('[data-test-answer-control]') &&
          (e.inputType === 'insertFromPaste' ||
            e.inputType === 'insertFromDrop' ||
            e.inputType === 'deleteByCut')
        ) {
          e.preventDefault();
          showHint();
        }
      });
    }

    state.mountEl.querySelectorAll('[data-ft-mcq-input]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        const qId = radio.dataset.ftMcqInput;
        const optIdx = Number.parseInt(e.target.value, 10);
        state.draftAnswers[qId] = { type: 'mcq', selectedOption: optIdx };
        // Update chosen ring classes in place without destroying DOM focus
        radio.closest('.ft-mcq-options')?.querySelectorAll('.ft-mcq-option').forEach((lbl) => {
          const inp = lbl.querySelector('input');
          lbl.classList.toggle('is-chosen', Boolean(inp?.checked));
        });
        state.saveState = 'saving';
        updateSaveStatusBadgeInPlace();
        scheduleAutosave(80);
      });
    });

    state.mountEl.querySelectorAll('[data-ft-written-input]').forEach((ta) => {
      ta.addEventListener('input', () => {
        const qId = ta.dataset.ftWrittenInput;
        state.draftAnswers[qId] = { type: 'written', text: ta.value };
        state.saveState = 'saving';
        updateSaveStatusBadgeInPlace();
        scheduleAutosave(DEBOUNCE_SAVE_MS);
      });
      ta.addEventListener('blur', () => {
        const current = getSelectedTest();
        if (!current || computePhase(current) !== 'live') return;
        if (!answersEqual(state.draftAnswers, state.serverAcceptedAnswers)) {
          clearDebounce();
          saveAttemptToServer({ test: current, includeAnswers: true, submit: false });
        }
      });
    });

    state.mountEl.querySelector('#ft-student-submit-btn')?.addEventListener('click', () => {
      state.confirmSubmit = true;
      render(true);
    });

    state.mountEl.querySelector('#ft-student-cancel-submit-btn')?.addEventListener('click', () => {
      state.confirmSubmit = false;
      render(true);
    });

    state.mountEl.querySelector('#ft-student-confirm-submit-btn')?.addEventListener('click', async () => {
      const btn = state.mountEl?.querySelector('#ft-student-confirm-submit-btn');
      if (btn) btn.disabled = true;
      clearDebounce();
      await saveAttemptToServer({ test, includeAnswers: true, submit: true });
    });
  }

  function render(force = false) {
    if (!state.mountEl) return;
    const allTests = getAllTests();
    const selected = getSelectedTest();
    if (selected) state.selectedKey = selected._key;
    const phase = computePhase(selected);
    const nextPhaseKey = `${selected?._key || 'none'}:${phase}:${state.isLoadingSelection ? 'load' : 'ready'}:${state.confirmSubmit ? 'c' : 'n'}`;

    if (!force && state.renderedPhaseKey === nextPhaseKey) {
      return;
    }
    state.renderedPhaseKey = nextPhaseKey;

    let bodyHtml = '';
    if (state.classes.length === 0 || allTests.length === 0) {
      bodyHtml = `<p class="pilot-muted" style="margin-top: 8px;">No live or waiting formative tests right now. When your teacher opens a class test, it will appear here automatically.</p>`;
    } else if (state.isLoadingSelection) {
      bodyHtml = `<p class="pilot-muted" style="margin-top: 10px;">Loading formative test…</p>`;
    } else if (phase === 'waiting') {
      bodyHtml = renderWaitingRoom(selected);
    } else if (phase === 'live') {
      bodyHtml = renderLiveTest(selected);
    } else if (phase === 'submitted' || phase === 'ended-locked') {
      bodyHtml = renderLockedEndedOrSubmitted(selected, phase);
    } else if (phase === 'released') {
      bodyHtml = renderReleasedResults(selected);
    }

    state.mountEl.innerHTML = `
      <div id="student-formative-card">
        <div class="pilot-header-row">
          <h2 id="student-formative-heading">Formative tests</h2>
          ${
            selected
              ? (() => {
                  const meta = phaseBadge(selected, state.attempt, estimateServerNowMs(state.clockState));
                  return `<span class="pilot-badge ${meta.cls}">${escapeHtml(meta.label)}</span>`;
                })()
              : ''
          }
        </div>
        ${
          state.error
            ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-top: 10px;">${escapeHtml(state.error)}</p>`
            : ''
        }
        ${renderTestSwitcher(allTests, selected)}
        ${bodyHtml}
      </div>
    `;

    wireEvents(selected, phase);
    if (phase === 'live') {
      updateSaveStatusBadgeInPlace();
    }
  }

  return {
    mount({ mountEl, uid, classes }) {
      if (!mountEl || !uid) {
        stopLiveTimersAndListeners();
        unsubscribeAllClasses();
        state.mountEl = null;
        state.uid = null;
        return;
      }

      const nextClasses = Array.isArray(classes) ? classes : [];
      const userChanged = state.uid !== uid;
      const oldIds = new Set(state.classes.map((c) => c.id));
      const newIds = new Set(nextClasses.map((c) => c.id));
      const classesChanged =
        userChanged ||
        oldIds.size !== newIds.size ||
        [...newIds].some((id) => !oldIds.has(id));

      state.mountEl = mountEl;
      state.uid = uid;
      state.classes = nextClasses;

      if (classesChanged) {
        stopLiveTimersAndListeners();
        unsubscribeAllClasses();
        state.selectedKey = null;
        state.loadedKey = null;
        state.renderedPhaseKey = null;
        state.error = null;

        if (nextClasses.length === 0) {
          render(true);
          return;
        }

        for (const cls of nextClasses) {
          const unsub = subscribeStudentClassFormativeTests(
            cls.id,
            (items) => {
              state.error = null;
              state.testsByClass.set(cls.id, items);
              const all = getAllTests();
              // Auto-focus newly live test if currently viewing nothing or idle waiting/released
              const cur = getSelectedTest();
              const liveOne = all.find((t) => t.status === 'live');
              if (liveOne && (!cur || cur.status === 'released')) {
                state.selectedKey = liveOne._key;
              }
              syncSelectedTestResources(false);
            },
            () => {
              state.error = 'Could not check live formative tests right now.';
              render(true);
            }
          );
          state.classUnsubs.set(cls.id, unsub);
        }
      }

      render(true);
    },
    destroy() {
      stopLiveTimersAndListeners();
      unsubscribeAllClasses();
      state.mountEl = null;
      state.renderedPhaseKey = null;
    },
  };
}
