// @ts-check
import { LESSONS as ELEMENTS_LESSONS } from '../elements-and-compounds/assets/lessons.js';

export const TIMELINE_TIMEZONE = 'Australia/Melbourne';
export const TIMELINE_SCHEMA_VERSION = 4;
export const DEFAULT_TIMELINE_SCHOOL_YEAR = 2027;

export const WEEKDAYS = [
  { weekday: 1, short: 'Mon', label: 'Monday' },
  { weekday: 2, short: 'Tue', label: 'Tuesday' },
  { weekday: 3, short: 'Wed', label: 'Wednesday' },
  { weekday: 4, short: 'Thu', label: 'Thursday' },
  { weekday: 5, short: 'Fri', label: 'Friday' },
];

export const MISSED_REASONS = [
  { id: 'excursion', label: 'Excursion / Camp' },
  { id: 'assembly', label: 'Whole-school assembly / Sport' },
  { id: 'curriculum-day', label: 'Curriculum / PD day' },
  { id: 'teacher-absence', label: 'Teacher absence / No cover' },
  { id: 'public-holiday', label: 'Unscheduled holiday / Disruption' },
  { id: 'other', label: 'Other disruption' },
];

/**
 * South Oakleigh College 4-term calendar (2027 seeded from SOC Term 1-4 Key Dates CSVs).
 * Term 1 starts Mon 25 Jan (Week 1) so Year 8 starts Mon 1 Feb (Week 2), aligning week labels to SOC CSVs.
 * @param {number} [schoolYear]
 */
export function createDefaultTerms(schoolYear = DEFAULT_TIMELINE_SCHOOL_YEAR) {
  const year = Number.isFinite(schoolYear) ? Math.min(2035, Math.max(2024, Math.trunc(schoolYear))) : DEFAULT_TIMELINE_SCHOOL_YEAR;
  if (year === 2027) {
    return [
      { id: 't1', name: 'Term 1', startDate: '2027-01-25', endDate: '2027-03-25', startCycle: 'A' },
      { id: 't2', name: 'Term 2', startDate: '2027-04-12', endDate: '2027-06-25', startCycle: 'A' },
      { id: 't3', name: 'Term 3', startDate: '2027-07-12', endDate: '2027-09-17', startCycle: 'A' },
      { id: 't4', name: 'Term 4', startDate: '2027-10-04', endDate: '2027-12-17', startCycle: 'A' },
    ];
  }
  if (year === 2026) {
    return [
      { id: 't1', name: 'Term 1', startDate: '2026-01-28', endDate: '2026-04-02', startCycle: 'A' },
      { id: 't2', name: 'Term 2', startDate: '2026-04-20', endDate: '2026-06-26', startCycle: 'A' },
      { id: 't3', name: 'Term 3', startDate: '2026-07-13', endDate: '2026-09-18', startCycle: 'A' },
      { id: 't4', name: 'Term 4', startDate: '2026-10-05', endDate: '2026-12-18', startCycle: 'A' },
    ];
  }
  return [
    { id: 't1', name: 'Term 1', startDate: `${year}-01-28`, endDate: `${year}-04-02`, startCycle: 'A' },
    { id: 't2', name: 'Term 2', startDate: `${year}-04-19`, endDate: `${year}-06-25`, startCycle: 'A' },
    { id: 't3', name: 'Term 3', startDate: `${year}-07-12`, endDate: `${year}-09-17`, startCycle: 'A' },
    { id: 't4', name: 'Term 4', startDate: `${year}-10-04`, endDate: `${year}-12-17`, startCycle: 'A' },
  ];
}

/**
 * Exact 2027 South Oakleigh College non-teaching days, public holidays, Year 8 Camp, and Exam Periods.
 * Category values: 'non-school' | 'whole-school-event' | 'camp' | 'exam-period'.
 * @param {number} [schoolYear]
 */
export function createDefaultHolidays(schoolYear = DEFAULT_TIMELINE_SCHOOL_YEAR) {
  const year = Number.isFinite(schoolYear) ? Math.min(2035, Math.max(2024, Math.trunc(schoolYear))) : DEFAULT_TIMELINE_SCHOOL_YEAR;
  if (year === 2027) {
    return [
      { date: '2027-01-25', name: 'Non school day', category: 'non-school' },
      { date: '2027-01-26', name: 'Australia Day', category: 'non-school' },
      { date: '2027-01-27', name: 'Staff Start (no classes)', category: 'non-school' },
      { date: '2027-01-28', name: 'Pupil free day', category: 'non-school' },
      { date: '2027-01-29', name: 'Yr 7, 11 & 12 Start (Yr 8 starts Mon 1 Feb)', category: 'whole-school-event' },
      { date: '2027-02-05', name: 'House Swimming Carnival (no classes)', category: 'whole-school-event' },
      { date: '2027-03-08', name: 'Labour Day Public Holiday', category: 'non-school' },
      { date: '2027-03-25', name: 'SOC CAD Walkathon / Last Day Term 1', category: 'whole-school-event' },
      { date: '2027-04-14', name: 'Learning Conferences (no classes)', category: 'whole-school-event' },
      { date: '2027-06-08', name: 'Year 8-11 Exam Period', category: 'exam-period' },
      { date: '2027-06-09', name: 'Year 8-11 Exam Period', category: 'exam-period' },
      { date: '2027-06-10', name: 'Year 8-11 Exam Period', category: 'exam-period' },
      { date: '2027-06-11', name: 'Year 8-11 Exam Period', category: 'exam-period' },
      { date: '2027-06-14', name: "King's Birthday Public Holiday", category: 'non-school' },
      { date: '2027-06-15', name: 'Year 8-11 Exam Period', category: 'exam-period' },
      { date: '2027-06-16', name: 'Year 8-11 Exams End', category: 'exam-period' },
      { date: '2027-06-17', name: 'VCE GAT / Report Writing Day', category: 'non-school' },
      { date: '2027-07-21', name: 'Year 8 Camp (no Year 8 classes)', category: 'camp' },
      { date: '2027-07-22', name: 'Year 8 Camp (no Year 8 classes)', category: 'camp' },
      { date: '2027-07-23', name: 'Year 8 Camp (no Year 8 classes)', category: 'camp' },
      { date: '2027-08-12', name: 'Student-Led Conferences (no classes)', category: 'whole-school-event' },
      { date: '2027-11-01', name: 'Pupil free day (staff only)', category: 'non-school' },
      { date: '2027-11-02', name: 'Melbourne Cup Day Holiday', category: 'non-school' },
      { date: '2027-11-11', name: 'Year 7-8 Exam Period', category: 'exam-period' },
      { date: '2027-11-12', name: 'Year 7-8 Exam Period', category: 'exam-period' },
      { date: '2027-11-15', name: 'Year 7-8 Exam Period', category: 'exam-period' },
      { date: '2027-11-16', name: 'Year 7-8 Exams End', category: 'exam-period' },
      { date: '2027-11-17', name: 'Years 7-9 Gala Day Celebrations', category: 'whole-school-event' },
    ];
  }
  if (year === 2026) {
    return [
      { date: '2026-03-09', name: 'Labour Day', category: 'non-school' },
      { date: '2026-04-03', name: 'Good Friday', category: 'non-school' },
      { date: '2026-06-08', name: "King's Birthday", category: 'non-school' },
      { date: '2026-11-03', name: 'Melbourne Cup Day', category: 'non-school' },
    ];
  }
  return [
    { date: `${year}-03-08`, name: 'Labour Day', category: 'non-school' },
    { date: `${year}-06-14`, name: "King's Birthday", category: 'non-school' },
    { date: `${year}-11-02`, name: 'Melbourne Cup Day', category: 'non-school' },
  ];
}

/**
 * 08ADVSCA timetable across Week A and Week B:
 * Mon P5 (14:10), Tue P3 (11:10), Thu P1 (09:00), Fri P1 (08:45).
 */
export function createDefaultTimetableSlots() {
  return [
    { id: 'a-mon-p5', cycle: 'A', weekday: 1, periodLabel: 'P5', startTime: '14:10', weight: 1 },
    { id: 'a-tue-p3', cycle: 'A', weekday: 2, periodLabel: 'P3', startTime: '11:10', weight: 1 },
    { id: 'a-thu-p1', cycle: 'A', weekday: 4, periodLabel: 'P1', startTime: '09:00', weight: 1 },
    { id: 'a-fri-p1', cycle: 'A', weekday: 5, periodLabel: 'P1', startTime: '08:45', weight: 1 },
    { id: 'b-mon-p5', cycle: 'B', weekday: 1, periodLabel: 'P5', startTime: '14:10', weight: 1 },
    { id: 'b-tue-p3', cycle: 'B', weekday: 2, periodLabel: 'P3', startTime: '11:10', weight: 1 },
    { id: 'b-thu-p1', cycle: 'B', weekday: 4, periodLabel: 'P1', startTime: '09:00', weight: 1 },
    { id: 'b-fri-p1', cycle: 'B', weekday: 5, periodLabel: 'P1', startTime: '08:45', weight: 1 },
  ];
}

/**
 * Determine recommended unit buffer periods from previous-year unit length (~20% cushion, clamped 2..12).
 * @param {number} unitInstructionalPeriods
 * @returns {number}
 */
export function computeRecommendedUnitBuffer(unitInstructionalPeriods) {
  const periods = Math.max(1, Number(unitInstructionalPeriods) || 0);
  return Math.max(2, Math.min(12, Math.ceil(periods * 0.2)));
}

/**
 * Convert relative unit href ('./what-is-an-element.html') to root-relative path from my-classes.html.
 * @param {string | undefined} href
 * @returns {string}
 */
function toElementsRootHref(href) {
  const clean = String(href || '').trim();
  if (!clean) return '';
  if (clean.startsWith('./')) {
    return `./elements-and-compounds/${clean.slice(2)}`;
  }
  return clean;
}

const STEP_UP_2026_COMPLETIONS = /** @type {Record<string, string>} */ ({
  'lesson-1': '2026-11-24',
  'lesson-2': '2026-11-27',
  'lesson-3': '2026-11-30',
  'lesson-4': '2026-12-04',
});

/**
 * Build the 08ADVSCA 2027 preset (also used as the default baseline for newly created classes).
 * Combines the uploaded 2027 SOC Key Dates CSVs, 08ADVSCA Mon/Tue/Thu/Fri timetable,
 * 2026 Step-Up completions (lesson-1..4 so the next uncompleted lesson starts Term 1), and the reordered 6-unit pre-exam sequence:
 * (1) Elements & Compounds, (2) Energy, (3) Electromagnetism, (4) Cells, (5) Body Systems, (6) Plate Tectonics.
 * @param {{ classId: string, schoolYear?: number }} opts
 */
export function create08Advsca2027Preset({ classId, schoolYear = DEFAULT_TIMELINE_SCHOOL_YEAR }) {
  const year = Number.isFinite(schoolYear) ? Math.min(2035, Math.max(2024, Math.trunc(schoolYear))) : DEFAULT_TIMELINE_SCHOOL_YEAR;
  const terms = createDefaultTerms(year);
  const holidays = createDefaultHolidays(year);
  const timetableSlots = createDefaultTimetableSlots();

  // Unit 1: Elements & Compounds (4 Step Up lessons in 2026; 12x1p Term 1 lessons + 2p rev + 3p buffer + 1p CAT 1 = 18p)
  const u1Items = ELEMENTS_LESSONS.map((lesson, idx) => {
    const isPublished = lesson.status === 'published';
    const completedDate = STEP_UP_2026_COMPLETIONS[lesson.id] || null;
    const shortId = lesson.id.replace('lesson-', 'l');
    return {
      id: `item-u1-${shortId}`,
      unitId: 'u1-elements',
      order: idx + 1,
      title: `L${lesson.number}: ${lesson.title}`,
      kind: lesson.id === 'lesson-10' || lesson.id === 'lesson-14' ? 'practical' : 'lesson',
      periodsNeeded: 1,
      pinnedDate: /** @type {string | null} */ (null),
      pinnedSlotId: /** @type {string | null} */ (null),
      completedDate,
      status: completedDate ? 'completed' : isPublished ? 'ready' : 'draft',
      unitRepoId: 'elements-and-compounds',
      resourceId: lesson.id,
      publicLessonHref: isPublished ? toElementsRootHref(lesson.href) : '',
      planHref: isPublished && lesson.planHref ? toElementsRootHref(lesson.planHref) : '',
      worksheetHref: isPublished && lesson.worksheetHref ? toElementsRootHref(lesson.worksheetHref) : '',
      sourceSummary: completedDate ? 'Completed in 2026 Year 8 Step Up.' : (lesson.summary || ''),
    };
  });

  u1Items.push(
    {
      id: 'item-u1-rev',
      unitId: 'u1-elements',
      order: u1Items.length + 1,
      title: 'Chemistry Revision & Spaced Practice Review',
      kind: 'revision',
      periodsNeeded: 2,
      pinnedDate: null,
      pinnedSlotId: null,
      completedDate: null,
      status: 'draft',
      unitRepoId: 'elements-and-compounds',
      resourceId: '',
      publicLessonHref: './elements-and-compounds/index.html',
      planHref: '',
      worksheetHref: '',
      sourceSummary: 'Consolidate nuclear physics, periodic trends, bonding, and reactions.',
    },
    {
      id: 'item-u1-cat',
      unitId: 'u1-elements',
      order: u1Items.length + 2,
      title: 'CAT 1: Elements, Compounds & Reactions Test',
      kind: 'assessment',
      periodsNeeded: 1,
      pinnedDate: `${year}-03-04`,
      pinnedSlotId: null,
      completedDate: null,
      status: 'pinned-assessment',
      unitRepoId: 'elements-and-compounds',
      resourceId: '',
      publicLessonHref: '',
      planHref: '',
      worksheetHref: '',
      sourceSummary: 'Auto-placed at the end of Unit 1 (Term 1 W6 Thu).',
    },
  );

  // Unit 2: Energy & Scientific Investigations (6x1p lessons + 2p rev + 5p open + 3p buffer + 4p CAT 2 = 20p)
  const u2Items = [
    { id: 'item-u2-1', unitId: 'u2-energy', order: 1, title: 'L1: Energy Transfer & Forms of Energy', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u2-2', unitId: 'u2-energy', order: 2, title: 'L2: Kinetic vs Potential Energy & Conservation', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u2-3', unitId: 'u2-energy', order: 3, title: 'L3: Energy Transformations & Efficiency', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u2-4', unitId: 'u2-energy', order: 4, title: 'L4: Heat Transfer — Conduction, Convection & Radiation', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u2-5', unitId: 'u2-energy', order: 5, title: 'L5: Insulators & Heating Rate Practical', kind: 'practical', periodsNeeded: 1 },
    { id: 'item-u2-6', unitId: 'u2-energy', order: 6, title: 'L6: Scientific Method, Variables & Hypothesis Design', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u2-7', unitId: 'u2-energy', order: 7, title: 'L7: Graphing Reliability & Pre-CAT Practice', kind: 'revision', periodsNeeded: 2 },
    {
      id: 'item-u2-cat',
      unitId: 'u2-energy',
      order: 8,
      title: 'CAT 2: Bouncing Balls Investigation & Poster',
      kind: 'assessment',
      periodsNeeded: 4,
      pinnedDate: `${year}-04-22`,
      status: 'pinned-assessment',
    },
  ].map((item) => ({
    pinnedDate: /** @type {string | null} */ (null),
    pinnedSlotId: /** @type {string | null} */ (null),
    completedDate: /** @type {string | null} */ (null),
    status: item.pinnedDate ? 'pinned-assessment' : 'draft',
    unitRepoId: '',
    resourceId: '',
    publicLessonHref: '',
    worksheetHref: '',
    sourceSummary: 'Adapted from 2026 08ADVSCA Energy & Investigations unit plan (1p per lesson).',
    ...item,
  }));

  // Unit 3: Electromagnetism & Semester 1 Exam (5x1p lessons + 2p rev + 7p open + 4p buffer + 1p CAT 3 + 4p Sem 1 rev = 23p + Sem 1 Exam)
  const u3Items = [
    { id: 'item-u3-1', unitId: 'u3-electromagnetism', order: 1, title: 'L1: Static Electricity, Charge & Lightning', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u3-2', unitId: 'u3-electromagnetism', order: 2, title: 'L2: Electric Circuits, Symbols & Current Flow', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u3-3', unitId: 'u3-electromagnetism', order: 3, title: 'L3: Series & Parallel Circuits Practical', kind: 'practical', periodsNeeded: 1 },
    { id: 'item-u3-4', unitId: 'u3-electromagnetism', order: 4, title: 'L4: Voltage, Current & Ohm\'s Law (V = IR)', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u3-5', unitId: 'u3-electromagnetism', order: 5, title: 'L5: Magnetism, Magnetic Fields & Electromagnets Prac', kind: 'practical', periodsNeeded: 1 },
    { id: 'item-u3-6', unitId: 'u3-electromagnetism', order: 6, title: 'L6: Electromagnetic Induction, Motors & Safety Review', kind: 'revision', periodsNeeded: 2 },
    {
      id: 'item-u3-cat',
      unitId: 'u3-electromagnetism',
      order: 7,
      title: 'CAT 3: Electromagnetism & Circuits Unit Test',
      kind: 'assessment',
      periodsNeeded: 1,
      pinnedDate: `${year}-05-31`,
      status: 'pinned-assessment',
    },
    { id: 'item-u3-7', unitId: 'u3-electromagnetism', order: 8, title: 'L7: Semester 1 Exam Revision & Practice Papers', kind: 'revision', periodsNeeded: 4 },
    {
      id: 'item-u3-exam',
      unitId: 'u3-electromagnetism',
      order: 9,
      title: 'Semester 1 Science Examination (Yr 8-11 Exam Week)',
      kind: 'assessment',
      periodsNeeded: 1,
      pinnedDate: `${year}-06-11`,
      status: 'pinned-assessment',
    },
  ].map((item) => ({
    pinnedDate: /** @type {string | null} */ (null),
    pinnedSlotId: /** @type {string | null} */ (null),
    completedDate: /** @type {string | null} */ (null),
    status: item.pinnedDate ? 'pinned-assessment' : 'draft',
    unitRepoId: '',
    resourceId: '',
    publicLessonHref: '',
    worksheetHref: '',
    sourceSummary: 'Adapted from 2026 08ADVSCA Electricity, Magnetism & Semester 1 Exam sequence (1p per lesson).',
    ...item,
  }));

  // Unit 4: Cells (6x1p lessons + 2p rev + 6p open + 3p buffer + 3p CAT 4 = 20p)
  const u4Items = [
    { id: 'item-u4-1', unitId: 'u4-cells', order: 1, title: 'L1: Living Things, MRS GREN & Unicellular Organisms', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u4-2', unitId: 'u4-cells', order: 2, title: 'L2: Cell Theory, Scale & Microscopy Units', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u4-3', unitId: 'u4-cells', order: 3, title: 'L3: Microscopes, Magnification & Wet Mount Prac', kind: 'practical', periodsNeeded: 1 },
    { id: 'item-u4-4', unitId: 'u4-cells', order: 4, title: 'L4: Plant vs Animal Cell Organelles & Prokaryotes', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u4-5', unitId: 'u4-cells', order: 5, title: 'L5: Specialised Cells, Onion & Elodea Practical', kind: 'practical', periodsNeeded: 1 },
    { id: 'item-u4-6', unitId: 'u4-cells', order: 6, title: 'L6: Photosynthesis, Respiration & Cell Disease', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u4-7', unitId: 'u4-cells', order: 7, title: 'L7: Cells Unit Review & Stained Slide Check', kind: 'revision', periodsNeeded: 2 },
    {
      id: 'item-u4-cat',
      unitId: 'u4-cells',
      order: 8,
      title: 'CAT 4: Microscopic Cell Adventure Project',
      kind: 'assessment',
      periodsNeeded: 3,
      pinnedDate: `${year}-08-05`,
      status: 'pinned-assessment',
    },
  ].map((item) => ({
    pinnedDate: /** @type {string | null} */ (null),
    pinnedSlotId: /** @type {string | null} */ (null),
    completedDate: /** @type {string | null} */ (null),
    status: item.pinnedDate ? 'pinned-assessment' : 'draft',
    unitRepoId: '',
    resourceId: '',
    publicLessonHref: '',
    worksheetHref: '',
    sourceSummary: 'Adapted from 2026 08ADVSCA Cells unit plan (1p per lesson).',
    ...item,
  }));

  // Unit 5: Body Systems (4x1p lessons + 2p rev + 7p open + 3p buffer + 2p CAT 5 = 18p)
  const u5Items = [
    { id: 'item-u5-1', unitId: 'u5-body-systems', order: 1, title: 'L1: Levels of Organisation & Digestive System', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u5-2', unitId: 'u5-body-systems', order: 2, title: 'L2: Digestive Enzymes & Whole Fish Dissection Prac', kind: 'practical', periodsNeeded: 1 },
    { id: 'item-u5-3', unitId: 'u5-body-systems', order: 3, title: 'L3: Respiratory System & Gas Exchange', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u5-4', unitId: 'u5-body-systems', order: 4, title: 'L4: Circulatory System & Heart Structure', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u5-5', unitId: 'u5-body-systems', order: 5, title: 'L5: Excretory System & Body Systems Review', kind: 'revision', periodsNeeded: 2 },
    {
      id: 'item-u5-cat',
      unitId: 'u5-body-systems',
      order: 6,
      title: 'CAT 5: Heart Dissection Practical & Lab Report',
      kind: 'assessment',
      periodsNeeded: 2,
      pinnedDate: `${year}-09-09`,
      status: 'pinned-assessment',
    },
  ].map((item) => ({
    pinnedDate: /** @type {string | null} */ (null),
    pinnedSlotId: /** @type {string | null} */ (null),
    completedDate: /** @type {string | null} */ (null),
    status: item.pinnedDate ? 'pinned-assessment' : 'draft',
    unitRepoId: '',
    resourceId: '',
    publicLessonHref: '',
    worksheetHref: '',
    sourceSummary: 'Adapted from 2026 08ADVSCA Body Systems sequence (1p per lesson).',
    ...item,
  }));

  // Unit 6: Plate Tectonics & Semester 2 Exam (5x1p lessons + 2p rev + 6p open + 4p buffer + 2p CAT 6 + 5p Sem 2 rev = 24p + Sem 2 Exam)
  const u6Items = [
    { id: 'item-u6-1', unitId: 'u6-plate-tectonics', order: 1, title: 'L1: Earth\'s Interior Layers & Continental Drift Evidence', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u6-2', unitId: 'u6-plate-tectonics', order: 2, title: 'L2: Seafloor Spreading, Convection & Plate Motion', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u6-3', unitId: 'u6-plate-tectonics', order: 3, title: 'L3: Divergent, Convergent & Transform Plate Boundaries', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u6-4', unitId: 'u6-plate-tectonics', order: 4, title: 'L4: Earthquakes, Seismic Waves & Epicentre Lab', kind: 'practical', periodsNeeded: 1 },
    { id: 'item-u6-5', unitId: 'u6-plate-tectonics', order: 5, title: 'L5: Volcanoes, Magma Viscosity & Ring of Fire', kind: 'lesson', periodsNeeded: 1 },
    { id: 'item-u6-6', unitId: 'u6-plate-tectonics', order: 6, title: 'L6: Tectonic Hazards, Mapping & Unit Review', kind: 'revision', periodsNeeded: 2 },
    {
      id: 'item-u6-cat',
      unitId: 'u6-plate-tectonics',
      order: 7,
      title: 'CAT 6: Plate Tectonics & Seismic Investigation',
      kind: 'assessment',
      periodsNeeded: 2,
      pinnedDate: `${year}-10-26`,
      status: 'pinned-assessment',
    },
    { id: 'item-u6-7', unitId: 'u6-plate-tectonics', order: 8, title: 'L7: Semester 2 Exam Revision & Practice Papers', kind: 'revision', periodsNeeded: 5 },
    {
      id: 'item-u6-exam',
      unitId: 'u6-plate-tectonics',
      order: 9,
      title: 'Semester 2 Science Examination (Yr 7-8 Exam Week)',
      kind: 'assessment',
      periodsNeeded: 1,
      pinnedDate: `${year}-11-12`,
      status: 'pinned-assessment',
    },
  ].map((item) => ({
    pinnedDate: /** @type {string | null} */ (null),
    pinnedSlotId: /** @type {string | null} */ (null),
    completedDate: /** @type {string | null} */ (null),
    status: item.pinnedDate ? 'pinned-assessment' : 'draft',
    unitRepoId: '',
    resourceId: '',
    publicLessonHref: '',
    worksheetHref: '',
    sourceSummary: 'New Year 8 Plate Tectonics sequence scheduled ahead of Semester 2 Exams (1p per lesson).',
    ...item,
  }));

  const units = [
    {
      id: 'u1-elements',
      order: 1,
      title: 'Unit 1: Elements & Compounds',
      preferredTermId: 't1',
      targetPeriods: 18,
      bufferPeriods: 3,
      bufferNote: 'L1–L4 completed in 2026 Step Up; Term 1 covers L5–L16 (1p each) + 2p rev + CAT 1 with a 3p safety buffer.',
    },
    {
      id: 'u2-energy',
      order: 2,
      title: 'Unit 2: Energy & Scientific Investigations (Draft)',
      preferredTermId: 't1',
      targetPeriods: 20,
      bufferPeriods: 3,
      bufferNote: '1p per lesson with 5 open lesson slots, 2p pre-CAT practice, 3p safety buffer, and a 4p Bouncing Balls CAT block.',
    },
    {
      id: 'u3-electromagnetism',
      order: 3,
      title: 'Unit 3: Electromagnetism & Sem 1 Exam (Draft)',
      preferredTermId: 't2',
      targetPeriods: 23,
      bufferPeriods: 4,
      bufferNote: '1p per lesson with 7 open lesson slots, 4p safety buffer, CAT 3, and 4p Sem 1 Exam Revision ahead of 8-16 Jun Exam Week.',
    },
    {
      id: 'u4-cells',
      order: 4,
      title: 'Unit 4: Cells (Draft)',
      preferredTermId: 't2',
      targetPeriods: 20,
      bufferPeriods: 3,
      bufferNote: '1p per lesson with 6 open lesson slots, 3p buffer, and Year 8 Camp (21-23 Jul) auto-cancelled inline.',
    },
    {
      id: 'u5-body-systems',
      order: 5,
      title: 'Unit 5: Body Systems (Draft)',
      preferredTermId: 't3',
      targetPeriods: 18,
      bufferPeriods: 3,
      bufferNote: '1p per lesson with 7 open lesson slots, 3p buffer, and Student-Led Conferences (12 Aug) auto-cancelled inline.',
    },
    {
      id: 'u6-plate-tectonics',
      order: 6,
      title: 'Unit 6: Plate Tectonics & Sem 2 Exam (Draft)',
      preferredTermId: 't3',
      targetPeriods: 24,
      bufferPeriods: 4,
      bufferNote: '1p per lesson with 6 open lesson slots, 4p buffer, CAT 6, and 5p Sem 2 Exam Revision ahead of 11-16 Nov Exams.',
    },
  ];

  return {
    classId: String(classId || 'draft-class'),
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    schoolYear: year,
    timezone: TIMELINE_TIMEZONE,
    terms,
    timetableSlots,
    holidays,
    missedSlots: [],
    units,
    items: [...u1Items, ...u2Items, ...u3Items, ...u4Items, ...u5Items, ...u6Items],
  };
}

/**
 * Detect whether a saved Firestore timeline plan was seeded with an earlier preset schema version
 * so it can auto-upgrade to TIMELINE_SCHEMA_VERSION (4: locked L1–L4 Step Up + L5–L16 Term 1 sequence).
 * Custom teacher-pasted outlines (which use `unit-*` IDs) return false and stay untouched.
 * @param {any} rawPlan
 * @returns {boolean}
 */
export function isLegacyPresetTimelinePlan(rawPlan) {
  if (!rawPlan || typeof rawPlan !== 'object') return false;
  const version = Number(rawPlan.schemaVersion) || 1;
  if (version >= TIMELINE_SCHEMA_VERSION) return false;
  const rawUnits = Array.isArray(rawPlan.units) ? rawPlan.units : [];
  return rawUnits.some((/** @type {any} */ u) => String(u?.id || '') === 'u1-elements');
}

/**
 * Auto-upgrade a legacy preset plan (schemaVersion 1 -> 4 full baseline reset keeping missedSlots;
 * schemaVersion 2/3 -> 4 non-destructive Unit 1 sync preserving teacher state and updating 1..16 numbering).
 * @param {string} classId
 * @param {any} rawPlan
 */
export function upgradeLegacyTimelinePlan(classId, rawPlan) {
  const version = Number(rawPlan?.schemaVersion) || 1;
  const year = Number.isFinite(Number(rawPlan?.schoolYear))
    ? Math.min(2035, Math.max(2024, Math.trunc(Number(rawPlan.schoolYear))))
    : DEFAULT_TIMELINE_SCHOOL_YEAR;
  const fresh = create08Advsca2027Preset({ classId, schoolYear: year });

  if (version < 2) {
    const rawMissed = Array.isArray(rawPlan?.missedSlots) ? rawPlan.missedSlots : [];
    const seenMissed = new Set();
    /** @type {Array<any>} */
    const preservedMissed = [];
    for (const m of rawMissed) {
      const slotKey = String(m?.slotKey || '').trim().slice(0, 96);
      const date = String(m?.date || '').trim();
      if (!slotKey || !/^\d{4}-\d{2}-\d{2}$/.test(date) || seenMissed.has(slotKey)) continue;
      seenMissed.add(slotKey);
      preservedMissed.push({
        slotKey,
        date,
        slotId: String(m?.slotId || '').trim().slice(0, 40),
        periodLabel: String(m?.periodLabel || '').trim().slice(0, 24),
        reason: String(m?.reason || 'other').trim().slice(0, 40),
        note: String(m?.note || '').trim().slice(0, 160),
      });
      if (preservedMissed.length >= 120) break;
    }
    return {
      ...fresh,
      missedSlots: preservedMissed,
    };
  }

  // schemaVersion 2/3 -> 4: sync u1-elements items non-destructively while keeping teacher state intact
  const freshU1Unit = fresh.units.find((u) => u.id === 'u1-elements');
  const freshU1Items = fresh.items.filter((it) => it.unitId === 'u1-elements');
  const freshU1Lessons = freshU1Items.filter((it) => Boolean(it.resourceId));
  const freshU1LessonIds = new Set(freshU1Lessons.map((it) => it.resourceId));
  const freshU1Rev = freshU1Items.find((it) => it.id === 'item-u1-rev');
  const freshU1Cat = freshU1Items.find((it) => it.id === 'item-u1-cat');

  const rawUnits = Array.isArray(rawPlan?.units) ? rawPlan.units : [];
  const nextUnits = rawUnits.map((/** @type {any} */ u) => {
    if (String(u?.id || '') !== 'u1-elements' || !freshU1Unit) return u;
    const prevNote = String(u?.bufferNote || '').trim();
    const isOldDefaultNote =
      !prevNote ||
      prevNote.startsWith('L1-L4 completed in 2026 Step Up') ||
      prevNote.startsWith('L1, L3, L5 & L6 completed in 2026 Step Up');
    return {
      ...u,
      bufferNote: isOldDefaultNote ? freshU1Unit.bufferNote : prevNote,
    };
  });

  const rawItems = Array.isArray(rawPlan?.items) ? rawPlan.items : [];
  const otherItems = rawItems.filter((/** @type {any} */ it) => String(it?.unitId || '') !== 'u1-elements');
  const rawU1Items = rawItems.filter((/** @type {any} */ it) => String(it?.unitId || '') === 'u1-elements');

  /** @type {Map<string, any>} */
  const existingByResource = new Map();
  let existingRev = null;
  let existingCat = null;
  /** @type {Array<any>} */
  const customU1Unpinned = [];
  /** @type {Array<any>} */
  const customU1Pinned = [];

  for (const it of rawU1Items) {
    const rid = String(it?.resourceId || '').trim();
    const id = String(it?.id || '').trim();
    if (rid && freshU1LessonIds.has(rid) && !existingByResource.has(rid)) {
      existingByResource.set(rid, it);
    } else if (id === 'item-u1-rev') {
      existingRev = it;
    } else if (id === 'item-u1-cat') {
      existingCat = it;
    } else if (it?.pinnedDate) {
      customU1Pinned.push(it);
    } else {
      customU1Unpinned.push(it);
    }
  }

  const syncedU1Lessons = freshU1Lessons.map((/** @type {any} */ freshIt) => {
    const prev = existingByResource.get(freshIt.resourceId);
    if (!prev) return { ...freshIt };
    return {
      ...prev,
      id: prev.id || freshIt.id,
      title: freshIt.title,
      kind: freshIt.kind,
      publicLessonHref: freshIt.publicLessonHref,
      planHref: freshIt.planHref || '',
      worksheetHref: freshIt.worksheetHref || '',
      sourceSummary: freshIt.sourceSummary,
    };
  });

  const mergedU1Items = [
    ...syncedU1Lessons,
    ...customU1Unpinned,
    ...(existingRev ? [existingRev] : freshU1Rev ? [freshU1Rev] : []),
    ...(existingCat ? [existingCat] : freshU1Cat ? [freshU1Cat] : []),
    ...customU1Pinned,
  ].map((it, idx) => ({
    ...it,
    order: idx + 1,
  }));

  return {
    ...rawPlan,
    classId: String(classId || rawPlan?.classId || 'draft-class'),
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    units: nextUnits,
    items: [...mergedU1Items, ...otherItems],
  };
}

/**
 * Default class timeline initializer delegates to the 08ADVSCA 2027 baseline preset.
 * @param {{ classId: string, schoolYear?: number }} opts
 */
export function createDefaultYearlyTimelinePlan(opts) {
  return create08Advsca2027Preset(opts);
}

/**
 * Parse one CSV line supporting quoted values with commas.
 * @param {string} line
 * @returns {string[]}
 */
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parse uploaded South Oakleigh College Key Dates CSV text (`Term,Week,Date,Day,Week_Note,Event,Category`)
 * into normalized term start/end boundaries and excluded non-teaching holiday/exam dates.
 *
 * @param {string} csvText
 * @param {{ fallbackYear?: number }} [opts]
 */
export function parseSocKeyDatesCsv(csvText, opts = {}) {
  const fallbackYear = Number(opts.fallbackYear) || DEFAULT_TIMELINE_SCHOOL_YEAR;
  const lines = String(csvText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  /** @type {Map<string, { id: string, name: string, minDate: string, maxDate: string }>} */
  const termBounds = new Map();
  /** @type {Map<string, { date: string, name: string, category: string }>} */
  const holidayMap = new Map();
  let detectedYear = fallbackYear;
  let parsedRows = 0;

  for (const line of lines) {
    const cols = parseCsvLine(line);
    if (cols.length < 3) continue;
    const termRaw = cols[0] || '';
    if (/^term$/i.test(termRaw)) continue; // header
    const dateMatch = String(cols[2] || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!dateMatch) continue;
    const dateKey = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
    detectedYear = Number.parseInt(dateMatch[1], 10) || detectedYear;
    parsedRows += 1;

    const termNumMatch = termRaw.match(/term\s*([1-4])/i);
    if (termNumMatch) {
      const tid = `t${termNumMatch[1]}`;
      const existing = termBounds.get(tid);
      if (!existing) {
        termBounds.set(tid, { id: tid, name: `Term ${termNumMatch[1]}`, minDate: dateKey, maxDate: dateKey });
      } else {
        if (dateKey < existing.minDate) existing.minDate = dateKey;
        if (dateKey > existing.maxDate) existing.maxDate = dateKey;
      }
    }

    const eventText = String(cols[5] || '').trim();
    const categoryText = String(cols[6] || '').trim();
    const combined = `${eventText} ${categoryText}`.toLowerCase();

    const isExcluded =
      /non school day|whole school event,\s*no classes|exam period|non-teaching day|pupil free/i.test(categoryText) ||
      /pupil free|report writing day|yr\s*8\s*camp|australia day|labour day|good friday|king'?s birthday|cup day|gala day|staff start|students start\s*\(yr\s*7/i.test(combined);

    if (isExcluded) {
      const label = (eventText || categoryText || 'Non-teaching day').replace(/\s+/g, ' ').trim().slice(0, 80);
      const category = /yr\s*8\s*camp|year\s*8\s*camp/i.test(combined)
        ? 'camp'
        : /exam\s*period|exams?\s*end/i.test(combined)
          ? 'exam-period'
          : /whole school event|carnival|walkathon|gala day|conference/i.test(combined)
            ? 'whole-school-event'
            : 'non-school';
      if (!holidayMap.has(dateKey)) {
        holidayMap.set(dateKey, { date: dateKey, name: label, category });
      }
    }
  }

  const defaultTerms = createDefaultTerms(detectedYear);
  const terms = defaultTerms.map((def) => {
    const b = termBounds.get(def.id);
    return b
      ? { ...def, startDate: b.minDate, endDate: b.maxDate }
      : def;
  });

  const holidays = [...holidayMap.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 60);

  return {
    schoolYear: detectedYear,
    parsedRows,
    terms,
    holidays,
  };
}

/**
 * Normalize loose date inputs (YYYY-MM-DD or DD/MM/YYYY) into ISO YYYY-MM-DD.
 * @param {string} raw
 * @param {number} defaultYear
 * @returns {string | null}
 */
function parseLooseDate(raw, defaultYear) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const iso = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (dmy) {
    const day = String(Number.parseInt(dmy[1], 10)).padStart(2, '0');
    const mon = String(Number.parseInt(dmy[2], 10)).padStart(2, '0');
    const yrRaw = dmy[3] ? Number.parseInt(dmy[3], 10) : defaultYear;
    const yr = yrRaw < 100 ? 2000 + yrRaw : yrRaw;
    return `${yr}-${mon}-${day}`;
  }
  return null;
}

/**
 * Match a pasted lesson title against live Elements & Compounds lessons so existing interactive decks link automatically.
 * @param {string} title
 */
function matchPublicElementLesson(title) {
  const norm = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!norm) return null;
  for (const lesson of ELEMENTS_LESSONS) {
    const lNorm = lesson.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (norm.includes(lNorm) || lNorm.includes(norm)) {
      return lesson;
    }
    if (norm.includes(`lesson ${lesson.number}`) || norm.startsWith(`l${lesson.number} `)) {
      return lesson;
    }
  }
  return null;
}

/**
 * Parse a teacher's pasted last-year outline (headings, bullets, numbered lines, pipe/tab columns,
 * period counts, pinned CAT dates, and optional buffer declarations) into timeline units + items.
 *
 * @param {string} rawText
 * @param {{ schoolYear?: number, terms?: Array<{ id: string, name: string }> }} [options]
 */
export function parseOutlineTextToDraftSeed(rawText, options = {}) {
  const schoolYear = Number(options.schoolYear) || DEFAULT_TIMELINE_SCHOOL_YEAR;
  const terms = Array.isArray(options.terms) && options.terms.length === 4 ? options.terms : createDefaultTerms(schoolYear);
  const lines = String(rawText || '').split(/\r?\n/);

  /** @type {Array<{ id: string, order: number, title: string, preferredTermId: string, targetPeriods: number | null, bufferPeriods: number | null, bufferNote: string }>} */
  const units = [];
  /** @type {Array<any>} */
  const items = [];
  /** @type {string[]} */
  const warnings = [];

  /** @type {any} */
  let currentUnit = null;
  let unitCounter = 0;

  /**
   * @param {string} label
   * @param {number} fallbackOrder
   */
  const inferTermId = (label, fallbackOrder) => {
    const lower = String(label || '').toLowerCase();
    if (lower.includes('term 1') || lower.includes('t1')) return terms[0].id;
    if (lower.includes('term 2') || lower.includes('t2')) return terms[1].id;
    if (lower.includes('term 3') || lower.includes('t3')) return terms[2].id;
    if (lower.includes('term 4') || lower.includes('t4')) return terms[3].id;
    const idx = Math.min(terms.length - 1, Math.max(0, fallbackOrder - 1));
    return terms[idx].id;
  };

  /**
   * @param {string} title
   * @param {string} [explicitTerm]
   */
  const ensureUnit = (title, explicitTerm = '') => {
    unitCounter += 1;
    const cleanTitle = String(title || `Unit ${unitCounter}`).trim().slice(0, 120);
    const id = `unit-${unitCounter}-${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || unitCounter}`;
    currentUnit = {
      id,
      order: unitCounter,
      title: cleanTitle,
      preferredTermId: inferTermId(explicitTerm || cleanTitle, unitCounter),
      targetPeriods: null,
      bufferPeriods: null,
      bufferNote: "Calculated from last year's outline pacing.",
    };
    units.push(currentUnit);
    return currentUnit;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Explicit buffer directive inside a unit: "Buffer: 4 periods"
    const bufferMatch = line.match(/^(?:[-*•]\s*)?buffer(?:\s*periods?)?\s*[:=-]\s*(\d+)/i);
    if (bufferMatch) {
      const unitRef = currentUnit || ensureUnit('Unit 1: Term 1 Sequence');
      unitRef.bufferPeriods = Math.max(0, Math.min(20, Number.parseInt(bufferMatch[1], 10)));
      unitRef.bufferNote = 'Explicitly set from pasted outline.';
      continue;
    }

    // Unit/Term heading detection
    const headingMatch =
      line.match(/^#{1,3}\s+(.+)$/) ||
      line.match(/^((?:unit|topic|module)\s*\d*\s*[:.-].+)$/i) ||
      line.match(/^(term\s*[1-4]\s*[:.-].+)$/i);
    if (headingMatch && !/^(?:lesson|l\d+|cat|exam|test)\b/i.test(headingMatch[1].trim())) {
      ensureUnit(headingMatch[1].trim());
      continue;
    }

    const activeUnit = currentUnit || ensureUnit('Unit 1: Course Sequence');

    // Clean bullet prefixes
    let body = line.replace(/^[-*•]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
    if (!body) continue;

    // Support pipe or tab-separated columns: Title | 2p | pinned 2027-03-23 | draft
    const segments = body.split(/\s*\|\s*|\t+/).map((s) => s.trim()).filter(Boolean);
    let titlePart = segments[0] || body;
    const metaText = segments.slice(1).join(' ');

    // Extract period count from "(2p)", "(2 periods)", "[3p]", or meta column
    let periodsNeeded = 1;
    const periodMatch =
      `${titlePart} ${metaText}`.match(/(?:\(|\[|\b)(\d+)\s*(?:p|per|period|periods)\b(?:\)|\])?/i);
    if (periodMatch) {
      periodsNeeded = Math.max(1, Math.min(8, Number.parseInt(periodMatch[1], 10)));
    }

    // Extract pinned date
    let pinnedDate = null;
    const pinnedMatch = `${titlePart} ${metaText}`.match(/(?:pinned|date|on)?\s*[:=]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)/i);
    const hasAssessmentKeyword = /\b(cat|exam|test|sac|assessment|quiz)\b/i.test(body);
    const hasPinKeyword = /\bpinned\b|\bfixed\b|\bcat\b|\bexam\b/i.test(body);
    if (pinnedMatch && (hasPinKeyword || metaText.includes(pinnedMatch[1]) || body.includes('['))) {
      pinnedDate = parseLooseDate(pinnedMatch[1], schoolYear);
    }

    const kind = hasAssessmentKeyword
      ? 'assessment'
      : /\b(prac|practical|lab|experiment|dissection)\b/i.test(body)
        ? 'practical'
        : /\b(revision|review|recap)\b/i.test(body)
          ? 'revision'
          : 'lesson';

    // Strip metadata brackets from title
    titlePart = titlePart
      .replace(/\s*\(\d+\s*(?:p|per|period|periods)\)\s*/gi, ' ')
      .replace(/\s*\[\s*(?:pinned|draft|ready|buffer)[^\]]*\]\s*/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    if (!titlePart) continue;

    const unitItemsCount = items.filter((i) => i.unitId === activeUnit.id).length;
    const matchedElementLesson = matchPublicElementLesson(titlePart);
    const isPublished = matchedElementLesson?.status === 'published';

    items.push({
      id: `item-${activeUnit.order}-${unitItemsCount + 1}`,
      unitId: activeUnit.id,
      order: unitItemsCount + 1,
      title: titlePart,
      kind,
      periodsNeeded,
      pinnedDate,
      pinnedSlotId: null,
      status: pinnedDate ? 'pinned-assessment' : isPublished ? 'ready' : 'draft',
      unitRepoId: matchedElementLesson ? 'elements-and-compounds' : '',
      resourceId: matchedElementLesson ? matchedElementLesson.id : '',
      publicLessonHref: isPublished && matchedElementLesson ? toElementsRootHref(matchedElementLesson.href) : '',
      planHref: isPublished && matchedElementLesson?.planHref ? toElementsRootHref(matchedElementLesson.planHref) : '',
      worksheetHref: isPublished && matchedElementLesson?.worksheetHref ? toElementsRootHref(matchedElementLesson.worksheetHref) : '',
      sourceSummary: "Imported from teacher's pasted outline.",
    });
  }

  // Compute recommended unit buffers if not explicitly specified in the pasted text
  const finalizedUnits = units.map((unit) => {
    const unitItems = items.filter((it) => it.unitId === unit.id);
    const unpinnedPeriods = unitItems.filter((it) => !it.pinnedDate).reduce((sum, it) => sum + it.periodsNeeded, 0);
    const bufferPeriods = unit.bufferPeriods === null
      ? computeRecommendedUnitBuffer(unpinnedPeriods)
      : unit.bufferPeriods;
    return {
      ...unit,
      bufferPeriods,
    };
  });

  if (finalizedUnits.length === 0 || items.length === 0) {
    warnings.push('No valid units or lessons were detected. Paste one lesson per line (e.g. "Unit 1: Chemistry" followed by "- Lesson 1: Atoms (2p)").');
  }

  const totalPeriods = items.reduce((s, i) => s + i.periodsNeeded, 0);
  const totalBufferPeriods = finalizedUnits.reduce((s, u) => s + u.bufferPeriods, 0);

  return {
    units: finalizedUnits,
    items,
    warnings,
    stats: {
      unitCount: finalizedUnits.length,
      itemCount: items.length,
      assessmentCount: items.filter((i) => i.kind === 'assessment').length,
      totalPeriods,
      totalBufferPeriods,
    },
  };
}
