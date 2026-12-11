/**
 * Pure AI Revision Brief Formatter
 *
 * Compiles teacher-flagged question items (`auditState === 'needs_ai_revision'`)
 * and SC-level missing-question requests (`auditNotes`) into a structured,
 * copy-paste / downloadable Markdown prompt for the AI coding agent.
 */

import { AI_FEEDBACK_TAGS } from './question-bank-service.js';
import { materializeUnifiedItemTurn } from './question-bank-engine.js';

const TAG_LABEL_MAP = new Map(AI_FEEDBACK_TAGS.map((t) => [t.id, t.label]));

function summarizeItemSnapshot(item) {
  const lines = [];
  let resolvedStimulus = item.stimulus || null;
  if (
    item.kind === 'parametric_mcq' ||
    item.kind === 'parametric_structured' ||
    (item.kind === 'written_synthesis' && item.templateKey)
  ) {
    const sample = materializeUnifiedItemTurn({
      item,
      studentUid: 'brief-sample',
      reviewNumber: 1,
      dayKey: 'brief-1',
    });
    if (sample?.stimulus) resolvedStimulus = sample.stimulus;
    lines.push(`- **Parametric Template**: \`${item.templateKey}\``);
    if (sample) {
      lines.push(`- **Sample #1 Prompt**: ${sample.renderedPrompt}`);
      if (sample.renderedKind === 'written') {
        lines.push(`- **Marks**: ${item.maxMarks || sample.maxMarks || 2}`);
        if (Array.isArray(sample.parts) && sample.parts.length > 0) {
          for (const p of sample.parts) {
            lines.push(`  - **Part (${p.label}) [${p.maxMarks}m]**: ${p.prompt} — *Guide*: ${p.markingGuide}`);
          }
        } else {
          lines.push(`- **Sample #1 Marking Guide**: ${sample.markingGuide || item.markingGuide || '—'}`);
        }
      } else if (sample.renderedKind === 'mcq' && Array.isArray(sample.renderedOptions)) {
        const correctIdx = sample.evalMeta?.correctIndex;
        const opts = sample.renderedOptions
          .map((o, idx) => `${String.fromCharCode(65 + idx)}. ${o}${idx === correctIdx ? ' ✓' : ''}`)
          .join(' | ');
        lines.push(`- **Sample #1 Options**: ${opts}`);
      } else if (sample.renderedKind === 'multi_blank' && Array.isArray(sample.fields)) {
        const blanks = sample.fields
          .map((f) => `${f.label}: ${f.acceptedAnswers?.[0] ?? f.numericAnswer ?? ''}`)
          .join(' | ');
        lines.push(`- **Sample #1 Blanks**: ${blanks}`);
      } else if (sample.evalMeta?.expectedDisplay) {
        lines.push(`- **Sample #1 Answer**: ${sample.evalMeta.expectedDisplay}`);
      }
    }
  } else {
    lines.push(`- **Current Prompt**: ${item.prompt || '(empty)'}`);
    if (item.kind === 'static_mcq') {
      const opts = (item.options || [])
        .map((o, idx) => `${String.fromCharCode(65 + idx)}. ${o}${idx === item.correctOptionIndex ? ' ✓' : ''}`)
        .join(' | ');
      lines.push(`- **Options**: ${opts}`);
    } else if (item.kind === 'short_auto') {
      const ans = (item.acceptedAnswers || []).join(' | ') || (item.numericAnswer != null ? String(item.numericAnswer) : '—');
      lines.push(`- **Accepted Answers**: ${ans}${item.caseSensitive ? ' (case-sensitive)' : ''}`);
      if (item.inputHint) lines.push(`- **Input Hint**: ${item.inputHint}`);
    } else if (item.kind === 'short_clozes') {
      const blanks = (item.fields || [])
        .map((f) => `${f.label || f.key}: ${(f.acceptedAnswers || []).join(' / ') || f.numericAnswer || '—'}`)
        .join(' | ');
      lines.push(`- **Cloze Blanks**: ${blanks}`);
    } else if (item.kind === 'written_synthesis') {
      lines.push(`- **Marks**: ${item.maxMarks || 2}`);
      if (Array.isArray(item.parts) && item.parts.length > 0) {
        for (const p of item.parts) {
          lines.push(`  - **Part (${p.label}) [${p.maxMarks}m]**: ${p.prompt} — *Guide*: ${p.markingGuide}`);
        }
      } else {
        lines.push(`- **Marking Guide**: ${item.markingGuide || '—'}`);
      }
    }
  }

  if (resolvedStimulus) {
    lines.push(`- **Stimulus**: \`${resolvedStimulus.kind}\`${resolvedStimulus.title ? ` (${resolvedStimulus.title})` : ''}`);
  }
  if (item.explanation) {
    lines.push(`- **Student Explanation**: ${item.explanation}`);
  }
  return lines;
}

export function buildAiRevisionBrief({
  unitId = 'elements-and-compounds',
  unitTitle = 'Elements & Compounds',
  unitDir = 'elements-and-compounds',
  items = [],
  auditNotes = [],
  slideIndex = {},
  globalNote = '',
  generatedAtIso = new Date().toISOString().slice(0, 10),
}) {
  const flaggedItems = items
    .filter((it) => it.auditState === 'needs_ai_revision')
    .sort((a, b) => {
      const la = a.groundingMeta?.lessonNumber || 99;
      const lb = b.groundingMeta?.lessonNumber || 99;
      if (la !== lb) return la - lb;
      const scCmp = String(a.scId || '').localeCompare(String(b.scId || ''));
      if (scCmp !== 0) return scCmp;
      return String(a.itemId || '').localeCompare(String(b.itemId || ''));
    });

  const sortedNotes = [...auditNotes].sort((a, b) => {
    const la = slideIndex?.[a.lessonId]?.lessonNumber || 99;
    const lb = slideIndex?.[b.lessonId]?.lessonNumber || 99;
    if (la !== lb) return la - lb;
    const scCmp = String(a.scId || '').localeCompare(String(b.scId || ''));
    if (scCmp !== 0) return scCmp;
    return String(a.noteId || '').localeCompare(String(b.noteId || ''));
  });

  const verifiedCount = items.filter((it) => it.auditState === 'verified').length;
  const unreviewedCount = items.filter((it) => !it.auditState || it.auditState === 'unreviewed').length;

  const lines = [
    `# Question Bank AI Revision Brief — ${unitTitle}`,
    '',
    `Please update the canonical question bank at \`${unitDir}/assets/question-bank.json\` (and parametric templates in \`worker/adaptive-engine.js\` if any \`parametric_bug\` is noted) to resolve the teacher audit feedback below.`,
    '',
    `- **Unit ID**: \`${unitId}\``,
    `- **Generated**: ${generatedAtIso}`,
    `- **Audit Totals**: ${flaggedItems.length} flagged question(s) · ${sortedNotes.length} SC gap request(s) · ${verifiedCount} verified · ${unreviewedCount} unreviewed`,
  ];

  const cleanGlobal = String(globalNote || '').trim();
  if (cleanGlobal) {
    lines.push('', '## Global Teacher Instructions', '', cleanGlobal);
  }

  lines.push('', '## 1. Flagged Questions to Revise');

  if (flaggedItems.length === 0) {
    lines.push('', '_No individual questions are currently flagged for revision._');
  } else {
    for (const item of flaggedItems) {
      const lesson = slideIndex?.[item.lessonId];
      const lessonNum = lesson?.lessonNumber ?? item.groundingMeta?.lessonNumber ?? '?';
      const scMeta = (lesson?.successCriteria || []).find((sc) => sc.id === item.scId);
      const targetScMeta = item.aiFeedbackTargetScId
        ? (lesson?.successCriteria || []).find((sc) => sc.id === item.aiFeedbackTargetScId)
        : null;

      const tags = (item.aiFeedbackTags || []).map((t) => `${TAG_LABEL_MAP.get(t) || t} (\`${t}\`)`);
      const slides = (item.groundingMeta?.linkedSlides || []).map(
        (s) => `Slide ${String(s.slideNumber).padStart(2, '0')} (\`${s.slideId}\`: ${s.title})`
      );
      const subMeta = (scMeta?.subCriteria || []).find((sub) => sub.id === item.skillId) || null;
      const subSummary = subMeta
        ? `\`${subMeta.id}\` — **L${subMeta.level}/${scMeta?.maxLevel || subMeta.maxLevel || 1} (${subMeta.levelLabel || 'Level ' + subMeta.level})**: ${subMeta.label}${subMeta.recommendedFormats?.length ? ` · Recommended: ${subMeta.recommendedFormats.map((f) => `\`${f}\``).join(', ')}` : ''}`
        : `\`${item.skillId}\``;

      lines.push(
        '',
        `### \`${item.itemId}\` — Lesson ${lessonNum} · ${String(item.scId || '').toUpperCase()}`,
        `- **Format & Status**: \`${item.kind}\` · Tier ${item.tier} · Publication status: \`${item.reviewStatus}\``,
        `- **Sub-SC Target**: ${subSummary}`,
        `- **Declared SC**: ${String(item.scId || '').toUpperCase()} — ${scMeta ? `${scMeta.label}: ${scMeta.text}` : 'No criterion text'}`,
      );

      if (item.aiFeedbackTargetScId && item.aiFeedbackTargetScId !== item.scId) {
        lines.push(
          `- **Requested Target SC**: ${item.aiFeedbackTargetScId.toUpperCase()}${targetScMeta ? ` — ${targetScMeta.label}: ${targetScMeta.text}` : ''}`
        );
      }

      lines.push(
        `- **Issue Tags**: ${tags.length ? tags.join(', ') : 'None selected'}`,
        `- **Teacher Feedback**: ${item.aiFeedbackText ? item.aiFeedbackText : '(No extra comment written — see issue tags above)'}`,
        `- **Linked Slides**: ${slides.length ? slides.join('; ') : (item.grounding?.sourceSlideIds || []).join(', ') || 'None'}`,
        ...summarizeItemSnapshot(item)
      );
    }
  }

  lines.push('', '## 2. Missing Questions & SC Gap Requests');

  const unmetSubGaps = [];
  for (const lesson of Object.values(slideIndex || {}).sort((a, b) => Number(a.lessonNumber || 0) - Number(b.lessonNumber || 0))) {
    for (const sc of lesson.successCriteria || []) {
      for (const sub of sc.subCriteria || []) {
        const subItems = items.filter((it) => it.reviewStatus !== 'archived' && it.skillId === sub.id);
        const srsCount = subItems.filter((it) => it.kind !== 'written_synthesis' && it.eligibility?.spacedPractice !== false).length;
        const fmtCount = subItems.filter((it) => it.eligibility?.formative !== false).length;
        const missing = [];
        if (sub.requiredModes?.spacedPractice && srsCount === 0) missing.push('SRS');
        if (sub.requiredModes?.formative && fmtCount === 0) missing.push('Formative');
        if (missing.length > 0) {
          unmetSubGaps.push({
            lessonNumber: lesson.lessonNumber,
            scId: sc.id,
            scLabel: sc.label,
            sub,
            missing,
          });
        }
      }
    }
  }

  if (sortedNotes.length === 0 && unmetSubGaps.length === 0) {
    lines.push('', '_No missing-question or SC gap requests logged._');
  } else {
    for (const gap of unmetSubGaps) {
      lines.push(
        '',
        `### [Unmet Mode Coverage] Lesson ${gap.lessonNumber} · ${String(gap.scId || '').toUpperCase()} — \`${gap.sub.id}\` (L${gap.sub.level})`,
        `- **Sub-SC**: ${gap.sub.label} — ${gap.sub.canDo}`,
        `- **Missing Modes**: ${gap.missing.join(' & ')}${gap.sub.recommendedFormats?.length ? ` (Recommended: ${gap.sub.recommendedFormats.map((f) => `\`${f}\``).join(', ')})` : ''}`
      );
    }
    for (const note of sortedNotes) {
      const lesson = slideIndex?.[note.lessonId];
      const lessonNum = lesson?.lessonNumber ?? '?';
      const scMeta = (lesson?.successCriteria || []).find((sc) => sc.id === note.scId);
      const matchingSlides = (lesson?.slides || [])
        .filter((s) => Array.isArray(s.scIds) && s.scIds.includes(note.scId))
        .map((s) => `Slide ${String(s.slideNumber).padStart(2, '0')} (\`${s.slideId}\`)`);

      lines.push(
        '',
        `### Lesson ${lessonNum} · ${String(note.scId || '').toUpperCase()} — ${scMeta?.label || note.scId}`,
        `- **Criterion**: ${scMeta?.text || 'See lesson plan'}`,
        `- **Teacher Request**: ${note.noteText}`,
        `- **Candidate Source Slides**: ${matchingSlides.length ? matchingSlides.join(', ') : 'Check lesson slides'}`,
        `- **Gap Request ID**: \`${note.noteId}\``
      );
    }
  }

  lines.push(
    '',
    '## 3. Repository Guardrails for Implementation',
    '',
    '- Define `subCriteria[]` (`id`, `level`, `label`, `canDo`, `requiredModes`, `recommendedFormats`) inside `lessons.js` and keep 1-to-1 parity with `microSkills[]`.',
    '- Default to `short_auto`, `short_clozes`, or `parametric_structured` for Spaced Practice; keep `spacedPractice: false` on MCQs and `written_synthesis`.',
    '- Attach a declarative `stimulus` whenever referencing diagrams, tables, nuclear equations, graphs, or Periodic Table excerpts.',
    '- For `written_synthesis` items worth 3+ marks, use structured `parts[]` (2+ sub-parts of 1–2 marks each summing to `maxMarks`); for 2-mark unsplit SAQs, allocate marks explicitly in `markingGuide`.',
    '- Never use raw `÷` or leak answers inside hints/placeholders, then run `bun run verify:question-bank`, `bun run lint`, and `bun run build`.',
  );

  return lines.join('\n');
}
