import { openModal, closeModal, wireModalClose, escapeHtml } from './modal.js';
import { LESSONS } from './lessons.js';

export function startPresenter(lessonId, { loadProgress, saveProgress, getLessonState, ensurePeriodicTableModal, slideAdvanceHandlers, slideRetreatHandlers }) {
  const workspace = document.querySelector('.slideshow-workspace');
  const stage = workspace?.querySelector('.slideshow-stage');
  const slides = Array.from(document.querySelectorAll('.slide'));
  if (!workspace || !stage || slides.length === 0) return;

  const state = loadProgress();
  let viewMode = state.viewMode === 'scroll' ? 'scroll' : 'slideshow';
  let currentIndex = 0;
  let revealEditOverride = false;
  let slideEditorController = null;

  // Restore from URL hash (#slide-N) first, else localStorage
  const hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
  if (hashMatch) {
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

  // Add subtle top-right "X / N" counter inside each slide's header metadata
  slides.forEach((slide, idx) => {
    const meta = slide.querySelector('.slide-header-meta');
    if (meta && !meta.querySelector('.slide-counter-top')) {
      const counter = document.createElement('span');
      counter.className = 'slide-counter-top';
      counter.textContent = `${idx + 1} / ${slides.length}`;
      meta.appendChild(counter);
    }
  });

  // Resolve lesson title for slim top presenter bar
  const lessonMeta = LESSONS.find((l) => l.id === lessonId);
  const lessonTitleText = lessonMeta
    ? `Lesson ${lessonMeta.number}: ${lessonMeta.title}`
    : document.querySelector('.topbar-lesson-title')?.textContent?.trim() || 'Interactive Lesson';

  const isProjectionDeck = document.body?.dataset?.projectionDeck === 'true';

  // Build Slim Dark Projector Top Bar (inside .slideshow-workspace so it persists in Fullscreen)
  const topBar = document.createElement('div');
  topBar.className = 'projector-topbar';
  topBar.setAttribute('role', 'region');
  topBar.setAttribute('aria-label', 'Projector presenter toolbar');
  topBar.innerHTML = `
    <div class="projector-topbar-left">
      <a class="proj-hub-link" href="./index.html" title="Back to Unit Hub">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span>Unit Hub</span>
      </a>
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
      <button type="button" class="proj-btn" id="proj-pt-btn" title="Open Periodic Table">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 4v16M15 4v16" />
        </svg>
        <span class="proj-btn-label-desktop">Periodic Table</span>
      </button>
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

    <div class="timer-popover" id="timer-popover" role="dialog" aria-label="Classroom countdown timer">
      <div class="timer-display-row">
        <span class="timer-readout" id="timer-readout">02:00</span>
        <button type="button" class="btn btn-ghost btn-sm" id="timer-close-btn" aria-label="Close timer">Close</button>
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
    </div>
  `;

  workspace.insertBefore(topBar, stage);

  // Build Slim Dark Projector Bottom Strip (Numbered slide buttons + Previous / Next)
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
      return `<button type="button" class="slide-num-btn" data-slide-idx="${idx}" title="${escapeHtml(title)}" aria-label="Go to slide ${idx + 1}">${idx + 1}</button>`;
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
            <div class="overview-grid" id="slide-overview-grid"></div>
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

      slides.forEach((slide, idx) => {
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
        }

        const card = document.createElement('button');
        card.type = 'button';
        card.className = `overview-card ${idx === currentIndex ? 'is-current' : ''}`;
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
        grid.appendChild(card);
      });
    }

    openModal(modal);
  }

  overviewBtn?.addEventListener('click', openOverviewModal);

  // Classroom Countdown Timer
  const timerToggle = topBar.querySelector('#proj-timer-toggle');
  const timerChip = topBar.querySelector('#proj-timer-chip');
  const timerPopover = topBar.querySelector('#timer-popover');
  const timerReadout = topBar.querySelector('#timer-readout');
  const timerClose = topBar.querySelector('#timer-close-btn');
  const timerStartPause = topBar.querySelector('#timer-start-pause');
  const timerReset = topBar.querySelector('#timer-reset-btn');
  const timerAdd30 = topBar.querySelector('#timer-add-30');
  const timerPresets = Array.from(topBar.querySelectorAll('[data-timer-preset]'));

  let timerBaseSeconds = 120;
  let timerRemaining = 120;
  let timerInterval = null;

  function formatTime(secs) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function renderTimer() {
    const formatted = formatTime(timerRemaining);
    if (timerReadout) {
      timerReadout.textContent = formatted;
      timerReadout.classList.toggle('is-finished', timerRemaining === 0);
    }
    if (timerChip) {
      timerChip.textContent =
        timerInterval || timerRemaining !== timerBaseSeconds ? formatted : 'Timer';
    }
    if (timerToggle) {
      timerToggle.classList.toggle('is-active', Boolean(timerInterval));
    }
    if (timerStartPause) {
      timerStartPause.textContent = timerInterval ? 'Pause' : 'Start';
    }
  }

  function stopTimer() {
    if (timerInterval) {
      window.clearInterval(timerInterval);
      timerInterval = null;
    }
    renderTimer();
  }

  function startTimer() {
    if (timerRemaining <= 0) timerRemaining = timerBaseSeconds;
    stopTimer();
    timerInterval = window.setInterval(() => {
      if (timerRemaining > 0) {
        timerRemaining -= 1;
        renderTimer();
      }
      if (timerRemaining === 0) {
        stopTimer();
      }
    }, 1000);
    renderTimer();
  }

  function toggleTimerPopover() {
    const isOpen = timerPopover?.classList.toggle('is-open');
    timerToggle?.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }

  timerToggle?.addEventListener('click', toggleTimerPopover);

  timerClose?.addEventListener('click', () => {
    timerPopover?.classList.remove('is-open');
    timerToggle?.setAttribute('aria-expanded', 'false');
  });

  timerPresets.forEach((btn) => {
    btn.addEventListener('click', () => {
      stopTimer();
      timerBaseSeconds = Number.parseInt(btn.dataset.timerPreset || '120', 10);
      timerRemaining = timerBaseSeconds;
      renderTimer();
    });
  });

  timerAdd30?.addEventListener('click', () => {
    timerRemaining += 30;
    renderTimer();
  });

  timerStartPause?.addEventListener('click', () => {
    if (timerInterval) stopTimer();
    else startTimer();
  });

  timerReset?.addEventListener('click', () => {
    stopTimer();
    timerRemaining = timerBaseSeconds;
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

    if (e.key === 't' || e.key === 'T') {
      if (viewMode === 'slideshow') {
        e.preventDefault();
        toggleTimerPopover();
      }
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

  Promise.all([import('./slide-editor.js'), import('./firebase-store.js')]).then(([{ initSlideEditor }, { default: store }]) => {
    slideEditorController = initSlideEditor({
      store,
      lessonId,
      contentId: document.body.dataset.contentId,
      legacyContentId: document.body.dataset.legacyContentId,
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

  applyViewMode();
  goToSlide(currentIndex, false);
  renderTimer();
}
