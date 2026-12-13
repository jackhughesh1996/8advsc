import { seededShuffle } from './utils.js';
import { PARTICLE_COMPOUND_SCENARIOS } from './templates-foundations.js';

export function pickBondingVariant(templateKey, rng) {
  if (templateKey === 'periodic-shells-valence') {
    const pool = [
      { sym: 'Li', name: 'lithium', period: 2, valence: 1 },
      { sym: 'C', name: 'carbon', period: 2, valence: 4 },
      { sym: 'O', name: 'oxygen', period: 2, valence: 6 },
      { sym: 'F', name: 'fluorine', period: 2, valence: 7 },
      { sym: 'Na', name: 'sodium', period: 3, valence: 1 },
      { sym: 'Mg', name: 'magnesium', period: 3, valence: 2 },
      { sym: 'P', name: 'phosphorus', period: 3, valence: 5 },
      { sym: 'Cl', name: 'chlorine', period: 3, valence: 7 },
    ];
    const el = pool[Math.floor(rng() * pool.length)];
    const fields = [
      { key: 'shells', label: 'Occupied shells (Period)', placeholder: 'Whole number', numericAnswer: el.period, numericTolerance: 0, acceptedAnswers: [String(el.period)], expectedDisplay: String(el.period) },
      { key: 'valence', label: 'Valence electrons (outer shell)', placeholder: 'Whole number', numericAnswer: el.valence, numericTolerance: 0, acceptedAnswers: [String(el.valence)], expectedDisplay: String(el.valence) },
    ];
    return {
      variantKey: `pt_sv_${el.sym}`,
      renderedKind: 'multi_blank',
      renderedPrompt: `Locate highlighted ${el.name} (${el.sym}) on the Periodic Table excerpt above. State how many occupied electron shells and how many valence electrons a neutral ${el.sym} atom has.`,
      renderedOptions: [],
      stimulus: {
        kind: 'periodic_snippet',
        title: `Periodic Position of ${el.sym}`,
        highlightSymbols: [el.sym],
        caption: `Periods (rows P1–P4) give occupied shells; Groups (columns G1–G18) give valence electrons.`,
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `${el.period} shells, ${el.valence} valence e⁻`,
        misconceptionId: 'group-vs-period-swapped',
      },
    };
  }

  if (templateKey === 'periodic-reverse-position') {
    const pool = [
      { sym: 'B', name: 'Boron', shells: 2, valence: 3, group: 13 },
      { sym: 'O', name: 'Oxygen', shells: 2, valence: 6, group: 16 },
      { sym: 'Ne', name: 'Neon', shells: 2, valence: 8, group: 18 },
      { sym: 'Al', name: 'Aluminium', shells: 3, valence: 3, group: 13 },
      { sym: 'S', name: 'Sulfur', shells: 3, valence: 6, group: 16 },
      { sym: 'Ca', name: 'Calcium', shells: 4, valence: 2, group: 2 },
    ];
    const el = pool[Math.floor(rng() * pool.length)];
    const fields = [
      { key: 'period', label: 'Period (row)', placeholder: 'Whole number', numericAnswer: el.shells, numericTolerance: 0, acceptedAnswers: [String(el.shells)], expectedDisplay: String(el.shells) },
      { key: 'group', label: 'Group (column)', placeholder: 'Whole number', numericAnswer: el.group, numericTolerance: 0, acceptedAnswers: [String(el.group)], expectedDisplay: String(el.group) },
      { key: 'symbol', label: 'Element symbol', placeholder: 'Exact chemical symbol', caseSensitive: true, acceptedAnswers: [el.sym], expectedDisplay: el.sym },
    ];
    return {
      variantKey: `pt_rev_${el.sym}`,
      renderedKind: 'multi_blank',
      renderedPrompt: 'Use the electron structure in the table above to determine this element’s Period, Group number (1–18), and exact chemical symbol.',
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: 'Find Periodic Table Position from Shells',
        headers: ['Property', 'Value'],
        numericCols: [1],
        rows: [
          ['Occupied electron shells', String(el.shells)],
          ['Valence electrons', String(el.valence)],
          ['Period (row number)', { blank: true, key: 'period', label: '?' }],
          ['Group (column number)', { blank: true, key: 'group', label: '?' }],
          ['Element symbol', { blank: true, key: 'symbol', label: '?' }],
        ],
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `Period ${el.shells}, Group ${el.group}, ${el.sym}`,
        misconceptionId: 'group-vs-period-swapped',
      },
    };
  }

  if (
    templateKey === 'periodic-unknown-x' ||
    templateKey === 'periodic-unknown-x-metal' ||
    templateKey === 'periodic-unknown-x-nonmetal'
  ) {
    const metalPool = [
      {
        sym: 'K',
        period: 4,
        group: 1,
        metalClass: 'metal',
        classAns: ['metal', 'alkali metal'],
        action: 'lose electrons',
        actionAns: ['lose', 'lose electrons', 'lose 1 electron', 'loses', 'loses electrons'],
        charge: '+1',
        chargeAns: ['+1', '1+'],
      },
      {
        sym: 'Mg',
        period: 3,
        group: 2,
        metalClass: 'metal',
        classAns: ['metal', 'alkaline earth metal'],
        action: 'lose electrons',
        actionAns: ['lose', 'lose electrons', 'lose 2 electrons', 'loses', 'loses electrons'],
        charge: '+2',
        chargeAns: ['+2', '2+'],
      },
      {
        sym: 'Al',
        period: 3,
        group: 13,
        metalClass: 'metal',
        classAns: ['metal', 'post-transition metal', 'poor metal'],
        action: 'lose electrons',
        actionAns: ['lose', 'lose electrons', 'lose 3 electrons', 'loses', 'loses electrons'],
        charge: '+3',
        chargeAns: ['+3', '3+'],
      },
      {
        sym: 'Ca',
        period: 4,
        group: 2,
        metalClass: 'metal',
        classAns: ['metal', 'alkaline earth metal'],
        action: 'lose electrons',
        actionAns: ['lose', 'lose electrons', 'lose 2 electrons', 'loses', 'loses electrons'],
        charge: '+2',
        chargeAns: ['+2', '2+'],
      },
    ];
    const nonmetalPool = [
      {
        sym: 'F',
        period: 2,
        group: 17,
        metalClass: 'non-metal',
        classAns: ['non-metal', 'nonmetal', 'non metal', 'halogen'],
        action: 'gain or share electrons',
        actionAns: ['gain', 'gain electrons', 'gain 1 electron', 'gains', 'share', 'gain or share', 'gain or share electrons'],
        charge: '−1',
        chargeAns: ['-1', '−1', '1-'],
      },
      {
        sym: 'Cl',
        period: 3,
        group: 17,
        metalClass: 'non-metal',
        classAns: ['non-metal', 'nonmetal', 'non metal', 'halogen'],
        action: 'gain or share electrons',
        actionAns: ['gain', 'gain electrons', 'gain 1 electron', 'gains', 'share', 'gain or share', 'gain or share electrons'],
        charge: '−1',
        chargeAns: ['-1', '−1', '1-'],
      },
      {
        sym: 'O',
        period: 2,
        group: 16,
        metalClass: 'non-metal',
        classAns: ['non-metal', 'nonmetal', 'non metal'],
        action: 'gain or share electrons',
        actionAns: ['gain', 'gain electrons', 'gain 2 electrons', 'gains', 'share', 'gain or share', 'gain or share electrons'],
        charge: '−2',
        chargeAns: ['-2', '−2', '2-'],
      },
      {
        sym: 'S',
        period: 3,
        group: 16,
        metalClass: 'non-metal',
        classAns: ['non-metal', 'nonmetal', 'non metal'],
        action: 'gain or share electrons',
        actionAns: ['gain', 'gain electrons', 'gain 2 electrons', 'gains', 'share', 'gain or share', 'gain or share electrons'],
        charge: '−2',
        chargeAns: ['-2', '−2', '2-'],
      },
    ];
    const extraNoble = {
      sym: 'Ar',
      period: 3,
      group: 18,
      metalClass: 'non-metal',
      classAns: ['non-metal', 'nonmetal', 'non metal', 'noble gas'],
      action: 'neither (unreactive)',
      actionAns: ['none', 'neither', 'unreactive', '0', 'neither gain nor lose', 'stays full'],
      charge: '0',
      chargeAns: ['0', 'none', 'neutral', 'no ion'],
    };
    const pool =
      templateKey === 'periodic-unknown-x-metal'
        ? metalPool
        : templateKey === 'periodic-unknown-x-nonmetal'
          ? nonmetalPool
          : [metalPool[0], metalPool[1], nonmetalPool[0], extraNoble];
    const el = pool[Math.floor(rng() * pool.length)];
    const fields = [
      { key: 'metalClass', label: 'Metal or non-metal', placeholder: 'metal or non-metal', acceptedAnswers: el.classAns, caseSensitive: false, expectedDisplay: el.metalClass },
      { key: 'electronAction', label: 'Electron tendency', placeholder: 'lose, gain, or none', acceptedAnswers: el.actionAns, caseSensitive: false, expectedDisplay: el.action },
      { key: 'ionCharge', label: 'Typical ion charge', placeholder: 'Signed charge or zero', acceptedAnswers: el.chargeAns, caseSensitive: false, expectedDisplay: el.charge },
    ];
    return {
      variantKey: `pt_x_${el.sym}`,
      renderedKind: 'multi_blank',
      renderedPrompt: `Element X is highlighted (with its symbol and atomic number hidden) in Period ${el.period}, Group ${el.group} on the Periodic Table excerpt above. Predict whether X is a metal or non-metal, its electron tendency, and its typical ion charge.`,
      renderedOptions: [],
      stimulus: {
        kind: 'periodic_snippet',
        title: 'Unknown Element X Position',
        highlightSymbols: [el.sym],
        maskLabels: { [el.sym]: 'X' },
        caption: `Element X sits in Period ${el.period}, Group ${el.group}.`,
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `${el.metalClass} · ${el.action} · ${el.charge}`,
        misconceptionId: 'group-vs-period-swapped',
      },
    };
  }

  if (templateKey === 'bond-predict-pair') {
    const pairs = [
      { key: 'na_cl', label: 'Sodium (Na) and Chlorine (Cl)', syms: ['Na', 'Cl'], bond: 'ionic', ans: ['ionic', 'ionic bonding', 'ionic bond'] },
      { key: 'mg_o', label: 'Magnesium (Mg) and Oxygen (O)', syms: ['Mg', 'O'], bond: 'ionic', ans: ['ionic', 'ionic bonding', 'ionic bond'] },
      { key: 'k_f', label: 'Potassium (K) and Fluorine (F)', syms: ['K', 'F'], bond: 'ionic', ans: ['ionic', 'ionic bonding', 'ionic bond'] },
      { key: 'h_cl', label: 'Hydrogen (H) and Chlorine (Cl)', syms: ['H', 'Cl'], bond: 'covalent', ans: ['covalent', 'covalent bonding', 'covalent bond'] },
      { key: 'h_o', label: 'Hydrogen (H) and Oxygen (O)', syms: ['H', 'O'], bond: 'covalent', ans: ['covalent', 'covalent bonding', 'covalent bond'] },
      { key: 'c_o', label: 'Carbon (C) and Oxygen (O)', syms: ['C', 'O'], bond: 'covalent', ans: ['covalent', 'covalent bonding', 'covalent bond'] },
      { key: 'n_h', label: 'Nitrogen (N) and Hydrogen (H)', syms: ['N', 'H'], bond: 'covalent', ans: ['covalent', 'covalent bonding', 'covalent bond'] },
      { key: 'mg_mg', label: 'Magnesium (Mg) atoms bonded in pure solid magnesium', syms: ['Mg'], bond: 'metallic', ans: ['metallic', 'metallic bonding', 'metallic bond'] },
      { key: 'al_al', label: 'Aluminium (Al) atoms bonded in pure solid aluminium foil', syms: ['Al'], bond: 'metallic', ans: ['metallic', 'metallic bonding', 'metallic bond'] },
    ];
    const p = pairs[Math.floor(rng() * pairs.length)];
    return {
      variantKey: `bond_pair_${p.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Use Periodic Table position in the excerpt above to predict the chemical bond formed between ${p.label}.`,
      renderedOptions: [],
      stimulus: {
        kind: 'periodic_snippet',
        title: `Bond Prediction: ${p.syms.join(' + ')}`,
        highlightSymbols: p.syms,
        caption: `Highlighted: ${p.label}.`,
      },
      inputPlaceholder: 'ionic, covalent, or metallic',
      inputHint: 'Classify the bonding based on metal vs. non-metal positions.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: p.ans,
        caseSensitive: false,
        expectedDisplay: p.bond,
        misconceptionId: 'ionic-vs-covalent-swap',
      },
    };
  }

  if (templateKey === 'bond-tug-of-war-mcq') {
    const scenarios = [
      {
        key: 'k_f_ionic',
        syms: ['K', 'F'],
        pair: 'potassium (K) and fluorine (F)',
        correct: 'Fluorine has a much higher electronegativity than potassium, so F pulls an electron completely from K',
        distractors: [
          { text: 'Potassium and fluorine have nearly equal electronegativities, so both atoms share electrons equally', misconceptionId: 'ionic-vs-covalent-swap' },
          { text: 'Potassium has a much higher electronegativity than fluorine, so K pulls valence electrons away from F', misconceptionId: 'ionic-vs-covalent-swap' },
          { text: 'Neither potassium nor fluorine attracts valence electrons, leaving both metals floating in a neutral sea', misconceptionId: 'group-vs-period-swapped' },
        ],
      },
      {
        key: 'h_cl_covalent',
        syms: ['H', 'Cl'],
        pair: 'hydrogen (H) and chlorine (Cl)',
        correct: 'Both H and Cl are non-metals with high electronegativity, so they share a valence electron pair',
        distractors: [
          { text: 'Hydrogen sits in Group 1 so it transfers an electron completely to chlorine like an alkali metal', misconceptionId: 'ionic-vs-covalent-swap' },
          { text: 'Both H and Cl hold valence electrons weakly, releasing them into a delocalised metallic electron sea', misconceptionId: 'ionic-vs-covalent-swap' },
          { text: 'Chlorine donates seven outer electrons completely to hydrogen so hydrogen drops down into Period 2', misconceptionId: 'wrong-group-valence-count' },
        ],
      },
      {
        key: 'mg_metallic',
        syms: ['Mg'],
        pair: 'magnesium (Mg) atoms inside pure magnesium metal',
        correct: 'Every Mg atom pulls weakly on valence electrons, releasing them into a shared delocalised electron sea',
        distractors: [
          { text: 'Half the magnesium atoms become strongly electronegative non-metals and strip electrons from the other half', misconceptionId: 'ionic-vs-covalent-swap' },
          { text: 'Pairs of magnesium atoms form isolated gas-phase molecules that barely attract neighbouring atoms at all', misconceptionId: 'lattice-vs-molecule-confusion' },
          { text: 'Magnesium atoms lock valence electrons permanently between just two adjacent atoms in neutral molecular clusters', misconceptionId: 'ionic-vs-covalent-swap' },
        ],
      },
    ];
    const s = scenarios[Math.floor(rng() * scenarios.length)];
    const choices = seededShuffle(
      [{ text: s.correct, isCorrect: true, misconceptionId: null }, ...s.distractors],
      rng
    );
    return {
      variantKey: `tug_${s.key}`,
      renderedKind: 'mcq',
      renderedPrompt: `Use electronegativity and the Periodic Table excerpt above to explain what happens to valence electrons when ${s.pair} bond.`,
      renderedOptions: choices.map((c) => c.text),
      stimulus: {
        kind: 'periodic_snippet',
        title: 'Electronegativity Tug-of-War',
        highlightSymbols: s.syms,
        caption: `Highlighted: ${s.pair}.`,
      },
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'bond-structure-diagram') {
    const scenarios = [
      {
        key: 'ionic_ab',
        bondType: 'ionic',
        bondAns: ['ionic', 'ionic bonding', 'ionic bond'],
        structure: 'ionic lattice',
        structAns: ['lattice', 'ionic lattice', '3d lattice', 'crystal lattice', 'continuous lattice'],
        stimulus: {
          kind: 'particle_box',
          title: 'Unknown Bonding Structure A',
          ariaLabel: 'Alternating 4 by 3 continuous grid of positive blue spheres labelled plus and negative amber spheres labelled minus',
          species: [
            { id: 'cat', label: 'Positive particle (+)', symbol: '+', color: 'blue', radius: 10 },
            { id: 'an', label: 'Negative particle (−)', symbol: '−', color: 'amber', radius: 11 },
          ],
          particles: [
            {
              x: 180,
              y: 88,
              atoms: [
                { species: 'cat', dx: -45, dy: -30 }, { species: 'an', dx: -15, dy: -30 }, { species: 'cat', dx: 15, dy: -30 }, { species: 'an', dx: 45, dy: -30 },
                { species: 'an', dx: -45, dy: 0 }, { species: 'cat', dx: -15, dy: 0 }, { species: 'an', dx: 15, dy: 0 }, { species: 'cat', dx: 45, dy: 0 },
                { species: 'cat', dx: -45, dy: 30 }, { species: 'an', dx: -15, dy: 30 }, { species: 'cat', dx: 15, dy: 30 }, { species: 'an', dx: 45, dy: 30 },
              ],
              bonds: [
                [0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7], [8, 9], [9, 10], [10, 11],
                [0, 4], [4, 8], [1, 5], [5, 9], [2, 6], [6, 10], [3, 7], [7, 11],
              ],
            },
          ],
        },
      },
      {
        key: 'ionic_tr',
        bondType: 'ionic',
        bondAns: ['ionic', 'ionic bonding', 'ionic bond'],
        structure: 'ionic lattice',
        structAns: ['lattice', 'ionic lattice', '3d lattice', 'crystal lattice', 'continuous lattice'],
        stimulus: {
          kind: 'particle_box',
          title: 'Unknown Bonding Structure B',
          ariaLabel: 'Alternating 4 by 3 continuous grid of positive teal spheres labelled plus and negative red spheres labelled minus',
          species: [
            { id: 'cat', label: 'Positive particle (+)', symbol: '+', color: 'teal', radius: 10 },
            { id: 'an', label: 'Negative particle (−)', symbol: '−', color: 'red', radius: 11 },
          ],
          particles: [
            {
              x: 180,
              y: 88,
              atoms: [
                { species: 'cat', dx: -45, dy: -30 }, { species: 'an', dx: -15, dy: -30 }, { species: 'cat', dx: 15, dy: -30 }, { species: 'an', dx: 45, dy: -30 },
                { species: 'an', dx: -45, dy: 0 }, { species: 'cat', dx: -15, dy: 0 }, { species: 'an', dx: 15, dy: 0 }, { species: 'cat', dx: 45, dy: 0 },
                { species: 'cat', dx: -45, dy: 30 }, { species: 'an', dx: -15, dy: 30 }, { species: 'cat', dx: 15, dy: 30 }, { species: 'an', dx: 45, dy: 30 },
              ],
              bonds: [
                [0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7], [8, 9], [9, 10], [10, 11],
                [0, 4], [4, 8], [1, 5], [5, 9], [2, 6], [6, 10], [3, 7], [7, 11],
              ],
            },
          ],
        },
      },
      {
        key: 'cov_co2',
        bondType: 'covalent',
        bondAns: ['covalent', 'covalent bonding', 'covalent bond'],
        structure: 'molecules',
        structAns: ['molecules', 'molecule', 'discrete molecules', 'molecular'],
        stimulus: {
          ...PARTICLE_COMPOUND_SCENARIOS[1].stimulus,
          title: 'Unknown Bonding Structure C',
        },
      },
      {
        key: 'cov_h2o',
        bondType: 'covalent',
        bondAns: ['covalent', 'covalent bonding', 'covalent bond'],
        structure: 'molecules',
        structAns: ['molecules', 'molecule', 'discrete molecules', 'molecular'],
        stimulus: {
          ...PARTICLE_COMPOUND_SCENARIOS[0].stimulus,
          title: 'Unknown Bonding Structure D',
        },
      },
      {
        key: 'met_grid_1',
        bondType: 'metallic',
        bondAns: ['metallic', 'metallic bonding', 'metallic bond'],
        structure: 'metallic lattice',
        structAns: ['lattice', 'metallic lattice', 'electron sea', 'sea of electrons', 'cations in electron sea'],
        stimulus: {
          kind: 'particle_box',
          title: 'Unknown Bonding Structure E',
          ariaLabel: 'Regular array of positive amber spheres surrounded by small blue delocalised electron dots',
          species: [
            { id: 'ion', label: 'Positive core (+)', symbol: '+', color: 'amber', radius: 12 },
            { id: 'e', label: 'Mobile negative particle (−)', symbol: '−', color: 'blue', radius: 4.5 },
          ],
          particles: [
            {
              x: 180,
              y: 88,
              atoms: [
                { species: 'ion', dx: -60, dy: -32 }, { species: 'ion', dx: -20, dy: -32 }, { species: 'ion', dx: 20, dy: -32 }, { species: 'ion', dx: 60, dy: -32 },
                { species: 'ion', dx: -60, dy: 4 }, { species: 'ion', dx: -20, dy: 4 }, { species: 'ion', dx: 20, dy: 4 }, { species: 'ion', dx: 60, dy: 4 },
                { species: 'ion', dx: -60, dy: 40 }, { species: 'ion', dx: -20, dy: 40 }, { species: 'ion', dx: 20, dy: 40 }, { species: 'ion', dx: 60, dy: 40 },
                { species: 'e', dx: -40, dy: -16 }, { species: 'e', dx: 0, dy: -14 }, { species: 'e', dx: 42, dy: -18 },
                { species: 'e', dx: -40, dy: 22 }, { species: 'e', dx: 2, dy: 20 }, { species: 'e', dx: 40, dy: 24 },
                { species: 'e', dx: -80, dy: -12 }, { species: 'e', dx: 80, dy: 12 },
              ],
            },
          ],
        },
      },
      {
        key: 'met_grid_2',
        bondType: 'metallic',
        bondAns: ['metallic', 'metallic bonding', 'metallic bond'],
        structure: 'metallic lattice',
        structAns: ['lattice', 'metallic lattice', 'electron sea', 'sea of electrons', 'cations in electron sea'],
        stimulus: {
          kind: 'particle_box',
          title: 'Unknown Bonding Structure F',
          ariaLabel: 'Regular array of positive slate spheres surrounded by small teal delocalised electron dots',
          species: [
            { id: 'ion', label: 'Positive core (+)', symbol: '+', color: 'slate', radius: 12 },
            { id: 'e', label: 'Mobile negative particle (−)', symbol: '−', color: 'teal', radius: 4.5 },
          ],
          particles: [
            {
              x: 180,
              y: 88,
              atoms: [
                { species: 'ion', dx: -60, dy: -32 }, { species: 'ion', dx: -20, dy: -32 }, { species: 'ion', dx: 20, dy: -32 }, { species: 'ion', dx: 60, dy: -32 },
                { species: 'ion', dx: -60, dy: 4 }, { species: 'ion', dx: -20, dy: 4 }, { species: 'ion', dx: 20, dy: 4 }, { species: 'ion', dx: 60, dy: 4 },
                { species: 'ion', dx: -60, dy: 40 }, { species: 'ion', dx: -20, dy: 40 }, { species: 'ion', dx: 20, dy: 40 }, { species: 'ion', dx: 60, dy: 40 },
                { species: 'e', dx: -38, dy: -14 }, { species: 'e', dx: 4, dy: -18 }, { species: 'e', dx: 38, dy: -14 },
                { species: 'e', dx: -42, dy: 24 }, { species: 'e', dx: 0, dy: 22 }, { species: 'e', dx: 44, dy: 20 },
                { species: 'e', dx: -82, dy: 14 }, { species: 'e', dx: 82, dy: -14 },
              ],
            },
          ],
        },
      },
    ];
    const s = scenarios[Math.floor(rng() * scenarios.length)];
    const fields = [
      { key: 'bondType', label: 'Bonding type', placeholder: 'ionic, covalent, or metallic', acceptedAnswers: s.bondAns, caseSensitive: false, expectedDisplay: s.bondType },
      { key: 'structure', label: 'Structure formed', placeholder: 'molecules or lattice', acceptedAnswers: s.structAns, caseSensitive: false, expectedDisplay: s.structure },
    ];
    return {
      variantKey: `bond_struct_${s.key}`,
      renderedKind: 'multi_blank',
      renderedPrompt: 'Inspect the particle diagram above. Identify the chemical bonding type (ionic, covalent, or metallic) and the resulting structure (molecules or lattice).',
      renderedOptions: [],
      stimulus: s.stimulus,
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `${s.bondType} · ${s.structure}`,
        misconceptionId: 'lattice-vs-molecule-confusion',
      },
    };
  }

  if (templateKey === 'covalent-formula-atom-count') {
    const cases = [
      { key: 'co2', desc: '1 carbon atom and 2 oxygen atoms', rows: [['Carbon (C)', '1'], ['Oxygen (O)', '2']], accepted: ['CO2', 'CO₂'], disp: 'CO₂' },
      { key: 'nh3', desc: '1 nitrogen atom and 3 hydrogen atoms', rows: [['Nitrogen (N)', '1'], ['Hydrogen (H)', '3']], accepted: ['NH3', 'NH₃'], disp: 'NH₃' },
      { key: 'cf4', desc: '1 carbon atom and 4 fluorine atoms', rows: [['Carbon (C)', '1'], ['Fluorine (F)', '4']], accepted: ['CF4', 'CF₄'], disp: 'CF₄' },
      { key: 'so2', desc: '1 sulfur atom and 2 oxygen atoms', rows: [['Sulfur (S)', '1'], ['Oxygen (O)', '2']], accepted: ['SO2', 'SO₂'], disp: 'SO₂' },
      { key: 'pcl3', desc: '1 phosphorus atom and 3 chlorine atoms', rows: [['Phosphorus (P)', '1'], ['Chlorine (Cl)', '3']], accepted: ['PCl3', 'PCl₃'], disp: 'PCl₃' },
      { key: 'sio2', desc: '1 silicon atom and 2 oxygen atoms', rows: [['Silicon (Si)', '1'], ['Oxygen (O)', '2']], accepted: ['SiO2', 'SiO₂'], disp: 'SiO₂' },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `cov_f_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `A covalent molecule or network unit contains ${c.desc} as listed in the table above. Write its chemical formula using exact capitalisation and plain keyboard numbers (subscript buttons are not needed).`,
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: 'Covalent Atom Counts per Unit',
        headers: ['Element', 'Atoms per unit'],
        numericCols: [1],
        rows: [...c.rows, ['Chemical formula', { blank: true, label: '?' }]],
      },
      inputPlaceholder: 'Type formula with plain digits (no subscripts needed)',
      inputHint: 'Plain numbers like BF3 are accepted as subscripts; match element symbol capitalisation exactly and omit the digit 1.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: c.accepted,
        caseSensitive: true,
        expectedDisplay: c.disp,
        misconceptionId: 'formula-subscript-misread',
      },
    };
  }

  if (templateKey === 'formula-spot-mistake-mcq') {
    const cases = [
      {
        key: 'co_vs_Co',
        prompt: 'A student writes "Co" as the formula for carbon monoxide (1 carbon atom + 1 oxygen atom). What mistake did the student make in the table below?',
        rows: [['Carbon monoxide', 'Co', '1 C + 1 O']],
        correct: 'Writing lowercase "o" turned two bonded elements (CO) into the single element cobalt',
        distractors: [
          { text: 'Omitting the subscript 1 after both symbols made the formula mathematically invalid', misconceptionId: 'formula-subscript-misread' },
          { text: 'Carbon monoxide should always place oxygen first before carbon as "OC" in formulas', misconceptionId: 'symbol-near-match' },
          { text: 'Carbon and oxygen atoms form an ionic compound requiring superscript charges instead', misconceptionId: 'ionic-vs-covalent-swap' },
        ],
      },
      {
        key: 'ca2o2_simplify',
        prompt: 'A student writes "Ca₂O₂" for the ionic compound formed by calcium ions (Ca²⁺) and oxide ions (O²⁻). What error must be fixed?',
        rows: [['Calcium oxide', 'Ca₂O₂', 'Ca²⁺ (+2) + O²⁻ (−2)']],
        correct: 'The 2:2 ion ratio was not simplified to the simplest whole-number lattice formula CaO',
        distractors: [
          { text: 'Calcium ions always need a subscript 2 regardless of which negative ion pairs with them', misconceptionId: 'wrong-group-valence-count' },
          { text: 'Ionic formulas must write the negative oxide ion before the positive calcium metal ion', misconceptionId: 'formula-subscript-misread' },
          { text: 'Retaining charge signs inside the brackets like Ca²⁺O²⁻ is required for lattice stability', misconceptionId: 'ion-zero-charge-confusion' },
        ],
      },
      {
        key: 'mg2cl_swapped',
        prompt: 'A student writes "Mg₂Cl" for magnesium chloride formed from Mg²⁺ and Cl⁻ ions. What error appears in the formula?',
        rows: [['Magnesium chloride', 'Mg₂Cl', 'Mg²⁺ (+2) + Cl⁻ (−1)']],
        correct: 'The ion ratio is reversed: one Mg²⁺ balances two Cl⁻ ions to give MgCl₂',
        distractors: [
          { text: 'Chlorine atoms carry a +1 charge so two magnesium ions are required to cancel it', misconceptionId: 'electron-gain-positive-sign' },
          { text: 'Magnesium and chlorine share one covalent electron pair rather than balancing ion charges', misconceptionId: 'ionic-vs-covalent-swap' },
          { text: 'Both symbols should have equal subscripts so the correct formula simplifies to MgCl', misconceptionId: 'wrong-group-valence-count' },
        ],
      },
      {
        key: 'charges_kept',
        prompt: 'A student writes "Mg²⁺Cl⁻₂" as the finished neutral formula for magnesium chloride. Why must this formula be corrected?',
        rows: [['Magnesium chloride', 'Mg²⁺Cl⁻₂', 'Neutral ionic compound']],
        correct: 'A completed neutral ionic formula omits net ion charges and writes simply MgCl₂',
        distractors: [
          { text: 'Only the metal cation keeps its charge superscript inside the finished solid formula', misconceptionId: 'ion-zero-charge-confusion' },
          { text: 'Superscript charges must move in front of the whole formula to show lattice electrons', misconceptionId: 'formula-subscript-misread' },
          { text: 'Two chloride ions cancel only half of a magnesium ion, leaving an overall +1 formula', misconceptionId: 'wrong-group-valence-count' },
        ],
      },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    const choices = seededShuffle(
      [{ text: c.correct, isCorrect: true, misconceptionId: null }, ...c.distractors],
      rng
    );
    return {
      variantKey: `mistake_${c.key}`,
      renderedKind: 'mcq',
      renderedPrompt: c.prompt,
      renderedOptions: choices.map((ch) => ch.text),
      stimulus: {
        kind: 'data_table',
        title: 'Spot the Chemical Formula Mistake',
        headers: ['Target substance', 'Student draft', 'Target composition / ions'],
        rows: c.rows,
      },
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((ch) => ch.isCorrect),
        optionMisconceptions: choices.map((ch) => ch.misconceptionId),
      },
    };
  }

  return null;
}
