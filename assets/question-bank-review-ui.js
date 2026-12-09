/**
 * Teacher Question Bank & Slide-Grounded Review Studio
 *
 * Mounts inside the Teacher/Admin workspace in my-classes.html.
 * Lets teachers inspect every question side-by-side with its linked slideshow excerpt
 * and Success Criterion, roll live parametric variants, edit wording/grounding, and
 * enforce the per-item Draft -> Approved review gate stored in Firestore.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  listRegisteredQuestionBankUnits,
  resolveUnifiedQuestionBank,
  computeCoverageMatrix,
  materializeUnifiedItemTurn,
  getParametricTemplates,
} from './question-bank-engine.js';
import {
  loadUnitQuestionReviews,
  saveQuestionBankReview,
} from './question-bank-service.js';
import {
  renderStimulusHtml,
  validateStimulus,
  wireStimulusFallbacks,
} from './question-stimulus-renderer.js';
import { lintQuestionItem } from './question-quality-linter.js';

const KIND_LABELS = {
  static_mcq: 'Static MCQ',
  short_auto: 'Short Auto-Mark',
  short_clozes: 'Multi-Blank Cloze',
  parametric_mcq: 'Parametric MCQ',
  parametric_structured: 'Parametric Structured',
  written_synthesis: 'Written Response',
};

const STIMULUS_PRESETS = {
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

function statusLabel(item) {
  if (item.needsRecheck) return { code: 'recheck', glyph: '▲', text: 'Needs Recheck' };
  if (item.reviewStatus === 'approved') return { code: 'approved', glyph: '●', text: 'Approved' };
  if (item.reviewStatus === 'archived') return { code: 'archived', glyph: '×', text: 'Archived' };
  return { code: 'draft', glyph: '○', text: 'Draft' };
}

function makeBlankCustomItem(bank, lessonId, scId) {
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
    skillId: matchingSkill?.skillId || 'l1-particle-classify',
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
    markingGuide: '',
    explanation: '',
    eligibility: { formative: true, spacedPractice: true },
    grounding: {
      sourceSlideIds: matchingSlide ? [matchingSlide.slideId] : [],
      groundingNote: '',
    },
    source: 'custom',
    reviewStatus: 'draft',
  };
}

export function createQuestionBankReviewController() {
  let mountEl = null;
  let loadToken = 0;

  const state = {
    uid: null,
    email: '',
    unitId: listRegisteredQuestionBankUnits()[0]?.unitId || 'elements-and-compounds',
    loading: false,
    saving: false,
    statusMsg: '',
    statusTone: 'neutral',
    reviews: [],
    bank: null,
    showMatrix: true,
    filters: {
      status: 'all', // 'all' | 'draft' | 'recheck' | 'approved' | 'archived'
      lessonId: 'all',
      scId: 'all',
      kind: 'all',
      search: '',
    },
    selectedItemId: null,
    parametricRoll: 1,
    editingDraft: null, // null | editable copy of item
    isCreatingNew: false,
    reviewNoteDraft: '',
    onBankChanged: null,
    onPreviewAsStudent: null,
  };

  function destroy() {
    loadToken += 1;
    mountEl = null;
  }

  function rebuildBank() {
    state.bank = resolveUnifiedQuestionBank({
      unitId: state.unitId,
      reviewOverlays: state.reviews,
      includeUnapproved: true,
    });
  }

  async function refresh() {
    if (!state.uid) return;
    const token = ++loadToken;
    state.loading = true;
    state.statusMsg = '';
    rebuildBank();
    render();
    try {
      const reviews = await loadUnitQuestionReviews(state.unitId);
      if (token !== loadToken) return;
      state.reviews = reviews;
      rebuildBank();
      state.loading = false;
      ensureSelectionValid();
      render();
    } catch (err) {
      if (token !== loadToken) return;
      state.loading = false;
      state.statusMsg = err?.message || 'Could not load question review records.';
      state.statusTone = 'error';
      render();
    }
  }

  function mount({ mountEl: el, uid, email, onBankChanged, onPreviewAsStudent }) {
    mountEl = el;
    state.onBankChanged = typeof onBankChanged === 'function' ? onBankChanged : null;
    state.onPreviewAsStudent = typeof onPreviewAsStudent === 'function' ? onPreviewAsStudent : null;
    if (!mountEl) return;
    const userChanged = state.uid !== uid;
    state.uid = uid;
    state.email = email || '';
    if (userChanged || !state.bank) {
      refresh();
    } else {
      rebuildBank();
      ensureSelectionValid();
      render();
    }
  }

  function filteredItems() {
    const all = state.bank?.allBankItems || [];
    const { status, lessonId, scId, kind, search } = state.filters;
    const q = search.trim().toLowerCase();

    return all.filter((item) => {
      if (status === 'draft' && item.reviewStatus !== 'draft') return false;
      if (status === 'recheck' && !item.needsRecheck) return false;
      if (status === 'approved' && (item.reviewStatus !== 'approved' || item.needsRecheck)) return false;
      if (status === 'archived' && item.reviewStatus !== 'archived') return false;
      if (lessonId !== 'all' && item.lessonId !== lessonId) return false;
      if (scId !== 'all' && item.scId !== scId) return false;
      if (kind === 'parametric') {
        if (item.kind !== 'parametric_mcq' && item.kind !== 'parametric_structured') return false;
      } else if (kind !== 'all' && item.kind !== kind) {
        return false;
      }
      if (q) {
        const hay = [
          item.itemId,
          item.prompt || '',
          item.templateKey || '',
          item.grounding?.groundingNote || '',
          item.groundingMeta?.scMeta?.label || '',
          ...(item.options || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function ensureSelectionValid() {
    if (state.isCreatingNew) return;
    const list = filteredItems();
    if (!list.length) {
      state.selectedItemId = null;
      return;
    }
    if (!state.selectedItemId || !list.some((x) => x.itemId === state.selectedItemId)) {
      state.selectedItemId = list[0].itemId;
      state.reviewNoteDraft = list[0].reviewNote || '';
      state.parametricRoll = 1;
    }
  }

  function getSelectedItem() {
    if (!state.selectedItemId || !state.bank) return null;
    return state.bank.allBankItems.find((it) => it.itemId === state.selectedItemId) || null;
  }

  function currentSlideHashesFor(item) {
    const lesson = state.bank?.slideIndex?.[item.lessonId];
    const byId = new Map((lesson?.slides || []).map((s) => [s.slideId, s.textHash]));
    const hashes = {};
    for (const sid of item.grounding?.sourceSlideIds || []) {
      if (byId.has(sid)) hashes[sid] = byId.get(sid);
    }
    return hashes;
  }

  function lintItemForStudio(item) {
    if (!item || !state.bank) return { errors: [], warnings: [] };
    const skillMap = new Map((state.bank.microSkills || []).map((sk) => [sk.skillId, sk]));
    const isParam = item.kind === 'parametric_mcq' || item.kind === 'parametric_structured';
    const parametricSamples = [];
    if (isParam && item.templateKey) {
      for (let r = 1; r <= 6; r += 1) {
        const turn = materializeUnifiedItemTurn({
          item,
          studentUid: `lint-preview-${r}`,
          reviewNumber: r,
          dayKey: `lint-${r}`,
        });
        if (turn) parametricSamples.push(turn);
      }
    }
    return lintQuestionItem({
      item,
      skillMap,
      slideIndex: state.bank.slideIndex,
      parametricSamples,
    });
  }

  async function commitReviewAction({ item, nextStatus, reviewNote }) {
    if (!item || state.saving) return;
    // Validate slide grounding & hard quality rules before approving
    const slides = Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds : [];
    const note = String(item.grounding?.groundingNote || '').trim();
    if (nextStatus === 'approved') {
      if (slides.length === 0) {
        state.statusMsg = 'Link at least one source slide before approving this item.';
        state.statusTone = 'error';
        render();
        return;
      }
      if (note.length < 10) {
        state.statusMsg = 'Add a short slide grounding note before approving this item.';
        state.statusTone = 'error';
        render();
        return;
      }
      const lint = lintItemForStudio(item);
      if (lint.errors.length > 0) {
        state.statusMsg = `Fix quality errors before approving: ${lint.errors[0]}`;
        state.statusTone = 'error';
        render();
        return;
      }
    }

    state.saving = true;
    state.statusMsg = '';
    render();

    try {
      const slideHashes = currentSlideHashesFor(item);
      await saveQuestionBankReview({
        unitId: state.unitId,
        item,
        status: nextStatus,
        reviewNote: reviewNote ?? state.reviewNoteDraft,
        slideHashes,
        reviewerUid: state.uid,
        reviewerEmail: state.email,
      });

      const freshReviews = await loadUnitQuestionReviews(state.unitId);
      state.reviews = freshReviews;
      rebuildBank();
      state.editingDraft = null;
      state.isCreatingNew = false;
      state.selectedItemId = item.itemId;
      const updated = getSelectedItem();
      state.reviewNoteDraft = updated?.reviewNote || '';
      state.statusMsg =
        nextStatus === 'approved'
          ? `Approved "${item.itemId}" — now live for Formative Tests${item.kind !== 'written_synthesis' ? ' & Spaced Practice' : ''}.`
          : nextStatus === 'archived'
            ? `Archived "${item.itemId}" — removed from active student practice and test pickers.`
            : `Saved "${item.itemId}" as Draft — hidden from students until approved.`;
      state.statusTone = 'ok';
      if (state.onBankChanged) state.onBankChanged();
    } catch (err) {
      state.statusMsg = err?.message || 'Could not save question review.';
      state.statusTone = 'error';
    } finally {
      state.saving = false;
      render();
    }
  }

  function renderCoverageMatrix() {
    if (!state.showMatrix || !state.bank) return '';
    const matrix = computeCoverageMatrix({
      items: state.bank.allBankItems,
      slideIndex: state.bank.slideIndex,
    });

    return `
      <div class="qb-matrix-wrap" data-qb-coverage-matrix>
        <div class="qb-matrix-head">
          <h4>Success Criteria Coverage Matrix</h4>
          <span class="pilot-muted">Click any criterion to filter its linked questions</span>
        </div>
        <div class="sp-table-wrap">
          <table class="qb-matrix-table">
            <thead>
              <tr>
                <th>Lesson</th>
                <th>Success Criterion</th>
                <th class="qb-num">Approved</th>
                <th class="qb-num">Draft</th>
                <th class="qb-num">Recheck</th>
                <th class="qb-num">Auto / Written</th>
              </tr>
            </thead>
            <tbody>
              ${matrix
                .flatMap((lesson) =>
                  lesson.criteria.map((c, idx) => {
                    const isSelected =
                      state.filters.lessonId === lesson.lessonId && state.filters.scId === c.scId;
                    const gapClass = c.total === 0 ? 'qb-cell-warn' : '';
                    return `
                      <tr class="${isSelected ? 'is-selected' : ''} ${gapClass}" data-qb-matrix-row data-lesson-id="${escapeHtml(lesson.lessonId)}" data-sc-id="${escapeHtml(c.scId)}">
                        <td>${idx === 0 ? `<strong>L${lesson.lessonNumber}</strong>` : ''}</td>
                        <td>
                          <button type="button" class="qb-matrix-link" data-qb-filter-sc="${escapeHtml(lesson.lessonId)}::${escapeHtml(c.scId)}">
                            <span class="ft-tabular">${escapeHtml(c.scId.toUpperCase())}</span> · ${escapeHtml(c.label)}
                          </button>
                        </td>
                        <td class="qb-num ft-tabular">${c.approved}</td>
                        <td class="qb-num ft-tabular">${c.draft > 0 ? `<span class="qb-txt-draft">${c.draft}</span>` : '0'}</td>
                        <td class="qb-num ft-tabular">${c.needsRecheck > 0 ? `<span class="qb-txt-warn">${c.needsRecheck}</span>` : '0'}</td>
                        <td class="qb-num ft-tabular">${c.autoMarked} / ${c.written}</td>
                      </tr>
                    `;
                  })
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderSlideGroundingPane(item) {
    if (!item || !state.bank) return '';
    const lesson = state.bank.slideIndex?.[item.lessonId];
    const scMeta = (lesson?.successCriteria || []).find((sc) => sc.id === item.scId);
    const slidesById = new Map((lesson?.slides || []).map((s) => [s.slideId, s]));
    const sourceSlideIds = Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds : [];
    const baselineHashes = item.approvedSlideHashes || item.grounding?.sourceSlideHashes || {};

    return `
      <aside class="qb-grounding-pane" data-qb-grounding-pane>
        <div class="qb-pane-header">
          <h4>Slide Grounding &amp; Curriculum Source</h4>
          <span class="qb-meta-line">
            Lesson ${lesson?.lessonNumber || '—'} · ${escapeHtml((item.scId || '').toUpperCase())}
          </span>
        </div>

        ${
          item.needsRecheck
            ? `<div class="qb-drift-banner" role="status" data-qb-drift-warning>
                <strong>▲ Slide updated since last approval</strong>
                <p>One or more linked slides changed in the slideshow deck. Verify the wording on the left against the updated slide excerpt below, then re-approve.</p>
              </div>`
            : ''
        }

        <div class="qb-sc-box">
          <div class="qb-field-kicker">Success Criterion</div>
          <p class="qb-sc-text"><strong>${escapeHtml(scMeta?.label || item.scId)}:</strong> ${escapeHtml(scMeta?.text || 'No criterion statement mapped.')}</p>
        </div>

        <div class="qb-sc-box">
          <div class="qb-field-kicker">Author Grounding Note</div>
          <p class="qb-grounding-note">${escapeHtml(item.grounding?.groundingNote || 'No grounding note recorded yet.')}</p>
        </div>

        <div class="qb-slides-stack">
          <div class="qb-field-kicker">Linked Slides (${sourceSlideIds.length})</div>
          ${
            sourceSlideIds.length === 0
              ? '<p class="pilot-muted">No source slides linked yet. Edit this item and select at least one slide from the lesson deck.</p>'
              : sourceSlideIds
                  .map((sid) => {
                    const slide = slidesById.get(sid);
                    if (!slide) {
                      return `<div class="qb-slide-excerpt is-drift">
                        <strong>Missing slide ID: ${escapeHtml(sid)}</strong>
                        <p class="pilot-muted">This slide ID was not found in the current deck.</p>
                      </div>`;
                    }
                    const prevHash = baselineHashes?.[sid];
                    const changed = Boolean(prevHash && prevHash !== slide.textHash);
                    const href = lesson?.href
                      ? `./${state.bank.unitDir}/${lesson.href.replace(/^\.\//, '')}#slide=${encodeURIComponent(sid)}`
                      : '#';
                    return `
                      <div class="qb-slide-excerpt ${changed ? 'is-drift' : ''}" data-qb-slide-excerpt="${escapeHtml(sid)}">
                        <div class="qb-slide-excerpt-head">
                          <div>
                            <strong class="ft-tabular">Slide ${String(slide.slideNumber).padStart(2, '0')}</strong>
                            <span>· ${escapeHtml(slide.title)}</span>
                            ${changed ? '<span class="qb-txt-warn"> · ▲ Updated</span>' : ''}
                          </div>
                          <a class="qb-slide-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">Open slide →</a>
                        </div>
                        <p class="qb-excerpt-body">${escapeHtml(slide.excerpt)}</p>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </aside>
    `;
  }

  function renderInspectorView(item) {
    const st = statusLabel(item);
    const isParam = item.kind === 'parametric_mcq' || item.kind === 'parametric_structured';
    const previewTurn = isParam
      ? materializeUnifiedItemTurn({
          item,
          studentUid: 'teacher-preview',
          reviewNumber: state.parametricRoll,
          dayKey: `roll-${state.parametricRoll}`,
        })
      : null;

    const lint = lintItemForStudio(item);
    const activeStimulus = isParam ? previewTurn?.stimulus || item.stimulus : item.stimulus;
    const stimulusHtml = activeStimulus ? renderStimulusHtml(activeStimulus) : '';

    const eligibilityText =
      item.kind === 'written_synthesis'
        ? 'Formative Tests only'
        : item.eligibility?.spacedPractice === false
          ? 'Formative Tests only'
          : 'Formative Tests & Spaced Practice';

    let formatBody = '';
    if (item.kind === 'static_mcq') {
      formatBody = `
        ${stimulusHtml}
        <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
        <ol class="qb-options-list">
          ${(item.options || [])
            .map((opt, idx) => {
              const isCorrect = idx === item.correctOptionIndex;
              const miscId = item.optionMisconceptions?.[idx] || null;
              const misc = miscId ? state.bank.misconceptions?.[miscId] : null;
              return `
                <li class="qb-opt-row ${isCorrect ? 'is-correct' : ''}">
                  <div class="qb-opt-main">
                    <span class="qb-opt-marker">${isCorrect ? '✓' : String.fromCharCode(65 + idx)}</span>
                    <span>${escapeHtml(opt)}</span>
                  </div>
                  ${misc ? `<div class="qb-opt-misc">Misconception: ${escapeHtml(misc.title)}</div>` : ''}
                </li>
              `;
            })
            .join('')}
        </ol>
      `;
    } else if (item.kind === 'short_auto') {
      const misc = item.misconceptionId ? state.bank.misconceptions?.[item.misconceptionId] : null;
      formatBody = `
        ${stimulusHtml}
        <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
        <div class="qb-answer-block">
          <div><strong>Accepted answers:</strong> ${escapeHtml((item.acceptedAnswers || []).join('  |  ') || '—')}</div>
          ${item.numericAnswer != null ? `<div><strong>Numeric match:</strong> <span class="ft-tabular">${item.numericAnswer} ± ${Number(item.numericTolerance || 0)}</span></div>` : ''}
          <div><strong>Case-sensitive:</strong> ${item.caseSensitive ? 'Yes (exact capitalisation)' : 'No'}</div>
          ${item.inputHint ? `<div><strong>Student hint:</strong> ${escapeHtml(item.inputHint)}</div>` : ''}
          ${misc ? `<div><strong>Linked misconception:</strong> ${escapeHtml(misc.title)}</div>` : ''}
        </div>
      `;
    } else if (item.kind === 'short_clozes') {
      const fields = Array.isArray(item.fields) ? item.fields : [];
      formatBody = `
        ${stimulusHtml}
        <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
        <div class="qb-answer-block">
          <div class="qb-field-kicker">Required blanks (${fields.length})</div>
          ${fields
            .map((f, idx) => {
              const accepted = (f.acceptedAnswers || []).join(' | ');
              const numText =
                f.numericAnswer != null
                  ? `${f.numericAnswer}${Number(f.numericTolerance || 0) > 0 ? ` ± ${Number(f.numericTolerance)}` : ''}`
                  : '';
              return `<div><strong>${idx + 1}. ${escapeHtml(f.label || f.key)}:</strong> <span class="ft-tabular">${escapeHtml(accepted || numText || '—')}</span>${f.caseSensitive ? ' <span class="pilot-muted">(case-sensitive)</span>' : ''}</div>`;
            })
            .join('')}
        </div>
      `;
    } else if (isParam && previewTurn) {
      const tpl = getParametricTemplates().find((t) => t.key === item.templateKey);
      formatBody = `
        <div class="qb-param-bar">
          <div>
            <strong>Template:</strong> ${escapeHtml(tpl?.label || item.templateKey)}
            <span class="pilot-muted ft-tabular"> · Sample variant #${state.parametricRoll}</span>
          </div>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-roll-variant-btn">Roll sample variant</button>
        </div>
        ${stimulusHtml}
        <p class="qb-prompt-display" data-qb-parametric-prompt>${escapeHtml(previewTurn.renderedPrompt)}</p>
        ${
          previewTurn.renderedKind === 'mcq'
            ? `<ol class="qb-options-list">
                ${(previewTurn.renderedOptions || [])
                  .map((opt, idx) => {
                    const isCorrect = idx === previewTurn.evalMeta?.correctIndex;
                    return `<li class="qb-opt-row ${isCorrect ? 'is-correct' : ''}">
                      <div class="qb-opt-main">
                        <span class="qb-opt-marker">${isCorrect ? '✓' : String.fromCharCode(65 + idx)}</span>
                        <span>${escapeHtml(opt)}</span>
                      </div>
                    </li>`;
                  })
                  .join('')}
              </ol>`
            : previewTurn.renderedKind === 'multi_blank'
              ? `<div class="qb-answer-block">
                  <div class="qb-field-kicker">Expected multi-blank answers</div>
                  ${(previewTurn.fields || [])
                    .map(
                      (f) =>
                        `<div><strong>${escapeHtml(f.label)}:</strong> <span class="ft-tabular">${escapeHtml((f.acceptedAnswers || []).join(' | ') || (f.numericAnswer != null ? String(f.numericAnswer) : '—'))}</span></div>`
                    )
                    .join('')}
                </div>`
              : `<div class="qb-answer-block">
                  <div><strong>Expected structured answer:</strong> <span class="ft-tabular">${escapeHtml(previewTurn.evalMeta?.expectedDisplay || '—')}</span></div>
                  ${previewTurn.inputHint ? `<div><strong>Hint:</strong> ${escapeHtml(previewTurn.inputHint)}</div>` : ''}
                </div>`
        }
      `;
    } else if (item.kind === 'written_synthesis') {
      formatBody = `
        ${stimulusHtml}
        <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
        <div class="qb-answer-block">
          <div><strong>Marks:</strong> <span class="ft-tabular">${Number(item.maxMarks || 2)}</span></div>
          <div><strong>Teacher Marking Guide:</strong> ${escapeHtml(item.markingGuide || '—')}</div>
        </div>
      `;
    }

    const lintBannerHtml =
      lint.errors.length > 0 || lint.warnings.length > 0
        ? `
          <div class="qb-lint-stack" data-qb-quality-banner>
            ${
              lint.errors.length > 0
                ? `<div class="qb-lint-banner is-error" role="alert">
                    <strong>✕ Quality gate blocked (${lint.errors.length}) — fix before approving</strong>
                    <ul>${lint.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
                  </div>`
                : ''
            }
            ${
              lint.warnings.length > 0
                ? `<div class="qb-lint-banner is-warn" role="status">
                    <strong>▲ Editorial advisories (${lint.warnings.length})</strong>
                    <ul>${lint.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>
                  </div>`
                : ''
            }
          </div>
        `
        : '';

    const approveDisabled = state.saving || lint.errors.length > 0;

    return `
      <div class="qb-inspector-pane" data-qb-inspector="${escapeHtml(item.itemId)}">
        <div class="qb-pane-header">
          <div>
            <div class="qb-meta-line">
              <span class="qb-state-text qb-state-${st.code}" data-qb-item-status="${st.code}">${st.glyph} ${st.text}</span>
              <span aria-hidden="true">·</span>
              <span>${escapeHtml(KIND_LABELS[item.kind] || item.kind)}</span>
              <span aria-hidden="true">·</span>
              <span class="ft-tabular">Tier ${item.tier}</span>
              <span aria-hidden="true">·</span>
              <span>${escapeHtml(eligibilityText)}</span>
            </div>
            <h4 class="qb-item-id-title">${escapeHtml(item.itemId)}</h4>
          </div>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-edit-item-btn">Edit question</button>
        </div>

        ${lintBannerHtml}

        ${formatBody}

        ${
          item.explanation
            ? `<div class="qb-explanation-box">
                <div class="qb-field-kicker">Student Feedback Explanation</div>
                <p>${escapeHtml(item.explanation)}</p>
              </div>`
            : ''
        }

        <div class="qb-review-gate-bar">
          <div class="pilot-field">
            <label for="qb-review-note-input">Teacher review note (private — teachers only)</label>
            <input id="qb-review-note-input" type="text" maxlength="600" value="${escapeHtml(state.reviewNoteDraft)}" placeholder="Optional check note, e.g. Verified against Slide 08 equation" />
          </div>
          <div class="pilot-btn-row" style="margin-top: 10px;">
            <button type="button" class="pilot-btn pilot-btn-primary" id="qb-approve-btn" ${approveDisabled ? 'disabled' : ''}>
              ${state.saving ? 'Saving…' : item.needsRecheck ? 'Confirm & Re-Approve' : 'Approve Item'}
            </button>
            ${
              item.reviewStatus !== 'draft'
                ? `<button type="button" class="pilot-btn" id="qb-revert-draft-btn" ${state.saving ? 'disabled' : ''}>Return to Draft</button>`
                : ''
            }
            ${
              item.reviewStatus !== 'archived'
                ? `<button type="button" class="pilot-btn pilot-btn-danger" id="qb-archive-btn" ${state.saving ? 'disabled' : ''}>Archive</button>`
                : ''
            }
          </div>
          ${
            item.reviewedByEmail
              ? `<p class="pilot-muted" style="margin-top: 8px; font-size: 0.82rem;">Last reviewed by ${escapeHtml(item.reviewedByEmail)}</p>`
              : `<p class="pilot-muted" style="margin-top: 8px; font-size: 0.82rem;">Canonical bank status: ${escapeHtml(item.defaultReviewStatus || 'draft')} (no Firestore edits yet)</p>`
          }
        </div>
      </div>
    `;
  }

  function renderInspectorEditor(draft) {
    const lessons = Object.values(state.bank?.slideIndex || {})
      .filter((l) => l.status === 'published')
      .sort((a, b) => a.lessonNumber - b.lessonNumber);
    const currentLesson = state.bank?.slideIndex?.[draft.lessonId] || lessons[0];
    const criteria = currentLesson?.successCriteria || [];
    const slides = currentLesson?.slides || [];
    const selectedSlides = new Set(draft.grounding?.sourceSlideIds || []);
    const templates = getParametricTemplates();
    const miscEntries = Object.entries(state.bank?.misconceptions || {});

    let formatFields = '';
    if (draft.kind === 'static_mcq') {
      const opts = Array.isArray(draft.options) && draft.options.length >= 2 ? draft.options : ['', '', '', ''];
      formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-prompt">Question prompt</label>
          <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
        </div>
        <div class="qb-options-editor">
          <div class="qb-field-kicker">Answer options (select the correct option)</div>
          ${opts
            .map(
              (opt, idx) => `
            <div class="qb-opt-edit-row">
              <input type="radio" name="correctOptionIndex" value="${idx}" ${Number(draft.correctOptionIndex || 0) === idx ? 'checked' : ''} aria-label="Mark option ${idx + 1} correct" />
              <input type="text" name="opt_${idx}" value="${escapeHtml(opt)}" placeholder="Option ${idx + 1}" maxlength="320" />
            </div>`
            )
            .join('')}
        </div>
      `;
    } else if (draft.kind === 'short_auto') {
      formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-prompt">Question prompt</label>
          <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
        </div>
        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-accepted">Accepted answers (comma-separated)</label>
            <input id="qb-ed-accepted" name="acceptedAnswers" type="text" required value="${escapeHtml((draft.acceptedAnswers || []).join(', '))}" placeholder="e.g. MgCl2, MgCl₂" />
          </div>
          <div class="pilot-field">
            <label for="qb-ed-hint">Student input hint</label>
            <input id="qb-ed-hint" name="inputHint" type="text" value="${escapeHtml(draft.inputHint || '')}" placeholder="e.g. Enter a whole number" />
          </div>
        </div>
        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-num">Numeric answer (optional)</label>
            <input id="qb-ed-num" name="numericAnswer" type="number" step="any" value="${draft.numericAnswer != null ? draft.numericAnswer : ''}" />
          </div>
          <div class="pilot-field">
            <label for="qb-ed-tol">Numeric tolerance (±)</label>
            <input id="qb-ed-tol" name="numericTolerance" type="number" step="any" min="0" value="${Number(draft.numericTolerance || 0)}" />
          </div>
        </div>
        <div class="pilot-two-col">
          <label class="sp-checkbox-row">
            <input type="checkbox" name="caseSensitive" ${draft.caseSensitive ? 'checked' : ''} />
            <span>Require exact capitalisation (e.g. element symbols)</span>
          </label>
          <div class="pilot-field">
            <label for="qb-ed-misc">Misconception if wrong (optional)</label>
            <select id="qb-ed-misc" name="misconceptionId">
              <option value="">None</option>
              ${miscEntries
                .map(([id, m]) => `<option value="${escapeHtml(id)}" ${draft.misconceptionId === id ? 'selected' : ''}>${escapeHtml(m.title)}</option>`)
                .join('')}
            </select>
          </div>
        </div>
      `;
    } else if (draft.kind === 'short_clozes') {
      const fields = Array.isArray(draft.fields) && draft.fields.length > 0
        ? draft.fields
        : [
            { key: 'b1', label: 'Blank 1', acceptedAnswers: [''], numericAnswer: null, numericTolerance: 0, caseSensitive: false },
            { key: 'b2', label: 'Blank 2', acceptedAnswers: [''], numericAnswer: null, numericTolerance: 0, caseSensitive: false },
          ];
      formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-prompt">Question prompt</label>
          <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
        </div>
        <div class="qb-options-editor">
          <div class="qb-field-kicker">Cloze blanks (each blank is marked independently)</div>
          ${fields
            .map(
              (f, idx) => `
            <div class="qb-cloze-edit-row" data-cloze-idx="${idx}">
              <input type="text" name="cloze_label_${idx}" value="${escapeHtml(f.label || `Blank ${idx + 1}`)}" placeholder="Blank label (e.g. Protons)" maxlength="120" />
              <input type="text" name="cloze_ans_${idx}" value="${escapeHtml((f.acceptedAnswers || []).join(', '))}" placeholder="Accepted answers (comma-separated)" maxlength="240" />
              <input type="number" step="any" name="cloze_num_${idx}" value="${f.numericAnswer != null ? f.numericAnswer : ''}" placeholder="Numeric (opt)" />
            </div>`
            )
            .join('')}
          <div class="pilot-btn-row" style="margin-top: 6px;">
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-add-cloze-btn">+ Add blank</button>
            ${fields.length > 1 ? '<button type="button" class="pilot-btn pilot-btn-sm" id="qb-remove-cloze-btn">Remove last blank</button>' : ''}
          </div>
        </div>
      `;
    } else if (draft.kind === 'parametric_mcq' || draft.kind === 'parametric_structured') {
      formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-template">Parametric generator template</label>
          <select id="qb-ed-template" name="templateKey">
            ${templates
              .map(
                (t) =>
                  `<option value="${escapeHtml(t.key)}" ${draft.templateKey === t.key ? 'selected' : ''}>${escapeHtml(t.label)} (${escapeHtml(t.key)})</option>`
              )
              .join('')}
          </select>
        </div>
      `;
    } else if (draft.kind === 'written_synthesis') {
      formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-prompt">Written prompt</label>
          <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
        </div>
        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-marks">Maximum marks (1–6)</label>
            <input id="qb-ed-marks" name="maxMarks" type="number" min="1" max="6" value="${Number(draft.maxMarks || 2)}" />
          </div>
        </div>
        <div class="pilot-field">
          <label for="qb-ed-guide">Teacher marking guide</label>
          <textarea id="qb-ed-guide" name="markingGuide" rows="3" required maxlength="1500">${escapeHtml(draft.markingGuide || '')}</textarea>
        </div>
      `;
    }

    const stimMode =
      draft._stimulusMode ||
      (!draft.stimulus ? 'none' : draft.stimulus.kind === 'image' ? 'image' : 'structured');
    const stimJsonVal =
      draft._stimulusJsonText != null
        ? draft._stimulusJsonText
        : draft.stimulus && draft.stimulus.kind !== 'image'
          ? JSON.stringify(draft.stimulus, null, 2)
          : '';
    const stimPreviewHtml = draft.stimulus && validateStimulus(draft.stimulus).length === 0
      ? renderStimulusHtml(draft.stimulus)
      : '';

    const stimulusSection =
      draft.kind !== 'parametric_mcq' && draft.kind !== 'parametric_structured'
        ? `
          <fieldset class="sp-skill-fieldset" data-qb-stimulus-editor>
            <legend>Visual / Tabular Stimulus (optional)</legend>
            <div class="pilot-field">
              <label for="qb-ed-stim-mode">Stimulus type</label>
              <select id="qb-ed-stim-mode" name="stimulusMode">
                <option value="none" ${stimMode === 'none' ? 'selected' : ''}>No stimulus</option>
                <option value="structured" ${stimMode === 'structured' ? 'selected' : ''}>Structured JSON (table, particle diagram, nuclide equation, graph, Periodic Table)</option>
                <option value="image" ${stimMode === 'image' ? 'selected' : ''}>Uploaded / HTTPS Image</option>
              </select>
            </div>
            ${
              stimMode === 'structured'
                ? `<div class="pilot-btn-row" style="margin: 8px 0;">
                    <button type="button" class="pilot-btn pilot-btn-sm" data-qb-stim-preset="data_table">Insert Data Table</button>
                    <button type="button" class="pilot-btn pilot-btn-sm" data-qb-stim-preset="particle_box">Insert Particle Box</button>
                    <button type="button" class="pilot-btn pilot-btn-sm" data-qb-stim-preset="periodic_snippet">Insert Periodic Excerpt</button>
                  </div>
                  <div class="pilot-field">
                    <label for="qb-ed-stim-json">Structured stimulus JSON</label>
                    <textarea id="qb-ed-stim-json" name="stimulusJson" rows="6" style="font-family: var(--font-mono); font-size: 0.8rem;">${escapeHtml(stimJsonVal)}</textarea>
                  </div>`
                : ''
            }
            ${
              stimMode === 'image'
                ? `<div class="pilot-field" style="margin-top: 8px;">
                    <label for="qb-stim-upload-input">Upload image to Firebase Storage (PNG, JPEG, WebP, GIF ≤ 8 MB)</label>
                    <input id="qb-stim-upload-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
                  </div>
                  <div class="pilot-field">
                    <label for="qb-ed-stim-src">Image URL (HTTPS or ./assets/images/...)</label>
                    <input id="qb-ed-stim-src" name="stimulusImageSrc" type="text" value="${escapeHtml(draft.stimulus?.kind === 'image' ? draft.stimulus.src || '' : '')}" placeholder="https://..." />
                  </div>
                  <div class="pilot-two-col">
                    <div class="pilot-field">
                      <label for="qb-ed-stim-alt">Descriptive alt text (required)</label>
                      <input id="qb-ed-stim-alt" name="stimulusImageAlt" type="text" value="${escapeHtml(draft.stimulus?.kind === 'image' ? draft.stimulus.alt || '' : '')}" placeholder="Describe the diagram clearly for screen readers" />
                    </div>
                    <div class="pilot-field">
                      <label for="qb-ed-stim-caption">Caption (optional)</label>
                      <input id="qb-ed-stim-caption" name="stimulusImageCaption" type="text" value="${escapeHtml(draft.stimulus?.kind === 'image' ? draft.stimulus.caption || '' : '')}" placeholder="Source or reading note" />
                    </div>
                  </div>`
                : ''
            }
            ${stimPreviewHtml ? `<div style="margin-top: 10px;">${stimPreviewHtml}</div>` : ''}
          </fieldset>
        `
        : '';

    return `
      <form class="qb-inspector-pane pilot-form" id="qb-edit-form" data-qb-editor>
        <div class="qb-pane-header">
          <h4>${state.isCreatingNew ? 'New Slide-Grounded Question' : `Edit ${escapeHtml(draft.itemId)}`}</h4>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-cancel-edit-btn">Cancel</button>
        </div>

        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-lesson">Lesson</label>
            <select id="qb-ed-lesson" name="lessonId">
              ${lessons
                .map(
                  (l) =>
                    `<option value="${escapeHtml(l.lessonId)}" ${draft.lessonId === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber}: ${escapeHtml(l.title)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="pilot-field">
            <label for="qb-ed-sc">Success Criterion</label>
            <select id="qb-ed-sc" name="scId">
              ${criteria
                .map(
                  (sc) =>
                    `<option value="${escapeHtml(sc.id)}" ${draft.scId === sc.id ? 'selected' : ''}>${escapeHtml(sc.id.toUpperCase())}: ${escapeHtml(sc.label)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-kind">Question format</label>
            <select id="qb-ed-kind" name="kind" ${!state.isCreatingNew ? 'disabled' : ''}>
              ${Object.entries(KIND_LABELS)
                .map(([k, lbl]) => `<option value="${escapeHtml(k)}" ${draft.kind === k ? 'selected' : ''}>${escapeHtml(lbl)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="pilot-field">
            <label for="qb-ed-skill">Sub-skill (single SC)</label>
            <select id="qb-ed-skill" name="skillId">
              ${(state.bank.microSkills || [])
                .map(
                  (sk) =>
                    `<option value="${escapeHtml(sk.skillId)}" ${draft.skillId === sk.skillId ? 'selected' : ''}>${escapeHtml(sk.lessonRef)} ${sk.scId ? sk.scId.toUpperCase() : ''} · ${escapeHtml(sk.label)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-tier">Difficulty tier</label>
            <select id="qb-ed-tier" name="tier">
              <option value="1" ${Number(draft.tier) === 1 ? 'selected' : ''}>Tier 1 · Core Recall</option>
              <option value="2" ${Number(draft.tier) === 2 ? 'selected' : ''}>Tier 2 · Application</option>
              <option value="3" ${Number(draft.tier) === 3 ? 'selected' : ''}>Tier 3 · Synthesis / Transfer</option>
            </select>
          </div>
          ${
            draft.kind !== 'written_synthesis'
              ? `<label class="sp-checkbox-row" style="align-self: end; padding-bottom: 8px;">
                  <input type="checkbox" name="spacedPractice" ${draft.eligibility?.spacedPractice !== false ? 'checked' : ''} />
                  <span>Include in Spaced Practice when approved</span>
                </label>`
              : '<div class="pilot-muted" style="align-self: end; padding-bottom: 8px;">Written items apply to Formative Tests only.</div>'
          }
        </div>

        ${stimulusSection}

        ${formatFields}

        ${
          draft.kind !== 'written_synthesis'
            ? `<div class="pilot-field">
                <label for="qb-ed-expl">Student explanation (shown after answering)</label>
                <textarea id="qb-ed-expl" name="explanation" rows="2" maxlength="1200">${escapeHtml(draft.explanation || '')}</textarea>
              </div>`
            : ''
        }

        <fieldset class="sp-skill-fieldset">
          <legend>Source Slides in Lesson ${currentLesson?.lessonNumber || ''} (select at least 1)</legend>
          <div class="sp-skill-check-grid">
            ${slides
              .map(
                (s) => `
              <label class="sp-checkbox-row">
                <input type="checkbox" name="sourceSlideId" value="${escapeHtml(s.slideId)}" ${selectedSlides.has(s.slideId) ? 'checked' : ''} />
                <span><strong class="ft-tabular">S${String(s.slideNumber).padStart(2, '0')}</strong> · ${escapeHtml(s.title)}</span>
              </label>`
              )
              .join('')}
          </div>
        </fieldset>

        <div class="pilot-field">
          <label for="qb-ed-grounding-note">Slide grounding note (required — explain how the slide supports the answer)</label>
          <input id="qb-ed-grounding-note" name="groundingNote" type="text" required minlength="10" maxlength="800" value="${escapeHtml(draft.grounding?.groundingNote || '')}" placeholder="e.g. Slide 08 balances U-235 fission conserving mass number A." />
        </div>

        <div class="pilot-btn-row" style="margin-top: 12px;">
          <button type="submit" class="pilot-btn" data-save-mode="draft" ${state.saving ? 'disabled' : ''}>Save as Draft</button>
          <button type="submit" class="pilot-btn pilot-btn-primary" data-save-mode="approved" ${state.saving ? 'disabled' : ''}>Save &amp; Approve</button>
        </div>
      </form>
    `;
  }

  function render() {
    if (!mountEl || !state.bank) return;
    ensureSelectionValid();

    const all = state.bank.allBankItems || [];
    const counts = {
      all: all.length,
      draft: all.filter((x) => x.reviewStatus === 'draft').length,
      recheck: all.filter((x) => x.needsRecheck).length,
      approved: all.filter((x) => x.reviewStatus === 'approved' && !x.needsRecheck).length,
      archived: all.filter((x) => x.reviewStatus === 'archived').length,
    };

    const items = filteredItems();
    const activeItem = state.editingDraft || getSelectedItem();
    const lessons = Object.values(state.bank.slideIndex || {})
      .filter((l) => l.status === 'published')
      .sort((a, b) => a.lessonNumber - b.lessonNumber);

    mountEl.innerHTML = `
      <section class="pilot-card" data-qb-studio>
        <div class="pilot-header-row">
          <div>
            <p class="course-eyebrow">Curriculum-Grounded Authoring &amp; Review</p>
            <h2 id="qb-studio-heading">Question Bank &amp; Review Studio</h2>
            <p class="qb-meta-line ft-tabular" style="margin-top: 4px;">
              <span>${escapeHtml(state.bank.unitTitle)}</span>
              <span aria-hidden="true">·</span>
              <span>${counts.all} items</span>
              <span aria-hidden="true">·</span>
              <span class="qb-state-approved">${counts.approved} Approved</span>
              <span aria-hidden="true">·</span>
              <span class="qb-state-draft">${counts.draft} Draft</span>
              <span aria-hidden="true">·</span>
              <span class="qb-state-recheck">${counts.recheck} Needs Recheck</span>
            </p>
          </div>
          <div class="pilot-btn-row">
            ${state.onPreviewAsStudent ? '<button type="button" class="pilot-btn pilot-btn-sm" id="qb-preview-student-btn">Preview as Student</button>' : ''}
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="qb-new-item-btn">+ Add grounded question</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-toggle-matrix-btn">${state.showMatrix ? 'Hide coverage matrix' : 'Show coverage matrix'}</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-refresh-btn">Refresh</button>
          </div>
        </div>

        ${
          state.statusMsg
            ? `<p class="pilot-status-msg" role="status" data-tone="${escapeHtml(state.statusTone)}" style="margin-top: 12px;">${escapeHtml(state.statusMsg)}</p>`
            : ''
        }

        ${renderCoverageMatrix()}

        <div class="qb-filter-bar" style="margin-top: 16px;">
          <div class="qb-segmented" role="group" aria-label="Filter by review status">
            ${[
              ['all', `All (${counts.all})`],
              ['draft', `Draft (${counts.draft})`],
              ['recheck', `Needs Recheck (${counts.recheck})`],
              ['approved', `Approved (${counts.approved})`],
              ['archived', `Archived (${counts.archived})`],
            ]
              .map(
                ([val, label]) =>
                  `<button type="button" class="qb-seg-btn ${state.filters.status === val ? 'is-active' : ''}" data-qb-status-filter="${val}">${label}</button>`
              )
              .join('')}
          </div>

          <div class="qb-filter-selects">
            <select id="qb-lesson-filter" aria-label="Filter by lesson">
              <option value="all" ${state.filters.lessonId === 'all' ? 'selected' : ''}>All lessons</option>
              ${lessons
                .map(
                  (l) =>
                    `<option value="${escapeHtml(l.lessonId)}" ${state.filters.lessonId === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber}: ${escapeHtml(l.title)}</option>`
                )
                .join('')}
            </select>
            <select id="qb-kind-filter" aria-label="Filter by format">
              <option value="all" ${state.filters.kind === 'all' ? 'selected' : ''}>All formats</option>
              <option value="static_mcq" ${state.filters.kind === 'static_mcq' ? 'selected' : ''}>Static MCQ</option>
              <option value="short_auto" ${state.filters.kind === 'short_auto' ? 'selected' : ''}>Short Auto-Mark</option>
              <option value="short_clozes" ${state.filters.kind === 'short_clozes' ? 'selected' : ''}>Multi-Blank Cloze</option>
              <option value="parametric" ${state.filters.kind === 'parametric' ? 'selected' : ''}>Parametric</option>
              <option value="written_synthesis" ${state.filters.kind === 'written_synthesis' ? 'selected' : ''}>Written Response</option>
            </select>
            <input id="qb-search-input" type="search" value="${escapeHtml(state.filters.search)}" placeholder="Search prompts or IDs…" aria-label="Search questions" />
            ${
              state.filters.status !== 'all' ||
              state.filters.lessonId !== 'all' ||
              state.filters.scId !== 'all' ||
              state.filters.kind !== 'all' ||
              state.filters.search
                ? '<button type="button" class="pilot-btn pilot-btn-sm" id="qb-reset-filters-btn">Reset</button>'
                : ''
            }
          </div>
        </div>

        <div class="qb-workspace-grid" style="margin-top: 16px;">
          <div class="qb-queue-list" aria-label="Question review queue" data-qb-queue-list>
            ${
              items.length === 0
                ? `<div class="qb-empty-box">
                    <p class="pilot-muted">No questions match the current filters.</p>
                    <button type="button" class="pilot-btn pilot-btn-sm" id="qb-empty-reset-btn" style="margin-top: 8px;">Show all questions</button>
                  </div>`
                : items
                    .map((it) => {
                      const st = statusLabel(it);
                      const isActive = !state.isCreatingNew && it.itemId === state.selectedItemId;
                      const previewTitle =
                        it.prompt ||
                        (it.templateKey ? `Parametric template: ${it.templateKey}` : it.itemId);
                      return `
                        <button type="button" class="qb-queue-item ${isActive ? 'is-active' : ''}" data-qb-select-item="${escapeHtml(it.itemId)}">
                          <div class="qb-queue-meta ft-tabular">
                            <span class="qb-state-${st.code}">${st.glyph} ${st.text}</span>
                            <span>· L${it.groundingMeta?.lessonNumber || '?'} ${escapeHtml((it.scId || '').toUpperCase())} · ${escapeHtml(KIND_LABELS[it.kind] || it.kind)}${it.stimulus ? ' · Visual' : ''}</span>
                          </div>
                          <div class="qb-queue-title">${escapeHtml(previewTitle)}</div>
                        </button>
                      `;
                    })
                    .join('')
            }
          </div>

          <div class="qb-detail-split">
            ${
              activeItem
                ? `${state.editingDraft ? renderInspectorEditor(state.editingDraft) : renderInspectorView(activeItem)}
                   ${renderSlideGroundingPane(activeItem)}`
                : '<div class="qb-empty-box"><p class="pilot-muted">Select a question from the queue or click "+ Add grounded question".</p></div>'
            }
          </div>
        </div>
      </section>
    `;

    wireStimulusFallbacks(mountEl);
    wireEvents();
  }

  function readDraftFromForm(form, baseDraft) {
    const lessonId = form.lessonId.value;
    const scId = form.scId.value;
    const kind = state.isCreatingNew ? form.kind.value : baseDraft.kind;
    const skillId = form.skillId.value;
    const tier = Number.parseInt(form.tier.value, 10) || 1;
    const sourceSlideIds = Array.from(form.querySelectorAll('input[name="sourceSlideId"]:checked')).map((el) => el.value);
    const groundingNote = form.groundingNote.value.trim();

    const next = {
      ...baseDraft,
      lessonId,
      scId,
      kind,
      skillId,
      tier,
      eligibility: {
        formative: true,
        spacedPractice: kind === 'written_synthesis' ? false : Boolean(form.querySelector('input[name="spacedPractice"]')?.checked),
      },
      grounding: {
        ...(baseDraft.grounding || {}),
        sourceSlideIds,
        groundingNote,
      },
    };

    if (kind === 'static_mcq') {
      next.prompt = form.prompt.value.trim();
      const opts = [];
      for (let i = 0; i < 6; i += 1) {
        const inp = form.querySelector(`input[name="opt_${i}"]`);
        if (inp && inp.value.trim()) opts.push(inp.value.trim());
      }
      next.options = opts;
      const checkedRadio = form.querySelector('input[name="correctOptionIndex"]:checked');
      next.correctOptionIndex = Math.max(0, Math.min(Math.max(0, opts.length - 1), Number.parseInt(checkedRadio?.value || '0', 10) || 0));
      next.explanation = form.explanation?.value?.trim() || '';
    } else if (kind === 'short_auto') {
      next.prompt = form.prompt.value.trim();
      next.acceptedAnswers = form.acceptedAnswers.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      next.inputHint = form.inputHint.value.trim();
      const rawNum = form.numericAnswer.value.trim();
      next.numericAnswer = rawNum === '' ? null : Number(rawNum);
      next.numericTolerance = Math.max(0, Number(form.numericTolerance.value || 0));
      next.caseSensitive = Boolean(form.querySelector('input[name="caseSensitive"]')?.checked);
      next.misconceptionId = form.misconceptionId.value || null;
      next.explanation = form.explanation?.value?.trim() || '';
    } else if (kind === 'short_clozes') {
      next.prompt = form.prompt.value.trim();
      const rows = form.querySelectorAll('[data-cloze-idx]');
      const fields = [];
      rows.forEach((row, idx) => {
        const label = row.querySelector(`input[name="cloze_label_${idx}"]`)?.value.trim() || `Blank ${idx + 1}`;
        const ansRaw = row.querySelector(`input[name="cloze_ans_${idx}"]`)?.value || '';
        const acceptedAnswers = ansRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const numRaw = row.querySelector(`input[name="cloze_num_${idx}"]`)?.value.trim() || '';
        const numericAnswer = numRaw === '' ? null : Number(numRaw);
        fields.push({
          key: baseDraft.fields?.[idx]?.key || `b${idx + 1}`,
          label,
          acceptedAnswers,
          numericAnswer: Number.isFinite(numericAnswer) ? numericAnswer : null,
          numericTolerance: 0,
          caseSensitive: false,
        });
      });
      next.fields = fields;
      next.explanation = form.explanation?.value?.trim() || '';
    } else if (kind === 'parametric_mcq' || kind === 'parametric_structured') {
      next.templateKey = form.templateKey.value;
      next.explanation = form.explanation?.value?.trim() || '';
    } else if (kind === 'written_synthesis') {
      next.prompt = form.prompt.value.trim();
      next.maxMarks = Math.max(1, Math.min(6, Number.parseInt(form.maxMarks.value, 10) || 2));
      next.markingGuide = form.markingGuide.value.trim();
    }

    // Stimulus parsing
    const stimModeEl = form.querySelector('#qb-ed-stim-mode');
    if (stimModeEl) {
      const mode = stimModeEl.value;
      next._stimulusMode = mode;
      if (mode === 'none') {
        next.stimulus = null;
        next._stimulusJsonText = '';
      } else if (mode === 'structured') {
        const rawJson = form.querySelector('#qb-ed-stim-json')?.value || '';
        next._stimulusJsonText = rawJson;
        if (rawJson.trim()) {
          try {
            next.stimulus = JSON.parse(rawJson);
            next._stimulusParseError = '';
          } catch (err) {
            next._stimulusParseError = err?.message || 'Invalid JSON';
          }
        } else {
          next.stimulus = null;
          next._stimulusParseError = '';
        }
      } else if (mode === 'image') {
        const src = form.querySelector('#qb-ed-stim-src')?.value.trim() || '';
        const alt = form.querySelector('#qb-ed-stim-alt')?.value.trim() || '';
        const caption = form.querySelector('#qb-ed-stim-caption')?.value.trim() || '';
        next.stimulus = src ? { kind: 'image', src, alt, ...(caption ? { caption } : {}) } : null;
      }
    }

    return next;
  }

  function wireEvents() {
    if (!mountEl) return;

    mountEl.querySelector('#qb-preview-student-btn')?.addEventListener('click', () => {
      state.onPreviewAsStudent?.();
    });
    mountEl.querySelector('#qb-refresh-btn')?.addEventListener('click', () => refresh());
    mountEl.querySelector('#qb-toggle-matrix-btn')?.addEventListener('click', () => {
      state.showMatrix = !state.showMatrix;
      render();
    });

    mountEl.querySelector('#qb-new-item-btn')?.addEventListener('click', () => {
      state.isCreatingNew = true;
      const defaultLesson = state.filters.lessonId !== 'all' ? state.filters.lessonId : 'lesson-1';
      const defaultSc = state.filters.scId !== 'all' ? state.filters.scId : null;
      state.editingDraft = makeBlankCustomItem(state.bank, defaultLesson, defaultSc);
      state.reviewNoteDraft = '';
      state.statusMsg = '';
      render();
    });

    mountEl.querySelectorAll('[data-qb-filter-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lessonId, scId] = btn.dataset.qbFilterSc.split('::');
        if (state.filters.lessonId === lessonId && state.filters.scId === scId) {
          state.filters.lessonId = 'all';
          state.filters.scId = 'all';
        } else {
          state.filters.lessonId = lessonId;
          state.filters.scId = scId;
        }
        state.editingDraft = null;
        state.isCreatingNew = false;
        render();
      });
    });

    mountEl.querySelectorAll('[data-qb-status-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.status = btn.dataset.qbStatusFilter;
        state.editingDraft = null;
        state.isCreatingNew = false;
        render();
      });
    });

    mountEl.querySelector('#qb-lesson-filter')?.addEventListener('change', (e) => {
      state.filters.lessonId = e.target.value;
      state.filters.scId = 'all';
      state.editingDraft = null;
      state.isCreatingNew = false;
      render();
    });

    mountEl.querySelector('#qb-kind-filter')?.addEventListener('change', (e) => {
      state.filters.kind = e.target.value;
      state.editingDraft = null;
      state.isCreatingNew = false;
      render();
    });

    mountEl.querySelector('#qb-search-input')?.addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      render();
      const inp = mountEl.querySelector('#qb-search-input');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });

    const resetFilters = () => {
      state.filters = { status: 'all', lessonId: 'all', scId: 'all', kind: 'all', search: '' };
      state.editingDraft = null;
      state.isCreatingNew = false;
      render();
    };
    mountEl.querySelector('#qb-reset-filters-btn')?.addEventListener('click', resetFilters);
    mountEl.querySelector('#qb-empty-reset-btn')?.addEventListener('click', resetFilters);

    mountEl.querySelectorAll('[data-qb-select-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedItemId = btn.dataset.qbSelectItem;
        state.editingDraft = null;
        state.isCreatingNew = false;
        state.parametricRoll = 1;
        const item = getSelectedItem();
        state.reviewNoteDraft = item?.reviewNote || '';
        state.statusMsg = '';
        render();
      });
    });

    mountEl.querySelector('#qb-roll-variant-btn')?.addEventListener('click', () => {
      state.parametricRoll += 1;
      render();
    });

    mountEl.querySelector('#qb-review-note-input')?.addEventListener('input', (e) => {
      state.reviewNoteDraft = e.target.value;
    });

    mountEl.querySelector('#qb-edit-item-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item) return;
      state.isCreatingNew = false;
      state.editingDraft = JSON.parse(JSON.stringify(item));
      render();
    });

    mountEl.querySelector('#qb-cancel-edit-btn')?.addEventListener('click', () => {
      state.editingDraft = null;
      state.isCreatingNew = false;
      render();
    });

    mountEl.querySelector('#qb-approve-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      commitReviewAction({ item, nextStatus: 'approved', reviewNote: state.reviewNoteDraft });
    });

    mountEl.querySelector('#qb-revert-draft-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      commitReviewAction({ item, nextStatus: 'draft', reviewNote: state.reviewNoteDraft });
    });

    mountEl.querySelector('#qb-archive-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      commitReviewAction({ item, nextStatus: 'archived', reviewNote: state.reviewNoteDraft });
    });

    const editForm = mountEl.querySelector('#qb-edit-form');
    if (editForm && state.editingDraft) {
      // Dynamic re-render when lesson or kind changes inside editor so slide list / format fields stay synced
      editForm.querySelector('#qb-ed-lesson')?.addEventListener('change', (e) => {
        const nextLessonId = e.target.value;
        const lesson = state.bank.slideIndex?.[nextLessonId];
        state.editingDraft = {
          ...readDraftFromForm(editForm, state.editingDraft),
          lessonId: nextLessonId,
          scId: lesson?.successCriteria?.[0]?.id || 'sc-1',
          grounding: {
            ...(state.editingDraft.grounding || {}),
            sourceSlideIds: lesson?.slides?.[2] ? [lesson.slides[2].slideId] : [],
          },
        };
        render();
      });

      editForm.querySelector('#qb-ed-kind')?.addEventListener('change', (e) => {
        state.editingDraft = {
          ...readDraftFromForm(editForm, state.editingDraft),
          kind: e.target.value,
        };
        render();
      });

      editForm.querySelector('#qb-ed-stim-mode')?.addEventListener('change', (e) => {
        const nextMode = e.target.value;
        const draft = readDraftFromForm(editForm, state.editingDraft);
        draft._stimulusMode = nextMode;
        if (nextMode === 'none') {
          draft.stimulus = null;
          draft._stimulusJsonText = '';
        } else if (nextMode === 'image' && draft.stimulus?.kind !== 'image') {
          draft.stimulus = { kind: 'image', src: '', alt: '', caption: '' };
        }
        state.editingDraft = draft;
        render();
      });

      editForm.querySelectorAll('[data-qb-stim-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const presetKey = btn.dataset.qbStimPreset;
          const preset = STIMULUS_PRESETS[presetKey];
          if (!preset) return;
          const draft = readDraftFromForm(editForm, state.editingDraft);
          draft._stimulusMode = 'structured';
          draft.stimulus = JSON.parse(JSON.stringify(preset));
          draft._stimulusJsonText = JSON.stringify(preset, null, 2);
          draft._stimulusParseError = '';
          state.editingDraft = draft;
          render();
        });
      });

      editForm.querySelector('#qb-stim-upload-input')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const draft = readDraftFromForm(editForm, state.editingDraft);
        state.saving = true;
        state.statusMsg = 'Uploading image…';
        state.statusTone = 'neutral';
        state.editingDraft = draft;
        render();
        try {
          const [{ default: firebase }, { uploadImage }] = await Promise.all([
            import('./pilot-firebase.js'),
            import('../elements-and-compounds/assets/media-upload.js'),
          ]);
          const url = await uploadImage(firebase.app, file, state.unitId, 'question-bank');
          draft._stimulusMode = 'image';
          draft.stimulus = {
            kind: 'image',
            src: url,
            alt: draft.stimulus?.alt || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
            ...(draft.stimulus?.caption ? { caption: draft.stimulus.caption } : {}),
          };
          state.editingDraft = draft;
          state.statusMsg = 'Image uploaded. Verify the alt text and save the question.';
          state.statusTone = 'ok';
        } catch (err) {
          state.statusMsg = err?.message || 'Image upload failed.';
          state.statusTone = 'error';
        } finally {
          state.saving = false;
          render();
        }
      });

      editForm.querySelector('#qb-add-cloze-btn')?.addEventListener('click', () => {
        const draft = readDraftFromForm(editForm, state.editingDraft);
        const cur = Array.isArray(draft.fields) ? draft.fields : [];
        if (cur.length < 6) {
          cur.push({
            key: `b${cur.length + 1}`,
            label: `Blank ${cur.length + 1}`,
            acceptedAnswers: [''],
            numericAnswer: null,
            numericTolerance: 0,
            caseSensitive: false,
          });
          draft.fields = cur;
        }
        state.editingDraft = draft;
        render();
      });

      editForm.querySelector('#qb-remove-cloze-btn')?.addEventListener('click', () => {
        const draft = readDraftFromForm(editForm, state.editingDraft);
        const cur = Array.isArray(draft.fields) ? draft.fields : [];
        if (cur.length > 1) {
          cur.pop();
          draft.fields = cur;
        }
        state.editingDraft = draft;
        render();
      });

      editForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const saveMode = e.submitter?.dataset?.saveMode === 'approved' ? 'approved' : 'draft';
        const nextItem = readDraftFromForm(editForm, state.editingDraft);

        if (nextItem._stimulusParseError) {
          state.statusMsg = `Stimulus JSON error: ${nextItem._stimulusParseError}`;
          state.statusTone = 'error';
          state.editingDraft = nextItem;
          render();
          return;
        }
        if (nextItem.stimulus) {
          const stimErrs = validateStimulus(nextItem.stimulus);
          if (stimErrs.length > 0) {
            state.statusMsg = `Stimulus invalid: ${stimErrs[0]}`;
            state.statusTone = 'error';
            state.editingDraft = nextItem;
            render();
            return;
          }
        }
        if (!nextItem.grounding?.sourceSlideIds?.length) {
          state.statusMsg = 'Select at least one source slide in this lesson before saving.';
          state.statusTone = 'error';
          state.editingDraft = nextItem;
          render();
          return;
        }
        if (nextItem.kind === 'static_mcq' && (!nextItem.options || nextItem.options.length < 2)) {
          state.statusMsg = 'Enter at least 2 answer options for a Static MCQ.';
          state.statusTone = 'error';
          state.editingDraft = nextItem;
          render();
          return;
        }
        if (nextItem.kind === 'short_auto' && (!nextItem.acceptedAnswers?.length && nextItem.numericAnswer == null)) {
          state.statusMsg = 'Enter at least one accepted answer or numeric value.';
          state.statusTone = 'error';
          state.editingDraft = nextItem;
          render();
          return;
        }
        if (nextItem.kind === 'short_clozes') {
          const validBlanks = (nextItem.fields || []).filter(
            (f) => (f.acceptedAnswers && f.acceptedAnswers.length > 0) || f.numericAnswer != null
          );
          if (validBlanks.length === 0) {
            state.statusMsg = 'Enter at least one blank with an accepted answer or numeric value.';
            state.statusTone = 'error';
            state.editingDraft = nextItem;
            render();
            return;
          }
          nextItem.fields = validBlanks;
        }

        // Strip transient editor helper keys before saving
        const cleanItem = { ...nextItem };
        delete cleanItem._stimulusMode;
        delete cleanItem._stimulusJsonText;
        delete cleanItem._stimulusParseError;

        commitReviewAction({
          item: cleanItem,
          nextStatus: saveMode,
          reviewNote: state.reviewNoteDraft,
        });
      });
    }
  }

  return { mount, destroy, refresh };
}
