import {
  materializeAdaptiveTurn,
  selectNextAdaptiveTurn,
  evaluateTurnResponse,
  evaluateAdaptiveOutcome,
} from './adaptive-engine.js';

// Called inside the server transaction. Only the issued turn can be answered.
export function advanceSession({ test, bank, uid, attempt, command, remainingMs }) {
  const prior = attempt?.adaptive;
  const history = [...(prior?.turnHistory || [])];
  let active = prior?.activeTurn;
  if (command.action === 'draft' || command.action === 'advance') {
    const last = history.at(-1);
    if (
      command.action === 'advance' &&
      last?.turnIndex === command.turnIndex &&
      last.response &&
      JSON.stringify(last.response) === JSON.stringify(command.response)
    )
      return prior;
    if (!active || active.turnIndex !== command.turnIndex)
      throw new Error('Question changed. Refresh to resume.');
    const raw = command.response || {};
    let response;
    if (active.renderedKind === 'mcq') {
      response = { selectedOption: raw.selectedOption };
    } else if (active.renderedKind === 'multi_blank') {
      const srcFields =
        raw.fields && typeof raw.fields === 'object'
          ? raw.fields
          : raw.blanks && typeof raw.blanks === 'object'
            ? raw.blanks
            : {};
      const cleanFields = {};
      for (const f of active.fields || []) {
        cleanFields[f.key] = String(srcFields[f.key] ?? '').slice(0, 200);
      }
      response = { fields: cleanFields };
    } else if (active.renderedKind === 'written' && Array.isArray(active.parts) && active.parts.length > 0) {
      const srcParts = raw.partTexts && typeof raw.partTexts === 'object' ? raw.partTexts : {};
      const cleanParts = {};
      for (const part of active.parts) {
        cleanParts[part.label] = String(srcParts[part.label] ?? '').slice(0, 1500);
      }
      const composed = active.parts
        .map((p) => `(${p.label}) ${String(cleanParts[p.label] || '').trim()}`)
        .join('\n')
        .trim();
      response = { partTexts: cleanParts, text: composed };
    } else {
      response = { text: String(raw.text ?? '').slice(0, 2000) };
    }
    if (
      active.renderedKind === 'mcq' &&
      (!Number.isInteger(response.selectedOption) ||
        response.selectedOption < 0 ||
        response.selectedOption >= active.renderedOptions.length)
    )
      throw new Error('Select a valid option.');
    if (command.action === 'draft') return { ...prior, activeTurn: { ...active, draftResponse: response } };
    if (active.renderedKind === 'multi_blank') {
      const missing = (active.fields || []).find((f) => !String(response.fields?.[f.key] || '').trim());
      if (missing) throw new Error(`Fill in "${missing.label || missing.key}" first.`);
    } else if (active.renderedKind === 'written' && Array.isArray(active.parts) && active.parts.length > 0) {
      const missingPart = active.parts.find((p) => !String(response.partTexts?.[p.label] || '').trim());
      if (missingPart) throw new Error(`Complete part (${missingPart.label}) first.`);
    } else if (response.text !== undefined && !response.text.trim()) {
      throw new Error('Enter your answer first.');
    }
    const item = bank.items.find((i) => i.itemId === active.itemId);
    const turn = materializeAdaptiveTurn({
      item,
      studentUid: uid,
      testId: test.testId,
      turnIndex: active.turnIndex,
    });
    history.push({
      turnIndex: turn.turnIndex,
      itemId: item.itemId,
      skillId: item.skillId,
      tier: turn.tier,
      kind: turn.kind,
      variantKey: turn.variantKey,
      renderedPrompt: turn.renderedPrompt,
      maxMarks: turn.maxMarks || 1,
      ...(Array.isArray(turn.parts) && turn.parts.length > 0
        ? {
            parts: turn.parts.map((p) => ({
              label: p.label,
              prompt: p.prompt,
              maxMarks: p.maxMarks,
            })),
          }
        : {}),
      response,
      ...evaluateTurnResponse(turn, response),
    });
    active = null;
  }
  if (!active && history.length < 100) {
    const turn = selectNextAdaptiveTurn({
      bank,
      adaptiveConfig: test.adaptiveConfig,
      turnHistory: history,
      studentUid: uid,
      testId: test.testId,
      remainingMs,
    });
    const publicFields = [
      'turnIndex',
      'itemId',
      'skillId',
      'tier',
      'kind',
      'variantKey',
      'renderedKind',
      'renderedPrompt',
      'renderedOptions',
      'stimulus',
      'maxMarks',
      'inputPlaceholder',
      'inputHint',
    ];
    active = Object.fromEntries(
      publicFields.filter((key) => Object.hasOwn(turn, key)).map((key) => [key, turn[key]]),
    );
    if (Array.isArray(turn.parts) && turn.parts.length > 0) {
      active.parts = turn.parts.map((p) => ({
        label: p.label,
        prompt: p.prompt,
        maxMarks: p.maxMarks,
      }));
    }
    if (Array.isArray(turn.fields)) {
      active.fields = turn.fields.map((f) => ({
        key: f.key,
        label: f.label,
        placeholder: f.placeholder || '',
        hint: f.hint || '',
      }));
    }
    active.skillLabel = bank.microSkills.find((s) => s.skillId === turn.skillId)?.label || '';
  }
  return {
    currentTier: active?.tier || prior?.currentTier || 1,
    activeTurn: active,
    turnHistory: history,
    summary: evaluateAdaptiveOutcome({
      bank,
      adaptiveConfig: test.adaptiveConfig,
      rubricLevels: test.rubricLevels,
      turnHistory: history,
    }),
  };
}
