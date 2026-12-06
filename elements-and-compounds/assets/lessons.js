// @ts-check

/** @typedef {{ id: string, label: string, text: string }} SuccessCriterion */
/** @typedef {{ id: string, number: number, status: "draft" | "published", href: string, title: string, summary: string, successCriteria: (string | SuccessCriterion)[], projectionDeck?: boolean, planHref?: string, worksheetHref?: string }} Lesson */

/** @type {Lesson[]} */
export const LESSONS = [
  {
    id: 'lesson-1',
    status: 'published',
    projectionDeck: true,
    number: 1,
    title: 'What is an Element?',
    href: './what-is-an-element.html',
    planHref: './lesson-1-plan.html',
    summary:
      'Define elements, compounds, and mixtures, interpret chemical subscripts and particle diagrams (single atoms, molecules, lattices), and explore the first 20 elements.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Elements, compounds & mixtures',
        text: 'Define an element, a compound, and a mixture in terms of the kinds of atoms and particles present.',
      },
      {
        id: 'sc-2',
        label: 'Particle diagrams & subscripts',
        text: 'Distinguish single atoms, molecules, and lattices in particle diagrams, and explain what chemical subscripts (such as O<sub>2</sub> and H<sub>2</sub>O) mean.',
      },
      {
        id: 'sc-3',
        label: 'Classifying unfamiliar diagrams',
        text: 'Classify an unfamiliar particle diagram and justify the answer using diagram features.',
      },
      {
        id: 'sc-4',
        label: 'First 20 elements & symbols',
        text: 'Identify the names and symbols of the first 20 elements.',
      },
    ],
  },
  {
    id: 'lesson-2',
    status: 'published',
    projectionDeck: true,
    number: 2,
    title: 'Inside the Atom & Fundamental Forces',
    href: './inside-the-atom.html',
    planHref: './lesson-2-plan.html',
    worksheetHref: './lesson-2-worksheet.html',
    summary:
      'Explore protons, neutrons, electrons, the 2, 8, 8, 18, 18, 32, 32 shell filling sequence (2, 8, 8, 2 for the first 20), how forces hold atoms together, and how mixing, chemical reactions, and nuclear changes differ.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Subatomic particles',
        text: 'State the relative mass and charge of protons, neutrons, and electrons.',
      },
      {
        id: 'sc-2',
        label: 'Electron shells (2, 8, 8, 2)',
        text: 'Use the 2, 8, 8, 18, 18, 32, 32 pattern (2, 8, 8, 2 for the first 20 elements) to arrange electrons in shells.',
      },
      {
        id: 'sc-3',
        label: 'Forces holding the atom',
        text: 'Explain how the strong nuclear force (with neutrons) and electrostatic force hold the atom together.',
      },
      {
        id: 'sc-4',
        label: 'Mass, protons & net charge',
        text: 'Calculate mass number, proton number, and net charge for atoms and ions.',
      },
    ],
  },
  {
    id: 'lesson-3',
    status: 'published',
    projectionDeck: true,
    number: 3,
    title: 'Where Elements Come From & Why Abundances Vary',
    href: './origins-of-elements.html',
    planHref: './lesson-3-plan.html',
    worksheetHref: './lesson-3-worksheet.html',
    summary:
      'Trace elements from the Big Bang and gravity-formed stars to supernovae, then explain cosmic and Earth-crust abundances using fusion barriers, the alpha ladder, and nuclear stability.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Big Bang, stars & supernovae',
        text: 'Explain how nuclei formed in the Big Bang, how gravity formed the first stars, and how stars and supernovae build heavier elements.',
      },
      {
        id: 'sc-2',
        label: 'Cosmic abundance & stability',
        text: 'Explain why light and even-atomic-number elements dominate cosmic abundances, and why oversized or imbalanced nuclei are unstable and rare.',
      },
      {
        id: 'sc-3',
        label: 'Universe vs. Earth’s crust',
        text: 'Compare element abundances in the Universe and Earth’s crust and explain why they differ.',
      },
    ],
  },
  {
    id: 'lesson-4',
    status: 'published',
    projectionDeck: true,
    number: 4,
    title: 'Radiation: Alpha, Beta & Gamma Decay',
    href: './decay-radiation-health.html',
    planHref: './lesson-4-plan.html',
    worksheetHref: './lesson-4-worksheet.html',
    summary:
      'Focus inside unstable nuclei to compare isotopes, nuclide notation, balanced α, β<sup>−</sup>, β<sup>+</sup>, and γ decay equations, ionisation, shielding, tissue exposure and radiation dose.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Nuclear stability & decay',
        text: 'Explain why an unstable nucleus decays in terms of proton-to-neutron balance and nuclear forces.',
      },
      {
        id: 'sc-2',
        label: 'Balancing decay equations',
        text: 'Describe what leaves the nucleus and balance mass number (A) and proton number (Z) in α, β<sup>−</sup>, β<sup>+</sup>, and γ equations.',
      },
      {
        id: 'sc-3',
        label: 'Ionisation, shielding & tissue',
        text: 'Explain ionisation and compare how alpha, beta and gamma reach and interact with tissue.',
      },
      {
        id: 'sc-4',
        label: 'Activity vs. absorbed dose',
        text: 'Distinguish the activity of a source from the dose absorbed by tissue.',
      },
    ],
  },
  {
    id: 'lesson-5',
    status: 'published',
    projectionDeck: true,
    number: 5,
    title: 'Nuclear Fission, Fusion & the Curve of Binding Energy',
    href: './fission-fusion-binding.html',
    planHref: './lesson-5-plan.html',
    worksheetHref: './lesson-5-worksheet.html',
    summary:
      'Explain mass defect and E = mc<sup>2</sup>, read the Curve of Binding Energy peaking at Iron-56, balance fission and fusion equations, and compare reactor physics.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Mass defect & E = mc<sup>2</sup>',
        text: 'I can explain how a tiny loss of nuclear mass (mass defect) releases huge energy according to E = mc<sup>2</sup>.',
      },
      {
        id: 'sc-2',
        label: 'Curve of Binding Energy',
        text: 'I can use the Curve of Binding Energy (peaking near Iron-56) to explain why both light-element fusion and heavy-element fission release energy.',
      },
      {
        id: 'sc-3',
        label: 'Balancing fusion & fission',
        text: 'I can balance nuclear fission and fusion equations by conserving total mass number (A) and proton number (Z).',
      },
      {
        id: 'sc-4',
        label: 'Comparing fusion & fission',
        text: 'I can compare nuclear fusion and fission in terms of ignition conditions, chain-reaction control, fuel, and waste.',
      },
    ],
  },
  {
    id: 'lesson-6',
    status: 'published',
    projectionDeck: true,
    number: 6,
    title: 'Half-life and random decay',
    href: './half-life-random-decay.html',
    planHref: './lesson-6-plan.html',
    worksheetHref: './lesson-6-worksheet.html',
    summary:
      'Model how random individual decays produce a predictable half-life curve, derive and apply N = N<sub>0</sub>(½)<sup>n</sup> for exact and non-exact half-lives (fractional powers and logarithms) across proportions, age, and half-life, and connect isotope scales to dating, tracers, and waste.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Random decay & conservation',
        text: 'I can explain how random nuclear decays produce a predictable half-life pattern and conserve total parent + daughter nuclei.',
      },
      {
        id: 'sc-2',
        label: 'Decay graphs & calculations',
        text: 'I can read a decay table or graph and calculate remaining proportions, elapsed time (age), and half-life (T<sub>½</sub>) for both exact and non-exact half-lives.',
      },
      {
        id: 'sc-3',
        label: 'Half-life scales & uses',
        text: 'I can connect an isotope’s half-life to its use or risk in radiometric dating, medical tracers, and nuclear waste storage.',
      },
    ],
  },
  {
    id: 'lesson-7',
    status: 'published',
    projectionDeck: true,
    number: 7,
    title: 'Trends in the Periodic Table',
    href: './periodic-trends.html',
    summary:
      'Link Groups and Periods to valence electrons and shells, and explain periodic trends in mass, radius, electronegativity, and electron gain or loss.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Groups, periods & shells',
        text: 'Identify Groups (columns = valence electrons/similar properties) and Periods (rows = number of electron shells).',
      },
      {
        id: 'sc-2',
        label: 'Radius & electronegativity trends',
        text: 'Describe and explain periodic trends in atomic mass, atomic radius, electronegativity, and tendency to gain or lose electrons.',
      },
      {
        id: 'sc-3',
        label: 'Predicting element properties',
        text: 'Predict properties of elements based on their position in the Periodic Table.',
      },
    ],
  },
  {
    id: 'lesson-8',
    status: 'published',
    projectionDeck: true,
    number: 8,
    title: 'Chemical Bonding & Basic Formulas',
    href: './chemical-bonding.html',
    planHref: './lesson-8-plan.html',
    worksheetHref: './lesson-8-worksheet.html',
    summary:
      'Use Periodic Table position and electronegativity to predict ionic, covalent, and metallic bonding, model how valence electrons behave, and read, balance, and fix chemical formulas.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Predicting bond type',
        text: 'I can use Periodic Table position and electronegativity to predict ionic, covalent, or metallic bonding and explain how strongly atoms pull on valence electrons.',
      },
      {
        id: 'sc-2',
        label: 'Valence electrons & structures',
        text: 'I can describe what happens to valence electrons in ionic, covalent, and metallic bonding and identify the structure formed in each.',
      },
      {
        id: 'sc-3',
        label: 'Reading & writing formulas',
        text: 'I can read, balance, and write simple chemical formulas using correct element symbols, capitalisation, and subscripts.',
      },
    ],
  },
  {
    id: 'lesson-9',
    status: 'draft',
    number: 9,
    title: 'Macro-Scale Properties of Metals & Non-Metals',
    href: './metal-properties.html',
    summary:
      'Explain conductivity, lustre, malleability, brittleness, and melting points using atomic structure, trends, and bonding models.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Metal & non-metal properties',
        text: 'Describe the macro-scale properties of metals and non-metals (conductivity, lustre, malleability/brittleness, melting point).',
      },
      {
        id: 'sc-2',
        label: 'Explaining properties with models',
        text: 'Explain these macro-scale properties using atomic structure, periodic trends, and bonding models from Lessons 2, 7, and 8.',
      },
    ],
  },
  {
    id: 'lesson-10',
    status: 'draft',
    number: 10,
    title: 'Elements, Compounds, Mixtures & Chemical Reactions',
    href: './chemical-reactions.html',
    summary:
      'Classify particle diagrams as elements, compounds, or mixtures, investigate Copper Sulfate reactions, and run Hydrogen and Oxygen gas tests.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Elements, compounds & mixtures',
        text: 'Distinguish between elements, compounds, and mixtures using particle diagrams.',
      },
      {
        id: 'sc-2',
        label: 'Reactants, products & change',
        text: 'Describe a basic chemical reaction in terms of reactants, products, and changing properties.',
      },
      {
        id: 'sc-3',
        label: 'Hydrogen & oxygen gas tests',
        text: 'Describe the laboratory tests for Hydrogen and Oxygen gas.',
      },
    ],
  },
];

export const PUBLISHED_LESSONS = LESSONS.filter((lesson) => lesson.status === 'published');

/**
 * @param {string | SuccessCriterion} criterion
 * @returns {string}
 */
export function getCriterionText(criterion) {
  return typeof criterion === 'string' ? criterion : criterion.text;
}

/**
 * @param {Lesson | undefined} lesson
 * @returns {{ id: string, index: number, label: string, text: string }[]}
 */
export function getLessonCriteria(lesson) {
  if (!lesson?.successCriteria) return [];
  return lesson.successCriteria.map((criterion, idx) =>
    typeof criterion === 'string'
      ? { id: `sc-${idx + 1}`, index: idx + 1, label: criterion, text: criterion }
      : { id: criterion.id, index: idx + 1, label: criterion.label, text: criterion.text }
  );
}

/**
 * @param {number[]} indices
 * @returns {string}
 */
function formatCriterionRange(indices) {
  if (indices.length === 1) return `SC ${indices[0]}`;
  const isContiguous = indices.every((val, i) => i === 0 || val === indices[i - 1] + 1);
  if (isContiguous) {
    return `SC ${indices[0]}–${indices[indices.length - 1]}`;
  }
  return `SC ${indices.join(', ')}`;
}

/**
 * @param {Lesson | undefined} lesson
 * @param {string | undefined} scIdsAttr
 */
export function resolveSlideSection(lesson, scIdsAttr) {
  const raw = (scIdsAttr || '').trim();
  if (!lesson || !raw) return null;
  const criteria = getLessonCriteria(lesson);
  const byId = new Map(criteria.map((item) => [item.id, item]));
  const ids = raw
    .split(/[,\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (ids.length === 0) return null;

  /** @type {{ id: string, index: number, label: string, text: string }[]} */
  const unique = [];
  const seen = new Set();
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) return null;
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }
  unique.sort((a, b) => a.index - b.index);

  const firstSc = unique[0];
  if (!firstSc) return null;

  if (unique.length === 1) {
    return {
      kind: 'single',
      ids: [firstSc.id],
      indices: [firstSc.index],
      primaryIndex: firstSc.index,
      total: criteria.length,
      shortLabel: `SC ${firstSc.index} of ${criteria.length} · ${firstSc.label}`,
      groupKey: firstSc.id,
      groupTitle: `SC ${firstSc.index} of ${criteria.length} · ${firstSc.label}`,
      tone: `sc-${((firstSc.index - 1) % 4) + 1}`,
      fullText: firstSc.text,
    };
  }

  const indices = unique.map((item) => item.index);
  const rangeLabel = formatCriterionRange(indices);
  return {
    kind: 'multi',
    ids: unique.map((item) => item.id),
    indices,
    primaryIndex: firstSc.index,
    total: criteria.length,
    shortLabel: `Review · ${rangeLabel}`,
    groupKey: 'review',
    groupTitle: `Review & Synthesis (${rangeLabel})`,
    tone: 'review',
    fullText: unique.map((item) => `SC ${item.index}: ${item.text}`).join(' '),
  };
}

