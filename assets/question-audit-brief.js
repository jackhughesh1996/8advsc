/**
 * Pure AI Revision Brief Formatter
 *
 * Compiles teacher-flagged question items (`auditState === 'needs_ai_revision'`)
 * and SC-level missing-question requests (`auditNotes`) into a structured,
 * copy-paste / downloadable Markdown prompt for the AI coding agent.
 */

import { AI_FEEDBACK_TAGS } from './question-bank-service.js';
import { materializeUnifiedItemTurn } from './question-bank-engine.js';
import { deriveScRubric, deriveBlueprintTargetStatus } from './lesson-criteria.js';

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

/**
 * Compile a Stage 3 Slide Authoring Brief for a draft or in-progress lesson from its SCs,
 * variable-depth sub-SC rubrics, mapped Step 1 unit-blueprint targets, and Step 2 formalised bank items.
 */
export function buildAiSlideBrief({
  unitId = 'elements-and-compounds',
  unitTitle = 'Elements and Compounds',
  unitDir = 'elements-and-compounds',
  lesson = null,
  items = [],
  unitBlueprint = null,
  globalNote = '',
  generatedAtIso = new Date().toISOString().slice(0, 10),
}) {
  if (!lesson) {
    return '# Stage 3 Slide Authoring Brief\n\n_Select a lesson to compile its slide authoring specification._';
  }

  const lessonId = lesson.lessonId || lesson.id || '';
  const lessonNum = lesson.lessonNumber ?? lesson.number ?? '?';
  const lessonTitle = lesson.title || lessonId;
  const lessonStatus = lesson.status || 'draft';
  const deckRel = lesson.href ? lesson.href.replace(/^\.\//, '') : '';
  const targetDeckHref = deckRel ? `${unitDir}/${deckRel}` : `${unitDir}/<topic-slug>.html`;
  const targetPlanHref = lesson.planHref
    ? `${unitDir}/${lesson.planHref.replace(/^\.\//, '')}`
    : deckRel
      ? `${unitDir}/${deckRel.replace(/\.html$/i, '-plan.html')}`
      : `${unitDir}/<topic-slug>-plan.html`;
  const targetWorksheetHref = lesson.worksheetHref
    ? `${unitDir}/${lesson.worksheetHref.replace(/^\.\//, '')}`
    : deckRel
      ? `${unitDir}/${deckRel.replace(/\.html$/i, '-worksheet.html')}`
      : `${unitDir}/<topic-slug>-worksheet.html`;

  const lessonItems = items
    .filter((it) => it.lessonId === lessonId && it.reviewStatus !== 'archived')
    .sort((a, b) => {
      const scCmp = String(a.scId || '').localeCompare(String(b.scId || ''));
      if (scCmp !== 0) return scCmp;
      return String(a.itemId || '').localeCompare(String(b.itemId || ''));
    });

  const allBlueprintTargets = Array.isArray(unitBlueprint?.targetQuestions) ? unitBlueprint.targetQuestions : [];
  const lessonTargets = allBlueprintTargets.filter((t) => t.mapping?.lessonId === lessonId);
  const ungroundedCount = lessonItems.filter((it) => {
    const slides = Array.isArray(it.grounding?.sourceSlideIds) ? it.grounding.sourceSlideIds : [];
    return slides.length === 0 || (it.groundingMeta && !it.groundingMeta.isSlideGrounded);
  }).length;

  const lines = [
    `# Stage 3 Slide Authoring Brief — Lesson ${lessonNum}: ${lessonTitle}`,
    '',
    'Please author or update the interactive slideshow deck, LEARN lesson plan, and worksheet (if required) so every rubric level, mapped blueprint target, and formalised question below is explicitly taught on verified slides, then ground each question back to its teaching slide(s).',
    '',
    `- **Unit**: ${unitTitle} (\`${unitId}\`)`,
    `- **Lesson**: \`${lessonId}\` (Lesson ${lessonNum}) · Current Status: \`${lessonStatus}\``,
    `- **Target Deck Path**: \`${targetDeckHref}\``,
    `- **Generated**: ${generatedAtIso}`,
    `- **Readiness Snapshot**: ${(lesson.successCriteria || []).length} SC(s) · ${lessonTargets.length} mapped blueprint target(s) · ${lessonItems.length} bank item(s) (${ungroundedCount} currently ungrounded)`,
  ];

  if (lesson.summary) {
    lines.push(`- **Lesson Summary**: ${lesson.summary}`);
  }
  const unitGoals = Array.isArray(unitBlueprint?.unitGoals) ? unitBlueprint.unitGoals : [];
  for (const goal of unitGoals) {
    lines.push(`- **Unit Blueprint Goal**: ${goal}`);
  }

  const cleanGlobal = String(globalNote || '').trim();
  if (cleanGlobal) {
    lines.push('', '## Global Teacher Instructions', '', cleanGlobal);
  }

  lines.push('', '## 1. Success Criteria & Variable-Depth Mastery Rubrics');
  const criteria = Array.isArray(lesson.successCriteria) ? lesson.successCriteria : [];
  if (criteria.length === 0) {
    lines.push('', '_No Success Criteria defined yet in lessons.js._');
  } else {
    for (const sc of criteria) {
      const rubric = deriveScRubric(sc, lesson, {
        items: lessonItems,
        blueprintTargets: lessonTargets,
      });
      lines.push(
        '',
        `### ${String(sc.id || '').toUpperCase()} — ${sc.label || sc.id}`,
        `- **Success Criterion**: ${sc.text || '—'}`,
        `- **Rubric Depth**: \`${rubric.maxLevel}\` level${rubric.maxLevel === 1 ? '' : 's'}`,
        '',
        '| Level | Stage | Sub-SCs & Can-Do | Recommended Formats | Anchor / Blueprint Targets |',
        '|---|---|---|---|---|'
      );
      for (const band of rubric.bands || []) {
        const subLabels = (band.subCriteria || []).map((s) => s.label).filter(Boolean);
        const recFormats = [
          ...new Set((band.subCriteria || []).flatMap((s) => s.recommendedFormats || [])),
        ];
        const fmt = recFormats.length ? recFormats.map((f) => `\`${f}\``).join(', ') : '—';
        const refs = [
          ...((band.anchorItems || []).map((a) => `★ \`${a.itemId}\``)),
          ...((band.mappedTargets || []).map((t) => `🎯 \`${t.targetId}\``)),
        ];
        const canDoSummary = subLabels.length
          ? `${subLabels.join(', ')}: ${band.description || '—'}`
          : band.description || '—';
        lines.push(
          `| Level ${band.level} | ${band.label} | ${String(canDoSummary).replace(/\|/g, '\\|')} | ${fmt} | ${refs.length ? refs.join(', ') : '—'} |`
        );
      }
    }
  }

  lines.push('', '## 2. Mapped End-of-Unit Blueprint Targets');
  if (lessonTargets.length === 0) {
    lines.push('', '_No `unit-blueprint.json` target questions are currently mapped to this lesson._');
  } else {
    for (const target of lessonTargets) {
      const trace = deriveBlueprintTargetStatus(target, lessonItems, { [lessonId]: lesson });
      lines.push(
        '',
        `### 🎯 \`${target.targetId}\`${target.theme ? ` — ${target.theme}` : ''}`,
        `- **Status**: ${trace.statusLabel} · **Cognitive Level**: \`${target.cognitiveLevel || 'apply'}\` · **Suggested Format**: \`${target.suggestedFormat || 'short_auto'}\``,
        `- **Mapping**: ${target.mapping?.scId ? target.mapping.scId.toUpperCase() : 'SC TBD'}${target.mapping?.skillId ? ` · Sub-SC \`${target.mapping.skillId}\`` : ''}${target.mapping?.rubricLevel ? ` (L${target.mapping.rubricLevel})` : ''}`,
        `- **Target Question**: ${target.prompt}`,
        `- **Expected Answer**: ${target.expectedAnswer}`,
      );
      if (target.visualIdea) {
        lines.push(`- **Visual / Simulation Idea**: ${target.visualIdea}`);
      }
      if (Array.isArray(target.misconceptions) && target.misconceptions.length > 0) {
        lines.push(`- **Watch Out / Misconceptions**: ${target.misconceptions.join(' | ')}`);
      }
    }
  }

  lines.push('', '## 3. Formalised Question Bank Items to Teach & Ground');
  if (lessonItems.length === 0) {
    lines.push('', '_No formalised question items exist for this lesson in `question-bank.json` yet._');
  } else {
    for (const item of lessonItems) {
      const cited = Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds : [];
      const linkedSlides = (item.groundingMeta?.linkedSlides || []).map(
        (s) => `Slide ${String(s.slideNumber).padStart(2, '0')} (\`${s.slideId}\`: ${s.title})`
      );
      const groundingStatus =
        linkedSlides.length > 0
          ? `Grounded: ${linkedSlides.join('; ')}`
          : cited.length > 0
            ? `Cited (unverified slide IDs): ${cited.join(', ')}`
            : '**UNGROUNDED** — cite teaching `sourceSlideIds[]` after creating slides';

      lines.push(
        '',
        `### \`${item.itemId}\` — ${String(item.scId || '').toUpperCase()} · \`${item.skillId}\`${item.isAnchor ? ' · ★ Anchor Item' : ''}`,
        `- **Format & Tier**: \`${item.kind}\` · Tier ${item.tier} · Spaced Practice: ${item.eligibility?.spacedPractice !== false ? 'Yes' : 'No'} · Formative: ${item.eligibility?.formative !== false ? 'Yes' : 'No'}`,
        ...(item.blueprintTargetId ? [`- **Blueprint Target**: \`${item.blueprintTargetId}\``] : []),
        `- **Slide Grounding**: ${groundingStatus}`,
        ...summarizeItemSnapshot(item)
      );
    }
  }

  lines.push(
    '',
    '## 4. Stage 3 Slide Authoring & Grounding Contract',
    '',
    `- **Slide 01 (\`data-slide-id="do-now"\`)**: Retrieval Do Now only (1–3 short prerequisite questions with \`[data-reveal-step]\`). No lesson title, LI, SC, or \`data-sc-ids\`.`,
    '- **Slide 02**: Lesson Title, Hook/Overview, and Learning Intention / Success Criteria (`[data-reveal-step]`), outside numbered SC sections.',
    `- **Slides 03+**: Tag every teaching slide with \`data-sc-ids="sc-..."\` matching the SC it teaches; tag recap/check slides with \`data-sc-mode="review"\`.`,
    '- **Notation & Editor IDs**: Keep `data-edit-id` on leaf text elements only; render fractions with `.frac` horizontal vinculums (no `/` or `÷`), nuclides with `.nuclide`, and heavy interactive sims via external `data-activity="sim-slot"` HTML files.',
    `- **Coordinated Lesson Files**: Deliver \`${targetDeckHref}\`, South Oakleigh College A4 LEARN plan \`${targetPlanHref}\`, printable worksheet \`${targetWorksheetHref}\` (if needed), and update \`${unitDir}/assets/lessons.js\`.`,
    `- **Back-Link Question Bank**: Populate \`grounding.sourceSlideIds[]\` and a concise >= 12-char \`grounding.groundingNote\` on every item in \`${unitDir}/assets/question-bank.json\`, keeping \`defaultReviewStatus: "draft"\`.`,
    '- **Verify**: Run `bun run check` (`verify:question-bank`, `lint`, `build`) and `bun run test` before publishing (`status: "published"`).',
  );

  return lines.join('\n');
}

