/**
 * Automated Question Bank Quality Linter
 *
 * Shared between:
 *  - Build-time verification (`scripts/verify-question-bank.js`): Hard errors FAIL the build;
 *    style warnings print clearly as advisories.
 *  - Teacher Review Studio (`assets/question-bank-review-ui.js`): Hard errors block approval;
 *    style warnings render as non-blocking editorial notices on each question.
 */

import { validateStimulus } from './question-stimulus-renderer.js';

const SUBSCRIPT_MAP = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '⁻': '-', '−': '-', '–': '-', '—': '-', '⁺': '+',
};

function normToken(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/[₀₁₂₃₄₅₆₇₈₉⁻−–—⁺]/g, (ch) => SUBSCRIPT_MAP[ch] || ch)
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Extract candidate example tokens from hints/placeholders like "(e.g. NaCl or MgCl2)" or "e.g. +1".
 */
function extractExampleTokens(text) {
  const s = String(text || '');
  const tokens = [];
  const egRegex = /\be\.?g\.?\s*[:=]?\s*([^.;)]+)/gi;
  let match;
  while ((match = egRegex.exec(s)) !== null) {
    const chunk = match[1].trim();
    if (!chunk) continue;
    tokens.push(normToken(chunk));
    // Also split on " or ", " / ", " , "
    for (const part of chunk.split(/\s+(?:or|\/)\s+|,\s+(?=[a-zA-Z+-])/i)) {
      const cleaned = normToken(part.replace(/^['"`]|['"`]$/g, ''));
      if (cleaned) tokens.push(cleaned);
    }
  }
  return [...new Set(tokens)];
}

/**
 * Check whether an example hint/placeholder directly leaks any target answer.
 * - Any token inside an "e.g. ..." clause matching an accepted answer is a leak.
 * - Any direct placeholder whose sole token—or every token separated by "or" / "/"—
 *   is an accepted answer (as opposed to contrasting binary choices like "even or odd")
 *   is also a leak.
 */
function findLeakedExamples(hintText, answerValues) {
  const normAnswers = answerValues.map(normToken).filter(Boolean);
  if (normAnswers.length === 0) return [];
  const answerSet = new Set(normAnswers);

  const leaks = [];
  const examples = extractExampleTokens(hintText);
  for (const ex of examples) {
    if (answerSet.has(ex)) {
      leaks.push(ex);
    }
  }

  const trimmed = String(hintText || '').trim();
  if (trimmed && trimmed.length <= 64 && !/\be\.?g\.?\b/i.test(trimmed)) {
    const parts = trimmed
      .split(/\s+(?:or|\/)\s+/i)
      .map((p) => normToken(p.replace(/^['"`]|['"`]$/g, '')))
      .filter(Boolean);
    if (parts.length > 0 && parts.every((p) => answerSet.has(p))) {
      leaks.push(...parts);
    }
  }

  return [...new Set(leaks)];
}

/**
 * Detect asymmetric MCQ giveaways:
 * - Only the correct option contains parenthetical identifiers/working like "(Thorium-234)" or "(two half-lives: ...)"
 * - Only the correct option contains step-by-step arrows "→"
 */
function checkMcqStructuralGiveaways(options, correctIndex) {
  const errors = [];
  if (!Array.isArray(options) || options.length < 2) return errors;

  const trimmed = options.map((o) => String(o || '').trim());
  const seen = new Set();
  for (const o of trimmed) {
    if (!o) {
      errors.push('MCQ contains an empty answer option.');
      break;
    }
    const key = o.toLowerCase();
    if (seen.has(key)) {
      errors.push(`MCQ contains duplicate option "${o}".`);
      break;
    }
    seen.add(key);
  }

  const correct = trimmed[correctIndex] || '';
  const distractors = trimmed.filter((_, idx) => idx !== correctIndex);
  if (!correct || distractors.length === 0) return errors;

  const hasParen = (s) => /\([^)]{3,}\)/.test(s);
  const correctHasParen = hasParen(correct);
  const distractorsWithParen = distractors.filter(hasParen).length;
  if (correctHasParen && distractorsWithParen === 0) {
    errors.push(
      `MCQ structural giveaway: only the correct option includes parenthetical detail ("${correct.slice(0, 72)}"). Format all options symmetrically.`
    );
  }

  if (/\b(?:half-lives?|because it halves|→\s*\d+)/i.test(correct) && !distractors.some((d) => /→\s*\d+/.test(d))) {
    errors.push('MCQ option embeds worked solution steps inside the correct answer.');
  }

  return errors;
}

/**
 * Soft style check: flag "longest option = correct" bias.
 */
function checkMcqLengthBias(options, correctIndex) {
  if (!Array.isArray(options) || options.length < 3) return null;
  const correctLen = String(options[correctIndex] || '').trim().length;
  const distLens = options
    .filter((_, idx) => idx !== correctIndex)
    .map((o) => String(o || '').trim().length)
    .sort((a, b) => a - b);

  if (distLens.length === 0) return null;
  const mid = Math.floor(distLens.length / 2);
  const medianDist = distLens.length % 2 === 0 ? (distLens[mid - 1] + distLens[mid]) / 2 : distLens[mid];
  const maxDist = distLens[distLens.length - 1];

  if (medianDist > 0 && correctLen > medianDist * 1.35 && correctLen - maxDist >= 16) {
    const ratio = (correctLen / medianDist).toFixed(2);
    return `Option length bias: correct option is ${correctLen} chars (${ratio}× median distractor ${Math.round(medianDist)} chars). Balance distractor length.`;
  }
  return null;
}

/**
 * Inspect a single question item (and optional materialized parametric samples + slide index).
 * Returns `{ errors: string[], warnings: string[] }`.
 */
export function lintQuestionItem({
  item,
  skillMap = null,
  slideIndex = null,
  parametricSamples = [],
}) {
  const errors = [];
  const warnings = [];
  if (!item || typeof item !== 'object') {
    return { errors: ['Question item must be an object.'], warnings: [] };
  }

  // 1. Sub-skill must map cleanly to the item's exact (lessonId, scId) — no cross-SC catch-alls
  if (skillMap && item.skillId && skillMap.has(item.skillId)) {
    const sk = skillMap.get(item.skillId);
    if (!sk.scId) {
      errors.push(`Micro-skill "${sk.skillId}" must declare a single scId (cross-SC catch-all skills are forbidden).`);
    } else if (sk.lessonId !== item.lessonId || sk.scId !== item.scId) {
      errors.push(
        `Item targets ${item.lessonId} ${item.scId}, but skillId "${sk.skillId}" belongs to ${sk.lessonId} ${sk.scId}.`
      );
    }
  }

  // 2. Stimulus schema validation
  if (item.stimulus != null) {
    for (const err of validateStimulus(item.stimulus)) {
      errors.push(err);
    }
  }

  // 3. Explicit visual reference check (hard error if prompt asks student to inspect a visual that isn't there)
  const promptText = String(item.prompt || '');
  const referencesVisual =
    /\b(particle diagram|diagram shown|graph shown|curve shown|table below|table above|chart above|chart below|shown above|shown below|equation above|equation below|in this diagram|in the table|from the graph|from the curve|from the periodic table excerpt)\b/i.test(
      promptText
    );
  const hasStimulus = Boolean(item.stimulus && typeof item.stimulus === 'object');
  const samplesHaveStimulus = parametricSamples.some((s) => Boolean(s?.stimulus));
  if (referencesVisual && !hasStimulus && !samplesHaveStimulus) {
    errors.push('Prompt explicitly references a diagram, graph, table, or equation, but no stimulus is attached.');
  }

  // 4. AGENTS.md notation guardrail: forbid raw "÷" anywhere in prompts/explanations/options
  const textBlobs = [
    promptText,
    String(item.explanation || ''),
    ...(Array.isArray(item.options) ? item.options.map((o) => String(o || '')) : []),
  ];
  if (textBlobs.some((t) => t.includes('÷'))) {
    errors.push('Raw "÷" division symbol detected. Use clear wording or fraction/vinculum notation instead.');
  }

  // 5. Format-specific leak & structural checks
  if (item.kind === 'static_mcq') {
    errors.push(...checkMcqStructuralGiveaways(item.options, item.correctOptionIndex));
    const lenWarn = checkMcqLengthBias(item.options, item.correctOptionIndex);
    if (lenWarn) warnings.push(lenWarn);

    if (item.eligibility?.spacedPractice !== false) {
      warnings.push(
        'MCQ is enabled for Spaced Practice. Prefer a fill-in-the-blank / short recall card for spaced flashcards.'
      );
    }
    if (Array.isArray(item.options) && item.options.length >= 3) {
      const mappedDistractors = (item.optionMisconceptions || []).filter(
        (m, idx) => idx !== item.correctOptionIndex && Boolean(m)
      ).length;
      if (mappedDistractors < 2) {
        warnings.push(
          `Only ${mappedDistractors} distractor(s) map to a named misconception. Map at least 2 distractors to realistic misconceptions.`
        );
      }
    }
  } else if (item.kind === 'short_auto') {
    const answers = [
      ...(Array.isArray(item.acceptedAnswers) ? item.acceptedAnswers : []),
      ...(typeof item.numericAnswer === 'number' && Number.isFinite(item.numericAnswer)
        ? [String(item.numericAnswer)]
        : []),
    ];
    const hintLeaks = [
      ...findLeakedExamples(item.inputHint, answers),
      ...findLeakedExamples(promptText, answers),
    ];
    if (hintLeaks.length > 0) {
      errors.push(`Hint/prompt example leaks the exact answer ("${hintLeaks.join('", "')}").`);
    }
  } else if (item.kind === 'short_clozes') {
    if (!Array.isArray(item.fields) || item.fields.length === 0 || item.fields.length > 4) {
      errors.push('short_clozes item must define 1 to 4 fields[].');
    } else {
      const seenKeys = new Set();
      for (const f of item.fields) {
        if (!f?.key || !/^[a-zA-Z0-9_-]{1,32}$/.test(f.key)) {
          errors.push(`Invalid cloze field key "${f?.key || ''}".`);
          continue;
        }
        if (seenKeys.has(f.key)) errors.push(`Duplicate cloze field key "${f.key}".`);
        seenKeys.add(f.key);
        if (!String(f.label || '').trim()) {
          errors.push(`Cloze field "${f.key}" must include a label.`);
        }
        const answers = [
          ...(Array.isArray(f.acceptedAnswers) ? f.acceptedAnswers : []),
          ...(typeof f.numericAnswer === 'number' && Number.isFinite(f.numericAnswer)
            ? [String(f.numericAnswer)]
            : []),
        ];
        if (answers.length === 0) {
          errors.push(`Cloze field "${f.key}" must define acceptedAnswers[] or numericAnswer.`);
        }
        const leaks = [
          ...findLeakedExamples(f.placeholder, answers),
          ...findLeakedExamples(f.hint, answers),
        ];
        if (leaks.length > 0) {
          errors.push(`Cloze field "${f.key}" hint/placeholder leaks its exact answer ("${leaks.join('", "')}").`);
        }
      }
    }
  } else if (item.kind === 'written_synthesis') {
    const lintWrittenCandidate = (candidate, prefix = '') => {
      const marks = Number(candidate.maxMarks);
      const parts = Array.isArray(candidate.parts) ? candidate.parts : [];
      if (!Number.isInteger(marks) || marks < 1 || marks > 6) {
        errors.push(`${prefix}maxMarks must be an integer 1..6.`);
        return;
      }
      if (marks >= 3 && parts.length < 2) {
        errors.push(
          `${prefix}Written SAQ worth ${marks} marks must define structured parts[] (at least 2 sub-parts of 1–2 marks each).`
        );
      }
      if (parts.length > 0) {
        let partSum = 0;
        const seenPartLabels = new Set();
        for (let idx = 0; idx < parts.length; idx += 1) {
          const p = parts[idx];
          const pLabel = String(p?.label || String.fromCharCode(97 + idx)).trim().toLowerCase();
          if (seenPartLabels.has(pLabel)) {
            errors.push(`${prefix}Duplicate SAQ sub-part label "(${pLabel})".`);
          }
          seenPartLabels.add(pLabel);
          if (!String(p?.prompt || '').trim()) {
            errors.push(`${prefix}SAQ sub-part (${pLabel}) must include a non-empty prompt.`);
          }
          if (!String(p?.markingGuide || '').trim()) {
            errors.push(`${prefix}SAQ sub-part (${pLabel}) must include a non-empty markingGuide.`);
          }
          const pm = Number(p?.maxMarks);
          if (!Number.isInteger(pm) || pm < 1 || pm > 2) {
            errors.push(`${prefix}SAQ sub-part (${pLabel}) maxMarks must be 1 or 2.`);
          } else {
            partSum += pm;
          }
          if (String(p?.prompt || '').includes('÷') || String(p?.markingGuide || '').includes('÷')) {
            errors.push(`${prefix}SAQ sub-part (${pLabel}) uses raw "÷" symbol.`);
          }
        }
        if (partSum !== marks) {
          errors.push(`${prefix}SAQ sub-part marks sum to ${partSum}, which does not match maxMarks (${marks}).`);
        }
      } else {
        const guide = String(candidate.markingGuide || '').trim();
        if (!guide) {
          errors.push(`${prefix}Written SAQ must include a non-empty markingGuide.`);
        } else {
          if (guide.includes('÷')) {
            errors.push(`${prefix}Written SAQ markingGuide uses raw "÷" symbol.`);
          }
          const cues = [...guide.matchAll(/\b(\d+)\s*marks?\b/gi)].map((m) => Number.parseInt(m[1], 10));
          if (marks === 2) {
            const cueSum = cues.reduce((s, n) => s + n, 0);
            if (cues.length === 0 || cueSum !== 2) {
              errors.push(
                `${prefix}2-mark unsplit SAQ must explicitly allocate marks summing to 2 in markingGuide (e.g. two "1 mark:" criteria).`
              );
            }
          } else if (marks === 1 && cues.length > 0) {
            const cueSum = cues.reduce((s, n) => s + n, 0);
            if (cueSum !== 1) {
              errors.push(`${prefix}1-mark SAQ markingGuide cue sums to ${cueSum} instead of 1.`);
            }
          }
        }
      }
    };

    if (item.templateKey && parametricSamples.length > 0) {
      for (const sample of parametricSamples) {
        if (!sample) continue;
        if (sample.stimulus) {
          for (const err of validateStimulus(sample.stimulus)) {
            errors.push(`Parametric sample stimulus invalid: ${err}`);
          }
        }
        const prefix = `Parametric sample (${sample.variantKey}): `;
        if (item.maxMarks != null && Number(sample.maxMarks) !== Number(item.maxMarks)) {
          errors.push(
            `${prefix}Returned maxMarks (${sample.maxMarks}) differs from declared item maxMarks (${item.maxMarks}).`
          );
        }
        lintWrittenCandidate(sample, prefix);
        if (String(sample.renderedPrompt || '').includes('÷')) {
          errors.push(`${prefix}Uses raw "÷" symbol.`);
        }
      }
    } else if (!item.templateKey) {
      lintWrittenCandidate(item, '');
    }
  } else if (item.kind === 'parametric_mcq' || item.kind === 'parametric_structured') {
    if (item.kind === 'parametric_mcq' && item.eligibility?.spacedPractice !== false) {
      warnings.push(
        'Parametric MCQ is enabled for Spaced Practice. Prefer parametric_structured fill-in-the-blank for flashcards.'
      );
    }

    for (const sample of parametricSamples) {
      if (!sample) continue;
      if (sample.stimulus) {
        for (const err of validateStimulus(sample.stimulus)) {
          errors.push(`Parametric sample stimulus invalid: ${err}`);
        }
      }
      if (sample.renderedKind === 'mcq') {
        for (const err of checkMcqStructuralGiveaways(sample.renderedOptions, sample.evalMeta?.correctIndex)) {
          errors.push(`Parametric sample (${sample.variantKey}): ${err}`);
        }
      } else if (sample.renderedKind === 'structured') {
        const expected = [
          sample.evalMeta?.expectedDisplay,
          sample.evalMeta?.expectedSymbol,
          sample.evalMeta?.expectedShells,
          sample.evalMeta?.expectedCharge != null
            ? (sample.evalMeta.expectedCharge > 0 ? `+${sample.evalMeta.expectedCharge}` : String(sample.evalMeta.expectedCharge))
            : null,
          ...(Array.isArray(sample.evalMeta?.acceptedAnswers) ? sample.evalMeta.acceptedAnswers : []),
        ].filter((v) => v != null && String(v).trim() !== '');

        const leaks = [
          ...findLeakedExamples(sample.inputPlaceholder, expected),
          ...findLeakedExamples(sample.inputHint, expected),
          ...findLeakedExamples(sample.renderedPrompt, expected),
        ];
        if (leaks.length > 0) {
          errors.push(
            `Parametric sample (${sample.variantKey}) leaks expected answer "${leaks.join('", "')}" in placeholder/hint/prompt.`
          );
        }
      } else if (sample.renderedKind === 'multi_blank') {
        for (const f of sample.fields || []) {
          const answers = [
            ...(Array.isArray(f.acceptedAnswers) ? f.acceptedAnswers : []),
            ...(typeof f.numericAnswer === 'number' ? [String(f.numericAnswer)] : []),
          ];
          const leaks = [
            ...findLeakedExamples(f.placeholder, answers),
            ...findLeakedExamples(f.hint, answers),
          ];
          if (leaks.length > 0) {
            errors.push(
              `Parametric sample (${sample.variantKey}) field "${f.key}" leaks exact answer "${leaks.join('", "')}".`
            );
          }
        }
      }
      if (String(sample.renderedPrompt || '').includes('÷') || String(sample.markingGuide || '').includes('÷')) {
        errors.push(`Parametric sample (${sample.variantKey}) uses raw "÷" symbol.`);
      }
    }
  }

  // 6. Soft visual-opportunity check against linked slides
  if (!hasStimulus && !samplesHaveStimulus && slideIndex && item.lessonId && Array.isArray(item.grounding?.sourceSlideIds)) {
    const lesson = slideIndex[item.lessonId];
    const slidesById = new Map((lesson?.slides || []).map((s) => [s.slideId, s]));
    const visualSlides = item.grounding.sourceSlideIds
      .map((sid) => slidesById.get(sid))
      .filter((s) => s && s.hasVisual);
    if (visualSlides.length > 0 && item.kind !== 'written_synthesis') {
      warnings.push(
        `Linked slide(s) (${visualSlides.map((s) => `S${String(s.slideNumber).padStart(2, '0')}`).join(', ')}) contain diagrams or tables — consider attaching a structured stimulus.`
      );
    }
  }

  return {
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
  };
}
