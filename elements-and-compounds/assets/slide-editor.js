/** Read-only slide correction hydration and permanent block indexing. */
const OVERRIDE_CACHE_PREFIX = 'elements_compounds_slide_overrides_v1:';
const MAX_BLOCK_HTML_LENGTH = 8000;
const MAX_SVG_CAPTION_LENGTH = 300;
/* ==========================================================================
   Strict Allowlist HTML Sanitizer (Preserves Bold, Italic, Sub/Sup, Nuclide)
   ========================================================================== */

const ALLOWED_INLINE_TAGS = new Set(['STRONG', 'B', 'EM', 'I', 'U', 'SUB', 'SUP', 'BR', 'CODE']);
const DROP_ENTIRELY_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'LINK', 'META', 'IMG']);
const SAFE_SPAN_CLASSES = new Set([
  'nuclide',
  'nuclide-az',
  'nuclide-sym',
  'nuclide-group',
  'tabular-nums',
  'l6-big-num',
  'frac',
  'frac-num',
  'frac-den',
  'var-n0',
  'var-t',
  'var-hl',
  'var-n',
  'var-out',
  'maths-blank',
]);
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
  '.frac',
  '.frac-num',
  '.frac-den',
  '.var-n0',
  '.var-t',
  '.var-hl',
  '.var-n',
  '.var-out',
  '.maths-blank',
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
      if (el.dataset.legacyEditKey) {
        el.dataset.legacyEditKey
          .split(/\s+/)
          .map((legacyKey) => legacyKey.trim())
          .filter(Boolean)
          .forEach((legacyKey) => legacyKeys.set(legacyKey, key));
      }
    });
  });

  return { blocks, svgCaptions, legacyKeys };
}

function readLocalOverrideCache(lessonId, prefix = OVERRIDE_CACHE_PREFIX) {
  if (!lessonId) return null;
  try {
    const raw = window.localStorage.getItem(`${prefix || OVERRIDE_CACHE_PREFIX}${lessonId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalOverrideCache(lessonId, overrideBlocks, keepEmpty, prefix = OVERRIDE_CACHE_PREFIX) {
  if (!lessonId) return;
  const key = `${prefix || OVERRIDE_CACHE_PREFIX}${lessonId}`;
  try {
    if (!keepEmpty && Object.keys(overrideBlocks).length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(overrideBlocks));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function initSlideEditor(options) {
  const { lessonId, contentId, legacyContentId, workspace, topBar, bottomBar, slides } = options;
  if (!lessonId || !workspace || !topBar || !slides || slides.length === 0) return null;
  const storageId = options.unitId && options.unitId !== 'elements-and-compounds'
    ? options.unitId + '_' + (contentId || lessonId)
    : contentId || lessonId;
  const { blocks, svgCaptions, legacyKeys } = contentId
    ? indexStableOverrides(slides)
    : { blocks: indexEditableBlocks(slides), svgCaptions: indexEditableSvgCaptions(slides) };

  function resolveOverridesMap(raw) {
    if (!raw || typeof raw !== 'object') return {};
    const resolved = {};
    for (const [key, val] of Object.entries(raw)) {
      if (typeof val !== 'string') continue;
      if (blocks.has(key) || svgCaptions.has(key)) {
        resolved[key] = val;
      }
    }
    if (legacyKeys) {
      for (const [legacyKey, stableKey] of legacyKeys.entries()) {
        if (typeof raw[legacyKey] === 'string' && !(stableKey in resolved)) {
          resolved[stableKey] = raw[legacyKey];
        }
      }
    }
    return resolved;
  }
  const topBarRight = topBar.querySelector('.projector-topbar-right');
  if (!topBarRight) return null;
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

  // Normalise cached and remote values through the same allowlist and known block IDs.
  function cleanOverrides(raw) {
    const clean = {};
    for (const [key, val] of Object.entries(raw || {})) {
      if (typeof val !== 'string') continue;
      if (blocks.has(key)) {
        const sanitized = sanitizeEditableHtml(val);
        if (sanitized !== blocks.get(key).baselineHtml) clean[key] = sanitized;
      } else if (svgCaptions.has(key)) {
        const sanitized = sanitizeSvgCaptionText(val);
        if (sanitized && sanitized !== svgCaptions.get(key).baselineText) clean[key] = sanitized;
      }
    }
    return clean;
  }

  const cachePrefix = options.cachePrefix || OVERRIDE_CACHE_PREFIX;
  const writeScopedOverrideCache = (id, overrideBlocks, keepEmpty) =>
    writeLocalOverrideCache(id, overrideBlocks, keepEmpty, cachePrefix);

  const rawCached = readLocalOverrideCache(storageId, cachePrefix);
  const cached = rawCached
    ? resolveOverridesMap(rawCached)
    : (legacyContentId ? resolveOverridesMap(readLocalOverrideCache(legacyContentId, cachePrefix)) : null);
  let savedOverrides = cleanOverrides(cached);
  if (cached) applyOverridesMap(savedOverrides);

  async function hydrateFromFirestore() {
    try {
      const { readPublishedOverrides } = await import('./published-overrides.js');
      let remote = await readPublishedOverrides(storageId);
      if (remote === null && legacyContentId) {
        remote = await readPublishedOverrides(legacyContentId);
      }
      savedOverrides = cleanOverrides(resolveOverridesMap(remote));
      writeScopedOverrideCache(storageId, savedOverrides, Boolean(legacyContentId));
      applyOverridesMap(savedOverrides);
    } catch (error) {
      console.warn('Published slide corrections are unavailable', error);
    }
  }

  let inlineNoticeEl = null;
  function showEditorNotice(message) {
    if (!inlineNoticeEl) {
      inlineNoticeEl = document.createElement('div');
      inlineNoticeEl.className = 'edit-toolbar';
      inlineNoticeEl.setAttribute('role', 'status');
      inlineNoticeEl.setAttribute('aria-live', 'polite');
      inlineNoticeEl.innerHTML =
        '<span class="edit-status-text" data-tone="error"></span>' +
        '<button type="button" class="proj-btn" data-dismiss-editor-notice>Dismiss</button>';
      inlineNoticeEl.querySelector('[data-dismiss-editor-notice]')?.addEventListener('click', () => {
        if (inlineNoticeEl) inlineNoticeEl.hidden = true;
      });
      topBar.insertAdjacentElement('afterend', inlineNoticeEl);
    }
    const textEl = inlineNoticeEl.querySelector('.edit-status-text');
    if (textEl) textEl.textContent = message;
    inlineNoticeEl.hidden = false;
  }

  const publishedOverridesReady = hydrateFromFirestore();
  let teacherController;
  editToggleBtn.addEventListener('click', async () => {
    editToggleBtn.disabled = true;
    if (inlineNoticeEl) inlineNoticeEl.hidden = true;
    try {
      if (!teacherController) {
        // Hydrate before taking the editable snapshot: a late public read cannot
        // overwrite an in-progress teacher edit or a successful save.
        const [{ initTeacherEditor }] = await Promise.all([
          import('./teacher-editor.js'), publishedOverridesReady,
        ]);
        teacherController = initTeacherEditor({
          ...options, storageId, blocks, svgCaptions, savedOverrides,
          editToggleBtn, editToggleLabel, applyOverridesMap, syncSlideTitleFromDom,
          sanitizeEditableHtml, sanitizeSvgCaptionText, writeLocalOverrideCache: writeScopedOverrideCache,
        });
      }
      await teacherController.toggleEdit();
    } catch (error) {
      console.warn('Teacher editing is unavailable', error);
      showEditorNotice('Teacher editing is unavailable. Check the network and try again.');
    } finally {
      editToggleBtn.disabled = false;
    }
  });

  return {
    isEditMode: () => teacherController?.isEditMode() ?? false,
    exitEditMode: (force) => teacherController?.exitEditMode(force),
    refreshControlsForSlide: () => teacherController?.refreshControlsForSlide(),
  };
}
