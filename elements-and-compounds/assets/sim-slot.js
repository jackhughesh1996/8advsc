/**
 * Reusable External Simulation Slot Engine (`data-activity="sim-slot"`)
 *
 * Allows lessons to reserve space for token-heavy simulations or dynamic visuals
 * with an auto-assembled Zero-Context AI Prompt + live HTML test sandbox when pending,
 * and a responsive sandboxed <iframe> + postMessage completion bridge when active.
 */

const PROMPT_DEFAULTS = {
  height: '500px',
  layout: 'two-zone (65% interactive stage on left/top, 35% controls & live readouts on right/bottom)',
};

function parseStageHeight(raw) {
  const value = String(raw || '').trim();
  if (!value) return PROMPT_DEFAULTS.height;
  if (/^\d+$/.test(value)) return `${value}px`;
  if (/^\d+(px|vh|rem)$/.test(value)) return value;
  return PROMPT_DEFAULTS.height;
}

export function buildZeroContextPrompt(spec) {
  const {
    activityId,
    title,
    goal,
    controls,
    constraints,
    notes,
    height,
    layout,
  } = spec;

  const extraNotesBlock = notes
    ? `\nAdditional Model / Visual Notes:\n${notes}\n`
    : '';

  return `Create a single, completely self-contained HTML file (<!doctype html>) with inline <style> and <script> for an interactive classroom science simulation.

Output Rules (CRITICAL):
- Output ONE complete HTML file only. Do NOT import external JS/CSS libraries, npm packages, or external image URLs.
- Use vanilla HTML5, CSS3, and JavaScript (Canvas 2D or inline SVG) so it works offline inside an <iframe>.
- Design for a responsive iframe stage roughly 1050px wide by ${height} tall (adapting cleanly down to 360px mobile without horizontal overflow).

Simulation Specification:
- Title: ${title}
- Learning Goal: ${goal}
- Required Interactive Controls: ${controls}
- Scientific & Pedagogical Constraints: ${constraints}
- Recommended Layout: ${layout}
${extraNotesBlock}
Visual & Accessibility Design System (match the host classroom deck):
- Palette (60-30-10):
  - Canvas background: #f8fafc
  - Card / panel surface: #ffffff
  - Subtle control tray: #f1f5f9
  - Hairline borders: #e2e8f0 (stronger: #cbd5e1)
  - Headings: #0f172a | Body text: #374151 | Muted labels: #64748b
  - Primary action accent: #c93336 (hover: #ad2629)
  - Success indicator: #047857 (always pair color with explicit text or icon, never color alone)
  - Warning / elevated accent: #b45309
- Typography:
  - Headings: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif
  - Body / controls: 'DM Sans', system-ui, -apple-system, sans-serif
  - Numeric readouts / formulas: 'IBM Plex Mono', ui-monospace, monospace with font-variant-numeric: tabular-nums
- Usability & Motion:
  - Every slider must show a clear label, current value, and unit (e.g., "Temperature: 300 K").
  - Include Play/Pause and Reset controls where time or animation is involved.
  - Respect prefers-reduced-motion, keep touch targets >= 40px, ensure WCAG AA contrast, and never use window.alert() or window.open().
  - Avoid decorative pulsing dots, thick left accent borders, or cluttered boxes inside boxes.

Host Completion Hook:
When the student completes the simulation checkpoint (or clicks a "Check / Log Result" button), notify the parent slideshow using:
window.parent?.postMessage({
  type: 'sim-complete',
  activityId: '${activityId}',
  summary: 'Brief 1-line summary of what the student tested or concluded'
}, '*');`;
}

async function copyTextToClipboard(text, fallbackTextarea) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (fallbackTextarea) {
    const wasHidden = fallbackTextarea.hidden;
    if (wasHidden) fallbackTextarea.hidden = false;
    fallbackTextarea.focus();
    fallbackTextarea.select();
    try {
      const ok = document.execCommand('copy');
      if (wasHidden) fallbackTextarea.hidden = true;
      return ok;
    } catch {
      if (wasHidden) fallbackTextarea.hidden = true;
      return false;
    }
  }
  return false;
}

export function initSimSlot(container, lessonId, totalActivities, ctx) {
  const { getLessonState, setActivityResult, escapeHtml } = ctx;
  const activityId = container.dataset.activityId || `sim-${Math.random().toString(36).slice(2, 8)}`;
  const simSrc = (container.dataset.simSrc || '').trim();
  const titleText =
    container.dataset.simTitle?.trim() ||
    container.querySelector('.activity-title')?.textContent?.trim() ||
    'Interactive Simulation';
  const stageHeight = parseStageHeight(container.dataset.simHeight);

  // Preserve an existing .sim-slot-mount if present, otherwise create one inside the slide
  let mount = container.querySelector('[data-sim-mount]');
  if (!mount) {
    mount = document.createElement('div');
    mount.setAttribute('data-sim-mount', '');
    container.appendChild(mount);
  }
  mount.className = 'sim-slot-mount';
  mount.style.setProperty('--sim-stage-height', stageHeight);

  const savedEntry = lessonId ? getLessonState(lessonId).activities?.[activityId] : null;
  let isCompleted = Boolean(savedEntry?.completed);
  let savedSummary = savedEntry?.answerSummary || '';

  function persistState(completed, summaryText) {
    isCompleted = completed;
    savedSummary = summaryText || (completed ? 'Simulation completed' : 'In progress');
    if (lessonId && activityId) {
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'sim-slot',
          title: titleText,
          answerSummary: savedSummary,
          completed,
        },
        totalActivities
      );
    }
  }

  if (!simSrc) {
    // ========================================================================
    // State A: Pending Simulation Slot (Prompt Builder + Live srcdoc Sandbox)
    // ========================================================================
    const goalText =
      container.dataset.simGoal?.trim() ||
      container.querySelector('.activity-prompt')?.textContent?.trim() ||
      'Explore the interactive model and record your key observation.';
    const controlsText =
      container.dataset.simControls?.trim() ||
      'Interactive parameter sliders with live units, Play/Pause, Reset, and a short checkpoint.';
    const constraintsText =
      container.dataset.simConstraints?.trim() ||
      'Scientifically accurate proportions, clear labels, and concise feedback tied to student manipulation.';
    const layoutText = container.dataset.simLayout?.trim() || PROMPT_DEFAULTS.layout;
    const notesTemplate = container.querySelector('template[data-sim-notes]');
    const extraNotes = notesTemplate ? notesTemplate.innerHTML.trim() : '';

    const promptText = buildZeroContextPrompt({
      activityId,
      title: titleText,
      goal: goalText,
      controls: controlsText,
      constraints: constraintsText,
      notes: extraNotes,
      height: stageHeight,
      layout: layoutText,
    });

    function wireCopyButton(btn, textarea, statusEl) {
      btn?.addEventListener('click', async () => {
        const ok = await copyTextToClipboard(promptText, textarea);
        const prev = btn.textContent;
        btn.textContent = ok ? 'Copied Prompt' : 'Select Text';
        if (statusEl) {
          statusEl.textContent = ok
            ? 'Zero-context prompt copied to clipboard.'
            : 'Press Ctrl+C / Cmd+C to copy the selected prompt.';
        }
        window.setTimeout(() => {
          btn.textContent = prev;
        }, 2200);
      });
    }
    const suggestedFile = `./sims/${activityId}.html`;

    mount.innerHTML = `
      <div class="sim-slot-card sim-slot-pending">
        <div class="sim-slot-topbar">
          <div class="sim-slot-meta">
            <span class="sim-status-tag is-pending">Awaiting External Simulation</span>
            <span aria-hidden="true">·</span>
            <span class="tabular-nums">Slot ID: ${escapeHtml(activityId)}</span>
            <span aria-hidden="true">·</span>
            <span class="tabular-nums">Stage: ${escapeHtml(stageHeight)}</span>
          </div>
          <div class="sim-slot-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-sim-toggle-sandbox aria-expanded="false">
              Test HTML Snippet
            </button>
            <button type="button" class="btn btn-primary btn-sm" data-sim-copy-prompt>
              Copy Prompt
            </button>
          </div>
        </div>

        <div class="sim-pending-grid" data-sim-prompt-view>
          <div class="sim-spec-pane">
            <div class="sim-spec-group">
              <span class="sim-spec-label">Learning Goal</span>
              <p class="sim-spec-text">${escapeHtml(goalText)}</p>
            </div>
            <div class="sim-spec-group">
              <span class="sim-spec-label">Required Controls</span>
              <p class="sim-spec-text">${escapeHtml(controlsText)}</p>
            </div>
            <div class="sim-spec-group">
              <span class="sim-spec-label">Constraints &amp; Accuracy</span>
              <p class="sim-spec-text">${escapeHtml(constraintsText)}</p>
            </div>
            <div class="sim-dropin-note">
              <span class="sim-spec-label">Drop-In Integration Path</span>
              <p class="sim-spec-text">
                Save the generated standalone file to <code>elements-and-compounds/${escapeHtml(suggestedFile.replace('./', ''))}</code>
                and set <code>data-sim-src="${escapeHtml(suggestedFile)}"</code> on this slide. Vite bundles all files in <code>sims/</code> automatically.
              </p>
            </div>
          </div>

          <div class="sim-prompt-pane">
            <div class="sim-prompt-pane-head">
              <label class="sim-spec-label" for="sim-prompt-${escapeHtml(activityId)}">
                Zero-Context AI Prompt (ready to paste)
              </label>
              <span class="sim-copy-status" data-sim-status aria-live="polite"></span>
            </div>
            <textarea
              id="sim-prompt-${escapeHtml(activityId)}"
              class="sim-prompt-textarea"
              readonly
            ></textarea>
          </div>
        </div>

        <div class="sim-sandbox-pane" data-sim-sandbox-view hidden>
          <div class="sim-sandbox-controls" data-sim-sandbox-editor>
            <div class="sim-prompt-pane-head">
              <label class="sim-spec-label" for="sim-html-input-${escapeHtml(activityId)}">
                Paste standalone HTML returned by your external AI to preview it right in this slot
              </label>
              <button type="button" class="btn btn-secondary btn-sm" data-sim-back-to-prompt>
                Back to Prompt
              </button>
            </div>
            <textarea
              id="sim-html-input-${escapeHtml(activityId)}"
              class="sim-prompt-textarea sim-html-paste"
              placeholder="<!doctype html>..."
            ></textarea>
            <div class="sim-sandbox-footer">
              <span class="sim-copy-status" data-sim-sandbox-msg aria-live="polite"></span>
              <button type="button" class="btn btn-primary btn-sm" data-sim-run-preview>
                Preview in Slot
              </button>
            </div>
          </div>
          <div class="sim-sandbox-preview" data-sim-sandbox-preview hidden>
            <div class="sim-sandbox-preview-bar">
              <span>Live Snippet Preview (not yet saved to file)</span>
              <div class="sim-slot-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-sim-edit-snippet>
                  Edit HTML
                </button>
                <button type="button" class="btn btn-secondary btn-sm" data-sim-back-to-prompt>
                  Back to Prompt
                </button>
              </div>
            </div>
            <iframe
              class="sim-slot-iframe"
              title="${escapeHtml(titleText)} preview"
              sandbox="allow-scripts"
            ></iframe>
          </div>
        </div>
      </div>
    `;

    const promptTextarea = mount.querySelector(`#sim-prompt-${CSS.escape(activityId)}`);
    if (promptTextarea) promptTextarea.value = promptText;

    const copyBtn = mount.querySelector('[data-sim-copy-prompt]');
    const statusEl = mount.querySelector('[data-sim-status]');
    wireCopyButton(copyBtn, promptTextarea, statusEl);

    const toggleSandboxBtn = mount.querySelector('[data-sim-toggle-sandbox]');
    const promptView = mount.querySelector('[data-sim-prompt-view]');
    const sandboxView = mount.querySelector('[data-sim-sandbox-view]');
    const sandboxEditor = mount.querySelector('[data-sim-sandbox-editor]');
    const sandboxPreview = mount.querySelector('[data-sim-sandbox-preview]');
    const htmlInput = mount.querySelector(`#sim-html-input-${CSS.escape(activityId)}`);
    const sandboxMsg = mount.querySelector('[data-sim-sandbox-msg]');
    const runPreviewBtn = mount.querySelector('[data-sim-run-preview]');
    const editSnippetBtn = mount.querySelector('[data-sim-edit-snippet]');
    const previewIframe = mount.querySelector('.sim-slot-iframe');

    function showPromptView() {
      if (promptView) promptView.hidden = false;
      if (sandboxView) sandboxView.hidden = true;
      toggleSandboxBtn?.setAttribute('aria-expanded', 'false');
    }

    function showSandboxEditor() {
      if (promptView) promptView.hidden = true;
      if (sandboxView) sandboxView.hidden = false;
      if (sandboxEditor) sandboxEditor.hidden = false;
      if (sandboxPreview) sandboxPreview.hidden = true;
      toggleSandboxBtn?.setAttribute('aria-expanded', 'true');
    }

    toggleSandboxBtn?.addEventListener('click', () => {
      if (sandboxView?.hidden) showSandboxEditor();
      else showPromptView();
    });

    mount.querySelectorAll('[data-sim-back-to-prompt]').forEach((btn) => {
      btn.addEventListener('click', showPromptView);
    });

    editSnippetBtn?.addEventListener('click', showSandboxEditor);

    runPreviewBtn?.addEventListener('click', () => {
      const html = (htmlInput?.value || '').trim();
      if (!html) {
        if (sandboxMsg) sandboxMsg.textContent = 'Paste a complete HTML document before previewing.';
        return;
      }
      if (sandboxMsg) sandboxMsg.textContent = '';
      if (previewIframe) previewIframe.srcdoc = html;
      if (sandboxEditor) sandboxEditor.hidden = true;
      if (sandboxPreview) sandboxPreview.hidden = false;
    });

    return;
  }

  // ========================================================================
  // State B: Active Mounted Simulation Slot (Responsive iframe + Bridge)
  // ========================================================================
  const isProjectionDeck = document.body?.dataset?.projectionDeck === 'true';

  mount.innerHTML = `
    <div class="sim-slot-card sim-slot-active">
      <div class="sim-slot-topbar">
        <div class="sim-slot-meta">
          <span class="sim-status-tag ${!isProjectionDeck && isCompleted ? 'is-complete' : 'is-ready'}" data-sim-badge>
            ${isProjectionDeck ? 'Teacher Simulation' : isCompleted ? '✓ Completed' : 'Interactive Simulation'}
          </span>
          <span aria-hidden="true">·</span>
          <span class="sim-saved-summary" data-sim-summary>
            ${escapeHtml(isProjectionDeck ? 'Run interactively on the projector' : savedSummary || 'Interact with the simulation below')}
          </span>
        </div>
        <div class="sim-slot-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-sim-expand aria-pressed="false">
            Expand
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-sim-reset>
            Reset Sim
          </button>
          ${
            isProjectionDeck
              ? ''
              : `<button
            type="button"
            class="btn ${isCompleted ? 'btn-secondary' : 'btn-primary'} btn-sm"
            data-sim-complete-toggle
            aria-pressed="${isCompleted ? 'true' : 'false'}"
          >
            ${isCompleted ? 'Completed ✓' : 'Mark Complete'}
          </button>`
          }
        </div>
      </div>

      <div class="sim-iframe-wrap">
        <iframe
          class="sim-slot-iframe"
          src="${escapeHtml(simSrc)}"
          title="${escapeHtml(titleText)}"
          sandbox="allow-scripts allow-same-origin"
          loading="lazy"
        ></iframe>
      </div>
    </div>
  `;

  const cardEl = mount.querySelector('.sim-slot-card');
  const badgeEl = mount.querySelector('[data-sim-badge]');
  const summaryEl = mount.querySelector('[data-sim-summary]');
  const completeBtn = mount.querySelector('[data-sim-complete-toggle]');
  const resetBtn = mount.querySelector('[data-sim-reset]');
  const expandBtn = mount.querySelector('[data-sim-expand]');
  const iframe = mount.querySelector('.sim-slot-iframe');

  function syncCompletionUI(completed, summary) {
    isCompleted = completed;
    if (isProjectionDeck) {
      if (badgeEl) {
        badgeEl.textContent = 'Teacher Simulation';
        badgeEl.className = 'sim-status-tag is-ready';
      }
      if (summaryEl) {
        summaryEl.textContent = 'Run interactively on the projector';
      }
      return;
    }
    savedSummary = summary || (completed ? 'Simulation completed' : 'Interact with the simulation below');
    if (badgeEl) {
      badgeEl.textContent = completed ? '✓ Completed' : 'Interactive Simulation';
      badgeEl.className = `sim-status-tag ${completed ? 'is-complete' : 'is-ready'}`;
    }
    if (summaryEl) {
      summaryEl.textContent = savedSummary;
    }
    if (completeBtn) {
      completeBtn.textContent = completed ? 'Completed ✓' : 'Mark Complete';
      completeBtn.setAttribute('aria-pressed', completed ? 'true' : 'false');
      completeBtn.classList.toggle('btn-primary', !completed);
      completeBtn.classList.toggle('btn-secondary', completed);
    }
  }

  completeBtn?.addEventListener('click', () => {
    const nextCompleted = !isCompleted;
    const summary = nextCompleted
      ? savedSummary && savedSummary !== 'Interact with the simulation below'
        ? savedSummary
        : 'Marked complete in class'
      : 'In progress';
    persistState(nextCompleted, summary);
    syncCompletionUI(nextCompleted, nextCompleted ? summary : 'Interact with the simulation below');
  });

  resetBtn?.addEventListener('click', () => {
    if (!iframe) return;
    const currentSrc = iframe.getAttribute('src') || simSrc;
    iframe.setAttribute('src', currentSrc);
  });

  expandBtn?.addEventListener('click', () => {
    const expanded = cardEl?.classList.toggle('is-expanded');
    expandBtn.setAttribute('aria-pressed', expanded ? 'true' : 'false');
    expandBtn.textContent = expanded ? 'Standard Size' : 'Expand';
  });

  // Listen for optional postMessage completion events from the iframe simulation
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object' || data.type !== 'sim-complete') return;
    const matchesSource = iframe && event.source === iframe.contentWindow;
    const matchesId = data.activityId && data.activityId === activityId;
    if (!matchesSource && !matchesId) return;

    const summary = String(data.summary || 'Completed simulation checkpoint').trim();
    persistState(true, summary);
    syncCompletionUI(true, summary);
  });
}
