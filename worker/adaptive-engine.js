/**
 * Deterministic PRNG, Parametric Question Generator, Fine-Grained Micro-Skill Selector,
 * Mastery Rubric Evaluator, and Misconception Diagnostic Engine for Timed Adaptive Tests.
 *
 * Modular implementation resides under ./adaptive/*.js.
 */

export {
  DEFAULT_ADAPTIVE_CONFIG,
  DEFAULT_RUBRIC_LEVELS,
  hashSeed,
  createRng,
  seededShuffle,
  normalizeSignedCharge,
  normalizeShellInput,
} from './adaptive/utils.js';

export {
  PARAMETRIC_TEMPLATE_CATALOG,
  createLessons1To4AdaptiveSampleDraft,
} from './adaptive/catalog.js';

export { materializeAdaptiveTurn } from './adaptive/materialize.js';

export {
  evaluateTurnResponse,
  selectNextAdaptiveTurn,
  evaluateAdaptiveOutcome,
} from './adaptive/evaluation.js';
