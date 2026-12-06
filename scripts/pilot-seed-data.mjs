/**
 * Private Pilot Seed Data (NEVER imported by Vite/public bundles or course registries).
 * Used strictly by scripts/seed-pilot.mjs, emulator checks, and Playwright pilot tests.
 */

export const PILOT_PRIVATE_LESSON_FIXTURE = {
  resourceId: 'isotopes-and-ions-private',
  unitId: 'elements-and-compounds',
  lessonNumber: 'P1',
  canonicalTitle: 'Isotopes, Ions & Mass Number Practice (Pilot Private)',
  summary:
    'Private pilot lesson contrasting isotopes (same protons, different neutrons) and ions (electron gain or loss) using nuclide notation.',
  learningIntention:
    'To distinguish isotopes and ions of an element using subatomic particle counts and nuclide notation.',
  successCriteria: [
    {
      id: 'sc-1',
      label: 'Isotopes & Neutrons',
      text: 'I can explain why two isotopes have identical chemical properties but different mass numbers.',
    },
    {
      id: 'sc-2',
      label: 'Nuclide Notation',
      text: 'I can calculate proton, neutron, and electron counts from A/Z nuclide symbols.',
    },
    {
      id: 'sc-3',
      label: 'Ion Charge',
      text: 'I can determine the net charge of an ion from proton and electron numbers.',
    },
  ],
  tools: {
    periodicTable: false,
    timer: true,
  },
  slides: [
    {
      slideId: 'do-now',
      kind: 'do-now',
      kicker: 'Slide 01 · Do Now (3 min)',
      title: 'Do Now',
      blocks: [
        {
          type: 'lead',
          text: 'Answer these two retrieval questions in your exercise book before revealing the check.',
        },
        {
          type: 'questions',
          items: [
            {
              prompt: '1. Which subatomic particle uniquely identifies an atom as Carbon (Z = 6)?',
              revealLabel: 'Reveal Question 1 Answer',
              answer: 'Protons (6 protons in the nucleus defines Carbon; changing neutrons or electrons does not change the element).',
            },
            {
              prompt: '2. What is the mass number of a Lithium atom with 3 protons and 4 neutrons?',
              revealLabel: 'Reveal Question 2 Answer',
              answer: 'Mass number A = 3 + 4 = 7 (Lithium-7).',
            },
          ],
        },
      ],
    },
    {
      slideId: 'title-li-sc',
      kind: 'title-li-sc',
      kicker: 'Slide 02 · Lesson Overview',
      title: 'Isotopes, Ions & Mass Number Practice',
      blocks: [
        {
          type: 'lead',
          text: 'Private pilot extension: tracking how neutrons change nuclear mass while electrons change electrical charge.',
        },
        {
          type: 'li-sc',
        },
      ],
    },
    {
      slideId: 'isotopes-concept',
      kind: 'concept',
      kicker: 'Slide 03 · Core Model',
      title: 'Comparing Carbon-12 and Carbon-14',
      scIds: ['sc-1', 'sc-2'],
      blocks: [
        {
          type: 'callout',
          label: 'Key Idea',
          text: 'Isotopes of the same element share the exact same atomic number (Z) and electron arrangement, but differ in neutron number (N) and mass number (A).',
        },
        {
          type: 'panels',
          items: [
            {
              label: 'Stable Isotope',
              title: '<span class="nuclide"><span class="nuclide-az"><span>12</span><span>6</span></span><span class="nuclide-sym">C</span></span> · Carbon-12',
              list: ['6 protons (Z = 6)', '6 neutrons (12 - 6)', '6 electrons (neutral)'],
            },
            {
              label: 'Radioisotope',
              title: '<span class="nuclide"><span class="nuclide-az"><span>14</span><span>6</span></span><span class="nuclide-sym">C</span></span> · Carbon-14',
              list: ['6 protons (Z = 6)', '8 neutrons (14 - 6)', '6 electrons (neutral)'],
              revealLabel: 'Reveal Carbon-14 particle count',
            },
          ],
        },
        {
          type: 'diagram-svg',
          caption: 'Schematic comparison: adding 2 neutrons increases mass number without changing element identity.',
          svgSpec: {
            viewBox: '0 0 560 170',
            ariaLabel: 'Diagram comparing Carbon-12 and Carbon-14 nuclei',
            elements: [
              { tag: 'rect', attrs: { x: 16, y: 16, width: 248, height: 138, rx: 12, fill: '#f8fafc', stroke: '#cbd5e1' } },
              { tag: 'text', attrs: { x: 140, y: 46, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': '700', fill: '#0f172a' }, text: 'Carbon-12: 6p + 6n' },
              { tag: 'circle', attrs: { cx: 140, cy: 98, r: 32, fill: '#ffe4e6', stroke: '#e11d48', 'stroke-width': 2 } },
              { tag: 'text', attrs: { x: 140, y: 103, 'text-anchor': 'middle', 'font-size': 13, fill: '#881337' }, text: 'A = 12' },
              { tag: 'rect', attrs: { x: 296, y: 16, width: 248, height: 138, rx: 12, fill: '#f8fafc', stroke: '#cbd5e1' } },
              { tag: 'text', attrs: { x: 420, y: 46, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': '700', fill: '#0f172a' }, text: 'Carbon-14: 6p + 8n' },
              { tag: 'circle', attrs: { cx: 420, cy: 98, r: 36, fill: '#dbeafe', stroke: '#2563eb', 'stroke-width': 2 } },
              { tag: 'text', attrs: { x: 420, y: 103, 'text-anchor': 'middle', 'font-size': 13, fill: '#1e3a8a' }, text: 'A = 14' },
            ],
          },
        },
      ],
    },
    {
      slideId: 'ions-worked',
      kind: 'worked',
      kicker: 'Slide 04 · Worked Table',
      title: 'Atoms vs Ions: Tracking Electrons',
      scIds: ['sc-2', 'sc-3'],
      blocks: [
        {
          type: 'lead',
          text: 'Charge equals (number of protons) minus (number of electrons). Protons never move during chemical bonding.',
        },
        {
          type: 'table',
          headers: ['Species', 'Protons', 'Neutrons', 'Electrons', 'Net Charge'],
          rows: [
            { cells: ['Sodium atom (Na)', '11', '12', '11', '0'] },
            { cells: ['Sodium ion (Na<sup>+</sup>)', '11', '12', '10', '+1'] },
            { cells: ['Oxide ion (O<sup>2-</sup>)', '8', '8', '10', '-2'] },
          ],
          revealLabel: 'Reveal completed ion charge table',
        },
      ],
    },
    {
      slideId: 'exit-ticket',
      kind: 'exit-ticket',
      kicker: 'Slide 05 · Exit Check',
      title: 'Check Your Understanding',
      scIds: ['sc-1', 'sc-3'],
      scMode: 'review',
      blocks: [
        {
          type: 'callout',
          label: 'Exit Prompt',
          text: 'An atom has 17 protons, 20 neutrons, and 18 electrons. Write its element name, mass number, and charge.',
        },
        {
          type: 'callout',
          label: 'Model Answer',
          text: '17 protons = Chlorine; mass number A = 17 + 20 = 37; charge = 17 - 18 = -1 (Cl<sup>-</sup> chloride-37 ion).',
          revealLabel: 'Reveal Exit Check Solution',
        },
      ],
    },
  ],
};
