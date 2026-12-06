// @ts-check

export { getCriterionText, getLessonCriteria, resolveSlideSection } from '../../../assets/lesson-criteria.js';

/** @type {import('../../../assets/lesson-criteria.js').Lesson[]} */
export const LESSONS = [
  {
    id: 'lesson-1',
    status: 'published',
    projectionDeck: true,
    number: 1,
    contentId: 'fixture-balanced-forces',
    title: 'Balanced and Unbalanced Forces',
    href: './balanced-forces.html',
    worksheetHref: './lesson-1-worksheet.html',
    summary: 'Identify balanced and unbalanced forces on everyday objects and predict resulting changes in motion.',
    successCriteria: [
      {
        id: 'sc-1',
        label: 'Net force & equilibrium',
        text: 'Distinguish balanced forces (zero net force) from unbalanced forces (non-zero net force).',
      },
      {
        id: 'sc-2',
        label: 'Force diagrams & motion',
        text: 'Draw and interpret simple free-body arrow diagrams to predict speed or direction changes.',
      },
    ],
  },
];

export const PUBLISHED_LESSONS = LESSONS.filter((lesson) => lesson.status === 'published');
