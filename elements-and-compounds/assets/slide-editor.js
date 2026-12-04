/**
 * Teacher-Authenticated Inline Slide Text Editor & Live Firestore Persistence
 * Allows the authorized teacher to edit slide copy and chemistry formatting
 * (bold, italic, subscript, superscript) and publish changes live, while
 * keeping students strictly read-only.
 */

const AUTHORIZED_TEACHER_EMAIL = 'jackhughes.h@gmail.com';
const OVERRIDE_CACHE_PREFIX = 'elements_compounds_slide_overrides_v1:';
const MAX_BLOCK_HTML_LENGTH = 8000;
const MAX_SVG_CAPTION_LENGTH = 300;
const MAX_OVERRIDE_BLOCKS = 150;

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

function handleFirestoreError(auth, error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/* ==========================================================================
   Strict Allowlist HTML Sanitizer (Preserves Bold, Italic, Sub/Sup, Nuclide)
   ========================================================================== */

const ALLOWED_INLINE_TAGS = new Set(['STRONG', 'B', 'EM', 'I', 'U', 'SUB', 'SUP', 'BR', 'CODE']);
const DROP_ENTIRELY_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'LINK', 'META', 'IMG']);
const SAFE_SPAN_CLASSES = new Set(['nuclide', 'nuclide-az', 'nuclide-sym', 'nuclide-group', 'tabular-nums', 'l6-big-num']);
const BLOCK_BREAK_TAGS = new Set(['DIV', 'P']);
const NON_LEAF_EDIT_CONTAINER_TAGS = new Set(['UL', 'OL', 'TABLE', 'TBODY', 'THEAD', 'TR', 'SVG', 'IFRAME', 'SECTION']);
const NON_LEAF_EDIT_DESCENDANT_SELECTOR = 'svg, iframe, ul, ol, table, p, div, button, input, select, textarea';

export function sanitizeEditableHtml(rawHtml) {
  if (typeof rawHtml !== 'string') return '';
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<body>${rawHtml}</body>`, 'text/html');
  const container = document.createElement('div');

  function walkAndAppend(sourceNode, targetParent, isRootChild = false) {
    for (const child of Array.from(sourceNode.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        targetParent.appendChild(document.createTextNode(child.textContent || ''));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const tag = child.tagName.toUpperCase();
      if (DROP_ENTIRELY_TAGS.has(tag)) continue;

      if (ALLOWED_INLINE_TAGS.has(tag)) {
        const cleanEl = document.createElement(tag.toLowerCase());
        if (tag !== 'BR') {
          walkAndAppend(child, cleanEl, false);
        }
        targetParent.appendChild(cleanEl);
        continue;
      }

      if (tag === 'SPAN') {
        const safeClasses = Array.from(child.classList).filter((c) => SAFE_SPAN_CLASSES.has(c));
        // The two unclassed spans inside nuclide-az are the stacked A and Z rows.
        if (safeClasses.length > 0 || targetParent.classList.contains('nuclide-az')) {
          const cleanSpan = document.createElement('span');
          if (safeClasses.length) cleanSpan.className = safeClasses.join(' ');
          walkAndAppend(child, cleanSpan, false);
          targetParent.appendChild(cleanSpan);
        } else {
          walkAndAppend(child, targetParent, false);
        }
        continue;
      }

      if (BLOCK_BREAK_TAGS.has(tag)) {
        if (!isRootChild || targetParent.childNodes.length > 0) {
          const prev = targetParent.lastChild;
          if (!prev || prev.nodeName !== 'BR') {
            targetParent.appendChild(document.createElement('br'));
          }
        }
        walkAndAppend(child, targetParent, false);
        continue;
      }

      // Unwrap any other element to its safe inline contents
      walkAndAppend(child, targetParent, false);
    }
  }

  walkAndAppend(parsed.body, container, true);

  // Trim trailing <br> artifacts produced by contenteditable
  while (container.lastChild && container.lastChild.nodeName === 'BR') {
    container.removeChild(container.lastChild);
  }

  const sanitized = container.innerHTML;
  return sanitized.length > MAX_BLOCK_HTML_LENGTH
    ? sanitized.slice(0, MAX_BLOCK_HTML_LENGTH)
    : sanitized;
}

/* ==========================================================================
   Deterministic Editable Block Discovery & Hydration
   ========================================================================== */

const SINGLE_LINE_SELECTOR = [
  'h1',
  'h2',
  'h3',
  'h4',
  '.slide-kicker',
  '.slide-panel-label',
  '.slide-fact-value',
  '.slide-fact-label',
  '.criteria-heading',
  '.definition-callout-label',
  '.gallery-card-title',
  '.gallery-symbol',
].join(', ');

const BLOCK_CANDIDATE_SELECTOR = [
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'li',
  'th',
  'td',
  'figcaption',
  '.slide-kicker',
  '.slide-panel-label',
  '.slide-fact-value',
  '.slide-fact-label',
  '.criteria-heading',
  '.definition-callout-label',
  '.gallery-card-title',
  '.gallery-symbol',
].join(', ');

const LEAF_LABEL_CANDIDATE_SELECTOR = 'div, strong, span, label, dt, dd, blockquote';

const NON_EDITABLE_SPAN_OR_DECORATION_SELECTOR = [
  '.nuclide',
  '.nuclide-az',
  '.nuclide-sym',
  '.criteria-bullet',
].join(', ');

const NON_EDITABLE_ANCESTOR_SELECTOR = [
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'svg',
  'iframe',
  'template',
  '.reveal-ghost-btn',
  '.reveal-ghost-li',
  '.slide-counter-top',
  '.lesson-footer-nav',
  '.reflection-status',
  '[data-reflection-status]',
  '[data-ab-status]',
  '.mini-quiz-note',
  '.activity-feedback',
  '.sim-slot-card',
  '.sim-slot-shell',
  '.f20-grid-scroll',
  '.f20-detail-panel',
  '.mcq-options',
  '.mcq-feedback',
  '.multi-quiz-shell',
  '.reflection-form',
  '.classify-shell',
  '.particle-match-shell',
  '.speller-shell',
  '.quick-check-shell',
  '.atom-sea-shell',
  '.shell-builder-shell',
  '.cosmic-timeline-shell',
  '.fusion-box-shell',
  '.star-layers-shell',
  '.extreme-conditions-shell',
  '.origins-pt-shell',
  '.abundance-chart-shell',
  '.nuclear-stability-shell',
  '.earth-crust-shell',
  '.trend-vis-shell',
  '.trend-challenge-shell',
  '.binding-curve-hud',
  '.binding-curve-presets',
  '.photo-frame-stage',
  '[data-sim-stage]',
  '[data-activity-stage]',
].join(', ');

const NON_EDITABLE_SVG_ANCESTOR_SELECTOR = [
  'button',
  'a',
  'template',
  '.reveal-ghost-btn',
  '.reveal-ghost-li',
  '.lesson-footer-nav',
  '.sim-slot-card',
  '.sim-slot-shell',
  '.f20-grid-scroll',
  '.f20-detail-panel',
  '.mcq-options',
  '.mcq-feedback',
  '.multi-quiz-shell',
  '.reflection-form',
  '.classify-shell',
  '.particle-match-shell',
  '.speller-shell',
  '.quick-check-shell',
  '.atom-sea-shell',
  '.shell-builder-shell',
  '.cosmic-timeline-shell',
  '.fusion-box-shell',
  '.star-layers-shell',
  '.extreme-conditions-shell',
  '.origins-pt-shell',
  '.abundance-chart-shell',
  '.nuclear-stability-shell',
  '.earth-crust-shell',
  '.trend-vis-shell',
  '.trend-challenge-shell',
  '.binding-curve-svg',
  '.photo-frame-stage',
  '[data-sim-stage]',
  '[data-activity-stage]',
].join(', ');

const INTERACTIVE_DESCENDANT_SELECTOR = 'button, a, input, select, textarea, svg, iframe';

function hasDirectNonWhitespaceText(el) {
  return Array.from(el.childNodes).some(
    (node) => node.nodeType === Node.TEXT_NODE && (node.textContent || '').trim().length > 0
  );
}

function resolveEditableTarget(el, slide) {
  if (el.closest(NON_EDITABLE_ANCESTOR_SELECTOR) && !el.matches('.mini-quiz-opt, .mcq-option')) return null;

  // On interactive activity slides, restrict edits to static headers, callouts, summary cards, quiz stems, and option buttons
  if (slide.classList.contains('activity-card')) {
    const insideStaticAllowedRegion = el.closest(
      '.slide-header-meta, .activity-header, .definition-callout, .activity-title, .activity-prompt, .key-ideas-list, .reflection-label, .mini-quiz-stem, .mini-quiz-opt, .mcq-option'
    );
    if (!insideStaticAllowedRegion) return null;
  }

  // For criteria list items with bullet span, target the inner text span directly
  if (el.tagName === 'LI' && el.querySelector(':scope > .criteria-bullet')) {
    const textSpan = Array.from(el.children).find(
      (child) => child.tagName === 'SPAN' && !child.classList.contains('criteria-bullet')
    );
    if (!textSpan) return null;
    if (textSpan.querySelector(INTERACTIVE_DESCENDANT_SELECTOR)) return null;
    return textSpan;
  }

  // For list items wrapping prose in a single <span> child (e.g. Key Ideas cards), target that <span>
  if (
    el.tagName === 'LI' &&
    el.children.length === 1 &&
    el.children[0].tagName === 'SPAN' &&
    !hasDirectNonWhitespaceText(el)
  ) {
    const innerSpan = el.children[0];
    if (innerSpan.querySelector(INTERACTIVE_DESCENDANT_SELECTOR)) return null;
    return innerSpan;
  }

  if (el.querySelector(INTERACTIVE_DESCENDANT_SELECTOR)) return null;
  return el;
}

function editableBlock(el, key, slideIdx) {
  const rawOriginalHtml = el.innerHTML;
  const baselineHtml = sanitizeEditableHtml(rawOriginalHtml);
  const isKeyIdeasOrReflection =
    el.closest('.key-ideas-list') !== null || el.classList.contains('reflection-label');
  const isCompactDivHeading =
    el.tagName === 'DIV' &&
    (Boolean(el.style.fontWeight) || (el.textContent || '').trim().length < 100);
  const singleLine =
    !isKeyIdeasOrReflection &&
    (el.matches(SINGLE_LINE_SELECTOR) ||
      el.matches('strong, span, label') ||
      isCompactDivHeading ||
      el.closest('.criteria-list') !== null);
  return { key, el, slideIdx, rawOriginalHtml, baselineHtml, singleLine };
}

function indexEditableBlocks(slides) {
  const blocks = new Map();

  slides.forEach((slide, slideIdx) => {
    // Pass 1: Semantic prose & heading blocks
    const rawMatches = Array.from(slide.querySelectorAll(BLOCK_CANDIDATE_SELECTOR));
    const pass1Targets = [];
    const seenTargets = new Set();

    rawMatches.forEach((candidate) => {
      const target = resolveEditableTarget(candidate, slide);
      if (!target || seenTargets.has(target)) return;
      seenTargets.add(target);
      pass1Targets.push(target);
    });

    // Exclude outer semantic blocks that wrap another matched semantic target (e.g. td wrapping p)
    const pass1LeafTargets = pass1Targets.filter(
      (target) => !pass1Targets.some((other) => other !== target && target.contains(other))
    );

    // Pass 2: Static leaf labels built with div, strong, span, etc. (outside Pass 1 blocks & widgets)
    const pass2Candidates = Array.from(slide.querySelectorAll(LEAF_LABEL_CANDIDATE_SELECTOR));
    const pass2Accepted = [];

    pass2Candidates.forEach((candidate) => {
      if (candidate.closest(NON_EDITABLE_SPAN_OR_DECORATION_SELECTOR)) return;
      const target = resolveEditableTarget(candidate, slide);
      if (!target || seenTargets.has(target)) return;
      if (!hasDirectNonWhitespaceText(target)) return;

      // Skip if nested inside or wrapping any Pass 1 semantic target
      const touchesPass1 = pass1LeafTargets.some(
        (p1) => p1 === target || p1.contains(target) || target.contains(p1)
      );
      if (touchesPass1) return;

      // Skip if nested inside an earlier Pass 2 block (e.g. <strong> inside a direct-text <div>)
      const insideEarlierPass2 = pass2Accepted.some((p2) => p2.contains(target));
      if (insideEarlierPass2) return;

      seenTargets.add(target);
      pass2Accepted.push(target);
    });

    // Merge and preserve DOM document order within the slide
    const combinedTargets = [...pass1LeafTargets, ...pass2Accepted].sort((a, b) => {
      if (a === b) return 0;
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });

    combinedTargets.forEach((el, blockIdx) => {
      const key = `s${slideIdx}-b${blockIdx}`;
      el.dataset.editKey = key;
      blocks.set(key, editableBlock(el, key, slideIdx));
    });
  });

  return blocks;
}

function sanitizeSvgCaptionText(rawText) {
  if (typeof rawText !== 'string') return '';
  const collapsed = rawText.replace(/[\r\n\t]+/g, ' ').trim();
  return collapsed.length > MAX_SVG_CAPTION_LENGTH
    ? collapsed.slice(0, MAX_SVG_CAPTION_LENGTH)
    : collapsed;
}

function indexEditableSvgCaptions(slides) {
  const svgCaptions = new Map();

  slides.forEach((slide, slideIdx) => {
    const svgs = Array.from(slide.querySelectorAll('svg'));
    let svgIdx = 0;

    svgs.forEach((svg) => {
      if (svg.closest(NON_EDITABLE_SVG_ANCESTOR_SELECTOR)) return;
      if (slide.classList.contains('activity-card')) {
        const insideStaticHeaderOrCallout = svg.closest(
          '.slide-header-meta, .activity-header, .definition-callout'
        );
        if (!insideStaticHeaderOrCallout) return;
      }

      const textEls = Array.from(svg.querySelectorAll('text'));
      textEls.forEach((textEl) => {
        const txt = (textEl.textContent || '').trim();
        if (!txt) return;
        const isEllipsis = /^[·.•…]+$/.test(txt);
        const isCaption = txt.length >= 5 || /\s/.test(txt);
        if (isEllipsis || !isCaption) return;

        const key = `s${slideIdx}-svg${svgIdx}`;
        svgIdx += 1;
        textEl.dataset.editSvgKey = key;
        svgCaptions.set(key, {
          key,
          el: textEl,
          slideIdx,
          baselineText: sanitizeSvgCaptionText(txt),
        });
      });
    });
  });

  return svgCaptions;
}

function indexStableOverrides(slides) {
  const blocks = new Map();
  const svgCaptions = new Map();
  const legacyKeys = new Map();
  const keys = new Set();

  slides.forEach((slide, slideIdx) => {
    const slideId = slide.dataset.slideId;
    slide.querySelectorAll('[data-edit-id]').forEach((el) => {
      const key = `${slideId}:${el.dataset.editId}`;
      if (!slideId || !el.dataset.editId || keys.has(key)) {
        throw new Error(`Missing or duplicate slide editor ID: ${key}`);
      }
      keys.add(key);
      if (el.matches('svg text')) {
        el.dataset.editSvgKey = key;
        svgCaptions.set(key, { key, el, slideIdx, baselineText: sanitizeSvgCaptionText(el.textContent) });
      } else {
        if (NON_LEAF_EDIT_CONTAINER_TAGS.has(el.tagName) || el.querySelector(NON_LEAF_EDIT_DESCENDANT_SELECTOR)) {
          console.error(`Skipping unsafe non-leaf data-edit-id target "${key}" (<${el.tagName.toLowerCase()}>)`);
          return;
        }
        el.dataset.editKey = key;
        blocks.set(key, editableBlock(el, key, slideIdx));
      }
      if (el.dataset.legacyEditKey) legacyKeys.set(el.dataset.legacyEditKey, key);
    });
  });

  return { blocks, svgCaptions, legacyKeys };
}

function readLocalOverrideCache(lessonId) {
  if (!lessonId) return null;
  try {
    const raw = window.localStorage.getItem(`${OVERRIDE_CACHE_PREFIX}${lessonId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalOverrideCache(lessonId, overrideBlocks, keepEmpty) {
  if (!lessonId) return;
  try {
    if (!keepEmpty && Object.keys(overrideBlocks).length === 0) {
      window.localStorage.removeItem(`${OVERRIDE_CACHE_PREFIX}${lessonId}`);
    } else {
      window.localStorage.setItem(`${OVERRIDE_CACHE_PREFIX}${lessonId}`, JSON.stringify(overrideBlocks));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/* ==========================================================================
   Main Slideshow Edit Mode Controller
   ========================================================================== */

export function initSlideEditor({
  lessonId,
  contentId,
  legacyContentId,
  workspace,
  topBar,
  bottomBar,
  slides,
  escapeHtml,
  getCurrentSlideIndex,
  setRevealEditOverride,
  getViewMode,
  switchToSlideshowView,
}) {
  if (!lessonId || !workspace || !topBar || !slides || slides.length === 0) return null;

  let teacherStore;
  const storageId = contentId || lessonId;
  const { blocks, svgCaptions, legacyKeys } = contentId
    ? indexStableOverrides(slides)
    : { blocks: indexEditableBlocks(slides), svgCaptions: indexEditableSvgCaptions(slides) };

  function mapLegacyOverrides(legacy) {
    return Object.fromEntries(
      [...legacyKeys].filter(([key]) => typeof legacy?.[key] === 'string')
        .map(([key, stableKey]) => [stableKey, legacy[key]])
    );
  }
  const topBarRight = topBar.querySelector('.projector-topbar-right');
  if (!topBarRight) return null;

  // State
  let currentUser = null;
  let saveRevision = 0;
  let isVerifiedTeacher = false;
  let isEditMode = false;
  let isSaving = false;
  let activeBlockKey = null;
  // Currently published overrides on server (or baseline if none)
  let savedOverrides = {};
  // Working overrides while editing (key -> sanitized HTML for blocks differing from baseline)
  let workingOverrides = {};
  let hasUnsavedChanges = false;

  // Insert Edit Text button into projector topbar right
  const editToggleBtn = document.createElement('button');
  editToggleBtn.type = 'button';
  editToggleBtn.className = 'proj-btn';
  editToggleBtn.id = 'proj-edit-toggle';
  editToggleBtn.title = 'Edit slide text (Teacher sign-in required)';
  editToggleBtn.innerHTML = `
    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
    <span id="proj-edit-toggle-label">Edit Text</span>
  `;

  const viewToggleEl = topBarRight.querySelector('#proj-view-toggle');
  if (viewToggleEl) {
    topBarRight.insertBefore(editToggleBtn, viewToggleEl);
  } else {
    topBarRight.appendChild(editToggleBtn);
  }
  const editToggleLabel = editToggleBtn.querySelector('#proj-edit-toggle-label');

  // Build Docked Edit Formatting & Publish Bar directly under projector-topbar
  const editToolbar = document.createElement('div');
  editToolbar.className = 'edit-toolbar';
  editToolbar.id = 'slide-edit-toolbar';
  editToolbar.setAttribute('role', 'region');
  editToolbar.setAttribute('aria-label', 'Slide text formatting and publish toolbar');
  editToolbar.hidden = true;
  editToolbar.innerHTML = `
    <div class="edit-toolbar-group" role="group" aria-label="Text formatting">
      <button type="button" class="edit-fmt-btn" data-fmt="bold" title="Bold (Ctrl+B)" aria-pressed="false"><strong>B</strong></button>
      <button type="button" class="edit-fmt-btn" data-fmt="italic" title="Italic (Ctrl+I)" aria-pressed="false"><em>I</em></button>
      <button type="button" class="edit-fmt-btn" data-fmt="subscript" title="Subscript (e.g. H2O)" aria-pressed="false">X<sub>2</sub></button>
      <button type="button" class="edit-fmt-btn" data-fmt="superscript" title="Superscript (e.g. Mg2+)" aria-pressed="false">X<sup>2</sup></button>
      <button type="button" class="edit-fmt-btn edit-fmt-clear" data-fmt="removeFormat" title="Clear formatting on selection">Clear</button>
    </div>

    <div class="edit-toolbar-status" id="edit-status-wrap" aria-live="polite">
      <span class="edit-status-text" id="edit-status-text">Click any outlined text to edit</span>
    </div>

    <div class="edit-toolbar-actions">
      <button type="button" class="proj-btn" id="edit-revert-block-btn" disabled title="Restore selected text block to original lesson copy">Revert Block</button>
      <button type="button" class="proj-btn" id="edit-reset-slide-btn" title="Restore all text on this slide to original lesson copy">Reset Slide</button>
      <button type="button" class="proj-btn proj-btn-accent" id="edit-save-btn" disabled title="Publish edits to live website">Save to Site</button>
      <button type="button" class="proj-btn" id="edit-signout-btn" title="Sign out of teacher account">Sign Out</button>
      <button type="button" class="proj-btn" id="edit-done-btn" title="Exit Edit Mode">Done</button>
    </div>
  `;

  const fmtButtons = Array.from(editToolbar.querySelectorAll('[data-fmt]'));
  const statusTextEl = editToolbar.querySelector('#edit-status-text');
  const revertBlockBtn = editToolbar.querySelector('#edit-revert-block-btn');
  const resetSlideBtn = editToolbar.querySelector('#edit-reset-slide-btn');
  const saveBtn = editToolbar.querySelector('#edit-save-btn');
  const signOutBtn = editToolbar.querySelector('#edit-signout-btn');
  const doneBtn = editToolbar.querySelector('#edit-done-btn');

  // Helper: sync slide title & pagination tooltip when main heading changes
  function syncSlideTitleFromDom(slideIdx) {
    const slide = slides[slideIdx];
    if (!slide) return;
    const heading = slide.querySelector('h1, h2, h3');
    const titleText = heading?.textContent?.trim();
    if (titleText) {
      slide.dataset.slideTitle = titleText;
      const btn = bottomBar?.querySelector(`.slide-num-btn[data-slide-idx="${slideIdx}"]`);
      if (btn) btn.title = titleText;
    }
  }

  function applyOverridesMap(overrideMap) {
    const touchedSlides = new Set();
    blocks.forEach((meta, key) => {
      const hasOverride = overrideMap && typeof overrideMap[key] === 'string';
      const nextHtml = hasOverride
        ? sanitizeEditableHtml(overrideMap[key])
        : meta.rawOriginalHtml;
      if (meta.el.innerHTML !== nextHtml) {
        meta.el.innerHTML = nextHtml;
        touchedSlides.add(meta.slideIdx);
      }
    });
    svgCaptions.forEach((meta, key) => {
      const nextText =
        overrideMap && typeof overrideMap[key] === 'string'
          ? sanitizeSvgCaptionText(overrideMap[key])
          : meta.baselineText;
      if ((meta.el.textContent || '').trim() !== nextText) {
        meta.el.textContent = nextText;
      }
    });
    touchedSlides.forEach((sIdx) => syncSlideTitleFromDom(sIdx));
  }

  function computeWorkingDiffFromDom() {
    const diff = {};
    blocks.forEach((meta, key) => {
      const currentClean = sanitizeEditableHtml(meta.el.innerHTML);
      if (currentClean !== meta.baselineHtml) {
        diff[key] = currentClean;
      }
    });
    svgCaptions.forEach((meta, key) => {
      const currentClean = sanitizeSvgCaptionText(meta.el.textContent || '');
      if (currentClean !== meta.baselineText) {
        diff[key] = currentClean;
      }
    });
    return diff;
  }

  function mapsEqual(a, b) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => a[k] === b[k]);
  }

  function setStatus(message, tone = 'neutral') {
    if (!statusTextEl) return;
    statusTextEl.textContent = message;
    statusTextEl.dataset.tone = tone;
  }

  function updateToolbarControls() {
    workingOverrides = computeWorkingDiffFromDom();
    hasUnsavedChanges = !mapsEqual(workingOverrides, savedOverrides);

    if (saveBtn) {
      saveBtn.disabled = isSaving || !hasUnsavedChanges;
      saveBtn.textContent = isSaving ? 'Saving…' : 'Save to Site';
    }

    if (revertBlockBtn) {
      let canRevert = false;
      if (activeBlockKey) {
        const htmlMeta = blocks.get(activeBlockKey);
        const svgMeta = svgCaptions.get(activeBlockKey);
        if (htmlMeta) {
          canRevert = sanitizeEditableHtml(htmlMeta.el.innerHTML) !== htmlMeta.baselineHtml;
        } else if (svgMeta) {
          canRevert =
            sanitizeSvgCaptionText(svgMeta.el.textContent || '') !== svgMeta.baselineText;
        }
      }
      revertBlockBtn.disabled = !canRevert;
    }

    if (resetSlideBtn) {
      const slideIdx = getCurrentSlideIndex();
      let slideModified = false;
      blocks.forEach((meta) => {
        if (meta.slideIdx === slideIdx) {
          if (sanitizeEditableHtml(meta.el.innerHTML) !== meta.baselineHtml) {
            slideModified = true;
          }
        }
      });
      svgCaptions.forEach((meta) => {
        if (meta.slideIdx === slideIdx) {
          if (sanitizeSvgCaptionText(meta.el.textContent || '') !== meta.baselineText) {
            slideModified = true;
          }
        }
      });
      resetSlideBtn.disabled = !slideModified;
    }

    if (!isSaving && isEditMode) {
      if (hasUnsavedChanges) {
        setStatus('Unsaved changes — click Save to Site to publish', 'dirty');
      } else {
        setStatus('All changes published to live site', 'saved');
      }
    }
  }

  function updateFormattingButtonStates() {
    if (!isEditMode) return;
    fmtButtons.forEach((btn) => {
      const cmd = btn.dataset.fmt;
      if (!cmd || cmd === 'removeFormat') return;
      try {
        const active = document.queryCommandState(cmd);
        btn.classList.toggle('is-active', Boolean(active));
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      } catch {
        btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', 'false');
      }
    });
  }

  // Auth verification (checks verified email + optional admins collection)
  async function verifyTeacherAccount(user) {
    if (!user || !user.emailVerified) return false;
    if (user.email?.toLowerCase() === AUTHORIZED_TEACHER_EMAIL) return true;
    try {
      const { getDoc, doc, db } = teacherStore;
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      return adminSnap.exists();
    } catch {
      return false;
    }
  }

  async function loadTeacherStore() {
    if (teacherStore) return;
    ({ default: teacherStore } = await import('./firebase-store.js'));
    const { auth, onAuthStateChanged } = teacherStore;
    await auth.authStateReady();
    currentUser = auth.currentUser;
    isVerifiedTeacher = await verifyTeacherAccount(currentUser);
    onAuthStateChanged(auth, async (user) => {
      currentUser = user;
      const verified = await verifyTeacherAccount(user);
      if (currentUser !== user) return;
      isVerifiedTeacher = verified;
      if (!verified && isEditMode) exitEditMode(true);
    });
  }

  // Load saved overrides immediately from cache, then sync from Firestore
  const cached = readLocalOverrideCache(storageId)
    ?? (legacyContentId ? mapLegacyOverrides(readLocalOverrideCache(legacyContentId)) : null);
  if (cached) {
    savedOverrides = cached;
    workingOverrides = { ...cached };
    applyOverridesMap(savedOverrides);
  }

  async function hydrateFromFirestore() {
    const revision = saveRevision;
    try {
      const { readPublishedOverrides } = await import('./published-overrides.js');
      let remoteBlocks = await readPublishedOverrides(storageId);
      if (remoteBlocks === null && legacyContentId) {
        remoteBlocks = mapLegacyOverrides(await readPublishedOverrides(legacyContentId));
      }
      if (isEditMode || isSaving || revision !== saveRevision) return;

      const cleanRemote = {};
      Object.entries(remoteBlocks || {}).forEach(([key, val]) => {
        if (typeof val !== 'string') return;
        if (blocks.has(key)) {
          const sanitized = sanitizeEditableHtml(val);
          if (sanitized !== blocks.get(key).baselineHtml) cleanRemote[key] = sanitized;
        } else if (svgCaptions.has(key)) {
          const sanitized = sanitizeSvgCaptionText(val);
          if (sanitized && sanitized !== svgCaptions.get(key).baselineText) cleanRemote[key] = sanitized;
        }
      });

      savedOverrides = cleanRemote;
      writeLocalOverrideCache(storageId, savedOverrides, Boolean(legacyContentId));
      if (!isEditMode || !hasUnsavedChanges) {
        workingOverrides = { ...savedOverrides };
        applyOverridesMap(savedOverrides);
        updateToolbarControls();
      }
    } catch (error) {
      console.warn('Published slide corrections are unavailable', error);
    }
  }

  const publishedOverridesReady = hydrateFromFirestore();

  /* ========================================================================
     Modals: Teacher Sign-In Modal & Unsaved Changes Confirmation Modal
     ======================================================================== */

  function ensureAuthModal() {
    let modal = document.getElementById('teacher-auth-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'teacher-auth-modal';
    modal.className = 'modal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'teacher-auth-title');
    modal.innerHTML = `
      <div class="modal-dialog modal-dialog-narrow">
        <div class="modal-header">
          <div>
            <h2 id="teacher-auth-title">Teacher Edit Access</h2>
            <p class="meta-line">Sign in to edit and publish slide text to the live website.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="teacher-auth-close">Close</button>
        </div>
        <div class="modal-body">
          <p class="lead-text" style="font-size: 0.95rem;">
            Published slide text updates appear for all students opening the website or Compass links.
            Only the authorized teacher Google account can make and save edits.
          </p>
          <div class="edit-auth-feedback" id="teacher-auth-feedback" hidden></div>
          <div class="edit-auth-actions">
            <button type="button" class="btn btn-primary" id="teacher-google-signin-btn">
              Sign in with Google
            </button>
            <button type="button" class="btn btn-secondary" id="teacher-modal-signout-btn" hidden>
              Sign out
            </button>
          </div>
        </div>
      </div>
    `;
    workspace.appendChild(modal);

    const closeBtn = modal.querySelector('#teacher-auth-close');
    const signInBtn = modal.querySelector('#teacher-google-signin-btn');
    const modalSignOutBtn = modal.querySelector('#teacher-modal-signout-btn');
    const feedbackEl = modal.querySelector('#teacher-auth-feedback');

    function closeAuthModal() {
      modal.classList.remove('is-open');
    }

    closeBtn?.addEventListener('click', closeAuthModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAuthModal();
    });

    signInBtn?.addEventListener('click', async () => {
      if (feedbackEl) {
        feedbackEl.hidden = true;
        feedbackEl.textContent = '';
      }
      signInBtn.disabled = true;
      signInBtn.textContent = 'Signing in…';
      try {
        const { auth, GoogleAuthProvider, signInWithPopup } = teacherStore;
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const cred = await signInWithPopup(auth, provider);
        const ok = await verifyTeacherAccount(cred.user);
        if (ok) {
          isVerifiedTeacher = true;
          closeAuthModal();
          enterEditMode();
        } else {
          isVerifiedTeacher = false;
          if (feedbackEl) {
            feedbackEl.hidden = false;
            feedbackEl.textContent = `Signed in as ${cred.user.email || 'this account'}, which does not have teacher editing permissions.`;
          }
          if (modalSignOutBtn) modalSignOutBtn.hidden = false;
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.message.includes('popup-closed-by-user')
            ? 'Sign-in window was closed before completing.'
            : 'Unable to sign in with Google. Please allow popups and try again.';
        if (feedbackEl) {
          feedbackEl.hidden = false;
          feedbackEl.textContent = msg;
        }
      } finally {
        signInBtn.disabled = false;
        signInBtn.textContent = 'Sign in with Google';
      }
    });

    modalSignOutBtn?.addEventListener('click', async () => {
      await teacherStore.signOut(teacherStore.auth);
      isVerifiedTeacher = false;
      modalSignOutBtn.hidden = true;
      if (feedbackEl) {
        feedbackEl.hidden = false;
        feedbackEl.textContent = 'Signed out. You can sign in with another Google account.';
      }
    });

    return modal;
  }

  function openAuthModal() {
    const modal = ensureAuthModal();
    const feedbackEl = modal.querySelector('#teacher-auth-feedback');
    const modalSignOutBtn = modal.querySelector('#teacher-modal-signout-btn');
    if (currentUser && !isVerifiedTeacher) {
      if (feedbackEl) {
        feedbackEl.hidden = false;
        feedbackEl.textContent = `Currently signed in as ${currentUser.email || 'unknown account'}, which is not an authorized teacher account.`;
      }
      if (modalSignOutBtn) modalSignOutBtn.hidden = false;
    } else {
      if (feedbackEl) {
        feedbackEl.hidden = true;
        feedbackEl.textContent = '';
      }
      if (modalSignOutBtn) modalSignOutBtn.hidden = true;
    }
    modal.classList.add('is-open');
  }

  function ensureUnsavedModal() {
    let modal = document.getElementById('edit-unsaved-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'edit-unsaved-modal';
    modal.className = 'modal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'edit-unsaved-title');
    modal.innerHTML = `
      <div class="modal-dialog modal-dialog-narrow">
        <div class="modal-header">
          <div>
            <h2 id="edit-unsaved-title">Unsaved Slide Edits</h2>
            <p class="meta-line">You have text edits that have not been saved to the live site yet.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="edit-unsaved-cancel">Keep Editing</button>
        </div>
        <div class="modal-body">
          <div class="edit-auth-actions">
            <button type="button" class="btn btn-primary" id="edit-unsaved-save">Save &amp; Exit</button>
            <button type="button" class="btn btn-danger-outline" id="edit-unsaved-discard">Discard Changes</button>
          </div>
        </div>
      </div>
    `;
    workspace.appendChild(modal);

    modal.querySelector('#edit-unsaved-cancel')?.addEventListener('click', () => {
      modal.classList.remove('is-open');
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('is-open');
    });
    modal.querySelector('#edit-unsaved-save')?.addEventListener('click', async () => {
      const ok = await saveToFirestore();
      if (ok) {
        modal.classList.remove('is-open');
        exitEditMode(true);
      }
    });
    modal.querySelector('#edit-unsaved-discard')?.addEventListener('click', () => {
      modal.classList.remove('is-open');
      applyOverridesMap(savedOverrides);
      workingOverrides = { ...savedOverrides };
      exitEditMode(true);
    });

    return modal;
  }

  let activeSvgMeta = null;

  function ensureSvgCaptionModal() {
    let modal = document.getElementById('svg-caption-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'svg-caption-modal';
    modal.className = 'modal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'svg-caption-modal-title');
    modal.innerHTML = `
      <div class="modal-dialog modal-dialog-narrow">
        <div class="modal-header">
          <div>
            <h2 id="svg-caption-modal-title">Edit Diagram Caption</h2>
            <p class="meta-line">Update the plain-text label inside this diagram.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="svg-caption-close">Cancel</button>
        </div>
        <form class="modal-body" id="svg-caption-form">
          <label class="svg-caption-label" for="svg-caption-input">Caption text</label>
          <input
            type="text"
            id="svg-caption-input"
            class="svg-caption-input"
            maxlength="${MAX_SVG_CAPTION_LENGTH}"
            autocomplete="off"
          />
          <p class="svg-caption-baseline" id="svg-caption-baseline"></p>
          <div class="edit-auth-feedback" id="svg-caption-error" hidden></div>
          <div class="edit-auth-actions">
            <button type="submit" class="btn btn-primary" id="svg-caption-apply">Apply</button>
            <button type="button" class="btn btn-secondary" id="svg-caption-reset">Reset to Original</button>
          </div>
        </form>
      </div>
    `;
    workspace.appendChild(modal);

    const formEl = modal.querySelector('#svg-caption-form');
    const inputEl = modal.querySelector('#svg-caption-input');
    const errorEl = modal.querySelector('#svg-caption-error');
    const closeBtn = modal.querySelector('#svg-caption-close');
    const resetBtn = modal.querySelector('#svg-caption-reset');

    function closeSvgModal() {
      modal.classList.remove('is-open');
      activeSvgMeta = null;
    }

    closeBtn?.addEventListener('click', closeSvgModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeSvgModal();
    });
    modal.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSvgModal();
      }
    });

    formEl?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!activeSvgMeta) return;
      const nextText = sanitizeSvgCaptionText(inputEl?.value || '');
      if (!nextText) {
        if (errorEl) {
          errorEl.hidden = false;
          errorEl.textContent = 'Caption cannot be empty—use Reset to Original to restore default text.';
        }
        return;
      }
      activeSvgMeta.el.textContent = nextText;
      closeSvgModal();
      updateToolbarControls();
    });

    resetBtn?.addEventListener('click', () => {
      if (!activeSvgMeta) return;
      activeSvgMeta.el.textContent = activeSvgMeta.baselineText;
      closeSvgModal();
      updateToolbarControls();
    });

    return modal;
  }

  function openSvgCaptionModal(meta) {
    if (!isEditMode) return;
    activeSvgMeta = meta;
    activeBlockKey = meta.key;
    blocks.forEach((other) => other.el.classList.remove('is-editing-focused'));
    svgCaptions.forEach((other) => other.el.classList.remove('is-editing-svg-focused'));
    meta.el.classList.add('is-editing-svg-focused');
    updateToolbarControls();

    const modal = ensureSvgCaptionModal();
    const inputEl = modal.querySelector('#svg-caption-input');
    const baselineEl = modal.querySelector('#svg-caption-baseline');
    const errorEl = modal.querySelector('#svg-caption-error');

    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }
    if (inputEl) {
      inputEl.value = sanitizeSvgCaptionText(meta.el.textContent || '');
    }
    if (baselineEl) {
      baselineEl.textContent = `Original: ${meta.baselineText}`;
    }

    modal.classList.add('is-open');
    window.setTimeout(() => {
      inputEl?.focus();
      inputEl?.select();
    }, 20);
  }

  /* ========================================================================
     Save / Reset / Enter / Exit Edit Mode
     ======================================================================== */

  async function saveToFirestore() {
    const { auth, db, doc, deleteDoc, setDoc, serverTimestamp } = teacherStore;
    if (!isVerifiedTeacher || !auth.currentUser) {
      openAuthModal();
      return false;
    }

    const diff = computeWorkingDiffFromDom();
    const diffKeys = Object.keys(diff);
    if (diffKeys.length > MAX_OVERRIDE_BLOCKS) {
      setStatus(`Too many edited blocks (${diffKeys.length}/${MAX_OVERRIDE_BLOCKS}).`, 'error');
      return false;
    }

    saveRevision += 1;
    isSaving = true;
    updateToolbarControls();
    setStatus('Saving to live website…', 'saving');

    const docPath = `lessonOverrides/${storageId}`;
    const docRef = doc(db, docPath);

    try {
      if (diffKeys.length === 0 && !legacyContentId) {
        await deleteDoc(docRef);
        savedOverrides = {};
      } else {
        await setDoc(docRef, {
          lessonId: storageId,
          blocks: diff,
          updatedBy: auth.currentUser.email || AUTHORIZED_TEACHER_EMAIL,
          updatedAt: serverTimestamp(),
        });
        savedOverrides = diff;
      }

      workingOverrides = { ...savedOverrides };
      writeLocalOverrideCache(storageId, savedOverrides, Boolean(legacyContentId));
      hasUnsavedChanges = false;
      isSaving = false;
      updateToolbarControls();
      setStatus('Saved to live website', 'saved');
      return true;
    } catch (error) {
      isSaving = false;
      updateToolbarControls();
      setStatus('Save failed — check teacher sign-in or network', 'error');
      handleFirestoreError(auth, error, OperationType.WRITE, docPath);
      return false;
    }
  }

  function enterEditMode() {
    if (!isVerifiedTeacher) {
      openAuthModal();
      return;
    }
    if (getViewMode && getViewMode() !== 'slideshow' && switchToSlideshowView) {
      switchToSlideshowView();
    }

    if (!editToolbar.isConnected) topBar.insertAdjacentElement('afterend', editToolbar);
    isEditMode = true;
    document.body.classList.add('is-slide-edit-mode');
    editToolbar.hidden = false;
    editToggleBtn.classList.add('is-active', 'proj-btn-accent');
    if (editToggleLabel) editToggleLabel.textContent = 'Editing';

    blocks.forEach((meta) => {
      if (meta.el.tagName === 'LABEL' && meta.el.hasAttribute('for')) {
        meta.el.dataset.savedFor = meta.el.getAttribute('for') || '';
        meta.el.removeAttribute('for');
      }
      meta.el.setAttribute('contenteditable', 'true');
      meta.el.setAttribute('spellcheck', 'true');
      meta.el.classList.add('is-editable-block');
    });
    svgCaptions.forEach((meta) => {
      meta.el.classList.add('is-editable-svg-caption');
      meta.el.setAttribute('tabindex', '0');
    });

    setRevealEditOverride(true);
    updateToolbarControls();
    setStatus('Click any outlined text or diagram caption to edit', 'neutral');
  }

  function exitEditMode(force = false) {
    if (!force && hasUnsavedChanges) {
      const modal = ensureUnsavedModal();
      modal.classList.add('is-open');
      return;
    }

    isEditMode = false;
    activeBlockKey = null;
    document.body.classList.remove('is-slide-edit-mode');
    editToolbar.hidden = true;
    editToggleBtn.classList.remove('is-active', 'proj-btn-accent');
    if (editToggleLabel) editToggleLabel.textContent = 'Edit Text';

    blocks.forEach((meta) => {
      if (meta.el.tagName === 'LABEL' && meta.el.dataset.savedFor !== undefined) {
        meta.el.setAttribute('for', meta.el.dataset.savedFor);
        delete meta.el.dataset.savedFor;
      }
      meta.el.removeAttribute('contenteditable');
      meta.el.removeAttribute('spellcheck');
      meta.el.classList.remove('is-editable-block', 'is-editing-focused');
      // Preserve exact authored HTML when unedited; sanitize only active overrides
      const clean = sanitizeEditableHtml(meta.el.innerHTML);
      const targetHtml = clean === meta.baselineHtml ? meta.rawOriginalHtml : clean;
      if (meta.el.innerHTML !== targetHtml) meta.el.innerHTML = targetHtml;
      syncSlideTitleFromDom(meta.slideIdx);
    });
    svgCaptions.forEach((meta) => {
      meta.el.classList.remove('is-editable-svg-caption', 'is-editing-svg-focused');
      meta.el.removeAttribute('tabindex');
    });

    setRevealEditOverride(false);
  }

  /* ========================================================================
     Inline ContentEditable Listeners & Formatting Commands
     ======================================================================== */

  blocks.forEach((meta, key) => {
    const { el, slideIdx, singleLine } = meta;

    el.addEventListener('focus', () => {
      if (!isEditMode) return;
      activeBlockKey = key;
      blocks.forEach((other) => other.el.classList.remove('is-editing-focused'));
      svgCaptions.forEach((other) => other.el.classList.remove('is-editing-svg-focused'));
      el.classList.add('is-editing-focused');
      updateToolbarControls();
      updateFormattingButtonStates();
    });

    el.addEventListener('blur', () => {
      if (!isEditMode) return;
      const clean = sanitizeEditableHtml(el.innerHTML);
      const targetHtml = clean === meta.baselineHtml ? meta.rawOriginalHtml : clean;
      if (el.innerHTML !== targetHtml) el.innerHTML = targetHtml;
      syncSlideTitleFromDom(slideIdx);
      updateToolbarControls();
    });

    el.addEventListener('input', () => {
      if (!isEditMode) return;
      syncSlideTitleFromDom(slideIdx);
      updateToolbarControls();
      updateFormattingButtonStates();
    });

    el.addEventListener('keydown', (e) => {
      if (!isEditMode) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        el.blur();
        return;
      }
      if (singleLine && e.key === 'Enter') {
        e.preventDefault();
        el.blur();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'b' || lower === 'i') {
          e.preventDefault();
          document.execCommand(lower === 'b' ? 'bold' : 'italic', false);
          updateToolbarControls();
          updateFormattingButtonStates();
        }
      }
    });

    el.addEventListener('paste', (e) => {
      if (!isEditMode) return;
      e.preventDefault();
      const plain = e.clipboardData?.getData('text/plain') || '';
      const normalized = singleLine ? plain.replace(/\r?\n+/g, ' ') : plain;
      document.execCommand('insertText', false, normalized);
    });

    el.addEventListener('keyup', updateFormattingButtonStates);
    el.addEventListener('mouseup', updateFormattingButtonStates);
  });

  document.addEventListener('selectionchange', () => {
    if (isEditMode) updateFormattingButtonStates();
  });

  // Formatting toolbar buttons: mousedown preventDefault preserves text selection
  fmtButtons.forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      if (!isEditMode) return;
      const cmd = btn.dataset.fmt;
      if (!cmd) return;
      const activeMeta = activeBlockKey ? blocks.get(activeBlockKey) : null;
      if (activeMeta && document.activeElement !== activeMeta.el) {
        activeMeta.el.focus();
      }
      document.execCommand(cmd, false);
      updateToolbarControls();
      updateFormattingButtonStates();
    });
  });

  svgCaptions.forEach((meta) => {
    meta.el.addEventListener('click', (e) => {
      if (!isEditMode) return;
      e.preventDefault();
      e.stopPropagation();
      openSvgCaptionModal(meta);
    });
    meta.el.addEventListener('keydown', (e) => {
      if (!isEditMode) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openSvgCaptionModal(meta);
      }
    });
  });

  revertBlockBtn?.addEventListener('click', () => {
    if (!isEditMode || !activeBlockKey) return;
    const htmlMeta = blocks.get(activeBlockKey);
    if (htmlMeta) {
      htmlMeta.el.innerHTML = htmlMeta.rawOriginalHtml;
      syncSlideTitleFromDom(htmlMeta.slideIdx);
      updateToolbarControls();
      return;
    }
    const svgMeta = svgCaptions.get(activeBlockKey);
    if (svgMeta) {
      svgMeta.el.textContent = svgMeta.baselineText;
      updateToolbarControls();
    }
  });

  resetSlideBtn?.addEventListener('click', () => {
    if (!isEditMode) return;
    const slideIdx = getCurrentSlideIndex();
    blocks.forEach((meta) => {
      if (meta.slideIdx === slideIdx) {
        meta.el.innerHTML = meta.rawOriginalHtml;
      }
    });
    svgCaptions.forEach((meta) => {
      if (meta.slideIdx === slideIdx) {
        meta.el.textContent = meta.baselineText;
      }
    });
    syncSlideTitleFromDom(slideIdx);
    updateToolbarControls();
  });

  saveBtn?.addEventListener('click', () => {
    saveToFirestore().catch(() => {
      // Error surfaced cleanly via status indicator and console
    });
  });

  signOutBtn?.addEventListener('click', async () => {
    if (hasUnsavedChanges) {
      const modal = ensureUnsavedModal();
      modal.classList.add('is-open');
      return;
    }
    await teacherStore.signOut(teacherStore.auth);
    isVerifiedTeacher = false;
    exitEditMode(true);
  });

  doneBtn?.addEventListener('click', () => {
    exitEditMode(false);
  });

  editToggleBtn.addEventListener('click', async () => {
    editToggleBtn.disabled = true;
    try {
      await Promise.all([loadTeacherStore(), publishedOverridesReady]);
    } catch (error) {
      console.warn('Teacher editing is unavailable', error);
      window.alert('Teacher editing is unavailable. Check the network and try again.');
      return;
    } finally {
      editToggleBtn.disabled = false;
    }
    if (isEditMode) {
      exitEditMode(false);
    } else if (isVerifiedTeacher) {
      enterEditMode();
    } else {
      openAuthModal();
    }
  });

  workspace.addEventListener(
    'click',
    (e) => {
      if (isEditMode && (e.target.closest('.mini-quiz-opt') || e.target.closest('.mcq-option'))) {
        e.stopPropagation();
      }
    },
    true
  );

  window.addEventListener('beforeunload', (e) => {
    if (isEditMode && hasUnsavedChanges) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  return {
    isEditMode: () => isEditMode,
    exitEditMode,
    refreshControlsForSlide: () => updateToolbarControls(),
  };
}
