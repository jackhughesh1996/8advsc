import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { LESSONS as ELEMENTS_LESSONS } from '../elements-and-compounds/assets/lessons.js';
import {
  DEFAULT_TIMELINE_SCHOOL_YEAR,
  MISSED_REASONS,
  WEEKDAYS,
  create08Advsca2027Preset,
  createDefaultYearlyTimelinePlan,
  parseOutlineTextToDraftSeed,
  parseSocKeyDatesCsv,
} from './timeline-seed.js';
import {
  formatTimelineDateKey,
  getMelbourneTodayKey,
  projectClassTimeline,
} from './timeline-engine.js';
import {
  loadClassTimelineNotes,
  loadClassTimelinePlan,
  saveClassTimelineNotes,
  saveClassTimelinePlan,
} from './timeline-service.js';
import {
  SOC_REPORT_CRITERIA,
  SOC_REPORT_LEVELS,
  getReportLevelMeta,
  getRubricDescriptor,
  normalizeReportLevel,
  sanitizeLessonLogId,
} from './reporting-rubric.js';
import {
  deleteLessonObservationLog,
  loadClassLessonLogs,
  saveLessonObservationLog,
} from './lesson-observations-service.js';
import {
  getTeacherAssignmentState,
  makeCatalogKey,
  renderTeacherAssignmentsListInner,
} from './my-classes-teacher-views.js';
import { LIVE_UNITS } from './course.js';
import { makeAssignmentId } from './pilot-service.js';
import { formatMelbourneDateTime, parseMelbourneInputValue, toDateValue } from './pilot-time.js';

const SAMPLE_PASTE_OUTLINE = `Unit 1: Elements & Compounds (Term 1)
- L1: What is an Element? (1p)
- L2: Inside the Atom & Fundamental Forces (2p)
- L3: Where Elements Come From (1p)
- L4: Radiation: Alpha, Beta & Gamma Decay (2p)
- L5: Nuclear Fission & Fusion (1p)
- L6: Half-life & Random Decay (2p)
- L7: Trends in the Periodic Table (1p)
- L8: Chemical Bonding & Basic Formulas (2p)
- L9: Physical vs Chemical Change & Equations (2p)
- Chemistry Revision & Practice Review (2p)
- CAT 1: Elements, Compounds & Reactions Test [pinned: 2027-03-23]
Buffer: 6 periods

Unit 2: Cells (Term 2)
- L1: Living Things, MRS GREN & Unicellular Organisms (2p)
- L2: Microscopes, Scale & Wet Mount Prac (2p)
- CAT 2: Microscopic Cell Adventure Project (3p) [pinned: 2027-05-04]
Buffer: 3 periods`;

function getReasonLabel(reasonId) {
  return MISSED_REASONS.find((r) => r.id === reasonId)?.label || 'Class missed';
}

function getAutoCancelLabel(category) {
  switch (category) {
    case 'camp':
      return 'Auto-Cancelled · Year 8 Camp';
    case 'whole-school-event':
      return 'Auto-Cancelled · Whole school event';
    case 'exam-period':
      return 'Auto-Cancelled · Exam period';
    default:
      return 'Auto-Cancelled · Non-school day';
  }
}

function getKindLabel(kind) {
  switch (kind) {
    case 'assessment':
      return 'Assessment / CAT';
    case 'practical':
      return 'Practical / Lab';
    case 'revision':
      return 'Revision';
    default:
      return 'Lesson';
  }
}

export function createTeacherTimelineController() {
  let rootEl = null;
  let classId = null;
  let className = '';
  let teacherUid = null;
  let assignments = [];
  let rosterMemberships = [];
  let catalog = { publicLessons: [], privateLessons: [] };
  let lessonLogs = [];
  let onAssignResource = null;
  let onBulkSaveVisibility = null;
  let onUpdateAssignment = null;
  let onWithdrawAssignment = null;
  let onLessonLogsChanged = null;
  let onDrawerChange = null;
  let planExists = false;
  let plan = null;
  let notesByItemId = {};
  let loading = false;
  let saving = false;
  let statusMessage = '';
  let errorMessage = '';

  // UI view state
  let termFilter = 'all';
  let unitFilter = 'all';
  let searchQuery = '';
  let activeDrawer = null; // null | 'timetable' | 'paste' | 'add-item' | 'releases' | 'preset-confirm' | 'reset-confirm'
  let addItemPrefill = { unitId: null, kind: 'lesson', periodsNeeded: 1, slotDate: '' };
  let pendingMissedSlot = null; // { slotKey, date, periodLabel, weight }
  let editingNoteItemId = null;
  let editingItemId = null;
  let pasteDraftText = '';
  let pastePreview = null;
  let csvKeyDatesDraft = '';

  // Releases drawer state
  let releasesMode = 'individual'; // 'individual' | 'bulk'
  let bulkDraftChecked = null; // Map<string, boolean> keyed by `${unitId}:${lessonId}`
  let assignDraft = { resourceKey: '', classTitle: '', scheduleMode: 'immediate', releaseAt: '' };
  let editingAssignmentId = null;
  let lessonFilter = 'all';
  let lessonSearch = '';

  // End-of-lesson behaviour logging state
  let activeLogSlotKey = null;
  let logDraft = null;

  function clearFeedback() {
    statusMessage = '';
    errorMessage = '';
  }

  async function persistPlan(nextPlan, okMsg = 'Timeline saved.') {
    if (!classId || !teacherUid) return;
    saving = true;
    clearFeedback();
    render();
    try {
      const saved = await saveClassTimelinePlan({
        classId,
        plan: nextPlan,
        updatedByUid: teacherUid,
      });
      plan = saved.plan;
      planExists = true;
      statusMessage = okMsg;
    } catch (err) {
      errorMessage = err?.message || 'Could not save timeline changes.';
    } finally {
      saving = false;
      render();
    }
  }

  async function persistNotes(nextNotes, okMsg = 'Teacher note saved.') {
    if (!classId || !teacherUid) return;
    saving = true;
    clearFeedback();
    render();
    try {
      notesByItemId = await saveClassTimelineNotes({
        classId,
        notesByItemId: nextNotes,
        updatedByUid: teacherUid,
      });
      statusMessage = okMsg;
    } catch (err) {
      errorMessage = err?.message || 'Could not save teacher note.';
    } finally {
      saving = false;
      render();
    }
  }

  async function refresh(forceRefresh = true) {
    if (!classId) return;
    loading = true;
    errorMessage = '';
    render();
    try {
      const [planRes, notesRes, logsRes] = await Promise.all([
        loadClassTimelinePlan(classId, { forceRefresh }),
        loadClassTimelineNotes(classId, { forceRefresh }),
        loadClassLessonLogs(classId, { forceRefresh }).catch(() => []),
      ]);
      planExists = Boolean(planRes.exists);
      plan = planRes.plan;
      notesByItemId = notesRes || {};
      lessonLogs = Array.isArray(logsRes) ? logsRes : [];
      onLessonLogsChanged?.(lessonLogs);

      if (planRes.upgradedFromLegacyPreset && teacherUid) {
        try {
          const saved = await saveClassTimelinePlan({
            classId,
            plan: planRes.plan,
            updatedByUid: teacherUid,
          });
          plan = saved.plan;
          planExists = true;
          statusMessage = 'Auto-upgraded class timeline to the 2027 1-period pacing & updated Elements & Compounds sequence.';
        } catch {
          // Keep upgraded in-memory projection visible if write permissions or network defer
        }
      }
    } catch (err) {
      errorMessage = err?.message || 'Unable to load yearly timeline.';
      if (!plan) {
        plan = createDefaultYearlyTimelinePlan({ classId });
      }
    } finally {
      loading = false;
      render();
    }
  }

  function getAllCatalogItems() {
    return [
      ...(Array.isArray(catalog?.publicLessons) ? catalog.publicLessons : []),
      ...(Array.isArray(catalog?.privateLessons) ? catalog.privateLessons : []),
    ];
  }

  function syncAssignDraftDefault() {
    const allRes = getAllCatalogItems();
    if (allRes.length === 0) return;
    if (!assignDraft.resourceKey || !allRes.some((r) => makeCatalogKey(r) === assignDraft.resourceKey)) {
      assignDraft.resourceKey = makeCatalogKey(allRes[0]);
      assignDraft.classTitle = allRes[0].canonicalTitle || '';
    }
  }

  function getReleasesUiSlice() {
    return {
      classAssignments: assignments,
      teacherLessonFilter: lessonFilter,
      teacherLessonSearch: lessonSearch,
      editingAssignmentId,
    };
  }

  function getBulkChecklistRows() {
    const byId = new Map(
      assignments.map((entry) => [entry.assignmentId || entry.id, entry]),
    );
    const liveUnits = Array.isArray(LIVE_UNITS) ? LIVE_UNITS.filter((u) => u && u.status !== 'fixture') : [];
    const groups = [];
    const flatRows = [];
    for (const unit of liveUnits) {
      const lessons = (unit.lessons || []).filter((lesson) => lesson.status === 'published');
      if (!lessons.length) continue;
      const unitRows = [];
      for (const lesson of lessons) {
        const assignment = byId.get(makeAssignmentId(unit.id, lesson.id)) || null;
        const key = `${unit.id}:${lesson.id}`;
        const initial = assignment?.status === 'active';
        const checked = bulkDraftChecked instanceof Map && bulkDraftChecked.has(key)
          ? Boolean(bulkDraftChecked.get(key))
          : initial;
        const releaseDate = toDateValue(assignment?.releaseAt);
        const scheduledNote =
          releaseDate && releaseDate.getTime() > Date.now()
            ? `Scheduled for ${formatMelbourneDateTime(releaseDate)}`
            : '';
        const row = {
          key,
          lesson,
          initial,
          checked,
          existing: Boolean(assignment),
          scheduledNote,
          resource: {
            visibility: 'public',
            unitId: unit.id,
            resourceId: lesson.id,
            canonicalTitle: lesson.title,
          },
        };
        unitRows.push(row);
        flatRows.push(row);
      }
      groups.push({ unit, rows: unitRows });
    }
    return { groups, flatRows };
  }

  function getBulkPendingChanges(flatRows) {
    return flatRows.filter((row) => row.checked !== row.initial);
  }

  function renderBulkReleasesBody() {
    const { groups, flatRows } = getBulkChecklistRows();
    const pending = getBulkPendingChanges(flatRows);
    const statusText = pending.length === 0
      ? 'Tick lessons to show them to this class, or untick to hide them. Existing scheduled release times are preserved.'
      : `${pending.length} unsaved ${pending.length === 1 ? 'change' : 'changes'}`;

    return `
      <div class="tl-bulk-releases" data-tl-bulk-panel>
        <div class="sn-filter-row" style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px;">
          <p class="tl-muted-hint" role="status" data-tl-bulk-status style="margin: 0;">${escapeHtml(statusText)}</p>
          <div class="tl-drawer-actions" style="margin: 0;">
            <button type="button" class="btn btn-secondary btn-sm" data-tl-bulk-all ${saving || flatRows.length === 0 ? 'disabled' : ''}>Check all</button>
            <button type="button" class="btn btn-secondary btn-sm" data-tl-bulk-none ${saving || flatRows.length === 0 ? 'disabled' : ''}>Uncheck all</button>
          </div>
        </div>
        ${
          groups.length === 0
            ? '<p class="tl-muted-hint">There are no published course lessons available yet.</p>'
            : `
              <div class="class-lesson-checklist" style="padding: 0; max-height: 360px;">
                ${groups
                  .map(
                    ({ unit, rows }) => `
                      <fieldset>
                        <legend>${escapeHtml(unit.title)}</legend>
                        ${rows
                          .map(
                            (row) => `
                              <label>
                                <input
                                  type="checkbox"
                                  data-tl-bulk-check="${escapeHtml(row.key)}"
                                  ${row.checked ? 'checked' : ''}
                                  ${saving ? 'disabled' : ''}
                                />
                                <span>
                                  ${escapeHtml(`${row.lesson.number}. ${row.lesson.title}`)}
                                  ${row.scheduledNote ? `<small>${escapeHtml(row.scheduledNote)}</small>` : ''}
                                </span>
                              </label>
                            `,
                          )
                          .join('')}
                      </fieldset>
                    `,
                  )
                  .join('')}
              </div>
            `
        }
        <div class="tl-drawer-actions" style="margin-top: 12px; justify-content: flex-end;">
          <button
            type="button"
            class="btn btn-primary btn-sm"
            data-tl-bulk-save
            ${saving || pending.length === 0 ? 'disabled' : ''}
          >Save changes${pending.length > 0 ? ` (${pending.length})` : ''}</button>
        </div>
      </div>
    `;
  }

  function renderReleasesDrawer() {
    if (activeDrawer !== 'releases') return '';
    syncAssignDraftDefault();
    const publicLessons = Array.isArray(catalog?.publicLessons) ? catalog.publicLessons : [];
    const privateLessons = Array.isArray(catalog?.privateLessons) ? catalog.privateLessons : [];
    const isSched = assignDraft.scheduleMode === 'scheduled';
    const isBulk = releasesMode === 'bulk';
    const counts = {
      all: assignments.length,
      active: assignments.filter((a) => getTeacherAssignmentState(a) === 'active').length,
      scheduled: assignments.filter((a) => getTeacherAssignmentState(a) === 'scheduled').length,
      withdrawn: assignments.filter((a) => getTeacherAssignmentState(a) === 'withdrawn').length,
    };

    return `
      <section class="tl-drawer tl-releases-drawer" aria-label="Manage class lesson releases">
        <div class="tl-drawer-head">
          <div>
            <h3>Manage Class Releases</h3>
            <p>Assign public or private lesson slideshows to this class, schedule Australia/Melbourne release times, or toggle visibility in bulk.</p>
          </div>
          <div class="tl-drawer-actions">
            <span class="meta-line mono tabular-nums" data-teacher-assign-count>${assignments.length} assigned</span>
            <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Close</button>
          </div>
        </div>
        <div class="tl-drawer-body">
          <div class="tl-term-tabs" role="tablist" aria-label="Release management mode" style="margin-bottom: 12px;">
            <button
              type="button"
              role="tab"
              class="tl-term-tab ${!isBulk ? 'is-active' : ''}"
              data-releases-mode="individual"
              aria-selected="${!isBulk ? 'true' : 'false'}"
            >Assign &amp; Schedule</button>
            <button
              type="button"
              role="tab"
              class="tl-term-tab ${isBulk ? 'is-active' : ''}"
              data-releases-mode="bulk"
              aria-selected="${isBulk ? 'true' : 'false'}"
            >Quick Bulk Toggle</button>
          </div>

          ${
            isBulk
              ? renderBulkReleasesBody()
              : `
                <div class="pilot-subpanel">
                  <form class="pilot-form" id="assign-resource-form">
                    <div class="pilot-form-inline" style="width: 100%;">
                      <div class="pilot-field" style="flex: 1 1 240px;">
                        <label for="catalog-resource-select">Master resource</label>
                        <select class="select-field" id="catalog-resource-select" name="resourceKey" required>
                          ${
                            publicLessons.length > 0
                              ? `<optgroup label="Public Course Lessons">
                                  ${publicLessons
                                    .map((r) => {
                                      const k = makeCatalogKey(r);
                                      return `<option value="${escapeHtml(k)}" ${assignDraft.resourceKey === k ? 'selected' : ''}>[Public] L${escapeHtml(r.lessonNumber)}: ${escapeHtml(r.canonicalTitle)}</option>`;
                                    })
                                    .join('')}
                                </optgroup>`
                              : ''
                          }
                          ${
                            privateLessons.length > 0
                              ? `<optgroup label="Private Class Resources">
                                  ${privateLessons
                                    .map((r) => {
                                      const k = makeCatalogKey(r);
                                      return `<option value="${escapeHtml(k)}" ${assignDraft.resourceKey === k ? 'selected' : ''}>[Private] ${escapeHtml(r.lessonNumber)}: ${escapeHtml(r.canonicalTitle)}</option>`;
                                    })
                                    .join('')}
                                </optgroup>`
                              : ''
                          }
                        </select>
                      </div>
                      <div class="pilot-field" style="flex: 1 1 220px;">
                        <label for="assign-class-title">Class-facing title</label>
                        <input class="input-field" id="assign-class-title" name="classTitle" type="text" required maxlength="160" value="${escapeHtml(assignDraft.classTitle)}" />
                      </div>
                    </div>
                    <div class="pilot-form-inline" style="width: 100%; margin-top: 10px;">
                      <div class="pilot-field" style="flex: 0 1 210px;">
                        <label for="assign-schedule-mode">Release timing</label>
                        <select class="select-field" id="assign-schedule-mode" name="scheduleMode">
                          <option value="immediate" ${!isSched ? 'selected' : ''}>Available immediately</option>
                          <option value="scheduled" ${isSched ? 'selected' : ''}>Scheduled (Australia/Melbourne)</option>
                        </select>
                      </div>
                      <div class="pilot-field" id="assign-release-dt-field" style="flex: 1 1 230px;" ${isSched ? '' : 'hidden'}>
                        <label for="assign-release-dt">Release date &amp; time (Melbourne)</label>
                        <input class="input-field" id="assign-release-dt" name="releaseAt" type="datetime-local" value="${escapeHtml(assignDraft.releaseAt)}" ${isSched ? 'required' : ''} />
                      </div>
                      <div style="margin-left: auto;">
                        <button type="submit" class="btn btn-primary btn-sm" ${saving ? 'disabled' : ''}>Save Assignment</button>
                      </div>
                    </div>
                  </form>
                </div>

                <div class="sn-filter-row" style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;">
                  <div class="sn-filter-pills" role="group" aria-label="Filter released assignments">
                    ${[
                      ['all', `All (${counts.all})`],
                      ['active', `Active (${counts.active})`],
                      ['scheduled', `Scheduled (${counts.scheduled})`],
                      ['withdrawn', `Withdrawn (${counts.withdrawn})`],
                    ]
                      .map(
                        ([key, label]) => `
                          <button
                            type="button"
                            class="sn-filter-pill ${lessonFilter === key ? 'is-active' : ''}"
                            data-teacher-lesson-filter="${key}"
                            aria-pressed="${lessonFilter === key ? 'true' : 'false'}"
                          >${label}</button>
                        `,
                      )
                      .join('')}
                  </div>
                  <input
                    type="search"
                    id="teacher-lesson-search"
                    class="input-field input-field-sm"
                    style="max-width: 260px;"
                    value="${escapeHtml(lessonSearch)}"
                    placeholder="Search released lessons…"
                    aria-label="Search released lessons"
                  />
                </div>

                <div id="teacher-assignments-list">
                  ${renderTeacherAssignmentsListInner(getReleasesUiSlice())}
                </div>
              `
          }
        </div>
      </section>
    `;
  }

  function buildInitialLogDraft(row, existingLog) {
    const activeStudents = rosterMemberships.filter((m) => m.status === 'active' && m.studentUid);
    const baselineLevel = normalizeReportLevel(existingLog?.baselineLevel) || 3;
    const entries = {};
    if (existingLog?.entries && typeof existingLog.entries === 'object') {
      for (const [uid, val] of Object.entries(existingLog.entries)) {
        entries[uid] = {
          absent: Boolean(val?.absent),
          note: String(val?.note || ''),
          highExpectations: normalizeReportLevel(val?.highExpectations),
          respect: normalizeReportLevel(val?.respect),
          responsibility: normalizeReportLevel(val?.responsibility),
          resilience: normalizeReportLevel(val?.resilience),
          teamwork: normalizeReportLevel(val?.teamwork),
        };
      }
    }
    for (const member of activeStudents) {
      if (!entries[member.studentUid]) {
        entries[member.studentUid] = {
          absent: false,
          note: '',
          highExpectations: null,
          respect: null,
          responsibility: null,
          resilience: null,
          teamwork: null,
        };
      }
    }
    return {
      logId: existingLog?.logId || sanitizeLessonLogId(row.slotKey),
      slotKey: row.slotKey,
      date: existingLog?.date || row.date,
      termId: existingLog?.termId || row.termId || 't1',
      unitId: existingLog?.unitId || row.unitId || '',
      itemId: existingLog?.itemId || row.item?.id || '',
      lessonTitle: row.effectiveTitle || existingLog?.lessonTitle || 'Class session',
      baselineLevel,
      classNote: String(existingLog?.classNote || ''),
      entries,
      exists: Boolean(existingLog),
    };
  }

  function renderInlineLogDrawer(row) {
    if (activeLogSlotKey !== row.slotKey || !logDraft) return '';
    const activeStudents = rosterMemberships.filter((m) => m.status === 'active' && m.studentUid);
    const extraUids = Object.keys(logDraft.entries || {}).filter(
      (uid) => !activeStudents.some((m) => m.studentUid === uid),
    );
    const studentsList = [
      ...activeStudents.map((m) => ({ uid: m.studentUid, name: m.displayName || m.studentEmail || m.studentUid })),
      ...extraUids.map((uid) => ({ uid, name: uid })),
    ];

    return `
      <div class="tl-log-drawer" data-tl-log-drawer="${escapeHtml(row.slotKey)}" role="region" aria-label="End-of-lesson student behaviour log">
        <div class="tl-log-drawer-head">
          <div>
            <h4>End-of-Lesson Log · ${escapeHtml(logDraft.lessonTitle)}</h4>
            <p class="tl-muted-hint">${escapeHtml(formatTimelineDateKey(logDraft.date, true))} · Strictly private to teachers only (never shown to students).</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-tl-log-close>Cancel</button>
        </div>

        <div class="tl-log-controls">
          <label class="tl-field tl-log-baseline-field">
            <span>Class baseline</span>
            <select class="input-field input-field-sm" data-tl-log-baseline aria-label="Class baseline level">
              ${SOC_REPORT_LEVELS.map(
                (lvl) => `<option value="${lvl.level}" ${logDraft.baselineLevel === lvl.level ? 'selected' : ''}>${escapeHtml(lvl.shortLabel)}</option>`,
              ).join('')}
            </select>
          </label>
          <div class="tl-log-quick-bar">
            <button type="button" class="btn btn-secondary btn-sm" data-tl-log-baseline-good>Set All Present = Good</button>
          </div>
          <label class="tl-field tl-log-classnote-field">
            <span>Class / session note (optional)</span>
            <input
              type="text"
              class="input-field input-field-sm"
              data-tl-log-class-note
              maxlength="600"
              value="${escapeHtml(logDraft.classNote || '')}"
              placeholder="e.g. Lab safety smooth; 10 min finishing practical…"
            />
          </label>
        </div>

        ${
          studentsList.length === 0
            ? '<p class="tl-muted-hint">No active students enrolled in this class yet. Add students under Roster &amp; Invites, or save a class session note below.</p>'
            : `<div class="tl-log-students">
                ${studentsList
                  .map(({ uid, name }) => {
                    const entry = logDraft.entries[uid] || { absent: false, note: '' };
                    const exceptions = [];
                    if (!entry.absent) {
                      for (const crit of SOC_REPORT_CRITERIA) {
                        const explicit = normalizeReportLevel(entry[crit.key]);
                        if (explicit !== null && explicit !== logDraft.baselineLevel) {
                          const meta = getReportLevelMeta(explicit);
                          exceptions.push(`${crit.label} (${explicit} · ${meta?.label || ''}): ${getRubricDescriptor(crit.key, explicit)}`);
                        }
                      }
                    }
                    return `
                      <div class="tl-log-student-card ${entry.absent ? 'is-absent' : ''}" data-tl-log-student="${escapeHtml(uid)}">
                        <div class="tl-log-student-head">
                          <div class="tl-log-student-name">
                            <strong>${escapeHtml(name)}</strong>
                            <span class="tl-log-student-state tl-mono">
                              ${
                                entry.absent
                                  ? 'Absent'
                                  : exceptions.length > 0
                                    ? `${exceptions.length} criterion exception${exceptions.length === 1 ? '' : 's'}`
                                    : `Baseline (${getReportLevelMeta(logDraft.baselineLevel)?.label || 'Good'})`
                              }
                            </span>
                          </div>
                          <button
                            type="button"
                            class="btn btn-ghost btn-sm ${entry.absent ? 'is-active' : ''}"
                            data-tl-log-absent="${escapeHtml(uid)}"
                            aria-pressed="${entry.absent ? 'true' : 'false'}"
                          >${entry.absent ? 'Marked Absent' : 'Absent'}</button>
                        </div>

                        <div class="tl-log-criteria-grid ${entry.absent ? 'is-disabled' : ''}">
                          ${SOC_REPORT_CRITERIA.map((crit) => {
                            const explicit = normalizeReportLevel(entry[crit.key]);
                            const effectiveLvl = entry.absent ? null : (explicit ?? logDraft.baselineLevel);
                            const isOverride = !entry.absent && explicit !== null && explicit !== logDraft.baselineLevel;
                            return `
                              <div class="tl-log-crit-row">
                                <span class="tl-log-crit-label">${escapeHtml(crit.shortLabel)}</span>
                                <div class="tl-log-rubric-btns" role="group" aria-label="${escapeHtml(name)} ${escapeHtml(crit.label)}">
                                  ${SOC_REPORT_LEVELS.map((lvl) => {
                                    const selected = !entry.absent && effectiveLvl === lvl.level;
                                    const desc = getRubricDescriptor(crit.key, lvl.level);
                                    return `
                                      <button
                                        type="button"
                                        class="tl-rubric-btn tl-rubric-lvl-${lvl.level} ${selected ? 'is-selected' : ''} ${selected && isOverride ? 'is-exception' : ''}"
                                        data-tl-log-rate="${escapeHtml(uid)}:${escapeHtml(crit.key)}:${lvl.level}"
                                        title="${escapeHtml(`${crit.label} — ${lvl.level} (${lvl.label}): ${desc}`)}"
                                        aria-pressed="${selected ? 'true' : 'false'}"
                                        ${entry.absent ? 'disabled' : ''}
                                      >${lvl.level}</button>
                                    `;
                                  }).join('')}
                                </div>
                              </div>
                            `;
                          }).join('')}
                        </div>

                        ${
                          exceptions.length > 0
                            ? `<div class="tl-log-exception-readout">${exceptions.map((line) => `<div>${escapeHtml(line)}</div>`).join('')}</div>`
                            : ''
                        }

                        <div class="tl-log-student-note-wrap">
                          <input
                            type="text"
                            class="input-field input-field-sm"
                            data-tl-log-note="${escapeHtml(uid)}"
                            maxlength="400"
                            value="${escapeHtml(entry.note || '')}"
                            placeholder="Optional note for ${escapeHtml(name)} (effort, focus, teamwork)…"
                          />
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }

        <div class="tl-drawer-actions tl-log-drawer-foot">
          <button type="button" class="btn btn-primary btn-sm" data-tl-log-save ${saving ? 'disabled' : ''}>Save Lesson Log</button>
          ${
            logDraft.exists
              ? `<button type="button" class="btn btn-ghost btn-sm danger" data-tl-log-delete="${escapeHtml(logDraft.logId)}" ${saving ? 'disabled' : ''}>Delete Log</button>`
              : ''
          }
          <button type="button" class="btn btn-ghost btn-sm" data-tl-log-close>Cancel</button>
        </div>
      </div>
    `;
  }

  function renderTimetableDrawer() {
    if (activeDrawer !== 'timetable' || !plan) return '';
    const weekdayName = (w) => WEEKDAYS.find((d) => d.weekday === Number(w))?.short || 'Day';
    return `
      <section class="tl-drawer" aria-label="Timetable and 4-term calendar setup">
        <div class="tl-drawer-head">
          <div>
            <h3>Timetable &amp; 4-Term Calendar</h3>
            <p>Configure your 2-week Week A / Week B class meetings, term dates, and non-teaching holidays.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Close</button>
        </div>

        <form id="tl-timetable-form" class="tl-drawer-body">
          <div class="tl-form-row-inline">
            <label class="tl-field">
              <span>School year</span>
              <input class="input-field input-field-sm" type="number" name="schoolYear" min="2024" max="2035" value="${escapeHtml(String(plan.schoolYear))}" />
            </label>
          </div>

          <div class="tl-subsection">
            <h4>4-Term Dates &amp; Starting Cycle</h4>
            <div class="tl-terms-grid">
              ${plan.terms
                .map(
                  (t, idx) => `
                  <div class="tl-term-card">
                    <div class="tl-term-card-title">${escapeHtml(t.name)}</div>
                    <label class="tl-field">
                      <span>Start</span>
                      <input class="input-field input-field-sm" type="date" name="termStart_${idx}" value="${escapeHtml(t.startDate)}" required />
                    </label>
                    <label class="tl-field">
                      <span>End</span>
                      <input class="input-field input-field-sm" type="date" name="termEnd_${idx}" value="${escapeHtml(t.endDate)}" required />
                    </label>
                    <label class="tl-field">
                      <span>Week 1 Cycle</span>
                      <select class="input-field input-field-sm" name="termCycle_${idx}">
                        <option value="A" ${t.startCycle === 'A' ? 'selected' : ''}>Week A</option>
                        <option value="B" ${t.startCycle === 'B' ? 'selected' : ''}>Week B</option>
                      </select>
                    </label>
                  </div>
                `,
                )
                .join('')}
            </div>
          </div>

          <div class="tl-subsection">
            <h4>2-Week Timetable Slots (Week A / Week B)</h4>
            <div class="tl-slots-list">
              ${plan.timetableSlots
                .map(
                  (s) => `
                  <div class="tl-slot-chip-row">
                    <span class="tl-mono">Week ${escapeHtml(s.cycle)}</span>
                    <span>${escapeHtml(weekdayName(s.weekday))}</span>
                    <span>${escapeHtml(s.periodLabel)}</span>
                    <span class="tl-mono">${escapeHtml(s.startTime || '—')}</span>
                    <span>${s.weight === 2 ? 'Double (2p)' : s.weight > 2 ? `${s.weight}p` : 'Single (1p)'}</span>
                    <button type="button" class="text-action danger" data-tl-remove-slot="${escapeHtml(s.id)}" ${plan.timetableSlots.length <= 1 ? 'disabled' : ''}>Remove</button>
                  </div>
                `,
                )
                .join('')}
            </div>
            <div class="tl-inline-adder" id="tl-add-slot-box">
              <select class="input-field input-field-sm" id="tl-new-slot-cycle" aria-label="Cycle week">
                <option value="A">Week A</option>
                <option value="B">Week B</option>
              </select>
              <select class="input-field input-field-sm" id="tl-new-slot-day" aria-label="Weekday">
                ${WEEKDAYS.map((d) => `<option value="${d.weekday}">${d.label}</option>`).join('')}
              </select>
              <input class="input-field input-field-sm" id="tl-new-slot-period" type="text" maxlength="20" placeholder="Period (e.g. P3)" />
              <input class="input-field input-field-sm" id="tl-new-slot-time" type="time" value="09:50" aria-label="Start time" />
              <select class="input-field input-field-sm" id="tl-new-slot-weight" aria-label="Period length">
                <option value="1">Single (1p)</option>
                <option value="2">Double (2p)</option>
              </select>
              <button type="button" class="btn btn-secondary btn-sm" data-tl-add-slot>+ Add Slot</button>
            </div>
          </div>

          <div class="tl-subsection">
            <h4>Public Holidays &amp; Non-Teaching Dates</h4>
            <div class="tl-holidays-list">
              ${
                plan.holidays.length > 0
                  ? plan.holidays
                      .map(
                        (h) => `
                        <div class="tl-holiday-row">
                          <span class="tl-mono">${escapeHtml(formatTimelineDateKey(h.date, true))}</span>
                          <span>${escapeHtml(h.name)}</span>
                          <button type="button" class="text-action danger" data-tl-remove-holiday="${escapeHtml(h.date)}">Remove</button>
                        </div>
                      `,
                      )
                      .join('')
                  : '<p class="tl-muted-hint">No non-teaching dates listed.</p>'
              }
            </div>
            <div class="tl-inline-adder">
              <input class="input-field input-field-sm" id="tl-new-holiday-date" type="date" aria-label="Holiday date" />
              <input class="input-field input-field-sm" id="tl-new-holiday-name" type="text" maxlength="60" placeholder="Holiday / event name" />
              <button type="button" class="btn btn-secondary btn-sm" data-tl-add-holiday>+ Add Date</button>
            </div>
            <div class="tl-subsection" style="margin-top: 0.75rem;">
              <p class="tl-muted-hint">Or paste South Oakleigh Key Dates CSV rows (<code>Term,Week,Date,Day,Week_Note,Event,Category</code>) to refresh term boundaries and non-teaching exclusions:</p>
              <textarea
                class="input-field tl-paste-textarea"
                id="tl-keydates-csv"
                rows="3"
                placeholder="Term 1,2,2027-02-05,Friday,,House Swimming Carnival,&quot;Whole school event, no classes&quot;"
              >${escapeHtml(csvKeyDatesDraft)}</textarea>
              <div class="tl-drawer-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-tl-import-csv>Parse Key Dates CSV</button>
              </div>
            </div>
          </div>

          <div class="tl-drawer-actions">
            <button type="submit" class="btn btn-primary btn-sm" ${saving ? 'disabled' : ''}>Save Timetable &amp; Terms</button>
            <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Cancel</button>
          </div>
        </form>
      </section>
    `;
  }

  function renderPasteDrawer() {
    if (activeDrawer !== 'paste') return '';
    return `
      <section class="tl-drawer" aria-label="Paste last year's lesson outline">
        <div class="tl-drawer-head">
          <div>
            <h3>Paste Last Year's Lesson Outline</h3>
            <p>Paste a rough-draft unit/lesson sequence from last year. Pinned CAT dates stay fixed and each unit gets a calibrated buffer period automatically.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Close</button>
        </div>
        <div class="tl-drawer-body">
          <div class="tl-paste-toolbar">
            <button type="button" class="text-action" data-tl-load-sample>Load example outline</button>
            <span class="tl-muted-hint">Supports headings (<code>Unit 1: ...</code>), period counts <code>(2p)</code>, <code>[pinned: YYYY-MM-DD]</code>, and optional <code>Buffer: 5 periods</code>.</span>
          </div>
          <textarea
            class="input-field tl-paste-textarea"
            id="tl-paste-input"
            rows="9"
            placeholder="Unit 1: Elements & Compounds (Term 1)&#10;- L1: What is an Element? (1p)&#10;- L2: Inside the Atom (2p)&#10;- CAT 1: Elements & Compounds Test [pinned: 2027-03-23]&#10;Buffer: 6 periods"
          >${escapeHtml(pasteDraftText)}</textarea>
          <div class="tl-drawer-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-tl-preview-paste>Preview Parsed Sequence</button>
            ${
              pastePreview && pastePreview.units.length > 0 && pastePreview.items.length > 0
                ? `<button type="button" class="btn btn-primary btn-sm" data-tl-apply-paste ${saving ? 'disabled' : ''}>Apply Draft Sequence (${pastePreview.stats.itemCount} items)</button>`
                : ''
            }
            <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Cancel</button>
          </div>
          ${
            pastePreview
              ? `
                <div class="tl-paste-preview">
                  ${
                    pastePreview.warnings.length > 0
                      ? `<p class="tl-warn-text">${escapeHtml(pastePreview.warnings.join(' '))}</p>`
                      : `
                        <p class="tl-preview-summary">
                          Detected <strong>${pastePreview.stats.unitCount} unit(s)</strong>,
                          <strong>${pastePreview.stats.itemCount} lesson/assessment items</strong> (${pastePreview.stats.totalPeriods}p total),
                          <strong>${pastePreview.stats.assessmentCount} assessment(s)</strong>, and
                          <strong>${pastePreview.stats.totalBufferPeriods} calibrated buffer periods</strong>.
                        </p>
                        <ul class="tl-preview-units">
                          ${pastePreview.units
                            .map((u) => {
                              const count = pastePreview.items.filter((i) => i.unitId === u.id).length;
                              return `<li><strong>${escapeHtml(u.title)}</strong> · ${count} items · Buffer: ${u.bufferPeriods}p</li>`;
                            })
                            .join('')}
                        </ul>
                      `
                  }
                </div>
              `
              : ''
          }
        </div>
      </section>
    `;
  }

  function renderAddItemDrawer() {
    if (activeDrawer !== 'add-item' || !plan) return '';
    const prefillUnitId = addItemPrefill.unitId && plan.units.some((u) => u.id === addItemPrefill.unitId)
      ? addItemPrefill.unitId
      : plan.units[0]?.id || '';
    const prefillKind = addItemPrefill.kind || 'lesson';
    const prefillPeriods = addItemPrefill.periodsNeeded || 1;
    return `
      <section class="tl-drawer" aria-label="Add lesson or pinned assessment">
        <div class="tl-drawer-head">
          <div>
            <h3>${addItemPrefill.slotDate ? `Fill Open Lesson Slot (${escapeHtml(formatTimelineDateKey(addItemPrefill.slotDate))})` : 'Add Lesson or Pinned Assessment'}</h3>
            <p>Regular lessons default to 1 period and insert before unit revision. Pinned CATs/exams lock to their fixed calendar date.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Close</button>
        </div>
        <form id="tl-add-item-form" class="tl-drawer-body tl-add-item-grid">
          <label class="tl-field">
            <span>Unit</span>
            <select class="input-field input-field-sm" name="unitId" required>
              ${plan.units.map((u) => `<option value="${escapeHtml(u.id)}" ${u.id === prefillUnitId ? 'selected' : ''}>${escapeHtml(u.title)}</option>`).join('')}
            </select>
          </label>
          <label class="tl-field">
            <span>Title</span>
            <input class="input-field input-field-sm" type="text" name="title" maxlength="160" required placeholder="e.g. L11: Alloys &amp; Properties of Metals" />
          </label>
          <label class="tl-field">
            <span>Type</span>
            <select class="input-field input-field-sm" name="kind">
              <option value="lesson" ${prefillKind === 'lesson' ? 'selected' : ''}>Lesson</option>
              <option value="practical" ${prefillKind === 'practical' ? 'selected' : ''}>Practical / Lab</option>
              <option value="revision" ${prefillKind === 'revision' ? 'selected' : ''}>Revision</option>
              <option value="assessment" ${prefillKind === 'assessment' ? 'selected' : ''}>Assessment / CAT</option>
            </select>
          </label>
          <label class="tl-field">
            <span>Periods</span>
            <input class="input-field input-field-sm" type="number" name="periodsNeeded" min="1" max="8" value="${prefillPeriods}" required />
          </label>
          <label class="tl-field">
            <span>Pin to fixed date (optional)</span>
            <input class="input-field input-field-sm" type="date" name="pinnedDate" />
          </label>
          <label class="tl-field">
            <span>Link public Chemistry lesson (optional)</span>
            <select class="input-field input-field-sm" name="resourceId">
              <option value="">None (Draft / Custom)</option>
              ${ELEMENTS_LESSONS.map(
                (l) => `<option value="${escapeHtml(l.id)}">L${l.number}: ${escapeHtml(l.title)} (${l.status})</option>`,
              ).join('')}
            </select>
          </label>
          <div class="tl-drawer-actions">
            <button type="submit" class="btn btn-primary btn-sm" ${saving ? 'disabled' : ''}>Add to Timeline</button>
            <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Cancel</button>
          </div>
        </form>
      </section>
    `;
  }

  function renderPresetConfirmDrawer() {
    if (activeDrawer !== 'preset-confirm') return '';
    return `
      <section class="tl-drawer" aria-label="Confirm load 08ADVSCA 2027 preset">
        <div class="tl-drawer-head">
          <div>
            <h3>Load 08ADVSCA 2027 Preset &amp; SOC Key Dates?</h3>
            <p>Applies the 2027 South Oakleigh College 4-term calendar (with Swimming Carnival, Walkathon, Year 8 Camp, Conferences, Exam Weeks, and Public Holidays auto-cancelled inline), your Mon P5 / Tue P3 / Thu P1 / Fri P1 timetable, 4 foundational lessons completed in 2026 Step Up (so L5 starts Term 1), and the 6 pre-exam units: Elements &amp; Compounds, Energy, Electromagnetism, Cells, Body Systems, and Plate Tectonics.</p>
          </div>
          <div class="tl-drawer-actions">
            <button type="button" class="btn btn-primary btn-sm" data-tl-confirm-preset ${saving ? 'disabled' : ''}>Confirm Load Preset</button>
            <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Cancel</button>
          </div>
        </div>
      </section>
    `;
  }

  function renderResetConfirmDrawer() {
    if (activeDrawer !== 'reset-confirm') return '';
    return `
      <section class="tl-drawer tl-drawer-warning" aria-label="Confirm timeline reset">
        <div class="tl-drawer-head">
          <div>
            <h3>Reset Timeline to 08ADVSCA 2027 Baseline?</h3>
            <p>This restores the 2027 Week A/B timetable and SOC Key Dates, keeps the 4 Step-Up lessons marked completed from 2026, clears logged missed classes, and reloads the 6-unit pre-exam sequence.</p>
          </div>
          <div class="tl-drawer-actions">
            <button type="button" class="btn btn-danger btn-sm" data-tl-confirm-reset ${saving ? 'disabled' : ''}>Confirm Reset</button>
            <button type="button" class="btn btn-ghost btn-sm" data-tl-close-drawer>Cancel</button>
          </div>
        </div>
      </section>
    `;
  }

  function render() {
    if (!rootEl) return;
    if (!classId) {
      rootEl.innerHTML = `<div class="tcd-sub-panel"><div class="tcd-empty"><p>Create or select a class to manage its yearly timeline.</p></div></div>`;
      return;
    }

    if (loading && !plan) {
      rootEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading yearly timetable &amp; class timeline…</p></div>`;
      return;
    }

    const activePlan = plan || createDefaultYearlyTimelinePlan({ classId });
    const todayKey = getMelbourneTodayKey();
    const projection = projectClassTimeline({
      plan: activePlan,
      todayKey,
      assignments,
      notesByItemId,
    });

    const curUnit = projection.currentUnitSummary;
    const bufferStatusText = curUnit
      ? curUnit.overflowPeriods > 0
        ? `Overflow +${curUnit.overflowPeriods}p`
        : curUnit.bufferRemaining <= 1 && curUnit.bufferAllocated > 0
          ? 'Tight'
          : 'Healthy'
      : 'Healthy';
    const bufferTone = curUnit
      ? curUnit.overflowPeriods > 0
        ? 'danger'
        : curUnit.bufferRemaining <= 1 && curUnit.bufferAllocated > 0
          ? 'warn'
          : 'ok'
      : 'ok';

    const queryLower = searchQuery.trim().toLowerCase();
    const visibleUnits = projection.unitSummaries.filter((u) => {
      if (unitFilter !== 'all' && u.id !== unitFilter) return false;
      if (termFilter !== 'all') {
        const hasInTerm = projection.rows.some((r) => r.unitId === u.id && r.termId === termFilter);
        if (!hasInTerm) return false;
      }
      return true;
    });

    const logsById = new Map((Array.isArray(lessonLogs) ? lessonLogs : []).map((l) => [l.logId, l]));
    const allCatalogItems = getAllCatalogItems();

    rootEl.innerHTML = `
      <div class="tl-shell" data-teacher-timeline-root>
        <header class="sn-page-head">
          <div class="sn-page-head-copy">
            <div class="kicker">Pacing &amp; Releases · ${escapeHtml(className || 'Class')} · ${escapeHtml(String(activePlan.schoolYear))}</div>
            <h1 class="sn-page-title">Yearly Timeline</h1>
            <p class="sn-page-sub">Week A / Week B schedule across 4 terms. Release lessons to students and log end-of-lesson behaviour notes.</p>
          </div>
          <div class="tl-header-actions">
            ${
              !planExists
                ? `<button type="button" class="btn btn-green btn-sm" data-tl-save-baseline ${saving ? 'disabled' : ''}>Save Draft to Class</button>`
                : ''
            }
            <button type="button" class="btn btn-outline btn-sm" data-tl-open-drawer="releases">Manage Class Releases</button>
            <button type="button" class="btn btn-primary btn-sm" data-tl-open-drawer="add-item">+ Add Lesson / CAT</button>
            <details class="tl-setup-menu" data-tl-setup-menu>
              <summary class="btn btn-outline btn-sm">Calendar Setup &#9662;</summary>
              <div class="tl-setup-menu-panel">
                <button type="button" class="tl-setup-menu-item" data-tl-open-drawer="timetable">Timetable &amp; Terms</button>
                <button type="button" class="tl-setup-menu-item" data-tl-open-drawer="preset-confirm">Load 08ADVSCA 2027 Preset</button>
                <button type="button" class="tl-setup-menu-item" data-tl-open-drawer="paste">Paste Last Year's Outline</button>
                <div class="tl-setup-menu-divider" aria-hidden="true"></div>
                <button type="button" class="tl-setup-menu-item is-danger" data-tl-open-drawer="reset-confirm">Reset Timeline</button>
              </div>
            </details>
          </div>
        </header>

        ${
          statusMessage
            ? `<div class="tl-banner tl-banner-ok" role="status">${escapeHtml(statusMessage)}</div>`
            : ''
        }
        ${
          errorMessage
            ? `<div class="tl-banner tl-banner-danger" role="alert">${escapeHtml(errorMessage)}</div>`
            : ''
        }
        ${
          !planExists
            ? `<div class="tl-banner tl-banner-info">Showing the seeded Year 8 rough-draft timeline (${projection.totalCalendarSlots} scheduled class slots). Any missed-class update or timetable edit saves directly to this class.</div>`
            : ''
        }

        <div class="tcd-desk-kpi-strip tl-kpi-strip">
          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Next Scheduled Class</div>
            <div class="tl-kpi-main">${escapeHtml(projection.nextLessonRow ? projection.nextLessonRow.effectiveTitle : 'Year complete')}</div>
            <div class="tcd-kpi-sub tl-mono">
              ${
                projection.nextLessonRow
                  ? `${escapeHtml(formatTimelineDateKey(projection.nextLessonRow.date))} · ${projection.nextLessonRow.cycle ? `Week ${projection.nextLessonRow.cycle} · ` : ''}${escapeHtml(projection.nextLessonRow.periodLabel)}`
                  : 'All items scheduled'
              }
            </div>
          </div>

          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Active Unit Buffer · ${escapeHtml(bufferStatusText)}</div>
            <div class="sn-kpi-val tl-mono">
              ${curUnit ? `${curUnit.bufferRemaining}<span class="tcd-kpi-slash">/</span><span class="sn-kpi-denom">${curUnit.bufferAllocated}p</span>` : '—'}
            </div>
            <div class="sn-progress-track">
              <div class="sn-progress-fill tl-fill-${bufferTone}" style="width: ${
                curUnit && curUnit.bufferAllocated > 0
                  ? Math.max(0, Math.min(100, Math.round((curUnit.bufferRemaining / curUnit.bufferAllocated) * 100)))
                  : 0
              }%;"></div>
            </div>
            <div class="tcd-kpi-sub">${escapeHtml(curUnit ? curUnit.title : '')}</div>
          </div>

          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Open Lesson Slots</div>
            <div class="sn-kpi-val tl-mono">${projection.totalOpenSlotsCount}</div>
            <div class="tcd-kpi-sub">Pre-exam lessons to fill${projection.postExamOpenCount > 0 ? ` · +${projection.postExamOpenCount} post-exam` : ''}${projection.missedCount > 0 ? ` · ${projection.missedCount} missed` : ''}</div>
          </div>

          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Next Pinned Assessment</div>
            <div class="tl-kpi-main">${escapeHtml(projection.upcomingPinnedCat ? projection.upcomingPinnedCat.effectiveTitle : 'None pinned')}</div>
            <div class="tcd-kpi-sub tl-mono">
              ${
                projection.upcomingPinnedCat
                  ? `${escapeHtml(formatTimelineDateKey(projection.upcomingPinnedCat.date))} · Fixed date`
                  : 'Pin a CAT to lock its date'
              }
            </div>
          </div>
        </div>

        ${
          projection.warnings.length > 0 || projection.unscheduledItems.length > 0
            ? `
              <div class="tl-banner tl-banner-danger" role="alert">
                <strong>Pacing Alert:</strong>
                <ul>
                  ${projection.warnings.map((w) => `<li>${escapeHtml(w.message)}</li>`).join('')}
                  ${projection.unscheduledItems.map((u) => `<li>${escapeHtml(u.item.title)}: ${escapeHtml(u.reason)}</li>`).join('')}
                </ul>
              </div>
            `
            : ''
        }

        ${renderReleasesDrawer()}
        ${renderPresetConfirmDrawer()}
        ${renderTimetableDrawer()}
        ${renderPasteDrawer()}
        ${renderAddItemDrawer()}
        ${renderResetConfirmDrawer()}

        <div class="tl-filter-bar">
          <div class="tl-term-tabs" role="tablist" aria-label="Filter timeline by term">
            <button type="button" class="tl-term-tab ${termFilter === 'all' ? 'is-active' : ''}" data-tl-term="all">All Year</button>
            ${activePlan.terms
              .map(
                (t) => `<button type="button" class="tl-term-tab ${termFilter === t.id ? 'is-active' : ''}" data-tl-term="${escapeHtml(t.id)}">${escapeHtml(t.name)}</button>`,
              )
              .join('')}
          </div>
          <div class="tl-filter-controls">
            <select class="input-field input-field-sm" data-tl-unit-filter aria-label="Filter by unit">
              <option value="all" ${unitFilter === 'all' ? 'selected' : ''}>All Units</option>
              ${projection.unitSummaries
                .map((u) => `<option value="${escapeHtml(u.id)}" ${unitFilter === u.id ? 'selected' : ''}>${escapeHtml(u.title)}</option>`)
                .join('')}
            </select>
            <input
              type="search"
              class="input-field input-field-sm"
              data-tl-search
              value="${escapeHtml(searchQuery)}"
              placeholder="Search lesson, date, or note…"
              aria-label="Search timeline"
            />
            <button type="button" class="btn btn-ghost btn-sm" data-tl-jump-today>Today</button>
          </div>
        </div>

        <div class="tl-units-stack">
          ${visibleUnits
            .map((unit) => {
              const unitRows = projection.rows.filter((r) => {
                if (r.unitId !== unit.id) return false;
                if (termFilter !== 'all' && r.termId !== termFilter) return false;
                if (queryLower) {
                  const hay = [
                    r.effectiveTitle || '',
                    r.date || '',
                    r.periodLabel || '',
                    r.holidayName || '',
                    r.missed?.reason ? getReasonLabel(r.missed.reason) : '',
                    r.missed?.note || '',
                    r.teacherNote || '',
                  ]
                    .join(' ')
                    .toLowerCase();
                  if (!hay.includes(queryLower)) return false;
                }
                return true;
              });

              const unitTone = unit.overflowPeriods > 0 ? 'danger' : unit.bufferRemaining === 0 && unit.bufferAllocated > 0 ? 'warn' : 'ok';

              return `
                <section class="tcd-sub-panel tl-unit-card" data-tl-unit-id="${escapeHtml(unit.id)}">
                  <header class="tl-unit-head">
                    <div class="tl-unit-title-wrap">
                      <h3>${escapeHtml(unit.title)}</h3>
                      <div class="tl-unit-meta tl-mono">
                        ${
                          unit.firstDate
                            ? `${escapeHtml(formatTimelineDateKey(unit.firstDate))} – ${escapeHtml(formatTimelineDateKey(unit.lastDate || unit.firstDate))}`
                            : 'Unscheduled'
                        }
                        · ${unit.plannedPeriods}p planned
                        ${unit.targetPeriods ? ` · ${unit.openPeriods} lessons to fill` : ''}
                        · Buffer ${unit.bufferRemaining}/${unit.bufferAllocated}p remaining
                        ${unit.overflowPeriods > 0 ? ` · <span class="tl-inline-danger">Buffer Overflow +${unit.overflowPeriods}p</span>` : ''}
                      </div>
                      ${unit.bufferNote ? `<p class="tl-unit-buffer-note">${escapeHtml(unit.bufferNote)}</p>` : ''}
                    </div>
                    <div class="tl-unit-buffer-control">
                      <span class="tl-status-text tl-tone-${unitTone}">
                        ${unit.overflowPeriods > 0 ? `Overflow (+${unit.overflowPeriods}p)` : unit.bufferRemaining <= 1 && unit.bufferAllocated > 0 ? 'Buffer Tight' : 'Buffer Healthy'}
                      </span>
                      <label class="tl-buffer-stepper">
                        <span>Target (p):</span>
                        <input
                          type="number"
                          min="0"
                          max="60"
                          class="input-field input-field-sm tl-buffer-input"
                          data-tl-unit-target="${escapeHtml(unit.id)}"
                          value="${unit.targetPeriods ?? ''}"
                          placeholder="Auto"
                          aria-label="Unit target periods for ${escapeHtml(unit.title)}"
                        />
                      </label>
                      <label class="tl-buffer-stepper">
                        <span>Buffer (p):</span>
                        <input
                          type="number"
                          min="0"
                          max="20"
                          class="input-field input-field-sm tl-buffer-input"
                          data-tl-unit-buffer="${escapeHtml(unit.id)}"
                          value="${unit.bufferAllocated}"
                          aria-label="Unit buffer periods for ${escapeHtml(unit.title)}"
                        />
                      </label>
                    </div>
                  </header>

                  ${
                    unit.collisions.length > 0
                      ? `<div class="tl-unit-alert">${unit.collisions.map((c) => `<div>${escapeHtml(c)}</div>`).join('')}</div>`
                      : ''
                  }

                  ${
                    unitRows.length === 0
                      ? `<p class="tl-muted-hint">No scheduled sessions match the current filter in this unit.</p>`
                      : `
                        <div class="tl-rows-list">
                          ${unitRows
                            .map((row) => {
                              const anchorClass = row.isToday ? 'tl-row-today' : row.isUpNext ? 'tl-row-upnext' : '';
                              const isPrior = row.rowType === 'completed-prior';
                              const dateMeta = isPrior
                                ? `${formatTimelineDateKey(row.date, true)} · 2026 Step Up · ${row.weight}p`
                                : `${formatTimelineDateKey(row.date)}${row.cycle ? ` · Week ${row.cycle}` : ''}${row.termWeek ? ` (W${row.termWeek})` : ''} · ${row.periodLabel}${row.startTime ? ` · ${row.startTime}` : ''} · ${row.weight}p`;

                              if (row.rowType === 'auto-cancelled') {
                                return `
                                  <div class="tl-row tl-row-autocancelled" data-tl-slot-key="${escapeHtml(row.slotKey)}">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title tl-struck">Class Auto-Cancelled — ${escapeHtml(row.holidayName || 'School closure')}</span>
                                        <span class="tl-status-text tl-tone-muted">${escapeHtml(getAutoCancelLabel(row.holidayCategory))}</span>
                                      </div>
                                    </div>
                                  </div>
                                `;
                              }

                              if (row.rowType === 'open-slot') {
                                const isMarkingThis = pendingMissedSlot?.slotKey === row.slotKey;
                                return `
                                  <div class="tl-row tl-row-open-slot ${anchorClass}" data-tl-slot-key="${escapeHtml(row.slotKey)}">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title">${escapeHtml(row.effectiveTitle)} — Available 1p teaching slot</span>
                                        <span class="tl-status-text tl-tone-open">Open to fill</span>
                                      </div>
                                      ${isMarkingThis ? renderInlineMissedForm(row) : ''}
                                    </div>
                                    <div class="tl-row-actions">
                                      <button type="button" class="btn btn-secondary btn-sm" data-tl-fill-slot="${escapeHtml(unit.id)}" data-tl-fill-date="${escapeHtml(row.date)}">+ Fill slot</button>
                                      <button type="button" class="btn btn-ghost btn-sm" data-tl-open-missed="${escapeHtml(row.slotKey)}" data-tl-missed-date="${escapeHtml(row.date)}" data-tl-missed-period="${escapeHtml(row.periodLabel)}">Mark Missed</button>
                                    </div>
                                  </div>
                                `;
                              }

                              if (row.rowType === 'missed') {
                                return `
                                  <div class="tl-row tl-row-missed ${anchorClass}" data-tl-slot-key="${escapeHtml(row.slotKey)}">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title tl-struck">Class Missed — ${escapeHtml(getReasonLabel(row.missed?.reason))}</span>
                                        <span class="tl-status-text tl-tone-muted">Missed</span>
                                      </div>
                                      ${row.missed?.note ? `<div class="tl-row-sub">${escapeHtml(row.missed.note)}</div>` : ''}
                                    </div>
                                    <div class="tl-row-actions">
                                      <button type="button" class="btn btn-secondary btn-sm" data-tl-restore-slot="${escapeHtml(row.slotKey)}" ${saving ? 'disabled' : ''}>Restore Class</button>
                                    </div>
                                  </div>
                                `;
                              }

                              if (row.rowType === 'buffer') {
                                const isMarkingThis = pendingMissedSlot?.slotKey === row.slotKey;
                                return `
                                  <div class="tl-row tl-row-buffer ${anchorClass}" data-tl-slot-key="${escapeHtml(row.slotKey)}">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title">Unit Buffer Slot · Revision / Catch-up cushion</span>
                                        <span class="tl-status-text tl-tone-ok">Buffer</span>
                                      </div>
                                      ${isMarkingThis ? renderInlineMissedForm(row) : ''}
                                    </div>
                                    <div class="tl-row-actions">
                                      <button type="button" class="btn btn-ghost btn-sm" data-tl-open-missed="${escapeHtml(row.slotKey)}" data-tl-missed-date="${escapeHtml(row.date)}" data-tl-missed-period="${escapeHtml(row.periodLabel)}">Mark Missed</button>
                                    </div>
                                  </div>
                                `;
                              }

                              const item = row.item;
                              const isPinned = row.rowType === 'pinned';
                              const isEditingNote = editingNoteItemId === item.id;
                              const isEditingItem = editingItemId === item.id;
                              const isMarkingMissed = pendingMissedSlot?.slotKey === row.slotKey;
                              const statusLabel = isPinned
                                ? 'Pinned Assessment · Fixed date'
                                : isPrior
                                  ? 'Completed · 2026 Step Up'
                                  : row.shiftedPastBuffer
                                    ? 'Shifted past buffer'
                                    : row.isUpNext
                                      ? 'Up Next'
                                      : row.isPast
                                        ? 'Completed'
                                        : item.status === 'ready'
                                          ? 'Ready'
                                          : 'Planned (Draft)';
                              const statusTone = isPinned
                                ? 'accent'
                                : isPrior
                                  ? 'ok'
                                  : row.shiftedPastBuffer
                                    ? 'danger'
                                    : row.isUpNext
                                      ? 'accent'
                                      : item.status === 'ready'
                                        ? 'ok'
                                        : 'muted';

                              const slidesHref = row.teacherSlidesHref || row.lessonHref;
                              const planHref = row.planHref || '';
                              const wsHref = row.teacherWorksheetHref || row.worksheetHref;
                              const matchedCatalogRes = item.unitRepoId && item.resourceId
                                ? allCatalogItems.find((c) => c.unitId === item.unitRepoId && c.resourceId === item.resourceId) || null
                                : null;
                              const assignment = row.assignment || null;
                              const assignState = assignment ? getTeacherAssignmentState(assignment) : null;
                              const logId = sanitizeLessonLogId(row.slotKey);
                              const existingLog = logsById.get(logId) || null;
                              const logEntries = existingLog && existingLog.entries ? Object.values(existingLog.entries) : [];
                              const logPresent = logEntries.filter((e) => !e?.absent).length;
                              const logAbsent = logEntries.filter((e) => e?.absent).length;
                              const logExceptions = existingLog
                                ? logEntries.filter(
                                    (e) =>
                                      !e?.absent &&
                                      (SOC_REPORT_CRITERIA.some(
                                        (c) => e?.[c.key] !== null && e?.[c.key] !== undefined && e?.[c.key] !== existingLog.baselineLevel,
                                      ) ||
                                        Boolean(e?.note)),
                                  ).length
                                : 0;
                              const isLogOpen = activeLogSlotKey === row.slotKey;

                              return `
                                <div class="tl-row tl-row-loggable ${isPinned ? 'tl-row-pinned' : isPrior ? 'tl-row-completed-prior' : 'tl-row-lesson'} ${anchorClass}" data-tl-item-id="${escapeHtml(item.id)}" data-tl-slot-key="${escapeHtml(row.slotKey)}">
                                  <div class="tl-row-top-flex">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">
                                        ${escapeHtml(dateMeta)}
                                        ${row.partTotal > 1 ? ` · Session ${row.partIndex}/${row.partTotal}` : ''}
                                        · ${escapeHtml(getKindLabel(item.kind))}
                                      </div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title">${escapeHtml(row.effectiveTitle)}</span>
                                        <span class="tl-status-text tl-tone-${statusTone}">${escapeHtml(statusLabel)}</span>
                                      </div>
                                      ${
                                        row.teacherNote
                                          ? `<div class="tl-private-note"><strong>Teacher note (private):</strong> ${escapeHtml(row.teacherNote)}</div>`
                                          : ''
                                      }
                                      ${
                                        slidesHref || planHref || wsHref || assignment
                                          ? `<div class="tl-row-links tl-row-links-wrap">
                                              ${slidesHref ? `<a class="text-action" href="${escapeHtml(slidesHref)}" target="_blank" rel="noopener">Open lesson slides ↗</a>` : ''}
                                              ${planHref ? `${slidesHref ? ' · ' : ''}<a class="text-action" href="${escapeHtml(planHref)}" target="_blank" rel="noopener">Lesson plan ↗</a>` : ''}
                                              ${wsHref ? `${slidesHref || planHref ? ' · ' : ''}<a class="text-action" href="${escapeHtml(wsHref)}" target="_blank" rel="noopener">Worksheet ↗</a>` : ''}
                                              ${
                                                assignment
                                                  ? `<span class="tl-release-tag tl-mono">· ${assignState === 'withdrawn' ? 'Withdrawn from class' : assignState === 'scheduled' ? 'Scheduled release' : 'Released to class'}</span>`
                                                  : ''
                                              }
                                            </div>`
                                          : ''
                                      }
                                      ${
                                        existingLog
                                          ? `<div class="tl-log-summary tl-mono" data-tl-log-summary="${escapeHtml(logId)}">Logged · Baseline ${escapeHtml(getReportLevelMeta(existingLog.baselineLevel)?.label || 'Good')} · ${logPresent}/${logEntries.length} present${logAbsent > 0 ? ` · ${logAbsent} absent` : ''}${logExceptions > 0 ? ` · ${logExceptions} note/exception${logExceptions === 1 ? '' : 's'}` : ''}</div>`
                                          : ''
                                      }
                                      ${isMarkingMissed ? renderInlineMissedForm(row) : ''}
                                      ${
                                        isEditingNote
                                          ? `
                                            <form class="tl-inline-form" data-tl-note-form="${escapeHtml(item.id)}">
                                              <input class="input-field input-field-sm" type="text" name="noteText" maxlength="500" value="${escapeHtml(row.teacherNote || '')}" placeholder="Private planning note (never shown to students)…" />
                                              <button type="submit" class="btn btn-primary btn-sm" ${saving ? 'disabled' : ''}>Save Note</button>
                                              <button type="button" class="btn btn-ghost btn-sm" data-tl-cancel-note>Cancel</button>
                                            </form>
                                          `
                                          : ''
                                      }
                                      ${
                                        isEditingItem
                                          ? `
                                            <form class="tl-inline-form tl-inline-edit-item" data-tl-edit-item-form="${escapeHtml(item.id)}">
                                              <input class="input-field input-field-sm" type="text" name="title" maxlength="160" value="${escapeHtml(item.title)}" required />
                                              <input class="input-field input-field-sm tl-num-sm" type="number" name="periodsNeeded" min="1" max="8" value="${item.periodsNeeded}" aria-label="Periods needed" />
                                              <select class="input-field input-field-sm" name="status">
                                                <option value="draft" ${item.status === 'draft' ? 'selected' : ''}>Planned (Draft)</option>
                                                <option value="ready" ${item.status === 'ready' ? 'selected' : ''}>Ready</option>
                                                <option value="completed" ${item.status === 'completed' ? 'selected' : ''}>Completed</option>
                                              </select>
                                              <input class="input-field input-field-sm" type="date" name="completedDate" value="${escapeHtml(item.completedDate || '')}" aria-label="Completed date (optional)" title="Completed date (e.g. 2026 Step Up)" />
                                              <input class="input-field input-field-sm" type="date" name="pinnedDate" value="${escapeHtml(item.pinnedDate || '')}" aria-label="Pin date" />
                                              <button type="submit" class="btn btn-primary btn-sm" ${saving ? 'disabled' : ''}>Save</button>
                                              <button type="button" class="btn btn-ghost btn-sm" data-tl-cancel-edit>Cancel</button>
                                            </form>
                                          `
                                          : ''
                                      }
                                    </div>
                                    <div class="tl-row-actions">
                                      <button
                                        type="button"
                                        class="btn ${existingLog ? 'btn-secondary' : 'btn-outline'} btn-sm ${isLogOpen ? 'is-active' : ''}"
                                        data-tl-open-log="${escapeHtml(row.slotKey)}"
                                        aria-expanded="${isLogOpen ? 'true' : 'false'}"
                                      >${existingLog ? `Logged (${logPresent}/${logEntries.length})` : 'Log Class'}</button>
                                      ${
                                        assignment
                                          ? `<button type="button" class="btn btn-ghost btn-sm" data-tl-edit-release="${escapeHtml(assignment.assignmentId)}">Edit Release</button>
                                             ${
                                               assignState === 'withdrawn'
                                                 ? `<button type="button" class="btn btn-ghost btn-sm" data-tl-quick-reactivate="${escapeHtml(assignment.assignmentId)}" ${saving ? 'disabled' : ''}>Re-activate</button>`
                                                 : `<button type="button" class="btn btn-ghost btn-sm danger" data-tl-quick-withdraw="${escapeHtml(assignment.assignmentId)}" ${saving ? 'disabled' : ''}>Withdraw</button>`
                                             }`
                                          : matchedCatalogRes
                                            ? `<button type="button" class="btn btn-secondary btn-sm" data-tl-quick-release="${escapeHtml(makeCatalogKey(matchedCatalogRes))}" data-tl-release-title="${escapeHtml(item.title)}" ${saving ? 'disabled' : ''}>Release to Class</button>`
                                            : ''
                                      }
                                      ${
                                        !isPinned && !isPrior && row.slotIndex >= 0
                                          ? `<button type="button" class="btn btn-ghost btn-sm" data-tl-open-missed="${escapeHtml(row.slotKey)}" data-tl-missed-date="${escapeHtml(row.date)}" data-tl-missed-period="${escapeHtml(row.periodLabel)}">Mark Missed</button>`
                                          : ''
                                      }
                                      ${
                                        !isPinned && !isPrior
                                          ? `
                                            <button type="button" class="btn btn-ghost btn-sm" data-tl-move-item="${escapeHtml(item.id)}" data-tl-dir="-1" title="Move earlier" aria-label="Move earlier">↑</button>
                                            <button type="button" class="btn btn-ghost btn-sm" data-tl-move-item="${escapeHtml(item.id)}" data-tl-dir="1" title="Move later" aria-label="Move later">↓</button>
                                          `
                                          : ''
                                      }
                                      <button type="button" class="btn btn-ghost btn-sm" data-tl-edit-note="${escapeHtml(item.id)}">Note</button>
                                      <button type="button" class="btn btn-ghost btn-sm" data-tl-edit-item="${escapeHtml(item.id)}">Edit</button>
                                      <button type="button" class="btn btn-ghost btn-sm danger" data-tl-delete-item="${escapeHtml(item.id)}">Remove</button>
                                    </div>
                                  </div>
                                  ${isLogOpen ? renderInlineLogDrawer(row) : ''}
                                </div>
                              `;
                            })
                            .join('')}
                        </div>
                      `
                  }
                </section>
              `;
            })
            .join('')}
          ${
            unitFilter === 'all' && (termFilter === 'all' || termFilter === 't4') && projection.postExamSection.rows.length > 0
              ? (() => {
                  const pe = projection.postExamSection;
                  const filteredPeRows = pe.rows.filter((r) => {
                    if (!queryLower) return true;
                    const hay = `${r.effectiveTitle || ''} ${r.date || ''} ${r.periodLabel || ''} ${r.holidayName || ''}`.toLowerCase();
                    return hay.includes(queryLower);
                  });
                  if (queryLower && filteredPeRows.length === 0) return '';
                  return `
                    <section class="tcd-sub-panel tl-unit-card" data-tl-post-exam-section>
                      <header class="tl-unit-head">
                        <div class="tl-unit-title-wrap">
                          <h3>${escapeHtml(pe.title)}</h3>
                          <div class="tl-unit-meta tl-mono">
                            ${pe.firstDate ? `${escapeHtml(formatTimelineDateKey(pe.firstDate))} – ${escapeHtml(formatTimelineDateKey(pe.lastDate || pe.firstDate))}` : 'After Semester 2 Exams'}
                            · ${pe.openCount} post-exam periods available for Step Up / Transition
                          </div>
                        </div>
                      </header>
                      <div class="tl-rows-list">
                        ${filteredPeRows
                          .map((row) => {
                            const dateMeta = `${formatTimelineDateKey(row.date)}${row.cycle ? ` · Week ${row.cycle}` : ''}${row.termWeek ? ` (W${row.termWeek})` : ''} · ${row.periodLabel}${row.startTime ? ` · ${row.startTime}` : ''} · ${row.weight}p`;
                            if (row.rowType === 'auto-cancelled') {
                              return `
                                <div class="tl-row tl-row-autocancelled" data-tl-slot-key="${escapeHtml(row.slotKey)}">
                                  <div class="tl-row-main">
                                    <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                    <div class="tl-row-title-line">
                                      <span class="tl-row-title tl-struck">Class Auto-Cancelled — ${escapeHtml(row.holidayName || 'School closure')}</span>
                                      <span class="tl-status-text tl-tone-muted">${escapeHtml(getAutoCancelLabel(row.holidayCategory))}</span>
                                    </div>
                                  </div>
                                </div>
                              `;
                            }
                            if (row.rowType === 'missed') {
                              return `
                                <div class="tl-row tl-row-missed" data-tl-slot-key="${escapeHtml(row.slotKey)}">
                                  <div class="tl-row-main">
                                    <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                    <div class="tl-row-title-line">
                                      <span class="tl-row-title tl-struck">Class Missed — ${escapeHtml(getReasonLabel(row.missed?.reason))}</span>
                                      <span class="tl-status-text tl-tone-muted">Missed</span>
                                    </div>
                                  </div>
                                  <div class="tl-row-actions">
                                    <button type="button" class="btn btn-secondary btn-sm" data-tl-restore-slot="${escapeHtml(row.slotKey)}" ${saving ? 'disabled' : ''}>Restore Class</button>
                                  </div>
                                </div>
                              `;
                            }
                            const isMarkingThis = pendingMissedSlot?.slotKey === row.slotKey;
                            return `
                              <div class="tl-row tl-row-post-exam" data-tl-slot-key="${escapeHtml(row.slotKey)}">
                                <div class="tl-row-main">
                                  <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                  <div class="tl-row-title-line">
                                    <span class="tl-row-title">${escapeHtml(row.effectiveTitle)}</span>
                                    <span class="tl-status-text tl-tone-open">Open Post-Exam</span>
                                  </div>
                                  ${isMarkingThis ? renderInlineMissedForm(row) : ''}
                                </div>
                                <div class="tl-row-actions">
                                  <button type="button" class="btn btn-ghost btn-sm" data-tl-open-missed="${escapeHtml(row.slotKey)}" data-tl-missed-date="${escapeHtml(row.date)}" data-tl-missed-period="${escapeHtml(row.periodLabel)}">Mark Missed</button>
                                </div>
                              </div>
                            `;
                          })
                          .join('')}
                      </div>
                    </section>
                  `;
                })()
              : ''
          }
        </div>
      </div>
    `;

    wireEvents(projection);
  }

  function renderInlineMissedForm(row) {
    return `
      <form class="tl-inline-form tl-missed-form" data-tl-missed-form="${escapeHtml(row.slotKey)}">
        <select class="input-field input-field-sm" name="reason" aria-label="Missed reason">
          ${MISSED_REASONS.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`).join('')}
        </select>
        <input class="input-field input-field-sm" type="text" name="note" maxlength="160" placeholder="Optional note (e.g. Athletics Carnival)…" />
        <button type="submit" class="btn btn-primary btn-sm" ${saving ? 'disabled' : ''}>Confirm Missed</button>
        <button type="button" class="btn btn-ghost btn-sm" data-tl-cancel-missed>Cancel</button>
      </form>
    `;
  }

  function wireReleasesListEvents() {
    const container = rootEl?.querySelector('#teacher-assignments-list');
    if (!container) return;

    container.querySelectorAll('[data-edit-assign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingAssignmentId = btn.getAttribute('data-edit-assign') || null;
        container.innerHTML = renderTeacherAssignmentsListInner(getReleasesUiSlice());
        wireReleasesListEvents();
      });
    });

    container.querySelectorAll('[data-cancel-assign-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingAssignmentId = null;
        container.innerHTML = renderTeacherAssignmentsListInner(getReleasesUiSlice());
        wireReleasesListEvents();
      });
    });

    container.querySelectorAll('[data-edit-assign-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!onUpdateAssignment) return;
        const assignmentId = form.getAttribute('data-edit-assign-form');
        const a = assignments.find((item) => item.assignmentId === assignmentId);
        if (!a) return;
        const f = /** @type {HTMLFormElement} */ (form);
        saving = true;
        clearFeedback();
        render();
        try {
          const releaseAtDate = f.releaseAt?.value ? parseMelbourneInputValue(f.releaseAt.value) : null;
          await onUpdateAssignment({
            assignmentId: a.assignmentId,
            classTitle: f.classTitle.value,
            releaseAtDate,
            status: a.status,
          });
          editingAssignmentId = null;
          statusMessage = 'Assignment updated.';
        } catch (err) {
          errorMessage = err?.message || 'Could not update assignment.';
        } finally {
          saving = false;
          render();
        }
      });
    });

    container.querySelectorAll('[data-withdraw-assign]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!onWithdrawAssignment) return;
        const assignmentId = btn.getAttribute('data-withdraw-assign');
        if (!assignmentId) return;
        saving = true;
        clearFeedback();
        render();
        try {
          await onWithdrawAssignment(assignmentId);
          statusMessage = 'Assignment withdrawn from class student view.';
        } catch (err) {
          errorMessage = err?.message || 'Could not withdraw assignment.';
        } finally {
          saving = false;
          render();
        }
      });
    });

    container.querySelectorAll('[data-reactivate-assign]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!onUpdateAssignment) return;
        const assignmentId = btn.getAttribute('data-reactivate-assign');
        const a = assignments.find((item) => item.assignmentId === assignmentId);
        if (!a) return;
        saving = true;
        clearFeedback();
        render();
        try {
          await onUpdateAssignment({
            assignmentId: a.assignmentId,
            classTitle: a.classTitle,
            releaseAtDate: toDateValue(a.releaseAt),
            status: 'active',
          });
          statusMessage = 'Assignment re-activated.';
        } catch (err) {
          errorMessage = err?.message || 'Could not re-activate assignment.';
        } finally {
          saving = false;
          render();
        }
      });
    });
  }

  function wireEvents(projection) {
    if (!rootEl) return;

    // Releases drawer & inline release actions
    rootEl.querySelector('#catalog-resource-select')?.addEventListener('change', (e) => {
      const key = /** @type {HTMLSelectElement} */ (e.target).value;
      assignDraft.resourceKey = key;
      const res = getAllCatalogItems().find((r) => makeCatalogKey(r) === key);
      if (res) {
        assignDraft.classTitle = res.canonicalTitle || '';
        const titleInput = /** @type {HTMLInputElement | null} */ (rootEl?.querySelector('#assign-class-title'));
        if (titleInput) titleInput.value = assignDraft.classTitle;
      }
    });

    rootEl.querySelector('#assign-class-title')?.addEventListener('input', (e) => {
      assignDraft.classTitle = /** @type {HTMLInputElement} */ (e.target).value;
    });

    rootEl.querySelector('#assign-schedule-mode')?.addEventListener('change', (e) => {
      assignDraft.scheduleMode = /** @type {HTMLSelectElement} */ (e.target).value === 'scheduled' ? 'scheduled' : 'immediate';
      const isSched = assignDraft.scheduleMode === 'scheduled';
      const dtField = rootEl?.querySelector('#assign-release-dt-field');
      const dtInput = /** @type {HTMLInputElement | null} */ (rootEl?.querySelector('#assign-release-dt'));
      if (dtField) dtField.toggleAttribute('hidden', !isSched);
      if (dtInput) dtInput.required = isSched;
    });

    rootEl.querySelector('#assign-release-dt')?.addEventListener('input', (e) => {
      assignDraft.releaseAt = /** @type {HTMLInputElement} */ (e.target).value;
    });

    rootEl.querySelector('#assign-resource-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onAssignResource) return;
      const f = /** @type {HTMLFormElement} */ (e.currentTarget);
      const resource = getAllCatalogItems().find((r) => makeCatalogKey(r) === f.resourceKey.value);
      if (!resource) return;
      const title = String(f.classTitle.value || '').trim();
      const releaseAtDate =
        f.scheduleMode.value === 'scheduled' && f.releaseAt?.value
          ? parseMelbourneInputValue(f.releaseAt.value)
          : null;
      saving = true;
      clearFeedback();
      render();
      try {
        await onAssignResource({
          resource,
          classTitle: title,
          releaseAtDate,
        });
        statusMessage = `Saved assignment "${title}" for ${className || 'class'}.`;
      } catch (err) {
        errorMessage = err?.message || 'Could not save assignment.';
      } finally {
        saving = false;
        render();
      }
    });

    rootEl.querySelectorAll('[data-teacher-lesson-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        lessonFilter = btn.getAttribute('data-teacher-lesson-filter') || 'all';
        rootEl.querySelectorAll('[data-teacher-lesson-filter]').forEach((b) => {
          const isAct = b.getAttribute('data-teacher-lesson-filter') === lessonFilter;
          b.classList.toggle('is-active', isAct);
          b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        });
        const slot = rootEl?.querySelector('#teacher-assignments-list');
        if (slot) {
          slot.innerHTML = renderTeacherAssignmentsListInner(getReleasesUiSlice());
          wireReleasesListEvents();
        }
      });
    });

    rootEl.querySelector('#teacher-lesson-search')?.addEventListener('input', (e) => {
      lessonSearch = /** @type {HTMLInputElement} */ (e.target).value || '';
      const slot = rootEl?.querySelector('#teacher-assignments-list');
      if (slot) {
        slot.innerHTML = renderTeacherAssignmentsListInner(getReleasesUiSlice());
        wireReleasesListEvents();
      }
    });

    wireReleasesListEvents();

    rootEl.querySelectorAll('[data-tl-quick-release]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!onAssignResource) return;
        const key = btn.getAttribute('data-tl-quick-release');
        const title = btn.getAttribute('data-tl-release-title') || '';
        const resource = getAllCatalogItems().find((r) => makeCatalogKey(r) === key);
        if (!resource) return;
        saving = true;
        clearFeedback();
        render();
        try {
          await onAssignResource({
            resource,
            classTitle: title || resource.canonicalTitle,
            releaseAtDate: null,
          });
          statusMessage = `Saved assignment "${title || resource.canonicalTitle}" for ${className || 'class'}.`;
        } catch (err) {
          errorMessage = err?.message || 'Could not release lesson.';
        } finally {
          saving = false;
          render();
        }
      });
    });

    // Releases drawer mode switcher & bulk toggle events
    rootEl.querySelectorAll('[data-releases-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-releases-mode') === 'bulk' ? 'bulk' : 'individual';
        if (releasesMode === nextMode) return;
        releasesMode = nextMode;
        if (nextMode === 'bulk') {
          bulkDraftChecked = null;
        }
        clearFeedback();
        render();
        onDrawerChange?.('releases', releasesMode);
      });
    });

    rootEl.querySelectorAll('[data-tl-bulk-check]').forEach((input) => {
      input.addEventListener('change', (e) => {
        const key = input.getAttribute('data-tl-bulk-check');
        if (!key) return;
        if (!(bulkDraftChecked instanceof Map)) {
          bulkDraftChecked = new Map();
        }
        bulkDraftChecked.set(key, Boolean(/** @type {HTMLInputElement} */ (e.target).checked));
        render();
      });
    });

    rootEl.querySelector('[data-tl-bulk-all]')?.addEventListener('click', () => {
      const { flatRows } = getBulkChecklistRows();
      bulkDraftChecked = new Map(flatRows.map((row) => [row.key, true]));
      render();
    });

    rootEl.querySelector('[data-tl-bulk-none]')?.addEventListener('click', () => {
      const { flatRows } = getBulkChecklistRows();
      bulkDraftChecked = new Map(flatRows.map((row) => [row.key, false]));
      render();
    });

    rootEl.querySelector('[data-tl-bulk-save]')?.addEventListener('click', async () => {
      if (!onBulkSaveVisibility || saving) return;
      const { flatRows } = getBulkChecklistRows();
      const pending = getBulkPendingChanges(flatRows);
      if (pending.length === 0) return;
      saving = true;
      clearFeedback();
      render();
      try {
        await onBulkSaveVisibility(
          pending.map((row) => ({
            resource: row.resource,
            existing: row.existing,
            visible: row.checked,
          })),
        );
        bulkDraftChecked = null;
        statusMessage = pending.length === 1
          ? `Saved 1 lesson visibility change for ${className || 'class'}.`
          : `Saved ${pending.length} lesson visibility changes for ${className || 'class'}.`;
      } catch (err) {
        errorMessage = err?.message || 'Could not save lesson visibility changes.';
      } finally {
        saving = false;
        render();
      }
    });

    rootEl.querySelectorAll('[data-tl-edit-release]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingAssignmentId = btn.getAttribute('data-tl-edit-release') || null;
        activeDrawer = 'releases';
        releasesMode = 'individual';
        clearFeedback();
        render();
        onDrawerChange?.('releases', releasesMode);
      });
    });

    rootEl.querySelectorAll('[data-tl-quick-withdraw]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!onWithdrawAssignment) return;
        const assignmentId = btn.getAttribute('data-tl-quick-withdraw');
        if (!assignmentId) return;
        saving = true;
        clearFeedback();
        render();
        try {
          await onWithdrawAssignment(assignmentId);
          statusMessage = 'Assignment withdrawn from class student view.';
        } catch (err) {
          errorMessage = err?.message || 'Could not withdraw assignment.';
        } finally {
          saving = false;
          render();
        }
      });
    });

    rootEl.querySelectorAll('[data-tl-quick-reactivate]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!onUpdateAssignment) return;
        const assignmentId = btn.getAttribute('data-tl-quick-reactivate');
        const a = assignments.find((item) => item.assignmentId === assignmentId);
        if (!a) return;
        saving = true;
        clearFeedback();
        render();
        try {
          await onUpdateAssignment({
            assignmentId: a.assignmentId,
            classTitle: a.classTitle,
            releaseAtDate: toDateValue(a.releaseAt),
            status: 'active',
          });
          statusMessage = 'Assignment re-activated.';
        } catch (err) {
          errorMessage = err?.message || 'Could not re-activate assignment.';
        } finally {
          saving = false;
          render();
        }
      });
    });

    // End-of-lesson behaviour & effort logging
    rootEl.querySelectorAll('[data-tl-open-log]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotKey = btn.getAttribute('data-tl-open-log');
        if (!slotKey) return;
        if (activeLogSlotKey === slotKey) {
          activeLogSlotKey = null;
          logDraft = null;
          render();
          return;
        }
        const row = projection?.rows?.find((r) => r.slotKey === slotKey);
        if (!row) return;
        const logId = sanitizeLessonLogId(slotKey);
        const existingLog = lessonLogs.find((l) => l.logId === logId) || null;
        activeLogSlotKey = slotKey;
        logDraft = buildInitialLogDraft(row, existingLog);
        clearFeedback();
        render();
      });
    });

    rootEl.querySelectorAll('[data-tl-log-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeLogSlotKey = null;
        logDraft = null;
        render();
      });
    });

    rootEl.querySelector('[data-tl-log-baseline]')?.addEventListener('change', (e) => {
      if (!logDraft) return;
      logDraft.baselineLevel = normalizeReportLevel(/** @type {HTMLSelectElement} */ (e.target).value) || 3;
      render();
    });

    rootEl.querySelector('[data-tl-log-baseline-good]')?.addEventListener('click', () => {
      if (!logDraft) return;
      logDraft.baselineLevel = 3;
      for (const entry of Object.values(logDraft.entries || {})) {
        if (!entry || entry.absent) continue;
        for (const crit of SOC_REPORT_CRITERIA) {
          entry[crit.key] = null;
        }
      }
      render();
    });

    rootEl.querySelector('[data-tl-log-class-note]')?.addEventListener('input', (e) => {
      if (!logDraft) return;
      logDraft.classNote = /** @type {HTMLInputElement} */ (e.target).value;
    });

    rootEl.querySelectorAll('[data-tl-log-absent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!logDraft) return;
        const uid = btn.getAttribute('data-tl-log-absent');
        if (!uid) return;
        const entry = logDraft.entries[uid] || { absent: false, note: '' };
        entry.absent = !entry.absent;
        if (entry.absent) {
          for (const crit of SOC_REPORT_CRITERIA) {
            entry[crit.key] = null;
          }
        }
        logDraft.entries[uid] = entry;
        render();
      });
    });

    rootEl.querySelectorAll('[data-tl-log-rate]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!logDraft) return;
        const raw = btn.getAttribute('data-tl-log-rate') || '';
        const [uid, critKey, lvlStr] = raw.split(':');
        if (!uid || !critKey) return;
        const entry = logDraft.entries[uid];
        if (!entry || entry.absent) return;
        const lvl = normalizeReportLevel(lvlStr);
        if (!lvl) return;
        entry[critKey] = lvl === logDraft.baselineLevel ? null : lvl;
        render();
      });
    });

    rootEl.querySelectorAll('[data-tl-log-note]').forEach((input) => {
      input.addEventListener('input', (e) => {
        if (!logDraft) return;
        const uid = input.getAttribute('data-tl-log-note');
        if (!uid || !logDraft.entries[uid]) return;
        logDraft.entries[uid].note = /** @type {HTMLInputElement} */ (e.target).value;
      });
    });

    rootEl.querySelector('[data-tl-log-save]')?.addEventListener('click', async () => {
      if (!logDraft || !classId || !teacherUid) return;
      saving = true;
      clearFeedback();
      render();
      try {
        const saved = await saveLessonObservationLog({
          classId,
          log: logDraft,
          updatedByUid: teacherUid,
        });
        const others = lessonLogs.filter((l) => l.logId !== saved.logId);
        lessonLogs = [saved, ...others].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        onLessonLogsChanged?.(lessonLogs);
        activeLogSlotKey = null;
        logDraft = null;
        statusMessage = `Saved end-of-lesson behaviour log for "${saved.lessonTitle}".`;
      } catch (err) {
        errorMessage = err?.message || 'Could not save lesson observation log.';
      } finally {
        saving = false;
        render();
      }
    });

    rootEl.querySelector('[data-tl-log-delete]')?.addEventListener('click', async (e) => {
      const logId = /** @type {HTMLElement} */ (e.currentTarget).getAttribute('data-tl-log-delete');
      if (!logId || !classId) return;
      saving = true;
      clearFeedback();
      render();
      try {
        await deleteLessonObservationLog({ classId, logId });
        lessonLogs = lessonLogs.filter((l) => l.logId !== logId);
        onLessonLogsChanged?.(lessonLogs);
        activeLogSlotKey = null;
        logDraft = null;
        statusMessage = 'Deleted lesson observation log.';
      } catch (err) {
        errorMessage = err?.message || 'Could not delete lesson observation log.';
      } finally {
        saving = false;
        render();
      }
    });

    rootEl.querySelector('[data-tl-save-baseline]')?.addEventListener('click', () => {
      if (!plan) return;
      persistPlan(plan, 'Baseline yearly timeline saved to class.');
    });

    rootEl.querySelectorAll('[data-tl-open-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tl-open-drawer');
        if (target === 'add-item') {
          addItemPrefill = { unitId: null, kind: 'lesson', periodsNeeded: 1, slotDate: '' };
        }
        activeDrawer = activeDrawer === target ? null : target;
        if (activeDrawer === 'releases') {
          releasesMode = 'individual';
          bulkDraftChecked = null;
        }
        clearFeedback();
        render();
        onDrawerChange?.(activeDrawer, releasesMode);
      });
    });

    rootEl.querySelectorAll('[data-tl-fill-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        addItemPrefill = {
          unitId: btn.getAttribute('data-tl-fill-slot') || null,
          kind: 'lesson',
          periodsNeeded: 1,
          slotDate: btn.getAttribute('data-tl-fill-date') || '',
        };
        activeDrawer = 'add-item';
        clearFeedback();
        render();
        onDrawerChange?.(activeDrawer, releasesMode);
        const titleInput = /** @type {HTMLInputElement | null} */ (rootEl?.querySelector('#tl-add-item-form input[name="title"]'));
        if (titleInput) {
          titleInput.focus();
          if (typeof titleInput.scrollIntoView === 'function') {
            titleInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      });
    });

    rootEl.querySelectorAll('[data-tl-close-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDrawer = null;
        bulkDraftChecked = null;
        render();
        onDrawerChange?.(null, releasesMode);
      });
    });

    rootEl.querySelectorAll('[data-tl-term]').forEach((btn) => {
      btn.addEventListener('click', () => {
        termFilter = btn.getAttribute('data-tl-term') || 'all';
        render();
      });
    });

    rootEl.querySelector('[data-tl-unit-filter]')?.addEventListener('change', (e) => {
      unitFilter = /** @type {HTMLSelectElement} */ (e.target).value || 'all';
      render();
    });

    rootEl.querySelector('[data-tl-search]')?.addEventListener('input', (e) => {
      searchQuery = /** @type {HTMLInputElement} */ (e.target).value || '';
      render();
      const input = /** @type {HTMLInputElement | null} */ (rootEl?.querySelector('[data-tl-search]'));
      if (input) {
        input.focus();
        input.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });

    rootEl.querySelector('[data-tl-jump-today]')?.addEventListener('click', () => {
      const target = rootEl?.querySelector('.tl-row-today, .tl-row-upnext');
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    // Unit target periods inline adjustment
    rootEl.querySelectorAll('[data-tl-unit-target]').forEach((input) => {
      input.addEventListener('change', () => {
        const uid = input.getAttribute('data-tl-unit-target');
        const rawVal = /** @type {HTMLInputElement} */ (input).value.trim();
        const nextVal = rawVal === '' ? null : Math.max(0, Math.min(60, Number.parseInt(rawVal, 10) || 0));
        const nextPlan = structuredClone(plan);
        const unit = nextPlan.units.find((u) => u.id === uid);
        if (!unit) return;
        unit.targetPeriods = nextVal;
        persistPlan(nextPlan, nextVal ? `Updated target window for ${unit.title} to ${nextVal}p.` : `Cleared target window for ${unit.title}.`);
      });
    });

    // Unit buffer inline numeric adjustment
    rootEl.querySelectorAll('[data-tl-unit-buffer]').forEach((input) => {
      input.addEventListener('change', () => {
        const uid = input.getAttribute('data-tl-unit-buffer');
        const nextVal = Math.max(0, Math.min(20, Number.parseInt(/** @type {HTMLInputElement} */ (input).value || '0', 10) || 0));
        const nextPlan = structuredClone(plan);
        const unit = nextPlan.units.find((u) => u.id === uid);
        if (!unit) return;
        unit.bufferPeriods = nextVal;
        unit.bufferNote = `Teacher-adjusted unit buffer (${nextVal} periods).`;
        persistPlan(nextPlan, `Updated buffer for ${unit.title} to ${nextVal}p.`);
      });
    });

    // Timetable Drawer actions
    rootEl.querySelector('[data-tl-add-slot]')?.addEventListener('click', () => {
      const cycle = /** @type {HTMLSelectElement} */ (rootEl.querySelector('#tl-new-slot-cycle'))?.value === 'B' ? 'B' : 'A';
      const weekday = Number.parseInt(/** @type {HTMLSelectElement} */ (rootEl.querySelector('#tl-new-slot-day'))?.value || '1', 10) || 1;
      const periodLabel = (/** @type {HTMLInputElement} */ (rootEl.querySelector('#tl-new-slot-period'))?.value || 'P1').trim() || 'P1';
      const startTime = (/** @type {HTMLInputElement} */ (rootEl.querySelector('#tl-new-slot-time'))?.value || '09:00').trim() || '09:00';
      const weight = Number.parseInt(/** @type {HTMLSelectElement} */ (rootEl.querySelector('#tl-new-slot-weight'))?.value || '1', 10) || 1;
      const nextPlan = structuredClone(plan);
      nextPlan.timetableSlots.push({
        id: `${cycle.toLowerCase()}-d${weekday}-${Date.now().toString(36).slice(-4)}`,
        cycle,
        weekday,
        periodLabel,
        startTime,
        weight,
      });
      plan = nextPlan;
      render();
    });

    rootEl.querySelectorAll('[data-tl-remove-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.getAttribute('data-tl-remove-slot');
        if (!plan || plan.timetableSlots.length <= 1) return;
        const nextPlan = structuredClone(plan);
        nextPlan.timetableSlots = nextPlan.timetableSlots.filter((s) => s.id !== slotId);
        plan = nextPlan;
        render();
      });
    });

    rootEl.querySelector('[data-tl-add-holiday]')?.addEventListener('click', () => {
      const date = (/** @type {HTMLInputElement} */ (rootEl.querySelector('#tl-new-holiday-date'))?.value || '').trim();
      const name = (/** @type {HTMLInputElement} */ (rootEl.querySelector('#tl-new-holiday-name'))?.value || 'Non-teaching day').trim() || 'Non-teaching day';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        errorMessage = 'Choose a valid holiday date first.';
        render();
        return;
      }
      const nextPlan = structuredClone(plan);
      if (!nextPlan.holidays.some((h) => h.date === date)) {
        nextPlan.holidays.push({ date, name });
        nextPlan.holidays.sort((a, b) => a.date.localeCompare(b.date));
      }
      plan = nextPlan;
      render();
    });

    rootEl.querySelectorAll('[data-tl-remove-holiday]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const date = btn.getAttribute('data-tl-remove-holiday');
        const nextPlan = structuredClone(plan);
        nextPlan.holidays = nextPlan.holidays.filter((h) => h.date !== date);
        plan = nextPlan;
        render();
      });
    });

    rootEl.querySelector('#tl-keydates-csv')?.addEventListener('input', (e) => {
      csvKeyDatesDraft = /** @type {HTMLTextAreaElement} */ (e.target).value;
    });

    rootEl.querySelector('[data-tl-import-csv]')?.addEventListener('click', () => {
      const parsed = parseSocKeyDatesCsv(csvKeyDatesDraft, {
        fallbackYear: plan?.schoolYear || DEFAULT_TIMELINE_SCHOOL_YEAR,
      });
      if (!parsed.parsedRows) {
        errorMessage = 'No dated CSV rows found. Include Term,Week,Date,Day,Week_Note,Event,Category rows.';
        render();
        return;
      }
      const nextPlan = structuredClone(plan);
      nextPlan.schoolYear = parsed.schoolYear;
      nextPlan.terms = parsed.terms;
      const holidayByDate = new Map(nextPlan.holidays.map((h) => [h.date, h]));
      for (const h of parsed.holidays) {
        holidayByDate.set(h.date, h);
      }
      nextPlan.holidays = [...holidayByDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 60);
      plan = nextPlan;
      clearFeedback();
      statusMessage = `Parsed ${parsed.parsedRows} CSV rows (${parsed.holidays.length} non-teaching date(s) queued). Click Save Timetable & Terms to persist.`;
      render();
    });

    rootEl.querySelector('#tl-timetable-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(/** @type {HTMLFormElement} */ (e.target));
      const nextPlan = structuredClone(plan);
      nextPlan.schoolYear = Math.min(2035, Math.max(2024, Number.parseInt(String(fd.get('schoolYear') || DEFAULT_TIMELINE_SCHOOL_YEAR), 10) || DEFAULT_TIMELINE_SCHOOL_YEAR));
      nextPlan.terms = nextPlan.terms.map((t, idx) => ({
        ...t,
        startDate: String(fd.get(`termStart_${idx}`) || t.startDate),
        endDate: String(fd.get(`termEnd_${idx}`) || t.endDate),
        startCycle: fd.get(`termCycle_${idx}`) === 'B' ? 'B' : 'A',
      }));
      activeDrawer = null;
      persistPlan(nextPlan, 'Updated Week A / Week B timetable and 4-term calendar.');
    });

    // Paste Outline Drawer actions
    rootEl.querySelector('#tl-paste-input')?.addEventListener('input', (e) => {
      pasteDraftText = /** @type {HTMLTextAreaElement} */ (e.target).value;
    });

    rootEl.querySelector('[data-tl-load-sample]')?.addEventListener('click', () => {
      pasteDraftText = SAMPLE_PASTE_OUTLINE;
      pastePreview = parseOutlineTextToDraftSeed(pasteDraftText, {
        schoolYear: plan?.schoolYear || DEFAULT_TIMELINE_SCHOOL_YEAR,
        terms: plan?.terms,
      });
      render();
    });

    rootEl.querySelector('[data-tl-preview-paste]')?.addEventListener('click', () => {
      pastePreview = parseOutlineTextToDraftSeed(pasteDraftText, {
        schoolYear: plan?.schoolYear || DEFAULT_TIMELINE_SCHOOL_YEAR,
        terms: plan?.terms,
      });
      render();
    });

    rootEl.querySelector('[data-tl-apply-paste]')?.addEventListener('click', () => {
      if (!pastePreview || !pastePreview.units.length || !pastePreview.items.length) return;
      const nextPlan = structuredClone(plan);
      nextPlan.units = pastePreview.units;
      nextPlan.items = pastePreview.items;
      activeDrawer = null;
      pastePreview = null;
      persistPlan(nextPlan, `Seeded ${nextPlan.items.length} lessons/CATs across ${nextPlan.units.length} units with calibrated buffers.`);
    });

    // Add Item Drawer
    rootEl.querySelector('#tl-add-item-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(/** @type {HTMLFormElement} */ (e.target));
      const unitId = String(fd.get('unitId') || plan.units[0].id);
      const title = String(fd.get('title') || '').trim();
      const kind = String(fd.get('kind') || 'lesson');
      const periodsNeeded = Math.min(8, Math.max(1, Number.parseInt(String(fd.get('periodsNeeded') || '1'), 10) || 1));
      const pinnedDate = String(fd.get('pinnedDate') || '').trim() || null;
      const resourceId = String(fd.get('resourceId') || '').trim();
      if (!title) return;

      const matchedLesson = resourceId ? ELEMENTS_LESSONS.find((l) => l.id === resourceId) : null;
      const isPub = matchedLesson?.status === 'published';
      const nextPlan = structuredClone(plan);
      const newItem = {
        id: `item-${Date.now().toString(36)}`,
        unitId,
        order: 0,
        title,
        kind,
        periodsNeeded,
        pinnedDate,
        pinnedSlotId: null,
        completedDate: null,
        status: pinnedDate ? 'pinned-assessment' : isPub ? 'ready' : 'draft',
        unitRepoId: matchedLesson ? 'elements-and-compounds' : '',
        resourceId: matchedLesson ? matchedLesson.id : '',
        publicLessonHref: isPub ? `./elements-and-compounds/${matchedLesson.href.replace(/^\.\//, '')}` : '',
        planHref: isPub && matchedLesson.planHref ? `./elements-and-compounds/${matchedLesson.planHref.replace(/^\.\//, '')}` : '',
        worksheetHref: isPub && matchedLesson.worksheetHref ? `./elements-and-compounds/${matchedLesson.worksheetHref.replace(/^\.\//, '')}` : '',
        sourceSummary: '',
      };

      const unitSiblings = nextPlan.items
        .filter((i) => i.unitId === unitId)
        .sort((a, b) => (a.order || 0) - (b.order || 0));

      if (!pinnedDate && (kind === 'lesson' || kind === 'practical')) {
        // Insert before trailing revision or pinned CATs so filling an open slot flows before revision & CAT
        const firstPinnedIdx = unitSiblings.findIndex((i) => Boolean(i.pinnedDate));
        const prePinned = firstPinnedIdx >= 0 ? unitSiblings.slice(0, firstPinnedIdx) : unitSiblings;
        let insertIdx = prePinned.length;
        while (insertIdx > 0 && prePinned[insertIdx - 1].kind === 'revision') {
          insertIdx -= 1;
        }
        unitSiblings.splice(insertIdx, 0, newItem);
      } else {
        unitSiblings.push(newItem);
      }
      unitSiblings.forEach((it, idx) => {
        it.order = idx + 1;
      });
      nextPlan.items = nextPlan.items.filter((i) => i.unitId !== unitId).concat(unitSiblings);
      activeDrawer = null;
      addItemPrefill = { unitId: null, kind: 'lesson', periodsNeeded: 1, slotDate: '' };
      persistPlan(nextPlan, `Added "${title}" to timeline.`);
    });

    // Load 08ADVSCA 2027 Preset Confirm
    rootEl.querySelector('[data-tl-confirm-preset]')?.addEventListener('click', () => {
      activeDrawer = null;
      const preset = create08Advsca2027Preset({ classId, schoolYear: DEFAULT_TIMELINE_SCHOOL_YEAR });
      persistPlan(preset, 'Loaded 08ADVSCA 2027 timetable, SOC key dates, and 6-unit sequence.');
    });

    // Reset Confirm
    rootEl.querySelector('[data-tl-confirm-reset]')?.addEventListener('click', () => {
      activeDrawer = null;
      const fresh = createDefaultYearlyTimelinePlan({ classId, schoolYear: plan?.schoolYear || DEFAULT_TIMELINE_SCHOOL_YEAR });
      persistPlan(fresh, 'Reset timeline to 08ADVSCA 2027 baseline.');
    });

    // Mark Missed / Restore
    rootEl.querySelectorAll('[data-tl-open-missed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingMissedSlot = {
          slotKey: btn.getAttribute('data-tl-open-missed'),
          date: btn.getAttribute('data-tl-missed-date'),
          periodLabel: btn.getAttribute('data-tl-missed-period') || 'Period',
        };
        render();
      });
    });

    rootEl.querySelector('[data-tl-cancel-missed]')?.addEventListener('click', () => {
      pendingMissedSlot = null;
      render();
    });

    rootEl.querySelectorAll('[data-tl-missed-form]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const slotKey = form.getAttribute('data-tl-missed-form');
        if (!slotKey || !pendingMissedSlot) return;
        const fd = new FormData(/** @type {HTMLFormElement} */ (form));
        const nextPlan = structuredClone(plan);
        if (!nextPlan.missedSlots.some((m) => m.slotKey === slotKey)) {
          nextPlan.missedSlots.push({
            slotKey,
            date: pendingMissedSlot.date,
            slotId: slotKey.split('__')[1] || '',
            periodLabel: pendingMissedSlot.periodLabel,
            reason: String(fd.get('reason') || 'other'),
            note: String(fd.get('note') || '').trim(),
          });
        }
        pendingMissedSlot = null;
        persistPlan(nextPlan, 'Marked class missed and shifted unpinned lessons forward.');
      });
    });

    rootEl.querySelectorAll('[data-tl-restore-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotKey = btn.getAttribute('data-tl-restore-slot');
        const nextPlan = structuredClone(plan);
        nextPlan.missedSlots = nextPlan.missedSlots.filter((m) => m.slotKey !== slotKey);
        persistPlan(nextPlan, 'Restored class meeting and re-aligned lessons.');
      });
    });

    // Move / Edit / Delete Items
    rootEl.querySelectorAll('[data-tl-move-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.getAttribute('data-tl-move-item');
        const dir = Number.parseInt(btn.getAttribute('data-tl-dir') || '0', 10);
        const nextPlan = structuredClone(plan);
        const item = nextPlan.items.find((i) => i.id === itemId);
        if (!item || !dir) return;
        const siblings = nextPlan.items
          .filter((i) => i.unitId === item.unitId && !i.pinnedDate)
          .sort((a, b) => (a.order || 0) - (b.order || 0));
        const idx = siblings.findIndex((i) => i.id === itemId);
        const swapIdx = idx + dir;
        if (idx === -1 || swapIdx < 0 || swapIdx >= siblings.length) return;
        const tmpOrder = siblings[idx].order;
        siblings[idx].order = siblings[swapIdx].order;
        siblings[swapIdx].order = tmpOrder;
        persistPlan(nextPlan, 'Updated lesson order.');
      });
    });

    rootEl.querySelectorAll('[data-tl-edit-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.getAttribute('data-tl-edit-item');
        editingItemId = editingItemId === itemId ? null : itemId;
        render();
      });
    });

    rootEl.querySelector('[data-tl-cancel-edit]')?.addEventListener('click', () => {
      editingItemId = null;
      render();
    });

    rootEl.querySelectorAll('[data-tl-edit-item-form]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const itemId = form.getAttribute('data-tl-edit-item-form');
        const fd = new FormData(/** @type {HTMLFormElement} */ (form));
        const nextPlan = structuredClone(plan);
        const item = nextPlan.items.find((i) => i.id === itemId);
        if (!item) return;
        item.title = String(fd.get('title') || item.title).trim();
        item.periodsNeeded = Math.min(8, Math.max(1, Number.parseInt(String(fd.get('periodsNeeded') || item.periodsNeeded), 10) || 1));
        const pinDate = String(fd.get('pinnedDate') || '').trim() || null;
        const completedDateInput = String(fd.get('completedDate') || '').trim() || null;
        const statusInput = String(fd.get('status') || 'draft');
        item.pinnedDate = pinDate;
        item.completedDate = !pinDate && statusInput === 'completed'
          ? (completedDateInput || getMelbourneTodayKey())
          : null;
        item.status = pinDate
          ? 'pinned-assessment'
          : statusInput === 'completed'
            ? 'completed'
            : statusInput === 'ready'
              ? 'ready'
              : 'draft';
        editingItemId = null;
        persistPlan(nextPlan, `Updated "${item.title}".`);
      });
    });

    rootEl.querySelectorAll('[data-tl-delete-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.getAttribute('data-tl-delete-item');
        const nextPlan = structuredClone(plan);
        nextPlan.items = nextPlan.items.filter((i) => i.id !== itemId);
        persistPlan(nextPlan, 'Removed item from timeline.');
      });
    });

    // Private Teacher Notes
    rootEl.querySelectorAll('[data-tl-edit-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.getAttribute('data-tl-edit-note');
        editingNoteItemId = editingNoteItemId === itemId ? null : itemId;
        render();
      });
    });

    rootEl.querySelector('[data-tl-cancel-note]')?.addEventListener('click', () => {
      editingNoteItemId = null;
      render();
    });

    rootEl.querySelectorAll('[data-tl-note-form]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const itemId = form.getAttribute('data-tl-note-form');
        if (!itemId) return;
        const fd = new FormData(/** @type {HTMLFormElement} */ (form));
        const noteText = String(fd.get('noteText') || '').trim();
        const nextNotes = { ...notesByItemId };
        if (noteText) {
          nextNotes[itemId] = noteText;
        } else {
          delete nextNotes[itemId];
        }
        editingNoteItemId = null;
        persistNotes(nextNotes);
      });
    });
  }

  return {
    mount(container, opts = {}) {
      rootEl = container;
      const nextClassId = opts.classId || null;
      const classChanged = nextClassId !== classId;
      classId = nextClassId;
      className = opts.className || '';
      teacherUid = opts.teacherUid || null;
      assignments = Array.isArray(opts.assignments) ? opts.assignments : [];
      rosterMemberships = Array.isArray(opts.rosterMemberships) ? opts.rosterMemberships : [];
      catalog = opts.catalog || { publicLessons: [], privateLessons: [] };
      if (Array.isArray(opts.lessonLogs)) {
        lessonLogs = opts.lessonLogs;
      }
      onAssignResource = typeof opts.onAssignResource === 'function' ? opts.onAssignResource : null;
      onBulkSaveVisibility = typeof opts.onBulkSaveVisibility === 'function' ? opts.onBulkSaveVisibility : null;
      onUpdateAssignment = typeof opts.onUpdateAssignment === 'function' ? opts.onUpdateAssignment : null;
      onWithdrawAssignment = typeof opts.onWithdrawAssignment === 'function' ? opts.onWithdrawAssignment : null;
      onLessonLogsChanged = typeof opts.onLessonLogsChanged === 'function' ? opts.onLessonLogsChanged : null;
      onDrawerChange = typeof opts.onDrawerChange === 'function' ? opts.onDrawerChange : null;
      if (classChanged || !plan) {
        activeDrawer = null;
        releasesMode = 'individual';
        bulkDraftChecked = null;
        pendingMissedSlot = null;
        editingNoteItemId = null;
        editingItemId = null;
        editingAssignmentId = null;
        activeLogSlotKey = null;
        logDraft = null;
        clearFeedback();
        refresh(true);
      } else {
        render();
      }
    },
    openReleasesDrawer(opts = {}) {
      activeDrawer = 'releases';
      releasesMode = opts?.mode === 'bulk' ? 'bulk' : 'individual';
      bulkDraftChecked = null;
      clearFeedback();
      render();
    },
    openLatestLessonLog() {
      const openNow = () => {
        const activePlan = plan || createDefaultYearlyTimelinePlan({ classId });
        const todayKey = getMelbourneTodayKey();
        const projection = projectClassTimeline({
          plan: activePlan,
          todayKey,
          assignments,
          notesByItemId,
        });
        const loggableRows = (projection.rows || []).filter(
          (r) => r.slotKey && r.rowType !== 'holiday' && r.rowType !== 'missed' && r.rowType !== 'completed-prior'
        );
        const targetRow =
          loggableRows.find((r) => r.isToday) ||
          [...loggableRows].reverse().find((r) => r.date && r.date <= todayKey) ||
          projection.nextLessonRow ||
          loggableRows[0] ||
          null;
        if (!targetRow || !targetRow.slotKey) return;
        termFilter = 'all';
        unitFilter = 'all';
        searchQuery = '';
        const logId = sanitizeLessonLogId(targetRow.slotKey);
        const existingLog = lessonLogs.find((l) => l.logId === logId) || null;
        activeLogSlotKey = targetRow.slotKey;
        logDraft = buildInitialLogDraft(targetRow, existingLog);
        clearFeedback();
        render();
        requestAnimationFrame(() => {
          const panel = rootEl?.querySelector('[data-tl-log-panel], [data-tl-slot-log]');
          panel?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      };
      if (loading) {
        void refresh(false).then(openNow);
      } else {
        openNow();
      }
    },
    closeReleasesDrawer() {
      if (activeDrawer === 'releases') {
        activeDrawer = null;
        bulkDraftChecked = null;
        render();
      }
    },
    setAssignments(nextAssignments) {
      assignments = Array.isArray(nextAssignments) ? nextAssignments : [];
      bulkDraftChecked = null;
      render();
    },
    setLessonLogs(nextLogs) {
      lessonLogs = Array.isArray(nextLogs) ? nextLogs : [];
      render();
    },
    refresh() {
      return refresh(true);
    },
    unmount() {
      rootEl = null;
    },
  };
}
