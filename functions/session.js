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
      last.response.text === command.response?.text &&
      last.response.selectedOption === command.response?.selectedOption
    )
      return prior;
    if (!active || active.turnIndex !== command.turnIndex)
      throw new Error('Question changed. Refresh to resume.');
    const raw = command.response || {};
    const response =
      active.renderedKind === 'mcq'
        ? { selectedOption: raw.selectedOption }
        : { text: String(raw.text ?? '').slice(0, 2000) };
    if (
      active.renderedKind === 'mcq' &&
      (!Number.isInteger(response.selectedOption) ||
        response.selectedOption < 0 ||
        response.selectedOption >= active.renderedOptions.length)
    )
      throw new Error('Select a valid option.');
    if (command.action === 'draft') return { ...prior, activeTurn: { ...active, draftResponse: response } };
    if (response.text !== undefined && !response.text.trim()) throw new Error('Enter your answer first.');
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
      'renderedKind',
      'renderedPrompt',
      'renderedOptions',
      'maxMarks',
      'inputPlaceholder',
      'inputHint',
    ];
    active = Object.fromEntries(
      publicFields.filter((key) => Object.hasOwn(turn, key)).map((key) => [key, turn[key]]),
    );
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
