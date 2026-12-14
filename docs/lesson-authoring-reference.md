# Lesson Authoring, Simulations, Units & Slide Media Reference

Detailed conventions extracted from `AGENTS.md` for simulation slots, mathematical pedagogy, nucleus figures, multi-unit registration, and teacher-uploaded slide media.

---

## 1. Token-Saving External Simulation Slots (`data-activity="sim-slot"`)

- For heavy simulations or complex interactive visuals, do NOT write large inline Canvas/SVG simulation JS inside the lesson HTML.
- Reserve a slot on the slide using `data-activity="sim-slot"`, `data-activity-id="lN-sim-..."`, `data-sim-src=""` (empty until generated externally), `data-sim-title`, `data-sim-goal`, `data-sim-controls`, `data-sim-constraints`, and `data-sim-height="500px"` (with optional `<template data-sim-notes>`).
- See `elements-and-compounds/lesson-template.html` and `elements-and-compounds/lesson-template-plan.html` for the reference pattern.
- Standalone simulation HTML files saved inside `elements-and-compounds/sims/*.html` are automatically discovered by `vite.config.js` and mounted via `data-sim-src="./sims/filename.html"`.

### Mandatory Prompt Cleanup When Incorporating Simulations

Whenever generated simulation files are wired into a lesson:
1. Save clean standalone HTML files inside `elements-and-compounds/sims/` and set `data-sim-src="./sims/filename.html"`.
2. **Remove all prompt-generation metadata** from every wired slide: delete `data-sim-goal`, `data-sim-controls`, `data-sim-constraints`, `data-sim-layout`, and any `<template data-sim-notes>` blocks. Keep only `data-activity="sim-slot"`, `data-activity-id`, `data-sim-src`, `data-sim-title`, and `data-sim-height`.
3. **Remove placeholder / draft wording**: update `.slide-kicker` and `data-slide-title` from `"Simulation Slot ..."` or `"Pending Simulation ..."` to clean classroom labels (e.g., `Slide 03 · Interactive Simulation 1 of 4`), and ensure `.activity-prompt` instructs students how to use the simulation (never mentioning prompts or copy-pasting).
4. Active mounted slots (`data-sim-src` populated) must never display any prompt text, prompt drawer, or `Inspect Prompt` button.

---

## 2. Mathematical Component Pedagogy & Notation Standards

- Present each distinct formula or calculation type on its own nominal slide, teaching exact-integer cases completely before introducing fractional/non-exact extensions. **Never** create a standalone "formula sheet dump" slide listing formulas before they are used; introduce each formula on Line 1 of the working out on the calculation slide where it is solved.
- Use `.staged-frames` / `.staged-frame` (`[data-reveal-step]`) inside that single nominal slide so the teacher switches cleanly with arrow keys through full-screen gradual release stages:
  - **Stage 1: I Do (Formula + Worked Example)**
  - **Stage 2: We Do (Partially Worked with Blanks)**
  - **Stage 3: You Do (Non-Scaffolded Independent Question)**
- **Test-Ready Aligned Working Standard (NO `Step 1` Badges, NO Variable-List Bloat)**:
  - Line 1 writes the equation being solved; Line 2 substitutes the values directly (for half-life calculations, substitute `t` over `T_½` directly inside the exponent vinculum rather than spending a separate line listing variables or dividing trivial `n = t ÷ T_½`); subsequent lines evaluate the power/ratio and state the final answer with units, each on its own separate line with `=` signs aligned vertically (`.maths-work-row` with `.maths-lhs` and `.maths-rhs`).
  - Never render `Step 1`–`Step 5` labels or waste lines restating given variables (`N_0 = ..., t = ...`).
  - Use semantic colour-coded spans (`.var-n0`, `.var-t`, `.var-hl`, `.var-n`, `.var-out`) so each variable in the symbolic equation shares the same colour as its substituted number on the line below.
  - Multi-part problems (e.g., Part (a) and Part (b), or finding `n` then finding `t`/`T_½`) must place each part in its own side-by-side box (`.maths-parts-grid` > `.maths-part-card`) with its own aligned working lines.
- **Mandatory Vinculum Notation & Safe SVG Subscripts**:
  - NEVER use `/` or `÷` for fractions or division in maths expressions, tables, worked solutions, or worksheets. Always use the shared horizontal vinculum component (`<span class="frac"><span class="frac-num">...</span><span class="frac-den">...</span></span>`, including compact superscript vinculums inside exponents and nested vinculums inside logarithmic ratios) at a generous projection size.
  - Inside `<svg><text>`, ALWAYS use SVG `<tspan>` (never HTML `<sub>` or `<sup>`, which prematurely closes `<svg>` in HTML5 parsing).

---

## 3. Shared Nucleus Figures & Simulations

Use `elements-and-compounds/assets/nucleus-toolkit.js` for scenes that depict individual protons and neutrons. The geometry uses a reproducible schematic arrangement. Whole-nucleus dots in a decay-population graph and charge-only symbols in an electron-shell diagram serve different purposes.

A slide can use this figure with the existing nucleus styles and the `./assets/nucleus-diagrams.js` module:

```html
<div class="nucleus-reaction">
  <figure class="nucleus-model" data-protons="2" data-neutrons="2">
    <figcaption>Helium-4 · 2 protons and 2 neutrons</figcaption>
  </figure>
</div>
<script type="module" src="./assets/nucleus-diagrams.js"></script>
```

Use a reaction group with marked parent (`data-highlight="alpha"`, `"neutron"`, or `"proton"`) followed by the daughter, and by the emitted helium-4 figure for alpha. The adapter derives those particles from the parent. For a simulation hosted under `sims/`, use the relative module import or the generated `NucleusToolkit` global for a single-file simulation:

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

Run `npm run generate:nucleus-toolkit` after editing the shared source. For a new single-file simulation, add the generator's marker pair and include the filename in `scripts/embed-nucleus-toolkit.js`. The build checks generated blocks. Keep named isotope decay paths grounded in evaluated isotope data such as NNDC NuDat. The toolkit models the selected transition and does not infer it from stability-band position.

---

## 4. Registering a New Unit

Use `fixtures/second-unit` as a working example:
1. Create a unit folder with a hub (`index.html`), lesson decks, worksheets, and lesson registry (`assets/lessons.js`).
2. Import that registry in `assets/course.js` and add one `UNITS` entry in teaching order (`status: 'live'`, unique lowercase unit ID, independent storage keys, real resource paths, optional term).
3. Give every deck a permanent `data-content-id` and each slide a permanent `data-slide-id` (lowercase letters, digits, hyphens; up to 64 characters).
4. Set `data-unit-id` on pages and load `../assets/unit-app.js` for a standard unit (chemistry-specific tools such as the Periodic Table modal are opt-in).
5. The course homepage and `vite.config.js` discover units from `assets/course.js` automatically (unbuilt draft lessons in `lessons.js` without `href` are skipped cleanly by Vite until Stage 3 slides are authored).
6. For units using Backward Design and/or adaptive Question Banks, add `<unit>/assets/question-bank.json` (and optional `<unit>/assets/unit-blueprint.json` if mapping Stage 1 target questions), then run `bun run verify:question-bank` so `assets/unit-bank-registry.js` and `assets/unit-teacher-registry.js` register the unit automatically without editing `question-bank-core.js` or `question-bank-engine.js`.

---

## 5. Slide Media Publishing & Firebase Storage

- An authorised teacher opens **Edit Text**, chooses **Add / edit media**, selects an image file or enters an HTTPS image or YouTube link, adds alt text and layout, previews, and publishes (reopen the same control to replace or remove).
- Each slide has one optional slot. An authored default uses `<script type="application/json" data-slide-media>` inside the slide containing `{ kind, src, alt, caption, layout }`. A video `src` is its 11-character YouTube ID. Published replacements override authored defaults and published removals hide them.
- Firebase uses the configured named Firestore database and Storage bucket. Before first live use, enable the bucket, review existing rules, and merge any rules for unrelated applications into `storage.rules` before deploying to a shared bucket:
  `firebase deploy --project soscarcade --config firebase.phase2.json --only firestore:rules,storage`
- The existing verified owner can upload immediately. Other verified editors require existing Firestore `admins` membership to publish and the trusted Firebase Auth custom claim `courseMediaEditor=true` to upload files (refresh sign-in after granting the claim). Image URLs and YouTube links require only publishing permission. Uploaded files are public lesson assets; replaced files remain available to older references.
