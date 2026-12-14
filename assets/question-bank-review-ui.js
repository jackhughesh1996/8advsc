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

import {
  listRegisteredQuestionBankUnits,
  resolveUnifiedQuestionBank,
  getUnitBlueprint,
  groupItemsByLessonAndSc,
  materializeUnifiedItemTurn,
  getParametricTemplates,
} from './question-bank-engine.js';
import {
  loadUnitQuestionReviews,
  saveQuestionBankReview,
  resetQuestionBankOverrides,
  clearFlaggedItemFeedbackBatch,
  loadUnitAuditNotes,
  createUnitAuditNote,
  deleteUnitAuditNote,
} from './question-bank-service.js';
import {
  validateStimulus,
  wireStimulusFallbacks,
} from './question-stimulus-renderer.js';
import { lintQuestionItem } from './question-quality-linter.js';
import { buildAiRevisionBrief, buildAiSlideBrief } from './question-audit-brief.js';
import { renderRubricsMarkdown } from './lesson-criteria.js';
import {
  STIMULUS_PRESETS,
  makeBlankCustomItem,
  makeCustomItemFromBlueprintTarget,
} from './question-bank-review-coverage-views.js';
import {
  renderActiveDrawerOverlay,
  renderFocusWorkspace,
  renderStandardWorkspace,
} from './question-bank-review-editor-views.js';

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
    unitBlueprint: null,
    focusMode: false,
    activeDrawer: null, // null | 'grounding' | 'matrix' | 'queue' | 'brief'
    matrixTab: 'coverage', // 'coverage' | 'rubrics' | 'blueprint'
    includeDraftLessons: false,
    includeDraftInitialized: false,
    blueprintFilter: 'all',
    briefMode: 'revision', // 'revision' | 'slide'
    briefSlideLessonId: '',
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
    state.unitBlueprint = getUnitBlueprint(state.unitId);
    const slideIndex = state.bank?.slideIndex || {};
    if (!state.includeDraftInitialized) {
      const hasDraftContent =
        (state.bank?.allBankItems || []).some(
          (it) => slideIndex[it.lessonId] && slideIndex[it.lessonId].status !== 'published'
        ) ||
        (state.unitBlueprint?.targetQuestions || []).some(
          (t) => t.mapping?.lessonId && slideIndex[t.mapping.lessonId]?.status !== 'published'
        );
      state.includeDraftLessons = hasDraftContent;
      state.includeDraftInitialized = true;
    }
    const allLessons = Object.values(slideIndex).sort((a, b) => a.lessonNumber - b.lessonNumber);
    if (!state.briefSlideLessonId || !slideIndex[state.briefSlideLessonId]) {
      const preferred = allLessons.find((l) => l.status !== 'published') || allLessons[0];
      state.briefSlideLessonId = preferred?.lessonId || '';
    }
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
      includeDrafts: state.includeDraftLessons,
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
      includeDrafts: state.includeDraftLessons,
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
      if (state.bank?.slideIndex?.[item.lessonId]?.status !== 'published') {
        state.includeDraftLessons = true;
      }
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
    const activeLint = activeItem && !state.editingDraft ? lintItemForStudio(activeItem) : { errors: [], warnings: [] };
    const lessons = Object.values(state.bank.slideIndex || {})
      .filter((l) => (state.includeDraftLessons ? true : l.status === 'published'))
      .sort((a, b) => a.lessonNumber - b.lessonNumber);

    const mainHtml = state.focusMode
      ? renderFocusWorkspace({ state, all, activeItem, orderedItems, lint: activeLint })
      : renderStandardWorkspace({ state, all, counts, groups, orderedItems, activeItem, lessons, lint: activeLint });

    mountEl.innerHTML = `
      ${mainHtml}
      ${renderActiveDrawerOverlay({ state, activeItem, counts, groups, lessons })}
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

    const blueprintTargetId = form.blueprintTargetId ? form.blueprintTargetId.value : baseDraft.blueprintTargetId || '';
    const isAnchor = Boolean(form.querySelector('input[name="isAnchor"]')?.checked);

    const next = {
      ...baseDraft,
      lessonId,
      scId,
      kind,
      skillId,
      tier,
      blueprintTargetId,
      isAnchor,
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

    mountEl.querySelector('#qb-unit-select')?.addEventListener('change', (e) => {
      const nextUnit = e.target.value;
      if (!nextUnit || nextUnit === state.unitId) return;
      state.unitId = nextUnit;
      state.selectedItemId = null;
      state.editingDraft = null;
      state.isCreatingNew = false;
      state.includeDraftInitialized = false;
      state.briefSlideLessonId = '';
      state.activeDrawer = null;
      state.filters = { status: 'all', audit: 'all', lessonId: 'all', scId: 'all', skillId: 'all', kind: 'all', search: '' };
      refresh();
    });

    mountEl.querySelectorAll('[data-qb-toggle-draft-lessons]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.includeDraftLessons = !state.includeDraftLessons;
        if (!state.includeDraftLessons && state.filters.lessonId !== 'all') {
          const l = state.bank?.slideIndex?.[state.filters.lessonId];
          if (l && l.status !== 'published') state.filters.lessonId = 'all';
        }
        render();
      });
    });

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
        const nextTab = btn.dataset.qbMatrixTab;
        state.matrixTab = nextTab === 'rubrics' || nextTab === 'blueprint' ? nextTab : 'coverage';
        render();
      });
    });

    mountEl.querySelectorAll('[data-qb-blueprint-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.blueprintFilter = btn.dataset.qbBlueprintFilter || 'all';
        render();
      });
    });

    mountEl.querySelectorAll('[data-qb-draft-from-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.qbDraftFromTarget;
        const target = (state.unitBlueprint?.targetQuestions || []).find((t) => t.targetId === targetId);
        if (!target || !state.bank) return;
        if (target.mapping?.lessonId && state.bank.slideIndex?.[target.mapping.lessonId]?.status !== 'published') {
          state.includeDraftLessons = true;
        }
        state.isCreatingNew = true;
        state.activeDrawer = null;
        state.editingDraft = makeCustomItemFromBlueprintTarget(state.bank, target);
        state.reviewNoteDraft = '';
        state.statusMsg = '';
        render();
      });
    });

    mountEl.querySelectorAll('[data-qb-open-slide-brief]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.briefMode = 'slide';
        state.briefSlideLessonId = btn.dataset.qbOpenSlideBrief || '';
        state.activeDrawer = 'brief';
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
      const lessons = Object.values(state.bank.slideIndex || {}).filter((l) =>
        state.includeDraftLessons ? true : l.status === 'published'
      );
      const md = renderRubricsMarkdown({
        unitTitle: state.bank.unitTitle,
        lessons,
        items: state.bank.allBankItems || [],
        blueprintTargets: state.unitBlueprint?.targetQuestions || [],
      });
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
        .filter((l) => (state.includeDraftLessons ? true : l.status === 'published'))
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
    mountEl.querySelectorAll('[data-qb-brief-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.briefMode = btn.dataset.qbBriefMode === 'slide' ? 'slide' : 'revision';
        render();
      });
    });

    mountEl.querySelector('#qb-brief-slide-lesson')?.addEventListener('change', (e) => {
      state.briefSlideLessonId = e.target.value;
      render();
    });

    mountEl.querySelector('#qb-brief-global-note')?.addEventListener('input', (e) => {
      state.briefGlobalNote = e.target.value;
      const previewEl = mountEl.querySelector('#qb-brief-preview');
      if (previewEl && state.bank) {
        if (state.briefMode === 'slide') {
          const allLessons = Object.values(state.bank.slideIndex || {}).sort((a, b) => a.lessonNumber - b.lessonNumber);
          const selectedLesson =
            state.bank.slideIndex?.[state.briefSlideLessonId] ||
            allLessons.find((l) => l.status !== 'published') ||
            allLessons[0] ||
            null;
          previewEl.value = buildAiSlideBrief({
            unitId: state.bank.unitId,
            unitTitle: state.bank.unitTitle,
            unitDir: state.bank.unitDir,
            lesson: selectedLesson,
            items: state.bank.allBankItems || [],
            unitBlueprint: state.unitBlueprint,
            globalNote: state.briefGlobalNote,
          });
        } else {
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
        if (state.briefMode === 'slide') {
          state.statusMsg = `Copied Stage 3 Slide Authoring Brief (${state.briefSlideLessonId || state.unitId}) to clipboard.`;
        } else {
          const flaggedCount = (state.bank?.allBankItems || []).filter((it) => it.auditState === 'needs_ai_revision').length;
          state.statusMsg = `Copied AI Revision Brief (${flaggedCount} question(s), ${state.auditNotes.length} SC gap note(s)) to clipboard.`;
        }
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
      const filename =
        state.briefMode === 'slide'
          ? `slide-authoring-brief-${state.briefSlideLessonId || state.unitId}.md`
          : `question-audit-brief-${state.unitId}.md`;
      const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      state.statusMsg = `Downloaded ${filename}.`;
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
            sourceSlideIds:
              lesson?.status === 'published' && lesson?.slides?.[2] ? [lesson.slides[2].slideId] : [],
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
        if (saveMode === 'approved') {
          if (!nextItem.grounding?.sourceSlideIds?.length) {
            state.statusMsg = 'Select at least one source slide in this lesson before approving.';
            state.statusTone = 'error';
            state.editingDraft = nextItem;
            render();
            return;
          }
          if ((nextItem.grounding?.groundingNote || '').trim().length < 10) {
            state.statusMsg = 'Add a short slide grounding note (at least 10 characters) before approving.';
            state.statusTone = 'error';
            state.editingDraft = nextItem;
            render();
            return;
          }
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
