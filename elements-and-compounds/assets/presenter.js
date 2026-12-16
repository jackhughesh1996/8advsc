import { initMedia } from '../../assets/slide-media.js';
import { openModal, closeModal, wireModalClose, escapeHtml, formatChemHtml } from './modal.js';
import { resolveUnitForDocument, getLessonCriteria, resolveSlideSection } from '../../assets/course.js';

export function startPresenter(lessonId, { unitMeta: explicitUnit, lessonMeta: explicitLesson, courseHref: explicitCourseHref, hubHref: explicitHubHref, hubLabel: explicitHubLabel, disableEditor = false, loadProgress, saveProgress, getLessonState, ensurePeriodicTableModal, slideAdvanceHandlers, slideRetreatHandlers }) {
  const workspace = document.querySelector('.slideshow-workspace');
  const stage = workspace?.querySelector('.slideshow-stage');
  const slides = Array.from(document.querySelectorAll('.slide'));
  if (!workspace || !stage || slides.length === 0) return;

  const state = loadProgress();
  let viewMode = state.viewMode === 'scroll' ? 'scroll' : 'slideshow';
  let currentIndex = 0;
  let revealEditOverride = false;
  let slideEditorController = null;

  // Restore from URL slideId (#slide=<slideId> or ?slide=<slideId>), #slide-N, else localStorage
  const querySlideId = new URLSearchParams(window.location.search).get('slide');
  const hashSlideIdMatch = window.location.hash.match(/^#slide=([a-zA-Z0-9_-]+)$/);
  const targetSlideId = hashSlideIdMatch?.[1] || querySlideId;
  const hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
  if (targetSlideId) {
    const matchedIdx = slides.findIndex((s) => s.dataset.slideId === targetSlideId);
    if (matchedIdx >= 0) currentIndex = matchedIdx;
  } else if (hashMatch) {
    const parsed = Number.parseInt(hashMatch[1], 10) - 1;
    if (parsed >= 0 && parsed < slides.length) currentIndex = parsed;
  } else if (lessonId && typeof state.lessons?.[lessonId]?.activeSlideIndex === 'number') {
    const savedIdx = state.lessons[lessonId].activeSlideIndex;
    if (savedIdx >= 0 && savedIdx < slides.length) currentIndex = savedIdx;
  }

  // Track revealed step indices per slide (supports out-of-order ghost clicks + sequential Space/Next Step)
  const savedRevealed = (lessonId && state.lessons?.[lessonId]?.revealedSteps) || {};
  const revealedSets = slides.map((slide, idx) => {
    const totalSteps = slide.querySelectorAll('[data-reveal-step]').length;
    const stored = savedRevealed[idx];
    const set = new Set();
    if (Array.isArray(stored)) {
      stored.forEach((n) => {
        if (typeof n === 'number' && n >= 0 && n < totalSteps) set.add(n);
      });
    } else if (typeof stored === 'number' && stored > 0) {
      const cap = Math.min(stored, totalSteps);
      for (let i = 0; i < cap; i += 1) set.add(i);
    }
    return set;
  });

  // Resolve unit and lesson metadata for SC sections and slim top presenter bar
  const unitMeta = explicitUnit || resolveUnitForDocument(document, window.location);
  const lessonMeta = explicitLesson || (unitMeta?.lessons || []).find((l) => l.id === lessonId);
  const slideSections = slides.map((slide) =>
    resolveSlideSection(lessonMeta, slide.dataset.scIds, slide.dataset.scMode)
  );

  // Add top-right SC section badge (when mapped) and "X / N" counter inside each slide's header metadata
  slides.forEach((slide, idx) => {
    const meta = slide.querySelector('.slide-header-meta');
    if (!meta) return;
    let rightWrap = meta.querySelector('.slide-header-right');
    if (!rightWrap) {
      rightWrap = document.createElement('div');
      rightWrap.className = 'slide-header-right';
      const existingCounter = meta.querySelector('.slide-counter-top');
      if (existingCounter) {
        rightWrap.appendChild(existingCounter);
      }
      meta.appendChild(rightWrap);
    }

    const sectionInfo = slideSections[idx];
    if (sectionInfo && !rightWrap.querySelector('.slide-section-badge')) {
      const badge = document.createElement('span');
      badge.className = 'slide-section-badge';
      badge.dataset.scTone = sectionInfo.tone;
      badge.title = sectionInfo.fullText;
      badge.innerHTML = formatChemHtml(sectionInfo.shortLabel);
      const counterEl = rightWrap.querySelector('.slide-counter-top');
      if (counterEl) {
        rightWrap.insertBefore(badge, counterEl);
      } else {
        rightWrap.appendChild(badge);
      }
    }

    if (!rightWrap.querySelector('.slide-counter-top')) {
      const counter = document.createElement('span');
      counter.className = 'slide-counter-top';
      counter.textContent = `${idx + 1} / ${slides.length}`;
      rightWrap.appendChild(counter);
    }
  });

  const lessonTitleText = lessonMeta
    ? `Lesson ${lessonMeta.number}: ${lessonMeta.title}`
    : document.querySelector('.topbar-lesson-title')?.textContent?.trim() || 'Interactive Lesson';

  const isProjectionDeck = document.body?.dataset?.projectionDeck === 'true';

  const unitDepth = (unitMeta?.dir || 'elements-and-compounds').split('/').filter(Boolean).length;
  const courseHref = explicitCourseHref || `${'../'.repeat(unitDepth)}course.html`;
  const classesHref = `${'../'.repeat(unitDepth)}my-classes.html`;
  const hubHref = explicitHubHref || './index.html';
  const hubLabel = explicitHubLabel || 'Unit Hub';
  const urlParams = new URLSearchParams(window.location.search);
  const openedFromClass = Boolean(
    urlParams.get('classId') ||
      urlParams.get('assignmentId') ||
      document.documentElement.classList.contains('student-resource')
  );
  const showPeriodicTableBtn = Boolean(unitMeta?.tools?.periodicTable && typeof ensurePeriodicTableModal === 'function');

  // Build Slim Dark Projector Top Bar (inside .slideshow-workspace so it persists in Fullscreen)
  const topBar = document.createElement('div');
  topBar.className = 'projector-topbar';
  topBar.setAttribute('role', 'region');
  topBar.setAttribute('aria-label', 'Projector presenter toolbar');
  topBar.innerHTML = `
    <div class="projector-topbar-left">
      ${
        openedFromClass
          ? `<a class="proj-hub-link proj-classes-link" href="${escapeHtml(classesHref)}" title="Back to My Classes">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span>My Classes</span>
      </a>`
          : `<a class="proj-hub-link proj-course-link" href="${escapeHtml(courseHref)}" title="Back to Year 8 Advanced Science">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span>Year 8 Science</span>
      </a>
      <span class="proj-slash" aria-hidden="true">/</span>
      <a class="proj-hub-link" href="${escapeHtml(hubHref)}" title="Back to ${escapeHtml(hubLabel === 'Unit Hub' ? (unitMeta?.title || 'Unit Hub') : hubLabel)}">
        <span>${escapeHtml(hubLabel)}</span>
      </a>`
      }
      <span class="proj-slash" aria-hidden="true">/</span>
      <span class="proj-lesson-title">${escapeHtml(lessonTitleText)}</span>
    </div>

    <div class="projector-topbar-center">
      ${
        isProjectionDeck
          ? ''
          : `<div class="proj-progress-wrap" title="Lesson activity completion">
        <div class="proj-progress-track" aria-hidden="true">
          <div class="proj-progress-fill" data-progress-fill></div>
        </div>
        <span class="proj-meta-text" data-progress-label>0 / 0 completed</span>
      </div>`
      }
      <span class="proj-meta-text" id="proj-slide-meta">Slide 1 / ${slides.length}</span>
    </div>

    <div class="projector-topbar-right">
      ${lessonMeta?.planHref ? `<a class="proj-btn" href="${lessonMeta.planHref}" title="Open Printable LEARN Lesson Plan">Lesson Plan</a>` : ''}
      ${lessonMeta?.worksheetHref ? `<a class="proj-btn" href="${lessonMeta.worksheetHref}" title="Open Printable Worksheet & Answer Key">Worksheet</a>` : ''}
      ${
        showPeriodicTableBtn
          ? `<button type="button" class="proj-btn" id="proj-pt-btn" title="Open Periodic Table">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 4v16M15 4v16" />
        </svg>
        <span class="proj-btn-label-desktop">Periodic Table</span>
      </button>`
          : ''
      }
      <button type="button" class="proj-btn" id="proj-timer-toggle" aria-expanded="false" title="Classroom Timer (T)">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2.5M9 2h6" />
        </svg>
        <span class="tabular-nums" id="proj-timer-chip">Timer</span>
      </button>
      <button type="button" class="proj-btn" id="proj-reveal-all-btn" hidden>
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span id="proj-reveal-all-label">Reveal All</span>
      </button>
      <button type="button" class="proj-btn proj-btn-accent" id="proj-next-step-btn" hidden>
        Next Step
      </button>
      <button type="button" class="proj-btn" id="proj-view-toggle" title="Switch to Scroll View">
        Scroll View
      </button>
      <button type="button" class="proj-btn" id="proj-fullscreen-btn" title="Toggle Fullscreen (F)">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
        <span id="proj-fullscreen-label">Fullscreen</span>
      </button>
    </div>
  `;

  workspace.insertBefore(topBar, stage);

  // Build Slim Dark Projector Bottom Strip (Numbered slide buttons with SC dividers + Previous / Next)
  const bottomBar = document.createElement('div');
  bottomBar.className = 'projector-bottombar';
  bottomBar.setAttribute('role', 'region');
  bottomBar.setAttribute('aria-label', 'Slide pagination');

  const slideButtonsHtml = slides
    .map((slide, idx) => {
      const title =
        slide.dataset.slideTitle ||
        slide.querySelector('h1, h2, h3')?.textContent?.trim() ||
        `Slide ${idx + 1}`;
      const sectionInfo = slideSections[idx];
      const prevGroup = idx > 0 ? slideSections[idx - 1]?.groupKey || 'opening' : null;
      const currGroup = sectionInfo?.groupKey || 'opening';
      const sep = prevGroup !== null && prevGroup !== currGroup ? '<span class="slide-nav-sep" aria-hidden="true"></span>' : '';
      const plainSection = sectionInfo ? sectionInfo.shortLabel.replace(/<\/?(?:sup|sub)>/g, '') : '';
      const fullTooltip = plainSection ? `${title} · ${plainSection}` : title;
      const toneAttr = sectionInfo ? ` data-sc-tone="${sectionInfo.tone}"` : '';
      return `${sep}<button type="button" class="slide-num-btn"${toneAttr} data-slide-idx="${idx}" title="${escapeHtml(fullTooltip)}" aria-label="Go to slide ${idx + 1}">${idx + 1}</button>`;
    })
    .join('');

  bottomBar.innerHTML = `
    <div class="proj-bottom-left">
      <button type="button" class="proj-nav-btn" id="proj-prev-slide" aria-label="Previous slide">
        ‹ Previous
      </button>
    </div>

    <div class="proj-bottom-center" role="navigation" aria-label="Jump to slide">
      ${slideButtonsHtml}
      <button type="button" class="slide-num-btn" id="proj-overview-btn" title="Open Slide Overview (G)" aria-label="Open Slide Overview">
        Grid
      </button>
    </div>

    <div class="proj-bottom-right">
      <span class="proj-keys-hint">Keys: →/Space/↓ Reveal &amp; Next · ← Prev · ↑ Hide · F Fullscreen</span>
      <button type="button" class="proj-nav-btn" id="proj-next-slide" aria-label="Next slide">
        Next ›
      </button>
    </div>
  `;

  workspace.appendChild(bottomBar);

  // Add "Slideshow View" return button into Scroll View .site-header
  const siteHeaderActions = document.querySelector('.site-header .topbar-actions');
  let headerSlideshowBtn = null;
  if (siteHeaderActions && !siteHeaderActions.querySelector('#header-slideshow-btn')) {
    headerSlideshowBtn = document.createElement('button');
    headerSlideshowBtn.type = 'button';
    headerSlideshowBtn.id = 'header-slideshow-btn';
    headerSlideshowBtn.className = 'btn btn-primary btn-sm header-slideshow-btn';
    headerSlideshowBtn.textContent = 'Slideshow View';
    siteHeaderActions.insertBefore(headerSlideshowBtn, siteHeaderActions.firstChild);
  }

  const prevBtn = bottomBar.querySelector('#proj-prev-slide');
  const nextBtn = bottomBar.querySelector('#proj-next-slide');
  const slideNumBtns = Array.from(bottomBar.querySelectorAll('.slide-num-btn[data-slide-idx]'));
  const overviewBtn = bottomBar.querySelector('#proj-overview-btn');
  const slideMetaEl = topBar.querySelector('#proj-slide-meta');
  const ptBtn = topBar.querySelector('#proj-pt-btn');
  const revealAllBtn = topBar.querySelector('#proj-reveal-all-btn');
  const revealAllLabel = topBar.querySelector('#proj-reveal-all-label');
  const nextStepBtn = topBar.querySelector('#proj-next-step-btn');
  const viewToggleBtn = topBar.querySelector('#proj-view-toggle');
  const fullscreenBtn = topBar.querySelector('#proj-fullscreen-btn');
  const fullscreenLabel = topBar.querySelector('#proj-fullscreen-label');

  // Create clickable in-place ghost placeholders for every [data-reveal-step]
  const slideStepControls = slides.map((slide, slideIdx) => {
    const steps = Array.from(slide.querySelectorAll('[data-reveal-step]'));
    return steps.map((stepEl, stepIdx) => {
      const customLabel = stepEl.dataset.revealLabel;
      const defaultLabel = `Step ${stepIdx + 1}: Hidden — click, press Space, or Down arrow to reveal`;
      const labelText = customLabel || defaultLabel;

      const ghostBtn = document.createElement('button');
      ghostBtn.type = 'button';
      ghostBtn.className = 'reveal-ghost-btn';
      ghostBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span>${escapeHtml(labelText)}</span>
      `;
      ghostBtn.addEventListener('click', () => revealSpecificStep(slideIdx, stepIdx));

      let ghostContainer = ghostBtn;
      if (stepEl.tagName === 'LI') {
        const li = document.createElement('li');
        li.className = 'reveal-ghost-li';
        li.appendChild(ghostBtn);
        ghostContainer = li;
      }

      if (stepEl.dataset.gridSpan === 'full') {
        stepEl.classList.add('is-grid-span-full');
        ghostContainer.classList.add('is-grid-span-full');
      }

      stepEl.insertAdjacentElement('afterend', ghostContainer);
      return { stepEl, ghostContainer };
    });
  });

  function persistSlideState() {
    const latest = loadProgress();
    latest.viewMode = viewMode;
    if (lessonId) {
      if (!latest.lessons[lessonId]) {
        latest.lessons[lessonId] = { totalActivities: 0, activities: {} };
      }
      latest.lessons[lessonId].activeSlideIndex = currentIndex;
      latest.lessons[lessonId].revealedSteps = revealedSets.map((set) => Array.from(set));
    }
    saveProgress(latest);
  }

  function applyRevealsForSlide(idx) {
    const items = slideStepControls[idx];
    const set = revealedSets[idx];

    items.forEach(({ stepEl, ghostContainer }, sIdx) => {
      const visible = viewMode === 'scroll' || revealEditOverride || set.has(sIdx);
      stepEl.classList.toggle('is-reveal-hidden', !visible);
      stepEl.classList.toggle('is-revealed', visible && viewMode === 'slideshow' && !revealEditOverride);
      ghostContainer.hidden = visible;
    });

    if (idx === currentIndex && revealAllBtn && nextStepBtn) {
      const total = items.length;
      const shown = set.size;
      const remaining = Math.max(0, total - shown);

      if (viewMode === 'scroll' || revealEditOverride || total === 0) {
        revealAllBtn.hidden = true;
        nextStepBtn.hidden = true;
      } else {
        revealAllBtn.hidden = false;
        nextStepBtn.hidden = false;

        if (revealAllLabel) {
          revealAllLabel.textContent =
            remaining === 0 ? `Hide All (${shown}/${total})` : `Reveal All (${shown}/${total})`;
        }
        revealAllBtn.classList.toggle('is-active', remaining === 0);

        if (remaining > 0) {
          nextStepBtn.disabled = false;
          nextStepBtn.textContent = 'Next Step';
        } else {
          nextStepBtn.disabled = true;
          nextStepBtn.textContent = 'All Revealed';
        }
      }
    }
  }

  function revealSpecificStep(slideIdx, stepIdx) {
    const items = slideStepControls[slideIdx];
    if (!items || stepIdx < 0 || stepIdx >= items.length) return;
    revealedSets[slideIdx].add(stepIdx);
    applyRevealsForSlide(slideIdx);
    persistSlideState();
  }

  function revealNextOnSlide(idx = currentIndex) {
    if (slideAdvanceHandlers.get(slides[idx])?.()) return true;
    const items = slideStepControls[idx];
    const set = revealedSets[idx];
    for (let i = 0; i < items.length; i += 1) {
      if (!set.has(i)) {
        set.add(i);
        applyRevealsForSlide(idx);
        persistSlideState();
        return true;
      }
    }
    return false;
  }

  function hideLastOnSlide(idx = currentIndex) {
    if (slideRetreatHandlers.get(slides[idx])?.()) return true;
    const set = revealedSets[idx];
    if (!set || set.size === 0) return false;
    let lastStep = null;
    for (const val of set) lastStep = val;
    if (lastStep === null) return false;
    set.delete(lastStep);
    applyRevealsForSlide(idx);
    persistSlideState();
    return true;
  }

  function toggleRevealAllOnSlide(idx = currentIndex) {
    const items = slideStepControls[idx];
    const set = revealedSets[idx];
    if (set.size < items.length) {
      for (let i = 0; i < items.length; i += 1) set.add(i);
    } else {
      set.clear();
    }
    applyRevealsForSlide(idx);
    persistSlideState();
  }

  function applyViewMode() {
    document.body.classList.toggle('is-slideshow-mode', viewMode === 'slideshow');
    document.body.classList.toggle('is-scroll-mode', viewMode === 'scroll');
    if (viewToggleBtn) {
      viewToggleBtn.textContent = viewMode === 'slideshow' ? 'Scroll View' : 'Slideshow View';
    }
    slides.forEach((_, idx) => applyRevealsForSlide(idx));
  }

  function goToSlide(idx, updateHash = true) {
    if (idx < 0 || idx >= slides.length) return;
    currentIndex = idx;

    slides.forEach((slide, i) => {
      slide.classList.toggle('is-active', i === currentIndex);
      if (i === currentIndex) slide.scrollTop = 0;
    });

    slideNumBtns.forEach((btn, i) => {
      btn.classList.toggle('is-current', i === currentIndex);
      btn.setAttribute('aria-current', i === currentIndex ? 'page' : 'false');
    });

    if (slideMetaEl) {
      slideMetaEl.textContent = `Slide ${currentIndex + 1} / ${slides.length}`;
    }
    if (prevBtn) prevBtn.disabled = currentIndex === 0;
    if (nextBtn) nextBtn.disabled = currentIndex === slides.length - 1;

    applyRevealsForSlide(currentIndex);
    persistSlideState();
    slideEditorController?.refreshControlsForSlide();

    if (updateHash && window.history?.replaceState) {
      window.history.replaceState(null, '', `#slide-${currentIndex + 1}`);
    }
  }

  prevBtn?.addEventListener('click', () => goToSlide(currentIndex - 1));
  nextBtn?.addEventListener('click', () => goToSlide(currentIndex + 1));
  slideNumBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetIdx = Number.parseInt(btn.dataset.slideIdx || '0', 10);
      goToSlide(targetIdx);
    });
  });

  nextStepBtn?.addEventListener('click', () => revealNextOnSlide(currentIndex));
  revealAllBtn?.addEventListener('click', () => toggleRevealAllOnSlide(currentIndex));

  ptBtn?.addEventListener('click', () => {
    const modal = ensurePeriodicTableModal();
    openModal(modal);
  });

  function switchToScrollView() {
    if (slideEditorController?.isEditMode()) {
      slideEditorController.exitEditMode(false);
      if (slideEditorController.isEditMode()) return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    viewMode = 'scroll';
    applyViewMode();
    persistSlideState();
    slides[currentIndex]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function switchToSlideshowView() {
    viewMode = 'slideshow';
    applyViewMode();
    goToSlide(currentIndex);
    persistSlideState();
  }

  viewToggleBtn?.addEventListener('click', () => {
    if (viewMode === 'slideshow') switchToScrollView();
    else switchToSlideshowView();
  });

  headerSlideshowBtn?.addEventListener('click', switchToSlideshowView);

  // Fullscreen Projector Support
  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        if (viewMode !== 'slideshow') {
          viewMode = 'slideshow';
          applyViewMode();
          persistSlideState();
        }
        await workspace.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      if (fullscreenLabel) fullscreenLabel.textContent = 'Unavailable';
      window.setTimeout(() => {
        if (fullscreenLabel) {
          fullscreenLabel.textContent = document.fullscreenElement ? 'Exit' : 'Fullscreen';
        }
      }, 2000);
    }
  }

  fullscreenBtn?.addEventListener('click', toggleFullscreen);

  document.addEventListener('fullscreenchange', () => {
    if (fullscreenLabel) {
      fullscreenLabel.textContent = document.fullscreenElement ? 'Exit' : 'Fullscreen';
    }
  });

  // Slide Overview Modal
  function openOverviewModal() {
    let modal = document.getElementById('slide-overview-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'slide-overview-modal';
      modal.className = 'modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'overview-modal-title');
      modal.innerHTML = `
        <div class="modal-dialog modal-dialog-wide">
          <div class="modal-header">
            <div>
              <h2 id="overview-modal-title">Slide Overview</h2>
              <p class="meta-line">Select any slide to jump directly to it</p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-close-modal="slide-overview-modal">
              Close
            </button>
          </div>
          <div class="modal-body">
            <div class="overview-sections" id="slide-overview-grid"></div>
          </div>
        </div>
      `;
      workspace.appendChild(modal);
      wireModalClose(modal);
    }

    const grid = modal.querySelector('#slide-overview-grid');
    if (grid) {
      const lessonState = lessonId ? getLessonState(lessonId) : { activities: {} };
      grid.innerHTML = '';

      // Group slides: Opening -> SC sections in criterion order (including multi-SC teaching slides under each matched SC) -> Review & Synthesis at the end
      const openingSlides = [];
      const criteria = getLessonCriteria(lessonMeta);
      const criteriaById = new Map(criteria.map((item) => [item.id, item]));
      const scGroupsMap = new Map();
      const reviewSlides = [];

      slides.forEach((slide, idx) => {
        const sectionInfo = slideSections[idx];
        const entry = { slide, idx, sectionInfo };
        if (!sectionInfo) {
          openingSlides.push(entry);
        } else if (sectionInfo.kind === 'review') {
          reviewSlides.push(entry);
        } else {
          const targetGroupIds = sectionInfo.groupIds || [sectionInfo.groupKey];
          targetGroupIds.forEach((scId) => {
            const criterion = criteriaById.get(scId);
            if (!scGroupsMap.has(scId)) {
              scGroupsMap.set(scId, {
                key: scId,
                order: criterion ? criterion.index : sectionInfo.primaryIndex,
                title: criterion
                  ? `SC ${criterion.index} of ${criteria.length} · ${criterion.label}`
                  : sectionInfo.groupTitle,
                tone: criterion ? `sc-${((criterion.index - 1) % 4) + 1}` : sectionInfo.tone,
                entries: [],
              });
            }
            scGroupsMap.get(scId).entries.push(entry);
          });
        }
      });

      const sections = [];
      if (openingSlides.length > 0) {
        sections.push({
          key: 'opening',
          title: 'Opening · Do Now & Lesson Overview',
          tone: 'opening',
          entries: openingSlides,
        });
      }
      const orderedScGroups = Array.from(scGroupsMap.values()).sort((a, b) => a.order - b.order);
      orderedScGroups.forEach((grp) => sections.push(grp));
      if (reviewSlides.length > 0) {
        const allReviewLabels = new Set(reviewSlides.map((e) => e.sectionInfo.shortLabel));
        const reviewTitle =
          allReviewLabels.size === 1
            ? `Review & Synthesis · ${Array.from(allReviewLabels)[0].replace(/^Review · /, '')}`
            : 'Review & Synthesis';
        sections.push({
          key: 'review',
          title: reviewTitle,
          tone: 'review',
          entries: reviewSlides,
        });
      }

      sections.forEach((section) => {
        const groupEl = document.createElement('section');
        groupEl.className = 'overview-section-group';
        groupEl.dataset.overviewGroup = section.key;

        const headEl = document.createElement('div');
        headEl.className = 'overview-section-head';
        headEl.innerHTML = `
          <h3 class="overview-section-label">
            <span class="overview-section-swatch" data-sc-tone="${section.tone}" aria-hidden="true"></span>
            <span>${formatChemHtml(section.title)}</span>
          </h3>
          <span class="overview-section-count">${section.entries.length} slide${section.entries.length === 1 ? '' : 's'}</span>
        `;
        groupEl.appendChild(headEl);

        const cardsGrid = document.createElement('div');
        cardsGrid.className = 'overview-grid';

        section.entries.forEach(({ slide, idx, sectionInfo }) => {
          const title =
            slide.dataset.slideTitle ||
            slide.querySelector('h1, h2, h3')?.textContent?.trim() ||
            `Slide ${idx + 1}`;
          const actId = slide.dataset.activityId || slide.querySelector('[data-activity]')?.dataset?.activityId;
          let statusHtml = '<span class="overview-card-status">Concept Slide</span>';
          if (actId) {
            if (isProjectionDeck) {
              statusHtml = '<span class="overview-card-status">Teacher Simulation</span>';
            } else {
              const isDone = Boolean(lessonState.activities?.[actId]?.completed);
              statusHtml = isDone
                ? '<span class="overview-card-status is-done">✓ Activity Done</span>'
                : '<span class="overview-card-status">○ Interactive Activity</span>';
            }
          } else if (sectionInfo?.kind === 'multi-teaching' || sectionInfo?.kind === 'review') {
            statusHtml = `<span class="overview-card-status">${formatChemHtml(sectionInfo.shortLabel)}</span>`;
          }

          const card = document.createElement('button');
          card.type = 'button';
          card.dataset.slideIdx = String(idx);
          card.className = `overview-card ${idx === currentIndex ? 'is-current' : ''}`;
          if (sectionInfo) card.dataset.scTone = sectionInfo.tone;
          card.innerHTML = `
            <div class="overview-card-top">
              <span>Slide ${String(idx + 1).padStart(2, '0')}</span>
              <span>${idx === currentIndex ? 'Current' : ''}</span>
            </div>
            <div class="overview-card-title">${escapeHtml(title)}</div>
            ${statusHtml}
          `;
          card.addEventListener('click', () => {
            closeModal(modal);
            if (viewMode !== 'slideshow') {
              viewMode = 'slideshow';
              applyViewMode();
            }
            goToSlide(idx);
          });
          cardsGrid.appendChild(card);
        });

        groupEl.appendChild(cardsGrid);
        grid.appendChild(groupEl);
      });
    }

    openModal(modal);
  }

  overviewBtn?.addEventListener('click', openOverviewModal);

  // Draggable, Overlay-Hosted, Deadline-Driven Classroom Countdown Timer
  const TIMER_POS_KEY = 'elements_compounds_timer_pos_v1';
  const timerToggle = topBar.querySelector('#proj-timer-toggle');
  const timerChip = topBar.querySelector('#proj-timer-chip');

  const timerPopover = document.createElement('div');
  timerPopover.className = 'timer-popover';
  timerPopover.id = 'timer-popover';
  timerPopover.setAttribute('role', 'dialog');
  timerPopover.setAttribute('aria-label', 'Classroom countdown timer');
  timerPopover.innerHTML = `
    <div class="timer-drag-handle" id="timer-drag-handle" tabindex="0" role="group" aria-label="Move classroom timer. Drag or press arrow keys to move, Home to reset position.">
      <span class="timer-drag-title">
        <svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="8" cy="7" r="1.5"/><circle cx="16" cy="7" r="1.5"/>
          <circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="12" r="1.5"/>
          <circle cx="8" cy="17" r="1.5"/><circle cx="16" cy="17" r="1.5"/>
        </svg>
        <span>Timer</span>
      </span>
      <div class="timer-handle-actions">
        <button type="button" class="btn btn-ghost btn-sm timer-reset-pos-btn" id="timer-reset-pos-btn" title="Reset timer position (Home)" aria-label="Reset timer position">
          Reset pos
        </button>
        <button type="button" class="btn btn-ghost btn-sm" id="timer-close-btn" aria-label="Close timer">
          Close
        </button>
      </div>
    </div>
    <div class="timer-display-row">
      <span class="timer-readout" id="timer-readout">02:00</span>
      <div class="timer-corner-pad" role="group" aria-label="Dock timer to corner">
        <button type="button" class="timer-corner-btn" data-timer-corner="top-left" title="Move to top-left" aria-label="Move timer to top-left">↖</button>
        <button type="button" class="timer-corner-btn" data-timer-corner="top-right" title="Move to top-right" aria-label="Move timer to top-right">↗</button>
        <button type="button" class="timer-corner-btn" data-timer-corner="bottom-left" title="Move to bottom-left" aria-label="Move timer to bottom-left">↙</button>
        <button type="button" class="timer-corner-btn" data-timer-corner="bottom-right" title="Move to bottom-right" aria-label="Move timer to bottom-right">↘</button>
      </div>
    </div>
    <div class="timer-presets">
      <button type="button" class="pt-filter-btn" data-timer-preset="60">1 min</button>
      <button type="button" class="pt-filter-btn" data-timer-preset="120">2 min</button>
      <button type="button" class="pt-filter-btn" data-timer-preset="300">5 min</button>
      <button type="button" class="pt-filter-btn" id="timer-add-30">+30s</button>
    </div>
    <div class="timer-actions-row">
      <button type="button" class="btn btn-primary btn-sm" id="timer-start-pause">Start</button>
      <button type="button" class="btn btn-secondary btn-sm" id="timer-reset-btn">Reset</button>
    </div>
  `;

  function getOverlayHost() {
    return document.fullscreenElement || workspace || document.body;
  }

  function mountTimerToHost() {
    const host = getOverlayHost();
    if (host && timerPopover.parentElement !== host) {
      host.appendChild(timerPopover);
    }
  }

  mountTimerToHost();

  const dragHandle = timerPopover.querySelector('#timer-drag-handle');
  const timerReadout = timerPopover.querySelector('#timer-readout');
  const timerResetPosBtn = timerPopover.querySelector('#timer-reset-pos-btn');
  const timerClose = timerPopover.querySelector('#timer-close-btn');
  const timerStartPause = timerPopover.querySelector('#timer-start-pause');
  const timerReset = timerPopover.querySelector('#timer-reset-btn');
  const timerAdd30 = timerPopover.querySelector('#timer-add-30');
  const timerPresets = Array.from(timerPopover.querySelectorAll('[data-timer-preset]'));
  const cornerButtons = Array.from(timerPopover.querySelectorAll('[data-timer-corner]'));

  function getDefaultTimerBounds() {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = timerPopover.getBoundingClientRect();
    const width = rect.width || Math.min(332, Math.max(240, vw - 24));
    const height = rect.height || 210;
    const topBarRect = topBar?.getBoundingClientRect();
    const topSafe = topBarRect && topBarRect.bottom > 0 && topBarRect.bottom < vh * 0.4
      ? Math.round(topBarRect.bottom + 8)
      : 56;
    const bottomBarEl = bottomBar?.getBoundingClientRect();
    const bottomSafe = bottomBarEl && bottomBarEl.height > 0 && bottomBarEl.top < vh
      ? Math.round(vh - bottomBarEl.top + 8)
      : 52;
    return { vw, vh, width, height, pad: 12, topSafe, bottomSafe };
  }

  function clampTimerCoords(left, top) {
    const { vw, vh, width, height, pad } = getDefaultTimerBounds();
    const maxLeft = Math.max(pad, vw - width - pad);
    const maxTop = Math.max(pad, vh - height - pad);
    return {
      left: Math.round(Math.min(Math.max(pad, left), maxLeft)),
      top: Math.round(Math.min(Math.max(pad, top), maxTop)),
    };
  }

  function getCornerCoords(corner) {
    const { vw, vh, width, height, pad, topSafe, bottomSafe } = getDefaultTimerBounds();
    if (corner === 'top-left') return clampTimerCoords(pad, topSafe);
    if (corner === 'bottom-left') return clampTimerCoords(pad, vh - height - bottomSafe);
    if (corner === 'bottom-right') return clampTimerCoords(vw - width - pad, vh - height - bottomSafe);
    return clampTimerCoords(vw - width - pad, topSafe);
  }

  function loadSavedTimerPosition() {
    try {
      const raw = window.localStorage.getItem(TIMER_POS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.left === 'number' && typeof parsed.top === 'number') {
        return { left: parsed.left, top: parsed.top };
      }
    } catch {
      // Ignore storage failures
    }
    return null;
  }

  function saveTimerPosition(pos) {
    try {
      window.localStorage.setItem(TIMER_POS_KEY, JSON.stringify({ left: pos.left, top: pos.top }));
    } catch {
      // Ignore storage failures
    }
  }

  let savedTimerPos = loadSavedTimerPosition();

  function applyTimerPosition(pos, persist = true) {
    const clamped = clampTimerCoords(pos.left, pos.top);
    timerPopover.style.left = `${clamped.left}px`;
    timerPopover.style.top = `${clamped.top}px`;
    timerPopover.style.right = 'auto';
    timerPopover.style.bottom = 'auto';
    savedTimerPos = clamped;
    if (persist) saveTimerPosition(clamped);
  }

  function ensureTimerPositioned(persist = false) {
    const target = savedTimerPos || getCornerCoords('bottom-right');
    applyTimerPosition(target, persist);
  }

  function resetTimerPosition() {
    savedTimerPos = null;
    try {
      window.localStorage.removeItem(TIMER_POS_KEY);
    } catch {
      // Ignore storage failures
    }
    applyTimerPosition(getCornerCoords('bottom-right'), true);
  }

  let dragState = null;
  dragHandle?.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    if (e.target instanceof HTMLElement && e.target.closest('button, a, input')) return;
    e.preventDefault();
    const rect = timerPopover.getBoundingClientRect();
    dragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };
    timerPopover.classList.add('is-dragging');
    document.body.classList.add('is-timer-dragging');
    try {
      dragHandle.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failure
    }
  });

  dragHandle?.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const nextLeft = dragState.startLeft + (e.clientX - dragState.startX);
    const nextTop = dragState.startTop + (e.clientY - dragState.startY);
    applyTimerPosition({ left: nextLeft, top: nextTop }, false);
  });

  function finishTimerDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const rect = timerPopover.getBoundingClientRect();
    applyTimerPosition({ left: rect.left, top: rect.top }, true);
    timerPopover.classList.remove('is-dragging');
    document.body.classList.remove('is-timer-dragging');
    try {
      dragHandle?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release failure
    }
    dragState = null;
  }

  dragHandle?.addEventListener('pointerup', finishTimerDrag);
  dragHandle?.addEventListener('pointercancel', finishTimerDrag);

  dragHandle?.addEventListener('keydown', (e) => {
    if (e.target !== dragHandle || !timerPopover.classList.contains('is-open')) return;
    const step = e.shiftKey ? 48 : 24;
    const rect = timerPopover.getBoundingClientRect();
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      applyTimerPosition({ left: rect.left - step, top: rect.top }, true);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      applyTimerPosition({ left: rect.left + step, top: rect.top }, true);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      applyTimerPosition({ left: rect.left, top: rect.top - step }, true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      applyTimerPosition({ left: rect.left, top: rect.top + step }, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      resetTimerPosition();
    }
  });

  cornerButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTimerPosition(getCornerCoords(btn.dataset.timerCorner || 'top-right'), true);
    });
  });

  timerResetPosBtn?.addEventListener('click', resetTimerPosition);

  window.addEventListener('resize', () => {
    if (timerPopover.classList.contains('is-open')) {
      ensureTimerPositioned(false);
    }
  });

  document.addEventListener('fullscreenchange', () => {
    mountTimerToHost();
    if (timerPopover.classList.contains('is-open')) {
      ensureTimerPositioned(false);
    }
  });

  let timerBaseMs = 120_000;
  let timerRemainingMs = 120_000;
  let timerDeadlineMs = null;
  let timerInterval = null;
  let timerRunning = false;

  function formatTime(secs) {
    const safeSecs = Math.max(0, secs);
    const m = Math.floor(safeSecs / 60);
    const s = safeSecs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function getRemainingSeconds() {
    return Math.max(0, Math.ceil(timerRemainingMs / 1000));
  }

  function renderTimer() {
    const secs = getRemainingSeconds();
    const formatted = formatTime(secs);
    if (timerReadout) {
      timerReadout.textContent = formatted;
      timerReadout.classList.toggle('is-finished', secs === 0);
    }
    if (timerChip) {
      timerChip.textContent =
        timerRunning || timerRemainingMs !== timerBaseMs ? formatted : 'Timer';
    }
    if (timerToggle) {
      timerToggle.classList.toggle('is-active', timerRunning);
    }
    if (timerStartPause) {
      timerStartPause.textContent = timerRunning ? 'Pause' : 'Start';
    }
  }

  function clearTimerTicker() {
    if (timerInterval) {
      window.clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function syncRunningTimer() {
    if (!timerRunning || timerDeadlineMs === null) return;
    timerRemainingMs = Math.max(0, timerDeadlineMs - Date.now());
    if (timerRemainingMs === 0) {
      timerRunning = false;
      timerDeadlineMs = null;
      clearTimerTicker();
    }
    renderTimer();
  }

  function stopTimer() {
    if (timerRunning && timerDeadlineMs !== null) {
      timerRemainingMs = Math.max(0, timerDeadlineMs - Date.now());
    }
    timerRunning = false;
    timerDeadlineMs = null;
    clearTimerTicker();
    renderTimer();
  }

  function startTimer() {
    if (timerRemainingMs <= 0) timerRemainingMs = timerBaseMs;
    clearTimerTicker();
    timerRunning = true;
    timerDeadlineMs = Date.now() + timerRemainingMs;
    timerInterval = window.setInterval(syncRunningTimer, 200);
    syncRunningTimer();
  }

  function openTimerPopover() {
    mountTimerToHost();
    timerPopover.classList.add('is-open');
    timerToggle?.setAttribute('aria-expanded', 'true');
    ensureTimerPositioned(false);
    syncRunningTimer();
  }

  function closeTimerPopover() {
    if (document.activeElement instanceof HTMLElement && timerPopover.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    timerPopover.classList.remove('is-open');
    timerToggle?.setAttribute('aria-expanded', 'false');
  }

  function toggleTimerPopover() {
    if (timerPopover.classList.contains('is-open')) {
      closeTimerPopover();
    } else {
      openTimerPopover();
    }
  }

  timerToggle?.addEventListener('click', toggleTimerPopover);
  document.addEventListener('presenter:toggle-timer', toggleTimerPopover);

  timerClose?.addEventListener('click', closeTimerPopover);

  timerPresets.forEach((btn) => {
    btn.addEventListener('click', () => {
      stopTimer();
      timerBaseMs = Number.parseInt(btn.dataset.timerPreset || '120', 10) * 1000;
      timerRemainingMs = timerBaseMs;
      renderTimer();
    });
  });

  timerAdd30?.addEventListener('click', () => {
    if (timerRunning && timerDeadlineMs !== null) {
      timerDeadlineMs += 30_000;
      syncRunningTimer();
    } else {
      timerRemainingMs += 30_000;
      renderTimer();
    }
  });

  timerStartPause?.addEventListener('click', () => {
    if (timerRunning) stopTimer();
    else startTimer();
  });

  timerReset?.addEventListener('click', () => {
    stopTimer();
    timerRemainingMs = timerBaseMs;
    renderTimer();
  });

  // Safe Keyboard Navigation
  document.addEventListener('keydown', (e) => {
    const target = e.target;
    const isTyping =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (isTyping) return;
    if (document.activeElement?.tagName === 'IFRAME') return;

    if (e.key === 't' || e.key === 'T') {
      if (viewMode === 'slideshow') {
        e.preventDefault();
        toggleTimerPopover();
      }
      return;
    }

    const activeEl = document.activeElement;
    const isFocusInTimer =
      timerPopover.classList.contains('is-open') &&
      ((target instanceof Node && timerPopover.contains(target)) ||
        (activeEl instanceof Node && timerPopover.contains(activeEl)));
    if (isFocusInTimer) return;

    if (document.querySelector('.modal-backdrop.is-open')) return;

    if (e.key === 'g' || e.key === 'G') {
      e.preventDefault();
      openOverviewModal();
      return;
    }

    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (viewMode !== 'slideshow') return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (slideEditorController?.isEditMode() || !revealNextOnSlide(currentIndex)) {
        goToSlide(currentIndex + 1);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToSlide(currentIndex - 1);
    } else if (e.key === 'ArrowDown') {
      if (!slideEditorController?.isEditMode() && revealNextOnSlide(currentIndex)) {
        e.preventDefault();
      }
    } else if (e.key === 'ArrowUp') {
      if (!slideEditorController?.isEditMode() && hideLastOnSlide(currentIndex)) {
        e.preventDefault();
      }
    } else if (e.key === ' ') {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'BUTTON' || activeTag === 'A') return;
      e.preventDefault();
      if (slideEditorController?.isEditMode() || !revealNextOnSlide(currentIndex)) {
        goToSlide(currentIndex + 1);
      }
    }
  });

  if (!disableEditor && unitMeta?.tools?.slideEditor !== false) {
    const media = initMedia(slides, unitMeta.id, document.body.dataset.contentId || lessonId);
    import('./slide-editor.js').then(({ initSlideEditor }) => {
      slideEditorController = initSlideEditor({
        unitId: unitMeta?.id || 'elements-and-compounds',
        cachePrefix: unitMeta?.overrideCachePrefix,
        media,
        lessonId,
        contentId: document.body.dataset.contentId,
        legacyContentId: unitMeta?.id === 'elements-and-compounds' ? document.body.dataset.legacyContentId : undefined,
        workspace,
        topBar,
        bottomBar,
        slides,
        escapeHtml,
        getCurrentSlideIndex: () => currentIndex,
        setRevealEditOverride: (active) => {
          revealEditOverride = Boolean(active);
          slides.forEach((_, idx) => applyRevealsForSlide(idx));
        },
        getViewMode: () => viewMode,
        switchToSlideshowView,
      });
    }).catch((error) => console.error('Could not load the slide editor', error));
  }

  applyViewMode();
  goToSlide(currentIndex, false);
  renderTimer();
}
