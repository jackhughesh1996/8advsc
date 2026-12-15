/**
 * Pure view renderers for Student Spaced Practice:
 * Mastery checklists, Success Criteria sub-skill progress, and Reviewed Questions history.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  buildReviewedQuestionsList,
  reconstructReviewedTurn,
  toDayKey,
} from './spaced-practice-engine.js';
import { renderInteractiveStimulus } from './question-stimulus-renderer.js';

export function buildReviewTableInteractiveOptions({
  turn,
  answerFields,
  fieldResults,
  responseText,
  isCorrect,
  expectedDisplay,
  idSuffix,
}) {
  if (!turn || turn.stimulus?.kind !== 'data_table') return null;
  if (turn.renderedKind === 'multi_blank' && answerFields) {
    const normalizedRes = {};
    for (const f of turn.fields || []) {
      const raw = fieldResults?.[f.key];
      const ok = typeof raw === 'boolean' ? raw : Boolean(raw?.isCorrect);
      const exp =
        (typeof raw === 'object' && raw?.expectedDisplay) ||
        turn.evalMeta?.fields?.find((mf) => mf.key === f.key)?.expectedDisplay ||
        '';
      normalizedRes[f.key] = {
        key: f.key,
        isCorrect: ok,
        expectedDisplay: exp,
      };
    }
    return {
      enabled: true,
      mode: 'multi_blank',
      fields: turn.fields || [],
      values: answerFields,
      fieldResults: normalizedRes,
      disabled: true,
      idPrefix: `sp-rev-${idSuffix}-`,
      inputAttr: 'data-sp-rev-blank',
    };
  }
  if (turn.renderedKind === 'structured' && responseText) {
    return {
      enabled: true,
      mode: 'structured',
      value: responseText,
      disabled: true,
      inputId: `sp-rev-struct-${idSuffix}`,
      structuredResult: {
        isCorrect: Boolean(isCorrect),
        expectedDisplay: expectedDisplay || '',
      },
    };
  }
  return null;
}

export function renderReviewedEntryDetail({
  studentUid,
  item,
  turn,
  isCorrect,
  studentAnswerDisplay,
  expectedDisplay,
  explanation,
  misconception,
  fieldResults = null,
  answerFields = null,
  responseText = '',
  idSuffix = '0',
  showReviseButton = true,
}) {
  const resolvedTurn = turn || reconstructReviewedTurn({ item, studentUid });
  const tableOpts = buildReviewTableInteractiveOptions({
    turn: resolvedTurn,
    answerFields,
    fieldResults,
    responseText: responseText || (!answerFields ? studentAnswerDisplay : ''),
    isCorrect,
    expectedDisplay,
    idSuffix,
  });
  const stim = renderInteractiveStimulus(resolvedTurn.stimulus, tableOpts);
  const nonTableFields =
    resolvedTurn.renderedKind === 'multi_blank'
      ? (resolvedTurn.fields || []).filter((f) => !stim.renderedKeys.has(f.key))
      : [];
  const resolvedExplanation = explanation || resolvedTurn.evalMeta?.explanation || item.explanation || '';

  return `
    <div class="sp-rev-detail">
      ${stim.html}
      <p class="sp-rev-prompt">${escapeHtml(resolvedTurn.renderedPrompt || item.prompt || '')}</p>

      ${
        nonTableFields.length > 0 && answerFields
          ? `<div class="sp-rev-field-grid">
              ${nonTableFields
                .map((f) => {
                  const rawVal = answerFields[f.key] ?? '';
                  const rawRes = fieldResults?.[f.key];
                  const ok = typeof rawRes === 'boolean' ? rawRes : Boolean(rawRes?.isCorrect);
                  const exp =
                    (typeof rawRes === 'object' && rawRes?.expectedDisplay) ||
                    resolvedTurn.evalMeta?.fields?.find((mf) => mf.key === f.key)?.expectedDisplay ||
                    '';
                  return `
                    <div class="sp-rev-field-chip ${ok ? 'is-ok' : 'is-err'}">
                      <span class="sp-rev-field-label">${escapeHtml(f.label || f.key)}</span>
                      <span class="sp-rev-field-val">${ok ? '✓' : '✗'} ${escapeHtml(rawVal || '—')}${!ok && exp ? ` · Expected: ${escapeHtml(exp)}` : ''}</span>
                    </div>`;
                })
                .join('')}
            </div>`
          : `<div class="sp-rev-compare-grid">
              <div class="sp-rev-answer-box ${isCorrect ? 'is-ok' : 'is-err'}">
                <span class="sp-rev-box-label">Your answer</span>
                <span class="sp-rev-box-val">${isCorrect ? '✓ ' : '✗ '}${escapeHtml(studentAnswerDisplay || 'Not recorded on earlier attempt')}</span>
              </div>
              <div class="sp-rev-answer-box is-expected">
                <span class="sp-rev-box-label">Expected answer</span>
                <span class="sp-rev-box-val">${escapeHtml(expectedDisplay || resolvedTurn.evalMeta?.expectedDisplay || '—')}</span>
              </div>
            </div>`
      }

      ${resolvedExplanation ? `<p class="sp-rev-explanation">${escapeHtml(resolvedExplanation)}</p>` : ''}

      ${
        misconception
          ? `<div class="sp-rev-tip-box">
              <p><strong>${escapeHtml(misconception.title)}:</strong> ${escapeHtml(misconception.explanation)}</p>
              ${misconception.tip ? `<p class="pilot-muted" style="margin-top: 3px;"><strong>Tip:</strong> ${escapeHtml(misconception.tip)}</p>` : ''}
            </div>`
          : ''
      }

      ${
        showReviseButton
          ? `<div class="sp-rev-detail-actions">
              <button type="button" class="pilot-btn pilot-btn-sm" data-sp-revise-item="${escapeHtml(item.itemId)}">Revise this question (practice only)</button>
            </div>`
          : ''
      }
    </div>
  `;
}

export function renderReviewedListMarkup({ state, reviewData }) {
  const { counts, entries } = reviewData;
  if (counts.totalReviewed === 0) {
    return `
      <p class="pilot-muted sp-rev-empty" data-sp-reviewed-empty>
        Questions you answer in Plain Practice or the Science Arcade will appear here so you can review your answers, tips, and revise missed questions anytime.
      </p>
    `;
  }

  if (entries.length === 0) {
    return `
      <p class="pilot-muted sp-rev-empty" data-sp-reviewed-empty>
        ${
          state.reviewFilter === 'needs_revision' && !state.reviewLessonFilter && !state.reviewSearch.trim()
            ? 'No missed or lapsed questions right now — switch to All reviewed to look back over completed items.'
            : 'No reviewed questions match the current filter or search.'
        }
      </p>
    `;
  }

  return `
    <div class="sp-rev-list" data-sp-reviewed-list>
      ${entries
        .map((entry, idx) => {
          const isOpen = state.expandedReviewIds.has(entry.item.itemId);
          const statusText = entry.isLastWrong
            ? '✗ Last attempt wrong'
            : entry.lapses > 0
              ? `▲ Prior lapse (${entry.lapses}×)`
              : '✓ Latest correct';
          const statusCls = entry.isLastWrong ? 'is-wrong' : entry.lapses > 0 ? 'is-lapse' : 'is-correct';
          const dateStr = entry.lastReviewedAtMs ? toDayKey(entry.lastReviewedAtMs) : '';
          const turn = isOpen
            ? reconstructReviewedTurn({ item: entry.item, card: entry.card, studentUid: state.uid })
            : null;

          return `
            <details class="sp-rev-row" data-sp-reviewed-item="${escapeHtml(entry.item.itemId)}" data-sp-rev-status="${entry.isLastWrong ? 'last_wrong' : entry.lapses > 0 ? 'prior_lapse' : 'correct'}" ${isOpen ? 'open' : ''}>
              <summary class="sp-rev-row-summary">
                <div class="sp-rev-row-main">
                  <div class="sp-rev-row-meta">
                    <span class="sp-rev-status ${statusCls}">${escapeHtml(statusText)}</span>
                    <span aria-hidden="true">·</span>
                    <span>${entry.lessonNumber ? `Lesson ${entry.lessonNumber}` : 'Unit'}</span>
                    ${entry.scId ? `<span aria-hidden="true">·</span><span>${escapeHtml(entry.scId.toUpperCase())}</span>` : ''}
                    ${entry.skill?.label ? `<span aria-hidden="true">·</span><span>${escapeHtml(entry.skill.label)}</span>` : ''}
                  </div>
                  <div class="sp-rev-row-title">${escapeHtml(entry.lastPrompt || entry.item.prompt || entry.item.itemId)}</div>
                </div>
                <div class="sp-rev-row-right ft-tabular">
                  <span>${entry.correct}/${entry.attempts} (${entry.accuracyPct}%)</span>
                  ${dateStr ? `<span aria-hidden="true">·</span><span>${escapeHtml(dateStr)}</span>` : ''}
                </div>
              </summary>
              ${
                isOpen
                  ? renderReviewedEntryDetail({
                      studentUid: state.uid,
                      item: entry.item,
                      turn,
                      isCorrect: !entry.isLastWrong,
                      studentAnswerDisplay: entry.lastAnswerDisplay,
                      expectedDisplay: entry.lastExpectedDisplay,
                      explanation: entry.item.explanation || '',
                      misconception: entry.misconception,
                      fieldResults: entry.lastFieldResults,
                      answerFields: entry.lastAnswerFields,
                      responseText: entry.lastAnswerDisplay,
                      idSuffix: `hub-${idx}`,
                      showReviseButton: true,
                    })
                  : '<div class="sp-rev-detail-placeholder"></div>'
              }
            </details>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderReviewedQuestionsSection({ state }) {
  const reviewData = buildReviewedQuestionsList({
    bank: state.bank,
    progressDoc: state.progress,
    filter: state.reviewFilter,
    lessonId: state.reviewLessonFilter || null,
    search: state.reviewSearch,
    nowMs: state.nowMs,
  });
  const { counts, lessons } = reviewData;

  return `
    <section class="sp-rev-section" data-sp-reviewed-section style="margin-top: 18px;" aria-label="Reviewed Questions and Mistake Revision">
      <div class="pilot-header-row">
        <div>
          <h3>Reviewed Questions &amp; Mistakes</h3>
          <p class="pilot-muted">Inspect what you answered, compare against the worked solution, and practise missed questions without changing due dates.</p>
        </div>
        ${
          counts.needsRevisionCount > 0
            ? `<button type="button" class="pilot-btn pilot-btn-primary" id="sp-revise-missed-btn">Revise missed questions (${counts.needsRevisionCount})</button>`
            : ''
        }
      </div>

      <div class="sp-rev-toolbar">
        <div class="qb-segmented" role="group" aria-label="Filter reviewed questions">
          <button type="button" class="qb-seg-btn ${state.reviewFilter === 'needs_revision' ? 'is-active' : ''}" aria-pressed="${state.reviewFilter === 'needs_revision'}" data-sp-review-filter="needs_revision">Needs revision (${counts.needsRevisionCount})</button>
          <button type="button" class="qb-seg-btn ${state.reviewFilter === 'last_wrong' ? 'is-active' : ''}" aria-pressed="${state.reviewFilter === 'last_wrong'}" data-sp-review-filter="last_wrong">Last wrong (${counts.lastWrongCount})</button>
          <button type="button" class="qb-seg-btn ${state.reviewFilter === 'all' ? 'is-active' : ''}" aria-pressed="${state.reviewFilter === 'all'}" data-sp-review-filter="all">All reviewed (${counts.totalReviewed})</button>
        </div>

        ${
          counts.totalReviewed > 0
            ? `<div class="sp-rev-filters-right">
                <select id="sp-review-lesson-select" class="sp-sandbox-select" aria-label="Filter reviewed questions by lesson">
                  <option value="">All lessons</option>
                  ${lessons
                    .map(
                      (l) =>
                        `<option value="${escapeHtml(l.lessonId)}" ${state.reviewLessonFilter === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber} · ${escapeHtml(l.title)}</option>`
                    )
                    .join('')}
                </select>
                <input id="sp-review-search" type="search" class="sp-rev-search-input" value="${escapeHtml(state.reviewSearch)}" placeholder="Search reviewed questions…" aria-label="Search reviewed questions" />
              </div>`
            : ''
        }
      </div>

      <div data-sp-reviewed-list-wrap>
        ${renderReviewedListMarkup({ state, reviewData })}
      </div>
    </section>
  `;
}

export function renderElementSynthesisGrid({ scLessons }) {
  const tiles = [];
  let atomicNum = 1;
  for (const lesson of scLessons || []) {
    for (const sc of lesson.criteria || []) {
      const total = Number(sc.totalSubSkills || 0);
      const mastered = Number(sc.masteredSubSkills || 0);
      const building = Number(sc.buildingSubSkills || 0);
      const due = Number(sc.dueSubSkills || 0);
      const anyAttempts = (sc.subSkills || []).some((sk) => Number(sk.attempts || 0) > 0);
      let tileState = 'locked';
      if (total > 0 && mastered === total) {
        tileState = 'mastered';
      } else if (sc.attainedLevel > 0 || mastered > 0 || building > 0) {
        tileState = 'building';
      } else if (due > 0 || anyAttempts) {
        tileState = 'practising';
      }
      const scShort = String(sc.scId || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      tiles.push({
        atomicNum: atomicNum++,
        lessonId: lesson.lessonId,
        lessonNumber: lesson.lessonNumber,
        scId: sc.scId,
        scShort: scShort || `SC${tiles.length + 1}`,
        label: sc.label || sc.text || sc.scId,
        mastered,
        total,
        tileState,
      });
    }
  }
  if (tiles.length === 0) return '';

  const masteredTiles = tiles.filter((t) => t.tileState === 'mastered').length;
  return `
    <section class="sp-element-grid-wrap" data-sp-element-grid aria-label="Element Synthesis Mastery Grid">
      <div class="sp-element-grid-head">
        <div>
          <span class="kicker is-green">Unit Collector · Element Synthesis Grid</span>
          <h2 class="sp-element-grid-title">Synthesise All ${tiles.length} Unit Criteria</h2>
        </div>
        <div class="sp-element-grid-meta tabular-nums">
          <span class="sn-tag sn-tag-green">${masteredTiles} / ${tiles.length} mastered</span>
          <span class="kicker">Click a tile to jump &amp; practise</span>
        </div>
      </div>
      <div class="sp-element-grid">
        ${tiles
          .map(
            (t) => `
          <button
            type="button"
            class="sp-el-tile is-${t.tileState}"
            data-tile-state="${t.tileState}"
            data-sp-tile-sc="${escapeHtml(t.lessonId)}::${escapeHtml(t.scId)}"
            title="Lesson ${t.lessonNumber} ${escapeHtml(String(t.scId).toUpperCase())} — ${escapeHtml(t.label)} (${t.mastered}/${t.total} mastered)"
          >
            <span class="sp-el-top tabular-nums">
              <span>${String(t.atomicNum).padStart(2, '0')}</span>
              <span>L${t.lessonNumber}</span>
            </span>
            <strong class="sp-el-sym">${escapeHtml(t.scShort)}</strong>
            <span class="sp-el-name">${escapeHtml(t.label)}</span>
            <span class="sp-el-foot tabular-nums">${t.mastered}/${t.total}</span>
          </button>
        `
          )
          .join('')}
      </div>
    </section>
  `;
}

export function renderScProgressionChecklist({ state, scLessons }) {
  if (!scLessons.length) {
    return `<p class="sn-card-desc">No Success Criteria sub-skills are enabled for this class yet.</p>`;
  }

  const stageGlyph = {
    mastered: '✓',
    building: '◐',
    practising: '●',
    due: '▲',
    not_started: '○',
  };

  const filteredLessons =
    state.scLessonFilter === 'all'
      ? scLessons
      : scLessons.filter((l) => l.lessonId === state.scLessonFilter);

  const allOpen = scLessons.every((l) => state.scOpenLessonIds?.has(l.lessonId));

  return `
    <section class="sp-sc-checklist" data-sp-sc-checklist aria-label="Success Criteria Sub-Skill Progress">
      ${renderElementSynthesisGrid({ scLessons })}

      <div class="sn-filter-toolbar">
        <div class="sn-filter-group" role="group" aria-label="Filter Success Criteria by lesson">
          <button type="button" class="sn-filter-btn ${state.scLessonFilter === 'all' ? 'is-active' : ''}" data-sp-sc-lesson-filter="all">All Lessons</button>
          ${scLessons
            .map(
              (l) =>
                `<button type="button" class="sn-filter-btn ${state.scLessonFilter === l.lessonId ? 'is-active' : ''}" data-sp-sc-lesson-filter="${escapeHtml(l.lessonId)}">L${l.lessonNumber}</button>`
            )
            .join('')}
        </div>
        <button type="button" class="btn btn-subtle btn-sm" id="sp-toggle-all-sc-btn">${allOpen ? 'Collapse All' : 'Expand All'}</button>
      </div>

      <div class="sn-status-legend" aria-label="Sub-skill status legend">
        <span class="sp-stage-text is-mastered">✓ Mastered</span>
        <span class="sp-stage-text is-building">◐ Building</span>
        <span class="sp-stage-text is-practising">● Practising</span>
        <span class="sp-stage-text is-due">▲ Due</span>
        <span class="sp-stage-text is-not_started">○ Not started</span>
      </div>

      <div class="sn-sc-lesson-list">
        ${filteredLessons
          .map((lesson) => {
            const isOpen =
              state.scLessonFilter !== 'all' || Boolean(state.scOpenLessonIds?.has(lesson.lessonId));
            return `
              <details class="sn-sc-lesson-block" ${isOpen ? 'open' : ''} data-sp-lesson-group="${escapeHtml(lesson.lessonId)}">
                <summary class="sn-sc-lesson-summary">
                  <span class="sn-sc-lesson-left">
                    <span class="sn-tag sn-tag-dark">L${lesson.lessonNumber}</span>
                    <span class="sn-sc-lesson-title">${escapeHtml(lesson.title)}</span>
                  </span>
                  <span class="mono sn-sc-lesson-meta tabular-nums">
                    ${lesson.masteredSubSkills} / ${lesson.totalSubSkills} mastered${
                      lesson.dueSubSkills > 0
                        ? ` · <span class="sp-stage-text is-due">${lesson.dueSubSkills} due</span>`
                        : ''
                    }
                  </span>
                </summary>
                <div class="sn-sc-lesson-body">
                  ${lesson.criteria
                    .map(
                      (sc) => `
                    <div class="sn-sc-group" data-sp-sc-card="${escapeHtml(lesson.lessonId)}::${escapeHtml(sc.scId)}">
                      <div class="sn-sc-group-head">
                        <div>
                          <div class="sn-sc-group-title">
                            <strong class="mono tabular-nums">${escapeHtml(sc.scId.toUpperCase())}</strong>
                            <span>— ${escapeHtml(sc.label)}</span>
                          </div>
                          <p class="mono sn-sc-group-meta tabular-nums">
                            ${
                              sc.attainedLevel > 0
                                ? `Level ${sc.attainedLevel} of ${sc.maxLevel} (${escapeHtml(sc.attainedLevelLabel)})`
                                : `Level 0 of ${sc.maxLevel}`
                            } · ${sc.masteredSubSkills} of ${sc.totalSubSkills} sub-skills mastered${
                              sc.dueSubSkills > 0 ? ` · ${sc.dueSubSkills} due` : ''
                            }${sc.nextRecommended ? ` · Next: ${escapeHtml(sc.nextRecommended.label)}` : ''}
                          </p>
                        </div>
                        ${
                          sc.practiseItemCount > 0
                            ? `<button type="button" class="btn btn-outline btn-sm" data-sp-practice-sc="${escapeHtml(lesson.lessonId)}::${escapeHtml(sc.scId)}" data-sp-practice-label="${escapeHtml(`L${lesson.lessonNumber} ${sc.scId.toUpperCase()} · ${sc.label}`)}">Practise this SC &rarr;</button>`
                            : ''
                        }
                      </div>
                      <table class="sn-subskill-table">
                        <tbody>
                          ${sc.subSkills
                            .map(
                              (sk) => `
                            <tr data-sp-subskill="${escapeHtml(sk.skillId)}" data-sp-stage="${escapeHtml(sk.stage)}">
                              <td class="sn-subskill-code sp-subskill-level tabular-nums">L${sk.level}</td>
                              <td class="sn-subskill-name">${escapeHtml(sk.label)}</td>
                              <td class="sn-subskill-status">
                                <span class="sp-stage-text is-${escapeHtml(sk.stage)}">${stageGlyph[sk.stage] || '○'} ${escapeHtml(sk.stageLabel)}</span>
                              </td>
                              <td class="sn-subskill-acc tabular-nums">${
                                sk.attempts > 0
                                  ? `${sk.correct}/${sk.attempts} (${sk.accuracyPct}%)`
                                  : `${sk.totalItems} ${sk.totalItems === 1 ? 'card' : 'cards'}`
                              }</td>
                            </tr>`
                            )
                            .join('')}
                        </tbody>
                      </table>
                    </div>`
                    )
                    .join('')}
                </div>
              </details>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

export function renderMasterySection({ state, io, snap }) {
  const { summary, scLessons, totalSubSkills, masteredSubSkills, needsRevisionCount } = snap;
  const accText = summary.science.accuracyPct === null ? '—' : `${summary.science.accuracyPct}%`;
  const tips = (summary.science.topMisconceptions || []).slice(0, 2);
  const labCredits = Number(summary.progression?.labCredits || state.progress?.progression?.labCredits || 0);

  return `
    <div class="sn-page-header">
      <div class="sn-page-header-left">
        <span class="kicker">Mastery Map · Elements &amp; Compounds</span>
        <h1 class="sn-page-title" id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">Mastery &amp; Review</h1>
        <p class="sn-page-subtitle">Success Criteria sub-skill progress, reviewed question history, and recurring misconceptions.</p>
      </div>
      <div class="sp-header-actions">
        <div class="mono sn-header-stat tabular-nums" data-sp-science-accuracy>${masteredSubSkills} / ${totalSubSkills} mastered · ${escapeHtml(accText)} accuracy</div>
        <button type="button" class="btn btn-outline btn-sm tabular-nums" data-sp-open-locker>&#10022; ${labCredits} Credits · Lab Locker</button>
      </div>
    </div>

    ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom: 18px;">${escapeHtml(state.error)}</p>` : ''}

    ${
      tips.length > 0
        ? `<div class="sn-tips-grid" style="margin-bottom: 24px;">
            ${tips
              .map(
                (m, idx) => `
              <div class="sn-tip-card">
                <div class="sn-card-meta-top">
                  <span class="kicker is-maroon">Focus Tip 0${idx + 1} · ${m.count}× recurring</span>
                  ${
                    needsRevisionCount > 0
                      ? `<button type="button" class="text-action" style="font-size: 12px;" data-sp-start-revision-inline>Practise &rarr;</button>`
                      : ''
                  }
                </div>
                <div class="sn-tip-title">${escapeHtml(m.title)}</div>
                ${m.tip ? `<div class="sn-tip-body">${escapeHtml(m.tip)}</div>` : ''}
              </div>`
              )
              .join('')}
          </div>`
        : ''
    }

    <div class="sn-editorial-tabs" role="tablist" aria-label="Mastery and review sections">
      <button
        type="button"
        class="sn-editorial-tab ${state.masteryTab === 'sc' ? 'is-active' : ''}"
        role="tab"
        aria-selected="${state.masteryTab === 'sc' ? 'true' : 'false'}"
        data-sp-mastery-tab="sc"
      >
        Success Criteria &amp; Sub-Skills
        <span class="sn-tag tabular-nums">${scLessons.length} ${scLessons.length === 1 ? 'lesson' : 'lessons'}</span>
      </button>
      <button
        type="button"
        class="sn-editorial-tab ${state.masteryTab === 'history' ? 'is-active' : ''}"
        role="tab"
        aria-selected="${state.masteryTab === 'history' ? 'true' : 'false'}"
        data-sp-mastery-tab="history"
      >
        Reviewed Questions
        <span class="sn-tag ${needsRevisionCount > 0 ? 'sn-tag-maroon' : ''} tabular-nums">${needsRevisionCount} needs revision</span>
      </button>
    </div>

    <div data-sp-mastery-panel="sc" ${state.masteryTab === 'sc' ? '' : 'hidden'}>
      ${renderScProgressionChecklist({ state, scLessons })}
    </div>

    <div data-sp-mastery-panel="history" ${state.masteryTab === 'history' ? '' : 'hidden'}>
      ${renderReviewedQuestionsSection({ state })}
    </div>
  `;
}
