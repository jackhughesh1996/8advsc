import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from '@playwright/test';
import {
  extractUnitSlideIndex,
  validateQuestionBank,
} from '../scripts/verify-question-bank.js';
import {
  resolveUnifiedQuestionBank,
  materializeUnifiedItemTurn,
  evaluateUnifiedItemResponse,
} from '../assets/question-bank-engine.js';
import {
  validateStimulus,
  renderStimulusHtml,
  renderInteractiveStimulus,
  isSafeImageSrc,
} from '../assets/question-stimulus-renderer.js';
import { lintQuestionItem } from '../assets/question-quality-linter.js';
import { UNITS } from '../assets/course.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Build validator enforces slide grounding, 100% SC coverage, written eligibility, drift detection, and short_auto grading', () => {
  const unit = UNITS.find((u) => u.id === 'elements-and-compounds');
  expect(unit).toBeTruthy();

  const slideIndex = extractUnitSlideIndex(unit);
  const bankPath = resolve(process.cwd(), unit.dir, 'assets/question-bank.json');
  const canonicalBank = JSON.parse(readFileSync(bankPath, 'utf8'));

  // 1. Canonical bank passes cleanly
  const validResult = validateQuestionBank({ unit, bank: canonicalBank, slideIndex });
  expect(validResult.ok).toBe(true);
  expect(validResult.errors).toEqual([]);
  expect(Object.values(slideIndex).filter((l) => l.status === 'published').length).toBe(8);
  expect(validResult.normalizedBank.items.length).toBeGreaterThanOrEqual(30);

  // 2. Rejects non-existent sourceSlideIds
  const badSlideBank = structuredClone(canonicalBank);
  badSlideBank.items[0].grounding.sourceSlideIds = ['does-not-exist-slide'];
  const badSlideRes = validateQuestionBank({ unit, bank: badSlideBank, slideIndex });
  expect(badSlideRes.ok).toBe(false);
  expect(badSlideRes.errors.some((e) => e.includes('does not exist'))).toBe(true);

  // 3. Rejects slide whose data-sc-ids does not match item.scId
  const mismatchScBank = structuredClone(canonicalBank);
  const l5Item = mismatchScBank.items.find((i) => i.itemId === 'qb_l5_sc3_balance_fission_draft');
  const l5Sc1Slide = slideIndex['lesson-5'].slides.find((s) => s.scIds.includes('sc-1') && !s.scIds.includes('sc-3'));
  expect(l5Sc1Slide).toBeTruthy();
  l5Item.grounding.sourceSlideIds = [l5Sc1Slide.slideId];
  const mismatchRes = validateQuestionBank({ unit, bank: mismatchScBank, slideIndex });
  expect(mismatchRes.ok).toBe(false);
  expect(mismatchRes.errors.some((e) => e.includes('none of its cited slides'))).toBe(true);

  // 4. Rejects missing SC coverage on any published lesson
  const uncoveredScBank = structuredClone(canonicalBank);
  uncoveredScBank.items = uncoveredScBank.items.filter((i) => !(i.lessonId === 'lesson-8' && i.scId === 'sc-3'));
  const uncoveredRes = validateQuestionBank({ unit, bank: uncoveredScBank, slideIndex });
  expect(uncoveredRes.ok).toBe(false);
  expect(uncoveredRes.errors.some((e) => e.includes('lesson-8 sc-3'))).toBe(true);

  // 5. Rejects written_synthesis marked eligible for spacedPractice
  const badWrittenBank = structuredClone(canonicalBank);
  const writtenItem = badWrittenBank.items.find((i) => i.kind === 'written_synthesis');
  writtenItem.eligibility.spacedPractice = true;
  const badWrittenRes = validateQuestionBank({ unit, bank: badWrittenBank, slideIndex });
  expect(badWrittenRes.ok).toBe(false);
  expect(badWrittenRes.errors.some((e) => e.includes('eligibility.spacedPractice must be false'))).toBe(true);

  // 6. Slide drift detection flags previously approved items when slide hash changes
  const spL5 = canonicalBank.items.find((i) => i.itemId === 'sp_l5_fission_vs_fusion');
  const citedSlideId = spL5.grounding.sourceSlideIds[0];
  const drifted = resolveUnifiedQuestionBank({
    unitId: 'elements-and-compounds',
    reviewOverlays: [
      {
        itemId: 'sp_l5_fission_vs_fusion',
        status: 'approved',
        approvedSlideHashes: { [citedSlideId]: 'stale0000000' },
      },
    ],
    includeUnapproved: true,
  });
  const driftedItem = drifted.allBankItems.find((i) => i.itemId === 'sp_l5_fission_vs_fusion');
  expect(driftedItem.needsRecheck).toBe(true);
  expect(driftedItem.groundingMeta.changedSlideIds).toContain(citedSlideId);

  // 7. short_auto materialization & evaluation normalizes subscripts, case, and numeric tolerance
  const shortItem = canonicalBank.items.find((i) => i.itemId === 'qb_l5_sc3_balance_fission_draft');
  const turn = materializeUnifiedItemTurn({ item: shortItem, studentUid: 'stu-1', reviewNumber: 1 });
  expect(turn.renderedKind).toBe('structured');
  expect(evaluateUnifiedItemResponse({ turn, response: { text: '3' }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn, response: { text: '3 neutrons' }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn, response: { text: '2' }, bank: canonicalBank }).isCorrect).toBe(false);

  const formulaItem = canonicalBank.items.find((i) => i.itemId === 'qb_l8_sc3_ionic_formula_short');
  expect(formulaItem).toBeTruthy();
  const formulaTurn = materializeUnifiedItemTurn({ item: formulaItem, studentUid: 'stu-1', reviewNumber: 1 });
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: 'MgCl₂' }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: 'MgCl2' }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: 'mgcl2' }, bank: canonicalBank }).isCorrect).toBe(false);

  // 8. Quality linter blocks severe leaks (hint leak, asymmetric MCQ paren, missing visual, raw ÷, cross-SC skill) and warns on option length bias
  const skillMap = new Map(canonicalBank.microSkills.map((sk) => [sk.skillId, sk]));

  const hintLeakItem = {
    itemId: 'test_hint_leak',
    lessonId: 'lesson-5',
    scId: 'sc-3',
    skillId: 'l5-fission-fusion',
    kind: 'short_auto',
    prompt: 'How many neutrons are released?',
    acceptedAnswers: ['3'],
    numericAnswer: 3,
    inputHint: 'Enter a whole number (e.g. 3)',
    eligibility: { formative: true, spacedPractice: true },
  };
  const hintRes = lintQuestionItem({ item: hintLeakItem, skillMap, slideIndex });
  expect(hintRes.errors.some((e) => e.toLowerCase().includes('leaks the exact answer'))).toBe(true);

  const parenGiveawayItem = {
    itemId: 'test_paren_giveaway',
    lessonId: 'lesson-4',
    scId: 'sc-3',
    skillId: 'l4-alpha-decay',
    kind: 'static_mcq',
    prompt: 'What is the daughter nucleus?',
    options: ['A = 234, Z = 90 (Thorium-234)', 'A = 238, Z = 93', 'A = 234, Z = 92', 'A = 236, Z = 90'],
    correctOptionIndex: 0,
    optionMisconceptions: [null, 'beta-minus-decreases-z', 'alpha-leaves-z-unchanged', null],
    eligibility: { formative: true, spacedPractice: false },
  };
  const parenRes = lintQuestionItem({ item: parenGiveawayItem, skillMap, slideIndex });
  expect(parenRes.errors.some((e) => e.includes('parenthetical'))).toBe(true);

  const missingVisualItem = {
    itemId: 'test_missing_visual',
    lessonId: 'lesson-1',
    scId: 'sc-2',
    skillId: 'l1-particle-classify',
    kind: 'short_auto',
    prompt: 'Look at the particle diagram above and classify the sample.',
    acceptedAnswers: ['mixture'],
    eligibility: { formative: true, spacedPractice: true },
  };
  const visRes = lintQuestionItem({ item: missingVisualItem, skillMap, slideIndex });
  expect(visRes.errors.some((e) => e.toLowerCase().includes('no stimulus is attached'))).toBe(true);

  const rawDivItem = {
    itemId: 'test_raw_div',
    lessonId: 'lesson-6',
    scId: 'sc-2',
    skillId: 'l6-half-life-n',
    kind: 'short_auto',
    prompt: 'Calculate n = 24 ÷ 6.',
    acceptedAnswers: ['4'],
    numericAnswer: 4,
    eligibility: { formative: true, spacedPractice: true },
  };
  expect(lintQuestionItem({ item: rawDivItem, skillMap, slideIndex }).errors.some((e) => e.includes('÷'))).toBe(true);

  // Non-blocking style warning on option length bias
  const lengthBiasItem = {
    itemId: 'test_len_bias',
    lessonId: 'lesson-2',
    scId: 'sc-3',
    skillId: 'l2-nuclear-forces',
    kind: 'static_mcq',
    prompt: 'Which force binds nucleons together inside the atomic nucleus?',
    options: [
      'The short-range strong nuclear force overcomes electrostatic repulsion between protons across the nucleus',
      'Gravity alone',
      'Ionic attraction',
      'Magnetic pull',
    ],
    correctOptionIndex: 0,
    optionMisconceptions: [null, 'electron-loss-negative-sign', 'ionic-formula-unbalanced', null],
    eligibility: { formative: true, spacedPractice: false },
  };
  const biasRes = lintQuestionItem({ item: lengthBiasItem, skillMap, slideIndex });
  expect(biasRes.errors).toEqual([]);
  expect(biasRes.warnings.some((w) => w.toLowerCase().includes('length bias'))).toBe(true);

  // 9. All 6 declarative stimulus renderers validate & render safely
  const sampleStimuli = [
    {
      kind: 'particle_box',
      title: 'Sample',
      species: [{ id: 'a', label: 'A', color: 'blue' }],
      particles: [{ x: 80, y: 80, atoms: [{ species: 'a', dx: 0, dy: 0 }] }],
    },
    { kind: 'data_table', headers: ['Col A', 'Col B'], rows: [['1', '?']] },
    {
      kind: 'nuclide_equation',
      reactants: [{ a: 238, z: 92, sym: 'U' }],
      products: [{ aBlank: true, zBlank: true, sym: 'Th' }, { a: 4, z: 2, sym: 'He' }],
    },
    { kind: 'svg_graph', graphType: 'decay_curve', initialValue: 80, halfLife: 6, timeUnit: 'h' },
    { kind: 'periodic_snippet', highlightSymbols: ['Na', 'Cl'] },
    { kind: 'image', src: 'https://example.com/diagram.png', alt: 'Clean science diagram of atoms' },
  ];
  for (const st of sampleStimuli) {
    expect(validateStimulus(st)).toEqual([]);
    const html = renderStimulusHtml(st);
    expect(html).toContain(`data-stimulus-kind="${st.kind}"`);
  }
  expect(isSafeImageSrc('javascript:alert(1)')).toBe(false);
  expect(validateStimulus({ kind: 'image', src: 'http://insecure.example/x.png', alt: 'Short' }).length).toBeGreaterThan(0);

  // 10. Multi-blank (short_clozes) grading marks every blank independently & supports edge formatting
  const clozeItem = canonicalBank.items.find((i) => i.kind === 'short_clozes');
  expect(clozeItem).toBeTruthy();
  const clozeTurn = materializeUnifiedItemTurn({ item: clozeItem, studentUid: 'stu-1', reviewNumber: 1 });
  expect(clozeTurn.renderedKind).toBe('multi_blank');
  const fullAns = {};
  for (const f of clozeTurn.fields) {
    fullAns[f.key] = f.acceptedAnswers?.[0] ?? String(f.numericAnswer);
  }
  const clozePass = evaluateUnifiedItemResponse({ turn: clozeTurn, response: { fields: fullAns }, bank: canonicalBank });
  expect(clozePass.isCorrect).toBe(true);
  expect(Object.values(clozePass.fieldResults).every((r) => r.isCorrect)).toBe(true);
  const firstKey = clozeTurn.fields[0].key;
  const partialAns = { ...fullAns, [firstKey]: 'WRONG' };
  const clozeFail = evaluateUnifiedItemResponse({ turn: clozeTurn, response: { fields: partialAns }, bank: canonicalBank });
  expect(clozeFail.isCorrect).toBe(false);
  expect(clozeFail.fieldResults[firstKey].isCorrect).toBe(false);

  // 11. Verify all 4 user-reported short_clozes items + whitespace/punctuation tolerance + legacy blanks fallback
  const reportedCases = [
    { itemId: 'sp_l6_sc1_conservation_clozes', ans: { parent: '100', daughter: '300' } },
    { itemId: 'sp_l4_sc3_shielding_clozes', ans: { paperStopped: 'alpha.', thickLead: 'gamma' } },
    { itemId: 'sp_l3_sc3_crust_clozes', ans: { universe: 'Hydrogen', crust: 'Oxygen' } },
    { itemId: 'sp_l2_sc1_subatomic_clozes', ans: { proton: '+ 1', neutron: '0', electron: '- 1' } },
  ];
  for (const rc of reportedCases) {
    const it = canonicalBank.items.find((i) => i.itemId === rc.itemId);
    expect(it).toBeTruthy();
    const t = materializeUnifiedItemTurn({ item: it, studentUid: 'stu-1', reviewNumber: 1 });
    const resFields = evaluateUnifiedItemResponse({ turn: t, response: { fields: rc.ans }, bank: canonicalBank });
    expect(resFields.isCorrect).toBe(true);
    const resLegacy = evaluateUnifiedItemResponse({ turn: t, response: { blanks: rc.ans }, bank: canonicalBank });
    expect(resLegacy.isCorrect).toBe(true);
  }

  // Case sensitivity must still be enforced for chemical symbols/formulas
  const ionicItem = canonicalBank.items.find((i) => i.itemId === 'qb_l8_sc3_ionic_formula_short');
  const ionicTurn = materializeUnifiedItemTurn({ item: ionicItem, studentUid: 'stu-1', reviewNumber: 1 });
  expect(evaluateUnifiedItemResponse({ turn: ionicTurn, response: { text: 'mgcl2' }, bank: canonicalBank }).isCorrect).toBe(false);

  // 12. Interactive data_table rendering: pure table, mixed table+below, inline sentence, conductivity no-spoiler, structured single-blank, and static MCQ
  const consItem = canonicalBank.items.find((i) => i.itemId === 'sp_l6_sc1_conservation_clozes');
  const consTurn = materializeUnifiedItemTurn({ item: consItem, studentUid: 'stu-1', reviewNumber: 1 });
  const consTable = renderInteractiveStimulus(consTurn.stimulus, {
    enabled: true,
    mode: 'multi_blank',
    fields: consTurn.fields,
    values: { parent: '100', daughter: '300' },
  });
  expect(consTable.renderedKeys.has('parent')).toBe(true);
  expect(consTable.renderedKeys.has('daughter')).toBe(true);
  expect(consTable.html).toContain('data-sp-blank-key="parent"');
  expect(consTable.html).toContain('data-sp-blank-key="daughter"');

  const stabItem = canonicalBank.items.find((i) => i.itemId === 'sp_l4_sc1_stability_clozes');
  const stabTurn = materializeUnifiedItemTurn({ item: stabItem, studentUid: 'stu-1', reviewNumber: 1 });
  const stabTable = renderInteractiveStimulus(stabTurn.stimulus, {
    enabled: true,
    mode: 'multi_blank',
    fields: stabTurn.fields,
    values: {},
  });
  expect(stabTable.renderedKeys.has('neutrons')).toBe(true);
  expect(stabTable.renderedKeys.has('ratio')).toBe(false);

  const originsItem = canonicalBank.items.find((i) => i.itemId === 'sp_l3_sc1_origins_clozes');
  const originsTurn = materializeUnifiedItemTurn({ item: originsItem, studentUid: 'stu-1', reviewNumber: 1 });
  const originsTable = renderInteractiveStimulus(originsTurn.stimulus, {
    enabled: true,
    mode: 'multi_blank',
    fields: originsTurn.fields,
    values: {},
  });
  expect(originsTable.renderedKeys.has('fusionLimit')).toBe(true);
  expect(originsTable.renderedKeys.has('heavyEvent')).toBe(true);
  expect(originsTable.html).toContain('qb-table-input-inline');

  const condItem = canonicalBank.items.find((i) => i.itemId === 'sp_l8_sc2_conductivity_clozes');
  expect(JSON.stringify(condItem.stimulus.rows)).not.toContain('Free-moving Na');
  const condTurn = materializeUnifiedItemTurn({ item: condItem, studentUid: 'stu-1', reviewNumber: 1 });
  const condTable = renderInteractiveStimulus(condTurn.stimulus, {
    enabled: true,
    mode: 'multi_blank',
    fields: condTurn.fields,
    values: {},
  });
  expect(condTable.renderedKeys.has('solidSalt')).toBe(true);
  expect(condTable.renderedKeys.has('aqCarriers')).toBe(true);

  const hlAgeItem = canonicalBank.items.find((i) => i.itemId === 'qb_l6_sc2_age_draft_short');
  const hlAgeTurn = materializeUnifiedItemTurn({ item: hlAgeItem, studentUid: 'stu-1', reviewNumber: 1 });
  const hlAgeTable = renderInteractiveStimulus(hlAgeTurn.stimulus, {
    enabled: true,
    mode: 'structured',
    value: '3',
    inputId: 'sp-structured-input',
  });
  expect(hlAgeTable.usedStructuredInput).toBe(true);
  expect(hlAgeTable.html).toContain('id="sp-structured-input"');

  const mcqTableItem = canonicalBank.items.find((i) => i.itemId === 'qb_l6_sc1_random_conservation_mcq');
  const mcqHtml = renderStimulusHtml(mcqTableItem.stimulus);
  expect(mcqHtml).toContain('qb-blank-marker');
  expect(mcqHtml).not.toContain('<input');
});

test('Slide deep-link (#slide=<slideId>) opens lesson deck directly on the referenced slide', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/elements-and-compounds/fission-fusion-binding.html#slide=nuclear-fission`);
  const activeSlide = page.locator('section.slide.is-active');
  await expect(activeSlide).toHaveAttribute('data-slide-id', 'nuclear-fission');
});

test('Question Bank Review Studio E2E: Draft-to-Approved gate, side-by-side slide grounding, Formative Test picker, and live Spaced Practice sync', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const initialNowMs = Date.UTC(2026, 4, 10, 9, 0, 0);
  const harness = createVirtualFirebaseHarness({ initialNowMs });

  const teacherCtx = await browser.newContext({ baseURL });
  const studentCtx = await browser.newContext({ baseURL });
  const teacherPage = await teacherCtx.newPage();
  const studentPage = await studentCtx.newPage();

  try {
    for (const p of [teacherPage, studentPage]) {
      p.setDefaultTimeout(10_000);
      await mountVirtualFirebase(p, harness);
    }

    // 1. Teacher signs in, creates class, invites Student, and filters Spaced Practice to l5-fission-fusion
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('10S Question Bank Pilot');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('10S Question Bank Pilot');

    await teacherPage.locator('#invite-student-email').fill('student-qb@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Jordan P.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Filter class Spaced Practice bank to ONLY l5-fission-fusion (1 approved item + 1 draft item)
    await teacherPage.locator('#sp-toggle-config-btn').click();
    await expect(teacherPage.locator('[data-sp-config-panel]')).toBeVisible();
    const skillBoxes = teacherPage.locator('#sp-config-form input[name="skillId"]');
    const count = await skillBoxes.count();
    for (let i = 0; i < count; i += 1) {
      const box = skillBoxes.nth(i);
      const val = await box.getAttribute('value');
      if (val === 'l5-fission-fusion') await box.check();
      else await box.uncheck();
    }
    await teacherPage.locator('#sp-config-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText('Saved class spaced practice bank');

    // 2. Student signs in, accepts invite, and checks Spaced Practice: Draft item MUST NOT appear yet!
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('student-qb@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await expect(studentPage.locator('#student-practice-mount')).toContainText('Spaced Practice');
    await expect(studentPage.locator('[data-sp-due-count]')).toContainText('1 new');

    // Verify RBAC: Student cannot list teacher-only questionReviews collection
    const studentUser = { uid: 'uid-stu-qb', email: 'student-qb@pilot.test', emailVerified: true };
    let deniedReviews = false;
    try {
      harness.listSync(studentUser, 'units/elements-and-compounds/questionReviews', []);
    } catch (err) {
      deniedReviews = err?.code === 'permission-denied';
    }
    expect(deniedReviews).toBe(true);

    // 3. Teacher opens "Question Bank & Review" tab
    await teacherPage.locator('[data-pilot-tab="bank"]').click();
    await expect(teacherPage.locator('[data-qb-studio]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toContainText('L1');
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toContainText('L8');

    // Verify live parametric sample rolling
    await teacherPage.locator('#qb-kind-filter').selectOption('parametric');
    await expect(teacherPage.locator('#qb-roll-variant-btn')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-inspector]')).toContainText('Sample variant #1');
    await teacherPage.locator('#qb-roll-variant-btn').click();
    await expect(teacherPage.locator('[data-qb-inspector]')).toContainText('Sample variant #2');
    await teacherPage.locator('#qb-reset-filters-btn').click();

    // Filter to Draft items and inspect qb_l5_sc3_balance_fission_draft side-by-side with its slide excerpt
    await teacherPage.locator('[data-qb-status-filter="draft"]').click();
    await teacherPage.locator('[data-qb-select-item="qb_l5_sc3_balance_fission_draft"]').click();
    await expect(teacherPage.locator('[data-qb-inspector="qb_l5_sc3_balance_fission_draft"]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toContainText('Nuclear Fission & Chain Reactions');
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toContainText('Uranium-235 Fission Equation');
    const openSlideHref = await teacherPage.locator('[data-qb-grounding-pane] a[href*="#slide=nuclear-fission"]').getAttribute('href');
    expect(openSlideHref).toContain('fission-fusion-binding.html#slide=nuclear-fission');

    // Verify visual nuclide equation renders on qb_l5_sc3_balance_fission_draft in Review Studio
    await expect(teacherPage.locator('[data-qb-inspector="qb_l5_sc3_balance_fission_draft"] [data-stimulus-kind="nuclide_equation"]')).toBeVisible();

    // Approve qb_l5_sc3_balance_fission_draft
    await teacherPage.locator('#qb-review-note-input').fill('Verified against Lesson 5 Slide 08 U-235 equation.');
    await teacherPage.locator('#qb-approve-btn').click();
    await expect(teacherPage.locator('[data-qb-studio]')).toContainText('Approved "qb_l5_sc3_balance_fission_draft"');

    // 4. Teacher opens Formative Test composer and verifies "Add from Approved Bank" shows approved item & hides still-draft items
    await teacherPage.locator('[data-pilot-tab="teacher"]').click();
    await teacherPage.locator('#ft-new-test-btn').click();
    await teacherPage.locator('#ft-toggle-bank-picker-btn').click();
    await expect(teacherPage.locator('[data-ft-bank-drawer]')).toBeVisible();
    await expect(teacherPage.locator('[data-ft-bank-item="qb_l5_sc3_balance_fission_draft"]')).toBeVisible();
    await expect(teacherPage.locator('[data-ft-bank-item="qb_l6_sc2_age_draft_short"]')).toHaveCount(0);

    // Insert approved item into the Formative Test draft
    await teacherPage.locator('[data-ft-bank-add="qb_l5_sc3_balance_fission_draft"]').click();
    await expect(teacherPage.locator('[data-ft-q-prompt="0"]')).toHaveValue(/Uranium-235/);

    // 5. Student refreshes Spaced Practice -> newly approved short_auto item now appears (2 new items!) with visual stimulus and auto-marks both blanks
    await studentPage.reload();
    await expect(studentPage.locator('[data-sp-due-count]')).toContainText('2 new');
    await studentPage.locator('#sp-start-plain-btn').click();

    let sawShortAuto = false;
    let sawStimulus = false;
    for (let step = 0; step < 2; step += 1) {
      const promptText = (await studentPage.locator('.ft-question-prompt').textContent()) || '';
      if (await studentPage.locator('[data-stimulus-kind]').count()) {
        sawStimulus = true;
      }
      const structInput = studentPage.locator('#sp-structured-input');
      if (await structInput.isVisible()) {
        sawShortAuto = true;
        const ans = /Uranium-235|neutrons/i.test(promptText) ? '3' : 'Nuclear fusion';
        await structInput.fill(ans);
        await studentPage.locator('#sp-check-btn').click();
        await expect(studentPage.locator('[data-sp-feedback]')).toContainText('Correct!');
      } else {
        await studentPage.locator('.ft-mcq-option', { hasText: 'Nuclear fusion' }).first().click();
        await studentPage.locator('#sp-check-btn').click();
        await expect(studentPage.locator('[data-sp-feedback]')).toContainText('Correct!');
      }
      await studentPage.locator('#sp-next-btn').click();
    }
    expect(sawShortAuto).toBe(true);
    expect(sawStimulus).toBe(true);
    await expect(studentPage.locator('[data-sp-session-summary="plain"]')).toContainText('100%');

    // 6. Teacher reverts qb_l5_sc3_balance_fission_draft back to Draft -> immediately hidden from Student bank again
    await teacherPage.locator('[data-pilot-tab="bank"]').click();
    await teacherPage.locator('[data-qb-status-filter="approved"]').click();
    await teacherPage.locator('[data-qb-select-item="qb_l5_sc3_balance_fission_draft"]').click();
    await teacherPage.locator('#qb-revert-draft-btn').click();
    await expect(teacherPage.locator('[data-qb-studio]')).toContainText('Saved "qb_l5_sc3_balance_fission_draft" as Draft');

    // Advance clock 2 days so answered cards become due again; only 1 approved item (sp_l5_fission_vs_fusion) should appear!
    harness.advanceTime(2 * 24 * 60 * 60 * 1000);
    await studentPage.reload();
    await expect(studentPage.locator('[data-sp-due-count] .sp-kpi-val')).toHaveText('1');
  } finally {
    await teacherCtx.close();
    await studentCtx.close();
  }
});
