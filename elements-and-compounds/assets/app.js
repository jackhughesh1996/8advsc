import { startPresenter } from './presenter.js';
import { openModal, wireModalClose, escapeHtml, formatChemHtml } from './modal.js';
/**
 * Shared classroom interactivity, persistence, and Periodic Table engine
 * for the "Elements and Compounds" unit.
 */

import { createNucleus, nucleusSvg, sceneRadius } from './nucleus-toolkit.js';
import { LESSONS, PUBLISHED_LESSONS } from './lessons.js';
import LESSON_ACTIVITY_IDS from './lesson-activity-ids.js';
import { ELEMENTS, ensurePeriodicTableModal } from '../../assets/periodic-table-modal.js';
import {
  bootstrapUnitApp,
  loadProgress as sharedLoadProgress,
  saveProgress as sharedSaveProgress,
  getLessonState as sharedGetLessonState,
  setActivityResult as sharedSetActivityResult,
  registerLessonActivityCount as sharedRegisterLessonActivityCount,
  clearProgress as sharedClearProgress,
  getCurrentLessonId,
  updateLessonProgressBar as sharedUpdateLessonProgressBar,
  renderUnitHubCards as sharedRenderUnitHubCards,
  initMCQ,
  initReflection,
} from '../../assets/unit-app.js';

export { LESSONS, ELEMENTS, getCurrentLessonId, initMCQ, initReflection };

export const STORAGE_KEY = 'elements_compounds_unit_v2';

/* ==========================================================================
   localStorage Persistence & Progress Delegates (Shared Unit Engine)
   ========================================================================== */

export function loadProgress() {
  return sharedLoadProgress();
}

export function saveProgress(state) {
  return sharedSaveProgress(state);
}

export function getLessonState(lessonId) {
  return sharedGetLessonState(lessonId);
}

export function setActivityResult(lessonId, activityId, payload, totalActivitiesOnPage) {
  return sharedSetActivityResult(lessonId, activityId, payload, totalActivitiesOnPage, undefined, LESSON_ACTIVITY_IDS);
}

export function registerLessonActivityCount(lessonId, count) {
  return sharedRegisterLessonActivityCount(lessonId, count);
}

export function clearProgress(scopeLessonId = null) {
  return sharedClearProgress(scopeLessonId);
}

export function updateLessonProgressBar(lessonId = getCurrentLessonId()) {
  return sharedUpdateLessonProgressBar(lessonId);
}

export function renderUnitHubCards() {
  return sharedRenderUnitHubCards(undefined, LESSON_ACTIVITY_IDS);
}

/* ==========================================================================
   Reusable Activity Engine 2: Drag-or-Click Classification
   Usage:
   <div class="activity-card" data-activity="classify" data-activity-id="l3-sort">
     <div class="classify-bank">
       <button class="classify-item" draggable="true" data-item-id="iron" data-target="metal">Iron</button>
     </div>
     <div class="classify-bins">
       <div class="classify-bin" data-bin="metal">...<div class="classify-bin-items"></div></div>
     </div>
     <div class="classify-actions">
       <button data-classify-check>Check Answers</button>
       <button data-classify-reset>Reset</button>
     </div>
     <div class="activity-feedback" aria-live="polite"></div>
   </div>
   ========================================================================== */

/* ==========================================================================
   Reusable Activity Engine 3: Editable Student Tables
   Usage:
   <div class="activity-card" data-activity="table" data-activity-id="l2-table">
     <table class="student-table">
       ...
       <input class="table-input" data-cell-id="r1c1" data-sample="Sodium" />
     </table>
     <button data-table-toggle-samples>Show Sample Answers</button>
   </div>
   ========================================================================== */

/* Interactive Periodic Table Modal moved to ../../assets/periodic-table-modal.js */

/* Reset & Export Modals handled via shared assets/unit-app.js */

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
2. South Oakleigh College LEARN Lesson Plan (elements-and-compounds/lesson-N-plan.html):
   - Use the printable A4 .lp-sheet layout with the South Oakleigh College logo (./assets/images/south-oakleigh-logo.png).
   - Build the exact 3-column LEARN table (L: Learning Clarity, E: Explain, A: Activities, R: Reflect, N: Next Steps).
   - Ensure every slide reference (Slide 01, Slide 02, etc.) matches the exact slide numbers in topic-slug.html.
3. Printable A4 Worksheet & Teacher Answer Key (elements-and-compounds/lesson-N-worksheet.html):
   - Format as 1 double-sided A4 page (.ws-sheet-front and .ws-sheet-back) with Name/Class/Date fields and working Student Worksheet / Teacher Answer Key toggle.
4. Wiring & Verification:
   - Add planHref and worksheetHref to LESSONS in elements-and-compounds/assets/lessons.js.
   - Register the permanent deck URL and companion resources in lessons.js for Vite discovery.
   - Run npm run lint and npm run build to verify everything compiles cleanly.`;

function ensureAiGuideModal() {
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
        <a class="btn btn-secondary" href="./lesson-1-plan.html">View Lesson 1 Plan Example</a>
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

/* ==========================================================================
   Lesson 1 Interactive Engines:
   1. First 20 Explorer + Quiz Mode
   2. Particle Arrangements 6-Card Challenge
   3. Spell Words with Element Symbols (all 118 IUPAC symbols)
   4. Quick Check Symbol Quiz
   ========================================================================== */

export function initFirst20Explorer(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const gridEl = container.querySelector('#f20-grid');
  const detailEl = container.querySelector('#f20-detail-panel');
  const quizToggleBtn = container.querySelector('#f20-quiz-toggle');
  const scoreBadge = container.querySelector('#f20-score-badge');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'First 20 Elements Explorer';

  const first20 = ELEMENTS.filter((el) => el.number <= 20);
  const isTeacherDemo = !lessonId || !activityId || container.dataset.teacherDemo === 'first20';
  const saved = !isTeacherDemo ? getLessonState(lessonId).activities?.[activityId] || {} : {};

  let quizMode = !isTeacherDemo && Boolean(saved.quizMode);
  let selectedNumber = saved.selectedNumber || 1;
  const exploredSet = new Set(Array.isArray(saved.explored) ? saved.explored : [1]);
  const solvedSet = new Set(Array.isArray(saved.solved) ? saved.solved : []);

  function persist() {
    if (isTeacherDemo) return;
    const completed = solvedSet.size >= 5 || exploredSet.size >= 6;
    if (scoreBadge) {
      scoreBadge.textContent = quizMode
        ? `Quiz Mode: ${solvedSet.size} / 20 named`
        : `Explored: ${exploredSet.size} / 20`;
    }
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'first20',
        title: titleText,
        quizMode,
        selectedNumber,
        explored: Array.from(exploredSet),
        solved: Array.from(solvedSet),
        answerSummary: `${exploredSet.size}/20 explored, ${solvedSet.size}/20 named in Quiz Mode`,
        completed,
      },
      totalActivities
    );
  }

  function renderGrid() {
    if (!gridEl) return;
    gridEl.innerHTML = '';

    first20.forEach((el) => {
      // Insert spacing gap between Group 2 and Group 13 in Period 1 (after H)
      if (el.number === 2) {
        const gap = document.createElement('div');
        gap.className = 'f20-gap';
        gap.setAttribute('aria-hidden', 'true');
        gridEl.appendChild(gap);
      }

      const isSolved = solvedSet.has(el.number);
      const hideName = quizMode && !isSolved;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `f20-tile cat-${el.category}`;
      if (el.number === selectedNumber) btn.classList.add('is-selected');
      if (isSolved) btn.classList.add('is-quiz-solved');
      if (hideName) btn.classList.add('is-quiz-hidden');
      btn.setAttribute(
        'aria-label',
        hideName
          ? `Atomic number ${el.number}, symbol ${el.symbol}, name hidden`
          : `${el.number} ${el.symbol} ${el.name}`
      );

      btn.innerHTML = `
        <div class="f20-tile-top">
          <span>${el.number}</span>
          <span>${el.mass}</span>
        </div>
        <div class="f20-tile-sym">${el.symbol}</div>
        <div class="f20-tile-name">${hideName ? '???' : escapeHtml(el.name)}</div>
      `;

      btn.addEventListener('click', () => {
        selectedNumber = el.number;
        exploredSet.add(el.number);
        renderGrid();
        renderDetail();
        persist();
      });

      gridEl.appendChild(btn);
    });
  }

  function renderDetail() {
    if (!detailEl) return;
    const el = first20.find((item) => item.number === selectedNumber) || first20[0];
    const isSolved = solvedSet.has(el.number);
    const hideName = quizMode && !isSolved;

    detailEl.innerHTML = `
      <div class="pt-inspector-badge cat-${el.category}">
        <span class="pt-num">${el.number}</span>
        <span class="pt-sym">${el.symbol}</span>
      </div>
      <div style="display: flex; flex-direction: column; gap: 6px;">
        <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px;">
          <h3 style="font-size: 1.125rem;">${hideName ? `Element #${el.number} (${el.symbol})` : escapeHtml(el.name)}</h3>
          <span class="meta-line">Atomic mass: <strong class="tabular-nums">${el.mass}</strong> · ${escapeHtml(el.categoryLabel)}</span>
        </div>
        <p style="font-size: 0.9375rem;">${escapeHtml(el.fact)} <strong>Uses:</strong> ${formatChemHtml(el.uses)}.</p>
        ${
          quizMode
            ? `<form class="f20-quiz-form" id="f20-quiz-form">
                <label class="sr-only" for="f20-name-input">Type element name for ${el.symbol}</label>
                <input id="f20-name-input" class="table-input" style="max-width: 220px;" type="text" placeholder="Type name for ${el.symbol}..." value="${isSolved ? escapeHtml(el.name) : ''}" autocomplete="off" />
                <button type="submit" class="btn btn-primary btn-sm">Check Name</button>
                <span id="f20-quiz-msg" style="font-size: 0.8125rem; font-weight: 600;">${isSolved ? '✓ Matched!' : ''}</span>
              </form>`
            : ''
        }
      </div>
    `;

    const form = detailEl.querySelector('#f20-quiz-form');
    const input = detailEl.querySelector('#f20-name-input');
    const msg = detailEl.querySelector('#f20-quiz-msg');

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const guess = (input?.value || '').trim().toLowerCase();
      const accepted = [el.name.toLowerCase()];
      if (el.number === 13) accepted.push('aluminum');
      if (el.number === 16) accepted.push('sulphur');

      if (accepted.includes(guess)) {
        solvedSet.add(el.number);
        renderGrid();
        renderDetail();
        persist();
      } else if (msg) {
        msg.style.color = 'var(--error)';
        msg.textContent = `✕ Not quite — hint: starts with "${el.name.slice(0, 2)}..."`;
      }
    });
  }

  quizToggleBtn?.addEventListener('click', () => {
    quizMode = !quizMode;
    quizToggleBtn.textContent = quizMode ? 'Exit Quiz Mode' : 'Toggle Quiz Mode';
    quizToggleBtn.setAttribute('aria-pressed', quizMode ? 'true' : 'false');
    renderGrid();
    renderDetail();
    persist();
  });

  if (quizToggleBtn) {
    quizToggleBtn.textContent = quizMode ? 'Exit Quiz Mode' : 'Toggle Quiz Mode';
    quizToggleBtn.setAttribute('aria-pressed', quizMode ? 'true' : 'false');
  }
  if (scoreBadge) {
    scoreBadge.textContent = quizMode
      ? `Quiz Mode: ${solvedSet.size} / 20 named`
      : `Explored: ${exploredSet.size} / 20`;
  }

  renderGrid();
  renderDetail();
}

/* ==========================================================================
   Lesson 2 Interactive Engines:
   1. Reflection Prompt (Starter)
   2. Periodic Table Classification Map (Metals / Metalloids / Non-metals)
   3. Unknown Metal Detective Table + Guided Checklist
   4. Metal Poster Planner
/* Starter Reflection handled via shared assets/unit-app.js */

/* ==========================================================================
   Lesson 2 Interactive Engines:
   0. Build the Atom & Sea of Electrons Simulator (Protons, Neutrons, Stability, Release Electrons)
   1. Label the Atom Hotspots (1-5)
   2. Subatomic Particles Table (Select/Check)
   3. Electron Shell Builder (C, Ne, Ca with 2, 8, 8, 2 rule)
   4. Problem Set Validator (Numeric / Text with worked feedback)
   5. Rubric Keyword Explainer (Reusable for written justifications)
   ========================================================================== */

const STABLE_NEUTRONS_1_TO_20 = {
  1: [0, 1],
  2: [1, 2],
  3: [3, 4],
  4: [5],
  5: [5, 6],
  6: [6, 7],
  7: [7, 8],
  8: [8, 9, 10],
  9: [10],
  10: [10, 11, 12],
  11: [12],
  12: [12, 13, 14],
  13: [14],
  14: [14, 15, 16],
  15: [16],
  16: [16, 17, 18, 20],
  17: [18, 20],
  18: [18, 20, 22],
  19: [20, 22],
  20: [20, 22, 23, 24, 26, 28],
};

function getFirst20Shells(count) {
  const caps = [2, 8, 8, 2];
  const out = [0, 0, 0, 0];
  let left = Math.max(0, Math.min(20, count));
  for (let i = 0; i < caps.length; i += 1) {
    const take = Math.min(left, caps[i]);
    out[i] = take;
    left -= take;
  }
  return out;
}

export function initAtomSeaBuilder(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const svgEl = container.querySelector('#atom-sea-svg');
  const pCountEl = container.querySelector('[data-sea-count="p"]');
  const nCountEl = container.querySelector('[data-sea-count="n"]');
  const eCountEl = container.querySelector('[data-sea-count="e"]');
  const elementNameEl = container.querySelector('[data-sea-readout="element"]');
  const massEl = container.querySelector('[data-sea-readout="mass"]');
  const chargeEl = container.querySelector('[data-sea-readout="charge"]');
  const stabilityEl = container.querySelector('[data-sea-readout="stability"]');
  const stabilityNoteEl = container.querySelector('[data-sea-stability-note]');
  const releaseBtn = container.querySelector('[data-sea-release]');
  const returnSeaBtn = container.querySelector('[data-sea-return]');
  const resetBtn = container.querySelector('[data-sea-reset]');
  const eMinusBtn = container.querySelector('[data-sea-delta="e:-1"]');
  const ePlusBtn = container.querySelector('[data-sea-delta="e:1"]');
  const pMinusBtn = container.querySelector('[data-sea-delta="p:-1"]');
  const pPlusBtn = container.querySelector('[data-sea-delta="p:1"]');
  const nMinusBtn = container.querySelector('[data-sea-delta="n:-1"]');
  const nPlusBtn = container.querySelector('[data-sea-delta="n:1"]');
  const presetBtns = Array.from(container.querySelectorAll('[data-sea-preset]'));
  const statusBanner = container.querySelector('[data-sea-banner]');
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Build the Atom & Release Electrons';

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let protons = typeof saved.protons === 'number' ? saved.protons : 1;
  let neutrons = typeof saved.neutrons === 'number' ? saved.neutrons : 0;
  let electronsReleased = Boolean(saved.electronsReleased);
  let capturedElectrons = typeof saved.capturedElectrons === 'number' ? saved.capturedElectrons : 0;
  let hasReleasedOnce = Boolean(saved.hasReleasedOnce);

  let isAnimating = false;
  let animFrameId = null;
  let animState = null;

  const CX = 180;
  const CY = 196;
  const SHELL_RADII = [48, 74, 100, 126];

  // Precomputed sea electron positions drifting in the outer perimeter (outside Shell 4)
  const SEA_PARTICLES = Array.from({ length: 24 }, (_, idx) => {
    const angle = (Math.PI * 2 * idx) / 24 + (idx % 2 === 0 ? 0.08 : -0.06);
    const radius = idx % 3 === 0 ? 154 : idx % 3 === 1 ? 144 : 164;
    return {
      x: CX + radius * Math.cos(angle),
      y: CY + radius * Math.sin(angle),
      angle,
    };
  });

  function cancelAnimation() {
    if (animFrameId !== null) {
      window.cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    isAnimating = false;
    animState = null;
  }

  function getStabilityInfo(p, n) {
    if (p === 0) {
      return {
        isStable: false,
        label: 'No Nucleus Yet',
        note: 'Add at least 1 proton to create an atomic nucleus.',
      };
    }
    const stableList = STABLE_NEUTRONS_1_TO_20[p] || [];
    if (stableList.includes(n)) {
      return {
        isStable: true,
        label: '✓ Stable Nucleus',
        note:
          p === 1 && n === 0
            ? 'Hydrogen-1 has only 1 proton, so there is no proton–proton repulsion to overcome.'
            : 'Neutrons and the strong nuclear force balance out proton–proton electrostatic repulsion.',
      };
    }
    const minN = stableList[0] ?? p;
    const maxN = stableList[stableList.length - 1] ?? p;
    if (n < minN) {
      return {
        isStable: false,
        label: '⚠ Unstable (Too Few Neutrons)',
        note: `Proton–proton electrostatic repulsion is too strong with only ${n} neutron${n === 1 ? '' : 's'}. Add neutrons so the strong nuclear force can stabilize the nucleus.`,
      };
    }
    if (n > maxN) {
      return {
        isStable: false,
        label: '⚠ Unstable (Too Many Neutrons)',
        note: `This isotope has ${n} neutrons—too neutron-rich for long-term stability (radioactive).`,
      };
    }
    return {
      isStable: false,
      label: '⚠ Unstable Isotope',
      note: 'This proton–neutron combination is unstable and undergoes radioactive decay.',
    };
  }

  function persist() {
    const elObj = ELEMENTS.find((el) => el.number === protons);
    const nameStr = elObj ? `${elObj.name} (${elObj.symbol})` : 'None';
    const charge = protons - (electronsReleased ? capturedElectrons : 0);
    const chargeStr = charge > 0 ? `+${charge}` : `${charge}`;
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'atom-sea-builder',
        title: titleText,
        protons,
        neutrons,
        electronsReleased,
        capturedElectrons,
        hasReleasedOnce,
        answerSummary: `${nameStr}, Mass ${protons + neutrons}, Net Charge ${chargeStr}`,
        completed: hasReleasedOnce && protons >= 2,
      },
      totalActivities
    );
  }

  function renderNucleons(cx, cy) {
    const model = createNucleus(protons, neutrons);
    return nucleusSvg(model, { x: cx, y: cy, scale: Math.min(8, 31 / sceneRadius(model)) });
  }

  function buildAttractionTargets(count) {
    const shellCounts = getFirst20Shells(count);
    const targets = [];
    const usedSeaIndices = new Set();

    shellCounts.forEach((sCount, sIdx) => {
      const r = SHELL_RADII[sIdx];
      for (let k = 0; k < sCount; k += 1) {
        const angle = (Math.PI * 2 * k) / sCount - Math.PI / 2;
        const tx = CX + r * Math.cos(angle);
        const ty = CY + r * Math.sin(angle);

        // Pick closest unused sea electron so trajectories stay clean and non-crossing
        let bestIdx = 0;
        let bestDist = Infinity;
        SEA_PARTICLES.forEach((pt, idx) => {
          if (usedSeaIndices.has(idx)) return;
          const dx = pt.x - tx;
          const dy = pt.y - ty;
          const d = dx * dx + dy * dy;
          if (d < bestDist) {
            bestDist = d;
            bestIdx = idx;
          }
        });
        usedSeaIndices.add(bestIdx);
        const src = SEA_PARTICLES[bestIdx];
        targets.push({
          sx: src.x,
          sy: src.y,
          tx,
          ty,
          seaIdx: bestIdx,
          shellIdx: sIdx,
        });
      }
    });

    return targets;
  }

  function render(nowMs = performance.now()) {
    const elObj = ELEMENTS.find((el) => el.number === protons);
    const mass = protons + neutrons;
    const stab = getStabilityInfo(protons, neutrons);

    let launchedSeaIndices = new Set();
    let inFlightElectrons = [];
    let landedSlots = [];
    let activeCaptured = electronsReleased ? capturedElectrons : 0;

    if (isAnimating && animState) {
      const elapsed = Math.max(0, nowMs - animState.startTime);
      let landed = 0;
      animState.targets.forEach((item, idx) => {
        const startT = idx * animState.staggerMs;
        const endT = startT + animState.flightMs;
        if (elapsed >= startT) {
          launchedSeaIndices.add(item.seaIdx);
          if (elapsed >= endT) {
            landed += 1;
            landedSlots.push(item);
          } else {
            const rawU = (elapsed - startT) / animState.flightMs;
            const eased = 1 - Math.pow(1 - rawU, 3);
            const x = item.sx + (item.tx - item.sx) * eased;
            const y = item.sy + (item.ty - item.sy) * eased;
            inFlightElectrons.push({ x, y, tx: item.tx, ty: item.ty });
          }
        }
      });
      activeCaptured = landed;
      capturedElectrons = landed;
    }

    const netCharge = electronsReleased || isAnimating ? protons - activeCaptured : protons;
    const chargeStr = netCharge > 0 ? `+${netCharge}` : `${netCharge}`;

    if (pCountEl) pCountEl.textContent = `${protons}`;
    if (nCountEl) nCountEl.textContent = `${neutrons}`;
    if (eCountEl) eCountEl.textContent = electronsReleased || isAnimating ? `${activeCaptured}` : 'Sea';

    if (elementNameEl) {
      elementNameEl.textContent = elObj ? `${elObj.name} (${elObj.symbol}) · Z = ${elObj.number}` : 'No Element (0 protons)';
    }
    if (massEl) {
      massEl.textContent = `${mass} amu`;
    }
    if (chargeEl) {
      if (!electronsReleased && !isAnimating) {
        chargeEl.textContent = protons === 0 ? '0' : `+${protons} (Nucleus only)`;
      } else if (netCharge === 0) {
        chargeEl.textContent = '0 (Neutral Atom)';
      } else if (netCharge > 0) {
        chargeEl.innerHTML = `${chargeStr} (Net Positive — attracting e<sup>−</sup>)`;
      } else {
        chargeEl.textContent = `${chargeStr} (Negative Ion / Anion)`;
      }
    }
    if (stabilityEl) {
      stabilityEl.textContent = stab.label;
      stabilityEl.classList.toggle('is-stable', stab.isStable);
      stabilityEl.classList.toggle('is-unstable', !stab.isStable);
    }
    if (stabilityNoteEl) {
      stabilityNoteEl.textContent = stab.note;
    }

    if (releaseBtn) {
      releaseBtn.disabled = protons === 0 || isAnimating;
      releaseBtn.hidden = electronsReleased || isAnimating;
    }
    if (returnSeaBtn) {
      returnSeaBtn.hidden = !electronsReleased && !isAnimating;
    }
    if (pMinusBtn) pMinusBtn.disabled = isAnimating || protons <= 0;
    if (pPlusBtn) pPlusBtn.disabled = isAnimating || protons >= 20;
    if (nMinusBtn) nMinusBtn.disabled = isAnimating || neutrons <= 0;
    if (nPlusBtn) nPlusBtn.disabled = isAnimating || neutrons >= 28;
    presetBtns.forEach((btn) => {
      btn.disabled = isAnimating;
    });
    if (eMinusBtn) eMinusBtn.disabled = isAnimating || !electronsReleased || capturedElectrons <= 0;
    if (ePlusBtn) ePlusBtn.disabled = isAnimating || !electronsReleased || capturedElectrons >= 20;

    if (statusBanner) {
      if (protons === 0) {
        statusBanner.textContent = 'Add protons and neutrons to build a nucleus inside the sea of electrons.';
      } else if (isAnimating) {
        statusBanner.innerHTML = `Attracting electrons (${activeCaptured}/${protons})… Net charge is ${chargeStr} (&gt; 0), so positive nucleus keeps pulling e<sup>−</sup> from the sea.`;
      } else if (!electronsReleased) {
        statusBanner.textContent = `A sea of free electrons surrounds your +${protons} nucleus. Click "Release Electrons" to watch them get pulled in until net charge = 0.`;
      } else if (netCharge === 0) {
        statusBanner.innerHTML = `✓ Net Charge = 0! The atom is no longer net positive, so electrostatic attraction stops (${capturedElectrons} e<sup>−</sup> in shells; extra electrons remain in the sea).`;
      } else {
        statusBanner.innerHTML = `Ion Mode: ${protons} p<sup>+</sup> and ${capturedElectrons} e<sup>−</sup> gives a net charge of ${chargeStr}.`;
      }
    }

    if (svgEl) {
      let shellsSvg = '';
      let electronsSvg = '';
      let vectorsSvg = '';

      if (!electronsReleased && !isAnimating) {
        shellsSvg = `
          <circle cx="${CX}" cy="${CY}" r="136" fill="none" stroke="#93C5FD" stroke-width="1.8" stroke-dasharray="6 5" />
          <text x="${CX}" y="16" text-anchor="middle" fill="#0369A1" font-size="11.5" font-weight="700">Surrounding Sea of Free Electrons (e<tspan baseline-shift="super" font-size="72%">−</tspan>)</text>
        `;
        electronsSvg = SEA_PARTICLES.map(
          (pt, idx) => `
          <g class="sea-electron" style="--sea-delay: ${(idx % 6) * 0.25}s;">
            <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="6" fill="#0284C7" opacity="0.82" stroke="#FFFFFF" stroke-width="1.3" />
            <text x="${pt.x.toFixed(1)}" y="${(pt.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="8" font-weight="700">−</text>
          </g>`
        ).join('');
      } else if (isAnimating && animState) {
        // Guide shell rings for the target neutral atom
        const targetShellCounts = getFirst20Shells(protons);
        SHELL_RADII.forEach((r, sIdx) => {
          if (targetShellCounts[sIdx] > 0) {
            shellsSvg += `<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="#94A3B8" stroke-width="1.6" stroke-dasharray="4 4" />`;
          }
        });
        shellsSvg += `<text x="${CX}" y="16" text-anchor="middle" fill="#0369A1" font-size="11.5" font-weight="700">Attracting e<tspan baseline-shift="super" font-size="72%">−</tspan> into Shells · Net Charge: ${chargeStr}</text>`;

        // Unlaunched sea electrons remain in the outer sea
        SEA_PARTICLES.forEach((pt, idx) => {
          if (launchedSeaIndices.has(idx)) return;
          electronsSvg += `
            <g>
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="5.6" fill="#0284C7" opacity="0.65" stroke="#FFFFFF" stroke-width="1.2" />
              <text x="${pt.x.toFixed(1)}" y="${(pt.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="7.5" font-weight="700">−</text>
            </g>`;
        });

        // Landed electrons locked in shells
        landedSlots.forEach((slot) => {
          electronsSvg += `
            <g>
              <circle cx="${slot.tx.toFixed(1)}" cy="${slot.ty.toFixed(1)}" r="6.6" fill="#0284C7" stroke="#FFFFFF" stroke-width="1.5" />
              <text x="${slot.tx.toFixed(1)}" y="${(slot.ty + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="8.8" font-weight="700">−</text>
            </g>`;
        });

        // In-flight attracted electrons with electrostatic pull line toward nucleus
        inFlightElectrons.forEach((fly) => {
          const dx = CX - fly.x;
          const dy = CY - fly.y;
          const dist = Math.hypot(dx, dy) || 1;
          const stopDist = Math.max(0, dist - 34);
          const ax = fly.x + (dx / dist) * stopDist;
          const ay = fly.y + (dy / dist) * stopDist;
          vectorsSvg += `<line x1="${fly.x.toFixed(1)}" y1="${fly.y.toFixed(1)}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="#38BDF8" stroke-width="1.8" stroke-dasharray="3 3" opacity="0.9" />`;
          electronsSvg += `
            <g>
              <circle cx="${fly.x.toFixed(1)}" cy="${fly.y.toFixed(1)}" r="9.5" fill="#38BDF8" opacity="0.28" />
              <circle cx="${fly.x.toFixed(1)}" cy="${fly.y.toFixed(1)}" r="6.8" fill="#0284C7" stroke="#FFFFFF" stroke-width="1.6" />
              <text x="${fly.x.toFixed(1)}" y="${(fly.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="9" font-weight="700">−</text>
            </g>`;
        });
      } else {
        // Post-release settled shells (+ excess sea electrons softly outside when neutral/anion)
        const shellCounts = getFirst20Shells(capturedElectrons);
        SHELL_RADII.forEach((r, sIdx) => {
          const count = shellCounts[sIdx];
          if (count > 0 || (sIdx === 0 && capturedElectrons === 0)) {
            shellsSvg += `<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="#64748B" stroke-width="1.8" />`;
          }
          for (let k = 0; k < count; k += 1) {
            const angle = (Math.PI * 2 * k) / count - Math.PI / 2;
            const ex = CX + r * Math.cos(angle);
            const ey = CY + r * Math.sin(angle);
            electronsSvg += `
              <g>
                <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="6.6" fill="#0284C7" stroke="#FFFFFF" stroke-width="1.5" />
                <text x="${ex.toFixed(1)}" y="${(ey + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="8.8" font-weight="700">−</text>
              </g>`;
          }
        });

        // Show unattracted excess sea electrons faintly outside once neutral
        const settledUsed = new Set(buildAttractionTargets(capturedElectrons).map((t) => t.seaIdx));
        SEA_PARTICLES.forEach((pt, idx) => {
          if (settledUsed.has(idx)) return;
          electronsSvg += `
            <g class="sea-electron" style="--sea-delay: ${(idx % 6) * 0.25}s;" opacity="0.32">
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="5.2" fill="#0284C7" stroke="#FFFFFF" stroke-width="1" />
              <text x="${pt.x.toFixed(1)}" y="${(pt.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="7" font-weight="700">−</text>
            </g>`;
        });

        const captionText =
          netCharge === 0
            ? `Neutral (${capturedElectrons} e<tspan baseline-shift="super" font-size="72%">−</tspan> bound) · Remaining sea e<tspan baseline-shift="super" font-size="72%">−</tspan> unattracted`
            : `Captured Electrons in Shells (${capturedElectrons} e<tspan baseline-shift="super" font-size="72%">−</tspan> · Net ${chargeStr})`;
        shellsSvg += `<text x="${CX}" y="16" text-anchor="middle" fill="${netCharge === 0 ? '#047857' : '#0369A1'}" font-size="11.2" font-weight="700">${captionText}</text>`;
      }

      svgEl.innerHTML = `
        ${shellsSvg}
        ${vectorsSvg}
        <circle cx="${CX}" cy="${CY}" r="32" fill="${stab.isStable || protons === 0 ? '#FEF2F2' : '#FFFBEB'}" stroke="${stab.isStable ? '#10B981' : '#F59E0B'}" stroke-width="2" />
        ${renderNucleons(CX, CY)}
        ${electronsSvg}
      `;
    }
  }

  function startAttractionAnimation() {
    if (protons <= 0) return;
    cancelAnimation();

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      electronsReleased = true;
      capturedElectrons = protons;
      hasReleasedOnce = true;
      render();
      persist();
      return;
    }

    const targets = buildAttractionTargets(protons);
    const staggerMs = protons <= 4 ? 260 : protons <= 10 ? 180 : 120;
    const flightMs = 420;
    const totalDuration = Math.max(0, (targets.length - 1) * staggerMs + flightMs);

    isAnimating = true;
    electronsReleased = true;
    capturedElectrons = 0;
    hasReleasedOnce = true;

    const startTime = performance.now();
    animState = { startTime, staggerMs, flightMs, targets };

    function tick(now) {
      if (!isAnimating || !animState) return;
      render(now);
      if (now - startTime < totalDuration) {
        animFrameId = window.requestAnimationFrame(tick);
      } else {
        isAnimating = false;
        animFrameId = null;
        animState = null;
        capturedElectrons = protons;
        render(now);
        persist();
      }
    }

    render(startTime);
    animFrameId = window.requestAnimationFrame(tick);
  }

  container.querySelectorAll('[data-sea-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isAnimating) return;
      const [kind, deltaStr] = (btn.dataset.seaDelta || '').split(':');
      const delta = Number.parseInt(deltaStr, 10);
      if (kind === 'p') {
        const next = Math.max(0, Math.min(20, protons + delta));
        if (next !== protons) {
          protons = next;
          electronsReleased = false;
          capturedElectrons = 0;
        }
      } else if (kind === 'n') {
        const next = Math.max(0, Math.min(28, neutrons + delta));
        if (next !== neutrons) {
          neutrons = next;
        }
      } else if (kind === 'e' && electronsReleased) {
        const next = Math.max(0, Math.min(20, capturedElectrons + delta));
        if (next !== capturedElectrons) {
          capturedElectrons = next;
        }
      }
      render();
      persist();
    });
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      cancelAnimation();
      const [pStr, nStr] = (btn.dataset.seaPreset || '1:0').split(':');
      protons = Number.parseInt(pStr, 10);
      neutrons = Number.parseInt(nStr, 10);
      electronsReleased = false;
      capturedElectrons = 0;
      render();
      persist();
    });
  });

  releaseBtn?.addEventListener('click', () => {
    startAttractionAnimation();
  });

  returnSeaBtn?.addEventListener('click', () => {
    cancelAnimation();
    electronsReleased = false;
    capturedElectrons = 0;
    render();
    persist();
  });

  resetBtn?.addEventListener('click', () => {
    cancelAnimation();
    protons = 1;
    neutrons = 0;
    electronsReleased = false;
    capturedElectrons = 0;
    render();
    persist();
  });

  render();
}

/* ==========================================================================
   Lesson 2 Interactive Engines:
   1. Label the Atom Hotspots (1-5)
   2. Subatomic Particles Table (Select/Check)
   3. Electron Shell Builder (C, Ne, Ca with 2, 8, 8, 2 rule)
   4. Problem Set Validator (Numeric / Text with worked feedback)
   5. Rubric Keyword Explainer (Reusable for written justifications)
   ========================================================================== */

export function initShellBuilder(container, lessonId, totalActivities) {
  const activityId = container.dataset.activityId;
  const tabBtns = Array.from(container.querySelectorAll('[data-shell-target]'));
  const svgEl = container.querySelector('#shell-builder-svg');
  const readoutEl = container.querySelector('#shell-live-readout');
  const checkBtn = container.querySelector('[data-shell-check]');
  const clearBtn = container.querySelector('[data-shell-clear]');
  const autofillBtn = container.querySelector('[data-shell-autofill]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const isProjection = Boolean(container.closest('[data-projection-deck="true"]'));
  const titleText =
    container.querySelector('.activity-title')?.textContent?.trim() || 'Electron Shell Builder';

  const TARGETS = {
    C: { symbol: 'C', name: 'Carbon', protons: 6, neutrons: 6, expected: [2, 4, 0, 0] },
    Ne: { symbol: 'Ne', name: 'Neon', protons: 10, neutrons: 10, expected: [2, 8, 0, 0] },
    Ca: { symbol: 'Ca', name: 'Calcium', protons: 20, neutrons: 20, expected: [2, 8, 8, 2] },
  };
  const MAX_CAPS = [2, 8, 8, 2];
  const SHELL_RADII = [46, 74, 102, 130];

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let activeKey = saved.activeKey && TARGETS[saved.activeKey] ? saved.activeKey : 'C';
  const configs = {
    C: Array.isArray(saved.configs?.C) ? [...saved.configs.C] : [0, 0, 0, 0],
    Ne: Array.isArray(saved.configs?.Ne) ? [...saved.configs.Ne] : [0, 0, 0, 0],
    Ca: Array.isArray(saved.configs?.Ca) ? [...saved.configs.Ca] : [0, 0, 0, 0],
  };
  const solvedSet = new Set(Array.isArray(saved.solved) ? saved.solved : []);

  function formatArrangement(arr) {
    let lastNonZero = -1;
    for (let i = arr.length - 1; i >= 0; i -= 1) {
      if (arr[i] > 0) {
        lastNonZero = i;
        break;
      }
    }
    if (lastNonZero === -1) return '0';
    return arr.slice(0, lastNonZero + 1).join(', ');
  }

  function persist() {
    const allSolved = Object.keys(TARGETS).every((k) => solvedSet.has(k));
    const summary = Object.keys(TARGETS)
      .map((k) => `${k}: [${formatArrangement(configs[k])}]${solvedSet.has(k) ? ' ✓' : ''}`)
      .join(' | ');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'shell-builder',
        title: titleText,
        activeKey,
        configs,
        solved: isProjection ? [] : Array.from(solvedSet),
        answerSummary: summary,
        completed: isProjection ? false : allSolved,
      },
      totalActivities
    );
  }

  function addElectron(shellIdx, delta) {
    const arr = configs[activeKey];
    const next = arr[shellIdx] + delta;
    if (next < 0 || next > MAX_CAPS[shellIdx]) return;
    arr[shellIdx] = next;
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    render();
    persist();
  }

  function render() {
    const target = TARGETS[activeKey];
    const arr = configs[activeKey];
    const totalPlaced = arr.reduce((a, b) => a + b, 0);

    tabBtns.forEach((btn) => {
      const key = btn.dataset.shellTarget;
      btn.classList.toggle('is-active', key === activeKey);
      btn.classList.toggle('is-done', !isProjection && solvedSet.has(key));
      btn.setAttribute('aria-pressed', key === activeKey ? 'true' : 'false');
    });

    for (let i = 0; i < 4; i += 1) {
      const countEl = container.querySelector(`[data-shell-count="${i}"]`);
      if (countEl) countEl.textContent = `${arr[i]}`;
      const minusBtn = container.querySelector(`[data-shell-delta="${i}:-1"]`);
      const plusBtn = container.querySelector(`[data-shell-delta="${i}:1"]`);
      if (minusBtn) minusBtn.disabled = arr[i] <= 0;
      if (plusBtn) plusBtn.disabled = arr[i] >= MAX_CAPS[i];
    }

    if (readoutEl) {
      readoutEl.innerHTML = `
        <strong>${target.name} (${target.symbol})</strong> · Target:
        <span class="tabular-nums">${target.protons} e<sup>−</sup></span> · Placed:
        <span class="tabular-nums">${totalPlaced}</span> · Arrangement:
        <span class="tabular-nums">[${formatArrangement(arr)}]</span>
      `;
    }

    if (svgEl) {
      const cx = 150;
      const cy = 150;
      let ringsSvg = '';
      let electronsSvg = '';

      SHELL_RADII.forEach((r, sIdx) => {
        ringsSvg += `
          <circle
            class="shell-ring-hit"
            data-ring-click="${sIdx}"
            cx="${cx}"
            cy="${cy}"
            r="${r}"
            fill="none"
            stroke="#94A3B8"
            stroke-width="1.8"
            stroke-dasharray="${arr[sIdx] > 0 ? 'none' : '4 4'}"
          />
        `;
        const count = arr[sIdx];
        for (let k = 0; k < count; k += 1) {
          const angle = (Math.PI * 2 * k) / count - Math.PI / 2;
          const ex = cx + r * Math.cos(angle);
          const ey = cy + r * Math.sin(angle);
          electronsSvg += `<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="5.5" fill="#0284C7" stroke="#FFFFFF" stroke-width="1.5" />`;
        }
      });

      svgEl.innerHTML = `
        ${ringsSvg}
        <circle cx="${cx}" cy="${cy}" r="22" fill="#FEF2F2" stroke="#C93336" stroke-width="2.2" />
        <text x="${cx}" y="${cy - 3}" text-anchor="middle" fill="#0F172A" font-family="IBM Plex Mono, monospace" font-weight="700" font-size="11">${target.protons}p<tspan baseline-shift="super" font-size="72%">+</tspan></text>
        <text x="${cx}" y="${cy + 10}" text-anchor="middle" fill="#475569" font-family="IBM Plex Mono, monospace" font-weight="600" font-size="10">${target.neutrons}n<tspan baseline-shift="super" font-size="72%">0</tspan></text>
        ${electronsSvg}
      `;

      svgEl.querySelectorAll('[data-ring-click]').forEach((ring) => {
        ring.addEventListener('click', () => {
          const idx = Number.parseInt(ring.dataset.ringClick || '0', 10);
          addElectron(idx, 1);
        });
      });
    }
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeKey = btn.dataset.shellTarget || 'C';
      if (feedbackEl) {
        feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
        feedbackEl.textContent = '';
      }
      render();
      persist();
    });
  });

  container.querySelectorAll('[data-shell-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [idxStr, deltaStr] = (btn.dataset.shellDelta || '0:0').split(':');
      addElectron(Number.parseInt(idxStr, 10), Number.parseInt(deltaStr, 10));
    });
  });

  checkBtn?.addEventListener('click', () => {
    const target = TARGETS[activeKey];
    const arr = configs[activeKey];
    const isMatch = target.expected.every((val, i) => val === arr[i]);
    const total = arr.reduce((a, b) => a + b, 0);

    if (isMatch) {
      solvedSet.add(activeKey);
    }

    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', isMatch);
      feedbackEl.classList.toggle('is-error', !isMatch);
      if (isMatch) {
        const extra =
          activeKey === 'Ca'
            ? ' Notice Shell 4 starts filling after Shell 3 reaches 8 (2, 8, 8, 2)!'
            : '';
        feedbackEl.textContent = `✓ Correct! ${target.name} (${target.symbol}) has arrangement [${formatArrangement(target.expected)}].${extra} (${solvedSet.size}/3 elements completed)`;
      } else if (total !== target.protons) {
        feedbackEl.textContent = `✕ Neutral ${target.name} needs ${target.protons} electrons total (currently ${total}). Fill inner shells completely first (2, 8, 8, 2).`;
      } else {
        feedbackEl.textContent =
          '✕ Fill from the inside out using the 2, 8, 8, 2 pattern (2 in Shell 1, 8 in Shell 2, 8 in Shell 3, 2 in Shell 4).';
      }
    }

    render();
    persist();
  });

  clearBtn?.addEventListener('click', () => {
    configs[activeKey] = [0, 0, 0, 0];
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    render();
    persist();
  });

  autofillBtn?.addEventListener('click', () => {
    const target = TARGETS[activeKey];
    configs[activeKey] = [...target.expected];
    if (!isProjection) solvedSet.add(activeKey);
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible', 'is-success');
      feedbackEl.classList.remove('is-error');
      feedbackEl.textContent = isProjection
        ? `${target.name} (${target.symbol}): [${formatArrangement(target.expected)}].`
        : `✓ ${target.name} (${target.symbol}) filled: [${formatArrangement(target.expected)}].`;
    }
    render();
    persist();
  });

  render();
}

/* ==========================================================================
   Stage 3 Initializers (Lesson 3 & Lesson 4)
   ========================================================================== */

const slideAdvanceHandlers = new WeakMap();
const slideRetreatHandlers = new WeakMap();

/* ==========================================================================
   Interactive Curve of Binding Energy Explorer (Teacher Pointer Inspection)
   ========================================================================== */

const BINDING_CURVE_NUCLIDES = [
  { id: 'H-1', label: 'H-1 (Proton)', a: 1, meV: 0.0, x: 57.6, y: 220.0, region: 'fusion', regionText: 'Fusion Side · Climbs steeply uphill' },
  { id: 'H-2', label: 'H-2 (Deuterium)', a: 2, meV: 1.11, x: 59.3, y: 197.2, region: 'fusion', regionText: 'Fusion Side · Climbs steeply uphill' },
  { id: 'He-4', label: 'He-4 (Helium-4)', a: 4, meV: 7.07, x: 62.5, y: 74.9, region: 'fusion', regionText: 'Fusion Spike · Extra-tight nuclear shell' },
  { id: 'Li-7', label: 'Li-7 (Lithium-7)', a: 7, meV: 5.61, x: 67.4, y: 104.8, region: 'fusion', regionText: 'Fusion Side · Climbs uphill toward Fe-56' },
  { id: 'C-12', label: 'C-12 (Carbon-12)', a: 12, meV: 7.68, x: 75.6, y: 62.4, region: 'fusion', regionText: 'Fusion Side · Formed inside giant stars' },
  { id: 'O-16', label: 'O-16 (Oxygen-16)', a: 16, meV: 7.98, x: 82.1, y: 56.2, region: 'fusion', regionText: 'Fusion Side · Climbs uphill toward Fe-56' },
  { id: 'Fe-56', label: 'Fe-56 (Iron-56)', a: 56, meV: 8.79, x: 147.5, y: 39.6, region: 'peak', regionText: 'Peak Stability · No net fusion or fission energy' },
  { id: 'Kr-92', label: 'Kr-92 (Krypton-92)', a: 92, meV: 8.51, x: 206.3, y: 45.3, region: 'fission', regionText: 'Fission Daughter · Tighter than U-235' },
  { id: 'Ba-141', label: 'Ba-141 (Barium-141)', a: 141, meV: 8.34, x: 286.3, y: 48.8, region: 'fission', regionText: 'Fission Daughter · Tighter than U-235' },
  { id: 'Au-197', label: 'Au-197 (Gold-197)', a: 197, meV: 7.92, x: 377.8, y: 57.4, region: 'fission', regionText: 'Heavy Nucleus · Forged in supernovae/mergers' },
  { id: 'U-235', label: 'U-235 (Uranium-235)', a: 235, meV: 7.59, x: 439.9, y: 64.2, region: 'fission', regionText: 'Fission Side · Splits left & uphill toward Fe-56' },
];

const REGION_ACCENTS = {
  fusion: '#c93336',
  peak: '#047857',
  fission: '#0284c7',
};

export function initBindingCurveExplorer(panel) {
  const svg = panel?.querySelector('.binding-curve-svg');
  if (!svg) return;

  const nuclideOut = panel.querySelector('[data-bc-nuclide]');
  const energyOut = panel.querySelector('[data-bc-energy]');
  const regionOut = panel.querySelector('[data-bc-region]');
  const crosshair = svg.querySelector('[data-bc-crosshair]');
  const hGuide = svg.querySelector('[data-bc-hguide]');
  const activeRing = svg.querySelector('[data-bc-ring]');
  const activeDot = svg.querySelector('[data-bc-active-dot]');
  const calloutGroup = svg.querySelector('[data-bc-callout]');
  const calloutRect = svg.querySelector('[data-bc-callout-bg]');
  const calloutText = svg.querySelector('[data-bc-callout-text]');
  const hitDots = Array.from(svg.querySelectorAll('[data-bc-node]'));
  const presetBtns = Array.from(panel.querySelectorAll('[data-bc-select]'));

  let activeId = 'Fe-56';

  function selectNuclide(id) {
    const node = BINDING_CURVE_NUCLIDES.find((item) => item.id === id) || BINDING_CURVE_NUCLIDES[6];
    activeId = node.id;
    const color = REGION_ACCENTS[node.region] || '#0f172a';

    if (nuclideOut) nuclideOut.textContent = `${node.label} · A = ${node.a}`;
    if (energyOut) energyOut.textContent = `${node.meV.toFixed(2)} MeV/nucleon`;
    if (regionOut) {
      regionOut.textContent = node.regionText;
      regionOut.dataset.region = node.region;
    }

    if (crosshair) {
      crosshair.setAttribute('x1', String(node.x));
      crosshair.setAttribute('x2', String(node.x));
      crosshair.setAttribute('stroke', color);
    }
    if (hGuide) {
      hGuide.setAttribute('y1', String(node.y));
      hGuide.setAttribute('y2', String(node.y));
      hGuide.setAttribute('x2', String(node.x));
      hGuide.setAttribute('stroke', color);
    }
    if (activeRing) {
      activeRing.setAttribute('cx', String(node.x));
      activeRing.setAttribute('cy', String(node.y));
      activeRing.setAttribute('stroke', color);
    }
    if (activeDot) {
      activeDot.setAttribute('cx', String(node.x));
      activeDot.setAttribute('cy', String(node.y));
      activeDot.setAttribute('fill', color);
    }

    if (calloutGroup && calloutRect && calloutText) {
      const label = `${node.id} · ${node.meV.toFixed(2)} MeV`;
      calloutText.textContent = label;
      const boxW = Math.max(92, label.length * 5.8 + 14);
      const boxH = 20;
      const cx = Math.min(Math.max(node.x - boxW / 2, 62), 454 - boxW);
      const cy = node.y < 64 ? node.y + 12 : node.y - 30;
      calloutRect.setAttribute('x', cx.toFixed(1));
      calloutRect.setAttribute('y', cy.toFixed(1));
      calloutRect.setAttribute('width', boxW.toFixed(1));
      calloutRect.setAttribute('height', String(boxH));
      calloutRect.setAttribute('stroke', color);
      calloutText.setAttribute('x', (cx + boxW / 2).toFixed(1));
      calloutText.setAttribute('y', (cy + 13.5).toFixed(1));
      calloutText.setAttribute('fill', color);
    }

    hitDots.forEach((dot) => {
      const isSelected = dot.dataset.bcNode === node.id;
      dot.setAttribute('r', isSelected ? '5.5' : '4');
      dot.setAttribute('opacity', isSelected ? '1' : '0.82');
    });

    presetBtns.forEach((btn) => {
      const isSelected = btn.dataset.bcSelect === node.id;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    });
  }

  function findClosestNode(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const px = ((clientX - rect.left) / rect.width) * 480;
    const py = ((clientY - rect.top) / rect.height) * 265;

    let best = null;
    let bestScore = Infinity;
    for (const node of BINDING_CURVE_NUCLIDES) {
      const score =
        px < 76
          ? Math.hypot((px - node.x) * 1.4, py - node.y)
          : Math.abs(px - node.x);
      if (score < bestScore) {
        bestScore = score;
        best = node;
      }
    }
    return best;
  }

  svg.addEventListener('pointermove', (e) => {
    const best = findClosestNode(e.clientX, e.clientY);
    if (best && best.id !== activeId) {
      selectNuclide(best.id);
    }
  });

  svg.addEventListener('pointerdown', (e) => {
    const best = findClosestNode(e.clientX, e.clientY);
    if (best) selectNuclide(best.id);
  });

  hitDots.forEach((dot) => {
    dot.addEventListener('focus', () => selectNuclide(dot.dataset.bcNode));
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      selectNuclide(dot.dataset.bcNode);
    });
    dot.addEventListener('keydown', (e) => {
      const idx = BINDING_CURVE_NUCLIDES.findIndex((item) => item.id === activeId);
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        const next = BINDING_CURVE_NUCLIDES[Math.min(BINDING_CURVE_NUCLIDES.length - 1, idx + 1)];
        selectNuclide(next.id);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        const prev = BINDING_CURVE_NUCLIDES[Math.max(0, idx - 1)];
        selectNuclide(prev.id);
      }
    });
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => selectNuclide(btn.dataset.bcSelect));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.stopPropagation();
      }
    });
  });

  selectNuclide(activeId);
}

/* ==========================================================================
   Chemistry Unit Bootstrapping (Delegates Shared Core to assets/unit-app.js)
   ========================================================================== */

const optionalActivityTypes = ['classify', 'table', 'particle-match', 'symbol-speller', 'symbol-quiz', 'pt-class-map', 'detective', 'metal-poster', 'atom-label', 'subatomic-table', 'problem-set', 'rubric-explain', 'multi-quiz', 'trend-visualizer', 'trend-challenge'];

const chemistryActivityHandlers = new Map(Object.entries({
  'first20': initFirst20Explorer,
  'atom-sea-builder': initAtomSeaBuilder,
  'shell-builder': initShellBuilder,
}));

const cosmicActivityExports = new Map(Object.entries({
  'cosmic-timeline': 'initCosmicTimeline',
  'fusion-box': 'initFusionBox',
  'star-layers': 'initStarLayers',
  'extreme-conditions': 'initExtremeConditions',
  'origins-periodic-table': 'initOriginsPeriodicTable',
  'abundance-chart': 'initAbundanceChart',
  'nuclear-stability': 'initNuclearStability',
  'earth-crust': 'initEarthCrustComparison',
}));

export function initSlideshow(lessonId) {
  startPresenter(lessonId, { loadProgress, saveProgress, getLessonState, ensurePeriodicTableModal, slideAdvanceHandlers, slideRetreatHandlers });
}

export async function initUnitApp() {
  await bootstrapUnitApp({
    activityIdsByLesson: LESSON_ACTIVITY_IDS,
    extraActivityHandlers: chemistryActivityHandlers,
    slideAdvanceHandlers,
    slideRetreatHandlers,
    contextExtras: { ELEMENTS },
    ensurePeriodicTableModal,
    ensureAiGuideModal,
    async prepareDynamicHandlers({ activityEls, handlers, context }) {
      if (activityEls.some((el) => cosmicActivityExports.has(el.dataset.activity))) {
        try {
          const [simulations, scenes] = await Promise.all([
            import('./lesson-3-sims.js'),
            import('./cosmic-scenes.js'),
          ]);
          context.createCosmicScenes = scenes.createCosmicScenes;
          cosmicActivityExports.forEach((name, type) => handlers.set(type, simulations[name]));
        } catch (error) {
          console.error('Could not load Lesson 3 activities', error);
        }
      }
      const lesson6ActivityTypes = new Set(['bond-predictor', 'formula-counter', 'formula-fixer', 'bonding-synthesis']);
      if (activityEls.some((el) => lesson6ActivityTypes.has(el.dataset.activity))) {
        try {
          const {
            initBondPredictor,
            initFormulaCounter,
            initFormulaFixer,
            initBondingSynthesis,
          } = await import('./chemical-bonding-activities.js');
          handlers.set('bond-predictor', initBondPredictor);
          handlers.set('formula-counter', initFormulaCounter);
          handlers.set('formula-fixer', initFormulaFixer);
          handlers.set('bonding-synthesis', initBondingSynthesis);
        } catch (error) {
          console.error('Could not load Lesson 6 activities', error);
        }
      }
    },
    async afterActivitiesInit({ context }) {
      document.querySelectorAll('[data-teacher-demo="first20"]').forEach((el) => {
        initFirst20Explorer(el, null, 0);
      });

      const l6PeriodicEls = Array.from(document.querySelectorAll('[data-l6-periodic-table]'));
      if (l6PeriodicEls.length > 0) {
        try {
          const { initBondingPeriodicTable } = await import('./chemical-bonding-activities.js');
          l6PeriodicEls.forEach((el) => initBondingPeriodicTable(el, ELEMENTS));
        } catch (error) {
          console.error('Could not load Lesson 6 Periodic Table widget', error);
        }
      }

      document.querySelectorAll('[data-pending-sim]').forEach((el) => {
        const handler = context ? initUnitApp : null;
        void handler;
      });

      document.querySelectorAll('[data-binding-curve-explorer]').forEach((el) => {
        initBindingCurveExplorer(el);
      });
    },
    loadOptionalActivities({ activityEls, context, lessonId, totalActivities }) {
      const optionalEls = activityEls.filter((el) => optionalActivityTypes.includes(el.dataset.activity));
      if (optionalEls.length) {
        import('./optional-activities.js').then(({ createOptionalActivityHandlers }) => {
          const optional = createOptionalActivityHandlers(context);
          for (const el of optionalEls) optional[el.dataset.activity](el, lessonId, totalActivities);
        }).catch((error) => console.error('Could not load optional activities', error));
      }
    },
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initUnitApp);
} else {
  initUnitApp();
}

window.UnitApp = {
  LESSONS,
  ELEMENTS,
  loadProgress,
  clearProgress,
  updateLessonProgressBar,
  renderUnitHubCards,
};
