import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { toDateValue, formatMelbourneDateTime } from './pilot-time.js';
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
  setFormativeTestWaitingRoom,
  startFormativeTestForClass,
  endFormativeTestForEveryone,
  buildStudentMarkingSheet,
  saveStudentTeacherMarks,
  releaseFormativeTestResults,
} from './formative-test-service.js';

const STALE_HEARTBEAT_MS = 45_000;

function makeBlankQuestion(type = 'mcq', order = 1) {
  return {
    id: `q${order}_${Math.random().toString(36).slice(2, 7)}`,
    order,
    type,
    prompt: '',
    maxMarks: 1,
    options: type === 'mcq' ? ['Option A', 'Option B'] : [],
    correctOptionIndex: 0,
    markingGuide: '',
  };
}

function makeDefaultDraft() {
  return {
    title: '',
    durationMinutes: 5,
    questions: [makeBlankQuestion('mcq', 1)],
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

function formatRosterStudentRow(member, attempt, test, serverNowMs) {
  const status = test?.status;
  const expired = isTestEndedByClock(test, serverNowMs);

  if (!attempt) {
    return {
      statusLabel: 'No recorded activity',
      statusCls: '',
      tabLabel: '—',
      tabNote: 'No check-in or attempt recorded',
    };
  }

  if (attempt.status === 'waiting') {
    if (status === 'waiting') {
      return {
        statusLabel: 'Waiting',
        statusCls: 'pilot-badge-warn',
        tabLabel: 'Waiting room',
        tabNote: 'Ready for Start',
      };
    }
    return {
      statusLabel: expired ? 'No attempt submitted' : 'Waiting (not started)',
      statusCls: '',
      tabLabel: '0 departures',
      tabNote: 'Entered waiting room only',
    };
  }

  const count = Number(attempt.tabHiddenCount || 0);
  const awayText = formatObservedAwayDuration(attempt.tabHiddenMs || 0);
  const departureWord = count === 1 ? 'departure' : 'departures';
  const lastSeenMs = toDateValue(attempt.lastSeenAt)?.getTime() ?? 0;
  const isStale = !lastSeenMs || serverNowMs - lastSeenMs > STALE_HEARTBEAT_MS;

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
    };
  }

  // status === 'in-progress'
  if (expired || status === 'ended' || status === 'released') {
    return {
      statusLabel: 'Locked (not submitted)',
      statusCls: 'pilot-badge-withdrawn',
      tabLabel:
        attempt.visibilityStatus === 'unknown' || isStale
          ? `${count} ${departureWord} · Unknown`
          : `${count} ${departureWord} · ${awayText} away`,
      tabNote: 'Ended before explicit submission; saved answers preserved',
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
    };
  }

  if (attempt.visibilityStatus === 'hidden') {
    return {
      statusLabel: 'Taking test',
      statusCls: 'pilot-badge-private',
      tabLabel: `${count} ${departureWord} · Away now (${awayText} prior)`,
      tabNote: 'Tab currently hidden',
    };
  }

  return {
    statusLabel: 'Taking test',
    statusCls: 'pilot-badge-private',
    tabLabel: `${count} ${departureWord} · ${awayText} away`,
    tabNote: 'Active in test tab',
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
    draft: makeDefaultDraft(),
    activeTestId: null,
    activeTestDetails: null,
    attempts: [],
    markingDrafts: new Map(),
    selectedMarkUid: null,
    confirmEndTestId: null,
    confirmReleaseTestId: null,
    savingBusy: false,
    status: null, // { text, tone }
    error: null,
    unsubTests: null,
    unsubRoster: null,
    unsubAttempts: null,
    tickTimer: null,
  };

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

    // If deadline just expired naturally while watching live screen, surface Mark & Release CTA cleanly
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

  function renderDraftEditorHtml() {
    const d = state.draft;
    const isWaitingEdit =
      state.editingTestId && getActiveTestFromList(state.editingTestId)?.status === 'waiting';

    return `
      <div class="pilot-subpanel ft-editor-panel">
        <div class="pilot-header-row" style="margin-bottom: 12px;">
          <div>
            <h3>${state.editingTestId ? 'Edit formative test' : 'New formative test'}</h3>
            <p class="pilot-muted">${
              isWaitingEdit
                ? 'Waiting room is open—questions and key stay editable until you select Start for class.'
                : 'Add single-answer multiple choice and short written questions for your class.'
            }</p>
          </div>
          <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-list">Back to tests</button>
        </div>

        <form class="pilot-form" id="ft-draft-form">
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
                        <label for="ft-q-marks-${qIdx}">Maximum marks</label>
                        <input id="ft-q-marks-${qIdx}" type="number" min="1" max="50" step="1" required value="${escapeHtml(String(q.maxMarks))}" data-ft-q-marks="${qIdx}" />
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
                        : `
                          <div class="pilot-field" style="margin-top: 10px;">
                            <label for="ft-q-guide-${qIdx}">Teacher marking note (optional, never shown to students)</label>
                            <input id="ft-q-guide-${qIdx}" type="text" maxlength="500" value="${escapeHtml(q.markingGuide || '')}" data-ft-q-guide="${qIdx}" placeholder="Expected key idea or criteria" />
                          </div>
                        `
                    }
                  </article>
                `;
              })
              .join('')}
          </div>

          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="add-mcq">+ Add multiple choice</button>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="add-written">+ Add written question</button>
          </div>

          <div class="pilot-btn-row" style="padding-top: 8px; border-top: 1px solid var(--border-hairline);">
            <button type="submit" class="pilot-btn pilot-btn-primary" ${state.savingBusy ? 'disabled' : ''}>Save draft</button>
            <button type="button" class="pilot-btn" data-ft-action="preview-draft" ${state.savingBusy ? 'disabled' : ''}>Preview student view</button>
            <button type="button" class="pilot-btn" data-ft-action="save-and-open-waiting" ${state.savingBusy ? 'disabled' : ''}>Open waiting room</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderPreviewHtml() {
    const d = state.draft;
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
            <p class="pilot-muted">${test.questionCount} questions · ${test.totalMarks} marks · Duration: ${test.durationMinutes} min</p>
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
            <button type="button" class="pilot-btn pilot-btn-primary" data-ft-open-marking="${escapeHtml(test.testId)}">Mark &amp; release results</button>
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

  function renderMarkingHtml() {
    const details = state.activeTestDetails;
    if (!details) return '<p class="pilot-muted">Loading responses and answer key…</p>';
    const { test } = details;
    const enrolled = (state.rosterMemberships || []).filter((m) => m.status === 'active');
    const attemptByUid = new Map((details.attempts || []).map((a) => [a.studentUid || a.id, a]));

    // Include any attempt even if student was later removed, plus all enrolled students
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
              test.resultsReleased ? 'Results released to students' : 'Ready for marking'
            }</span>
            <h3 style="margin-top: 6px;">Mark &amp; release: ${escapeHtml(test.title)}</h3>
            <p class="pilot-muted">Multiple choice items are auto-marked against your frozen answer key. Enter written marks and feedback, then release when ready.</p>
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

        ${
          studentList.length === 0
            ? '<p class="pilot-muted" style="margin-top: 14px;">No enrolled students in this class.</p>'
            : `
              <div class="ft-marking-layout" style="margin-top: 16px;">
                <div class="ft-student-picker" role="tablist" aria-label="Students to mark">
                  ${studentList
                    .map((st) => {
                      const sheet = state.markingDrafts.get(st.uid);
                      const statusLabel =
                        st.attempt?.status === 'submitted'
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

                          ${markSheet.items
                            .map(
                              (item, idx) => `
                              <div class="ft-mark-item-card">
                                <div class="pilot-header-row">
                                  <strong>Q${item.order}. ${escapeHtml(item.prompt)}</strong>
                                  <span class="pilot-badge">${item.type === 'mcq' ? 'Auto-marked MCQ' : 'Written response'}</span>
                                </div>
                                <div class="ft-mark-answer-box">
                                  <span class="pilot-muted">Student answer:</span>
                                  <p>${escapeHtml(item.studentAnswerText)}</p>
                                  ${
                                    item.type === 'mcq'
                                      ? `<p class="pilot-muted">Teacher key (private): <strong>${escapeHtml(item.correctAnswerText)}</strong></p>`
                                      : item.markingGuide
                                        ? `<p class="pilot-muted">Marking note (private): ${escapeHtml(item.markingGuide)}</p>`
                                        : ''
                                  }
                                </div>
                                <div class="pilot-two-col">
                                  <div class="pilot-field">
                                    <label for="ft-mark-score-${idx}">Mark (out of ${item.maxMarks})</label>
                                    ${
                                      item.type === 'mcq'
                                        ? `<input id="ft-mark-score-${idx}" type="text" readonly class="ft-tabular" value="${item.earnedMarks} / ${item.maxMarks}" />`
                                        : `<input id="ft-mark-score-${idx}" type="number" min="0" max="${item.maxMarks}" step="0.5" value="${escapeHtml(String(item.earnedMarks))}" data-ft-mark-input="${escapeHtml(item.questionId)}" />`
                                    }
                                  </div>
                                  <div class="pilot-field">
                                    <label for="ft-mark-fb-${idx}">Question feedback (optional)</label>
                                    <input id="ft-mark-fb-${idx}" type="text" maxlength="500" value="${escapeHtml(item.feedback || '')}" data-ft-feedback-input="${escapeHtml(item.questionId)}" placeholder="Feedback shown to student after release" />
                                  </div>
                                </div>
                              </div>
                            `
                            )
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
          <p class="pilot-muted">No formative tests in ${escapeHtml(state.classObj?.name || 'this class')} yet. Create a short multiple-choice or written test to open a live waiting room.</p>
        </div>
      `;
    }

    return `
      <ul class="pilot-list">
        ${state.tests
          .map((t) => {
            const meta = statusBadgeMeta(t, serverNowMs);
            const expired = isTestEndedByClock(t, serverNowMs);
            return `
              <li class="pilot-row" data-teacher-formative-test="${escapeHtml(t.testId)}">
                <div class="pilot-row-main">
                  <div class="pilot-role-row">
                    <span class="pilot-badge ${meta.cls}">${escapeHtml(meta.label)}</span>
                    <span class="pilot-badge ft-tabular">${t.durationMinutes} min · ${t.questionCount} Qs · ${t.totalMarks} marks</span>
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
                              t.resultsReleased ? 'Review / update marks' : 'Mark &amp; release results'
                            }</button>`
                  }
                </div>
              </li>
            `;
          })
          .join('')}
      </ul>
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
              ? `<button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="ft-new-test-btn">+ New formative test</button>`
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
      }
    });
  }

  async function openDraftEditorForTest(testId) {
    setSectionStatus('');
    state.error = null;
    try {
      const details = await loadTeacherTestDetails(state.classObj.id, testId);
      const keyById = new Map((details.answerKey || []).map((k) => [k.questionId, k]));
      state.editingTestId = testId;
      state.draft = {
        title: details.test.title,
        durationMinutes: details.test.durationMinutes,
        questions: details.questions.map((q, idx) => {
          const k = keyById.get(q.id);
          return {
            id: q.id,
            order: q.order || idx + 1,
            type: q.type,
            prompt: q.prompt,
            maxMarks: q.maxMarks,
            options: q.type === 'mcq' ? [...(q.options || ['Option A', 'Option B'])] : [],
            correctOptionIndex: Number.isInteger(k?.correctOptionIndex) ? k.correctOptionIndex : 0,
            markingGuide: k?.markingGuide || '',
          };
        }),
      };
      if (state.draft.questions.length === 0) {
        state.draft.questions = [makeBlankQuestion('mcq', 1)];
      }
      state.mode = 'editor';
    } catch (err) {
      state.error = err?.message || 'Could not load draft test.';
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
        state.attempts = attempts;
        updateCountdownAndRosterInPlace();
      },
      (err) => {
        state.error = err?.message || 'Could not listen to live roster updates.';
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
    state.activeTestDetails = null;
    state.markingDrafts = new Map();
    render();

    try {
      const details = await loadTeacherTestDetails(state.classObj.id, testId);
      state.activeTestDetails = details;
      const attemptByUid = new Map((details.attempts || []).map((a) => [a.studentUid || a.id, a]));
      const markByUid = new Map((details.marks || []).map((m) => [m.studentUid || m.id, m]));
      const activeUids = new Set(
        (state.rosterMemberships || []).filter((m) => m.status === 'active').map((m) => m.studentUid)
      );
      for (const att of details.attempts || []) {
        activeUids.add(att.studentUid || att.id);
      }

      for (const uid of activeUids) {
        const sheet = buildStudentMarkingSheet({
          questions: details.questions,
          answerKey: details.answerKey,
          attempt: attemptByUid.get(uid) || null,
          existingMark: markByUid.get(uid) || null,
        });
        state.markingDrafts.set(uid, sheet);
      }
    } catch (err) {
      state.error = err?.message || 'Could not load responses and answer key.';
    }
    render();
  }

  async function handleSaveDraft({ openWaiting = false, goPreview = false } = {}) {
    syncDraftInputsFromDom();
    state.error = null;
    state.savingBusy = true;
    render();
    try {
      const savedId = await saveTeacherDraftTest({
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
        state.mode = 'preview';
        setSectionStatus('Draft saved. Showing student preview.', 'ok');
      } else {
        setSectionStatus('Draft test saved.', 'ok');
      }
    } catch (err) {
      state.error = err?.message || 'Could not save draft test.';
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
      state.draft = makeDefaultDraft();
      state.mode = 'editor';
      setSectionStatus('');
      state.error = null;
      render();
    });

    state.mountEl.querySelector('[data-ft-action="back-to-list"]')?.addEventListener('click', () => {
      cleanupAttemptSubscription();
      stopTick();
      state.mode = 'list';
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

    // Draft builder field controls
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
            state.error = err?.message || 'Could not open waiting room.';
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
          state.error = err?.message || 'Could not open waiting room.';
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
          state.error = err?.message || 'Could not return test to draft.';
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
          state.error = err?.message || 'Could not start formative test.';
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
          state.error = err?.message || 'Could not end session.';
        }
        state.savingBusy = false;
        render();
      });
    });

    state.mountEl.querySelectorAll('[data-ft-open-marking]').forEach((btn) => {
      btn.addEventListener('click', () => openMarkingWorkspace(btn.dataset.ftOpenMarking));
    });

    // Marking workspace events
    state.mountEl.querySelectorAll('[data-ft-mark-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncMarkingInputsFromDom();
        state.selectedMarkUid = btn.dataset.ftMarkStudent;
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
        state.error = err?.message || 'Could not save marks.';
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
          state.error = err?.message || 'Could not release results.';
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
        if (markInp) {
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
    mount({ mountEl, uid, isAdmin = false, classObj, rosterMemberships }) {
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
        return;
      }

      if (classChanged) {
        cleanupSubscriptions();
        state.tests = [];
        state.mode = 'list';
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
          () => {}
        );

        state.unsubTests = subscribeClassFormativeTests(
          classObj.id,
          (tests) => {
            const prevStatus = state.activeTestId ? getActiveTestFromList(state.activeTestId)?.status : null;
            state.tests = tests;
            const nextStatus = state.activeTestId ? getActiveTestFromList(state.activeTestId)?.status : null;
            if (state.mode === 'list' || (state.mode === 'live' && prevStatus !== nextStatus)) {
              render();
            } else if (state.mode === 'live') {
              updateCountdownAndRosterInPlace();
            }
          },
          (err) => {
            state.error = err?.message || 'Could not load formative tests for this class.';
            render();
          }
        );
      } else if (state.mode === 'live') {
        updateCountdownAndRosterInPlace();
      }

      render();
    },
    destroy() {
      cleanupSubscriptions();
      state.mountEl = null;
    },
  };
}
