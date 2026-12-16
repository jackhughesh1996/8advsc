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
  persistStudentAdaptiveAttempt,
  formatFormativeErrorMessage,
} from './formative-test-service.js';
import {
  renderStimulusHtml,
  renderInteractiveStimulus,
  wireStimulusFallbacks,
} from './question-stimulus-renderer.js';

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
    if (va.type === 'written') {
      if (String(va.text || '') !== String(vb.text || '')) return false;
      const pa = va.partTexts && typeof va.partTexts === 'object' ? va.partTexts : null;
      const pb = vb.partTexts && typeof vb.partTexts === 'object' ? vb.partTexts : null;
      if (Boolean(pa) !== Boolean(pb)) return false;
      if (pa && pb) {
        const pka = Object.keys(pa);
        const pkb = Object.keys(pb);
        if (pka.length !== pkb.length) return false;
        for (const pk of pka) {
          if (String(pa[pk] || '') !== String(pb[pk] || '')) return false;
        }
      }
    }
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
  if (entry.partTexts && typeof entry.partTexts === 'object') {
    const ordered =
      Array.isArray(q.parts) && q.parts.length > 0
        ? q.parts.map((p) => [p.label, entry.partTexts[p.label] || ''])
        : Object.entries(entry.partTexts);
    const hasAny = ordered.some(([, v]) => String(v || '').trim());
    if (!hasAny) return 'No written answer entered';
    return ordered
      .map(([lbl, v]) => `(${lbl}) ${String(v || '').trim() || 'No answer entered'}`)
      .join('\n');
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
    classes: [],
    mountEl: null,
    classUnsubs: new Map(),
    testsByClass: new Map(),
    selectedKey: null,
    loadedKey: null,
    renderedPhaseKey: null,
    questions: [],
    moreHistory: new Set(),
    adaptiveState: null, // { currentTier, activeTurn, turnHistory, summary }
    adaptiveDraftResponse: null, // { selectedOption?, text? }
    adaptiveTurnHint: '',
    adaptiveSubmittingTurn: false,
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
    visibilityActiveForKey: null,
    tabHiddenCount: 0,
    tabHiddenMs: 0,
    hiddenStartedPerfMs: null,
    countdownTimer: null,
    heartbeatTimer: null,
    debounceTimer: null,
    saveChain: Promise.resolve(),
    isLoadingSelection: false,
    selectionToken: 0,
    displayMode: 'full', // 'pinned' | 'full'
    inSessionLiveKeys: new Set(),
    lastKnownPhaseByKey: new Map(),
    autoExpandedResultKeys: new Set(),
    expandedAnswerKeys: new Set(),
    onSummaryChange: null,
    onOpenTestsTab: null,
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
    state.moreHistory.clear();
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

  function hasUnsavedDraftChanges(test, phase) {
    if (!test) return false;
    if (test.mode === 'adaptive') {
      return phase === 'ended-locked' && hasPendingAdaptiveDraft();
    }
    return phase === 'ended-locked' && !answersEqual(state.draftAnswers, state.serverAcceptedAnswers);
  }

  function isDetailsExpanded(test, phase) {
    if (!test) return false;
    if (phase === 'waiting' || phase === 'live') return true;
    if (state.expandedAnswerKeys.has(test._key)) return true;
    if (state.inSessionLiveKeys.has(test._key)) return true;
    if (phase === 'released' && state.autoExpandedResultKeys.has(test._key)) return true;
    if (hasUnsavedDraftChanges(test, phase)) return true;
    return false;
  }

  function computeSummaryState(allTests, selected, phase) {
    const nowMs = estimateServerNowMs(state.clockState);
    const hasLiveOrWaiting = allTests.some((t) => {
      if (t.status === 'waiting') return true;
      if (t.status === 'live' && !isTestEndedByClock(t, nowMs)) return true;
      return false;
    });
    const inSessionSelected = Boolean(
      selected &&
        (state.inSessionLiveKeys.has(selected._key) ||
          (phase === 'released' && state.autoExpandedResultKeys.has(selected._key)) ||
          hasUnsavedDraftChanges(selected, phase))
    );
    const shouldPinTop = Boolean(state.error || hasLiveOrWaiting || inSessionSelected);
    return {
      totalTests: allTests.length,
      hasLiveOrWaiting,
      hasError: Boolean(state.error),
      shouldPinTop,
      selectedPhase: phase,
      selectedTitle: selected?.title || '',
    };
  }

  function trackTestTransitions(selected, phase) {
    if (!selected) return;
    const prevPhase = state.lastKnownPhaseByKey.get(selected._key);
    if (phase === 'waiting' || phase === 'live') {
      state.inSessionLiveKeys.add(selected._key);
    }
    if (
      phase === 'released' &&
      prevPhase &&
      prevPhase !== 'released'
    ) {
      state.autoExpandedResultKeys.add(selected._key);
    }
    state.lastKnownPhaseByKey.set(selected._key, phase);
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

  function extractAdaptiveFieldsMap(resp) {
    const src = resp?.fields && typeof resp.fields === 'object'
      ? resp.fields
      : resp?.blanks && typeof resp.blanks === 'object'
        ? resp.blanks
        : {};
    const out = {};
    for (const [k, v] of Object.entries(src)) {
      const trimmed = String(v ?? '').trim();
      if (trimmed) out[k] = trimmed;
    }
    return out;
  }

  function extractAdaptivePartTextsMap(resp) {
    const src = resp?.partTexts && typeof resp.partTexts === 'object' ? resp.partTexts : {};
    const out = {};
    for (const [k, v] of Object.entries(src)) {
      const trimmed = String(v ?? '').trim();
      if (trimmed) out[k] = trimmed;
    }
    return out;
  }

  function formatAdaptiveDraftText(draft, turn) {
    if (!draft || typeof draft !== 'object') return '';
    const partMap = extractAdaptivePartTextsMap(draft);
    const partEntries = Object.entries(partMap);
    if (partEntries.length > 0) {
      return partEntries.map(([lbl, val]) => `(${lbl}) ${val}`).join(' · ');
    }
    if (draft.text) return String(draft.text);
    if (Number.isInteger(draft.selectedOption)) {
      return String(turn?.renderedOptions?.[draft.selectedOption] ?? '');
    }
    const fieldsMap = extractAdaptiveFieldsMap(draft);
    const entries = Object.entries(fieldsMap);
    if (entries.length > 0) {
      return entries.map(([k, v]) => `${k}: ${v}`).join(' · ');
    }
    return '';
  }

  function hasPendingAdaptiveDraft() {
    const serverDraft = state.attempt?.adaptive?.activeTurn?.draftResponse;
    const localDraft = state.adaptiveDraftResponse;
    const serverText = String(serverDraft?.text || '').trim();
    const localText = String(localDraft?.text || '').trim();
    const serverOpt = serverDraft?.selectedOption ?? null;
    const localOpt = localDraft?.selectedOption ?? null;
    if (localText !== serverText || localOpt !== serverOpt) return true;
    const serverParts = extractAdaptivePartTextsMap(serverDraft);
    const localParts = extractAdaptivePartTextsMap(localDraft);
    const spk = Object.keys(serverParts);
    const lpk = Object.keys(localParts);
    if (spk.length !== lpk.length) return true;
    if (lpk.some((k) => localParts[k] !== serverParts[k])) return true;
    const serverFields = extractAdaptiveFieldsMap(serverDraft);
    const localFields = extractAdaptiveFieldsMap(localDraft);
    const sk = Object.keys(serverFields);
    const lk = Object.keys(localFields);
    if (sk.length !== lk.length) return true;
    return lk.some((k) => localFields[k] !== serverFields[k]);
  }

  async function saveAttemptToServer({
    test,
    includeAnswers = false,
    submit = false,
    visibilityStatusOverride = null,
    adaptiveAction = null,
  }) {
    const uid = state.uid;
    if (!uid || !test) return null;
    if (state.attempt?.status === 'submitted') return state.attempt;
    const nowMs = estimateServerNowMs(state.clockState);
    if (isTestEndedByClock(test, nowMs)) {
      state.saveState = 'cutoff';
      stopLiveTimersAndListeners();
      render(true);
      return null;
    }

    const visStatus =
      visibilityStatusOverride ||
      (navigator.onLine === false
        ? 'unknown'
        : document.visibilityState === 'hidden'
          ? 'hidden'
          : 'active');

    if (test.mode === 'adaptive') {
      const command = {
        classId: test.classId, testId: test.testId, action: adaptiveAction || (includeAnswers ? 'draft' : 'presence'),
        turnIndex: state.adaptiveState?.activeTurn?.turnIndex ?? 0, response: state.adaptiveDraftResponse || {},
        tabHiddenCount: state.tabHiddenCount, tabHiddenMs: state.tabHiddenMs, visibilityStatus: visStatus,
      };
      const pendingAdaptive = hasPendingAdaptiveDraft();
      if (includeAnswers || adaptiveAction) {
        state.saveState = 'saving';
        state.saveNote = '';
        updateSaveStatusBadgeInPlace();
      }

      try {
        const updated = await enqueueWrite(() =>
          persistStudentAdaptiveAttempt(command)
        );
        if (state.uid !== uid || state.loadedKey !== test._key) return null;
        if (updated) {
          state.attempt = updated;
          if (updated.adaptive) {
            state.adaptiveState = updated.adaptive;
          }
          if (updated.lastSavedAt || includeAnswers || adaptiveAction) {
            state.lastSavedAtLabel = formatMelbourneDateTime(updated.lastSavedAt || new Date()).split(', ').pop() || '';
          }
          if (includeAnswers || adaptiveAction) {
            state.saveState = 'saved';
            state.saveNote = '';
            updateSaveStatusBadgeInPlace();
          }
        }
        return updated;
      } catch (err) {
        if (isPermissionOrCutoffError(err) || isTestEndedByClock(test, estimateServerNowMs(state.clockState))) {
          state.saveState = 'cutoff';
          state.saveNote =
            pendingAdaptive || includeAnswers || adaptiveAction
              ? 'The test closed before your latest response reached the server.'
              : '';
          stopLiveTimersAndListeners();
          render(true);
          return null;
        }
        if (includeAnswers || adaptiveAction) {
          state.saveState = 'error';
          state.saveNote = 'Could not reach server (check connection). Your local response stays on screen.';
          updateSaveStatusBadgeInPlace();
        }
        return null;
      }
    }

    const priorAttempt = state.attempt;
    const snapshotAnswers = includeAnswers
      ? cloneAnswers(state.draftAnswers)
      : cloneAnswers(state.serverAcceptedAnswers);

    const hasPending = !answersEqual(state.draftAnswers, state.serverAcceptedAnswers);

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
          studentUid: uid,
          displayName: test.studentDisplayName,
          existingAttempt: state.loadedKey === test._key ? state.attempt : priorAttempt,
          answers: snapshotAnswers,
          submit,
          tabHiddenCount: state.tabHiddenCount,
          tabHiddenMs: state.tabHiddenMs,
          visibilityStatus: visStatus,
          answersUpdated: includeAnswers || submit,
        })
      );

      if (state.uid !== uid || state.loadedKey !== test._key) return null;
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

    const hasPendingNow = () =>
      test.mode === 'adaptive' ? hasPendingAdaptiveDraft() : !answersEqual(state.draftAnswers, state.serverAcceptedAnswers);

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
          visibilityStatusOverride: navigator.onLine === false ? 'unknown' : 'hidden',
        });
      } else {
        if (state.hiddenStartedPerfMs !== null) {
          state.tabHiddenMs += Math.max(0, Math.round(performance.now() - state.hiddenStartedPerfMs));
          state.hiddenStartedPerfMs = null;
        }
        saveAttemptToServer({
          test: current,
          visibilityStatusOverride: navigator.onLine === false ? 'unknown' : 'active',
        });
      }
    };

    state.onlineHandler = () => {
      const current = getSelectedTest();
      if (!current || current._key !== test._key || computePhase(current) !== 'live') return;
      saveAttemptToServer({
        test: current,
        includeAnswers: hasPendingNow(),
        visibilityStatusOverride: document.visibilityState === 'hidden' ? 'hidden' : 'active',
      });
    };

    state.offlineHandler = () => {
      if (state.hiddenStartedPerfMs !== null) {
        state.tabHiddenMs += Math.max(0, Math.round(performance.now() - state.hiddenStartedPerfMs));
        state.hiddenStartedPerfMs = null;
      }
      if (hasPendingNow()) {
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
        includeAnswers: hasPendingNow(),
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
        saveAttemptToServer({
          test: current,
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
      state.adaptiveState = null;
      state.adaptiveDraftResponse = null;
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
      state.adaptiveState = null;
      state.adaptiveDraftResponse = null;
      state.adaptiveTurnHint = '';
      state.adaptiveSubmittingTurn = false;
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

      if (test.mode === 'adaptive') {
        const attempt = await loadStudentAttempt(test.classId, test.testId, state.uid);
        if (token !== state.selectionToken) return;
        state.attempt = attempt;
        const finalPhase = computePhase(test);
        state.adaptiveState = attempt?.adaptive || null;
        if (isNewTest || !state.adaptiveDraftResponse) {
          state.adaptiveDraftResponse = attempt?.adaptive?.activeTurn?.draftResponse || null;
        }
        state.isLoadingSelection = false;
        render(true);

        if (finalPhase === 'live') {
          attachLiveSessionMonitoring(test);
          if (!state.attempt || state.attempt.status === 'waiting' || !state.attempt.adaptive?.activeTurn) {
            await saveAttemptToServer({
              test,
              includeAnswers: false,
              adaptiveAction: 'start',
              visibilityStatusOverride: document.visibilityState === 'hidden' ? 'hidden' : 'active',
            });
            render(true);
          }
        } else {
          stopLiveTimersAndListeners();
        }
        return;
      }

      // Fixed-order mode: Live, Submitted, or Ended-locked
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
      state.error = formatFormativeErrorMessage(err, 'Could not load formative test details.', 'student');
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
        ${state.moreHistory.size ? '<button type="button" class="pilot-btn" data-ft-older>Load older tests</button>' : ''}
      </div>
    `;
  }

  function renderWaitingRoom(test) {
    const isAdaptive = test.mode === 'adaptive';
    const metaText = isAdaptive
      ? `${escapeHtml(test.className)} · Timed adaptive · Duration: <strong class="ft-tabular">${test.durationMinutes} minutes</strong> · Adjusts difficulty until timer finishes`
      : `${escapeHtml(test.className)} · Duration: <strong class="ft-tabular">${test.durationMinutes} minutes</strong> · ${test.questionCount} questions (${test.totalMarks} marks)`;
    return `
      <div class="pilot-subpanel ft-waiting-panel">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge pilot-badge-warn">Waiting room open</span>
            <h3 style="margin-top: 8px;">${escapeHtml(test.title)}</h3>
            <p class="pilot-muted">${metaText}</p>
          </div>
          <span class="ft-countdown-pill ft-tabular" data-ft-student-countdown>${String(test.durationMinutes).padStart(2, '0')}:00</span>
        </div>
        <p style="margin-top: 12px;">You are checked in. Questions stay locked until your teacher selects <strong>Start for class</strong>, and this page will open automatically when the timer starts.</p>
      </div>
    `;
  }

  function renderLiveAdaptiveTest(test) {
    const deadlineMs = getTestDeadlineMs(test);
    const nowMs = estimateServerNowMs(state.clockState);
    const remainingMs = deadlineMs !== null ? Math.max(0, deadlineMs - nowMs) : test.durationMinutes * 60_000;
    const ad = state.adaptiveState || { currentTier: 1, activeTurn: null, turnHistory: [] };
    const turn = ad.activeTurn;
    const historyCount = Array.isArray(ad.turnHistory) ? ad.turnHistory.length : 0;
    const skillLabel = turn?.skillLabel || '';
    const draftResp = state.adaptiveDraftResponse || {};

    return `
      <div class="ft-live-test-wrap" data-ft-student-live="${escapeHtml(test.testId)}" data-ft-adaptive-live="true">
        <div class="ft-sticky-header" role="region" aria-label="Live adaptive formative test timer and progress">
          <div>
            <div class="ft-inline-meta">
              <span>${escapeHtml(test.className)}</span>
              <span>·</span>
              <span>Timed adaptive</span>
              <span>·</span>
              <span class="ft-tabular">Turn ${turn?.turnIndex || historyCount + 1}</span>
              <span>·</span>
              <span class="ft-tabular">Tier ${turn?.tier || ad.currentTier || 1}</span>
            </div>
            <h3 style="margin-top: 4px;">${escapeHtml(test.title)}</h3>
          </div>
          <div class="ft-header-right">
            <div class="ft-timer-block">
              <span class="pilot-muted" style="font-size: 0.75rem;">Time remaining</span>
              <span class="ft-countdown-pill ft-tabular" data-ft-student-countdown>${escapeHtml(formatCountdownMmSs(remainingMs))}</span>
            </div>
            <span class="pilot-badge" data-ft-save-status>Autosave ready</span>
          </div>
        </div>

        <p class="pilot-status-msg" data-tone="error" data-ft-save-note ${state.saveNote ? '' : 'hidden'} style="margin-top: 10px;">${escapeHtml(state.saveNote || '')}</p>
        <p class="ft-clipboard-hint" role="status" aria-live="polite" data-ft-clipboard-hint ${state.clipboardHint ? '' : 'hidden'}>${escapeHtml(state.clipboardHint || '')}</p>

        <div data-test-answer-area style="margin-top: 14px;">
          ${
            turn
              ? (() => {
                  const draftFields = draftResp.fields || draftResp.blanks || {};
                  const tableOpts =
                    turn.renderedKind === 'multi_blank'
                      ? {
                          enabled: true,
                          mode: 'multi_blank',
                          fields: turn.fields || [],
                          values: draftFields,
                          idPrefix: 'ft-ad-blank-',
                          inputAttr: 'data-ft-ad-blank-key',
                          extraAttrs: 'data-test-answer-control="true"',
                        }
                      : turn.renderedKind === 'structured'
                        ? {
                            enabled: true,
                            mode: 'structured',
                            value: draftResp.text || '',
                            placeholder: turn.inputPlaceholder || 'Enter your answer',
                            ariaLabel: turn.renderedPrompt || 'Your answer',
                            inputId: 'ft-ad-structured-input',
                            extraAttrs: 'data-ft-ad-text-input data-test-answer-control="true"',
                          }
                        : null;
                  const stimRendered = renderInteractiveStimulus(turn.stimulus, tableOpts);
                  const remainingFields =
                    turn.renderedKind === 'multi_blank'
                      ? (turn.fields || []).filter((f) => !stimRendered.renderedKeys.has(f.key))
                      : [];
                  return `
                <article class="ft-question-card ft-adaptive-turn-card" data-ft-adaptive-turn="${escapeHtml(String(turn.turnIndex))}" data-ft-adaptive-item-id="${escapeHtml(turn.itemId)}" data-ft-adaptive-variant="${escapeHtml(turn.variantKey || 'static')}">
                  <div class="pilot-header-row">
                    <strong>Question ${escapeHtml(String(turn.turnIndex))}</strong>
                    <span class="pilot-muted ft-tabular">Tier ${escapeHtml(String(turn.tier))}${skillLabel ? ` · ${escapeHtml(skillLabel)}` : ''}</span>
                  </div>

                  ${stimRendered.html}
                  <p class="ft-question-prompt">${escapeHtml(turn.renderedPrompt)}</p>

                  ${
                    turn.renderedKind === 'mcq'
                      ? `<div class="ft-mcq-options" role="radiogroup" aria-label="Question ${escapeHtml(String(turn.turnIndex))} options">
                          ${(turn.renderedOptions || [])
                            .map((opt, optIdx) => {
                              const checked = draftResp.selectedOption === optIdx;
                              return `
                                <label class="ft-mcq-option ${checked ? 'is-chosen' : ''}">
                                  <input type="radio" name="ft-ad-mcq" value="${optIdx}" ${checked ? 'checked' : ''} data-ft-ad-mcq-input="${optIdx}" data-test-answer-control="true" />
                                  <span>${escapeHtml(opt)}</span>
                                </label>
                              `;
                            })
                            .join('')}
                        </div>`
                      : turn.renderedKind === 'multi_blank'
                        ? remainingFields.length > 0
                          ? `<div class="sp-multi-blank-grid" style="margin-top: 6px;">
                              ${remainingFields
                                .map(
                                  (f) => `
                                <div class="pilot-field sp-blank-field">
                                  <label for="ft-ad-blank-${escapeHtml(f.key)}">${escapeHtml(f.label || f.key)}</label>
                                  <input id="ft-ad-blank-${escapeHtml(f.key)}" name="ft-ad-blank-${Date.now().toString(36)}-${escapeHtml(f.key)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="ft-structured-input" maxlength="120" value="${escapeHtml(draftFields[f.key] || '')}" placeholder="${escapeHtml(f.placeholder || 'Enter answer')}" data-ft-ad-blank-key="${escapeHtml(f.key)}" data-test-answer-control="true" />
                                </div>`
                                )
                                .join('')}
                            </div>`
                          : ''
                        : turn.renderedKind === 'structured'
                          ? stimRendered.usedStructuredInput
                            ? turn.inputHint
                              ? `<p class="pilot-muted qb-table-structured-hint">${escapeHtml(turn.inputHint)}</p>`
                              : ''
                            : `<div class="pilot-field" style="margin-top: 6px;">
                                <label for="ft-ad-structured-input">Your answer</label>
                                <input id="ft-ad-structured-input" name="ft-ad-struct-${Date.now().toString(36)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="ft-structured-input" maxlength="120" value="${escapeHtml(draftResp.text || '')}" placeholder="${escapeHtml(turn.inputPlaceholder || 'Enter your answer')}" data-ft-ad-text-input data-test-answer-control="true" />
                                ${turn.inputHint ? `<span class="pilot-muted">${escapeHtml(turn.inputHint)}</span>` : ''}
                              </div>`
                          : Array.isArray(turn.parts) && turn.parts.length > 0
                            ? `<div class="ft-written-parts" data-ft-ad-written-parts>
                                ${turn.parts
                                  .map((p) => {
                                    const pLabel = String(p.label || 'a');
                                    const pVal = draftResp.partTexts?.[pLabel] || '';
                                    const pMarks = Number(p.maxMarks || 1);
                                    return `
                                      <div class="ft-written-part-card" data-ft-ad-written-part-card="${escapeHtml(pLabel)}">
                                        <div class="ft-written-part-head">
                                          <strong>(${escapeHtml(pLabel)})</strong>
                                          <span class="pilot-badge ft-tabular">${escapeHtml(String(pMarks))} ${pMarks === 1 ? 'mark' : 'marks'}</span>
                                        </div>
                                        ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                                        <div class="pilot-field">
                                          <label for="ft-ad-written-part-${escapeHtml(pLabel)}">Part (${escapeHtml(pLabel)}) answer (${escapeHtml(String(pMarks))} ${pMarks === 1 ? 'mark' : 'marks'} · teacher reviewed)</label>
                                          <textarea id="ft-ad-written-part-${escapeHtml(pLabel)}" autocomplete="off" class="ft-written-box" maxlength="2000" data-ft-ad-written-part="${escapeHtml(pLabel)}" data-test-answer-control="true" placeholder="Write your response for part (${escapeHtml(pLabel)})">${escapeHtml(pVal)}</textarea>
                                        </div>
                                      </div>
                                    `;
                                  })
                                  .join('')}
                              </div>`
                            : `<div class="pilot-field" style="margin-top: 6px;">
                                <label for="ft-ad-written-input">Extended explanation (${escapeHtml(String(turn.maxMarks || 2))} marks · teacher reviewed)</label>
                                <textarea id="ft-ad-written-input" autocomplete="off" class="ft-written-box" maxlength="2000" data-ft-ad-text-input data-test-answer-control="true" placeholder="Write a full-sentence scientific explanation">${escapeHtml(draftResp.text || '')}</textarea>
                              </div>`
                  }
                  ${
                    state.adaptiveTurnHint
                      ? `<p class="pilot-status-msg" role="alert" data-tone="error">${escapeHtml(state.adaptiveTurnHint)}</p>`
                      : ''
                  }

                  <div class="ft-adaptive-turn-footer">
                    <span class="pilot-muted ft-tabular">Completed so far: ${historyCount} · Runs until timer ends</span>
                    <button type="button" class="pilot-btn pilot-btn-primary" id="ft-ad-next-btn" ${state.adaptiveSubmittingTurn ? 'disabled' : ''}>Submit answer &amp; next</button>
                  </div>
                </article>
              `;
                })()
              : `<div class="pilot-subpanel"><p class="pilot-muted">${historyCount >= 100 ? 'All 100 responses are saved.' : 'Preparing next adaptive question…'}</p></div>`
          }
        </div>
      </div>
    `;
  }

  function renderLiveTest(test) {
    if (test.mode === 'adaptive') {
      return renderLiveAdaptiveTest(test);
    }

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
                    ${renderStimulusHtml(q.stimulus)}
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
                        : Array.isArray(q.parts) && q.parts.length > 0
                          ? `<div class="ft-written-parts" data-ft-written-card="${escapeHtml(q.id)}">
                              ${q.parts
                                .map((p) => {
                                  const pLabel = String(p.label || 'a');
                                  const pVal = ans?.partTexts?.[pLabel] || '';
                                  const pMarks = Number(p.maxMarks || 1);
                                  return `
                                    <div class="ft-written-part-card" data-ft-written-part-card="${escapeHtml(q.id)}::${escapeHtml(pLabel)}">
                                      <div class="ft-written-part-head">
                                        <strong>(${escapeHtml(pLabel)})</strong>
                                        <span class="pilot-badge ft-tabular">${escapeHtml(String(pMarks))} ${pMarks === 1 ? 'mark' : 'marks'}</span>
                                      </div>
                                      ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                                      <div class="pilot-field">
                                        <label for="ft-written-${escapeHtml(q.id)}-${escapeHtml(pLabel)}">Part (${escapeHtml(pLabel)}) answer</label>
                                        <textarea id="ft-written-${escapeHtml(q.id)}-${escapeHtml(pLabel)}" autocomplete="off" class="ft-written-box" maxlength="2000" data-ft-written-part="${escapeHtml(q.id)}::${escapeHtml(pLabel)}" data-q-id="${escapeHtml(q.id)}" data-part-label="${escapeHtml(pLabel)}" data-test-answer-control="true" placeholder="Type your response for part (${escapeHtml(pLabel)})">${escapeHtml(pVal)}</textarea>
                                      </div>
                                    </div>
                                  `;
                                })
                                .join('')}
                            </div>`
                          : `<div class="pilot-field" style="margin-top: 8px;">
                              <label for="ft-written-${escapeHtml(q.id)}">Your answer</label>
                              <textarea id="ft-written-${escapeHtml(q.id)}" autocomplete="off" class="ft-written-box" maxlength="2000" data-ft-written-input="${escapeHtml(q.id)}" data-test-answer-control="true" placeholder="Type your response here">${escapeHtml(ans?.text || '')}</textarea>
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

  function renderAdaptiveSummaryBlocks(summary) {
    if (!summary) return '';
    return `
      <div class="ft-adaptive-outcome" data-ft-adaptive-outcome>
        <div class="ft-rubric-banner">
          <div>
            <span class="pilot-muted">Rubric Mastery Tier</span>
            <h4 class="ft-rubric-heading">${escapeHtml(summary.rubricLabel)}</h4>
            <p class="pilot-muted" style="margin: 4px 0 0;">${escapeHtml(summary.rubricDescription || '')}</p>
            <p class="pilot-muted" style="margin: 4px 0 0;">${escapeHtml(summary.evidenceNote || '')}</p>
          </div>
          <div class="ft-rubric-metrics ft-tabular">
            <div><strong>${summary.accuracyPct}%</strong><span>Accuracy (${summary.totalCorrect}/${summary.totalAutoAnswered})</span></div>
            <div><strong>Tier ${summary.avgTier}</strong><span>Average difficulty</span></div>
          </div>
        </div>

        <div class="ft-adaptive-diagnostics-grid">
          <section class="ft-diagnostic-card">
            <strong>Micro-skill evidence breakdown</strong>
            <ul class="ft-skill-breakdown-list">
              ${(summary.perSkillStats || [])
                .map((sk) => {
                  const statText =
                    sk.answered > 0
                      ? `${sk.correct}/${sk.answered} (${sk.accuracyPct}%)`
                      : 'Not reached';
                  return `
                    <li>
                      <div>
                        <span>${escapeHtml(sk.label)}</span>
                        ${sk.lessonRef ? `<small class="pilot-muted">${escapeHtml(sk.lessonRef)}</small>` : ''}
                      </div>
                      <span class="ft-tabular">${escapeHtml(statText)}</span>
                    </li>
                  `;
                })
                .join('')}
            </ul>
          </section>

          <section class="ft-diagnostic-card" data-ft-misconception-feedback>
            <strong>Patterns &amp; common errors noticed</strong>
            ${
              (summary.topMisconceptions || []).length > 0
                ? `<ul class="ft-misconception-list">
                    ${summary.topMisconceptions
                      .map(
                        (m) => `
                        <li class="ft-misconception-item">
                          <div class="pilot-header-row">
                            <strong>${escapeHtml(m.title)}</strong>
                            <span class="pilot-muted ft-tabular">${m.isRecurring ? `Recurring (${m.count}×)` : '1×'}</span>
                          </div>
                          <p>${escapeHtml(m.explanation)}</p>
                          ${m.tip ? `<p class="pilot-muted"><strong>Next check:</strong> ${escapeHtml(m.tip)}</p>` : ''}
                        </li>
                      `
                      )
                      .join('')}
                  </ul>`
                : `<p class="pilot-muted" style="margin-top: 8px;">No recurring misconception patterns were flagged across your completed auto-marked checks.</p>`
            }
          </section>
        </div>
      </div>
    `;
  }

  function renderLockedAdaptiveEnded(test, phase) {
    const history = state.attempt?.adaptive?.turnHistory || [];
    const summary = state.attempt?.adaptive?.summary;
    const showDiag = test.adaptiveConfig?.showDiagnosticAtEnd !== false;
    const unsavedDraft = hasPendingAdaptiveDraft() ? state.adaptiveDraftResponse : null;
    const savedDraft = state.attempt?.adaptive?.activeTurn?.draftResponse;
    const inFlightTurn = state.attempt?.adaptive?.activeTurn || state.adaptiveState?.activeTurn;
    const expanded = isDetailsExpanded(test, phase);

    return `
      <div class="pilot-subpanel ft-locked-panel" data-ft-collapsed="${expanded ? 'false' : 'true'}">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge pilot-badge-withdrawn">Session ended — Locked</span>
            <h3 style="margin-top: 8px;">${escapeHtml(test.title)}</h3>
            <p class="pilot-muted">${
              expanded
                ? 'The timed adaptive session has closed. All completed turns saved before the cut-off are recorded below.'
                : `${escapeHtml(test.className)} · ${history.length} completed ${history.length === 1 ? 'turn' : 'turns'} saved before cut-off.`
            }</p>
          </div>
          <div class="pilot-btn-row">
            <span class="ft-countdown-pill ft-tabular" data-ft-student-countdown>00:00</span>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-toggle-answers="${escapeHtml(test._key)}" aria-expanded="${expanded ? 'true' : 'false'}">
              ${expanded ? 'Hide answers' : 'View answers'}
            </button>
          </div>
        </div>

        ${
          !expanded
            ? ''
            : `
        ${
          unsavedDraft && inFlightTurn
            ? `<div class="ft-cutoff-warning" role="alert" style="margin-top: 12px;">
                <strong>Not saved to server before cut-off:</strong> You had an unsubmitted edit in progress on Turn ${escapeHtml(String(inFlightTurn.turnIndex))}: "${escapeHtml(formatAdaptiveDraftText(unsavedDraft, inFlightTurn))}". Your teacher can also review the last draft saved before cutoff.
              </div>`
            : ''
        }

        ${savedDraft && inFlightTurn ? `<div class="ft-locked-answer"><strong>Saved at cutoff · Turn ${escapeHtml(String(inFlightTurn.turnIndex))}</strong>
          <p>${escapeHtml(formatAdaptiveDraftText(savedDraft, inFlightTurn))}</p></div>` : ''}
        ${showDiag && summary ? renderAdaptiveSummaryBlocks(summary) : ''}

        ${
          history.length > 0
            ? `<div style="margin-top: 14px;">
                <strong>Completed turns (${history.length})</strong>
                <ol class="ft-question-list" style="margin-top: 8px;">
                  ${history
                    .map((t) => {
                      const outcomeLabel =
                        t.kind === 'written_synthesis' || t.isAutoMarked === false
                          ? 'Saved · awaiting teacher review'
                          : t.isCorrect
                            ? 'Correct'
                            : 'Needs review';
                      return `
                        <li class="ft-question-card">
                          <div class="pilot-header-row">
                            <strong>Turn ${escapeHtml(String(t.turnIndex))} · Tier ${escapeHtml(String(t.tier))}</strong>
                            <span class="pilot-badge ${t.isCorrect ? 'pilot-badge-public' : ''}">${escapeHtml(outcomeLabel)}</span>
                          </div>
                          <p class="ft-question-prompt">${escapeHtml(t.renderedPrompt)}</p>
                          <div class="ft-locked-answer">
                            <span class="pilot-badge pilot-badge-public">Saved on server</span>
                            <p style="white-space: pre-line;">${escapeHtml(t.studentAnswerDisplay || 'No answer saved')}</p>
                          </div>
                        </li>
                      `;
                    })
                    .join('')}
                </ol>
              </div>`
            : `<p class="pilot-muted" style="margin-top: 12px;">No completed adaptive turns were recorded before the session closed.</p>`
        }
        `
        }
      </div>
    `;
  }

  function renderLockedEndedOrSubmitted(test, phase) {
    if (test.mode === 'adaptive') {
      return renderLockedAdaptiveEnded(test, phase);
    }

    const isSubmitted = phase === 'submitted';
    const hasUnsavedCutOffEdits = !isSubmitted && !answersEqual(state.draftAnswers, state.serverAcceptedAnswers);
    const expanded = isDetailsExpanded(test, phase);
    const savedCount = Object.keys(state.serverAcceptedAnswers || {}).length;

    return `
      <div class="pilot-subpanel ft-locked-panel" data-ft-collapsed="${expanded ? 'false' : 'true'}">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge ${isSubmitted ? 'pilot-badge-public' : 'pilot-badge-withdrawn'}">${
              isSubmitted ? 'Submitted' : 'Session ended — Locked'
            }</span>
            <h3 style="margin-top: 8px;">${escapeHtml(test.title)}</h3>
            <p class="pilot-muted">${
              expanded
                ? isSubmitted
                  ? `Submitted${state.attempt?.submittedAt ? ` at ${formatMelbourneDateTime(state.attempt.submittedAt)}` : ''}. Answers are locked while your teacher reviews and releases results.`
                  : 'The test cut-off has passed. Answers are now read-only; any responses accepted by the server before cut-off remain saved for marking.'
                : `${escapeHtml(test.className)} · ${savedCount} of ${state.questions.length || test.questionCount || 0} answers saved on server.`
            }</p>
          </div>
          <div class="pilot-btn-row">
            <span class="ft-countdown-pill ft-tabular" data-ft-student-countdown>00:00</span>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-toggle-answers="${escapeHtml(test._key)}" aria-expanded="${expanded ? 'true' : 'false'}">
              ${expanded ? 'Hide answers' : 'View answers'}
            </button>
          </div>
        </div>

        ${
          !expanded
            ? ''
            : `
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
                    <p style="white-space: pre-line;">${escapeHtml(savedText)}</p>
                  </div>
                  ${
                    differs
                      ? `<div class="ft-locked-answer ft-locked-unsaved">
                          <span class="pilot-badge pilot-badge-withdrawn">Not saved to server before cut-off</span>
                          <p style="white-space: pre-line;">${escapeHtml(draftText)}</p>
                        </div>`
                      : ''
                  }
                </li>
              `;
            })
            .join('')}
        </ol>
        `
        }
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

    const expanded = isDetailsExpanded(test, 'released');

    return `
      <div class="pilot-subpanel ft-results-panel" data-ft-released-result="${escapeHtml(test.testId)}" data-ft-collapsed="${expanded ? 'false' : 'true'}">
        <div class="pilot-header-row">
          <div>
            <span class="pilot-badge pilot-badge-public">Results released</span>
            <h3 style="margin-top: 8px;">${escapeHtml(res.testTitle || test.title)}</h3>
            <p class="pilot-muted">${escapeHtml(test.className)}${!expanded && res.overallFeedback ? ` · ${escapeHtml(res.overallFeedback)}` : ''}</p>
          </div>
          <div class="pilot-btn-row">
            <div class="ft-total-score-pill ft-tabular">
              Score: ${escapeHtml(String(res.totalEarnedMarks))} / ${escapeHtml(String(res.totalMaxMarks))}
            </div>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-toggle-answers="${escapeHtml(test._key)}" aria-expanded="${expanded ? 'true' : 'false'}">
              ${expanded ? 'Hide answers' : 'View answers'}
            </button>
          </div>
        </div>

        ${
          !expanded
            ? ''
            : `
        ${res.adaptiveSummary ? renderAdaptiveSummaryBlocks(res.adaptiveSummary) : ''}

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
                  <strong>${res.mode === 'adaptive' ? `Turn ${escapeHtml(String(item.order))}` : `Question ${escapeHtml(String(item.order))}`}</strong>
                  <span class="pilot-badge ft-tabular">${escapeHtml(String(item.earnedMarks))} / ${escapeHtml(String(item.maxMarks))} marks</span>
                </div>
                <p class="ft-question-prompt">${escapeHtml(item.prompt)}</p>
                ${
                  Array.isArray(item.parts) && item.parts.length > 0
                    ? `<div class="ft-written-parts-review">
                        ${item.parts
                          .map(
                            (p) => `
                            <div class="ft-written-part-card">
                              <div class="ft-written-part-head">
                                <strong>(${escapeHtml(p.label)}) ${escapeHtml(p.prompt || '')}</strong>
                                <span class="pilot-badge ft-tabular">${escapeHtml(String(p.earnedMarks))} / ${escapeHtml(String(p.maxMarks))} marks</span>
                              </div>
                              <div class="ft-locked-answer">
                                <span class="pilot-muted">Your answer:</span>
                                <p>${escapeHtml(p.studentAnswerText || 'No answer saved')}</p>
                              </div>
                            </div>
                          `
                          )
                          .join('')}
                      </div>`
                    : `<div class="ft-locked-answer">
                        <span class="pilot-muted">Your answer:</span>
                        <p style="white-space: pre-line;">${escapeHtml(item.studentAnswerText || 'No answer saved')}</p>
                      </div>`
                }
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
        `
        }
      </div>
    `;
  }

  function wireEvents(test, phase) {
    if (!state.mountEl) return;

    state.mountEl.querySelector('[data-ft-older]')?.addEventListener('click', () => {
      for (const id of state.moreHistory) state.classUnsubs.get(id)?.loadOlder();
    });
    state.mountEl.querySelectorAll('[data-ft-select-student-test]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedKey = btn.dataset.ftSelectStudentTest;
        syncSelectedTestResources(true);
      });
    });

    state.mountEl.querySelectorAll('[data-ft-toggle-answers]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.ftToggleAnswers;
        if (!key) return;
        if (state.expandedAnswerKeys.has(key)) {
          state.expandedAnswerKeys.delete(key);
        } else {
          state.expandedAnswerKeys.add(key);
        }
        render(true);
      });
    });

    state.mountEl.querySelectorAll('[data-ft-open-tests-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const expandKey = btn.dataset.ftExpandKey || '';
        if (expandKey) state.expandedAnswerKeys.add(expandKey);
        if (typeof state.onOpenTestsTab === 'function') {
          state.onOpenTestsTab();
        }
      });
    });

    if (!test || phase !== 'live') return;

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

    if (test.mode === 'adaptive') {
      state.mountEl.querySelectorAll('[data-ft-ad-mcq-input]').forEach((radio) => {
        radio.addEventListener('change', (e) => {
          const optIdx = Number.parseInt(e.target.value, 10);
          state.adaptiveDraftResponse = { selectedOption: optIdx };
          state.adaptiveTurnHint = '';
          radio.closest('.ft-mcq-options')?.querySelectorAll('.ft-mcq-option').forEach((lbl) => {
            const inp = lbl.querySelector('input');
            lbl.classList.toggle('is-chosen', Boolean(inp?.checked));
          });
        });
      });

      const textInp = state.mountEl.querySelector('[data-ft-ad-text-input]');
      if (textInp) {
        textInp.addEventListener('input', () => {
          state.adaptiveDraftResponse = { text: textInp.value };
          state.adaptiveTurnHint = '';
          state.saveState = 'saving';
          updateSaveStatusBadgeInPlace();
          scheduleAutosave(DEBOUNCE_SAVE_MS);
        });
      }

      const adPartInputs = Array.from(state.mountEl.querySelectorAll('[data-ft-ad-written-part]'));
      if (adPartInputs.length > 0) {
        const collectAdParts = () => {
          const partTexts = {};
          for (const ta of adPartInputs) {
            partTexts[ta.dataset.ftAdWrittenPart] = ta.value;
          }
          const combined = Object.entries(partTexts)
            .map(([lbl, v]) => `(${lbl}) ${String(v || '').trim()}`)
            .filter((line) => line.length > 4)
            .join('\n');
          state.adaptiveDraftResponse = { text: combined, partTexts };
        };
        adPartInputs.forEach((ta) => {
          ta.addEventListener('input', () => {
            collectAdParts();
            state.adaptiveTurnHint = '';
            state.saveState = 'saving';
            updateSaveStatusBadgeInPlace();
            scheduleAutosave(DEBOUNCE_SAVE_MS);
          });
          ta.addEventListener('blur', () => {
            const current = getSelectedTest();
            if (!current || computePhase(current) !== 'live') return;
            if (hasPendingAdaptiveDraft()) {
              clearDebounce();
              saveAttemptToServer({ test: current, includeAnswers: true, adaptiveAction: 'draft' });
            }
          });
        });
      }

      const adBlankInputs = Array.from(state.mountEl.querySelectorAll('[data-ft-ad-blank-key]'));
      adBlankInputs.forEach((blankInp, idx) => {
        blankInp.addEventListener('input', () => {
          const key = blankInp.dataset.ftAdBlankKey;
          const prevFields = state.adaptiveDraftResponse?.fields || state.adaptiveDraftResponse?.blanks || {};
          state.adaptiveDraftResponse = { fields: { ...prevFields, [key]: blankInp.value } };
          state.adaptiveTurnHint = '';
          state.saveState = 'saving';
          updateSaveStatusBadgeInPlace();
          scheduleAutosave(DEBOUNCE_SAVE_MS);
        });
        blankInp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            const next = adBlankInputs[idx + 1];
            if (next) {
              e.preventDefault();
              next.focus();
            }
          }
        });
      });

      state.mountEl.querySelector('#ft-ad-next-btn')?.addEventListener('click', async () => {
        if (state.adaptiveSubmittingTurn) return;
        const currentTest = getSelectedTest();
        const turn = state.adaptiveState?.activeTurn;
        if (!currentTest || !turn) return;

        const resp = state.adaptiveDraftResponse || {};
        if (turn.renderedKind === 'mcq' && !Number.isInteger(resp.selectedOption)) {
          state.adaptiveTurnHint = 'Select one answer option before moving to the next question.';
          render(true);
          return;
        }
        if (turn.renderedKind === 'multi_blank') {
          const submittedFields = resp.fields || resp.blanks || {};
          const missing = (turn.fields || []).find((f) => !String(submittedFields[f.key] || '').trim());
          if (missing) {
            state.adaptiveTurnHint = `Fill in "${missing.label || missing.key}" before submitting.`;
            render(true);
            return;
          }
        } else if (turn.renderedKind === 'written' && Array.isArray(turn.parts) && turn.parts.length > 0) {
          const pt = resp.partTexts || {};
          const hasAnyPart = turn.parts.some((p) => String(pt[p.label] || '').trim());
          if (!hasAnyPart) {
            state.adaptiveTurnHint = 'Enter an answer for at least one part before submitting.';
            render(true);
            return;
          }
        } else if (turn.renderedKind !== 'mcq' && !String(resp.text || '').trim()) {
          state.adaptiveTurnHint = 'Enter your answer before submitting.';
          render(true);
          return;
        }

        clearDebounce();
        state.adaptiveTurnHint = '';
        state.adaptiveSubmittingTurn = true;
        render(true);

        const updated = await saveAttemptToServer({ test: currentTest, adaptiveAction: 'advance' });

        state.adaptiveSubmittingTurn = false;
        if (updated) {
          state.adaptiveDraftResponse = null;
          render(true);
        } else {
          // If cut off or failed, saveAttemptToServer already updated saveState / rendered locked screen if cutoff
          if (computePhase(currentTest) === 'live') render(true);
        }
      });
      return;
    }

    state.mountEl.querySelectorAll('[data-ft-mcq-input]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        const qId = radio.dataset.ftMcqInput;
        const optIdx = Number.parseInt(e.target.value, 10);
        state.draftAnswers[qId] = { type: 'mcq', selectedOption: optIdx };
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

    state.mountEl.querySelectorAll('[data-ft-written-part]').forEach((ta) => {
      ta.addEventListener('input', () => {
        const qId = ta.dataset.qId;
        const partLabel = ta.dataset.partLabel;
        const prev =
          state.draftAnswers[qId]?.partTexts && typeof state.draftAnswers[qId].partTexts === 'object'
            ? { ...state.draftAnswers[qId].partTexts }
            : {};
        prev[partLabel] = ta.value;
        const qObj = state.questions.find((q) => q.id === qId);
        const orderedLabels =
          Array.isArray(qObj?.parts) && qObj.parts.length > 0
            ? qObj.parts.map((p) => p.label)
            : Object.keys(prev);
        const combinedText = orderedLabels
          .map((lbl) => `(${lbl}) ${String(prev[lbl] || '').trim()}`)
          .join('\n');
        state.draftAnswers[qId] = { type: 'written', text: combinedText, partTexts: prev };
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

  function renderQuietCompactStrip(allTests, selected, summaryState) {
    if (!state.mountEl) return;
    if (allTests.length === 0) {
      state.mountEl.innerHTML = `
        <div id="student-formative-card" class="ft-quiet-strip">
          <div class="ft-quiet-strip-main">
            <span class="ft-quiet-title">Formative tests</span>
            <span aria-hidden="true">·</span>
            <span class="pilot-muted">No live or waiting formative tests right now.</span>
          </div>
        </div>
      `;
      return;
    }

    const meta = phaseBadge(selected, state.attempt, estimateServerNowMs(state.clockState));
    const countText =
      allTests.length === 1
        ? '1 past formative test'
        : `${allTests.length} past formative tests`;
    state.mountEl.innerHTML = `
      <div id="student-formative-card" class="ft-quiet-strip">
        <div class="ft-quiet-strip-main">
          <span class="ft-quiet-title">Formative tests</span>
          <span aria-hidden="true">·</span>
          <span class="pilot-muted">${escapeHtml(countText)} · Latest: <strong>${escapeHtml(selected.title)}</strong> (${escapeHtml(meta.label)})</span>
        </div>
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-sm" data-ft-open-tests-tab data-ft-expand-key="${escapeHtml(selected._key)}">View answers</button>
          ${allTests.length > 1 ? '<button type="button" class="pilot-btn pilot-btn-sm" data-ft-open-tests-tab>All tests</button>' : ''}
        </div>
      </div>
    `;
    wireEvents(selected, summaryState.selectedPhase);
  }

  function render(force = false) {
    if (!state.mountEl) return;
    const allTests = getAllTests();
    const selected = getSelectedTest();
    if (selected) state.selectedKey = selected._key;
    const phase = computePhase(selected);
    trackTestTransitions(selected, phase);
    const summaryState = computeSummaryState(allTests, selected, phase);
    const expanded = isDetailsExpanded(selected, phase);

    const adaptiveTurnKey =
      selected?.mode === 'adaptive' ? `:t${state.adaptiveState?.activeTurn?.turnIndex || 0}` : '';
    const nextPhaseKey = `${selected?._key || 'none'}:${phase}${adaptiveTurnKey}:${state.isLoadingSelection ? 'load' : 'ready'}:${state.confirmSubmit ? 'c' : 'n'}:${state.displayMode}:${expanded ? 'exp' : 'col'}:${summaryState.shouldPinTop ? 'pin' : 'quiet'}`;

    if (typeof state.onSummaryChange === 'function') {
      state.onSummaryChange(summaryState);
    }

    if (!force && state.renderedPhaseKey === nextPhaseKey) {
      return;
    }
    state.renderedPhaseKey = nextPhaseKey;

    if (state.displayMode === 'pinned' && !summaryState.shouldPinTop) {
      renderQuietCompactStrip(allTests, selected, summaryState);
      return;
    }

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
        <header class="sn-page-head">
          <div class="sn-page-head-copy">
            <div class="kicker">Class Assessments · ${escapeHtml(state.classObj?.name || 'Formative')}</div>
            <h1 class="sn-page-title" id="student-formative-heading">Formative Tests</h1>
          </div>
          ${
            selected
              ? (() => {
                  const meta = phaseBadge(selected, state.attempt, estimateServerNowMs(state.clockState));
                  return `<span class="pilot-badge ${meta.cls}">${escapeHtml(meta.label)}</span>`;
                })()
              : ''
          }
        </header>
        ${
          state.error
            ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-top: 10px;">${escapeHtml(state.error)}</p>`
            : ''
        }
        ${renderTestSwitcher(allTests, selected)}
        ${bodyHtml}
      </div>
    `;

    wireStimulusFallbacks(state.mountEl);
    wireEvents(selected, phase);
    if (phase === 'live') {
      updateSaveStatusBadgeInPlace();
    }
  }

  return {
    mount({ mountEl, uid, classes, displayMode = 'full', onSummaryChange = null, onOpenTestsTab = null }) {
      if (!mountEl || !uid) {
        stopLiveTimersAndListeners();
        unsubscribeAllClasses();
        state.mountEl = null;
        state.uid = null;
        state.onSummaryChange = null;
        state.onOpenTestsTab = null;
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
      state.displayMode = displayMode === 'pinned' ? 'pinned' : 'full';
      state.onSummaryChange = onSummaryChange;
      state.onOpenTestsTab = onOpenTestsTab;

      if (userChanged) {
        state.inSessionLiveKeys.clear();
        state.lastKnownPhaseByKey.clear();
        state.autoExpandedResultKeys.clear();
        state.expandedAnswerKeys.clear();
      }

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
            (items, more) => {
              if (more) state.moreHistory.add(cls.id);
              else state.moreHistory.delete(cls.id);
              state.error = null;
              state.testsByClass.set(cls.id, items);
              const all = getAllTests();
              const cur = getSelectedTest();
              const liveOne = all.find((t) => t.status === 'live');
              if (liveOne && (!cur || cur.status === 'released')) {
                state.selectedKey = liveOne._key;
              }
              syncSelectedTestResources(false);
            },
            (err) => {
              state.error = isPermissionOrCutoffError(err)
                ? 'Could not check live formative tests right now because your account does not have active access for this class. Refresh the page, or ask your teacher to check your class enrolment.'
                : 'Could not check live formative tests right now. Refresh the page to try again.';
              render(true);
            }
          );
          state.classUnsubs.set(cls.id, unsub);
        }
      }

      render(true);
    },
    setDisplayMode(mode) {
      const next = mode === 'pinned' ? 'pinned' : 'full';
      if (state.displayMode === next) return;
      state.displayMode = next;
      render(true);
    },
    destroy() {
      stopLiveTimersAndListeners();
      unsubscribeAllClasses();
      state.mountEl = null;
      state.renderedPhaseKey = null;
      state.onSummaryChange = null;
      state.onOpenTestsTab = null;
    },
  };
}
