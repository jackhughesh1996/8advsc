/**
 * Shared SRS Question Terminal & Card Renderer
 *
 * Single source of truth for rendering, validating, and wiring all spaced-practice
 * question formats (MCQ, single structured short answer, multi-blank cloze/tables,
 * interactive stimuli, worked feedback, and misconception tips) across:
 *  - Plain Practice (inline)
 *  - Practice-Only Revision (inline)
 *  - Science Arcade Games (sibling overlay modal preserving game canvas state)
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  renderInteractiveStimulus,
  wireStimulusFallbacks,
} from './question-stimulus-renderer.js';
import { detectNearSpellingMiss } from './spaced-practice-engine.js';

let terminalInputNonceSeq = 0;

function nextNoAutofillAttrs(prefix = 'sp-ans') {
  terminalInputNonceSeq += 1;
  const nonce = `${Date.now().toString(36)}_${terminalInputNonceSeq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return `name="${prefix}-${nonce}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-form-type="other"`;
}

export function normalizeFieldResultsMap(rawFieldRes) {
  const fieldResultsMap = {};
  if (Array.isArray(rawFieldRes)) {
    for (const r of rawFieldRes) {
      if (r?.key) fieldResultsMap[r.key] = r;
    }
  } else if (rawFieldRes && typeof rawFieldRes === 'object') {
    for (const [k, r] of Object.entries(rawFieldRes)) {
      if (r && typeof r === 'object') {
        fieldResultsMap[k] = { key: k, ...r };
      }
    }
  }
  return fieldResultsMap;
}

export function getReasonBadgeMeta({ mode = 'plain', queueReason = 'new' } = {}) {
  if (mode === 'revision') {
    return {
      label: queueReason === 'last_wrong' ? 'Missed last try' : 'Prior lapse · Practice only',
      cls: 'pilot-badge-warn',
    };
  }
  if (queueReason === 'lapse') {
    return { label: 'Retry missed item', cls: 'pilot-badge-warn' };
  }
  if (queueReason === 'due') {
    return { label: 'Due for review', cls: 'pilot-badge-private' };
  }
  if (queueReason === 'free_play') {
    return { label: 'Free Play · Schedule unchanged', cls: 'pilot-badge-public' };
  }
  if (queueReason === 'ahead') {
    return { label: 'Ahead of schedule', cls: '' };
  }
  return { label: 'New skill', cls: 'pilot-badge-public' };
}

export function validateDraftAnswer({ turn, draftChoice, draftText, draftBlanks }) {
  if (!turn) return { ok: false, error: 'Question is not ready yet.' };
  if (turn.renderedKind === 'mcq') {
    if (!Number.isInteger(draftChoice)) {
      return { ok: false, error: 'Select an answer option before checking.' };
    }
    return { ok: true, response: { selectedOption: draftChoice } };
  }
  if (turn.renderedKind === 'multi_blank') {
    const fields = Array.isArray(turn.fields) ? turn.fields : [];
    const missing = fields.find((f) => !String(draftBlanks?.[f.key] || '').trim());
    if (missing) {
      return {
        ok: false,
        error: `Fill in "${missing.label || missing.key}" before checking.`,
      };
    }
    return { ok: true, response: { fields: { ...(draftBlanks || {}) } } };
  }
  if (!String(draftText || '').trim()) {
    return { ok: false, error: 'Type an answer before checking.' };
  }
  return { ok: true, response: { text: draftText } };
}

function cleanTerminalSubtitle(subtitle, queueReason, fallbackText = '') {
  let raw = String(subtitle || '').trim();
  if (queueReason === 'free_play' && raw) {
    raw = raw
      .replace(/\s*All caught up\s*[—-]\s*random Free Play question \(schedule unchanged\)\.?/gi, '')
      .replace(/\s*Free Play active \(schedule unchanged\)\.?/gi, '')
      .replace(/\s*·\s*$/, '')
      .trim();
  }
  return raw || String(fallbackText || '').trim();
}

function getEffectiveRewardHint(rewardHint, reasonBadgeLabel) {
  const hint = String(rewardHint || '').trim();
  if (!hint) return '';
  const hintLower = hint.toLowerCase();
  const reasonLower = String(reasonBadgeLabel || '').toLowerCase();
  const bothFreePlay =
    (hintLower.includes('free play') || hintLower.includes('schedule unchanged')) &&
    (reasonLower.includes('free play') || reasonLower.includes('schedule unchanged'));
  if (bothFreePlay || hintLower === reasonLower) {
    return '';
  }
  return hint;
}

function renderQuestionCardPayload({
  turn,
  draftChoice = null,
  draftText = '',
  draftBlanks = {},
  feedback = null,
  saving = false,
  continueLabel = 'Next question →',
  checkLabel = 'Check answer',
  showRewardLine = false,
  terminalLayout = false,
} = {}) {
  const tableOpts =
    turn.renderedKind === 'multi_blank'
      ? {
          enabled: true,
          mode: 'multi_blank',
          fields: turn.fields || [],
          values: draftBlanks || {},
          fieldResults: feedback?.fieldResults || null,
          disabled: Boolean(feedback),
          idPrefix: 'sp-blank-',
          inputAttr: 'data-sp-blank-key',
        }
      : turn.renderedKind === 'structured'
        ? {
            enabled: true,
            mode: 'structured',
            value: draftText,
            placeholder: turn.inputPlaceholder || 'Enter your answer',
            ariaLabel: turn.renderedPrompt || 'Your answer',
            inputId: 'sp-structured-input',
            disabled: Boolean(feedback),
            structuredResult: feedback
              ? {
                  isCorrect: feedback.isCorrect,
                  expectedDisplay: feedback.expectedDisplay || '',
                }
              : null,
          }
        : null;

  const stimRendered = renderInteractiveStimulus(turn.stimulus, tableOpts);
  const remainingFields =
    turn.renderedKind === 'multi_blank'
      ? (turn.fields || []).filter((f) => !stimRendered.renderedKeys.has(f.key))
      : [];

  const hasStimulus = Boolean(stimRendered.html);
  const allInputsInTable = Boolean(
    hasStimulus &&
      ((turn.renderedKind === 'multi_blank' && remainingFields.length === 0) ||
        (turn.renderedKind === 'structured' && stimRendered.usedStructuredInput))
  );
  const terminalMode = !terminalLayout
    ? 'inline'
    : !hasStimulus
      ? 'compact'
      : allInputsInTable
        ? 'full-table'
        : 'split';
  const isTerminalSplit = terminalMode === 'split';

  const stimKind = turn.stimulus?.kind || '';
  const stimCols = Array.isArray(turn.stimulus?.headers) ? turn.stimulus.headers.length : 0;
  const useInlineSplit = Boolean(
    !terminalLayout &&
      hasStimulus &&
      !allInputsInTable &&
      (stimKind === 'particle_box' ||
        stimKind === 'svg_graph' ||
        stimKind === 'image' ||
        (stimKind === 'data_table' && stimCols > 0 && stimCols <= 4))
  );

  const renderedOptions = Array.isArray(turn.renderedOptions) ? turn.renderedOptions : [];
  const maxOptionLen = renderedOptions.reduce(
    (max, opt) => Math.max(max, String(opt || '').length),
    0
  );
  const useTwoColMcq = Boolean(
    turn.renderedKind === 'mcq' &&
      renderedOptions.length >= 3 &&
      (terminalLayout
        ? isTerminalSplit
          ? maxOptionLen <= 46
          : maxOptionLen <= 95
        : useInlineSplit
          ? maxOptionLen <= 44
          : maxOptionLen <= 125)
  );

  const controlsHtml =
    turn.renderedKind === 'mcq'
      ? `<div class="ft-mcq-options ${useTwoColMcq ? 'is-mcq-grid-2col' : ''}" role="radiogroup" aria-label="Practice question options">
          ${renderedOptions
            .map((opt, idx) => {
              const checked = draftChoice === idx;
              const locked = Boolean(feedback);
              const isCorrectOpt = locked && turn.evalMeta?.correctIndex === idx;
              const isWrongChosen = locked && checked && !isCorrectOpt;
              return `
                <label class="ft-mcq-option ${checked ? 'is-chosen' : ''} ${isCorrectOpt ? 'sp-opt-correct' : ''} ${isWrongChosen ? 'sp-opt-wrong' : ''}">
                  <input type="radio" name="sp-mcq" value="${idx}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''} data-sp-mcq="${idx}" />
                  <span>${escapeHtml(opt)}</span>
                </label>
              `;
            })
            .join('')}
        </div>`
      : turn.renderedKind === 'multi_blank'
        ? remainingFields.length > 0
          ? `<div class="sp-multi-blank-grid" data-sp-multi-blank>
              ${remainingFields
                .map((f, fIdx) => {
                  const val = draftBlanks?.[f.key] ?? '';
                  const fRes = feedback?.fieldResults?.[f.key] || null;
                  const stateCls = fRes ? (fRes.isCorrect ? 'is-blank-correct' : 'is-blank-wrong') : '';
                  return `
                    <div class="pilot-field sp-blank-field ${stateCls}">
                      <label for="sp-blank-${escapeHtml(f.key)}">${escapeHtml(f.label || f.key)}</label>
                      <input
                        id="sp-blank-${escapeHtml(f.key)}"
                        ${nextNoAutofillAttrs('sp-blank')}
                        type="text"
                        class="ft-structured-input"
                        maxlength="120"
                        data-sp-blank-key="${escapeHtml(f.key)}"
                        data-sp-blank-index="${fIdx}"
                        value="${escapeHtml(val)}"
                        placeholder="${escapeHtml(f.placeholder || 'Enter answer')}"
                        ${feedback ? 'disabled' : ''}
                      />
                      ${
                        fRes
                          ? `<span class="sp-blank-result ${fRes.isCorrect ? 'is-ok' : 'is-err'}">${fRes.isCorrect ? '✓ Correct' : `✗ Expected: ${escapeHtml(fRes.expectedDisplay || '')}`}</span>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>`
          : ''
        : stimRendered.usedStructuredInput
          ? turn.inputHint
            ? `<p class="pilot-muted qb-table-structured-hint">${escapeHtml(turn.inputHint)}</p>`
            : ''
          : `<div class="pilot-field sp-structured-field">
              <label for="sp-structured-input">Your answer</label>
              <input id="sp-structured-input" ${nextNoAutofillAttrs('sp-struct')} type="text" class="ft-structured-input" maxlength="120" value="${escapeHtml(draftText)}" placeholder="${escapeHtml(turn.inputPlaceholder || 'Enter your answer')}" ${feedback ? 'disabled' : ''} />
              ${turn.inputHint ? `<span class="pilot-muted">${escapeHtml(turn.inputHint)}</span>` : ''}
            </div>`;

  const feedbackHtml = feedback
    ? `<div class="sp-feedback-box ${feedback.isCorrect ? 'is-correct' : 'is-wrong'}" role="status" data-sp-feedback>
        <div class="pilot-header-row">
          <strong>${feedback.isCorrect ? 'Correct!' : 'Not quite yet'}</strong>
          <span class="pilot-badge">${escapeHtml(feedback.nextReviewLabel)}</span>
        </div>
        ${
          showRewardLine && feedback.isCorrect && Number(feedback.pointsAwarded || 0) > 0
            ? `<p class="pilot-muted" style="margin-top: 4px;">Arcade reward: +${feedback.pointsAwarded} pts (${feedback.multiplier}× streak${feedback.complexityWeight > 1 ? `, ${feedback.complexityWeight}× item complexity` : ''})</p>`
            : !feedback.isCorrect && feedback.salvaged
              ? `<p class="pilot-muted" style="margin-top: 4px;" data-sp-salvaged-note>Partial credit (${Math.round(Number(feedback.partialRatio || 0) * 100)}%) — arcade penalty softened!</p>`
              : ''
        }
        ${
          !feedback.isCorrect && feedback.expectedDisplay
            ? `<p style="margin-top: 6px;"><strong>Expected answer:</strong> ${escapeHtml(feedback.expectedDisplay)}</p>`
            : ''
        }
        ${
          feedback.explanation
            ? `<p style="margin-top: 6px;">${escapeHtml(feedback.explanation)}</p>`
            : ''
        }
        ${
          feedback.misconception
            ? `<p style="margin-top: 6px;"><strong>${escapeHtml(feedback.misconception.title)}:</strong> ${escapeHtml(feedback.misconception.explanation)}</p>
               ${feedback.misconception.tip ? `<p class="pilot-muted" style="margin-top: 4px;"><strong>Tip:</strong> ${escapeHtml(feedback.misconception.tip)}</p>` : ''}`
            : ''
        }
      </div>`
    : '';

  const inlineStatusHtml = !terminalLayout
    ? `<div class="sp-inline-bar-status" aria-live="polite">
        ${
          feedback
            ? `<span class="sp-inline-bar-verdict ${feedback.isCorrect ? 'is-correct' : 'is-wrong'}">${feedback.isCorrect ? '✓ Correct' : '✗ Not quite yet'}</span>${
                feedback.nextReviewLabel
                  ? `<span class="sp-inline-bar-sep" aria-hidden="true">·</span><span class="sp-inline-bar-meta">${escapeHtml(feedback.nextReviewLabel)}</span>`
                  : ''
              }`
            : '<span class="sp-inline-bar-meta">Answer above, then check your work</span>'
        }
      </div>`
    : '';

  const actionsHtml = terminalLayout
    ? `<div class="pilot-btn-row sp-terminal-actions">
        ${
          feedback
            ? `<button type="button" class="pilot-btn pilot-btn-primary" id="sp-next-btn" data-sp-terminal-continue>${escapeHtml(continueLabel)}</button>`
            : `<button type="button" class="pilot-btn pilot-btn-primary" id="sp-check-btn" ${saving ? 'disabled' : ''}>${saving ? 'Checking…' : escapeHtml(checkLabel)}</button>`
        }
      </div>`
    : `<div class="sp-terminal-actions sp-inline-sticky-bar ${feedback ? 'is-feedback' : ''}" data-sp-actions-bar>
        ${inlineStatusHtml}
        <div class="pilot-btn-row sp-inline-bar-cta">
          ${
            feedback
              ? `<kbd class="sp-key-hint" aria-hidden="true">Enter ↵</kbd><button type="button" class="pilot-btn pilot-btn-primary" id="sp-next-btn" data-sp-terminal-continue>${escapeHtml(continueLabel)}</button>`
              : `<button type="button" class="pilot-btn pilot-btn-primary" id="sp-check-btn" ${saving ? 'disabled' : ''}>${saving ? 'Checking…' : escapeHtml(checkLabel)}</button>`
          }
        </div>
      </div>`;

  const promptHtml = `<p class="ft-question-prompt">${escapeHtml(turn.renderedPrompt)}</p>`;

  let html;
  if (terminalMode === 'split') {
    html = `
      <article class="ft-question-card is-terminal-card is-terminal-split" data-terminal-card-layout="split">
        <div class="sp-terminal-body-split">
          <div class="sp-terminal-stim-pane">${stimRendered.html}</div>
          <div class="sp-terminal-qa-pane">
            ${promptHtml}
            ${controlsHtml}
            ${feedbackHtml}
            ${actionsHtml}
          </div>
        </div>
      </article>
    `;
  } else if (terminalMode === 'full-table') {
    html = `
      <article class="ft-question-card is-terminal-card is-terminal-full-table" data-terminal-card-layout="full-table">
        ${promptHtml}
        <div class="sp-terminal-stim-full">${stimRendered.html}</div>
        ${controlsHtml}
        ${feedbackHtml}
        ${actionsHtml}
      </article>
    `;
  } else if (terminalMode === 'compact') {
    html = `
      <article class="ft-question-card is-terminal-card is-terminal-compact" data-terminal-card-layout="compact">
        ${promptHtml}
        ${controlsHtml}
        ${feedbackHtml}
        ${actionsHtml}
      </article>
    `;
  } else if (useInlineSplit) {
    html = `
      <article class="ft-question-card sp-inline-question-card is-inline-split" data-inline-card-layout="split">
        <div class="sp-inline-body-split">
          <div class="sp-inline-stim-pane">${stimRendered.html}</div>
          <div class="sp-inline-qa-pane">
            ${promptHtml}
            ${controlsHtml}
          </div>
        </div>
        ${feedbackHtml}
        ${actionsHtml}
      </article>
    `;
  } else {
    html = `
      <article class="ft-question-card sp-inline-question-card" data-inline-card-layout="${hasStimulus ? 'stacked' : 'compact'}">
        ${stimRendered.html}
        ${promptHtml}
        ${controlsHtml}
        ${feedbackHtml}
        ${actionsHtml}
      </article>
    `;
  }

  return {
    html,
    terminalMode,
    dialogSizeClass: hasStimulus ? 'is-terminal-wide' : 'is-terminal-medium',
    useTwoColMcq,
  };
}

export function renderQuestionCardBody(options = {}) {
  return renderQuestionCardPayload(options).html;
}

export function wireQuestionCardInputs({
  containerEl,
  isLocked = () => false,
  onSelectMcq = null,
  onInputStructured = null,
  onInputBlank = null,
  onCheck = null,
  onNext = null,
}) {
  if (!containerEl) return;

  containerEl.querySelectorAll('[data-sp-mcq]').forEach((input) => {
    input.addEventListener('change', (e) => {
      if (isLocked()) return;
      const choice = Number.parseInt(e.target.value, 10);
      if (typeof onSelectMcq === 'function') onSelectMcq(choice);
      containerEl.querySelectorAll('.ft-mcq-option').forEach((lbl) => {
        const rad = lbl.querySelector('[data-sp-mcq]');
        lbl.classList.toggle('is-chosen', Boolean(rad?.checked));
      });
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !isLocked() && !e.repeat) {
        e.preventDefault();
        if (typeof onCheck === 'function') onCheck();
      }
    });
  });

  const structInput = containerEl.querySelector('#sp-structured-input');
  if (structInput) {
    structInput.addEventListener('input', (e) => {
      if (typeof onInputStructured === 'function') onInputStructured(e.target.value);
    });
    structInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !isLocked()) {
        e.preventDefault();
        if (typeof onCheck === 'function') onCheck();
      }
    });
  }

  const blankInputs = Array.from(containerEl.querySelectorAll('[data-sp-blank-key]'));
  blankInputs.forEach((inp, idx) => {
    inp.addEventListener('input', (e) => {
      const key = inp.dataset.spBlankKey;
      if (key && typeof onInputBlank === 'function') onInputBlank(key, e.target.value);
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !isLocked()) {
        e.preventDefault();
        const next = blankInputs[idx + 1];
        if (next) next.focus();
        else if (typeof onCheck === 'function') onCheck();
      }
    });
  });

  containerEl.querySelector('#sp-check-btn')?.addEventListener('click', () => {
    if (typeof onCheck === 'function') onCheck();
  });

  containerEl.querySelector('#sp-next-btn')?.addEventListener('click', () => {
    if (typeof onNext === 'function') onNext();
  });
}

/**
 * Sibling overlay modal controller used by Arcade games.
 * Keeps the game stage untouched and inert while open, supports Periodic Table
 * reference on top without Escape closing the Question Terminal underneath.
 */
export function createQuestionTerminalModal({
  overlayEl,
  stageEl = null,
  bank = null,
  isSandbox = false,
  showPeriodicTable = true,
  onOpenPeriodicTable = null,
  onEndRun = null,
} = {}) {
  let pendingResolve = null;
  let activePrompt = null;
  let lastFocusedBeforeOpen = null;
  let autoContinueTimer = null;
  let destroyed = false;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AUTO_CONTINUE_CORRECT_MS = prefersReducedMotion ? 600 : 950;

  function clearAutoContinueTimer() {
    if (autoContinueTimer !== null) {
      window.clearTimeout(autoContinueTimer);
      autoContinueTimer = null;
    }
  }

  function setStageInert(isInert) {
    if (stageEl && 'inert' in stageEl) {
      stageEl.inert = Boolean(isInert);
    }
  }

  function focusFirstControl() {
    if (!overlayEl) return;
    const target =
      overlayEl.querySelector('#sp-structured-input') ||
      overlayEl.querySelector('[data-sp-blank-key]') ||
      overlayEl.querySelector('[data-sp-mcq]:checked') ||
      overlayEl.querySelector('[data-sp-mcq]') ||
      overlayEl.querySelector('#sp-check-btn');
    if (target && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function closeOverlay(outcome = null) {
    clearAutoContinueTimer();
    const resolve = pendingResolve;
    pendingResolve = null;
    activePrompt = null;
    setStageInert(false);
    if (overlayEl) {
      overlayEl.innerHTML = '';
      overlayEl.hidden = true;
    }
    if (lastFocusedBeforeOpen && typeof lastFocusedBeforeOpen.focus === 'function' && lastFocusedBeforeOpen.isConnected) {
      lastFocusedBeforeOpen.focus({ preventScroll: true });
    }
    lastFocusedBeforeOpen = null;
    if (resolve) resolve(outcome);
  }

  function renderCorrectCelebration(feedback, continueLabel) {
    const rewardBits = [];
    if (Number(feedback.pointsAwarded || 0) > 0) {
      rewardBits.push(`+${feedback.pointsAwarded} pts`);
    }
    if (Number(feedback.multiplier || 0) > 1) {
      rewardBits.push(`${feedback.multiplier}× streak`);
    }
    if (Number(feedback.complexityWeight || 1) > 1) {
      rewardBits.push(`${feedback.complexityWeight}× item complexity`);
    }
    const rewardLine = rewardBits.join(' · ');

    return `
      <div
        class="sp-terminal-correct-celebration"
        role="status"
        data-sp-feedback
        data-sp-auto-continue="true"
        style="--sp-auto-ms: ${AUTO_CONTINUE_CORRECT_MS}ms;"
      >
        <div class="sp-correct-burst" aria-hidden="true">
          <span class="sp-correct-ring"></span>
          <svg class="sp-correct-check" viewBox="0 0 52 52">
            <circle class="sp-correct-circle" cx="26" cy="26" r="23" fill="none" />
            <path class="sp-correct-tick" fill="none" d="M15.5 27.2l7.1 7.1 14.2-15.4" />
          </svg>
        </div>
        <h4 class="sp-correct-title">Correct!</h4>
        ${rewardLine ? `<p class="sp-correct-reward ft-tabular">${escapeHtml(rewardLine)}</p>` : ''}
        ${
          feedback.nextReviewLabel
            ? `<p class="sp-correct-schedule">${escapeHtml(feedback.nextReviewLabel)}</p>`
            : ''
        }
        <div class="sp-correct-timer-track" aria-hidden="true">
          <div class="sp-correct-timer-fill"></div>
        </div>
        <button type="button" class="pilot-btn pilot-btn-sm sp-correct-skip-btn" id="sp-next-btn" data-sp-terminal-continue>
          ${escapeHtml(continueLabel || 'Back to game →')}
        </button>
      </div>
    `;
  }

  function renderDialog() {
    if (!overlayEl || !activePrompt) return;
    const {
      entry,
      title,
      subtitle,
      rewardHint,
      draftChoice,
      draftText,
      draftBlanks,
      feedback,
      saving,
      error,
      spellingWarning,
      continueLabel,
    } = activePrompt;
    const turn = entry.turn;
    const skillObj = (bank?.microSkills || []).find((s) => s.skillId === entry.item.skillId);
    const reasonBadge = getReasonBadgeMeta({ mode: 'game', queueReason: entry.queueReason });
    const isDraftPreviewItem = Boolean(
      isSandbox && entry.item.reviewStatus && entry.item.reviewStatus !== 'approved'
    );
    const isCorrectCelebration = Boolean(feedback && feedback.isCorrect);
    const titleText = title || skillObj?.label || entry.item.skillId;
    const effectiveRewardHint = getEffectiveRewardHint(rewardHint, reasonBadge.label);
    const cleanedSubtitle = cleanTerminalSubtitle(
      subtitle,
      entry.queueReason,
      titleText === skillObj?.label ? '' : skillObj?.label || ''
    );
    const showSubtitle = Boolean(cleanedSubtitle && cleanedSubtitle !== titleText);

    const cardPayload = isCorrectCelebration
      ? null
      : renderQuestionCardPayload({
          turn,
          draftChoice,
          draftText,
          draftBlanks,
          feedback,
          saving,
          continueLabel: continueLabel || 'Continue →',
          checkLabel: 'Check answer',
          showRewardLine: true,
          terminalLayout: true,
        });

    const dialogClasses = isCorrectCelebration
      ? 'sp-terminal-dialog is-correct-celebration'
      : `sp-terminal-dialog ${cardPayload.dialogSizeClass}`;

    overlayEl.hidden = false;
    overlayEl.innerHTML = `
      <div class="sp-terminal-backdrop">
        <div
          class="${dialogClasses}"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sp-terminal-title"
          data-sp-active-mode="game"
          data-sp-item-id="${escapeHtml(entry.item.itemId)}"
          data-sp-review-status="${escapeHtml(entry.item.reviewStatus || 'approved')}"
          ${cardPayload ? `data-terminal-layout="${escapeHtml(cardPayload.terminalMode)}"` : ''}
        >
          ${
            isCorrectCelebration
              ? `
                <h3 id="sp-terminal-title" class="sr-only">${escapeHtml(title || 'Correct')}</h3>
                ${renderCorrectCelebration(feedback, continueLabel === 'Continue →' ? 'Back to game →' : continueLabel)}
              `
              : `
                <div class="pilot-header-row sp-terminal-head">
                  <div class="sp-terminal-head-main">
                    <div class="sp-terminal-title-row">
                      <h3 id="sp-terminal-title">${escapeHtml(titleText)}</h3>
                      <span class="pilot-badge ${reasonBadge.cls}" data-sp-queue-reason="${escapeHtml(entry.queueReason)}">${escapeHtml(reasonBadge.label)}</span>
                      ${effectiveRewardHint ? `<span class="pilot-badge sp-terminal-reward-badge">${escapeHtml(effectiveRewardHint)}</span>` : ''}
                      ${isDraftPreviewItem ? '<span class="sp-sandbox-draft-inline" data-sp-draft-indicator>· Draft (unapproved)</span>' : ''}
                    </div>
                    ${showSubtitle ? `<p class="pilot-muted sp-terminal-sub">${escapeHtml(cleanedSubtitle)}</p>` : ''}
                  </div>
                  <div class="pilot-btn-row sp-terminal-head-actions">
                    ${
                      showPeriodicTable && typeof onOpenPeriodicTable === 'function'
                        ? '<button type="button" class="pilot-btn pilot-btn-sm" data-sp-open-pt>Periodic Table</button>'
                        : ''
                    }
                    ${
                      typeof onEndRun === 'function'
                        ? '<button type="button" class="pilot-btn pilot-btn-sm" data-sp-terminal-end-run>End run</button>'
                        : ''
                    }
                  </div>
                </div>

                ${error ? `<p class="pilot-status-msg sp-terminal-error" role="alert" data-tone="error">${escapeHtml(error)}</p>` : ''}
                ${spellingWarning ? `<p class="pilot-status-msg sp-spelling-nudge" role="status" data-tone="warn" data-sp-spelling-nudge>${escapeHtml(spellingWarning)}</p>` : ''}

                ${cardPayload.html}
              `
          }
        </div>
      </div>
    `;

    wireStimulusFallbacks(overlayEl);

    if (isCorrectCelebration) {
      const finishNow = () => {
        const outcome = activePrompt?.outcome || null;
        closeOverlay(outcome);
      };
      overlayEl.querySelector('#sp-next-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        finishNow();
      });
      overlayEl.querySelector('.sp-terminal-correct-celebration')?.addEventListener('click', () => {
        finishNow();
      });
      return;
    }

    overlayEl.querySelector('[data-sp-open-pt]')?.addEventListener('click', () => {
      if (typeof onOpenPeriodicTable === 'function') {
        onOpenPeriodicTable();
      }
    });

    overlayEl.querySelector('[data-sp-terminal-end-run]')?.addEventListener('click', () => {
      if (typeof onEndRun === 'function') {
        onEndRun();
      }
    });

    wireQuestionCardInputs({
      containerEl: overlayEl,
      isLocked: () => Boolean(activePrompt?.feedback || activePrompt?.saving),
      onSelectMcq: (choice) => {
        if (activePrompt) activePrompt.draftChoice = choice;
      },
      onInputStructured: (val) => {
        if (activePrompt) {
          activePrompt.draftText = val;
          if (activePrompt.spellingWarning) {
            activePrompt.spellingWarning = '';
            overlayEl?.querySelector('[data-sp-spelling-nudge]')?.remove();
          }
        }
      },
      onInputBlank: (key, val) => {
        if (activePrompt) {
          activePrompt.draftBlanks = { ...(activePrompt.draftBlanks || {}), [key]: val };
          if (activePrompt.spellingWarning) {
            activePrompt.spellingWarning = '';
            overlayEl?.querySelector('[data-sp-spelling-nudge]')?.remove();
          }
        }
      },
      onCheck: () => handleCheck(),
      onNext: () => {
        const outcome = activePrompt?.outcome || null;
        closeOverlay(outcome);
      },
    });
  }

  async function handleCheck() {
    if (!activePrompt || activePrompt.saving || activePrompt.feedback || destroyed) return;
    const { entry, draftChoice, draftText, draftBlanks, onSubmitResponse, openedPerf } = activePrompt;
    const check = validateDraftAnswer({
      turn: entry.turn,
      draftChoice,
      draftText,
      draftBlanks,
    });
    if (!check.ok) {
      activePrompt.error = check.error;
      renderDialog();
      focusFirstControl();
      return;
    }

    if (!activePrompt.spellingNudgeUsed) {
      const spellingRes = detectNearSpellingMiss({
        turn: entry.turn,
        response: check.response,
      });
      if (spellingRes.isNearMiss) {
        activePrompt.error = '';
        activePrompt.spellingNudgeUsed = true;
        activePrompt.spellingWarning = 'Close! Check your spelling and try once more.';
        activePrompt.onFeedbackEvent?.('spelling_nudge');
        renderDialog();
        const flaggedKey = spellingRes.fieldKeys?.[0];
        const flaggedEl = flaggedKey
          ? overlayEl?.querySelector(`[data-sp-blank-key="${flaggedKey.replace(/"/g, '\\"')}"]`)
          : null;
        if (flaggedEl) {
          flaggedEl.focus({ preventScroll: true });
        } else {
          focusFirstControl();
        }
        return;
      }
    }

    activePrompt.error = '';
    activePrompt.spellingWarning = '';
    activePrompt.saving = true;
    renderDialog();

    const responseMs = Math.max(250, Math.round(performance.now() - openedPerf));
    try {
      const outcome = await onSubmitResponse({
        entry,
        response: check.response,
        responseMs,
      });
      if (destroyed || !activePrompt) return;
      activePrompt.outcome = outcome;
      activePrompt.feedback = outcome.feedback;
      activePrompt.saving = false;
      renderDialog();

      if (outcome.isCorrect) {
        clearAutoContinueTimer();
        autoContinueTimer = window.setTimeout(() => {
          if (destroyed || !activePrompt) return;
          closeOverlay(outcome);
        }, AUTO_CONTINUE_CORRECT_MS);
        overlayEl?.querySelector('#sp-next-btn')?.focus({ preventScroll: true });
      } else {
        const nextBtn = overlayEl?.querySelector('#sp-next-btn');
        if (nextBtn) {
          nextBtn.focus({ preventScroll: true });
          if (typeof nextBtn.scrollIntoView === 'function') {
            nextBtn.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion ? 'auto' : 'smooth' });
          }
        }
      }
    } catch (err) {
      if (destroyed || !activePrompt) return;
      activePrompt.saving = false;
      activePrompt.error = err?.message || 'Could not check answer. Check your connection.';
      renderDialog();
      focusFirstControl();
    }
  }

  function ask({
    entry,
    title = '',
    subtitle = '',
    rewardHint = '',
    continueLabel = 'Continue →',
    onSubmitResponse,
    onFeedbackEvent = null,
  }) {
    if (destroyed || !overlayEl || !entry) return Promise.resolve(null);
    if (pendingResolve) {
      closeOverlay(null);
    }
    lastFocusedBeforeOpen = document.activeElement;
    setStageInert(true);

    return new Promise((resolve) => {
      pendingResolve = resolve;
      activePrompt = {
        entry,
        title,
        subtitle,
        rewardHint,
        continueLabel,
        onSubmitResponse,
        onFeedbackEvent,
        draftChoice: null,
        draftText: '',
        draftBlanks: {},
        feedback: null,
        outcome: null,
        saving: false,
        error: '',
        spellingNudgeUsed: false,
        spellingWarning: '',
        openedPerf: performance.now(),
      };
      renderDialog();
      focusFirstControl();
    });
  }

  function cancel() {
    if (pendingResolve) {
      closeOverlay(null);
    }
  }

  function destroy() {
    destroyed = true;
    cancel();
  }

  return {
    ask,
    cancel,
    destroy,
  };
}
