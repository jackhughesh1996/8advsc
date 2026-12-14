# Slide-Grounded Question Pack Contract

Reference specification for authoring and maintaining `<unit>/assets/question-bank.json` (validated by `scripts/verify-question-bank.js` and `assets/question-quality-linter.js`).

Whenever you create or edit a published lesson, add or update corresponding items in `<unit>/assets/question-bank.json` and run `bun run verify:question-bank` (automatically checked during `bun run build`).

---

## 1. Sub-SC Single Source of Truth & Published Coverage

- Every Success Criterion on a **published** lesson MUST define `subCriteria[]` in `<unit>/assets/lessons.js` with contiguous `level` integers starting at `1` (`1..K`) and `requiredModes` (`{ spacedPractice: boolean, formative: boolean }`).
- `question-bank.json` `microSkills[]` MUST maintain **1-to-1 parity** with `<unit>/assets/lessons.js` `subCriteria[]` across all lessons defining `subCriteria`:
  - Every `(lessonId, scId, skillId)` must match its `subCriteria[].id`.
  - Each skill represents ONE fine-grained cognitive task under a single `(lessonId, scId)`.
  - Zero cross-SC catch-all skills.
- **Required mode coverage**:
  - If `requiredModes.spacedPractice: true`, the bank must contain at least 1 active (non-archived) SRS-eligible item (`eligibility.spacedPractice: true`, not `written_synthesis`) for that `skillId`.
  - If `requiredModes.formative: true`, it must contain at least 1 active Formative item (`eligibility.formative: true`).
- **Published vs. Draft Enforcement**:
  - Violations (missing `subCriteria[]`, non-contiguous levels, `subCriteria` ↔ `microSkills` parity mismatches, or `0` SRS/Formative items for a required mode) **fail `verify:question-bank` and `vite build` on `published` lessons**, and emit **non-blocking warnings on `draft` lessons**.
- Variable-depth SC rubrics (`1..K` bands via `assets/lesson-criteria.js`) and Adaptive Formative Test rubrics (`deriveTestRubric`) are derived directly from `subCriteria[]` levels without forcing every SC into 4 fixed bands.
- **Mandatory Slide Grounding (Two-Tier: Draft vs. Published)**:
  - Every item MUST cite `lessonId`, `scId` (matching `LESSONS[].successCriteria[].id`), `skillId` (matching its `(lessonId, scId)`), `tier` (`1` | `2` | `3`), and `grounding: { sourceSlideIds: [...], groundingNote: "..." }`.
  - **Published lessons (`status: 'published'`)**: `sourceSlideIds` MUST be non-empty, every entry MUST match a real `data-slide-id` in the lesson's HTML file, at least one linked slide must cover the item's `scId` (when the slide declares `data-sc-ids`), and every Success Criterion must have at least one valid grounded item (100% SC coverage).
  - **Draft lessons (`status: 'draft'`)**: May omit `href` before slides are authored (`slides: []`), and draft items targeting those lessons may keep `grounding.sourceSlideIds: []` (emitting non-blocking Studio/CLI warnings until Stage 3 slides are authored and linked).
  - Items may optionally set `blueprintTargetId` (linking to `<unit>/assets/unit-blueprint.json`) and `isAnchor: true` (marking exemplar items shown in SC Rubrics).

---

## 2. Supported Unified Formats & Spaced Practice vs. Formative Split

- **Spaced Practice flashcards (`eligibility.spacedPractice: true`)**: Default to **fill-in-the-blank / constructed recall** (`short_auto`, `short_clozes`, or `parametric_structured`) whenever possible to strengthen active retrieval. Do NOT enable `static_mcq` or `parametric_mcq` for Spaced Practice unless a concept cannot reasonably be recalled in blanks.
- **Formative Tests (`eligibility.formative: true`)**: Use `static_mcq` / `parametric_mcq` (with `spacedPractice: false`) for concepts realistically tested as MCQs on real science assessments, paired with `short_auto`, `short_clozes`, `parametric_structured`, and `written_synthesis` (`spacedPractice: false`).

### Format Schemas

1. `static_mcq`: `prompt`, `options` (2–6, balanced length and symmetric phrasing), `correctOptionIndex`, `optionMisconceptions` (at least 2 distractors mapped to diagnostic misconceptions), `explanation`.
2. `short_auto`: `prompt`, `acceptedAnswers` (and/or `numericAnswer` + `numericTolerance`), `caseSensitive`, `inputHint`, `misconceptionId`, `explanation`.
3. `short_clozes`: `prompt`, `fields` (2–6 independent blanks, each with `key`, `label`, `acceptedAnswers` and/or `numericAnswer`, `caseSensitive`), `explanation`.
4. `parametric_mcq` / `parametric_structured`: `templateKey` from `PARAMETRIC_TEMPLATE_CATALOG` (defined in `worker/adaptive/catalog.js`; build validator executes 12 deterministic seeds via `materializeAdaptiveTurn` to verify leak-free generation).
5. `written_synthesis`: `prompt`, `maxMarks` (1–6), `markingGuide`, and `parts[]` (`[{ label, prompt, maxMarks (1 or 2), markingGuide }]`).
   - Any `written_synthesis` item worth `3+` marks MUST define `parts[]` with at least 2 sub-parts of `1–2` marks each summing exactly to `maxMarks`.
   - Unsplit `2`-mark SAQs must include explicit mark breakdowns summing to `2` in `markingGuide`.
   - Must set `eligibility.spacedPractice: false`.

---

## 3. Visual & Tabular Stimuli (`stimulus`)

- Whenever a prompt references a particle diagram, data table, nuclear equation, graph/curve, electron shell diagram, or Periodic Table position, attach a validated declarative `stimulus` object:
  - `particle_box`
  - `data_table`
  - `nuclide_equation`
  - `svg_graph`
  - `periodic_snippet`
  - safe `image` with descriptive `alt` text
- Never leave prompts describing a visual purely in prose when a diagram, table, or stacked nuclide equation belongs there.

---

## 4. Automated Anti-Leak & Quality Guardrails (`assets/question-quality-linter.js`)

### Hard Build Errors (block build & teacher approval)

- Hint or placeholder answer leaks (e.g., `e.g. 2` or `e.g. MgCl2` matching any accepted/generated answer across static items or 12 parametric seeds).
- Asymmetric MCQ giveaways (only the correct option has parenthetical explanations/names or step-by-step `→` working; empty or duplicate options).
- Missing required `stimulus` when the prompt asks students to interpret a diagram, table, graph, equation, or Periodic Table excerpt; invalid `stimulus` schema or unsafe image URL.
- Raw `÷` division notation in prompts, options, or explanations.
- Unsplit `written_synthesis` items with `maxMarks >= 3` missing structured `parts[]`, `parts[].maxMarks` outside `1..2`, sub-part mark sums mismatching `maxMarks`, or unsplit `2`-mark SAQs lacking explicit mark breakdowns.
- Cross-SC catch-all `microSkills` or `item.scId !== skill.scId`.

### Style Advisories (non-blocking CLI + Review Studio notices)

- MCQ "longest option is correct" length bias (`> 1.35×` median distractor length).
- Fewer than 2 misconception-mapped distractors.
- MCQ enabled in Spaced Practice.
- Linked slides containing visuals without a question `stimulus`.

---

## 5. Draft → Approved Review Gate & Slide Drift Detection

- New AI-authored questions MUST set `defaultReviewStatus: "draft"` so students never see them until a teacher inspects the side-by-side slide excerpt and quality check in **Question Bank & Review** and approves them.
- `bun run verify:question-bank` generates unit data modules and multi-unit registries:
  - `<unit>/assets/question-bank-data.js` (runtime bank payload + SHA-256 slide `textHash` fingerprints)
  - `<unit>/assets/slide-grounding-index.js` (lazy-loaded slide grounding excerpts for the teacher Review Studio)
  - `<unit>/assets/unit-blueprint-data.js` (when `<unit>/assets/unit-blueprint.json` is present)
  - `assets/unit-bank-registry.js` and `assets/unit-teacher-registry.js` (auto-discovered multi-unit registries loaded by `question-bank-core.js` and `question-bank-engine.js`)
- Whenever a lesson slide's text is edited later, any previously approved item citing that slide is automatically flagged **Needs Recheck** in the Teacher Review Studio.

---

## 6. Backward Design Authoring Pipeline (`unit-blueprint.json` → Rubrics & Draft Bank → Slides)

Units and new lessons may be developed in three sequenced stages before flipping any lesson to `status: "published"`:

1. **Step 1 — Unit Question Blueprint (`<unit>/assets/unit-blueprint.json`, optional per unit)**:
   - Schema: `{ unitId, unitGoals: string[], targetQuestions: [...] }`.
   - Each target entry includes `targetId`, `theme`, `prompt`, `expectedAnswer`, `cognitiveLevel` (`"recall" | "apply" | "explain" | "evaluate"`), `suggestedFormat` (one of the 5 unified formats), optional `visualIdea`, `misconceptions[]`, and optional `mapping: { lessonId, scId, skillId, rubricLevel }`.
   - When `mapping` is omitted, the target stays cleanly tracked as **Unmapped** in Studio's **Unit Blueprint** tab.
2. **Step 2 — Rubrics, SCs & Draft Bank**:
   - Group mapped targets into draft lessons (`status: "draft"`, `href` optional until slides exist), `successCriteria[]`, and `subCriteria[]` levels (`1..K`) in `<unit>/assets/lessons.js`.
   - Formalise target items in `<unit>/assets/question-bank.json` (citing `blueprintTargetId`, setting `defaultReviewStatus: "draft"`, optionally flagging `isAnchor: true`, and leaving `grounding.sourceSlideIds: []` until slides exist).
   - Inspect completeness in Studio (**Coverage Matrix** with `Show Draft Lessons`, **SC Rubrics**, and **Unit Blueprint** traceability tabs).
3. **Step 3 — AI Slide Authoring & Grounding Verification**:
   - Export a **Stage 3 Slide Authoring Brief** Markdown prompt from Studio's AI Brief drawer (`Slide Authoring Brief` mode).
   - Author the deck, LEARN plan, and worksheet; link each item's `grounding.sourceSlideIds[]` and `groundingNote` back to the authored slides.
   - Run `bun run verify:question-bank` and check Studio before publishing: `status: "published"` requires `href`, `deckExists`, zero ungrounded items, and zero ungrounded items for any assigned blueprint targets.
   - Keep traceability unidirectional: do NOT add `anchorItemIds[]` to `lessons.js` or custom `data-target-items` attributes to slide HTML.

