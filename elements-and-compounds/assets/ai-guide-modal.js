import { wireModalClose } from './modal.js';

const AI_LESSON_PROMPT_TEMPLATE = `Create a complete classroom lesson package for this repository using the South Oakleigh College LEARN lesson plan format, interactive slideshow, and printable A4 worksheet.

Before writing any code, read AGENTS.md in full and follow every convention in it (including LESSONS registration in elements-and-compounds/assets/lessons.js).

Token-Saving Rule for Heavy Simulations & Complex Visuals:
- Do NOT write token-heavy inline Canvas/Three.js/complex interactive simulations inside the lesson JS.
- When drafting unbuilt simulations, reserve space on the slide using a lightweight Simulation Slot (<section class="slide activity-card" data-activity="sim-slot" data-activity-id="lN-sim-name" data-sim-src="" data-sim-title="..." data-sim-goal="..." data-sim-controls="..." data-sim-constraints="..." data-sim-height="500px">).
- The host app automatically renders an interactive placeholder card with a complete Zero-Context AI Prompt, Copy Prompt button, and live HTML test sandbox so another AI can generate the standalone simulation later.
- When incorporating finished standalone simulations into elements-and-compounds/sims/*.html (setting data-sim-src="./sims/filename.html"), ALWAYS delete data-sim-goal, data-sim-controls, data-sim-constraints, data-sim-layout, and <template data-sim-notes> from the slide, and replace any "Simulation Slot" or "Pending" wording in .slide-kicker and .activity-prompt with clean classroom instructions so no prompts remain on the live slide.
- See elements-and-compounds/lesson-template.html for the exact reference pattern (Slide 03 shows a cleaned mounted slide; Slide 04 shows a pending prompt slot).

Lesson Details:
- Unit & Lesson Number: [e.g. Lesson 8 — Reaction Rates & Collision Theory]
- Year Level & Subject: [e.g. Year 9–10 Science]
- Lesson Duration: [e.g. 50 minutes]
- Learning Intention: [1 sentence describing what students will learn]
- Success Criteria ("I can..." statements):
  1. I can ...
  2. I can ...
  3. I can ...
- Key Concepts to Explain: [List core definitions, diagrams, or worked examples]
- Simulation Slots to Reserve (External AI): [List simulation title, learning goal, controls, and constraints for each sim-slot slide]
- Lightweight Native Activities: [List MCQs, classify, or reflection slides]
- Next Lesson Preview: [1 sentence connecting to the next lesson]

Required Deliverables:
1. Interactive Slideshow (elements-and-compounds/topic-slug.html):
   - Use Slide 01 as a dedicated opening Do Now (heading "Do Now", 1–3 short prerequisite questions taking 2–4 minutes in exercise books, and teacher-revealed answers with data-reveal-step — no lesson title, learning intention, success criteria, or SC section label).
   - Use Slide 02 for the familiar Lesson Title, Learning Intention, and Success Criteria (data-reveal-step), preserving existing styling and reveals.
   - Follow with concept slides, sim-slot slides for heavy simulations, lightweight native activities with unique data-activity-id values, and a Key Ideas Summary / Exit slide, each mapped with data-sc-ids="sc-1" (or comma-separated multi-SC tags like "sc-1,sc-2,sc-3" for review/synthesis slides) matching successCriteria IDs in elements-and-compounds/assets/lessons.js.
   - Include Lesson Plan (and Worksheet, if built) buttons in .topbar-actions.
   - Whenever using nuclide notation (A over Z beside X) in slides or worksheets, use <span class="nuclide"><span class="nuclide-az"><span>A</span><span>Z</span></span><span class="nuclide-sym">X</span></span> instead of <sup>A</sup><sub>Z</sub>X so A sits directly above Z.
   - For mathematical components: introduce each formula only on the calculation slide where it is solved (never on a standalone formula-dump slide); place each question type on its own nominal slide using arrow-key .staged-frame gradual release (Worked Example -> Partially Worked with Blanks -> Independent Question). Model concise test-ready working with aligned "=" rows (.maths-work-row > .maths-lhs + .maths-rhs): Line 1 shows the equation, Line 2 substitutes colour-coded values directly (.var-n0, .var-t, .var-hl, .var-n, .var-out), and following lines evaluate and answer without Step 1-5 labels or redundant variable-list lines. Place multi-part solutions in side-by-side .maths-parts-grid boxes, NEVER use / or ÷ (always use .frac vinculums), and use SVG <tspan> (never HTML <sub>/<sup>) inside <svg><text>.
2. South Oakleigh College LEARN Lesson Plan (elements-and-compounds/<topic-slug>-plan.html):
   - Use the printable A4 .lp-sheet layout with the South Oakleigh College logo (./assets/images/south-oakleigh-logo.png).
   - Build the exact 3-column LEARN table (L: Learning Clarity, E: Explain, A: Activities, R: Reflect, N: Next Steps).
   - Ensure every slide reference (Slide 01, Slide 02, etc.) matches the exact slide numbers in <topic-slug>.html.
3. Printable A4 Worksheet & Teacher Answer Key (elements-and-compounds/<topic-slug>-worksheet.html):
   - Format as 1 double-sided A4 page (.ws-sheet-front and .ws-sheet-back) with Name/Class/Date fields and working Student Worksheet / Teacher Answer Key toggle.
4. Wiring & Verification:
   - Add planHref and worksheetHref to LESSONS in elements-and-compounds/assets/lessons.js.
   - Register the permanent deck URL and companion resources in lessons.js for Vite discovery.
   - Run npm run lint and npm run build to verify everything compiles cleanly.`;

export function ensureAiGuideModal() {
  let modal = document.getElementById('ai-guide-modal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'ai-guide-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'ai-guide-modal-title');

  modal.innerHTML = `
    <div class="modal-dialog modal-dialog-wide">
      <div class="modal-header">
        <div>
          <h2 id="ai-guide-modal-title">AI Lesson &amp; LEARN Plan Generator Guide</h2>
          <p class="meta-line">Copy this prompt when asking AI to generate a new lesson, South Oakleigh College LEARN plan, and A4 worksheet.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="ai-guide-modal">
          Close
        </button>
      </div>
      <div class="modal-body">
        <div class="ai-guide-checklist">
          <div class="ai-guide-item">
            <strong>1. Interactive Slides</strong>
            <span>Numbered <code>Slide 01</code>–<code>Slide 0N</code> with progressive reveals and saved activities.</span>
          </div>
          <div class="ai-guide-item">
            <strong>2. LEARN Lesson Plan</strong>
            <span>Single-page A4 sheet with the South Oakleigh College logo and exact L–E–A–R–N table.</span>
          </div>
          <div class="ai-guide-item">
            <strong>3. A4 Worksheet &amp; Key</strong>
            <span>Double-sided student worksheet with red Teacher Answer Key toggle.</span>
          </div>
        </div>

        <div class="ai-prompt-wrap">
          <div class="ai-prompt-header">
            <label for="ai-prompt-textarea" class="ai-prompt-label">Master AI Prompt Template (fill in the bracketed lesson details)</label>
            <span class="ai-copy-status" id="ai-copy-status" aria-live="polite"></span>
          </div>
          <textarea id="ai-prompt-textarea" class="ai-prompt-textarea" rows="15" readonly></textarea>
        </div>
      </div>
      <div class="modal-footer">
        <a class="btn btn-secondary" href="./lesson-template.html">Open Simulation Slot Template</a>
        <a class="btn btn-secondary" href="./what-is-an-element-plan.html">View Lesson 1 Plan Example</a>
        <button type="button" class="btn btn-primary" id="ai-copy-prompt-btn">Copy Prompt</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const textarea = modal.querySelector('#ai-prompt-textarea');
  if (textarea) textarea.value = AI_LESSON_PROMPT_TEMPLATE;

  const copyBtn = modal.querySelector('#ai-copy-prompt-btn');
  const statusEl = modal.querySelector('#ai-copy-status');

  copyBtn?.addEventListener('click', async () => {
    const text = textarea ? textarea.value : AI_LESSON_PROMPT_TEMPLATE;
    let copied = false;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && textarea) {
      textarea.focus();
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }

    if (copyBtn) {
      copyBtn.textContent = copied ? 'Copied to Clipboard' : 'Select Text Above';
      window.setTimeout(() => {
        copyBtn.textContent = 'Copy Prompt';
      }, 2200);
    }
    if (statusEl) {
      statusEl.textContent = copied
        ? 'Prompt copied — paste it into your AI tool and fill in the brackets.'
        : 'Press Ctrl+C / Cmd+C to copy the selected prompt.';
    }
  });

  wireModalClose(modal);
  return modal;
}
