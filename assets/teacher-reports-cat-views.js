// @ts-check
import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  CAT_COMPASS_LEVELS,
  CAT_CRITERION_PRESETS,
  CAT_TERM_OPTIONS,
  getCompassLevelMeta,
  normalizeCompassLevel,
} from './cat-marking-engine.js';

/**
 * Render the CAT Markbook & Compass Studio tab HTML.
 * Supports Question-Mapped Tests (keyboard-friendly spreadsheet + item analytics)
 * and Direct Rubric Tasks (direct 1-5 Compass band scoring), plus instant Compass comments.
 * @param {{
 *   className: string,
 *   cats: Array<any>,
 *   unconfiguredTimelineCats: Array<any>,
 *   activeCat: any | null,
 *   showCatConfig: boolean,
 *   configDraft: any | null,
 *   showCustomCatForm: boolean,
 *   customCatForm: { title: string, termId: string, mode: 'question_test' | 'direct_rubric', dueDate: string },
 *   dirty: boolean,
 *   saving: boolean,
 *   statusFilter: 'all' | 'unmarked' | 'marked',
 *   searchQuery: string,
 *   selectedStudentUid: string | null,
 *   computedCatRows: Array<any>,
 *   analytics: any,
 *   copiedCommentUid: string | null,
 * }} opts
 */
export function renderCatMarkbookTabHtml(opts) {
  const {
    className,
    cats,
    unconfiguredTimelineCats,
    activeCat,
    showCatConfig,
    configDraft,
    showCustomCatForm,
    customCatForm,
    dirty,
    saving,
    statusFilter,
    searchQuery,
    selectedStudentUid,
    computedCatRows,
    analytics,
    copiedCommentUid,
  } = opts;

  const qSearch = String(searchQuery || '').trim().toLowerCase();
  const visibleRows = computedCatRows.filter((row) => {
    if (statusFilter === 'marked' && row.evaluation?.status !== 'marked') return false;
    if (statusFilter === 'unmarked' && row.evaluation?.status !== 'unmarked') return false;
    if (qSearch) {
      return (
        row.studentName.toLowerCase().includes(qSearch) ||
        row.studentEmail.toLowerCase().includes(qSearch)
      );
    }
    return true;
  });

  /** @param {any} cat */
  const activeCatMarkedSummary = (cat) => {
    if (activeCat && cat.catId === activeCat.catId && analytics) {
      return `${analytics.markedCount}/${analytics.totalStudents}`;
    }
    return cat.mode === 'direct_rubric' ? 'Rubric' : `${(cat.questions || []).length} Qs`;
  };

  return `
    <div class="cat-workspace" data-cat-markbook-section>
      <section class="tcd-panel-box cat-selector-bar" aria-label="CAT selector and Yearly Timeline sync">
        <div class="cat-selector-top">
          <div class="cat-pill-strip" role="tablist" aria-label="Class CAT assessments">
            ${
              cats.length === 0
                ? `<span class="tl-muted-hint">No CAT markbooks configured yet.</span>`
                : cats
                    .map((cat) => {
                      const isActive = activeCat && cat.catId === activeCat.catId;
                      return `
                        <button
                          type="button"
                          role="tab"
                          aria-selected="${isActive ? 'true' : 'false'}"
                          class="cat-tab-btn ${isActive ? 'is-active' : ''}"
                          data-cat-select="${escapeHtml(cat.catId)}"
                        >
                          <span class="cat-tab-title">${escapeHtml(cat.title)}</span>
                          <span class="cat-tab-meta tl-mono">${escapeHtml(String(cat.termId || 't1').toUpperCase())} · ${escapeHtml(activeCatMarkedSummary(cat))}</span>
                        </button>
                      `;
                    })
                    .join('')
            }
          </div>
          <div class="tl-header-actions">
            <button type="button" class="btn btn-green btn-sm" data-rep-toggle-custom-cat>
              ${showCustomCatForm ? 'Close New CAT' : '+ Custom CAT'}
            </button>
          </div>
        </div>

        ${
          unconfiguredTimelineCats.length > 0
            ? `<div class="cat-timeline-discover">
                <span class="kicker">From Yearly Timeline:</span>
                ${unconfiguredTimelineCats
                  .map(
                    (item) => `
                      <button
                        type="button"
                        class="btn btn-outline btn-sm"
                        data-rep-init-timeline-cat="${escapeHtml(item.timelineItemId)}"
                      >+ Setup &ldquo;${escapeHtml(item.title)}&rdquo; (${escapeHtml(String(item.termId || 't1').toUpperCase())})</button>
                    `,
                  )
                  .join('')}
              </div>`
            : ''
        }

        ${
          showCustomCatForm
            ? renderCustomCatCreationForm(customCatForm)
            : ''
        }
      </section>

      ${
        !activeCat
          ? `<section class="tcd-panel-box cat-empty-state">
              <div class="kicker">CAT Markbook &amp; Compass Studio</div>
              <h3>Set up your first Common Assessment Task</h3>
              <p class="tl-muted-hint">
                Set up any assessment from your ${escapeHtml(className || 'class')} Yearly Timeline above, or click <strong>+ Custom CAT</strong> to create a question-mapped test spreadsheet or a direct 5-level Compass rubric task.
              </p>
            </section>`
          : renderActiveCatWorkspace({
              activeCat,
              showCatConfig,
              configDraft,
              dirty,
              saving,
              statusFilter,
              searchQuery,
              selectedStudentUid,
              computedCatRows,
              visibleRows,
              analytics,
              copiedCommentUid,
            })
      }
    </div>
  `;
}

/** @param {{ title: string, termId: string, mode: string, dueDate: string }} form */
function renderCustomCatCreationForm(form) {
  return `
    <form class="cat-create-form" data-cat-create-form>
      <div class="cat-create-grid">
        <label class="pilot-field">
          <span>CAT Title</span>
          <input
            type="text"
            class="input-field input-field-sm"
            data-cat-new-title
            value="${escapeHtml(form.title || '')}"
            maxlength="160"
            placeholder="e.g. Atoms & Periodic Table Test"
            required
          />
        </label>
        <label class="pilot-field">
          <span>Term</span>
          <select class="input-field input-field-sm" data-cat-new-term>
            ${CAT_TERM_OPTIONS.map(
              (t) => `<option value="${t.id}" ${form.termId === t.id ? 'selected' : ''}>${escapeHtml(t.label)}</option>`,
            ).join('')}
          </select>
        </label>
        <label class="pilot-field">
          <span>Marking Mode</span>
          <select class="input-field input-field-sm" data-cat-new-mode>
            <option value="question_test" ${form.mode !== 'direct_rubric' ? 'selected' : ''}>Question-Mapped Test (Spreadsheet)</option>
            <option value="direct_rubric" ${form.mode === 'direct_rubric' ? 'selected' : ''}>Direct Rubric Task (5-Level Compass)</option>
          </select>
        </label>
        <label class="pilot-field">
          <span>Due Date (optional)</span>
          <input type="date" class="input-field input-field-sm" data-cat-new-date value="${escapeHtml(form.dueDate || '')}" />
        </label>
      </div>
      <div class="cat-create-actions">
        <button type="submit" class="btn btn-primary btn-sm" data-rep-create-custom-cat>Create CAT Markbook</button>
        <button type="button" class="btn btn-ghost btn-sm" data-rep-toggle-custom-cat>Cancel</button>
      </div>
    </form>
  `;
}

/** @param {any} ctx */
function renderActiveCatWorkspace({
  activeCat,
  showCatConfig,
  configDraft,
  dirty,
  saving,
  statusFilter,
  searchQuery,
  selectedStudentUid,
  computedCatRows,
  visibleRows,
  analytics,
  copiedCommentUid,
}) {
  const isQuestionTest = activeCat.mode !== 'direct_rubric';
  const totalMax = (activeCat.questions || []).reduce(
    (/** @type {number} */ sum, /** @type {any} */ q) => sum + (Number(q.maxMarks || 0) || 0),
    0,
  );
  const scaleLegend = CAT_COMPASS_LEVELS.map(
    (l) => `L${l.level} ${l.compactLabel}: ${analytics?.distribution?.[l.level] || 0}`,
  ).join(' · ');

  const selectedRow = selectedStudentUid
    ? computedCatRows.find((/** @type {any} */ r) => r.uid === selectedStudentUid) || null
    : null;

  return `
    <section class="tcd-panel-box cat-active-head">
      <div class="cat-head-row">
        <div>
          <div class="kicker">
            ${escapeHtml(String(activeCat.termId || 't1').toUpperCase())}
            ${activeCat.dueDate ? ` · Due ${escapeHtml(activeCat.dueDate)}` : ''}
            · ${isQuestionTest ? `Question-Mapped Test (${(activeCat.questions || []).length} Qs · ${totalMax} marks)` : 'Direct 5-Level Compass Rubric'}
            ${activeCat.timelineItemId ? ' · Synced with Yearly Timeline' : ''}
          </div>
          <h2 class="cat-active-title">${escapeHtml(activeCat.title)}</h2>
        </div>
        <div class="tl-header-actions">
          <button type="button" class="btn btn-outline btn-sm" data-cat-toggle-config>
            ${showCatConfig ? 'Hide Configuration' : 'Configure Questions & Rubric'}
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-cat-batch-comments ${computedCatRows.length === 0 ? 'disabled' : ''}>
            Generate Compass Drafts
          </button>
          <button type="button" class="btn btn-outline btn-sm" data-cat-export-csv ${computedCatRows.length === 0 ? 'disabled' : ''}>
            Export Compass CSV
          </button>
          <button type="button" class="btn btn-primary btn-sm" data-cat-save-markbook ${saving ? 'disabled' : ''}>
            ${saving ? 'Saving…' : dirty ? 'Save Marks *' : 'Save Marks'}
          </button>
        </div>
      </div>

      <div class="tcd-desk-kpi-strip tl-kpi-strip" style="margin-top: 12px;">
        <div class="sn-kpi-cell">
          <div class="sn-kpi-label">Marked</div>
          <div class="sn-kpi-val tl-mono" data-cat-kpi-marked>${analytics.markedCount}<span class="tcd-kpi-slash">/</span><span class="sn-kpi-denom">${analytics.totalStudents}</span></div>
          <div class="tcd-kpi-sub tl-mono">${analytics.absentCount} absent · ${analytics.exemptCount} exempt</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="sn-kpi-label">${isQuestionTest ? 'Class Mean / Median' : 'Rubric Criteria'}</div>
          <div class="sn-kpi-val tl-mono" data-cat-kpi-avg>
            ${
              isQuestionTest
                ? analytics.classAveragePct !== null
                  ? `${analytics.classAveragePct}%`
                  : '—'
                : `${(activeCat.criteria || []).length}`
            }
          </div>
          <div class="tcd-kpi-sub tl-mono">
            ${
              isQuestionTest
                ? analytics.medianPct !== null
                  ? `Median ${analytics.medianPct}% · /${totalMax} marks`
                  : `Out of ${totalMax} marks`
                : '1 = Req. Support → 5 = Exceeding'
            }
          </div>
        </div>
        <div class="sn-kpi-cell">
          <div class="sn-kpi-label">Established+ (L3–L5)</div>
          <div class="sn-kpi-val tl-mono">${analytics.establishedPlusCount}<span class="tcd-kpi-slash">/</span><span class="sn-kpi-denom">${analytics.markedCount}</span></div>
          <div class="tcd-kpi-sub">At or above expected year level</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="sn-kpi-label">Compass Distribution</div>
          <div class="cat-scale-summary tl-mono">${escapeHtml(scaleLegend)}</div>
          <div class="tcd-kpi-sub">Established = at year level</div>
        </div>
      </div>
    </section>

    ${showCatConfig && configDraft ? renderCatConfigPanel(configDraft) : ''}

    <div class="tl-filter-bar">
      <div class="tl-filter-controls">
        <input
          type="search"
          class="input-field input-field-sm"
          data-rep-search
          value="${escapeHtml(searchQuery)}"
          placeholder="Filter student…"
          aria-label="Filter students"
        />
        <select class="input-field input-field-sm" data-cat-status-filter aria-label="Filter by marking status">
          <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>All Students (${computedCatRows.length})</option>
          <option value="marked" ${statusFilter === 'marked' ? 'selected' : ''}>Marked (${analytics.markedCount})</option>
          <option value="unmarked" ${statusFilter === 'unmarked' ? 'selected' : ''}>Unmarked (${analytics.unmarkedCount})</option>
        </select>
      </div>
      <div class="tl-muted-hint tl-mono cat-kbd-hint">
        ${isQuestionTest ? 'Enter / ↓: next student · Tab: next question · Paste tab-separated marks directly' : 'Score each criterion directly using the 5-level Compass scale'}
      </div>
    </div>

    ${
      visibleRows.length === 0
        ? `<section class="tcd-panel-box"><p class="tl-muted-hint">${
            computedCatRows.length === 0
              ? 'No active students enrolled in this class yet. Add students under Roster & Invites.'
              : 'No students match your current filter.'
          }</p></section>`
        : renderMarkbookSpreadsheet({
            activeCat,
            visibleRows,
            analytics,
            selectedStudentUid,
          })
    }

    ${
      selectedRow
        ? renderCompassCommentStudioDrawer({
            activeCat,
            row: selectedRow,
            rows: computedCatRows,
            saving,
            copiedCommentUid,
          })
        : ''
    }
  `;
}

/** @param {any} draft */
function renderCatConfigPanel(draft) {
  const isQuestionMode = draft.mode !== 'direct_rubric';
  const criteria = Array.isArray(draft.criteria) ? draft.criteria : [];
  const questions = Array.isArray(draft.questions) ? draft.questions : [];

  return `
    <section class="tcd-panel-box cat-config-panel" data-cat-config-panel aria-label="CAT configuration">
      <div class="tl-drawer-head">
        <div>
          <div class="kicker">CAT Setup &amp; Compass Rubric Thresholds</div>
          <h3>Configure ${escapeHtml(draft.title || 'CAT')}</h3>
        </div>
        <button type="button" class="btn btn-danger btn-sm" data-cat-delete>Delete CAT</button>
      </div>

      <div class="cat-cfg-meta-grid">
        <label class="pilot-field">
          <span>Title</span>
          <input type="text" class="input-field input-field-sm" data-cat-cfg-field="title" value="${escapeHtml(draft.title || '')}" maxlength="160" />
        </label>
        <label class="pilot-field">
          <span>Term</span>
          <select class="input-field input-field-sm" data-cat-cfg-field="termId">
            ${CAT_TERM_OPTIONS.map(
              (t) => `<option value="${t.id}" ${draft.termId === t.id ? 'selected' : ''}>${escapeHtml(t.label)}</option>`,
            ).join('')}
          </select>
        </label>
        <label class="pilot-field">
          <span>Due Date</span>
          <input type="date" class="input-field input-field-sm" data-cat-cfg-field="dueDate" value="${escapeHtml(draft.dueDate || '')}" />
        </label>
        <label class="pilot-field">
          <span>Marking Mode</span>
          <select class="input-field input-field-sm" data-cat-cfg-field="mode">
            <option value="question_test" ${isQuestionMode ? 'selected' : ''}>Question-Mapped Test</option>
            <option value="direct_rubric" ${!isQuestionMode ? 'selected' : ''}>Direct Rubric Task</option>
          </select>
        </label>
      </div>

      <div class="cat-cfg-section">
        <div class="cat-cfg-section-head">
          <h4 class="rep-subhead" style="margin:0;">Compass Criteria &amp; Percentage Cutoffs (${criteria.length})</h4>
          <div class="cat-cfg-inline-add">
            <select class="input-field input-field-sm" data-cat-cfg-preset aria-label="Criterion preset">
              ${CAT_CRITERION_PRESETS.map((p) => `<option value="${p.key}">${escapeHtml(p.label)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-outline btn-sm" data-cat-cfg-add-crit>+ Add Criterion</button>
          </div>
        </div>
        <div class="cat-cfg-criteria-list">
          ${criteria
            .map(
              (/** @type {any} */ c, /** @type {number} */ idx) => `
                <div class="cat-cfg-crit-card" data-cat-cfg-crit="${escapeHtml(c.id)}">
                  <div class="cat-cfg-crit-row">
                    <label class="pilot-field" style="flex: 2 1 180px;">
                      <span>Criterion ${idx + 1}</span>
                      <input type="text" class="input-field input-field-sm" data-cat-crit-prop="${escapeHtml(c.id)}:label" value="${escapeHtml(c.label)}" maxlength="80" />
                    </label>
                    <label class="pilot-field" style="width: 74px;">
                      <span>Weight</span>
                      <input type="number" min="1" max="100" class="input-field input-field-sm" data-cat-crit-prop="${escapeHtml(c.id)}:weight" value="${c.weight || 1}" />
                    </label>
                    ${
                      isQuestionMode
                        ? `<div class="cat-cfg-thresholds">
                            <label class="pilot-field">
                              <span>L2 Dev ≥%</span>
                              <input type="number" min="1" max="96" class="input-field input-field-sm" data-cat-crit-thresh="${escapeHtml(c.id)}:l2" value="${c.thresholds?.l2 ?? 40}" />
                            </label>
                            <label class="pilot-field">
                              <span>L3 Est ≥%</span>
                              <input type="number" min="2" max="97" class="input-field input-field-sm" data-cat-crit-thresh="${escapeHtml(c.id)}:l3" value="${c.thresholds?.l3 ?? 55}" />
                            </label>
                            <label class="pilot-field">
                              <span>L4 HD ≥%</span>
                              <input type="number" min="3" max="98" class="input-field input-field-sm" data-cat-crit-thresh="${escapeHtml(c.id)}:l4" value="${c.thresholds?.l4 ?? 75}" />
                            </label>
                            <label class="pilot-field">
                              <span>L5 Exc ≥%</span>
                              <input type="number" min="4" max="100" class="input-field input-field-sm" data-cat-crit-thresh="${escapeHtml(c.id)}:l5" value="${c.thresholds?.l5 ?? 90}" />
                            </label>
                          </div>`
                        : ''
                    }
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm"
                      data-cat-cfg-remove-crit="${escapeHtml(c.id)}"
                      ${criteria.length <= 1 ? 'disabled' : ''}
                    >Remove</button>
                  </div>
                  <details class="cat-cfg-descriptors">
                    <summary>Edit 5-level Compass descriptors (used for instant comment drafts)</summary>
                    <div class="cat-cfg-desc-grid">
                      ${CAT_COMPASS_LEVELS.map(
                        (lvl) => `
                          <label class="pilot-field">
                            <span>${escapeHtml(lvl.shortLabel)} (${escapeHtml(lvl.benchmarkNote)})</span>
                            <input
                              type="text"
                              class="input-field input-field-sm"
                              data-cat-crit-desc="${escapeHtml(c.id)}:${lvl.level}"
                              value="${escapeHtml(c.descriptors?.[lvl.level] ?? c.descriptors?.[String(lvl.level)] ?? '')}"
                              maxlength="400"
                            />
                          </label>
                        `,
                      ).join('')}
                    </div>
                  </details>
                </div>
              `,
            )
            .join('')}
        </div>
      </div>

      ${
        isQuestionMode
          ? `<div class="cat-cfg-section">
              <div class="cat-cfg-section-head">
                <h4 class="rep-subhead" style="margin:0;">Test Questions (${questions.length})</h4>
                <div class="cat-cfg-inline-add">
                  <input type="number" min="1" max="30" value="5" class="input-field input-field-sm" style="width: 64px;" data-cat-batch-count aria-label="Batch question count" />
                  <span class="tl-mono">×</span>
                  <input type="number" min="0.5" max="100" step="0.5" value="2" class="input-field input-field-sm" style="width: 68px;" data-cat-batch-max aria-label="Batch question max marks" />
                  <span class="tl-mono">marks</span>
                  <select class="input-field input-field-sm" data-cat-batch-crit aria-label="Batch criterion">
                    ${criteria.map((/** @type {any} */ c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-outline btn-sm" data-cat-cfg-batch-add>Quick Batch Add</button>
                  <button type="button" class="btn btn-outline btn-sm" data-cat-cfg-add-q>+ Add Question</button>
                </div>
              </div>
              <div class="rep-table-scroll">
                <table class="cat-cfg-q-table">
                  <thead>
                    <tr>
                      <th>Label</th>
                      <th>Max Marks</th>
                      <th>Criterion</th>
                      <th>Topic / Skill Tag (for analytics &amp; comments)</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    ${questions
                      .map(
                        (/** @type {any} */ q) => `
                          <tr>
                            <td><input type="text" class="input-field input-field-sm" data-cat-q-prop="${escapeHtml(q.id)}:label" value="${escapeHtml(q.label)}" maxlength="32" style="width: 90px;" /></td>
                            <td><input type="number" min="0.5" max="200" step="0.5" class="input-field input-field-sm" data-cat-q-prop="${escapeHtml(q.id)}:maxMarks" value="${q.maxMarks}" style="width: 78px;" /></td>
                            <td>
                              <select class="input-field input-field-sm" data-cat-q-prop="${escapeHtml(q.id)}:criterionId">
                                ${criteria
                                  .map(
                                    (/** @type {any} */ c) => `<option value="${escapeHtml(c.id)}" ${q.criterionId === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>`,
                                  )
                                  .join('')}
                              </select>
                            </td>
                            <td><input type="text" class="input-field input-field-sm" data-cat-q-prop="${escapeHtml(q.id)}:topic" value="${escapeHtml(q.topic || '')}" maxlength="100" placeholder="e.g. Subatomic particles" /></td>
                            <td>
                              <button
                                type="button"
                                class="btn btn-ghost btn-sm"
                                data-cat-cfg-remove-q="${escapeHtml(q.id)}"
                                ${questions.length <= 1 ? 'disabled' : ''}
                              >&times;</button>
                            </td>
                          </tr>
                        `,
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>`
          : ''
      }

      <div class="cat-cfg-footer">
        <button type="button" class="btn btn-primary btn-sm" data-cat-cfg-save>Save CAT Configuration</button>
        <button type="button" class="btn btn-ghost btn-sm" data-cat-cfg-cancel>Cancel</button>
      </div>
    </section>
  `;
}

/** @param {{ activeCat: any, visibleRows: Array<any>, analytics: any, selectedStudentUid: string | null }} opts */
function renderMarkbookSpreadsheet({ activeCat, visibleRows, analytics, selectedStudentUid }) {
  const isQuestionTest = activeCat.mode !== 'direct_rubric';
  const criteria = Array.isArray(activeCat.criteria) ? activeCat.criteria : [];
  const questions = isQuestionTest && Array.isArray(activeCat.questions) ? activeCat.questions : [];
  const critLabelById = new Map(criteria.map((/** @type {any} */ c) => [c.id, c.label]));

  return `
    <section class="tcd-panel-box rep-matrix-wrap">
      <div class="rep-table-scroll">
        <table class="rep-matrix-table cat-grid-table" data-cat-grid-table>
          <thead>
            <tr>
              <th class="rep-sticky-col">Student</th>
              <th>Status</th>
              ${
                isQuestionTest
                  ? `${questions
                      .map((/** @type {any} */ q) => {
                        const cLabel = critLabelById.get(q.criterionId) || '';
                        const shortCrit = cLabel.split(/\s+/)[0] || '';
                        return `
                          <th class="cat-q-th" title="${escapeHtml(`${q.label} · ${cLabel}${q.topic ? ` · ${q.topic}` : ''}`)}">
                            <div class="cat-q-label tl-mono">${escapeHtml(q.label)}</div>
                            <div class="cat-q-sub tl-mono">/${q.maxMarks} · ${escapeHtml(shortCrit)}</div>
                          </th>
                        `;
                      })
                      .join('')}
                    <th>Total</th>`
                  : ''
              }
              ${criteria
                .map(
                  (/** @type {any} */ c) => `
                    <th class="cat-crit-th">
                      <div>${escapeHtml(c.label)}</div>
                      <div class="cat-q-sub tl-mono">${isQuestionTest ? 'Auto / Override' : 'Compass Band (1–5)'}</div>
                    </th>
                  `,
                )
                .join('')}
              <th>Overall Compass</th>
              <th>Comment</th>
            </tr>
          </thead>
          <tbody>
            ${visibleRows
              .map((row, rIdx) => {
                const ev = row.evaluation;
                const isSelected = selectedStudentUid === row.uid;
                const rawEntry = row.rawEntry || {};
                const qMarks = rawEntry.questionMarks || {};
                return `
                  <tr class="${isSelected ? 'is-selected' : ''}" data-cat-student-row="${escapeHtml(row.uid)}">
                    <td class="rep-sticky-col">
                      <div class="rep-student-name">${escapeHtml(row.studentName)}</div>
                      <div class="rep-student-sub tl-mono">${ev.finalised ? 'Finalised' : ev.compassComment ? 'Draft comment' : 'No comment'}</div>
                    </td>
                    <td>
                      <select
                        class="input-field input-field-sm cat-status-select"
                        data-cat-student-status="${escapeHtml(row.uid)}"
                        aria-label="Status for ${escapeHtml(row.studentName)}"
                      >
                        <option value="unmarked" ${ev.status === 'unmarked' ? 'selected' : ''}>Unmarked</option>
                        <option value="marked" ${ev.status === 'marked' ? 'selected' : ''}>Marked</option>
                        <option value="absent" ${ev.status === 'absent' ? 'selected' : ''}>Absent</option>
                        <option value="exempt" ${ev.status === 'exempt' ? 'selected' : ''}>Exempt</option>
                      </select>
                    </td>
                    ${
                      isQuestionTest
                        ? `${questions
                            .map((/** @type {any} */ q, /** @type {number} */ cIdx) => {
                              const rawVal = qMarks[q.id];
                              const displayVal =
                                rawVal !== undefined && rawVal !== null && rawVal !== '' ? String(rawVal) : '';
                              return `
                                <td class="cat-q-td">
                                  <input
                                    type="number"
                                    min="0"
                                    max="${q.maxMarks}"
                                    step="0.5"
                                    class="cat-mark-input tl-mono"
                                    data-cat-q-input
                                    data-student-uid="${escapeHtml(row.uid)}"
                                    data-question-id="${escapeHtml(q.id)}"
                                    data-row-idx="${rIdx}"
                                    data-col-idx="${cIdx}"
                                    value="${escapeHtml(displayVal)}"
                                    aria-label="${escapeHtml(`${row.studentName} ${q.label} out of ${q.maxMarks}`)}"
                                    ${ev.status === 'absent' || ev.status === 'exempt' ? 'disabled' : ''}
                                  />
                                </td>
                              `;
                            })
                            .join('')}
                          <td class="tl-mono cat-total-td" data-cat-total-cell="${escapeHtml(row.uid)}">
                            ${
                              ev.isCounted && ev.hasAnyQuestionMark
                                ? `<strong>${ev.totalEarned}/${ev.totalMax}</strong><div class="cat-q-sub">${Math.round(ev.totalPct || 0)}%</div>`
                                : '—'
                            }
                          </td>`
                        : ''
                    }
                    ${criteria
                      .map((/** @type {any} */ c) => {
                        const cell = ev.criteriaBreakdown?.[c.id];
                        const overrideLvl = cell?.overrideLevel ?? null;
                        const autoLvl = cell?.autoLevel ?? null;
                        const effLvl = cell?.effectiveLevel ?? null;
                        const autoMeta = getCompassLevelMeta(autoLvl);
                        return `
                          <td class="cat-crit-td" data-cat-crit-cell="${escapeHtml(row.uid)}:${escapeHtml(c.id)}">
                            <div class="cat-crit-cell-inner">
                              ${
                                effLvl
                                  ? `<span class="rep-level-tag rep-lvl-${effLvl}" data-cat-crit-badge="${escapeHtml(row.uid)}:${escapeHtml(c.id)}">${effLvl} · ${escapeHtml(getCompassLevelMeta(effLvl)?.compactLabel || '')}</span>`
                                  : `<span class="rep-level-tag rep-lvl-0" data-cat-crit-badge="${escapeHtml(row.uid)}:${escapeHtml(c.id)}">—</span>`
                              }
                              <select
                                class="input-field input-field-sm cat-level-select"
                                data-cat-crit-override="${escapeHtml(row.uid)}:${escapeHtml(c.id)}"
                                aria-label="${escapeHtml(`${row.studentName} ${c.label} Compass band`)}"
                                ${ev.status === 'absent' || ev.status === 'exempt' ? 'disabled' : ''}
                              >
                                <option value="" ${overrideLvl === null ? 'selected' : ''}>
                                  ${isQuestionTest ? (autoMeta ? `Auto (${autoLvl}·${autoMeta.code})` : 'Auto') : '— Unset —'}
                                </option>
                                ${CAT_COMPASS_LEVELS.map(
                                  (l) => `<option value="${l.level}" ${overrideLvl === l.level ? 'selected' : ''}>${escapeHtml(l.shortLabel)}</option>`,
                                ).join('')}
                              </select>
                            </div>
                          </td>
                        `;
                      })
                      .join('')}
                    <td class="cat-overall-td" data-cat-overall-cell="${escapeHtml(row.uid)}">
                      <div class="cat-crit-cell-inner">
                        ${
                          ev.overallLevel && ev.overallMeta
                            ? `<span class="rep-level-tag rep-lvl-${ev.overallLevel}" data-cat-overall-badge="${escapeHtml(row.uid)}">${ev.overallLevel} · ${escapeHtml(ev.overallMeta.label)}</span>`
                            : `<span class="rep-level-tag rep-lvl-0" data-cat-overall-badge="${escapeHtml(row.uid)}">—</span>`
                        }
                        <select
                          class="input-field input-field-sm cat-level-select"
                          data-cat-overall-override="${escapeHtml(row.uid)}"
                          aria-label="${escapeHtml(`${row.studentName} Overall Compass band`)}"
                          ${ev.status === 'absent' || ev.status === 'exempt' ? 'disabled' : ''}
                        >
                          <option value="" ${ev.overallOverride === null ? 'selected' : ''}>
                            ${ev.overallAutoLevel ? `Auto (${ev.overallAutoLevel})` : 'Auto'}
                          </option>
                          ${CAT_COMPASS_LEVELS.map(
                            (l) => `<option value="${l.level}" ${ev.overallOverride === l.level ? 'selected' : ''}>${escapeHtml(l.shortLabel)}</option>`,
                          ).join('')}
                        </select>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        class="btn ${isSelected ? 'btn-primary' : 'btn-outline'} btn-sm"
                        data-cat-open-comment="${escapeHtml(row.uid)}"
                      >${isSelected ? 'Editing' : ev.compassComment ? 'Edit Draft' : 'Comment'}</button>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
          ${
            isQuestionTest && questions.length > 0
              ? `<tfoot>
                  <tr class="cat-analytics-row" data-cat-analytics-row>
                    <th class="rep-sticky-col">Class Question Avg</th>
                    <td class="tl-mono">${analytics.markedCount} marked</td>
                    ${(analytics.questionStats || [])
                      .map(
                        (/** @type {any} */ qs) => `
                          <td class="tl-mono cat-q-stat ${qs.isLowPerformance ? 'is-low-perf' : ''}" data-cat-q-stat="${escapeHtml(qs.questionId)}">
                            ${qs.avgPct !== null ? `<strong>${qs.avgPct}%</strong><div class="cat-q-sub">${qs.avgMarks}/${qs.maxMarks}</div>` : '—'}
                          </td>
                        `,
                      )
                      .join('')}
                    <td class="tl-mono" data-cat-total-avg>
                      ${analytics.classAveragePct !== null ? `<strong>${analytics.classAveragePct}%</strong>` : '—'}
                    </td>
                    <td colspan="${criteria.length + 2}" class="tl-muted-hint">
                      Questions under 50% class average are highlighted in red for re-teaching review.
                    </td>
                  </tr>
                </tfoot>`
              : ''
          }
        </table>
      </div>
    </section>
  `;
}

/** @param {{ activeCat: any, row: any, rows: Array<any>, saving: boolean, copiedCommentUid: string | null }} opts */
function renderCompassCommentStudioDrawer({ activeCat, row, rows, saving, copiedCommentUid }) {
  const ev = row.evaluation;
  const criteria = Array.isArray(activeCat.criteria) ? activeCat.criteria : [];
  const tpl = activeCat.commentTemplate || {
    includePercentage: true,
    includeQuestionTopics: true,
    verbosity: 'standard',
  };
  const idx = rows.findIndex((r) => r.uid === row.uid);
  const hasPrev = idx > 0;
  const hasNext = idx >= 0 && idx < rows.length - 1;
  const isCopied = copiedCommentUid === row.uid;

  const strongTopics = (ev.questionResults || [])
    .filter((/** @type {any} */ qr) => qr.topic && qr.pct !== null && qr.pct >= 75)
    .map((/** @type {any} */ qr) => `${qr.label}: ${qr.topic} (${Math.round(qr.pct)}%)`);
  const growthTopics = (ev.questionResults || [])
    .filter((/** @type {any} */ qr) => qr.topic && qr.pct !== null && qr.pct < 55)
    .map((/** @type {any} */ qr) => `${qr.label}: ${qr.topic} (${Math.round(qr.pct)}%)`);

  return `
    <section class="tcd-panel-box rep-evidence-drawer cat-comment-drawer" data-cat-comment-drawer="${escapeHtml(row.uid)}" aria-label="Compass comment studio">
      <div class="tl-drawer-head">
        <div>
          <div class="kicker">Compass Comment Studio · ${escapeHtml(activeCat.title)}</div>
          <h3>${escapeHtml(row.studentName)}</h3>
          <p class="tl-mono">
            ${
              ev.overallMeta
                ? `${ev.overallLevel} · ${escapeHtml(ev.overallMeta.label)} (${escapeHtml(ev.overallMeta.benchmarkNote)})`
                : `Status: ${escapeHtml(ev.status)}`
            }
            ${ev.totalPct !== null ? ` · ${ev.totalEarned}/${ev.totalMax} (${Math.round(ev.totalPct)}%)` : ''}
          </p>
        </div>
        <div class="tl-drawer-actions">
          <button type="button" class="btn btn-outline btn-sm" data-cat-nav-student="prev" ${!hasPrev ? 'disabled' : ''}>&larr; Prev</button>
          <button type="button" class="btn btn-outline btn-sm" data-cat-nav-student="next" ${!hasNext ? 'disabled' : ''}>Next &rarr;</button>
          <button type="button" class="btn btn-ghost btn-sm" data-cat-close-comment>Close</button>
        </div>
      </div>

      <div class="rep-drawer-grid">
        <div class="rep-drawer-col">
          <h4 class="rep-subhead">5-Level Compass Criterion Breakdown</h4>
          <div class="rep-criteria-cards">
            ${criteria
              .map((/** @type {any} */ c) => {
                const cb = ev.criteriaBreakdown?.[c.id];
                const lvl = normalizeCompassLevel(cb?.effectiveLevel);
                const meta = cb?.meta;
                const desc = lvl
                  ? String(c.descriptors?.[lvl] ?? c.descriptors?.[String(lvl)] ?? '').trim()
                  : 'Not yet scored for this criterion.';
                return `
                  <div class="rep-crit-card">
                    <div class="rep-crit-top">
                      <div>
                        <strong>${escapeHtml(c.label)}</strong>
                        ${
                          cb?.pct !== null && cb?.pct !== undefined
                            ? `<div class="tl-muted-hint tl-mono">${cb.earned}/${cb.max} (${Math.round(cb.pct)}%)</div>`
                            : ''
                        }
                      </div>
                      <span class="rep-level-tag rep-lvl-${lvl || 0}">
                        ${lvl && meta ? `${lvl} · ${escapeHtml(meta.label)}` : 'Unrated'}
                      </span>
                    </div>
                    <div class="rep-crit-desc">
                      <span>${escapeHtml(desc)}</span>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>

          ${
            ev.mode === 'question_test' && (strongTopics.length > 0 || growthTopics.length > 0)
              ? `<div class="cat-topic-summary">
                  ${strongTopics.length > 0 ? `<div><strong>Strengths:</strong> <span class="tl-mono">${escapeHtml(strongTopics.join(' · '))}</span></div>` : ''}
                  ${growthTopics.length > 0 ? `<div><strong>Focus Areas:</strong> <span class="tl-mono">${escapeHtml(growthTopics.join(' · '))}</span></div>` : ''}
                </div>`
              : ''
          }
        </div>

        <div class="rep-drawer-col">
          <div class="rep-comment-head">
            <h4 class="rep-subhead" style="margin:0;">Compass Report Comment</h4>
            <button type="button" class="btn btn-secondary btn-sm" data-cat-gen-comment="${escapeHtml(row.uid)}">
              Generate Compass Draft
            </button>
          </div>

          <div class="cat-tpl-controls">
            <label class="rep-finalise-check">
              <input type="checkbox" data-cat-tpl-pct ${tpl.includePercentage !== false ? 'checked' : ''} />
              <span>Include % score</span>
            </label>
            <label class="rep-finalise-check">
              <input type="checkbox" data-cat-tpl-topics ${tpl.includeQuestionTopics !== false ? 'checked' : ''} />
              <span>Include topic tags</span>
            </label>
            <select class="input-field input-field-sm" data-cat-tpl-verbosity aria-label="Comment length">
              <option value="standard" ${tpl.verbosity !== 'concise' ? 'selected' : ''}>Standard (3–4 sentences)</option>
              <option value="concise" ${tpl.verbosity === 'concise' ? 'selected' : ''}>Concise (2 sentences)</option>
            </select>
          </div>

          <textarea
            class="input-field rep-comment-textarea"
            data-cat-comment-text="${escapeHtml(row.uid)}"
            rows="6"
            maxlength="1500"
            placeholder="Click 'Generate Compass Draft' to build a rubric-grounded draft for Compass, then edit freely…"
          >${escapeHtml(ev.compassComment || '')}</textarea>

          <label class="pilot-field" style="margin-top: 8px;">
            <span>Optional Teacher Remark (appended when generating)</span>
            <input
              type="text"
              class="input-field input-field-sm"
              data-cat-teacher-note="${escapeHtml(row.uid)}"
              value="${escapeHtml(ev.teacherNote || '')}"
              maxlength="400"
              placeholder="e.g. Great persistence revising atomic mass calculations"
            />
          </label>

          <div class="rep-comment-footer" style="margin-top: 10px;">
            <label class="rep-finalise-check">
              <input type="checkbox" data-cat-finalised="${escapeHtml(row.uid)}" ${ev.finalised ? 'checked' : ''} />
              <span>Mark as <strong>Finalised</strong></span>
            </label>
            <div class="tl-drawer-actions">
              <button
                type="button"
                class="btn btn-outline btn-sm"
                data-cat-copy-comment="${escapeHtml(row.uid)}"
                ${!ev.compassComment ? 'disabled' : ''}
              >${isCopied ? 'Copied!' : 'Copy for Compass'}</button>
              <button type="button" class="btn btn-primary btn-sm" data-cat-save-markbook ${saving ? 'disabled' : ''}>
                ${saving ? 'Saving…' : 'Save Marks & Comment'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}
