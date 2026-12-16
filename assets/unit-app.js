import { resolveUnitForDocument } from './course.js';
import { getCriterionText } from './lesson-criteria.js';
import { startPresenter } from '../elements-and-compounds/assets/presenter.js';
import { openModal, closeModal, wireModalClose, escapeHtml, formatChemHtml } from '../elements-and-compounds/assets/modal.js';
import { initSimSlot } from '../elements-and-compounds/assets/sim-slot.js';

export function getActiveUnit() {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return resolveUnitForDocument(undefined, undefined);
  }
  return resolveUnitForDocument(document, window.location);
}

function getStorageKey(unit = getActiveUnit()) {
  return unit?.storageKey || `unit_${unit?.id || 'default'}_v1`;
}

function createEmptyState() {
  return { version: 1, lessons: {} };
}

export function loadProgress(unit = getActiveUnit()) {
  try {
    const raw = window.localStorage.getItem(getStorageKey(unit));
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.lessons) {
      return createEmptyState();
    }
    return parsed;
  } catch {
    return createEmptyState();
  }
}

export function saveProgress(state, unit = getActiveUnit()) {
  try {
    window.localStorage.setItem(getStorageKey(unit), JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-browsing errors cleanly
  }
}

export function getLessonState(lessonId, unit = getActiveUnit()) {
  const state = loadProgress(unit);
  if (!state.lessons[lessonId]) {
    state.lessons[lessonId] = { totalActivities: 0, activities: {} };
  }
  return state.lessons[lessonId];
}

export function registerLessonActivityCount(lessonId, count, unit = getActiveUnit()) {
  const state = loadProgress(unit);
  if (!state.lessons[lessonId]) {
    state.lessons[lessonId] = { totalActivities: count, activities: {} };
  } else {
    state.lessons[lessonId].totalActivities = count;
  }
  saveProgress(state, unit);
}

export function clearProgress(scopeLessonId = null, unit = getActiveUnit()) {
  if (!scopeLessonId) {
    saveProgress(createEmptyState(), unit);
  } else {
    const state = loadProgress(unit);
    delete state.lessons[scopeLessonId];
    saveProgress(state, unit);
  }
}

export function getCurrentLessonId() {
  return document.body?.dataset?.lessonId || null;
}

export function updateLessonProgressBar(lessonId = getCurrentLessonId(), unit = getActiveUnit()) {
  if (!lessonId) return;
  if (document.body?.dataset?.projectionDeck === 'true') {
    document.querySelectorAll('.slide-num-btn.is-activity-done').forEach((btn) => {
      btn.classList.remove('is-activity-done');
    });
    return;
  }
  const activityEls = document.querySelectorAll('[data-activity]');
  const total = activityEls.length;
  const lessonState = getLessonState(lessonId, unit);
  const completed = Array.from(activityEls).filter((el) => {
    const id = el.dataset.activityId;
    return id && lessonState.activities?.[id]?.completed;
  }).length;

  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

  document.querySelectorAll('[data-progress-fill]').forEach((bar) => {
    bar.style.width = `${pct}%`;
  });

  document.querySelectorAll('[data-progress-label]').forEach((label) => {
    label.textContent =
      total === 0 ? '0 / 0 activities' : `${completed} / ${total} completed`;
  });

  document.querySelectorAll('.slide-num-btn[data-slide-idx]').forEach((btn) => {
    const idx = Number.parseInt(btn.dataset.slideIdx || '-1', 10);
    const slide = document.querySelectorAll('.slide')[idx];
    const actId = slide?.dataset?.activityId || slide?.querySelector('[data-activity]')?.dataset?.activityId;
    if (actId) {
      btn.classList.toggle('is-activity-done', Boolean(lessonState.activities?.[actId]?.completed));
    }
  });
}

function getPublishedProgress(lesson, state, activityIdsByLesson) {
  const ids = activityIdsByLesson?.[lesson.id] || [];
  const saved = state.lessons?.[lesson.id]?.activities;
  const acts = ids.map((id) => saved?.[id]).filter(Boolean);
  return { acts, done: acts.filter((act) => act.completed).length, total: ids.length };
}

export function renderUnitHubCards(unit = getActiveUnit(), activityIdsByLesson = null) {
  const grid = document.getElementById('unit-lesson-grid');
  if (!grid) return;

  const lessons = unit?.lessons || [];
  const publishedLessons = lessons.filter((lesson) => lesson.status === 'published');
  const draftLessonsCount = lessons.length - publishedLessons.length;
  const hubUnitCountEl = document.getElementById('hub-unit-count');
  if (hubUnitCountEl) {
    const pubLabel = `${publishedLessons.length} Published`;
    hubUnitCountEl.textContent =
      draftLessonsCount > 0
        ? `${pubLabel} · ${draftLessonsCount} ${draftLessonsCount === 1 ? 'Draft' : 'Drafts'}`
        : `${publishedLessons.length} ${publishedLessons.length === 1 ? 'Lesson' : 'Lessons'}`;
  }
  const state = loadProgress(unit);
  let completedLessons = 0;
  let totalCompletedActivities = 0;
  let totalPublishedActivities = 0;

  grid.innerHTML = '';

  lessons.forEach((lesson) => {
    const isDraft = lesson.status !== 'published';
    const isProjection = Boolean(lesson.projectionDeck);
    const { total, done } = isProjection
      ? { total: 0, done: 0 }
      : getPublishedProgress(lesson, state, activityIdsByLesson);

    totalCompletedActivities += done;
    totalPublishedActivities += total;

    let statusClass = '';
    let statusText = '○ Not started';
    if (isDraft) {
      statusText = 'In preparation';
    } else if (total === 0) {
      statusText = 'Teacher projection';
    } else if (total > 0 && done === total) {
      statusClass = 'is-complete';
      statusText = '✓ Completed';
      completedLessons += 1;
    } else if (done > 0) {
      statusClass = 'is-progress';
      statusText = `◐ ${done} of ${total} done`;
    }

    const card = document.createElement('article');
    card.className = 'lesson-card';

    const criteriaItems = (lesson.successCriteria || [])
      .map(
        (criterion) =>
          `<li><span class="criteria-bullet" aria-hidden="true">${statusClass === 'is-complete' ? '✓' : '·'}</span><span>${formatChemHtml(getCriterionText(criterion))}</span></li>`
      )
      .join('');

    const progressMeta = isDraft
      ? 'Teacher preview'
      : total === 0
        ? 'Teacher-led deck'
        : `${done}/${total} activities`;

    card.innerHTML = `
      <div class="lesson-card-top">
        <span class="lesson-index">Lesson ${String(lesson.number).padStart(2, '0')}</span>
        <span class="status-indicator ${statusClass}">${statusText}</span>
      </div>
      <h3 class="lesson-card-title">${escapeHtml(lesson.title)}</h3>
      <p class="lesson-card-summary">${formatChemHtml(lesson.summary)}</p>
      <div class="criteria-block">
        <span class="criteria-heading">Success Criteria</span>
        <ul class="criteria-list">${criteriaItems}</ul>
      </div>
      <div class="lesson-card-footer">
        <span class="lesson-card-progress-text">${progressMeta}</span>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          ${!isDraft && lesson.planHref ? `<a class="btn btn-secondary btn-sm" href="${lesson.planHref}">Lesson Plan</a>` : ''}
          ${!isDraft && lesson.worksheetHref ? `<a class="btn btn-secondary btn-sm" href="${lesson.worksheetHref}">Worksheet</a>` : ''}
          ${isDraft ? '' : `<button type="button" class="btn btn-secondary btn-sm" data-compass-download="${lesson.id}" title="Download student-facing Compass HTML launcher">Compass HTML</button>`}
          ${
            lesson.href
              ? `<a class="btn btn-primary btn-sm" href="${lesson.href}">${isDraft ? 'Preview' : 'Open'} Lesson ${lesson.number}</a>`
              : '<span class="btn btn-secondary btn-sm is-disabled" aria-disabled="true">Slides in design</span>'
          }
        </div>
      </div>
    `;

    grid.appendChild(card);
  });

  grid.querySelectorAll('[data-compass-download]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetLesson = publishedLessons.find((l) => l.id === btn.dataset.compassDownload);
      if (!targetLesson) return;
      const { downloadLessonCompassHtml } = await import('../elements-and-compounds/assets/compass-export.js');
      downloadLessonCompassHtml(targetLesson, undefined, unit);
      const prevLabel = btn.textContent;
      btn.textContent = 'Downloaded';
      window.setTimeout(() => {
        btn.textContent = prevLabel;
      }, 1600);
    });
  });

  const panelEl = document.querySelector('.hub-progress-panel');
  const titleEl = panelEl?.querySelector('.hub-progress-title');
  const pctEl = document.getElementById('hub-progress-pct');
  const fillEl = document.getElementById('hub-progress-fill');
  const trackEl = fillEl?.closest('.progress-track');
  const lessonsCountEl = document.getElementById('hub-lessons-count');
  const actsCountEl = document.getElementById('hub-activities-count');

  if (totalPublishedActivities === 0) {
    if (titleEl) titleEl.textContent = 'Teacher-Led Unit';
    if (pctEl) {
      pctEl.hidden = true;
      pctEl.textContent = '';
    }
    if (trackEl) trackEl.hidden = true;
    if (lessonsCountEl) {
      lessonsCountEl.textContent = `${publishedLessons.length} published lesson${publishedLessons.length === 1 ? '' : 's'} ready for classroom projection`;
    }
    if (actsCountEl) {
      actsCountEl.textContent = 'Interactive projector decks · Printed worksheets & LEARN plans below';
    }
  } else {
    const unitPct = Math.round((100 * totalCompletedActivities) / totalPublishedActivities);
    if (titleEl) titleEl.textContent = 'Your Unit Progress (This Device)';
    if (pctEl) {
      pctEl.hidden = false;
      pctEl.textContent = `${unitPct}%`;
    }
    if (trackEl) trackEl.hidden = false;
    if (fillEl) fillEl.style.width = `${unitPct}%`;
    if (lessonsCountEl) {
      lessonsCountEl.textContent = `${completedLessons} of ${publishedLessons.length} published lessons complete`;
    }
    if (actsCountEl) {
      actsCountEl.textContent = `${totalCompletedActivities} / ${totalPublishedActivities} activities complete`;
    }
  }
}

export function setActivityResult(
  lessonId,
  activityId,
  payload,
  totalActivitiesOnPage,
  unit = getActiveUnit(),
  activityIdsByLesson = null
) {
  const state = loadProgress(unit);
  if (!state.lessons[lessonId]) {
    state.lessons[lessonId] = { totalActivities: totalActivitiesOnPage || 0, activities: {} };
  }
  if (typeof totalActivitiesOnPage === 'number') {
    state.lessons[lessonId].totalActivities = totalActivitiesOnPage;
  }
  state.lessons[lessonId].activities[activityId] = {
    ...payload,
    updatedAt: new Date().toISOString(),
  };
  saveProgress(state, unit);
  updateLessonProgressBar(lessonId, unit);
  renderUnitHubCards(unit, activityIdsByLesson);

  const isCompleted = Boolean(
    payload?.completed || payload?.passed || payload?.isCorrect || Number(payload?.score || 0) > 0
  );
  if (isCompleted && lessonId && activityId && typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent('soc:activity-completed', {
        detail: {
          lessonId,
          activityId,
          unitId: unit?.id || '',
        },
      })
    );
  }
}

export function initMCQ(container, lessonId, totalActivities, context) {
  const unit = context?.unit || getActiveUnit();
  const saveResult = context?.setActivityResult || setActivityResult;
  const getState = context?.getLessonState || getLessonState;
  const activityId = container.dataset.activityId;
  const correctOption = (container.dataset.answer || '').trim();
  const options = Array.from(container.querySelectorAll('[data-option]'));
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || activityId;

  function applySelection(selectedValue, saveToStore = true) {
    const isCorrect = selectedValue === correctOption;
    let chosenText = '';
    let explanation = '';

    options.forEach((optBtn) => {
      const val = (optBtn.dataset.option || '').trim();
      const active = val === selectedValue;
      optBtn.classList.toggle('is-selected', active);
      optBtn.classList.toggle('is-correct', active && isCorrect);
      optBtn.classList.toggle('is-incorrect', active && !isCorrect);
      optBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) {
        chosenText = optBtn.textContent.trim();
        explanation = optBtn.dataset.explanation || '';
      }
    });

    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', isCorrect);
      feedbackEl.classList.toggle('is-error', !isCorrect);
      const prefix = isCorrect ? '✓ Correct:' : '✕ Not quite:';
      const defaultMsg = isCorrect
        ? 'Well done—your answer has been saved.'
        : 'Review the concept above and try another option.';
      feedbackEl.textContent = `${prefix} ${explanation || defaultMsg}`;
    }

    if (saveToStore && lessonId && activityId) {
      saveResult(
        lessonId,
        activityId,
        {
          type: 'mcq',
          title: titleText,
          selected: selectedValue,
          answerSummary: chosenText,
          completed: isCorrect,
        },
        totalActivities,
        unit
      );
    }
  }

  options.forEach((optBtn) => {
    optBtn.addEventListener('click', () => {
      applySelection((optBtn.dataset.option || '').trim(), true);
    });
  });

  if (lessonId && activityId) {
    const saved = getState(lessonId, unit).activities?.[activityId];
    if (saved && saved.selected) {
      applySelection(saved.selected, false);
    }
  }
}

export function initReflection(container, lessonId, totalActivities, context) {
  const unit = context?.unit || getActiveUnit();
  const saveResult = context?.setActivityResult || setActivityResult;
  const getState = context?.getLessonState || getLessonState;
  const activityId = container.dataset.activityId;
  const textarea = container.querySelector('textarea');
  const statusEl = container.querySelector('[data-reflection-status]');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Starter Reflection';

  const saved = getState(lessonId, unit).activities?.[activityId];
  if (saved?.text && textarea) {
    textarea.value = saved.text;
    if (statusEl) statusEl.textContent = 'Saved to your notes';
  }

  let timer = null;
  textarea?.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const val = textarea.value.trim();
      const words = val ? val.split(/\s+/).length : 0;
      const completed = words >= 3;
      if (statusEl) {
        statusEl.textContent = completed
          ? 'Saved and complete'
          : val
            ? 'Saved (add at least 3 words)'
            : 'Type your response to auto-save';
      }
      saveResult(
        lessonId,
        activityId,
        {
          type: 'reflection',
          title: titleText,
          text: textarea.value,
          answerSummary: val || 'No response yet',
          completed,
        },
        totalActivities,
        unit
      );
    }, 180);
  });
}

function ensureSharedResetModal(unit = getActiveUnit()) {
  let modal = document.getElementById('reset-progress-modal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'reset-progress-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'reset-modal-title');

  const currentLesson = getCurrentLessonId();
  const currentLessonObj = (unit?.lessons || []).find((l) => l.id === currentLesson);

  modal.innerHTML = `
    <div class="modal-dialog">
      <div class="modal-header">
        <h2 id="reset-modal-title">Reset Saved Progress</h2>
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="reset-progress-modal">
          Cancel
        </button>
      </div>
      <div class="modal-body">
        <p id="reset-modal-desc">
          Clearing your saved progress removes your answers and completion badges from this browser.
          This cannot be undone.
        </p>
      </div>
      <div class="modal-footer">
        ${
          currentLessonObj
            ? `<button type="button" class="btn btn-secondary" id="confirm-reset-lesson">Reset Lesson ${currentLessonObj.number} Only</button>`
            : ''
        }
        <button type="button" class="btn btn-danger-outline" id="confirm-reset-all">Reset Entire Unit</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('#confirm-reset-lesson')?.addEventListener('click', () => {
    clearProgress(currentLesson, unit);
    closeModal(modal);
    window.location.reload();
  });

  modal.querySelector('#confirm-reset-all')?.addEventListener('click', () => {
    clearProgress(null, unit);
    closeModal(modal);
    window.location.reload();
  });

  wireModalClose(modal);
  return modal;
}

function buildSharedSummaryText(unit, activityIdsByLesson) {
  const state = loadProgress(unit);
  const publishedLessons = (unit?.lessons || []).filter((lesson) => lesson.status === 'published');
  const lines = [
    `${String(unit?.title || 'Science Unit').toUpperCase()} — STUDENT SUMMARY NOTES`,
    `Exported: ${new Date().toLocaleString()}`,
    '====================================================',
    '',
  ];

  publishedLessons.forEach((lesson) => {
    const { acts, done, total } = getPublishedProgress(lesson, state, activityIdsByLesson);
    lines.push(`Lesson ${lesson.number}: ${lesson.title}`);
    lines.push(`Progress: ${done}/${total} activities completed`);
    if (acts.length === 0) {
      lines.push('  No saved responses yet.');
    } else {
      acts.forEach((act) => {
        const mark = act.completed ? '[Done]' : '[In Progress]';
        lines.push(`  ${mark} ${act.title || 'Activity'}: ${act.answerSummary || ''}`);
      });
    }
    lines.push('');
  });

  return lines.join('\n');
}

function ensureSharedExportModal(unit, activityIdsByLesson) {
  let modal = document.getElementById('export-summary-modal');
  if (modal) return modal;

  const publishedCount = (unit?.lessons || []).filter((l) => l.status === 'published').length;
  modal = document.createElement('div');
  modal.id = 'export-summary-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'export-modal-title');

  modal.innerHTML = `
    <div class="modal-dialog modal-dialog-wide">
      <div class="modal-header">
        <div>
          <h2 id="export-modal-title">Print & Export Summary</h2>
          <p class="meta-line">Review your saved answers across ${publishedCount} published lessons</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="export-summary-modal">
          Close
        </button>
      </div>
      <div class="modal-body">
        <div class="summary-list" id="export-summary-list"></div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" id="download-summary-txt">Download Notes (.txt)</button>
        <button type="button" class="btn btn-primary" id="print-summary-btn">Print / Save as PDF</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('#print-summary-btn')?.addEventListener('click', () => {
    closeModal(modal);
    window.print();
  });

  modal.querySelector('#download-summary-txt')?.addEventListener('click', () => {
    const content = buildSharedSummaryText(unit, activityIdsByLesson);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${unit?.id || 'unit'}-summary.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  });

  wireModalClose(modal);
  return modal;
}

function populateSharedExportModal(modal, unit, activityIdsByLesson) {
  const listEl = modal.querySelector('#export-summary-list');
  if (!listEl) return;
  const state = loadProgress(unit);
  const publishedLessons = (unit?.lessons || []).filter((lesson) => lesson.status === 'published');
  listEl.innerHTML = '';

  publishedLessons.forEach((lesson) => {
    const { acts, done, total } = getPublishedProgress(lesson, state, activityIdsByLesson);
    const block = document.createElement('div');
    block.className = 'summary-lesson-block';

    const entriesHtml =
      acts.length === 0
        ? '<p class="summary-entry" style="color: var(--text-muted);">No saved answers yet.</p>'
        : acts
            .map(
              (act) =>
                `<p class="summary-entry"><strong>${escapeHtml(act.title || 'Activity')}:</strong> ${escapeHtml(act.answerSummary || 'Saved')} (${act.completed ? 'Completed' : 'In progress'})</p>`
            )
            .join('');

    block.innerHTML = `
      <div class="summary-lesson-head">
        <span>Lesson ${lesson.number}: ${escapeHtml(lesson.title)}</span>
        <span class="tabular-nums" style="font-size: 0.8125rem; color: var(--text-muted);">${done}/${total} complete</span>
      </div>
      ${entriesHtml}
    `;
    listEl.appendChild(block);
  });
}

function wireWorksheetModeToggle() {
  const modeButtons = Array.from(document.querySelectorAll('[data-ws-mode]'));
  const banner = document.getElementById('ws-mode-banner');
  if (modeButtons.length === 0 || document.body.dataset.wsModeWired === 'true') return;
  document.body.dataset.wsModeWired = 'true';

  function setMode(mode) {
    const next = mode === 'key' ? 'key' : 'student';
    document.body.dataset.worksheetMode = next;
    modeButtons.forEach((btn) => {
      const active = btn.dataset.wsMode === next;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (banner) {
      banner.textContent =
        next === 'key'
          ? 'Teacher Answer Key visible · Red ink shows worked responses'
          : 'Student worksheet · Print double-sided on A4';
    }
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.wsMode || 'student'));
  });
}

export async function bootstrapUnitApp(extensions = {}) {
  const unit = extensions.unit || getActiveUnit();
  const lessonId = getCurrentLessonId();
  const activityIdsByLesson = extensions.activityIdsByLesson || null;
  const activityEls = Array.from(document.querySelectorAll('[data-activity]'));
  const totalActivities = activityEls.length;
  const slideAdvanceHandlers = extensions.slideAdvanceHandlers || new WeakMap();
  const slideRetreatHandlers = extensions.slideRetreatHandlers || new WeakMap();

  if (lessonId) {
    registerLessonActivityCount(lessonId, totalActivities, unit);
  }

  const scopedSetActivityResult = (lId, actId, payload, totalOnPage) =>
    setActivityResult(lId, actId, payload, totalOnPage, unit, activityIdsByLesson);
  const scopedGetLessonState = (lId) => getLessonState(lId, unit);

  const context = {
    unit,
    getLessonState: scopedGetLessonState,
    setActivityResult: scopedSetActivityResult,
    escapeHtml,
    slideAdvanceHandlers,
    slideRetreatHandlers,
    ...(extensions.contextExtras || {}),
  };

  const handlers = new Map(Object.entries({
    mcq: initMCQ,
    reflection: initReflection,
    'sim-slot': initSimSlot,
  }));

  if (extensions.extraActivityHandlers) {
    for (const [key, fn] of extensions.extraActivityHandlers.entries()) {
      handlers.set(key, fn);
    }
  }

  if (typeof extensions.prepareDynamicHandlers === 'function') {
    await extensions.prepareDynamicHandlers({ activityEls, handlers, context });
  }

  activityEls.forEach((el) => {
    handlers.get(el.dataset.activity)?.(el, lessonId, totalActivities, context);
  });

  if (typeof extensions.afterActivitiesInit === 'function') {
    await extensions.afterActivitiesInit({ activityEls, handlers, context, lessonId });
  }

  const publishedLessons = (unit?.lessons || []).filter((l) => l.status === 'published');
  document.querySelectorAll('[data-published-lesson-link]').forEach((link) => {
    link.hidden = !publishedLessons.some((lesson) => lesson.id === link.dataset.publishedLessonLink);
  });

  const canShowPeriodicTable = Boolean(unit?.tools?.periodicTable && typeof extensions.ensurePeriodicTableModal === 'function');

  startPresenter(lessonId, {
    unitMeta: unit,
    loadProgress: () => loadProgress(unit),
    saveProgress: (state) => saveProgress(state, unit),
    getLessonState: scopedGetLessonState,
    ensurePeriodicTableModal: canShowPeriodicTable ? extensions.ensurePeriodicTableModal : undefined,
    slideAdvanceHandlers,
    slideRetreatHandlers,
  });

  if (typeof extensions.loadOptionalActivities === 'function') {
    extensions.loadOptionalActivities({ activityEls, context, lessonId, totalActivities });
  }

  updateLessonProgressBar(lessonId, unit);
  renderUnitHubCards(unit, activityIdsByLesson);
  wireWorksheetModeToggle();

  if (canShowPeriodicTable) {
    document.querySelectorAll('[data-open-periodic-table]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modal = extensions.ensurePeriodicTableModal();
        openModal(modal);
      });
    });
  }

  document.querySelectorAll('[data-reset-progress]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = ensureSharedResetModal(unit);
      openModal(modal);
    });
  });

  document.querySelectorAll('[data-export-summary]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = ensureSharedExportModal(unit, activityIdsByLesson);
      populateSharedExportModal(modal, unit, activityIdsByLesson);
      openModal(modal);
    });
  });

  if (typeof extensions.ensureAiGuideModal === 'function') {
    document.querySelectorAll('[data-open-ai-guide]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const modal = await extensions.ensureAiGuideModal();
        openModal(modal);
      });
    });
  }

  document.querySelectorAll('[data-open-compass-export]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const { ensureCompassExportModal } = await import('../elements-and-compounds/assets/compass-export.js');
      const modal = ensureCompassExportModal(unit);
      openModal(modal);
    });
  });

  document.querySelectorAll('[data-print-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.print();
    });
  });

  const hasPortalSidebar = Boolean(document.querySelector('[data-portal-sidebar]'));
  const needsHubShell = Boolean(document.body?.classList.contains('unit-hub-page') && unit?.status === 'live');
  if (hasPortalSidebar || needsHubShell) {
    void import('./portal-shell.js')
      .then(({ wirePortalSidebarDrawer, hydrateSignedInTopBar }) => {
        if (hasPortalSidebar) {
          wirePortalSidebarDrawer(document);
        }
        if (needsHubShell) {
          const manageBtn = document.querySelector('[data-manage-class-lessons]');
          void hydrateSignedInTopBar({
            courseRoot: document.documentElement.dataset.courseRoot || '../',
            pageType: 'unit',
            showPeriodicTable: canShowPeriodicTable,
            onOpenPeriodicTable: canShowPeriodicTable
              ? () => openModal(extensions.ensurePeriodicTableModal())
              : null,
            onExportSummary: () => {
              const modal = ensureSharedExportModal(unit, activityIdsByLesson);
              populateSharedExportModal(modal, unit, activityIdsByLesson);
              openModal(modal);
            },
            onOpenAiGuide:
              typeof extensions.ensureAiGuideModal === 'function'
                ? async () => openModal(await extensions.ensureAiGuideModal())
                : null,
            onSignedOut: () => {
              if (manageBtn) manageBtn.hidden = true;
            },
          }).then((res) => {
            if (manageBtn) {
              manageBtn.hidden = !Boolean(res?.isTeacher);
            }
            const isVerifiedStudent = Boolean(res?.user && !res?.isTeacher);
            document
              .querySelectorAll('[data-open-compass-export], [data-compass-download], [data-open-ai-guide]')
              .forEach((el) => {
                el.hidden = isVerifiedStudent;
              });
          });
        }
      })
      .catch((error) => {
        console.error('Could not load portal shell', error);
      });
  }
}

// Auto-boot cleanly when a non-chemistry unit directly loads assets/unit-app.js.
if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  const autoUnit = getActiveUnit();
  if (autoUnit?.id !== 'elements-and-compounds' && document.body?.dataset?.unitAppManual !== 'true') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        bootstrapUnitApp({ unit: autoUnit });
      });
    } else {
      bootstrapUnitApp({ unit: autoUnit });
    }
  }
}
