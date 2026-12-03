# Repository Guide for AI Coding Agents

This repository hosts a multi-page interactive classroom slideshow unit built with Vite and vanilla HTML/CSS/JavaScript under `elements-and-compounds/`. Whenever you generate or update lessons, always deliver a coordinated package: **interactive slideshow (`lesson-N.html`)**, **South Oakleigh College LEARN lesson plan (`lesson-N-plan.html`)**, and **printable double-sided A4 worksheet + teacher answer key (`lesson-N-worksheet.html`)** where requested.

---

## 1. Project Architecture & Build Rules

1. **Multi-Page Vite Setup (`vite.config.js`)**
   - `base: './'` is configured for relative asset loading.
   - **Every new HTML page** (slideshows, lesson plans, and worksheets inside `elements-and-compounds/`) MUST be added to `build.rollupOptions.input` in `vite.config.js` so `npm run build` bundles it.
2. **Unit Registry (`elements-and-compounds/assets/lessons.js`)**
   - Register every lesson in the `LESSONS` array with:
     - `id`: `'lesson-N'`
     - `number`: `N`
     - `status`: `'draft'` for authoring and teacher previews, or `'published'` when ready for students.
     - `title`: Lesson title
     - `href`: `'./lesson-N.html'`
     - `planHref`: `'./lesson-N-plan.html'` (automatically adds a **Lesson Plan** link to the Unit Hub card and the slideshow presenter topbar)
     - `worksheetHref`: `'./lesson-N-worksheet.html'` (when a worksheet exists; automatically adds a **Worksheet** link to the Unit Hub card and presenter topbar)
     - `summary`: 1–2 sentence overview
     - `successCriteria`: Array of concise success criteria strings
     - The hub enables Compass exports and includes the lesson in progress totals when its status is `'published'`. When publishing a deck or changing a published activity ID, run `bun run generate:activity-manifest` and commit the generated file. GitHub Pages serves that file directly. The build verifies that it matches the published decks and that simulation slots link to existing HTML files in `sims/`.
     - On a published deck, add `data-published-lesson-link="lesson-N" hidden` to links to an upcoming lesson. The shared app reveals the links when that lesson is published.
3. **Shared Styles & Assets**
   - Shared stylesheet: `./assets/styles.css`
   - Shared script: `<script type="module" src="./assets/app.js"></script>`
   - South Oakleigh College school logo (stored in `public/assets/aistudio/image_cbb02e44.png`): reference from inside `elements-and-compounds/*.html` as `../assets/aistudio/image_cbb02e44.png` with `alt="South Oakleigh College logo"` and `referrerpolicy="no-referrer"`.

---

## 2. Slideshow Page Contract (`elements-and-compounds/lesson-N.html`)

- `<body>` must include `data-lesson-id="lesson-N"` and `class="is-slideshow-mode"`.
- Topbar `.topbar-actions` should include `Periodic Table` (`data-open-periodic-table`), `Lesson Plan` (`href="./lesson-N-plan.html"`), `Worksheet` (if applicable), `Prev`, and `Next`.
- Wrap all slides inside `<main class="slideshow-workspace" id="slideshow-workspace"><div class="slideshow-stage" id="slideshow-stage">`.
- Each slide is `<section class="slide" data-slide-title="...">` (first slide adds `is-active`).
- Include `<div class="slide-header-meta"><span class="slide-kicker">Slide 0X · ...</span></div>` so slide numbers are explicit and easy to cross-reference in the LEARN lesson plan.
- Use `data-reveal-step` with descriptive `data-reveal-label="..."` on progressive-disclosure items (such as Success Criteria and Core Definitions).
- Interactive activities use `class="slide activity-card"`, `data-activity="..."`, and a unique `data-activity-id="lN-..."` so progress auto-saves in `localStorage`.
- **Token-Saving External Simulation Slots (`data-activity="sim-slot"`)**:
  - For heavy simulations or complex interactive visuals, do NOT write large inline Canvas/SVG simulation JS inside the lesson. Reserve a simulation slot on the slide using `data-activity="sim-slot"`, `data-activity-id="lN-sim-..."`, `data-sim-src=""` (empty until generated externally), `data-sim-title`, `data-sim-goal`, `data-sim-controls`, `data-sim-constraints`, and `data-sim-height="500px"` (with optional `<template data-sim-notes>`).
  - See `elements-and-compounds/lesson-template.html` and `elements-and-compounds/lesson-template-plan.html` for the reference pattern.
  - Standalone simulation HTML files saved inside `elements-and-compounds/sims/*.html` are automatically discovered by `vite.config.js` and mounted via `data-sim-src="./sims/filename.html"`.
  - **Mandatory Prompt Cleanup When Incorporating Simulations**: Whenever the user supplies generated simulation files (or asks you to wire simulations into a lesson), you MUST:
    1. Save clean standalone HTML files inside `elements-and-compounds/sims/` and set `data-sim-src="./sims/filename.html"`.
    2. **Remove all prompt-generation metadata** from every wired slide: delete `data-sim-goal`, `data-sim-controls`, `data-sim-constraints`, `data-sim-layout`, and any `<template data-sim-notes>` blocks. Keep only `data-activity="sim-slot"`, `data-activity-id`, `data-sim-src`, `data-sim-title`, and `data-sim-height`.
    3. **Remove placeholder / draft wording**: update `.slide-kicker` and `data-slide-title` from `"Simulation Slot ..."` or `"Pending Simulation ..."` to clean classroom labels (e.g., `Slide 03 · Interactive Simulation 1 of 4`), and ensure `.activity-prompt` instructs students how to use the simulation (never mentioning prompts or copy-pasting).
    4. Active mounted slots (`data-sim-src` populated) must never display any prompt text, prompt drawer, or `Inspect Prompt` button.
- **Slide editor IDs**: For Lesson 5, Lesson 7, and new decks with teacher editing, set a permanent `data-content-id` on the body, a unique `data-slide-id` on each slide, and a unique `data-edit-id` within that slide on **leaf text elements only** (`<h1>`–`<h4>`, `<p>`, `<li>`, inline `<span>`, `<svg> <text>`, or single-block `.book-prompt-banner` / `.l6-callout` / `.l6-contrast-card` with no child block tags). NEVER place `data-edit-id` on `<ul>`/`<ol>`, `<table>`, `.reveal-answer-box`, `.definition-callout`, `.slide-panel`, `.l6-pt-trend`, `.l6-mistake-chip`, or any `<svg>` ancestor container—and always wrap prose inside `flex-direction: column` containers in `<p>`, `<li>`, or `<span>`. Only the marked blocks are editable on such decks. Preserve existing `data-legacy-edit-key` attributes when retaining their associated content. Older decks still use positional keys; capture their existing key-to-content mapping before reordering slides or editable blocks.
- **Stacked Nuclide Notation (`A` over `Z`)**: Whenever writing nuclide notation (`ᴬ_Z X`) in slides, quizzes, lesson plans, or worksheets, NEVER place `<sup>A</sup><sub>Z</sub>X` side-by-side. Always use the shared `.nuclide` component from `styles.css` (`<span class="nuclide"><span class="nuclide-az"><span>A</span><span>Z</span></span><span class="nuclide-sym">X</span></span>`) so `A` stacks directly above `Z`, right-aligned next to `X`.

---

## 3. South Oakleigh College LEARN Lesson Plan Contract (`lesson-N-plan.html`)

Every lesson plan must follow the exact **South Oakleigh College LEARN** single-page A4 format:

1. **Non-Printing Top Toolbar** (`.ws-toolbar`):
   - `Back to Lesson N` (`./lesson-N.html`), `Unit Hub` (`./index.html`), and `Print / Save A4 PDF` (`data-print-page`).
2. **A4 Sheet Header** (`.lp-sheet > .lp-header`):
   - Title: `Lesson N — [Unit or Lesson Name]`
   - Subtitle: `[Lesson Subtitle] · Slides 01–0M`
   - School Logo: `../assets/aistudio/image_cbb02e44.png` (rendered cleanly below the title, never stretched).
3. **3-Column Bordered LEARN Table** (`.lp-table`):
   - **Column 1**: Single bold letter (`L`, `E`, `A`, `R`, `N`)
   - **Column 2**: Phase name (`Learning Clarity`, `Explain`, `Activities`, `Reflect`, `Next Steps`)
   - **Column 3**: Structured teacher guidance strictly aligned to the actual slide numbers in `lesson-N.html`:
     - **`L` — Learning Clarity**:
       - `Learning Intention`: 1 clear sentence describing what students will learn.
       - `Success Criteria`: Bulleted `"I can ..."` statements matching the lesson's Slide 01 criteria.
     - **`E` — Explain**:
       - Bulleted direct-instruction talking points citing exact slide numbers (e.g., `Slide 02`, `Slide 04`) and key definitions/models to emphasise.
     - **`A` — Activities**:
       - Bulleted student tasks citing exact slide numbers and interactive widgets, plus discussion prompts or pair/individual instructions.
     - **`R` — Reflect**:
       - Exit ticket / quick-check prompt citing the reflection/check slide and a conceptual "explain why" question.
     - **`N` — Next Steps**:
       - Brief preview linking to Lesson `N + 1` (or unit wrap-up/assessment).
4. **Slide Alignment Rule**: Never invent or copy mismatched slide numbers. Always verify every `Slide 0X` reference in `lesson-N-plan.html` against the actual `<section class="slide">` order in `lesson-N.html`.

---

## 4. Printable Worksheet & Teacher Answer Key Contract (`lesson-N-worksheet.html`)

When generating a worksheet alongside a lesson (use `elements-and-compounds/lesson-2-worksheet.html` and `elements-and-compounds/assets/lesson-2-worksheet.js` as the reference):

- `<body class="worksheet-page" data-worksheet-mode="student">`
- Include the `.ws-toolbar` with `Back to Lesson N`, `Unit Hub`, `Student Worksheet` / `Teacher Answer Key` mode toggle (`data-ws-mode="student"|"key"`), `Periodic Table`, and `Print / Save A4 PDF`.
- Format for **1 double-sided A4 page** using `.ws-sheet-front` (Page 1 of 2, with Name / Class / Date fields) and `.ws-sheet-back` (Page 2 of 2).
- Pair every student blank (`.ws-student-blank`, `.ws-student-line-sm`, `.ws-writing-lines`) with its red Teacher Answer Key counterpart (`.ws-key-val`, `.ws-key-paragraph`) so toggling to Teacher Answer Key shows complete worked answers and prints cleanly.

---

## 5. Verification Before Finishing

Install the committed dependencies with `bun install --frozen-lockfile` (Bun 1.4.5). Run `bun run playwright install chromium` once to set up the browser tests. After adding or modifying files, run:
1. `bun run lint` (TypeScript check)
2. `bun run build` (Vite multi-page production build)
3. `bun run test` (Chromium smoke tests against the production output and the raw files served by GitHub Pages)

### Shared nucleus figures and simulations

Use `elements-and-compounds/assets/nucleus-toolkit.js` for scenes that depict individual protons and neutrons. The geometry uses a reproducible schematic arrangement. Whole-nucleus dots in a decay-population graph and charge-only symbols in an electron-shell diagram serve different purposes.

A slide can use this figure with the existing nucleus styles and the `./assets/nucleus-diagrams.js` module.

```html
<div class="nucleus-reaction">
  <figure class="nucleus-model" data-protons="2" data-neutrons="2">
    <figcaption>Helium-4 · 2 protons and 2 neutrons</figcaption>
  </figure>
</div>
<script type="module" src="./assets/nucleus-diagrams.js"></script>
```

Use a reaction group with marked parent (`data-highlight="alpha"`, `"neutron"` or `"proton"`) followed by the daughter, and by the emitted helium-4 figure for alpha. The adapter derives those particles from the parent. For a simulation hosted under `sims/`, use the relative module import or the generated `NucleusToolkit` global for a single-file simulation.

```js
import { createNucleus, prepareDecay, projectNucleus, paintNucleon, sceneRadius }
  from '../assets/nucleus-toolkit.js';

const parent = createNucleus(92, 146);
const transition = prepareDecay(parent, 'alpha');
const scale = 80 / sceneRadius(parent);

function drawFrame(ctx, released) {
  const model = released ? transition.daughter : parent;
  for (const particle of projectNucleus(model, { x: 126, y: 100, scale })) {
    const highlightU = !released && transition.ids.has(particle.id) ? 1 : 0;
    paintNucleon(ctx, { ...particle, highlightU });
  }
  if (released) {
    for (const particle of projectNucleus(transition.cluster, { x: 240, y: 100, scale })) {
      paintNucleon(ctx, particle);
    }
  }
}
```

Run `npm run generate:nucleus-toolkit` after editing the shared source. For a new single-file simulation, add the generator’s marker pair and include the filename in `scripts/embed-nucleus-toolkit.js`. The build checks generated blocks. Keep named isotope decay paths grounded in evaluated isotope data such as NNDC NuDat. The toolkit models the selected transition and does not infer it from stability-band position.
