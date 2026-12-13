import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  DEFAULT_ADAPTIVE_CONFIG,
  DEFAULT_RUBRIC_LEVELS,
  PARAMETRIC_TEMPLATE_CATALOG,
  evaluateAdaptiveOutcome,
} from './adaptive-engine.js';
import { renderStimulusHtml } from './question-stimulus-renderer.js';
import { formatCountdownMmSs } from './formative-test-service.js';

export function formatBankKindShort(kind) {
  if (kind === 'static_mcq') return 'MCQ';
  if (kind === 'short_auto') return 'Short auto';
  if (kind === 'parametric_mcq') return 'Parametric MCQ';
  if (kind === 'parametric_structured') return 'Parametric input';
  if (kind === 'written_synthesis') return 'Written';
  return kind;
}

export function renderApprovedBankDrawerHtml({ state, mode, bank }) {
  if (!state.bankPickerOpen) return '';
  const lessons = Object.values(bank.slideIndex || {})
    .filter((l) => l.status === 'published')
    .sort((a, b) => a.lessonNumber - b.lessonNumber);
  const searchLower = state.bankSearch.trim().toLowerCase();

  const approvedItems = (bank.items || []).filter((item) => {
    if (item.eligibility?.formative === false) return false;
    if (state.bankLessonFilter !== 'all' && item.lessonId !== state.bankLessonFilter) return false;
    if (state.bankFormatFilter !== 'all') {
      if (state.bankFormatFilter === 'parametric') {
        if (item.kind !== 'parametric_mcq' && item.kind !== 'parametric_structured') return false;
      } else if (item.kind !== state.bankFormatFilter) {
        return false;
      }
    }
    if (searchLower) {
      const hay = `${item.itemId} ${item.prompt || ''} ${item.templateKey || ''} ${item.lessonId} ${item.scId} ${item.grounding?.groundingNote || ''}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    return true;
  });

  return `
      <div class="qb-bank-drawer" data-ft-bank-drawer>
        <div class="pilot-header-row" style="margin-bottom: 10px;">
          <div>
            <strong>Add from Approved Slide-Grounded Bank</strong>
            <p class="pilot-muted">Only teacher-approved items appear here (Draft and Archived items stay hidden until approved in Question Bank &amp; Review).</p>
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" id="ft-bank-refresh-btn" ${state.bankPickerLoading ? 'disabled' : ''}>${state.bankPickerLoading ? 'Loading…' : 'Refresh'}</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="ft-bank-close-btn">Close</button>
          </div>
        </div>

        ${state.bankPickerError ? `<p class="pilot-status-msg" data-tone="error" style="margin-bottom: 8px;">${escapeHtml(state.bankPickerError)}</p>` : ''}

        <div class="qb-filter-bar" style="margin-bottom: 10px;">
          <select id="ft-bank-lesson-filter" aria-label="Filter approved bank by lesson">
            <option value="all" ${state.bankLessonFilter === 'all' ? 'selected' : ''}>All lessons (${bank.items.length} approved)</option>
            ${lessons
              .map(
                (l) =>
                  `<option value="${escapeHtml(l.lessonId)}" ${state.bankLessonFilter === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber} · ${escapeHtml(l.title)}</option>`
              )
              .join('')}
          </select>
          <select id="ft-bank-format-filter" aria-label="Filter approved bank by format">
            <option value="all" ${state.bankFormatFilter === 'all' ? 'selected' : ''}>All formats</option>
            <option value="static_mcq" ${state.bankFormatFilter === 'static_mcq' ? 'selected' : ''}>Static MCQ</option>
            <option value="short_auto" ${state.bankFormatFilter === 'short_auto' ? 'selected' : ''}>Short Auto-Mark</option>
            <option value="parametric" ${state.bankFormatFilter === 'parametric' ? 'selected' : ''}>Parametric</option>
            <option value="written_synthesis" ${state.bankFormatFilter === 'written_synthesis' ? 'selected' : ''}>Written Extended</option>
          </select>
          <input id="ft-bank-search-input" type="search" value="${escapeHtml(state.bankSearch)}" placeholder="Search approved questions…" aria-label="Search approved questions" />
        </div>

        <div class="qb-bank-drawer-list">
          ${
            approvedItems.length === 0
              ? '<p class="pilot-muted">No approved items match this filter.</p>'
              : approvedItems
                  .map((item) => {
                    const slideSummary = (item.groundingMeta?.linkedSlides || [])
                      .map((s) => `Slide ${String(s.slideNumber).padStart(2, '0')}`)
                      .join(', ');
                    const titleText =
                      item.prompt ||
                      (item.templateKey ? `Parametric template: ${item.templateKey}` : item.itemId);
                    return `
                      <div class="qb-bank-drawer-item" data-ft-bank-item="${escapeHtml(item.itemId)}">
                        <div>
                          <div class="qb-queue-meta">Lesson ${item.groundingMeta?.lessonNumber || '?'} · ${escapeHtml(item.scId.toUpperCase())} · ${escapeHtml(formatBankKindShort(item.kind))} · Tier ${item.tier}${slideSummary ? ` · ${escapeHtml(slideSummary)}` : ''}</div>
                          <div class="qb-queue-prompt">${escapeHtml(titleText)}</div>
                        </div>
                        <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-bank-add="${escapeHtml(item.itemId)}" data-ft-bank-mode="${escapeHtml(mode)}">Add to test</button>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>
    `;
}

export function renderAdaptiveEditorHtml({ state, d, bank }) {
  const cfg = d.adaptiveConfig || DEFAULT_ADAPTIVE_CONFIG;
  const rubric = d.rubricLevels || DEFAULT_RUBRIC_LEVELS;
  const miscEntries = Object.entries(d.misconceptions || {});
  const skillOptions = (d.microSkills || []).map((s) => ({
    id: s.skillId,
    label: s.lessonRef ? `${s.lessonRef}: ${s.label}` : s.label,
  }));

  return `
      <div class="ft-adaptive-editor-sections">
        <section class="ft-builder-card" aria-label="Adaptive timing and evidence rules">
          <div class="pilot-header-row">
            <strong>Evidence thresholds &amp; written gate</strong>
            <span class="pilot-muted">Students adapt continuously until the timer ends</span>
          </div>
          <div class="ft-adaptive-config-grid">
            <div class="pilot-field">
              <label for="ft-ad-min-auto">Min auto checks for rubric</label>
              <input id="ft-ad-min-auto" type="number" min="2" max="40" value="${escapeHtml(String(cfg.minTotalAutoChecks))}" />
            </div>
            <div class="pilot-field">
              <label for="ft-ad-min-skill">Min checks per micro-skill</label>
              <input id="ft-ad-min-skill" type="number" min="1" max="5" value="${escapeHtml(String(cfg.minChecksPerSkill))}" />
            </div>
            <div class="pilot-field">
              <label for="ft-ad-written-gate">Written unlock after N checks</label>
              <input id="ft-ad-written-gate" type="number" min="1" max="40" value="${escapeHtml(String(cfg.minAutoGateForWritten))}" />
            </div>
            <div class="pilot-field">
              <label for="ft-ad-written-sec">Min seconds left for written</label>
              <input id="ft-ad-written-sec" type="number" min="30" max="600" value="${escapeHtml(String(cfg.writtenMinRemainingSec))}" />
            </div>
          </div>
          <label class="ft-inline-check">
            <input id="ft-ad-show-diag" type="checkbox" ${cfg.showDiagnosticAtEnd !== false ? 'checked' : ''} />
            <span>Immediately show Rubric Mastery Tier &amp; misconception feedback when the timer finishes</span>
          </label>
        </section>

        <section class="ft-builder-card" aria-label="Mastery rubric levels">
          <div class="pilot-header-row">
            <div>
              <strong>Mastery rubric (assigned automatically from evidence)</strong>
              <span class="pilot-muted" style="margin-left: 6px;">Provisional if evidence thresholds are not yet met</span>
            </div>
            <div class="pilot-btn-row">
              <span id="ft-generate-rubric-status" class="pilot-muted ft-tabular">${rubric.length} ${rubric.length === 1 ? 'level' : 'levels'}</span>
              <button type="button" class="pilot-btn pilot-btn-sm" id="ft-generate-subsc-rubric-btn">Generate Rubric from Sub-SCs</button>
              <button type="button" class="pilot-btn pilot-btn-sm" id="ft-add-rubric-band-btn" ${rubric.length >= 6 ? 'disabled' : ''}>+ Add level</button>
            </div>
          </div>
          <div class="ft-rubric-editor-grid">
            ${rubric
              .map(
                (lvl, i) => `
                <div class="ft-rubric-tier-box" data-ft-rubric-idx="${i}">
                  <div class="pilot-header-row">
                    <strong class="ft-tabular">Level ${escapeHtml(String(lvl.level))}</strong>
                    <div class="pilot-btn-row">
                      <label class="ft-inline-check" style="font-size: 0.78rem;">
                        <input type="checkbox" data-ft-rubric-req="${i}" ${lvl.requireAllSkillsMet ? 'checked' : ''} />
                        <span>All skills met</span>
                      </label>
                      ${
                        rubric.length > 1
                          ? `<button type="button" class="pilot-btn pilot-btn-sm" data-ft-remove-rubric="${i}" aria-label="Remove level ${escapeHtml(String(lvl.level))}">Remove</button>`
                          : ''
                      }
                    </div>
                  </div>
                  <div class="pilot-field">
                    <label for="ft-rubric-label-${i}">Label</label>
                    <input id="ft-rubric-label-${i}" type="text" maxlength="60" value="${escapeHtml(lvl.label)}" data-ft-rubric-label="${i}" />
                  </div>
                  <div class="pilot-two-col">
                    <div class="pilot-field">
                      <label for="ft-rubric-acc-${i}">Min accuracy %</label>
                      <input id="ft-rubric-acc-${i}" type="number" min="0" max="100" value="${escapeHtml(String(lvl.minAccuracyPct))}" data-ft-rubric-acc="${i}" />
                    </div>
                    <div class="pilot-field">
                      <label for="ft-rubric-tier-${i}">Min avg tier (1–3)</label>
                      <input id="ft-rubric-tier-${i}" type="number" min="1" max="3" step="0.05" value="${escapeHtml(String(lvl.minAvgTier))}" data-ft-rubric-tier="${i}" />
                    </div>
                  </div>
                  <div class="pilot-field">
                    <label for="ft-rubric-desc-${i}">Descriptor</label>
                    <input id="ft-rubric-desc-${i}" type="text" maxlength="400" value="${escapeHtml(lvl.description || '')}" data-ft-rubric-desc="${i}" />
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </section>

        <section class="ft-builder-card" aria-label="Fine-grained micro-skills">
          <div class="pilot-header-row">
            <strong>Fine-grained micro-skills</strong>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="add-skill">+ Add micro-skill</button>
          </div>
          <p class="pilot-muted">Separate distinct skills (e.g. losing 1 e⁻ vs. losing 2 e⁻ vs. gaining 1 e⁻) so the engine ensures breadth and reports per-skill accuracy.</p>
          <div class="ft-skills-editor-list">
            ${(d.microSkills || [])
              .map(
                (sk, sIdx) => `
                <div class="ft-skill-edit-row" data-ft-skill-row="${sIdx}">
                  <input type="text" maxlength="32" value="${escapeHtml(sk.lessonRef || '')}" data-ft-skill-lesson="${sIdx}" placeholder="Lesson (e.g. Lesson 2)" aria-label="Micro-skill ${sIdx + 1} lesson reference" />
                  <input type="text" required maxlength="120" value="${escapeHtml(sk.label)}" data-ft-skill-label="${sIdx}" placeholder="Micro-skill label" aria-label="Micro-skill ${sIdx + 1} label" />
                  <input type="number" min="1" max="5" value="${escapeHtml(String(sk.minChecks || 1))}" data-ft-skill-min="${sIdx}" title="Minimum checks required" aria-label="Micro-skill ${sIdx + 1} minimum checks" />
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-remove-skill="${sIdx}" ${d.microSkills.length <= 1 ? 'disabled' : ''}>Remove</button>
                </div>
              `
              )
              .join('')}
          </div>
        </section>

        <section class="ft-adaptive-items-wrap" aria-label="Adaptive question bank">
          <div class="pilot-header-row">
            <strong>Adaptive item bank (${d.items.length} items)</strong>
            <span class="pilot-muted">Tier 1 = Foundational · Tier 2 = Core · Tier 3 = Extending</span>
          </div>

          ${(d.items || [])
            .map((item, idx) => {
              const isParam = item.kind === 'parametric_mcq' || item.kind === 'parametric_structured';
              const isWritten = item.kind === 'written_synthesis';
              const samples = state.variantSamples.get(idx) || [];
              return `
                <article class="ft-builder-card ft-adaptive-item-card" data-ft-ad-item="${idx}">
                  <div class="pilot-header-row">
                    <strong>Item ${idx + 1}</strong>
                    <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-ft-ad-remove="${idx}" ${d.items.length <= 1 ? 'disabled' : ''}>Remove</button>
                  </div>

                  <div class="ft-adaptive-item-meta">
                    <div class="pilot-field">
                      <label for="ft-ad-kind-${idx}">Item format</label>
                      <select id="ft-ad-kind-${idx}" data-ft-ad-kind="${idx}">
                        <option value="static_mcq" ${item.kind === 'static_mcq' ? 'selected' : ''}>Static MCQ (with misconception tags)</option>
                        <option value="parametric_mcq" ${item.kind === 'parametric_mcq' ? 'selected' : ''}>Parametric variant MCQ (auto-generated)</option>
                        <option value="parametric_structured" ${item.kind === 'parametric_structured' ? 'selected' : ''}>Parametric structured input (charge / shells)</option>
                        <option value="written_synthesis" ${item.kind === 'written_synthesis' ? 'selected' : ''}>Post-gate written synthesis</option>
                      </select>
                    </div>
                    <div class="pilot-field">
                      <label for="ft-ad-skill-${idx}">Micro-skill</label>
                      <select id="ft-ad-skill-${idx}" data-ft-ad-skill="${idx}">
                        ${skillOptions
                          .map(
                            (sk) =>
                              `<option value="${escapeHtml(sk.id)}" ${item.skillId === sk.id ? 'selected' : ''}>${escapeHtml(sk.label)}</option>`
                          )
                          .join('')}
                      </select>
                    </div>
                    <div class="pilot-field">
                      <label for="ft-ad-tier-${idx}">Difficulty tier</label>
                      <select id="ft-ad-tier-${idx}" data-ft-ad-tier="${idx}">
                        <option value="1" ${Number(item.tier) === 1 ? 'selected' : ''}>Tier 1 · Foundational</option>
                        <option value="2" ${Number(item.tier) === 2 ? 'selected' : ''}>Tier 2 · Core</option>
                        <option value="3" ${Number(item.tier) === 3 ? 'selected' : ''}>Tier 3 · Extending</option>
                      </select>
                    </div>
                  </div>

                  ${
                    isParam
                      ? `
                        <div class="ft-param-box">
                          <div class="pilot-header-row">
                            <div class="pilot-field" style="flex: 1;">
                              <label for="ft-ad-template-${idx}">Parametric question template</label>
                              <select id="ft-ad-template-${idx}" data-ft-ad-template="${idx}">
                                ${PARAMETRIC_TEMPLATE_CATALOG.filter((tpl) => !tpl.writtenOnly).map(
                                  (tpl) =>
                                    `<option value="${escapeHtml(tpl.key)}" ${item.templateKey === tpl.key ? 'selected' : ''}>${escapeHtml(tpl.label)}</option>`
                                ).join('')}
                              </select>
                            </div>
                            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-test-variants="${idx}" style="margin-top: 18px;">Preview 3 variants</button>
                          </div>
                          ${
                            samples.length > 0
                              ? `<ul class="ft-variant-preview-list">
                                  ${samples
                                    .map(
                                      (s, sIdx) => `
                                      <li>
                                        <strong>Variant ${sIdx + 1} (${escapeHtml(s.variantKey)}):</strong>
                                        <span>${escapeHtml(s.renderedPrompt)}</span>
                                      </li>
                                    `
                                    )
                                    .join('')}
                                </ul>`
                              : ''
                          }
                        </div>
                      `
                      : isWritten
                        ? `
                          <div class="pilot-field" style="margin-bottom: 10px;">
                            <label for="ft-ad-template-${idx}">Parametric written template (optional)</label>
                            <select id="ft-ad-template-${idx}" data-ft-ad-template="${idx}">
                              <option value="">Custom static written prompt</option>
                              ${PARAMETRIC_TEMPLATE_CATALOG.filter((tpl) => tpl.writtenOnly).map(
                                (tpl) =>
                                  `<option value="${escapeHtml(tpl.key)}" ${item.templateKey === tpl.key ? 'selected' : ''}>${escapeHtml(tpl.label)}</option>`
                              ).join('')}
                            </select>
                          </div>
                          ${
                            item.templateKey
                              ? `<p class="pilot-muted">Prompt, stimulus, and marking guide are generated deterministically per student turn from <code>${escapeHtml(item.templateKey)}</code>.</p>`
                              : (() => {
                                  const parts = Array.isArray(item.parts) ? item.parts : [];
                                  const effectiveMax = parts.length > 0
                                    ? parts.reduce((sum, p) => sum + Math.max(1, Number(p.maxMarks || 1)), 0)
                                    : Number(item.maxMarks || 2);
                                  return `
                                    <div class="pilot-two-col">
                                      <div class="pilot-field">
                                        <label for="ft-ad-prompt-${idx}">Synthesis prompt / stem (unlocked after baseline auto checks)</label>
                                        <textarea id="ft-ad-prompt-${idx}" required maxlength="1000" data-ft-ad-prompt="${idx}" placeholder="Full-sentence scientific explanation prompt">${escapeHtml(item.prompt || '')}</textarea>
                                      </div>
                                      <div>
                                        <div class="pilot-field">
                                          <label for="ft-ad-marks-${idx}">Maximum marks${parts.length > 0 ? ' (sum of parts)' : ''}</label>
                                          <input id="ft-ad-marks-${idx}" type="number" min="1" max="20" value="${escapeHtml(String(effectiveMax))}" data-ft-ad-marks="${idx}" ${parts.length > 0 ? 'readonly' : ''} />
                                        </div>
                                        <div class="pilot-field" style="margin-top: 8px;">
                                          <label for="ft-ad-guide-${idx}">Teacher marking guide (private)</label>
                                          <input id="ft-ad-guide-${idx}" type="text" maxlength="500" value="${escapeHtml(item.markingGuide || '')}" data-ft-ad-guide="${idx}" placeholder="Key ideas expected for full marks" />
                                        </div>
                                      </div>
                                    </div>
                                    <div class="ft-written-parts-editor" style="margin-top: 10px;">
                                      <div class="pilot-header-row">
                                        <strong>Structured sub-parts (${parts.length > 0 ? `${parts.length} parts · ${effectiveMax} marks` : 'required for 3+ marks'})</strong>
                                        <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add-part="${idx}" ${parts.length >= 6 ? 'disabled' : ''}>+ Add sub-part</button>
                                      </div>
                                      <p class="pilot-status-msg" data-tone="error" data-ft-ad-marks-warn="${idx}" style="margin-top: 6px;" ${parts.length === 0 && effectiveMax >= 3 ? '' : 'hidden'}>SAQs worth 3+ marks require at least 2 structured sub-parts (1–2 marks each) summing to the total marks.</p>
                                      ${
                                        parts.length > 0
                                          ? `<div class="ft-written-parts" style="margin-top: 8px;">
                                              ${parts
                                                .map((p, pIdx) => {
                                                  const lbl = p.label || String.fromCharCode(97 + pIdx);
                                                  return `
                                                    <div class="ft-written-part-card" data-ft-ad-part-row="${idx}:${pIdx}">
                                                      <div class="ft-written-part-head">
                                                        <strong>Part (${escapeHtml(lbl)})</strong>
                                                        <div class="pilot-btn-row">
                                                          <label class="ft-inline-check" style="font-size: 0.8rem;">
                                                            <span>Marks</span>
                                                            <select data-ft-ad-part-marks="${idx}:${pIdx}" aria-label="Adaptive item ${idx + 1} part (${escapeHtml(lbl)}) marks">
                                                              <option value="1" ${Number(p.maxMarks) === 1 ? 'selected' : ''}>1</option>
                                                              <option value="2" ${Number(p.maxMarks) === 2 ? 'selected' : ''}>2</option>
                                                            </select>
                                                          </label>
                                                          <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-remove-part="${idx}:${pIdx}">Remove</button>
                                                        </div>
                                                      </div>
                                                      <div class="pilot-two-col" style="margin-top: 6px;">
                                                        <div class="pilot-field">
                                                          <label for="ft-ad-part-prompt-${idx}-${pIdx}">Part (${escapeHtml(lbl)}) prompt</label>
                                                          <input id="ft-ad-part-prompt-${idx}-${pIdx}" type="text" required maxlength="500" value="${escapeHtml(p.prompt || '')}" data-ft-ad-part-prompt="${idx}:${pIdx}" placeholder="Prompt for part (${escapeHtml(lbl)})" />
                                                        </div>
                                                        <div class="pilot-field">
                                                          <label for="ft-ad-part-guide-${idx}-${pIdx}">Part (${escapeHtml(lbl)}) marking guide (private)</label>
                                                          <input id="ft-ad-part-guide-${idx}-${pIdx}" type="text" maxlength="500" value="${escapeHtml(p.markingGuide || '')}" data-ft-ad-part-guide="${idx}:${pIdx}" placeholder="Expected criteria for this mark" />
                                                        </div>
                                                      </div>
                                                    </div>
                                                  `;
                                                })
                                                .join('')}
                                            </div>`
                                          : ''
                                      }
                                    </div>
                                  `;
                                })()
                          }
                        `
                        : `
                          <div class="pilot-field">
                            <label for="ft-ad-prompt-${idx}">Question prompt</label>
                            <textarea id="ft-ad-prompt-${idx}" required maxlength="1000" data-ft-ad-prompt="${idx}" placeholder="Enter question prompt">${escapeHtml(item.prompt || '')}</textarea>
                          </div>
                          <div class="ft-options-block">
                            <p class="pilot-muted" style="margin-bottom: 6px;">Options (mark the correct answer and tag plausible misconceptions on wrong options):</p>
                            ${(item.options || [])
                              .map((opt, oIdx) => {
                                const curMisc = Array.isArray(item.optionMisconceptions)
                                  ? item.optionMisconceptions[oIdx] || ''
                                  : '';
                                return `
                                  <div class="ft-option-edit-row ft-option-misc-row">
                                    <label class="ft-correct-radio">
                                      <input type="radio" name="ft-ad-correct-${idx}" value="${oIdx}" ${item.correctOptionIndex === oIdx ? 'checked' : ''} data-ft-ad-correct="${idx}" />
                                      <span>Correct</span>
                                    </label>
                                    <input type="text" required maxlength="300" value="${escapeHtml(opt)}" data-ft-ad-opt="${idx}:${oIdx}" aria-label="Item ${idx + 1} option ${oIdx + 1}" />
                                    <select data-ft-ad-misc="${idx}:${oIdx}" ${item.correctOptionIndex === oIdx ? 'disabled' : ''} aria-label="Distractor misconception tag">
                                      <option value="">No misconception tag</option>
                                      ${miscEntries
                                        .map(
                                          ([mId, meta]) =>
                                            `<option value="${escapeHtml(mId)}" ${curMisc === mId ? 'selected' : ''}>${escapeHtml(meta.title)}</option>`
                                        )
                                        .join('')}
                                    </select>
                                    <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-remove-opt="${idx}:${oIdx}" ${(item.options || []).length <= 2 ? 'disabled' : ''}>Delete</button>
                                  </div>
                                `;
                              })
                              .join('')}
                            <button type="button" class="pilot-btn pilot-btn-sm" style="margin-top: 6px;" data-ft-ad-add-opt="${idx}" ${(item.options || []).length >= 6 ? 'disabled' : ''}>+ Add option</button>
                          </div>
                        `
                  }
                </article>
              `;
            })
            .join('')}

          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add="static_mcq">+ Add MCQ item</button>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add="parametric_mcq">+ Add parametric generator</button>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add="parametric_structured">+ Add structured input</button>
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-ad-add="written_synthesis">+ Add post-gate written</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="ft-toggle-bank-picker-btn">${state.bankPickerOpen ? 'Hide Approved Bank' : 'Add from Approved Bank'}</button>
          </div>
          ${renderApprovedBankDrawerHtml({ state, mode: 'adaptive', bank })}
        </section>
      </div>
    `;
}

export function renderDraftEditorHtml({ state, activeTest, bank }) {
  const d = state.draft;
  const isWaitingEdit = state.editingTestId && activeTest?.status === 'waiting';
  const isAdaptive = d.mode === 'adaptive';

  return `
      <div class="pilot-subpanel ft-editor-panel">
        <div class="pilot-header-row" style="margin-bottom: 12px;">
          <div>
            <h3>${state.editingTestId ? 'Edit formative test' : 'New formative test'}</h3>
            <p class="pilot-muted">${
              isWaitingEdit
                ? 'Waiting room is open—questions and key stay editable until you select Start for class.'
                : isAdaptive
                  ? 'Build a timed adaptive bank across difficulty tiers, micro-skills, and parametric variants.'
                  : 'Add single-answer multiple choice and short written questions for your class.'
            }</p>
          </div>
          <div class="pilot-btn-row">
            ${
              !state.editingTestId
                ? `
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="load-sample-l1-4">Load fixed sample (Lessons 1–4)</button>
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="load-adaptive-l1-4">Load adaptive sample (Lessons 1–4)</button>
                `
                : ''
            }
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-list">Back to tests</button>
          </div>
        </div>

        <div class="ft-mode-switch-bar" role="group" aria-label="Formative test mode">
          <button type="button" class="pilot-btn pilot-btn-sm ${!isAdaptive ? 'pilot-btn-primary' : ''}" data-ft-set-mode="fixed">Fixed order</button>
          <button type="button" class="pilot-btn pilot-btn-sm ${isAdaptive ? 'pilot-btn-primary' : ''}" data-ft-set-mode="adaptive">Timed adaptive (rubric &amp; tiers)</button>
        </div>

        <form class="pilot-form" id="ft-draft-form" style="margin-top: 12px;">
          <div class="pilot-two-col">
            <div class="pilot-field">
              <label for="ft-draft-title">Test title</label>
              <input id="ft-draft-title" name="title" type="text" required maxlength="160" value="${escapeHtml(d.title)}" placeholder="e.g. Week 4 Atomic Structure Check" />
            </div>
            <div class="pilot-field">
              <label for="ft-draft-duration">Duration (minutes)</label>
              <input id="ft-draft-duration" name="durationMinutes" type="number" min="1" max="180" step="1" required value="${escapeHtml(String(d.durationMinutes))}" />
            </div>
          </div>

          ${
            isAdaptive
              ? renderAdaptiveEditorHtml({ state, d, bank })
              : `
                <div class="ft-question-builder-list">
                  ${d.questions
                    .map((q, qIdx) => {
                      const isMcq = q.type === 'mcq';
                      return `
                        <article class="ft-builder-card" data-ft-q-idx="${qIdx}">
                          <div class="pilot-header-row">
                            <strong>Question ${qIdx + 1}</strong>
                            <div class="pilot-btn-row">
                              <button type="button" class="pilot-btn pilot-btn-sm" data-ft-move-up="${qIdx}" ${qIdx === 0 ? 'disabled' : ''}>Move up</button>
                              <button type="button" class="pilot-btn pilot-btn-sm" data-ft-move-down="${qIdx}" ${qIdx === d.questions.length - 1 ? 'disabled' : ''}>Move down</button>
                              <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-ft-remove-q="${qIdx}" ${d.questions.length <= 1 ? 'disabled' : ''}>Remove</button>
                            </div>
                          </div>

                          <div class="pilot-two-col" style="margin-top: 10px;">
                            <div class="pilot-field">
                              <label for="ft-q-type-${qIdx}">Question type</label>
                              <select id="ft-q-type-${qIdx}" data-ft-q-type="${qIdx}">
                                <option value="mcq" ${isMcq ? 'selected' : ''}>Multiple choice (single answer)</option>
                                <option value="written" ${!isMcq ? 'selected' : ''}>Short written answer</option>
                              </select>
                            </div>
                            <div class="pilot-field">
                              <label for="ft-q-marks-${qIdx}">Maximum marks${!isMcq && Array.isArray(q.parts) && q.parts.length > 0 ? ' (sum of parts)' : ''}</label>
                              <input id="ft-q-marks-${qIdx}" type="number" min="1" max="50" step="1" required value="${escapeHtml(String(!isMcq && Array.isArray(q.parts) && q.parts.length > 0 ? q.parts.reduce((sum, p) => sum + Math.max(1, Number(p.maxMarks || 1)), 0) : q.maxMarks))}" data-ft-q-marks="${qIdx}" ${!isMcq && Array.isArray(q.parts) && q.parts.length > 0 ? 'readonly' : ''} />
                            </div>
                          </div>

                          <div class="pilot-field" style="margin-top: 10px;">
                            <label for="ft-q-prompt-${qIdx}">Question prompt</label>
                            <textarea id="ft-q-prompt-${qIdx}" required maxlength="1000" data-ft-q-prompt="${qIdx}" placeholder="Enter question prompt for students">${escapeHtml(q.prompt)}</textarea>
                          </div>

                          ${
                            isMcq
                              ? `
                                <div class="ft-options-block" style="margin-top: 10px;">
                                  <p class="pilot-muted" style="margin-bottom: 6px;">Answer options (select the single correct option):</p>
                                  <div class="ft-options-list">
                                    ${q.options
                                      .map(
                                        (opt, optIdx) => `
                                          <div class="ft-option-edit-row">
                                            <label class="ft-correct-radio">
                                              <input type="radio" name="ft-correct-${qIdx}" value="${optIdx}" ${q.correctOptionIndex === optIdx ? 'checked' : ''} data-ft-q-correct="${qIdx}" />
                                              <span>Correct</span>
                                            </label>
                                            <input type="text" required maxlength="300" value="${escapeHtml(opt)}" data-ft-q-opt="${qIdx}:${optIdx}" aria-label="Question ${qIdx + 1} option ${optIdx + 1}" />
                                            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-remove-opt="${qIdx}:${optIdx}" ${q.options.length <= 2 ? 'disabled' : ''}>Delete</button>
                                          </div>
                                        `
                                      )
                                      .join('')}
                                  </div>
                                  <button type="button" class="pilot-btn pilot-btn-sm" style="margin-top: 8px;" data-ft-add-opt="${qIdx}" ${q.options.length >= 6 ? 'disabled' : ''}>+ Add option</button>
                                </div>
                              `
                              : (() => {
                                  const parts = Array.isArray(q.parts) ? q.parts : [];
                                  const effectiveMax = parts.length > 0
                                    ? parts.reduce((sum, p) => sum + Math.max(1, Number(p.maxMarks || 1)), 0)
                                    : Number(q.maxMarks || 1);
                                  return `
                                    <div class="pilot-field" style="margin-top: 10px;">
                                      <label for="ft-q-guide-${qIdx}">Teacher marking note (optional, never shown to students)</label>
                                      <input id="ft-q-guide-${qIdx}" type="text" maxlength="500" value="${escapeHtml(q.markingGuide || '')}" data-ft-q-guide="${qIdx}" placeholder="Expected key idea or criteria" />
                                    </div>
                                    <div class="ft-written-parts-editor" style="margin-top: 10px;">
                                      <div class="pilot-header-row">
                                        <strong>Structured sub-parts (${parts.length > 0 ? `${parts.length} parts · ${effectiveMax} marks` : 'required for 3+ marks'})</strong>
                                        <button type="button" class="pilot-btn pilot-btn-sm" data-ft-add-q-part="${qIdx}" ${parts.length >= 6 ? 'disabled' : ''}>+ Add sub-part</button>
                                      </div>
                                      <p class="pilot-status-msg" data-tone="error" data-ft-q-marks-warn="${qIdx}" style="margin-top: 6px;" ${parts.length === 0 && effectiveMax >= 3 ? '' : 'hidden'}>Written questions worth 3+ marks require at least 2 structured sub-parts (1–2 marks each) summing to the total marks.</p>
                                      ${
                                        parts.length > 0
                                          ? `<div class="ft-written-parts" style="margin-top: 8px;">
                                              ${parts
                                                .map((p, pIdx) => {
                                                  const lbl = p.label || String.fromCharCode(97 + pIdx);
                                                  return `
                                                    <div class="ft-written-part-card" data-ft-q-part-row="${qIdx}:${pIdx}">
                                                      <div class="ft-written-part-head">
                                                        <strong>Part (${escapeHtml(lbl)})</strong>
                                                        <div class="pilot-btn-row">
                                                          <label class="ft-inline-check" style="font-size: 0.8rem;">
                                                            <span>Marks</span>
                                                            <select data-ft-q-part-marks="${qIdx}:${pIdx}" aria-label="Question ${qIdx + 1} part (${escapeHtml(lbl)}) marks">
                                                              <option value="1" ${Number(p.maxMarks) === 1 ? 'selected' : ''}>1</option>
                                                              <option value="2" ${Number(p.maxMarks) === 2 ? 'selected' : ''}>2</option>
                                                            </select>
                                                          </label>
                                                          <button type="button" class="pilot-btn pilot-btn-sm" data-ft-remove-q-part="${qIdx}:${pIdx}">Remove</button>
                                                        </div>
                                                      </div>
                                                      <div class="pilot-two-col" style="margin-top: 6px;">
                                                        <div class="pilot-field">
                                                          <label for="ft-q-part-prompt-${qIdx}-${pIdx}">Part (${escapeHtml(lbl)}) prompt</label>
                                                          <input id="ft-q-part-prompt-${qIdx}-${pIdx}" type="text" required maxlength="500" value="${escapeHtml(p.prompt || '')}" data-ft-q-part-prompt="${qIdx}:${pIdx}" placeholder="Prompt for part (${escapeHtml(lbl)})" />
                                                        </div>
                                                        <div class="pilot-field">
                                                          <label for="ft-q-part-guide-${qIdx}-${pIdx}">Part (${escapeHtml(lbl)}) marking note (private)</label>
                                                          <input id="ft-q-part-guide-${qIdx}-${pIdx}" type="text" maxlength="500" value="${escapeHtml(p.markingGuide || '')}" data-ft-q-part-guide="${qIdx}:${pIdx}" placeholder="Expected criteria for this mark" />
                                                        </div>
                                                      </div>
                                                    </div>
                                                  `;
                                                })
                                                .join('')}
                                            </div>`
                                          : ''
                                      }
                                    </div>
                                  `;
                                })()
                          }
                        </article>
                      `;
                    })
                    .join('')}
                </div>

                <div class="pilot-btn-row">
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="add-mcq">+ Add multiple choice</button>
                  <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="add-written">+ Add written question</button>
                  <button type="button" class="pilot-btn pilot-btn-sm" id="ft-toggle-bank-picker-btn">${state.bankPickerOpen ? 'Hide Approved Bank' : 'Add from Approved Bank'}</button>
                </div>
                ${renderApprovedBankDrawerHtml({ state, mode: 'fixed', bank })}
              `
          }

          <div class="pilot-btn-row" style="padding-top: 8px; border-top: 1px solid var(--border-hairline);">
            <button type="submit" class="pilot-btn pilot-btn-primary" ${state.savingBusy ? 'disabled' : ''}>Save draft</button>
            <button type="button" class="pilot-btn" data-ft-action="preview-draft" ${state.savingBusy ? 'disabled' : ''}>Preview student view</button>
            <button type="button" class="pilot-btn" data-ft-action="save-and-open-waiting" ${state.savingBusy ? 'disabled' : ''}>Open waiting room</button>
          </div>
        </form>
      </div>
    `;
}

export function renderAdaptivePreviewHtml({ state, d }) {
  const sim = state.adaptivePreviewSim;
  const turn = sim.activeTurn;
  const skillLabel =
    (d.microSkills || []).find((s) => s.skillId === turn?.skillId)?.label || turn?.skillId || '';
  const outcome = evaluateAdaptiveOutcome({
    bank: { microSkills: d.microSkills, items: d.items, misconceptions: d.misconceptions },
    adaptiveConfig: d.adaptiveConfig,
    rubricLevels: d.rubricLevels,
    turnHistory: sim.turnHistory,
  });

  return `
      <div class="pilot-subpanel">
        <div class="pilot-header-row" style="margin-bottom: 12px;">
          <div>
            <span class="pilot-badge pilot-badge-warn">Adaptive Preview — Test Branching &amp; Variants</span>
            <h3 style="margin-top: 6px;">${escapeHtml(d.title || 'Untitled adaptive test')}</h3>
            <p class="pilot-muted">Students answer one adaptive question at a time until the ${d.durationMinutes}-minute server timer ends. Use Simulate Right / Wrong below to test tier movement and rubric thresholds.</p>
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-editor">Back to editor</button>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-action="save-and-open-waiting" ${state.savingBusy ? 'disabled' : ''}>Open waiting room</button>
          </div>
        </div>

        <div class="ft-sticky-header ft-preview-sticky">
          <div>
            <strong>${escapeHtml(d.title || 'Untitled adaptive test')}</strong>
            <div class="pilot-muted ft-tabular">Turn ${sim.turnHistory.length + 1} · Tier ${sim.currentTier} · ${d.microSkills.length} micro-skills</div>
          </div>
          <div class="ft-header-right">
            <span class="ft-countdown-pill ft-tabular">${escapeHtml(formatCountdownMmSs(sim.remainingSec * 1000))}</span>
            <span class="pilot-badge">Live branching simulation</span>
          </div>
        </div>

        <div class="ft-adaptive-sim-bar">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="ft-preview-sim-right">Simulate right answer</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="ft-preview-sim-wrong">Simulate wrong answer</button>
          <button type="button" class="pilot-btn pilot-btn-sm" id="ft-preview-reset">Reset simulation</button>
          <span class="pilot-muted ft-tabular" style="margin-left: auto;">
            Rubric so far: <strong>${escapeHtml(outcome.rubricLabel)}</strong> · ${outcome.accuracyPct}% · Avg Tier ${outcome.avgTier}
          </span>
        </div>

        ${
          turn
            ? `
              <div class="ft-question-card" style="margin-top: 12px;" data-ft-preview-turn>
                <div class="pilot-header-row">
                  <strong>Turn ${turn.turnIndex} · Tier ${turn.tier} · ${escapeHtml(skillLabel)}</strong>
                  <span class="pilot-muted ft-tabular">${escapeHtml(turn.kind)} · ${escapeHtml(turn.variantKey || 'static')}</span>
                </div>
                ${turn.stimulus ? renderStimulusHtml(turn.stimulus) : ''}
                <p class="ft-question-prompt">${escapeHtml(turn.renderedPrompt)}</p>
                ${
                  turn.renderedKind === 'mcq'
                    ? `<ul class="ft-mcq-options">
                        ${(turn.renderedOptions || [])
                          .map(
                            (opt) => `
                            <li class="ft-mcq-option">
                              <input type="radio" disabled />
                              <span>${escapeHtml(opt)}</span>
                            </li>
                          `
                          )
                          .join('')}
                      </ul>`
                    : turn.renderedKind === 'structured'
                      ? `<input type="text" disabled class="ft-structured-input" placeholder="${escapeHtml(turn.inputPlaceholder || 'Enter answer')}" />`
                      : Array.isArray(turn.parts) && turn.parts.length > 0
                        ? `<div class="ft-written-parts">
                            ${turn.parts
                              .map(
                                (p) => `
                                <div class="ft-written-part-card">
                                  <div class="ft-written-part-head">
                                    <strong>(${escapeHtml(p.label)})</strong>
                                    <span class="pilot-badge ft-tabular">${escapeHtml(String(p.maxMarks))} ${Number(p.maxMarks) === 1 ? 'mark' : 'marks'}</span>
                                  </div>
                                  ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                                  <textarea class="ft-written-box" disabled placeholder="Student response for part (${escapeHtml(p.label)}) (preview)"></textarea>
                                </div>
                              `
                              )
                              .join('')}
                          </div>`
                        : `<textarea class="ft-written-box" disabled placeholder="Post-gate written synthesis response"></textarea>`
                }
              </div>
            `
            : '<p class="pilot-muted">No adaptive items available in bank.</p>'
        }

        ${
          sim.turnHistory.length > 0
            ? `<div class="ft-adaptive-history-box" style="margin-top: 12px;">
                <strong>Simulated branch trail (${sim.turnHistory.length} turns)</strong>
                <p class="pilot-muted">${escapeHtml(outcome.evidenceNote)}</p>
                ${
                  outcome.topMisconceptions.length > 0
                    ? `<p class="pilot-muted">Detected error patterns: ${escapeHtml(outcome.topMisconceptions.map((m) => m.title).join('; '))}</p>`
                    : ''
                }
              </div>`
            : ''
        }
      </div>
    `;
}

export function renderPreviewHtml({ state }) {
  const d = state.draft;
  if (d.mode === 'adaptive') return renderAdaptivePreviewHtml({ state, d });

  const totalMarks = d.questions.reduce((s, q) => s + Math.max(1, Number(q.maxMarks || 1)), 0);
  return `
      <div class="pilot-subpanel">
        <div class="pilot-header-row" style="margin-bottom: 12px;">
          <div>
            <span class="pilot-badge pilot-badge-warn">Teacher Preview — Not Started</span>
            <h3 style="margin-top: 6px;">${escapeHtml(d.title || 'Untitled formative test')}</h3>
            <p class="pilot-muted">Students see this layout only after you select Start for class. Correct answers are hidden.</p>
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-sm" data-ft-action="back-to-editor">Back to editor</button>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ft-action="save-and-open-waiting" ${state.savingBusy ? 'disabled' : ''}>Open waiting room</button>
          </div>
        </div>

        <div class="ft-sticky-header ft-preview-sticky">
          <div>
            <strong>${escapeHtml(d.title || 'Untitled formative test')}</strong>
            <div class="pilot-muted">${d.questions.length} questions · ${totalMarks} marks</div>
          </div>
          <div class="ft-header-right">
            <span class="ft-countdown-pill ft-tabular">${String(d.durationMinutes).padStart(2, '0')}:00</span>
            <span class="pilot-badge">Autosave preview</span>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" disabled>Submit test</button>
          </div>
        </div>

        <ol class="ft-question-list" style="margin-top: 14px;">
          ${d.questions
            .map(
              (q, idx) => `
              <li class="ft-question-card">
                <div class="pilot-header-row">
                  <strong>Question ${idx + 1}</strong>
                  <span class="pilot-badge ft-tabular">${Number(q.maxMarks || 1)} ${Number(q.maxMarks || 1) === 1 ? 'mark' : 'marks'}</span>
                </div>
                ${q.stimulus ? renderStimulusHtml(q.stimulus) : ''}
                <p class="ft-question-prompt">${escapeHtml(q.prompt || '(Prompt not entered yet)')}</p>
                ${
                  q.type === 'mcq'
                    ? `<ul class="ft-mcq-options">
                        ${q.options
                          .map(
                            (opt) => `
                            <li class="ft-mcq-option">
                              <input type="radio" disabled />
                              <span>${escapeHtml(opt)}</span>
                            </li>`
                          )
                          .join('')}
                      </ul>`
                    : Array.isArray(q.parts) && q.parts.length > 0
                      ? `<div class="ft-written-parts">
                          ${q.parts
                            .map(
                              (p) => `
                              <div class="ft-written-part-card">
                                <div class="ft-written-part-head">
                                  <strong>(${escapeHtml(p.label)})</strong>
                                  <span class="pilot-badge ft-tabular">${escapeHtml(String(p.maxMarks))} ${Number(p.maxMarks) === 1 ? 'mark' : 'marks'}</span>
                                </div>
                                ${p.prompt ? `<p class="ft-written-part-prompt">${escapeHtml(p.prompt)}</p>` : ''}
                                <textarea class="ft-written-box" disabled placeholder="Student response for part (${escapeHtml(p.label)}) (preview)"></textarea>
                              </div>
                            `
                            )
                            .join('')}
                        </div>`
                      : `<textarea class="ft-written-box" disabled placeholder="Student short written answer field (preview)"></textarea>`
                }
              </li>
            `
            )
            .join('')}
        </ol>
      </div>
    `;
}
