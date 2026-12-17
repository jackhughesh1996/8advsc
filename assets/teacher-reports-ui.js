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
import {
  CAT_CRITERION_PRESETS,
  buildCatCompassCsv,
  buildUnifiedOverviewCsv,
  computeCatAnalytics,
  computeStudentCatEvaluation,
  createCatDraftFromTimeline,
  createCustomCatDraft,
  discoverTimelineCats,
  generateBatchQuestions,
  generateCompassComment,
  getCompassLevelMeta,
  makeCriterionFromPreset,
  normalizeCompassLevel,
  normalizeThresholds,
} from './cat-marking-engine.js';
import {
  deleteCatAssessment,
  loadAllClassCatMarkbooks,
  loadClassCatAssessments,
  loadClassFormativeOverview,
  saveCatAssessment,
  saveCatMarkbook,
} from './cat-marking-service.js';
import { buildUnifiedOverviewData, renderOverviewTabHtml } from './teacher-reports-overview-views.js';
import { renderCatMarkbookTabHtml } from './teacher-reports-cat-views.js';

/** @param {string} filename @param {string} csv */
function triggerCsvDownload(filename, csv) {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** @param {string} text */
async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

/** @param {any} obj */
function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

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
  /** @type {any} */
  let timelinePlan = null;
  /** @type {Array<any>} */
  let terms = [];

  // Unified workspace navigation
  /** @type {'overview' | 'cats' | 'behaviour'} */
  let subTab = 'overview';
  let periodId = 'sem1';
  let searchQuery = '';
  /** @type {'all' | 'cats' | 'formative'} */
  let overviewColumnFilter = 'all';
  /** @type {string | null} */
  let selectedOverviewStudentUid = null;

  // 5x5 Mid-Semester Behaviour state
  let showRubricReference = false;
  /** @type {any} */
  let reportDraft = { periodId: 'sem1', classId: '', students: {} };
  /** @type {string | null} */
  let selectedStudentUid = null;
  /** @type {{ uid: string, overrides: Record<string, number | null>, comment: string, finalised: boolean } | null} */
  let studentEditDraft = null;

  // CAT Markbook & Compass state
  /** @type {Array<any>} */
  let cats = [];
  /** @type {Record<string, any>} */
  let markbooksByCatId = {};
  /** @type {Record<string, any>} */
  let markbookDrafts = {};
  /** @type {Set<string>} */
  let dirtyCatIds = new Set();
  /** @type {{ tests: Array<any>, byTestId: Record<string, Record<string, any>> }} */
  let formativeOverview = { tests: [], byTestId: {} };
  /** @type {string | null} */
  let activeCatId = null;
  let showCatConfig = false;
  /** @type {any | null} */
  let configDraft = null;
  let showCustomCatForm = false;
  /** @type {{ title: string, termId: string, mode: 'question_test' | 'direct_rubric', dueDate: string }} */
  let customCatForm = { title: '', termId: 't1', mode: 'question_test', dueDate: '' };
  /** @type {'all' | 'unmarked' | 'marked'} */
  let catStatusFilter = 'all';
  /** @type {string | null} */
  let selectedCatStudentUid = null;
  /** @type {string | null} */
  let copiedCommentUid = null;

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

  function getClassSlug() {
    return (className || 'class').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'class';
  }

  /** @param {string} cid */
  function ensureMarkbookDraft(cid) {
    if (!markbookDrafts[cid]) {
      const saved = markbooksByCatId[cid];
      markbookDrafts[cid] = {
        catId: cid,
        classId: classId || '',
        students: saved?.students ? deepClone(saved.students) : {},
      };
    }
    return markbookDrafts[cid];
  }

  /** @param {string} cid @param {string} uid */
  function getOrCreateStudentMarkEntry(cid, uid) {
    const mb = ensureMarkbookDraft(cid);
    if (!mb.students[uid] || typeof mb.students[uid] !== 'object') {
      mb.students[uid] = {
        status: 'unmarked',
        questionMarks: {},
        criterionLevels: {},
        overallOverride: null,
        teacherNote: '',
        compassComment: '',
        finalised: false,
      };
    }
    return mb.students[uid];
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
      const [planRes, logsRes, draftRes, catsRes, markbooksRes, formativeRes] = await Promise.all([
        loadClassTimelinePlan(classId, { forceRefresh }).catch(() => null),
        loadClassLessonLogs(classId, { forceRefresh }).catch(() => []),
        loadClassReportDraft(classId, periodId, { forceRefresh }).catch(() => ({
          periodId,
          classId,
          students: {},
        })),
        loadClassCatAssessments(classId, { forceRefresh }).catch(() => []),
        loadAllClassCatMarkbooks(classId, { forceRefresh }).catch(() => ({})),
        loadClassFormativeOverview(classId, { forceRefresh }).catch(() => ({ tests: [], byTestId: {} })),
      ]);

      timelinePlan = planRes?.plan || null;
      terms = Array.isArray(timelinePlan?.terms) ? timelinePlan.terms : [];
      lessonLogs = Array.isArray(logsRes) ? logsRes : [];
      reportDraft = draftRes || { periodId, classId, students: {} };
      cats = Array.isArray(catsRes) ? catsRes : [];
      markbooksByCatId = markbooksRes || {};
      formativeOverview = formativeRes || { tests: [], byTestId: {} };

      // Reset markbook drafts on full refresh unless unsaved changes exist
      for (const cid of Object.keys(markbooksByCatId)) {
        if (!dirtyCatIds.has(cid)) {
          markbookDrafts[cid] = {
            catId: cid,
            classId: classId || '',
            students: deepClone(markbooksByCatId[cid]?.students || {}),
          };
        }
      }

      if (activeCatId && !cats.some((c) => c.catId === activeCatId)) {
        activeCatId = null;
      }
      if (!activeCatId && cats.length > 0) {
        activeCatId = cats[0].catId;
      }

      if (selectedStudentUid) {
        if (getActiveStudents().some((m) => m.studentUid === selectedStudentUid)) {
          initStudentEditDraft(selectedStudentUid);
        } else {
          selectedStudentUid = null;
          studentEditDraft = null;
        }
      }
    } catch (/** @type {any} */ err) {
      errorMessage = err?.message || 'Could not load Marking & Reports data.';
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

  /** @param {any} cat */
  function buildComputedCatRows(cat) {
    if (!cat) return [];
    const activeStudents = getActiveStudents();
    const draft = ensureMarkbookDraft(cat.catId);
    return activeStudents.map((member) => {
      const uid = member.studentUid;
      const rawEntry = draft.students?.[uid] || {};
      const evaluation = computeStudentCatEvaluation(cat, rawEntry);
      return {
        member,
        uid,
        studentName: member.displayName || member.studentEmail || uid,
        studentEmail: member.studentEmail || '',
        rawEntry,
        evaluation,
      };
    });
  }

  function getTimelineDiscoveries() {
    const all = discoverTimelineCats(timelinePlan, cats);
    return {
      all,
      unconfigured: all.filter((/** @type {any} */ item) => !item.linkedCat),
    };
  }

  function getEffectiveMarkbooksForOverview() {
    /** @type {Record<string, any>} */
    const combined = { ...markbooksByCatId };
    for (const [cid, draft] of Object.entries(markbookDrafts)) {
      if (draft) combined[cid] = draft;
    }
    return combined;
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

  /** @param {Array<any>} computedRows */
  function renderBehaviourSubTabHtml(computedRows) {
    const periodLogs = (Array.isArray(lessonLogs) ? lessonLogs : []).filter((l) =>
      logMatchesReportPeriod(l, periodId, terms),
    );
    const q = searchQuery.trim().toLowerCase();
    const visibleRows = q
      ? computedRows.filter(
          (r) => r.studentName.toLowerCase().includes(q) || r.studentEmail.toLowerCase().includes(q),
        )
      : computedRows;

    const observedCount = computedRows.filter((r) => r.rollup.presentCount > 0 || r.rollup.absentCount > 0).length;
    const totalExceptions = computedRows.reduce((sum, r) => sum + r.rollup.exceptionCount, 0);
    const finalisedCount = computedRows.filter((r) => r.finalised).length;

    return `
      <div class="rep-behaviour-section" data-rep-behaviour-section>
        <div class="tl-filter-bar rep-overview-toolbar">
          <div class="tl-filter-controls">
            <select class="input-field input-field-sm" data-rep-period aria-label="Reporting period">
              ${REPORT_PERIODS.map(
                (p) => `<option value="${escapeHtml(p.id)}" ${periodId === p.id ? 'selected' : ''}>${escapeHtml(p.label)}</option>`,
              ).join('')}
            </select>
            <input
              type="search"
              class="input-field input-field-sm"
              data-rep-search
              value="${escapeHtml(searchQuery)}"
              placeholder="Filter student by name…"
              aria-label="Filter students"
            />
          </div>
          <div class="tl-header-actions">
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
        </div>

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
  }

  function render() {
    if (!rootEl) return;
    if (!classId) {
      rootEl.innerHTML = `<div class="tcd-sub-panel"><div class="tcd-empty"><p>Create or select a class to view Marking &amp; Reports.</p></div></div>`;
      return;
    }

    if (loading && cats.length === 0 && lessonLogs.length === 0 && formativeOverview.tests.length === 0) {
      rootEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading CAT markbooks, formative assessments &amp; report evidence…</p></div>`;
      return;
    }

    const computedBehaviourRows = buildComputedStudentRows();
    const { unconfigured: unconfiguredTimelineCats } = getTimelineDiscoveries();
    const effectiveMarkbooks = getEffectiveMarkbooksForOverview();
    const activeCat = cats.find((c) => c.catId === activeCatId) || cats[0] || null;
    if (activeCat && activeCat.catId !== activeCatId) {
      activeCatId = activeCat.catId;
    }
    const computedCatRows = activeCat ? buildComputedCatRows(activeCat) : [];
    const catAnalytics = activeCat ? computeCatAnalytics(activeCat, computedCatRows) : null;

    let bodyHtml = '';
    if (subTab === 'overview') {
      bodyHtml = renderOverviewTabHtml({
        className,
        periodId,
        periodLabel: getPeriodLabel(),
        searchQuery,
        overviewColumnFilter,
        cats,
        unconfiguredTimelineCats,
        markbooksByCatId: effectiveMarkbooks,
        formativeOverview,
        computedBehaviourRows,
        selectedOverviewStudentUid,
      });
    } else if (subTab === 'cats') {
      bodyHtml = renderCatMarkbookTabHtml({
        className,
        cats,
        unconfiguredTimelineCats,
        activeCat,
        showCatConfig,
        configDraft,
        showCustomCatForm,
        customCatForm,
        dirty: activeCat ? dirtyCatIds.has(activeCat.catId) : false,
        saving,
        statusFilter: catStatusFilter,
        searchQuery,
        selectedStudentUid: selectedCatStudentUid,
        computedCatRows,
        analytics: catAnalytics,
        copiedCommentUid,
      });
    } else {
      bodyHtml = renderBehaviourSubTabHtml(computedBehaviourRows);
    }

    rootEl.innerHTML = `
      <div class="tl-shell rep-shell" data-teacher-reports-root>
        <header class="sn-page-head rep-head-compact">
          <div class="sn-page-head-copy">
            <div class="kicker">Assessment &amp; Reporting Workspace · ${escapeHtml(className || 'Class')}</div>
            <h1 class="sn-page-title">Marking &amp; Reports</h1>
            <p class="sn-page-sub">Track CAT markbooks, formative tests, 5-level Compass rubrics &amp; comments, and Mid-Semester behaviour reports on one page. Private to teachers.</p>
          </div>
          <div class="rep-subtab-bar" role="tablist" aria-label="Marking and Reports views">
            <button
              type="button"
              role="tab"
              aria-selected="${subTab === 'overview' ? 'true' : 'false'}"
              class="rep-subtab-btn ${subTab === 'overview' ? 'is-active' : ''}"
              data-rep-subtab="overview"
            >Overview</button>
            <button
              type="button"
              role="tab"
              aria-selected="${subTab === 'cats' ? 'true' : 'false'}"
              class="rep-subtab-btn ${subTab === 'cats' ? 'is-active' : ''}"
              data-rep-subtab="cats"
            >CAT Markbook (${cats.length})</button>
            <button
              type="button"
              role="tab"
              aria-selected="${subTab === 'behaviour' ? 'true' : 'false'}"
              class="rep-subtab-btn ${subTab === 'behaviour' ? 'is-active' : ''}"
              data-rep-subtab="behaviour"
            >Mid-Semester Reports (5×5)</button>
          </div>
        </header>

        ${statusMessage ? `<div class="tl-banner tl-banner-ok" role="status">${escapeHtml(statusMessage)}</div>` : ''}
        ${errorMessage ? `<div class="tl-banner tl-banner-danger" role="alert">${escapeHtml(errorMessage)}</div>` : ''}

        ${bodyHtml}
      </div>
    `;

    wireEvents({
      computedBehaviourRows,
      activeCat,
      computedCatRows,
      effectiveMarkbooks,
    });
  }

  /**
   * Surgically update totals, criterion badges, overall Compass band, and question analytics
   * while the teacher types inside a spreadsheet cell, preserving input focus & selection.
   * @param {any} activeCat
   * @param {string} uid
   */
  function syncStudentCatRowDom(activeCat, uid) {
    if (!rootEl || !activeCat) return;
    const rawEntry = getOrCreateStudentMarkEntry(activeCat.catId, uid);
    const ev = computeStudentCatEvaluation(activeCat, rawEntry);

    const statusSel = /** @type {HTMLSelectElement | null} */ (
      rootEl.querySelector(`[data-cat-student-status="${CSS.escape(uid)}"]`)
    );
    if (statusSel && statusSel.value !== ev.status) {
      statusSel.value = ev.status;
    }

    const totalCell = rootEl.querySelector(`[data-cat-total-cell="${CSS.escape(uid)}"]`);
    if (totalCell) {
      totalCell.innerHTML =
        ev.isCounted && ev.hasAnyQuestionMark
          ? `<strong>${ev.totalEarned}/${ev.totalMax}</strong><div class="cat-q-sub">${Math.round(ev.totalPct || 0)}%</div>`
          : '—';
    }

    for (const c of activeCat.criteria || []) {
      const cell = ev.criteriaBreakdown?.[c.id];
      const badge = rootEl.querySelector(`[data-cat-crit-badge="${CSS.escape(`${uid}:${c.id}`)}"]`);
      if (badge) {
        badge.className = `rep-level-tag rep-lvl-${cell?.effectiveLevel || 0}`;
        badge.textContent =
          cell?.effectiveLevel && cell?.meta
            ? `${cell.effectiveLevel} · ${cell.meta.compactLabel}`
            : '—';
      }
      const critSel = /** @type {HTMLSelectElement | null} */ (
        rootEl.querySelector(`[data-cat-crit-override="${CSS.escape(`${uid}:${c.id}`)}"]`)
      );
      if (critSel && critSel.options[0]) {
        const autoMeta = getCompassLevelMeta(cell?.autoLevel);
        critSel.options[0].textContent =
          activeCat.mode !== 'direct_rubric'
            ? autoMeta
              ? `Auto (${cell.autoLevel}·${autoMeta.code})`
              : 'Auto'
            : '— Unset —';
      }
    }

    const overallBadge = rootEl.querySelector(`[data-cat-overall-badge="${CSS.escape(uid)}"]`);
    if (overallBadge) {
      overallBadge.className = `rep-level-tag rep-lvl-${ev.overallLevel || 0}`;
      overallBadge.textContent =
        ev.overallLevel && ev.overallMeta
          ? `${ev.overallLevel} · ${ev.overallMeta.label}`
          : '—';
    }
    const overallSel = /** @type {HTMLSelectElement | null} */ (
      rootEl.querySelector(`[data-cat-overall-override="${CSS.escape(uid)}"]`)
    );
    if (overallSel && overallSel.options[0]) {
      overallSel.options[0].textContent = ev.overallAutoLevel ? `Auto (${ev.overallAutoLevel})` : 'Auto';
    }

    // Update analytics row + KPIs
    const allRows = buildComputedCatRows(activeCat);
    const analytics = computeCatAnalytics(activeCat, allRows);
    for (const qs of analytics.questionStats || []) {
      const qStatEl = rootEl.querySelector(`[data-cat-q-stat="${CSS.escape(qs.questionId)}"]`);
      if (qStatEl) {
        qStatEl.classList.toggle('is-low-perf', Boolean(qs.isLowPerformance));
        qStatEl.innerHTML =
          qs.avgPct !== null
            ? `<strong>${qs.avgPct}%</strong><div class="cat-q-sub">${qs.avgMarks}/${qs.maxMarks}</div>`
            : '—';
      }
    }
    const totalAvgEl = rootEl.querySelector('[data-cat-total-avg]');
    if (totalAvgEl) {
      totalAvgEl.innerHTML = analytics.classAveragePct !== null ? `<strong>${analytics.classAveragePct}%</strong>` : '—';
    }
    const kpiMarkedEl = rootEl.querySelector('[data-cat-kpi-marked]');
    if (kpiMarkedEl) {
      kpiMarkedEl.innerHTML = `${analytics.markedCount}<span class="tcd-kpi-slash">/</span><span class="sn-kpi-denom">${analytics.totalStudents}</span>`;
    }
    const kpiAvgEl = rootEl.querySelector('[data-cat-kpi-avg]');
    if (kpiAvgEl && activeCat.mode !== 'direct_rubric') {
      kpiAvgEl.textContent = analytics.classAveragePct !== null ? `${analytics.classAveragePct}%` : '—';
    }

    const saveBtn = rootEl.querySelector('[data-cat-save-markbook]');
    if (saveBtn) {
      saveBtn.textContent = dirtyCatIds.has(activeCat.catId) ? 'Save Marks *' : 'Save Marks';
    }
  }

  /** @param {string} timelineItemId */
  async function handleInitTimelineCat(timelineItemId) {
    if (!classId || !teacherUid) return;
    const { unconfigured } = getTimelineDiscoveries();
    const ref = unconfigured.find((/** @type {any} */ u) => u.timelineItemId === timelineItemId);
    if (!ref) return;
    saving = true;
    clearFeedback();
    render();
    try {
      const draftCat = createCatDraftFromTimeline(classId, ref);
      const saved = await saveCatAssessment({ classId, cat: draftCat, updatedByUid: teacherUid });
      if (!saved) return;
      cats = [...cats, saved];
      activeCatId = saved.catId;
      selectedCatStudentUid = null;
      subTab = 'cats';
      showCatConfig = true;
      configDraft = deepClone(saved);
      statusMessage = `Created CAT markbook for "${saved.title}" from Yearly Timeline.`;
    } catch (/** @type {any} */ err) {
      errorMessage = err?.message || 'Could not set up CAT from Yearly Timeline.';
    } finally {
      saving = false;
      render();
    }
  }

  /** @param {any} activeCat */
  async function handleSaveMarkbook(activeCat) {
    if (!classId || !teacherUid || !activeCat) return;
    saving = true;
    clearFeedback();
    render();
    try {
      const draft = ensureMarkbookDraft(activeCat.catId);
      const saved = await saveCatMarkbook({
        classId,
        catId: activeCat.catId,
        students: draft.students,
        updatedByUid: teacherUid,
      });
      markbooksByCatId[activeCat.catId] = saved;
      markbookDrafts[activeCat.catId] = deepClone(saved);
      dirtyCatIds.delete(activeCat.catId);
      statusMessage = `Saved marks & Compass drafts for ${activeCat.title}.`;
    } catch (/** @type {any} */ err) {
      errorMessage = err?.message || 'Could not save CAT markbook.';
    } finally {
      saving = false;
      render();
    }
  }

  /**
   * @param {{
   *   computedBehaviourRows: Array<any>,
   *   activeCat: any,
   *   computedCatRows: Array<any>,
   *   effectiveMarkbooks: Record<string, any>,
   * }} ctx
   */
  function wireEvents({ computedBehaviourRows, activeCat, computedCatRows, effectiveMarkbooks }) {
    if (!rootEl) return;

    // Sub-tab navigation
    rootEl.querySelectorAll('[data-rep-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-rep-subtab');
        if (target === 'overview' || target === 'cats' || target === 'behaviour') {
          subTab = target;
          clearFeedback();
          render();
        }
      });
    });

    // Shared period & search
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

    // Timeline CAT setup buttons (appear in Overview and CAT Markbook)
    rootEl.querySelectorAll('[data-rep-init-timeline-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.getAttribute('data-rep-init-timeline-cat');
        if (tid) handleInitTimelineCat(tid);
      });
    });

    // Overview Tab handlers
    rootEl.querySelector('[data-rep-overview-cols]')?.addEventListener('change', (e) => {
      const val = /** @type {HTMLSelectElement} */ (e.target).value;
      overviewColumnFilter = val === 'cats' || val === 'formative' ? val : 'all';
      render();
    });

    rootEl.querySelector('[data-rep-new-cat]')?.addEventListener('click', () => {
      subTab = 'cats';
      showCustomCatForm = true;
      clearFeedback();
      render();
    });

    rootEl.querySelectorAll('[data-rep-jump-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-rep-jump-cat');
        if (!cid) return;
        activeCatId = cid;
        subTab = 'cats';
        showCatConfig = false;
        configDraft = null;
        clearFeedback();
        render();
      });
    });

    rootEl.querySelectorAll('[data-rep-open-in-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.getAttribute('data-rep-open-in-cat') || '';
        const [cid, uid] = raw.split(':');
        if (!cid) return;
        activeCatId = cid;
        selectedCatStudentUid = uid || null;
        subTab = 'cats';
        showCatConfig = false;
        configDraft = null;
        clearFeedback();
        render();
      });
    });

    rootEl.querySelectorAll('[data-rep-jump-behaviour]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-rep-jump-behaviour');
        subTab = 'behaviour';
        if (uid) {
          selectedStudentUid = uid;
          initStudentEditDraft(uid);
        }
        clearFeedback();
        render();
      });
    });

    rootEl.querySelectorAll('[data-rep-open-overview-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-rep-open-overview-student');
        if (!uid) return;
        selectedOverviewStudentUid = selectedOverviewStudentUid === uid ? null : uid;
        render();
      });
    });

    rootEl.querySelector('[data-rep-close-overview-student]')?.addEventListener('click', () => {
      selectedOverviewStudentUid = null;
      render();
    });

    rootEl.querySelector('[data-rep-export-overview-csv]')?.addEventListener('click', () => {
      const overview = buildUnifiedOverviewData({
        periodId,
        cats,
        markbooksByCatId: effectiveMarkbooks,
        formativeOverview,
        computedBehaviourRows,
      });
      const csv = buildUnifiedOverviewCsv({
        className: className || 'Class',
        periodLabel: getPeriodLabel(),
        cats: overview.periodCats,
        formativeTests: overview.formativeTests,
        rows: overview.rows,
      });
      triggerCsvDownload(`${getClassSlug()}-${periodId}-marking-overview.csv`, csv);
      statusMessage = `Exported unified Marking & Reports CSV for ${getPeriodLabel()}.`;
      render();
    });

    // CAT Markbook Tab handlers
    rootEl.querySelectorAll('[data-cat-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-cat-select');
        if (!cid || cid === activeCatId) return;
        activeCatId = cid;
        showCatConfig = false;
        configDraft = null;
        selectedCatStudentUid = null;
        clearFeedback();
        render();
      });
    });

    rootEl.querySelectorAll('[data-rep-toggle-custom-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        showCustomCatForm = !showCustomCatForm;
        render();
      });
    });

    rootEl.querySelector('[data-cat-new-title]')?.addEventListener('input', (e) => {
      customCatForm.title = /** @type {HTMLInputElement} */ (e.target).value;
    });
    rootEl.querySelector('[data-cat-new-term]')?.addEventListener('change', (e) => {
      customCatForm.termId = /** @type {HTMLSelectElement} */ (e.target).value;
    });
    rootEl.querySelector('[data-cat-new-mode]')?.addEventListener('change', (e) => {
      const val = /** @type {HTMLSelectElement} */ (e.target).value;
      customCatForm.mode = val === 'direct_rubric' ? 'direct_rubric' : 'question_test';
    });
    rootEl.querySelector('[data-cat-new-date]')?.addEventListener('change', (e) => {
      customCatForm.dueDate = /** @type {HTMLInputElement} */ (e.target).value;
    });

    rootEl.querySelector('[data-cat-create-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!classId || !teacherUid) return;
      const title = String(customCatForm.title || '').trim();
      if (!title) {
        errorMessage = 'Please enter a title for the CAT.';
        render();
        return;
      }
      saving = true;
      clearFeedback();
      render();
      try {
        const draft = createCustomCatDraft(classId, customCatForm);
        const saved = await saveCatAssessment({ classId, cat: draft, updatedByUid: teacherUid });
        if (!saved) return;
        cats = [...cats, saved];
        activeCatId = saved.catId;
        selectedCatStudentUid = null;
        showCustomCatForm = false;
        customCatForm = { title: '', termId: 't1', mode: 'question_test', dueDate: '' };
        showCatConfig = true;
        configDraft = deepClone(saved);
        statusMessage = `Created "${saved.title}" markbook.`;
      } catch (/** @type {any} */ err) {
        errorMessage = err?.message || 'Could not create custom CAT.';
      } finally {
        saving = false;
        render();
      }
    });

    // CAT Config handlers
    rootEl.querySelector('[data-cat-toggle-config]')?.addEventListener('click', () => {
      if (!activeCat) return;
      showCatConfig = !showCatConfig;
      configDraft = showCatConfig ? deepClone(activeCat) : null;
      render();
    });

    rootEl.querySelector('[data-cat-cfg-cancel]')?.addEventListener('click', () => {
      showCatConfig = false;
      configDraft = null;
      render();
    });

    rootEl.querySelectorAll('[data-cat-cfg-field]').forEach((el) => {
      el.addEventListener('change', (e) => {
        if (!configDraft) return;
        const field = el.getAttribute('data-cat-cfg-field');
        const val = /** @type {HTMLInputElement | HTMLSelectElement} */ (e.target).value;
        if (field === 'title') configDraft.title = val;
        if (field === 'termId') configDraft.termId = val;
        if (field === 'dueDate') configDraft.dueDate = val;
        if (field === 'mode') {
          configDraft.mode = val === 'direct_rubric' ? 'direct_rubric' : 'question_test';
          if (configDraft.mode === 'question_test' && (!configDraft.questions || configDraft.questions.length === 0)) {
            const firstCrit = configDraft.criteria?.[0]?.id || 'crit-knowledge';
            configDraft.questions = generateBatchQuestions(5, 2, firstCrit, 1);
          }
          render();
        }
      });
      if (el.getAttribute('data-cat-cfg-field') === 'title') {
        el.addEventListener('input', (e) => {
          if (configDraft) configDraft.title = /** @type {HTMLInputElement} */ (e.target).value;
        });
      }
    });

    rootEl.querySelector('[data-cat-cfg-add-crit]')?.addEventListener('click', () => {
      if (!configDraft) return;
      const presetSel = /** @type {HTMLSelectElement | null} */ (rootEl?.querySelector('[data-cat-cfg-preset]'));
      const key = presetSel?.value || CAT_CRITERION_PRESETS[0].key;
      const newCrit = makeCriterionFromPreset(key);
      configDraft.criteria = [...(configDraft.criteria || []), newCrit];
      render();
    });

    rootEl.querySelectorAll('[data-cat-cfg-remove-crit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!configDraft || (configDraft.criteria || []).length <= 1) return;
        const cid = btn.getAttribute('data-cat-cfg-remove-crit');
        configDraft.criteria = configDraft.criteria.filter((/** @type {any} */ c) => c.id !== cid);
        const fallbackId = configDraft.criteria[0].id;
        if (Array.isArray(configDraft.questions)) {
          configDraft.questions = configDraft.questions.map((/** @type {any} */ q) =>
            q.criterionId === cid ? { ...q, criterionId: fallbackId } : q,
          );
        }
        render();
      });
    });

    rootEl.querySelectorAll('[data-cat-crit-prop]').forEach((el) => {
      el.addEventListener('input', (e) => {
        if (!configDraft) return;
        const raw = el.getAttribute('data-cat-crit-prop') || '';
        const [cid, prop] = raw.split(':');
        const crit = configDraft.criteria?.find((/** @type {any} */ c) => c.id === cid);
        if (!crit) return;
        const val = /** @type {HTMLInputElement} */ (e.target).value;
        if (prop === 'label') crit.label = val;
        if (prop === 'weight') crit.weight = Math.max(1, Number(val) || 1);
      });
    });

    rootEl.querySelectorAll('[data-cat-crit-thresh]').forEach((el) => {
      el.addEventListener('change', (e) => {
        if (!configDraft) return;
        const raw = el.getAttribute('data-cat-crit-thresh') || '';
        const [cid, key] = raw.split(':');
        const crit = configDraft.criteria?.find((/** @type {any} */ c) => c.id === cid);
        if (!crit) return;
        crit.thresholds = crit.thresholds || { l2: 40, l3: 55, l4: 75, l5: 90 };
        crit.thresholds[key] = Number(/** @type {HTMLInputElement} */ (e.target).value);
        crit.thresholds = normalizeThresholds(crit.thresholds);
      });
    });

    rootEl.querySelectorAll('[data-cat-crit-desc]').forEach((el) => {
      el.addEventListener('input', (e) => {
        if (!configDraft) return;
        const raw = el.getAttribute('data-cat-crit-desc') || '';
        const [cid, lvl] = raw.split(':');
        const crit = configDraft.criteria?.find((/** @type {any} */ c) => c.id === cid);
        if (!crit) return;
        crit.descriptors = crit.descriptors || {};
        crit.descriptors[lvl] = /** @type {HTMLInputElement} */ (e.target).value;
      });
    });

    rootEl.querySelector('[data-cat-cfg-add-q]')?.addEventListener('click', () => {
      if (!configDraft) return;
      const existing = Array.isArray(configDraft.questions) ? configDraft.questions : [];
      const fallbackCrit = configDraft.criteria?.[0]?.id || 'crit-knowledge';
      const added = generateBatchQuestions(1, 2, fallbackCrit, existing.length + 1);
      configDraft.questions = [...existing, ...added];
      render();
    });

    rootEl.querySelector('[data-cat-cfg-batch-add]')?.addEventListener('click', () => {
      if (!configDraft) return;
      const countEl = /** @type {HTMLInputElement | null} */ (rootEl?.querySelector('[data-cat-batch-count]'));
      const maxEl = /** @type {HTMLInputElement | null} */ (rootEl?.querySelector('[data-cat-batch-max]'));
      const critEl = /** @type {HTMLSelectElement | null} */ (rootEl?.querySelector('[data-cat-batch-crit]'));
      const existing = Array.isArray(configDraft.questions) ? configDraft.questions : [];
      const added = generateBatchQuestions(
        Number(countEl?.value || 5),
        Number(maxEl?.value || 2),
        critEl?.value || configDraft.criteria?.[0]?.id || 'crit-knowledge',
        existing.length + 1,
      );
      configDraft.questions = [...existing, ...added];
      render();
    });

    rootEl.querySelectorAll('[data-cat-cfg-remove-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!configDraft || (configDraft.questions || []).length <= 1) return;
        const qid = btn.getAttribute('data-cat-cfg-remove-q');
        configDraft.questions = configDraft.questions.filter((/** @type {any} */ q) => q.id !== qid);
        render();
      });
    });

    rootEl.querySelectorAll('[data-cat-q-prop]').forEach((el) => {
      const evt = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evt, (e) => {
        if (!configDraft) return;
        const raw = el.getAttribute('data-cat-q-prop') || '';
        const [qid, prop] = raw.split(':');
        const q = configDraft.questions?.find((/** @type {any} */ item) => item.id === qid);
        if (!q) return;
        const val = /** @type {HTMLInputElement | HTMLSelectElement} */ (e.target).value;
        if (prop === 'label') q.label = val;
        if (prop === 'maxMarks') q.maxMarks = Math.max(0.5, Number(val) || 1);
        if (prop === 'criterionId') q.criterionId = val;
        if (prop === 'topic') q.topic = val;
      });
    });

    rootEl.querySelector('[data-cat-cfg-save]')?.addEventListener('click', async () => {
      if (!classId || !teacherUid || !configDraft) return;
      saving = true;
      clearFeedback();
      render();
      try {
        const saved = await saveCatAssessment({
          classId,
          cat: configDraft,
          updatedByUid: teacherUid,
        });
        if (!saved) return;
        cats = cats.map((c) => (c.catId === saved.catId ? saved : c));
        activeCatId = saved.catId;
        showCatConfig = false;
        configDraft = null;
        statusMessage = `Saved configuration for "${saved.title}".`;
      } catch (/** @type {any} */ err) {
        errorMessage = err?.message || 'Could not save CAT configuration.';
      } finally {
        saving = false;
        render();
      }
    });

    rootEl.querySelector('[data-cat-delete]')?.addEventListener('click', async () => {
      if (!classId || !activeCat) return;
      const targetId = activeCat.catId;
      const targetTitle = activeCat.title;
      saving = true;
      clearFeedback();
      render();
      try {
        await deleteCatAssessment({ classId, catId: targetId });
        cats = cats.filter((c) => c.catId !== targetId);
        delete markbooksByCatId[targetId];
        delete markbookDrafts[targetId];
        dirtyCatIds.delete(targetId);
        activeCatId = cats[0]?.catId || null;
        showCatConfig = false;
        configDraft = null;
        selectedCatStudentUid = null;
        statusMessage = `Deleted "${targetTitle}" markbook.`;
      } catch (/** @type {any} */ err) {
        errorMessage = err?.message || 'Could not delete CAT markbook.';
      } finally {
        saving = false;
        render();
      }
    });

    // Markbook Spreadsheet handlers
    rootEl.querySelector('[data-cat-status-filter]')?.addEventListener('change', (e) => {
      const val = /** @type {HTMLSelectElement} */ (e.target).value;
      catStatusFilter = val === 'marked' || val === 'unmarked' ? val : 'all';
      render();
    });

    rootEl.querySelectorAll('[data-cat-student-status]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        if (!activeCat) return;
        const uid = sel.getAttribute('data-cat-student-status');
        if (!uid) return;
        const entry = getOrCreateStudentMarkEntry(activeCat.catId, uid);
        entry.status = /** @type {HTMLSelectElement} */ (e.target).value;
        dirtyCatIds.add(activeCat.catId);
        render();
      });
    });

    rootEl.querySelectorAll('[data-cat-q-input]').forEach((inputEl) => {
      const input = /** @type {HTMLInputElement} */ (inputEl);
      input.addEventListener('input', () => {
        if (!activeCat) return;
        const uid = input.dataset.studentUid;
        const qid = input.dataset.questionId;
        if (!uid || !qid) return;
        const entry = getOrCreateStudentMarkEntry(activeCat.catId, uid);
        entry.questionMarks = entry.questionMarks || {};
        const raw = input.value.trim();
        if (raw === '') {
          delete entry.questionMarks[qid];
        } else {
          const maxAttr = Number(input.max || 200);
          const num = Number(raw);
          if (Number.isFinite(num)) {
            entry.questionMarks[qid] = Math.max(0, Math.min(maxAttr, num));
            if (entry.status === 'unmarked') {
              entry.status = 'marked';
            }
          }
        }
        dirtyCatIds.add(activeCat.catId);
        syncStudentCatRowDom(activeCat, uid);
      });

      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const rIdx = Number(input.dataset.rowIdx || 0);
        const cIdx = Number(input.dataset.colIdx || 0);
        const nextRow = e.key === 'ArrowUp' ? rIdx - 1 : rIdx + 1;
        const target = /** @type {HTMLInputElement | null} */ (
          rootEl?.querySelector(`[data-cat-q-input][data-row-idx="${nextRow}"][data-col-idx="${cIdx}"]`)
        );
        if (target && !target.disabled) {
          target.focus();
          target.select();
        }
      });

      input.addEventListener('paste', (e) => {
        if (!activeCat) return;
        const text = e.clipboardData?.getData('text/plain') || '';
        if (!text.includes('\t') && !text.includes('\n')) return;
        e.preventDefault();
        const startRow = Number(input.dataset.rowIdx || 0);
        const startCol = Number(input.dataset.colIdx || 0);
        const lines = text.replace(/\r/g, '').split('\n').filter((line) => line.length > 0);
        lines.forEach((line, rOffset) => {
          const cols = line.split('\t');
          cols.forEach((cellVal, cOffset) => {
            const targetInput = /** @type {HTMLInputElement | null} */ (
              rootEl?.querySelector(
                `[data-cat-q-input][data-row-idx="${startRow + rOffset}"][data-col-idx="${startCol + cOffset}"]`,
              )
            );
            if (!targetInput || targetInput.disabled) return;
            const uid = targetInput.dataset.studentUid;
            const qid = targetInput.dataset.questionId;
            if (!uid || !qid) return;
            const entry = getOrCreateStudentMarkEntry(activeCat.catId, uid);
            entry.questionMarks = entry.questionMarks || {};
            const cleaned = cellVal.trim();
            if (cleaned === '') {
              delete entry.questionMarks[qid];
            } else {
              const num = Number(cleaned);
              if (Number.isFinite(num)) {
                const maxAttr = Number(targetInput.max || 200);
                entry.questionMarks[qid] = Math.max(0, Math.min(maxAttr, num));
                if (entry.status === 'unmarked') entry.status = 'marked';
              }
            }
          });
        });
        dirtyCatIds.add(activeCat.catId);
        render();
      });
    });

    rootEl.querySelectorAll('[data-cat-crit-override]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        if (!activeCat) return;
        const raw = sel.getAttribute('data-cat-crit-override') || '';
        const [uid, cid] = raw.split(':');
        if (!uid || !cid) return;
        const entry = getOrCreateStudentMarkEntry(activeCat.catId, uid);
        entry.criterionLevels = entry.criterionLevels || {};
        const val = /** @type {HTMLSelectElement} */ (e.target).value;
        const lvl = normalizeCompassLevel(val);
        if (lvl === null) {
          delete entry.criterionLevels[cid];
        } else {
          entry.criterionLevels[cid] = lvl;
          if (entry.status === 'unmarked') entry.status = 'marked';
        }
        dirtyCatIds.add(activeCat.catId);
        render();
      });
    });

    rootEl.querySelectorAll('[data-cat-overall-override]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        if (!activeCat) return;
        const uid = sel.getAttribute('data-cat-overall-override');
        if (!uid) return;
        const entry = getOrCreateStudentMarkEntry(activeCat.catId, uid);
        const val = /** @type {HTMLSelectElement} */ (e.target).value;
        entry.overallOverride = normalizeCompassLevel(val);
        if (entry.overallOverride !== null && entry.status === 'unmarked') {
          entry.status = 'marked';
        }
        dirtyCatIds.add(activeCat.catId);
        render();
      });
    });

    rootEl.querySelectorAll('[data-cat-open-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-cat-open-comment');
        if (!uid) return;
        selectedCatStudentUid = selectedCatStudentUid === uid ? null : uid;
        copiedCommentUid = null;
        render();
      });
    });

    rootEl.querySelector('[data-cat-close-comment]')?.addEventListener('click', () => {
      selectedCatStudentUid = null;
      copiedCommentUid = null;
      render();
    });

    rootEl.querySelectorAll('[data-cat-nav-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!selectedCatStudentUid) return;
        const dir = btn.getAttribute('data-cat-nav-student');
        const idx = computedCatRows.findIndex((r) => r.uid === selectedCatStudentUid);
        if (idx < 0) return;
        const nextIdx = dir === 'prev' ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < computedCatRows.length) {
          selectedCatStudentUid = computedCatRows[nextIdx].uid;
          copiedCommentUid = null;
          render();
        }
      });
    });

    // Comment Studio template toggles
    rootEl.querySelector('[data-cat-tpl-pct]')?.addEventListener('change', (e) => {
      if (!activeCat) return;
      activeCat.commentTemplate = activeCat.commentTemplate || {};
      activeCat.commentTemplate.includePercentage = Boolean(/** @type {HTMLInputElement} */ (e.target).checked);
    });
    rootEl.querySelector('[data-cat-tpl-topics]')?.addEventListener('change', (e) => {
      if (!activeCat) return;
      activeCat.commentTemplate = activeCat.commentTemplate || {};
      activeCat.commentTemplate.includeQuestionTopics = Boolean(/** @type {HTMLInputElement} */ (e.target).checked);
    });
    rootEl.querySelector('[data-cat-tpl-verbosity]')?.addEventListener('change', (e) => {
      if (!activeCat) return;
      activeCat.commentTemplate = activeCat.commentTemplate || {};
      activeCat.commentTemplate.verbosity =
        /** @type {HTMLSelectElement} */ (e.target).value === 'concise' ? 'concise' : 'standard';
    });

    rootEl.querySelector('[data-cat-gen-comment]')?.addEventListener('click', () => {
      if (!activeCat || !selectedCatStudentUid) return;
      const row = computedCatRows.find((r) => r.uid === selectedCatStudentUid);
      if (!row) return;
      const entry = getOrCreateStudentMarkEntry(activeCat.catId, row.uid);
      const freshEvaluation = computeStudentCatEvaluation(activeCat, entry);
      const tpl = activeCat.commentTemplate || {};
      entry.compassComment = generateCompassComment({
        studentName: row.studentName,
        cat: activeCat,
        evaluation: freshEvaluation,
        includePercentage: tpl.includePercentage !== false,
        includeQuestionTopics: tpl.includeQuestionTopics !== false,
        verbosity: tpl.verbosity === 'concise' ? 'concise' : 'standard',
      });
      dirtyCatIds.add(activeCat.catId);
      render();
    });

    rootEl.querySelector('[data-cat-batch-comments]')?.addEventListener('click', () => {
      if (!activeCat) return;
      const tpl = activeCat.commentTemplate || {};
      let generated = 0;
      for (const row of computedCatRows) {
        const entry = getOrCreateStudentMarkEntry(activeCat.catId, row.uid);
        const freshEvaluation = computeStudentCatEvaluation(activeCat, entry);
        if (freshEvaluation.status === 'unmarked') continue;
        if (!String(entry.compassComment || '').trim()) {
          entry.compassComment = generateCompassComment({
            studentName: row.studentName,
            cat: activeCat,
            evaluation: freshEvaluation,
            includePercentage: tpl.includePercentage !== false,
            includeQuestionTopics: tpl.includeQuestionTopics !== false,
            verbosity: tpl.verbosity === 'concise' ? 'concise' : 'standard',
          });
          generated += 1;
        }
      }
      if (generated > 0) {
        dirtyCatIds.add(activeCat.catId);
        statusMessage = `Generated Compass draft comment(s) for ${generated} marked student${generated === 1 ? '' : 's'}. Click Save Marks to persist.`;
      } else {
        statusMessage = 'All marked students already have Compass comments (or no students are marked yet).';
      }
      render();
    });

    rootEl.querySelector('[data-cat-comment-text]')?.addEventListener('input', (e) => {
      if (!activeCat || !selectedCatStudentUid) return;
      const entry = getOrCreateStudentMarkEntry(activeCat.catId, selectedCatStudentUid);
      entry.compassComment = /** @type {HTMLTextAreaElement} */ (e.target).value;
      dirtyCatIds.add(activeCat.catId);
    });

    rootEl.querySelector('[data-cat-teacher-note]')?.addEventListener('input', (e) => {
      if (!activeCat || !selectedCatStudentUid) return;
      const entry = getOrCreateStudentMarkEntry(activeCat.catId, selectedCatStudentUid);
      entry.teacherNote = /** @type {HTMLInputElement} */ (e.target).value;
      dirtyCatIds.add(activeCat.catId);
    });

    rootEl.querySelector('[data-cat-finalised]')?.addEventListener('change', (e) => {
      if (!activeCat || !selectedCatStudentUid) return;
      const entry = getOrCreateStudentMarkEntry(activeCat.catId, selectedCatStudentUid);
      entry.finalised = Boolean(/** @type {HTMLInputElement} */ (e.target).checked);
      dirtyCatIds.add(activeCat.catId);
    });

    rootEl.querySelector('[data-cat-copy-comment]')?.addEventListener('click', async () => {
      if (!activeCat || !selectedCatStudentUid) return;
      const entry = getOrCreateStudentMarkEntry(activeCat.catId, selectedCatStudentUid);
      const text = String(entry.compassComment || '').trim();
      if (!text) return;
      await copyTextToClipboard(text);
      copiedCommentUid = selectedCatStudentUid;
      statusMessage = 'Copied Compass comment to clipboard.';
      render();
    });

    rootEl.querySelectorAll('[data-cat-save-markbook]').forEach((btn) => {
      btn.addEventListener('click', () => handleSaveMarkbook(activeCat));
    });

    rootEl.querySelector('[data-cat-export-csv]')?.addEventListener('click', () => {
      if (!activeCat) return;
      const csv = buildCatCompassCsv({
        className: className || 'Class',
        cat: activeCat,
        rows: computedCatRows,
      });
      const catSlug = String(activeCat.title || 'cat').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      triggerCsvDownload(`${getClassSlug()}-${catSlug || 'cat'}-compass.csv`, csv);
      statusMessage = `Exported Compass marks & comments CSV for "${activeCat.title}".`;
      render();
    });

    // 5x5 Mid-Semester Behaviour Reports Tab handlers (preserved intact)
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
        rows: computedBehaviourRows.map((r) => ({
          studentName: r.studentName,
          studentEmail: r.studentEmail,
          logsCount: r.rollup.presentCount,
          absentCount: r.rollup.absentCount,
          ratings: r.ratings,
          finalised: r.finalised,
          comment: r.comment,
        })),
      });
      triggerCsvDownload(`${getClassSlug()}-${periodId}-reports.csv`, csv);
      statusMessage = `Exported ${computedBehaviourRows.length} student report row(s) for ${getPeriodLabel()}.`;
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
      const row = computedBehaviourRows.find((r) => r.uid === selectedStudentUid);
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
          computedBehaviourRows.find((r) => r.uid === selectedStudentUid)?.studentName || 'student';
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
        selectedOverviewStudentUid = null;
        selectedCatStudentUid = null;
        activeCatId = null;
        showCatConfig = false;
        configDraft = null;
        showCustomCatForm = false;
        markbooksByCatId = {};
        markbookDrafts = {};
        dirtyCatIds = new Set();
        cats = [];
        formativeOverview = { tests: [], byTestId: {} };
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
