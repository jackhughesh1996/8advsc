import {
  DEFAULT_ADAPTIVE_CONFIG,
  DEFAULT_RUBRIC_LEVELS,
  hashSeed,
  createRng,
  normalizeSignedCharge,
  normalizeShellInput,
  matchSingleFieldValue,
} from './utils.js';
import { materializeAdaptiveTurn } from './materialize.js';

/**
 * Evaluate a student's submitted turn response against evalMeta, returning correctness & misconceptionId.
 */
export function evaluateTurnResponse(turn, response) {
  const meta = turn?.evalMeta || {};

  if (turn?.renderedKind === 'written' || meta.mode === 'written') {
    const partTexts = response?.partTexts && typeof response.partTexts === 'object' ? response.partTexts : null;
    if (Array.isArray(turn?.parts) && turn.parts.length > 0 && partTexts) {
      const normalizedParts = {};
      const formattedParts = turn.parts.map((p) => {
        const ans = String(partTexts[p.label] ?? '').trim();
        normalizedParts[p.label] = ans;
        return `(${p.label}) ${ans || 'No answer entered'}`;
      });
      return {
        isAutoMarked: false,
        isCorrect: null,
        misconceptionId: null,
        studentPartTexts: normalizedParts,
        studentAnswerDisplay: formattedParts.join('\n'),
      };
    }
    const text = String(response?.text || '').trim();
    return {
      isAutoMarked: false,
      isCorrect: null,
      misconceptionId: null,
      studentAnswerDisplay: text || 'No written answer entered',
    };
  }

  if (meta.mode === 'multi_blank') {
    const fields = Array.isArray(meta.fields) ? meta.fields : [];
    const submitted =
      response?.fields && typeof response.fields === 'object'
        ? response.fields
        : response?.blanks && typeof response.blanks === 'object'
          ? response.blanks
          : {};
    const fieldResults = {};
    let allCorrect = fields.length > 0;
    const displayParts = [];

    for (const f of fields) {
      const val = String(submitted[f.key] ?? '').trim();
      const ok = matchSingleFieldValue(val, f);
      if (!ok) allCorrect = false;
      fieldResults[f.key] = {
        key: f.key,
        label: f.label,
        isCorrect: ok,
        studentValue: val,
        expectedDisplay: f.expectedDisplay || '',
      };
      displayParts.push(`${f.label}: ${val || '—'}`);
    }

    return {
      isAutoMarked: true,
      isCorrect: allCorrect,
      misconceptionId: allCorrect ? null : (meta.misconceptionId || null),
      studentAnswerDisplay: displayParts.join(' · ') || 'No answer entered',
      fieldResults,
    };
  }

  if (meta.mode === 'short-text') {
    const rawText = String(response?.text || '').trim();
    const isCorrect = matchSingleFieldValue(rawText, meta);
    return {
      isAutoMarked: true,
      isCorrect,
      misconceptionId: isCorrect ? null : (meta.misconceptionId || null),
      studentAnswerDisplay: rawText || 'No answer entered',
    };
  }

  if (meta.mode === 'signed-charge') {
    const rawText = String(response?.text || '').trim();
    const parsed = normalizeSignedCharge(rawText);
    if (parsed === null) {
      return {
        isAutoMarked: true,
        isCorrect: false,
        misconceptionId: meta.fallbackMisconceptionId || 'ion-charge-calculation-error',
        studentAnswerDisplay: rawText || 'No answer entered',
      };
    }
    const isCorrect = parsed === meta.expectedCharge;
    let misconceptionId = null;
    if (!isCorrect) {
      const rule = (meta.rules || []).find((r) => r.charge === parsed);
      misconceptionId = rule ? rule.misconceptionId : meta.fallbackMisconceptionId || 'ion-charge-calculation-error';
    }
    return {
      isAutoMarked: true,
      isCorrect,
      misconceptionId,
      studentAnswerDisplay: rawText,
    };
  }

  if (meta.mode === 'shell-config') {
    const rawText = String(response?.text || '').trim();
    const normalized = normalizeShellInput(rawText);
    const expectedNorm = normalizeShellInput(meta.expectedShells);
    const isCorrect = Boolean(normalized) && normalized === expectedNorm;
    let misconceptionId = null;
    if (!isCorrect) {
      if (normalized === normalizeShellInput(meta.wrongOverflow)) {
        misconceptionId = 'shell-overflow-no-octet';
      } else if (normalized === normalizeShellInput(meta.wrongReversed)) {
        misconceptionId = 'shell-order-reversed';
      } else {
        misconceptionId = 'shell-total-electron-mismatch';
      }
    }
    return {
      isAutoMarked: true,
      isCorrect,
      misconceptionId,
      studentAnswerDisplay: rawText || 'No answer entered',
    };
  }

  // Default: MCQ
  const chosen = Number.isInteger(response?.selectedOption) ? response.selectedOption : null;
  const studentAnswerDisplay =
    chosen !== null && Array.isArray(turn?.renderedOptions) && turn.renderedOptions[chosen] !== undefined
      ? turn.renderedOptions[chosen]
      : 'No option selected';
  const isCorrect = chosen !== null && chosen === meta.correctIndex;
  const misconceptionId =
    !isCorrect && chosen !== null && Array.isArray(meta.optionMisconceptions)
      ? meta.optionMisconceptions[chosen] || null
      : null;

  return {
    isAutoMarked: true,
    isCorrect,
    misconceptionId,
    studentAnswerDisplay,
  };
}

/**
 * Compute adaptive skill stats and choose the next item respecting:
 * 1) Live branching up/down on right/wrong answers
 * 2) Under-evidenced micro-skill priority (below minChecksPerSkill)
 * 3) Written synthesis gating after minAutoGateForWritten auto-marked checks and >= writtenMinRemainingSec left
 * 4) Avoiding immediate repeats of the same item/variant
 */
export function selectNextAdaptiveTurn({
  bank,
  adaptiveConfig,
  turnHistory = [],
  studentUid,
  testId,
  remainingMs = 600_000,
}) {
  const cfg = { ...DEFAULT_ADAPTIVE_CONFIG, ...(adaptiveConfig || {}) };
  const items = Array.isArray(bank?.items) ? bank.items : [];
  const autoItems = items.filter((it) => it.kind !== 'written_synthesis');
  const writtenItems = items.filter((it) => it.kind === 'written_synthesis');

  const autoHistory = turnHistory.filter((t) => t.kind !== 'written_synthesis' && t.isAutoMarked !== false);
  const askedWrittenIds = new Set(
    turnHistory.filter((t) => t.kind === 'written_synthesis').map((t) => t.itemId)
  );
  const turnIndex = turnHistory.length + 1;

  // Written synthesis gate: serve after student completes minimum auto-marked baseline checks with enough time left
  if (
    autoHistory.length >= Number(cfg.minAutoGateForWritten || 6) &&
    remainingMs >= Number(cfg.writtenMinRemainingSec || 90) * 1000
  ) {
    const nextWritten = writtenItems.find((w) => !askedWrittenIds.has(w.itemId));
    if (nextWritten) {
      return materializeAdaptiveTurn({ item: nextWritten, turnIndex, studentUid, testId });
    }
  }

  if (autoItems.length === 0) {
    const anyItem = items[0];
    return anyItem ? materializeAdaptiveTurn({ item: anyItem, turnIndex, studentUid, testId }) : null;
  }

  // Determine target tier directly from previous auto-marked outcome: right -> harder, wrong -> easier
  let targetTier = 1;
  if (autoHistory.length > 0) {
    const last = autoHistory[autoHistory.length - 1];
    const lastTier = Number(last.tier || 1);
    targetTier = last.isCorrect ? Math.min(3, lastTier + 1) : Math.max(1, lastTier - 1);
  }

  // Count answered checks per micro-skill
  const countsBySkill = new Map();
  for (const s of bank?.microSkills || []) {
    countsBySkill.set(s.skillId, 0);
  }
  for (const t of autoHistory) {
    if (t.skillId) countsBySkill.set(t.skillId, (countsBySkill.get(t.skillId) || 0) + 1);
  }

  const lastAutoItemId = autoHistory.length > 0 ? autoHistory[autoHistory.length - 1].itemId : null;
  const minPerSkill = Number(cfg.minChecksPerSkill || 1);

  const skillHasItems = new Set(autoItems.map((it) => it.skillId));
  const underEvidencedSkills = new Set(
    [...countsBySkill.entries()]
      .filter(([sid, cnt]) => skillHasItems.has(sid) && cnt < minPerSkill)
      .map(([sid]) => sid)
  );

  // Build candidate pool sorted by:
  // 1) Not identical to immediate previous item (if other choices exist)
  // 2) Under-evidenced micro-skill priority (lowest count first)
  // 3) Closest tier distance to targetTier (prefer exact match)
  const rng = createRng(hashSeed(`${testId}:${studentUid}:${turnIndex}:pick`));
  const scored = autoItems.map((item) => {
    const sameAsLast = item.itemId === lastAutoItemId ? 1 : 0;
    const sCount = countsBySkill.get(item.skillId) ?? 0;
    const needsEvidence = underEvidencedSkills.has(item.skillId) ? 0 : 1;
    const tierDist = Math.abs(Number(item.tier || 1) - targetTier);
    const seenCount = autoHistory.filter((t) => t.itemId === item.itemId).length;
    return {
      item,
      sameAsLast,
      needsEvidence,
      sCount,
      tierDist,
      seenCount,
      tie: rng(),
    };
  });

  scored.sort((a, b) => {
    if (a.sameAsLast !== b.sameAsLast) return a.sameAsLast - b.sameAsLast;
    if (a.tierDist !== b.tierDist) return a.tierDist - b.tierDist;
    if (a.needsEvidence !== b.needsEvidence) return a.needsEvidence - b.needsEvidence;
    if (a.sCount !== b.sCount) return a.sCount - b.sCount;
    if (a.seenCount !== b.seenCount) return a.seenCount - b.seenCount;
    return a.tie - b.tie;
  });

  // Avoid repeating the exact same parametric variant twice in a row if possible
  const recentVariantKeys = new Set(autoHistory.slice(-4).map((t) => `${t.itemId}::${t.variantKey}`));
  for (const cand of scored) {
    const draftTurn = materializeAdaptiveTurn({ item: cand.item, turnIndex, studentUid, testId });
    if (!recentVariantKeys.has(`${draftTurn.itemId}::${draftTurn.variantKey}`)) {
      return draftTurn;
    }
  }

  return materializeAdaptiveTurn({ item: scored[0].item, turnIndex, studentUid, testId });
}

/**
 * Compute Rubric Mastery Tier, Micro-Skill Evidence Breakdown, and Misconception Feedback.
 */
export function evaluateAdaptiveOutcome({
  bank,
  adaptiveConfig,
  rubricLevels,
  turnHistory = [],
}) {
  const cfg = { ...DEFAULT_ADAPTIVE_CONFIG, ...(adaptiveConfig || {}) };
  const levels = (Array.isArray(rubricLevels) && rubricLevels.length > 0 ? rubricLevels : DEFAULT_RUBRIC_LEVELS)
    .slice()
    .sort((a, b) => Number(a.level || 0) - Number(b.level || 0));

  const autoTurns = turnHistory.filter((t) => t.kind !== 'written_synthesis' && t.isAutoMarked !== false);
  const writtenTurns = turnHistory.filter((t) => t.kind === 'written_synthesis' || t.isAutoMarked === false);

  const totalAutoAnswered = autoTurns.length;
  const totalCorrect = autoTurns.filter((t) => t.isCorrect === true).length;
  const accuracyPct = totalAutoAnswered > 0 ? Math.round((totalCorrect / totalAutoAnswered) * 100) : 0;
  const avgTier =
    totalAutoAnswered > 0
      ? autoTurns.reduce((sum, t) => sum + Number(t.tier || 1), 0) / totalAutoAnswered
      : 1;
  const highestTierReached =
    totalAutoAnswered > 0 ? Math.max(...autoTurns.map((t) => Number(t.tier || 1))) : 1;

  // Per-skill aggregation
  const bankSkills = Array.isArray(bank?.microSkills) ? bank.microSkills : [];
  const itemsBySkill = new Set((bank?.items || []).filter((i) => i.kind !== 'written_synthesis').map((i) => i.skillId));
  const minPerSkill = Number(cfg.minChecksPerSkill || 1);

  const perSkillStats = bankSkills.map((sk) => {
    const turns = autoTurns.filter((t) => t.skillId === sk.skillId);
    const correct = turns.filter((t) => t.isCorrect === true).length;
    const req = itemsBySkill.has(sk.skillId) ? Number(sk.minChecks || minPerSkill) : 0;
    const acc = turns.length > 0 ? Math.round((correct / turns.length) * 100) : null;
    return {
      skillId: sk.skillId,
      lessonRef: sk.lessonRef || '',
      label: sk.label,
      answered: turns.length,
      correct,
      accuracyPct: acc,
      minRequired: req,
      evidenceMet: turns.length >= req,
    };
  });

  const activeSkills = perSkillStats.filter((s) => s.minRequired > 0);
  const skillsMetCount = activeSkills.filter((s) => s.evidenceMet).length;
  const allSkillsMet = activeSkills.length === 0 || skillsMetCount === activeSkills.length;
  const totalEvidenceMet = totalAutoAnswered >= Number(cfg.minTotalAutoChecks || 6);
  const evidenceComplete = totalEvidenceMet && allSkillsMet;

  // Assign rubric level
  let assignedLevel = levels[0];
  let isProvisional = false;
  let evidenceNote = '';

  if (totalAutoAnswered === 0) {
    assignedLevel = {
      id: 'no-evidence',
      level: 0,
      label: 'Not yet evidenced',
      description: 'No auto-marked questions were completed before the session ended.',
    };
    isProvisional = true;
    evidenceNote = '0 auto-marked checks completed.';
  } else {
    // Evaluate highest rubric level whose accuracy & tier thresholds are satisfied
    for (let i = levels.length - 1; i >= 0; i--) {
      const lvl = levels[i];
      const meetsAcc = accuracyPct >= Number(lvl.minAccuracyPct || 0);
      const meetsTier = avgTier >= Number(lvl.minAvgTier || 1);
      const meetsBreadth = !lvl.requireAllSkillsMet || evidenceComplete;
      if (meetsAcc && meetsTier && meetsBreadth) {
        assignedLevel = lvl;
        break;
      }
    }
    if (!evidenceComplete) {
      isProvisional = true;
      const neededChecks = Math.max(0, Number(cfg.minTotalAutoChecks || 6) - totalAutoAnswered);
      const remainingSkills = activeSkills.length - skillsMetCount;
      const parts = [];
      if (neededChecks > 0) parts.push(`${neededChecks} more check${neededChecks === 1 ? '' : 's'} needed`);
      if (remainingSkills > 0) parts.push(`${remainingSkills} micro-skill${remainingSkills === 1 ? '' : 's'} under minimum evidence`);
      evidenceNote = `Provisional estimate (${parts.join(', ') || 'minimum evidence pending'}).`;
    } else {
      evidenceNote = `Evidence threshold met (${totalAutoAnswered} checks across ${skillsMetCount}/${activeSkills.length} micro-skills).`;
    }
  }

  // Misconception clustering
  const reg = bank?.misconceptions || {};
  const counts = new Map();
  for (const t of autoTurns) {
    if (t.isCorrect === false && t.misconceptionId) {
      const prev = counts.get(t.misconceptionId) || { id: t.misconceptionId, count: 0, skills: new Set() };
      prev.count += 1;
      if (t.skillId) prev.skills.add(t.skillId);
      counts.set(t.misconceptionId, prev);
    }
  }

  const skillLabelById = new Map(bankSkills.map((s) => [s.skillId, s.label]));
  const topMisconceptions = [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map((entry) => {
      const meta = reg[entry.id] || {
        title: entry.id.replace(/-/g, ' '),
        explanation: 'A recurring error pattern was detected in this topic.',
        tip: 'Review your worked steps carefully against the rule before selecting an answer.',
      };
      return {
        misconceptionId: entry.id,
        count: entry.count,
        isRecurring: entry.count >= 2,
        title: meta.title,
        explanation: meta.explanation,
        tip: meta.tip,
        skillLabels: [...entry.skills].map((sid) => skillLabelById.get(sid) || sid),
      };
    });

  return {
    rubricLevelId: assignedLevel.id,
    rubricLevelNumber: assignedLevel.level,
    rubricMaxLevel: levels.length,
    rubricLabel: isProvisional && totalAutoAnswered > 0 ? `${assignedLevel.label} (Provisional)` : assignedLevel.label,
    rubricDescription: assignedLevel.description,
    isProvisional,
    evidenceComplete,
    evidenceNote,
    totalAutoAnswered,
    totalCorrect,
    accuracyPct,
    avgTier: Number(avgTier.toFixed(2)),
    highestTierReached,
    writtenCount: writtenTurns.length,
    perSkillStats,
    topMisconceptions,
  };
}
