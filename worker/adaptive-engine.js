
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
  { name: 'bromine', symbol: 'Br', ionName: 'bromide', z: 35, gained: 1 },
  { name: 'iodine', symbol: 'I', ionName: 'iodide', z: 53, gained: 1 },
];

const SHELL_ATOMS_BASIC = [
  { name: 'boron', symbol: 'B', z: 5, shells: '2, 3', wrongOverflow: '5', wrongReversed: '3, 2', wrongExtra: '2, 8, 5' },
  { name: 'nitrogen', symbol: 'N', z: 7, shells: '2, 5', wrongOverflow: '7', wrongReversed: '5, 2', wrongExtra: '2, 8, 7' },
  { name: 'sodium', symbol: 'Na', z: 11, shells: '2, 8, 1', wrongOverflow: '2, 9', wrongReversed: '1, 8, 2', wrongExtra: '2, 7, 2' },
  { name: 'magnesium', symbol: 'Mg', z: 12, shells: '2, 8, 2', wrongOverflow: '2, 10', wrongReversed: '2, 2, 8', wrongExtra: '2, 8, 1' },
  { name: 'phosphorus', symbol: 'P', z: 15, shells: '2, 8, 5', wrongOverflow: '2, 13', wrongReversed: '5, 8, 2', wrongExtra: '2, 8, 8, 5' },
  { name: 'chlorine', symbol: 'Cl', z: 17, shells: '2, 8, 7', wrongOverflow: '2, 15', wrongReversed: '7, 8, 2', wrongExtra: '2, 7, 8' },
  { name: 'argon', symbol: 'Ar', z: 18, shells: '2, 8, 8', wrongOverflow: '2, 8, 9', wrongReversed: '8, 8, 2', wrongExtra: '2, 8, 7' },
];

const SHELL_ATOMS_FOURTH = [
  { name: 'potassium', symbol: 'K', z: 19, shells: '2, 8, 8, 1', wrongOverflow: '2, 8, 9', wrongReversed: '2, 9, 8', wrongExtra: '2, 8, 1' },
  { name: 'calcium', symbol: 'Ca', z: 20, shells: '2, 8, 8, 2', wrongOverflow: '2, 8, 10', wrongReversed: '2, 10, 8', wrongExtra: '2, 8, 8, 1' },
];

const SHELL_ATOMS = [...SHELL_ATOMS_BASIC, ...SHELL_ATOMS_FOURTH];

const STANDARD_SYMBOLS = [
  { name: 'magnesium', symbol: 'Mg', wrong: ['Ma', 'Mn', 'M'], hintMisconception: 'symbol-near-match' },
  { name: 'phosphorus', symbol: 'P', wrong: ['Ph', 'Po', 'Ps'], hintMisconception: 'symbol-near-match' },
  { name: 'silicon', symbol: 'Si', wrong: ['S', 'Sc', 'Sn'], hintMisconception: 'symbol-near-match' },
  { name: 'sulfur', symbol: 'S', wrong: ['Su', 'Sf', 'Si'], hintMisconception: 'symbol-near-match' },
  { name: 'chlorine', symbol: 'Cl', wrong: ['Ch', 'C', 'Cr'], hintMisconception: 'symbol-near-match' },
  { name: 'calcium', symbol: 'Ca', wrong: ['C', 'Cl', 'Cm'], hintMisconception: 'symbol-near-match' },
];

const LATIN_SYMBOLS = [
  { name: 'potassium', symbol: 'K', wrong: ['P', 'Po', 'Pt'], hintMisconception: 'symbol-latin-confusion' },
  { name: 'sodium', symbol: 'Na', wrong: ['S', 'So', 'Sd'], hintMisconception: 'symbol-latin-confusion' },
  { name: 'iron', symbol: 'Fe', wrong: ['Ir', 'I', 'In'], hintMisconception: 'symbol-latin-confusion' },
  { name: 'copper', symbol: 'Cu', wrong: ['Co', 'Cp', 'Cr'], hintMisconception: 'symbol-latin-confusion' },
  { name: 'gold', symbol: 'Au', wrong: ['Go', 'Gd', 'Gl'], hintMisconception: 'symbol-latin-confusion' },
  { name: 'silver', symbol: 'Ag', wrong: ['Si', 'Sv', 'Sr'], hintMisconception: 'symbol-latin-confusion' },
];

const FIRST_20_SYMBOLS = [...LATIN_SYMBOLS.slice(0, 2), ...STANDARD_SYMBOLS.slice(0, 4)];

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

const PARTICLE_ELEMENT_SCENARIOS = [
  {
    id: 'he_monatomic',
    title: 'Sample A — Sealed Gas Container',
    classification: 'element',
    accepted: ['element', 'pure element', 'monatomic element'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A pure monatomic element made of unbonded identical atoms',
    distractors: [
      { text: 'A mixture of gases because several separate atoms fill the box', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A pure molecular compound made of single-atom particles', misconceptionId: 'compound-confused-with-element' },
      { text: 'A repeating ionic lattice held together by electrostatic forces', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample A — Particle Diagram',
      ariaLabel: 'Particle box showing six identical single unbonded blue spheres labelled He',
      species: [{ id: 'he', label: 'Helium atom', symbol: 'He', color: 'blue', radius: 12 }],
      particles: [
        { x: 65, y: 52, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
        { x: 155, y: 46, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
        { x: 268, y: 58, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
        { x: 102, y: 124, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
        { x: 212, y: 118, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
        { x: 306, y: 128, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
      ],
    },
  },
  {
    id: 'o2_diatomic',
    title: 'Sample B — Sealed Gas Container',
    classification: 'element',
    accepted: ['element', 'pure element', 'molecular element', 'diatomic element'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A pure molecular element made of identical diatomic pairs',
    distractors: [
      { text: 'A pure molecular compound because two atoms are bonded together', misconceptionId: 'compound-confused-with-element' },
      { text: 'A mixture of two gases because multiple pairs move independently', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A continuous covalent lattice spanning the entire container', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample B — Particle Diagram',
      ariaLabel: 'Particle box showing five identical pairs of bonded red oxygen atoms',
      species: [{ id: 'o', label: 'Oxygen atom', symbol: 'O', color: 'red', radius: 11 }],
      particles: [
        { x: 74, y: 54, atoms: [{ species: 'o', dx: -11, dy: -2 }, { species: 'o', dx: 11, dy: 2 }], bonds: [[0, 1]] },
        { x: 194, y: 48, atoms: [{ species: 'o', dx: -10, dy: 5 }, { species: 'o', dx: 10, dy: -5 }], bonds: [[0, 1]] },
        { x: 294, y: 66, atoms: [{ species: 'o', dx: -8, dy: -8 }, { species: 'o', dx: 8, dy: 8 }], bonds: [[0, 1]] },
        { x: 120, y: 126, atoms: [{ species: 'o', dx: -11, dy: 0 }, { species: 'o', dx: 11, dy: 0 }], bonds: [[0, 1]] },
        { x: 248, y: 128, atoms: [{ species: 'o', dx: -9, dy: 6 }, { species: 'o', dx: 9, dy: -6 }], bonds: [[0, 1]] },
      ],
    },
  },
  {
    id: 'n2_diatomic',
    title: 'Sample G — Nitrogen Gas Cylinder',
    classification: 'element',
    accepted: ['element', 'pure element', 'molecular element', 'diatomic element'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A pure molecular element made of identical diatomic nitrogen pairs',
    distractors: [
      { text: 'A pure molecular compound because two nitrogen atoms are bonded together', misconceptionId: 'compound-confused-with-element' },
      { text: 'A mixture of gases because five molecules move freely in the box', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A repeating crystal lattice extending across the cylinder', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample G — Particle Diagram',
      ariaLabel: 'Particle box showing five identical pairs of bonded teal nitrogen atoms',
      species: [{ id: 'n', label: 'Nitrogen atom', symbol: 'N', color: 'teal', radius: 11 }],
      particles: [
        { x: 68, y: 52, atoms: [{ species: 'n', dx: -10, dy: 4 }, { species: 'n', dx: 10, dy: -4 }], bonds: [[0, 1]] },
        { x: 184, y: 48, atoms: [{ species: 'n', dx: -11, dy: -2 }, { species: 'n', dx: 11, dy: 2 }], bonds: [[0, 1]] },
        { x: 296, y: 60, atoms: [{ species: 'n', dx: -8, dy: 7 }, { species: 'n', dx: 8, dy: -7 }], bonds: [[0, 1]] },
        { x: 114, y: 126, atoms: [{ species: 'n', dx: -10, dy: -4 }, { species: 'n', dx: 10, dy: 4 }], bonds: [[0, 1]] },
        { x: 248, y: 124, atoms: [{ species: 'n', dx: -11, dy: 0 }, { species: 'n', dx: 11, dy: 0 }], bonds: [[0, 1]] },
      ],
    },
  },
  {
    id: 'ar_monatomic',
    title: 'Sample H — Argon Gas Ampoule',
    classification: 'element',
    accepted: ['element', 'pure element', 'monatomic element'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A pure monatomic element made of identical single unbonded atoms',
    distractors: [
      { text: 'A mixture of elements because six separate particles fill the box', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A molecular compound composed of isolated unbonded particles', misconceptionId: 'compound-confused-with-element' },
      { text: 'A continuous metallic lattice formed by argon nuclei', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample H — Particle Diagram',
      ariaLabel: 'Particle box showing six identical single unbonded purple spheres labelled Ar',
      species: [{ id: 'ar', label: 'Argon atom', symbol: 'Ar', color: 'purple', radius: 12 }],
      particles: [
        { x: 64, y: 50, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
        { x: 168, y: 44, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
        { x: 282, y: 54, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
        { x: 96, y: 124, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
        { x: 204, y: 118, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
        { x: 304, y: 126, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
      ],
    },
  },
];

const PARTICLE_COMPOUND_SCENARIOS = [
  {
    id: 'h2o_compound',
    title: 'Sample C — Pure Liquid Vessel',
    classification: 'compound',
    accepted: ['compound', 'pure compound', 'molecular compound'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A pure molecular compound made of identical bonded clusters',
    distractors: [
      { text: 'A mixture of two elements because two colours of atoms appear', misconceptionId: 'compound-confused-with-mixture' },
      { text: 'A pure element because every molecule in the box is identical', misconceptionId: 'compound-confused-with-element' },
      { text: 'Separate unbonded atoms floating randomly throughout the box', misconceptionId: 'molecule-vs-atom-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample C — Particle Diagram',
      ariaLabel: 'Particle box showing four identical water molecules each with one red oxygen atom bonded to two white hydrogen atoms',
      species: [
        { id: 'o', label: 'Oxygen atom', symbol: 'O', color: 'red', radius: 12 },
        { id: 'h', label: 'Hydrogen atom', symbol: 'H', color: 'white', radius: 8 },
      ],
      particles: [
        { x: 84, y: 58, atoms: [{ species: 'o', dx: 0, dy: 0 }, { species: 'h', dx: -14, dy: 11 }, { species: 'h', dx: 14, dy: 11 }], bonds: [[0, 1], [0, 2]] },
        { x: 204, y: 52, atoms: [{ species: 'o', dx: 0, dy: 0 }, { species: 'h', dx: -14, dy: -11 }, { species: 'h', dx: 14, dy: -11 }], bonds: [[0, 1], [0, 2]] },
        { x: 138, y: 126, atoms: [{ species: 'o', dx: 0, dy: 0 }, { species: 'h', dx: -14, dy: 11 }, { species: 'h', dx: 14, dy: 11 }], bonds: [[0, 1], [0, 2]] },
        { x: 282, y: 116, atoms: [{ species: 'o', dx: 0, dy: 0 }, { species: 'h', dx: -13, dy: -11 }, { species: 'h', dx: 14, dy: -10 }], bonds: [[0, 1], [0, 2]] },
      ],
    },
  },
  {
    id: 'co2_compound',
    title: 'Sample D — Sealed Gas Vessel',
    classification: 'compound',
    accepted: ['compound', 'pure compound', 'molecular compound'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A pure molecular compound made of chemically bonded atoms',
    distractors: [
      { text: 'A mixture of carbon and oxygen because two atom types appear', misconceptionId: 'compound-confused-with-mixture' },
      { text: 'A pure element because all molecules have the exact same shape', misconceptionId: 'compound-confused-with-element' },
      { text: 'An ionic crystal lattice made of alternating positive and negative ions', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample D — Particle Diagram',
      ariaLabel: 'Particle box showing four identical linear molecules each with one dark carbon atom bonded to two red oxygen atoms',
      species: [
        { id: 'c', label: 'Carbon atom', symbol: 'C', color: 'slate', radius: 11 },
        { id: 'o', label: 'Oxygen atom', symbol: 'O', color: 'red', radius: 10 },
      ],
      particles: [
        { x: 90, y: 54, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'o', dx: -20, dy: 0 }, { species: 'o', dx: 20, dy: 0 }], bonds: [[0, 1], [0, 2]] },
        { x: 256, y: 54, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'o', dx: -19, dy: -6 }, { species: 'o', dx: 19, dy: 6 }], bonds: [[0, 1], [0, 2]] },
        { x: 118, y: 126, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'o', dx: -19, dy: 6 }, { species: 'o', dx: 19, dy: -6 }], bonds: [[0, 1], [0, 2]] },
        { x: 266, y: 124, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'o', dx: -20, dy: 0 }, { species: 'o', dx: 20, dy: 0 }], bonds: [[0, 1], [0, 2]] },
      ],
    },
  },
  {
    id: 'nh3_compound',
    title: 'Sample I — Ammonia Gas Vessel',
    classification: 'compound',
    accepted: ['compound', 'pure compound', 'molecular compound'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A pure molecular compound made of identical nitrogen-hydrogen molecules',
    distractors: [
      { text: 'A mixture of nitrogen and hydrogen because two atom colours appear', misconceptionId: 'compound-confused-with-mixture' },
      { text: 'A pure element because every molecule in the vessel matches', misconceptionId: 'compound-confused-with-element' },
      { text: 'A continuous lattice built from alternating hydrogen ions', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample I — Particle Diagram',
      ariaLabel: 'Particle box showing four identical ammonia molecules each with one blue nitrogen atom bonded to three white hydrogen atoms',
      species: [
        { id: 'n', label: 'Nitrogen atom', symbol: 'N', color: 'blue', radius: 12 },
        { id: 'h', label: 'Hydrogen atom', symbol: 'H', color: 'white', radius: 7.5 },
      ],
      particles: [
        { x: 84, y: 56, atoms: [{ species: 'n', dx: 0, dy: 0 }, { species: 'h', dx: -14, dy: 11 }, { species: 'h', dx: 14, dy: 11 }, { species: 'h', dx: 0, dy: -16 }], bonds: [[0, 1], [0, 2], [0, 3]] },
        { x: 214, y: 54, atoms: [{ species: 'n', dx: 0, dy: 0 }, { species: 'h', dx: -14, dy: 11 }, { species: 'h', dx: 14, dy: 11 }, { species: 'h', dx: 0, dy: -16 }], bonds: [[0, 1], [0, 2], [0, 3]] },
        { x: 128, y: 124, atoms: [{ species: 'n', dx: 0, dy: 0 }, { species: 'h', dx: -14, dy: 11 }, { species: 'h', dx: 14, dy: 11 }, { species: 'h', dx: 0, dy: -16 }], bonds: [[0, 1], [0, 2], [0, 3]] },
        { x: 276, y: 122, atoms: [{ species: 'n', dx: 0, dy: 0 }, { species: 'h', dx: -14, dy: 11 }, { species: 'h', dx: 14, dy: 11 }, { species: 'h', dx: 0, dy: -16 }], bonds: [[0, 1], [0, 2], [0, 3]] },
      ],
    },
  },
  {
    id: 'ch4_compound',
    title: 'Sample J — Methane Gas Vessel',
    classification: 'compound',
    accepted: ['compound', 'pure compound', 'molecular compound'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A pure molecular compound made of identical carbon-hydrogen molecules',
    distractors: [
      { text: 'A mixture of carbon and hydrogen atoms mixed physically', misconceptionId: 'compound-confused-with-mixture' },
      { text: 'A pure element because only one type of molecule is shown', misconceptionId: 'compound-confused-with-element' },
      { text: 'Unbonded atoms colliding randomly without covalent bonds', misconceptionId: 'molecule-vs-atom-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample J — Particle Diagram',
      ariaLabel: 'Particle box showing four identical methane molecules each with one dark carbon atom bonded to four white hydrogen atoms',
      species: [
        { id: 'c', label: 'Carbon atom', symbol: 'C', color: 'slate', radius: 11 },
        { id: 'h', label: 'Hydrogen atom', symbol: 'H', color: 'white', radius: 7 },
      ],
      particles: [
        { x: 86, y: 54, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'h', dx: 0, dy: -16 }, { species: 'h', dx: 0, dy: 16 }, { species: 'h', dx: -16, dy: 0 }, { species: 'h', dx: 16, dy: 0 }], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
        { x: 244, y: 54, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'h', dx: 0, dy: -16 }, { species: 'h', dx: 0, dy: 16 }, { species: 'h', dx: -16, dy: 0 }, { species: 'h', dx: 16, dy: 0 }], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
        { x: 114, y: 124, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'h', dx: 0, dy: -16 }, { species: 'h', dx: 0, dy: 16 }, { species: 'h', dx: -16, dy: 0 }, { species: 'h', dx: 16, dy: 0 }], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
        { x: 274, y: 124, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'h', dx: 0, dy: -16 }, { species: 'h', dx: 0, dy: 16 }, { species: 'h', dx: -16, dy: 0 }, { species: 'h', dx: 16, dy: 0 }], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
      ],
    },
  },
];

const PARTICLE_MIXTURE_SCENARIOS = [
  {
    id: 'o2_h2o_mixture',
    title: 'Sample E — Sealed Gas Jar',
    classification: 'mixture',
    accepted: ['mixture', 'a mixture', 'mixture of an element and a compound'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A mixture of two different unbonded molecular substances',
    distractors: [
      { text: 'A pure compound because the water clusters contain bonded atoms', misconceptionId: 'mixture-confused-with-compound' },
      { text: 'A pure element because oxygen appears in every particle shown', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A single metallic lattice formed by oxygen and hydrogen atoms', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample E — Particle Diagram',
      ariaLabel: 'Particle box containing two blue diatomic molecules alongside two red-and-white triatomic water molecules with no bonds between different molecules',
      species: [
        { id: 'n', label: 'Nitrogen atom', symbol: 'N', color: 'blue', radius: 10 },
        { id: 'o', label: 'Oxygen atom', symbol: 'O', color: 'red', radius: 11 },
        { id: 'h', label: 'Hydrogen atom', symbol: 'H', color: 'white', radius: 7.5 },
      ],
      particles: [
        { x: 76, y: 52, atoms: [{ species: 'n', dx: -10, dy: 0 }, { species: 'n', dx: 10, dy: 0 }], bonds: [[0, 1]] },
        { x: 204, y: 54, atoms: [{ species: 'o', dx: 0, dy: 0 }, { species: 'h', dx: -13, dy: 10 }, { species: 'h', dx: 13, dy: 10 }], bonds: [[0, 1], [0, 2]] },
        { x: 300, y: 66, atoms: [{ species: 'n', dx: -8, dy: -7 }, { species: 'n', dx: 8, dy: 7 }], bonds: [[0, 1]] },
        { x: 104, y: 124, atoms: [{ species: 'o', dx: 0, dy: 0 }, { species: 'h', dx: -13, dy: -10 }, { species: 'h', dx: 13, dy: -10 }], bonds: [[0, 1], [0, 2]] },
        { x: 248, y: 128, atoms: [{ species: 'n', dx: -10, dy: 2 }, { species: 'n', dx: 10, dy: -2 }], bonds: [[0, 1]] },
      ],
    },
  },
  {
    id: 'he_co2_mixture',
    title: 'Sample F — Gas Cylinder',
    classification: 'mixture',
    accepted: ['mixture', 'a mixture', 'mixture of an element and a compound'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A mixture of single element atoms and compound molecules',
    distractors: [
      { text: 'A new compound because carbon, oxygen, and helium share one box', misconceptionId: 'mixture-confused-with-compound' },
      { text: 'A pure element because the single atoms are not chemically bonded', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A pure covalent lattice extending across the entire cylinder', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample F — Particle Diagram',
      ariaLabel: 'Particle box containing three single amber helium atoms mixed with two linear carbon-and-oxygen molecules',
      species: [
        { id: 'he', label: 'Helium atom', symbol: 'He', color: 'amber', radius: 10 },
        { id: 'c', label: 'Carbon atom', symbol: 'C', color: 'slate', radius: 10 },
        { id: 'o', label: 'Oxygen atom', symbol: 'O', color: 'red', radius: 9.5 },
      ],
      particles: [
        { x: 64, y: 48, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
        { x: 196, y: 54, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'o', dx: -19, dy: 0 }, { species: 'o', dx: 19, dy: 0 }], bonds: [[0, 1], [0, 2]] },
        { x: 308, y: 52, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
        { x: 118, y: 124, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'o', dx: -18, dy: 6 }, { species: 'o', dx: 18, dy: -6 }], bonds: [[0, 1], [0, 2]] },
        { x: 266, y: 126, atoms: [{ species: 'he', dx: 0, dy: 0 }] },
      ],
    },
  },
  {
    id: 'h2_h2o_mixture',
    title: 'Sample K — Gas & Vapour Vessel',
    classification: 'mixture',
    accepted: ['mixture', 'a mixture', 'mixture of an element and a compound'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A mixture of hydrogen element molecules and water compound molecules',
    distractors: [
      { text: 'A single compound because every molecule contains white hydrogen atoms', misconceptionId: 'mixture-confused-with-compound' },
      { text: 'A pure element because hydrogen pairs outnumber other particles', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A continuous lattice of alternating oxygen and hydrogen particles', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample K — Particle Diagram',
      ariaLabel: 'Particle box containing three diatomic white hydrogen molecules mixed with two red-and-white water molecules',
      species: [
        { id: 'h', label: 'Hydrogen atom', symbol: 'H', color: 'white', radius: 8 },
        { id: 'o', label: 'Oxygen atom', symbol: 'O', color: 'red', radius: 11.5 },
      ],
      particles: [
        { x: 74, y: 52, atoms: [{ species: 'h', dx: -8, dy: 0 }, { species: 'h', dx: 8, dy: 0 }], bonds: [[0, 1]] },
        { x: 192, y: 54, atoms: [{ species: 'o', dx: 0, dy: 0 }, { species: 'h', dx: -13, dy: 10 }, { species: 'h', dx: 13, dy: 10 }], bonds: [[0, 1], [0, 2]] },
        { x: 298, y: 54, atoms: [{ species: 'h', dx: -6, dy: 6 }, { species: 'h', dx: 6, dy: -6 }], bonds: [[0, 1]] },
        { x: 114, y: 126, atoms: [{ species: 'o', dx: 0, dy: 0 }, { species: 'h', dx: -13, dy: -10 }, { species: 'h', dx: 13, dy: -10 }], bonds: [[0, 1], [0, 2]] },
        { x: 256, y: 124, atoms: [{ species: 'h', dx: -8, dy: -2 }, { species: 'h', dx: 8, dy: 2 }], bonds: [[0, 1]] },
      ],
    },
  },
  {
    id: 'co2_ar_mixture',
    title: 'Sample L — Shielding Gas Blend',
    classification: 'mixture',
    accepted: ['mixture', 'a mixture', 'mixture of an element and a compound'],
    prompt: 'Classify the substance shown in the particle diagram above as an element, a compound, or a mixture.',
    mcqCorrect: 'A mixture of argon element atoms and carbon dioxide molecules',
    distractors: [
      { text: 'A single compound formed when argon mixes with carbon dioxide', misconceptionId: 'mixture-confused-with-compound' },
      { text: 'A pure element because argon atoms remain unbonded throughout', misconceptionId: 'element-confused-with-mixture' },
      { text: 'A solid crystal lattice of gas molecules packed tightly together', misconceptionId: 'lattice-vs-molecule-confusion' },
    ],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample L — Particle Diagram',
      ariaLabel: 'Particle box containing three single purple argon atoms mixed with two linear carbon-and-oxygen molecules',
      species: [
        { id: 'ar', label: 'Argon atom', symbol: 'Ar', color: 'purple', radius: 10 },
        { id: 'c', label: 'Carbon atom', symbol: 'C', color: 'slate', radius: 10 },
        { id: 'o', label: 'Oxygen atom', symbol: 'O', color: 'red', radius: 9.5 },
      ],
      particles: [
        { x: 66, y: 50, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
        { x: 196, y: 54, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'o', dx: -19, dy: 0 }, { species: 'o', dx: 19, dy: 0 }], bonds: [[0, 1], [0, 2]] },
        { x: 306, y: 54, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
        { x: 120, y: 126, atoms: [{ species: 'c', dx: 0, dy: 0 }, { species: 'o', dx: -18, dy: 6 }, { species: 'o', dx: 18, dy: -6 }], bonds: [[0, 1], [0, 2]] },
        { x: 268, y: 126, atoms: [{ species: 'ar', dx: 0, dy: 0 }] },
      ],
    },
  },
];

const PARTICLE_SCENARIOS = [
  ...PARTICLE_MIXTURE_SCENARIOS,
  ...PARTICLE_COMPOUND_SCENARIOS,
  ...PARTICLE_ELEMENT_SCENARIOS,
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

const IONIC_FORMULA_CASES = [
  { cationName: 'Magnesium', cationFormula: 'Mg²⁺', cationCharge: '+2', anionName: 'Chloride', anionFormula: 'Cl⁻', anionCharge: '−1', accepted: ['MgCl2', 'MgCl₂'], display: 'MgCl₂' },
  { cationName: 'Calcium', cationFormula: 'Ca²⁺', cationCharge: '+2', anionName: 'Fluoride', anionFormula: 'F⁻', anionCharge: '−1', accepted: ['CaF2', 'CaF₂'], display: 'CaF₂' },
  { cationName: 'Sodium', cationFormula: 'Na⁺', cationCharge: '+1', anionName: 'Oxide', anionFormula: 'O²⁻', anionCharge: '−2', accepted: ['Na2O', 'Na₂O'], display: 'Na₂O' },
  { cationName: 'Potassium', cationFormula: 'K⁺', cationCharge: '+1', anionName: 'Sulfide', anionFormula: 'S²⁻', anionCharge: '−2', accepted: ['K2S', 'K₂S'], display: 'K₂S' },
  { cationName: 'Aluminium', cationFormula: 'Al³⁺', cationCharge: '+3', anionName: 'Chloride', anionFormula: 'Cl⁻', anionCharge: '−1', accepted: ['AlCl3', 'AlCl₃'], display: 'AlCl₃' },
  { cationName: 'Magnesium', cationFormula: 'Mg²⁺', cationCharge: '+2', anionName: 'Oxide', anionFormula: 'O²⁻', anionCharge: '−2', accepted: ['MgO'], display: 'MgO' },
  { cationName: 'Calcium', cationFormula: 'Ca²⁺', cationCharge: '+2', anionName: 'Oxide', anionFormula: 'O²⁻', anionCharge: '−2', accepted: ['CaO'], display: 'CaO' },
];

const FORMULA_SUBSCRIPT_EXPLICIT_CASES = [
  { key: 'co2_o', formula: 'CO₂', name: 'carbon dioxide', targetName: 'oxygen (O)', count: 2, words: ['2', 'two'], exp: 'In CO₂, the subscript 2 immediately after O means each molecule contains 2 oxygen atoms.' },
  { key: 'nh3_h', formula: 'NH₃', name: 'ammonia', targetName: 'hydrogen (H)', count: 3, words: ['3', 'three'], exp: 'In NH₃, the subscript 3 immediately after H means each molecule contains 3 hydrogen atoms.' },
  { key: 'ch4_h', formula: 'CH₄', name: 'methane', targetName: 'hydrogen (H)', count: 4, words: ['4', 'four'], exp: 'In CH₄, the subscript 4 immediately after H means each molecule contains 4 hydrogen atoms.' },
  { key: 'c6h12o6_c', formula: 'C₆H₁₂O₆', name: 'glucose', targetName: 'carbon (C)', count: 6, words: ['6', 'six'], exp: 'In C₆H₁₂O₆, the subscript 6 immediately after C means each molecule contains 6 carbon atoms.' },
  { key: 'al2o3_o', formula: 'Al₂O₃', name: 'aluminium oxide', targetName: 'oxygen (O)', count: 3, words: ['3', 'three'], exp: 'In Al₂O₃, the subscript 3 immediately after O means each formula unit contains 3 oxygen atoms.' },
];

const FORMULA_SUBSCRIPT_IMPLICIT_CASES = [
  { key: 'h2o_o', formula: 'H₂O', name: 'water', targetName: 'oxygen (O)', count: 1, words: ['1', 'one'], exp: 'In H₂O, no digit follows O, which means each molecule contains an implicit 1 oxygen atom (the 2 applies only to H).' },
  { key: 'h2so4_s', formula: 'H₂SO₄', name: 'sulfuric acid', targetName: 'sulfur (S)', count: 1, words: ['1', 'one'], exp: 'In H₂SO₄, no digit follows S, which means each formula unit contains an implicit 1 sulfur atom.' },
  { key: 'caco3_c', formula: 'CaCO₃', name: 'calcium carbonate', targetName: 'carbon (C)', count: 1, words: ['1', 'one'], exp: 'In CaCO₃, no digit follows C, so each formula unit contains an implicit 1 carbon atom (the 3 belongs only to O).' },
  { key: 'nano3_n', formula: 'NaNO₃', name: 'sodium nitrate', targetName: 'nitrogen (N)', count: 1, words: ['1', 'one'], exp: 'In NaNO₃, no digit follows N, so each formula unit contains an implicit 1 nitrogen atom.' },
];

const FORMULA_SUBSCRIPT_CASES = [
  ...FORMULA_SUBSCRIPT_IMPLICIT_CASES,
  ...FORMULA_SUBSCRIPT_EXPLICIT_CASES,
];

const LATTICE_ARRANGEMENT_SCENARIOS = [
  {
    id: 'nacl_lattice',
    arrangement: 'lattice',
    arrangementAccepted: ['lattice', 'a lattice', 'crystal lattice', 'ionic lattice', 'continuous lattice'],
    substance: 'compound',
    substanceAccepted: ['compound', 'pure compound', 'a pure compound', 'ionic compound'],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample A — Unknown Solid Structure',
      ariaLabel: 'Particle box showing a continuous 4 by 3 grid lattice of alternating teal and slate particles bonded to neighbours',
      species: [
        { id: 'na', label: 'Atom / ion type A', symbol: 'Na', color: 'teal', radius: 10 },
        { id: 'cl', label: 'Atom / ion type B', symbol: 'Cl', color: 'slate', radius: 11 },
      ],
      particles: [
        {
          x: 180,
          y: 88,
          atoms: [
            { species: 'na', dx: -45, dy: -30 }, { species: 'cl', dx: -15, dy: -30 }, { species: 'na', dx: 15, dy: -30 }, { species: 'cl', dx: 45, dy: -30 },
            { species: 'cl', dx: -45, dy: 0 }, { species: 'na', dx: -15, dy: 0 }, { species: 'cl', dx: 15, dy: 0 }, { species: 'na', dx: 45, dy: 0 },
            { species: 'na', dx: -45, dy: 30 }, { species: 'cl', dx: -15, dy: 30 }, { species: 'na', dx: 15, dy: 30 }, { species: 'cl', dx: 45, dy: 30 },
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
    id: 'mgo_lattice',
    arrangement: 'lattice',
    arrangementAccepted: ['lattice', 'a lattice', 'crystal lattice', 'ionic lattice', 'continuous lattice'],
    substance: 'compound',
    substanceAccepted: ['compound', 'pure compound', 'a pure compound', 'ionic compound'],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample B — Unknown Solid Structure',
      ariaLabel: 'Particle box showing a continuous 4 by 3 grid lattice of alternating amber and red particles bonded to neighbours',
      species: [
        { id: 'mg', label: 'Atom / ion type A', symbol: 'Mg', color: 'amber', radius: 10 },
        { id: 'o', label: 'Atom / ion type B', symbol: 'O', color: 'red', radius: 11 },
      ],
      particles: [
        {
          x: 180,
          y: 88,
          atoms: [
            { species: 'mg', dx: -45, dy: -30 }, { species: 'o', dx: -15, dy: -30 }, { species: 'mg', dx: 15, dy: -30 }, { species: 'o', dx: 45, dy: -30 },
            { species: 'o', dx: -45, dy: 0 }, { species: 'mg', dx: -15, dy: 0 }, { species: 'o', dx: 15, dy: 0 }, { species: 'mg', dx: 45, dy: 0 },
            { species: 'mg', dx: -45, dy: 30 }, { species: 'o', dx: -15, dy: 30 }, { species: 'mg', dx: 15, dy: 30 }, { species: 'o', dx: 45, dy: 30 },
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
    id: 'au_lattice',
    arrangement: 'lattice',
    arrangementAccepted: ['lattice', 'a lattice', 'crystal lattice', 'metallic lattice', 'continuous lattice'],
    substance: 'element',
    substanceAccepted: ['element', 'pure element', 'a pure element'],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample C — Unknown Solid Structure',
      ariaLabel: 'Particle box showing a continuous 4 by 3 grid lattice of identical gold spheres bonded to neighbours',
      species: [{ id: 'au', label: 'Metal atom', symbol: 'Au', color: 'amber', radius: 11 }],
      particles: [
        {
          x: 180,
          y: 88,
          atoms: [
            { species: 'au', dx: -45, dy: -30 }, { species: 'au', dx: -15, dy: -30 }, { species: 'au', dx: 15, dy: -30 }, { species: 'au', dx: 45, dy: -30 },
            { species: 'au', dx: -45, dy: 0 }, { species: 'au', dx: -15, dy: 0 }, { species: 'au', dx: 15, dy: 0 }, { species: 'au', dx: 45, dy: 0 },
            { species: 'au', dx: -45, dy: 30 }, { species: 'au', dx: -15, dy: 30 }, { species: 'au', dx: 15, dy: 30 }, { species: 'au', dx: 45, dy: 30 },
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
    id: 'cu_lattice',
    arrangement: 'lattice',
    arrangementAccepted: ['lattice', 'a lattice', 'crystal lattice', 'metallic lattice', 'continuous lattice'],
    substance: 'element',
    substanceAccepted: ['element', 'pure element', 'a pure element'],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample D — Unknown Solid Structure',
      ariaLabel: 'Particle box showing a continuous 4 by 3 grid lattice of identical red spheres bonded to neighbours',
      species: [{ id: 'cu', label: 'Metal atom', symbol: 'Cu', color: 'red', radius: 11 }],
      particles: [
        {
          x: 180,
          y: 88,
          atoms: [
            { species: 'cu', dx: -45, dy: -30 }, { species: 'cu', dx: -15, dy: -30 }, { species: 'cu', dx: 15, dy: -30 }, { species: 'cu', dx: 45, dy: -30 },
            { species: 'cu', dx: -45, dy: 0 }, { species: 'cu', dx: -15, dy: 0 }, { species: 'cu', dx: 15, dy: 0 }, { species: 'cu', dx: 45, dy: 0 },
            { species: 'cu', dx: -45, dy: 30 }, { species: 'cu', dx: -15, dy: 30 }, { species: 'cu', dx: 15, dy: 30 }, { species: 'cu', dx: 45, dy: 30 },
          ],
          bonds: [
            [0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7], [8, 9], [9, 10], [10, 11],
            [0, 4], [4, 8], [1, 5], [5, 9], [2, 6], [6, 10], [3, 7], [7, 11],
          ],
        },
      ],
    },
  },
];

const MOLECULE_ARRANGEMENT_SCENARIOS = [
  {
    id: 'o2_mol_arr',
    arrangement: 'molecules',
    arrangementAccepted: ['molecules', 'molecule', 'discrete molecules'],
    substance: 'element',
    substanceAccepted: ['element', 'pure element', 'a pure element'],
    stimulus: PARTICLE_ELEMENT_SCENARIOS[1].stimulus,
  },
  {
    id: 'n2_mol_arr',
    arrangement: 'molecules',
    arrangementAccepted: ['molecules', 'molecule', 'discrete molecules'],
    substance: 'element',
    substanceAccepted: ['element', 'pure element', 'a pure element'],
    stimulus: PARTICLE_ELEMENT_SCENARIOS[2].stimulus,
  },
  {
    id: 'h2o_mol_arr',
    arrangement: 'molecules',
    arrangementAccepted: ['molecules', 'molecule', 'discrete molecules'],
    substance: 'compound',
    substanceAccepted: ['compound', 'pure compound', 'a pure compound'],
    stimulus: PARTICLE_COMPOUND_SCENARIOS[0].stimulus,
  },
  {
    id: 'co2_mol_arr',
    arrangement: 'molecules',
    arrangementAccepted: ['molecules', 'molecule', 'discrete molecules'],
    substance: 'compound',
    substanceAccepted: ['compound', 'pure compound', 'a pure compound'],
    stimulus: PARTICLE_COMPOUND_SCENARIOS[1].stimulus,
  },
];

const SINGLE_ATOM_ARRANGEMENT_SCENARIOS = [
  {
    id: 'he_atom_arr',
    arrangement: 'single atoms',
    arrangementAccepted: ['single atoms', 'single atom', 'isolated atoms', 'unbonded atoms', 'atoms'],
    substance: 'element',
    substanceAccepted: ['element', 'pure element', 'a pure element'],
    stimulus: PARTICLE_ELEMENT_SCENARIOS[0].stimulus,
  },
  {
    id: 'ar_atom_arr',
    arrangement: 'single atoms',
    arrangementAccepted: ['single atoms', 'single atom', 'isolated atoms', 'unbonded atoms', 'atoms'],
    substance: 'element',
    substanceAccepted: ['element', 'pure element', 'a pure element'],
    stimulus: PARTICLE_ELEMENT_SCENARIOS[3].stimulus,
  },
  {
    id: 'ne_atom_arr',
    arrangement: 'single atoms',
    arrangementAccepted: ['single atoms', 'single atom', 'isolated atoms', 'unbonded atoms', 'atoms'],
    substance: 'element',
    substanceAccepted: ['element', 'pure element', 'a pure element'],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample M — Unknown Gas',
      ariaLabel: 'Particle box showing six identical single unbonded green spheres labelled Ne',
      species: [{ id: 'ne', label: 'Neon atom', symbol: 'Ne', color: 'green', radius: 12 }],
      particles: [
        { x: 68, y: 52, atoms: [{ species: 'ne', dx: 0, dy: 0 }] },
        { x: 174, y: 46, atoms: [{ species: 'ne', dx: 0, dy: 0 }] },
        { x: 286, y: 58, atoms: [{ species: 'ne', dx: 0, dy: 0 }] },
        { x: 108, y: 124, atoms: [{ species: 'ne', dx: 0, dy: 0 }] },
        { x: 214, y: 118, atoms: [{ species: 'ne', dx: 0, dy: 0 }] },
        { x: 306, y: 128, atoms: [{ species: 'ne', dx: 0, dy: 0 }] },
      ],
    },
  },
  {
    id: 'kr_atom_arr',
    arrangement: 'single atoms',
    arrangementAccepted: ['single atoms', 'single atom', 'isolated atoms', 'unbonded atoms', 'atoms'],
    substance: 'element',
    substanceAccepted: ['element', 'pure element', 'a pure element'],
    stimulus: {
      kind: 'particle_box',
      title: 'Sample N — Unknown Gas',
      ariaLabel: 'Particle box showing six identical single unbonded teal spheres labelled Kr',
      species: [{ id: 'kr', label: 'Krypton atom', symbol: 'Kr', color: 'teal', radius: 12 }],
      particles: [
        { x: 72, y: 54, atoms: [{ species: 'kr', dx: 0, dy: 0 }] },
        { x: 184, y: 48, atoms: [{ species: 'kr', dx: 0, dy: 0 }] },
        { x: 294, y: 52, atoms: [{ species: 'kr', dx: 0, dy: 0 }] },
        { x: 96, y: 126, atoms: [{ species: 'kr', dx: 0, dy: 0 }] },
        { x: 204, y: 122, atoms: [{ species: 'kr', dx: 0, dy: 0 }] },
        { x: 302, y: 128, atoms: [{ species: 'kr', dx: 0, dy: 0 }] },
      ],
    },
  },
];

const RADIUS_PERIOD_CASES = [
  {
    key: 'na_cl',
    aName: 'Sodium',
    aSym: 'Na',
    aZ: 11,
    bName: 'Chlorine',
    bSym: 'Cl',
    bZ: 17,
    period: 3,
    shells: 3,
    larger: 'Sodium (Na)',
    smaller: 'Chlorine (Cl)',
  },
  {
    key: 'li_f',
    aName: 'Lithium',
    aSym: 'Li',
    aZ: 3,
    bName: 'Fluorine',
    bSym: 'F',
    bZ: 9,
    period: 2,
    shells: 2,
    larger: 'Lithium (Li)',
    smaller: 'Fluorine (F)',
  },
  {
    key: 'al_p',
    aName: 'Aluminium',
    aSym: 'Al',
    aZ: 13,
    bName: 'Phosphorus',
    bSym: 'P',
    bZ: 15,
    period: 3,
    shells: 3,
    larger: 'Aluminium (Al)',
    smaller: 'Phosphorus (P)',
  },
];

const RADIUS_GROUP_CASES = [
  {
    key: 'be_ca',
    aName: 'Beryllium',
    aSym: 'Be',
    aZ: 4,
    aShells: 2,
    bName: 'Calcium',
    bSym: 'Ca',
    bZ: 20,
    bShells: 4,
    group: 2,
    larger: 'Calcium (Ca)',
    smaller: 'Beryllium (Be)',
  },
  {
    key: 'li_k',
    aName: 'Lithium',
    aSym: 'Li',
    aZ: 3,
    aShells: 2,
    bName: 'Potassium',
    bSym: 'K',
    bZ: 19,
    bShells: 4,
    group: 1,
    larger: 'Potassium (K)',
    smaller: 'Lithium (Li)',
  },
  {
    key: 'o_s',
    aName: 'Oxygen',
    aSym: 'O',
    aZ: 8,
    aShells: 2,
    bName: 'Sulfur',
    bSym: 'S',
    bZ: 16,
    bShells: 3,
    group: 16,
    larger: 'Sulfur (S)',
    smaller: 'Oxygen (O)',
  },
];

export const PARAMETRIC_TEMPLATE_CATALOG = [
  { key: 'ion-loss-1e', label: 'Group 1 ion (+1 after losing 1 e⁻)', defaultSkillId: 'l2-ion-loss-1e', defaultTier: 1 },
  { key: 'ion-loss-2e', label: 'Group 2 ion (+2 after losing 2 e⁻)', defaultSkillId: 'l2-ion-loss-2e', defaultTier: 2 },
  { key: 'ion-gain-1e', label: 'Halide ion (−1 after gaining 1 e⁻)', defaultSkillId: 'l2-ion-gain-1e', defaultTier: 2 },
  { key: 'shell-config-basic', label: 'Electron shell pattern (2–3 shells, Z = 5–17)', defaultSkillId: 'l2-shells-basic', defaultTier: 1 },
  { key: 'shell-config-fourth-shell', label: 'Electron shell 4th-shell rule (K, Ca)', defaultSkillId: 'l2-shells-fourth-shell', defaultTier: 2 },
  { key: 'shell-config-20', label: 'Electron shell pattern (first 20 elements)', defaultSkillId: 'l2-shells-basic', defaultTier: 2 },
  { key: 'element-symbol-standard', label: 'Standard element symbols (fill-in-the-blank / MCQ)', defaultSkillId: 'l1-symbols-standard', defaultTier: 1 },
  { key: 'element-symbol-latin', label: 'Latin-root element symbols (Na, K, Fe, Cu, Au, Ag)', defaultSkillId: 'l1-symbols-latin', defaultTier: 1 },
  { key: 'element-symbol-20', label: 'First 20 element symbol check', defaultSkillId: 'l1-symbols-standard', defaultTier: 1 },
  { key: 'formula-subscripts', label: 'Chemical formula subscript atom count', defaultSkillId: 'l1-sc2-subscripts', defaultTier: 1 },
  { key: 'formula-subscripts-explicit', label: 'Chemical formula explicit subscripts (2 or more atoms)', defaultSkillId: 'l1-sc2-subscripts', defaultTier: 1 },
  { key: 'formula-subscripts-implicit', label: 'Chemical formula implicit 1 (no digit printed)', defaultSkillId: 'l1-sc2-subscripts', defaultTier: 1 },
  { key: 'particle-classify-element', label: 'Particle diagram: pure elements', defaultSkillId: 'l1-classify-elements', defaultTier: 1 },
  { key: 'particle-classify-compound', label: 'Particle diagram: pure compounds', defaultSkillId: 'l1-classify-compounds', defaultTier: 1 },
  { key: 'particle-classify-mixture', label: 'Particle diagram: mixtures', defaultSkillId: 'l1-classify-mixtures', defaultTier: 2 },
  { key: 'particle-arrangement-lattice', label: 'Particle arrangement: lattices (neutral prompt)', defaultSkillId: 'l1-sc2-structures', defaultTier: 2 },
  { key: 'particle-arrangement-molecules', label: 'Particle arrangement: molecules (neutral prompt)', defaultSkillId: 'l1-sc2-structures', defaultTier: 2 },
  { key: 'particle-arrangement-single-atoms', label: 'Particle arrangement: single atoms (neutral prompt)', defaultSkillId: 'l1-sc2-structures', defaultTier: 1 },
  { key: 'mixture-classification', label: 'Element vs. compound vs. mixture diagram', defaultSkillId: 'l1-classify-mixtures', defaultTier: 1 },
  { key: 'alpha-decay-az', label: 'Alpha (α) decay nuclide equation (A and Z)', defaultSkillId: 'l4-decay-alpha', defaultTier: 2 },
  { key: 'beta-minus-az', label: 'Beta-minus (β⁻) decay nuclide equation (A and Z)', defaultSkillId: 'l4-decay-beta', defaultTier: 2 },
  { key: 'beta-plus-az', label: 'Beta-plus (β⁺) decay nuclide equation (A and Z)', defaultSkillId: 'l4-decay-beta-plus', defaultTier: 2 },
  { key: 'gamma-decay-az', label: 'Gamma (γ) decay nuclide equation (A and Z)', defaultSkillId: 'l4-decay-gamma', defaultTier: 2 },
  { key: 'half-life-remaining-blank', label: 'Half-life: remaining mass N after n half-lives', defaultSkillId: 'l6-halflife-remaining', defaultTier: 1 },
  { key: 'half-life-find-n-blank', label: 'Half-life: find number of half-lives n', defaultSkillId: 'l6-halflife-find-n', defaultTier: 2 },
  { key: 'half-life-age-blank', label: 'Half-life: calculate elapsed age t', defaultSkillId: 'l6-halflife-age-t12', defaultTier: 2 },
  { key: 'ionic-formula-blank', label: 'Neutral ionic formula balancing', defaultSkillId: 'l8-ionic-formulas', defaultTier: 2 },
  { key: 'periodic-radius-same-period', label: 'Written prediction: atomic radius across the same period', defaultSkillId: 'l7-sc3-predict-properties', defaultTier: 3, writtenOnly: true },
  { key: 'periodic-radius-same-group', label: 'Written prediction: atomic radius down the same group', defaultSkillId: 'l7-sc3-predict-properties', defaultTier: 3, writtenOnly: true },
  { key: 'formula-element-atom-counts', label: 'Count distinct elements and total atoms from a chemical formula', defaultSkillId: 'l1-sc2-counts', defaultTier: 2 },
  { key: 'particle-unfamiliar-written', label: 'Written synthesis: classify and justify unseen particle diagrams', defaultSkillId: 'l1-sc3-justify-classification', defaultTier: 3, writtenOnly: true },
  { key: 'particle-unfamiliar-element-written', label: 'Written synthesis: classify and justify unseen pure elements', defaultSkillId: 'l1-sc3-justify-classification', defaultTier: 3, writtenOnly: true },
  { key: 'particle-unfamiliar-compound-written', label: 'Written synthesis: classify and justify unseen pure compounds', defaultSkillId: 'l1-sc3-justify-classification', defaultTier: 3, writtenOnly: true },
  { key: 'particle-unfamiliar-mixture-written', label: 'Written synthesis: classify and justify unseen mixtures', defaultSkillId: 'l1-sc3-justify-classification', defaultTier: 3, writtenOnly: true },
  { key: 'element-symbol-to-name', label: 'First 20 chemical symbol to full element name', defaultSkillId: 'l1-sc4-symbols-standard', defaultTier: 1 },
  { key: 'atom-ion-pne-counts', label: 'Protons, neutrons, and electrons from atom/ion notation', defaultSkillId: 'l2-sc4-pne-az-table', defaultTier: 2 },
  { key: 'atom-ion-pne-plus1', label: 'Protons, neutrons, and electrons for +1 cations', defaultSkillId: 'l2-sc4-pne-az-table', defaultTier: 2 },
  { key: 'atom-ion-pne-plus2', label: 'Protons, neutrons, and electrons for +2 cations', defaultSkillId: 'l2-sc4-pne-az-table', defaultTier: 2 },
  { key: 'atom-ion-pne-minus1', label: 'Protons, neutrons, and electrons for −1 anions', defaultSkillId: 'l2-sc4-pne-az-table', defaultTier: 2 },
  { key: 'atom-ion-pne-minus2', label: 'Protons, neutrons, and electrons for −2 anions', defaultSkillId: 'l2-sc4-pne-az-table', defaultTier: 2 },
  { key: 'atom-ion-az-charge-reverse', label: 'Reverse A, Z, and net charge from p, n, e counts', defaultSkillId: 'l2-sc4-pne-az-table', defaultTier: 3 },
  { key: 'isotope-pair-identify', label: 'Identify isotopes of the same element from anonymous nuclides', defaultSkillId: 'l4-sc1-identify-isotopes', defaultTier: 1 },
  { key: 'nuclear-nz-ratio-table', label: 'Calculate neutrons and compare N:Z ratio to 1 across isotopes', defaultSkillId: 'l4-sc1-nz-stability-ratio', defaultTier: 2 },
  { key: 'decay-emission-identify', label: 'Identify emitted radiation (alpha, beta-minus, beta-plus, gamma)', defaultSkillId: 'l4-sc2-identify-emission', defaultTier: 2 },
  { key: 'mass-defect-table', label: 'Calculate nuclear mass defect Δm from reactant and product masses', defaultSkillId: 'l5-sc1-calculate-mass-defect', defaultTier: 2 },
  { key: 'fission-free-neutrons', label: 'Balance free neutrons released in nuclear fission equations', defaultSkillId: 'l5-fission-fusion', defaultTier: 2 },
  { key: 'fusion-balance-az', label: 'Balance mass number A and atomic number Z in fusion equations', defaultSkillId: 'l5-sc3-balance-az', defaultTier: 2 },
  { key: 'fission-daughter-az', label: 'Balance missing daughter A and Z in fission equations', defaultSkillId: 'l5-sc3-balance-az', defaultTier: 3 },
  { key: 'decay-dual-curve-conservation', label: 'Parent and daughter conservation from dual decay curves', defaultSkillId: 'l6-sc1-dual-curve-random', defaultTier: 2 },
  { key: 'halflife-from-data', label: 'Calculate half-life T1/2 from initial and remaining data', defaultSkillId: 'l6-sc2-find-halflife', defaultTier: 2 },
  { key: 'halflife-graph-read', label: 'Read half-life T1/2 from clean decay curves (t = 0)', defaultSkillId: 'l6-sc2-find-halflife', defaultTier: 1 },
  { key: 'halflife-cropped-graph', label: 'Read half-life T1/2 from cropped t > 0 decay curves', defaultSkillId: 'l6-sc2-find-halflife', defaultTier: 2 },
  { key: 'halflife-nonexact-power', label: 'Calculate remaining mass for fractional half-lives', defaultSkillId: 'l6-sc2-nonexact-calc', defaultTier: 3 },
  { key: 'halflife-nonexact-logs', label: 'Calculate elapsed age using logarithms for non-exact half-lives', defaultSkillId: 'l6-sc2-nonexact-calc', defaultTier: 3 },
  { key: 'halflife-context-written', label: 'Written evaluation: select isotopes for tracers, dating, and waste', defaultSkillId: 'l6-sc3-evaluate-context', defaultTier: 3, writtenOnly: true },
  { key: 'periodic-shells-valence', label: 'Occupied shells and valence electrons from Periodic Table position', defaultSkillId: 'l7-sc1-groups-periods', defaultTier: 1 },
  { key: 'periodic-reverse-position', label: 'Identify Period, Group, and element symbol from shells and valence e⁻', defaultSkillId: 'l7-sc1-reverse-position', defaultTier: 2 },
  { key: 'periodic-unknown-x', label: 'Predict class, electron tendency, and ion charge for unknown element X', defaultSkillId: 'l7-sc3-unknown-x', defaultTier: 2 },
  { key: 'periodic-unknown-x-metal', label: 'Predict class, electron loss, and cation charge for unknown metal X', defaultSkillId: 'l7-sc3-unknown-x', defaultTier: 2 },
  { key: 'periodic-unknown-x-nonmetal', label: 'Predict class, electron gain, and anion charge for unknown non-metal X', defaultSkillId: 'l7-sc3-unknown-x', defaultTier: 2 },
  { key: 'bond-predict-pair', label: 'Predict ionic, covalent, or metallic bonding (with hydrogen pairs)', defaultSkillId: 'l8-sc1-predict-bond', defaultTier: 1 },
  { key: 'bond-tug-of-war-mcq', label: 'Explain bonding outcome using electronegativity tug-of-war', defaultSkillId: 'l8-sc1-electronegativity-explain', defaultTier: 2 },
  { key: 'bond-structure-diagram', label: 'Identify bonding type and particle structure from diagrams', defaultSkillId: 'l8-sc2-structures-conductivity', defaultTier: 2 },
  { key: 'covalent-formula-atom-count', label: 'Write case-sensitive covalent formulas from atom counts', defaultSkillId: 'l8-sc3-write-formulas', defaultTier: 1 },
  { key: 'formula-spot-mistake-mcq', label: 'Diagnose common errors in chemical formulas', defaultSkillId: 'l8-sc3-interpret-diagnose', defaultTier: 2 },
];

export function normalizeSignedCharge(raw) {
  const cleaned = String(raw || '').trim().replace(/\u2212/g, '-').replace(/\s+/g, '');
  if (!cleaned) return null;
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

function normalizeTextToken(raw, caseSensitive = false) {
  const sub = {
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
    '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
    '⁻': '-', '−': '-', '–': '-', '—': '-', '⁺': '+',
  };
  let s = String(raw || '')
    .trim()
    .replace(/[₀₁₂₃₄₅₆₇₈₉⁻−–—⁺]/g, (ch) => sub[ch] || ch)
    .replace(/\s+/g, ' ')
    .replace(/(^|\s)([+-])\s+(\d)/g, '$1$2$3')
    .replace(/[.,;]+$/g, '')
    .trim();
  if (!caseSensitive) s = s.toLowerCase();
  return s;
}

function parseLeadingNum(raw) {
  const cleaned = normalizeTextToken(raw, false).replace(/,/g, '');
  const m = cleaned.match(/^([+-]?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function renderSymbolTemplate(pool, item, rng) {
  const el = pool[Math.floor(rng() * pool.length)];
  const cap = el.name.charAt(0).toUpperCase() + el.name.slice(1);
  const stimulus = {
    kind: 'data_table',
    title: 'Element Symbol Recall',
    headers: ['Element name', 'Chemical symbol'],
    rows: [[cap, { blank: true, label: '?' }]],
  };
  if (item?.kind === 'parametric_structured') {
    return {
      variantKey: `sym_${el.symbol}_struct`,
      renderedKind: 'structured',
      renderedPrompt: `Type the exact chemical symbol for ${el.name}. Pay careful attention to capitalisation.`,
      renderedOptions: [],
      stimulus,
      inputPlaceholder: 'Enter chemical symbol',
      inputHint: 'Use uppercase for the first letter and lowercase for any second letter.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: [el.symbol],
        caseSensitive: true,
        expectedDisplay: el.symbol,
        expectedSymbol: el.symbol,
        misconceptionId: el.hintMisconception,
      },
    };
  }
  const choices = seededShuffle(
    [
      { text: el.symbol, isCorrect: true, misconceptionId: null },
      ...el.wrong.map((w) => ({ text: w, isCorrect: false, misconceptionId: el.hintMisconception })),
    ],
    rng
  );
  return {
    variantKey: `sym_${el.symbol}_mcq`,
    renderedKind: 'mcq',
    renderedPrompt: `Which chemical symbol correctly represents the element ${el.name}?`,
    renderedOptions: choices.map((c) => c.text),
    stimulus,
    evalMeta: {
      mode: 'mcq',
      correctIndex: choices.findIndex((c) => c.isCorrect),
      optionMisconceptions: choices.map((c) => c.misconceptionId),
    },
  };
}

function renderParticleTemplate(pool, item, rng) {
  const scen = pool[Math.floor(rng() * pool.length)];
  if (item?.kind === 'parametric_structured') {
    return {
      variantKey: `particle_${scen.id}_struct`,
      renderedKind: 'structured',
      renderedPrompt: scen.prompt,
      renderedOptions: [],
      stimulus: scen.stimulus,
      inputPlaceholder: 'element, compound, or mixture',
      inputHint: 'Enter one category word based on the particle diagram above.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: scen.accepted,
        caseSensitive: false,
        expectedDisplay: scen.classification,
        misconceptionId:
          scen.classification === 'mixture'
            ? 'mixture-confused-with-compound'
            : scen.classification === 'compound'
              ? 'compound-confused-with-mixture'
              : 'element-confused-with-mixture',
      },
    };
  }
  const choices = seededShuffle(
    [
      { text: scen.mcqCorrect, isCorrect: true, misconceptionId: null },
      ...scen.distractors,
    ],
    rng
  );
  return {
    variantKey: `particle_${scen.id}_mcq`,
    renderedKind: 'mcq',
    renderedPrompt: 'Inspect the particle diagram above. Which classification best describes what is inside the container?',
    renderedOptions: choices.map((c) => c.text),
    stimulus: scen.stimulus,
    evalMeta: {
      mode: 'mcq',
      correctIndex: choices.findIndex((c) => c.isCorrect),
      optionMisconceptions: choices.map((c) => c.misconceptionId),
    },
  };
}

function renderParticleArrangementTemplate(pool, rng) {
  const scen = pool[Math.floor(rng() * pool.length)];
  const fields = [
    {
      key: 'arrangement',
      label: 'Structural arrangement',
      placeholder: 'Arrangement type',
      hint: 'Classify as single atoms, molecules, or lattice.',
      acceptedAnswers: scen.arrangementAccepted,
      caseSensitive: false,
      expectedDisplay: scen.arrangement,
    },
    {
      key: 'substance',
      label: 'Element or compound',
      placeholder: 'Element or compound',
      hint: 'State whether the diagram shows an element or a compound.',
      acceptedAnswers: scen.substanceAccepted,
      caseSensitive: false,
      expectedDisplay: scen.substance,
    },
  ];
  return {
    variantKey: `arr_${scen.id}`,
    renderedKind: 'multi_blank',
    renderedPrompt:
      'Examine the particle diagram above. Classify its structural arrangement (single atoms, molecules, or lattice) and identify whether it represents an element or a compound.',
    renderedOptions: [],
    stimulus: scen.stimulus,
    fields,
    evalMeta: {
      mode: 'multi_blank',
      fields,
      expectedDisplay: `${scen.arrangement} · ${scen.substance}`,
      misconceptionId: 'lattice-vs-molecule-confusion',
    },
  };
}

function renderShellTemplate(pool, item, rng) {
  const atom = pool[Math.floor(rng() * pool.length)];
  const stimulus = {
    kind: 'periodic_snippet',
    title: 'Periodic Table Reference (Periods 1–4)',
    highlightSymbols: [atom.symbol],
    caption: `Highlighted: ${atom.name.charAt(0).toUpperCase() + atom.name.slice(1)} (${atom.symbol}, Z = ${atom.z}).`,
  };
  if (item?.kind === 'parametric_structured') {
    return {
      variantKey: `shell_${atom.symbol}_struct`,
      renderedKind: 'structured',
      renderedPrompt: `A neutral ${atom.name} (${atom.symbol}) atom has atomic number Z = ${atom.z}. Write its electron shell arrangement from innermost shell to outermost shell.`,
      renderedOptions: [],
      stimulus,
      inputPlaceholder: 'Inner to outer shell counts',
      inputHint: 'Separate shell numbers with commas (innermost shell first).',
      evalMeta: {
        mode: 'shell-config',
        expectedShells: atom.shells,
        expectedDisplay: atom.shells,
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
    renderedPrompt: `A neutral ${atom.name} (${atom.symbol}) atom has atomic number Z = ${atom.z}. What is its electron shell arrangement from innermost to outermost shell?`,
    renderedOptions: choices.map((c) => c.text),
    stimulus,
    evalMeta: {
      mode: 'mcq',
      correctIndex: choices.findIndex((c) => c.isCorrect),
      optionMisconceptions: choices.map((c) => c.misconceptionId),
    },
  };
}

function pickParametricVariant(templateKey, item, rng) {
  if (templateKey === 'ion-loss-1e') {
    const el = GROUP1_METALS[Math.floor(rng() * GROUP1_METALS.length)];
    const electrons = el.z - 1;
    const cap = el.name.charAt(0).toUpperCase() + el.name.slice(1);
    const stimulus = {
      kind: 'data_table',
      title: `${cap} Ion Particle Count`,
      headers: ['Particle', 'Count in ion'],
      numericCols: [1],
      rows: [
        ['Protons (+)', String(el.z)],
        ['Electrons (−)', String(electrons)],
        ['Net ion charge', { blank: true, label: '?' }],
      ],
    };
    if (item?.kind === 'parametric_structured') {
      return {
        variantKey: `${el.symbol}_+1_struct`,
        renderedKind: 'structured',
        renderedPrompt: `A ${el.name} (${el.symbol}) atom loses 1 outer electron to form an ion, leaving the particle counts shown in the table above. Enter the net charge of this ion.`,
        renderedOptions: [],
        stimulus,
        inputPlaceholder: 'Sign and whole number',
        inputHint: 'Include the + or − sign together with the number.',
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
        { text: '0', isCorrect: false, misconceptionId: 'ion-zero-charge-confusion' },
      ],
      rng
    );
    return {
      variantKey: `${el.symbol}_+1_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${cap} (${el.symbol}) loses 1 electron to form the ion summarised in the table above. What is the net charge on the ${el.name} ion?`,
      renderedOptions: choices.map((c) => c.text),
      stimulus,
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
    const stimulus = {
      kind: 'data_table',
      title: `${cap} Ion Particle Count`,
      headers: ['Particle', 'Count in ion'],
      numericCols: [1],
      rows: [
        ['Protons (+)', String(el.z)],
        ['Electrons (−)', String(electrons)],
        ['Net ion charge', { blank: true, label: '?' }],
      ],
    };
    if (item?.kind === 'parametric_structured') {
      return {
        variantKey: `${el.symbol}_+2_struct`,
        renderedKind: 'structured',
        renderedPrompt: `A ${el.name} (${el.symbol}) atom loses 2 outer electrons to form an ion, leaving the particle counts shown in the table above. Enter the net charge of this ion.`,
        renderedOptions: [],
        stimulus,
        inputPlaceholder: 'Sign and whole number',
        inputHint: 'Include the + or − sign together with the number.',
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
      renderedPrompt: `${cap} (${el.symbol}) loses 2 outer-shell electrons to form the ion summarised in the table above. What is the net charge on the ${el.name} ion?`,
      renderedOptions: choices.map((c) => c.text),
      stimulus,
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
    const stimulus = {
      kind: 'data_table',
      title: `${el.ionName.charAt(0).toUpperCase() + el.ionName.slice(1)} Ion Particle Count`,
      headers: ['Particle', 'Count in ion'],
      numericCols: [1],
      rows: [
        ['Protons (+)', String(el.z)],
        ['Electrons (−)', String(electrons)],
        ['Net ion charge', { blank: true, label: '?' }],
      ],
    };
    if (item?.kind === 'parametric_structured') {
      return {
        variantKey: `${el.symbol}_-1_struct`,
        renderedKind: 'structured',
        renderedPrompt: `A ${el.name} (${el.symbol}) atom gains 1 electron to form a ${el.ionName} ion with the particle counts shown in the table above. Enter the net charge of this ion.`,
        renderedOptions: [],
        stimulus,
        inputPlaceholder: 'Sign and whole number',
        inputHint: 'Include the + or − sign together with the number.',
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
        { text: '0', isCorrect: false, misconceptionId: 'ion-zero-charge-confusion' },
      ],
      rng
    );
    return {
      variantKey: `${el.symbol}_-1_mcq`,
      renderedKind: 'mcq',
      renderedPrompt: `${cap} (${el.symbol}) gains 1 electron to complete its outer shell as shown in the table above. What is the net charge of a ${el.ionName} ion?`,
      renderedOptions: choices.map((c) => c.text),
      stimulus,
      evalMeta: {
        mode: 'mcq',
        correctIndex: choices.findIndex((c) => c.isCorrect),
        optionMisconceptions: choices.map((c) => c.misconceptionId),
      },
    };
  }

  if (templateKey === 'shell-config-basic') {
    return renderShellTemplate(SHELL_ATOMS_BASIC, item, rng);
  }
  if (templateKey === 'shell-config-fourth-shell') {
    return renderShellTemplate(SHELL_ATOMS_FOURTH, item, rng);
  }
  if (templateKey === 'shell-config-20') {
    const pool = item?.tier >= 2 ? SHELL_ATOMS.filter((a) => a.z >= 11) : SHELL_ATOMS;
    return renderShellTemplate(pool, item, rng);
  }

  if (templateKey === 'element-symbol-standard') {
    return renderSymbolTemplate(STANDARD_SYMBOLS, item, rng);
  }
  if (templateKey === 'element-symbol-latin') {
    return renderSymbolTemplate(LATIN_SYMBOLS, item, rng);
  }
  if (templateKey === 'element-symbol-20') {
    return renderSymbolTemplate(FIRST_20_SYMBOLS, item, rng);
  }

  if (
    templateKey === 'formula-subscripts' ||
    templateKey === 'formula-subscripts-explicit' ||
    templateKey === 'formula-subscripts-implicit'
  ) {
    const pool =
      templateKey === 'formula-subscripts-explicit'
        ? FORMULA_SUBSCRIPT_EXPLICIT_CASES
        : templateKey === 'formula-subscripts-implicit'
          ? FORMULA_SUBSCRIPT_IMPLICIT_CASES
          : FORMULA_SUBSCRIPT_CASES;
    const c = pool[Math.floor(rng() * pool.length)];
    const stimulus = {
      kind: 'data_table',
      title: 'Chemical Formula Subscript Check',
      headers: ['Substance', 'Chemical formula', 'Target atom'],
      rows: [[c.name.charAt(0).toUpperCase() + c.name.slice(1), c.formula, c.targetName]],
    };
    return {
      variantKey: `formula_sub_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Look at the chemical formula in the table above. How many ${c.targetName} atoms are in one unit of ${c.formula}?`,
      renderedOptions: [],
      stimulus,
      inputPlaceholder: 'Whole number',
      inputHint:
        templateKey === 'formula-subscripts-implicit'
          ? 'If no digit appears directly after an element symbol, there is 1 atom of that element.'
          : 'Check the subscript printed directly after that element symbol in the formula.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: c.words,
        numericAnswer: c.count,
        numericTolerance: 0,
        caseSensitive: false,
        expectedDisplay: String(c.count),
        misconceptionId: 'formula-subscript-misread',
        explanation: c.exp,
      },
    };
  }

  if (templateKey === 'particle-classify-element') {
    return renderParticleTemplate(PARTICLE_ELEMENT_SCENARIOS, item, rng);
  }
  if (templateKey === 'particle-classify-compound') {
    return renderParticleTemplate(PARTICLE_COMPOUND_SCENARIOS, item, rng);
  }
  if (templateKey === 'particle-classify-mixture') {
    return renderParticleTemplate(PARTICLE_MIXTURE_SCENARIOS, item, rng);
  }
  if (templateKey === 'particle-arrangement-lattice') {
    return renderParticleArrangementTemplate(LATTICE_ARRANGEMENT_SCENARIOS, rng);
  }
  if (templateKey === 'particle-arrangement-molecules') {
    return renderParticleArrangementTemplate(MOLECULE_ARRANGEMENT_SCENARIOS, rng);
  }
  if (templateKey === 'particle-arrangement-single-atoms') {
    return renderParticleArrangementTemplate(SINGLE_ATOM_ARRANGEMENT_SCENARIOS, rng);
  }
  if (templateKey === 'mixture-classification') {
    return renderParticleTemplate(PARTICLE_SCENARIOS, item, rng);
  }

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

    // Symmetrical MCQ formatting — zero parenthetical giveaways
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

    // Symmetrical MCQ formatting — zero parenthetical giveaways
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

  if (templateKey === 'ionic-formula-blank') {
    const c = IONIC_FORMULA_CASES[Math.floor(rng() * IONIC_FORMULA_CASES.length)];
    const stimulus = {
      kind: 'data_table',
      title: 'Ions Forming a Neutral Compound',
      headers: ['Ion role', 'Ion symbol', 'Charge'],
      numericCols: [2],
      rows: [
        ['Cation (+)', c.cationFormula, c.cationCharge],
        ['Anion (−)', c.anionFormula, c.anionCharge],
        ['Neutral formula', { blank: true, label: '?' }, '0'],
      ],
    };
    return {
      variantKey: `ionic_${c.accepted[0]}`,
      renderedKind: 'structured',
      renderedPrompt: `Write the simplest neutral chemical formula formed between the ${c.cationName.toLowerCase()} and ${c.anionName.toLowerCase()} ions shown in the table above. Plain keyboard numbers are accepted as subscripts.`,
      renderedOptions: [],
      stimulus,
      inputPlaceholder: 'Type formula with plain digits (no subscripts needed)',
      inputHint: 'Plain numbers like Li2S are accepted as subscripts; match element symbol capitalisation exactly.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: c.accepted,
        caseSensitive: true,
        expectedDisplay: c.display,
        misconceptionId: 'wrong-group-valence-count',
      },
    };
  }

  if (templateKey === 'periodic-radius-same-period') {
    const c = RADIUS_PERIOD_CASES[Math.floor(rng() * RADIUS_PERIOD_CASES.length)];
    return {
      variantKey: `rad_period_${c.key}`,
      renderedKind: 'written',
      renderedPrompt: `Use Periodic Table position (highlighted above) to predict which neutral atom has the larger atomic radius: ${c.aName} (${c.aSym}, Z = ${c.aZ}) or ${c.bName} (${c.bSym}, Z = ${c.bZ}). Explain your reasoning using electron shells and nuclear attraction.`,
      renderedOptions: [],
      stimulus: {
        kind: 'periodic_snippet',
        title: `Period ${c.period} Comparison`,
        highlightSymbols: [c.aSym, c.bSym],
        caption: `Highlighted: ${c.aName} (${c.aSym}, Z = ${c.aZ}) and ${c.bName} (${c.bSym}, Z = ${c.bZ}) in Period ${c.period}.`,
      },
      maxMarks: 2,
      markingGuide: `1 mark: Correctly predicts ${c.larger} has the larger atomic radius than ${c.smaller}. 1 mark: Both atoms sit in Period ${c.period} (${c.shells} occupied electron shells), so ${c.bName}'s higher proton number (${c.bZ} vs. ${c.aZ}) exerts a stronger electrostatic pull on the outer shell, drawing it closer.`,
      evalMeta: { mode: 'written' },
    };
  }

  if (templateKey === 'periodic-radius-same-group') {
    const c = RADIUS_GROUP_CASES[Math.floor(rng() * RADIUS_GROUP_CASES.length)];
    return {
      variantKey: `rad_group_${c.key}`,
      renderedKind: 'written',
      renderedPrompt: `Use Periodic Table position (highlighted above) to predict which neutral atom has the larger atomic radius: ${c.aName} (${c.aSym}, Z = ${c.aZ}) or ${c.bName} (${c.bSym}, Z = ${c.bZ}). Explain your reasoning using occupied electron shells.`,
      renderedOptions: [],
      stimulus: {
        kind: 'periodic_snippet',
        title: `Group ${c.group} Comparison`,
        highlightSymbols: [c.aSym, c.bSym],
        caption: `Highlighted: ${c.aName} (${c.aSym}, Z = ${c.aZ}) and ${c.bName} (${c.bSym}, Z = ${c.bZ}) in Group ${c.group}.`,
      },
      maxMarks: 2,
      markingGuide: `1 mark: Correctly predicts ${c.larger} has the larger atomic radius than ${c.smaller}. 1 mark: ${c.bName} sits lower in Group ${c.group} and has more occupied electron shells (${c.bShells} shells vs. ${c.aShells}), placing its outer electrons further from the nucleus with more inner-shell shielding.`,
      evalMeta: { mode: 'written' },
    };
  }

  if (templateKey === 'formula-element-atom-counts') {
    const cases = [
      { key: 'h2o', name: 'Water', formula: 'H₂O', elements: 2, totalAtoms: 3 },
      { key: 'co2', name: 'Carbon dioxide', formula: 'CO₂', elements: 2, totalAtoms: 3 },
      { key: 'nh3', name: 'Ammonia', formula: 'NH₃', elements: 2, totalAtoms: 4 },
      { key: 'ch4', name: 'Methane', formula: 'CH₄', elements: 2, totalAtoms: 5 },
      { key: 'na2co3', name: 'Sodium carbonate', formula: 'Na₂CO₃', elements: 3, totalAtoms: 6 },
      { key: 'c6h12o6', name: 'Glucose', formula: 'C₆H₁₂O₆', elements: 3, totalAtoms: 24 },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    const fields = [
      {
        key: 'elements',
        label: 'Different elements',
        placeholder: 'Whole number',
        numericAnswer: c.elements,
        numericTolerance: 0,
        acceptedAnswers: [String(c.elements)],
        expectedDisplay: String(c.elements),
      },
      {
        key: 'totalAtoms',
        label: 'Total atoms in one unit',
        placeholder: 'Whole number',
        numericAnswer: c.totalAtoms,
        numericTolerance: 0,
        acceptedAnswers: [String(c.totalAtoms)],
        expectedDisplay: String(c.totalAtoms),
      },
    ];
    return {
      variantKey: `formula_counts_${c.key}`,
      renderedKind: 'multi_blank',
      renderedPrompt: `Examine the chemical formula in the table above. Count how many different chemical elements are present and the total number of atoms in one formula unit of ${c.formula}.`,
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: `${c.name} Formula Breakdown`,
        headers: ['Substance', 'Chemical formula', 'Different elements', 'Total atoms'],
        numericCols: [2, 3],
        rows: [[c.name, c.formula, { blank: true, key: 'elements', label: '?' }, { blank: true, key: 'totalAtoms', label: '?' }]],
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `${c.elements} elements, ${c.totalAtoms} total atoms`,
        misconceptionId: 'formula-subscript-misread',
      },
    };
  }

  if (
    templateKey === 'particle-unfamiliar-written' ||
    templateKey === 'particle-unfamiliar-element-written' ||
    templateKey === 'particle-unfamiliar-compound-written' ||
    templateKey === 'particle-unfamiliar-mixture-written'
  ) {
    const elementScenarios = [
      {
        key: 'monatomic_q',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a pure element.' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: All particles in the container are identical (single type of atom Q, so it is pure). 1 mark: Only one atom type appears with no second atom type bonded, so it is an element.' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample E1 — Particle Box',
          ariaLabel: 'Particle box showing six identical isolated blue spheres labelled Q',
          species: [{ id: 'q', label: 'Atom type Q', color: 'blue', radius: 11.5 }],
          particles: [
            { x: 68, y: 50, atoms: [{ species: 'q', dx: 0, dy: 0 }] },
            { x: 176, y: 46, atoms: [{ species: 'q', dx: 0, dy: 0 }] },
            { x: 286, y: 56, atoms: [{ species: 'q', dx: 0, dy: 0 }] },
            { x: 104, y: 122, atoms: [{ species: 'q', dx: 0, dy: 0 }] },
            { x: 212, y: 118, atoms: [{ species: 'q', dx: 0, dy: 0 }] },
            { x: 304, y: 128, atoms: [{ species: 'q', dx: 0, dy: 0 }] },
          ],
        },
      },
      {
        key: 'diatomic_r2',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a pure element (molecular element).' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: Every molecule pair in the box is identical (pure substance, not a mixture). 1 mark: Each bonded pair joins two atoms of the same atom type R (not different elements), so it is an element.' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample E2 — Particle Box',
          ariaLabel: 'Particle box showing five identical pairs of bonded teal spheres labelled R',
          species: [{ id: 'r', label: 'Atom type R', color: 'teal', radius: 10.5 }],
          particles: [
            { x: 76, y: 52, atoms: [{ species: 'r', dx: -10, dy: -2 }, { species: 'r', dx: 10, dy: 2 }], bonds: [[0, 1]] },
            { x: 192, y: 48, atoms: [{ species: 'r', dx: -9, dy: 5 }, { species: 'r', dx: 9, dy: -5 }], bonds: [[0, 1]] },
            { x: 292, y: 62, atoms: [{ species: 'r', dx: -8, dy: -7 }, { species: 'r', dx: 8, dy: 7 }], bonds: [[0, 1]] },
            { x: 116, y: 126, atoms: [{ species: 'r', dx: -10, dy: 0 }, { species: 'r', dx: 10, dy: 0 }], bonds: [[0, 1]] },
            { x: 252, y: 124, atoms: [{ species: 'r', dx: -9, dy: 6 }, { species: 'r', dx: 9, dy: -6 }], bonds: [[0, 1]] },
          ],
        },
      },
      {
        key: 'lattice_w',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a pure element.' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: All spheres belong to one continuous uniform grid/lattice (pure substance). 1 mark: Only one colour/type of atom (W) is present throughout the lattice, confirming an element.' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample E3 — Particle Box',
          ariaLabel: 'Particle box showing a regular 4 by 3 grid of identical amber spheres labelled W bonded to neighbours',
          species: [{ id: 'w', label: 'Atom type W', color: 'amber', radius: 10.5 }],
          particles: [
            {
              x: 180,
              y: 88,
              atoms: [
                { species: 'w', dx: -45, dy: -30 }, { species: 'w', dx: -15, dy: -30 }, { species: 'w', dx: 15, dy: -30 }, { species: 'w', dx: 45, dy: -30 },
                { species: 'w', dx: -45, dy: 0 }, { species: 'w', dx: -15, dy: 0 }, { species: 'w', dx: 15, dy: 0 }, { species: 'w', dx: 45, dy: 0 },
                { species: 'w', dx: -45, dy: 30 }, { species: 'w', dx: -15, dy: 30 }, { species: 'w', dx: 15, dy: 30 }, { species: 'w', dx: 45, dy: 30 },
              ],
              bonds: [
                [0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7], [8, 9], [9, 10], [10, 11],
                [0, 4], [4, 8], [1, 5], [5, 9], [2, 6], [6, 10], [3, 7], [7, 11],
              ],
            },
          ],
        },
      },
    ];

    const compoundScenarios = [
      {
        key: 'xy3_pure_compound',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a pure compound.' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: Every molecule unit in the box has the exact same composition, so it is pure (not a mixture). 1 mark: Two different atom types (M and Q) are chemically bonded inside every molecule, proving it is a compound.' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample C1 — Particle Box',
          ariaLabel: 'Particle box showing four identical four-atom molecules each with one amber M atom bonded to three red Q atoms',
          species: [
            { id: 'm', label: 'Atom type M', color: 'amber', radius: 11 },
            { id: 'q', label: 'Atom type Q', color: 'red', radius: 8.5 },
          ],
          particles: [
            { x: 84, y: 56, atoms: [{ species: 'm', dx: 0, dy: 0 }, { species: 'q', dx: 0, dy: -16 }, { species: 'q', dx: -14, dy: 11 }, { species: 'q', dx: 14, dy: 11 }], bonds: [[0, 1], [0, 2], [0, 3]] },
            { x: 224, y: 54, atoms: [{ species: 'm', dx: 0, dy: 0 }, { species: 'q', dx: 0, dy: -16 }, { species: 'q', dx: -14, dy: 11 }, { species: 'q', dx: 14, dy: 11 }], bonds: [[0, 1], [0, 2], [0, 3]] },
            { x: 116, y: 124, atoms: [{ species: 'm', dx: 0, dy: 0 }, { species: 'q', dx: 0, dy: -16 }, { species: 'q', dx: -14, dy: 11 }, { species: 'q', dx: 14, dy: 11 }], bonds: [[0, 1], [0, 2], [0, 3]] },
            { x: 274, y: 124, atoms: [{ species: 'm', dx: 0, dy: 0 }, { species: 'q', dx: 0, dy: -16 }, { species: 'q', dx: -14, dy: 11 }, { species: 'q', dx: 14, dy: 11 }], bonds: [[0, 1], [0, 2], [0, 3]] },
          ],
        },
      },
      {
        key: 'ab4_pure_compound',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a pure compound.' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: All molecules in the container are identical (pure substance). 1 mark: Each molecule has two different atom types (J bonded to four K atoms), proving it is a compound.' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample C2 — Particle Box',
          ariaLabel: 'Particle box showing four identical five-atom molecules each with one dark J atom bonded to four green K atoms',
          species: [
            { id: 'j', label: 'Atom type J', color: 'slate', radius: 11 },
            { id: 'k', label: 'Atom type K', color: 'green', radius: 7.5 },
          ],
          particles: [
            { x: 84, y: 54, atoms: [{ species: 'j', dx: 0, dy: 0 }, { species: 'k', dx: 0, dy: -16 }, { species: 'k', dx: 0, dy: 16 }, { species: 'k', dx: -16, dy: 0 }, { species: 'k', dx: 16, dy: 0 }], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
            { x: 244, y: 54, atoms: [{ species: 'j', dx: 0, dy: 0 }, { species: 'k', dx: 0, dy: -16 }, { species: 'k', dx: 0, dy: 16 }, { species: 'k', dx: -16, dy: 0 }, { species: 'k', dx: 16, dy: 0 }], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
            { x: 112, y: 124, atoms: [{ species: 'j', dx: 0, dy: 0 }, { species: 'k', dx: 0, dy: -16 }, { species: 'k', dx: 0, dy: 16 }, { species: 'k', dx: -16, dy: 0 }, { species: 'k', dx: 16, dy: 0 }], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
            { x: 274, y: 124, atoms: [{ species: 'j', dx: 0, dy: 0 }, { species: 'k', dx: 0, dy: -16 }, { species: 'k', dx: 0, dy: 16 }, { species: 'k', dx: -16, dy: 0 }, { species: 'k', dx: 16, dy: 0 }], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
          ],
        },
      },
      {
        key: 'ef_lattice_compound',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a pure compound (repeating lattice).' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: Every particle forms part of one repeating bonded 1:1 lattice without separate unbonded impurities (pure). 1 mark: Two different atom/ion types (D and E) alternate and bond in a fixed ratio throughout the lattice (compound).' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample C3 — Particle Box',
          ariaLabel: 'Particle box showing a continuous alternating 4 by 3 lattice of blue D spheres and purple E spheres bonded in a 1 to 1 grid',
          species: [
            { id: 'd', label: 'Atom type D', color: 'blue', radius: 10 },
            { id: 'e', label: 'Atom type E', color: 'purple', radius: 11 },
          ],
          particles: [
            {
              x: 180,
              y: 88,
              atoms: [
                { species: 'd', dx: -45, dy: -30 }, { species: 'e', dx: -15, dy: -30 }, { species: 'd', dx: 15, dy: -30 }, { species: 'e', dx: 45, dy: -30 },
                { species: 'e', dx: -45, dy: 0 }, { species: 'd', dx: -15, dy: 0 }, { species: 'e', dx: 15, dy: 0 }, { species: 'd', dx: 45, dy: 0 },
                { species: 'd', dx: -45, dy: 30 }, { species: 'e', dx: -15, dy: 30 }, { species: 'd', dx: 15, dy: 30 }, { species: 'e', dx: 45, dy: 30 },
              ],
              bonds: [
                [0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7], [8, 9], [9, 10], [10, 11],
                [0, 4], [4, 8], [1, 5], [5, 9], [2, 6], [6, 10], [3, 7], [7, 11],
              ],
            },
          ],
        },
      },
    ];

    const mixtureScenarios = [
      {
        key: 'xw2_z_mix',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a mixture (of a compound and an element).' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: Two different particle types sit side by side with no chemical bonds connecting them (proving a mixture). 1 mark: Describes both components accurately (triatomic X–W₂ molecules contain different atoms; isolated Z spheres are single atoms).' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample M1 — Particle Box',
          ariaLabel: 'Particle box containing three bent triatomic molecules of green X bonded to two white W atoms, plus three isolated purple Z spheres',
          species: [
            { id: 'x', label: 'Atom type X', color: 'green', radius: 11 },
            { id: 'w', label: 'Atom type W', color: 'white', radius: 7.5 },
            { id: 'z', label: 'Atom type Z', color: 'purple', radius: 10 },
          ],
          particles: [
            { x: 78, y: 52, atoms: [{ species: 'x', dx: 0, dy: 0 }, { species: 'w', dx: -13, dy: 10 }, { species: 'w', dx: 13, dy: 10 }], bonds: [[0, 1], [0, 2]] },
            { x: 204, y: 54, atoms: [{ species: 'z', dx: 0, dy: 0 }] },
            { x: 300, y: 56, atoms: [{ species: 'x', dx: 0, dy: 0 }, { species: 'w', dx: -13, dy: -10 }, { species: 'w', dx: 13, dy: -10 }], bonds: [[0, 1], [0, 2]] },
            { x: 96, y: 126, atoms: [{ species: 'z', dx: 0, dy: 0 }] },
            { x: 202, y: 124, atoms: [{ species: 'x', dx: 0, dy: 0 }, { species: 'w', dx: -13, dy: 10 }, { species: 'w', dx: 13, dy: 10 }], bonds: [[0, 1], [0, 2]] },
            { x: 298, y: 122, atoms: [{ species: 'z', dx: 0, dy: 0 }] },
          ],
        },
      },
      {
        key: 'two_elements_mix',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a mixture (of two elements).' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: Two distinct particle types are physically mixed without bonds between them (mixture). 1 mark: Identifies the teal diatomic pairs and the unbonded amber spheres as two separate elements.' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample M2 — Particle Box',
          ariaLabel: 'Particle box containing three teal diatomic pairs and three unbonded amber single spheres',
          species: [
            { id: 't', label: 'Atom type T', color: 'teal', radius: 10 },
            { id: 'a', label: 'Atom type R', color: 'amber', radius: 11 },
          ],
          particles: [
            { x: 74, y: 52, atoms: [{ species: 't', dx: -10, dy: 0 }, { species: 't', dx: 10, dy: 0 }], bonds: [[0, 1]] },
            { x: 196, y: 50, atoms: [{ species: 'a', dx: 0, dy: 0 }] },
            { x: 294, y: 60, atoms: [{ species: 't', dx: -8, dy: -7 }, { species: 't', dx: 8, dy: 7 }], bonds: [[0, 1]] },
            { x: 88, y: 124, atoms: [{ species: 'a', dx: 0, dy: 0 }] },
            { x: 202, y: 126, atoms: [{ species: 't', dx: -10, dy: 3 }, { species: 't', dx: 10, dy: -3 }], bonds: [[0, 1]] },
            { x: 302, y: 122, atoms: [{ species: 'a', dx: 0, dy: 0 }] },
          ],
        },
      },
      {
        key: 'p_qr3_mix',
        parts: [
          { label: 'a', prompt: 'Classify this unfamiliar sample as a pure element, a pure compound, or a mixture.', maxMarks: 1, markingGuide: '1 mark: Correctly classifies the sample as a mixture.' },
          { label: 'b', prompt: 'Justify your classification using at least two visible features from the particle diagram.', maxMarks: 2, markingGuide: '1 mark: Two different kinds of unbonded particles coexist in the same container (mixture). 1 mark: Notes both unbonded red P spheres and four-atom Q–R₃ compound molecules remain separate.' },
        ],
        stimulus: {
          kind: 'particle_box',
          title: 'Unfamiliar Sample M3 — Particle Box',
          ariaLabel: 'Particle box containing two four-atom Q-R3 molecules mixed with three unbonded red P spheres',
          species: [
            { id: 'p', label: 'Atom type P', color: 'red', radius: 10 },
            { id: 'q', label: 'Atom type Q', color: 'slate', radius: 10.5 },
            { id: 'r', label: 'Atom type R', color: 'white', radius: 7 },
          ],
          particles: [
            { x: 70, y: 52, atoms: [{ species: 'p', dx: 0, dy: 0 }] },
            { x: 184, y: 56, atoms: [{ species: 'q', dx: 0, dy: 0 }, { species: 'r', dx: 0, dy: -15 }, { species: 'r', dx: -13, dy: 10 }, { species: 'r', dx: 13, dy: 10 }], bonds: [[0, 1], [0, 2], [0, 3]] },
            { x: 300, y: 54, atoms: [{ species: 'p', dx: 0, dy: 0 }] },
            { x: 112, y: 126, atoms: [{ species: 'q', dx: 0, dy: 0 }, { species: 'r', dx: 0, dy: -15 }, { species: 'r', dx: -13, dy: 10 }, { species: 'r', dx: 13, dy: 10 }], bonds: [[0, 1], [0, 2], [0, 3]] },
            { x: 266, y: 124, atoms: [{ species: 'p', dx: 0, dy: 0 }] },
          ],
        },
      },
    ];

    const pool =
      templateKey === 'particle-unfamiliar-element-written'
        ? elementScenarios
        : templateKey === 'particle-unfamiliar-compound-written'
          ? compoundScenarios
          : templateKey === 'particle-unfamiliar-mixture-written'
            ? mixtureScenarios
            : [...elementScenarios, ...compoundScenarios, ...mixtureScenarios];
    const s = pool[Math.floor(rng() * pool.length)];
    return {
      variantKey: `unfam_written_${s.key}`,
      renderedKind: 'written',
      renderedPrompt: 'Examine the unfamiliar particle diagram above and answer both parts.',
      renderedOptions: [],
      stimulus: s.stimulus,
      maxMarks: 3,
      parts: s.parts,
      markingGuide: s.parts.map((p) => `(${p.label}) [${p.maxMarks}m] ${p.markingGuide}`).join(' '),
      evalMeta: { mode: 'written' },
    };
  }

  if (templateKey === 'element-symbol-to-name') {
    const pool = [
      { symbol: 'S', z: 16, accepted: ['sulfur', 'sulphur'], display: 'Sulfur', misconceptionId: 'symbol-near-match' },
      { symbol: 'Si', z: 14, accepted: ['silicon'], display: 'Silicon', misconceptionId: 'symbol-near-match' },
      { symbol: 'Na', z: 11, accepted: ['sodium'], display: 'Sodium', misconceptionId: 'symbol-latin-confusion' },
      { symbol: 'K', z: 19, accepted: ['potassium'], display: 'Potassium', misconceptionId: 'symbol-latin-confusion' },
      { symbol: 'P', z: 15, accepted: ['phosphorus'], display: 'Phosphorus', misconceptionId: 'symbol-near-match' },
      { symbol: 'Mg', z: 12, accepted: ['magnesium'], display: 'Magnesium', misconceptionId: 'symbol-near-match' },
      { symbol: 'Ca', z: 20, accepted: ['calcium'], display: 'Calcium', misconceptionId: 'symbol-near-match' },
      { symbol: 'Cl', z: 17, accepted: ['chlorine'], display: 'Chlorine', misconceptionId: 'symbol-near-match' },
      { symbol: 'C', z: 6, accepted: ['carbon'], display: 'Carbon', misconceptionId: 'symbol-near-match' },
      { symbol: 'N', z: 7, accepted: ['nitrogen'], display: 'Nitrogen', misconceptionId: 'symbol-near-match' },
      { symbol: 'F', z: 9, accepted: ['fluorine'], display: 'Fluorine', misconceptionId: 'symbol-near-match' },
      { symbol: 'Ar', z: 18, accepted: ['argon'], display: 'Argon', misconceptionId: 'symbol-near-match' },
    ];
    const el = pool[Math.floor(rng() * pool.length)];
    return {
      variantKey: `sym2name_${el.symbol}`,
      renderedKind: 'structured',
      renderedPrompt: `Refer to the element table above. Type the full English name of the element with symbol ${el.symbol}.`,
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: 'Symbol to Element Name Recall',
        headers: ['Chemical symbol', 'Atomic number (Z)', 'Element name'],
        numericCols: [1],
        rows: [[el.symbol, String(el.z), { blank: true, label: '?' }]],
      },
      inputPlaceholder: 'Full element name',
      inputHint: 'Enter the full English element name.',
      evalMeta: {
        mode: 'short-text',
        acceptedAnswers: el.accepted,
        caseSensitive: false,
        expectedDisplay: el.display,
        misconceptionId: el.misconceptionId,
      },
    };
  }

  if (
    templateKey === 'atom-ion-pne-counts' ||
    templateKey === 'atom-ion-pne-plus1' ||
    templateKey === 'atom-ion-pne-plus2' ||
    templateKey === 'atom-ion-pne-minus1' ||
    templateKey === 'atom-ion-pne-minus2'
  ) {
    const plus1Cases = [
      { key: 'li_plus', sym: 'Li⁺', a: 7, z: 3, chargeLabel: '+1', p: 3, n: 4, e: 2, wrongSignE: 4, misc: 'electron-loss-negative-sign' },
      { key: 'na_plus', sym: 'Na⁺', a: 23, z: 11, chargeLabel: '+1', p: 11, n: 12, e: 10, wrongSignE: 12, misc: 'electron-loss-negative-sign' },
      { key: 'k_plus', sym: 'K⁺', a: 39, z: 19, chargeLabel: '+1', p: 19, n: 20, e: 18, wrongSignE: 20, misc: 'electron-loss-negative-sign' },
    ];
    const plus2Cases = [
      { key: 'be_2plus', sym: 'Be²⁺', a: 9, z: 4, chargeLabel: '+2', p: 4, n: 5, e: 2, wrongSignE: 6, misc: 'electron-loss-negative-sign' },
      { key: 'mg_2plus', sym: 'Mg²⁺', a: 24, z: 12, chargeLabel: '+2', p: 12, n: 12, e: 10, wrongSignE: 14, misc: 'electron-loss-negative-sign' },
      { key: 'ca_2plus', sym: 'Ca²⁺', a: 40, z: 20, chargeLabel: '+2', p: 20, n: 20, e: 18, wrongSignE: 22, misc: 'electron-loss-negative-sign' },
    ];
    const minus1Cases = [
      { key: 'f_minus', sym: 'F⁻', a: 19, z: 9, chargeLabel: '−1', p: 9, n: 10, e: 10, wrongSignE: 8, misc: 'electron-gain-positive-sign' },
      { key: 'cl_minus', sym: 'Cl⁻', a: 35, z: 17, chargeLabel: '−1', p: 17, n: 18, e: 18, wrongSignE: 16, misc: 'electron-gain-positive-sign' },
      { key: 'br_minus', sym: 'Br⁻', a: 79, z: 35, chargeLabel: '−1', p: 35, n: 44, e: 36, wrongSignE: 34, misc: 'electron-gain-positive-sign' },
    ];
    const minus2Cases = [
      { key: 'o_2minus', sym: 'O²⁻', a: 16, z: 8, chargeLabel: '−2', p: 8, n: 8, e: 10, wrongSignE: 6, misc: 'electron-gain-positive-sign' },
      { key: 's_2minus', sym: 'S²⁻', a: 32, z: 16, chargeLabel: '−2', p: 16, n: 16, e: 18, wrongSignE: 14, misc: 'electron-gain-positive-sign' },
      { key: 'se_2minus', sym: 'Se²⁻', a: 79, z: 34, chargeLabel: '−2', p: 34, n: 45, e: 36, wrongSignE: 32, misc: 'electron-gain-positive-sign' },
    ];
    const neutralCases = [
      { key: 'na_neutral', sym: 'Na', a: 23, z: 11, chargeLabel: '0 (neutral)', p: 11, n: 12, e: 11, wrongSignE: 12, misc: 'ion-zero-charge-confusion' },
      { key: 'c14_neutral', sym: 'C', a: 14, z: 6, chargeLabel: '0 (neutral)', p: 6, n: 8, e: 6, wrongSignE: 8, misc: 'ion-zero-charge-confusion' },
    ];
    const pool =
      templateKey === 'atom-ion-pne-plus1'
        ? plus1Cases
        : templateKey === 'atom-ion-pne-plus2'
          ? plus2Cases
          : templateKey === 'atom-ion-pne-minus1'
            ? minus1Cases
            : templateKey === 'atom-ion-pne-minus2'
              ? minus2Cases
              : [...plus1Cases.slice(1, 2), ...plus2Cases.slice(2, 3), ...minus1Cases.slice(1, 2), ...minus2Cases.slice(0, 1), ...neutralCases];
    const c = pool[Math.floor(rng() * pool.length)];

    if (item?.kind === 'parametric_mcq') {
      const choices = seededShuffle(
        [
          { text: `p = ${c.p}, n = ${c.n}, e = ${c.e}`, isCorrect: true, misconceptionId: null },
          { text: `p = ${c.p}, n = ${c.n}, e = ${c.wrongSignE}`, isCorrect: false, misconceptionId: c.misc },
          { text: `p = ${c.p}, n = ${c.a}, e = ${c.e}`, isCorrect: false, misconceptionId: 'beta-changes-mass-number' },
          { text: `p = ${c.n + 1}, n = ${c.p}, e = ${c.e}`, isCorrect: false, misconceptionId: 'wrong-group-valence-count' },
        ],
        rng
      );
      return {
        variantKey: `pne_${c.key}_mcq`,
        renderedKind: 'mcq',
        renderedPrompt: `Examine the atom or ion data in the table above. What are the proton (p), neutron (n), and electron (e) counts for ${c.sym}?`,
        renderedOptions: choices.map((ch) => ch.text),
        stimulus: {
          kind: 'data_table',
          title: `Particle Counts for ${c.sym}`,
          headers: ['Species', 'Mass number (A)', 'Atomic number (Z)', 'Net charge'],
          numericCols: [1, 2],
          rows: [[c.sym, String(c.a), String(c.z), c.chargeLabel]],
        },
        evalMeta: {
          mode: 'mcq',
          correctIndex: choices.findIndex((ch) => ch.isCorrect),
          optionMisconceptions: choices.map((ch) => ch.misconceptionId),
        },
      };
    }

    const fields = [
      { key: 'protons', label: 'Protons (p)', placeholder: 'Whole number', numericAnswer: c.p, numericTolerance: 0, acceptedAnswers: [String(c.p)], expectedDisplay: String(c.p) },
      { key: 'neutrons', label: 'Neutrons (n)', placeholder: 'Whole number', numericAnswer: c.n, numericTolerance: 0, acceptedAnswers: [String(c.n)], expectedDisplay: String(c.n) },
      { key: 'electrons', label: 'Electrons (e)', placeholder: 'Whole number', numericAnswer: c.e, numericTolerance: 0, acceptedAnswers: [String(c.e)], expectedDisplay: String(c.e) },
    ];
    return {
      variantKey: `pne_${c.key}_fields`,
      renderedKind: 'multi_blank',
      renderedPrompt: `Use mass number A = ${c.a}, atomic number Z = ${c.z}, and net charge ${c.chargeLabel} in the table above to find the protons, neutrons, and electrons in ${c.sym}.`,
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: `Subatomic Breakdown: ${c.sym}`,
        headers: ['Property / Particle', 'Value'],
        numericCols: [1],
        rows: [
          ['Species', c.sym],
          ['Mass number (A)', String(c.a)],
          ['Atomic number (Z)', String(c.z)],
          ['Net charge', c.chargeLabel],
          ['Protons', { blank: true, key: 'protons', label: '?' }],
          ['Neutrons', { blank: true, key: 'neutrons', label: '?' }],
          ['Electrons', { blank: true, key: 'electrons', label: '?' }],
        ],
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `p = ${c.p}, n = ${c.n}, e = ${c.e}`,
        misconceptionId: c.misc,
      },
    };
  }

  if (templateKey === 'atom-ion-az-charge-reverse') {
    const cases = [
      { key: 'f_minus', p: 9, n: 10, e: 10, a: 19, z: 9, chargeAns: ['-1', '−1', '1-'], chargeDisp: '−1', misc: 'electron-gain-positive-sign' },
      { key: 'na_plus', p: 11, n: 12, e: 10, a: 23, z: 11, chargeAns: ['+1', '1+'], chargeDisp: '+1', misc: 'electron-loss-negative-sign' },
      { key: 'mg_2plus', p: 12, n: 12, e: 10, a: 24, z: 12, chargeAns: ['+2', '2+'], chargeDisp: '+2', misc: 'electron-loss-negative-sign' },
      { key: 's_2minus', p: 16, n: 16, e: 18, a: 32, z: 16, chargeAns: ['-2', '−2', '2-'], chargeDisp: '−2', misc: 'electron-gain-positive-sign' },
      { key: 'he_neutral', p: 2, n: 2, e: 2, a: 4, z: 2, chargeAns: ['0', 'neutral'], chargeDisp: '0', misc: 'ion-zero-charge-confusion' },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    const fields = [
      { key: 'massA', label: 'Mass number (A)', placeholder: 'Whole number', numericAnswer: c.a, numericTolerance: 0, acceptedAnswers: [String(c.a)], expectedDisplay: String(c.a) },
      { key: 'atomicZ', label: 'Atomic number (Z)', placeholder: 'Whole number', numericAnswer: c.z, numericTolerance: 0, acceptedAnswers: [String(c.z)], expectedDisplay: String(c.z) },
      { key: 'netCharge', label: 'Net charge', placeholder: 'Signed integer', acceptedAnswers: c.chargeAns, expectedDisplay: c.chargeDisp },
    ];
    return {
      variantKey: `az_rev_${c.key}`,
      renderedKind: 'multi_blank',
      renderedPrompt: 'Use the proton, neutron, and electron counts in the table above to determine mass number (A), atomic number (Z), and net charge.',
      renderedOptions: [],
      stimulus: {
        kind: 'data_table',
        title: 'Find A, Z, and Net Charge',
        headers: ['Particle / Property', 'Count or value'],
        numericCols: [1],
        rows: [
          ['Protons', String(c.p)],
          ['Neutrons', String(c.n)],
          ['Electrons', String(c.e)],
          ['Mass number (A)', { blank: true, key: 'massA', label: '?' }],
          ['Atomic number (Z)', { blank: true, key: 'atomicZ', label: '?' }],
          ['Net charge', { blank: true, key: 'netCharge', label: '?' }],
        ],
      },
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: `A = ${c.a}, Z = ${c.z}, charge = ${c.chargeDisp}`,
        misconceptionId: c.misc,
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
        acceptedAnswers: [c.dmStr, String(c.dm), `${c.dmStr} u`, `${c.dm} u`],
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
      { key: 'p_p', title: 'Proton–Proton Chain Step 1', r1: { a: 1, z: 1, sym: 'H' }, r2: { a: 1, z: 1, sym: 'H' }, dSym: 'H', dA: 2, dZ: 1, extra: { text: 'β⁺' } },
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
        acceptedAnswers: [String(c.hl), `${c.hl} ${c.unit}`, `${c.hl} ${c.shortUnit}`],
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
        acceptedAnswers: [String(c.hl), `${c.hl} ${c.unitWord}`, `${c.hl} ${c.unit}`],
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
        acceptedAnswers: [String(c.hl), `${c.hl} ${c.unitWord}`, `${c.hl} ${c.unit}`],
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
      { key: 'f125', iso: 'Sodium-24', n0: 200, hl: 12, t: 15, unit: 'hours', rem: 84.1 },
      { key: 'f05', iso: 'Fluorine-18', n0: 60, hl: 10, t: 5, unit: 'minutes', rem: 42.4 },
    ];
    const c = cases[Math.floor(rng() * cases.length)];
    return {
      variantKey: `hl_frac_${c.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Use N = N₀(1/2)^n and the table above to calculate the remaining mass of ${c.iso} in grams (to 1 decimal place).`,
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
      inputHint: 'Compute n = t / T½ first (a decimal), then evaluate N₀ × (0.5)^n.',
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
      renderedPrompt: `Use logarithms (n = log(N / N₀) / log(0.5)) and the data in the table above to calculate the elapsed time t in ${c.unit} (to ${c.roundCue === 'nearest whole year' ? 'the nearest whole year' : '1 decimal place'}).`,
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
      inputHint: `Find n = log(N / N₀) / log(0.5), then multiply n by T½ and round to ${c.roundCue}.`,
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
          headers: ['Isotope', 'Half-life (T½)', 'Time for ~10 half-lives (~0.1% left)'],
          rows: [
            ['Caesium-137', '30 years', '~300 years'],
            ['Plutonium-239', '24,100 years', '~241,000 years'],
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
          headers: ['Isotope', 'Half-life (T½)', 'Usable dating window'],
          rows: [
            ['Carbon-14', '5,730 years', 'Up to ~50,000 years (organic once-living matter)'],
            ['Uranium-238', '4.5 billion years', 'Millions to billions of years (minerals/rocks)'],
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
      { key: 'mg_mg', label: 'Magnesium (Mg) atoms in a pure metal block', syms: ['Mg'], bond: 'metallic', ans: ['metallic', 'metallic bonding', 'metallic bond'] },
      { key: 'al_al', label: 'Aluminium (Al) atoms in pure aluminium foil', syms: ['Al'], bond: 'metallic', ans: ['metallic', 'metallic bonding', 'metallic bond'] },
    ];
    const p = pairs[Math.floor(rng() * pairs.length)];
    return {
      variantKey: `bond_pair_${p.key}`,
      renderedKind: 'structured',
      renderedPrompt: `Use Periodic Table position in the excerpt above to predict the chemical bond formed between ${p.label} (note: hydrogen behaves as a non-metal when bonding).`,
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
    const cleanPartsList = (rawParts) =>
      Array.isArray(rawParts)
        ? rawParts
            .filter((p) => p && typeof p === 'object')
            .map((p, idx) => ({
              label: String(p.label || String.fromCharCode(97 + idx)).trim(),
              prompt: String(p.prompt || '').trim(),
              maxMarks: Number(p.maxMarks) === 2 ? 2 : 1,
              markingGuide: String(p.markingGuide || '').trim(),
            }))
        : [];
    if (item.templateKey) {
      const generated = pickParametricVariant(item.templateKey, item, rng);
      if (generated) {
        const parts = cleanPartsList(generated.parts?.length ? generated.parts : item.parts);
        const computedMarks =
          parts.length > 0
            ? parts.reduce((sum, p) => sum + p.maxMarks, 0)
            : Number(item.maxMarks || generated.maxMarks || 2);
        const computedGuide =
          parts.length > 0
            ? parts.map((p) => `(${p.label}) [${p.maxMarks}m] ${p.markingGuide}`).join(' ')
            : String(generated.markingGuide || item.markingGuide || '');
        return {
          turnIndex,
          itemId: item.itemId,
          skillId: item.skillId,
          tier: Number(item.tier || 3),
          kind: 'written_synthesis',
          renderedKind: 'written',
          seed,
          ...generated,
          maxMarks: computedMarks,
          ...(parts.length > 0 ? { parts } : {}),
          markingGuide: computedGuide,
        };
      }
    }
    const staticParts = cleanPartsList(item.parts);
    const staticMarks =
      staticParts.length > 0 ? staticParts.reduce((sum, p) => sum + p.maxMarks, 0) : Number(item.maxMarks || 2);
    const staticGuide =
      staticParts.length > 0
        ? staticParts.map((p) => `(${p.label}) [${p.maxMarks}m] ${p.markingGuide}`).join(' ')
        : String(item.markingGuide || '');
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
      stimulus: item.stimulus || null,
      maxMarks: staticMarks,
      ...(staticParts.length > 0 ? { parts: staticParts } : {}),
      markingGuide: staticGuide,
      evalMeta: { mode: 'written' },
    };
  }

  if (item.kind === 'short_clozes') {
    const fields = Array.isArray(item.fields)
      ? item.fields.map((f) => ({
          key: String(f.key),
          label: String(f.label || f.key),
          placeholder: String(f.placeholder || 'Type answer'),
          hint: String(f.hint || ''),
          acceptedAnswers: Array.isArray(f.acceptedAnswers) ? f.acceptedAnswers : [],
          numericAnswer: typeof f.numericAnswer === 'number' && Number.isFinite(f.numericAnswer) ? f.numericAnswer : null,
          numericTolerance: typeof f.numericTolerance === 'number' && Number.isFinite(f.numericTolerance) ? f.numericTolerance : 0,
          caseSensitive: Boolean(f.caseSensitive),
          expectedDisplay:
            f.expectedDisplay ||
            (Array.isArray(f.acceptedAnswers) && f.acceptedAnswers[0]) ||
            (f.numericAnswer != null ? String(f.numericAnswer) : ''),
        }))
      : [];
    return {
      turnIndex,
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 1),
      kind: 'short_clozes',
      renderedKind: 'multi_blank',
      seed,
      variantKey: 'short_clozes',
      renderedPrompt: String(item.prompt || ''),
      renderedOptions: [],
      stimulus: item.stimulus || null,
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: fields.map((f) => `${f.label}: ${f.expectedDisplay}`).join(' · '),
        misconceptionId: item.misconceptionId || null,
        explanation: item.explanation || '',
      },
    };
  }

  if (item.kind === 'parametric_mcq' || item.kind === 'parametric_structured') {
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
        stimulus: picked.stimulus || item.stimulus || null,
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
        stimulus: generated.stimulus || item.stimulus || null,
        ...generated,
      };
    }
  }

  // Static MCQ (deterministically shuffled unless explicitly disabled)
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
    stimulus: item.stimulus || null,
    evalMeta: {
      mode: 'mcq',
      correctIndex: ordered.findIndex((c) => c.isCorrect),
      optionMisconceptions: ordered.map((c) => c.misconceptionId),
    },
  };
}

function matchSingleFieldValue(rawValue, fieldMeta) {
  const rawText = String(rawValue ?? '').trim();
  if (!rawText) return false;
  const normStudent = normalizeTextToken(rawText, Boolean(fieldMeta.caseSensitive));
  if (Array.isArray(fieldMeta.acceptedAnswers)) {
    for (const ans of fieldMeta.acceptedAnswers) {
      if (normalizeTextToken(ans, Boolean(fieldMeta.caseSensitive)) === normStudent) {
        return true;
      }
    }
  }
  if (typeof fieldMeta.numericAnswer === 'number' && Number.isFinite(fieldMeta.numericAnswer)) {
    const parsedNum = parseLeadingNum(rawText);
    if (parsedNum !== null && Math.abs(parsedNum - fieldMeta.numericAnswer) <= Number(fieldMeta.numericTolerance || 0)) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluate a student's submitted turn response against evalMeta, returning correctness & misconceptionId.
 */
export function evaluateTurnResponse(turn, response) {
  const meta = turn?.evalMeta || {};

  if (turn?.renderedKind === 'written' || meta.mode === 'written') {
    const partTexts = response?.partTexts && typeof response.partTexts === 'object' ? response.partTexts : null;
    if (Array.isArray(turn?.parts) && turn.parts.length > 0 && partTexts) {
      const normalizedParts = {};
      const formattedParts = turn.parts.map((p) => {
        const ans = String(partTexts[p.label] ?? '').trim();
        normalizedParts[p.label] = ans;
        return `(${p.label}) ${ans || 'No answer entered'}`;
      });
      return {
        isAutoMarked: false,
        isCorrect: null,
        misconceptionId: null,
        studentPartTexts: normalizedParts,
        studentAnswerDisplay: formattedParts.join('\n'),
      };
    }
    const text = String(response?.text || '').trim();
    return {
      isAutoMarked: false,
      isCorrect: null,
      misconceptionId: null,
      studentAnswerDisplay: text || 'No written answer entered',
    };
  }

  if (meta.mode === 'multi_blank') {
    const fields = Array.isArray(meta.fields) ? meta.fields : [];
    const submitted =
      response?.fields && typeof response.fields === 'object'
        ? response.fields
        : response?.blanks && typeof response.blanks === 'object'
          ? response.blanks
          : {};
    const fieldResults = {};
    let allCorrect = fields.length > 0;
    const displayParts = [];

    for (const f of fields) {
      const val = String(submitted[f.key] ?? '').trim();
      const ok = matchSingleFieldValue(val, f);
      if (!ok) allCorrect = false;
      fieldResults[f.key] = {
        key: f.key,
        label: f.label,
        isCorrect: ok,
        studentValue: val,
        expectedDisplay: f.expectedDisplay || '',
      };
      displayParts.push(`${f.label}: ${val || '—'}`);
    }

    return {
      isAutoMarked: true,
      isCorrect: allCorrect,
      misconceptionId: allCorrect ? null : (meta.misconceptionId || null),
      studentAnswerDisplay: displayParts.join(' · ') || 'No answer entered',
      fieldResults,
    };
  }

  if (meta.mode === 'short-text') {
    const rawText = String(response?.text || '').trim();
    const isCorrect = matchSingleFieldValue(rawText, meta);
    return {
      isAutoMarked: true,
      isCorrect,
      misconceptionId: isCorrect ? null : (meta.misconceptionId || null),
      studentAnswerDisplay: rawText || 'No answer entered',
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
    rubricMaxLevel: levels.length,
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
      'beta-plus-increases-z': {
        title: 'Increasing Z instead of decreasing Z in beta-plus (β⁺) decay',
        explanation: 'In β⁺ decay, a proton turns into a neutron while emitting a positron (+1 charge). Because one proton is lost, atomic number Z decreases by 1 while mass number A stays constant.',
        tip: 'Balance the bottom numbers: parent Z = daughter Z + 1, so daughter Z = parent Z − 1.',
      },
      'gamma-changes-az': {
        title: 'Changing A or Z during gamma (γ) emission',
        explanation: 'A gamma ray is pure electromagnetic energy (0 mass, 0 charge), so neither the mass number A nor the atomic number Z changes when a nucleus relaxes.',
        tip: 'Write ⁰₀γ for a gamma photon: both A and Z stay identical across the arrow.',
      },
      'formula-subscript-misread': {
        title: 'Misreading chemical formula subscripts (or omitting implicit 1)',
        explanation: 'A subscript digit applies only to the element symbol directly before it; if no digit is written after a symbol, that molecule contains 1 atom of that element.',
        tip: 'Check the digit immediately after the element symbol (no digit means 1).',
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
