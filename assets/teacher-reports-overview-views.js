// @ts-check
import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { REPORT_PERIODS, SOC_REPORT_CRITERIA } from './reporting-rubric.js';
import { computeStudentCatEvaluation, termMatchesReportPeriod } from './cat-marking-engine.js';

/**
 * Build unified student rows combining CAT evaluations, live Formative Tests,
 * and 5x5 Mid-Semester Behaviour report status for the single-page Overview matrix.
 * @param {{
 *   periodId: string,
 *   cats: Array<any>,
 *   markbooksByCatId: Record<string, any>,
 *   formativeOverview: { tests: Array<any>, byTestId: Record<string, Record<string, any>> },
 *   computedBehaviourRows: Array<any>,
 * }} opts
 */
export function buildUnifiedOverviewData({
  periodId,
  cats,
  markbooksByCatId,
  formativeOverview,
  computedBehaviourRows,
}) {
  const periodCats = (Array.isArray(cats) ? cats : []).filter(
    (c) => !c.archived && termMatchesReportPeriod(c.termId, periodId),
  );
  const formativeTests = Array.isArray(formativeOverview?.tests) ? formativeOverview.tests : [];
  const formativeByTestId = formativeOverview?.byTestId || {};

  let totalCatCells = 0;
  let markedCatCells = 0;
  let countedEvaluations = 0;
  let establishedPlusCount = 0;

  const rows = (Array.isArray(computedBehaviourRows) ? computedBehaviourRows : []).map((bRow) => {
    /** @type {Record<string, any>} */
    const catEvaluations = {};
    for (const cat of periodCats) {
      totalCatCells += 1;
      const mb = markbooksByCatId?.[cat.catId];
      const rawEntry = mb?.students?.[bRow.uid] || {};
      const evaluation = computeStudentCatEvaluation(cat, rawEntry);
      catEvaluations[cat.catId] = evaluation;
      if (evaluation.status !== 'unmarked') {
        markedCatCells += 1;
      }
      if (evaluation.status === 'marked' && evaluation.overallLevel !== null) {
        countedEvaluations += 1;
        if (evaluation.overallLevel >= 3) {
          establishedPlusCount += 1;
        }
      }
    }

    /** @type {Record<string, any>} */
    const studentFormative = {};
    for (const ft of formativeTests) {
      const res = formativeByTestId?.[ft.testId]?.[bRow.uid] || null;
      if (res) {
        studentFormative[ft.testId] = res;
      }
    }

    return {
      uid: bRow.uid,
      studentName: bRow.studentName,
      studentEmail: bRow.studentEmail,
      catEvaluations,
      formativeByTestId: studentFormative,
      behaviourRow: bRow,
      midSemesterFinalised: Boolean(bRow.finalised),
    };
  });

  const markingCompletionPct =
    totalCatCells > 0 ? Math.round((markedCatCells / totalCatCells) * 100) : null;
  const establishedPlusPct =
    countedEvaluations > 0 ? Math.round((establishedPlusCount / countedEvaluations) * 100) : null;

  return {
    periodCats,
    formativeTests,
    rows,
    stats: {
      catsCount: periodCats.length,
      markedCatCells,
      totalCatCells,
      markingCompletionPct,
      formativeCount: formativeTests.length,
      countedEvaluations,
      establishedPlusCount,
      establishedPlusPct,
    },
  };
}

/**
 * Render the single-page Marking & Reports Overview tab HTML.
 * Shows all CATs, Formative Assessments, Yearly Timeline CAT sync prompts,
 * and a Student Assessment Profile comparison drawer.
 * @param {{
 *   className: string,
 *   periodId: string,
 *   periodLabel: string,
 *   searchQuery: string,
 *   overviewColumnFilter: 'all' | 'cats' | 'formative',
 *   cats: Array<any>,
 *   unconfiguredTimelineCats: Array<any>,
 *   markbooksByCatId: Record<string, any>,
 *   formativeOverview: { tests: Array<any>, byTestId: Record<string, Record<string, any>> },
 *   computedBehaviourRows: Array<any>,
 *   selectedOverviewStudentUid: string | null,
 * }} opts
 */
export function renderOverviewTabHtml(opts) {
  const {
    className,
    periodId,
    periodLabel,
    searchQuery,
    overviewColumnFilter,
    unconfiguredTimelineCats,
    selectedOverviewStudentUid,
  } = opts;

  const data = buildUnifiedOverviewData(opts);
  const { periodCats, formativeTests, rows, stats } = data;

  const q = String(searchQuery || '').trim().toLowerCase();
  const visibleRows = q
    ? rows.filter(
        (r) =>
          r.studentName.toLowerCase().includes(q) ||
          r.studentEmail.toLowerCase().includes(q),
      )
    : rows;

  const showCatCols = overviewColumnFilter !== 'formative';
  const showFormativeCols = overviewColumnFilter !== 'cats';
  const visibleCats = showCatCols ? periodCats : [];
  const visibleFormative = showFormativeCols ? formativeTests : [];

  const profileRow = selectedOverviewStudentUid
    ? rows.find((r) => r.uid === selectedOverviewStudentUid) || null
    : null;

  return `
    <div class="rep-overview-section" data-rep-overview-section>
      <div class="tl-filter-bar rep-overview-toolbar">
        <div class="tl-filter-controls">
          <select class="input-field input-field-sm" data-rep-period aria-label="Reporting period">
            ${REPORT_PERIODS.map(
              (p) => `<option value="${escapeHtml(p.id)}" ${periodId === p.id ? 'selected' : ''}>${escapeHtml(p.label)}</option>`,
            ).join('')}
          </select>
          <select class="input-field input-field-sm" data-rep-overview-cols aria-label="Assessment columns">
            <option value="all" ${overviewColumnFilter === 'all' ? 'selected' : ''}>All Assessments (CATs + Formative)</option>
            <option value="cats" ${overviewColumnFilter === 'cats' ? 'selected' : ''}>CATs Only</option>
            <option value="formative" ${overviewColumnFilter === 'formative' ? 'selected' : ''}>Formative Tests Only</option>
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
          <button type="button" class="btn btn-green btn-sm" data-rep-new-cat>+ New CAT</button>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            data-rep-export-overview-csv
            ${rows.length === 0 ? 'disabled' : ''}
          >Export Overview CSV</button>
        </div>
      </div>

      <div class="tcd-desk-kpi-strip tl-kpi-strip">
        <div class="sn-kpi-cell">
          <div class="sn-kpi-label">CATs in Period</div>
          <div class="sn-kpi-val tl-mono">${stats.catsCount}</div>
          <div class="tcd-kpi-sub">${unconfiguredTimelineCats.length > 0 ? `${unconfiguredTimelineCats.length} timeline CAT pending setup` : escapeHtml(periodLabel)}</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="sn-kpi-label">CAT Marking Progress</div>
          <div class="sn-kpi-val tl-mono">${stats.markingCompletionPct !== null ? `${stats.markingCompletionPct}%` : '—'}</div>
          <div class="tcd-kpi-sub tl-mono">${stats.markedCatCells}/${stats.totalCatCells} student marks</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="sn-kpi-label">Formative Tests</div>
          <div class="sn-kpi-val tl-mono">${stats.formativeCount}</div>
          <div class="tcd-kpi-sub">Published &amp; closed class tests</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="sn-kpi-label">Established+ (L3–L5)</div>
          <div class="sn-kpi-val tl-mono">${stats.establishedPlusPct !== null ? `${stats.establishedPlusPct}%` : '—'}</div>
          <div class="tcd-kpi-sub tl-mono">${stats.establishedPlusCount}/${stats.countedEvaluations} marked CATs</div>
        </div>
      </div>

      ${
        unconfiguredTimelineCats.length > 0
          ? `<section class="tcd-panel-box rep-timeline-sync-box" aria-label="Yearly Timeline CATs ready to set up">
              <div class="rep-sync-head">
                <div>
                  <div class="kicker">Synced from Yearly Timeline</div>
                  <p class="rep-sync-copy">${unconfiguredTimelineCats.length} assessment${unconfiguredTimelineCats.length === 1 ? '' : 's'} scheduled on ${escapeHtml(className || 'your')} timeline ${unconfiguredTimelineCats.length === 1 ? 'has' : 'have'} no markbook yet.</p>
                </div>
                <div class="rep-sync-chips">
                  ${unconfiguredTimelineCats
                    .map(
                      (item) => `
                        <button
                          type="button"
                          class="btn btn-outline btn-sm"
                          data-rep-init-timeline-cat="${escapeHtml(item.timelineItemId)}"
                        >+ Set up &ldquo;${escapeHtml(item.title)}&rdquo; (${escapeHtml(String(item.termId || 't1').toUpperCase())})</button>
                      `,
                    )
                    .join('')}
                </div>
              </div>
            </section>`
          : ''
      }

      ${
        visibleRows.length === 0
          ? `<section class="tcd-panel-box"><p class="tl-muted-hint">${
              rows.length === 0
                ? 'No active students enrolled in this class yet. Add students under Roster & Invites.'
                : 'No students match your search.'
            }</p></section>`
          : `<section class="tcd-panel-box rep-matrix-wrap">
              <div class="rep-matrix-caption">
                <span>Showing ${visibleRows.length} student${visibleRows.length === 1 ? '' : 's'} · Click any CAT header to open its markbook spreadsheet, or click a student for their full assessment profile.</span>
              </div>
              <div class="rep-table-scroll">
                <table class="rep-matrix-table rep-overview-table">
                  <thead>
                    <tr>
                      <th class="rep-sticky-col">Student</th>
                      ${visibleCats
                        .map(
                          (cat) => `
                            <th class="rep-col-cat">
                              <button type="button" class="rep-col-jump-btn" data-rep-jump-cat="${escapeHtml(cat.catId)}">
                                <span class="rep-col-title">${escapeHtml(cat.title)}</span>
                                <span class="rep-col-meta tl-mono">${escapeHtml(String(cat.termId || 't1').toUpperCase())} · ${cat.mode === 'direct_rubric' ? 'Rubric' : 'Test'}</span>
                              </button>
                            </th>
                          `,
                        )
                        .join('')}
                      ${visibleFormative
                        .map(
                          (ft) => `
                            <th class="rep-col-formative">
                              <div class="rep-col-title">${escapeHtml(ft.title || 'Formative Test')}</div>
                              <div class="rep-col-meta tl-mono">Formative · ${escapeHtml(ft.mode === 'adaptive' ? 'Adaptive' : 'Standard')}</div>
                            </th>
                          `,
                        )
                        .join('')}
                      <th>Mid-Sem (5×5)</th>
                      <th>Profile</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${visibleRows
                      .map((row) => {
                        const isSelected = selectedOverviewStudentUid === row.uid;
                        return `
                          <tr class="${isSelected ? 'is-selected' : ''}" data-rep-overview-row="${escapeHtml(row.uid)}">
                            <td class="rep-sticky-col">
                              <button type="button" class="rep-student-link" data-rep-open-overview-student="${escapeHtml(row.uid)}">
                                ${escapeHtml(row.studentName)}
                              </button>
                              <div class="rep-student-sub tl-mono">${escapeHtml(row.studentEmail || '')}</div>
                            </td>
                            ${visibleCats
                              .map((cat) => {
                                const ev = row.catEvaluations?.[cat.catId];
                                if (!ev || ev.status === 'unmarked') {
                                  return `<td class="tl-mono tl-muted-hint">—</td>`;
                                }
                                if (ev.status !== 'marked') {
                                  return `<td><span class="rep-level-tag rep-lvl-0">${escapeHtml(ev.status === 'absent' ? 'Absent' : 'Exempt')}</span></td>`;
                                }
                                const lvl = ev.overallLevel;
                                const meta = ev.overallMeta;
                                const scoreLine =
                                  ev.mode === 'question_test' && ev.totalPct !== null
                                    ? `${ev.totalEarned}/${ev.totalMax} (${Math.round(ev.totalPct)}%)`
                                    : 'Direct Rubric';
                                return `
                                  <td>
                                    ${
                                      lvl && meta
                                        ? `<span class="rep-level-tag rep-lvl-${lvl}">${lvl} · ${escapeHtml(meta.compactLabel)}</span>`
                                        : `<span class="rep-level-tag rep-lvl-0">Unrated</span>`
                                    }
                                    <div class="rep-cell-sub tl-mono">${escapeHtml(scoreLine)}${ev.finalised ? ' · Ready' : ''}</div>
                                  </td>
                                `;
                              })
                              .join('')}
                            ${visibleFormative
                              .map((ft) => {
                                const res = row.formativeByTestId?.[ft.testId];
                                if (!res) {
                                  return `<td class="tl-mono tl-muted-hint">—</td>`;
                                }
                                return `
                                  <td>
                                    <div class="tl-mono rep-ft-score">${res.earned}/${res.max} <strong>(${res.pct}%)</strong></div>
                                    ${
                                      res.adaptiveLevel
                                        ? `<div class="rep-cell-sub">${escapeHtml(res.adaptiveLevel)}</div>`
                                        : ''
                                    }
                                  </td>
                                `;
                              })
                              .join('')}
                            <td>
                              <button
                                type="button"
                                class="text-action tl-mono"
                                data-rep-jump-behaviour="${escapeHtml(row.uid)}"
                              >${row.midSemesterFinalised ? 'Finalised' : 'Draft'}</button>
                            </td>
                            <td>
                              <button
                                type="button"
                                class="btn ${isSelected ? 'btn-primary' : 'btn-outline'} btn-sm"
                                data-rep-open-overview-student="${escapeHtml(row.uid)}"
                              >${isSelected ? 'Viewing' : 'Profile'}</button>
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

      ${
        profileRow
          ? renderOverviewStudentProfileDrawer({
              row: profileRow,
              cats: periodCats,
              formativeTests,
              periodLabel,
            })
          : ''
      }
    </div>
  `;
}

/**
 * Side-by-side comparison drawer for one student across all CATs, Formative Tests, and 5x5 Behaviour.
 * @param {{ row: any, cats: Array<any>, formativeTests: Array<any>, periodLabel: string }} opts
 */
function renderOverviewStudentProfileDrawer({ row, cats, formativeTests, periodLabel }) {
  return `
    <section class="tcd-panel-box rep-evidence-drawer" data-rep-overview-drawer="${escapeHtml(row.uid)}" aria-label="Student assessment profile">
      <div class="tl-drawer-head">
        <div>
          <div class="kicker">Student Assessment Profile · ${escapeHtml(periodLabel)}</div>
          <h3>${escapeHtml(row.studentName)}</h3>
          <p class="tl-mono">${escapeHtml(row.studentEmail || '')}</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" data-rep-close-overview-student>Close</button>
      </div>

      <div class="rep-drawer-grid">
        <div class="rep-drawer-col">
          <h4 class="rep-subhead">CAT Performance &amp; Compass Bands (${cats.length})</h4>
          ${
            cats.length === 0
              ? `<p class="tl-muted-hint">No CATs configured for ${escapeHtml(periodLabel)} yet.</p>`
              : `<div class="rep-criteria-cards">
                  ${cats
                    .map((cat) => {
                      const ev = row.catEvaluations?.[cat.catId];
                      const meta = ev?.overallMeta;
                      return `
                        <article class="rep-crit-card">
                          <div class="rep-crit-top">
                            <div>
                              <strong>${escapeHtml(cat.title)}</strong>
                              <div class="tl-muted-hint tl-mono">${escapeHtml(String(cat.termId || '').toUpperCase())} · ${cat.mode === 'direct_rubric' ? 'Direct Rubric' : 'Question-Mapped Test'}</div>
                            </div>
                            <button
                              type="button"
                              class="btn btn-outline btn-sm"
                              data-rep-open-in-cat="${escapeHtml(cat.catId)}:${escapeHtml(row.uid)}"
                            >Open Markbook</button>
                          </div>
                          ${
                            !ev || ev.status === 'unmarked'
                              ? `<div class="tl-muted-hint">Not yet marked.</div>`
                              : ev.status !== 'marked'
                                ? `<div><span class="rep-level-tag rep-lvl-0">${escapeHtml(ev.status)}</span></div>`
                                : `<div class="rep-profile-cat-body">
                                    <div class="rep-profile-band-row">
                                      <span class="rep-level-tag rep-lvl-${ev.overallLevel || 0}">
                                        ${ev.overallLevel ? `${ev.overallLevel} · ${escapeHtml(meta?.label || '')}` : 'Unrated'}
                                      </span>
                                      ${
                                        ev.mode === 'question_test' && ev.totalPct !== null
                                          ? `<span class="tl-mono">${ev.totalEarned}/${ev.totalMax} (${Math.round(ev.totalPct)}%)</span>`
                                          : ''
                                      }
                                    </div>
                                    <div class="rep-profile-crit-list">
                                      ${(cat.criteria || [])
                                        .map((/** @type {any} */ c) => {
                                          const cb = ev.criteriaBreakdown?.[c.id];
                                          return `<span class="rep-profile-crit-item tl-mono">${escapeHtml(c.label)}: <strong>${cb?.meta ? `${cb.effectiveLevel} · ${escapeHtml(cb.meta.compactLabel)}` : '—'}</strong>${cb?.pct !== null && cb?.pct !== undefined ? ` (${Math.round(cb.pct)}%)` : ''}</span>`;
                                        })
                                        .join('')}
                                    </div>
                                    ${
                                      ev.compassComment
                                        ? `<p class="rep-profile-comment-preview">${escapeHtml(ev.compassComment)}</p>`
                                        : ''
                                    }
                                  </div>`
                          }
                        </article>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>

        <div class="rep-drawer-col">
          <h4 class="rep-subhead">Formative Assessments (${formativeTests.length})</h4>
          ${
            formativeTests.length === 0
              ? `<p class="tl-muted-hint">No published or closed Formative Tests for this class yet.</p>`
              : `<div class="rep-criteria-cards" style="margin-bottom: 14px;">
                  ${formativeTests
                    .map((ft) => {
                      const res = row.formativeByTestId?.[ft.testId];
                      return `
                        <div class="rep-crit-card">
                          <div class="rep-crit-top">
                            <strong>${escapeHtml(ft.title || 'Formative Test')}</strong>
                            <span class="tl-mono">${res ? `${res.earned}/${res.max} (${res.pct}%)` : 'No attempt'}</span>
                          </div>
                          ${
                            res?.adaptiveLevel
                              ? `<div class="tl-muted-hint tl-mono">Adaptive Rubric: ${escapeHtml(res.adaptiveLevel)}</div>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }

          <div class="rep-comment-box">
            <div class="rep-comment-head">
              <h4 class="rep-subhead" style="margin:0;">Mid-Semester 5×5 Behaviour Summary</h4>
              <button type="button" class="btn btn-secondary btn-sm" data-rep-jump-behaviour="${escapeHtml(row.uid)}">Edit 5×5 Evidence</button>
            </div>
            <div class="rep-profile-crit-list">
              ${SOC_REPORT_CRITERIA.map((c) => {
                const rating = row.behaviourRow?.ratings?.[c.key];
                return `<span class="rep-profile-crit-item tl-mono">${escapeHtml(c.shortLabel)}: <strong>${rating?.level ? `${rating.level} · ${escapeHtml(rating.label)}` : 'Unlogged'}</strong></span>`;
              }).join('')}
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}
