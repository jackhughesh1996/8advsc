/**
 * Strict validator and safe DOM builder for structured private lesson decks.
 * Prevents raw script or arbitrary HTML execution while preserving presenter fidelity.
 */

const VALID_LESSON_ID = /^[a-z0-9-]+$/;
const VALID_SLIDE_KINDS = new Set(['do-now', 'title-li-sc', 'concept', 'worked', 'exit-ticket']);
const VALID_SVG_TAGS = new Set(['rect', 'circle', 'line', 'text', 'g', 'polygon', 'path']);
const VALID_SVG_ATTRS = new Set([
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'd',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'text-anchor',
  'dominant-baseline',
  'font-size',
  'font-weight',
  'font-family',
  'opacity',
  'transform',
]);

const ALLOWED_INLINE_TAGS = new Set(['STRONG', 'B', 'EM', 'I', 'U', 'SUB', 'SUP', 'BR', 'CODE']);
const SAFE_SPAN_CLASSES = new Set([
  'nuclide',
  'nuclide-az',
  'nuclide-sym',
  'nuclide-group',
  'tabular-nums',
  'frac',
  'frac-num',
  'frac-den',
]);

export function sanitizeInlineFragment(rawHtml) {
  if (typeof rawHtml !== 'string') return '';
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<body>${rawHtml}</body>`, 'text/html');
  const out = document.createElement('div');

  function walk(src, dest) {
    for (const child of Array.from(src.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        dest.appendChild(document.createTextNode(child.textContent || ''));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toUpperCase();
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'SVG' || tag === 'IMG') {
        continue;
      }
      if (ALLOWED_INLINE_TAGS.has(tag)) {
        const clean = document.createElement(tag.toLowerCase());
        if (tag !== 'BR') walk(child, clean);
        dest.appendChild(clean);
        continue;
      }
      if (tag === 'SPAN') {
        const safeClasses = Array.from(child.classList).filter((c) => SAFE_SPAN_CLASSES.has(c));
        if (safeClasses.length > 0 || dest.classList.contains('nuclide-az')) {
          const span = document.createElement('span');
          if (safeClasses.length) span.className = safeClasses.join(' ');
          walk(child, span);
          dest.appendChild(span);
        } else {
          walk(child, dest);
        }
        continue;
      }
      walk(child, dest);
    }
  }

  walk(parsed.body, out);
  return out.innerHTML;
}

function isNonEmptyString(val, maxLen = 2000) {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

/**
 * Validate structured private lesson content before rendering.
 * @param {unknown} data
 * @returns {{ ok: true, lesson: any } | { ok: false, error: string }}
 */
export function validatePrivateLessonPayload(data) {
  if (!data || typeof data !== 'object') {
    return { ok: false, error: 'Lesson content must be an object.' };
  }
  const d = /** @type {Record<string, any>} */ (data);
  if (!VALID_LESSON_ID.test(String(d.resourceId || '')) || !VALID_LESSON_ID.test(String(d.unitId || ''))) {
    return { ok: false, error: 'Invalid unit or lesson identifier.' };
  }
  if (!isNonEmptyString(d.lessonNumber, 16) || !isNonEmptyString(d.canonicalTitle, 160)) {
    return { ok: false, error: 'Lesson number or canonical title is missing.' };
  }
  if (typeof d.summary !== 'string' || typeof d.learningIntention !== 'string') {
    return { ok: false, error: 'Lesson summary or learning intention is missing.' };
  }
  if (!Array.isArray(d.successCriteria) || d.successCriteria.length === 0 || d.successCriteria.length > 12) {
    return { ok: false, error: 'Success criteria list is missing or invalid.' };
  }
  for (const sc of d.successCriteria) {
    if (!sc || !isNonEmptyString(sc.id, 32) || !isNonEmptyString(sc.label, 80) || !isNonEmptyString(sc.text, 300)) {
      return { ok: false, error: 'Each success criterion must include id, label, and text.' };
    }
  }
  if (!Array.isArray(d.slides) || d.slides.length < 2 || d.slides.length > 40) {
    return { ok: false, error: 'Private lesson must contain at least 2 slides.' };
  }

  const seenSlideIds = new Set();
  for (let i = 0; i < d.slides.length; i += 1) {
    const slide = d.slides[i];
    if (!slide || typeof slide !== 'object') {
      return { ok: false, error: `Slide ${i + 1} is invalid.` };
    }
    if (!VALID_LESSON_ID.test(String(slide.slideId || '')) || seenSlideIds.has(slide.slideId)) {
      return { ok: false, error: `Slide ${i + 1} has a missing or duplicate slideId.` };
    }
    seenSlideIds.add(slide.slideId);
    if (!VALID_SLIDE_KINDS.has(slide.kind)) {
      return { ok: false, error: `Slide ${i + 1} has unsupported kind "${slide.kind}".` };
    }
    if (!isNonEmptyString(slide.kicker, 120) || !isNonEmptyString(slide.title, 180)) {
      return { ok: false, error: `Slide ${i + 1} is missing kicker or title.` };
    }
    if (!Array.isArray(slide.blocks) || slide.blocks.length > 20) {
      return { ok: false, error: `Slide ${i + 1} blocks must be an array.` };
    }
  }

  // Enforce required Slide 01 Do Now and Slide 02 LI/SC contract
  if (d.slides[0].kind !== 'do-now') {
    return { ok: false, error: 'Slide 01 must be a dedicated Do Now slide.' };
  }
  if (d.slides[1].kind !== 'title-li-sc') {
    return { ok: false, error: 'Slide 02 must be the Title, Learning Intention, and Success Criteria slide.' };
  }

  // Firestore cannot store an array as a direct element of another array.
  // Accept older authoring JSON and normalise table rows before publishing.
  const slides = d.slides.map((slide) => ({
    ...slide,
    blocks: slide.blocks.map((block) => {
      if (block?.type !== 'table' || !Array.isArray(block.rows)) return block;
      return {
        ...block,
        rows: block.rows.map((row) => Array.isArray(row) ? { cells: row } : row),
      };
    }),
  }));
  return { ok: true, lesson: { ...d, slides } };
}

function createInlineNode(tagName, className, htmlText) {
  const el = document.createElement(tagName);
  if (className) el.className = className;
  el.innerHTML = sanitizeInlineFragment(String(htmlText || ''));
  return el;
}

function buildSafeSvgFigure(block) {
  const spec = block.svgSpec;
  if (!spec || typeof spec !== 'object' || !Array.isArray(spec.elements)) return null;

  const figure = document.createElement('figure');
  figure.className = 'slide-panel';
  if (block.revealLabel) {
    figure.setAttribute('data-reveal-step', '');
    figure.setAttribute('data-reveal-label', String(block.revealLabel));
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', String(spec.viewBox || '0 0 560 220'));
  svg.setAttribute('role', 'img');
  if (spec.ariaLabel) svg.setAttribute('aria-label', String(spec.ariaLabel));
  svg.style.width = '100%';
  svg.style.height = 'auto';
  svg.style.maxHeight = '260px';

  for (const item of spec.elements.slice(0, 60)) {
    if (!item || !VALID_SVG_TAGS.has(item.tag)) continue;
    const node = document.createElementNS(SVG_NS, item.tag);
    const attrs = item.attrs && typeof item.attrs === 'object' ? item.attrs : {};
    for (const [k, v] of Object.entries(attrs)) {
      if (VALID_SVG_ATTRS.has(k) && (typeof v === 'string' || typeof v === 'number')) {
        node.setAttribute(k, String(v));
      }
    }
    if (item.tag === 'text' && typeof item.text === 'string') {
      node.textContent = item.text;
    }
    svg.appendChild(node);
  }

  figure.appendChild(svg);
  if (block.caption) {
    const cap = document.createElement('figcaption');
    cap.className = 'meta-line';
    cap.style.marginTop = '8px';
    cap.innerHTML = sanitizeInlineFragment(String(block.caption));
    figure.appendChild(cap);
  }
  return figure;
}

/**
 * Render a validated private lesson into `<section class="slide">` elements inside `stageEl`.
 * Returns unitMeta + lessonMeta compatible with `startPresenter()`.
 * @param {HTMLElement} stageEl
 * @param {any} validatedLesson
 * @param {{ className?: string, classTitle?: string }} [assignmentMeta]
 */
export function renderPrivateLessonToStage(stageEl, validatedLesson, assignmentMeta = {}) {
  stageEl.innerHTML = '';

  const criteria = validatedLesson.successCriteria.map((sc) => ({
    id: sc.id,
    label: sc.label,
    text: sc.text,
  }));

  const displayTitle = assignmentMeta.classTitle || validatedLesson.canonicalTitle;

  const lessonMeta = {
    id: validatedLesson.resourceId,
    number: validatedLesson.lessonNumber,
    title: displayTitle,
    canonicalTitle: validatedLesson.canonicalTitle,
    summary: validatedLesson.summary,
    successCriteria: criteria,
  };

  const unitMeta = {
    id: validatedLesson.unitId,
    title: assignmentMeta.className ? `${assignmentMeta.className} · Private Lesson` : 'Private Class Lesson',
    dir: 'elements-and-compounds',
    storageKey: `private_pilot_${validatedLesson.unitId}_v1`,
    tools: {
      periodicTable: Boolean(validatedLesson.tools?.periodicTable),
      timer: validatedLesson.tools?.timer !== false,
      slideEditor: false,
    },
    lessons: [lessonMeta],
  };

  validatedLesson.slides.forEach((slideSpec, idx) => {
    const section = document.createElement('section');
    section.className = idx === 0 ? 'slide is-active' : 'slide';
    section.dataset.slideId = slideSpec.slideId;
    section.dataset.slideTitle = slideSpec.title;
    if (Array.isArray(slideSpec.scIds) && slideSpec.scIds.length > 0) {
      section.dataset.scIds = slideSpec.scIds.join(',');
    }
    if (slideSpec.scMode === 'review') {
      section.dataset.scMode = 'review';
    }

    const headerMeta = document.createElement('div');
    headerMeta.className = 'slide-header-meta';
    headerMeta.appendChild(createInlineNode('span', 'slide-kicker', slideSpec.kicker));
    section.appendChild(headerMeta);

    const headingTag = slideSpec.kind === 'title-li-sc' ? 'h1' : 'h2';
    const headingText =
      slideSpec.kind === 'title-li-sc' && assignmentMeta.classTitle
        ? assignmentMeta.classTitle
        : slideSpec.title;
    section.appendChild(createInlineNode(headingTag, 'slide-heading', headingText));

    if (slideSpec.kind === 'title-li-sc' && assignmentMeta.classTitle && assignmentMeta.classTitle !== validatedLesson.canonicalTitle) {
      section.appendChild(
        createInlineNode('p', 'meta-line', `Canonical lesson: ${validatedLesson.canonicalTitle}`)
      );
    }

    for (const block of slideSpec.blocks) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'lead') {
        section.appendChild(createInlineNode('p', 'lead-text', block.text));
      } else if (block.type === 'callout') {
        const box = document.createElement('div');
        box.className = 'definition-callout';
        if (block.revealLabel) {
          box.setAttribute('data-reveal-step', '');
          box.setAttribute('data-reveal-label', String(block.revealLabel));
        }
        if (block.label) {
          box.appendChild(createInlineNode('div', 'definition-callout-label', block.label));
        }
        box.appendChild(createInlineNode('p', '', block.text));
        section.appendChild(box);
      } else if (block.type === 'li-sc') {
        const grid = document.createElement('div');
        grid.className = 'slide-two-col';

        const liPanel = document.createElement('div');
        liPanel.className = 'slide-panel';
        liPanel.appendChild(createInlineNode('div', 'slide-panel-label', 'Learning Intention'));
        liPanel.appendChild(createInlineNode('p', 'lead-text', validatedLesson.learningIntention));

        const scPanel = document.createElement('div');
        scPanel.className = 'slide-panel';
        scPanel.appendChild(createInlineNode('div', 'slide-panel-label', 'Success Criteria'));
        const list = document.createElement('ul');
        list.className = 'criteria-list';
        criteria.forEach((sc, cIdx) => {
          const li = document.createElement('li');
          li.setAttribute('data-reveal-step', '');
          li.setAttribute('data-reveal-label', `SC ${cIdx + 1}: ${sc.label}`);
          const bullet = document.createElement('span');
          bullet.className = 'criteria-bullet';
          bullet.setAttribute('aria-hidden', 'true');
          bullet.textContent = String(cIdx + 1);
          li.appendChild(bullet);
          li.appendChild(createInlineNode('span', '', sc.text));
          list.appendChild(li);
        });
        scPanel.appendChild(list);

        grid.appendChild(liPanel);
        grid.appendChild(scPanel);
        section.appendChild(grid);
      } else if (block.type === 'questions' && Array.isArray(block.items)) {
        const stack = document.createElement('div');
        stack.className = 'slide-stack';
        block.items.forEach((item, qIdx) => {
          const card = document.createElement('div');
          card.className = 'slide-panel';
          card.appendChild(createInlineNode('div', 'slide-panel-label', `Question ${qIdx + 1}`));
          card.appendChild(createInlineNode('p', '', item.prompt));
          const ansBox = document.createElement('div');
          ansBox.className = 'reveal-answer-box';
          ansBox.setAttribute('data-reveal-step', '');
          ansBox.setAttribute('data-reveal-label', String(item.revealLabel || `Reveal answer ${qIdx + 1}`));
          ansBox.appendChild(createInlineNode('p', '', item.answer));
          card.appendChild(ansBox);
          stack.appendChild(card);
        });
        section.appendChild(stack);
      } else if (block.type === 'panels' && Array.isArray(block.items)) {
        const grid = document.createElement('div');
        grid.className = block.items.length === 3 ? 'slide-three-col' : 'slide-two-col';
        block.items.forEach((item) => {
          const panel = document.createElement('div');
          panel.className = 'slide-panel';
          if (item.revealLabel) {
            panel.setAttribute('data-reveal-step', '');
            panel.setAttribute('data-reveal-label', String(item.revealLabel));
          }
          if (item.label) panel.appendChild(createInlineNode('div', 'slide-panel-label', item.label));
          if (item.title) panel.appendChild(createInlineNode('h3', '', item.title));
          if (item.text) panel.appendChild(createInlineNode('p', '', item.text));
          if (Array.isArray(item.list) && item.list.length > 0) {
            const ul = document.createElement('ul');
            item.list.forEach((liText) => {
              ul.appendChild(createInlineNode('li', '', liText));
            });
            panel.appendChild(ul);
          }
          grid.appendChild(panel);
        });
        section.appendChild(grid);
      } else if (block.type === 'diagram-svg') {
        const fig = buildSafeSvgFigure(block);
        if (fig) section.appendChild(fig);
      } else if (block.type === 'table' && Array.isArray(block.headers) && Array.isArray(block.rows)) {
        const wrap = document.createElement('div');
        wrap.className = 'slide-panel';
        if (block.revealLabel) {
          wrap.setAttribute('data-reveal-step', '');
          wrap.setAttribute('data-reveal-label', String(block.revealLabel));
        }
        const table = document.createElement('table');
        table.className = 'data-table';
        const thead = document.createElement('thead');
        const trH = document.createElement('tr');
        block.headers.forEach((h) => trH.appendChild(createInlineNode('th', '', h)));
        thead.appendChild(trH);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        block.rows.forEach((row) => {
          if (!Array.isArray(row?.cells)) return;
          const tr = document.createElement('tr');
          row.cells.forEach((cell) => tr.appendChild(createInlineNode('td', '', cell)));
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        section.appendChild(wrap);
      }
    }

    stageEl.appendChild(section);
  });

  return { unitMeta, lessonMeta };
}
