// @ts-check
import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { formatTimelineDateKey } from './timeline-engine.js';
import { loadClassTimelinePlan } from './timeline-service.js';
import {
  REPORT_PERIODS,
  SOC_REPORT_CRITERIA,
  SOC_REPORT_LEVELS,
  buildReportsCsv,
  buildRubricCommentDraft,
  computeStudentReportRollup,
  getReportLevelMeta,
  getRubricDescriptor,
  logMatchesReportPeriod,
  normalizeReportLevel,
} from './reporting-rubric.js';
import {
  loadClassLessonLogs,
  loadClassReportDraft,
  saveClassReportDraft,
} from './lesson-observations-service.js';

export function createTeacherReportsController() {
  /** @type {HTMLElement | null} */
  let rootEl = null;
  /** @type {string | null} */
  let classId = null;
  let className = '';
  /** @type {string | null} */
  let teacherUid = null;
  /** @type {Array<any>} */
  let rosterMemberships = [];
  /** @type {Array<any>} */
  let lessonLogs = [];
  /** @type {Array<any>} */
  let terms = [];
  let periodId = 'sem1';
  let searchQuery = '';
  let showRubricReference = false;
  /** @type {any} */
  let reportDraft = { periodId: 'sem1', classId: '', students: {} };
  /** @type {string | null} */
  let selectedStudentUid = null;
  /** @type {{ uid: string, overrides: Record<string, number | null>, comment: string, finalised: boolean } | null} */
  let studentEditDraft = null;
  let loading = false;
  let saving = false;
  let statusMessage = '';
  let errorMessage = '';
  /** @type {(() => void) | null} */
  let onNavigateTimeline = null;
  /** @type {(() => void) | null} */
  let onLogTodayLesson = null;

  function clearFeedback() {
    statusMessage = '';
    errorMessage = '';
  }

  function getActiveStudents() {
    return (Array.isArray(rosterMemberships) ? rosterMemberships : []).filter(
      (m) => m?.status === 'active' && m?.studentUid,
    );
  }

  function getPeriodLabel() {
    return REPORT_PERIODS.find((p) => p.id === periodId)?.label || 'Semester 1';
  }

  /** @param {string} uid */
  function initStudentEditDraft(uid) {
    const saved = reportDraft?.students?.[uid] || {};
    /** @type {Record<string, number | null>} */
    const overrides = {};
    for (const crit of SOC_REPORT_CRITERIA) {
      overrides[crit.key] = normalizeReportLevel(saved?.overrides?.[crit.key]);
    }
    studentEditDraft = {
      uid,
      overrides,
      comment: String(saved?.comment || ''),
      finalised: Boolean(saved?.finalised),
    };
  }

  async function refresh(forceRefresh = true) {
    if (!classId) return;
    loading = true;
    errorMessage = '';
    render();
    try {
      const [planRes, logsRes, draftRes] = await Promise.all([
        loadClassTimelinePlan(classId, { forceRefresh }).catch(() => null),
        loadClassLessonLogs(classId, { forceRefresh }),
        loadClassReportDraft(classId, periodId, { forceRefresh }),
      ]);
      terms = Array.isArray(planRes?.plan?.terms) ? planRes.plan.terms : [];
      lessonLogs = Array.isArray(logsRes) ? logsRes : [];
      reportDraft = draftRes || { periodId, classId, students: {} };
      if (selectedStudentUid) {
        if (getActiveStudents().some((m) => m.studentUid === selectedStudentUid)) {
          initStudentEditDraft(selectedStudentUid);
        } else {
          selectedStudentUid = null;
          studentEditDraft = null;
        }
      }
    } catch (/** @type {any} */ err) {
      errorMessage = err?.message || 'Could not load Mid-Semester Reports data.';
    } finally {
      loading = false;
      render();
    }
  }

  /** @param {string} nextPeriodId */
  async function switchPeriod(nextPeriodId) {
    periodId = nextPeriodId || 'sem1';
    selectedStudentUid = null;
    studentEditDraft = null;
    clearFeedback();
    if (!classId) {
      render();
      return;
    }
    loading = true;
    render();
    try {
      reportDraft = await loadClassReportDraft(classId, periodId, { forceRefresh: false });
    } catch (/** @type {any} */ err) {
      errorMessage = err?.message || 'Could not load report draft for this period.';
    } finally {
      loading = false;
      render();
    }
  }

  function buildComputedStudentRows() {
    const activeStudents = getActiveStudents();
    return activeStudents.map((member) => {
      const uid = member.studentUid;
      const rollup = computeStudentReportRollup(lessonLogs, uid, periodId, terms);
      const savedEntry = reportDraft?.students?.[uid] || {};
      const activeOverrides =
        selectedStudentUid === uid && studentEditDraft
          ? studentEditDraft.overrides
          : savedEntry?.overrides || {};
      const activeComment =
        selectedStudentUid === uid && studentEditDraft
          ? studentEditDraft.comment
          : String(savedEntry?.comment || '');
      const activeFinalised =
        selectedStudentUid === uid && studentEditDraft
          ? studentEditDraft.finalised
          : Boolean(savedEntry?.finalised);

      /** @type {Record<string, { level: number | null, autoLevel: number | null, average: number | null, sampleCount: number, overridden: boolean, label: string }>} */
      const ratings = {};
      for (const crit of SOC_REPORT_CRITERIA) {
        const sum = rollup.criteriaSummaries[crit.key] || { autoLevel: null, average: null, sampleCount: 0 };
        const overrideLvl = normalizeReportLevel(activeOverrides?.[crit.key]);
        const effectiveLvl = overrideLvl ?? sum.autoLevel;
        const meta = getReportLevelMeta(effectiveLvl);
        ratings[crit.key] = {
          level: effectiveLvl,
          autoLevel: sum.autoLevel,
          average: sum.average,
          sampleCount: sum.sampleCount,
          overridden: overrideLvl !== null,
          label: meta ? meta.label : 'Unlogged',
        };
      }

      return {
        member,
        uid,
        studentName: member.displayName || member.studentEmail || uid,
        studentEmail: member.studentEmail || '',
        rollup,
        ratings,
        overrides: activeOverrides,
        comment: activeComment,
        finalised: activeFinalised,
      };
    });
  }

  function renderRubricReferencePanel() {
    if (!showRubricReference) return '';
    return `
      <section class="tcd-panel-box rep-rubric-panel" aria-label="Official South Oakleigh College 5 by 5 Mid-Semester Report rubric">
        <div class="stage-section-header tcd-panel-header">
          <div class="tcd-panel-header-copy">
            <div class="kicker">South Oakleigh College</div>
            <h3 class="section-title">Official 5×5 Mid-Semester Report Rubric</h3>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-rep-toggle-rubric>Hide Rubric</button>
        </div>
        <div class="rep-table-scroll">
          <table class="rep-rubric-table">
            <thead>
              <tr>
                <th>Criterion</th>
                ${SOC_REPORT_LEVELS.map((l) => `<th>${escapeHtml(`${l.level} · ${l.label}`)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${SOC_REPORT_CRITERIA.map(
                (crit) => `
                  <tr>
                    <th scope="row">${escapeHtml(crit.label)}</th>
                    ${SOC_REPORT_LEVELS.map((lvl) => `<td>${escapeHtml(getRubricDescriptor(crit.key, lvl.level))}</td>`).join('')}
                  </tr>
                `,
              ).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  /** @param {Array<any>} computedRows */
  function renderStudentEvidenceDrawer(computedRows) {
    if (!selectedStudentUid || !studentEditDraft) return '';
    const row = computedRows.find((r) => r.uid === selectedStudentUid);
    if (!row) return '';
    const { rollup } = row;

    return `
      <section class="tcd-panel-box rep-evidence-drawer" data-rep-student-drawer="${escapeHtml(row.uid)}" aria-label="Student evidence and report finalisation">
        <div class="tl-drawer-head">
          <div>
            <div class="kicker">Student Evidence &amp; Override · ${escapeHtml(getPeriodLabel())}</div>
            <h3>${escapeHtml(row.studentName)}</h3>
            <p class="tl-mono">
              ${escapeHtml(row.studentEmail || '')}${row.studentEmail ? ' · ' : ''}${rollup.presentCount} present · ${rollup.absentCount} absent · ${rollup.exceptionCount} noted/exception session(s)
            </p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-rep-close-student>Close</button>
        </div>

        <div class="rep-drawer-grid">
          <div class="rep-drawer-col">
            <h4 class="rep-subhead">5 Report Criteria Ratings</h4>
            <div class="rep-criteria-cards">
              ${SOC_REPORT_CRITERIA.map((crit) => {
                const cell = row.ratings[crit.key];
                const overrideVal = normalizeReportLevel(studentEditDraft?.overrides?.[crit.key]);
                const autoMeta = getReportLevelMeta(cell.autoLevel);
                const effMeta = getReportLevelMeta(cell.level);
                const desc = cell.level ? getRubricDescriptor(crit.key, cell.level) : 'No observations recorded yet for this period.';
                return `
                  <div class="rep-crit-card">
                    <div class="rep-crit-top">
                      <div>
                        <strong>${escapeHtml(crit.label)}</strong>
                        <div class="tl-muted-hint tl-mono">
                          ${
                            cell.autoLevel
                              ? `Evidence avg: ${cell.average} (${cell.autoLevel} · ${escapeHtml(autoMeta?.label || '')}, ${cell.sampleCount} lesson${cell.sampleCount === 1 ? '' : 's'})`
                              : 'No lesson observations yet'
                          }
                        </div>
                      </div>
                      <label class="rep-override-field">
                        <span class="sr-only">${escapeHtml(crit.label)} rating</span>
                        <select class="input-field input-field-sm" data-rep-override="${escapeHtml(crit.key)}" aria-label="${escapeHtml(crit.label)} override">
                          <option value="" ${overrideVal === null ? 'selected' : ''}>
                            ${cell.autoLevel ? `Auto (${cell.autoLevel} · ${escapeHtml(autoMeta?.label || '')})` : 'Auto (Unlogged)'}
                          </option>
                          ${SOC_REPORT_LEVELS.map(
                            (lvl) => `<option value="${lvl.level}" ${overrideVal === lvl.level ? 'selected' : ''}>Override: ${escapeHtml(lvl.shortLabel)}</option>`,
                          ).join('')}
                        </select>
                      </label>
                    </div>
                    <div class="rep-crit-desc">
                      <span class="rep-level-tag rep-lvl-${cell.level || 0}">${cell.level ? `${cell.level} · ${escapeHtml(effMeta?.label || '')}` : 'Unlogged'}</span>
                      <span>${escapeHtml(desc)}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="rep-drawer-col">
            <h4 class="rep-subhead">Dated Classroom Evidence (${rollup.evidence.length})</h4>
            ${
              rollup.evidence.length === 0
                ? `<p class="tl-muted-hint">No logged lessons include ${escapeHtml(row.studentName)} for ${escapeHtml(getPeriodLabel())} yet.</p>`
                : `<div class="rep-evidence-list">
                    ${rollup.evidence
                      .map((/** @type {any} */ ev) => {
                        const baseMeta = getReportLevelMeta(ev.baselineLevel);
                        const diffs = !ev.absent
                          ? SOC_REPORT_CRITERIA.filter(
                              (c) => ev.ratings[c.key] !== null && ev.ratings[c.key] !== ev.baselineLevel,
                            ).map((c) => `${c.shortLabel}: ${ev.ratings[c.key]} (${getReportLevelMeta(ev.ratings[c.key])?.label || ''})`)
                          : [];
                        return `
                          <article class="rep-ev-item ${ev.absent ? 'is-absent' : ev.hasException ? 'has-exception' : ''}">
                            <div class="rep-ev-top">
                              <span class="tl-mono">${escapeHtml(formatTimelineDateKey(ev.date, true))}</span>
                              <span class="rep-ev-title">${escapeHtml(ev.lessonTitle)}</span>
                              <span class="tl-status-text ${ev.absent ? 'tl-tone-muted' : 'tl-tone-ok'}">
                                ${ev.absent ? 'Absent' : `Present · Base ${escapeHtml(baseMeta?.label || 'Good')}`}
                              </span>
                            </div>
                            ${
                              diffs.length > 0
                                ? `<div class="rep-ev-diffs tl-mono">${escapeHtml(diffs.join(' · '))}</div>`
                                : ''
                            }
                            ${
                              ev.note
                                ? `<div class="rep-ev-note"><strong>Student note:</strong> ${escapeHtml(ev.note)}</div>`
                                : ''
                            }
                            ${
                              ev.classNote
                                ? `<div class="rep-ev-classnote"><strong>Class note:</strong> ${escapeHtml(ev.classNote)}</div>`
                                : ''
                            }
                          </article>
                        `;
                      })
                      .join('')}
                  </div>`
            }

            <div class="rep-comment-box">
              <div class="rep-comment-head">
                <label class="field-label" for="rep-comment-textarea">Mid-Semester Report Comment</label>
                <button type="button" class="btn btn-secondary btn-sm" data-rep-draft-comment>Insert Rubric Draft</button>
              </div>
              <textarea
                id="rep-comment-textarea"
                class="input-field rep-comment-textarea"
                data-rep-comment
                rows="4"
                maxlength="1200"
                placeholder="Click 'Insert Rubric Draft' to assemble rubric-grounded wording, then personalise as needed…"
              >${escapeHtml(studentEditDraft.comment || '')}</textarea>

              <div class="rep-comment-footer">
                <label class="rep-finalise-check">
                  <input type="checkbox" data-rep-finalised ${studentEditDraft.finalised ? 'checked' : ''} />
                  <span>Mark report as <strong>Finalised</strong></span>
                </label>
                <div class="tl-drawer-actions">
                  <button type="button" class="btn btn-primary btn-sm" data-rep-save-student ${saving ? 'disabled' : ''}>Save Report Draft</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-rep-close-student>Close</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function render() {
    if (!rootEl) return;
    if (!classId) {
      rootEl.innerHTML = `<div class="tcd-sub-panel"><div class="tcd-empty"><p>Create or select a class to view Mid-Semester Reports.</p></div></div>`;
      return;
    }

    if (loading && lessonLogs.length === 0) {
      rootEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading end-of-lesson behaviour logs &amp; report drafts…</p></div>`;
      return;
    }

    const periodLogs = (Array.isArray(lessonLogs) ? lessonLogs : []).filter((l) =>
      logMatchesReportPeriod(l, periodId, terms),
    );
    const computedRows = buildComputedStudentRows();
    const q = searchQuery.trim().toLowerCase();
    const visibleRows = q
      ? computedRows.filter(
          (r) => r.studentName.toLowerCase().includes(q) || r.studentEmail.toLowerCase().includes(q),
        )
      : computedRows;

    const observedCount = computedRows.filter((r) => r.rollup.presentCount > 0 || r.rollup.absentCount > 0).length;
    const totalExceptions = computedRows.reduce((sum, r) => sum + r.rollup.exceptionCount, 0);
    const finalisedCount = computedRows.filter((r) => r.finalised).length;

    rootEl.innerHTML = `
      <div class="tl-shell rep-shell" data-teacher-reports-root>
        <header class="sn-page-head">
          <div class="sn-page-head-copy">
            <div class="kicker">Behaviour &amp; Effort Evidence · ${escapeHtml(className || 'Class')}</div>
            <h1 class="sn-page-title">Mid-Semester Reports</h1>
            <p class="sn-page-sub">Evidence-backed rollup across the 5 South Oakleigh College reporting criteria. Strictly private to teachers.</p>
          </div>
          <div class="tl-header-actions">
            <select class="input-field input-field-sm" data-rep-period aria-label="Reporting period">
              ${REPORT_PERIODS.map(
                (p) => `<option value="${escapeHtml(p.id)}" ${periodId === p.id ? 'selected' : ''}>${escapeHtml(p.label)}</option>`,
              ).join('')}
            </select>
            ${
              onLogTodayLesson || onNavigateTimeline
                ? `<button type="button" class="btn btn-green btn-sm" data-rep-log-today>Log Today&rsquo;s Lesson</button>`
                : ''
            }
            <button type="button" class="btn btn-outline btn-sm" data-rep-toggle-rubric>
              ${showRubricReference ? 'Hide Official SOC Rubric' : 'Official SOC Rubric (5×5)'}
            </button>
            <button type="button" class="btn btn-primary btn-sm" data-rep-export-csv ${computedRows.length === 0 ? 'disabled' : ''}>
              Export Reports CSV
            </button>
          </div>
        </header>

        ${statusMessage ? `<div class="tl-banner tl-banner-ok" role="status">${escapeHtml(statusMessage)}</div>` : ''}
        ${errorMessage ? `<div class="tl-banner tl-banner-danger" role="alert">${escapeHtml(errorMessage)}</div>` : ''}

        <div class="tcd-desk-kpi-strip tl-kpi-strip">
          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Lessons Logged</div>
            <div class="sn-kpi-val tl-mono">${periodLogs.length}</div>
            <div class="tcd-kpi-sub">${escapeHtml(getPeriodLabel())}</div>
          </div>
          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Students Observed</div>
            <div class="sn-kpi-val tl-mono">${observedCount}<span class="tcd-kpi-slash">/</span><span class="sn-kpi-denom">${computedRows.length}</span></div>
            <div class="tcd-kpi-sub">Active roster coverage</div>
          </div>
          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Notes &amp; Exceptions</div>
            <div class="sn-kpi-val tl-mono">${totalExceptions}</div>
            <div class="tcd-kpi-sub">Non-baseline or noted sessions</div>
          </div>
          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Reports Finalised</div>
            <div class="sn-kpi-val tl-mono">${finalisedCount}<span class="tcd-kpi-slash">/</span><span class="sn-kpi-denom">${computedRows.length}</span></div>
            <div class="tcd-kpi-sub">Teacher-verified ready</div>
          </div>
        </div>

        ${renderRubricReferencePanel()}

        ${
          periodLogs.length === 0
            ? `<div class="tl-banner tl-banner-info">
                No end-of-lesson behaviour logs recorded in ${escapeHtml(getPeriodLabel())} yet.
                ${
                  onLogTodayLesson || onNavigateTimeline
                    ? `<button type="button" class="text-action" data-rep-log-today style="margin-left: 6px;">Log Today&rsquo;s Lesson &rarr;</button>`
                    : 'Open Yearly Timeline and click Log Class on any lesson row.'
                }
              </div>`
            : ''
        }

        <div class="tl-filter-bar">
          <div class="kicker">Student × 5-Criteria Evidence Matrix</div>
          <div class="tl-filter-controls">
            <input
              type="search"
              class="input-field input-field-sm"
              data-rep-search
              value="${escapeHtml(searchQuery)}"
              placeholder="Filter student by name…"
              aria-label="Filter students"
            />
          </div>
        </div>

        ${
          visibleRows.length === 0
            ? `<section class="tcd-panel-box"><p class="tl-muted-hint">${
                computedRows.length === 0
                  ? 'No active students enrolled in this class yet. Add students under Roster & Invites.'
                  : 'No students match your search.'
              }</p></section>`
            : `<section class="tcd-panel-box rep-matrix-wrap">
                <div class="rep-table-scroll">
                  <table class="rep-matrix-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Logged / Abs</th>
                        ${SOC_REPORT_CRITERIA.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('')}
                        <th>Status</th>
                        <th>Evidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${visibleRows
                        .map((row) => {
                          const isSelected = selectedStudentUid === row.uid;
                          return `
                            <tr class="${isSelected ? 'is-selected' : ''}" data-rep-student-row="${escapeHtml(row.uid)}">
                              <td>
                                <div class="rep-student-name">${escapeHtml(row.studentName)}</div>
                                <div class="rep-student-sub tl-mono">${row.rollup.exceptionCount} note/exc</div>
                              </td>
                              <td class="tl-mono">${row.rollup.presentCount} / ${row.rollup.absentCount}</td>
                              ${SOC_REPORT_CRITERIA.map((crit) => {
                                const cell = row.ratings[crit.key];
                                return `
                                  <td>
                                    ${
                                      cell.level
                                        ? `<span class="rep-level-tag rep-lvl-${cell.level}">${cell.level} · ${escapeHtml(cell.label)}</span>
                                           <div class="rep-cell-sub tl-mono">${cell.overridden ? 'Override' : cell.average !== null ? `avg ${cell.average}` : ''}</div>`
                                        : `<span class="tl-muted-hint">—</span>`
                                    }
                                  </td>
                                `;
                              }).join('')}
                              <td>
                                <span class="tl-status-text ${row.finalised ? 'tl-tone-ok' : 'tl-tone-muted'}">
                                  ${row.finalised ? 'Finalised' : 'Draft'}
                                </span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  class="btn ${isSelected ? 'btn-primary' : 'btn-outline'} btn-sm"
                                  data-rep-open-student="${escapeHtml(row.uid)}"
                                >${isSelected ? 'Editing' : 'Review Evidence'}</button>
                              </td>
                            </tr>
                          `;
                        })
                        .join('')}
                    </tbody>
                  </table>
                </div>
              </section>`
        }

        ${renderStudentEvidenceDrawer(computedRows)}
      </div>
    `;

    wireEvents(computedRows);
  }

  /** @param {Array<any>} computedRows */
  function wireEvents(computedRows) {
    if (!rootEl) return;

    rootEl.querySelector('[data-rep-period]')?.addEventListener('change', (e) => {
      switchPeriod(/** @type {HTMLSelectElement} */ (e.target).value);
    });

    rootEl.querySelector('[data-rep-search]')?.addEventListener('input', (e) => {
      searchQuery = /** @type {HTMLInputElement} */ (e.target).value || '';
      render();
      const input = /** @type {HTMLInputElement | null} */ (rootEl?.querySelector('[data-rep-search]'));
      if (input) {
        input.focus();
        input.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });

    rootEl.querySelectorAll('[data-rep-toggle-rubric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        showRubricReference = !showRubricReference;
        render();
      });
    });

    rootEl.querySelector('[data-rep-goto-timeline]')?.addEventListener('click', () => {
      onNavigateTimeline?.();
    });

    rootEl.querySelectorAll('[data-rep-log-today]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (onLogTodayLesson) onLogTodayLesson();
        else onNavigateTimeline?.();
      });
    });

    rootEl.querySelector('[data-rep-export-csv]')?.addEventListener('click', () => {
      const csv = buildReportsCsv({
        className: className || 'Class',
        periodLabel: getPeriodLabel(),
        rows: computedRows.map((r) => ({
          studentName: r.studentName,
          studentEmail: r.studentEmail,
          logsCount: r.rollup.presentCount,
          absentCount: r.rollup.absentCount,
          ratings: r.ratings,
          finalised: r.finalised,
          comment: r.comment,
        })),
      });
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (className || 'class').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      a.href = url;
      a.download = `${slug || 'class'}-${periodId}-reports.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      statusMessage = `Exported ${computedRows.length} student report row(s) for ${getPeriodLabel()}.`;
      render();
    });

    rootEl.querySelectorAll('[data-rep-open-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-rep-open-student');
        if (!uid) return;
        if (selectedStudentUid === uid) {
          selectedStudentUid = null;
          studentEditDraft = null;
        } else {
          selectedStudentUid = uid;
          initStudentEditDraft(uid);
        }
        clearFeedback();
        render();
      });
    });

    rootEl.querySelectorAll('[data-rep-close-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedStudentUid = null;
        studentEditDraft = null;
        render();
      });
    });

    rootEl.querySelectorAll('[data-rep-override]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        if (!studentEditDraft) return;
        const critKey = sel.getAttribute('data-rep-override');
        if (!critKey) return;
        const val = /** @type {HTMLSelectElement} */ (e.target).value;
        studentEditDraft.overrides[critKey] = val ? normalizeReportLevel(val) : null;
        render();
      });
    });

    rootEl.querySelector('[data-rep-comment]')?.addEventListener('input', (e) => {
      if (!studentEditDraft) return;
      studentEditDraft.comment = /** @type {HTMLTextAreaElement} */ (e.target).value;
    });

    rootEl.querySelector('[data-rep-finalised]')?.addEventListener('change', (e) => {
      if (!studentEditDraft) return;
      studentEditDraft.finalised = Boolean(/** @type {HTMLInputElement} */ (e.target).checked);
    });

    rootEl.querySelector('[data-rep-draft-comment]')?.addEventListener('click', () => {
      if (!selectedStudentUid || !studentEditDraft) return;
      const row = computedRows.find((r) => r.uid === selectedStudentUid);
      if (!row) return;
      /** @type {Record<string, number | null>} */
      const effectiveRatings = {};
      for (const crit of SOC_REPORT_CRITERIA) {
        effectiveRatings[crit.key] = row.ratings[crit.key]?.level ?? null;
      }
      studentEditDraft.comment = buildRubricCommentDraft({
        studentName: row.studentName,
        ratings: effectiveRatings,
        evidence: row.rollup.evidence,
      });
      render();
    });

    rootEl.querySelector('[data-rep-save-student]')?.addEventListener('click', async () => {
      if (!classId || !teacherUid || !selectedStudentUid || !studentEditDraft) return;
      saving = true;
      clearFeedback();
      render();
      try {
        const nextStudents = {
          ...(reportDraft?.students || {}),
          [selectedStudentUid]: {
            overrides: { ...studentEditDraft.overrides },
            comment: studentEditDraft.comment,
            finalised: Boolean(studentEditDraft.finalised),
          },
        };
        reportDraft = await saveClassReportDraft({
          classId,
          periodId,
          students: nextStudents,
          updatedByUid: teacherUid,
        });
        const studentName =
          computedRows.find((r) => r.uid === selectedStudentUid)?.studentName || 'student';
        statusMessage = `Saved ${getPeriodLabel()} report draft for ${studentName}.`;
      } catch (/** @type {any} */ err) {
        errorMessage = err?.message || 'Could not save report draft.';
      } finally {
        saving = false;
        render();
      }
    });
  }

  return {
    /**
     * @param {HTMLElement | null} container
     * @param {{ classId?: string | null, className?: string, teacherUid?: string | null, rosterMemberships?: Array<any>, onNavigateTimeline?: (() => void) | null, onLogTodayLesson?: (() => void) | null, lessonLogs?: Array<any> }} [opts]
     */
    mount(container, opts = {}) {
      rootEl = container;
      const nextClassId = opts.classId || null;
      const classChanged = nextClassId !== classId;
      classId = nextClassId;
      className = opts.className || '';
      teacherUid = opts.teacherUid || null;
      rosterMemberships = Array.isArray(opts.rosterMemberships) ? opts.rosterMemberships : [];
      onNavigateTimeline = typeof opts.onNavigateTimeline === 'function' ? opts.onNavigateTimeline : null;
      onLogTodayLesson = typeof opts.onLogTodayLesson === 'function' ? opts.onLogTodayLesson : null;
      if (Array.isArray(opts.lessonLogs)) {
        lessonLogs = opts.lessonLogs;
      }
      if (classChanged) {
        selectedStudentUid = null;
        studentEditDraft = null;
        clearFeedback();
        refresh(true);
      } else {
        render();
      }
    },
    /** @param {Array<any>} nextLogs */
    setLessonLogs(nextLogs) {
      lessonLogs = Array.isArray(nextLogs) ? nextLogs : [];
      if (rootEl) render();
    },
    refresh() {
      return refresh(true);
    },
    unmount() {
      rootEl = null;
    },
    destroy() {
      rootEl = null;
      classId = null;
    },
  };
}
