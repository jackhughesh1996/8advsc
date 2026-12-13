import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { UNITS } from '../assets/course.js';
import { getSubCriteria, getDefaultLevelLabel } from '../assets/lesson-criteria.js';
import {
  PARAMETRIC_TEMPLATE_CATALOG,
  materializeAdaptiveTurn,
} from '../worker/adaptive-engine.js';
import { lintQuestionItem } from '../assets/question-quality-linter.js';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const VALID_TEMPLATE_KEYS = new Set(PARAMETRIC_TEMPLATE_CATALOG.map((t) => t.key));
const WRITTEN_ONLY_TEMPLATE_KEYS = new Set(
  PARAMETRIC_TEMPLATE_CATALOG.filter((t) => t.writtenOnly).map((t) => t.key)
);
const VALID_KINDS = new Set([
  'static_mcq',
  'short_auto',
  'short_clozes',
  'parametric_mcq',
  'parametric_structured',
  'written_synthesis',
]);
const VALID_DEFAULT_STATUSES = new Set(['draft', 'approved']);

function extractVisibleText(node) {
  if (!node) return '';
  if (node.nodeName === '#text') return node.value || '';
  if (
    node.tagName === 'script' ||
    node.tagName === 'style' ||
    node.tagName === 'template' ||
    node.tagName === 'noscript'
  ) {
    return '';
  }
  if (node.tagName === 'svg') {
    // Keep readable <text> captions inside diagrams while omitting path coordinates
    const parts = [];
    const walkSvg = (n) => {
      if (!n) return;
      if (n.tagName === 'text' || n.tagName === 'tspan') {
        const t = (n.childNodes || [])
          .filter((c) => c.nodeName === '#text')
          .map((c) => c.value || '')
          .join(' ')
          .trim();
        if (t) parts.push(t);
      }
      (n.childNodes || []).forEach(walkSvg);
    };
    walkSvg(node);
    return parts.length ? ` ${parts.join(' ')} ` : '';
  }
  const blockTags = new Set([
    'p', 'li', 'h1', 'h2', 'h3', 'h4', 'div', 'tr', 'td', 'th', 'figcaption', 'dt', 'dd', 'blockquote',
  ]);
  const inner = (node.childNodes || []).map(extractVisibleText).join('');
  return blockTags.has(node.tagName) ? `\n${inner}\n` : inner;
}

function normalizeSlideText(raw) {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function hashSlideText(normalizedText) {
  return crypto.createHash('sha256').update(normalizedText, 'utf8').digest('hex').slice(0, 12);
}

function containsVisualNode(node) {
  if (!node) return false;
  if (node.tagName === 'svg' || node.tagName === 'table' || node.tagName === 'img' || node.tagName === 'figure') {
    return true;
  }
  return Array.isArray(node.childNodes) && node.childNodes.some(containsVisualNode);
}

/**
 * Parse every published slideshow HTML deck in a unit and produce a deterministic Slide Grounding Index.
 */
export function extractUnitSlideIndex(unit, baseRootDir = rootDir) {
  const unitDir = path.resolve(baseRootDir, unit.dir);
  const lessonsIndex = {};

  for (const lesson of unit.lessons || []) {
    if (!lesson.href) continue;
    const deckPath = path.resolve(unitDir, lesson.href);
    const slides = [];

    if (fs.existsSync(deckPath)) {
      const doc = parse(fs.readFileSync(deckPath, 'utf8'));
      let slideNumber = 0;

      function visit(node) {
        if (node.tagName === 'section') {
          const attrs = Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
          const classes = (attrs.class || '').split(/\s+/).filter(Boolean);
          if (classes.includes('slide')) {
            slideNumber += 1;
            const slideId = String(attrs['data-slide-id'] || '').trim();
            const title = String(attrs['data-slide-title'] || `Slide ${slideNumber}`).trim();
            const scIds = String(attrs['data-sc-ids'] || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            const scMode = String(attrs['data-sc-mode'] || '').trim();
            const normalized = normalizeSlideText(extractVisibleText(node));
            const textHash = hashSlideText(normalized);
            const excerpt = normalized.length > 620 ? `${normalized.slice(0, 617).trimEnd()}…` : normalized;
            const hasVisual = containsVisualNode(node);
            slides.push({
              slideId,
              slideNumber,
              title,
              scIds,
              scMode,
              hasVisual,
              textHash,
              excerpt,
            });
            return;
          }
        }
        (node.childNodes || []).forEach(visit);
      }

      visit(doc);
    } else if (lesson.status === 'published') {
      continue;
    }

    lessonsIndex[lesson.id] = {
      lessonId: lesson.id,
      lessonNumber: lesson.number,
      title: lesson.title,
      status: lesson.status,
      href: lesson.href,
      successCriteria: (lesson.successCriteria || []).map((sc, i) => {
        if (typeof sc === 'string') {
          return { id: `sc-${i + 1}`, label: `SC ${i + 1}`, text: sc, maxLevel: 1, subCriteria: [] };
        }
        const subCriteria = getSubCriteria(sc);
        const maxLevel = subCriteria.length > 0 ? Math.max(...subCriteria.map((s) => s.level)) : 1;
        return {
          id: sc.id,
          label: sc.label,
          text: sc.text,
          maxLevel,
          subCriteria,
        };
      }),
      slides,
    };
  }

  return lessonsIndex;
}

/**
 * Pure validation function for a unit question bank against the extracted slide index.
 * Returns `{ ok, errors, warnings, normalizedBank }`.
 */
export function validateQuestionBank({ unit, bank, slideIndex }) {
  const errors = [];
  const warnings = [];

  if (!bank || typeof bank !== 'object') {
    return { ok: false, errors: ['Question bank JSON must be an object.'], warnings, normalizedBank: null };
  }
  if (bank.unitId !== unit.id) {
    errors.push(`Bank unitId "${bank.unitId}" does not match unit "${unit.id}".`);
  }
  if (!Array.isArray(bank.microSkills) || bank.microSkills.length === 0) {
    errors.push('Bank must define at least one microSkill.');
  }
  if (!Array.isArray(bank.items) || bank.items.length === 0) {
    errors.push('Bank must define at least one question item.');
  }

  const subCriteriaByKey = new Map(); // `${lessonId}::${scId}` -> SubCriterion[]
  const subCriteriaById = new Map(); // subId -> { lessonId, scId, sub, maxLevel, lessonStatus }
  const seenSubIds = new Set();

  for (const [lessonId, lessonInfo] of Object.entries(slideIndex || {})) {
    const isPublished = lessonInfo.status === 'published';
    for (const sc of lessonInfo.successCriteria || []) {
      const key = `${lessonId}::${sc.id}`;
      const subList = Array.isArray(sc.subCriteria) ? sc.subCriteria : [];
      subCriteriaByKey.set(key, subList);

      if (subList.length === 0) {
        if (isPublished) {
          errors.push(`Published Success Criterion ${lessonId} ${sc.id} must define at least one subCriteria[] entry in lessons.js.`);
        } else {
          warnings.push(`Draft Success Criterion ${lessonId} ${sc.id} does not yet define subCriteria[] in lessons.js.`);
        }
        continue;
      }

      const distinctLevels = [...new Set(subList.map((s) => Number(s.level)))].sort((a, b) => a - b);
      const contiguous = distinctLevels.every((lvl, idx) => Number.isInteger(lvl) && lvl === idx + 1);
      if (!contiguous) {
        const msg = `Success Criterion ${lessonId} ${sc.id} subCriteria[] levels must form contiguous integers 1..K (found: ${distinctLevels.join(', ')}).`;
        if (isPublished) errors.push(msg);
        else warnings.push(msg);
      }

      const maxLevel = Number(sc.maxLevel || distinctLevels[distinctLevels.length - 1] || 1);
      for (const sub of subList) {
        if (!sub?.id || !/^[a-zA-Z0-9_-]{1,64}$/.test(sub.id)) {
          errors.push(`Invalid subCriteria id "${sub?.id || ''}" on ${lessonId} ${sc.id}.`);
          continue;
        }
        if (seenSubIds.has(sub.id)) {
          errors.push(`Duplicate subCriteria id "${sub.id}" across lessons.js.`);
        }
        seenSubIds.add(sub.id);
        if (!String(sub.label || '').trim() || !String(sub.canDo || '').trim()) {
          errors.push(`Sub-criterion "${sub.id}" (${lessonId} ${sc.id}) must include non-empty label and canDo.`);
        }
        subCriteriaById.set(sub.id, {
          lessonId,
          scId: sc.id,
          sub,
          maxLevel,
          lessonStatus: lessonInfo.status,
        });
      }
    }
  }

  const skillIds = new Set();
  const skillMap = new Map();
  const skillsByScKey = new Map(); // `${lessonId}::${scId}` -> skill[]

  for (const sk of bank.microSkills || []) {
    if (!sk?.skillId || !/^[a-zA-Z0-9_-]{1,64}$/.test(sk.skillId)) {
      errors.push(`Invalid microSkill skillId: "${sk?.skillId || ''}".`);
      continue;
    }
    if (skillIds.has(sk.skillId)) {
      errors.push(`Duplicate microSkill skillId: "${sk.skillId}".`);
    }
    skillIds.add(sk.skillId);
    skillMap.set(sk.skillId, sk);
    if (!sk.label || !sk.lessonId || !sk.scId) {
      errors.push(`microSkill "${sk.skillId}" must include lessonId, scId, and label (each sub-skill belongs to one Success Criterion).`);
    } else {
      const scKey = `${sk.lessonId}::${sk.scId}`;
      if (!skillsByScKey.has(scKey)) skillsByScKey.set(scKey, []);
      skillsByScKey.get(scKey).push(sk);

      if (slideIndex?.[sk.lessonId]) {
        const validScs = new Set((slideIndex[sk.lessonId].successCriteria || []).map((c) => c.id));
        if (!validScs.has(sk.scId)) {
          errors.push(`microSkill "${sk.skillId}" references unknown scId "${sk.scId}" for ${sk.lessonId}.`);
        }
      }
    }
  }

  // Verify 1-to-1 parity between lessons.js subCriteria[] and question-bank.json microSkills[]
  for (const [lessonId, lessonInfo] of Object.entries(slideIndex || {})) {
    const isPublished = lessonInfo.status === 'published';
    for (const sc of lessonInfo.successCriteria || []) {
      const scKey = `${lessonId}::${sc.id}`;
      const subList = subCriteriaByKey.get(scKey) || [];
      const bankSkills = skillsByScKey.get(scKey) || [];
      if (subList.length === 0) continue;

      const bankIds = new Set(bankSkills.map((s) => s.skillId));
      const subIds = new Set(subList.map((s) => s.id));

      for (const sub of subList) {
        if (!bankIds.has(sub.id)) {
          const msg = `Sub-criterion "${sub.id}" (${lessonId} ${sc.id}) is missing a matching microSkills[] entry in question-bank.json.`;
          if (isPublished) errors.push(msg);
          else warnings.push(msg);
        }
      }
      for (const sk of bankSkills) {
        if (!subIds.has(sk.skillId)) {
          const msg = `microSkill "${sk.skillId}" (${lessonId} ${sc.id}) does not match any subCriteria[].id in lessons.js.`;
          if (isPublished) errors.push(msg);
          else warnings.push(msg);
        }
      }
    }
  }

  const misconceptions = bank.misconceptions && typeof bank.misconceptions === 'object' ? bank.misconceptions : {};
  const misconceptionIds = new Set(Object.keys(misconceptions));

  const seenItemIds = new Set();
  const scCoverage = new Map(); // `${lessonId}::${scId}` -> count
  const subModeCoverage = new Map(); // skillId -> { sp: number, fmt: number }

  for (const [lessonId, lessonInfo] of Object.entries(slideIndex || {})) {
    if (lessonInfo.status !== 'published') continue;
    for (const sc of lessonInfo.successCriteria || []) {
      scCoverage.set(`${lessonId}::${sc.id}`, 0);
    }
  }

  for (const item of bank.items || []) {
    const id = item?.itemId || '(missing-id)';
    if (!item?.itemId || !/^[a-zA-Z0-9_-]{1,64}$/.test(item.itemId)) {
      errors.push(`Item has missing or invalid itemId: "${id}".`);
      continue;
    }
    if (seenItemIds.has(item.itemId)) {
      errors.push(`Duplicate itemId "${item.itemId}".`);
    }
    seenItemIds.add(item.itemId);

    if (!VALID_KINDS.has(item.kind)) {
      errors.push(`Item "${id}" has unsupported kind "${item.kind}".`);
    }
    if (![1, 2, 3].includes(Number(item.tier))) {
      errors.push(`Item "${id}" must have tier 1, 2, or 3.`);
    }
    if (!skillIds.has(item.skillId)) {
      errors.push(`Item "${id}" references unknown skillId "${item.skillId}".`);
    } else {
      const linkedSkill = skillMap.get(item.skillId);
      if (linkedSkill && (linkedSkill.lessonId !== item.lessonId || linkedSkill.scId !== item.scId)) {
        errors.push(
          `Item "${id}" (${item.lessonId} ${item.scId}) uses skillId "${item.skillId}" which belongs to ${linkedSkill.lessonId} ${linkedSkill.scId}.`
        );
      }
    }
    if (item.defaultReviewStatus && !VALID_DEFAULT_STATUSES.has(item.defaultReviewStatus)) {
      errors.push(`Item "${id}" has invalid defaultReviewStatus "${item.defaultReviewStatus}".`);
    }

    // Lesson + Success Criterion grounding
    const lessonInfo = slideIndex?.[item.lessonId];
    if (!lessonInfo) {
      errors.push(`Item "${id}" references unknown or missing lessonId "${item.lessonId}".`);
    } else {
      const validScIds = new Set((lessonInfo.successCriteria || []).map((sc) => sc.id));
      if (!validScIds.has(item.scId)) {
        errors.push(`Item "${id}" references unknown scId "${item.scId}" for ${item.lessonId}.`);
      } else {
        const key = `${item.lessonId}::${item.scId}`;
        if (scCoverage.has(key)) scCoverage.set(key, scCoverage.get(key) + 1);
      }

      // Mandatory slide grounding check
      const grounding = item.grounding;
      if (!grounding || !Array.isArray(grounding.sourceSlideIds) || grounding.sourceSlideIds.length === 0) {
        errors.push(`Item "${id}" must declare grounding.sourceSlideIds citing at least one slide in ${item.lessonId}.`);
      } else {
        const slidesById = new Map(lessonInfo.slides.map((s) => [s.slideId, s]));
        let matchesItemSc = false;
        let checkedTeachingSlide = false;

        for (const sid of grounding.sourceSlideIds) {
          const slide = slidesById.get(sid);
          if (!slide) {
            errors.push(`Item "${id}" cites slide "${sid}" which does not exist in ${item.lessonId} (${lessonInfo.href}).`);
            continue;
          }
          if (slide.scIds.length > 0) {
            checkedTeachingSlide = true;
            if (slide.scIds.includes(item.scId)) {
              matchesItemSc = true;
            }
          }
        }

        if (checkedTeachingSlide && !matchesItemSc) {
          errors.push(
            `Item "${id}" targets ${item.lessonId} ${item.scId}, but none of its cited slides (${grounding.sourceSlideIds.join(', ')}) are mapped to ${item.scId} in the slideshow.`
          );
        }
      }

      if (!grounding?.groundingNote || String(grounding.groundingNote).trim().length < 12) {
        errors.push(`Item "${id}" must include a concise grounding.groundingNote (at least 12 characters) explaining how the slide supports the answer.`);
      }
    }

    // Eligibility contract & per-sub-SC mode tallies
    const spEligible = item.eligibility?.spacedPractice;
    if (item.kind === 'written_synthesis' && spEligible !== false) {
      errors.push(`Item "${id}" is written_synthesis so eligibility.spacedPractice must be false.`);
    }
    const isArchived = item.defaultReviewStatus === 'archived' || item.reviewStatus === 'archived';
    if (!isArchived && item.skillId) {
      if (!subModeCoverage.has(item.skillId)) subModeCoverage.set(item.skillId, { sp: 0, fmt: 0 });
      const tally = subModeCoverage.get(item.skillId);
      if (item.kind !== 'written_synthesis' && spEligible !== false) tally.sp += 1;
      if (item.eligibility?.formative !== false) tally.fmt += 1;
    }

    // Format-specific validation
    if (item.kind === 'static_mcq') {
      if (!String(item.prompt || '').trim()) {
        errors.push(`Item "${id}" (static_mcq) is missing prompt.`);
      }
      if (!Array.isArray(item.options) || item.options.length < 2) {
        errors.push(`Item "${id}" (static_mcq) must have at least 2 options.`);
      } else if (
        !Number.isInteger(item.correctOptionIndex) ||
        item.correctOptionIndex < 0 ||
        item.correctOptionIndex >= item.options.length
      ) {
        errors.push(`Item "${id}" (static_mcq) has out-of-range correctOptionIndex.`);
      }
      if (Array.isArray(item.optionMisconceptions)) {
        for (const mid of item.optionMisconceptions) {
          if (mid && !misconceptionIds.has(mid)) {
            errors.push(`Item "${id}" references unknown misconceptionId "${mid}".`);
          }
        }
      }
    } else if (item.kind === 'short_auto') {
      if (!String(item.prompt || '').trim()) {
        errors.push(`Item "${id}" (short_auto) is missing prompt.`);
      }
      const hasAccepted = Array.isArray(item.acceptedAnswers) && item.acceptedAnswers.some((a) => String(a || '').trim());
      const hasNumeric = typeof item.numericAnswer === 'number' && Number.isFinite(item.numericAnswer);
      if (!hasAccepted && !hasNumeric) {
        errors.push(`Item "${id}" (short_auto) must define acceptedAnswers[] or numericAnswer.`);
      }
      if (item.misconceptionId && !misconceptionIds.has(item.misconceptionId)) {
        errors.push(`Item "${id}" references unknown misconceptionId "${item.misconceptionId}".`);
      }
    } else if (item.kind === 'short_clozes') {
      if (!String(item.prompt || '').trim()) {
        errors.push(`Item "${id}" (short_clozes) is missing prompt.`);
      }
      if (!Array.isArray(item.fields) || item.fields.length === 0 || item.fields.length > 6) {
        errors.push(`Item "${id}" (short_clozes) must define 1 to 6 fields.`);
      } else {
        for (const f of item.fields) {
          const hasAcc = Array.isArray(f?.acceptedAnswers) && f.acceptedAnswers.some((a) => String(a || '').trim());
          const hasNum = typeof f?.numericAnswer === 'number' && Number.isFinite(f.numericAnswer);
          if (!f?.key || !f?.label || (!hasAcc && !hasNum)) {
            errors.push(`Item "${id}" (short_clozes) has an incomplete blank field definition.`);
          }
        }
      }
      if (item.misconceptionId && !misconceptionIds.has(item.misconceptionId)) {
        errors.push(`Item "${id}" references unknown misconceptionId "${item.misconceptionId}".`);
      }
    } else if (item.kind === 'parametric_mcq' || item.kind === 'parametric_structured') {
      const hasTemplate = Boolean(item.templateKey && VALID_TEMPLATE_KEYS.has(item.templateKey));
      const hasVariants = Array.isArray(item.customVariants) && item.customVariants.length > 0;
      const parametricSamples = [];
      if (item.templateKey && WRITTEN_ONLY_TEMPLATE_KEYS.has(item.templateKey)) {
        errors.push(`Item "${id}" (${item.kind}) cannot use written-only templateKey "${item.templateKey}".`);
      } else if (!hasTemplate && !hasVariants) {
        errors.push(`Item "${id}" (${item.kind}) must specify a valid templateKey or customVariants[].`);
      } else {
        try {
          for (let s = 1; s <= 12; s += 1) {
            const sample = materializeAdaptiveTurn({
              item,
              turnIndex: s,
              studentUid: `validator_${s}`,
              testId: `verify_${s}`,
            });
            if (!sample?.renderedPrompt) {
              errors.push(`Item "${id}" (${item.kind}) produced an empty renderedPrompt during generator test (seed ${s}).`);
              break;
            }
            parametricSamples.push(sample);
          }
        } catch (err) {
          errors.push(`Item "${id}" (${item.kind}) generator failed: ${err?.message || err}`);
        }
      }
      const lint = lintQuestionItem({ item, skillMap, slideIndex, parametricSamples });
      errors.push(...lint.errors);
      warnings.push(...lint.warnings);
      continue;
    } else if (item.kind === 'written_synthesis') {
      const marks = Number(item.maxMarks);
      if (!Number.isInteger(marks) || marks < 1 || marks > 6) {
        errors.push(`Item "${id}" (written_synthesis) maxMarks must be an integer 1..6.`);
      }
      const parametricSamples = [];
      if (item.templateKey) {
        if (!VALID_TEMPLATE_KEYS.has(item.templateKey)) {
          errors.push(`Item "${id}" (written_synthesis) specifies unknown templateKey "${item.templateKey}".`);
        } else {
          try {
            for (let s = 1; s <= 12; s += 1) {
              const sample = materializeAdaptiveTurn({
                item,
                turnIndex: s,
                studentUid: `validator_${s}`,
                testId: `verify_${s}`,
              });
              const hasGuideOrParts =
                Boolean(String(sample?.markingGuide || '').trim()) ||
                (Array.isArray(sample?.parts) && sample.parts.length > 0);
              if (sample?.renderedKind !== 'written' || !sample?.renderedPrompt || !hasGuideOrParts) {
                errors.push(`Item "${id}" (written_synthesis) generator produced invalid written turn (seed ${s}).`);
                break;
              }
              parametricSamples.push(sample);
            }
          } catch (err) {
            errors.push(`Item "${id}" (written_synthesis) generator failed: ${err?.message || err}`);
          }
        }
      } else {
        if (!String(item.prompt || '').trim()) {
          errors.push(`Item "${id}" (written_synthesis) is missing prompt.`);
        }
        const hasParts = Array.isArray(item.parts) && item.parts.length > 0;
        if (!hasParts && !String(item.markingGuide || '').trim()) {
          errors.push(`Item "${id}" (written_synthesis) must include a non-empty markingGuide or structured parts[].`);
        }
      }
      const lint = lintQuestionItem({ item, skillMap, slideIndex, parametricSamples });
      errors.push(...lint.errors);
      warnings.push(...lint.warnings);
      continue;
    }

    // Run automated quality linter (hard leaks block build; style advisories warn)
    const lint = lintQuestionItem({ item, skillMap, slideIndex });
    errors.push(...lint.errors);
    warnings.push(...lint.warnings);
  }

  // Enforce full published Success Criteria & Sub-SC mode coverage!
  for (const [key, count] of scCoverage.entries()) {
    if (count === 0) {
      const [lessonId, scId] = key.split('::');
      errors.push(`Uncovered Success Criterion: ${lessonId} ${scId} has 0 grounded questions in the bank.`);
    }
  }

  for (const { lessonId, scId, sub, lessonStatus } of subCriteriaById.values()) {
    const isPublished = lessonStatus === 'published';
    const tally = subModeCoverage.get(sub.id) || { sp: 0, fmt: 0 };
    if (sub.requiredModes?.spacedPractice && tally.sp === 0) {
      const msg = `Sub-criterion "${sub.id}" (${lessonId} ${scId}, L${sub.level}) requires spacedPractice coverage but has 0 eligible SRS questions.`;
      if (isPublished) errors.push(msg);
      else warnings.push(msg);
    }
    if (sub.requiredModes?.formative && tally.fmt === 0) {
      const msg = `Sub-criterion "${sub.id}" (${lessonId} ${scId}, L${sub.level}) requires formative coverage but has 0 eligible formative questions.`;
      if (isPublished) errors.push(msg);
      else warnings.push(msg);
    }
  }

  // Build normalized bank attaching live slide hashes + sub-SC rubric metadata
  const normalizedBank =
    errors.length === 0
      ? {
          ...bank,
          microSkills: (bank.microSkills || []).map((sk) => {
            const matched = subCriteriaById.get(sk.skillId);
            if (matched && matched.lessonId === sk.lessonId && matched.scId === sk.scId) {
              return {
                ...sk,
                level: matched.sub.level,
                levelLabel: matched.sub.levelLabel,
                maxLevel: matched.maxLevel,
                canDo: matched.sub.canDo,
                requiredModes: matched.sub.requiredModes,
                recommendedFormats: matched.sub.recommendedFormats,
              };
            }
            const fallbackLvl = Number.isInteger(Number(sk.level)) ? Number(sk.level) : Number(sk.stageOrder || 1);
            const fallbackMax = Number.isInteger(Number(sk.maxLevel)) ? Number(sk.maxLevel) : 1;
            return {
              ...sk,
              level: fallbackLvl,
              levelLabel: sk.levelLabel || getDefaultLevelLabel(fallbackLvl, fallbackMax),
              maxLevel: fallbackMax,
              canDo: sk.canDo || sk.description || '',
            };
          }),
          items: bank.items.map((item) => {
            const lessonInfo = slideIndex[item.lessonId];
            const slidesById = new Map((lessonInfo?.slides || []).map((s) => [s.slideId, s]));
            const liveHashes = {};
            for (const sid of item.grounding.sourceSlideIds) {
              if (slidesById.has(sid)) {
                liveHashes[sid] = slidesById.get(sid).textHash;
              }
            }
            return {
              ...item,
              defaultReviewStatus: item.defaultReviewStatus || 'draft',
              eligibility: {
                formative: item.eligibility?.formative !== false,
                spacedPractice: item.kind === 'written_synthesis' ? false : item.eligibility?.spacedPractice !== false,
              },
              grounding: {
                ...item.grounding,
                sourceSlideHashes: item.grounding.sourceSlideHashes || liveHashes,
              },
            };
          }),
        }
      : null;

  return { ok: errors.length === 0, errors, warnings, normalizedBank };
}

function generateUnitQuestionDataModule(unit) {
  const unitDir = path.resolve(rootDir, unit.dir);
  const bankJsonPath = path.join(unitDir, 'assets', 'question-bank.json');
  if (!fs.existsSync(bankJsonPath)) return null;

  const slideIndex = extractUnitSlideIndex(unit, rootDir);
  const rawBank = JSON.parse(fs.readFileSync(bankJsonPath, 'utf8'));
  const result = validateQuestionBank({ unit, bank: rawBank, slideIndex });

  if (!result.ok) {
    throw new Error(
      `Question bank validation failed for unit "${unit.id}" (${path.relative(rootDir, bankJsonPath)}):\n- ${result.errors.join('\n- ')}`
    );
  }

  const outPath = path.join(unitDir, 'assets', 'question-bank-data.js');
  const slideIndexPath = path.join(unitDir, 'assets', 'slide-grounding-index.js');
  const content =
    '// Generated by bun run verify:question-bank (from question-bank.json + slideshow HTML decks).\n' +
    `export const QUESTION_BANK = ${JSON.stringify(result.normalizedBank, null, 2)};\n`;
  const slideIndexContent =
    '// Generated by bun run verify:question-bank (from slideshow HTML decks + lessons.js).\n' +
    `export const SLIDE_GROUNDING_INDEX = ${JSON.stringify(slideIndex, null, 2)};\n`;

  return {
    outPath,
    content,
    slideIndexPath,
    slideIndexContent,
    itemCount: result.normalizedBank.items.length,
    slideCount: Object.values(slideIndex).reduce((n, l) => n + l.slides.length, 0),
    warnings: result.warnings || [],
  };
}

// Execute when run directly as CLI
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const checkOnly = process.argv.includes('--check');
  let verifiedUnits = 0;

  for (const unit of UNITS) {
    const generated = generateUnitQuestionDataModule(unit);
    if (!generated) continue;
    verifiedUnits += 1;

    if (generated.warnings.length > 0 && !checkOnly) {
      console.warn(`[verify-question-bank] ${unit.id}: ${generated.warnings.length} style advisory warning(s):`);
      for (const w of generated.warnings.slice(0, 12)) {
        console.warn(`  - ${w}`);
      }
    }

    if (checkOnly) {
      if (!fs.existsSync(generated.outPath) || fs.readFileSync(generated.outPath, 'utf8') !== generated.content) {
        throw new Error(
          `${path.relative(rootDir, generated.outPath)} is out of date with question-bank.json or lesson slideshows. Run "bun run verify:question-bank" and commit the updated file.`
        );
      }
      if (!fs.existsSync(generated.slideIndexPath) || fs.readFileSync(generated.slideIndexPath, 'utf8') !== generated.slideIndexContent) {
        throw new Error(
          `${path.relative(rootDir, generated.slideIndexPath)} is out of date with lesson slideshows. Run "bun run verify:question-bank" and commit the updated file.`
        );
      }
    } else {
      fs.writeFileSync(generated.outPath, generated.content, 'utf8');
      fs.writeFileSync(generated.slideIndexPath, generated.slideIndexContent, 'utf8');
    }
  }

  if (verifiedUnits === 0) {
    throw new Error('No unit question-bank.json files were found to verify.');
  }
}
