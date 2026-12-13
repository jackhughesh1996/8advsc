import { startPresenter } from './presenter.js';
/**
 * Shared classroom interactivity, persistence, and Periodic Table engine
 * for the "Elements and Compounds" unit.
 */

import { LESSONS } from './lessons.js';
import LESSON_ACTIVITY_IDS from './lesson-activity-ids.js';
import { ELEMENTS, ensurePeriodicTableModal } from '../../assets/periodic-table-modal.js';
import {
  bootstrapUnitApp,
  loadProgress as sharedLoadProgress,
  saveProgress as sharedSaveProgress,
  getLessonState as sharedGetLessonState,
  setActivityResult as sharedSetActivityResult,
  registerLessonActivityCount as sharedRegisterLessonActivityCount,
  clearProgress as sharedClearProgress,
  getCurrentLessonId,
  updateLessonProgressBar as sharedUpdateLessonProgressBar,
  renderUnitHubCards as sharedRenderUnitHubCards,
  initMCQ,
  initReflection,
} from '../../assets/unit-app.js';

export { LESSONS, ELEMENTS, getCurrentLessonId, initMCQ, initReflection };

export const STORAGE_KEY = 'elements_compounds_unit_v2';

/* ==========================================================================
   localStorage Persistence & Progress Delegates (Shared Unit Engine)
   ========================================================================== */

export function loadProgress() {
  return sharedLoadProgress();
}

export function saveProgress(state) {
  return sharedSaveProgress(state);
}

export function getLessonState(lessonId) {
  return sharedGetLessonState(lessonId);
}

export function setActivityResult(lessonId, activityId, payload, totalActivitiesOnPage) {
  return sharedSetActivityResult(lessonId, activityId, payload, totalActivitiesOnPage, undefined, LESSON_ACTIVITY_IDS);
}

export function registerLessonActivityCount(lessonId, count) {
  return sharedRegisterLessonActivityCount(lessonId, count);
}

export function clearProgress(scopeLessonId = null) {
  return sharedClearProgress(scopeLessonId);
}

export function updateLessonProgressBar(lessonId = getCurrentLessonId()) {
  return sharedUpdateLessonProgressBar(lessonId);
}

export function renderUnitHubCards() {
  return sharedRenderUnitHubCards(undefined, LESSON_ACTIVITY_IDS);
}

/* ==========================================================================
   Chemistry Unit Bootstrapping (Delegates Shared Core to assets/unit-app.js)
   ========================================================================== */

const slideAdvanceHandlers = new WeakMap();
const slideRetreatHandlers = new WeakMap();

const optionalActivityTypes = [
  'classify',
  'table',
  'particle-match',
  'symbol-speller',
  'symbol-quiz',
  'pt-class-map',
  'detective',
  'metal-poster',
  'atom-label',
  'subatomic-table',
  'problem-set',
  'rubric-explain',
  'multi-quiz',
  'trend-visualizer',
  'trend-challenge',
];

const widgetActivityExports = new Map(
  Object.entries({
    first20: 'initFirst20Explorer',
    'atom-sea-builder': 'initAtomSeaBuilder',
    'shell-builder': 'initShellBuilder',
  })
);

const cosmicActivityExports = new Map(
  Object.entries({
    'cosmic-timeline': 'initCosmicTimeline',
    'fusion-box': 'initFusionBox',
    'star-layers': 'initStarLayers',
    'extreme-conditions': 'initExtremeConditions',
    'origins-periodic-table': 'initOriginsPeriodicTable',
    'abundance-chart': 'initAbundanceChart',
    'nuclear-stability': 'initNuclearStability',
    'earth-crust': 'initEarthCrustComparison',
  })
);

export function initSlideshow(lessonId) {
  startPresenter(lessonId, {
    loadProgress,
    saveProgress,
    getLessonState,
    ensurePeriodicTableModal,
    slideAdvanceHandlers,
    slideRetreatHandlers,
  });
}

export async function initUnitApp() {
  await bootstrapUnitApp({
    activityIdsByLesson: LESSON_ACTIVITY_IDS,
    slideAdvanceHandlers,
    slideRetreatHandlers,
    contextExtras: { ELEMENTS },
    ensurePeriodicTableModal,
    ensureAiGuideModal: () => import('./ai-guide-modal.js').then((mod) => mod.ensureAiGuideModal()),
    async prepareDynamicHandlers({ activityEls, handlers, context }) {
      const loaders = [];

      if (activityEls.some((el) => widgetActivityExports.has(el.dataset.activity))) {
        loaders.push(
          import('./lesson-widgets.js')
            .then((widgets) => {
              widgetActivityExports.forEach((name, type) => handlers.set(type, widgets[name]));
            })
            .catch((error) => {
              console.error('Could not load lesson interactive widgets', error);
            })
        );
      }

      if (activityEls.some((el) => cosmicActivityExports.has(el.dataset.activity))) {
        loaders.push(
          Promise.all([import('./lesson-3-sims.js'), import('./cosmic-scenes.js')])
            .then(([simulations, scenes]) => {
              context.createCosmicScenes = scenes.createCosmicScenes;
              cosmicActivityExports.forEach((name, type) => handlers.set(type, simulations[name]));
            })
            .catch((error) => {
              console.error('Could not load Lesson 3 activities', error);
            })
        );
      }

      const lesson6ActivityTypes = new Set([
        'bond-predictor',
        'formula-counter',
        'formula-fixer',
        'bonding-synthesis',
      ]);
      if (activityEls.some((el) => lesson6ActivityTypes.has(el.dataset.activity))) {
        loaders.push(
          import('./chemical-bonding-activities.js')
            .then(({ initBondPredictor, initFormulaCounter, initFormulaFixer, initBondingSynthesis }) => {
              handlers.set('bond-predictor', initBondPredictor);
              handlers.set('formula-counter', initFormulaCounter);
              handlers.set('formula-fixer', initFormulaFixer);
              handlers.set('bonding-synthesis', initBondingSynthesis);
            })
            .catch((error) => {
              console.error('Could not load Lesson 6 activities', error);
            })
        );
      }

      if (loaders.length) await Promise.all(loaders);
    },
    async afterActivitiesInit({ context }) {
      const teacherFirst20Els = Array.from(document.querySelectorAll('[data-teacher-demo="first20"]'));
      const bindingCurveEls = Array.from(document.querySelectorAll('[data-binding-curve-explorer]'));
      if (teacherFirst20Els.length > 0 || bindingCurveEls.length > 0) {
        try {
          const { initFirst20Explorer, initBindingCurveExplorer } = await import('./lesson-widgets.js');
          teacherFirst20Els.forEach((el) => initFirst20Explorer(el, null, 0, context));
          bindingCurveEls.forEach((el) => initBindingCurveExplorer(el));
        } catch (error) {
          console.error('Could not load deferred slide widgets', error);
        }
      }

      const l6PeriodicEls = Array.from(document.querySelectorAll('[data-l6-periodic-table]'));
      if (l6PeriodicEls.length > 0) {
        try {
          const { initBondingPeriodicTable } = await import('./chemical-bonding-activities.js');
          l6PeriodicEls.forEach((el) => initBondingPeriodicTable(el, ELEMENTS));
        } catch (error) {
          console.error('Could not load Lesson 6 Periodic Table widget', error);
        }
      }
    },
    loadOptionalActivities({ activityEls, context, lessonId, totalActivities }) {
      const optionalEls = activityEls.filter((el) => optionalActivityTypes.includes(el.dataset.activity));
      if (optionalEls.length) {
        import('./optional-activities.js')
          .then(({ createOptionalActivityHandlers }) => {
            const optional = createOptionalActivityHandlers(context);
            for (const el of optionalEls) optional[el.dataset.activity](el, lessonId, totalActivities);
          })
          .catch((error) => console.error('Could not load optional activities', error));
      }
    },
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initUnitApp);
} else {
  initUnitApp();
}

window.UnitApp = {
  LESSONS,
  ELEMENTS,
  loadProgress,
  clearProgress,
  updateLessonProgressBar,
  renderUnitHubCards,
};
