# Repository Guide for AI Coding Agents

This repository hosts a multi-page interactive classroom slideshow unit built with Vite and vanilla HTML/CSS/JavaScript under `elements-and-compounds/`. Whenever you generate or update lessons, always deliver a coordinated package: **interactive slideshow (`topic-slug.html`)**, **South Oakleigh College LEARN lesson plan (`lesson-N-plan.html`)**, **printable double-sided A4 worksheet + teacher answer key (`lesson-N-worksheet.html`)** where requested, and a **Slide-Grounded Question Pack** in `<unit>/assets/question-bank.json`.

---

## 1. Project Architecture & Build Rules

1. **Multi-Page Vite Setup (`vite.config.js`)**
   - `base: './'` is configured for relative asset loading.
   - Vite reads deck, plan and worksheet paths from the lesson registry. Use a permanent topic filename for each deck. Numbered deck URLs are compatibility redirects and must keep their historical destinations.
2. **Unit Registry (`elements-and-compounds/assets/lessons.js`)**
   - Register every lesson in the `LESSONS` array with:
     - `id`: `'lesson-N'`
     - `number`: `N`
     - `status`: `'draft'` for authoring and teacher previews, or `'published'` when ready for students.
     - `title`: Lesson title
     - `href`: `'./topic-slug.html'`
     - `planHref`: `'./lesson-N-plan.html'` (automatically adds a **Lesson Plan** link to the Unit Hub card and the slideshow presenter topbar)
     - `worksheetHref`: `'./lesson-N-worksheet.html'` (when a worksheet exists; automatically adds a **Worksheet** link to the Unit Hub card and presenter topbar)
     - `summary`: 1–2 sentence overview
     - `successCriteria`: Array of `{ id: 'sc-N', label: 'Short projector label', text: 'Full criterion statement', subCriteria: [...] }` objects (supporting legacy plain strings where not yet structured). Each `subCriteria[]` entry defines one granular assessment sub-skill and mastery level:
       - `id`: Unique kebab-case ID matching `question-bank.json` `microSkills[].skillId` 1-to-1
       - `level`: Contiguous positive integer (`1..K`) representing mastery progression for that SC (rubric depth `K` comes naturally from the number of distinct levels needed, rather than forcing 4 fixed bands on every SC)
       - `levelLabel` (optional): Custom level title; otherwise defaults dynamically to `Core` (`K=1`), `Core / Proficient` (`K=2`), `Foundational / Core / Extending` (`K=3`), or `Foundational / Core / Proficient / Extending` (`K=4`)
       - `label`: Short sub-skill label shown in checklists and Review Studio
       - `canDo`: Student-facing `"I can ..."` statement used to compose SC and test rubrics
       - `requiredModes`: `{ spacedPractice: boolean, formative: boolean }`
       - `recommendedFormats`: Suggested item kinds (e.g. `['short_auto', 'static_mcq']`)
     - The hub enables Compass exports and includes the lesson in progress totals when its status is `'published'`. When publishing a deck or changing a published activity ID, run `bun run generate:activity-manifest` and commit the generated file. GitHub Pages serves that file directly. The build verifies that it matches the published decks and that simulation slots link to existing HTML files in `sims/`.
     - On a published deck, add `data-published-lesson-link="lesson-N" hidden` to links to an upcoming lesson. The shared app reveals the links when that lesson is published.
3. **Shared Styles & Assets**
   - Shared stylesheet: `./assets/styles.css`
   - Shared script: `<script type="module" src="./assets/app.js"></script>`
   - South Oakleigh College school logo (stored in `elements-and-compounds/assets/images/south-oakleigh-logo.png`): reference from inside `elements-and-compounds/*.html` as `./assets/images/south-oakleigh-logo.png` with `alt="South Oakleigh College logo"` and `referrerpolicy="no-referrer"`.

---

## 2. Slideshow Page Contract (`elements-and-compounds/topic-slug.html`)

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
- **Slide editor IDs**: For every deck, set a permanent `data-content-id` on the body, a unique `data-slide-id` on each slide, and a unique `data-edit-id` within that slide on **leaf text elements only** (`<h1>`–`<h4>`, `<p>`, `<li>`, inline `<span>`, `<svg> <text>`, or single-block `.book-prompt-banner` / `.l6-callout` / `.l6-contrast-card` with no child block tags). NEVER place `data-edit-id` on `<ul>`/`<ol>`, `<table>`, `.reveal-answer-box`, `.definition-callout`, `.slide-panel`, `.l6-pt-trend`, `.l6-mistake-chip`, or any `<svg>` ancestor container—and always wrap prose inside `flex-direction: column` containers in `<p>`, `<li>`, or `<span>`. Only the marked blocks are editable on such decks. Preserve existing `data-legacy-edit-key` attributes when retaining their associated content. Keep migrated legacy mappings with their original text. Keep permanent IDs when renumbering or moving content.
- **Stacked Nuclide Notation (`A` over `Z`)**: Whenever writing nuclide notation (`ᴬ_Z X`) in slides, quizzes, lesson plans, or worksheets, NEVER place `<sup>A</sup><sub>Z</sub>X` side-by-side. Always use the shared `.nuclide` component from `styles.css` (`<span class="nuclide"><span class="nuclide-az"><span>A</span><span>Z</span></span><span class="nuclide-sym">X</span></span>`) so `A` stacks directly above `Z`, right-aligned next to `X`.
- **Dedicated Opening Do Now Slide (Slide 01) & Familiar Title/LI/SC Slide (Slide 02)**:
  - **Slide 01 (`data-slide-id="do-now"`, `is-active`)** must contain **only** the heading `"Do Now"`, 1–3 short prerequisite retrieval questions (2–4 minutes in exercise books), and teacher-revealed answers (`[data-reveal-step]` inside `.reveal-answer-box`, hidden on entry). Keep the lesson title, learning intention, success criteria, and SC section badge off Slide 01.
  - **Slide 02** must preserve the existing Lesson Title, Overview/Hook, and Learning Intention / Success Criteria layout and reveal behaviour (`[data-reveal-step]`), outside numbered SC sections.
  - **Slides 03+ (`data-sc-ids="sc-1"` or comma-separated multi-SC lists)** map every teaching, activity, and reflection slide to its criterion ID(s) in `lessons.js` so the projector renders the section label beside the slide counter and groups sections inside the Slide Navigator. Multi-SC teaching slides display `SC 1 + 2` and appear under each matched criterion in the Slide Navigator; genuine recap, concept-check, and exit slides also set `data-sc-mode="review"` so they render `Review · SC ...` and group under `Review & Synthesis`.
- **Mathematical Component Pedagogy & Arrow-Key Gradual Release**:
  - Present each distinct formula or calculation type on its own nominal slide, teaching exact-integer cases completely before introducing fractional/non-exact extensions. **Never** create a standalone "formula sheet dump" slide listing formulas before they are used; introduce each formula on Line 1 of the working out on the calculation slide where it is solved.
  - Use `.staged-frames` / `.staged-frame` (`[data-reveal-step]`) inside that single nominal slide so the teacher switches cleanly with arrow keys through full-screen gradual release stages: **Stage 1: I Do (Formula + Worked Example)** → **Stage 2: We Do (Partially Worked with Blanks)** → **Stage 3: You Do (Non-Scaffolded Independent Question)**.
  - **Test-Ready Aligned Working Standard (NO `Step 1` Badges, NO Variable-List Bloat)**:
    - Line 1 writes the equation being solved; Line 2 substitutes the values directly (for half-life calculations, substitute `t` over `T_½` directly inside the exponent vinculum rather than spending a separate line listing variables or dividing trivial `n = t ÷ T_½`); subsequent lines evaluate the power/ratio and state the final answer with units, each on its own separate line with `=` signs aligned vertically (`.maths-work-row` with `.maths-lhs` and `.maths-rhs`).
    - Never render `Step 1`–`Step 5` labels or waste lines restating given variables (`N_0 = ..., t = ...`).
    - Use semantic colour-coded spans (`.var-n0`, `.var-t`, `.var-hl`, `.var-n`, `.var-out`) so each variable in the symbolic equation shares the same colour as its substituted number on the line below.
    - Multi-part problems (e.g., Part (a) and Part (b), or finding `n` then finding `t`/`T_½`) must place each part in its own side-by-side box (`.maths-parts-grid` > `.maths-part-card`) with its own aligned working lines.
- **Mandatory Vinculum Notation (NEVER `/` or `÷`) & Safe SVG Subscripts**: NEVER use `/` or `÷` for fractions or division in maths expressions, tables, worked solutions, or worksheets. Always use the shared horizontal vinculum component (`<span class="frac"><span class="frac-num">...</span><span class="frac-den">...</span></span>`, including compact superscript vinculums inside exponents and nested vinculums inside logarithmic ratios) at a generous projection size. Inside `<svg><text>`, ALWAYS use SVG `<tspan>` (never HTML `<sub>` or `<sup>`, which prematurely closes `<svg>` in HTML5 parsing).

---

## 3. South Oakleigh College LEARN Lesson Plan Contract (`lesson-N-plan.html`)

Every lesson plan must follow the exact **South Oakleigh College LEARN** single-page A4 format:

1. **Non-Printing Top Toolbar** (`.ws-toolbar`):
   - `Back to Lesson N` (`./topic-slug.html`), `Unit Hub` (`./index.html`), and `Print / Save A4 PDF` (`data-print-page`).
2. **A4 Sheet Header** (`.lp-sheet > .lp-header`):
   - Title: `Lesson N — [Unit or Lesson Name]`
   - Subtitle: `[Lesson Subtitle] · Slides 01–0M`
   - School Logo: `./assets/images/south-oakleigh-logo.png` (rendered cleanly below the title, never stretched).
3. **3-Column Bordered LEARN Table** (`.lp-table`):
   - **Column 1**: Single bold letter (`L`, `E`, `A`, `R`, `N`)
   - **Column 2**: Phase name (`Learning Clarity`, `Explain`, `Activities`, `Reflect`, `Next Steps`)
   - **Column 3**: Structured teacher guidance strictly aligned to the actual slide numbers in `topic-slug.html`:
     - **`L` — Learning Clarity**:
       - `Do Now & Clarity`: Brief note referencing Slide 01 Do Now (2–4 min prerequisite retrieval) and Slide 02 Title/Success Criteria.
       - `Learning Intention`: 1 clear sentence describing what students will learn.
       - `Success Criteria`: Bulleted `"I can ..."` statements matching the lesson's Slide 02 criteria.
       - `Sub-SC & Skill-Level Blueprint`: Concise breakdown mapping each SC's `subCriteria[]` (`L1..LK`), SRS vs. Formative target item formats, and natural rubric depth `K` so assessment design begins with the lesson plan.
     - **`E` — Explain**:
       - Bulleted direct-instruction talking points citing exact slide numbers (e.g., `Slide 02`, `Slide 04`) and key definitions/models to emphasise.
     - **`A` — Activities**:
       - Bulleted student tasks citing exact slide numbers and interactive widgets, plus discussion prompts or pair/individual instructions.
     - **`R` — Reflect**:
       - Exit ticket / quick-check prompt citing the reflection/check slide and a conceptual "explain why" question.
     - **`N` — Next Steps**:
       - Brief preview linking to Lesson `N + 1` (or unit wrap-up/assessment).
4. **Slide Alignment Rule**: Never invent or copy mismatched slide numbers. Always verify every `Slide 0X` reference in `lesson-N-plan.html` against the actual `<section class="slide">` order in `topic-slug.html`.

---

## 4. Printable Worksheet & Teacher Answer Key Contract (`lesson-N-worksheet.html`)

When generating a worksheet alongside a lesson (use `elements-and-compounds/lesson-2-worksheet.html` and `elements-and-compounds/assets/lesson-2-worksheet.js` as the reference):

- `<body class="worksheet-page" data-worksheet-mode="student">`
- Include the `.ws-toolbar` with `Back to Lesson N`, `Unit Hub`, `Student Worksheet` / `Teacher Answer Key` mode toggle (`data-ws-mode="student"|"key"`), `Periodic Table`, and `Print / Save A4 PDF`.
- Format for **1 double-sided A4 page** using `.ws-sheet-front` (Page 1 of 2, with Name / Class / Date fields) and `.ws-sheet-back` (Page 2 of 2).
- Pair every student blank (`.ws-student-blank`, `.ws-student-line-sm`, `.ws-writing-lines`) with its red Teacher Answer Key counterpart (`.ws-key-val`, `.ws-key-paragraph`) so toggling to Teacher Answer Key shows complete worked answers and prints cleanly.

---

## 5. Slide-Grounded Question Pack Contract (`<unit>/assets/question-bank.json`)

Whenever you create or edit a published lesson, you MUST add or update corresponding question items in `<unit>/assets/question-bank.json` and run `bun run verify:question-bank` (automatically checked during `bun run build`):

1. **Sub-SC Single Source of Truth, Mandatory Slide Grounding & Published Coverage Enforcement (Enforced at Build Time)**:
   - Every SC on a **published** lesson MUST define `subCriteria[]` in `<unit>/assets/lessons.js` with contiguous `level` integers starting at `1` (`1..K`) and `requiredModes`.
   - `question-bank.json` `microSkills[]` MUST maintain **1-to-1 parity** with `<unit>/assets/lessons.js` `subCriteria[]` across all lessons defining `subCriteria`: every `(lessonId, scId, skillId)` must match its `subCriteria[].id`, represent ONE fine-grained cognitive task under a single `(lessonId, scId)`, and have zero cross-SC catch-all skills.
   - Whenever a Sub-SC specifies `requiredModes.spacedPractice: true`, the bank must contain at least 1 active (non-archived) SRS-eligible item (`eligibility.spacedPractice: true`, not `written_synthesis`) for that `skillId`. Whenever `requiredModes.formative: true`, it must contain at least 1 active Formative item (`eligibility.formative: true`).
   - **Published vs. Draft Enforcement**: Violations (missing `subCriteria[]`, non-contiguous levels, `subCriteria` ↔ `microSkills` parity mismatches, or `0` SRS/Formative items for a required mode) **fail `verify:question-bank` and `vite build` on `published` lessons**, and emit **non-blocking warnings on `draft` lessons**.
   - Variable-depth SC rubrics (`1..K` bands via `assets/lesson-criteria.js`) and Adaptive Formative Test rubrics (`deriveTestRubric`) are derived directly from `subCriteria[]` levels without forcing every SC into 4 fixed bands.
   - Every item MUST cite `lessonId`, `scId` (matching `LESSONS[].successCriteria[].id`), `skillId` (matching its `(lessonId, scId)`), `tier` (`1` | `2` | `3`), and `grounding: { sourceSlideIds: [...], groundingNote: "..." }`.
   - Every `sourceSlideIds` entry MUST match a real `data-slide-id` in the lesson's HTML file, and at least one linked slide must cover the item's `scId` (when the slide declares `data-sc-ids`).
   - Every published lesson's Success Criterion MUST have at least one valid grounded item (100% SC coverage across all published lessons).
2. **Supported Unified Formats & Format Split (Fill-in-the-Blank Spaced Practice vs. Exam-Authentic Formative MCQs)**:
   - **Spaced Practice flashcards (`eligibility.spacedPractice: true`)**: Default to **fill-in-the-blank / constructed recall** (`short_auto`, `short_clozes`, or `parametric_structured`) whenever possible to strengthen active retrieval. Do NOT enable `static_mcq` or `parametric_mcq` for Spaced Practice unless a concept cannot reasonably be recalled in blanks.
   - **Formative Tests (`eligibility.formative: true`)**: Use `static_mcq` / `parametric_mcq` (with `spacedPractice: false`) for concepts realistically tested as MCQs on real science assessments, paired with `short_auto`, `short_clozes`, `parametric_structured`, and `written_synthesis` (`spacedPractice: false`).
   - `static_mcq`: `prompt`, `options` (2–6, balanced length and symmetric phrasing), `correctOptionIndex`, `optionMisconceptions` (at least 2 distractors mapped to diagnostic misconceptions), `explanation`.
   - `short_auto`: `prompt`, `acceptedAnswers` (and/or `numericAnswer` + `numericTolerance`), `caseSensitive`, `inputHint`, `misconceptionId`, `explanation`.
   - `short_clozes`: `prompt`, `fields` (2–6 independent blanks, each with `key`, `label`, `acceptedAnswers` and/or `numericAnswer`, `caseSensitive`), `explanation`.
   - `parametric_mcq` / `parametric_structured`: `templateKey` from `PARAMETRIC_TEMPLATE_CATALOG` (build validator executes 12 deterministic seeds via `materializeAdaptiveTurn` to verify leak-free generation).
    - `written_synthesis`: `prompt`, `maxMarks` (1–6), `markingGuide`, and `parts[]` (`[{ label, prompt, maxMarks (1 or 2), markingGuide }]`). Any `written_synthesis` item worth `3+` marks MUST define `parts[]` with at least 2 sub-parts of `1–2` marks each summing exactly to `maxMarks`; unsplit `2`-mark SAQs must include explicit mark breakdowns summing to `2` in `markingGuide`. Must set `eligibility.spacedPractice: false`.
3. **Visual & Tabular Stimuli (`stimulus`)**:
   - Whenever a prompt references a particle diagram, data table, nuclear equation, graph/curve, electron shell diagram, or Periodic Table position, you MUST attach a validated declarative `stimulus` object (`particle_box`, `data_table`, `nuclide_equation`, `svg_graph`, `periodic_snippet`, or safe `image` with descriptive `alt` text).
   - Never leave prompts describing a visual purely in prose when a diagram, table, or stacked nuclide equation belongs there.
4. **Automated Anti-Leak & Quality Guardrails (`assets/question-quality-linter.js`)**:
   - **Hard build errors (block build & teacher approval)**:
     - Hint or placeholder answer leaks (e.g. `e.g. 2` or `e.g. MgCl2` matching any accepted/generated answer across static items or 12 parametric seeds).
     - Asymmetric MCQ giveaways (only the correct option has parenthetical explanations/names or step-by-step `→` working; empty or duplicate options).
     - Missing required `stimulus` when the prompt asks students to interpret a diagram, table, graph, equation, or Periodic Table excerpt; invalid `stimulus` schema or unsafe image URL.
     - Raw `÷` division notation in prompts, options, or explanations.
     - Unsplit `written_synthesis` items with `maxMarks >= 3` missing structured `parts[]`, `parts[].maxMarks` outside `1..2`, sub-part mark sums mismatching `maxMarks`, or unsplit `2`-mark SAQs lacking explicit mark breakdowns.
     - Cross-SC catch-all `microSkills` or `item.scId !== skill.scId`.
   - **Style advisories (non-blocking CLI + Review Studio notices)**:
     - MCQ "longest option is correct" length bias (`> 1.35×` median distractor length), fewer than 2 misconception-mapped distractors, MCQ enabled in Spaced Practice, or linked slides containing visuals without a question `stimulus`.
5. **Draft → Approved Teacher Review Gate & Drift Detection**:
   - New AI-authored questions MUST set `defaultReviewStatus: "draft"` so students never see them until a teacher inspects the side-by-side slide excerpt and quality check in **Question Bank & Review** and approves them.
   - `bun run verify:question-bank` computes SHA-256 `textHash` fingerprints for every slide into `<unit>/assets/question-bank-data.js`. Whenever a lesson slide's text is edited later, any previously approved item citing that slide is automatically flagged **Needs Recheck** in the Teacher Review Studio.

---

## 6. Verification Before Finishing

Install the committed dependencies with `bun install --frozen-lockfile` (Bun 1.4.5). Run `bun run playwright install chromium` once to set up the browser tests. After adding or modifying files, run:
1. `bun run verify:question-bank` (regenerates `<unit>/assets/question-bank-data.js` and validates slide grounding + 100% SC coverage)
2. `bun run lint` (TypeScript check)
3. `bun run build` (Vite multi-page production build + automatic `--check` on question bank)
4. `bun run test` (Chromium smoke tests against the production output and the raw files served by GitHub Pages)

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

## Registering a unit
Use fixtures/second-unit as a working example. Create a unit folder with a hub, deck, worksheet and lesson registry. Import that registry in assets/course.js and add one UNITS entry in teaching order. Choose status live, a unique lower-case unit ID, independent storage keys, real resource paths and optional term. Give every deck a permanent data-content-id and each slide a permanent data-slide-id. IDs use lowercase letters, digits and hyphens (up to 64 characters). Set data-unit-id on pages. Load assets/unit-app.js for a standard unit. Chemistry-specific tools are opt-in. The course homepage and Vite build use this registry automatically.

## Slide media
An authorised teacher opens Edit Text, chooses Add / edit media, then selects an image file or enters an HTTPS image or YouTube link. Enter an image description, choose the layout, preview and publish. Reopen the same control to replace or remove. Each slide has one optional slot. An authored default uses a script of type application/json with data-slide-media inside the slide, containing kind, src, alt, caption and layout. A video src is its 11-character YouTube ID. A published replacement overrides the default and a published removal hides it.

The Firebase integration uses the configured named Firestore database and Storage bucket. Before first live use, enable the bucket and review its existing rules. Merge any rules for unrelated applications into storage.rules before deploying to a shared bucket. Deploy with an authorised Firebase CLI account:
`firebase deploy --project soscarcade --config firebase.phase2.json --only firestore:rules,storage`.
The existing verified owner can upload immediately. Other verified editors require the existing Firestore admins membership to publish and the trusted Firebase Auth custom claim courseMediaEditor=true to upload files; refresh their sign-in after granting the claim. Image URLs and YouTube links require only the existing publishing permission. Uploaded files are public lesson assets; replaced files remain available to older references.
