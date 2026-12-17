import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from '@playwright/test';
import {
  extractUnitSlideIndex,
  validateQuestionBank,
} from '../scripts/verify-question-bank.js';
import {
  resolveUnifiedQuestionBank,
  groupItemsByLessonAndSc,
  materializeUnifiedItemTurn,
  evaluateUnifiedItemResponse,
} from '../assets/question-bank-engine.js';
import {
  deriveScRubric,
  deriveTestRubric,
  computeScLevelAttainment,
  renderRubricsMarkdown,
} from '../assets/lesson-criteria.js';
import {
  validateStimulus,
  renderStimulusHtml,
  renderInteractiveStimulus,
  isSafeImageSrc,
  encodeStimulusForFirestore,
  decodeStimulusFromFirestore,
} from '../assets/question-stimulus-renderer.js';
import { lintQuestionItem } from '../assets/question-quality-linter.js';
import { buildAiRevisionBrief } from '../assets/question-audit-brief.js';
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

  // 6b. Retired canonical items (e.g. qb_l3_sc1_origins_written) stay excluded even if stale Firestore overlays remain
  const withRetiredOverlay = resolveUnifiedQuestionBank({
    unitId: 'elements-and-compounds',
    reviewOverlays: [
      {
        itemId: 'qb_l3_sc1_origins_written',
        status: 'draft',
        auditState: 'needs_ai_revision',
        overrides: {
          lessonId: 'lesson-3',
          scId: 'sc-1',
          skillId: 'l3-sc1-hotter-cores-synthesis',
          kind: 'written_synthesis',
          prompt: 'Legacy retired SAQ.',
          maxMarks: 4,
        },
      },
    ],
    includeUnapproved: true,
  });
  expect(withRetiredOverlay.allBankItems.some((i) => i.itemId === 'qb_l3_sc1_origins_written')).toBe(false);
  expect(withRetiredOverlay.allBankItems.some((i) => i.itemId === 'qb_l3_sc1_hotter_cores_mcq')).toBe(true);
  expect(withRetiredOverlay.allBankItems.some((i) => i.itemId === 'qb_l3_sc1_stages_clozes')).toBe(true);

  // 7. short_auto / parametric_structured materialization & evaluation normalizes subscripts, case, and numeric tolerance
  const shortItem = canonicalBank.items.find((i) => i.itemId === 'qb_l5_sc3_balance_fission_draft');
  const turn = materializeUnifiedItemTurn({ item: shortItem, studentUid: 'stu-1', reviewNumber: 1 });
  expect(turn.renderedKind).toBe('structured');
  const expectedK = turn.evalMeta.numericAnswer;
  const wrongK = expectedK === 3 ? 2 : 3;
  expect(evaluateUnifiedItemResponse({ turn, response: { text: String(expectedK) }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn, response: { text: `${expectedK} neutrons` }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn, response: { text: String(wrongK) }, bank: canonicalBank }).isCorrect).toBe(false);

  const formulaItem = canonicalBank.items.find((i) => i.itemId === 'sp_l8_sc3_ionic_formula_param');
  expect(formulaItem).toBeTruthy();
  const formulaTurn = materializeUnifiedItemTurn({ item: formulaItem, studentUid: 'stu-1', reviewNumber: 1 });
  const asciiFormula = formulaTurn.evalMeta.acceptedAnswers[0];
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: formulaTurn.evalMeta.expectedDisplay }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: asciiFormula }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: asciiFormula.toLowerCase() }, bank: canonicalBank }).isCorrect).toBe(false);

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

  const clozeDirectLeakItem = {
    itemId: 'test_cloze_direct_leak',
    lessonId: 'lesson-2',
    scId: 'sc-1',
    skillId: 'l2-subatomic-props',
    kind: 'short_clozes',
    prompt: 'Complete the electron mass.',
    fields: [
      { key: 'electronMass', label: 'Relative mass', acceptedAnswers: ['negligible', '1/1836'], placeholder: 'Negligible or 1/1836' },
      { key: 'electronLoc', label: 'Location', acceptedAnswers: ['shells'], placeholder: 'Region' },
    ],
    eligibility: { formative: true, spacedPractice: true },
  };
  expect(lintQuestionItem({ item: clozeDirectLeakItem, skillMap, slideIndex }).errors.some((e) => e.toLowerCase().includes('leaks its exact answer'))).toBe(true);

  const clozeBinaryCueItem = {
    itemId: 'test_cloze_binary_cue',
    lessonId: 'lesson-2',
    scId: 'sc-1',
    skillId: 'l2-subatomic-props',
    kind: 'short_clozes',
    prompt: 'Compare particle masses.',
    fields: [
      { key: 'massRank', label: 'Rank', acceptedAnswers: ['highest'], placeholder: 'highest or lowest' },
      { key: 'electronMass', label: 'Relative mass', acceptedAnswers: ['negligible', '1/1836'], placeholder: 'Word or fraction' },
    ],
    eligibility: { formative: true, spacedPractice: true },
  };
  expect(lintQuestionItem({ item: clozeBinaryCueItem, skillMap, slideIndex }).errors).toEqual([]);

  const fixedMassLocItem = canonicalBank.items.find((i) => i.itemId === 'qb_l2_sc1_mass_loc_clozes');
  expect(fixedMassLocItem).toBeTruthy();
  expect(fixedMassLocItem.fields.find((f) => f.key === 'electronMass')?.placeholder).toBe('Word or fraction');
  expect(lintQuestionItem({ item: fixedMassLocItem, skillMap, slideIndex }).errors).toEqual([]);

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

  const unsplit3mSaq = {
    itemId: 'test_unsplit_3m_saq',
    lessonId: 'lesson-4',
    scId: 'sc-2',
    skillId: 'l4-decay-alpha',
    kind: 'written_synthesis',
    prompt: 'Explain alpha decay completely.',
    maxMarks: 3,
    markingGuide: 'Good explanation.',
    eligibility: { formative: true, spacedPractice: false },
  };
  expect(lintQuestionItem({ item: unsplit3mSaq, skillMap, slideIndex }).errors.some((e) => e.includes('must define structured parts[]'))).toBe(true);

  const split3mSaq = {
    itemId: 'test_split_3m_saq',
    lessonId: 'lesson-4',
    scId: 'sc-2',
    skillId: 'l4-decay-alpha',
    kind: 'written_synthesis',
    prompt: 'A nucleus of radium-226 emits an alpha particle.',
    maxMarks: 3,
    parts: [
      { label: 'a', prompt: 'State how A and Z change.', maxMarks: 2, markingGuide: '1m: A drops by 4; 1m: Z drops by 2.' },
      { label: 'b', prompt: 'Name the daughter element.', maxMarks: 1, markingGuide: '1m: Radon (Rn).' },
    ],
    markingGuide: '(a) [2m] A drops by 4; Z drops by 2. (b) [1m] Radon.',
    eligibility: { formative: true, spacedPractice: false },
  };
  expect(lintQuestionItem({ item: split3mSaq, skillMap, slideIndex }).errors).toEqual([]);

  const fullCosmicHtml = renderStimulusHtml({ kind: 'svg_graph', graphType: 'cosmic_abundance', range: 'full' });
  expect(fullCosmicHtml).toContain('Even Z');
  expect(fullCosmicHtml).toContain('Odd Z');
  expect(fullCosmicHtml).toContain('Li–B');
  expect(fullCosmicHtml).toContain('Fe');
  expect(fullCosmicHtml).toContain('92');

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

  // Case sensitivity must still be enforced for chemical symbols/formulas (ionic & covalent)
  const covItem = canonicalBank.items.find((i) => i.itemId === 'sp_l8_sc3_covalent_param');
  const covTurn = materializeUnifiedItemTurn({ item: covItem, studentUid: 'stu-1', reviewNumber: 1 });
  const covAscii = covTurn.evalMeta.acceptedAnswers[0];
  expect(evaluateUnifiedItemResponse({ turn: covTurn, response: { text: covTurn.evalMeta.expectedDisplay }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn: covTurn, response: { text: covAscii }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn: covTurn, response: { text: covAscii.toLowerCase() }, bank: canonicalBank }).isCorrect).toBe(false);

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

  const hlAgeItem = canonicalBank.items.find((i) => i.itemId === 'sp_l6_sc2_from_data_param');
  const hlAgeTurn = materializeUnifiedItemTurn({ item: hlAgeItem, studentUid: 'stu-1', reviewNumber: 1 });
  const hlAgeTable = renderInteractiveStimulus(hlAgeTurn.stimulus, {
    enabled: true,
    mode: 'structured',
    value: String(hlAgeTurn.evalMeta.numericAnswer),
    inputId: 'sp-structured-input',
  });
  expect(hlAgeTable.usedStructuredInput).toBe(true);
  expect(hlAgeTable.html).toContain('id="sp-structured-input"');

  const mcqTableItem = canonicalBank.items.find((i) => i.itemId === 'qb_l6_sc1_random_conservation_mcq');
  const mcqHtml = renderStimulusHtml(mcqTableItem.stimulus);
  expect(mcqHtml).toContain('qb-blank-marker');
  expect(mcqHtml).not.toContain('<input');

  // 13. Firestore stimulus codec strips all direct nested arrays across every canonical item and round-trips cleanly
  const hasDirectNestedArray = (val) => {
    if (!val || typeof val !== 'object') return false;
    if (Array.isArray(val)) return val.some((el) => Array.isArray(el) || hasDirectNestedArray(el));
    return Object.values(val).some(hasDirectNestedArray);
  };
  let encodedCount = 0;
  for (const item of canonicalBank.items) {
    if (!item.stimulus) continue;
    encodedCount += 1;
    const encoded = encodeStimulusForFirestore(item.stimulus);
    expect(hasDirectNestedArray(encoded)).toBe(false);
    const decoded = decodeStimulusFromFirestore(encoded);
    expect(decoded).toEqual(item.stimulus);
    expect(renderStimulusHtml(encoded)).toContain(`data-stimulus-kind="${item.stimulus.kind}"`);
  }
  expect(encodedCount).toBeGreaterThanOrEqual(28);

  // 14. Variable-depth Sub-SC rubrics (natural K = 1, 2, 3), sequential level attainment, & Markdown export
  const l3Sc3Rubric = deriveScRubric(slideIndex['lesson-3'].successCriteria.find((c) => c.id === 'sc-3'), slideIndex['lesson-3']);
  expect(l3Sc3Rubric.maxLevel).toBe(1);
  expect(l3Sc3Rubric.bands.map((b) => b.label)).toEqual(['Core']);

  const l1Sc3Rubric = deriveScRubric(slideIndex['lesson-1'].successCriteria.find((c) => c.id === 'sc-3'), slideIndex['lesson-1']);
  expect(l1Sc3Rubric.maxLevel).toBe(2);
  expect(l1Sc3Rubric.bands.map((b) => b.label)).toEqual(['Foundation', 'Proficient']);

  const l1Sc2Rubric = deriveScRubric(slideIndex['lesson-1'].successCriteria.find((c) => c.id === 'sc-2'), slideIndex['lesson-1']);
  expect(l1Sc2Rubric.maxLevel).toBe(2);
  expect(l1Sc2Rubric.bands.map((b) => b.label)).toEqual(['Foundation', 'Proficient']);

  const l4Sc2Rubric = deriveScRubric(slideIndex['lesson-4'].successCriteria.find((c) => c.id === 'sc-2'), slideIndex['lesson-4']);
  expect(l4Sc2Rubric.maxLevel).toBe(3);
  expect(l4Sc2Rubric.bands.map((b) => b.label)).toEqual(['Developing', 'Proficient', 'Extending']);

  const testRubric2 = deriveTestRubric([
    { skillId: 'l1-symbol-identify', level: 1, levelLabel: 'Foundation', canDo: 'Match common element symbols' },
    { skillId: 'l1-symbol-latin', level: 2, levelLabel: 'Proficient', canDo: 'Recall Latin symbols' },
  ]);
  expect(testRubric2.map((b) => [b.level, b.label])).toEqual([
    [1, 'Foundation'],
    [2, 'Proficient'],
  ]);

  const seqBlocked = computeScLevelAttainment(
    [
      { level: 1, stage: 'mastered' },
      { level: 2, stage: 'building' },
      { level: 3, stage: 'mastered' },
    ],
    l4Sc2Rubric
  );
  expect(seqBlocked.attainedLevel).toBe(1);
  expect(seqBlocked.buildingLevel).toBe(2);

  const mdExport = renderRubricsMarkdown({
    unitTitle: 'Elements and Compounds',
    lessons: Object.values(slideIndex).filter((l) => l.status === 'published'),
  });
  expect(mdExport).toContain('# Elements and Compounds — Success Criteria & Variable-Depth Mastery Rubrics');
  expect(mdExport).toContain('(3 levels)');
  expect(mdExport).toContain('(1 level)');

  // 15. Build validation enforces Sub-SC completeness & mode coverage on published lessons, warns on drafts
  const noSubSlideIndex = structuredClone(slideIndex);
  delete noSubSlideIndex['lesson-8'].successCriteria[2].subCriteria;
  const pubMissingSubRes = validateQuestionBank({ unit, bank: canonicalBank, slideIndex: noSubSlideIndex });
  expect(pubMissingSubRes.ok).toBe(false);
  expect(pubMissingSubRes.errors.some((e) => e.includes('must define at least one subCriteria[]'))).toBe(true);

  const nonContigSlideIndex = structuredClone(slideIndex);
  nonContigSlideIndex['lesson-4'].successCriteria[1].subCriteria[4].level = 5;
  const nonContigRes = validateQuestionBank({ unit, bank: canonicalBank, slideIndex: nonContigSlideIndex });
  expect(nonContigRes.ok).toBe(false);
  expect(nonContigRes.errors.some((e) => e.includes('contiguous integers 1..K'))).toBe(true);

  const missingMicroSkillBank = structuredClone(canonicalBank);
  missingMicroSkillBank.microSkills = missingMicroSkillBank.microSkills.filter((sk) => sk.skillId !== 'l4-decay-alpha');
  const parityRes = validateQuestionBank({ unit, bank: missingMicroSkillBank, slideIndex });
  expect(parityRes.ok).toBe(false);
  expect(parityRes.errors.some((e) => e.includes('"l4-decay-alpha"') && e.includes('missing a matching microSkills[]'))).toBe(true);

  const missingSrsBank = structuredClone(canonicalBank);
  missingSrsBank.items = missingSrsBank.items.map((it) =>
    it.skillId === 'l1-sc4-symbols-standard'
      ? { ...it, eligibility: { ...it.eligibility, spacedPractice: false } }
      : it
  );
  const missingSrsRes = validateQuestionBank({ unit, bank: missingSrsBank, slideIndex });
  expect(missingSrsRes.ok).toBe(false);
  expect(missingSrsRes.errors.some((e) => e.includes('requires spacedPractice coverage') && e.includes('l1-sc4-symbols-standard'))).toBe(true);

  expect(validResult.warnings.some((w) => w.includes('Draft Success Criterion lesson-9'))).toBe(true);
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
  // Seed draft overlays in virtual Firestore so Draft-to-Approved E2E workflow stays independent of canonical bank approvals
  harness.applyOps(
    { uid: 'admin-uid', email: 'jackhughes.h@gmail.com', emailVerified: true },
    ['qb_l5_sc3_balance_fission_draft', 'sp_l6_sc2_from_data_param'].flatMap((draftId) => [
      {
        type: 'set',
        path: `units/elements-and-compounds/questionReviews/${draftId}`,
        data: {
          unitId: 'elements-and-compounds',
          itemId: draftId,
          status: 'draft',
          overrides: {},
          approvedSlideHashes: {},
        },
      },
      {
        type: 'set',
        path: `units/elements-and-compounds/approvedBank/${draftId}`,
        data: {
          unitId: 'elements-and-compounds',
          itemId: draftId,
          status: 'draft',
          spacedPractice: false,
          itemPayload: null,
        },
      },
    ])
  );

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

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-qb@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Jordan P.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Filter class Spaced Practice bank to ONLY l5-fission-fusion (1 approved item + 1 draft item)
    await teacherPage.locator('[data-teacher-tab="practice-insights"]').click();
    await teacherPage.locator('[data-sp-teacher-tab="settings"]').click();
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
    await studentPage.locator('[data-student-tab="practice"]').click();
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

    // 3. Teacher opens "Question Bank & Review" tab inside Curriculum sidebar group (Coverage Matrix & Slides start collapsed in toolbar drawers)
    await expect(teacherPage.locator('#teacherLeftRail .sn-rail-curriculum [data-teacher-tab="bank"]')).toBeVisible();
    await teacherPage.locator('[data-teacher-tab="bank"]').click();
    await expect(teacherPage.locator('#teacherLeftRail')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-studio]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toHaveCount(0);
    await teacherPage.locator('#qb-toggle-matrix-btn').click();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toContainText('L1');
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toContainText('L8');
    await teacherPage.locator('[data-qb-close-drawer]').click();

    // Verify live parametric sample rolling + Variant 1|2|3 switcher tabs (never repeating consecutive identical variants)
    await teacherPage.locator('#qb-kind-filter').selectOption('parametric');
    await expect(teacherPage.locator('#qb-roll-variant-btn')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-inspector]')).toContainText('Sample variant #1');
    const v0Sig = await teacherPage.locator('[data-qb-student-preview]').evaluate((el) => {
      const aria = el.querySelector('[data-stimulus-kind] svg, [data-stimulus-kind]')?.getAttribute('aria-label') || '';
      const ans = el.querySelector('.qb-answer-block, .qb-options-list')?.textContent || '';
      return `${aria}::${ans}`;
    });
    await teacherPage.locator('[data-qb-variant-tab="1"]').click();
    await expect(teacherPage.locator('[data-qb-parametric-samples]')).toContainText(/Variant 2 · Seed #\d+/);
    const v1Sig = await teacherPage.locator('[data-qb-student-preview]').evaluate((el) => {
      const aria = el.querySelector('[data-stimulus-kind] svg, [data-stimulus-kind]')?.getAttribute('aria-label') || '';
      const ans = el.querySelector('.qb-answer-block, .qb-options-list')?.textContent || '';
      return `${aria}::${ans}`;
    });
    expect(v1Sig).not.toBe(v0Sig);
    await teacherPage.locator('#qb-roll-variant-btn').click();
    await expect(teacherPage.locator('[data-qb-inspector]')).toContainText('Sample variant #2');
    await teacherPage.locator('#qb-reset-filters-btn').click();

    // Filter to Draft items and inspect qb_l5_sc3_balance_fission_draft + open Slide Grounding drawer
    await teacherPage.locator('[data-qb-status-filter="draft"]').click();
    await teacherPage.locator('[data-qb-select-item="qb_l5_sc3_balance_fission_draft"]').click();
    await expect(teacherPage.locator('[data-qb-inspector="qb_l5_sc3_balance_fission_draft"]')).toBeVisible();
    await teacherPage.locator('#qb-toggle-grounding-btn').click();
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toContainText('Nuclear Fission & Chain Reactions');
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toContainText('Uranium-235 Fission Equation');
    const openSlideHref = await teacherPage.locator('[data-qb-grounding-pane] a[href*="#slide=nuclear-fission"]').getAttribute('href');
    expect(openSlideHref).toContain('fission-fusion-binding.html#slide=nuclear-fission');
    await teacherPage.locator('[data-qb-close-drawer]').click();

    // Verify visual nuclide equation renders on qb_l5_sc3_balance_fission_draft in Review Studio
    await expect(teacherPage.locator('[data-qb-inspector="qb_l5_sc3_balance_fission_draft"] [data-stimulus-kind="nuclide_equation"]')).toBeVisible();

    // Approve qb_l5_sc3_balance_fission_draft
    await teacherPage.locator('#qb-review-note-input').fill('Verified against Lesson 5 Slide 08 U-235 equation.');
    await teacherPage.locator('#qb-approve-btn').click();
    await expect(teacherPage.locator('[data-qb-studio]')).toContainText('Approved "qb_l5_sc3_balance_fission_draft"');

    // 4. Teacher opens Formative Test composer and verifies "Add from Approved Bank" shows approved item & hides still-draft items
    await teacherPage.locator('[data-teacher-tab="tests"]').click();
    await teacherPage.locator('#ft-new-test-btn').click();
    await teacherPage.locator('#ft-toggle-bank-picker-btn').click();
    await expect(teacherPage.locator('[data-ft-bank-drawer]')).toBeVisible();
    await expect(teacherPage.locator('[data-ft-bank-item="qb_l5_sc3_balance_fission_draft"]')).toBeVisible();
    await expect(teacherPage.locator('[data-ft-bank-item="sp_l6_sc2_from_data_param"]')).toHaveCount(0);

    // Insert approved item into the Formative Test draft
    await teacherPage.locator('[data-ft-bank-add="qb_l5_sc3_balance_fission_draft"]').click();
    await expect(teacherPage.locator('[data-ft-q-prompt="0"]')).toHaveValue(/nuclear fission equation/i);

    // 5. Student refreshes Spaced Practice -> newly approved short_auto item now appears (2 new items!) with visual stimulus and auto-marks both blanks
    await studentPage.reload();
    await studentPage.locator('[data-student-tab="practice"]').click();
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
        const ans = /free neutrons/i.test(promptText)
          ? (/Ba-141|Te-137/.test(promptText) ? '3' : '2')
          : 'Nuclear fusion';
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
    await teacherPage.locator('[data-teacher-tab="bank"]').click();
    await teacherPage.locator('[data-qb-status-filter="approved"]').click();
    await teacherPage.locator('[data-qb-select-item="qb_l5_sc3_balance_fission_draft"]').click();
    await teacherPage.locator('#qb-revert-draft-btn').click();
    await expect(teacherPage.locator('[data-qb-studio]')).toContainText('Saved "qb_l5_sc3_balance_fission_draft" as Draft');

    // Advance clock 2 days so answered cards become due again; only 1 approved item (sp_l5_fission_vs_fusion) should appear!
    harness.advanceTime(2 * 24 * 60 * 60 * 1000);
    await studentPage.reload();
    await studentPage.locator('[data-student-tab="practice"]').click();
    await expect(studentPage.locator('[data-sp-due-count] .sp-kpi-val')).toHaveText('1');
  } finally {
    await teacherCtx.close();
    await studentCtx.close();
  }
});

test('groupItemsByLessonAndSc orders strictly by Lesson -> SC -> itemId and buildAiRevisionBrief compiles structured Markdown', () => {
  const bank = resolveUnifiedQuestionBank({
    unitId: 'elements-and-compounds',
    reviewOverlays: [
      {
        itemId: 'qb_l5_sc3_balance_fission_draft',
        status: 'draft',
        auditState: 'verified',
      },
      {
        itemId: 'sp_l6_sc2_from_data_param',
        status: 'draft',
        auditState: 'needs_ai_revision',
        aiFeedbackTags: ['wrong_sc', 'needs_visual'],
        aiFeedbackText: 'Move this to SC-3 and add a half-life decay curve stimulus.',
        aiFeedbackTargetScId: 'sc-3',
      },
    ],
    includeUnapproved: true,
  });

  const groups = groupItemsByLessonAndSc({
    items: bank.allBankItems,
    slideIndex: bank.slideIndex,
  });
  expect(groups.length).toBeGreaterThan(8);

  // Verify strict curriculum order: lessonNumber ascending, scId ascending, itemId ascending within group
  for (let i = 1; i < groups.length; i += 1) {
    const prev = groups[i - 1];
    const curr = groups[i];
    const cmp =
      prev.lessonNumber !== curr.lessonNumber
        ? prev.lessonNumber - curr.lessonNumber
        : prev.scId.localeCompare(curr.scId, undefined, { numeric: true });
    expect(cmp).toBeLessThanOrEqual(0);
    const ids = curr.items.map((x) => x.itemId);
    expect(ids).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
  }

  const brief = buildAiRevisionBrief({
    unitId: bank.unitId,
    unitTitle: bank.unitTitle,
    unitDir: bank.unitDir,
    items: bank.allBankItems,
    auditNotes: [
      {
        noteId: 'note_l8_gap',
        lessonId: 'lesson-8',
        scId: 'sc-3',
        noteText: 'Add 2 ionic formula cloze items pairing Group 2 and Group 17 ions.',
      },
    ],
    slideIndex: bank.slideIndex,
    globalNote: 'Prioritise visual stimulus additions first.',
    generatedAtIso: '2026-05-10',
  });

  expect(brief).toContain('# Question Bank AI Revision Brief — Elements & Compounds');
  expect(brief).toContain('1 flagged question(s) · 1 SC gap request(s) · 1 verified');
  expect(brief).toContain('## Global Teacher Instructions');
  expect(brief).toContain('Prioritise visual stimulus additions first.');
  expect(brief).toContain('### `sp_l6_sc2_from_data_param` — Lesson 8 · SC-2');
  expect(brief).toContain('**Requested Target SC**: SC-3');
  expect(brief).toContain('Wrong SC (`wrong_sc`), Needs visual (`needs_visual`)');
  expect(brief).toContain('Move this to SC-3 and add a half-life decay curve stimulus.');
  expect(brief).toContain('### Lesson 12 · SC-3');
  expect(brief).toContain('Add 2 ionic formula cloze items pairing Group 2 and Group 17 ions.');
  expect(brief).toContain('`note_l8_gap`');
});

test('Question Bank Zero-Scroll Focus Audit Mode, Variant Tabs, Drawers, Firestore Persistence & AI Brief E2E', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const harness = createVirtualFirebaseHarness({ initialNowMs: Date.UTC(2026, 4, 12, 9, 0, 0) });
  const teacherCtx = await browser.newContext({ baseURL, viewport: { width: 1366, height: 768 } });
  const teacherPage = await teacherCtx.newPage();

  try {
    teacherPage.setDefaultTimeout(10_000);
    await mountVirtualFirebase(teacherPage, harness);

    // Confirm RBAC blocks non-teacher access to auditNotes
    const studentUser = { uid: 'uid-stu-audit', email: 'student-audit@pilot.test', emailVerified: true };
    let deniedAuditNotes = false;
    try {
      harness.listSync(studentUser, 'units/elements-and-compounds/auditNotes', []);
    } catch (err) {
      deniedAuditNotes = err?.code === 'permission-denied';
    }
    expect(deniedAuditNotes).toBe(true);

    // 1. Teacher signs in (with 0 classes) and opens Question Bank & Review from the Curriculum sidebar group
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#teacherLeftRail .sn-rail-curriculum [data-teacher-tab="bank"]')).toBeVisible();
    await teacherPage.locator('[data-teacher-tab="bank"]').click();
    await expect(teacherPage.locator('#teacherLeftRail')).toBeVisible();

    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('0 Verified');
    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('0 Flagged for AI');
    await expect(teacherPage.locator('[data-qb-queue-group]').first()).toContainText('L1 · SC-1');
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toHaveCount(0);
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toHaveCount(0);

    // 1b. Standard View opens side-by-side (Student View on left, Audit Feedback dock on right)
    const stdSplitGeometry = await teacherPage.evaluate(() => {
      const stage = document.querySelector('.qb-inspector-stage')?.getBoundingClientRect();
      const dock = document.querySelector('.qb-inspector-dock')?.getBoundingClientRect();
      return { stage, dock };
    });
    expect(stdSplitGeometry.stage).toBeTruthy();
    expect(stdSplitGeometry.dock).toBeTruthy();
    expect(stdSplitGeometry.dock.left).toBeGreaterThanOrEqual(stdSplitGeometry.stage.right - 2);
    expect(Math.abs(stdSplitGeometry.dock.top - stdSplitGeometry.stage.top)).toBeLessThanOrEqual(40);

    // 1c. Save feedback on L1 SC-2 formula_subscripts data_table item + particle_box lattice item
    await teacherPage.locator('[data-qb-select-item="qb_l1_sc2_subscript_short"]').click();
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="data_table"]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="particle_box"]')).toHaveCount(0);
    await teacherPage.locator('[data-qb-feedback-tag="wording_unclear"]').click();
    await teacherPage.locator('#qb-feedback-text').fill('Clarify how subscripts count atoms in a single H2O molecule.');
    await teacherPage.locator('#qb-flag-ai-next-btn').click();

    // Inline status banner renders right above Save buttons with ok tone (no silent failure or truncated pill)
    await expect(teacherPage.locator('[data-qb-inline-status]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-inline-status]')).toHaveAttribute('data-tone', 'ok');
    await expect(teacherPage.locator('[data-qb-inline-status]')).toContainText('Saved AI feedback');
    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('1 Flagged for AI');

    // Verify Save & Next advanced to next L1 SC-2 item alphabetically, then verify L1 SC-2 particle_box molecule item
    await expect(teacherPage.locator('[data-qb-inspector="qb_l1_sc2_subscripts_mcq"]')).toBeVisible();
    await teacherPage.locator('[data-qb-select-item="sp_l1_sc2_molecules_param"]').click();
    await expect(teacherPage.locator('[data-qb-inspector="sp_l1_sc2_molecules_param"]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-student-preview] .qb-prompt-display')).toContainText('Classify its structural arrangement');
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="particle_box"] svg')).toBeVisible();

    // Select lattice L1 SC-2 particle_box item (sp_l1_sc2_structures_clozes), verify neutral prompt + bonds, and save cleanly
    await teacherPage.locator('[data-qb-select-item="sp_l1_sc2_structures_clozes"]').click();
    await expect(teacherPage.locator('[data-qb-inspector="sp_l1_sc2_structures_clozes"]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-student-preview] .qb-prompt-display')).toContainText('Classify its structural arrangement');
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="particle_box"] svg')).toBeVisible();
    expect(await teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="particle_box"] svg line').count()).toBeGreaterThan(0);
    await teacherPage.locator('#qb-verify-next-btn').click();
    await expect(teacherPage.locator('[data-qb-inline-status]')).toHaveAttribute('data-tone', 'ok');
    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('1 Verified');

    // 2. Variant 1|2|3 switcher tabs (deduplicated + pool-capped) & Roll fresh button in standard view
    await teacherPage.locator('#qb-kind-filter').selectOption('parametric');
    await expect(teacherPage.locator('[data-qb-variant-tab]')).toHaveCount(3);
    await expect(teacherPage.locator('[data-qb-parametric-samples]')).toContainText('Variant 1 · Seed #1');
    await teacherPage.locator('[data-qb-variant-tab="2"]').click();
    await expect(teacherPage.locator('[data-qb-parametric-samples]')).toContainText(/Variant 3 · Seed #\d+/);
    await teacherPage.locator('#qb-roll-variant-btn').click();
    await expect(teacherPage.locator('[data-qb-parametric-samples]')).toContainText('Variant 1 · Seed #2');

    // Fourth-shell pool has only K & Ca -> caps at 2 Variant tabs and announces "2 of 2 in pool"
    await teacherPage.locator('[data-qb-select-item="sp_l2_sc2_fourth_shell_struct"]').click();
    await expect(teacherPage.locator('[data-qb-variant-tab]')).toHaveCount(2);
    await expect(teacherPage.locator('[data-qb-student-preview]')).toContainText('2 of 2 in pool');

    // Expanded halide / Latin / L7 parametric written items show 3 distinct Variant tabs
    await teacherPage.locator('[data-qb-select-item="qb_l7_sc3_predict_written_draft"]').click();
    await expect(teacherPage.locator('[data-qb-variant-tab]')).toHaveCount(3);
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="periodic_snippet"]')).toBeVisible();
    const l7P0 = await teacherPage.locator('[data-qb-student-preview] .qb-prompt-display').textContent();
    await teacherPage.locator('[data-qb-variant-tab="1"]').click();
    const l7P1 = await teacherPage.locator('[data-qb-student-preview] .qb-prompt-display').textContent();
    await teacherPage.locator('[data-qb-variant-tab="2"]').click();
    const l7P2 = await teacherPage.locator('[data-qb-student-preview] .qb-prompt-display').textContent();
    expect(new Set([l7P0, l7P1, l7P2]).size).toBe(3);

    // Same-group L7 radius prediction item also works in Focus / Standard preview
    await teacherPage.locator('[data-qb-select-item="qb_l7_sc3_predict_group_written"]').click();
    await expect(teacherPage.locator('[data-qb-variant-tab]')).toHaveCount(3);
    await expect(teacherPage.locator('[data-qb-student-preview] .qb-prompt-display')).toContainText('occupied electron shells');

    await teacherPage.locator('#qb-reset-filters-btn').click();

    // Spot-check L3 full cosmic curve vs. sawtooth, L4 beta-plus/gamma drafts, and L6 cleanGrid decay curve
    await teacherPage.locator('[data-qb-select-item="ad_l3_iron_barrier"]').click();
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="svg_graph"]')).toContainText('Fe (26) fusion limit');
    expect(await teacherPage.locator('[data-qb-student-preview] svg polyline[stroke="#64748b"]').count()).toBeGreaterThan(0);

    await teacherPage.locator('[data-qb-select-item="sp_l4_beta_plus_blank"]').click();
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="nuclide_equation"] .nuclide').first()).toBeVisible();
    await teacherPage.locator('[data-qb-select-item="sp_l4_gamma_blank"]').click();
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="nuclide_equation"] .nuclide').first()).toBeVisible();

    await teacherPage.locator('[data-qb-select-item="sp_l6_sc2_read_graph_halflife"]').click();
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="svg_graph"]')).toBeVisible();
    expect(await teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="svg_graph"] [stroke="#dc2626"], [data-qb-student-preview] [data-stimulus-kind="svg_graph"] [fill="#dc2626"]').count()).toBe(0);

    // Leave selection cleanly on item 1 before entering Focus Audit Mode
    await teacherPage.locator('[data-qb-select-item]').first().click();

    // 3. Enter Zero-Scroll Full-Screen Focus Audit Mode on 1366x768 laptop viewport
    await teacherPage.locator('#qb-enter-focus-btn').click();
    await expect(teacherPage.locator('[data-qb-focus-shell]')).toBeVisible();
    await expect(teacherPage.locator('body')).toHaveClass(/is-qb-focus-open/);

    // Assert Student View, SC Banner, Feedback textarea, and Primary Next buttons are ALL simultaneously inside 1366x768 with zero scrolling!
    const assertZeroScrollViewport = async () => {
      const geometry = await teacherPage.evaluate(() => {
        const ids = [
          '[data-qb-sc-banner]',
          '[data-qb-student-preview]',
          '#qb-feedback-text',
          '#qb-verify-next-btn',
          '#qb-flag-ai-next-btn',
        ];
        const boxes = {};
        for (const sel of ids) {
          const rect = document.querySelector(sel)?.getBoundingClientRect();
          boxes[sel] = rect ? { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right } : null;
        }
        const leftPane = document.querySelector('.qb-focus-left');
        const rightPane = document.querySelector('.qb-focus-right');
        return {
          scrollY: window.scrollY,
          innerHeight: window.innerHeight,
          leftOverflowY: leftPane ? leftPane.scrollHeight - leftPane.clientHeight : -1,
          rightOverflowY: rightPane ? rightPane.scrollHeight - rightPane.clientHeight : -1,
          leftOverflowX: leftPane ? leftPane.scrollWidth - leftPane.clientWidth : -1,
          rightOverflowX: rightPane ? rightPane.scrollWidth - rightPane.clientWidth : -1,
          boxes,
        };
      });
      expect(geometry.scrollY).toBe(0);
      expect(geometry.leftOverflowY).toBeLessThanOrEqual(1);
      expect(geometry.rightOverflowY).toBeLessThanOrEqual(1);
      expect(geometry.leftOverflowX).toBeLessThanOrEqual(1);
      expect(geometry.rightOverflowX).toBeLessThanOrEqual(1);
      for (const [, box] of Object.entries(geometry.boxes)) {
        expect(box).toBeTruthy();
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(geometry.innerHeight);
      }
    };
    await assertZeroScrollViewport();

    // 4. Focus Mode Keyboard navigation & Reference Drawers (G = Slides, M = Matrix, Esc = close)
    await expect(teacherPage.locator('[data-qb-stepper]')).toContainText('Item 1 /');
    await teacherPage.keyboard.press('ArrowRight');
    await expect(teacherPage.locator('[data-qb-stepper]')).toContainText('Item 2 /');
    await teacherPage.keyboard.press('ArrowLeft');
    await expect(teacherPage.locator('[data-qb-stepper]')).toContainText('Item 1 /');

    await teacherPage.keyboard.press('g');
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toBeVisible();
    await teacherPage.keyboard.press('Escape');
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toHaveCount(0);
    await expect(teacherPage.locator('[data-qb-focus-shell]')).toBeVisible();

    // 5. Open Queue drawer in Focus Mode, jump to qb_l5_sc3_balance_fission_draft, and Mark Verified & Next
    await teacherPage.locator('[data-qb-open-drawer="queue"]').click();
    await teacherPage.locator('[data-qb-select-item="qb_l5_sc3_balance_fission_draft"]').click();
    await expect(teacherPage.locator('[data-qb-drawer-overlay]')).toHaveCount(0);
    await assertZeroScrollViewport();
    await teacherPage.locator('#qb-verify-next-btn').click();
    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('2 Verified');
    await expect(teacherPage.locator('[data-qb-inline-status]')).toHaveAttribute('data-tone', 'ok');
    await assertZeroScrollViewport();

    // 6. Jump to sp_l6_sc2_from_data_param (data_table stimulus!), tag Wrong SC + Needs visual, set Target SC, and Save AI Feedback & Next
    await teacherPage.locator('[data-qb-open-drawer="queue"]').click();
    await teacherPage.locator('[data-qb-select-item="sp_l6_sc2_from_data_param"]').click();
    await teacherPage.locator('[data-qb-feedback-tag="wrong_sc"]').click();
    await teacherPage.locator('[data-qb-feedback-tag="needs_visual"]').click();
    await expect(teacherPage.locator('#qb-feedback-target-sc')).toBeVisible();
    await assertZeroScrollViewport();
    await teacherPage.locator('#qb-feedback-target-sc').selectOption('sc-3');
    await teacherPage.locator('#qb-feedback-text').fill('Re-assign to SC-3 and attach a decay curve graph.');
    await teacherPage.locator('#qb-flag-ai-next-btn').click();

    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('2 Flagged');
    await expect(teacherPage.locator('#qb-open-brief-drawer-btn')).toContainText('AI Queue (2)');
    await expect(teacherPage.locator('[data-qb-inline-status]')).toHaveAttribute('data-tone', 'ok');

    // 7. Open Matrix drawer (shortcut M), verify Sub-SC expansion, SC Rubrics tab, & log an SC-level gap request
    await teacherPage.keyboard.press('m');
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-matrix-row][data-lesson-id="lesson-4"][data-sc-id="sc-2"]')).toContainText('3L · 5 sub');
    await teacherPage.locator('[data-qb-toggle-sc="lesson-4::sc-2"]').click();
    await expect(teacherPage.locator('[data-qb-subsc-row="l4-decay-alpha"]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-subsc-row="l4-decay-beta"]')).toBeVisible();

    await teacherPage.locator('[data-qb-matrix-tab="rubrics"]').click();
    await expect(teacherPage.locator('[data-qb-rubrics-view]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-rubric-sc="lesson-4::sc-2"]')).toContainText('3 levels');
    await expect(teacherPage.locator('[data-qb-rubric-sc="lesson-1::sc-3"]')).toContainText('2 levels');
    await expect(teacherPage.locator('[data-qb-rubric-sc="lesson-3::sc-3"]')).toContainText('1 level');
    await teacherCtx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await teacherPage.locator('#qb-copy-rubrics-btn').click();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toContainText('Copied SC Rubrics Markdown');
    await teacherPage.locator('[data-qb-matrix-tab="coverage"]').click();

    await teacherPage.locator('[data-qb-add-gap="lesson-8::sc-3"]').click();
    await expect(teacherPage.locator('[data-qb-gap-composer]')).toBeVisible();
    await teacherPage.locator('#qb-gap-note').fill('Add two more ionic formula blanks for Group 13 ions.');
    await teacherPage.locator('#qb-gap-form button[type="submit"]').click();
    await expect(teacherPage.locator('#qb-open-brief-drawer-btn')).toContainText('AI Queue (3)');
    await teacherPage.keyboard.press('Escape');

    // 8. Pause & Resume: reload page and confirm Firestore state AND decoded particle_box / data_table stimuli persist
    await teacherPage.reload();
    await teacherPage.locator('[data-teacher-tab="bank"]').click();
    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('2 Verified');
    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('2 Flagged for AI');
    await expect(teacherPage.locator('#qb-open-brief-drawer-btn')).toContainText('AI Feedback Queue (3)');

    // Re-select L1 SC-2 items and verify saved feedback + stimulus survived Firestore round-trip
    await teacherPage.locator('[data-qb-select-item="qb_l1_sc2_subscript_short"]').click();
    await expect(teacherPage.locator('#qb-feedback-text')).toHaveValue('Clarify how subscripts count atoms in a single H2O molecule.');
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="data_table"] tbody tr').first()).toBeVisible();

    await teacherPage.locator('[data-qb-select-item="sp_l1_sc2_structures_clozes"]').click();
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="particle_box"] svg')).toBeVisible();
    expect(await teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="particle_box"] svg line').count()).toBeGreaterThan(0);

    // Re-select L6 SC-2 data_table item and verify saved feedback + table rows survived Firestore round-trip
    await teacherPage.locator('[data-qb-select-item="sp_l6_sc2_from_data_param"]').click();
    await expect(teacherPage.locator('#qb-feedback-text')).toHaveValue('Re-assign to SC-3 and attach a decay curve graph.');
    await expect(teacherPage.locator('[data-qb-student-preview] [data-stimulus-kind="data_table"] tbody tr').first()).toBeVisible();

    // 9. Open AI Feedback Queue Drawer, inspect Markdown Brief, add global note, and clear flags cleanly
    await teacherPage.locator('#qb-open-brief-drawer-btn').click();
    await expect(teacherPage.locator('[data-qb-brief-drawer]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-brief-item="qb_l1_sc2_subscript_short"]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-brief-item="sp_l6_sc2_from_data_param"]')).toBeVisible();

    await teacherPage.locator('#qb-brief-global-note').fill('Apply all Lesson 6 fixes before adding new Lesson 8 items.');
    const briefText = await teacherPage.locator('#qb-brief-preview').inputValue();
    expect(briefText).toContain('qb_l1_sc2_subscript_short');
    expect(briefText).toContain('sp_l6_sc2_from_data_param');
    expect(briefText).toContain('Requested Target SC**: SC-3');
    expect(briefText).toContain('Re-assign to SC-3 and attach a decay curve graph.');
    expect(briefText).toContain('Add two more ionic formula blanks for Group 13 ions.');
    expect(briefText).toContain('Apply all Lesson 6 fixes before adding new Lesson 8 items.');

    // Clear all question flags (two-step confirmation) and remove gap request
    await teacherPage.locator('#qb-clear-all-flags-btn').click();
    await teacherPage.locator('#qb-confirm-clear-flags-btn').click();
    await expect(teacherPage.locator('[data-qb-audit-summary]')).toContainText('0 Flagged for AI');
    await teacherPage.locator('[data-qb-delete-gap]').first().click();
    await expect(teacherPage.locator('#qb-open-brief-drawer-btn')).toContainText('AI Feedback Queue (0)');
    await teacherPage.keyboard.press('Escape');

    // 10. Edit a canonical item to create a teacher override, verify the override banner renders, and Reset to canonical
    await teacherPage.locator('[data-qb-select-item="qb_l1_sc2_subscripts_mcq"]').click();
    await teacherPage.locator('#qb-edit-item-btn').click();
    await teacherPage.locator('#qb-ed-prompt').fill('Edited teacher prompt override for subscripts.');
    await teacherPage.locator('#qb-edit-form button[data-save-mode="approved"]').click();
    await expect(teacherPage.locator('[data-qb-canonical-override-banner]')).toBeVisible();
    await teacherPage.locator('#qb-reset-override-btn').click();
    await expect(teacherPage.locator('[data-qb-canonical-override-banner]')).toHaveCount(0);
    await expect(teacherPage.locator('[data-qb-student-preview] .qb-prompt-display')).not.toContainText('Edited teacher prompt override for subscripts.');
  } finally {
    await teacherCtx.close();
  }
});
