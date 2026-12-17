import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { collectUnitInputs } from '../vite.config.js';
import {
  extractUnitSlideIndex,
  validateUnitBlueprint,
  validateQuestionBank,
} from '../scripts/verify-question-bank.js';
import {
  deriveScRubric,
  deriveBlueprintTargetStatus,
  renderRubricsMarkdown,
} from '../assets/lesson-criteria.js';
import {
  computeCoverageMatrix,
  computeBlueprintTraceability,
} from '../assets/question-bank-engine.js';
import { buildAiSlideBrief } from '../assets/question-audit-brief.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Backward Design: collectUnitInputs skips unbuilt draft lessons and fails on missing published HTML', () => {
  const root = mkdtempSync(join(tmpdir(), 'bd-vite-'));
  try {
    mkdirSync(join(root, 'unit-bd'), { recursive: true });
    writeFileSync(join(root, 'unit-bd', 'index.html'), '<html></html>', 'utf8');
    writeFileSync(join(root, 'unit-bd', 'lesson-1.html'), '<html></html>', 'utf8');
    writeFileSync(join(root, 'unit-bd', 'lesson-1-plan.html'), '<html></html>', 'utf8');

    const unit = {
      id: 'unit-bd',
      dir: 'unit-bd',
      hubPage: 'unit-bd/index.html',
      lessons: [
        {
          id: 'lesson-1',
          number: 1,
          status: 'published',
          href: './lesson-1.html',
          planHref: './lesson-1-plan.html',
        },
        {
          id: 'lesson-2',
          number: 2,
          status: 'draft',
          planHref: './lesson-2-plan.html',
        },
      ],
    };

    const inputs = Object.fromEntries(collectUnitInputs(unit, root));
    expect(inputs['unit-bd__hub']).toContain('index.html');
    expect(inputs['unit-bd__lesson-1-href']).toContain('lesson-1.html');
    expect(inputs['unit-bd__lesson-1-planHref']).toContain('lesson-1-plan.html');
    expect(inputs['unit-bd__lesson-2-href']).toBeUndefined();
    expect(inputs['unit-bd__lesson-2-planHref']).toBeUndefined();

    const brokenPublishedUnit = {
      ...unit,
      lessons: [
        {
          id: 'lesson-1',
          number: 1,
          status: 'published',
          href: './missing-deck.html',
        },
      ],
    };
    expect(() => collectUnitInputs(brokenPublishedUnit, root)).toThrow(/Published lesson/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Backward Design: two-tier blueprint, rubric anchors, draft/published grounding, and Slide Authoring Brief', () => {
  const root = mkdtempSync(join(tmpdir(), 'bd-unit-'));
  try {
    const unitDir = join(root, 'unit-demo');
    mkdirSync(unitDir, { recursive: true });

    // Create HTML deck only for lesson-1; lesson-2 is an unbuilt draft lesson (no href yet)
    writeFileSync(
      join(unitDir, 'matter-models.html'),
      `<!doctype html><html><body>
        <section class="slide" data-slide-id="do-now" data-slide-title="Do Now"><h1>Do Now</h1></section>
        <section class="slide" data-slide-id="learning-intent" data-slide-title="LI & SC"><h1>Lesson 1</h1></section>
        <section class="slide" data-slide-id="particle-states" data-slide-title="Particle States" data-sc-ids="sc-1">
          <h2>Particle States</h2>
          <p>Solids hold fixed positions while gases spread far apart.</p>
        </section>
      </body></html>`,
      'utf8'
    );

    const draftLesson = {
      id: 'lesson-2',
      number: 2,
      status: 'draft',
      title: 'Physical vs Chemical Change',
      summary: 'Distinguish reversible physical changes from chemical reactions.',
      successCriteria: [
        {
          id: 'sc-1',
          label: 'Identify Chemical Change',
          text: 'Distinguish physical changes from chemical reactions using evidence.',
          subCriteria: [
            {
              id: 'l2-sc1-evidence',
              level: 1,
              levelLabel: 'Foundation',
              label: 'Evidence of New Substance',
              canDo: 'State observations indicating a new substance formed.',
              requiredModes: { spacedPractice: true, formative: true },
              recommendedFormats: ['short_auto'],
            },
          ],
        },
      ],
    };

    const publishedLesson = {
      id: 'lesson-1',
      number: 1,
      status: 'published',
      title: 'Particle Arrangement',
      href: './matter-models.html',
      summary: 'Explain particle motion in solids, liquids, and gases.',
      successCriteria: [
        {
          id: 'sc-1',
          label: 'Particle Models',
          text: 'Describe particle spacing and movement across states.',
          subCriteria: [
            {
              id: 'l1-sc1-spacing',
              level: 1,
              levelLabel: 'Foundation',
              label: 'Spacing by State',
              canDo: 'Compare particle spacing in solids and gases.',
              requiredModes: { spacedPractice: true, formative: true },
              recommendedFormats: ['short_auto'],
            },
          ],
        },
      ],
    };

    const unit = {
      id: 'unit-demo',
      dir: 'unit-demo',
      title: 'Demo Matter Unit',
      lessons: [publishedLesson, draftLesson],
    };

    const slideIndex = extractUnitSlideIndex(unit, root);
    expect(slideIndex['lesson-1'].deckExists).toBe(true);
    expect(slideIndex['lesson-1'].slides.length).toBe(3);
    expect(slideIndex['lesson-2'].deckExists).toBe(false);
    expect(slideIndex['lesson-2'].slides).toEqual([]);

    const blueprint = {
      unitId: 'unit-demo',
      unitGoals: ['Model matter using particle arrangements and evidence of chemical change.'],
      targetQuestions: [
        {
          targetId: 'tq-01-spacing',
          theme: 'Particle Models',
          prompt: 'Compare particle spacing in a solid versus a gas.',
          expectedAnswer: 'Particles are tightly packed in a solid and far apart in a gas.',
          cognitiveLevel: 'explain',
          suggestedFormat: 'short_auto',
          mapping: {
            lessonId: 'lesson-1',
            scId: 'sc-1',
            skillId: 'l1-sc1-spacing',
            rubricLevel: 1,
          },
        },
        {
          targetId: 'tq-02-chemical',
          theme: 'Chemical Reactions',
          prompt: 'State one observation showing gas formation during a chemical reaction.',
          expectedAnswer: 'Effervescence (bubbling) where a new gas forms.',
          cognitiveLevel: 'recall',
          suggestedFormat: 'short_auto',
          misconceptions: ['Confusing boiling water with forming a new gas.'],
          mapping: {
            lessonId: 'lesson-2',
            scId: 'sc-1',
            skillId: 'l2-sc1-evidence',
            rubricLevel: 1,
          },
        },
        {
          targetId: 'tq-03-unassigned',
          theme: 'Extension',
          prompt: 'Predict how temperature changes gas pressure in a rigid container.',
          expectedAnswer: 'Higher temperature increases particle kinetic energy and collision frequency.',
          cognitiveLevel: 'apply',
          suggestedFormat: 'written_synthesis',
        },
      ],
    };

    const bank = {
      unitId: 'unit-demo',
      unitTitle: 'Demo Matter Unit',
      unitDir: 'unit-demo',
      misconceptions: {},
      microSkills: [
        {
          skillId: 'l1-sc1-spacing',
          lessonId: 'lesson-1',
          lessonRef: 'L1',
          scId: 'sc-1',
          level: 1,
          label: 'Spacing by State',
        },
        {
          skillId: 'l2-sc1-evidence',
          lessonId: 'lesson-2',
          lessonRef: 'L2',
          scId: 'sc-1',
          level: 1,
          label: 'Evidence of New Substance',
        },
      ],
      items: [
        {
          itemId: 'qb_u1_spacing_1',
          lessonId: 'lesson-1',
          scId: 'sc-1',
          skillId: 'l1-sc1-spacing',
          tier: 1,
          kind: 'short_auto',
          blueprintTargetId: 'tq-01-spacing',
          isAnchor: true,
          prompt: 'Which state has particles far apart moving freely?',
          acceptedAnswers: ['gas'],
          inputHint: 'State of matter',
          explanation: 'Gas particles move freely with large spaces between them.',
          eligibility: { formative: true, spacedPractice: true },
          grounding: {
            sourceSlideIds: ['particle-states'],
            groundingNote: 'Slide 03 contrasts tightly packed solids with widely spaced gases.',
          },
          defaultReviewStatus: 'approved',
        },
        {
          itemId: 'qb_u2_chemical_draft',
          lessonId: 'lesson-2',
          scId: 'sc-1',
          skillId: 'l2-sc1-evidence',
          tier: 1,
          kind: 'short_auto',
          blueprintTargetId: 'tq-02-chemical',
          isAnchor: true,
          prompt: 'What visible observation indicates a new gas has formed?',
          acceptedAnswers: ['bubbling', 'effervescence'],
          inputHint: 'One observation',
          explanation: 'Bubbling shows gas produced by a chemical reaction.',
          eligibility: { formative: true, spacedPractice: true },
          grounding: {
            sourceSlideIds: [],
            groundingNote: '',
          },
          defaultReviewStatus: 'draft',
        },
      ],
    };

    // 1. Draft lesson with ungrounded draft item + unmapped target passes cleanly with advisory warnings
    const draftRes = validateQuestionBank({ unit, bank, slideIndex, blueprint });
    expect(draftRes.ok).toBe(true);
    expect(draftRes.errors).toEqual([]);
    expect(draftRes.warnings.some((w) => w.includes('has no grounding.sourceSlideIds yet'))).toBe(true);

    // 2. Flipping lesson-2 to published without slides/grounding FAILS hard gate
    const prematurePublishUnit = {
      ...unit,
      lessons: [publishedLesson, { ...draftLesson, status: 'published', href: './missing-l2.html' }],
    };
    const prematureSlideIndex = extractUnitSlideIndex(prematurePublishUnit, root);
    const badRes = validateQuestionBank({
      unit: prematurePublishUnit,
      bank,
      slideIndex: prematureSlideIndex,
      blueprint,
    });
    expect(badRes.ok).toBe(false);
    expect(badRes.errors.some((e) => e.includes('must declare grounding.sourceSlideIds'))).toBe(true);
    expect(badRes.errors.some((e) => e.includes('tq-02-chemical'))).toBe(true);

    // 3. Blueprint validator flags missing fields when blueprint JSON has invalid target
    const badBp = validateUnitBlueprint({
      unit,
      blueprint: { unitId: 'wrong-unit', targetQuestions: [{ targetId: 't1', prompt: 'Only prompt' }] },
      slideIndex,
      subCriteriaById: new Map(),
      skillMap: new Map(),
    });
    expect(badBp.errors.length).toBeGreaterThanOrEqual(2);

    // 4. Rubric derivation + Markdown 4th column when items/blueprintTargets are passed
    const rubric = deriveScRubric(
      draftLesson.successCriteria[0],
      { lessonId: 'lesson-2' },
      { items: bank.items, blueprintTargets: blueprint.targetQuestions }
    );
    expect(rubric.bands[0].anchorItems.map((i) => i.itemId)).toEqual(['qb_u2_chemical_draft']);
    expect(rubric.bands[0].mappedTargets.map((t) => t.targetId)).toEqual(['tq-02-chemical']);

    const mdPlain = renderRubricsMarkdown({ unitTitle: unit.title, lessons: [publishedLesson] });
    expect(mdPlain).not.toContain('Anchors & Targets');
    const mdTrace = renderRubricsMarkdown({
      unitTitle: unit.title,
      lessons: unit.lessons,
      items: bank.items,
      blueprintTargets: blueprint.targetQuestions,
    });
    expect(mdTrace).toContain('Exemplar Anchors & Blueprint Targets');
    expect(mdTrace).toContain('`qb_u2_chemical_draft`');
    expect(mdTrace).toContain('`tq-02-chemical`');

    // 5. Traceability + Coverage Matrix + Stage 3 Slide Authoring Brief
    const traceability = computeBlueprintTraceability({
      unitBlueprint: blueprint,
      items: bank.items,
      slideIndex,
    });
    expect(traceability.counts.total).toBe(3);
    expect(traceability.counts.complete).toBe(1);
    expect(traceability.counts.needsSlides).toBe(1);
    expect(traceability.counts.unmapped).toBe(1);
    expect(deriveBlueprintTargetStatus(blueprint.targetQuestions[1], bank.items, slideIndex).status).toBe(
      'needs_slides'
    );

    const matrix = computeCoverageMatrix({
      items: bank.items,
      slideIndex,
      unitBlueprint: blueprint,
      includeDrafts: true,
    });
    expect(matrix.length).toBe(2);
    expect(matrix[1].isDraftLesson).toBe(true);
    expect(matrix[1].totalUngrounded).toBe(1);

    const slideBrief = buildAiSlideBrief({
      unitId: unit.id,
      unitTitle: unit.title,
      unitDir: unit.dir,
      lesson: slideIndex['lesson-2'],
      items: bank.items,
      unitBlueprint: blueprint,
      globalNote: 'Include a real reaction video prompt note.',
      generatedAtIso: '2026-06-01',
    });
    expect(slideBrief).toContain('# Stage 3 Slide Authoring Brief — Lesson 2: Physical vs Chemical Change');
    expect(slideBrief).toContain('**Unit Blueprint Goal**: Model matter using particle arrangements');
    expect(slideBrief).toContain('Level 1 | Foundation | Evidence of New Substance');
    expect(slideBrief).toContain('`tq-02-chemical`');
    expect(slideBrief).toContain('Confusing boiling water with forming a new gas.');
    expect(slideBrief).toContain('`qb_u2_chemical_draft`');
    expect(slideBrief).toContain('Include a real reaction video prompt note.');
    expect(slideBrief).toContain('unit-demo/<topic-slug>-plan.html');
    expect(slideBrief).not.toContain('lesson-2-plan.html');
    expect(slideBrief).toContain('grounding.sourceSlideIds[]');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Backward Design Studio UI: Draft lessons, Unit Blueprint tab, Stage 3 Slide Brief, and ungrounded draft item authoring', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const harness = createVirtualFirebaseHarness({ initialNowMs: Date.UTC(2026, 5, 1, 9, 0, 0) });
  const teacherCtx = await browser.newContext({ baseURL, viewport: { width: 1366, height: 768 } });
  const teacherPage = await teacherCtx.newPage();

  try {
    teacherPage.setDefaultTimeout(10_000);
    await mountVirtualFirebase(teacherPage, harness);

    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await teacherPage.locator('[data-teacher-tab="bank"]').click();

    // 1. Default Coverage Matrix auto-shows drafts when blueprint/draft items exist; clicking toggle hides and restores them
    await teacherPage.locator('#qb-toggle-matrix-btn').click();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-matrix-row][data-lesson-id="lesson-9"]').first()).toContainText('(Draft)');
    await expect(teacherPage.locator('[data-qb-matrix-row][data-lesson-id="lesson-10"]').first()).toContainText('(Draft)');

    await teacherPage.locator('[data-qb-coverage-matrix] [data-qb-toggle-draft-lessons]').click();
    await expect(teacherPage.locator('[data-qb-matrix-row][data-lesson-id="lesson-9"]')).toHaveCount(0);

    await teacherPage.locator('[data-qb-coverage-matrix] [data-qb-toggle-draft-lessons]').click();
    await expect(teacherPage.locator('[data-qb-matrix-row][data-lesson-id="lesson-9"]').first()).toContainText('(Draft)');
    await expect(teacherPage.locator('[data-qb-matrix-row][data-lesson-id="lesson-10"]').first()).toContainText('(Draft)');

    // 2. Unit Blueprint tab renders active Elements unit-blueprint.json goals & traceability targets
    await teacherPage.locator('[data-qb-matrix-tab="blueprint"]').click();
    await expect(teacherPage.locator('[data-qb-blueprint-view]')).toContainText('Unit Goals');
    await expect(teacherPage.locator('[data-qb-blueprint-row="bp_l11_lavoisier_elements"]')).toContainText('L5');

    // 3. Jump directly from Coverage Matrix Slide Brief button for Draft Lesson 13 (lesson-9) into Stage 3 Slide Brief drawer
    await teacherPage.locator('[data-qb-matrix-tab="coverage"]').click();
    await teacherPage.locator('[data-qb-open-slide-brief="lesson-9"]').click();
    await expect(teacherPage.locator('[data-qb-brief-drawer]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-slide-brief-readiness]')).toContainText('Status: draft');
    const slideBrief = await teacherPage.locator('#qb-brief-preview').inputValue();
    expect(slideBrief).toContain('Stage 3 Slide Authoring Brief — Lesson 13');
    expect(slideBrief).toContain('elements-and-compounds/metal-properties-plan.html');
    expect(slideBrief).not.toContain('lesson-9-plan.html');
    await teacherPage.keyboard.press('Escape');

    // 4. Create an ungrounded Draft item targeting draft lesson-9 without slides; Save & Approve blocks, Save as Draft succeeds
    await teacherPage.locator('#qb-new-item-btn').click();
    await teacherPage.locator('#qb-ed-lesson').selectOption('lesson-9');
    await teacherPage.locator('#qb-ed-prompt').fill('State the formula for percentage yield.');
    await teacherPage.locator('#qb-ed-accepted').fill('(actual / theoretical) * 100');

    // Attempting Save & Approve without source slides must block with clear error
    await teacherPage.locator('#qb-edit-form button[data-save-mode="approved"]').click();
    await expect(teacherPage.locator('[data-qb-studio] .pilot-status-msg')).toHaveAttribute('data-tone', 'error');
    await expect(teacherPage.locator('[data-qb-studio] .pilot-status-msg')).toContainText('source slide');

    // Saving as Draft succeeds cleanly and marks item Ungrounded in Queue
    await teacherPage.locator('#qb-edit-form button[data-save-mode="draft"]').click();
    await expect(teacherPage.locator('.qb-queue-item.is-active')).toContainText('Ungrounded');
    await expect(teacherPage.locator('.qb-queue-item.is-active')).toContainText('State the formula for percentage yield.');
  } finally {
    await teacherCtx.close();
  }
});
