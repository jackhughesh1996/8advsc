import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { MISSED_REASONS, createDefaultYearlyTimelinePlan } from './timeline-seed.js';
import {
  formatTimelineDateKey,
  getMelbourneTodayKey,
  projectClassTimeline,
} from './timeline-engine.js';
import { loadClassTimelinePlan } from './timeline-service.js';

function getReasonLabel(reasonId) {
  return MISSED_REASONS.find((r) => r.id === reasonId)?.label || 'Scheduled disruption';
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

export function createStudentTimelineController() {
  let rootEl = null;
  let classId = null;
  let className = '';
  let assignments = [];
  let planExists = false;
  let plan = null;
  let loading = false;
  let errorMessage = '';
  let termFilter = 'all';
  let unitFilter = 'all';
  let searchQuery = '';

  async function refresh(forceRefresh = false) {
    if (!classId) {
      planExists = false;
      plan = createDefaultYearlyTimelinePlan({ classId: 'preview-class' });
      loading = false;
      render();
      return;
    }

    loading = true;
    errorMessage = '';
    render();
    try {
      const res = await loadClassTimelinePlan(classId, { forceRefresh });
      planExists = Boolean(res.exists);
      plan = res.plan;
    } catch (err) {
      errorMessage = err?.message || 'Unable to load class yearly timeline.';
      if (!plan) {
        plan = createDefaultYearlyTimelinePlan({ classId });
      }
    } finally {
      loading = false;
      render();
    }
  }

  function render() {
    if (!rootEl) return;
    if (loading && !plan) {
      rootEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading yearly roadmap…</p></div>`;
      return;
    }

    const activePlan = plan || createDefaultYearlyTimelinePlan({ classId: classId || 'preview-class' });
    const todayKey = getMelbourneTodayKey();
    // Never pass teacher notes to student projection
    const projection = projectClassTimeline({
      plan: activePlan,
      todayKey,
      assignments,
      notesByItemId: null,
    });

    const lessonRows = projection.rows.filter((r) => r.rowType === 'lesson' || r.rowType === 'completed-prior');
    const completedLessons = lessonRows.filter((r) => r.isPast).length;
    const totalLessons = lessonRows.length;

    const queryLower = searchQuery.trim().toLowerCase();
    const visibleUnits = projection.unitSummaries.filter((u) => {
      if (unitFilter !== 'all' && u.id !== unitFilter) return false;
      if (termFilter !== 'all') {
        const hasInTerm = projection.rows.some((r) => r.unitId === u.id && r.termId === termFilter);
        if (!hasInTerm) return false;
      }
      return true;
    });

    rootEl.innerHTML = `
      <div class="tl-shell tl-student-shell" data-student-timeline-root>
        <div class="tcd-panel-header">
          <div class="tcd-panel-header-copy">
            <h2>Yearly Roadmap${className ? ` · ${escapeHtml(className)}` : ''}</h2>
            <p>Full-year 4-term course plan on your Week A / Week B timetable. Future lessons marked <strong>Planned (Draft)</strong> are rough-draft topics and dates automatically adjust when classes are missed.</p>
          </div>
        </div>

        ${
          errorMessage
            ? `<div class="tl-banner tl-banner-danger" role="alert">${escapeHtml(errorMessage)}</div>`
            : ''
        }
        ${
          !planExists
            ? `<div class="tl-banner tl-banner-info">Showing the baseline Year 8 Advanced Science yearly roadmap. Your teacher may customize timetable slots or unit dates for your class.</div>`
            : ''
        }

        <div class="tcd-desk-kpi-strip tl-kpi-strip">
          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Up Next in Class</div>
            <div class="tl-kpi-main">${escapeHtml(projection.nextLessonRow ? projection.nextLessonRow.effectiveTitle : 'Course complete')}</div>
            <div class="tcd-kpi-sub tl-mono">
              ${
                projection.nextLessonRow
                  ? `${escapeHtml(formatTimelineDateKey(projection.nextLessonRow.date))} · ${projection.nextLessonRow.cycle ? `Week ${projection.nextLessonRow.cycle} · ` : ''}${escapeHtml(projection.nextLessonRow.periodLabel)}`
                  : 'All lessons finished'
              }
            </div>
          </div>

          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Next Pinned Assessment</div>
            <div class="tl-kpi-main">${escapeHtml(projection.upcomingPinnedCat ? projection.upcomingPinnedCat.effectiveTitle : 'None scheduled')}</div>
            <div class="tcd-kpi-sub tl-mono">
              ${
                projection.upcomingPinnedCat
                  ? `${escapeHtml(formatTimelineDateKey(projection.upcomingPinnedCat.date))} · Fixed CAT date`
                  : 'No pinned assessments yet'
              }
            </div>
          </div>

          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Year Progress</div>
            <div class="sn-kpi-val tl-mono">${completedLessons}<span class="tcd-kpi-slash">/</span><span class="sn-kpi-denom">${totalLessons}</span></div>
            <div class="tcd-kpi-sub">Scheduled class sessions elapsed</div>
          </div>

          <div class="sn-kpi-cell">
            <div class="sn-kpi-label">Current Unit</div>
            <div class="tl-kpi-main">${escapeHtml(projection.currentUnitSummary ? projection.currentUnitSummary.title : '—')}</div>
            <div class="tcd-kpi-sub">${projection.missedCount > 0 ? `${projection.missedCount} missed class(es) adjusted` : 'On original pacing'}</div>
          </div>
        </div>

        <div class="tl-filter-bar">
          <div class="tl-term-tabs" role="tablist" aria-label="Filter roadmap by term">
            <button type="button" class="tl-term-tab ${termFilter === 'all' ? 'is-active' : ''}" data-stl-term="all">All Year</button>
            ${activePlan.terms
              .map(
                (t) => `<button type="button" class="tl-term-tab ${termFilter === t.id ? 'is-active' : ''}" data-stl-term="${escapeHtml(t.id)}">${escapeHtml(t.name)}</button>`,
              )
              .join('')}
          </div>
          <div class="tl-filter-controls">
            <select class="input-field input-field-sm" data-stl-unit-filter aria-label="Filter by unit">
              <option value="all" ${unitFilter === 'all' ? 'selected' : ''}>All Units</option>
              ${projection.unitSummaries
                .map((u) => `<option value="${escapeHtml(u.id)}" ${unitFilter === u.id ? 'selected' : ''}>${escapeHtml(u.title)}</option>`)
                .join('')}
            </select>
            <input
              type="search"
              class="input-field input-field-sm"
              data-stl-search
              value="${escapeHtml(searchQuery)}"
              placeholder="Search topic or date…"
              aria-label="Search yearly roadmap"
            />
            <button type="button" class="btn btn-ghost btn-sm" data-stl-jump-today>Today</button>
          </div>
        </div>

        <div class="tl-units-stack">
          ${visibleUnits
            .map((unit) => {
              const unitRows = projection.rows.filter((r) => {
                if (r.unitId !== unit.id) return false;
                if (termFilter !== 'all' && r.termId !== termFilter) return false;
                if (queryLower) {
                  const hay = `${r.effectiveTitle || ''} ${r.date || ''} ${r.periodLabel || ''} ${r.holidayName || ''}`.toLowerCase();
                  if (!hay.includes(queryLower)) return false;
                }
                return true;
              });

              return `
                <section class="tcd-sub-panel tl-unit-card" data-stl-unit-id="${escapeHtml(unit.id)}">
                  <header class="tl-unit-head">
                    <div class="tl-unit-title-wrap">
                      <h3>${escapeHtml(unit.title)}</h3>
                      <div class="tl-unit-meta tl-mono">
                        ${
                          unit.firstDate
                            ? `${escapeHtml(formatTimelineDateKey(unit.firstDate))} – ${escapeHtml(formatTimelineDateKey(unit.lastDate || unit.firstDate))}`
                            : 'Tentative window'
                        }
                        ${unit.openPeriods > 0 ? ` · ${unit.openPeriods} open slots (TBD)` : ''}
                        ${unit.pinnedAssessments.length > 0 ? ` · ${unit.pinnedAssessments.length} Pinned Assessment` : ''}
                      </div>
                    </div>
                  </header>

                  ${
                    unitRows.length === 0
                      ? `<p class="tl-muted-hint">No sessions match this filter.</p>`
                      : `
                        <div class="tl-rows-list">
                          ${unitRows
                            .map((row) => {
                              const anchorClass = row.isToday ? 'tl-row-today' : row.isUpNext ? 'tl-row-upnext' : '';
                              const isPrior = row.rowType === 'completed-prior';
                              const dateMeta = isPrior
                                ? `${formatTimelineDateKey(row.date, true)} · 2026 Step Up`
                                : `${formatTimelineDateKey(row.date)}${row.cycle ? ` · Week ${row.cycle}` : ''}${row.termWeek ? ` (W${row.termWeek})` : ''} · ${row.periodLabel}${row.startTime ? ` · ${row.startTime}` : ''}`;

                              if (row.rowType === 'auto-cancelled') {
                                return `
                                  <div class="tl-row tl-row-autocancelled">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title tl-struck">No class — ${escapeHtml(row.holidayName || 'School event')}</span>
                                        <span class="tl-status-text tl-tone-muted">${escapeHtml(getAutoCancelLabel(row.holidayCategory))}</span>
                                      </div>
                                    </div>
                                  </div>
                                `;
                              }

                              if (row.rowType === 'missed') {
                                return `
                                  <div class="tl-row tl-row-missed ${anchorClass}">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title tl-struck">No class — ${escapeHtml(getReasonLabel(row.missed?.reason))}</span>
                                        <span class="tl-status-text tl-tone-muted">Missed</span>
                                      </div>
                                    </div>
                                  </div>
                                `;
                              }

                              if (row.rowType === 'open-slot') {
                                return `
                                  <div class="tl-row tl-row-open-slot ${anchorClass}">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title">To Be Announced · Open Lesson Slot (${row.openSlotIndex}/${row.openSlotTotal})</span>
                                        <span class="tl-status-text tl-tone-open">Planned (Draft)</span>
                                      </div>
                                    </div>
                                  </div>
                                `;
                              }

                              if (row.rowType === 'buffer') {
                                return `
                                  <div class="tl-row tl-row-buffer ${anchorClass}">
                                    <div class="tl-row-main">
                                      <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                      <div class="tl-row-title-line">
                                        <span class="tl-row-title">Revision / Catch-up Buffer Window</span>
                                        <span class="tl-status-text tl-tone-ok">Buffer</span>
                                      </div>
                                    </div>
                                  </div>
                                `;
                              }

                              const isPinned = row.rowType === 'pinned';
                              const statusLabel = isPinned
                                ? 'Pinned Assessment · Fixed date'
                                : isPrior
                                  ? 'Completed · 2026 Step Up'
                                  : row.isUpNext
                                    ? 'Up Next'
                                    : row.isPast
                                      ? 'Completed'
                                      : row.releasedToStudents
                                        ? 'Ready'
                                        : 'Planned (Draft)';
                              const statusTone = isPinned
                                ? 'accent'
                                : isPrior
                                  ? 'ok'
                                  : row.isUpNext
                                    ? 'accent'
                                    : row.releasedToStudents
                                      ? 'ok'
                                      : 'muted';

                              return `
                                <div class="tl-row ${isPinned ? 'tl-row-pinned' : isPrior ? 'tl-row-completed-prior' : 'tl-row-lesson'} ${anchorClass}">
                                  <div class="tl-row-main">
                                    <div class="tl-row-meta tl-mono">
                                      ${escapeHtml(dateMeta)}
                                      ${row.partTotal > 1 ? ` · Part ${row.partIndex}/${row.partTotal}` : ''}
                                    </div>
                                    <div class="tl-row-title-line">
                                      <span class="tl-row-title">${escapeHtml(row.effectiveTitle)}</span>
                                      <span class="tl-status-text tl-tone-${statusTone}">${escapeHtml(statusLabel)}</span>
                                    </div>
                                  </div>
                                  ${
                                    row.lessonHref
                                      ? `
                                        <div class="tl-row-actions">
                                          <a class="btn btn-primary btn-sm" href="${escapeHtml(row.lessonHref)}" target="_blank" rel="noopener">Open Lesson</a>
                                          ${row.worksheetHref ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(row.worksheetHref)}" target="_blank" rel="noopener">Worksheet</a>` : ''}
                                        </div>
                                      `
                                      : ''
                                  }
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
            unitFilter === 'all' && (termFilter === 'all' || termFilter === 't4') && projection.postExamSection?.rows?.length > 0
              ? (() => {
                  const pe = projection.postExamSection;
                  const filteredPeRows = pe.rows.filter((r) => {
                    if (!queryLower) return true;
                    const hay = `${r.effectiveTitle || ''} ${r.date || ''} ${r.periodLabel || ''} ${r.holidayName || ''}`.toLowerCase();
                    return hay.includes(queryLower);
                  });
                  if (queryLower && filteredPeRows.length === 0) return '';
                  return `
                    <section class="tcd-sub-panel tl-unit-card" data-stl-post-exam-section>
                      <header class="tl-unit-head">
                        <div class="tl-unit-title-wrap">
                          <h3>${escapeHtml(pe.title)}</h3>
                          <div class="tl-unit-meta tl-mono">
                            ${pe.firstDate ? `${escapeHtml(formatTimelineDateKey(pe.firstDate))} – ${escapeHtml(formatTimelineDateKey(pe.lastDate || pe.firstDate))}` : 'After Semester 2 Exams'}
                            · ${pe.openCount} post-exam periods
                          </div>
                        </div>
                      </header>
                      <div class="tl-rows-list">
                        ${filteredPeRows
                          .map((row) => {
                            const dateMeta = `${formatTimelineDateKey(row.date)}${row.cycle ? ` · Week ${row.cycle}` : ''}${row.termWeek ? ` (W${row.termWeek})` : ''} · ${row.periodLabel}${row.startTime ? ` · ${row.startTime}` : ''}`;
                            if (row.rowType === 'auto-cancelled') {
                              return `
                                <div class="tl-row tl-row-autocancelled">
                                  <div class="tl-row-main">
                                    <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                    <div class="tl-row-title-line">
                                      <span class="tl-row-title tl-struck">No class — ${escapeHtml(row.holidayName || 'School event')}</span>
                                      <span class="tl-status-text tl-tone-muted">${escapeHtml(getAutoCancelLabel(row.holidayCategory))}</span>
                                    </div>
                                  </div>
                                </div>
                              `;
                            }
                            if (row.rowType === 'missed') {
                              return `
                                <div class="tl-row tl-row-missed">
                                  <div class="tl-row-main">
                                    <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                    <div class="tl-row-title-line">
                                      <span class="tl-row-title tl-struck">No class — ${escapeHtml(getReasonLabel(row.missed?.reason))}</span>
                                      <span class="tl-status-text tl-tone-muted">Missed</span>
                                    </div>
                                  </div>
                                </div>
                              `;
                            }
                            return `
                              <div class="tl-row tl-row-post-exam">
                                <div class="tl-row-main">
                                  <div class="tl-row-meta tl-mono">${escapeHtml(dateMeta)}</div>
                                  <div class="tl-row-title-line">
                                    <span class="tl-row-title">To Be Announced · Post-Exam / Step-Up Session (${row.openSlotIndex}/${row.openSlotTotal})</span>
                                    <span class="tl-status-text tl-tone-open">Planned (Draft)</span>
                                  </div>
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

    wireEvents();
  }

  function wireEvents() {
    if (!rootEl) return;

    rootEl.querySelectorAll('[data-stl-term]').forEach((btn) => {
      btn.addEventListener('click', () => {
        termFilter = btn.getAttribute('data-stl-term') || 'all';
        render();
      });
    });

    rootEl.querySelector('[data-stl-unit-filter]')?.addEventListener('change', (e) => {
      unitFilter = /** @type {HTMLSelectElement} */ (e.target).value || 'all';
      render();
    });

    rootEl.querySelector('[data-stl-search]')?.addEventListener('input', (e) => {
      searchQuery = /** @type {HTMLInputElement} */ (e.target).value || '';
      render();
      const input = /** @type {HTMLInputElement | null} */ (rootEl?.querySelector('[data-stl-search]'));
      if (input) {
        input.focus();
        input.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });

    rootEl.querySelector('[data-stl-jump-today]')?.addEventListener('click', () => {
      const target = rootEl?.querySelector('.tl-row-today, .tl-row-upnext');
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  return {
    mount(container, opts = {}) {
      rootEl = container;
      const nextClassId = opts.classId || null;
      const classChanged = nextClassId !== classId;
      classId = nextClassId;
      className = opts.className || '';
      assignments = Array.isArray(opts.assignments) ? opts.assignments : [];
      if (classChanged || !plan) {
        refresh(false);
      } else {
        render();
      }
    },
    setAssignments(nextAssignments) {
      assignments = Array.isArray(nextAssignments) ? nextAssignments : [];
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
