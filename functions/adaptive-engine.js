
/**
 * Deterministic PRNG, Parametric Question Generator, Fine-Grained Micro-Skill Selector,
 * Mastery Rubric Evaluator, and Misconception Diagnostic Engine for Timed Adaptive Tests.
 */

export const DEFAULT_ADAPTIVE_CONFIG = {
  minTotalAutoChecks: 6,
  minChecksPerSkill: 1,
  minAutoGateForWritten: 6,
  writtenMinRemainingSec: 90,
  showDiagnosticAtEnd: true,
};

export const DEFAULT_RUBRIC_LEVELS = [
  {
    id: 'emerging',
    level: 1,
    label: 'Emerging',
    minAccuracyPct: 0,
    minAvgTier: 1.0,
    requireAllSkillsMet: false,
    description: 'Developing initial familiarity with core Year 8 terminology and foundational checks; needs guided scaffolding.',
  },
  {
    id: 'developing',
    level: 2,
    label: 'Developing',
    minAccuracyPct: 50,
    minAvgTier: 1.3,
    requireAllSkillsMet: false,
    description: 'Demonstrates understanding of foundational ideas with occasional slips on multi-step rules or sign conventions.',
  },
  {
    id: 'proficient',
    level: 3,
    label: 'Proficient',
    minAccuracyPct: 72,
    minAvgTier: 1.75,
    requireAllSkillsMet: true,
    description: 'Consistently accurate across core micro-skills and Tier 2 reasoning, meeting evidence thresholds.',
  },
  {
    id: 'extending',
    level: 4,
    label: 'Extending',
    minAccuracyPct: 85,
    minAvgTier: 2.25,
    requireAllSkillsMet: true,
    description: 'Sustained high accuracy on challenging Tier 3 synthesis and unfamiliar element/nuclide variants across all micro-skills.',
  },
];

/**
 * Deterministic 32-bit FNV-1a + Mulberry32 PRNG keyed by test/student/turn/item.
 */
export function hashSeed(input) {
  const str = String(input || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function createRng(seedValue) {
  let a = typeof seedValue === 'number' ? seedValue >>> 0 : hashSeed(seedValue);
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/* ==========================================================================
   Built-In Parametric Chemistry & Nuclear Templates
   ========================================================================== */

const GROUP1_METALS = [
  { name: 'lithium', symbol: 'Li', z: 3, lost: 1 },
  { name: 'sodium', symbol: 'Na', z: 11, lost: 1 },
  { name: 'potassium', symbol: 'K', z: 19, lost: 1 },
];

const GROUP2_METALS = [
  { name: 'beryllium', symbol: 'Be', z: 4, lost: 2 },
  { name: 'magnesium', symbol: 'Mg', z: 12, lost: 2 },
  { name: 'calcium', symbol: 'Ca', z: 20, lost: 2 },
];

const HALIDE_NONMETALS = [
  { name: 'fluorine', symbol: 'F', ionName: 'fluoride', z: 9, gained: 1 },
  { name: 'chlorine', symbol: 'Cl', ionName: 'chloride', z: 17, gained: 1 },
];

const SHELL_ATOMS = [
  { name: 'boron', symbol: 'B', z: 5, shells: '2, 3', wrongOverflow: '5', wrongReversed: '3, 2', wrongExtra: '2, 8, 5' },
  { name: 'nitrogen', symbol: 'N', z: 7, shells: '2, 5', wrongOverflow: '7', wrongReversed: '5, 2', wrongExtra: '2, 8, 7' },
  { name: 'sodium', symbol: 'Na', z: 11, shells: '2, 8, 1', wrongOverflow: '2, 9', wrongReversed: '1, 8, 2', wrongExtra: '2, 7, 2' },
  { name: 'magnesium', symbol: 'Mg', z: 12, shells: '2, 8, 2', wrongOverflow: '2, 10', wrongReversed: '2, 2, 8', wrongExtra: '2, 8, 1' },
  { name: 'phosphorus', symbol: 'P', z: 15, shells: '2, 8, 5', wrongOverflow: '2, 13', wrongReversed: '5, 8, 2', wrongExtra: '2, 8, 8, 5' },
  { name: 'chlorine', symbol: 'Cl', z: 17, shells: '2, 8, 7', wrongOverflow: '2, 15', wrongReversed: '7, 8, 2', wrongExtra: '2, 7, 8' },
  { name: 'potassium', symbol: 'K', z: 19, shells: '2, 8, 8, 1', wrongOverflow: '2, 8, 9', wrongReversed: '2, 9, 8', wrongExtra: '2, 8, 1' },
  { name: 'calcium', symbol: 'Ca', z: 20, shells: '2, 8, 8, 2', wrongOverflow: '2, 8, 10', wrongReversed: '2, 10, 8', wrongExtra: '2, 8, 8, 1' },
];

const FIRST_20_SYMBOLS = [
  { name: 'potassium', symbol: 'K', wrong: ['P', 'Po', 'Pt'], hintMisconception: 'symbol-latin-confusion' },
  { name: 'sodium', symbol: 'Na', wrong: ['S', 'So', 'Sd'], hintMisconception: 'symbol-latin-confusion' },
  { name: 'magnesium', symbol: 'Mg', wrong: ['Ma', 'Mn', 'M'], hintMisconception: 'symbol-near-match' },
  { name: 'phosphorus', symbol: 'P', wrong: ['Ph', 'Po', 'Ps'], hintMisconception: 'symbol-near-match' },
  { name: 'silicon', symbol: 'Si', wrong: ['S', 'Sc', 'Sn'], hintMisconception: 'symbol-near-match' },
  { name: 'sulfur', symbol: 'S', wrong: ['Su', 'Sf', 'Si'], hintMisconception: 'symbol-near-match' },
];

const ALPHA_PARENTS = [
  { parent: 'Uranium-238', a: 238, z: 92, daughterName: 'Thorium-234', dA: 234, dZ: 90 },
  { parent: 'Radium-226', a: 226, z: 88, daughterName: 'Radon-222', dA: 222, dZ: 86 },
  { parent: 'Polonium-210', a: 210, z: 84, daughterName: 'Lead-206', dA: 206, dZ: 82 },
  { parent: 'Thorium-232', a: 232, z: 90, daughterName: 'Radium-228', dA: 228, dZ: 88 },
];

const BETA_PARENTS = [
  { parent: 'Carbon-14', a: 14, z: 6, daughterName: 'Nitrogen-14', dA: 14, dZ: 7 },
  { parent: 'Phosphorus-32', a: 32, z: 15, daughterName: 'Sulfur-32', dA: 32, dZ: 16 },
  { parent: 'Iodine-131', a: 131, z: 53, daughterName: 'Xenon-131', dA: 131, dZ: 54 },
  { parent: 'Cobalt-60', a: 60, z: 27, daughterName: 'Nickel-60', dA: 60, dZ: 28 },
];

const PARTICLE_SCENARIOS = [
  {
    prompt: 'A sealed jar contains separate O₂ molecules and H₂O molecules with no chemical bonds joining them together.',
    correct: 'A mixture of two different molecular substances',
    distractors: [
      { text: 'A pure compound because H₂O contains bonded atoms', misconceptionId: 'mixture-confused-with-compound' },
      { text: 'A pure element because oxygen is in both molecules', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A single metallic lattice of oxygen and hydrogen', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
  },
  {
    prompt: 'A vessel holds only identical CH₄ molecules, each made of 1 carbon atom chemically bonded to 4 hydrogen atoms.',
    correct: 'A pure molecular compound',
    distractors: [
      { text: 'A mixture of carbon and hydrogen elements', misconceptionId: 'compound-confused-with-mixture' },
      { text: 'A pure element made of five-atom molecules', misconceptionId: 'compound-confused-with-element' },
      { text: 'Separate single atoms floating unbonded', misconceptionId: 'molecule-vs-atom-confusion' },
    ],
  },
  {
    prompt: 'A balloon contains only single helium (He) atoms moving independently without bonds to other atoms.',
    correct: 'A pure monatomic element',
    distractors: [
      { text: 'A mixture because multiple atoms are present', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A compound made of helium molecules', misconceptionId: 'compound-confused-with-element' },
      { text: 'An ionic lattice of helium ions', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
  },
  {
    prompt: 'A beaker contains dissolved CO₂ molecules and N₂ molecules mixed throughout each other without bonding.',
    correct: 'A mixture containing two different compounds/elements',
    distractors: [
      { text: 'A new compound with formula CO₂N₂', misconceptionId: 'mixture-confused-with-compound' },
      { text: 'A pure element because both are gases', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A continuous covalent crystal lattice', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
  },
];

export const PARAMETRIC_TEMPLATE_CATALOG = [
  { key: 'ion-loss-1e', label: 'Group 1 ion (+1 after losing 1 e⁻)', defaultSkillId: 'l2-ion-loss-1e', defaultTier: 1 },
  { key: 'ion-loss-2e', label: 'Group 2 ion (+2 after losing 2 e⁻)', defaultSkillId: 'l2-ion-loss-2e', defaultTier: 2 },
  { key: 'ion-gain-1e', label: 'Halide ion (−1 after gaining 1 e⁻)', defaultSkillId: 'l2-ion-gain-1e', defaultTier: 2 },
  { key: 'shell-config-20', label: 'Electron shell pattern (first 20 elements)', defaultSkillId: 'l2-shells', defaultTier: 2 },
  { key: 'element-symbol-20', label: 'First 20 element symbol check', defaultSkillId: 'l1-symbols', defaultTier: 1 },
  { key: 'mixture-classification', label: 'Element vs. compound vs. mixture scenario', defaultSkillId: 'l1-particles', defaultTier: 1 },
  { key: 'alpha-decay-az', label: 'Alpha (α) decay daughter A and Z', defaultSkillId: 'l4-decay-alpha', defaultTier: 2 },
  { key: 'beta-minus-az', label: 'Beta-minus (β⁻) decay daughter A and Z', defaultSkillId: 'l4-decay-beta', defaultTier: 3 },
];

export function normalizeSignedCharge(raw) {
  const cleaned = String(raw || '').trim().replace(/\u2212/g, '-').replace(/\s+/g, '');
  if (!cleaned) return null;
  // Support "+1", "1+", "-2", "2-", "0"
  const mPrefix = /^([+-]?)(\d+)$/.exec(cleaned);
  if (mPrefix) {
    const sign = mPrefix[1] === '-' ? -1 : 1;
    const n = Number.parseInt(mPrefix[2], 10);
    if (!Number.isFinite(n)) return null;
    return n === 0 ? 0 : sign * n;
  }
  const mSuffix = /^(\d+)([+-])$/.exec(cleaned);
  if (mSuffix) {
    const sign = mSuffix[2] === '-' ? -1 : 1;
    const n = Number.parseInt(mSuffix[1], 10);
    if (!Number.isFinite(n)) return null;
    return n === 0 ? 0 : sign * n;
  }
  return null;
}

export function normalizeShellInput(raw) {
  const nums = String(raw || '')
    .trim()
    .split(/[\s,;/.-]+/)
    .filter(Boolean);
  if (nums.length === 0 || nums.some((n) => !/^\d+$/.test(n))) return '';
  return nums.map((n) => String(Number.parseInt(n, 10))).join(', ');
}

function pickParametricVariant(templateKey, item, rng) {
  if (templateKey === 'ion-loss-1e') {
    const el = GROUP1_METALS[Math.floor(rng() * GROUP1_METALS.length)];
    const electrons = el.z - 1;
    const cap = el.name.charAt(0).toUpperCase() + el.name.slice(1);
    const structured = item?.kind === 'parametric_structured';
    if (structured) {
      return {
        variantKey: `${el.symbol}_+1_struct`,
        renderedKind: 'structured',
        renderedPrompt: `A ${el.name} (${el.symbol}) atom has ${el.z} protons and loses 1 electron to form an ion (${electrons} electrons remain). Enter the net charge of this ion (for example, +1 or -1).`,
        renderedOptions: [],
        inputPlaceholder: 'e.g. +1',
        inputHint: 'Include the + or − sign and number.',
        evalMeta: {
          mode: 'signed-charge',
          expectedCharge: 1,
          expectedDisplay: '+1',
          rules: [
            { charge: -1, misconceptionId: 'electron-loss-negative-sign' },
            { charge: 2, misconceptionId: 'wrong-group-valence-count' },
            { charge: -2, misconceptionId: 'electron-loss-negative-sign' },
            { charge: 0, misconceptionId: 'ion-zero-charge-confusion' },
          ],
          fallbackMisconceptionId: 'ion-charge-calculation-error',
        },
      };
    }

    const choices = seededShuffle(
      [
        { text: '+1', isCorrect: true, misconceptionId: null },
        { text: '−1', isCorrect: false, misconceptionId: 'electron-loss-negative-sign' },
        { text: '+2', isCorrect: false, misconceptionId: 'wrong-group-valence-count' },
        { text: '0 (neutral)', isCorrect: false, misconceptionId: 'ion-zero-charge-confusion' },
      ],
      rng
    );
    return {
      variantKey: `${el.symbol}_+1_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${cap} (${el.symbol}, ${el.z} protons) loses 1 electron to form a stable ion with ${electrons} electrons. What is the net charge on the ${el.name} ion?`,
      renderedOptions: choices.map((c) => c.text),
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'ion-loss-2e') {
    const el = GROUP2_METALS[Math.floor(rng() * GROUP2_METALS.length)];
    const electrons = el.z - 2;
    const cap = el.name.charAt(0).toUpperCase() + el.name.slice(1);
    if (item?.kind === 'parametric_structured') {
      return {
        variantKey: `${el.symbol}_+2_struct`,
        renderedKind: 'structured',
        renderedPrompt: `A ${el.name} (${el.symbol}) atom has ${el.z} protons and loses 2 electrons to form an ion (${electrons} electrons remain). Enter the net charge of this ion (for example, +2 or -2).`,
        renderedOptions: [],
        inputPlaceholder: 'e.g. +2',
        inputHint: 'Include the + or − sign and number.',
        evalMeta: {
          mode: 'signed-charge',
          expectedCharge: 2,
          expectedDisplay: '+2',
          rules: [
            { charge: -2, misconceptionId: 'electron-loss-negative-sign' },
            { charge: 1, misconceptionId: 'wrong-group-valence-count' },
            { charge: -1, misconceptionId: 'electron-loss-negative-sign' },
            { charge: 0, misconceptionId: 'ion-zero-charge-confusion' },
          ],
          fallbackMisconceptionId: 'wrong-group-valence-count',
        },
      };
    }

    const choices = seededShuffle(
      [
        { text: '+2', isCorrect: true, misconceptionId: null },
        { text: '−2', isCorrect: false, misconceptionId: 'electron-loss-negative-sign' },
        { text: '+1', isCorrect: false, misconceptionId: 'wrong-group-valence-count' },
        { text: '−1', isCorrect: false, misconceptionId: 'electron-loss-negative-sign' },
      ],
      rng
    );
    return {
      variantKey: `${el.symbol}_+2_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${cap} (${el.symbol}, ${el.z} protons) loses 2 outer-shell electrons to form an ion with ${electrons} electrons. What is the net charge on the ${el.name} ion?`,
      renderedOptions: choices.map((c) => c.text),
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'ion-gain-1e') {
    const el = HALIDE_NONMETALS[Math.floor(rng() * HALIDE_NONMETALS.length)];
    const electrons = el.z + 1;
    const cap = el.name.charAt(0).toUpperCase() + el.name.slice(1);
    if (item?.kind === 'parametric_structured') {
      return {
        variantKey: `${el.symbol}_-1_struct`,
        renderedKind: 'structured',
        renderedPrompt: `A ${el.name} (${el.symbol}) atom has ${el.z} protons and gains 1 electron to form a ${el.ionName} ion (${electrons} electrons). Enter the net charge of this ion (for example, -1 or +1).`,
        renderedOptions: [],
        inputPlaceholder: 'e.g. -1',
        inputHint: 'Include the + or − sign and number.',
        evalMeta: {
          mode: 'signed-charge',
          expectedCharge: -1,
          expectedDisplay: '−1',
          rules: [
            { charge: 1, misconceptionId: 'electron-gain-positive-sign' },
            { charge: 2, misconceptionId: 'electron-gain-positive-sign' },
            { charge: -2, misconceptionId: 'wrong-group-valence-count' },
            { charge: 0, misconceptionId: 'ion-zero-charge-confusion' },
          ],
          fallbackMisconceptionId: 'electron-gain-positive-sign',
        },
      };
    }

    const choices = seededShuffle(
      [
        { text: '−1', isCorrect: true, misconceptionId: null },
        { text: '+1', isCorrect: false, misconceptionId: 'electron-gain-positive-sign' },
        { text: '−2', isCorrect: false, misconceptionId: 'wrong-group-valence-count' },
        { text: '0 (neutral)', isCorrect: false, misconceptionId: 'ion-zero-charge-confusion' },
      ],
      rng
    );
    return {
      variantKey: `${el.symbol}_-1_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${cap} (${el.symbol}, ${el.z} protons) gains 1 electron to complete its outer shell (${electrons} electrons). What is the net charge of a ${el.ionName} ion?`,
      renderedOptions: choices.map((c) => c.text),
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'shell-config-20') {
    const pool = item?.tier >= 2 ? SHELL_ATOMS.filter((a) => a.z >= 11) : SHELL_ATOMS;
    const atom = pool[Math.floor(rng() * pool.length)];
    if (item?.kind === 'parametric_structured') {
      return {
        variantKey: `shell_${atom.symbol}_struct`,
        renderedKind: 'structured',
        renderedPrompt: `A neutral ${atom.name} (${atom.symbol}) atom has atomic number Z = ${atom.z}. Write its electron shell arrangement using the 2, 8, 8, 2 pattern (separate numbers with commas).`,
        renderedOptions: [],
        inputPlaceholder: 'e.g. 2, 8, 8, 1',
        inputHint: 'Enter shell counts separated by commas (innermost shell first).',
        evalMeta: {
          mode: 'shell-config',
          expectedShells: atom.shells,
          wrongOverflow: atom.wrongOverflow,
          wrongReversed: atom.wrongReversed,
        },
      };
    }

    const choices = seededShuffle(
      [
        { text: atom.shells, isCorrect: true, misconceptionId: null },
        { text: atom.wrongOverflow, isCorrect: false, misconceptionId: 'shell-overflow-no-octet' },
        { text: atom.wrongReversed, isCorrect: false, misconceptionId: 'shell-order-reversed' },
        { text: atom.wrongExtra, isCorrect: false, misconceptionId: 'shell-total-electron-mismatch' },
      ],
      rng
    );
    return {
      variantKey: `shell_${atom.symbol}_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `A neutral ${atom.name} (${atom.symbol}) atom has atomic number Z = ${atom.z}. Using the 2, 8, 8, 2 pattern for the first 20 elements, what is its electron arrangement?`,
      renderedOptions: choices.map((c) => c.text),
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'element-symbol-20') {
    const el = FIRST_20_SYMBOLS[Math.floor(rng() * FIRST_20_SYMBOLS.length)];
    const choices = seededShuffle(
      [
        { text: el.symbol, isCorrect: true, misconceptionId: null },
        ...el.wrong.map((w) => ({ text: w, isCorrect: false, misconceptionId: el.hintMisconception })),
      ],
      rng
    );
    return {
      variantKey: `sym_${el.symbol}`,
      renderedKind: 'mcq',
      renderedPrompt: `Which chemical symbol correctly represents the element ${el.name}?`,
      renderedOptions: choices.map((c) => c.text),
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'mixture-classification') {
    const scen = PARTICLE_SCENARIOS[Math.floor(rng() * PARTICLE_SCENARIOS.length)];
    const choices = seededShuffle(
      [
        { text: scen.correct, isCorrect: true, misconceptionId: null },
        ...scen.distractors,
      ],
      rng
    );
    return {
      variantKey: `mix_${hashSeed(scen.prompt) % 1000}`,
      renderedKind: 'mcq',
      renderedPrompt: `${scen.prompt} Which classification best describes what is inside?`,
      renderedOptions: choices.map((c) => c.text),
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'alpha-decay-az') {
    const iso = ALPHA_PARENTS[Math.floor(rng() * ALPHA_PARENTS.length)];
    const choices = seededShuffle(
      [
        { text: `A = ${iso.dA}, Z = ${iso.dZ} (${iso.daughterName})`, isCorrect: true, misconceptionId: null },
        { text: `A = ${iso.a}, Z = ${iso.z + 1}`, isCorrect: false, misconceptionId: 'alpha-confused-with-beta' },
        { text: `A = ${iso.dA}, Z = ${iso.z}`, isCorrect: false, misconceptionId: 'alpha-forgot-z-drop' },
        { text: `A = ${iso.a - 2}, Z = ${iso.dZ}`, isCorrect: false, misconceptionId: 'alpha-wrong-subtraction' },
      ],
      rng
    );
    return {
      variantKey: `alpha_${iso.parent}`,
      renderedKind: 'mcq',
      renderedPrompt: `${iso.parent} (A = ${iso.a}, Z = ${iso.z}) undergoes alpha (α) decay by emitting a helium-4 nucleus (A = 4, Z = 2). What are the mass number A and atomic number Z of the daughter nucleus?`,
      renderedOptions: choices.map((c) => c.text),
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'beta-minus-az') {
    const iso = BETA_PARENTS[Math.floor(rng() * BETA_PARENTS.length)];
    const choices = seededShuffle(
      [
        { text: `A = ${iso.dA}, Z = ${iso.dZ} (${iso.daughterName})`, isCorrect: true, misconceptionId: null },
        { text: `A = ${iso.a}, Z = ${iso.z - 1}`, isCorrect: false, misconceptionId: 'beta-minus-decreases-z' },
        { text: `A = ${iso.a - 1}, Z = ${iso.dZ}`, isCorrect: false, misconceptionId: 'beta-changes-mass-number' },
        { text: `A = ${iso.a - 4}, Z = ${iso.z - 2}`, isCorrect: false, misconceptionId: 'beta-confused-with-alpha' },
      ],
      rng
    );
    return {
      variantKey: `beta_${iso.parent}`,
      renderedKind: 'mcq',
      renderedPrompt: `When ${iso.parent} (A = ${iso.a}, Z = ${iso.z}) undergoes beta-minus (β⁻) decay, a neutron changes into a proton and emits an electron. What are the mass number A and atomic number Z of the daughter nucleus?`,
      renderedOptions: choices.map((c) => c.text),
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  // Fallback for unknown template key
  return null;
}

/**
 * Materialize an adaptive item into an exact, refresh-stable rendered turn.
 */
export function materializeAdaptiveTurn({ item, turnIndex, studentUid, testId }) {
  const seed = hashSeed(`${testId || 'test'}:${studentUid || 'student'}:${turnIndex}:${item.itemId}`);
  const rng = createRng(seed);

  if (item.kind === 'written_synthesis') {
    return {
      turnIndex,
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 3),
      kind: 'written_synthesis',
      renderedKind: 'written',
      seed,
      variantKey: 'written',
      renderedPrompt: String(item.prompt || ''),
      renderedOptions: [],
      maxMarks: Number(item.maxMarks || 2),
      markingGuide: String(item.markingGuide || ''),
      evalMeta: { mode: 'written' },
    };
  }

  if (item.kind === 'parametric_mcq' || item.kind === 'parametric_structured') {
    // Support custom authored variants array if teacher provided custom variants, else use built-in generator
    if (Array.isArray(item.customVariants) && item.customVariants.length > 0) {
      const picked = item.customVariants[Math.floor(rng() * item.customVariants.length)];
      const tagged = (picked.options || []).map((opt, idx) => ({
        text: String(opt),
        isCorrect: idx === picked.correctOptionIndex,
        misconceptionId: Array.isArray(picked.optionMisconceptions)
          ? picked.optionMisconceptions[idx] || null
          : null,
      }));
      const shuffled = seededShuffle(tagged, rng);
      return {
        turnIndex,
        itemId: item.itemId,
        skillId: item.skillId,
        tier: Number(item.tier || 1),
        kind: item.kind,
        renderedKind: 'mcq',
        seed,
        variantKey: String(picked.variantKey || `custom_${Math.floor(rng() * 1e4)}`),
        renderedPrompt: String(picked.prompt || item.prompt || ''),
        renderedOptions: shuffled.map((c) => c.text),
        evalMeta: {
          mode: 'mcq',
          correctIndex: shuffled.findIndex((c) => c.isCorrect),
          optionMisconceptions: shuffled.map((c) => c.misconceptionId),
        },
      };
    }

    const generated = pickParametricVariant(item.templateKey, item, rng);
    if (generated) {
      return {
        turnIndex,
        itemId: item.itemId,
        skillId: item.skillId,
        tier: Number(item.tier || 1),
        kind: item.kind,
        seed,
        ...generated,
      };
    }
  }

  // Static MCQ (shuffled deterministically when flagged, or preserved order)
  const opts = Array.isArray(item.options) ? item.options : ['Option A', 'Option B'];
  const tagged = opts.map((text, idx) => ({
    text: String(text),
    isCorrect: idx === Number(item.correctOptionIndex ?? 0),
    misconceptionId: Array.isArray(item.optionMisconceptions) ? item.optionMisconceptions[idx] || null : null,
  }));
  const ordered = item.shuffleOptions === false ? tagged : seededShuffle(tagged, rng);

  return {
    turnIndex,
    itemId: item.itemId,
    skillId: item.skillId,
    tier: Number(item.tier || 1),
    kind: 'static_mcq',
    renderedKind: 'mcq',
    seed,
    variantKey: 'static',
    renderedPrompt: String(item.prompt || ''),
    renderedOptions: ordered.map((c) => c.text),
    evalMeta: {
      mode: 'mcq',
      correctIndex: ordered.findIndex((c) => c.isCorrect),
      optionMisconceptions: ordered.map((c) => c.misconceptionId),
    },
  };
}

/**
 * Evaluate a student's submitted turn response against evalMeta, returning correctness & misconceptionId.
 */
export function evaluateTurnResponse(turn, response) {
  const meta = turn?.evalMeta || {};

  if (turn?.renderedKind === 'written' || meta.mode === 'written') {
    const text = String(response?.text || '').trim();
    return {
      isAutoMarked: false,
      isCorrect: null,
      misconceptionId: null,
      studentAnswerDisplay: text || 'No written answer entered',
    };
  }

  if (meta.mode === 'signed-charge') {
    const rawText = String(response?.text || '').trim();
    const parsed = normalizeSignedCharge(rawText);
    if (parsed === null) {
      return {
        isAutoMarked: true,
        isCorrect: false,
        misconceptionId: meta.fallbackMisconceptionId || 'ion-charge-calculation-error',
        studentAnswerDisplay: rawText || 'No answer entered',
      };
    }
    const isCorrect = parsed === meta.expectedCharge;
    let misconceptionId = null;
    if (!isCorrect) {
      const rule = (meta.rules || []).find((r) => r.charge === parsed);
      misconceptionId = rule ? rule.misconceptionId : meta.fallbackMisconceptionId || 'ion-charge-calculation-error';
    }
    return {
      isAutoMarked: true,
      isCorrect,
      misconceptionId,
      studentAnswerDisplay: rawText,
    };
  }

  if (meta.mode === 'shell-config') {
    const rawText = String(response?.text || '').trim();
    const normalized = normalizeShellInput(rawText);
    const expectedNorm = normalizeShellInput(meta.expectedShells);
    const isCorrect = Boolean(normalized) && normalized === expectedNorm;
    let misconceptionId = null;
    if (!isCorrect) {
      if (normalized === normalizeShellInput(meta.wrongOverflow)) {
        misconceptionId = 'shell-overflow-no-octet';
      } else if (normalized === normalizeShellInput(meta.wrongReversed)) {
        misconceptionId = 'shell-order-reversed';
      } else {
        misconceptionId = 'shell-total-electron-mismatch';
      }
    }
    return {
      isAutoMarked: true,
      isCorrect,
      misconceptionId,
      studentAnswerDisplay: rawText || 'No answer entered',
    };
  }

  // Default: MCQ
  const chosen = Number.isInteger(response?.selectedOption) ? response.selectedOption : null;
  const studentAnswerDisplay =
    chosen !== null && Array.isArray(turn?.renderedOptions) && turn.renderedOptions[chosen] !== undefined
      ? turn.renderedOptions[chosen]
      : 'No option selected';
  const isCorrect = chosen !== null && chosen === meta.correctIndex;
  const misconceptionId =
    !isCorrect && chosen !== null && Array.isArray(meta.optionMisconceptions)
      ? meta.optionMisconceptions[chosen] || null
      : null;

  return {
    isAutoMarked: true,
    isCorrect,
    misconceptionId,
    studentAnswerDisplay,
  };
}

/**
 * Compute adaptive skill stats and choose the next item respecting:
 * 1) Live branching up/down on right/wrong answers
 * 2) Under-evidenced micro-skill priority (below minChecksPerSkill)
 * 3) Written synthesis gating after minAutoGateForWritten auto-marked checks and >= writtenMinRemainingSec left
 * 4) Avoiding immediate repeats of the same item/variant
 */
export function selectNextAdaptiveTurn({
  bank,
  adaptiveConfig,
  turnHistory = [],
  studentUid,
  testId,
  remainingMs = 600_000,
}) {
  const cfg = { ...DEFAULT_ADAPTIVE_CONFIG, ...(adaptiveConfig || {}) };
  const items = Array.isArray(bank?.items) ? bank.items : [];
  const autoItems = items.filter((it) => it.kind !== 'written_synthesis');
  const writtenItems = items.filter((it) => it.kind === 'written_synthesis');

  const autoHistory = turnHistory.filter((t) => t.kind !== 'written_synthesis' && t.isAutoMarked !== false);
  const askedWrittenIds = new Set(
    turnHistory.filter((t) => t.kind === 'written_synthesis').map((t) => t.itemId)
  );
  const turnIndex = turnHistory.length + 1;

  // Written synthesis gate: serve after student completes minimum auto-marked baseline checks with enough time left
  if (
    autoHistory.length >= Number(cfg.minAutoGateForWritten || 6) &&
    remainingMs >= Number(cfg.writtenMinRemainingSec || 90) * 1000
  ) {
    const nextWritten = writtenItems.find((w) => !askedWrittenIds.has(w.itemId));
    if (nextWritten) {
      return materializeAdaptiveTurn({ item: nextWritten, turnIndex, studentUid, testId });
    }
  }

  if (autoItems.length === 0) {
    const anyItem = items[0];
    return anyItem ? materializeAdaptiveTurn({ item: anyItem, turnIndex, studentUid, testId }) : null;
  }

  // Determine target tier directly from previous auto-marked outcome: right -> harder, wrong -> easier
  let targetTier = 1;
  if (autoHistory.length > 0) {
    const last = autoHistory[autoHistory.length - 1];
    const lastTier = Number(last.tier || 1);
    targetTier = last.isCorrect ? Math.min(3, lastTier + 1) : Math.max(1, lastTier - 1);
  }

  // Count answered checks per micro-skill
  const countsBySkill = new Map();
  for (const s of bank?.microSkills || []) {
    countsBySkill.set(s.skillId, 0);
  }
  for (const t of autoHistory) {
    if (t.skillId) countsBySkill.set(t.skillId, (countsBySkill.get(t.skillId) || 0) + 1);
  }

  const lastAutoItemId = autoHistory.length > 0 ? autoHistory[autoHistory.length - 1].itemId : null;
  const minPerSkill = Number(cfg.minChecksPerSkill || 1);

  const skillHasItems = new Set(autoItems.map((it) => it.skillId));
  const underEvidencedSkills = new Set(
    [...countsBySkill.entries()]
      .filter(([sid, cnt]) => skillHasItems.has(sid) && cnt < minPerSkill)
      .map(([sid]) => sid)
  );

  // Build candidate pool sorted by:
  // 1) Not identical to immediate previous item (if other choices exist)
  // 2) Under-evidenced micro-skill priority (lowest count first)
  // 3) Closest tier distance to targetTier (prefer exact match)
  const rng = createRng(hashSeed(`${testId}:${studentUid}:${turnIndex}:pick`));
  const scored = autoItems.map((item) => {
    const sameAsLast = item.itemId === lastAutoItemId ? 1 : 0;
    const sCount = countsBySkill.get(item.skillId) ?? 0;
    const needsEvidence = underEvidencedSkills.has(item.skillId) ? 0 : 1;
    const tierDist = Math.abs(Number(item.tier || 1) - targetTier);
    const seenCount = autoHistory.filter((t) => t.itemId === item.itemId).length;
    return {
      item,
      sameAsLast,
      needsEvidence,
      sCount,
      tierDist,
      seenCount,
      tie: rng(),
    };
  });

  scored.sort((a, b) => {
    if (a.sameAsLast !== b.sameAsLast) return a.sameAsLast - b.sameAsLast;
    if (a.tierDist !== b.tierDist) return a.tierDist - b.tierDist;
    if (a.needsEvidence !== b.needsEvidence) return a.needsEvidence - b.needsEvidence;
    if (a.sCount !== b.sCount) return a.sCount - b.sCount;
    if (a.seenCount !== b.seenCount) return a.seenCount - b.seenCount;
    return a.tie - b.tie;
  });

  // Avoid repeating the exact same parametric variant twice in a row if possible
  const recentVariantKeys = new Set(autoHistory.slice(-4).map((t) => `${t.itemId}::${t.variantKey}`));
  for (const cand of scored) {
    const draftTurn = materializeAdaptiveTurn({ item: cand.item, turnIndex, studentUid, testId });
    if (!recentVariantKeys.has(`${draftTurn.itemId}::${draftTurn.variantKey}`)) {
      return draftTurn;
    }
  }

  return materializeAdaptiveTurn({ item: scored[0].item, turnIndex, studentUid, testId });
}

/**
 * Compute Rubric Mastery Tier, Micro-Skill Evidence Breakdown, and Misconception Feedback.
 */
export function evaluateAdaptiveOutcome({
  bank,
  adaptiveConfig,
  rubricLevels,
  turnHistory = [],
}) {
  const cfg = { ...DEFAULT_ADAPTIVE_CONFIG, ...(adaptiveConfig || {}) };
  const levels = (Array.isArray(rubricLevels) && rubricLevels.length > 0 ? rubricLevels : DEFAULT_RUBRIC_LEVELS)
    .slice()
    .sort((a, b) => Number(a.level || 0) - Number(b.level || 0));

  const autoTurns = turnHistory.filter((t) => t.kind !== 'written_synthesis' && t.isAutoMarked !== false);
  const writtenTurns = turnHistory.filter((t) => t.kind === 'written_synthesis' || t.isAutoMarked === false);

  const totalAutoAnswered = autoTurns.length;
  const totalCorrect = autoTurns.filter((t) => t.isCorrect === true).length;
  const accuracyPct = totalAutoAnswered > 0 ? Math.round((totalCorrect / totalAutoAnswered) * 100) : 0;
  const avgTier =
    totalAutoAnswered > 0
      ? autoTurns.reduce((sum, t) => sum + Number(t.tier || 1), 0) / totalAutoAnswered
      : 1;
  const highestTierReached =
    totalAutoAnswered > 0 ? Math.max(...autoTurns.map((t) => Number(t.tier || 1))) : 1;

  // Per-skill aggregation
  const bankSkills = Array.isArray(bank?.microSkills) ? bank.microSkills : [];
  const itemsBySkill = new Set((bank?.items || []).filter((i) => i.kind !== 'written_synthesis').map((i) => i.skillId));
  const minPerSkill = Number(cfg.minChecksPerSkill || 1);

  const perSkillStats = bankSkills.map((sk) => {
    const turns = autoTurns.filter((t) => t.skillId === sk.skillId);
    const correct = turns.filter((t) => t.isCorrect === true).length;
    const req = itemsBySkill.has(sk.skillId) ? Number(sk.minChecks || minPerSkill) : 0;
    const acc = turns.length > 0 ? Math.round((correct / turns.length) * 100) : null;
    return {
      skillId: sk.skillId,
      lessonRef: sk.lessonRef || '',
      label: sk.label,
      answered: turns.length,
      correct,
      accuracyPct: acc,
      minRequired: req,
      evidenceMet: turns.length >= req,
    };
  });

  const activeSkills = perSkillStats.filter((s) => s.minRequired > 0);
  const skillsMetCount = activeSkills.filter((s) => s.evidenceMet).length;
  const allSkillsMet = activeSkills.length === 0 || skillsMetCount === activeSkills.length;
  const totalEvidenceMet = totalAutoAnswered >= Number(cfg.minTotalAutoChecks || 6);
  const evidenceComplete = totalEvidenceMet && allSkillsMet;

  // Assign rubric level
  let assignedLevel = levels[0];
  let isProvisional = false;
  let evidenceNote = '';

  if (totalAutoAnswered === 0) {
    assignedLevel = {
      id: 'no-evidence',
      level: 0,
      label: 'Not yet evidenced',
      description: 'No auto-marked questions were completed before the session ended.',
    };
    isProvisional = true;
    evidenceNote = '0 auto-marked checks completed.';
  } else {
    // Evaluate highest rubric level whose accuracy & tier thresholds are satisfied
    for (let i = levels.length - 1; i >= 0; i--) {
      const lvl = levels[i];
      const meetsAcc = accuracyPct >= Number(lvl.minAccuracyPct || 0);
      const meetsTier = avgTier >= Number(lvl.minAvgTier || 1);
      const meetsBreadth = !lvl.requireAllSkillsMet || evidenceComplete;
      if (meetsAcc && meetsTier && meetsBreadth) {
        assignedLevel = lvl;
        break;
      }
    }
    if (!evidenceComplete) {
      isProvisional = true;
      const neededChecks = Math.max(0, Number(cfg.minTotalAutoChecks || 6) - totalAutoAnswered);
      const remainingSkills = activeSkills.length - skillsMetCount;
      const parts = [];
      if (neededChecks > 0) parts.push(`${neededChecks} more check${neededChecks === 1 ? '' : 's'} needed`);
      if (remainingSkills > 0) parts.push(`${remainingSkills} micro-skill${remainingSkills === 1 ? '' : 's'} under minimum evidence`);
      evidenceNote = `Provisional estimate (${parts.join(', ') || 'minimum evidence pending'}).`;
    } else {
      evidenceNote = `Evidence threshold met (${totalAutoAnswered} checks across ${skillsMetCount}/${activeSkills.length} micro-skills).`;
    }
  }

  // Misconception clustering
  const reg = bank?.misconceptions || {};
  const counts = new Map();
  for (const t of autoTurns) {
    if (t.isCorrect === false && t.misconceptionId) {
      const prev = counts.get(t.misconceptionId) || { id: t.misconceptionId, count: 0, skills: new Set() };
      prev.count += 1;
      if (t.skillId) prev.skills.add(t.skillId);
      counts.set(t.misconceptionId, prev);
    }
  }

  const skillLabelById = new Map(bankSkills.map((s) => [s.skillId, s.label]));
  const topMisconceptions = [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map((entry) => {
      const meta = reg[entry.id] || {
        title: entry.id.replace(/-/g, ' '),
        explanation: 'A recurring error pattern was detected in this topic.',
        tip: 'Review your worked steps carefully against the rule before selecting an answer.',
      };
      return {
        misconceptionId: entry.id,
        count: entry.count,
        isRecurring: entry.count >= 2,
        title: meta.title,
        explanation: meta.explanation,
        tip: meta.tip,
        skillLabels: [...entry.skills].map((sid) => skillLabelById.get(sid) || sid),
      };
    });

  return {
    rubricLevelId: assignedLevel.id,
    rubricLevelNumber: assignedLevel.level,
    rubricLabel: isProvisional && totalAutoAnswered > 0 ? `${assignedLevel.label} (Provisional)` : assignedLevel.label,
    rubricDescription: assignedLevel.description,
    isProvisional,
    evidenceComplete,
    evidenceNote,
    totalAutoAnswered,
    totalCorrect,
    accuracyPct,
    avgTier: Number(avgTier.toFixed(2)),
    highestTierReached,
    writtenCount: writtenTurns.length,
    perSkillStats,
    topMisconceptions,
  };
}

/**
 * Starter Timed Adaptive Test covering Lessons 1–4 of Elements & Compounds,
 * including fine-grained micro-skills, parametric variant generators, misconception tags,
 * and post-gate written synthesis prompts.
 */
export function createLessons1To4AdaptiveSampleDraft() {
  return {
    mode: 'adaptive',
    title: 'Lessons 1–4 Adaptive Check: Elements, Atoms, Ions & Decay',
    durationMinutes: 10,
    adaptiveConfig: {
      minTotalAutoChecks: 6,
      minChecksPerSkill: 1,
      minAutoGateForWritten: 6,
      writtenMinRemainingSec: 90,
      showDiagnosticAtEnd: true,
    },
    rubricLevels: DEFAULT_RUBRIC_LEVELS.map((l) => ({ ...l })),
    microSkills: [
      { skillId: 'l1-particles', lessonRef: 'Lesson 1', label: 'Elements, compounds & mixtures', minChecks: 1 },
      { skillId: 'l1-symbols', lessonRef: 'Lesson 1', label: 'First 20 element symbols', minChecks: 1 },
      { skillId: 'l2-shells', lessonRef: 'Lesson 2', label: 'Electron shells (2, 8, 8, 2)', minChecks: 1 },
      { skillId: 'l2-ion-loss-1e', lessonRef: 'Lesson 2', label: 'Group 1 ions: losing 1 e⁻ (+1)', minChecks: 1 },
      { skillId: 'l2-ion-loss-2e', lessonRef: 'Lesson 2', label: 'Group 2 ions: losing 2 e⁻ (+2)', minChecks: 1 },
      { skillId: 'l2-ion-gain-1e', lessonRef: 'Lesson 2', label: 'Halide ions: gaining 1 e⁻ (−1)', minChecks: 1 },
      { skillId: 'l3-origins', lessonRef: 'Lesson 3', label: 'Cosmic vs. Earth crust abundances', minChecks: 1 },
      { skillId: 'l4-decay-alpha', lessonRef: 'Lesson 4', label: 'Balancing alpha (α) decay', minChecks: 1 },
      { skillId: 'l4-decay-beta', lessonRef: 'Lesson 4', label: 'Balancing beta-minus (β⁻) & hazard', minChecks: 1 },
    ],
    misconceptions: {
      'electron-loss-negative-sign': {
        title: 'Negative sign used when electrons are lost',
        explanation: 'Losing negatively charged electrons leaves more positively charged protons than electrons, so the net charge is positive (+1 or +2), not negative.',
        tip: 'Always calculate net charge as: protons − electrons.',
      },
      'wrong-group-valence-count': {
        title: 'Mixing up +1 and +2 electron transfers',
        explanation: 'Check the exact number of electrons transferred: losing 1 electron gives +1, losing 2 gives +2, and gaining 1 gives −1.',
        tip: 'Match the magnitude of the charge directly to how many electrons were lost or gained.',
      },
      'electron-gain-positive-sign': {
        title: 'Positive sign used when electrons are gained',
        explanation: 'Electrons carry a −1 charge, so gaining extra electrons gives the atom a negative net charge (such as F⁻ or Cl⁻).',
        tip: 'More electrons than protons always results in a negative ion (anion).',
      },
      'ion-zero-charge-confusion': {
        title: 'Assuming an ion remains electrically neutral',
        explanation: 'Only neutral atoms have equal numbers of protons and electrons; once an atom gains or loses electrons, the charges no longer cancel to zero.',
        tip: 'Compare total protons against total electrons after the transfer.',
      },
      'shell-overflow-no-octet': {
        title: 'Overfilling the 3rd shell beyond 8 electrons (first 20 elements)',
        explanation: 'For elements 1–20, the 3rd shell fills to 8 electrons first before the 19th and 20th electrons enter the 4th shell (2, 8, 8, 2).',
        tip: 'Stop at 8 in the 3rd shell for Z = 19 (K) and Z = 20 (Ca), then place the rest in shell 4.',
      },
      'shell-order-reversed': {
        title: 'Electron shell list written from outside in',
        explanation: 'Shell configurations list the innermost (n = 1) shell first and move outward.',
        tip: 'Start with 2 in the innermost shell.',
      },
      'shell-total-electron-mismatch': {
        title: 'Shell electrons do not sum to atomic number Z',
        explanation: 'In a neutral atom, the sum of electrons across all shells must equal the proton number Z.',
        tip: 'Add up your shell numbers to verify they equal Z.',
      },
      'mixture-confused-with-compound': {
        title: 'Confusing a mixture with a compound',
        explanation: 'Different molecules sitting side by side without chemical bonds between them form a mixture, even if each individual molecule is a compound.',
        tip: 'Ask: are different kinds of particles chemically bonded into one substance, or physically mixed?',
      },
      'compound-confused-with-mixture': {
        title: 'Confusing a pure compound with a mixture',
        explanation: 'When different elements are chemically bonded in a fixed ratio into identical molecules, the sample is a pure compound, not a mixture.',
        tip: 'Check if every particle unit in the container is identical.',
      },
      'compound-confused-with-element': {
        title: 'Confusing elements and compounds',
        explanation: 'An element contains only one type of atom, whereas a compound contains two or more different elements chemically bonded together.',
        tip: 'Count how many different element symbols or atom types are bonded in each molecule.',
      },
      'element-confused-with-mixture': {
        title: 'Mistaking multiple atoms of one element for a mixture',
        explanation: 'Multiple identical atoms (such as pure helium or pure O₂) make up an element, not a mixture.',
        tip: 'A mixture requires two or more distinct, unbonded substances.',
      },
      'lattice-vs-molecule-confusion': {
        title: 'Confusing discrete molecules with continuous lattices',
        explanation: 'Separate small groups of bonded atoms are molecules; continuous repeating 3D grids of atoms or ions are lattices.',
        tip: 'Look for repeating extended grids vs. small separate particle clusters.',
      },
      'molecule-vs-atom-confusion': {
        title: 'Confusing bonded molecules with unbonded single atoms',
        explanation: 'A chemical formula like CH₄ represents atoms chemically bonded together as a single molecule, not free single atoms.',
        tip: 'Subscripts tell you how many atoms are bonded inside each molecule.',
      },
      'symbol-latin-confusion': {
        title: 'Guessing symbol from English name instead of Latin root',
        explanation: 'Some early elements take their symbols from Latin names (K = kalium for potassium, Na = natrium for sodium).',
        tip: 'Remember K (potassium) and Na (sodium) are classic Latin-derived symbols.',
      },
      'symbol-near-match': {
        title: 'Confusing two-letter element symbols',
        explanation: 'Check the exact first one or two letters on the Periodic Table—several common elements share starting letters (e.g., S = sulfur, Si = silicon, Na = sodium).',
        tip: 'Use the Periodic Table tool to double-check similar symbols.',
      },
      'alpha-confused-with-beta': {
        title: 'Mixing up alpha decay with beta decay changes',
        explanation: 'Alpha emission removes 2 protons and 2 neutrons (A drops by 4, Z drops by 2), whereas beta-minus keeps A unchanged and increases Z by 1.',
        tip: 'Write ⁴₂He on the right side of an alpha equation and subtract top/bottom numbers.',
      },
      'alpha-forgot-z-drop': {
        title: 'Forgetting to subtract 2 from atomic number Z in alpha decay',
        explanation: 'Because an alpha particle contains 2 protons, both A (−4) and Z (−2) must decrease so the daughter becomes a new element.',
        tip: 'Balance the bottom numbers: parent Z = daughter Z + 2.',
      },
      'alpha-wrong-subtraction': {
        title: 'Subtracting 2 instead of 4 from mass number A in alpha decay',
        explanation: 'An alpha particle (helium-4 nucleus) has 4 nucleons (2 protons + 2 neutrons), so mass number A decreases by 4.',
        tip: 'Check both A and Z conservation across the arrow.',
      },
      'beta-minus-decreases-z': {
        title: 'Decreasing Z instead of increasing Z in beta-minus (β⁻) decay',
        explanation: 'In β⁻ decay, a neutron turns into a proton (+1 charge) while emitting an electron (⁰₋₁e). Because a new proton forms, Z increases by 1.',
        tip: 'Balance the bottom numbers: parent Z = daughter Z + (−1), so daughter Z = parent Z + 1.',
      },
      'beta-changes-mass-number': {
        title: 'Changing mass number A during beta decay',
        explanation: 'Turning a neutron into a proton keeps the total nucleon count unchanged, so mass number A stays constant during beta decay.',
        tip: 'A (total protons + neutrons) does not change in β⁻ or β⁺ decay.',
      },
      'beta-confused-with-alpha': {
        title: 'Applying alpha (−4, −2) rules to beta decay',
        explanation: 'Beta emission releases an electron, not a helium-4 nucleus, so it never subtracts 4 from mass number A.',
        tip: 'Check which particle is emitted before balancing A and Z.',
      },
      'iron-fusion-misconception': {
        title: 'Assuming ordinary stellar cores fuse elements heavier than iron',
        explanation: 'Fusion releases energy only up to iron-56; forming heavier elements absorbs energy and requires extreme supernovae or neutron-star collisions.',
        tip: 'Iron sits at the stability peak—beyond iron, fusion does not sustain a star.',
      },
      'skin-vs-inhaled-alpha': {
        title: 'Overlooking short-range ionisation damage from internal alpha sources',
        explanation: 'Although external alpha particles cannot penetrate dead skin, inhaled alpha emitters sit right against living cells and deposit dense ionising energy.',
        tip: 'Distinguish penetrating power (paper/skin stops α) from ionising hazard inside tissue.',
      },
    },
    items: [
      // Tier 1 foundational checks
      {
        itemId: 'ad_l1_mix_param',
        skillId: 'l1-particles',
        tier: 1,
        kind: 'parametric_mcq',
        templateKey: 'mixture-classification',
      },
      {
        itemId: 'ad_l1_sym_param',
        skillId: 'l1-symbols',
        tier: 1,
        kind: 'parametric_mcq',
        templateKey: 'element-symbol-20',
      },
      {
        itemId: 'ad_l2_ion_1e_mcq',
        skillId: 'l2-ion-loss-1e',
        tier: 1,
        kind: 'parametric_mcq',
        templateKey: 'ion-loss-1e',
      },
      {
        itemId: 'ad_l2_shells_t1',
        skillId: 'l2-shells',
        tier: 1,
        kind: 'parametric_mcq',
        templateKey: 'shell-config-20',
      },

      // Tier 2 core checks (fine-grained +2 / -1 / alpha / cosmic vs crust)
      {
        itemId: 'ad_l2_ion_2e_mcq',
        skillId: 'l2-ion-loss-2e',
        tier: 2,
        kind: 'parametric_mcq',
        templateKey: 'ion-loss-2e',
      },
      {
        itemId: 'ad_l2_ion_gain_1e_mcq',
        skillId: 'l2-ion-gain-1e',
        tier: 2,
        kind: 'parametric_mcq',
        templateKey: 'ion-gain-1e',
      },
      {
        itemId: 'ad_l2_shells_struct',
        skillId: 'l2-shells',
        tier: 2,
        kind: 'parametric_structured',
        templateKey: 'shell-config-20',
      },
      {
        itemId: 'ad_l3_abund_diff',
        skillId: 'l3-origins',
        tier: 2,
        kind: 'static_mcq',
        prompt: 'Why is Earth’s crust rich in oxygen, silicon, and iron even though the Universe is mostly hydrogen (~75%) and helium (~25%)?',
        options: [
          'Earth’s gravity could not retain light hydrogen/helium gas well, leaving denser rocky silicate and oxide minerals',
          'Hydrogen in Earth’s crust fused directly into oxygen inside ocean water',
          'The Sun’s magnetic field pulled all hydrogen away from Earth after 2000 years',
          'Earth formed before the Big Bang created hydrogen nuclei',
        ],
        correctOptionIndex: 0,
        optionMisconceptions: [null, 'iron-fusion-misconception', null, null],
      },
      {
        itemId: 'ad_l4_alpha_param',
        skillId: 'l4-decay-alpha',
        tier: 2,
        kind: 'parametric_mcq',
        templateKey: 'alpha-decay-az',
      },

      // Tier 3 extending checks (structured ion charges, beta-minus balancing, stellar nucleosynthesis, tissue hazard)
      {
        itemId: 'ad_l2_ion_1e_struct',
        skillId: 'l2-ion-loss-1e',
        tier: 3,
        kind: 'parametric_structured',
        templateKey: 'ion-loss-1e',
      },
      {
        itemId: 'ad_l2_ion_2e_struct',
        skillId: 'l2-ion-loss-2e',
        tier: 3,
        kind: 'parametric_structured',
        templateKey: 'ion-loss-2e',
      },
      {
        itemId: 'ad_l2_ion_gain_struct',
        skillId: 'l2-ion-gain-1e',
        tier: 3,
        kind: 'parametric_structured',
        templateKey: 'ion-gain-1e',
      },
      {
        itemId: 'ad_l3_iron_barrier',
        skillId: 'l3-origins',
        tier: 3,
        kind: 'static_mcq',
        prompt: 'Why are elements heavier than iron (Z > 26) much rarer in the Universe than carbon, oxygen, and neon?',
        options: [
          'Core fusion stops releasing energy at iron, so heavier nuclei only form during extreme supernova or neutron-star collision events',
          'Iron nuclei fuse smoothly into gold and uranium inside small yellow stars like our Sun',
          'Hydrogen and helium only formed after iron cooled in the Big Bang',
          'Even-atomic-number nuclei spontaneously split into iron above 100 °C',
        ],
        correctOptionIndex: 0,
        optionMisconceptions: [null, 'iron-fusion-misconception', 'iron-fusion-misconception', null],
      },
      {
        itemId: 'ad_l4_beta_param',
        skillId: 'l4-decay-beta',
        tier: 3,
        kind: 'parametric_mcq',
        templateKey: 'beta-minus-az',
      },
      {
        itemId: 'ad_l4_alpha_hazard',
        skillId: 'l4-decay-beta',
        tier: 3,
        kind: 'static_mcq',
        prompt: 'A sheet of paper stops alpha particles outside the body, yet inhaled alpha-emitting dust is severely hazardous. Why?',
        options: [
          'Inside the lungs, alpha emitters sit against living cells and deposit intense ionising energy over a very short distance',
          'Inhaled alpha particles turn into gamma rays when they touch water in the lungs',
          'External skin attracts alpha particles away from the body using electrostatic repulsion',
          'Alpha particles have the longest penetrating range of all radiation inside human bone',
        ],
        correctOptionIndex: 0,
        optionMisconceptions: [null, 'skin-vs-inhaled-alpha', 'skin-vs-inhaled-alpha', 'skin-vs-inhaled-alpha'],
      },

      // Post-gate full-sentence synthesis (only served after >= 6 auto-marked questions + >= 90s remaining)
      {
        itemId: 'ad_syn_l2_forces',
        skillId: 'l2-shells',
        tier: 3,
        kind: 'written_synthesis',
        maxMarks: 2,
        prompt: 'Synthesis · Explain why a calcium atom becomes a +2 ion when it loses two electrons, whereas a chlorine atom becomes a −1 ion when it gains one electron.',
        markingGuide: '1 mark: Protons are +1 and electrons are −1, so net charge equals protons minus electrons. 1 mark: Losing 2 electrons leaves 2 excess protons (+2), while gaining 1 electron leaves 1 excess electron (−1).',
      },
    ],
  };
}
