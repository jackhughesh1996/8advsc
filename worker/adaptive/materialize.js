import { hashSeed, createRng, seededShuffle } from './utils.js';
import { pickFoundationsVariant } from './templates-foundations.js';
import { pickNuclearVariant } from './templates-nuclear.js';
import { pickBondingVariant } from './templates-bonding.js';

export function pickParametricVariant(templateKey, item, rng) {
  return (
    pickFoundationsVariant(templateKey, item, rng) ||
    pickNuclearVariant(templateKey, item, rng) ||
    pickBondingVariant(templateKey, rng) ||
    null
  );
}

/**
 * Materialize an adaptive item into an exact, refresh-stable rendered turn.
 */
export function materializeAdaptiveTurn({ item, turnIndex, studentUid, testId }) {
  const seed = hashSeed(`${testId || 'test'}:${studentUid || 'student'}:${turnIndex}:${item.itemId}`);
  const rng = createRng(seed);

  if (item.kind === 'written_synthesis') {
    const cleanPartsList = (rawParts) =>
      Array.isArray(rawParts)
        ? rawParts
            .filter((p) => p && typeof p === 'object')
            .map((p, idx) => ({
              label: String(p.label || String.fromCharCode(97 + idx)).trim(),
              prompt: String(p.prompt || '').trim(),
              maxMarks: Number(p.maxMarks) === 2 ? 2 : 1,
              markingGuide: String(p.markingGuide || '').trim(),
            }))
        : [];
    if (item.templateKey) {
      const generated = pickParametricVariant(item.templateKey, item, rng);
      if (generated) {
        const parts = cleanPartsList(generated.parts?.length ? generated.parts : item.parts);
        const computedMarks =
          parts.length > 0
            ? parts.reduce((sum, p) => sum + p.maxMarks, 0)
            : Number(item.maxMarks || generated.maxMarks || 2);
        const computedGuide =
          parts.length > 0
            ? parts.map((p) => `(${p.label}) [${p.maxMarks}m] ${p.markingGuide}`).join(' ')
            : String(generated.markingGuide || item.markingGuide || '');
        return {
          turnIndex,
          itemId: item.itemId,
          skillId: item.skillId,
          tier: Number(item.tier || 3),
          kind: 'written_synthesis',
          renderedKind: 'written',
          seed,
          ...generated,
          maxMarks: computedMarks,
          ...(parts.length > 0 ? { parts } : {}),
          markingGuide: computedGuide,
        };
      }
    }
    const staticParts = cleanPartsList(item.parts);
    const staticMarks =
      staticParts.length > 0 ? staticParts.reduce((sum, p) => sum + p.maxMarks, 0) : Number(item.maxMarks || 2);
    const staticGuide =
      staticParts.length > 0
        ? staticParts.map((p) => `(${p.label}) [${p.maxMarks}m] ${p.markingGuide}`).join(' ')
        : String(item.markingGuide || '');
    return {
      turnIndex,
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 3),
      kind: 'written_synthesis',
      renderedKind: 'written',
      seed,
      variantKey: 'written',
      renderedPrompt: String(item.prompt || ''),
      renderedOptions: [],
      stimulus: item.stimulus || null,
      maxMarks: staticMarks,
      ...(staticParts.length > 0 ? { parts: staticParts } : {}),
      markingGuide: staticGuide,
      evalMeta: { mode: 'written' },
    };
  }

  if (item.kind === 'short_clozes') {
    const fields = Array.isArray(item.fields)
      ? item.fields.map((f) => ({
          key: String(f.key),
          label: String(f.label || f.key),
          placeholder: String(f.placeholder || 'Type answer'),
          hint: String(f.hint || ''),
          acceptedAnswers: Array.isArray(f.acceptedAnswers) ? f.acceptedAnswers : [],
          numericAnswer: typeof f.numericAnswer === 'number' && Number.isFinite(f.numericAnswer) ? f.numericAnswer : null,
          numericTolerance: typeof f.numericTolerance === 'number' && Number.isFinite(f.numericTolerance) ? f.numericTolerance : 0,
          caseSensitive: Boolean(f.caseSensitive),
          expectedDisplay:
            f.expectedDisplay ||
            (Array.isArray(f.acceptedAnswers) && f.acceptedAnswers[0]) ||
            (f.numericAnswer != null ? String(f.numericAnswer) : ''),
        }))
      : [];
    return {
      turnIndex,
      itemId: item.itemId,
      skillId: item.skillId,
      tier: Number(item.tier || 1),
      kind: 'short_clozes',
      renderedKind: 'multi_blank',
      seed,
      variantKey: 'short_clozes',
      renderedPrompt: String(item.prompt || ''),
      renderedOptions: [],
      stimulus: item.stimulus || null,
      fields,
      evalMeta: {
        mode: 'multi_blank',
        fields,
        expectedDisplay: fields.map((f) => `${f.label}: ${f.expectedDisplay}`).join(' · '),
        misconceptionId: item.misconceptionId || null,
        explanation: item.explanation || '',
      },
    };
  }

  if (item.kind === 'parametric_mcq' || item.kind === 'parametric_structured') {
    if (Array.isArray(item.customVariants) && item.customVariants.length > 0) {
      const picked = item.customVariants[Math.floor(rng() * item.customVariants.length)];
      const tagged = (picked.options || []).map((opt, idx) => ({
        text: String(opt),
        isCorrect: idx === picked.correctOptionIndex,
        misconceptionId: Array.isArray(picked.optionMisconceptions)
          ? picked.optionMisconceptions[idx] || null
          : null,
      }));
      const shuffled = seededShuffle(tagged, rng);
      return {
        turnIndex,
        itemId: item.itemId,
        skillId: item.skillId,
        tier: Number(item.tier || 1),
        kind: item.kind,
        renderedKind: 'mcq',
        seed,
        variantKey: String(picked.variantKey || `custom_${Math.floor(rng() * 1e4)}`),
        renderedPrompt: String(picked.prompt || item.prompt || ''),
        renderedOptions: shuffled.map((c) => c.text),
        stimulus: picked.stimulus || item.stimulus || null,
        evalMeta: {
          mode: 'mcq',
          correctIndex: shuffled.findIndex((c) => c.isCorrect),
          optionMisconceptions: shuffled.map((c) => c.misconceptionId),
        },
      };
    }

    const generated = pickParametricVariant(item.templateKey, item, rng);
    if (generated) {
      return {
        turnIndex,
        itemId: item.itemId,
        skillId: item.skillId,
        tier: Number(item.tier || 1),
        kind: item.kind,
        seed,
        stimulus: generated.stimulus || item.stimulus || null,
        ...generated,
      };
    }
  }

  // Static MCQ (deterministically shuffled unless explicitly disabled)
  const opts = Array.isArray(item.options) ? item.options : ['Option A', 'Option B'];
  const tagged = opts.map((text, idx) => ({
    text: String(text),
    isCorrect: idx === Number(item.correctOptionIndex ?? 0),
    misconceptionId: Array.isArray(item.optionMisconceptions) ? item.optionMisconceptions[idx] || null : null,
  }));
  const ordered = item.shuffleOptions === false ? tagged : seededShuffle(tagged, rng);

  return {
    turnIndex,
    itemId: item.itemId,
    skillId: item.skillId,
    tier: Number(item.tier || 1),
    kind: 'static_mcq',
    renderedKind: 'mcq',
    seed,
    variantKey: 'static',
    renderedPrompt: String(item.prompt || ''),
    renderedOptions: ordered.map((c) => c.text),
    stimulus: item.stimulus || null,
    evalMeta: {
      mode: 'mcq',
      correctIndex: ordered.findIndex((c) => c.isCorrect),
      optionMisconceptions: ordered.map((c) => c.misconceptionId),
    },
  };
}
