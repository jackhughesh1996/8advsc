// @ts-check

/** @typedef {{ id: string, number: number, status: "draft" | "published", href: string, title: string, summary: string, successCriteria: string[], projectionDeck?: boolean, planHref?: string, worksheetHref?: string }} Lesson */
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
      'Define an element, a compound, and a mixture in terms of the kinds of atoms and particles present.',
      'Distinguish single atoms, molecules, and lattices in particle diagrams, and explain what chemical subscripts (such as O<sub>2</sub> and H<sub>2</sub>O) mean.',
      'Classify an unfamiliar particle diagram and justify the answer using diagram features.',
      'Identify the names and symbols of the first 20 elements.',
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
      'State the relative mass and charge of protons, neutrons, and electrons.',
      'Use the 2, 8, 8, 18, 18, 32, 32 pattern (2, 8, 8, 2 for the first 20 elements) to arrange electrons in shells.',
      'Explain how the strong nuclear force (with neutrons) and electrostatic force hold the atom together.',
      'Calculate mass number, proton number, and net charge for atoms and ions.',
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
      'Explain how nuclei formed in the Big Bang, how gravity formed the first stars, and how stars and supernovae build heavier elements.',
      'Explain why light and even-atomic-number elements dominate cosmic abundances, and why oversized or imbalanced nuclei are unstable and rare.',
      'Compare element abundances in the Universe and Earth’s crust and explain why they differ.',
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
      'Explain why an unstable nucleus decays in terms of proton-to-neutron balance and nuclear forces.',
      'Describe what leaves the nucleus and balance mass number (A) and proton number (Z) in α, β<sup>−</sup>, β<sup>+</sup>, and γ equations.',
      'Explain ionisation and compare how alpha, beta and gamma reach and interact with tissue.',
      'Distinguish the activity of a source from the dose absorbed by tissue.',
    ],
  },
  {
    id: 'lesson-5',
    status: 'draft',
    projectionDeck: true,
    number: 5,
    title: 'Nuclear Fission, Fusion & the Curve of Binding Energy',
    href: './fission-fusion-binding.html',
    planHref: './lesson-5-plan.html',
    worksheetHref: './lesson-5-worksheet.html',
    summary:
      'Explain mass defect and E = mc<sup>2</sup>, read the Curve of Binding Energy peaking at Iron-56, balance fission and fusion equations, and compare reactor physics.',
    successCriteria: [
      'I can explain how a tiny loss of nuclear mass (mass defect) releases huge energy according to E = mc<sup>2</sup>.',
      'I can use the Curve of Binding Energy (peaking near Iron-56) to explain why both light-element fusion and heavy-element fission release energy.',
      'I can balance nuclear fission and fusion equations by conserving total mass number (A) and proton number (Z).',
      'I can compare nuclear fusion and fission in terms of ignition conditions, chain-reaction control, fuel, and waste.',
    ],
  },
  {
    id: 'lesson-6',
    status: 'draft',
    projectionDeck: true,
    number: 6,
    title: 'Half-life and random decay',
    href: './half-life-random-decay.html',
    planHref: './lesson-6-plan.html',
    worksheetHref: './lesson-6-worksheet.html',
    summary:
      'Model how random individual decays produce a predictable half-life curve, calculate remaining nuclei and activity (Bq) using N = N<sub>0</sub>(½)<sup>n</sup>, and apply half-life to Carbon-14 dating, medical tracers, and nuclear waste storage.',
    successCriteria: [
      'I can explain how random nuclear decays produce a predictable half-life pattern in a large sample.',
      'I can read a decay table or graph and use N = N<sub>0</sub>(½)<sup>n</sup> to calculate remaining parent nuclei, daughter nuclei, or elapsed time.',
      'I can explain why sample activity (Bq) falls as parent nuclei decay, without changing particle energy or absorbed dose rules.',
      'I can connect an isotope’s half-life to its use or risk in radiometric dating, medical tracers, and nuclear waste storage.',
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
      'Identify Groups (columns = valence electrons/similar properties) and Periods (rows = number of electron shells).',
      'Describe and explain periodic trends in atomic mass, atomic radius, electronegativity, and tendency to gain or lose electrons.',
      'Predict properties of elements based on their position in the Periodic Table.',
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
      'I can use Periodic Table position and electronegativity to predict ionic, covalent, or metallic bonding and explain how strongly atoms pull on valence electrons.',
      'I can describe what happens to valence electrons in ionic, covalent, and metallic bonding and identify the structure formed in each.',
      'I can read, balance, and write simple chemical formulas using correct element symbols, capitalisation, and subscripts.',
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
      'Describe the macro-scale properties of metals and non-metals (conductivity, lustre, malleability/brittleness, melting point).',
      'Explain these macro-scale properties using atomic structure, periodic trends, and bonding models from Lessons 2, 7, and 8.',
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
      'Distinguish between elements, compounds, and mixtures using particle diagrams.',
      'Describe a basic chemical reaction in terms of reactants, products, and changing properties.',
      'Describe the laboratory tests for Hydrogen and Oxygen gas.',
    ],
  },
];

export const PUBLISHED_LESSONS = LESSONS.filter((lesson) => lesson.status === 'published');
