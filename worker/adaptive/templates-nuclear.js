import { seededShuffle } from './utils.js';

const ALPHA_PARENTS = [
  { parent: 'Uranium-238', sym: 'U', a: 238, z: 92, daughterName: 'Thorium-234', dSym: 'Th', dA: 234, dZ: 90 },
  { parent: 'Radium-226', sym: 'Ra', a: 226, z: 88, daughterName: 'Radon-222', dSym: 'Rn', dA: 222, dZ: 86 },
  { parent: 'Polonium-210', sym: 'Po', a: 210, z: 84, daughterName: 'Lead-206', dSym: 'Pb', dA: 206, dZ: 82 },
  { parent: 'Thorium-232', sym: 'Th', a: 232, z: 90, daughterName: 'Radium-228', dSym: 'Ra', dA: 228, dZ: 88 },
];

const BETA_PARENTS = [
  { parent: 'Carbon-14', sym: 'C', a: 14, z: 6, daughterName: 'Nitrogen-14', dSym: 'N', dA: 14, dZ: 7 },
  { parent: 'Phosphorus-32', sym: 'P', a: 32, z: 15, daughterName: 'Sulfur-32', dSym: 'S', dA: 32, dZ: 16 },
  { parent: 'Iodine-131', sym: 'I', a: 131, z: 53, daughterName: 'Xenon-131', dSym: 'Xe', dA: 131, dZ: 54 },
  { parent: 'Cobalt-60', sym: 'Co', a: 60, z: 27, daughterName: 'Nickel-60', dSym: 'Ni', dA: 60, dZ: 28 },
];

const BETA_PLUS_PARENTS = [
  { parent: 'Carbon-11', sym: 'C', a: 11, z: 6, daughterName: 'Boron-11', dSym: 'B', dA: 11, dZ: 5 },
  { parent: 'Nitrogen-13', sym: 'N', a: 13, z: 7, daughterName: 'Carbon-13', dSym: 'C', dA: 13, dZ: 6 },
  { parent: 'Fluorine-18', sym: 'F', a: 18, z: 9, daughterName: 'Oxygen-18', dSym: 'O', dA: 18, dZ: 8 },
  { parent: 'Sodium-22', sym: 'Na', a: 22, z: 11, daughterName: 'Neon-22', dSym: 'Ne', dA: 22, dZ: 10 },
];

const GAMMA_PARENTS = [
  { parent: 'Cobalt-60*', sym: 'Co', a: '60*', z: 27, baseA: 60, daughterName: 'Cobalt-60', dSym: 'Co', dA: 60, dZ: 27 },
  { parent: 'Nickel-60*', sym: 'Ni', a: '60*', z: 28, baseA: 60, daughterName: 'Nickel-60', dSym: 'Ni', dA: 60, dZ: 28 },
  { parent: 'Technetium-99m', sym: 'Tc', a: '99m', z: 43, baseA: 99, daughterName: 'Technetium-99', dSym: 'Tc', dA: 99, dZ: 43 },
  { parent: 'Barium-137m', sym: 'Ba', a: '137m', z: 56, baseA: 137, daughterName: 'Barium-137', dSym: 'Ba', dA: 137, dZ: 56 },
];

const HALF_LIFE_REMAINING_CASES = [
  { isotope: 'Technetium-99m', n0: 80, halfLife: 6, timeUnit: 'hours', n: 2, remaining: 20 },
  { isotope: 'Iodine-131', n0: 120, halfLife: 8, timeUnit: 'days', n: 3, remaining: 15 },
  { isotope: 'Sodium-24', n0: 96, halfLife: 15, timeUnit: 'hours', n: 3, remaining: 12 },
  { isotope: 'Phosphorus-32', n0: 64, halfLife: 14, timeUnit: 'days', n: 4, remaining: 4 },
  { isotope: 'Cobalt-60', n0: 160, halfLife: 5, timeUnit: 'years', n: 2, remaining: 40 },
];

const HALF_LIFE_FIND_N_CASES = [
  { isotope: 'Iodine-131', n0: 80, remaining: 10, n: 3 },
  { isotope: 'Carbon-14', n0: 64, remaining: 16, n: 2 },
  { isotope: 'Fluorine-18', n0: 160, remaining: 10, n: 4 },
  { isotope: 'Technetium-99m', n0: 48, remaining: 6, n: 3 },
];

const HALF_LIFE_AGE_CASES = [
  { isotope: 'Carbon-14', n0: 100, remaining: 25, halfLife: 5730, timeUnit: 'years', n: 2, age: 11460 },
  { isotope: 'Iodine-131', n0: 80, remaining: 10, halfLife: 8, timeUnit: 'days', n: 3, age: 24 },
  { isotope: 'Technetium-99m', n0: 64, remaining: 8, halfLife: 6, timeUnit: 'hours', n: 3, age: 18 },
  { isotope: 'Phosphorus-32', n0: 40, remaining: 10, halfLife: 14, timeUnit: 'days', n: 2, age: 28 },
];

export function pickNuclearVariant(templateKey, item, rng) {
  if (templateKey === 'alpha-decay-az') {
    const iso = ALPHA_PARENTS[Math.floor(rng() * ALPHA_PARENTS.length)];
    const stimulus = {
      kind: 'nuclide_equation',
      title: 'Alpha (α) Decay Equation',
      ariaLabel: `${iso.parent} (mass number ${iso.a}, atomic number ${iso.z}) decays into an unknown daughter nuclide plus an alpha particle`,
      arrowLabel: 'α decay',
      reactants: [{ a: iso.a, z: iso.z, sym: iso.sym }],
      products: [
        { aBlank: true, aLabel: 'A?', zBlank: true, zLabel: 'Z?', sym: iso.dSym },
        { text: 'α' },
      ],
    };

    if (item?.kind === 'parametric_structured') {
      const fields = [
        {
          key: 'massA',
          label: 'Daughter mass number (A)',
          placeholder: 'Whole number',
          numericAnswer: iso.dA,
          numericTolerance: 0,
          acceptedAnswers: [String(iso.dA)],
          expectedDisplay: String(iso.dA),
        },
        {
          key: 'atomicZ',
          label: 'Daughter atomic number (Z)',
          placeholder: 'Whole number',
          numericAnswer: iso.dZ,
          numericTolerance: 0,
          acceptedAnswers: [String(iso.dZ)],
          expectedDisplay: String(iso.dZ),
        },
      ];
      return {
        variantKey: `alpha_${iso.parent}_fields`,
        renderedKind: 'multi_blank',
        renderedPrompt: `${iso.parent} undergoes alpha (α) decay in the equation above. Fill in the missing mass number (A) and atomic number (Z) of the daughter nucleus (${iso.dSym}).`,
        renderedOptions: [],
        stimulus,
        fields,
        evalMeta: {
          mode: 'multi_blank',
          fields,
          expectedDisplay: `A = ${iso.dA}, Z = ${iso.dZ}`,
          misconceptionId: 'alpha-wrong-subtraction',
        },
      };
    }

    const choices = seededShuffle(
      [
        { text: `A = ${iso.dA}, Z = ${iso.dZ}`, isCorrect: true, misconceptionId: null },
        { text: `A = ${iso.a}, Z = ${iso.z + 1}`, isCorrect: false, misconceptionId: 'alpha-confused-with-beta' },
        { text: `A = ${iso.dA}, Z = ${iso.z}`, isCorrect: false, misconceptionId: 'alpha-forgot-z-drop' },
        { text: `A = ${iso.a - 2}, Z = ${iso.dZ}`, isCorrect: false, misconceptionId: 'alpha-wrong-subtraction' },
      ],
      rng
    );
    return {
      variantKey: `alpha_${iso.parent}_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${iso.parent} undergoes alpha (α) decay as shown in the equation above. What are the mass number A and atomic number Z of the daughter nucleus?`,
      renderedOptions: choices.map((c) => c.text),
      stimulus,
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'beta-minus-az') {
    const iso = BETA_PARENTS[Math.floor(rng() * BETA_PARENTS.length)];
    const stimulus = {
      kind: 'nuclide_equation',
      title: 'Beta-Minus (β⁻) Decay Equation',
      ariaLabel: `${iso.parent} (mass number ${iso.a}, atomic number ${iso.z}) decays into an unknown daughter nuclide plus a beta-minus particle`,
      arrowLabel: 'β⁻ decay',
      reactants: [{ a: iso.a, z: iso.z, sym: iso.sym }],
      products: [
        { aBlank: true, aLabel: 'A?', zBlank: true, zLabel: 'Z?', sym: iso.dSym },
        { text: 'β⁻' },
      ],
    };

    if (item?.kind === 'parametric_structured') {
      const fields = [
        {
          key: 'massA',
          label: 'Daughter mass number (A)',
          placeholder: 'Whole number',
          numericAnswer: iso.dA,
          numericTolerance: 0,
          acceptedAnswers: [String(iso.dA)],
          expectedDisplay: String(iso.dA),
        },
        {
          key: 'atomicZ',
          label: 'Daughter atomic number (Z)',
          placeholder: 'Whole number',
          numericAnswer: iso.dZ,
          numericTolerance: 0,
          acceptedAnswers: [String(iso.dZ)],
          expectedDisplay: String(iso.dZ),
        },
      ];
      return {
        variantKey: `beta_${iso.parent}_fields`,
        renderedKind: 'multi_blank',
        renderedPrompt: `${iso.parent} undergoes beta-minus (β⁻) decay in the equation above. Fill in the missing mass number (A) and atomic number (Z) of the daughter nucleus (${iso.dSym}).`,
        renderedOptions: [],
        stimulus,
        fields,
        evalMeta: {
          mode: 'multi_blank',
          fields,
          expectedDisplay: `A = ${iso.dA}, Z = ${iso.dZ}`,
          misconceptionId: 'beta-minus-decreases-z',
        },
      };
    }

    const choices = seededShuffle(
      [
        { text: `A = ${iso.dA}, Z = ${iso.dZ}`, isCorrect: true, misconceptionId: null },
        { text: `A = ${iso.a}, Z = ${iso.z - 1}`, isCorrect: false, misconceptionId: 'beta-minus-decreases-z' },
        { text: `A = ${iso.a - 1}, Z = ${iso.dZ}`, isCorrect: false, misconceptionId: 'beta-changes-mass-number' },
        { text: `A = ${iso.a - 4}, Z = ${iso.z - 2}`, isCorrect: false, misconceptionId: 'beta-confused-with-alpha' },
      ],
      rng
    );
    return {
      variantKey: `beta_${iso.parent}_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${iso.parent} undergoes beta-minus (β⁻) decay as shown in the equation above. What are the mass number A and atomic number Z of the daughter nucleus?`,
      renderedOptions: choices.map((c) => c.text),
      stimulus,
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'beta-plus-az') {
    const iso = BETA_PLUS_PARENTS[Math.floor(rng() * BETA_PLUS_PARENTS.length)];
    const stimulus = {
      kind: 'nuclide_equation',
      title: 'Beta-Plus (β⁺) Decay Equation',
      ariaLabel: `${iso.parent} (mass number ${iso.a}, atomic number ${iso.z}) decays into an unknown daughter nuclide plus a positron`,
      arrowLabel: 'β⁺ decay',
      reactants: [{ a: iso.a, z: iso.z, sym: iso.sym }],
      products: [
        { aBlank: true, aLabel: 'A?', zBlank: true, zLabel: 'Z?', sym: iso.dSym },
        { text: 'β⁺' },
      ],
    };

    if (item?.kind === 'parametric_structured') {
      const fields = [
        {
          key: 'massA',
          label: 'Daughter mass number (A)',
          placeholder: 'Whole number',
          numericAnswer: iso.dA,
          numericTolerance: 0,
          acceptedAnswers: [String(iso.dA)],
          expectedDisplay: String(iso.dA),
        },
        {
          key: 'atomicZ',
          label: 'Daughter atomic number (Z)',
          placeholder: 'Whole number',
          numericAnswer: iso.dZ,
          numericTolerance: 0,
          acceptedAnswers: [String(iso.dZ)],
          expectedDisplay: String(iso.dZ),
        },
      ];
      return {
        variantKey: `betaplus_${iso.parent}_fields`,
        renderedKind: 'multi_blank',
        renderedPrompt: `${iso.parent} undergoes beta-plus (β⁺) decay in the equation above. Fill in the missing mass number (A) and atomic number (Z) of the daughter nucleus (${iso.dSym}).`,
        renderedOptions: [],
        stimulus,
        fields,
        evalMeta: {
          mode: 'multi_blank',
          fields,
          expectedDisplay: `A = ${iso.dA}, Z = ${iso.dZ}`,
          misconceptionId: 'beta-plus-increases-z',
        },
      };
    }

    const choices = seededShuffle(
      [
        { text: `A = ${iso.dA}, Z = ${iso.dZ}`, isCorrect: true, misconceptionId: null },
        { text: `A = ${iso.a}, Z = ${iso.z + 1}`, isCorrect: false, misconceptionId: 'beta-plus-increases-z' },
        { text: `A = ${iso.a - 1}, Z = ${iso.dZ}`, isCorrect: false, misconceptionId: 'beta-changes-mass-number' },
        { text: `A = ${iso.a - 4}, Z = ${iso.z - 2}`, isCorrect: false, misconceptionId: 'beta-confused-with-alpha' },
      ],
      rng
    );
    return {
      variantKey: `betaplus_${iso.parent}_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${iso.parent} undergoes beta-plus (β⁺) decay as shown in the equation above. What are the mass number A and atomic number Z of the daughter nucleus?`,
      renderedOptions: choices.map((c) => c.text),
      stimulus,
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'gamma-decay-az') {
    const iso = GAMMA_PARENTS[Math.floor(rng() * GAMMA_PARENTS.length)];
    const stimulus = {
      kind: 'nuclide_equation',
      title: 'Gamma (γ) Decay Equation',
      ariaLabel: `Excited ${iso.daughterName} (mass number ${iso.baseA}, atomic number ${iso.z}) emits a gamma ray to reach a stable energy state`,
      arrowLabel: 'γ decay',
      reactants: [{ a: iso.a, z: iso.z, sym: iso.sym }],
      products: [
        { aBlank: true, aLabel: 'A?', zBlank: true, zLabel: 'Z?', sym: iso.dSym },
        { text: 'γ' },
      ],
    };

    if (item?.kind === 'parametric_structured') {
      const fields = [
        {
          key: 'massA',
          label: 'Daughter mass number (A)',
          placeholder: 'Whole number',
          numericAnswer: iso.dA,
          numericTolerance: 0,
          acceptedAnswers: [String(iso.dA)],
          expectedDisplay: String(iso.dA),
        },
        {
          key: 'atomicZ',
          label: 'Daughter atomic number (Z)',
          placeholder: 'Whole number',
          numericAnswer: iso.dZ,
          numericTolerance: 0,
          acceptedAnswers: [String(iso.dZ)],
          expectedDisplay: String(iso.dZ),
        },
      ];
      return {
        variantKey: `gamma_${iso.daughterName}_fields`,
        renderedKind: 'multi_blank',
        renderedPrompt: `${iso.parent} releases gamma (γ) radiation in the equation above. Fill in the missing mass number (A) and atomic number (Z) of the daughter nucleus (${iso.dSym}).`,
        renderedOptions: [],
        stimulus,
        fields,
        evalMeta: {
          mode: 'multi_blank',
          fields,
          expectedDisplay: `A = ${iso.dA}, Z = ${iso.dZ}`,
          misconceptionId: 'gamma-changes-az',
        },
      };
    }

    const choices = seededShuffle(
      [
        { text: `A = ${iso.dA}, Z = ${iso.dZ}`, isCorrect: true, misconceptionId: null },
        { text: `A = ${iso.dA - 4}, Z = ${iso.dZ - 2}`, isCorrect: false, misconceptionId: 'gamma-changes-az' },
        { text: `A = ${iso.dA}, Z = ${iso.dZ + 1}`, isCorrect: false, misconceptionId: 'gamma-changes-az' },
        { text: `A = ${iso.dA - 1}, Z = ${iso.dZ}`, isCorrect: false, misconceptionId: 'gamma-changes-az' },
      ],
      rng
    );
    return {
      variantKey: `gamma_${iso.daughterName}_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${iso.parent} emits gamma (γ) radiation as shown in the equation above. What are the mass number A and atomic number Z of the resulting nucleus?`,
      renderedOptions: choices.map((c) => c.text),
      stimulus,
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'half-life-remaining-blank') {
    const c = HALF_LIFE_REMAINING_CASES[Math.floor(rng() * HALF_LIFE_REMAINING_CASES.length)];
    const elapsed = c.halfLife * c.n;
    const stimulus = {
      kind: 'data_table',
      title: `${c.isotope} Decay Data`,
      headers: ['Quantity', 'Value'],
      numericCols: [1],
      rows: [
        ['Initial mass (N₀)', `${c.n0} g`],
        ['Half-life (T½)', `${c.halfLife} ${c.timeUnit}`],
        ['Elapsed time (t)', `${elapsed} ${c.timeUnit}`],
        ['Remaining mass (N)', { blank: true, label: '? g' }],
      ],
    };
    return {
      variantKey: `hl_rem_${c.n0}_${c.n}`,
      renderedKind: 'structured',
      renderedPrompt: `Use the decay data in the table above to calculate the mass of undecayed ${c.isotope} remaining (in grams).`,
      renderedOptions: [],
      stimulus,
      inputPlaceholder: 'Mass in grams',
      inputHint: 'Enter the number of grams remaining.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [String(c.remaining), `${c.remaining} g`, `${c.remaining}g`],
        numericAnswer: c.remaining,
        numericTolerance: 0.01,
        caseSensitive: false,
        expectedDisplay: `${c.remaining} g`,
        misconceptionId: 'halflife-linear-subtraction',
      },
    };
  }

  if (templateKey === 'half-life-find-n-blank') {
    const c = HALF_LIFE_FIND_N_CASES[Math.floor(rng() * HALF_LIFE_FIND_N_CASES.length)];
    const stimulus = {
      kind: 'data_table',
      title: `${c.isotope} Sample Measurement`,
      headers: ['Quantity', 'Value'],
      numericCols: [1],
      rows: [
        ['Initial mass (N₀)', `${c.n0} g`],
        ['Remaining mass (N)', `${c.remaining} g`],
        ['Half-lives elapsed (n)', { blank: true, label: '?' }],
      ],
    };
    return {
      variantKey: `hl_n_${c.n0}_${c.remaining}`,
      renderedKind: 'structured',
      renderedPrompt: `A sample of ${c.isotope} decays from ${c.n0} g down to ${c.remaining} g as recorded in the table above. How many half-lives have elapsed?`,
      renderedOptions: [],
      stimulus,
      inputPlaceholder: 'Whole number of half-lives',
      inputHint: 'Count how many times the sample has halved.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [String(c.n), `${c.n} half-lives`],
        numericAnswer: c.n,
        numericTolerance: 0,
        caseSensitive: false,
        expectedDisplay: `${c.n} half-lives`,
        misconceptionId: 'halflife-linear-subtraction',
      },
    };
  }

  if (templateKey === 'half-life-age-blank') {
    const c = HALF_LIFE_AGE_CASES[Math.floor(rng() * HALF_LIFE_AGE_CASES.length)];
    const stimulus = {
      kind: 'data_table',
      title: `${c.isotope} Dating Measurement`,
      headers: ['Quantity', 'Value'],
      numericCols: [1],
      rows: [
        ['Initial amount (N₀)', `${c.n0} g`],
        ['Remaining amount (N)', `${c.remaining} g`],
        ['Half-life (T½)', `${c.halfLife} ${c.timeUnit}`],
        ['Total elapsed time (t)', { blank: true, label: `? ${c.timeUnit}` }],
      ],
    };
    return {
      variantKey: `hl_age_${c.isotope}_${c.age}`,
      renderedKind: 'structured',
      renderedPrompt: `Using the measurements in the table above, calculate the total elapsed time (in ${c.timeUnit}) since decay began.`,
      renderedOptions: [],
      stimulus,
      inputPlaceholder: `Time in ${c.timeUnit}`,
      inputHint: `Enter the total time in ${c.timeUnit}.`,
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [String(c.age), `${c.age} ${c.timeUnit}`],
        numericAnswer: c.age,
        numericTolerance: 0.01,
        caseSensitive: false,
        expectedDisplay: `${c.age} ${c.timeUnit}`,
        misconceptionId: 'halflife-linear-subtraction',
      },
    };
  }

  if (templateKey === 'isotope-pair-identify') {
    const cases = [
      {
        key: 'z6',
        rows: [
          ['W', '14', '6', '8'],
          ['X', '14', '7', '7'],
          ['Y', '12', '6', '6'],
          ['Z', '15', '8', '7'],
        ],
        ans: ['W and Y', 'Y and W', 'W, Y', 'Y, W', 'WY', 'YW', 'W & Y', 'Y & W', 'W Y', 'Y W'],
        disp: 'W and Y',
      },
      {
        key: 'z8',
        rows: [
          ['W', '16', '8', '8'],
          ['X', '18', '8', '10'],
          ['Y', '16', '7', '9'],
          ['Z', '19', '9', '10'],
        ],
        ans: ['W and X', 'X and W', 'W, X', 'X, W', 'WX', 'XW', 'W & X', 'X & W', 'W X', 'X W'],
        disp: 'W and X',
      },
      {
        key: 'z17',
        rows: [
          ['W', '35', '17', '18'],
          ['X', '37', '18', '19'],
          ['Y', '37', '17', '20'],
          ['Z', '39', '19', '20'],
        ],
        ans: ['W and Y', 'Y and W', 'W, Y', 'Y, W', 'WY', 'YW', 'W & Y', 'Y & W', 'W Y', 'Y W'],
        disp: 'W and Y',
      },
      {
        key: 'z20',
        rows: [
          ['W', '40', '18', '22'],
          ['X', '40', '20', '20'],
          ['Y', '41', '19', '22'],
          ['Z', '42', '20', '22'],
        ],
        ans: ['X and Z', 'Z and X', 'X, Z', 'Z, X', 'XZ', 'ZX', 'X & Z', 'Z & X', 'X Z', 'Z X'],
        disp: 'X and Z',
      },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `iso_pair_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: 'Inspect the anonymous nuclides in the table above. Which two codes (W, X, Y, or Z) are isotopes of the same element?',
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: 'Anonymous Nuclide Measurements',
        headers: ['Code', 'Mass number (A)', 'Protons (Z)', 'Neutrons (N)'],
        numericCols: [1, 2, 3],
        rows: c.rows,
      },
      inputPlaceholder: 'Two letter codes',
      inputHint: 'Isotopes belong to the same element when their proton number (Z) matches, even if mass number (A) differs.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: c.ans,
        caseSensitive: false,
        expectedDisplay: c.disp,
        misconceptionId: 'beta-changes-mass-number',
      },
    };
  }

  if (templateKey === 'nuclear-nz-ratio-table') {
    const cases = [
      { key: 'c14', iso: 'Carbon-14', a: 14, z: 6, n: 8, ratioAns: ['greater', 'greater than 1', 'above 1', '> 1', '>1', '1.33'], ratioDisp: 'greater than 1' },
      { key: 'he4', iso: 'Helium-4', a: 4, z: 2, n: 2, ratioAns: ['equal', 'equal to 1', 'equals 1', '= 1', '=1', '1'], ratioDisp: 'equal to 1' },
      { key: 'c12', iso: 'Carbon-12', a: 12, z: 6, n: 6, ratioAns: ['equal', 'equal to 1', 'equals 1', '= 1', '=1', '1'], ratioDisp: 'equal to 1' },
      { key: 'u238', iso: 'Uranium-238', a: 238, z: 92, n: 146, ratioAns: ['greater', 'greater than 1', 'above 1', '> 1', '>1', '1.59'], ratioDisp: 'greater than 1' },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    const fields = [
      { key: 'neutrons', label: `Neutrons in ${c.iso}`, placeholder: 'Whole number', numericAnswer: c.n, numericTolerance: 0, acceptedAnswers: [String(c.n)], expectedDisplay: String(c.n) },
      { key: 'ratio', label: 'N:Z compared to 1', placeholder: 'equal to 1 or greater than 1', acceptedAnswers: c.ratioAns, caseSensitive: false, expectedDisplay: c.ratioDisp },
    ];
    return {
      variantKey: `nz_${c.key}`,
      renderedKind: 'multi_blank',
      renderedPrompt: `Use the nuclide data in the table above to calculate the neutron count for ${c.iso} and state whether its N:Z ratio is equal to 1 or greater than 1.`,
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: `${c.iso} Neutron-to-Proton Balance`,
        headers: ['Isotope', 'Mass number (A)', 'Protons (Z)', 'Neutrons (N = A − Z)', 'N:Z compared to 1'],
        numericCols: [1, 2, 3],
        rows: [[c.iso, String(c.a), String(c.z), { blank: true, key: 'neutrons', label: '?' }, { blank: true, key: 'ratio', label: '?' }]],
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `N = ${c.n} · N:Z ${c.ratioDisp}`,
        misconceptionId: 'beta-changes-mass-number',
      },
    };
  }

  if (templateKey === 'decay-emission-identify') {
    const reactions = [
      { key: 'u238_a', pA: 238, pZ: 92, pSym: 'U', dA: 234, dZ: 90, dSym: 'Th', label: 'alpha (α)', ans: ['alpha', 'α', 'alpha particle', 'alpha decay', 'he-4'], misc: 'alpha-confused-with-beta' },
      { key: 'ra226_a', pA: 226, pZ: 88, pSym: 'Ra', dA: 222, dZ: 86, dSym: 'Rn', label: 'alpha (α)', ans: ['alpha', 'α', 'alpha particle', 'alpha decay', 'he-4'], misc: 'alpha-confused-with-beta' },
      { key: 'c14_bm', pA: 14, pZ: 6, pSym: 'C', dA: 14, dZ: 7, dSym: 'N', label: 'beta-minus (β⁻)', ans: ['beta-minus', 'beta minus', 'β⁻', 'β-', 'beta-', 'electron'], misc: 'beta-minus-decreases-z' },
      { key: 'co60_bm', pA: 60, pZ: 27, pSym: 'Co', dA: 60, dZ: 28, dSym: 'Ni', label: 'beta-minus (β⁻)', ans: ['beta-minus', 'beta minus', 'β⁻', 'β-', 'beta-', 'electron'], misc: 'beta-minus-decreases-z' },
      { key: 'f18_bp', pA: 18, pZ: 9, pSym: 'F', dA: 18, dZ: 8, dSym: 'O', label: 'beta-plus (β⁺)', ans: ['beta-plus', 'beta plus', 'β⁺', 'β+', 'beta+', 'positron'], misc: 'beta-plus-increases-z' },
      { key: 'c11_bp', pA: 11, pZ: 6, pSym: 'C', dA: 11, dZ: 5, dSym: 'B', label: 'beta-plus (β⁺)', ans: ['beta-plus', 'beta plus', 'β⁺', 'β+', 'beta+', 'positron'], misc: 'beta-plus-increases-z' },
      { key: 'tc99_g', pA: '99m', pZ: 43, pSym: 'Tc', dA: 99, dZ: 43, dSym: 'Tc', label: 'gamma (γ)', ans: ['gamma', 'γ', 'gamma ray', 'gamma rays', 'gamma decay'], misc: 'gamma-changes-az' },
      { key: 'ba137_g', pA: '137m', pZ: 56, pSym: 'Ba', dA: 137, dZ: 56, dSym: 'Ba', label: 'gamma (γ)', ans: ['gamma', 'γ', 'gamma ray', 'gamma rays', 'gamma decay'], misc: 'gamma-changes-az' },
    ];
    const r = reactions[Math.floor(rng() * reactions.length)];
    return {
      variantKey: `emit_id_${r.key}`,
      renderedKind: 'structured',
      renderedPrompt: 'Inspect the nuclear equation above. Identify which radiation is emitted (alpha, beta-minus, beta-plus, or gamma).',
      renderedOptions: [],
      stimulus: {
        kind: 'nuclide_equation',
        title: 'Identify the Unknown Nuclear Emission',
        ariaLabel: `${r.pSym}-${r.pA} (Z = ${r.pZ}) decays to ${r.dSym}-${r.dA} (Z = ${r.dZ}) plus an unknown emission`,
        arrowLabel: 'decay',
        reactants: [{ a: r.pA, z: r.pZ, sym: r.pSym }],
        products: [{ a: r.dA, z: r.dZ, sym: r.dSym }, { text: '?' }],
      },
      inputPlaceholder: 'alpha, beta-minus, beta-plus, or gamma',
      inputHint: 'Compare the change in A and Z across the arrow.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: r.ans,
        caseSensitive: false,
        expectedDisplay: r.label,
        misconceptionId: r.misc,
      },
    };
  }

  if (templateKey === 'mass-defect-table') {
    const cases = [
      { key: 'dt_fusion', title: 'Deuterium–Tritium Fusion Masses', reactLabel: '²₁H + ³₁H', reactMass: '5.0301 u', prodLabel: '⁴₂He + ¹₀n', prodMass: '5.0113 u', dm: 0.0188, dmStr: '0.0188' },
      { key: 'ra226_alpha', title: 'Radium-226 Alpha Decay Masses', reactLabel: '²²⁶₈₈Ra', reactMass: '226.0254 u', prodLabel: '²²²₈₆Rn + ⁴₂He', prodMass: '226.0202 u', dm: 0.0052, dmStr: '0.0052' },
      { key: 'u235_fission', title: 'Uranium-235 Fission Masses', reactLabel: '²³⁵₉₂U + ¹₀n', reactMass: '236.0526 u', prodLabel: '¹⁴¹₅₆Ba + ⁹²₃₆Kr + 3 ¹₀n', prodMass: '235.8676 u', dm: 0.185, dmStr: '0.1850' },
      { key: 'dd_fusion', title: 'Deuterium–Deuterium Fusion Masses', reactLabel: '²₁H + ²₁H', reactMass: '4.0282 u', prodLabel: '³₂He + ¹₀n', prodMass: '4.0247 u', dm: 0.0035, dmStr: '0.0035' },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `dm_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: 'Use the exact nuclear masses in the table above to calculate the mass defect Δm in atomic mass units (to 4 decimal places).',
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: c.title,
        headers: ['Reaction side', 'Species', 'Total nuclear mass'],
        numericCols: [2],
        rows: [
          ['Before reaction (reactants)', c.reactLabel, c.reactMass],
          ['After reaction (products)', c.prodLabel, c.prodMass],
          ['Mass defect (Δm)', 'Converted to energy', { blank: true, label: '? u' }],
        ],
      },
      inputPlaceholder: 'Decimal in u (4 decimal places)',
      inputHint: 'Subtract total product mass from total reactant mass.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [...new Set([c.dmStr, String(c.dm), `${c.dmStr} u`, `${c.dm} u`])],
        numericAnswer: c.dm,
        numericTolerance: 0.0002,
        caseSensitive: false,
        expectedDisplay: `${c.dmStr} u`,
        misconceptionId: 'mass-destroyed-not-converted',
      },
    };
  }

  if (templateKey === 'fission-free-neutrons') {
    const cases = [
      { key: 'u235_ba_kr', pName: 'Uranium-235', pA: 235, pZ: 92, pSym: 'U', d1A: 141, d1Z: 56, d1Sym: 'Ba', d2A: 92, d2Z: 36, d2Sym: 'Kr', k: 3, words: ['3', 'three', '3 neutrons'] },
      { key: 'u235_xe_sr', pName: 'Uranium-235', pA: 235, pZ: 92, pSym: 'U', d1A: 140, d1Z: 54, d1Sym: 'Xe', d2A: 94, d2Z: 38, d2Sym: 'Sr', k: 2, words: ['2', 'two', '2 neutrons'] },
      { key: 'pu239_ba_sr', pName: 'Plutonium-239', pA: 239, pZ: 94, pSym: 'Pu', d1A: 144, d1Z: 56, d1Sym: 'Ba', d2A: 94, d2Z: 38, d2Sym: 'Sr', k: 2, words: ['2', 'two', '2 neutrons'] },
      { key: 'pu239_te_mo', pName: 'Plutonium-239', pA: 239, pZ: 94, pSym: 'Pu', d1A: 137, d1Z: 52, d1Sym: 'Te', d2A: 100, d2Z: 42, d2Sym: 'Mo', k: 3, words: ['3', 'three', '3 neutrons'] },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `fission_n_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Balance the ${c.pName} nuclear fission equation shown above (${c.d1Sym}-${c.d1A} + ${c.d2Sym}-${c.d2A}). How many free neutrons are released to conserve total mass number A?`,
      renderedOptions: [],
      stimulus: {
        kind: 'nuclide_equation',
        title: `${c.pName} Neutron-Induced Fission`,
        ariaLabel: `${c.pName} absorbs 1 neutron and splits into ${c.d1Sym}-${c.d1A}, ${c.d2Sym}-${c.d2A}, and an unknown number of neutrons`,
        arrowLabel: 'fission',
        reactants: [{ a: c.pA, z: c.pZ, sym: c.pSym }, { a: 1, z: 0, sym: 'n' }],
        products: [
          { a: c.d1A, z: c.d1Z, sym: c.d1Sym },
          { a: c.d2A, z: c.d2Z, sym: c.d2Sym },
          { coeffBlank: true, coeffLabel: '?', a: 1, z: 0, sym: 'n' },
        ],
      },
      inputPlaceholder: 'Whole number',
      inputHint: 'Conserve total mass number A across both sides of the arrow.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: c.words,
        numericAnswer: c.k,
        numericTolerance: 0,
        caseSensitive: false,
        expectedDisplay: String(c.k),
        misconceptionId: 'mass-destroyed-not-converted',
      },
    };
  }

  if (templateKey === 'fusion-balance-az') {
    const cases = [
      { key: 'd_t', title: 'Deuterium + Tritium Fusion', r1: { a: 2, z: 1, sym: 'H' }, r2: { a: 3, z: 1, sym: 'H' }, dSym: 'He', dA: 4, dZ: 2, extra: { a: 1, z: 0, sym: 'n' } },
      { key: 'd_d', title: 'Deuterium + Deuterium Fusion', r1: { a: 2, z: 1, sym: 'H' }, r2: { a: 2, z: 1, sym: 'H' }, dSym: 'He', dA: 3, dZ: 2, extra: { a: 1, z: 0, sym: 'n' } },
      { key: 'p_p', title: 'Proton–Proton Chain Step 1', r1: { a: 1, z: 1, sym: 'H' }, r2: { a: 1, z: 1, sym: 'H' }, dSym: 'H', dA: 2, dZ: 1, extra: { a: 0, z: '+1', sym: 'e' } },
      { key: 'd_he3', title: 'Deuterium + Helium-3 Fusion', r1: { a: 2, z: 1, sym: 'H' }, r2: { a: 3, z: 2, sym: 'He' }, dSym: 'He', dA: 4, dZ: 2, extra: { a: 1, z: 1, sym: 'H' } },
      { key: 'c_he', title: 'Helium Capture in Massive Stars', r1: { a: 12, z: 6, sym: 'C' }, r2: { a: 4, z: 2, sym: 'He' }, dSym: 'O', dA: 16, dZ: 8, extra: null },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    const products = [{ aBlank: true, aLabel: 'A?', zBlank: true, zLabel: 'Z?', sym: c.dSym }];
    if (c.extra) products.push(c.extra);
    const fields = [
      { key: 'massA', label: 'Product mass number (A)', placeholder: 'Whole number', numericAnswer: c.dA, numericTolerance: 0, acceptedAnswers: [String(c.dA)], expectedDisplay: String(c.dA) },
      { key: 'atomicZ', label: 'Product atomic number (Z)', placeholder: 'Whole number', numericAnswer: c.dZ, numericTolerance: 0, acceptedAnswers: [String(c.dZ)], expectedDisplay: String(c.dZ) },
    ];
    return {
      variantKey: `fusion_az_${c.key}`,
      renderedKind: 'multi_blank',
      renderedPrompt: `Balance the nuclear fusion equation above by entering the missing mass number (A) and atomic number (Z) for ${c.dSym}.`,
      renderedOptions: [],
      stimulus: {
        kind: 'nuclide_equation',
        title: c.title,
        arrowLabel: 'fusion',
        reactants: [c.r1, c.r2],
        products,
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `A = ${c.dA}, Z = ${c.dZ}`,
        misconceptionId: 'mass-destroyed-not-converted',
      },
    };
  }

  if (templateKey === 'fission-daughter-az') {
    const cases = [
      { key: 'u235_kr', p: { a: 235, z: 92, sym: 'U' }, d1: { a: 141, z: 56, sym: 'Ba' }, d2Sym: 'Kr', d2A: 92, d2Z: 36, k: 3 },
      { key: 'u235_xe', p: { a: 235, z: 92, sym: 'U' }, d1: { a: 94, z: 38, sym: 'Sr' }, d2Sym: 'Xe', d2A: 140, d2Z: 54, k: 2 },
      { key: 'pu239_sr', p: { a: 239, z: 94, sym: 'Pu' }, d1: { a: 144, z: 56, sym: 'Ba' }, d2Sym: 'Sr', d2A: 94, d2Z: 38, k: 2 },
      { key: 'pu239_mo', p: { a: 239, z: 94, sym: 'Pu' }, d1: { a: 137, z: 52, sym: 'Te' }, d2Sym: 'Mo', d2A: 100, d2Z: 42, k: 3 },
      { key: 'u235_sr95', p: { a: 235, z: 92, sym: 'U' }, d1: { a: 139, z: 54, sym: 'Xe' }, d2Sym: 'Sr', d2A: 95, d2Z: 38, k: 2 },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    const fields = [
      { key: 'massA', label: `${c.d2Sym} mass number (A)`, placeholder: 'Whole number', numericAnswer: c.d2A, numericTolerance: 0, acceptedAnswers: [String(c.d2A)], expectedDisplay: String(c.d2A) },
      { key: 'atomicZ', label: `${c.d2Sym} atomic number (Z)`, placeholder: 'Whole number', numericAnswer: c.d2Z, numericTolerance: 0, acceptedAnswers: [String(c.d2Z)], expectedDisplay: String(c.d2Z) },
    ];
    return {
      variantKey: `fission_d_${c.key}`,
      renderedKind: 'multi_blank',
      renderedPrompt: `Balance the nuclear fission equation above by finding the missing mass number (A) and atomic number (Z) of the second daughter nucleus (${c.d2Sym}).`,
      renderedOptions: [],
      stimulus: {
        kind: 'nuclide_equation',
        title: 'Find Missing Fission Daughter (A and Z)',
        arrowLabel: 'fission',
        reactants: [c.p, { a: 1, z: 0, sym: 'n' }],
        products: [
          c.d1,
          { aBlank: true, aLabel: 'A?', zBlank: true, zLabel: 'Z?', sym: c.d2Sym },
          { coeff: c.k, a: 1, z: 0, sym: 'n' },
        ],
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `A = ${c.d2A}, Z = ${c.d2Z}`,
        misconceptionId: 'mass-destroyed-not-converted',
      },
    };
  }

  if (templateKey === 'decay-dual-curve-conservation') {
    const cases = [
      { key: 'n200_hl2', n0: 200, hl: 4, unit: 'h', askN: 2, parent: 50, daughter: 150 },
      { key: 'n400_hl2', n0: 400, hl: 6, unit: 'h', askN: 2, parent: 100, daughter: 300 },
      { key: 'n600_hl1', n0: 600, hl: 5, unit: 'days', askN: 1, parent: 300, daughter: 300 },
      { key: 'n800_hl2', n0: 800, hl: 8, unit: 'h', askN: 2, parent: 200, daughter: 600 },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    const tQuery = c.hl * c.askN;
    const fields = [
      { key: 'parent', label: `Parent nuclei at t = ${tQuery} ${c.unit}`, placeholder: 'Whole number', numericAnswer: c.parent, numericTolerance: 0, acceptedAnswers: [String(c.parent)], expectedDisplay: String(c.parent) },
      { key: 'daughter', label: `Daughter nuclei at t = ${tQuery} ${c.unit}`, placeholder: 'Whole number', numericAnswer: c.daughter, numericTolerance: 0, acceptedAnswers: [String(c.daughter)], expectedDisplay: String(c.daughter) },
      { key: 'total', label: 'Total nuclei (Parent + Daughter)', placeholder: 'Whole number', numericAnswer: c.n0, numericTolerance: 0, acceptedAnswers: [String(c.n0)], expectedDisplay: String(c.n0) },
    ];
    return {
      variantKey: `dual_${c.key}`,
      renderedKind: 'multi_blank',
      renderedPrompt: `Examine the Parent and Daughter decay curves above (T½ = ${c.hl} ${c.unit}). At t = ${tQuery} ${c.unit}, enter the number of parent nuclei, daughter nuclei, and total nuclei.`,
      renderedOptions: [],
      stimulus: {
        kind: 'svg_graph',
        graphType: 'decay_curve',
        title: `Parent vs. Daughter Nuclei (Initial N₀ = ${c.n0})`,
        initialValue: c.n0,
        unit: 'nuclei',
        halfLife: c.hl,
        timeUnit: c.unit,
        spanHalfLives: 3,
        dualSeries: true,
        cleanGrid: true,
        caption: 'Solid blue curve: undecayed parent nuclei · Dashed green curve: daughter nuclei.',
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `Parent = ${c.parent}, Daughter = ${c.daughter}, Total = ${c.n0}`,
        misconceptionId: 'linear-half-life-subtraction',
      },
    };
  }

  if (templateKey === 'halflife-from-data') {
    const cases = [
      { key: 'hl6', iso: 'Technetium-99m', n0: '160 g', n: '20 g', t: '18 h', hl: 6, unit: 'hours', shortUnit: 'h' },
      { key: 'hl8', iso: 'Iodine-131', n0: '120 g', n: '30 g', t: '16 days', hl: 8, unit: 'days', shortUnit: 'days' },
      { key: 'hl5', iso: 'Cobalt-60', n0: '200 g', n: '12.5 g', t: '20 years', hl: 5, unit: 'years', shortUnit: 'yr' },
      { key: 'hl15', iso: 'Sodium-24', n0: '80 mg', n: '10 mg', t: '45 h', hl: 15, unit: 'hours', shortUnit: 'h' },
      { key: 'hl14', iso: 'Phosphorus-32', n0: '240 g', n: '30 g', t: '42 days', hl: 14, unit: 'days', shortUnit: 'days' },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `hl_data_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Use the ${c.iso} decay measurements in the table above to calculate the half-life T½ (in ${c.unit}).`,
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: `${c.iso} Decay Data`,
        headers: ['Quantity', 'Value'],
        numericCols: [1],
        rows: [
          ['Initial mass (N₀)', c.n0],
          ['Remaining mass (N)', c.n],
          ['Elapsed time (t)', c.t],
          ['Half-life (T½)', { blank: true, label: `? ${c.unit}` }],
        ],
      },
      inputPlaceholder: `Time in ${c.unit}`,
      inputHint: `Find how many halving steps occurred, then divide total time t by n to find T½ in ${c.unit}.`,
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [...new Set([String(c.hl), `${c.hl} ${c.unit}`, `${c.hl} ${c.shortUnit}`])],
        numericAnswer: c.hl,
        numericTolerance: 0.01,
        caseSensitive: false,
        expectedDisplay: `${c.hl} ${c.unit}`,
        misconceptionId: 'linear-half-life-subtraction',
      },
    };
  }

  if (templateKey === 'halflife-graph-read') {
    const cases = [
      { key: 'g4h', n0: 160, hl: 4, unit: 'h', unitWord: 'hours', qtyUnit: 'nuclei' },
      { key: 'g5d', n0: 200, hl: 5, unit: 'days', unitWord: 'days', qtyUnit: 'g' },
      { key: 'g6h', n0: 120, hl: 6, unit: 'h', unitWord: 'hours', qtyUnit: 'nuclei' },
      { key: 'g10m', n0: 80, hl: 10, unit: 'min', unitWord: 'minutes', qtyUnit: 'mg' },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `hl_read_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Read the radioactive decay curve above. What is the half-life (T½) of this isotope in ${c.unitWord}?`,
      renderedOptions: [],
      stimulus: {
        kind: 'svg_graph',
        graphType: 'decay_curve',
        title: 'Experimental Decay Curve',
        initialValue: c.n0,
        unit: c.qtyUnit,
        halfLife: c.hl,
        timeUnit: c.unit,
        spanHalfLives: 4,
        cleanGrid: true,
        caption: `Undecayed ${c.qtyUnit} vs. time (${c.unitWord})`,
      },
      inputPlaceholder: `Time in ${c.unitWord}`,
      inputHint: `Read the time when the initial ${c.n0} ${c.qtyUnit} drops to ${c.n0 / 2} ${c.qtyUnit}.`,
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [...new Set([String(c.hl), `${c.hl} ${c.unitWord}`, `${c.hl} ${c.unit}`])],
        numericAnswer: c.hl,
        numericTolerance: 0.1,
        caseSensitive: false,
        expectedDisplay: `${c.hl} ${c.unitWord}`,
        misconceptionId: 'linear-half-life-subtraction',
      },
    };
  }

  if (templateKey === 'halflife-cropped-graph') {
    const cases = [
      { key: 'crop_4h', nEdge: 160, offset: 4, hl: 4, unit: 'h', unitWord: 'hours', qtyUnit: 'nuclei' },
      { key: 'crop_6h', nEdge: 200, offset: 6, hl: 6, unit: 'h', unitWord: 'hours', qtyUnit: 'nuclei' },
      { key: 'crop_5d', nEdge: 60, offset: 10, hl: 5, unit: 'days', unitWord: 'days', qtyUnit: 'g' },
      { key: 'crop_8d', nEdge: 80, offset: 8, hl: 8, unit: 'days', unitWord: 'days', qtyUnit: 'mg' },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `hl_crop_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `This monitoring graph begins at t = ${c.offset} ${c.unitWord} rather than t = 0. Use any halving pair on the curve above to find the half-life T½ in ${c.unitWord}.`,
      renderedOptions: [],
      stimulus: {
        kind: 'svg_graph',
        graphType: 'decay_curve',
        title: `Cropped Decay Curve (Recording starts at t = ${c.offset} ${c.unit})`,
        initialValue: c.nEdge,
        startTimeOffset: c.offset,
        unit: c.qtyUnit,
        halfLife: c.hl,
        timeUnit: c.unit,
        spanHalfLives: 3,
        cleanGrid: true,
        caption: `Measure the time interval between a starting point on the curve and half that amount.`,
      },
      inputPlaceholder: `Half-life in ${c.unitWord}`,
      inputHint: `Subtract the earlier clock time from the later clock time where the value halves.`,
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [...new Set([String(c.hl), `${c.hl} ${c.unitWord}`, `${c.hl} ${c.unit}`])],
        numericAnswer: c.hl,
        numericTolerance: 0.1,
        caseSensitive: false,
        expectedDisplay: `${c.hl} ${c.unitWord}`,
        misconceptionId: 'linear-half-life-subtraction',
      },
    };
  }

  if (templateKey === 'halflife-nonexact-power') {
    const cases = [
      { key: 'f15', iso: 'Iodine-131', n0: 100, hl: 8, t: 12, unit: 'days', rem: 35.4 },
      { key: 'f25', iso: 'Technetium-99m', n0: 80, hl: 6, t: 15, unit: 'hours', rem: 14.1 },
      { key: 'f125', iso: 'Potassium-42', n0: 200, hl: 12, t: 15, unit: 'hours', rem: 84.1 },
      { key: 'f05', iso: 'Nitrogen-13', n0: 60, hl: 10, t: 5, unit: 'minutes', rem: 42.4 },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `hl_frac_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Use N = N₀(½)ⁿ and the table above to calculate the remaining mass of ${c.iso} in grams (to 1 decimal place).`,
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: `${c.iso} Non-Exact Half-Life Decay`,
        headers: ['Quantity', 'Value'],
        numericCols: [1],
        rows: [
          ['Initial mass (N₀)', `${c.n0} g`],
          ['Half-life (T½)', `${c.hl} ${c.unit}`],
          ['Elapsed time (t)', `${c.t} ${c.unit}`],
          ['Remaining mass (N)', { blank: true, label: '? g' }],
        ],
      },
      inputPlaceholder: 'Grams to 1 decimal place',
      inputHint: 'Compute n first (elapsed time relative to half-life), then evaluate N₀ × (0.5)ⁿ.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [String(c.rem), `${c.rem} g`, `${c.rem}g`],
        numericAnswer: c.rem,
        numericTolerance: 0.2,
        caseSensitive: false,
        expectedDisplay: `${c.rem} g`,
        misconceptionId: 'linear-half-life-subtraction',
      },
    };
  }

  if (templateKey === 'halflife-nonexact-logs') {
    const cases = [
      { key: 'log_c14', iso: 'Carbon-14', n0: '100%', n: '30%', hl: '5,730 years', t: 9953, tol: 25, unit: 'years', roundCue: 'nearest whole year' },
      { key: 'log_i131', iso: 'Iodine-131', n0: '80 g', n: '25 g', hl: '8.0 days', t: 13.4, tol: 0.2, unit: 'days', roundCue: '1 decimal place' },
      { key: 'log_tc', iso: 'Technetium-99m', n0: '100%', n: '40%', hl: '6.0 hours', t: 7.9, tol: 0.2, unit: 'hours', roundCue: '1 decimal place' },
      { key: 'log_p32', iso: 'Phosphorus-32', n0: '120 g', n: '20 g', hl: '14.0 days', t: 36.2, tol: 0.3, unit: 'days', roundCue: '1 decimal place' },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `hl_log_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Use logarithms with N = N₀(½)ⁿ and the data in the table above to calculate the elapsed time t in ${c.unit} (to ${c.roundCue === 'nearest whole year' ? 'the nearest whole year' : '1 decimal place'}).`,
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: `${c.iso} Non-Exact Age / Time Calculation`,
        headers: ['Quantity', 'Value'],
        numericCols: [1],
        rows: [
          ['Initial value (N₀)', c.n0],
          ['Remaining value (N)', c.n],
          ['Half-life (T½)', c.hl],
          ['Elapsed time (t)', { blank: true, label: `? ${c.unit}` }],
        ],
      },
      inputPlaceholder: `Time in ${c.unit}`,
      inputHint: `Find n using logarithms for N relative to N₀, then multiply n by T½ and round to ${c.roundCue}.`,
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [String(c.t), `${c.t} ${c.unit}`],
        numericAnswer: c.t,
        numericTolerance: c.tol,
        caseSensitive: false,
        expectedDisplay: `${c.t} ${c.unit}`,
        misconceptionId: 'linear-half-life-subtraction',
      },
    };
  }

  if (templateKey === 'halflife-context-written') {
    const scenarios = [
      {
        key: 'waste_storage',
        prompt:
          'Nuclear power stations produce fission waste containing both Caesium-137 (T½ = 30 years) and Plutonium-239 (T½ = 24,100 years). Use the table above to answer each part.',
        stimulus: {
          kind: 'data_table',
          title: 'Reactor Waste Isotope Half-Lives',
          headers: ['Isotope', 'Half-life (T½)'],
          rows: [
            ['Caesium-137', '30 years'],
            ['Plutonium-239', '24,100 years'],
          ],
        },
        maxMarks: 4,
        parts: [
          {
            label: 'a',
            prompt: 'Explain why radioactive waste does NOT drop to zero after two half-lives.',
            maxMarks: 1,
            markingGuide: '1 mark: Halving is exponential (not linear subtraction), so after 2 half-lives 25% of the undecayed nuclei still remain.',
          },
          {
            label: 'b',
            prompt: 'State roughly how long Caesium-137 requires to decay down to ~0.1% (~10 half-lives).',
            maxMarks: 1,
            markingGuide: '1 mark: States ~300 years (requiring multi-century engineered containment).',
          },
          {
            label: 'c',
            prompt: 'Evaluate why Plutonium-239 changes the required storage strategy compared with Caesium-137.',
            maxMarks: 2,
            markingGuide: '1 mark: Notes Pu-239 remains hazardous for ~241,000 years (far outlasting surface tanks). 1 mark: Concludes deep geological storage is needed for Pu-239, and optionally contrasts Cs-137 having higher initial decay activity while Pu-239 persists much longer.',
          },
        ],
      },
      {
        key: 'medical_tracer',
        prompt:
          'A hospital needs an injected tracer for a 2-hour kidney scan. Compare the three candidate isotopes in the table above.',
        stimulus: {
          kind: 'data_table',
          title: 'Candidate Isotopes for Diagnostic Imaging',
          headers: ['Isotope', 'Half-life (T½)', 'Primary emission'],
          rows: [
            ['Technetium-99m', '6 hours', 'Gamma (γ)'],
            ['Sodium-24', '15 hours', 'Beta-minus (β⁻) + γ'],
            ['Cobalt-60', '5.3 years', 'Beta-minus (β⁻) + γ'],
          ],
        },
        maxMarks: 4,
        parts: [
          {
            label: 'a',
            prompt: 'Identify which isotope from the table is most suitable for the 2-hour kidney scan.',
            maxMarks: 1,
            markingGuide: '1 mark: Correctly selects Technetium-99m (T½ = 6 hours).',
          },
          {
            label: 'b',
            prompt: 'Justify why Technetium-99m’s half-life and emission type make it ideal for imaging while minimising patient radiation dose.',
            maxMarks: 2,
            markingGuide: '1 mark: A 6-hour half-life is long enough to prepare and complete the 2-hour scan, then decays away over 1–2 days. 1 mark: Pure gamma (γ) rays pass easily out of the body to the detector without depositing heavy local β⁻ ionisation inside organs.',
          },
          {
            label: 'c',
            prompt: 'Explain why Cobalt-60 is unsuitable as an injected medical tracer.',
            maxMarks: 1,
            markingGuide: '1 mark: Cobalt-60 has a 5.3-year half-life (keeping tissue irradiated for years) and emits ionising β⁻ radiation inside organs.',
          },
        ],
      },
      {
        key: 'dating_choice',
        prompt:
          'A scientist has two samples: (A) a 25,000-year-old wooden spear shaft and (B) a 300-million-year-old basalt rock layer. Use the radiometric dating table above.',
        stimulus: {
          kind: 'data_table',
          title: 'Radiometric Dating Isotopes',
          headers: ['Isotope', 'Half-life (T½)'],
          rows: [
            ['Carbon-14', '5,730 years'],
            ['Uranium-238', '4.5 billion years'],
          ],
        },
        maxMarks: 4,
        parts: [
          {
            label: 'a',
            prompt: 'Explain why Carbon-14 works well for dating Sample A (the 25,000-year-old wooden spear shaft).',
            maxMarks: 1,
            markingGuide: '1 mark: Wood is once-living organic matter that absorbed Carbon-14 while alive, and at ~4.4 half-lives measurable C-14 still remains.',
          },
          {
            label: 'b',
            prompt: 'State one reason why Carbon-14 fails for dating Sample B (the 300-million-year-old basalt rock).',
            maxMarks: 1,
            markingGuide: '1 mark: Basalt rock never absorbed living organic carbon (and after ~52,000 half-lives essentially zero C-14 remains).',
          },
          {
            label: 'c',
            prompt: 'Select the suitable isotope for Sample B and justify why its half-life works across 300 million years.',
            maxMarks: 2,
            markingGuide: '1 mark: Selects Uranium-238. 1 mark: Links U-238’s 4.5-billion-year half-life to retaining measurable parent and daughter atom ratios across hundreds of millions of years in rock minerals.',
          },
        ],
      },
    ];
    const c = scenarios[Math.floor(rng() * scenarios.length)];
    return {
      variantKey: `hl_ctx_${c.key}`,
      renderedKind: 'written',
      renderedPrompt: c.prompt,
      renderedOptions: [],
      stimulus: c.stimulus,
      maxMarks: c.maxMarks,
      parts: c.parts,
      markingGuide: c.parts.map((p) => `(${p.label}) [${p.maxMarks}m] ${p.markingGuide}`).join(' '),
      evalMeta: { mode: 'written' },
    };
  }

  return null;
}
