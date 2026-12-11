/**
 * Teacher Question Bank & Slide-Grounded Review Studio
 *
 * Mounts inside the Teacher/Admin workspace in my-classes.html.
 * Features:
 *  - Zero-scroll Full-Screen Focus Audit Mode (100dvh side-by-side Student View + Feedback Dock)
 *  - On-demand slide-over toolbar drawers for Slide Grounding, Coverage Matrix, Queue, and AI Brief
 *  - Parametric Variant 1 | 2 | 3 switcher tabs + Roll fresh button
 *  - Guided Lesson -> Success Criterion walkthrough with Prev/Next/Next Unreviewed stepper
 *  - Firestore-synced teacher audit checkmarks (Unreviewed / Verified / Needs AI Revision)
 *  - Copyable / downloadable Markdown AI Revision Brief + SC Gap Request tracking
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  listRegisteredQuestionBankUnits,
  resolveUnifiedQuestionBank,
  computeCoverageMatrix,
  groupItemsByLessonAndSc,
  materializeUnifiedItemTurn,
  getParametricTemplates,
} from './question-bank-engine.js';
import {
  AI_FEEDBACK_TAGS,
  loadUnitQuestionReviews,
  saveQuestionBankReview,
  resetQuestionBankOverrides,
  clearFlaggedItemFeedbackBatch,
  loadUnitAuditNotes,
  createUnitAuditNote,
  deleteUnitAuditNote,
} from './question-bank-service.js';
import {
  renderStimulusHtml,
  renderInteractiveStimulus,
  validateStimulus,
  wireStimulusFallbacks,
} from './question-stimulus-renderer.js';
import { lintQuestionItem } from './question-quality-linter.js';
import { buildAiRevisionBrief } from './question-audit-brief.js';
import { renderRubricsMarkdown } from './lesson-criteria.js';

const KIND_LABELS = {
  static_mcq: 'Static MCQ',
  short_auto: 'Short Auto-Mark',
  short_clozes: 'Multi-Blank Cloze',
  parametric_mcq: 'Parametric MCQ',
  parametric_structured: 'Parametric Structured',
  written_synthesis: 'Written Response',
};

const TAG_LABEL_MAP = new Map(AI_FEEDBACK_TAGS.map((t) => [t.id, t.label]));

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

function auditLabel(item) {
  if (item?.auditState === 'verified') return { code: 'verified', glyph: '✓', text: 'Verified' };
  if (item?.auditState === 'needs_ai_revision') return { code: 'flagged', glyph: '◆', text: 'Needs AI Revision' };
  return { code: 'unreviewed', glyph: '○', text: 'Unreviewed' };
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

export function createQuestionBankReviewController() {
  let mountEl = null;
  let loadToken = 0;
  let keydownHandler = null;

  const state = {
    uid: null,
    email: '',
    unitId: listRegisteredQuestionBankUnits()[0]?.unitId || 'elements-and-compounds',
    loading: false,
    saving: false,
    statusMsg: '',
    statusTone: 'neutral',
    reviews: [],
    auditNotes: [],
    bank: null,
    focusMode: false,
    activeDrawer: null, // null | 'grounding' | 'matrix' | 'queue' | 'brief'
    matrixTab: 'coverage', // 'coverage' | 'rubrics'
    expandedScKeys: new Set(),
    confirmClearFlags: false,
    filters: {
      status: 'all', // 'all' | 'draft' | 'recheck' | 'approved' | 'archived'
      audit: 'all', // 'all' | 'unreviewed' | 'needs_ai_revision' | 'verified'
      lessonId: 'all',
      scId: 'all',
      skillId: 'all',
      kind: 'all',
      search: '',
    },
    selectedItemId: null,
    parametricRoll: 1,
    activeVariantIdx: 0,
    editingDraft: null,
    isCreatingNew: false,
    reviewNoteDraft: '',
    feedbackTagsDraft: [],
    feedbackTextDraft: '',
    feedbackTargetScDraft: '',
    briefGlobalNote: '',
    gapComposer: null, // null | { lessonId, scId, noteText }
    onBankChanged: null,
    onPreviewAsStudent: null,
  };

  function syncBodyFocusClass() {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.toggle('is-qb-focus-open', Boolean(state.focusMode && mountEl));
  }

  function detachKeyboardShortcuts() {
    if (keydownHandler) {
      window.removeEventListener('keydown', keydownHandler);
      keydownHandler = null;
    }
  }

  function attachKeyboardShortcuts() {
    detachKeyboardShortcuts();
    keydownHandler = (e) => {
      if (!mountEl) return;
      if (e.key === 'Escape') {
        if (state.activeDrawer) {
          e.preventDefault();
          state.activeDrawer = null;
          state.confirmClearFlags = false;
          render();
          return;
        }
        if (state.focusMode && !state.editingDraft) {
          e.preventDefault();
          state.focusMode = false;
          render();
          return;
        }
      }

      if (state.editingDraft) return;
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || activeEl?.isContentEditable) return;

      const allowBareNav = state.focusMode && !state.activeDrawer;
      if ((allowBareNav || e.altKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        stepSelection(1);
        return;
      }
      if ((allowBareNav || e.altKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        stepSelection(-1);
        return;
      }

      if (state.focusMode && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '1' || e.key === '2' || e.key === '3') {
          const item = getSelectedItem();
          if (
            item &&
            (item.kind === 'parametric_mcq' ||
              item.kind === 'parametric_structured' ||
              (item.kind === 'written_synthesis' && item.templateKey))
          ) {
            e.preventDefault();
            state.activeVariantIdx = Number(e.key) - 1;
            render();
          }
          return;
        }
        if (e.key === 'g' || e.key === 'G') {
          e.preventDefault();
          toggleDrawer('grounding');
          return;
        }
        if (e.key === 'm' || e.key === 'M') {
          e.preventDefault();
          toggleDrawer('matrix');
          return;
        }
        if (e.key === 'q' || e.key === 'Q') {
          e.preventDefault();
          toggleDrawer('queue');
        }
      }
    };
    window.addEventListener('keydown', keydownHandler);
  }

  function destroy() {
    loadToken += 1;
    detachKeyboardShortcuts();
    mountEl = null;
    syncBodyFocusClass();
  }

  function toggleDrawer(drawerKey) {
    state.activeDrawer = state.activeDrawer === drawerKey ? null : drawerKey;
    state.confirmClearFlags = false;
    render();
  }

  function rebuildBank() {
    state.bank = resolveUnifiedQuestionBank({
      unitId: state.unitId,
      reviewOverlays: state.reviews,
      includeUnapproved: true,
    });
  }

  function syncDraftsFromSelectedItem() {
    const item = getSelectedItem();
    state.reviewNoteDraft = item?.reviewNote || '';
    state.feedbackTagsDraft = Array.isArray(item?.aiFeedbackTags) ? [...item.aiFeedbackTags] : [];
    state.feedbackTextDraft = item?.aiFeedbackText || '';
    state.feedbackTargetScDraft = item?.aiFeedbackTargetScId || '';
    state.parametricRoll = 1;
    state.activeVariantIdx = 0;
  }

  async function refresh() {
    if (!state.uid) return;
    const token = ++loadToken;
    state.loading = true;
    state.statusMsg = '';
    rebuildBank();
    render();
    try {
      const [reviews, auditNotes] = await Promise.all([
        loadUnitQuestionReviews(state.unitId),
        loadUnitAuditNotes(state.unitId).catch(() => []),
      ]);
      if (token !== loadToken) return;
      state.reviews = reviews;
      state.auditNotes = auditNotes;
      rebuildBank();
      state.loading = false;
      ensureSelectionValid(true);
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
    if (!mountEl) {
      syncBodyFocusClass();
      return;
    }
    attachKeyboardShortcuts();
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

  function filteredItemsRaw() {
    const all = state.bank?.allBankItems || [];
    const { status, audit, lessonId, scId, skillId, kind, search } = state.filters;
    const q = search.trim().toLowerCase();

    return all.filter((item) => {
      if (status === 'draft' && item.reviewStatus !== 'draft') return false;
      if (status === 'recheck' && !item.needsRecheck) return false;
      if (status === 'approved' && (item.reviewStatus !== 'approved' || item.needsRecheck)) return false;
      if (status === 'archived' && item.reviewStatus !== 'archived') return false;

      if (audit === 'unreviewed' && item.auditState && item.auditState !== 'unreviewed') return false;
      if (audit === 'needs_ai_revision' && item.auditState !== 'needs_ai_revision') return false;
      if (audit === 'verified' && item.auditState !== 'verified') return false;

      if (lessonId !== 'all' && item.lessonId !== lessonId) return false;
      if (scId !== 'all' && item.scId !== scId) return false;
      if (skillId !== 'all' && item.skillId !== skillId) return false;
      if (kind === 'parametric') {
        if (item.kind !== 'parametric_mcq' && item.kind !== 'parametric_structured' && !item.templateKey) return false;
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
          item.aiFeedbackText || '',
          ...(item.options || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function groupedAndOrderedFiltered() {
    const raw = filteredItemsRaw();
    const groups = groupItemsByLessonAndSc({
      items: raw,
      slideIndex: state.bank?.slideIndex || {},
    });
    const orderedItems = groups.flatMap((g) => g.items);
    return { groups, orderedItems };
  }

  function ensureSelectionValid(forceSyncDrafts = false) {
    if (state.isCreatingNew) return;
    const { orderedItems } = groupedAndOrderedFiltered();
    if (!orderedItems.length) {
      state.selectedItemId = null;
      return;
    }
    if (!state.selectedItemId || !orderedItems.some((x) => x.itemId === state.selectedItemId)) {
      state.selectedItemId = orderedItems[0].itemId;
      syncDraftsFromSelectedItem();
    } else if (forceSyncDrafts) {
      syncDraftsFromSelectedItem();
    }
  }

  function getSelectedItem() {
    if (!state.selectedItemId || !state.bank) return null;
    return state.bank.allBankItems.find((it) => it.itemId === state.selectedItemId) || null;
  }

  function resetInnerStageScroll() {
    if (!mountEl) return;
    const focusLeft = mountEl.querySelector('.qb-focus-left');
    if (focusLeft) focusLeft.scrollTop = 0;
  }

  function selectItemById(itemId) {
    state.selectedItemId = itemId;
    state.editingDraft = null;
    state.isCreatingNew = false;
    syncDraftsFromSelectedItem();
    render();
    resetInnerStageScroll();
    scrollSelectedQueueRowIntoView();
  }

  function scrollSelectedQueueRowIntoView() {
    if (!mountEl || !state.selectedItemId) return;
    const row = mountEl.querySelector(`[data-qb-select-item="${CSS.escape(state.selectedItemId)}"]`);
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest' });
    }
  }

  function stepSelection(delta) {
    const { orderedItems } = groupedAndOrderedFiltered();
    if (!orderedItems.length) return;
    const idx = orderedItems.findIndex((it) => it.itemId === state.selectedItemId);
    const nextIdx = idx === -1 ? 0 : Math.max(0, Math.min(orderedItems.length - 1, idx + delta));
    if (orderedItems[nextIdx]) {
      selectItemById(orderedItems[nextIdx].itemId);
    }
  }

  function jumpToNextUnreviewed({ fromCurrent = true } = {}) {
    const { orderedItems } = groupedAndOrderedFiltered();
    if (!orderedItems.length) return false;
    const startIdx = fromCurrent
      ? Math.max(0, orderedItems.findIndex((it) => it.itemId === state.selectedItemId) + 1)
      : 0;
    const isUnrev = (it) => !it.auditState || it.auditState === 'unreviewed';
    const candidate =
      orderedItems.slice(startIdx).find(isUnrev) ||
      orderedItems.slice(0, startIdx).find(isUnrev);
    if (candidate) {
      selectItemById(candidate.itemId);
      return true;
    }
    const allGroups = groupItemsByLessonAndSc({
      items: state.bank?.allBankItems || [],
      slideIndex: state.bank?.slideIndex || {},
    });
    const allOrdered = allGroups.flatMap((g) => g.items);
    const globalUnrev = allOrdered.find(isUnrev);
    if (globalUnrev) {
      state.filters = { status: 'all', audit: 'all', lessonId: 'all', scId: 'all', skillId: 'all', kind: 'all', search: '' };
      selectItemById(globalUnrev.itemId);
      return true;
    }
    state.statusMsg = 'Every question in this unit has already been audited.';
    state.statusTone = 'ok';
    render();
    return false;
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
    const isParam =
      item.kind === 'parametric_mcq' ||
      item.kind === 'parametric_structured' ||
      (item.kind === 'written_synthesis' && Boolean(item.templateKey));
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

  async function commitReviewAction({
    item,
    nextStatus,
    reviewNote,
    auditState,
    aiFeedbackTags,
    aiFeedbackText,
    aiFeedbackTargetScId,
    advanceAfter = false,
    statusSummary = '',
  }) {
    if (!item || state.saving) return;
    const resolvedStatus = nextStatus || item.reviewStatus || 'draft';
    const slides = Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds : [];
    const note = String(item.grounding?.groundingNote || '').trim();

    if (resolvedStatus === 'approved' && nextStatus === 'approved') {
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

    const { orderedItems: prevOrdered } = groupedAndOrderedFiltered();
    const prevIdx = prevOrdered.findIndex((x) => x.itemId === item.itemId);
    const nextItemIdAfter =
      advanceAfter && prevIdx !== -1 && prevIdx + 1 < prevOrdered.length
        ? prevOrdered[prevIdx + 1].itemId
        : null;

    state.saving = true;
    state.statusMsg = '';
    render();

    try {
      const slideHashes = currentSlideHashesFor(item);
      await saveQuestionBankReview({
        unitId: state.unitId,
        item,
        status: resolvedStatus,
        reviewNote: reviewNote ?? state.reviewNoteDraft,
        slideHashes,
        reviewerUid: state.uid,
        reviewerEmail: state.email,
        auditState,
        aiFeedbackTags,
        aiFeedbackText,
        aiFeedbackTargetScId,
      });

      const freshReviews = await loadUnitQuestionReviews(state.unitId);
      state.reviews = freshReviews;
      rebuildBank();
      state.editingDraft = null;
      state.isCreatingNew = false;

      if (advanceAfter && nextItemIdAfter) {
        const { orderedItems: newOrdered } = groupedAndOrderedFiltered();
        const target = newOrdered.find((x) => x.itemId === nextItemIdAfter);
        state.selectedItemId = target ? target.itemId : (newOrdered[0]?.itemId || item.itemId);
      } else {
        state.selectedItemId = item.itemId;
      }

      syncDraftsFromSelectedItem();

      if (statusSummary) {
        state.statusMsg = statusSummary;
      } else {
        state.statusMsg =
          resolvedStatus === 'approved'
            ? `Approved "${item.itemId}" — live for Formative Tests${item.kind !== 'written_synthesis' ? ' & Spaced Practice' : ''}.`
            : resolvedStatus === 'archived'
              ? `Archived "${item.itemId}" — removed from active student practice and test pickers.`
              : `Saved "${item.itemId}" as Draft — hidden from students until approved.`;
      }
      state.statusTone = 'ok';
      if (state.onBankChanged) state.onBankChanged();
    } catch (err) {
      state.statusMsg = err?.message || 'Could not save question review.';
      state.statusTone = 'error';
    } finally {
      state.saving = false;
      render();
      resetInnerStageScroll();
      scrollSelectedQueueRowIntoView();
    }
  }

  async function resetCanonicalOverrideAction(item) {
    if (!item || item.source !== 'canonical' || !item.canonicalItem || state.saving) return;
    state.saving = true;
    state.statusMsg = '';
    render();

    try {
      const slideHashes = currentSlideHashesFor(item.canonicalItem);
      await resetQuestionBankOverrides({
        unitId: state.unitId,
        canonicalItem: item.canonicalItem,
        status: item.reviewStatus,
        reviewNote: state.reviewNoteDraft,
        slideHashes,
        reviewerUid: state.uid,
        reviewerEmail: state.email,
        auditState: item.auditState,
        aiFeedbackTags: item.aiFeedbackTags,
        aiFeedbackText: item.aiFeedbackText,
        aiFeedbackTargetScId: item.aiFeedbackTargetScId,
      });

      const freshReviews = await loadUnitQuestionReviews(state.unitId);
      state.reviews = freshReviews;
      rebuildBank();
      state.editingDraft = null;
      state.isCreatingNew = false;
      state.selectedItemId = item.itemId;
      syncDraftsFromSelectedItem();
      state.statusMsg = `Reset "${item.itemId}" to the canonical question bank text.`;
      state.statusTone = 'ok';
      if (state.onBankChanged) state.onBankChanged();
    } catch (err) {
      state.statusMsg = err?.message || 'Could not reset teacher override.';
      state.statusTone = 'error';
    } finally {
      state.saving = false;
      render();
      resetInnerStageScroll();
      scrollSelectedQueueRowIntoView();
    }
  }

  function getAuditStats(allItems) {
    const activeItems = allItems.filter((it) => it.reviewStatus !== 'archived');
    const total = activeItems.length;
    const verified = activeItems.filter((it) => it.auditState === 'verified').length;
    const flagged = activeItems.filter((it) => it.auditState === 'needs_ai_revision').length;
    const unreviewed = Math.max(0, total - verified - flagged);
    const checkedPct = total > 0 ? Math.round(((verified + flagged) / total) * 100) : 0;
    const verifiedPct = total > 0 ? (verified / total) * 100 : 0;
    const flaggedPct = total > 0 ? (flagged / total) * 100 : 0;
    const queueCount = allItems.filter((it) => it.auditState === 'needs_ai_revision').length + state.auditNotes.length;
    return { total, verified, flagged, unreviewed, checkedPct, verifiedPct, flaggedPct, queueCount };
  }

  function renderAuditSummaryStrip(allItems, activeItem) {
    const { total, verified, flagged, unreviewed, checkedPct, verifiedPct, flaggedPct, queueCount } = getAuditStats(allItems);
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

  function renderGapComposer() {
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

  function renderRubricsTab(matrix) {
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

  function renderCoverageMatrix() {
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
        ${renderGapComposer()}
      </div>
    `;
  }

  function renderBriefDrawerBody() {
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

        ${state.gapComposer && state.activeDrawer === 'brief' ? renderGapComposer() : ''}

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
          <span class="qb-meta-line ft-tabular">
            Lesson ${lesson?.lessonNumber || '—'} · ${escapeHtml((item.scId || '').toUpperCase())}
          </span>
        </div>

        ${
          item.needsRecheck
            ? `<div class="qb-drift-banner" role="status" data-qb-drift-warning>
                <strong>▲ Slide updated since last approval</strong>
                <p>One or more linked slides changed in the slideshow deck. Verify the wording against the updated slide excerpt below, then re-approve.</p>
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

  function renderTurnAnswerBody(turn, item, bank) {
    const stim = turn?.stimulus || item?.stimulus;
    if (turn.renderedKind === 'written') {
      const stimHtml = stim ? renderStimulusHtml(stim) : '';
      const parts = Array.isArray(turn?.parts) && turn.parts.length > 0
        ? turn.parts
        : Array.isArray(item?.parts) ? item.parts : [];
      const marks = parts.length > 0
        ? parts.reduce((sum, p) => sum + (Number(p?.maxMarks) === 2 ? 2 : 1), 0)
        : Number(item?.maxMarks || turn.maxMarks || 2);
      return `
        ${stimHtml}
        <p class="qb-prompt-display">${escapeHtml(turn.renderedPrompt)}</p>
        ${
          parts.length > 0
            ? `<div class="qb-written-parts">
                ${parts
                  .map(
                    (p) => `
                  <div class="ft-written-part-card">
                    <div class="ft-written-part-head">
                      <strong>(${escapeHtml(p.label)})</strong>
                      <span class="pilot-badge ft-tabular">${Number(p.maxMarks || 1)} ${Number(p.maxMarks || 1) === 1 ? 'mark' : 'marks'}</span>
                    </div>
                    ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                    <div class="qb-student-input-preview">
                      <textarea rows="2" disabled placeholder="Student writes part (${escapeHtml(p.label)}) response (${Number(p.maxMarks || 1)} ${Number(p.maxMarks || 1) === 1 ? 'mark' : 'marks'})…"></textarea>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="qb-student-input-preview">
                <textarea rows="3" disabled placeholder="Student writes extended response here (${marks} marks)…"></textarea>
              </div>`
        }
        <div class="qb-answer-block">
          <div><strong>Marks:</strong> <span class="ft-tabular">${marks}</span></div>
          ${
            parts.length > 0
              ? parts
                  .map(
                    (p) => `<div><strong>(${escapeHtml(p.label)}) [${Number(p.maxMarks || 1)}m]:</strong> ${escapeHtml(p.markingGuide || '—')}</div>`
                  )
                  .join('')
              : `<div><strong>Teacher Marking Guide:</strong> ${escapeHtml(turn.markingGuide || item?.markingGuide || '—')}</div>`
          }
        </div>
      `;
    }
    if (turn.renderedKind === 'mcq') {
      const stimHtml = stim ? renderStimulusHtml(stim) : '';
      return `
        ${stimHtml}
        <p class="qb-prompt-display">${escapeHtml(turn.renderedPrompt)}</p>
        <ol class="qb-options-list">
          ${(turn.renderedOptions || [])
            .map((opt, idx) => {
              const isCorrect = idx === turn.evalMeta?.correctIndex;
              return `
                <li class="qb-opt-row ${isCorrect ? 'is-correct' : ''}">
                  <div class="qb-opt-main">
                    <span class="qb-opt-marker">${isCorrect ? '✓' : String.fromCharCode(65 + idx)}</span>
                    <span>${escapeHtml(opt)}</span>
                  </div>
                </li>
              `;
            })
            .join('')}
        </ol>
      `;
    }

    if (turn.renderedKind === 'multi_blank') {
      const fields = Array.isArray(turn.fields) ? turn.fields : [];
      const tablePreview =
        stim?.kind === 'data_table'
          ? renderInteractiveStimulus(stim, {
              enabled: true,
              mode: 'multi_blank',
              fields,
              values: {},
              disabled: true,
              idPrefix: `qb-prev-${turn.seed}-`,
            })
          : { html: stim ? renderStimulusHtml(stim) : '', renderedKeys: new Set() };
      const extraFields = fields.filter((f) => !tablePreview.renderedKeys.has(f.key));

      return `
        ${tablePreview.html}
        <p class="qb-prompt-display">${escapeHtml(turn.renderedPrompt)}</p>
        ${
          extraFields.length > 0
            ? `<div class="qb-student-blanks-row">
                ${extraFields
                  .map(
                    (f) => `
                  <label class="qb-student-blank-preview">
                    <span>${escapeHtml(f.label || f.key)}</span>
                    <input type="text" disabled placeholder="${escapeHtml(f.placeholder || 'Student types answer…')}" />
                  </label>
                `
                  )
                  .join('')}
              </div>`
            : ''
        }
        <div class="qb-answer-block">
          <div class="qb-field-kicker">Answer Key (${fields.length} blank${fields.length === 1 ? '' : 's'})</div>
          ${fields
            .map((f, idx) => {
              const accepted = (f.acceptedAnswers || []).join(' | ');
              const numText =
                f.numericAnswer != null
                  ? `${f.numericAnswer}${Number(f.numericTolerance || 0) > 0 ? ` ± ${Number(f.numericTolerance)}` : ''}`
                  : '';
              return `<div><strong>${idx + 1}. ${escapeHtml(f.label || f.key)}:</strong> <span class="ft-tabular">${escapeHtml(accepted || numText || '—')}</span></div>`;
            })
            .join('')}
        </div>
      `;
    }

    const tablePreview =
      stim?.kind === 'data_table'
        ? renderInteractiveStimulus(stim, {
            enabled: true,
            mode: 'structured',
            value: '',
            disabled: true,
            inputId: `qb-prev-struct-${turn.seed}`,
            placeholder: turn.inputPlaceholder || 'Student types answer…',
          })
        : { html: stim ? renderStimulusHtml(stim) : '', usedStructuredInput: false };

    const misc = turn.evalMeta?.misconceptionId ? bank?.misconceptions?.[turn.evalMeta.misconceptionId] : null;
    return `
      ${tablePreview.html}
      <p class="qb-prompt-display">${escapeHtml(turn.renderedPrompt)}</p>
      ${
        !tablePreview.usedStructuredInput
          ? `<div class="qb-student-input-preview">
              <input type="text" disabled placeholder="${escapeHtml(turn.inputPlaceholder || 'Student types short answer…')}" />
            </div>`
          : ''
      }
      <div class="qb-answer-block">
        <div><strong>Answer Key:</strong> <span class="ft-tabular">${escapeHtml(turn.evalMeta?.expectedDisplay || '—')}</span></div>
        ${misc ? `<div><strong>Misconception trap:</strong> ${escapeHtml(misc.title)}</div>` : ''}
      </div>
    `;
  }

  function renderStudentPreviewBody(item) {
    const isParam =
      item.kind === 'parametric_mcq' ||
      item.kind === 'parametric_structured' ||
      (item.kind === 'written_synthesis' && Boolean(item.templateKey));
    if (item.kind === 'static_mcq') {
      const stimHtml = item.stimulus ? renderStimulusHtml(item.stimulus) : '';
      return `
        <div class="qb-student-frame" data-qb-student-preview>
          <div class="qb-student-frame-label">Student View + Answer Key</div>
          ${stimHtml}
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
        </div>
      `;
    }

    if (item.kind === 'short_auto') {
      const misc = item.misconceptionId ? state.bank.misconceptions?.[item.misconceptionId] : null;
      const tablePreview =
        item.stimulus?.kind === 'data_table'
          ? renderInteractiveStimulus(item.stimulus, {
              enabled: true,
              mode: 'structured',
              value: '',
              disabled: true,
              inputId: 'qb-prev-short-struct',
              placeholder: item.inputHint || 'Type your short answer',
            })
          : { html: item.stimulus ? renderStimulusHtml(item.stimulus) : '', usedStructuredInput: false };

      return `
        <div class="qb-student-frame" data-qb-student-preview>
          <div class="qb-student-frame-label">Student View + Answer Key</div>
          ${tablePreview.html}
          <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
          ${
            !tablePreview.usedStructuredInput
              ? `<div class="qb-student-input-preview">
                  <input type="text" disabled placeholder="${escapeHtml(item.inputHint || 'Student types short answer…')}" />
                </div>`
              : ''
          }
          <div class="qb-answer-block">
            <div><strong>Accepted answers:</strong> ${escapeHtml((item.acceptedAnswers || []).join('  |  ') || '—')}</div>
            ${item.numericAnswer != null ? `<div><strong>Numeric match:</strong> <span class="ft-tabular">${item.numericAnswer} ± ${Number(item.numericTolerance || 0)}</span></div>` : ''}
            <div><strong>Case-sensitive:</strong> ${item.caseSensitive ? 'Yes (exact capitalisation)' : 'No'}${item.inputHint ? ` · <strong>Hint:</strong> ${escapeHtml(item.inputHint)}` : ''}</div>
            ${misc ? `<div><strong>Linked misconception:</strong> ${escapeHtml(misc.title)}</div>` : ''}
          </div>
        </div>
      `;
    }

    if (item.kind === 'short_clozes') {
      const fields = Array.isArray(item.fields) ? item.fields : [];
      const tablePreview =
        item.stimulus?.kind === 'data_table'
          ? renderInteractiveStimulus(item.stimulus, {
              enabled: true,
              mode: 'multi_blank',
              fields,
              values: {},
              disabled: true,
              idPrefix: 'qb-prev-cloze-',
            })
          : { html: item.stimulus ? renderStimulusHtml(item.stimulus) : '', renderedKeys: new Set() };
      const extraFields = fields.filter((f) => !tablePreview.renderedKeys.has(f.key));

      return `
        <div class="qb-student-frame" data-qb-student-preview>
          <div class="qb-student-frame-label">Student View + Answer Key</div>
          ${tablePreview.html}
          <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
          ${
            extraFields.length > 0
              ? `<div class="qb-student-blanks-row">
                  ${extraFields
                    .map(
                      (f) => `
                    <label class="qb-student-blank-preview">
                      <span>${escapeHtml(f.label || f.key)}</span>
                      <input type="text" disabled placeholder="${escapeHtml(f.placeholder || 'Student types answer…')}" />
                    </label>
                  `
                    )
                    .join('')}
                </div>`
              : ''
          }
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
        </div>
      `;
    }

    if (isParam) {
      const tpl = getParametricTemplates().find((t) => t.key === item.templateKey);
      const variants = [];
      const seenVariantKeys = new Set();
      for (let offset = 0; offset < 25 && variants.length < 3; offset += 1) {
        const rollNum = state.parametricRoll + offset;
        const turn = materializeUnifiedItemTurn({
          item,
          studentUid: `teacher-preview-${rollNum}`,
          reviewNumber: rollNum,
          dayKey: `roll-${rollNum}`,
        });
        if (!turn) continue;
        const vKey = String(turn.variantKey || `seed_${rollNum}`);
        if (seenVariantKeys.has(vKey)) continue;
        seenVariantKeys.add(vKey);
        variants.push({ rollNum, tabIdx: variants.length, turn });
      }
      const activeIdx =
        variants.length > 0 ? Math.max(0, Math.min(variants.length - 1, Number(state.activeVariantIdx || 0))) : 0;
      const activeVariant = variants[activeIdx] || null;
      const poolNote =
        variants.length > 0 && variants.length < 3 ? ` · ${variants.length} of ${variants.length} in pool` : '';

      return `
        <div class="qb-student-frame" data-qb-student-preview>
          <div class="qb-param-bar">
            <div class="qb-param-meta">
              <strong>Template:</strong> ${escapeHtml(tpl?.label || item.templateKey)}
              <span class="pilot-muted ft-tabular"> · Sample variant #${state.parametricRoll}${activeVariant ? ` (Seed #${activeVariant.rollNum})` : ''}${poolNote}</span>
            </div>
            <div class="qb-param-controls">
              <div class="qb-segmented qb-variant-tabs" role="tablist" aria-label="Parametric sample variants">
                ${variants
                  .map(
                    ({ tabIdx }) =>
                      `<button type="button" role="tab" aria-selected="${activeIdx === tabIdx ? 'true' : 'false'}" class="qb-seg-btn ${activeIdx === tabIdx ? 'is-active' : ''}" data-qb-variant-tab="${tabIdx}">Variant ${tabIdx + 1}</button>`
                  )
                  .join('')}
              </div>
              <button type="button" class="pilot-btn pilot-btn-sm" id="qb-roll-variant-btn">Roll fresh</button>
            </div>
          </div>
          ${
            activeVariant?.turn
              ? `<div class="qb-variant-card is-primary" data-qb-parametric-samples data-qb-variant-card="${activeVariant.rollNum}">
                  <div class="qb-variant-head ft-tabular">Variant ${activeIdx + 1} · Seed #${activeVariant.rollNum}</div>
                  <div data-qb-parametric-prompt>${renderTurnAnswerBody(activeVariant.turn, item, state.bank)}</div>
                </div>`
              : '<p class="pilot-muted">Template preview unavailable.</p>'
          }
        </div>
      `;
    }

    // written_synthesis
    const stimHtml = item.stimulus ? renderStimulusHtml(item.stimulus) : '';
    const parts = Array.isArray(item.parts) ? item.parts : [];
    const totalMarks = parts.length > 0
      ? parts.reduce((sum, p) => sum + (Number(p?.maxMarks) === 2 ? 2 : 1), 0)
      : Number(item.maxMarks || 2);
    return `
      <div class="qb-student-frame" data-qb-student-preview>
        <div class="qb-student-frame-label">Student View + Teacher Marking Guide</div>
        ${stimHtml}
        <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
        ${
          parts.length > 0
            ? `<div class="qb-written-parts">
                ${parts
                  .map(
                    (p) => `
                  <div class="ft-written-part-card">
                    <div class="ft-written-part-head">
                      <strong>(${escapeHtml(p.label)})</strong>
                      <span class="pilot-badge ft-tabular">${Number(p.maxMarks || 1)} ${Number(p.maxMarks || 1) === 1 ? 'mark' : 'marks'}</span>
                    </div>
                    ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                    <div class="qb-student-input-preview">
                      <textarea rows="2" disabled placeholder="Student writes part (${escapeHtml(p.label)}) response (${Number(p.maxMarks || 1)} ${Number(p.maxMarks || 1) === 1 ? 'mark' : 'marks'})…"></textarea>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="qb-student-input-preview">
                <textarea rows="3" disabled placeholder="Student writes extended response here (${totalMarks} marks)…"></textarea>
              </div>`
        }
        <div class="qb-answer-block">
          <div><strong>Marks:</strong> <span class="ft-tabular">${totalMarks}</span></div>
          ${
            parts.length > 0
              ? parts
                  .map(
                    (p) => `<div><strong>(${escapeHtml(p.label)}) [${Number(p.maxMarks || 1)}m]:</strong> ${escapeHtml(p.markingGuide || '—')}</div>`
                  )
                  .join('')
              : `<div><strong>Teacher Marking Guide:</strong> ${escapeHtml(item.markingGuide || '—')}</div>`
          }
        </div>
      </div>
    `;
  }

  function renderWalkthroughStepper(orderedItems) {
    const idx = orderedItems.findIndex((it) => it.itemId === state.selectedItemId);
    const total = orderedItems.length;
    const item = idx >= 0 ? orderedItems[idx] : null;
    const lessonNum = item?.groundingMeta?.lessonNumber || '—';
    const scLabel = item?.scId ? item.scId.toUpperCase() : '—';
    const hasUnrev = orderedItems.some((it) => !it.auditState || it.auditState === 'unreviewed');

    return `
      <div class="qb-stepper-bar" data-qb-stepper>
        <div class="qb-stepper-pos ft-tabular">
          <strong>Item ${idx >= 0 ? idx + 1 : 0} of ${total}</strong>
          ${item ? `<span aria-hidden="true">·</span><span>Lesson ${lessonNum} · ${escapeHtml(scLabel)}</span>` : ''}
          <span class="qb-kbd-hint">${state.focusMode ? '← / →' : 'Alt+← / Alt+→'}</span>
        </div>
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-step-prev-btn" ${idx <= 0 ? 'disabled' : ''}>← Prev</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-step-next-btn" ${idx === -1 || idx >= total - 1 ? 'disabled' : ''}>Next →</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-step-next-unreviewed-btn" ${!hasUnrev ? 'disabled' : ''}>Next Unreviewed →</button>
        </div>
      </div>
    `;
  }

  function renderFeedbackAndGatePanel(item, { compact = false } = {}) {
    const lesson = state.bank?.slideIndex?.[item.lessonId];
    const allCriteria = lesson?.successCriteria || [];
    const lint = lintItemForStudio(item);
    const approveDisabled = state.saving || lint.errors.length > 0;
    const activeTags = new Set(state.feedbackTagsDraft || []);
    const showTargetSc = activeTags.has('wrong_sc') || Boolean(state.feedbackTargetScDraft);

    return `
      <div class="qb-audit-panel ${compact ? 'is-compact' : ''}" data-qb-audit-panel>
        <div class="qb-pane-header qb-audit-panel-head">
          <div class="qb-field-kicker" style="margin-bottom: 0;">Teacher Audit &amp; AI Agent Feedback</div>
          ${
            compact
              ? `<span class="qb-meta-line ft-tabular">${item.reviewedByEmail ? `Reviewed: ${escapeHtml(item.reviewedByEmail)}` : escapeHtml(item.defaultReviewStatus || 'draft')}</span>`
              : ''
          }
        </div>

        <div class="qb-tag-grid" role="group" aria-label="AI revision issue categories">
          ${AI_FEEDBACK_TAGS.map((tag) => {
            const isOn = activeTags.has(tag.id);
            return `<button type="button" class="qb-tag-btn ${isOn ? 'is-selected' : ''}" aria-pressed="${isOn ? 'true' : 'false'}" data-qb-feedback-tag="${escapeHtml(tag.id)}">${escapeHtml(tag.label)}</button>`;
          }).join('')}
        </div>

        ${
          showTargetSc
            ? `<div class="pilot-field" style="margin-top: 8px;">
                <label for="qb-feedback-target-sc">Suggested Target SC (if Wrong SC)</label>
                <select id="qb-feedback-target-sc">
                  <option value="">Keep current SC (${escapeHtml((item.scId || '').toUpperCase())})</option>
                  ${allCriteria
                    .map(
                      (sc) =>
                        `<option value="${escapeHtml(sc.id)}" ${state.feedbackTargetScDraft === sc.id ? 'selected' : ''}>${escapeHtml(sc.id.toUpperCase())}: ${escapeHtml(sc.label)}</option>`
                    )
                    .join('')}
                </select>
              </div>`
            : ''
        }

        <div class="pilot-field" style="margin-top: 8px;">
          <label for="qb-feedback-text">Instructions for AI agent (synced to Firestore &amp; Brief)</label>
          <textarea id="qb-feedback-text" rows="2" maxlength="1200" placeholder="e.g. Rephrase prompt so it clearly tests SC-2; replace distractor B.">${escapeHtml(state.feedbackTextDraft)}</textarea>
        </div>

        ${
          state.statusMsg
            ? `<div class="qb-inline-status" data-qb-inline-status data-tone="${escapeHtml(state.statusTone)}" role="${state.statusTone === 'error' ? 'alert' : 'status'}">
                <span class="qb-inline-status-glyph" aria-hidden="true">${state.statusTone === 'error' ? '✕' : state.statusTone === 'ok' ? '✓' : '·'}</span>
                <span>${escapeHtml(state.statusMsg)}</span>
              </div>`
            : ''
        }

        <div class="pilot-btn-row qb-audit-primary-actions">
          <button type="button" class="pilot-btn pilot-btn-primary ${compact ? 'pilot-btn-sm' : ''}" id="qb-verify-next-btn" ${state.saving ? 'disabled' : ''}>
            ${state.saving ? 'Saving…' : 'Mark Verified & Next'}
          </button>
          <button type="button" class="pilot-btn ${compact ? 'pilot-btn-sm' : ''}" id="qb-flag-ai-next-btn" ${state.saving ? 'disabled' : ''}>
            Save AI Feedback &amp; Next
          </button>
          ${
            item.reviewStatus !== 'approved' || item.needsRecheck
              ? `<button type="button" class="pilot-btn ${compact ? 'pilot-btn-sm' : ''}" id="qb-approve-verify-next-btn" ${approveDisabled ? 'disabled' : ''}>
                  Approve, Verify &amp; Next
                </button>`
              : ''
          }
          ${
            item.auditState === 'needs_ai_revision'
              ? `<button type="button" class="pilot-btn pilot-btn-sm" id="qb-clear-flag-btn" ${state.saving ? 'disabled' : ''}>Clear AI Flag</button>`
              : ''
          }
        </div>
      </div>

      <div class="qb-review-gate-bar ${compact ? 'is-compact' : ''}">
        <div class="pilot-field">
          <label for="qb-review-note-input">Teacher publication note (teachers only)</label>
          <input id="qb-review-note-input" type="text" maxlength="600" value="${escapeHtml(state.reviewNoteDraft)}" placeholder="Optional check note, e.g. Verified against Slide 08" />
        </div>
        <div class="pilot-btn-row" style="margin-top: 8px;">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="qb-approve-btn" ${approveDisabled ? 'disabled' : ''}>
            ${state.saving ? 'Saving…' : item.needsRecheck ? 'Confirm & Re-Approve' : 'Approve Item'}
          </button>
          ${
            item.reviewStatus !== 'draft'
              ? `<button type="button" class="pilot-btn pilot-btn-sm" id="qb-revert-draft-btn" ${state.saving ? 'disabled' : ''}>Return to Draft</button>`
              : ''
          }
          ${
            item.reviewStatus !== 'archived'
              ? `<button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" id="qb-archive-btn" ${state.saving ? 'disabled' : ''}>Archive</button>`
              : ''
          }
        </div>
        ${
          !compact
            ? item.reviewedByEmail
              ? `<p class="pilot-muted" style="margin-top: 6px; font-size: 0.82rem;">Last reviewed by ${escapeHtml(item.reviewedByEmail)}</p>`
              : `<p class="pilot-muted" style="margin-top: 6px; font-size: 0.82rem;">Canonical bank status: ${escapeHtml(item.defaultReviewStatus || 'draft')} (no Firestore edits yet)</p>`
            : ''
        }
      </div>
    `;
  }

  function renderQuestionStageContent(item, { compact = false } = {}) {
    const st = statusLabel(item);
    const au = auditLabel(item);
    const lint = lintItemForStudio(item);
    const lesson = state.bank?.slideIndex?.[item.lessonId];
    const scMeta = (lesson?.successCriteria || []).find((sc) => sc.id === item.scId);
    const skillMeta = (state.bank?.microSkills || []).find((sk) => sk.skillId === item.skillId);
    const slideCount = Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds.length : 0;

    const eligibilityText =
      item.kind === 'written_synthesis'
        ? 'Formative Tests only'
        : item.eligibility?.spacedPractice === false
          ? 'Formative Tests only'
          : 'Formative & Spaced Practice';

    const lintBannerHtml =
      lint.errors.length > 0 || lint.warnings.length > 0 || item.needsRecheck
        ? `
          <div class="qb-lint-stack ${compact ? 'is-compact' : ''}" data-qb-quality-banner>
            ${
              item.needsRecheck
                ? `<div class="qb-lint-banner is-warn" role="status" data-qb-drift-warning>
                    <strong>▲ Linked slide updated since approval</strong> — inspect in <button type="button" class="text-action" data-qb-open-drawer="grounding">Slides (${slideCount})</button> before re-approving.
                  </div>`
                : ''
            }
            ${
              lint.errors.length > 0
                ? `<div class="qb-lint-banner is-error" role="alert">
                    <strong>✕ Quality gate blocked (${lint.errors.length})</strong>
                    <ul>${lint.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
                  </div>`
                : ''
            }
            ${
              lint.warnings.length > 0
                ? `<div class="qb-lint-banner is-warn" role="status">
                    <strong>▲ Advisories (${lint.warnings.length}):</strong> ${lint.warnings.map((w) => escapeHtml(w)).join(' · ')}
                  </div>`
                : ''
            }
          </div>
        `
        : '';

    return `
      <div class="qb-pane-header ${compact ? 'is-compact' : ''}">
        <div style="min-width: 0;">
          <div class="qb-meta-line">
            <span class="qb-audit-badge qb-audit-${au.code}" data-qb-item-audit="${au.code}">${au.glyph} ${au.text}</span>
            <span aria-hidden="true">·</span>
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
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-sm" data-qb-open-drawer="grounding">Slides (${slideCount})</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-edit-item-btn">Edit</button>
        </div>
      </div>

      <div class="qb-sc-align-banner ${compact ? 'is-compact' : ''}" data-qb-sc-banner>
        <div class="qb-sc-align-head ft-tabular">
          Lesson ${lesson?.lessonNumber || '—'} · ${escapeHtml((item.scId || '').toUpperCase())}
          ${skillMeta ? ` · Sub-skill${skillMeta.level ? ` L${skillMeta.level}/${skillMeta.maxLevel || 1}` : ''}: ${escapeHtml(skillMeta.label)}` : ''}
        </div>
        <p class="qb-sc-align-text">
          <strong>${escapeHtml(scMeta?.label || item.scId)}:</strong>
          ${escapeHtml(scMeta?.text || 'No criterion statement mapped.')}
        </p>
      </div>

      ${lintBannerHtml}

      ${
        item.source === 'canonical' && item.hasCanonicalOverride && item.canonicalItem
          ? `<div class="qb-canonical-override-banner ${compact ? 'is-compact' : ''}" role="status" data-qb-canonical-override-banner>
              <div>
                <strong>Teacher override active</strong> — this question currently uses a saved teacher edit instead of the canonical unit bank.
              </div>
              <button type="button" class="pilot-btn pilot-btn-sm" id="qb-reset-override-btn" ${state.saving ? 'disabled' : ''}>Reset to canonical</button>
            </div>`
          : ''
      }

      ${renderStudentPreviewBody(item)}

      ${
        item.explanation
          ? `<div class="qb-explanation-box ${compact ? 'is-compact' : ''}">
              <div class="qb-field-kicker">Student Feedback Explanation</div>
              <p>${escapeHtml(item.explanation)}</p>
            </div>`
          : ''
      }
    `;
  }

  function renderInspectorView(item, orderedItems) {
    return `
      <div class="qb-inspector-pane" data-qb-inspector="${escapeHtml(item.itemId)}">
        ${renderWalkthroughStepper(orderedItems)}
        <div class="qb-inspector-split">
          <div class="qb-inspector-stage">
            ${renderQuestionStageContent(item, { compact: true })}
          </div>
          <aside class="qb-inspector-dock" aria-label="Teacher audit feedback and publication controls">
            ${renderFeedbackAndGatePanel(item, { compact: true })}
          </aside>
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
              .filter((t) => !t.writtenOnly)
              .map(
                (t) =>
                  `<option value="${escapeHtml(t.key)}" ${draft.templateKey === t.key ? 'selected' : ''}>${escapeHtml(t.label)} (${escapeHtml(t.key)})</option>`
              )
              .join('')}
          </select>
        </div>
      `;
    } else if (draft.kind === 'written_synthesis') {
      const writtenTemplates = templates.filter((t) => t.writtenOnly);
      formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-written-tpl">Written template (optional parametric variants)</label>
          <select id="qb-ed-written-tpl" name="writtenTemplateKey">
            <option value="">Custom static written prompt</option>
            ${writtenTemplates
              .map(
                (t) =>
                  `<option value="${escapeHtml(t.key)}" ${draft.templateKey === t.key ? 'selected' : ''}>${escapeHtml(t.label)} (${escapeHtml(t.key)})</option>`
              )
              .join('')}
          </select>
        </div>
        ${
          draft.templateKey
            ? `<div class="pilot-two-col">
                <div class="pilot-field">
                  <label for="qb-ed-marks">Maximum marks (1–6)</label>
                  <input id="qb-ed-marks" name="maxMarks" type="number" min="1" max="6" value="${Number(draft.maxMarks || 2)}" />
                </div>
              </div>
              <p class="pilot-muted">Prompt, Periodic Table stimulus, and marking guide are generated automatically across variants from <code>${escapeHtml(draft.templateKey)}</code>.</p>`
            : (() => {
                const parts = Array.isArray(draft.parts) ? draft.parts : [];
                const summedMarks = parts.reduce((sum, p) => sum + (Number(p?.maxMarks) === 2 ? 2 : 1), 0);
                const displayMarks = parts.length > 0 ? Math.min(6, Math.max(1, summedMarks)) : Number(draft.maxMarks || 2);
                const needsSplit = displayMarks >= 3 && parts.length < 2;
                return `
                  <div class="pilot-field">
                    <label for="qb-ed-prompt">Written prompt${parts.length > 0 ? ' / context stem' : ''}</label>
                    <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
                  </div>
                  <div class="pilot-two-col">
                    <div class="pilot-field">
                      <label for="qb-ed-marks">Maximum marks (1–6)${parts.length > 0 ? ' (sum of parts)' : ''}</label>
                      <input id="qb-ed-marks" name="maxMarks" type="number" min="1" max="6" value="${displayMarks}" ${parts.length > 0 ? 'readonly' : ''} />
                    </div>
                  </div>
                  <div class="ft-written-parts-editor" style="margin-top: 10px;">
                    <div class="pilot-header-row">
                      <strong>Structured sub-parts (${parts.length > 0 ? `${parts.length} parts · ${displayMarks} marks` : 'required for 3+ marks'})</strong>
                      <button type="button" class="pilot-btn pilot-btn-sm" id="qb-add-written-part-btn" ${parts.length >= 6 ? 'disabled' : ''}>+ Add sub-part</button>
                    </div>
                    <p id="qb-written-parts-warn" class="qb-inline-status" data-tone="error" style="margin-top: 6px;" ${needsSplit ? '' : 'hidden'}>SAQs worth 3–6 marks require at least 2 structured sub-parts (1–2 marks each) summing to the total marks.</p>
                    ${
                      parts.length > 0
                        ? `<div class="ft-written-parts" style="margin-top: 8px;">
                            ${parts
                              .map((p, pIdx) => {
                                const label = String.fromCharCode(97 + pIdx);
                                const pMarks = Number(p.maxMarks) === 2 ? 2 : 1;
                                return `
                                  <div class="ft-written-part-card" data-qb-written-part-idx="${pIdx}">
                                    <div class="ft-written-part-head">
                                      <strong>Part (${escapeHtml(label)})</strong>
                                      <div class="pilot-btn-row">
                                        <select name="written_part_marks_${pIdx}" aria-label="Part (${escapeHtml(label)}) marks">
                                          <option value="1" ${pMarks === 1 ? 'selected' : ''}>1 mark</option>
                                          <option value="2" ${pMarks === 2 ? 'selected' : ''}>2 marks</option>
                                        </select>
                                        <button type="button" class="pilot-btn pilot-btn-sm" data-qb-remove-written-part="${pIdx}">Remove</button>
                                      </div>
                                    </div>
                                    <div class="pilot-field" style="margin-top: 6px;">
                                      <label for="qb-ed-part-prompt-${pIdx}">Sub-part (${escapeHtml(label)}) prompt</label>
                                      <input id="qb-ed-part-prompt-${pIdx}" type="text" required maxlength="500" name="written_part_prompt_${pIdx}" value="${escapeHtml(p.prompt || '')}" placeholder="Specific command-term question for (${escapeHtml(label)})" />
                                    </div>
                                    <div class="pilot-field" style="margin-top: 6px;">
                                      <label for="qb-ed-part-guide-${pIdx}">Sub-part (${escapeHtml(label)}) marking guide (${pMarks} ${pMarks === 1 ? 'mark' : 'marks'})</label>
                                      <input id="qb-ed-part-guide-${pIdx}" type="text" required maxlength="700" name="written_part_guide_${pIdx}" value="${escapeHtml(p.markingGuide || '')}" placeholder="Explicit point-by-point criteria for ${pMarks} mark(s)" />
                                    </div>
                                  </div>
                                `;
                              })
                              .join('')}
                          </div>`
                        : ''
                    }
                  </div>
                  ${
                    parts.length === 0
                      ? `<div class="pilot-field" style="margin-top: 10px;">
                          <label for="qb-ed-guide">Teacher marking guide (state exact 1-mark breakdown)</label>
                          <textarea id="qb-ed-guide" name="markingGuide" rows="3" required maxlength="1500">${escapeHtml(draft.markingGuide || '')}</textarea>
                        </div>`
                      : `<div class="pilot-field" style="margin-top: 10px;">
                          <label for="qb-ed-guide">Summary marking note (optional)</label>
                          <textarea id="qb-ed-guide" name="markingGuide" rows="2" maxlength="1500">${escapeHtml(draft.markingGuide || '')}</textarea>
                        </div>`
                  }
                `;
              })()
        }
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
      draft.kind !== 'parametric_mcq' &&
      draft.kind !== 'parametric_structured' &&
      !(draft.kind === 'written_synthesis' && draft.templateKey)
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

  function renderFilterBar(counts, lessons) {
    const hasActiveFilter =
      state.filters.status !== 'all' ||
      state.filters.audit !== 'all' ||
      state.filters.lessonId !== 'all' ||
      state.filters.scId !== 'all' ||
      state.filters.skillId !== 'all' ||
      state.filters.kind !== 'all' ||
      Boolean(state.filters.search);
    const activeSkillMeta =
      state.filters.skillId !== 'all'
        ? (state.bank?.microSkills || []).find((sk) => sk.skillId === state.filters.skillId)
        : null;

    return `
      <div class="qb-filter-bar">
        <div class="qb-filter-groups">
          <div class="qb-segmented" role="group" aria-label="Filter by publication status">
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

          <div class="qb-segmented" role="group" aria-label="Filter by teacher audit state">
            ${[
              ['all', 'All Audit'],
              ['unreviewed', `Unreviewed (${counts.unreviewed})`],
              ['needs_ai_revision', `AI Flagged (${counts.flagged})`],
              ['verified', `Verified (${counts.verified})`],
            ]
              .map(
                ([val, label]) =>
                  `<button type="button" class="qb-seg-btn ${state.filters.audit === val ? 'is-active' : ''}" data-qb-audit-filter="${val}">${label}</button>`
              )
              .join('')}
          </div>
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
          ${activeSkillMeta ? `<span class="qb-meta-line ft-tabular" data-qb-skill-filter-label>Sub-SC: ${escapeHtml(activeSkillMeta.label)}</span>` : ''}
          ${hasActiveFilter ? '<button type="button" class="pilot-btn pilot-btn-sm" id="qb-reset-filters-btn">Reset</button>' : ''}
        </div>
      </div>
    `;
  }

  function renderGroupedQueue(groups) {
    if (!groups.length) {
      return `
        <div class="qb-empty-box">
          <p class="pilot-muted">No questions match the current filters.</p>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-empty-reset-btn" style="margin-top: 8px;">Show all questions</button>
        </div>
      `;
    }

    return groups
      .map(
        (grp) => `
      <div class="qb-queue-group" data-qb-queue-group="${escapeHtml(grp.key)}">
        <div class="qb-queue-group-head">
          <div class="qb-queue-group-title ft-tabular">
            <strong>L${grp.lessonNumber} · ${escapeHtml(grp.scId.toUpperCase())}</strong>
            <span>${escapeHtml(grp.scLabel)}</span>
          </div>
          <span class="qb-queue-group-count ft-tabular">${grp.verifiedCount + grp.flaggedCount}/${grp.items.length}</span>
        </div>
        ${grp.items
          .map((it) => {
            const st = statusLabel(it);
            const au = auditLabel(it);
            const isActive = !state.isCreatingNew && it.itemId === state.selectedItemId;
            const previewTitle =
              it.prompt ||
              (it.templateKey ? `Parametric template: ${it.templateKey}` : it.itemId);
            const tagSummary =
              it.auditState === 'needs_ai_revision' && it.aiFeedbackTags?.length
                ? it.aiFeedbackTags.map((t) => TAG_LABEL_MAP.get(t) || t).join(' · ')
                : '';
            return `
              <button type="button" class="qb-queue-item ${isActive ? 'is-active' : ''} ${it.auditState === 'needs_ai_revision' ? 'is-flagged' : ''}" data-qb-select-item="${escapeHtml(it.itemId)}">
                <div class="qb-queue-meta ft-tabular">
                  <span class="qb-audit-inline qb-audit-${au.code}">${au.glyph} ${au.text}</span>
                  <span>·</span>
                  <span class="qb-state-${st.code}">${st.glyph} ${st.text}</span>
                  <span>· ${escapeHtml(KIND_LABELS[it.kind] || it.kind)}${it.stimulus ? ' · Visual' : ''}</span>
                </div>
                <div class="qb-queue-title">${escapeHtml(previewTitle)}</div>
                ${tagSummary ? `<div class="qb-queue-flag-line">${escapeHtml(tagSummary)}</div>` : ''}
              </button>
            `;
          })
          .join('')}
      </div>
    `
      )
      .join('');
  }

  function renderActiveDrawerOverlay({ activeItem, counts, groups, lessons }) {
    if (!state.activeDrawer) return '';

    const titles = {
      grounding: 'Slide Grounding & Curriculum Source',
      matrix: 'Success Criteria Coverage Matrix',
      queue: 'Question Review Queue (Lesson → SC)',
      brief: 'AI Feedback Queue & Brief Export',
    };
    const isWide = state.activeDrawer === 'matrix' || state.activeDrawer === 'brief';

    let drawerBodyHtml = '';
    if (state.activeDrawer === 'grounding') {
      drawerBodyHtml = activeItem
        ? renderSlideGroundingPane(activeItem)
        : '<div class="qb-empty-box"><p class="pilot-muted">Select a question to inspect its linked slides.</p></div>';
    } else if (state.activeDrawer === 'matrix') {
      drawerBodyHtml = renderCoverageMatrix();
    } else if (state.activeDrawer === 'queue') {
      drawerBodyHtml = `
        <div class="qb-drawer-queue-wrap">
          ${renderFilterBar(counts, lessons)}
          <div class="qb-queue-list qb-drawer-queue-list" aria-label="Question review queue grouped by Lesson and SC" data-qb-queue-list style="margin-top: 12px;">
            ${renderGroupedQueue(groups)}
          </div>
        </div>
      `;
    } else if (state.activeDrawer === 'brief') {
      drawerBodyHtml = renderBriefDrawerBody();
    }

    return `
      <div class="qb-drawer-overlay" data-qb-drawer-overlay="${escapeHtml(state.activeDrawer)}">
        <div class="qb-drawer-backdrop" data-qb-drawer-backdrop></div>
        <div class="qb-drawer-panel ${isWide ? 'is-wide' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(titles[state.activeDrawer] || 'Drawer')}">
          <div class="qb-drawer-topbar">
            <div>
              <span class="course-eyebrow">Reference Drawer</span>
              <h3 class="qb-drawer-title">${escapeHtml(titles[state.activeDrawer] || '')}</h3>
            </div>
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-close-drawer-btn" data-qb-close-drawer>Close (Esc)</button>
          </div>
          <div class="qb-drawer-body">
            ${drawerBodyHtml}
          </div>
        </div>
      </div>
    `;
  }

  function renderFocusWorkspace({ all, activeItem, orderedItems }) {
    const { total, verified, flagged, unreviewed, queueCount } = getAuditStats(all);
    const idx = activeItem ? orderedItems.findIndex((it) => it.itemId === activeItem.itemId) : -1;
    const lessonNum = activeItem?.groundingMeta?.lessonNumber || '—';
    const scLabel = activeItem?.scId ? activeItem.scId.toUpperCase() : '—';
    const slideCount = activeItem?.grounding?.sourceSlideIds?.length || 0;
    const hasUnrev = orderedItems.some((it) => !it.auditState || it.auditState === 'unreviewed');

    return `
      <section class="qb-focus-shell" data-qb-focus-shell aria-label="Zero-scroll Focus Audit Mode">
        <header class="qb-focus-topbar">
          <div class="qb-focus-left-bar">
            <button type="button" class="qb-focus-exit-btn" id="qb-exit-focus-btn">← Exit Focus</button>
            <div class="qb-focus-progress ft-tabular" data-qb-stepper>
              <strong>Item ${idx >= 0 ? idx + 1 : 0} / ${orderedItems.length}</strong>
              ${activeItem ? `<span aria-hidden="true">·</span><span>L${lessonNum} · ${escapeHtml(scLabel)}</span>` : ''}
              <span aria-hidden="true">·</span>
              <span data-qb-audit-summary>${verified} Verified · ${flagged} Flagged · ${total - verified - flagged} Left</span>
            </div>
          </div>
          <div class="qb-focus-actions">
            <button type="button" class="qb-focus-cmd-btn" id="qb-step-prev-btn" ${idx <= 0 ? 'disabled' : ''}>← Prev</button>
            <button type="button" class="qb-focus-cmd-btn" id="qb-step-next-btn" ${idx === -1 || idx >= orderedItems.length - 1 ? 'disabled' : ''}>Next →</button>
            <button type="button" class="qb-focus-cmd-btn" id="qb-step-next-unreviewed-btn" ${!hasUnrev ? 'disabled' : ''}>Next Unreviewed</button>
            <span class="qb-focus-divider" aria-hidden="true"></span>
            <button type="button" class="qb-focus-cmd-btn ${state.activeDrawer === 'queue' ? 'is-active' : ''}" data-qb-open-drawer="queue" title="Shortcut: Q">Queue</button>
            <button type="button" class="qb-focus-cmd-btn ${state.activeDrawer === 'grounding' ? 'is-active' : ''}" data-qb-open-drawer="grounding" ${!activeItem ? 'disabled' : ''} title="Shortcut: G">Slides (${slideCount})</button>
            <button type="button" class="qb-focus-cmd-btn ${state.activeDrawer === 'matrix' ? 'is-active' : ''}" id="qb-toggle-matrix-btn" data-qb-open-drawer="matrix" title="Shortcut: M">Matrix</button>
            <button type="button" class="qb-focus-cmd-btn is-accent ${state.activeDrawer === 'brief' ? 'is-active' : ''}" id="qb-open-brief-drawer-btn" data-qb-open-drawer="brief" data-qb-brief-toggle>AI Queue (${queueCount})</button>
          </div>
        </header>

        <div class="qb-focus-grid">
          <div class="qb-focus-left" data-qb-inspector="${activeItem ? escapeHtml(activeItem.itemId) : ''}">
            ${
              activeItem
                ? state.editingDraft
                  ? renderInspectorEditor(state.editingDraft)
                  : renderQuestionStageContent(activeItem, { compact: true })
                : '<div class="qb-empty-box"><p class="pilot-muted">No questions match the current filters.</p><button type="button" class="pilot-btn pilot-btn-sm" id="qb-empty-reset-btn" style="margin-top: 8px;">Show all questions</button></div>'
            }
          </div>
          <aside class="qb-focus-right" aria-label="Audit feedback and next controls">
            ${
              activeItem && !state.editingDraft
                ? renderFeedbackAndGatePanel(activeItem, { compact: true })
                : state.editingDraft
                  ? '<div class="qb-empty-box"><p class="pilot-muted">Save or cancel your question edit on the left to resume auditing.</p></div>'
                  : ''
            }
          </aside>
        </div>
      </section>
    `;
  }

  function renderStandardWorkspace({ all, counts, groups, orderedItems, activeItem, lessons }) {
    return `
      <section class="pilot-card qb-studio-card" data-qb-studio>
        <div class="pilot-header-row qb-studio-head">
          <div>
            <p class="course-eyebrow">Curriculum-Grounded Authoring &amp; Audit</p>
            <h2 id="qb-studio-heading">Question Bank &amp; Review Studio</h2>
            <p class="qb-meta-line ft-tabular" style="margin-top: 2px;">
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
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-new-item-btn">+ Add grounded question</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-refresh-btn">Refresh</button>
          </div>
        </div>

        ${
          state.statusMsg && (!activeItem || state.editingDraft)
            ? `<p class="pilot-status-msg" role="${state.statusTone === 'error' ? 'alert' : 'status'}" data-tone="${escapeHtml(state.statusTone)}" style="margin-top: 10px;">${escapeHtml(state.statusMsg)}</p>`
            : ''
        }

        ${renderAuditSummaryStrip(all, activeItem)}

        <div style="margin-top: 10px;">
          ${renderFilterBar(counts, lessons)}
        </div>

        <div class="qb-workspace-grid" style="margin-top: 12px;">
          <div class="qb-queue-list" aria-label="Question review queue grouped by Lesson and SC" data-qb-queue-list>
            ${renderGroupedQueue(groups)}
          </div>

          <div class="qb-detail-main">
            ${
              activeItem
                ? state.editingDraft
                  ? renderInspectorEditor(state.editingDraft)
                  : renderInspectorView(activeItem, orderedItems)
                : '<div class="qb-empty-box"><p class="pilot-muted">Select a question from the queue or click "+ Add grounded question".</p></div>'
            }
          </div>
        </div>
      </section>
    `;
  }

  function render() {
    if (!mountEl || !state.bank) return;
    ensureSelectionValid();
    syncBodyFocusClass();

    const all = state.bank.allBankItems || [];
    const counts = {
      all: all.length,
      draft: all.filter((x) => x.reviewStatus === 'draft').length,
      recheck: all.filter((x) => x.needsRecheck).length,
      approved: all.filter((x) => x.reviewStatus === 'approved' && !x.needsRecheck).length,
      archived: all.filter((x) => x.reviewStatus === 'archived').length,
      unreviewed: all.filter((x) => !x.auditState || x.auditState === 'unreviewed').length,
      flagged: all.filter((x) => x.auditState === 'needs_ai_revision').length,
      verified: all.filter((x) => x.auditState === 'verified').length,
    };

    const { groups, orderedItems } = groupedAndOrderedFiltered();
    const activeItem = state.editingDraft || getSelectedItem();
    const lessons = Object.values(state.bank.slideIndex || {})
      .filter((l) => l.status === 'published')
      .sort((a, b) => a.lessonNumber - b.lessonNumber);

    const mainHtml = state.focusMode
      ? renderFocusWorkspace({ all, counts, groups, orderedItems, activeItem, lessons })
      : renderStandardWorkspace({ all, counts, groups, orderedItems, activeItem, lessons });

    mountEl.innerHTML = `
      ${mainHtml}
      ${renderActiveDrawerOverlay({ activeItem, counts, groups, lessons })}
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
      const writtenTpl = form.writtenTemplateKey?.value || '';
      if (writtenTpl) {
        next.templateKey = writtenTpl;
        next.maxMarks = Math.max(1, Math.min(6, Number.parseInt(form.maxMarks?.value || '2', 10) || 2));
        next.parts = [];
        next.prompt = '';
        next.markingGuide = '';
        next.stimulus = null;
      } else {
        delete next.templateKey;
        next.prompt = form.prompt?.value.trim() || '';
        const partRows = form.querySelectorAll('[data-qb-written-part-idx]');
        const parts = [];
        partRows.forEach((row, pIdx) => {
          const pMarks = Number.parseInt(row.querySelector(`[name="written_part_marks_${pIdx}"]`)?.value || '1', 10) === 2 ? 2 : 1;
          const pPrompt = row.querySelector(`[name="written_part_prompt_${pIdx}"]`)?.value.trim() || '';
          const pGuide = row.querySelector(`[name="written_part_guide_${pIdx}"]`)?.value.trim() || '';
          parts.push({
            label: String.fromCharCode(97 + pIdx),
            prompt: pPrompt,
            maxMarks: pMarks,
            markingGuide: pGuide,
          });
        });
        next.parts = parts;
        if (parts.length > 0) {
          next.maxMarks = Math.max(1, Math.min(6, parts.reduce((sum, p) => sum + p.maxMarks, 0)));
          const explicitNote = form.markingGuide?.value.trim() || '';
          next.markingGuide =
            explicitNote ||
            parts.map((p) => `(${p.label}) [${p.maxMarks}m] ${p.markingGuide}`).join(' ');
        } else {
          next.maxMarks = Math.max(1, Math.min(6, Number.parseInt(form.maxMarks?.value || '2', 10) || 2));
          next.markingGuide = form.markingGuide?.value.trim() || '';
        }
      }
    }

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

    mountEl.querySelector('#qb-enter-focus-btn')?.addEventListener('click', () => {
      state.focusMode = true;
      state.activeDrawer = null;
      render();
      resetInnerStageScroll();
    });
    mountEl.querySelector('#qb-exit-focus-btn')?.addEventListener('click', () => {
      state.focusMode = false;
      state.activeDrawer = null;
      render();
    });

    mountEl.querySelectorAll('[data-qb-open-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggleDrawer(btn.dataset.qbOpenDrawer);
      });
    });
    mountEl.querySelector('[data-qb-drawer-backdrop]')?.addEventListener('click', () => {
      state.activeDrawer = null;
      state.confirmClearFlags = false;
      render();
    });
    mountEl.querySelector('[data-qb-close-drawer]')?.addEventListener('click', () => {
      state.activeDrawer = null;
      state.confirmClearFlags = false;
      render();
    });

    mountEl.querySelector('#qb-next-unreviewed-top-btn')?.addEventListener('click', () => {
      jumpToNextUnreviewed({ fromCurrent: true });
    });
    mountEl.querySelector('#qb-step-next-unreviewed-btn')?.addEventListener('click', () => {
      jumpToNextUnreviewed({ fromCurrent: true });
    });
    mountEl.querySelector('#qb-step-prev-btn')?.addEventListener('click', () => stepSelection(-1));
    mountEl.querySelector('#qb-step-next-btn')?.addEventListener('click', () => stepSelection(1));

    mountEl.querySelector('#qb-new-item-btn')?.addEventListener('click', () => {
      state.isCreatingNew = true;
      const defaultLesson = state.filters.lessonId !== 'all' ? state.filters.lessonId : 'lesson-1';
      const defaultSc = state.filters.scId !== 'all' ? state.filters.scId : null;
      state.editingDraft = makeBlankCustomItem(state.bank, defaultLesson, defaultSc);
      state.reviewNoteDraft = '';
      state.statusMsg = '';
      render();
    });

    mountEl.querySelectorAll('[data-qb-matrix-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.matrixTab = btn.dataset.qbMatrixTab === 'rubrics' ? 'rubrics' : 'coverage';
        render();
      });
    });

    mountEl.querySelectorAll('[data-qb-toggle-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.qbToggleSc;
        if (state.expandedScKeys.has(key)) state.expandedScKeys.delete(key);
        else state.expandedScKeys.add(key);
        render();
      });
    });

    mountEl.querySelector('#qb-copy-rubrics-btn')?.addEventListener('click', async () => {
      if (!state.bank) return;
      const lessons = Object.values(state.bank.slideIndex || {}).filter((l) => l.status === 'published');
      const md = renderRubricsMarkdown({ unitTitle: state.bank.unitTitle, lessons });
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(md);
        }
        state.statusMsg = 'Copied SC Rubrics Markdown to clipboard.';
        state.statusTone = 'ok';
      } catch {
        state.statusMsg = 'Could not copy automatically — clipboard permission denied.';
        state.statusTone = 'error';
      }
      render();
    });

    mountEl.querySelectorAll('[data-qb-filter-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lessonId, scId] = btn.dataset.qbFilterSc.split('::');
        if (
          state.filters.lessonId === lessonId &&
          state.filters.scId === scId &&
          state.filters.skillId === 'all'
        ) {
          state.filters.lessonId = 'all';
          state.filters.scId = 'all';
          state.filters.skillId = 'all';
        } else {
          state.filters.lessonId = lessonId;
          state.filters.scId = scId;
          state.filters.skillId = 'all';
        }
        state.editingDraft = null;
        state.isCreatingNew = false;
        state.activeDrawer = null;
        render();
      });
    });

    mountEl.querySelectorAll('[data-qb-filter-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lessonId, scId, skillId] = btn.dataset.qbFilterSub.split('::');
        state.filters.lessonId = lessonId;
        state.filters.scId = scId;
        state.filters.skillId = skillId;
        state.editingDraft = null;
        state.isCreatingNew = false;
        state.activeDrawer = null;
        render();
      });
    });

    // Gap request buttons
    mountEl.querySelectorAll('[data-qb-add-gap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lessonId, scId] = btn.dataset.qbAddGap.split('::');
        state.gapComposer = { lessonId, scId, noteText: '' };
        render();
        mountEl.querySelector('#qb-gap-note')?.focus();
      });
    });

    mountEl.querySelector('#qb-brief-add-gap-btn')?.addEventListener('click', () => {
      const lessons = Object.values(state.bank?.slideIndex || {})
        .filter((l) => l.status === 'published')
        .sort((a, b) => a.lessonNumber - b.lessonNumber);
      const firstLesson = lessons[0];
      state.gapComposer = {
        lessonId: state.filters.lessonId !== 'all' ? state.filters.lessonId : firstLesson?.lessonId || 'lesson-1',
        scId: state.filters.scId !== 'all' ? state.filters.scId : firstLesson?.successCriteria?.[0]?.id || 'sc-1',
        noteText: '',
      };
      render();
      mountEl.querySelector('#qb-gap-note')?.focus();
    });

    const gapForm = mountEl.querySelector('#qb-gap-form');
    if (gapForm && state.gapComposer) {
      gapForm.querySelector('#qb-cancel-gap-btn')?.addEventListener('click', () => {
        state.gapComposer = null;
        render();
      });
      gapForm.querySelector('#qb-gap-lesson')?.addEventListener('change', (e) => {
        const nextL = e.target.value;
        const lesson = state.bank.slideIndex?.[nextL];
        state.gapComposer = {
          lessonId: nextL,
          scId: lesson?.successCriteria?.[0]?.id || 'sc-1',
          noteText: gapForm.querySelector('#qb-gap-note')?.value || '',
        };
        render();
      });
      gapForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.saving) return;
        const lessonId = gapForm.lessonId.value;
        const scId = gapForm.scId.value;
        const noteText = gapForm.noteText.value.trim();
        if (!noteText) return;
        state.saving = true;
        render();
        try {
          await createUnitAuditNote({
            unitId: state.unitId,
            lessonId,
            scId,
            noteText,
            userUid: state.uid,
            userEmail: state.email,
          });
          state.auditNotes = await loadUnitAuditNotes(state.unitId);
          state.gapComposer = null;
          state.statusMsg = `Added missing-question request for ${scId.toUpperCase()}.`;
          state.statusTone = 'ok';
        } catch (err) {
          state.statusMsg = err?.message || 'Could not save gap request.';
          state.statusTone = 'error';
        } finally {
          state.saving = false;
          render();
        }
      });
    }

    mountEl.querySelectorAll('[data-qb-delete-gap]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (state.saving) return;
        const noteId = btn.dataset.qbDeleteGap;
        state.saving = true;
        render();
        try {
          await deleteUnitAuditNote({ unitId: state.unitId, noteId });
          state.auditNotes = await loadUnitAuditNotes(state.unitId);
          state.statusMsg = 'Removed SC gap request.';
          state.statusTone = 'ok';
        } catch (err) {
          state.statusMsg = err?.message || 'Could not delete gap request.';
          state.statusTone = 'error';
        } finally {
          state.saving = false;
          render();
        }
      });
    });

    // Brief drawer controls
    mountEl.querySelector('#qb-brief-global-note')?.addEventListener('input', (e) => {
      state.briefGlobalNote = e.target.value;
      const previewEl = mountEl.querySelector('#qb-brief-preview');
      if (previewEl && state.bank) {
        previewEl.value = buildAiRevisionBrief({
          unitId: state.bank.unitId,
          unitTitle: state.bank.unitTitle,
          unitDir: state.bank.unitDir,
          items: state.bank.allBankItems || [],
          auditNotes: state.auditNotes,
          slideIndex: state.bank.slideIndex || {},
          globalNote: state.briefGlobalNote,
        });
      }
    });

    mountEl.querySelector('#qb-copy-brief-btn')?.addEventListener('click', async () => {
      const previewEl = mountEl.querySelector('#qb-brief-preview');
      const text = previewEl?.value || '';
      if (!text) return;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          previewEl.select();
          document.execCommand('copy');
        }
        const flaggedCount = (state.bank?.allBankItems || []).filter((it) => it.auditState === 'needs_ai_revision').length;
        state.statusMsg = `Copied AI Revision Brief (${flaggedCount} question(s), ${state.auditNotes.length} SC gap note(s)) to clipboard.`;
        state.statusTone = 'ok';
        render();
      } catch {
        previewEl.select();
        state.statusMsg = 'Brief text selected — press Ctrl+C / Cmd+C to copy.';
        state.statusTone = 'neutral';
        render();
      }
    });

    mountEl.querySelector('#qb-download-brief-btn')?.addEventListener('click', () => {
      const text = mountEl.querySelector('#qb-brief-preview')?.value || '';
      if (!text) return;
      const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `question-audit-brief-${state.unitId}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      state.statusMsg = `Downloaded question-audit-brief-${state.unitId}.md.`;
      state.statusTone = 'ok';
      render();
    });

    mountEl.querySelectorAll('[data-qb-jump-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.qbJumpItem;
        state.filters = { status: 'all', audit: 'all', lessonId: 'all', scId: 'all', skillId: 'all', kind: 'all', search: '' };
        state.activeDrawer = null;
        selectItemById(targetId);
      });
    });

    mountEl.querySelectorAll('[data-qb-brief-clear-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = (state.bank?.allBankItems || []).find((x) => x.itemId === btn.dataset.qbBriefClearItem);
        if (!item) return;
        commitReviewAction({
          item,
          nextStatus: item.reviewStatus,
          auditState: 'unreviewed',
          aiFeedbackTags: [],
          aiFeedbackText: '',
          aiFeedbackTargetScId: '',
          advanceAfter: false,
          statusSummary: `Cleared AI feedback flag on "${item.itemId}".`,
        });
      });
    });

    mountEl.querySelector('#qb-clear-all-flags-btn')?.addEventListener('click', () => {
      state.confirmClearFlags = true;
      render();
    });
    mountEl.querySelector('#qb-cancel-clear-flags-btn')?.addEventListener('click', () => {
      state.confirmClearFlags = false;
      render();
    });
    mountEl.querySelector('#qb-confirm-clear-flags-btn')?.addEventListener('click', async () => {
      if (state.saving) return;
      const flagged = (state.bank?.allBankItems || []).filter((it) => it.auditState === 'needs_ai_revision');
      if (!flagged.length) return;
      state.saving = true;
      render();
      try {
        const hashesByItem = {};
        for (const it of flagged) hashesByItem[it.itemId] = currentSlideHashesFor(it);
        await clearFlaggedItemFeedbackBatch({
          unitId: state.unitId,
          items: flagged,
          reviewerUid: state.uid,
          reviewerEmail: state.email,
          slideHashesByItemId: hashesByItem,
        });
        state.reviews = await loadUnitQuestionReviews(state.unitId);
        rebuildBank();
        state.confirmClearFlags = false;
        syncDraftsFromSelectedItem();
        state.statusMsg = `Cleared AI flags on ${flagged.length} item(s).`;
        state.statusTone = 'ok';
      } catch (err) {
        state.statusMsg = err?.message || 'Could not clear AI flags.';
        state.statusTone = 'error';
      } finally {
        state.saving = false;
        render();
      }
    });

    // Filter controls
    mountEl.querySelectorAll('[data-qb-status-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.status = btn.dataset.qbStatusFilter;
        state.editingDraft = null;
        state.isCreatingNew = false;
        render();
      });
    });

    mountEl.querySelectorAll('[data-qb-audit-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.audit = btn.dataset.qbAuditFilter;
        state.editingDraft = null;
        state.isCreatingNew = false;
        render();
      });
    });

    mountEl.querySelector('#qb-lesson-filter')?.addEventListener('change', (e) => {
      state.filters.lessonId = e.target.value;
      state.filters.scId = 'all';
      state.filters.skillId = 'all';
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
      state.filters = { status: 'all', audit: 'all', lessonId: 'all', scId: 'all', skillId: 'all', kind: 'all', search: '' };
      state.editingDraft = null;
      state.isCreatingNew = false;
      render();
    };
    mountEl.querySelector('#qb-reset-filters-btn')?.addEventListener('click', resetFilters);
    mountEl.querySelector('#qb-empty-reset-btn')?.addEventListener('click', resetFilters);

    mountEl.querySelectorAll('[data-qb-select-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.statusMsg = '';
        if (state.activeDrawer === 'queue') {
          state.activeDrawer = null;
        }
        selectItemById(btn.dataset.qbSelectItem);
      });
    });

    mountEl.querySelectorAll('[data-qb-variant-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextIdx = Number.parseInt(btn.dataset.qbVariantTab, 10);
        if (Number.isInteger(nextIdx) && nextIdx >= 0 && nextIdx <= 2) {
          state.activeVariantIdx = nextIdx;
          render();
        }
      });
    });

    mountEl.querySelector('#qb-roll-variant-btn')?.addEventListener('click', () => {
      state.parametricRoll += 1;
      state.activeVariantIdx = 0;
      render();
    });

    // Audit feedback inputs & actions
    mountEl.querySelectorAll('[data-qb-feedback-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tagId = btn.dataset.qbFeedbackTag;
        const set = new Set(state.feedbackTagsDraft || []);
        if (set.has(tagId)) set.delete(tagId);
        else set.add(tagId);
        state.feedbackTagsDraft = [...set];
        render();
      });
    });

    mountEl.querySelector('#qb-feedback-target-sc')?.addEventListener('change', (e) => {
      state.feedbackTargetScDraft = e.target.value;
    });

    mountEl.querySelector('#qb-feedback-text')?.addEventListener('input', (e) => {
      state.feedbackTextDraft = e.target.value;
    });

    mountEl.querySelector('#qb-verify-next-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item) return;
      commitReviewAction({
        item,
        nextStatus: item.reviewStatus,
        auditState: 'verified',
        aiFeedbackTags: [],
        aiFeedbackText: '',
        aiFeedbackTargetScId: '',
        advanceAfter: true,
        statusSummary: `Verified "${item.itemId}" — next item.`,
      });
    });

    mountEl.querySelector('#qb-approve-verify-next-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item) return;
      commitReviewAction({
        item,
        nextStatus: 'approved',
        auditState: 'verified',
        aiFeedbackTags: [],
        aiFeedbackText: '',
        aiFeedbackTargetScId: '',
        advanceAfter: true,
        statusSummary: `Approved & verified "${item.itemId}" — next item.`,
      });
    });

    mountEl.querySelector('#qb-flag-ai-next-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item) return;
      const tags = state.feedbackTagsDraft || [];
      const text = String(state.feedbackTextDraft || '').trim();
      if (tags.length === 0 && !text) {
        state.statusMsg = 'Select at least one issue category or write instructions for the AI agent.';
        state.statusTone = 'error';
        render();
        return;
      }
      commitReviewAction({
        item,
        nextStatus: item.reviewStatus,
        auditState: 'needs_ai_revision',
        aiFeedbackTags: tags,
        aiFeedbackText: text,
        aiFeedbackTargetScId: state.feedbackTargetScDraft || '',
        advanceAfter: true,
        statusSummary: `Saved AI feedback for "${item.itemId}" — next item.`,
      });
    });

    mountEl.querySelector('#qb-clear-flag-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item) return;
      commitReviewAction({
        item,
        nextStatus: item.reviewStatus,
        auditState: 'unreviewed',
        aiFeedbackTags: [],
        aiFeedbackText: '',
        aiFeedbackTargetScId: '',
        advanceAfter: false,
        statusSummary: `Cleared AI revision flag on "${item.itemId}".`,
      });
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

    mountEl.querySelector('#qb-reset-override-btn')?.addEventListener('click', () => {
      const item = getSelectedItem();
      resetCanonicalOverrideAction(item);
    });

    const editForm = mountEl.querySelector('#qb-edit-form');
    if (editForm && state.editingDraft) {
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
        const nextKind = e.target.value;
        const draft = readDraftFromForm(editForm, state.editingDraft);
        if (nextKind === 'written_synthesis') {
          delete draft.templateKey;
        } else if (
          (nextKind === 'parametric_mcq' || nextKind === 'parametric_structured') &&
          getParametricTemplates().some((t) => t.key === draft.templateKey && t.writtenOnly)
        ) {
          draft.templateKey = getParametricTemplates().find((t) => !t.writtenOnly)?.key || '';
        }
        state.editingDraft = {
          ...draft,
          kind: nextKind,
        };
        render();
      });

      editForm.querySelector('#qb-ed-written-tpl')?.addEventListener('change', (e) => {
        const draft = readDraftFromForm(editForm, state.editingDraft);
        const tplKey = e.target.value || '';
        if (tplKey) draft.templateKey = tplKey;
        else delete draft.templateKey;
        state.editingDraft = draft;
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

      editForm.querySelector('#qb-add-written-part-btn')?.addEventListener('click', () => {
        const draft = readDraftFromForm(editForm, state.editingDraft);
        const cur = Array.isArray(draft.parts) ? [...draft.parts] : [];
        if (cur.length < 6) {
          cur.push({
            label: String.fromCharCode(97 + cur.length),
            prompt: '',
            maxMarks: 1,
            markingGuide: '',
          });
          draft.parts = cur;
          draft.maxMarks = Math.min(6, Math.max(1, cur.reduce((sum, p) => sum + (Number(p.maxMarks) === 2 ? 2 : 1), 0)));
        }
        state.editingDraft = draft;
        render();
      });

      editForm.querySelectorAll('[data-qb-remove-written-part]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pIdx = Number(btn.dataset.qbRemoveWrittenPart);
          const draft = readDraftFromForm(editForm, state.editingDraft);
          const cur = Array.isArray(draft.parts) ? [...draft.parts] : [];
          cur.splice(pIdx, 1);
          draft.parts = cur.map((p, idx) => ({ ...p, label: String.fromCharCode(97 + idx) }));
          if (draft.parts.length > 0) {
            draft.maxMarks = Math.min(6, Math.max(1, draft.parts.reduce((sum, p) => sum + (Number(p.maxMarks) === 2 ? 2 : 1), 0)));
          }
          state.editingDraft = draft;
          render();
        });
      });

      editForm.querySelectorAll('[name^="written_part_marks_"]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const draft = readDraftFromForm(editForm, state.editingDraft);
          state.editingDraft = draft;
          render();
        });
      });

      editForm.querySelector('#qb-ed-marks')?.addEventListener('input', (e) => {
        if (state.editingDraft?.kind === 'written_synthesis' && !state.editingDraft?.templateKey && !(state.editingDraft?.parts?.length > 0)) {
          const val = Number.parseInt(e.target.value || '2', 10) || 2;
          state.editingDraft.maxMarks = val;
          const warn = editForm.querySelector('#qb-written-parts-warn');
          if (warn) warn.hidden = val < 3;
        }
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
        if (nextItem.kind === 'written_synthesis' && !nextItem.templateKey) {
          const parts = Array.isArray(nextItem.parts) ? nextItem.parts : [];
          if (Number(nextItem.maxMarks || 0) >= 3 && parts.length < 2) {
            state.statusMsg = 'SAQs worth 3–6 marks must include at least 2 structured sub-parts (1–2 marks each).';
            state.statusTone = 'error';
            state.editingDraft = nextItem;
            render();
            return;
          }
          if (parts.length > 0) {
            const invalidPart = parts.find((p) => !p.prompt?.trim() || !p.markingGuide?.trim());
            if (invalidPart) {
              state.statusMsg = `Complete the prompt and marking guide for sub-part (${invalidPart.label}).`;
              state.statusTone = 'error';
              state.editingDraft = nextItem;
              render();
              return;
            }
            const sum = parts.reduce((acc, p) => acc + (Number(p.maxMarks) === 2 ? 2 : 1), 0);
            if (sum > 6) {
              state.statusMsg = 'Sub-part marks cannot sum to more than 6 marks total.';
              state.statusTone = 'error';
              state.editingDraft = nextItem;
              render();
              return;
            }
          }
        }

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
