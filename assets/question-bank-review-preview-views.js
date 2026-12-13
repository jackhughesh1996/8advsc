import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  materializeUnifiedItemTurn,
  getParametricTemplates,
} from './question-bank-engine.js';
import { AI_FEEDBACK_TAGS } from './question-bank-service.js';
import {
  renderStimulusHtml,
  renderInteractiveStimulus,
} from './question-stimulus-renderer.js';
import {
  KIND_LABELS,
  statusLabel,
  auditLabel,
} from './question-bank-review-coverage-views.js';

export function renderSlideGroundingPane({ state, item }) {
  if (!item || !state.bank) return '';
  const lesson = state.bank.slideIndex?.[item.lessonId];
  const scMeta = (lesson?.successCriteria || []).find((sc) => sc.id === item.scId);
  const slidesById = new Map((lesson?.slides || []).map((s) => [s.slideId, s]));
  const sourceSlideIds = Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds : [];
  const baselineHashes = item.approvedSlideHashes || item.grounding?.sourceSlideHashes || {};

  return `
      <aside class="qb-grounding-pane" data-qb-grounding-pane>
        <div class="qb-pane-header">
          <h4>Slide Grounding &amp; Curriculum Source</h4>
          <span class="qb-meta-line ft-tabular">
            Lesson ${lesson?.lessonNumber || '—'} · ${escapeHtml((item.scId || '').toUpperCase())}
          </span>
        </div>

        ${
          item.needsRecheck
            ? `<div class="qb-drift-banner" role="status" data-qb-drift-warning>
                <strong>▲ Slide updated since last approval</strong>
                <p>One or more linked slides changed in the slideshow deck. Verify the wording against the updated slide excerpt below, then re-approve.</p>
              </div>`
            : ''
        }

        <div class="qb-sc-box">
          <div class="qb-field-kicker">Success Criterion</div>
          <p class="qb-sc-text"><strong>${escapeHtml(scMeta?.label || item.scId)}:</strong> ${escapeHtml(scMeta?.text || 'No criterion statement mapped.')}</p>
        </div>

        <div class="qb-sc-box">
          <div class="qb-field-kicker">Author Grounding Note</div>
          <p class="qb-grounding-note">${escapeHtml(item.grounding?.groundingNote || 'No grounding note recorded yet.')}</p>
        </div>

        <div class="qb-slides-stack">
          <div class="qb-field-kicker">Linked Slides (${sourceSlideIds.length})</div>
          ${
            sourceSlideIds.length === 0
              ? '<p class="pilot-muted">No source slides linked yet. Edit this item and select at least one slide from the lesson deck.</p>'
              : sourceSlideIds
                  .map((sid) => {
                    const slide = slidesById.get(sid);
                    if (!slide) {
                      return `<div class="qb-slide-excerpt is-drift">
                        <strong>Missing slide ID: ${escapeHtml(sid)}</strong>
                        <p class="pilot-muted">This slide ID was not found in the current deck.</p>
                      </div>`;
                    }
                    const prevHash = baselineHashes?.[sid];
                    const changed = Boolean(prevHash && prevHash !== slide.textHash);
                    const href = lesson?.href
                      ? `./${state.bank.unitDir}/${lesson.href.replace(/^\.\//, '')}#slide=${encodeURIComponent(sid)}`
                      : '#';
                    return `
                      <div class="qb-slide-excerpt ${changed ? 'is-drift' : ''}" data-qb-slide-excerpt="${escapeHtml(sid)}">
                        <div class="qb-slide-excerpt-head">
                          <div>
                            <strong class="ft-tabular">Slide ${String(slide.slideNumber).padStart(2, '0')}</strong>
                            <span>· ${escapeHtml(slide.title)}</span>
                            ${changed ? '<span class="qb-txt-warn"> · ▲ Updated</span>' : ''}
                          </div>
                          <a class="qb-slide-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">Open slide →</a>
                        </div>
                        <p class="qb-excerpt-body">${escapeHtml(slide.excerpt)}</p>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </aside>
    `;
}

export function renderTurnAnswerBody(turn, item, bank) {
  const stim = turn?.stimulus || item?.stimulus;
  if (turn.renderedKind === 'written') {
    const stimHtml = stim ? renderStimulusHtml(stim) : '';
    const parts = Array.isArray(turn?.parts) && turn.parts.length > 0
      ? turn.parts
      : Array.isArray(item?.parts) ? item.parts : [];
    const marks = parts.length > 0
      ? parts.reduce((sum, p) => sum + (Number(p?.maxMarks) === 2 ? 2 : 1), 0)
      : Number(item?.maxMarks || turn.maxMarks || 2);
    return `
        ${stimHtml}
        <p class="qb-prompt-display">${escapeHtml(turn.renderedPrompt)}</p>
        ${
          parts.length > 0
            ? `<div class="qb-written-parts">
                ${parts
                  .map(
                    (p) => `
                  <div class="ft-written-part-card">
                    <div class="ft-written-part-head">
                      <strong>(${escapeHtml(p.label)})</strong>
                      <span class="pilot-badge ft-tabular">${Number(p.maxMarks || 1)} ${Number(p.maxMarks || 1) === 1 ? 'mark' : 'marks'}</span>
                    </div>
                    ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                    <div class="qb-student-input-preview">
                      <textarea rows="2" disabled placeholder="Student writes part (${escapeHtml(p.label)}) response (${Number(p.maxMarks || 1)} ${Number(p.maxMarks || 1) === 1 ? 'mark' : 'marks'})…"></textarea>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="qb-student-input-preview">
                <textarea rows="3" disabled placeholder="Student writes extended response here (${marks} marks)…"></textarea>
              </div>`
        }
        <div class="qb-answer-block">
          <div><strong>Marks:</strong> <span class="ft-tabular">${marks}</span></div>
          ${
            parts.length > 0
              ? parts
                  .map(
                    (p) => `<div><strong>(${escapeHtml(p.label)}) [${Number(p.maxMarks || 1)}m]:</strong> ${escapeHtml(p.markingGuide || '—')}</div>`
                  )
                  .join('')
              : `<div><strong>Teacher Marking Guide:</strong> ${escapeHtml(turn.markingGuide || item?.markingGuide || '—')}</div>`
          }
        </div>
      `;
  }
  if (turn.renderedKind === 'mcq') {
    const stimHtml = stim ? renderStimulusHtml(stim) : '';
    return `
        ${stimHtml}
        <p class="qb-prompt-display">${escapeHtml(turn.renderedPrompt)}</p>
        <ol class="qb-options-list">
          ${(turn.renderedOptions || [])
            .map((opt, idx) => {
              const isCorrect = idx === turn.evalMeta?.correctIndex;
              return `
                <li class="qb-opt-row ${isCorrect ? 'is-correct' : ''}">
                  <div class="qb-opt-main">
                    <span class="qb-opt-marker">${isCorrect ? '✓' : String.fromCharCode(65 + idx)}</span>
                    <span>${escapeHtml(opt)}</span>
                  </div>
                </li>
              `;
            })
            .join('')}
        </ol>
      `;
  }

  if (turn.renderedKind === 'multi_blank') {
    const fields = Array.isArray(turn.fields) ? turn.fields : [];
    const tablePreview =
      stim?.kind === 'data_table'
        ? renderInteractiveStimulus(stim, {
            enabled: true,
            mode: 'multi_blank',
            fields,
            values: {},
            disabled: true,
            idPrefix: `qb-prev-${turn.seed}-`,
          })
        : { html: stim ? renderStimulusHtml(stim) : '', renderedKeys: new Set() };
    const extraFields = fields.filter((f) => !tablePreview.renderedKeys.has(f.key));

    return `
        ${tablePreview.html}
        <p class="qb-prompt-display">${escapeHtml(turn.renderedPrompt)}</p>
        ${
          extraFields.length > 0
            ? `<div class="qb-student-blanks-row">
                ${extraFields
                  .map(
                    (f) => `
                  <label class="qb-student-blank-preview">
                    <span>${escapeHtml(f.label || f.key)}</span>
                    <input type="text" disabled placeholder="${escapeHtml(f.placeholder || 'Student types answer…')}" />
                  </label>
                `
                  )
                  .join('')}
              </div>`
            : ''
        }
        <div class="qb-answer-block">
          <div class="qb-field-kicker">Answer Key (${fields.length} blank${fields.length === 1 ? '' : 's'})</div>
          ${fields
            .map((f, idx) => {
              const accepted = (f.acceptedAnswers || []).join(' | ');
              const numText =
                f.numericAnswer != null
                  ? `${f.numericAnswer}${Number(f.numericTolerance || 0) > 0 ? ` ± ${Number(f.numericTolerance)}` : ''}`
                  : '';
              return `<div><strong>${idx + 1}. ${escapeHtml(f.label || f.key)}:</strong> <span class="ft-tabular">${escapeHtml(accepted || numText || '—')}</span></div>`;
            })
            .join('')}
        </div>
      `;
  }

  const tablePreview =
    stim?.kind === 'data_table'
      ? renderInteractiveStimulus(stim, {
          enabled: true,
          mode: 'structured',
          value: '',
          disabled: true,
          inputId: `qb-prev-struct-${turn.seed}`,
          placeholder: turn.inputPlaceholder || 'Student types answer…',
        })
      : { html: stim ? renderStimulusHtml(stim) : '', usedStructuredInput: false };

  const misc = turn.evalMeta?.misconceptionId ? bank?.misconceptions?.[turn.evalMeta.misconceptionId] : null;
  return `
      ${tablePreview.html}
      <p class="qb-prompt-display">${escapeHtml(turn.renderedPrompt)}</p>
      ${
        !tablePreview.usedStructuredInput
          ? `<div class="qb-student-input-preview">
              <input type="text" disabled placeholder="${escapeHtml(turn.inputPlaceholder || 'Student types short answer…')}" />
            </div>`
          : ''
      }
      <div class="qb-answer-block">
        <div><strong>Answer Key:</strong> <span class="ft-tabular">${escapeHtml(turn.evalMeta?.expectedDisplay || '—')}</span></div>
        ${misc ? `<div><strong>Misconception trap:</strong> ${escapeHtml(misc.title)}</div>` : ''}
      </div>
    `;
}

export function renderStudentPreviewBody({ state, item }) {
  const isParam =
    item.kind === 'parametric_mcq' ||
    item.kind === 'parametric_structured' ||
    (item.kind === 'written_synthesis' && Boolean(item.templateKey));
  if (item.kind === 'static_mcq') {
    const stimHtml = item.stimulus ? renderStimulusHtml(item.stimulus) : '';
    return `
        <div class="qb-student-frame" data-qb-student-preview>
          <div class="qb-student-frame-label">Student View + Answer Key</div>
          ${stimHtml}
          <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
          <ol class="qb-options-list">
            ${(item.options || [])
              .map((opt, idx) => {
                const isCorrect = idx === item.correctOptionIndex;
                const miscId = item.optionMisconceptions?.[idx] || null;
                const misc = miscId ? state.bank.misconceptions?.[miscId] : null;
                return `
                  <li class="qb-opt-row ${isCorrect ? 'is-correct' : ''}">
                    <div class="qb-opt-main">
                      <span class="qb-opt-marker">${isCorrect ? '✓' : String.fromCharCode(65 + idx)}</span>
                      <span>${escapeHtml(opt)}</span>
                    </div>
                    ${misc ? `<div class="qb-opt-misc">Misconception: ${escapeHtml(misc.title)}</div>` : ''}
                  </li>
                `;
              })
              .join('')}
          </ol>
        </div>
      `;
  }

  if (item.kind === 'short_auto') {
    const misc = item.misconceptionId ? state.bank.misconceptions?.[item.misconceptionId] : null;
    const tablePreview =
      item.stimulus?.kind === 'data_table'
        ? renderInteractiveStimulus(item.stimulus, {
            enabled: true,
            mode: 'structured',
            value: '',
            disabled: true,
            inputId: 'qb-prev-short-struct',
            placeholder: item.inputHint || 'Type your short answer',
          })
        : { html: item.stimulus ? renderStimulusHtml(item.stimulus) : '', usedStructuredInput: false };

    return `
        <div class="qb-student-frame" data-qb-student-preview>
          <div class="qb-student-frame-label">Student View + Answer Key</div>
          ${tablePreview.html}
          <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
          ${
            !tablePreview.usedStructuredInput
              ? `<div class="qb-student-input-preview">
                  <input type="text" disabled placeholder="${escapeHtml(item.inputHint || 'Student types short answer…')}" />
                </div>`
              : ''
          }
          <div class="qb-answer-block">
            <div><strong>Accepted answers:</strong> ${escapeHtml((item.acceptedAnswers || []).join('  |  ') || '—')}</div>
            ${item.numericAnswer != null ? `<div><strong>Numeric match:</strong> <span class="ft-tabular">${item.numericAnswer} ± ${Number(item.numericTolerance || 0)}</span></div>` : ''}
            <div><strong>Case-sensitive:</strong> ${item.caseSensitive ? 'Yes (exact capitalisation)' : 'No'}${item.inputHint ? ` · <strong>Hint:</strong> ${escapeHtml(item.inputHint)}` : ''}</div>
            ${misc ? `<div><strong>Linked misconception:</strong> ${escapeHtml(misc.title)}</div>` : ''}
          </div>
        </div>
      `;
  }

  if (item.kind === 'short_clozes') {
    const fields = Array.isArray(item.fields) ? item.fields : [];
    const tablePreview =
      item.stimulus?.kind === 'data_table'
        ? renderInteractiveStimulus(item.stimulus, {
            enabled: true,
            mode: 'multi_blank',
            fields,
            values: {},
            disabled: true,
            idPrefix: 'qb-prev-cloze-',
          })
        : { html: item.stimulus ? renderStimulusHtml(item.stimulus) : '', renderedKeys: new Set() };
    const extraFields = fields.filter((f) => !tablePreview.renderedKeys.has(f.key));

    return `
        <div class="qb-student-frame" data-qb-student-preview>
          <div class="qb-student-frame-label">Student View + Answer Key</div>
          ${tablePreview.html}
          <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
          ${
            extraFields.length > 0
              ? `<div class="qb-student-blanks-row">
                  ${extraFields
                    .map(
                      (f) => `
                    <label class="qb-student-blank-preview">
                      <span>${escapeHtml(f.label || f.key)}</span>
                      <input type="text" disabled placeholder="${escapeHtml(f.placeholder || 'Student types answer…')}" />
                    </label>
                  `
                    )
                    .join('')}
                </div>`
              : ''
          }
          <div class="qb-answer-block">
            <div class="qb-field-kicker">Required blanks (${fields.length})</div>
            ${fields
              .map((f, idx) => {
                const accepted = (f.acceptedAnswers || []).join(' | ');
                const numText =
                  f.numericAnswer != null
                    ? `${f.numericAnswer}${Number(f.numericTolerance || 0) > 0 ? ` ± ${Number(f.numericTolerance)}` : ''}`
                    : '';
                return `<div><strong>${idx + 1}. ${escapeHtml(f.label || f.key)}:</strong> <span class="ft-tabular">${escapeHtml(accepted || numText || '—')}</span>${f.caseSensitive ? ' <span class="pilot-muted">(case-sensitive)</span>' : ''}</div>`;
              })
              .join('')}
          </div>
        </div>
      `;
  }

  if (isParam) {
    const tpl = getParametricTemplates().find((t) => t.key === item.templateKey);
    const variants = [];
    const seenVariantKeys = new Set();
    for (let offset = 0; offset < 25 && variants.length < 3; offset += 1) {
      const rollNum = state.parametricRoll + offset;
      const turn = materializeUnifiedItemTurn({
        item,
        studentUid: `teacher-preview-${rollNum}`,
        reviewNumber: rollNum,
        dayKey: `roll-${rollNum}`,
      });
      if (!turn) continue;
      const vKey = String(turn.variantKey || `seed_${rollNum}`);
      if (seenVariantKeys.has(vKey)) continue;
      seenVariantKeys.add(vKey);
      variants.push({ rollNum, tabIdx: variants.length, turn });
    }
    const activeIdx =
      variants.length > 0 ? Math.max(0, Math.min(variants.length - 1, Number(state.activeVariantIdx || 0))) : 0;
    const activeVariant = variants[activeIdx] || null;
    const poolNote =
      variants.length > 0 && variants.length < 3 ? ` · ${variants.length} of ${variants.length} in pool` : '';

    return `
        <div class="qb-student-frame" data-qb-student-preview>
          <div class="qb-param-bar">
            <div class="qb-param-meta">
              <strong>Template:</strong> ${escapeHtml(tpl?.label || item.templateKey)}
              <span class="pilot-muted ft-tabular"> · Sample variant #${state.parametricRoll}${activeVariant ? ` (Seed #${activeVariant.rollNum})` : ''}${poolNote}</span>
            </div>
            <div class="qb-param-controls">
              <div class="qb-segmented qb-variant-tabs" role="tablist" aria-label="Parametric sample variants">
                ${variants
                  .map(
                    ({ tabIdx }) =>
                      `<button type="button" role="tab" aria-selected="${activeIdx === tabIdx ? 'true' : 'false'}" class="qb-seg-btn ${activeIdx === tabIdx ? 'is-active' : ''}" data-qb-variant-tab="${tabIdx}">Variant ${tabIdx + 1}</button>`
                  )
                  .join('')}
              </div>
              <button type="button" class="pilot-btn pilot-btn-sm" id="qb-roll-variant-btn">Roll fresh</button>
            </div>
          </div>
          ${
            activeVariant?.turn
              ? `<div class="qb-variant-card is-primary" data-qb-parametric-samples data-qb-variant-card="${activeVariant.rollNum}">
                  <div class="qb-variant-head ft-tabular">Variant ${activeIdx + 1} · Seed #${activeVariant.rollNum}</div>
                  <div data-qb-parametric-prompt>${renderTurnAnswerBody(activeVariant.turn, item, state.bank)}</div>
                </div>`
              : '<p class="pilot-muted">Template preview unavailable.</p>'
          }
        </div>
      `;
  }

  // written_synthesis
  const stimHtml = item.stimulus ? renderStimulusHtml(item.stimulus) : '';
  const parts = Array.isArray(item.parts) ? item.parts : [];
  const totalMarks = parts.length > 0
    ? parts.reduce((sum, p) => sum + (Number(p?.maxMarks) === 2 ? 2 : 1), 0)
    : Number(item.maxMarks || 2);
  return `
      <div class="qb-student-frame" data-qb-student-preview>
        <div class="qb-student-frame-label">Student View + Teacher Marking Guide</div>
        ${stimHtml}
        <p class="qb-prompt-display">${escapeHtml(item.prompt)}</p>
        ${
          parts.length > 0
            ? `<div class="qb-written-parts">
                ${parts
                  .map(
                    (p) => `
                  <div class="ft-written-part-card">
                    <div class="ft-written-part-head">
                      <strong>(${escapeHtml(p.label)})</strong>
                      <span class="pilot-badge ft-tabular">${Number(p.maxMarks || 1)} ${Number(p.maxMarks || 1) === 1 ? 'mark' : 'marks'}</span>
                    </div>
                    ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                    <div class="qb-student-input-preview">
                      <textarea rows="2" disabled placeholder="Student writes part (${escapeHtml(p.label)}) response (${Number(p.maxMarks || 1)} ${Number(p.maxMarks || 1) === 1 ? 'mark' : 'marks'})…"></textarea>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="qb-student-input-preview">
                <textarea rows="3" disabled placeholder="Student writes extended response here (${totalMarks} marks)…"></textarea>
              </div>`
        }
        <div class="qb-answer-block">
          <div><strong>Marks:</strong> <span class="ft-tabular">${totalMarks}</span></div>
          ${
            parts.length > 0
              ? parts
                  .map(
                    (p) => `<div><strong>(${escapeHtml(p.label)}) [${Number(p.maxMarks || 1)}m]:</strong> ${escapeHtml(p.markingGuide || '—')}</div>`
                  )
                  .join('')
              : `<div><strong>Teacher Marking Guide:</strong> ${escapeHtml(item.markingGuide || '—')}</div>`
          }
        </div>
      </div>
    `;
}

export function renderWalkthroughStepper({ state, orderedItems }) {
  const idx = orderedItems.findIndex((it) => it.itemId === state.selectedItemId);
  const total = orderedItems.length;
  const item = idx >= 0 ? orderedItems[idx] : null;
  const lessonNum = item?.groundingMeta?.lessonNumber || '—';
  const scLabel = item?.scId ? item.scId.toUpperCase() : '—';
  const hasUnrev = orderedItems.some((it) => !it.auditState || it.auditState === 'unreviewed');

  return `
      <div class="qb-stepper-bar" data-qb-stepper>
        <div class="qb-stepper-pos ft-tabular">
          <strong>Item ${idx >= 0 ? idx + 1 : 0} of ${total}</strong>
          ${item ? `<span aria-hidden="true">·</span><span>Lesson ${lessonNum} · ${escapeHtml(scLabel)}</span>` : ''}
          <span class="qb-kbd-hint">${state.focusMode ? '← / →' : 'Alt+← / Alt+→'}</span>
        </div>
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-step-prev-btn" ${idx <= 0 ? 'disabled' : ''}>← Prev</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-step-next-btn" ${idx === -1 || idx >= total - 1 ? 'disabled' : ''}>Next →</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-step-next-unreviewed-btn" ${!hasUnrev ? 'disabled' : ''}>Next Unreviewed →</button>
        </div>
      </div>
    `;
}

export function renderFeedbackAndGatePanel({ state, item, lint, compact = false }) {
  const lesson = state.bank?.slideIndex?.[item.lessonId];
  const allCriteria = lesson?.successCriteria || [];
  const approveDisabled = state.saving || lint.errors.length > 0;
  const activeTags = new Set(state.feedbackTagsDraft || []);
  const showTargetSc = activeTags.has('wrong_sc') || Boolean(state.feedbackTargetScDraft);

  return `
      <div class="qb-audit-panel ${compact ? 'is-compact' : ''}" data-qb-audit-panel>
        <div class="qb-pane-header qb-audit-panel-head">
          <div class="qb-field-kicker" style="margin-bottom: 0;">Teacher Audit &amp; AI Agent Feedback</div>
          ${
            compact
              ? `<span class="qb-meta-line ft-tabular">${item.reviewedByEmail ? `Reviewed: ${escapeHtml(item.reviewedByEmail)}` : escapeHtml(item.defaultReviewStatus || 'draft')}</span>`
              : ''
          }
        </div>

        <div class="qb-tag-grid" role="group" aria-label="AI revision issue categories">
          ${AI_FEEDBACK_TAGS.map((tag) => {
            const isOn = activeTags.has(tag.id);
            return `<button type="button" class="qb-tag-btn ${isOn ? 'is-selected' : ''}" aria-pressed="${isOn ? 'true' : 'false'}" data-qb-feedback-tag="${escapeHtml(tag.id)}">${escapeHtml(tag.label)}</button>`;
          }).join('')}
        </div>

        ${
          showTargetSc
            ? `<div class="pilot-field" style="margin-top: 8px;">
                <label for="qb-feedback-target-sc">Suggested Target SC (if Wrong SC)</label>
                <select id="qb-feedback-target-sc">
                  <option value="">Keep current SC (${escapeHtml((item.scId || '').toUpperCase())})</option>
                  ${allCriteria
                    .map(
                      (sc) =>
                        `<option value="${escapeHtml(sc.id)}" ${state.feedbackTargetScDraft === sc.id ? 'selected' : ''}>${escapeHtml(sc.id.toUpperCase())}: ${escapeHtml(sc.label)}</option>`
                    )
                    .join('')}
                </select>
              </div>`
            : ''
        }

        <div class="pilot-field" style="margin-top: 8px;">
          <label for="qb-feedback-text">Instructions for AI agent (synced to Firestore &amp; Brief)</label>
          <textarea id="qb-feedback-text" rows="2" maxlength="1200" placeholder="e.g. Rephrase prompt so it clearly tests SC-2; replace distractor B.">${escapeHtml(state.feedbackTextDraft)}</textarea>
        </div>

        ${
          state.statusMsg
            ? `<div class="qb-inline-status" data-qb-inline-status data-tone="${escapeHtml(state.statusTone)}" role="${state.statusTone === 'error' ? 'alert' : 'status'}">
                <span class="qb-inline-status-glyph" aria-hidden="true">${state.statusTone === 'error' ? '✕' : state.statusTone === 'ok' ? '✓' : '·'}</span>
                <span>${escapeHtml(state.statusMsg)}</span>
              </div>`
            : ''
        }

        <div class="pilot-btn-row qb-audit-primary-actions">
          <button type="button" class="pilot-btn pilot-btn-primary ${compact ? 'pilot-btn-sm' : ''}" id="qb-verify-next-btn" ${state.saving ? 'disabled' : ''}>
            ${state.saving ? 'Saving…' : 'Mark Verified & Next'}
          </button>
          <button type="button" class="pilot-btn ${compact ? 'pilot-btn-sm' : ''}" id="qb-flag-ai-next-btn" ${state.saving ? 'disabled' : ''}>
            Save AI Feedback &amp; Next
          </button>
          ${
            item.reviewStatus !== 'approved' || item.needsRecheck
              ? `<button type="button" class="pilot-btn ${compact ? 'pilot-btn-sm' : ''}" id="qb-approve-verify-next-btn" ${approveDisabled ? 'disabled' : ''}>
                  Approve, Verify &amp; Next
                </button>`
              : ''
          }
          ${
            item.auditState === 'needs_ai_revision'
              ? `<button type="button" class="pilot-btn pilot-btn-sm" id="qb-clear-flag-btn" ${state.saving ? 'disabled' : ''}>Clear AI Flag</button>`
              : ''
          }
        </div>
      </div>

      <div class="qb-review-gate-bar ${compact ? 'is-compact' : ''}">
        <div class="pilot-field">
          <label for="qb-review-note-input">Teacher publication note (teachers only)</label>
          <input id="qb-review-note-input" type="text" maxlength="600" value="${escapeHtml(state.reviewNoteDraft)}" placeholder="Optional check note, e.g. Verified against Slide 08" />
        </div>
        <div class="pilot-btn-row" style="margin-top: 8px;">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="qb-approve-btn" ${approveDisabled ? 'disabled' : ''}>
            ${state.saving ? 'Saving…' : item.needsRecheck ? 'Confirm & Re-Approve' : 'Approve Item'}
          </button>
          ${
            item.reviewStatus !== 'draft'
              ? `<button type="button" class="pilot-btn pilot-btn-sm" id="qb-revert-draft-btn" ${state.saving ? 'disabled' : ''}>Return to Draft</button>`
              : ''
          }
          ${
            item.reviewStatus !== 'archived'
              ? `<button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" id="qb-archive-btn" ${state.saving ? 'disabled' : ''}>Archive</button>`
              : ''
          }
        </div>
        ${
          !compact
            ? item.reviewedByEmail
              ? `<p class="pilot-muted" style="margin-top: 6px; font-size: 0.82rem;">Last reviewed by ${escapeHtml(item.reviewedByEmail)}</p>`
              : `<p class="pilot-muted" style="margin-top: 6px; font-size: 0.82rem;">Canonical bank status: ${escapeHtml(item.defaultReviewStatus || 'draft')} (no Firestore edits yet)</p>`
            : ''
        }
      </div>
    `;
}

export function renderQuestionStageContent({ state, item, lint, compact = false }) {
  const st = statusLabel(item);
  const au = auditLabel(item);
  const lesson = state.bank?.slideIndex?.[item.lessonId];
  const scMeta = (lesson?.successCriteria || []).find((sc) => sc.id === item.scId);
  const skillMeta = (state.bank?.microSkills || []).find((sk) => sk.skillId === item.skillId);
  const slideCount = Array.isArray(item.grounding?.sourceSlideIds) ? item.grounding.sourceSlideIds.length : 0;

  const eligibilityText =
    item.kind === 'written_synthesis'
      ? 'Formative Tests only'
      : item.eligibility?.spacedPractice === false
        ? 'Formative Tests only'
        : 'Formative & Spaced Practice';

  const lintBannerHtml =
    lint.errors.length > 0 || lint.warnings.length > 0 || item.needsRecheck
      ? `
          <div class="qb-lint-stack ${compact ? 'is-compact' : ''}" data-qb-quality-banner>
            ${
              item.needsRecheck
                ? `<div class="qb-lint-banner is-warn" role="status" data-qb-drift-warning>
                    <strong>▲ Linked slide updated since approval</strong> — inspect in <button type="button" class="text-action" data-qb-open-drawer="grounding">Slides (${slideCount})</button> before re-approving.
                  </div>`
                : ''
            }
            ${
              lint.errors.length > 0
                ? `<div class="qb-lint-banner is-error" role="alert">
                    <strong>✕ Quality gate blocked (${lint.errors.length})</strong>
                    <ul>${lint.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
                  </div>`
                : ''
            }
            ${
              lint.warnings.length > 0
                ? `<div class="qb-lint-banner is-warn" role="status">
                    <strong>▲ Advisories (${lint.warnings.length}):</strong> ${lint.warnings.map((w) => escapeHtml(w)).join(' · ')}
                  </div>`
                : ''
            }
          </div>
        `
      : '';

  return `
      <div class="qb-pane-header ${compact ? 'is-compact' : ''}">
        <div style="min-width: 0;">
          <div class="qb-meta-line">
            <span class="qb-audit-badge qb-audit-${au.code}" data-qb-item-audit="${au.code}">${au.glyph} ${au.text}</span>
            <span aria-hidden="true">·</span>
            <span class="qb-state-text qb-state-${st.code}" data-qb-item-status="${st.code}">${st.glyph} ${st.text}</span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(KIND_LABELS[item.kind] || item.kind)}</span>
            <span aria-hidden="true">·</span>
            <span class="ft-tabular">Tier ${item.tier}</span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(eligibilityText)}</span>
          </div>
          <h4 class="qb-item-id-title">${escapeHtml(item.itemId)}</h4>
        </div>
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-sm" data-qb-open-drawer="grounding">Slides (${slideCount})</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-edit-item-btn">Edit</button>
        </div>
      </div>

      <div class="qb-sc-align-banner ${compact ? 'is-compact' : ''}" data-qb-sc-banner>
        <div class="qb-sc-align-head ft-tabular">
          Lesson ${lesson?.lessonNumber || '—'} · ${escapeHtml((item.scId || '').toUpperCase())}
          ${skillMeta ? ` · Sub-skill${skillMeta.level ? ` L${skillMeta.level}/${skillMeta.maxLevel || 1}` : ''}: ${escapeHtml(skillMeta.label)}` : ''}
        </div>
        <p class="qb-sc-align-text">
          <strong>${escapeHtml(scMeta?.label || item.scId)}:</strong>
          ${escapeHtml(scMeta?.text || 'No criterion statement mapped.')}
        </p>
      </div>

      ${lintBannerHtml}

      ${
        item.source === 'canonical' && item.hasCanonicalOverride && item.canonicalItem
          ? `<div class="qb-canonical-override-banner ${compact ? 'is-compact' : ''}" role="status" data-qb-canonical-override-banner>
              <div>
                <strong>Teacher override active</strong> — this question currently uses a saved teacher edit instead of the canonical unit bank.
              </div>
              <button type="button" class="pilot-btn pilot-btn-sm" id="qb-reset-override-btn" ${state.saving ? 'disabled' : ''}>Reset to canonical</button>
            </div>`
          : ''
      }

      ${renderStudentPreviewBody({ state, item })}

      ${
        item.explanation
          ? `<div class="qb-explanation-box ${compact ? 'is-compact' : ''}">
              <div class="qb-field-kicker">Student Feedback Explanation</div>
              <p>${escapeHtml(item.explanation)}</p>
            </div>`
          : ''
      }
    `;
}
