import { seededShuffle } from './utils.js';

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
  { name: 'potassium', symbol: 'K', z: 19, shells: '2, 8, 8, 1', wrongOverflow: '2, 8, 9', wrongReversed: '2, 9, 8', wrongExtra: '2, 8, 8, 2' },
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

export const PARTICLE_COMPOUND_SCENARIOS = [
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
  { key: 'na_cl', aName: 'Sodium', aSym: 'Na', aZ: 11, bName: 'Chlorine', bSym: 'Cl', bZ: 17, period: 3, shells: 3, larger: 'Sodium (Na)', smaller: 'Chlorine (Cl)' },
  { key: 'li_f', aName: 'Lithium', aSym: 'Li', aZ: 3, bName: 'Fluorine', bSym: 'F', bZ: 9, period: 2, shells: 2, larger: 'Lithium (Li)', smaller: 'Fluorine (F)' },
  { key: 'al_p', aName: 'Aluminium', aSym: 'Al', aZ: 13, bName: 'Phosphorus', bSym: 'P', bZ: 15, period: 3, shells: 3, larger: 'Aluminium (Al)', smaller: 'Phosphorus (P)' },
];

const RADIUS_GROUP_CASES = [
  { key: 'be_ca', aName: 'Beryllium', aSym: 'Be', aZ: 4, aShells: 2, bName: 'Calcium', bSym: 'Ca', bZ: 20, bShells: 4, group: 2, larger: 'Calcium (Ca)', smaller: 'Beryllium (Be)' },
  { key: 'li_k', aName: 'Lithium', aSym: 'Li', aZ: 3, aShells: 2, bName: 'Potassium', bSym: 'K', bZ: 19, bShells: 4, group: 1, larger: 'Potassium (K)', smaller: 'Lithium (Li)' },
  { key: 'o_s', aName: 'Oxygen', aSym: 'O', aZ: 8, aShells: 2, bName: 'Sulfur', bSym: 'S', bZ: 16, bShells: 3, group: 16, larger: 'Sulfur (S)', smaller: 'Oxygen (O)' },
];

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

export function pickFoundationsVariant(templateKey, item, rng) {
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
    const pool =
      item?.skillId === 'l2-sc2-shells-fourth'
        ? SHELL_ATOMS.filter((a) => a.z >= 18)
        : item?.tier >= 2
          ? SHELL_ATOMS.filter((a) => a.z >= 11)
          : SHELL_ATOMS;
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

  return null;
}
