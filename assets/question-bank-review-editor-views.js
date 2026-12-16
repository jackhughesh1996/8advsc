import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  getParametricTemplates,
  listRegisteredQuestionBankUnits,
} from './question-bank-engine.js';
import {
  renderStimulusHtml,
  validateStimulus,
} from './question-stimulus-renderer.js';
import {
  KIND_LABELS,
  TAG_LABEL_MAP,
  statusLabel,
  auditLabel,
  getAuditStats,
  renderAuditSummaryStrip,
  renderCoverageMatrix,
  renderBriefDrawerBody,
} from './question-bank-review-coverage-views.js';
import {
  renderSlideGroundingPane,
  renderWalkthroughStepper,
  renderFeedbackAndGatePanel,
  renderQuestionStageContent,
} from './question-bank-review-preview-views.js';

export function renderInspectorView({ state, item, orderedItems, lint }) {
  return `
      <div class="qb-inspector-pane" data-qb-inspector="${escapeHtml(item.itemId)}">
        ${renderWalkthroughStepper({ state, orderedItems })}
        <div class="qb-inspector-split">
          <div class="qb-inspector-stage">
            ${renderQuestionStageContent({ state, item, lint, compact: true })}
          </div>
          <aside class="qb-inspector-dock" aria-label="Teacher audit feedback and publication controls">
            ${renderFeedbackAndGatePanel({ state, item, lint, compact: true })}
          </aside>
        </div>
      </div>
    `;
}

export function renderInspectorEditor({ state, draft }) {
  const lessons = Object.values(state.bank?.slideIndex || {})
    .sort((a, b) => a.lessonNumber - b.lessonNumber);
  const currentLesson = state.bank?.slideIndex?.[draft.lessonId] || lessons[0];
  const criteria = currentLesson?.successCriteria || [];
  const slides = currentLesson?.slides || [];
  const selectedSlides = new Set(draft.grounding?.sourceSlideIds || []);
  const templates = getParametricTemplates();
  const miscEntries = Object.entries(state.bank?.misconceptions || {});
  const blueprintTargets = state.unitBlueprint?.targetQuestions || [];

  let formatFields = '';
  if (draft.kind === 'static_mcq') {
    const opts = Array.isArray(draft.options) && draft.options.length >= 2 ? draft.options : ['', '', '', ''];
    formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-prompt">Question prompt</label>
          <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
        </div>
        <div class="qb-options-editor">
          <div class="qb-field-kicker">Answer options (select the correct option)</div>
          ${opts
            .map(
              (opt, idx) => `
            <div class="qb-opt-edit-row">
              <input type="radio" name="correctOptionIndex" value="${idx}" ${Number(draft.correctOptionIndex || 0) === idx ? 'checked' : ''} aria-label="Mark option ${idx + 1} correct" />
              <input type="text" name="opt_${idx}" value="${escapeHtml(opt)}" placeholder="Option ${idx + 1}" maxlength="320" />
            </div>`
            )
            .join('')}
        </div>
      `;
  } else if (draft.kind === 'short_auto') {
    formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-prompt">Question prompt</label>
          <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
        </div>
        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-accepted">Accepted answers (comma-separated)</label>
            <input id="qb-ed-accepted" name="acceptedAnswers" type="text" required value="${escapeHtml((draft.acceptedAnswers || []).join(', '))}" placeholder="e.g. MgCl2, MgCl₂" />
          </div>
          <div class="pilot-field">
            <label for="qb-ed-hint">Student input hint</label>
            <input id="qb-ed-hint" name="inputHint" type="text" value="${escapeHtml(draft.inputHint || '')}" placeholder="e.g. Enter a whole number" />
          </div>
        </div>
        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-num">Numeric answer (optional)</label>
            <input id="qb-ed-num" name="numericAnswer" type="number" step="any" value="${draft.numericAnswer != null ? draft.numericAnswer : ''}" />
          </div>
          <div class="pilot-field">
            <label for="qb-ed-tol">Numeric tolerance (±)</label>
            <input id="qb-ed-tol" name="numericTolerance" type="number" step="any" min="0" value="${Number(draft.numericTolerance || 0)}" />
          </div>
        </div>
        <div class="pilot-two-col">
          <label class="sp-checkbox-row">
            <input type="checkbox" name="caseSensitive" ${draft.caseSensitive ? 'checked' : ''} />
            <span>Require exact capitalisation (e.g. element symbols)</span>
          </label>
          <div class="pilot-field">
            <label for="qb-ed-misc">Misconception if wrong (optional)</label>
            <select id="qb-ed-misc" name="misconceptionId">
              <option value="">None</option>
              ${miscEntries
                .map(([id, m]) => `<option value="${escapeHtml(id)}" ${draft.misconceptionId === id ? 'selected' : ''}>${escapeHtml(m.title)}</option>`)
                .join('')}
            </select>
          </div>
        </div>
      `;
  } else if (draft.kind === 'short_clozes') {
    const fields = Array.isArray(draft.fields) && draft.fields.length > 0
      ? draft.fields
      : [
          { key: 'b1', label: 'Blank 1', acceptedAnswers: [''], numericAnswer: null, numericTolerance: 0, caseSensitive: false },
          { key: 'b2', label: 'Blank 2', acceptedAnswers: [''], numericAnswer: null, numericTolerance: 0, caseSensitive: false },
        ];
    formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-prompt">Question prompt</label>
          <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
        </div>
        <div class="qb-options-editor">
          <div class="qb-field-kicker">Cloze blanks (each blank is marked independently)</div>
          ${fields
            .map(
              (f, idx) => `
            <div class="qb-cloze-edit-row" data-cloze-idx="${idx}">
              <input type="text" name="cloze_label_${idx}" value="${escapeHtml(f.label || `Blank ${idx + 1}`)}" placeholder="Blank label (e.g. Protons)" maxlength="120" />
              <input type="text" name="cloze_ans_${idx}" value="${escapeHtml((f.acceptedAnswers || []).join(', '))}" placeholder="Accepted answers (comma-separated)" maxlength="240" />
              <input type="number" step="any" name="cloze_num_${idx}" value="${f.numericAnswer != null ? f.numericAnswer : ''}" placeholder="Numeric (opt)" />
            </div>`
            )
            .join('')}
          <div class="pilot-btn-row" style="margin-top: 6px;">
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-add-cloze-btn">+ Add blank</button>
            ${fields.length > 1 ? '<button type="button" class="pilot-btn pilot-btn-sm" id="qb-remove-cloze-btn">Remove last blank</button>' : ''}
          </div>
        </div>
      `;
  } else if (draft.kind === 'parametric_mcq' || draft.kind === 'parametric_structured') {
    formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-template">Parametric generator template</label>
          <select id="qb-ed-template" name="templateKey">
            ${templates
              .filter((t) => !t.writtenOnly)
              .map(
                (t) =>
                  `<option value="${escapeHtml(t.key)}" ${draft.templateKey === t.key ? 'selected' : ''}>${escapeHtml(t.label)} (${escapeHtml(t.key)})</option>`
              )
              .join('')}
          </select>
        </div>
      `;
  } else if (draft.kind === 'written_synthesis') {
    const writtenTemplates = templates.filter((t) => t.writtenOnly);
    formatFields = `
        <div class="pilot-field">
          <label for="qb-ed-written-tpl">Written template (optional parametric variants)</label>
          <select id="qb-ed-written-tpl" name="writtenTemplateKey">
            <option value="">Custom static written prompt</option>
            ${writtenTemplates
              .map(
                (t) =>
                  `<option value="${escapeHtml(t.key)}" ${draft.templateKey === t.key ? 'selected' : ''}>${escapeHtml(t.label)} (${escapeHtml(t.key)})</option>`
              )
              .join('')}
          </select>
        </div>
        ${
          draft.templateKey
            ? `<div class="pilot-two-col">
                <div class="pilot-field">
                  <label for="qb-ed-marks">Maximum marks (1–6)</label>
                  <input id="qb-ed-marks" name="maxMarks" type="number" min="1" max="6" value="${Number(draft.maxMarks || 2)}" />
                </div>
              </div>
              <p class="pilot-muted">Prompt, Periodic Table stimulus, and marking guide are generated automatically across variants from <code>${escapeHtml(draft.templateKey)}</code>.</p>`
            : (() => {
                const parts = Array.isArray(draft.parts) ? draft.parts : [];
                const summedMarks = parts.reduce((sum, p) => sum + (Number(p?.maxMarks) === 2 ? 2 : 1), 0);
                const displayMarks = parts.length > 0 ? Math.min(6, Math.max(1, summedMarks)) : Number(draft.maxMarks || 2);
                const needsSplit = displayMarks >= 3 && parts.length < 2;
                return `
                  <div class="pilot-field">
                    <label for="qb-ed-prompt">Written prompt${parts.length > 0 ? ' / context stem' : ''}</label>
                    <textarea id="qb-ed-prompt" name="prompt" rows="3" required maxlength="1200">${escapeHtml(draft.prompt || '')}</textarea>
                  </div>
                  <div class="pilot-two-col">
                    <div class="pilot-field">
                      <label for="qb-ed-marks">Maximum marks (1–6)${parts.length > 0 ? ' (sum of parts)' : ''}</label>
                      <input id="qb-ed-marks" name="maxMarks" type="number" min="1" max="6" value="${displayMarks}" ${parts.length > 0 ? 'readonly' : ''} />
                    </div>
                  </div>
                  <div class="ft-written-parts-editor" style="margin-top: 10px;">
                    <div class="pilot-header-row">
                      <strong>Structured sub-parts (${parts.length > 0 ? `${parts.length} parts · ${displayMarks} marks` : 'required for 3+ marks'})</strong>
                      <button type="button" class="pilot-btn pilot-btn-sm" id="qb-add-written-part-btn" ${parts.length >= 6 ? 'disabled' : ''}>+ Add sub-part</button>
                    </div>
                    <p id="qb-written-parts-warn" class="qb-inline-status" data-tone="error" style="margin-top: 6px;" ${needsSplit ? '' : 'hidden'}>SAQs worth 3–6 marks require at least 2 structured sub-parts (1–2 marks each) summing to the total marks.</p>
                    ${
                      parts.length > 0
                        ? `<div class="ft-written-parts" style="margin-top: 8px;">
                            ${parts
                              .map((p, pIdx) => {
                                const label = String.fromCharCode(97 + pIdx);
                                const pMarks = Number(p.maxMarks) === 2 ? 2 : 1;
                                return `
                                  <div class="ft-written-part-card" data-qb-written-part-idx="${pIdx}">
                                    <div class="ft-written-part-head">
                                      <strong>Part (${escapeHtml(label)})</strong>
                                      <div class="pilot-btn-row">
                                        <select name="written_part_marks_${pIdx}" aria-label="Part (${escapeHtml(label)}) marks">
                                          <option value="1" ${pMarks === 1 ? 'selected' : ''}>1 mark</option>
                                          <option value="2" ${pMarks === 2 ? 'selected' : ''}>2 marks</option>
                                        </select>
                                        <button type="button" class="pilot-btn pilot-btn-sm" data-qb-remove-written-part="${pIdx}">Remove</button>
                                      </div>
                                    </div>
                                    <div class="pilot-field" style="margin-top: 6px;">
                                      <label for="qb-ed-part-prompt-${pIdx}">Sub-part (${escapeHtml(label)}) prompt</label>
                                      <input id="qb-ed-part-prompt-${pIdx}" type="text" required maxlength="500" name="written_part_prompt_${pIdx}" value="${escapeHtml(p.prompt || '')}" placeholder="Specific command-term question for (${escapeHtml(label)})" />
                                    </div>
                                    <div class="pilot-field" style="margin-top: 6px;">
                                      <label for="qb-ed-part-guide-${pIdx}">Sub-part (${escapeHtml(label)}) marking guide (${pMarks} ${pMarks === 1 ? 'mark' : 'marks'})</label>
                                      <input id="qb-ed-part-guide-${pIdx}" type="text" required maxlength="700" name="written_part_guide_${pIdx}" value="${escapeHtml(p.markingGuide || '')}" placeholder="Explicit point-by-point criteria for ${pMarks} mark(s)" />
                                    </div>
                                  </div>
                                `;
                              })
                              .join('')}
                          </div>`
                        : ''
                    }
                  </div>
                  ${
                    parts.length === 0
                      ? `<div class="pilot-field" style="margin-top: 10px;">
                          <label for="qb-ed-guide">Teacher marking guide (state exact 1-mark breakdown)</label>
                          <textarea id="qb-ed-guide" name="markingGuide" rows="3" required maxlength="1500">${escapeHtml(draft.markingGuide || '')}</textarea>
                        </div>`
                      : `<div class="pilot-field" style="margin-top: 10px;">
                          <label for="qb-ed-guide">Summary marking note (optional)</label>
                          <textarea id="qb-ed-guide" name="markingGuide" rows="2" maxlength="1500">${escapeHtml(draft.markingGuide || '')}</textarea>
                        </div>`
                  }
                `;
              })()
        }
      `;
  }

  const stimMode =
    draft._stimulusMode ||
    (!draft.stimulus ? 'none' : draft.stimulus.kind === 'image' ? 'image' : 'structured');
  const stimJsonVal =
    draft._stimulusJsonText != null
      ? draft._stimulusJsonText
      : draft.stimulus && draft.stimulus.kind !== 'image'
        ? JSON.stringify(draft.stimulus, null, 2)
        : '';
  const stimPreviewHtml = draft.stimulus && validateStimulus(draft.stimulus).length === 0
    ? renderStimulusHtml(draft.stimulus)
    : '';

  const stimulusSection =
    draft.kind !== 'parametric_mcq' &&
    draft.kind !== 'parametric_structured' &&
    !(draft.kind === 'written_synthesis' && draft.templateKey)
      ? `
          <fieldset class="sp-skill-fieldset" data-qb-stimulus-editor>
            <legend>Visual / Tabular Stimulus (optional)</legend>
            <div class="pilot-field">
              <label for="qb-ed-stim-mode">Stimulus type</label>
              <select id="qb-ed-stim-mode" name="stimulusMode">
                <option value="none" ${stimMode === 'none' ? 'selected' : ''}>No stimulus</option>
                <option value="structured" ${stimMode === 'structured' ? 'selected' : ''}>Structured JSON (table, particle diagram, nuclide equation, graph, Periodic Table)</option>
                <option value="image" ${stimMode === 'image' ? 'selected' : ''}>Uploaded / HTTPS Image</option>
              </select>
            </div>
            ${
              stimMode === 'structured'
                ? `<div class="pilot-btn-row" style="margin: 8px 0;">
                    <button type="button" class="pilot-btn pilot-btn-sm" data-qb-stim-preset="data_table">Insert Data Table</button>
                    <button type="button" class="pilot-btn pilot-btn-sm" data-qb-stim-preset="particle_box">Insert Particle Box</button>
                    <button type="button" class="pilot-btn pilot-btn-sm" data-qb-stim-preset="periodic_snippet">Insert Periodic Excerpt</button>
                  </div>
                  <div class="pilot-field">
                    <label for="qb-ed-stim-json">Structured stimulus JSON</label>
                    <textarea id="qb-ed-stim-json" name="stimulusJson" rows="6" style="font-family: var(--font-mono); font-size: 0.8rem;">${escapeHtml(stimJsonVal)}</textarea>
                  </div>`
                : ''
            }
            ${
              stimMode === 'image'
                ? `<div class="pilot-field" style="margin-top: 8px;">
                    <label for="qb-stim-upload-input">Upload image to Firebase Storage (PNG, JPEG, WebP, GIF ≤ 8 MB)</label>
                    <input id="qb-stim-upload-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
                  </div>
                  <div class="pilot-field">
                    <label for="qb-ed-stim-src">Image URL (HTTPS or ./assets/images/...)</label>
                    <input id="qb-ed-stim-src" name="stimulusImageSrc" type="text" value="${escapeHtml(draft.stimulus?.kind === 'image' ? draft.stimulus.src || '' : '')}" placeholder="https://..." />
                  </div>
                  <div class="pilot-two-col">
                    <div class="pilot-field">
                      <label for="qb-ed-stim-alt">Descriptive alt text (required)</label>
                      <input id="qb-ed-stim-alt" name="stimulusImageAlt" type="text" value="${escapeHtml(draft.stimulus?.kind === 'image' ? draft.stimulus.alt || '' : '')}" placeholder="Describe the diagram clearly for screen readers" />
                    </div>
                    <div class="pilot-field">
                      <label for="qb-ed-stim-caption">Caption (optional)</label>
                      <input id="qb-ed-stim-caption" name="stimulusImageCaption" type="text" value="${escapeHtml(draft.stimulus?.kind === 'image' ? draft.stimulus.caption || '' : '')}" placeholder="Source or reading note" />
                    </div>
                  </div>`
                : ''
            }
            ${stimPreviewHtml ? `<div style="margin-top: 10px;">${stimPreviewHtml}</div>` : ''}
          </fieldset>
        `
      : '';

  return `
      <form class="qb-inspector-pane pilot-form" id="qb-edit-form" data-qb-editor>
        <div class="qb-pane-header">
          <h4>${state.isCreatingNew ? 'New Slide-Grounded Question' : `Edit ${escapeHtml(draft.itemId)}`}</h4>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-cancel-edit-btn">Cancel</button>
        </div>

        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-lesson">Lesson</label>
            <select id="qb-ed-lesson" name="lessonId">
              ${lessons
                .map(
                  (l) =>
                    `<option value="${escapeHtml(l.lessonId)}" ${draft.lessonId === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber}: ${escapeHtml(l.title)}${l.status !== 'published' ? ' (Draft)' : ''}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="pilot-field">
            <label for="qb-ed-sc">Success Criterion</label>
            <select id="qb-ed-sc" name="scId">
              ${criteria
                .map(
                  (sc) =>
                    `<option value="${escapeHtml(sc.id)}" ${draft.scId === sc.id ? 'selected' : ''}>${escapeHtml(sc.id.toUpperCase())}: ${escapeHtml(sc.label)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-kind">Question format</label>
            <select id="qb-ed-kind" name="kind" ${!state.isCreatingNew ? 'disabled' : ''}>
              ${Object.entries(KIND_LABELS)
                .map(([k, lbl]) => `<option value="${escapeHtml(k)}" ${draft.kind === k ? 'selected' : ''}>${escapeHtml(lbl)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="pilot-field">
            <label for="qb-ed-skill">Sub-skill (single SC)</label>
            <select id="qb-ed-skill" name="skillId">
              ${(state.bank.microSkills || [])
                .map(
                  (sk) =>
                    `<option value="${escapeHtml(sk.skillId)}" ${draft.skillId === sk.skillId ? 'selected' : ''}>${escapeHtml(sk.lessonRef)} ${sk.scId ? sk.scId.toUpperCase() : ''} · ${escapeHtml(sk.label)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="pilot-two-col">
          <div class="pilot-field">
            <label for="qb-ed-tier">Difficulty tier</label>
            <select id="qb-ed-tier" name="tier">
              <option value="1" ${Number(draft.tier) === 1 ? 'selected' : ''}>Tier 1 · Core Recall</option>
              <option value="2" ${Number(draft.tier) === 2 ? 'selected' : ''}>Tier 2 · Application</option>
              <option value="3" ${Number(draft.tier) === 3 ? 'selected' : ''}>Tier 3 · Synthesis / Transfer</option>
            </select>
          </div>
          ${
            draft.kind !== 'written_synthesis'
              ? `<label class="sp-checkbox-row" style="align-self: end; padding-bottom: 8px;">
                  <input type="checkbox" name="spacedPractice" ${draft.eligibility?.spacedPractice !== false ? 'checked' : ''} />
                  <span>Include in Spaced Practice when approved</span>
                </label>`
              : '<div class="pilot-muted" style="align-self: end; padding-bottom: 8px;">Written items apply to Formative Tests only.</div>'
          }
        </div>

        <div class="pilot-two-col">
          ${
            blueprintTargets.length > 0
              ? `<div class="pilot-field">
                  <label for="qb-ed-blueprint-target">Step 1 Blueprint target (optional)</label>
                  <select id="qb-ed-blueprint-target" name="blueprintTargetId">
                    <option value="">None (standalone item)</option>
                    ${blueprintTargets
                      .map((t) => {
                        const shortPrompt = String(t.prompt || '').slice(0, 64);
                        return `<option value="${escapeHtml(t.targetId)}" ${draft.blueprintTargetId === t.targetId ? 'selected' : ''}>${escapeHtml(t.targetId)} · ${escapeHtml(shortPrompt)}${t.prompt?.length > 64 ? '…' : ''}</option>`;
                      })
                      .join('')}
                  </select>
                </div>`
              : '<div></div>'
          }
          <label class="sp-checkbox-row" style="align-self: end; padding-bottom: 8px;">
            <input type="checkbox" name="isAnchor" ${draft.isAnchor ? 'checked' : ''} />
            <span>Mark as rubric anchor exemplar for this Sub-SC</span>
          </label>
        </div>

        ${stimulusSection}

        ${formatFields}

        ${
          draft.kind !== 'written_synthesis'
            ? `<div class="pilot-field">
                <label for="qb-ed-expl">Student explanation (shown after answering)</label>
                <textarea id="qb-ed-expl" name="explanation" rows="2" maxlength="1200">${escapeHtml(draft.explanation || '')}</textarea>
              </div>`
            : ''
        }

        <fieldset class="sp-skill-fieldset">
          <legend>Source Slides in Lesson ${currentLesson?.lessonNumber || ''} (${slides.length === 0 ? 'no slides generated yet' : 'select at least 1 before approving'})</legend>
          ${
            slides.length === 0
              ? '<p class="pilot-muted" style="font-size: 0.84rem; margin: 4px 0 0;">Slides have not been authored for this draft lesson yet. You can <strong>Save as Draft</strong> now, then author Stage 3 slides and link them before approving.</p>'
              : `<div class="sp-skill-check-grid">
                  ${slides
                    .map(
                      (s) => `
                    <label class="sp-checkbox-row">
                      <input type="checkbox" name="sourceSlideId" value="${escapeHtml(s.slideId)}" ${selectedSlides.has(s.slideId) ? 'checked' : ''} />
                      <span><strong class="ft-tabular">S${String(s.slideNumber).padStart(2, '0')}</strong> · ${escapeHtml(s.title)}</span>
                    </label>`
                    )
                    .join('')}
                </div>`
          }
        </fieldset>

        <div class="pilot-field">
          <label for="qb-ed-grounding-note">Slide grounding note (required to approve — explain how the slide supports the answer)</label>
          <input id="qb-ed-grounding-note" name="groundingNote" type="text" maxlength="800" value="${escapeHtml(draft.grounding?.groundingNote || '')}" placeholder="e.g. Slide 08 balances U-235 fission conserving mass number A." />
        </div>

        <div class="pilot-btn-row" style="margin-top: 12px;">
          <button type="submit" class="pilot-btn" data-save-mode="draft" ${state.saving ? 'disabled' : ''}>Save as Draft</button>
          <button type="submit" class="pilot-btn pilot-btn-primary" data-save-mode="approved" ${state.saving ? 'disabled' : ''}>Save &amp; Approve</button>
        </div>
      </form>
    `;
}

export function renderFilterBar({ state, counts, lessons }) {
  const hasActiveFilter =
    state.filters.status !== 'all' ||
    state.filters.audit !== 'all' ||
    state.filters.lessonId !== 'all' ||
    state.filters.scId !== 'all' ||
    state.filters.skillId !== 'all' ||
    state.filters.kind !== 'all' ||
    Boolean(state.filters.search);
  const activeSkillMeta =
    state.filters.skillId !== 'all'
      ? (state.bank?.microSkills || []).find((sk) => sk.skillId === state.filters.skillId)
      : null;
  const draftLessonCount = Object.values(state.bank?.slideIndex || {}).filter((l) => l.status !== 'published').length;

  return `
      <div class="qb-filter-bar">
        <div class="qb-filter-groups">
          <div class="qb-segmented" role="group" aria-label="Filter by publication status">
            ${[
              ['all', `All (${counts.all})`],
              ['draft', `Draft (${counts.draft})`],
              ['recheck', `Needs Recheck (${counts.recheck})`],
              ['approved', `Approved (${counts.approved})`],
              ['archived', `Archived (${counts.archived})`],
            ]
              .map(
                ([val, label]) =>
                  `<button type="button" class="qb-seg-btn ${state.filters.status === val ? 'is-active' : ''}" data-qb-status-filter="${val}">${label}</button>`
              )
              .join('')}
          </div>

          <div class="qb-segmented" role="group" aria-label="Filter by teacher audit state">
            ${[
              ['all', 'All Audit'],
              ['unreviewed', `Unreviewed (${counts.unreviewed})`],
              ['needs_ai_revision', `AI Flagged (${counts.flagged})`],
              ['verified', `Verified (${counts.verified})`],
            ]
              .map(
                ([val, label]) =>
                  `<button type="button" class="qb-seg-btn ${state.filters.audit === val ? 'is-active' : ''}" data-qb-audit-filter="${val}">${label}</button>`
              )
              .join('')}
          </div>

          ${
            draftLessonCount > 0
              ? `<button type="button" class="pilot-btn pilot-btn-sm ${state.includeDraftLessons ? 'is-drawer-active' : ''}" data-qb-toggle-draft-lessons>
                  ${state.includeDraftLessons ? `Showing Drafts (${draftLessonCount})` : `Show Draft Lessons (${draftLessonCount})`}
                </button>`
              : ''
          }
        </div>

        <div class="qb-filter-selects">
          <select id="qb-lesson-filter" aria-label="Filter by lesson">
            <option value="all" ${state.filters.lessonId === 'all' ? 'selected' : ''}>All lessons</option>
            ${lessons
              .map(
                (l) =>
                  `<option value="${escapeHtml(l.lessonId)}" ${state.filters.lessonId === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber}: ${escapeHtml(l.title)}${l.status !== 'published' ? ' (Draft)' : ''}</option>`
              )
              .join('')}
          </select>
          <select id="qb-kind-filter" aria-label="Filter by format">
            <option value="all" ${state.filters.kind === 'all' ? 'selected' : ''}>All formats</option>
            <option value="static_mcq" ${state.filters.kind === 'static_mcq' ? 'selected' : ''}>Static MCQ</option>
            <option value="short_auto" ${state.filters.kind === 'short_auto' ? 'selected' : ''}>Short Auto-Mark</option>
            <option value="short_clozes" ${state.filters.kind === 'short_clozes' ? 'selected' : ''}>Multi-Blank Cloze</option>
            <option value="parametric" ${state.filters.kind === 'parametric' ? 'selected' : ''}>Parametric</option>
            <option value="written_synthesis" ${state.filters.kind === 'written_synthesis' ? 'selected' : ''}>Written Response</option>
          </select>
          <input id="qb-search-input" type="search" value="${escapeHtml(state.filters.search)}" placeholder="Search prompts or IDs…" aria-label="Search questions" />
          ${activeSkillMeta ? `<span class="qb-meta-line ft-tabular" data-qb-skill-filter-label>Sub-SC: ${escapeHtml(activeSkillMeta.label)}</span>` : ''}
          ${hasActiveFilter ? '<button type="button" class="pilot-btn pilot-btn-sm" id="qb-reset-filters-btn">Reset</button>' : ''}
        </div>
      </div>
    `;
}

export function renderGroupedQueue({ state, groups }) {
  if (!groups.length) {
    return `
        <div class="qb-empty-box">
          <p class="pilot-muted">No questions match the current filters.</p>
          <button type="button" class="pilot-btn pilot-btn-sm" id="qb-empty-reset-btn" style="margin-top: 8px;">Show all questions</button>
        </div>
      `;
  }

  return groups
    .map(
      (grp) => `
      <div class="qb-queue-group" data-qb-queue-group="${escapeHtml(grp.key)}">
        <div class="qb-queue-group-head">
          <div class="qb-queue-group-title ft-tabular">
            <strong>L${grp.lessonNumber}${grp.lessonStatus === 'draft' ? ' (Draft)' : ''} · ${escapeHtml(grp.scId.toUpperCase())}</strong>
            <span>${escapeHtml(grp.scLabel)}</span>
          </div>
          <span class="qb-queue-group-count ft-tabular">${grp.verifiedCount + grp.flaggedCount}/${grp.items.length}</span>
        </div>
        ${grp.items
          .map((it) => {
            const st = statusLabel(it);
            const au = auditLabel(it);
            const isActive = !state.isCreatingNew && it.itemId === state.selectedItemId;
            const previewTitle =
              it.prompt ||
              (it.templateKey ? `Parametric template: ${it.templateKey}` : it.itemId);
            const tagSummary =
              it.auditState === 'needs_ai_revision' && it.aiFeedbackTags?.length
                ? it.aiFeedbackTags.map((t) => TAG_LABEL_MAP.get(t) || t).join(' · ')
                : '';
            const isUngrounded = Boolean(it.groundingMeta && !it.groundingMeta.isSlideGrounded);
            return `
              <button type="button" class="qb-queue-item ${isActive ? 'is-active' : ''} ${it.auditState === 'needs_ai_revision' ? 'is-flagged' : ''}" data-qb-select-item="${escapeHtml(it.itemId)}">
                <div class="qb-queue-meta ft-tabular">
                  <span class="qb-audit-inline qb-audit-${au.code}">${au.glyph} ${au.text}</span>
                  <span>·</span>
                  <span class="qb-state-${st.code}">${st.glyph} ${st.text}</span>
                  <span>· ${escapeHtml(KIND_LABELS[it.kind] || it.kind)}${it.stimulus ? ' · Visual' : ''}</span>
                  ${isUngrounded ? '<span class="qb-txt-warn">· Ungrounded</span>' : ''}
                </div>
                <div class="qb-queue-title">${escapeHtml(previewTitle)}</div>
                ${tagSummary ? `<div class="qb-queue-flag-line">${escapeHtml(tagSummary)}</div>` : ''}
              </button>
            `;
          })
          .join('')}
      </div>
    `
    )
    .join('');
}

export function renderActiveDrawerOverlay({ state, activeItem, counts, groups, lessons }) {
  if (!state.activeDrawer) return '';

  const titles = {
    grounding: 'Slide Grounding & Curriculum Source',
    matrix: 'Success Criteria Coverage Matrix',
    queue: 'Question Review Queue (Lesson → SC)',
    brief: 'AI Feedback Queue & Brief Export',
  };
  const isWide = state.activeDrawer === 'matrix' || state.activeDrawer === 'brief';

  let drawerBodyHtml = '';
  if (state.activeDrawer === 'grounding') {
    drawerBodyHtml = activeItem
      ? renderSlideGroundingPane({ state, item: activeItem })
      : '<div class="qb-empty-box"><p class="pilot-muted">Select a question to inspect its linked slides.</p></div>';
  } else if (state.activeDrawer === 'matrix') {
    drawerBodyHtml = renderCoverageMatrix({ state });
  } else if (state.activeDrawer === 'queue') {
    drawerBodyHtml = `
        <div class="qb-drawer-queue-wrap">
          ${renderFilterBar({ state, counts, lessons })}
          <div class="qb-queue-list qb-drawer-queue-list" aria-label="Question review queue grouped by Lesson and SC" data-qb-queue-list style="margin-top: 12px;">
            ${renderGroupedQueue({ state, groups })}
          </div>
        </div>
      `;
  } else if (state.activeDrawer === 'brief') {
    drawerBodyHtml = renderBriefDrawerBody({ state });
  }

  return `
      <div class="qb-drawer-overlay" data-qb-drawer-overlay="${escapeHtml(state.activeDrawer)}">
        <div class="qb-drawer-backdrop" data-qb-drawer-backdrop></div>
        <div class="qb-drawer-panel ${isWide ? 'is-wide' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(titles[state.activeDrawer] || 'Drawer')}">
          <div class="qb-drawer-topbar">
            <div>
              <span class="course-eyebrow">Reference Drawer</span>
              <h3 class="qb-drawer-title">${escapeHtml(titles[state.activeDrawer] || '')}</h3>
            </div>
            <button type="button" class="pilot-btn pilot-btn-sm" id="qb-close-drawer-btn" data-qb-close-drawer>Close (Esc)</button>
          </div>
          <div class="qb-drawer-body">
            ${drawerBodyHtml}
          </div>
        </div>
      </div>
    `;
}

export function renderFocusWorkspace({ state, all, activeItem, orderedItems, lint }) {
  const { total, verified, flagged, queueCount } = getAuditStats(all, state.auditNotes);
  const idx = activeItem ? orderedItems.findIndex((it) => it.itemId === activeItem.itemId) : -1;
  const lessonNum = activeItem?.groundingMeta?.lessonNumber || '—';
  const scLabel = activeItem?.scId ? activeItem.scId.toUpperCase() : '—';
  const slideCount = activeItem?.grounding?.sourceSlideIds?.length || 0;
  const hasUnrev = orderedItems.some((it) => !it.auditState || it.auditState === 'unreviewed');

  return `
      <section class="qb-focus-shell" data-qb-focus-shell aria-label="Zero-scroll Focus Audit Mode">
        <header class="qb-focus-topbar">
          <div class="qb-focus-left-bar">
            <button type="button" class="qb-focus-exit-btn" id="qb-exit-focus-btn">← Exit Focus</button>
            <div class="qb-focus-progress ft-tabular" data-qb-stepper>
              <strong>Item ${idx >= 0 ? idx + 1 : 0} / ${orderedItems.length}</strong>
              ${activeItem ? `<span aria-hidden="true">·</span><span>L${lessonNum} · ${escapeHtml(scLabel)}</span>` : ''}
              <span aria-hidden="true">·</span>
              <span data-qb-audit-summary>${verified} Verified · ${flagged} Flagged · ${total - verified - flagged} Left</span>
            </div>
          </div>
          <div class="qb-focus-actions">
            <button type="button" class="qb-focus-cmd-btn" id="qb-step-prev-btn" ${idx <= 0 ? 'disabled' : ''}>← Prev</button>
            <button type="button" class="qb-focus-cmd-btn" id="qb-step-next-btn" ${idx === -1 || idx >= orderedItems.length - 1 ? 'disabled' : ''}>Next →</button>
            <button type="button" class="qb-focus-cmd-btn" id="qb-step-next-unreviewed-btn" ${!hasUnrev ? 'disabled' : ''}>Next Unreviewed</button>
            <span class="qb-focus-divider" aria-hidden="true"></span>
            <button type="button" class="qb-focus-cmd-btn ${state.activeDrawer === 'queue' ? 'is-active' : ''}" data-qb-open-drawer="queue" title="Shortcut: Q">Queue</button>
            <button type="button" class="qb-focus-cmd-btn ${state.activeDrawer === 'grounding' ? 'is-active' : ''}" data-qb-open-drawer="grounding" ${!activeItem ? 'disabled' : ''} title="Shortcut: G">Slides (${slideCount})</button>
            <button type="button" class="qb-focus-cmd-btn ${state.activeDrawer === 'matrix' ? 'is-active' : ''}" id="qb-toggle-matrix-btn" data-qb-open-drawer="matrix" title="Shortcut: M">Matrix</button>
            <button type="button" class="qb-focus-cmd-btn is-accent ${state.activeDrawer === 'brief' ? 'is-active' : ''}" id="qb-open-brief-drawer-btn" data-qb-open-drawer="brief" data-qb-brief-toggle>AI Queue (${queueCount})</button>
          </div>
        </header>

        <div class="qb-focus-grid">
          <div class="qb-focus-left" data-qb-inspector="${activeItem ? escapeHtml(activeItem.itemId) : ''}">
            ${
              activeItem
                ? state.editingDraft
                  ? renderInspectorEditor({ state, draft: state.editingDraft })
                  : renderQuestionStageContent({ state, item: activeItem, lint, compact: true })
                : '<div class="qb-empty-box"><p class="pilot-muted">No questions match the current filters.</p><button type="button" class="pilot-btn pilot-btn-sm" id="qb-empty-reset-btn" style="margin-top: 8px;">Show all questions</button></div>'
            }
          </div>
          <aside class="qb-focus-right" aria-label="Audit feedback and next controls">
            ${
              activeItem && !state.editingDraft
                ? renderFeedbackAndGatePanel({ state, item: activeItem, lint, compact: true })
                : state.editingDraft
                  ? '<div class="qb-empty-box"><p class="pilot-muted">Save or cancel your question edit on the left to resume auditing.</p></div>'
                  : ''
            }
          </aside>
        </div>
      </section>
    `;
}

export function renderStandardWorkspace({ state, all, counts, groups, orderedItems, activeItem, lessons, lint }) {
  const registeredUnits = listRegisteredQuestionBankUnits();
  return `
      <section class="pilot-card qb-studio-card" data-qb-studio>
        <header class="sn-page-head qb-studio-head">
          <div class="sn-page-head-copy">
            <div class="kicker">Unit-Wide Curriculum Authoring &amp; Audit</div>
            <h1 class="sn-page-title" id="qb-studio-heading">Question Bank &amp; Review Studio</h1>
            <p class="qb-meta-line ft-tabular" style="margin-top: 2px;">
              <span>${escapeHtml(state.bank.unitTitle)}</span>
              <span aria-hidden="true">·</span>
              <span>${counts.all} items</span>
              <span aria-hidden="true">·</span>
              <span class="qb-state-approved">${counts.approved} Approved</span>
              <span aria-hidden="true">·</span>
              <span class="qb-state-draft">${counts.draft} Draft</span>
              <span aria-hidden="true">·</span>
              <span class="qb-state-recheck">${counts.recheck} Needs Recheck</span>
            </p>
          </div>
          <div class="pilot-btn-row">
            ${
              registeredUnits.length > 1
                ? `<select id="qb-unit-select" class="qb-unit-select" aria-label="Select curriculum unit">
                    ${registeredUnits
                      .map(
                        (u) =>
                          `<option value="${escapeHtml(u.unitId)}" ${u.unitId === state.unitId ? 'selected' : ''}>${escapeHtml(u.unitTitle || u.unitId)}</option>`
                      )
                      .join('')}
                  </select>`
                : ''
            }
            ${state.onPreviewAsStudent ? '<button type="button" class="btn btn-outline btn-sm" id="qb-preview-student-btn">Preview as Student</button>' : ''}
            <button type="button" class="btn btn-primary btn-sm" id="qb-new-item-btn">+ Add grounded question</button>
            <button type="button" class="btn btn-outline btn-sm" id="qb-refresh-btn">Refresh</button>
          </div>
        </header>

        ${
          state.statusMsg && (!activeItem || state.editingDraft)
            ? `<p class="pilot-status-msg" role="${state.statusTone === 'error' ? 'alert' : 'status'}" data-tone="${escapeHtml(state.statusTone)}" style="margin-top: 10px;">${escapeHtml(state.statusMsg)}</p>`
            : ''
        }

        ${renderAuditSummaryStrip({ state, allItems: all, activeItem })}

        <div style="margin-top: 10px;">
          ${renderFilterBar({ state, counts, lessons })}
        </div>

        <div class="qb-workspace-grid" style="margin-top: 12px;">
          <div class="qb-queue-list" aria-label="Question review queue grouped by Lesson and SC" data-qb-queue-list>
            ${renderGroupedQueue({ state, groups })}
          </div>

          <div class="qb-detail-main">
            ${
              activeItem
                ? state.editingDraft
                  ? renderInspectorEditor({ state, draft: state.editingDraft })
                  : renderInspectorView({ state, item: activeItem, orderedItems, lint })
                : '<div class="qb-empty-box"><p class="pilot-muted">Select a question from the queue or click "+ Add grounded question".</p></div>'
            }
          </div>
        </div>
      </section>
    `;
}
