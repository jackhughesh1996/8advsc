# Repository Guide for AI Coding Agents

This repository hosts multi-page interactive classroom slideshow units, teacher/student class workspaces, adaptive formative assessments, and spaced practice + Science Arcade tools built with Vite and browser-native vanilla HTML/CSS/ESM JavaScript.

Whenever you generate or update lessons under `elements-and-compounds/`, deliver a coordinated package: **interactive slideshow (`topic-slug.html`)**, **South Oakleigh College LEARN lesson plan (`lesson-N-plan.html`)**, **printable double-sided A4 worksheet + teacher answer key (`lesson-N-worksheet.html`)** where requested, and a **Slide-Grounded Question Pack** in `<unit>/assets/question-bank.json`.

Deep reference specs live in:
- `docs/question-bank-contract.md` — full Sub-SC parity, item format schemas, stimuli, linter rules, and review/drift gate.
- `docs/lesson-authoring-reference.md` — external simulation slot cleanup, maths pedagogy & vinculum rules, nucleus toolkit code patterns, multi-unit registration, and slide media publishing.

---

## 1. Architecture, Stylesheets & Module Map

### 1.1 Dual Compatibility & Build Rules
- **Browser-Native ESM**: Every file in `assets/` and `<unit>/assets/` MUST run directly in browsers (GitHub Pages raw static files) AND through Vite `dist/` (`base: './'`). Never use bundler-only syntax (no bare npm specifiers or CSS imports in browser JS).
- **Multi-Page Vite Setup (`vite.config.js`)**: Reads deck, plan, and worksheet paths from `assets/course.js` and `elements-and-compounds/assets/lessons.js`. Use permanent topic filenames for decks; numbered deck URLs are compatibility redirects and must keep their historical destinations.
- **Unit Registry (`elements-and-compounds/assets/lessons.js`)**: Register each lesson in `LESSONS` with `id` (`'lesson-N'`), `number`, `status` (`'draft'` | `'published'`), `title`, `href` (`'./topic-slug.html'`), `planHref`, optional `worksheetHref`, `summary`, and structured `successCriteria` (`{ id, label, text, subCriteria: [{ id, level, levelLabel?, label, canDo, requiredModes, recommendedFormats }] }`).
  - When publishing a deck or changing a published `data-activity-id`, run `bun run generate:activity-manifest` and commit the output.
  - On published decks, add `data-published-lesson-link="lesson-N" hidden` on links to upcoming lessons so `app.js` reveals them automatically once published.

### 1.2 Modular CSS Architecture (`assets/css/`)
Pages load ONLY the stylesheet layers they actually use (all files live in `assets/css/`):
- `core.css` — design tokens, typography, buttons, shared modals, base surfaces (loaded on every page).
- `portal.css` — course home, unit hubs, `my-classes.html`, `class-lesson.html`, and teacher/student navigation chrome.
- `slideshow.css` — presenter topbar, slide stage, interactive lesson widgets, `.nuclide`, `.frac`, and staged maths frames.
- `print-docs.css` — A4 LEARN lesson plans and double-sided worksheets (`@media print` rules and student/answer-key toggles).
- `assessments.css` — formative tests, teacher Question Bank & Review Studio, and spaced practice layouts.
- `arcade.css` — Science Arcade terminal, exhibition catalogue, and game stage overlays.

Standard page CSS combinations:
- **Course Home / Unit Hub**: `core.css` + `portal.css`
- **Slideshow Decks**: `core.css` + `slideshow.css`
- **Lesson Plans & Worksheets**: `core.css` + `print-docs.css` (+ `slideshow.css` if reusing `.nuclide`/`.frac` visuals)
- **My Classes Workspace (`my-classes.html`)**: `core.css` + `portal.css` + `assessments.css` + `arcade.css`
- **Class Lesson Page (`class-lesson.html`)**: `core.css` + `portal.css` + `slideshow.css`

`elements-and-compounds/assets/styles.css` is retained solely as a 6-line `@import` compatibility aggregator for external/legacy links; new pages should link the specific `assets/css/*.css` sheets directly.

### 1.3 Modular JavaScript Map
Keep heavy controllers and views separated into focused modules and prefer dynamic `import()` for rarely used views/games:
- **Unit & Slideshow Runtime**:
  - `assets/unit-app.js` (core unit hub + slideshow presenter engine; dynamically imports `assets/slide-editor.js` and `assets/unit-hub-app.js` only when needed)
  - `elements-and-compounds/assets/app.js` (thin chemistry wrapper wiring `periodic-table-modal.js`, `ai-guide-modal.js`, and lazy `lesson-widgets.js`)
  - School logo: `./assets/images/south-oakleigh-logo.png` (`alt="South Oakleigh College logo"`, `referrerpolicy="no-referrer"`).
- **Classes Portal (`my-classes.html`)**:
  - `assets/my-classes.js` (workspace state, Firebase auth/subscriptions, lazy controller loader, event wiring)
  - View modules: `assets/my-classes-auth-views.js`, `assets/my-classes-student-views.js`, `assets/my-classes-teacher-views.js`, `assets/my-classes-admin-views.js`
  - Service caching & parallel reads: `assets/pilot-service.js` and `assets/question-bank-service.js` (preserve 30s TTL + in-flight request deduplication and cache invalidation on writes).
- **Teacher Formative Tests**:
  - `assets/formative-test-teacher-ui.js` (controller, Firestore live subscriptions, event wiring)
  - Supporting modules: `assets/formative-test-teacher-templates.js`, `assets/formative-test-teacher-editor-views.js`, `assets/formative-test-teacher-monitor-views.js`
- **Question Bank & Teacher Review Studio**:
  - `assets/question-bank-core.js` (lightweight bank loaders + pure accessors; safe for lightweight consumers without pulling the linter/materializer)
  - `assets/question-bank-engine.js` (full engine facade re-exporting core + authoring/rubric/materialization helpers)
  - `assets/question-bank-review-ui.js` (controller + state + drawer/CRUD handlers)
  - View modules: `assets/question-bank-review-coverage-views.js`, `assets/question-bank-review-preview-views.js`, `assets/question-bank-review-editor-views.js`
  - Lazy slide excerpts: `elements-and-compounds/assets/slide-grounding-index.js` (generated by `verify:question-bank`, loaded on demand only by the Review Studio).
- **Spaced Practice & Science Arcade**:
  - `assets/spaced-practice-student-ui.js` (student controller & session lifecycle)
  - View modules: `assets/spaced-practice-student-mastery-views.js`, `assets/spaced-practice-student-practice-views.js`
  - `assets/spaced-practice-teacher-ui.js` + `assets/practice-heatmap.js` (reusable teacher mastery heatmap)
  - `assets/games/registry.js` (metadata-only registry; dynamically imports each of the 9 arcade game plugins on launch via `loadArcadeGamePlugin(gameId)`).
- **Adaptive Question Engine (`worker/`)**:
  - `worker/adaptive-engine.js` (public facade used by Cloudflare Worker and client tools)
  - Cohesive sub-modules in `worker/adaptive/`: `utils.js`, `catalog.js`, `templates-foundations.js`, `templates-nuclear.js`, `templates-bonding.js`, `materialize.js`, `evaluation.js`.

---

## 2. Slideshow Page Contract (`elements-and-compounds/topic-slug.html`)

- `<body>` includes `data-lesson-id="lesson-N"`, `data-content-id="..."`, and `class="is-slideshow-mode"`.
- Topbar `.topbar-actions`: `Periodic Table` (`data-open-periodic-table`), `Lesson Plan` (`href="./lesson-N-plan.html"`), `Worksheet` (if applicable), `Prev`, `Next`.
- Wrap slides in `<main class="slideshow-workspace" id="slideshow-workspace"><div class="slideshow-stage" id="slideshow-stage">`.
- Each slide is `<section class="slide" data-slide-id="..." data-slide-title="...">` (Slide 01 adds `is-active`) with `<div class="slide-header-meta"><span class="slide-kicker">Slide 0X · ...</span></div>`.
- **Slide Structure**:
  - **Slide 01 (`data-slide-id="do-now"`)**: Only heading `"Do Now"`, 1–3 short prerequisite retrieval questions, and teacher-revealed answers (`[data-reveal-step]` in `.reveal-answer-box`). No lesson title, LI, SC, or `data-sc-ids`.
  - **Slide 02**: Lesson Title, Overview/Hook, and Learning Intention / Success Criteria (`[data-reveal-step]`), outside numbered SC sections.
  - **Slides 03+**: Set `data-sc-ids="sc-1"` (or comma-separated multi-SC lists); add `data-sc-mode="review"` on recap/concept-check/exit slides.
- **Interactive Activities**: Use `class="slide activity-card"`, `data-activity="..."`, and unique `data-activity-id="lN-..."` for `localStorage` persistence. Heavy simulations MUST use external simulation slots (`data-activity="sim-slot"`, standalone HTML in `elements-and-compounds/sims/`) and strip all prompt metadata once wired (see `docs/lesson-authoring-reference.md`).
- **Slide Editor IDs**: Place unique `data-edit-id` within each slide on **leaf text elements only** (`<h1>`–`<h4>`, `<p>`, `<li>`, inline `<span>`, `<svg> <text>`, or single-block `.book-prompt-banner` / `.l6-callout` / `.l6-contrast-card` with no child block tags). NEVER place `data-edit-id` on `<ul>`/`<ol>`, `<table>`, `.reveal-answer-box`, `.definition-callout`, `.slide-panel`, `.l6-pt-trend`, `.l6-mistake-chip`, or `<svg>` ancestor containers. Wrap prose inside flex-column containers in `<p>`, `<li>`, or `<span>`. Preserve permanent `data-slide-id`, `data-edit-id`, and `data-legacy-edit-key` mappings when renumbering or moving content.
- **Chemistry & Maths Notation**:
  - **Stacked Nuclide Notation (`A` over `Z`)**: Always use `<span class="nuclide"><span class="nuclide-az"><span>A</span><span>Z</span></span><span class="nuclide-sym">X</span></span>` (never side-by-side `<sup>`/`<sub>`).
  - **Mandatory Horizontal Vinculum**: Never use `/` or `÷` for fractions/division; always use `<span class="frac"><span class="frac-num">...</span><span class="frac-den">...</span></span>`. Inside `<svg><text>`, always use `<tspan>` (never HTML `<sub>`/`<sup>`).
  - **Gradual Release Maths**: One formula/calculation type per nominal slide using `.staged-frames` / `.staged-frame` (`I Do → We Do → You Do`) with aligned `.maths-work-row` lines, semantic variable colour spans, and no `Step 1` badges or variable-list bloat (see `docs/lesson-authoring-reference.md`).

---

## 3. LEARN Lesson Plan Contract (`lesson-N-plan.html`)

Single-page South Oakleigh College A4 LEARN format:
1. **Non-printing `.ws-toolbar`**: `Back to Lesson N`, `Unit Hub`, `Print / Save A4 PDF` (`data-print-page`).
2. **`.lp-sheet > .lp-header`**: `Lesson N — [Name]`, `[Subtitle] · Slides 01–0M`, and South Oakleigh College logo cleanly below the title.
3. **3-Column `.lp-table`**:
   - **`L` (Learning Clarity)**: Do Now (Slide 01) + Slide 02 LI/SC + concise `Sub-SC & Skill-Level Blueprint` mapping `subCriteria[]` (`L1..LK`) to SRS/Formative formats and rubric depth `K`.
   - **`E` (Explain)**, **`A` (Activities)**, **`R` (Reflect)**, **`N` (Next Steps)**: Teacher guidance citing exact, verified `Slide 0X` numbers matching the actual `<section class="slide">` order in `topic-slug.html`.

---

## 4. Printable Worksheet Contract (`lesson-N-worksheet.html`)

Reference: `elements-and-compounds/lesson-2-worksheet.html` + `assets/lesson-2-worksheet.js`.
- `<body class="worksheet-page" data-worksheet-mode="student">`
- `.ws-toolbar` with `Back to Lesson N`, `Unit Hub`, Student / Teacher Answer Key toggle (`data-ws-mode="student"|"key"`), `Periodic Table`, and `Print / Save A4 PDF`.
- Format for 1 double-sided A4 page using `.ws-sheet-front` (Name/Class/Date) and `.ws-sheet-back`.
- Pair every student blank (`.ws-student-blank`, `.ws-student-line-sm`, `.ws-writing-lines`) with its red answer-key counterpart (`.ws-key-val`, `.ws-key-paragraph`).

---

## 5. Slide-Grounded Question Pack Contract (`<unit>/assets/question-bank.json`)

Summary (see `docs/question-bank-contract.md` for full schemas and linter rules):
- Published lessons require 1-to-1 parity between `lessons.js` `subCriteria[]` (`level: 1..K`, `requiredModes`) and `question-bank.json` `microSkills[]`, 100% SC coverage, and at least one active item for each required mode (`spacedPractice` / `formative`). Violations fail builds on `published` lessons and warn on `draft` lessons.
- Every item cites `lessonId`, `scId`, `skillId`, `tier` (`1|2|3`), and `grounding: { sourceSlideIds, groundingNote }` referencing real `data-slide-id` values.
- **Format Split**: Spaced Practice defaults to constructed recall (`short_auto`, `short_clozes`, `parametric_structured`); Formative Tests add exam-authentic MCQs (`static_mcq`, `parametric_mcq`) and `written_synthesis` (`spacedPractice: false`; 3+ marks require 1–2 mark `parts[]`).
- Attach declarative `stimulus` (`particle_box`, `data_table`, `nuclide_equation`, `svg_graph`, `periodic_snippet`, `image`) whenever prompts reference visuals/tables/equations. Never leak answers in hints/placeholders or use raw `÷`.
- New AI-authored items MUST set `defaultReviewStatus: "draft"` for teacher approval in Review Studio.

---

## 6. Verification Before Finishing

Install dependencies with `bun install --frozen-lockfile` (or `npm ci`). After adding or modifying files, run:
1. `bun run verify:question-bank` — regenerates `<unit>/assets/question-bank-data.js` and `<unit>/assets/slide-grounding-index.js`, and validates slide grounding, Sub-SC parity, anti-leak rules, and 100% SC coverage.
2. `bun run lint` — ESLint across `assets/`, `elements-and-compounds/assets/`, `scripts/`, `tests/`, `worker/`, `vite.config.js`, `firestore.rules`, plus `tsc --noEmit`.
3. `bun run build` — runs `--check` verifiers (question bank, activity manifest, nucleus toolkit, media refs, worker sync) and Vite multi-page production build.
4. `bun run test` — Chromium Playwright smoke and E2E suites against both Vite `dist/` and raw static files.
