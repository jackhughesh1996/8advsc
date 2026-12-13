/**
 * Shared deterministic PRNG, normalization, and field-matching helpers
 * for adaptive tests and question-bank parametric generation.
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

export function normalizeTextToken(raw, caseSensitive = false) {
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

export function parseLeadingNum(raw) {
  const cleaned = normalizeTextToken(raw, false).replace(/,/g, '');
  const m = cleaned.match(/^([+-]?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

export function matchSingleFieldValue(rawValue, fieldMeta) {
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
