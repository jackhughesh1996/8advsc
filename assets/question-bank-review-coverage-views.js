import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  computeCoverageMatrix,
  groupItemsByLessonAndSc,
  getParametricTemplates,
} from './question-bank-engine.js';
import { AI_FEEDBACK_TAGS } from './question-bank-service.js';
import { buildAiRevisionBrief } from './question-audit-brief.js';

export const KIND_LABELS = {
  static_mcq: 'Static MCQ',
  short_auto: 'Short Auto-Mark',
  short_clozes: 'Multi-Blank Cloze',
  parametric_mcq: 'Parametric MCQ',
  parametric_structured: 'Parametric Structured',
  written_synthesis: 'Written Response',
};

export const TAG_LABEL_MAP = new Map(AI_FEEDBACK_TAGS.map((t) => [t.id, t.label]));

export const STIMULUS_PRESETS = {
  data_table: {
    kind: 'data_table',
    caption: 'Compare the properties shown in the table.',
    headers: ['Property', 'Substance A', 'Substance B'],
    rows: [
      ['Atoms present', 'One type only', 'Two types chemically bonded'],
      ['Classification', '?', '?'],
    ],
  },
  particle_box: {
    kind: 'particle_box',
    title: 'Particle sample',
    caption: 'Each circle represents one atom; touching circles are chemically bonded.',
    species: [
      { id: 'a', label: 'Element A', color: 'blue' },
      { id: 'b', label: 'Element B', color: 'red' },
    ],
    particles: [
      { x: 60, y: 55, atoms: [{ species: 'a', dx: -10, dy: 0 }, { species: 'b', dx: 10, dy: 0 }], bonds: [[0, 1]] },
      { x: 165, y: 70, atoms: [{ species: 'a', dx: -10, dy: 0 }, { species: 'b', dx: 10, dy: 0 }], bonds: [[0, 1]] },
      { x: 260, y: 55, atoms: [{ species: 'a', dx: -10, dy: 0 }, { species: 'b', dx: 10, dy: 0 }], bonds: [[0, 1]] },
      { x: 115, y: 125, atoms: [{ species: 'a', dx: -10, dy: 0 }, { species: 'b', dx: 10, dy: 0 }], bonds: [[0, 1]] },
      { x: 220, y: 130, atoms: [{ species: 'a', dx: -10, dy: 0 }, { species: 'b', dx: 10, dy: 0 }], bonds: [[0, 1]] },
    ],
  },
  periodic_snippet: {
    kind: 'periodic_snippet',
    caption: 'Highlighted elements from the first 20 elements.',
    highlightSymbols: ['Na', 'Cl'],
  },
};

export function statusLabel(item) {
  if (item.needsRecheck) return { code: 'recheck', glyph: '▲', text: 'Needs Recheck' };
  if (item.reviewStatus === 'approved') return { code: 'approved', glyph: '●', text: 'Approved' };
  if (item.reviewStatus === 'archived') return { code: 'archived', glyph: '×', text: 'Archived' };
  return { code: 'draft', glyph: '○', text: 'Draft' };
}

export function auditLabel(item) {
  if (item?.auditState === 'verified') return { code: 'verified', glyph: '✓', text: 'Verified' };
  if (item?.auditState === 'needs_ai_revision') return { code: 'flagged', glyph: '◆', text: 'Needs AI Revision' };
  return { code: 'unreviewed', glyph: '○', text: 'Unreviewed' };
}

export function makeBlankCustomItem(bank, lessonId, scId) {
  const lesson = bank.slideIndex?.[lessonId] || Object.values(bank.slideIndex || {})[0];
  const resolvedLessonId = lesson?.lessonId || 'lesson-1';
  const resolvedScId = scId || lesson?.successCriteria?.[0]?.id || 'sc-1';
  const matchingSlide =
    (lesson?.slides || []).find((s) => s.scIds?.includes(resolvedScId)) ||
    lesson?.slides?.[2] ||
    lesson?.slides?.[0];
  const matchingSkill =
    (bank.microSkills || []).find((sk) => sk.lessonId === resolvedLessonId && sk.scId === resolvedScId) ||
    (bank.microSkills || []).find((sk) => sk.lessonId === resolvedLessonId) ||
    bank.microSkills?.[0];

  return {
    itemId: `qb_custom_${Date.now().toString(36)}`,
    unitId: bank.unitId,
    lessonId: resolvedLessonId,
    scId: resolvedScId,
    skillId: matchingSkill?.skillId || 'l1-sc1-element-def',
    tier: 1,
    kind: 'short_auto',
    prompt: '',
    stimulus: null,
    options: ['', '', '', ''],
    correctOptionIndex: 0,
    optionMisconceptions: [null, null, null, null],
    acceptedAnswers: [''],
    numericAnswer: null,
    numericTolerance: 0,
    caseSensitive: false,
    inputHint: '',
    fields: [
      { key: 'b1', label: 'Blank 1', acceptedAnswers: [''], numericAnswer: null, numericTolerance: 0, caseSensitive: false },
      { key: 'b2', label: 'Blank 2', acceptedAnswers: [''], numericAnswer: null, numericTolerance: 0, caseSensitive: false },
    ],
    misconceptionId: null,
    templateKey: getParametricTemplates()[0]?.key || 'particle-classify-element',
    maxMarks: 2,
    parts: [],
    markingGuide: '',
    explanation: '',
    eligibility: { formative: true, spacedPractice: true },
    grounding: {
      sourceSlideIds: matchingSlide ? [matchingSlide.slideId] : [],
      groundingNote: '',
    },
    source: 'custom',
    reviewStatus: 'draft',
    auditState: 'unreviewed',
    aiFeedbackTags: [],
    aiFeedbackText: '',
    aiFeedbackTargetScId: '',
  };
}

export function getAuditStats(allItems, auditNotes) {
  const activeItems = allItems.filter((it) => it.reviewStatus !== 'archived');
  const total = activeItems.length;
  const verified = activeItems.filter((it) => it.auditState === 'verified').length;
  const flagged = activeItems.filter((it) => it.auditState === 'needs_ai_revision').length;
  const unreviewed = Math.max(0, total - verified - flagged);
  const checkedPct = total > 0 ? Math.round(((verified + flagged) / total) * 100) : 0;
  const verifiedPct = total > 0 ? (verified / total) * 100 : 0;
  const flaggedPct = total > 0 ? (flagged / total) * 100 : 0;
  const queueCount = allItems.filter((it) => it.auditState === 'needs_ai_revision').length + (auditNotes?.length || 0);
  return { total, verified, flagged, unreviewed, checkedPct, verifiedPct, flaggedPct, queueCount };
}

export function renderAuditSummaryStrip({ state, allItems, activeItem }) {
  const { total, verified, flagged, unreviewed, checkedPct, verifiedPct, flaggedPct, queueCount } = getAuditStats(
    allItems,
    state.auditNotes
  );
  const slideCount = activeItem?.grounding?.sourceSlideIds?.length || 0;

  return `
      <div class="qb-audit-strip" data-qb-audit-summary>
        <div class="qb-audit-progress-col">
          <div class="qb-audit-counts ft-tabular">
            <strong>${verified + flagged} / ${total} checked (${checkedPct}%)</strong>
            <span aria-hidden="true">·</span>
            <span class="qb-audit-verified">${verified} Verified</span>
            <span aria-hidden="true">·</span>
            <span class="qb-audit-flagged">${flagged} Flagged for AI</span>
            <span aria-hidden="true">·</span>
            <span class="qb-audit-unreviewed">${unreviewed} Unreviewed</span>
          </div>
          <div class="qb-audit-bar" role="progressbar" aria-valuenow="${checkedPct}" aria-valuemin="0" aria-valuemax="100" aria-label="Question audit completion">
            <div class="qb-audit-bar-verified" style="width: ${verifiedPct.toFixed(2)}%"></div>
            <div class="qb-audit-bar-flagged" style="width: ${flaggedPct.toFixed(2)}%"></div>
          </div>
        </div>
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="qb-enter-focus-btn" ${!activeItem ? 'disabled' : ''}>
            Enter Focus Audit Mode
          </button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-next-unreviewed-top-btn" ${unreviewed === 0 ? 'disabled' : ''}>
            Resume next unreviewed
          </button>
          <button type="button" class="pilot-btn pilot-btn-sm ${state.activeDrawer === 'grounding' ? 'is-drawer-active' : ''}" id="qb-toggle-grounding-btn" data-qb-open-drawer="grounding" ${!activeItem ? 'disabled' : ''}>
            Slides (${slideCount})
          </button>
          <button type="button" class="pilot-btn pilot-btn-sm ${state.activeDrawer === 'matrix' ? 'is-drawer-active' : ''}" id="qb-toggle-matrix-btn" data-qb-open-drawer="matrix">
            Coverage Matrix
          </button>
          <button type="button" class="pilot-btn pilot-btn-sm ${state.activeDrawer === 'brief' ? 'is-drawer-active' : ''}" id="qb-open-brief-drawer-btn" data-qb-open-drawer="brief" data-qb-brief-toggle>
            AI Feedback Queue (${queueCount})
          </button>
        </div>
      </div>
    `;
}

export function renderGapComposer({ state }) {
  if (!state.gapComposer || !state.bank) return '';
  const lessons = Object.values(state.bank.slideIndex || {})
    .filter((l) => l.status === 'published')
    .sort((a, b) => a.lessonNumber - b.lessonNumber);
  const currentLesson = state.bank.slideIndex?.[state.gapComposer.lessonId] || lessons[0];
  const criteria = currentLesson?.successCriteria || [];

  return `
      <form class="qb-gap-composer pilot-form" id="qb-gap-form" data-qb-gap-composer>
        <div class="qb-pane-header" style="padding-bottom: 8px;">
          <div>
            <h4>Request Missing Questions / SC Coverage Note</h4>
            <p class="pilot-muted" style="font-size: 0.82rem;">Log gaps by Lesson and Success Criterion — included in the AI Revision Brief.</p>
          </div>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-cancel-gap-btn">Close</button>
        </div>
        <div class="pilot-two-col" style="margin-top: 10px;">
          <div class="pilot-field">
            <label for="qb-gap-lesson">Lesson</label>
            <select id="qb-gap-lesson" name="lessonId">
              ${lessons
                .map(
                  (l) =>
                    `<option value="${escapeHtml(l.lessonId)}" ${state.gapComposer.lessonId === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber}: ${escapeHtml(l.title)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="pilot-field">
            <label for="qb-gap-sc">Success Criterion</label>
            <select id="qb-gap-sc" name="scId">
              ${criteria
                .map(
                  (sc) =>
                    `<option value="${escapeHtml(sc.id)}" ${state.gapComposer.scId === sc.id ? 'selected' : ''}>${escapeHtml(sc.id.toUpperCase())}: ${escapeHtml(sc.label)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>
        <div class="pilot-field">
          <label for="qb-gap-note">What should the AI agent add or strengthen for this SC?</label>
          <textarea id="qb-gap-note" name="noteText" rows="2" required maxlength="1200" placeholder="e.g. Add 2 fill-in-the-blank questions testing half-life graph reading using Slide 06 data.">${escapeHtml(state.gapComposer.noteText || '')}</textarea>
        </div>
        <div class="pilot-btn-row">
          <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm" ${state.saving ? 'disabled' : ''}>Save gap request</button>
        </div>
      </form>
    `;
}

export function renderRubricsTab(matrix) {
  return `
      <div class="qb-rubric-list" data-qb-rubrics-view>
        ${matrix
          .map(
            (lesson) => `
          <section class="qb-rubric-lesson" data-qb-rubric-lesson="${escapeHtml(lesson.lessonId)}">
            <h5 class="qb-rubric-lesson-title ft-tabular">Lesson ${lesson.lessonNumber}: ${escapeHtml(lesson.title)}</h5>
            <div class="qb-rubric-cards">
              ${lesson.criteria
                .map(
                  (c) => `
                <article class="qb-rubric-sc-card" data-qb-rubric-sc="${escapeHtml(lesson.lessonId)}::${escapeHtml(c.scId)}">
                  <div class="qb-rubric-sc-head">
                    <div>
                      <strong class="ft-tabular">${escapeHtml(c.scId.toUpperCase())} · ${escapeHtml(c.label)}</strong>
                      <p class="pilot-muted">${escapeHtml(String(c.text || '').replace(/<[^>]+>/g, ''))}</p>
                    </div>
                    <span class="qb-meta-line ft-tabular">${c.maxLevel} ${c.maxLevel === 1 ? 'level' : 'levels'}</span>
                  </div>
                  <div class="sp-table-wrap">
                    <table class="qb-matrix-table qb-rubric-table">
                      <thead>
                        <tr>
                          <th>Level</th>
                          <th>Mastery Label</th>
                          <th>Sub-SC Can-Do Expectations</th>
                          <th>Sub-SCs</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${(c.rubric?.bands || [])
                          .map(
                            (band) => `
                          <tr>
                            <td class="ft-tabular" style="white-space: nowrap;">Level ${band.level} of ${c.maxLevel}</td>
                            <td><strong>${escapeHtml(band.label)}</strong></td>
                            <td>${escapeHtml(band.description)}</td>
                            <td class="pilot-muted">${
                              band.subCriteria?.length
                                ? band.subCriteria.map((s) => escapeHtml(s.label)).join('; ')
                                : '—'
                            }</td>
                          </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </article>`
                )
                .join('')}
            </div>
          </section>`
          )
          .join('')}
      </div>
    `;
}

export function renderCoverageMatrix({ state }) {
  if (!state.bank) return '';
  const matrix = computeCoverageMatrix({
    items: state.bank.allBankItems,
    slideIndex: state.bank.slideIndex,
    auditNotes: state.auditNotes,
  });
  const activeTab = state.matrixTab === 'rubrics' ? 'rubrics' : 'coverage';

  return `
      <div class="qb-matrix-wrap" data-qb-coverage-matrix>
        <div class="qb-matrix-head">
          <div class="qb-segmented" role="tablist" aria-label="Coverage Matrix views">
            <button type="button" role="tab" aria-selected="${activeTab === 'coverage'}" class="qb-seg-btn ${activeTab === 'coverage' ? 'is-active' : ''}" data-qb-matrix-tab="coverage">Coverage Matrix</button>
            <button type="button" role="tab" aria-selected="${activeTab === 'rubrics'}" class="qb-seg-btn ${activeTab === 'rubrics' ? 'is-active' : ''}" data-qb-matrix-tab="rubrics">SC Rubrics</button>
          </div>
          <div class="pilot-btn-row">
            ${
              activeTab === 'rubrics'
                ? '<button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="qb-copy-rubrics-btn">Copy Markdown</button>'
                : '<span class="pilot-muted">Expand any SC to verify Sub-SC SRS &amp; Formative coverage, or click to filter</span>'
            }
          </div>
        </div>
        ${
          state.statusMsg
            ? `<div class="qb-inline-status" data-tone="${escapeHtml(state.statusTone)}" role="status" style="margin-bottom: 10px;">
                <span class="qb-inline-status-glyph" aria-hidden="true">${state.statusTone === 'error' ? '✕' : state.statusTone === 'ok' ? '✓' : '·'}</span>
                <span>${escapeHtml(state.statusMsg)}</span>
              </div>`
            : ''
        }
        ${
          activeTab === 'rubrics'
            ? renderRubricsTab(matrix)
            : `<div class="sp-table-wrap">
                <table class="qb-matrix-table">
                  <thead>
                    <tr>
                      <th>Lesson</th>
                      <th>Success Criterion / Sub-SC</th>
                      <th class="qb-num">Depth</th>
                      <th class="qb-num">Checked</th>
                      <th class="qb-num">AI Flags</th>
                      <th class="qb-num">Approved</th>
                      <th class="qb-num">Draft</th>
                      <th class="qb-num">Recheck</th>
                      <th class="qb-num">SRS / Fmt</th>
                      <th class="qb-num">Gap</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${matrix
                      .flatMap((lesson) =>
                        lesson.criteria.flatMap((c, idx) => {
                          const scKey = `${lesson.lessonId}::${c.scId}`;
                          const isExpanded = state.expandedScKeys.has(scKey);
                          const isSelected =
                            state.filters.lessonId === lesson.lessonId &&
                            state.filters.scId === c.scId &&
                            state.filters.skillId === 'all';
                          const gapClass = c.total === 0 || c.subGapCount > 0 ? 'qb-cell-warn' : '';
                          const checked = c.verified + c.flagged;
                          const flagTotal = c.flagged + c.gapCount;
                          const totalSrs = c.subCriteria.reduce((acc, s) => acc + s.srsCount, 0);
                          const totalFmt = c.subCriteria.reduce((acc, s) => acc + s.formativeCount, 0);

                          const scRow = `
                            <tr class="${isSelected ? 'is-selected' : ''} ${gapClass}" data-qb-matrix-row data-lesson-id="${escapeHtml(lesson.lessonId)}" data-sc-id="${escapeHtml(c.scId)}">
                              <td>${idx === 0 ? `<strong>L${lesson.lessonNumber}</strong>` : ''}</td>
                              <td>
                                <div class="qb-matrix-sc-cell">
                                  ${
                                    c.subCriteria.length > 0
                                      ? `<button type="button" class="qb-expand-btn" data-qb-toggle-sc="${escapeHtml(scKey)}" aria-expanded="${isExpanded}" aria-label="${isExpanded ? 'Collapse' : 'Expand'} sub-criteria for ${escapeHtml(c.scId.toUpperCase())}">${isExpanded ? '▾' : '▸'}</button>`
                                      : ''
                                  }
                                  <button type="button" class="qb-matrix-link" data-qb-filter-sc="${escapeHtml(scKey)}">
                                    <span class="ft-tabular">${escapeHtml(c.scId.toUpperCase())}</span> · ${escapeHtml(c.label)}
                                  </button>
                                </div>
                              </td>
                              <td class="qb-num ft-tabular">${c.maxLevel}L · ${c.subCriteria.length || 1} sub</td>
                              <td class="qb-num ft-tabular">${checked} / ${c.total}</td>
                              <td class="qb-num ft-tabular">${flagTotal > 0 ? `<span class="qb-audit-flagged">${flagTotal}</span>` : '0'}</td>
                              <td class="qb-num ft-tabular">${c.approved}</td>
                              <td class="qb-num ft-tabular">${c.draft > 0 ? `<span class="qb-txt-draft">${c.draft}</span>` : '0'}</td>
                              <td class="qb-num ft-tabular">${c.needsRecheck > 0 ? `<span class="qb-txt-warn">${c.needsRecheck}</span>` : '0'}</td>
                              <td class="qb-num ft-tabular">${totalSrs} / ${totalFmt}${c.subGapCount > 0 ? ` <span class="qb-txt-warn">(${c.subGapCount} gap)</span>` : ''}</td>
                              <td class="qb-num">
                                <button type="button" class="text-action" data-qb-add-gap="${escapeHtml(scKey)}">+ Request</button>
                              </td>
                            </tr>
                          `;

                          const subRows = isExpanded
                            ? c.subCriteria.map((sub) => {
                                const isSubSelected = state.filters.skillId === sub.skillId;
                                return `
                                  <tr class="qb-subsc-row ${isSubSelected ? 'is-selected' : ''} ${sub.hasGap ? 'qb-cell-warn' : ''}" data-qb-subsc-row="${escapeHtml(sub.skillId)}">
                                    <td></td>
                                    <td>
                                      <button type="button" class="qb-matrix-link qb-subsc-link" data-qb-filter-sub="${escapeHtml(scKey)}::${escapeHtml(sub.skillId)}">
                                        <span class="qb-subsc-lvl ft-tabular">L${sub.level}</span>
                                        <span>${escapeHtml(sub.label)}</span>
                                      </button>
                                    </td>
                                    <td class="qb-num pilot-muted">${escapeHtml(sub.levelLabel)}</td>
                                    <td class="qb-num ft-tabular">${sub.total}</td>
                                    <td class="qb-num"></td>
                                    <td class="qb-num ft-tabular">${sub.approved}</td>
                                    <td class="qb-num ft-tabular">${sub.draft}</td>
                                    <td class="qb-num ft-tabular">${sub.needsRecheck}</td>
                                    <td class="qb-num ft-tabular">${sub.srsCount} / ${sub.formativeCount}</td>
                                    <td class="qb-num">
                                      <span class="${sub.hasGap ? 'qb-txt-warn' : 'pilot-muted'}">${escapeHtml(sub.gapReason)}</span>
                                    </td>
                                  </tr>
                                `;
                              })
                            : [];

                          return [scRow, ...subRows];
                        })
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
        ${renderGapComposer({ state })}
      </div>
    `;
}

export function renderBriefDrawerBody({ state }) {
  if (!state.bank) return '';
  const all = state.bank.allBankItems || [];
  const flagged = all.filter((it) => it.auditState === 'needs_ai_revision');
  const flaggedGroups = groupItemsByLessonAndSc({
    items: flagged,
    slideIndex: state.bank.slideIndex || {},
  });
  const briefMarkdown = buildAiRevisionBrief({
    unitId: state.bank.unitId,
    unitTitle: state.bank.unitTitle,
    unitDir: state.bank.unitDir,
    items: all,
    auditNotes: state.auditNotes,
    slideIndex: state.bank.slideIndex || {},
    globalNote: state.briefGlobalNote,
  });

  return `
      <div class="qb-brief-drawer" data-qb-brief-drawer>
        <div class="qb-pane-header">
          <div>
            <p class="course-eyebrow">AI Agent Handoff</p>
            <h3>AI Feedback Queue (${flagged.length} question${flagged.length === 1 ? '' : 's'} · ${state.auditNotes.length} SC gap${state.auditNotes.length === 1 ? '' : 's'})</h3>
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-brief-add-gap-btn">+ Add SC Gap Request</button>
          </div>
        </div>

        ${state.gapComposer && state.activeDrawer === 'brief' ? renderGapComposer({ state }) : ''}

        <div class="qb-brief-grid">
          <div class="qb-brief-list-col">
            <div class="qb-field-kicker">Flagged Questions by Lesson &amp; Success Criterion</div>
            ${
              flaggedGroups.length === 0
                ? '<p class="pilot-muted" style="margin-top: 6px; font-size: 0.86rem;">No individual questions flagged yet. While stepping through questions, toggle issue tags and click <strong>Save AI Feedback &amp; Next</strong>.</p>'
                : flaggedGroups
                    .map(
                      (grp) => `
                  <div class="qb-brief-group">
                    <div class="qb-brief-group-head ft-tabular">
                      <strong>L${grp.lessonNumber} · ${escapeHtml(grp.scId.toUpperCase())}</strong>
                      <span>${escapeHtml(grp.scLabel)}</span>
                    </div>
                    ${grp.items
                      .map((it) => {
                        const tags = (it.aiFeedbackTags || []).map((t) => TAG_LABEL_MAP.get(t) || t);
                        return `
                          <div class="qb-brief-item" data-qb-brief-item="${escapeHtml(it.itemId)}">
                            <div class="qb-brief-item-top">
                              <code class="qb-item-code">${escapeHtml(it.itemId)}</code>
                              <div class="pilot-btn-row">
                                <button type="button" class="text-action" data-qb-jump-item="${escapeHtml(it.itemId)}">Inspect →</button>
                                <button type="button" class="text-action text-action-muted" data-qb-brief-clear-item="${escapeHtml(it.itemId)}">Clear</button>
                              </div>
                            </div>
                            ${tags.length ? `<div class="qb-brief-tags">${tags.map((t) => escapeHtml(t)).join(' · ')}</div>` : ''}
                            <p class="qb-brief-note">${escapeHtml(it.aiFeedbackText || '(Issue tags only)')}</p>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                `
                    )
                    .join('')
            }

            <div class="qb-field-kicker" style="margin-top: 16px;">Missing Questions / SC Gap Requests (${state.auditNotes.length})</div>
            ${
              state.auditNotes.length === 0
                ? '<p class="pilot-muted" style="margin-top: 6px; font-size: 0.86rem;">No SC gap requests logged yet. Click <strong>+ Add SC Gap Request</strong> or open <strong>Coverage Matrix</strong>.</p>'
                : state.auditNotes
                    .map((note) => {
                      const lesson = state.bank.slideIndex?.[note.lessonId];
                      const scMeta = (lesson?.successCriteria || []).find((sc) => sc.id === note.scId);
                      return `
                        <div class="qb-brief-item" data-qb-gap-note="${escapeHtml(note.noteId || note.id)}">
                          <div class="qb-brief-item-top">
                            <strong class="ft-tabular">L${lesson?.lessonNumber || '?'} · ${escapeHtml((note.scId || '').toUpperCase())} — ${escapeHtml(scMeta?.label || note.scId)}</strong>
                            <button type="button" class="text-action text-action-danger" data-qb-delete-gap="${escapeHtml(note.noteId || note.id)}">Remove</button>
                          </div>
                          <p class="qb-brief-note">${escapeHtml(note.noteText)}</p>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>

          <div class="qb-brief-export-col">
            <div class="pilot-field">
              <label for="qb-brief-global-note">Optional global instructions for AI agent</label>
              <textarea id="qb-brief-global-note" rows="2" maxlength="800" placeholder="e.g. Prioritise fixing Wrong SC mappings first, and add particle diagrams wherever missing.">${escapeHtml(state.briefGlobalNote)}</textarea>
            </div>
            <div class="pilot-field" style="margin-top: 10px;">
              <label for="qb-brief-preview">Generated Markdown Brief (paste directly into AI Studio chat or download)</label>
              <textarea id="qb-brief-preview" class="qb-brief-preview-box" readonly rows="13">${escapeHtml(briefMarkdown)}</textarea>
            </div>
            <div class="pilot-btn-row" style="margin-top: 10px;">
              <button type="button" class="pilot-btn pilot-btn-primary" id="qb-copy-brief-btn">Copy AI Prompt</button>
              <button type="button" class="pilot-btn" id="qb-download-brief-btn">Download .md Brief</button>
              ${
                flagged.length > 0 && !state.confirmClearFlags
                  ? '<button type="button" class="pilot-btn pilot-btn-danger" id="qb-clear-all-flags-btn">Clear all question flags</button>'
                  : ''
              }
            </div>
            ${
              state.confirmClearFlags
                ? `<div class="qb-confirm-inline" role="status" style="margin-top: 10px;">
                    <span>Clear AI revision flags on all ${flagged.length} item(s) after the AI applies your fixes?</span>
                    <div class="pilot-btn-row" style="margin-top: 8px;">
                      <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" id="qb-confirm-clear-flags-btn" ${state.saving ? 'disabled' : ''}>Confirm clear flags</button>
                      <button type="button" class="pilot-btn pilot-btn-sm" id="qb-cancel-clear-flags-btn">Cancel</button>
                    </div>
                  </div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
}
