import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { formatMelbourneDateTime } from './pilot-time.js';
import {
  estimateServerNowMs,
  getTestDeadlineMs,
  getEffectiveTestEndMs,
  isTestEndedByClock,
  formatCountdownMmSs,
  buildFormativeQuestionAnalytics,
} from './formative-test-service.js';
import {
  statusBadgeMeta,
  formatRosterStudentRow,
} from './formative-test-teacher-templates.js';

export function renderRosterHtml({ state, test }) {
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

export function renderLiveMonitorHtml({ state, test }) {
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
          <div id="teacher-ft-roster">${renderRosterHtml({ state, test })}</div>
        </div>
      </div>
    `;
}

export function renderClassAdaptiveOverview({ state, details }) {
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

export function renderQuestionAnalyticsHtml({ state, details, studentList }) {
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

export function renderMarkingHtml({ state }) {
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

        ${isAdaptive ? renderClassAdaptiveOverview({ state, details }) : ''}

        <div class="ft-marking-view-bar" style="margin-top: 14px;">
          <div class="qb-segmented" role="tablist" aria-label="Marking and diagnostic view">
            <button type="button" class="qb-seg-btn ${state.markingTab === 'student' ? 'is-active' : ''}" role="tab" aria-selected="${state.markingTab === 'student'}" data-ft-marking-tab="student">By Student (${studentList.length})</button>
            <button type="button" class="qb-seg-btn ${state.markingTab === 'question' ? 'is-active' : ''}" role="tab" aria-selected="${state.markingTab === 'question'}" data-ft-marking-tab="question">By Question</button>
          </div>
        </div>

        ${
          state.markingTab === 'question'
            ? renderQuestionAnalyticsHtml({ state, details, studentList })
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

export function renderListHtml({ state }) {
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
