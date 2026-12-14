// @ts-check
import { LESSONS as ELEMENTS_LESSONS } from '../elements-and-compounds/assets/lessons.js';
import { LESSONS as FIXTURE_LESSONS } from '../fixtures/second-unit/assets/lessons.js';

export {
  getCriterionText,
  getDefaultLevelLabel,
  getSubCriteria,
  getLessonCriteria,
  deriveScRubric,
  deriveLessonRubrics,
  deriveTestRubric,
  computeScLevelAttainment,
  deriveBlueprintTargetStatus,
  renderRubricsMarkdown,
  resolveSlideSection,
} from './lesson-criteria.js';

export const COURSE = {
  id: 'year-8-advanced-science',
  title: 'Year 8 Advanced Science',
  school: 'South Oakleigh College',
  description:
    'Whole-year course hub for Year 8 Advanced Science interactive classroom presentations, worksheets and lesson plans.',
  githubPagesRootUrl: 'https://jackhughesh1996.github.io/8advsc/',
};

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   eyebrow?: string,
 *   status: 'live' | 'fixture',
 *   term?: string,
 *   href: string,
 *   dir: string,
 *   hubPage: string,
 *   simsDir?: string,
 *   legacyDeckPattern?: string,
 *   extraPages?: string[],
 *   summary: string,
 *   storyline?: string[],
 *   storageKey: string,
 *   overrideCachePrefix: string,
 *   mediaCachePrefix: string,
 *   compassUrlKey: string,
 *   githubPagesBaseUrl: string,
 *   tools: { periodicTable: boolean, timer: boolean, slideEditor: boolean },
 *   lessons: import('./lesson-criteria.js').Lesson[],
 * }} CourseUnit
 */

/** @type {CourseUnit[]} */
export const UNITS = [
  {
    id: 'elements-and-compounds',
    title: 'Elements and Compounds',
    eyebrow: 'Chemical Sciences',
    status: 'live',
    href: './elements-and-compounds/',
    dir: 'elements-and-compounds',
    hubPage: 'elements-and-compounds/index.html',
    simsDir: 'elements-and-compounds/sims',
    legacyDeckPattern: '^lesson-\\d+(?:b|-(?:plan|worksheet))?\\.html$',
    extraPages: [
      'elements-and-compounds/lesson-template.html',
      'elements-and-compounds/lesson-template-plan.html',
    ],
    summary:
      'Trace matter from atoms, stars and nuclear decay to the Periodic Table, chemical bonding, properties and reactions.',
    storyline: [
      'Atoms',
      'Stars',
      'Radiation',
      'Fission & Fusion',
      'Half-Life',
      'Trends',
      'Bonding',
      'Properties & Reactions',
    ],
    storageKey: 'elements_compounds_unit_v2',
    overrideCachePrefix: 'elements_compounds_slide_overrides_v1:',
    mediaCachePrefix: 'elements_compounds_slide_media_v1:',
    compassUrlKey: 'elements_compounds_compass_base_url_v1',
    githubPagesBaseUrl: 'https://jackhughesh1996.github.io/8advsc/elements-and-compounds/',
    tools: {
      periodicTable: true,
      timer: true,
      slideEditor: true,
    },
    lessons: ELEMENTS_LESSONS,
  },
  {
    id: 'forces-and-motion-fixture',
    title: 'Forces and Motion (Test Fixture)',
    eyebrow: 'Physical Sciences Fixture',
    status: 'fixture',
    href: './fixtures/second-unit/',
    dir: 'fixtures/second-unit',
    hubPage: 'fixtures/second-unit/index.html',
    summary:
      'Minimal non-chemistry second-unit fixture verifying shared presenter, worksheets and storage isolation.',
    storageKey: 'unit_forces_motion_fixture_v1',
    overrideCachePrefix: 'unit_forces_motion_fixture_overrides_v1:',
    mediaCachePrefix: 'unit_forces_motion_fixture_media_v1:',
    compassUrlKey: 'unit_forces_motion_fixture_compass_v1',
    githubPagesBaseUrl: 'https://jackhughesh1996.github.io/8advsc/fixtures/second-unit/',
    tools: {
      periodicTable: false,
      timer: true,
      slideEditor: true,
    },
    lessons: FIXTURE_LESSONS,
  },
];

export const LIVE_UNITS = UNITS.filter((unit) => unit.status === 'live');

/**
 * @param {string | undefined | null} unitId
 * @returns {CourseUnit | undefined}
 */
export function getUnitById(unitId) {
  if (!unitId) return undefined;
  return UNITS.find((unit) => unit.id === unitId);
}

/**
 * @param {Document | undefined} [doc]
 * @param {Location | { pathname?: string } | undefined} [loc]
 * @returns {CourseUnit}
 */
export function resolveUnitForDocument(doc, loc) {
  const attrId = doc?.body?.dataset?.unitId;
  if (attrId) {
    const matched = getUnitById(attrId);
    if (matched) return matched;
  }

  const pathname = String(loc?.pathname || '');
  const pathMatched = UNITS.find((unit) => pathname.includes(`/${unit.dir}/`) || pathname.endsWith(`/${unit.dir}`));
  return pathMatched || UNITS[0];
}

/**
 * Group units cleanly by optional `term` strings while preserving teaching order.
 * Units without `term` remain ungrouped (empty heading) without requiring term labels.
 *
 * @param {CourseUnit[]} [units]
 * @returns {{ term: string | null, units: CourseUnit[] }[]}
 */
export function groupUnitsByTerm(units = LIVE_UNITS) {
  /** @type {{ term: string | null, units: CourseUnit[] }[]} */
  const groups = [];
  /** @type {Map<string, { term: string | null, units: CourseUnit[] }>} */
  const keyed = new Map();

  for (const unit of units) {
    const termLabel = typeof unit.term === 'string' && unit.term.trim() ? unit.term.trim() : null;
    if (!termLabel) {
      const last = groups[groups.length - 1];
      if (last && last.term === null) {
        last.units.push(unit);
      } else {
        groups.push({ term: null, units: [unit] });
      }
      continue;
    }

    let bucket = keyed.get(termLabel);
    if (!bucket) {
      bucket = { term: termLabel, units: [] };
      keyed.set(termLabel, bucket);
      groups.push(bucket);
    }
    bucket.units.push(unit);
  }

  return groups;
}
