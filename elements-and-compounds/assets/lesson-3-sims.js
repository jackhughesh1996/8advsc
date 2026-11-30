/**
 * Lesson 3 Interactive Simulations & Explorers
 * Chronological Cosmic Origins, Coulomb-Barrier Fusion Box, Star-to-Atom Layers,
 * Lodders (2025) Abundance Explorer + Alpha Ladder, Nuclear Stability, and Earth's Crust Comparison.
 */

import { SOLAR_ABUNDANCES } from './solar-abundances.js';

/**
 * Assign proton slots on a set of 2D nucleon coordinates to maximize separation
 * between protons (minimizing electrostatic repulsion) so neutrons sit between them.
 */
function assignProtonSlots(coords, pCount) {
  const n = coords.length;
  const isP = new Array(n).fill(false);
  if (pCount <= 0) return isP;
  if (pCount >= n) return isP.fill(true);

  const chosen = [0];
  isP[0] = true;
  while (chosen.length < pCount) {
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < n; i += 1) {
      if (isP[i]) continue;
      let energy = 0;
      for (const j of chosen) {
        const dx = coords[i].x - coords[j].x;
        const dy = coords[i].y - coords[j].y;
        const d2 = dx * dx + dy * dy || 1e-4;
        energy += 1 / (d2 * d2 * d2);
      }
      if (energy < bestScore) {
        bestScore = energy;
        bestIdx = i;
      }
    }
    isP[bestIdx] = true;
    chosen.push(bestIdx);
  }

  let improved = true;
  let guard = 0;
  while (improved && guard < 200) {
    guard += 1;
    improved = false;
    for (let i = 0; i < n; i += 1) {
      if (!isP[i]) continue;
      for (let j = 0; j < n; j += 1) {
        if (isP[j]) continue;
        let curE = 0;
        let newE = 0;
        for (let k = 0; k < n; k += 1) {
          if (!isP[k] || k === i) continue;
          const dxi = coords[i].x - coords[k].x;
          const dyi = coords[i].y - coords[k].y;
          const dxj = coords[j].x - coords[k].x;
          const dyj = coords[j].y - coords[k].y;
          const di2 = dxi * dxi + dyi * dyi || 1e-4;
          const dj2 = dxj * dxj + dyj * dyj || 1e-4;
          curE += 1 / (di2 * di2 * di2);
          newE += 1 / (dj2 * dj2 * dj2);
        }
        if (newE < curE - 1e-9) {
          isP[i] = false;
          isP[j] = true;
          improved = true;
          break;
        }
      }
    }
  }
  return isP;
}

/* ==========================================================================
   1. Slide 02: Chronological Cosmic Origins & Changing Proportions
   ========================================================================== */

export function initCosmicTimeline(container, lessonId, totalActivities, ctx) {
  const {
    getLessonState,
    setActivityResult,
    slideAdvanceHandlers,
    slideRetreatHandlers,
    createCosmicScenes,
    escapeHtml,
  } = ctx;

  const activityId = container.dataset.activityId;
  const tabBtns = Array.from(container.querySelectorAll('[data-cosmic-stage]'));
  const svg = container.querySelector('#cosmic-timeline-svg');
  const canvas = container.querySelector('#cosmic-scene');
  const viewer = createCosmicScenes(canvas);
  const viewControls = container.querySelector('[data-cosmic-view-controls]');
  const badge = container.querySelector('[data-cosmic-badge]');
  const title = container.querySelector('[data-cosmic-title]');
  const explanation = container.querySelector('[data-cosmic-explanation]');
  const question = container.querySelector('[data-cosmic-question]');
  const backBtn = container.querySelector('[data-cosmic-back]');
  const revealBtn = container.querySelector('[data-cosmic-reveal]');
  const progressBadge = container.querySelector('[data-cosmic-visited]');
  const stepCounter = container.querySelector('[data-cosmic-step-counter]');
  const propLabel = container.querySelector('[data-cosmic-prop-label]');
  const propBar = container.querySelector('[data-cosmic-prop-bar]');
  const propLegend = container.querySelector('[data-cosmic-prop-legend]');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Cosmic Origins Timeline';

  viewControls?.querySelectorAll('[data-cosmic-rotate]').forEach((button) => {
    button.addEventListener('click', () => viewer?.rotate(Number(button.dataset.cosmicRotate) * 0.19));
  });
  viewControls?.querySelector('[data-cosmic-reset-view]')?.addEventListener('click', () => viewer?.resetView());

  function nucleus(x, y, protons, neutrons, label, details, motion = '') {
    const count = protons + neutrons;
    const columns = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / columns);
    const slots = Array.from({ length: count }, (_, i) => {
      const row = Math.floor(i / columns);
      const col = i % columns;
      const rowLength = Math.min(columns, count - row * columns);
      return {
        cx: (col - (rowLength - 1) / 2) * 14,
        cy: (row - (rows - 1) / 2) * 14,
        parity: (row + col) % 2,
      };
    });
    const coords = slots.map((s) => ({ x: s.cx, y: s.cy }));
    const evenCount = slots.filter((s) => s.parity === 0).length;
    const oddCount = count - evenCount;
    let isProtonArr;
    if (evenCount >= protons && oddCount >= neutrons) {
      let placed = 0;
      isProtonArr = slots.map((s) => {
        if (s.parity === 0 && placed < protons) {
          placed += 1;
          return true;
        }
        return false;
      });
    } else if (oddCount >= protons && evenCount >= neutrons) {
      let placed = 0;
      isProtonArr = slots.map((s) => {
        if (s.parity === 1 && placed < protons) {
          placed += 1;
          return true;
        }
        return false;
      });
    } else {
      isProtonArr = assignProtonSlots(coords, protons);
    }

    const dots = slots
      .map((s, i) => {
        const isProton = isProtonArr[i];
        return `<circle cx="${s.cx}" cy="${s.cy}" r="7" fill="${isProton ? '#DC2626' : '#64748B'}" stroke="#FFFFFF" stroke-width="1.2" />
        ${isProton ? `<text class="cosmic-proton-mark" x="${s.cx}" y="${s.cy + 4}">+</text>` : ''}`;
      })
      .join('');
    return `<g transform="translate(${x} ${y})">
      <g class="${motion}">${dots}</g>
      <text y="50">${label}</text>
      <text class="cosmic-svg-detail" y="70">${details}</text>
    </g>`;
  }

  function reaction(inputs, product, isFusion) {
    const combining = product && isFusion ? 'cosmic-fusion-input' : '';
    return `<g class="cosmic-svg-label">
      ${inputs.map(([x, ...model]) => nucleus(x, 74, ...model, combining)).join('')}
      <text x="317" y="80" font-size="24">→</text>
      ${
        product
          ? nucleus(414, 74, ...product, isFusion ? 'cosmic-fusion-product' : '')
          : '<text x="414" y="85" font-size="32">?</text><text x="414" y="125">Product</text>'
      }
    </g>`;
  }

  const helium = [2, 2, 'Helium-4', '2 protons'];
  const carbon = [6, 6, 'Carbon-12', '6 protons'];
  const oxygen = [8, 8, 'Oxygen-16', '8 protons'];
  const threeHelium = [48, 142, 236].map((x) => [x, ...helium]);
  const carbonAndHelium = [[72, ...carbon], [211, ...helium]];
  const capture = [[72, ...carbon], [211, 0, 1, 'Neutron', '0 protons']];

  const stages = {
    'big-bang': {
      badge: 'Stage 01 · First 20 Minutes',
      title: 'Big Bang makes Hydrogen & Helium',
      steps: [
        {
          name: 'A hot, dense soup of protons & neutrons',
          explanation:
            'Too hot at first: extreme energy smashed any colliding particles apart. Equal numbers (~50/50) shifted to ~87% protons and ~13% neutrons as free neutrons decayed.',
          button: 'Cool down the universe',
          imageLabel: 'A hot, dense patch of the early universe containing free protons and neutrons.',
          scene: 'dense',
          propTitle: 'Early universe particles (by count)',
          props: [
            { label: 'Free protons (~87%)', pct: 87, color: '#DC2626' },
            { label: 'Free neutrons (~13%)', pct: 13, color: '#64748B' },
          ],
        },
        {
          name: 'Cooling allows Helium to form (Min 3–20)',
          explanation:
            'Cooled to ~1 billion °C. Particles slowed down enough to overcome electrostatic repulsion, letting the strong nuclear force (with neutron buffers) bind them into Helium-4.',
          button: 'Spot the first nuclei',
          imageLabel: 'The patch of space has expanded and cooled so protons and neutrons can join.',
          scene: 'cooling',
          propTitle: 'Matter starting to bind (by mass)',
          props: [
            { label: 'Single protons (Hydrogen nuclei)', pct: 75, color: '#0284C7' },
            { label: 'Pairing into Helium-4', pct: 25, color: '#D97706' },
          ],
        },
        {
          name: 'Identify Big Bang elements',
          explanation:
            'Single protons stayed as Hydrogen, while paired protons and neutrons formed Helium.',
          question:
            'Think back to Lesson 2: which particle decides the element? Name the elements with 1 proton and 2 protons.',
          button: 'Reveal Big Bang proportions',
          imageLabel: 'Two mystery nuclei: one with 1 proton, and one with 2 protons and 2 neutrons.',
          graphic: `<g class="cosmic-svg-label">
            ${nucleus(145, 74, 1, 0, 'Which element?', '1 proton')}
            ${nucleus(335, 74, 2, 2, 'Which element?', '2 protons')}
          </g>`,
          propTitle: 'Early universe matter (by mass)',
          props: [
            { label: 'Hydrogen (~75%)', pct: 75, color: '#0284C7' },
            { label: 'Helium (~25%)', pct: 25, color: '#D97706' },
          ],
        },
        {
          name: 'Why fusion stopped (After 20 min)',
          explanation:
            'Cooled below ~100 million °C. Temperatures became too low to overcome electrostatic repulsion, locking the universe at ~75% Hydrogen and ~25% Helium.',
          button: 'Next: How do stars form?',
          imageLabel: 'Big Bang proportions: 75% Hydrogen, 25% Helium, trace Lithium.',
          graphic: `<g class="cosmic-svg-label">
            <text x="240" y="40">After 20 minutes · Universe by mass</text>
            <rect x="24" y="64" width="324" height="48" rx="5" fill="#0284C7" />
            <rect x="348" y="64" width="108" height="48" rx="5" fill="#D97706" />
            <text x="186" y="94">Hydrogen ≈ 75%</text>
            <text x="402" y="85" font-size="14">Helium</text>
            <text x="402" y="103" font-size="14">≈ 25%</text>
            <text x="240" y="146" class="cosmic-svg-detail">Too cool to overcome repulsion · fusion stops!</text>
          </g>`,
          propTitle: 'After Big Bang (by mass)',
          props: [
            { label: 'Hydrogen (~75%)', pct: 75, color: '#0284C7' },
            { label: 'Helium (~25%)', pct: 25, color: '#D97706' },
          ],
        },
      ],
    },
    'star-birth': {
      badge: 'Stage 02 · ~100–200 Million Years Later',
      title: 'Gravity forms the first stars',
      steps: [
        {
          name: 'Gravity pulls gas clouds inward and heats them up',
          explanation:
            'For millions of years, space held huge cold clouds of Hydrogen and Helium. Gravity slowly pulled slightly denser clumps inward—squeezing the gas tighter and turning gravitational pull into intense core heat.',
          button: 'Ignite the star core',
          imageLabel: 'Blue gravity arrows pull a cloud of hydrogen and helium inward toward a glowing hot core.',
          scene: 'starForm',
          propTitle: 'Gas cloud entering first stars (by mass)',
          props: [
            { label: 'Hydrogen (~75%)', pct: 75, color: '#0284C7' },
            { label: 'Helium (~25%)', pct: 25, color: '#D97706' },
          ],
        },
        {
          name: 'What is a star? Gravity vs. Fusion Pressure',
          explanation:
            'When the core reached ~10 million °C, Hydrogen nuclei moved fast enough to fuse into Helium and release huge energy. That outward heat pressure balanced gravity’s inward pull—turning the gas ball into a stable, shining star.',
          button: 'Next: Inside stars',
          imageLabel: 'Force balance in a star: inward gravity arrows balanced by outward fusion energy arrows.',
          graphic: `<g class="cosmic-svg-label">
            <circle cx="240" cy="86" r="56" fill="#ea580c" stroke="#fed7aa" stroke-width="2" />
            <circle cx="240" cy="86" r="24" fill="#fef08a" />
            <text x="240" y="91" fill="#451a03" font-size="13">Fusion</text>
            <path d="M126 86h42m186 0h-42" stroke="#93c5fd" stroke-width="3" />
            <text x="172" y="92" fill="#93c5fd" font-size="18">›</text>
            <text x="308" y="92" fill="#93c5fd" font-size="18">‹</text>
            <text x="95" y="72" fill="#93c5fd" font-size="12">Gravity IN</text>
            <text x="385" y="72" fill="#93c5fd" font-size="12">Gravity IN</text>
            <path d="M240 60V34m0 78v26" stroke="#fef08a" stroke-width="3" />
            <text x="240" y="25" fill="#fef08a" font-size="12">Heat &amp; Pressure OUT</text>
            <text x="240" y="168" class="cosmic-svg-detail">A star = massive gas ball held in balance between gravity and fusion</text>
          </g>`,
          propTitle: 'Star-forming universe (by mass)',
          props: [
            { label: 'Hydrogen (~75%)', pct: 75, color: '#0284C7' },
            { label: 'Helium (~25%)', pct: 25, color: '#D97706' },
          ],
        },
      ],
    },
    'stellar-fusion': {
      badge: 'Stage 03 · Inside Stars',
      title: 'Stars forge medium elements',
      steps: [
        {
          name: 'Hydrogen fusion builds Helium inside the core',
          explanation:
            'Inside a star’s hot core, 4 Hydrogen nuclei (protons) eventually combine into 1 Helium-4 nucleus, releasing light and heat.',
          button: 'Run out of H fuel → fuse Helium',
          imageLabel: 'Four hydrogen protons combine to form one helium-4 nucleus.',
          graphic: `<g class="cosmic-svg-label">
            ${[57, 105, 153, 201]
              .map(
                (cx) =>
                  `<circle cx="${cx}" cy="74" r="8" fill="#dc2626" stroke="#ffffff" /><text x="${cx}" y="78" class="cosmic-proton-mark">+</text>`
              )
              .join('')}
            <text x="129" y="124">4 Hydrogen nuclei</text>
            <text x="129" y="144" class="cosmic-svg-detail">2 protons become neutrons</text>
            <text x="317" y="80" font-size="24">→</text>
            ${nucleus(414, 74, ...helium, 'cosmic-fusion-product')}
          </g>`,
          propTitle: 'First generation of stars (by mass)',
          props: [
            { label: 'Hydrogen (~74.5%)', pct: 74.5, color: '#0284C7' },
            { label: 'Helium (~25.3%)', pct: 25.3, color: '#D97706' },
            { label: 'New elements (<0.2%)', pct: 0.2, color: '#047857' },
          ],
        },
        {
          name: 'Three Helium-4 nuclei build Carbon',
          explanation:
            'When core Hydrogen runs low, gravity squeezes the core even hotter (~100 million °C) so Helium nuclei can collide fast enough to fuse.',
          question:
            'Each Helium nucleus has 2 protons. If 3 Helium nuclei fuse into one nucleus, how many protons will it have, and which element is it?',
          button: 'Fuse 3 Helium nuclei',
          imageLabel: 'Three helium-4 nuclei about to fuse into a mystery product.',
          graphic: reaction(threeHelium, null, true),
          propTitle: 'First generation of stars (by mass)',
          props: [
            { label: 'Hydrogen (~74.5%)', pct: 74.5, color: '#0284C7' },
            { label: 'Helium (~25.3%)', pct: 25.3, color: '#D97706' },
            { label: 'C, O & heavier (<0.5%)', pct: 0.5, color: '#047857' },
          ],
        },
        {
          name: 'Adding Helium-4 steps up by 2 protons (Even Z!)',
          explanation:
            '2 + 2 + 2 = 6 protons → Carbon-12. Next, adding one more Helium-4 (+2 protons) turns Carbon (6) into Oxygen (8)! Notice how adding Helium-4 skips odd proton numbers—giving even-Z elements a huge boost.',
          button: 'Look inside a massive star',
          imageLabel: 'Carbon-12 plus Helium-4 forms Oxygen-16 with 8 protons.',
          graphic: reaction(carbonAndHelium, oxygen, true),
          propTitle: 'Enriching stellar cores (by mass)',
          props: [
            { label: 'Hydrogen (~74%)', pct: 74, color: '#0284C7' },
            { label: 'Helium (~25%)', pct: 25, color: '#D97706' },
            { label: 'C, O, Ne, Mg (~1%)', pct: 1, color: '#047857' },
          ],
        },
        {
          name: 'Massive stars build shells all the way to Iron',
          explanation:
            'Stars more than 8× heavier than our Sun get hot enough to fuse Carbon, Oxygen, Neon and Silicon in concentric shells—stopping at an Iron-rich core where fusion stops releasing energy.',
          button: 'Next: Supernovae & heavy elements',
          imageLabel: 'Cross-section of a massive star with concentric element shells around an iron core.',
          scene: 'ironCore',
          propTitle: 'Gas ready to be scattered (by mass)',
          props: [
            { label: 'Hydrogen (~74%)', pct: 74, color: '#0284C7' },
            { label: 'Helium (~25%)', pct: 25, color: '#D97706' },
            { label: 'Up to Iron (~1%)', pct: 1, color: '#047857' },
          ],
        },
      ],
    },
    supernovae: {
      badge: 'Stage 04 · Supernovae & Today',
      title: 'Explosions scatter & build heavy elements',
      steps: [
        {
          name: 'Core collapse & Supernova explosion',
          explanation:
            'Without outward fusion energy from its iron core, gravity crushes the core in a split second. The rebound launches a supernova shockwave that blasts the star’s newly forged elements into space.',
          button: 'See how elements past Iron form',
          imageLabel: 'Supernova shockwave expanding outward from a collapsed core, ejecting oxygen and silicon into space.',
          scene: 'ejecta',
          propTitle: 'Enriched space after supernovae (by mass)',
          props: [
            { label: 'Hydrogen (~74%)', pct: 74, color: '#0284C7' },
            { label: 'Helium (~24.9%)', pct: 24.9, color: '#D97706' },
            { label: 'Heavier elements (~1.1%)', pct: 1.1, color: '#047857' },
          ],
        },
        {
          name: 'Neutron capture builds elements heavier than Iron',
          explanation:
            'Ordinary fusion stalls at Iron because positive nuclei repel too strongly. Neutrons have zero charge, so they can slip straight into nuclei without repulsion!',
          question:
            'If Carbon-12 (6 protons) captures 1 neutron, does it become a new element straight away? Use the proton-count rule.',
          button: 'Add 1 neutron & reveal today’s Sun',
          imageLabel: 'Carbon-12 nucleus and one free neutron.',
          graphic: reaction(capture, null, false),
          propTitle: 'Neutron capture step',
          props: [
            { label: 'Hydrogen (~73.8%)', pct: 73.8, color: '#0284C7' },
            { label: 'Helium (~24.9%)', pct: 24.9, color: '#D97706' },
            { label: 'All heavier elements (~1.3%)', pct: 1.3, color: '#047857' },
          ],
        },
        {
          name: 'Today’s Solar System: 98.7% H & He, 1.3% Everything Else',
          explanation:
            '6 protons = still Carbon (now Carbon-13)! Later, an extra neutron can decay into a proton, stepping up to a new element. Rapid neutron capture in supernovae and colliding neutron stars creates rare heavy elements like Gold and Uranium—leaving our Solar System ~73.8% H, ~24.9% He, and ~1.3% everything else.',
          button: 'Replay from start',
          imageLabel: 'Carbon-12 captures a neutron to become Carbon-13, with 6 protons and 7 neutrons.',
          graphic: reaction(capture, [6, 7, 'Carbon-13', '6 protons · 7 neutrons'], false),
          propTitle: 'Solar System today (by mass)',
          props: [
            { label: 'Hydrogen (73.8%)', pct: 73.8, color: '#0284C7' },
            { label: 'Helium (24.9%)', pct: 24.9, color: '#D97706' },
            { label: 'Everything heavier (1.3%)', pct: 1.3, color: '#047857' },
          ],
        },
      ],
    },
  };

  const stageIds = Object.keys(stages);
  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let currentStage = stageIds.includes(saved.currentStage) ? saved.currentStage : stageIds[0];
  let currentStep = Number.isInteger(saved.currentStep) ? saved.currentStep : 0;
  if (currentStep < 0 || currentStep >= stages[currentStage].steps.length) currentStep = 0;

  const visitedStages = new Set(
    Array.isArray(saved.visitedStages) ? saved.visitedStages.filter((id) => stageIds.includes(id)) : [currentStage]
  );
  visitedStages.add(currentStage);

  function renderProportions(step) {
    if (!propBar || !propLegend || !propLabel) return;
    propLabel.textContent = step.propTitle || 'Cosmic Proportions';
    propBar.innerHTML = step.props
      .map(
        (p) =>
          `<div class="cosmic-prop-seg" style="width: ${Math.max(p.pct, 1.5)}%; background-color: ${p.color};" title="${escapeHtml(p.label)}"></div>`
      )
      .join('');
    propLegend.innerHTML = step.props
      .map(
        (p) =>
          `<span class="cosmic-prop-item"><span class="cosmic-prop-swatch" style="background-color: ${p.color};"></span>${escapeHtml(p.label)}</span>`
      )
      .join('');
  }

  function render() {
    const stage = stages[currentStage];
    const step = stage.steps[currentStep];
    const stageIdx = stageIds.indexOf(currentStage);

    tabBtns.forEach((btn) => {
      const active = btn.dataset.cosmicStage === currentStage;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (badge) badge.textContent = stage.badge;
    if (title) title.textContent = step.name || stage.title;
    if (stepCounter) {
      stepCounter.textContent = `Step ${currentStep + 1} of ${stage.steps.length}`;
    }

    const showScene = Boolean(viewer && step.scene);
    if (canvas) canvas.hidden = !showScene;
    if (svg) {
      svg.hidden = showScene;
      svg.classList.toggle('is-hidden', showScene);
      if (step.graphic) svg.innerHTML = step.graphic;
      svg.setAttribute('aria-label', step.imageLabel || '');
    }
    if (viewControls) viewControls.hidden = !showScene;
    if (canvas) canvas.setAttribute('aria-label', step.imageLabel || '');
    viewer?.show(showScene ? step.scene : null);

    if (explanation) {
      explanation.textContent = step.explanation || '';
      explanation.hidden = !step.explanation;
    }
    if (question) {
      question.textContent = step.question || '';
      question.hidden = !step.question;
    }

    renderProportions(step);

    const isAtVeryStart = stageIdx === 0 && currentStep === 0;
    const isAtVeryEnd = stageIdx === stageIds.length - 1 && currentStep === stage.steps.length - 1;
    if (backBtn) backBtn.disabled = isAtVeryStart;
    if (revealBtn) {
      revealBtn.textContent = step.button || (isAtVeryEnd ? 'Replay from start' : 'Next step →');
    }

    if (progressBadge) {
      progressBadge.textContent = `Stages explored: ${visitedStages.size} / ${stageIds.length}`;
    }
  }

  function persist() {
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'cosmic-timeline',
        title: titleText,
        currentStage,
        currentStep,
        visitedStages: Array.from(visitedStages),
        answerSummary: `${visitedStages.size}/${stageIds.length} cosmic stages explored`,
        completed: visitedStages.size >= stageIds.length,
      },
      totalActivities
    );
  }

  function advance() {
    const stage = stages[currentStage];
    if (currentStep < stage.steps.length - 1) {
      currentStep += 1;
    } else {
      const nextStage = stageIds[stageIds.indexOf(currentStage) + 1];
      if (!nextStage) return false;
      currentStage = nextStage;
      currentStep = 0;
    }
    visitedStages.add(currentStage);
    render();
    persist();
    return true;
  }

  function retreat() {
    if (currentStep > 0) {
      currentStep -= 1;
    } else {
      const prevStage = stageIds[stageIds.indexOf(currentStage) - 1];
      if (!prevStage) return false;
      currentStage = prevStage;
      currentStep = stages[prevStage].steps.length - 1;
    }
    render();
    persist();
    return true;
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentStage = btn.dataset.cosmicStage;
      currentStep = 0;
      visitedStages.add(currentStage);
      render();
      persist();
    });
  });

  backBtn?.addEventListener('click', () => {
    retreat();
  });

  revealBtn?.addEventListener('click', () => {
    if (advance()) return;
    currentStage = stageIds[0];
    currentStep = 0;
    render();
    persist();
  });

  slideAdvanceHandlers.set(container, advance);
  slideRetreatHandlers.set(container, retreat);

  render();
}

/* ==========================================================================
   2. Slide 03: Coulomb-Barrier Fusion Temperature Sandbox
   ========================================================================== */

const PHYS = { k: 700, rf: 8.5, W: 640, H: 300, rmin: 3, N: 34, maxAsh: 22, SUB: 6 };

function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rand) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function spawnFuel(sim, T) {
  let x;
  let y;
  let ok;
  let tries = 0;
  do {
    x = 20 + sim.rand() * (PHYS.W - 40);
    y = 20 + sim.rand() * (PHYS.H - 40);
    ok = true;
    for (const q of sim.p) {
      const dx = q.x - x;
      const dy = q.y - y;
      if (dx * dx + dy * dy < 850) {
        ok = false;
        break;
      }
    }
    tries += 1;
  } while (!ok && tries < 80);
  const s = Math.sqrt(T / sim.Z);
  return { x, y, vx: gauss(sim.rand) * s, vy: gauss(sim.rand) * s, Z: sim.Z, m: sim.Z, fuel: true, flash: 0, ax: 0, ay: 0 };
}

function createFusionSim(Z, T, seed) {
  const sim = { Z, rand: mulberry32(seed || 1), p: [], events: [], time: 0, fusions: 0 };
  for (let i = 0; i < PHYS.N; i += 1) sim.p.push(spawnFuel(sim, T));
  return sim;
}

function stepFusionSim(sim, T, dt) {
  const h = dt / PHYS.SUB;
  for (let s = 0; s < PHYS.SUB; s += 1) {
    const ps = sim.p;
    const L = ps.length;
    for (let i = 0; i < L; i += 1) {
      ps[i].ax = 0;
      ps[i].ay = 0;
    }
    for (let i = 0; i < L; i += 1) {
      const a = ps[i];
      for (let j = i + 1; j < L; j += 1) {
        const b = ps[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        let r2 = dx * dx + dy * dy;
        if (r2 > 90000) continue;
        const r0 = Math.sqrt(r2) || 1e-6;
        if (r2 < PHYS.rmin * PHYS.rmin) r2 = PHYS.rmin * PHYS.rmin;
        const f = (PHYS.k * a.Z * b.Z) / r2;
        const fx = (f * dx) / r0;
        const fy = (f * dy) / r0;
        a.ax += fx / a.m;
        a.ay += fy / a.m;
        b.ax -= fx / b.m;
        b.ay -= fy / b.m;
      }
    }
    for (let i = 0; i < L; i += 1) {
      const q = ps[i];
      q.vx += q.ax * h;
      q.vy += q.ay * h;
      q.x += q.vx * h;
      q.y += q.vy * h;
      if (q.x < 5) {
        q.x = 5;
        q.vx = Math.abs(q.vx);
      } else if (q.x > PHYS.W - 5) {
        q.x = PHYS.W - 5;
        q.vx = -Math.abs(q.vx);
      }
      if (q.y < 5) {
        q.y = 5;
        q.vy = Math.abs(q.vy);
      } else if (q.y > PHYS.H - 5) {
        q.y = PHYS.H - 5;
        q.vy = -Math.abs(q.vy);
      }
    }
    sim.time += h;
    const used = new Set();
    const merged = [];
    for (let i = 0; i < L; i += 1) {
      if (used.has(i) || !ps[i].fuel) continue;
      for (let j = i + 1; j < L; j += 1) {
        if (used.has(j) || !ps[j].fuel) continue;
        const dx = ps[i].x - ps[j].x;
        const dy = ps[i].y - ps[j].y;
        if (dx * dx + dy * dy < PHYS.rf * PHYS.rf) {
          const a = ps[i];
          const b = ps[j];
          const m = a.m + b.m;
          used.add(i);
          used.add(j);
          merged.push({
            x: (a.x * a.m + b.x * b.m) / m,
            y: (a.y * a.m + b.y * b.m) / m,
            vx: (a.vx * a.m + b.vx * b.m) / m,
            vy: (a.vy * a.m + b.vy * b.m) / m,
            Z: a.Z + b.Z,
            m,
            fuel: false,
            flash: 1,
            ax: 0,
            ay: 0,
          });
          sim.fusions += 1;
          sim.events.push(sim.time);
          break;
        }
      }
    }
    if (used.size) sim.p = ps.filter((_, idx) => !used.has(idx)).concat(merged);
  }

  let K = 0;
  for (const q of sim.p) K += 0.5 * q.m * (q.vx * q.vx + q.vy * q.vy);
  K /= sim.p.length || 1;
  if (K > 1e-9) {
    const lam = Math.min(1.15, Math.max(0.87, Math.sqrt(1 + (dt / 0.3) * (T / K - 1))));
    for (const q of sim.p) {
      q.vx *= lam;
      q.vy *= lam;
    }
  }
  for (const q of sim.p) if (q.flash > 0) q.flash = Math.max(0, q.flash - dt * 2);

  let nf = 0;
  for (const q of sim.p) if (q.fuel) nf += 1;
  while (nf < PHYS.N) {
    sim.p.push(spawnFuel(sim, T));
    nf += 1;
  }
  const na = sim.p.length - nf;
  if (na > PHYS.maxAsh) {
    let rm = na - PHYS.maxAsh;
    sim.p = sim.p.filter((q) => {
      if (!q.fuel && rm > 0) {
        rm -= 1;
        return false;
      }
      return true;
    });
  }
  sim.events = sim.events.filter((t) => sim.time - t < 10);
}

export function initFusionBox(container, lessonId, totalActivities, ctx) {
  const { getLessonState, setActivityResult } = ctx;
  const activityId = container.dataset.activityId;
  const fuelBtns = Array.from(container.querySelectorAll('[data-fusion-fuel]'));
  const canvas = container.querySelector('#fusion-box-canvas');
  const slider = container.querySelector('[data-fusion-temp]');
  const tempOut = container.querySelector('[data-fusion-temp-out]');
  const countEl = container.querySelector('[data-fusion-count]');
  const recentEl = container.querySelector('[data-fusion-recent]');
  const verdictEl = container.querySelector('[data-fusion-verdict]');
  const resetBtn = container.querySelector('[data-fusion-reset]');
  const pauseBtn = container.querySelector('[data-fusion-pause]');
  const exploredBadge = container.querySelector('[data-fusion-explored]');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Fusion Temperature Box';

  const FUELS = {
    H: { Z: 1, s: 'H', name: 'Hydrogen (1+)' },
    He: { Z: 2, s: 'He', name: 'Helium (2+)' },
    C: { Z: 6, s: 'C', name: 'Carbon (6+)' },
    O: { Z: 8, s: 'O', name: 'Oxygen (8+)' },
    Si: { Z: 14, s: 'Si', name: 'Silicon (14+)' },
  };

  const TMIN = 5;
  const TMAX = 25000;
  const Tfrom = (val) => TMIN * Math.pow(TMAX / TMIN, val / 1000);
  const fmtT = (val) => (val < 100 ? val.toFixed(0) : String(Math.round(val / 10) * 10));

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let fuelKey = FUELS[saved.fuelKey] ? saved.fuelKey : 'H';
  const triedFuels = new Set(Array.isArray(saved.triedFuels) ? saved.triedFuels : [fuelKey]);
  let T = Tfrom(Number(slider?.value || 300));
  let paused = false;
  let sim = createFusionSim(FUELS[fuelKey].Z, T, 2026);

  const canvasCtx = canvas?.getContext('2d');
  if (canvas) {
    canvas.width = PHYS.W * 2;
    canvas.height = PHYS.H * 2;
  }

  function persist() {
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'fusion-box',
        title: titleText,
        fuelKey,
        triedFuels: Array.from(triedFuels),
        answerSummary: `Tested ${triedFuels.size}/5 fuels (${Array.from(triedFuels).join(', ')})`,
        completed: triedFuels.size >= 3,
      },
      totalActivities
    );
  }

  function updateUI() {
    fuelBtns.forEach((btn) => {
      const active = btn.dataset.fusionFuel === fuelKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    if (tempOut) tempOut.textContent = `${fmtT(T)} units`;
    if (exploredBadge) exploredBadge.textContent = `Fuels tested: ${triedFuels.size} / 5`;
  }

  function draw() {
    if (!canvasCtx) return;
    const W = PHYS.W;
    const H = PHYS.H;
    canvasCtx.setTransform(2, 0, 0, 2, 0, 0);
    canvasCtx.fillStyle = '#0b1226';
    canvasCtx.fillRect(0, 0, W, H);

    const ps = sim.p;
    canvasCtx.lineWidth = 1.25;
    for (let i = 0; i < ps.length; i += 1) {
      for (let j = i + 1; j < ps.length; j += 1) {
        const dx = ps[i].x - ps[j].x;
        const dy = ps[i].y - ps[j].y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 46) {
          canvasCtx.strokeStyle = `rgba(248, 113, 113, ${(0.88 * (1 - d / 46)).toFixed(2)})`;
          canvasCtx.beginPath();
          canvasCtx.moveTo(ps[i].x, ps[i].y);
          canvasCtx.lineTo(ps[j].x, ps[j].y);
          canvasCtx.stroke();
        }
      }
    }

    canvasCtx.textAlign = 'center';
    canvasCtx.textBaseline = 'middle';
    for (const q of ps) {
      const r = 5 + Math.sqrt(q.Z) * 1.65;
      if (q.flash > 0) {
        canvasCtx.strokeStyle = `rgba(255, 255, 255, ${q.flash.toFixed(2)})`;
        canvasCtx.lineWidth = 2;
        canvasCtx.beginPath();
        canvasCtx.arc(q.x, q.y, r + (1 - q.flash) * 32, 0, Math.PI * 2);
        canvasCtx.stroke();
      }
      canvasCtx.fillStyle = q.fuel ? '#f59e0b' : '#93c5fd';
      canvasCtx.strokeStyle = '#0f172a';
      canvasCtx.lineWidth = 1;
      canvasCtx.beginPath();
      canvasCtx.arc(q.x, q.y, r, 0, Math.PI * 2);
      canvasCtx.fill();
      canvasCtx.stroke();
      canvasCtx.fillStyle = '#0f172a';
      canvasCtx.font = `bold ${r > 8.5 ? 10 : 8}px system-ui, sans-serif`;
      canvasCtx.fillText(q.fuel ? FUELS[fuelKey].s : `${q.Z}+`, q.x, q.y + 0.5);
    }

    const recent = sim.events.length;
    if (countEl) countEl.textContent = String(sim.fusions);
    if (recentEl) recentEl.textContent = String(recent);
    if (verdictEl) {
      verdictEl.textContent =
        recent === 0 ? 'No fusion (too cool)' : recent < 4 ? 'Occasional fusion' : recent < 22 ? 'Steady fusion' : 'Very rapid fusion';
    }
  }

  function resetSim() {
    sim = createFusionSim(FUELS[fuelKey].Z, T, (Date.now() & 0xffff) + 1);
    draw();
  }

  fuelBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      fuelKey = btn.dataset.fusionFuel;
      triedFuels.add(fuelKey);
      updateUI();
      resetSim();
      persist();
    });
  });

  slider?.addEventListener('input', () => {
    T = Tfrom(Number(slider.value));
    if (tempOut) tempOut.textContent = `${fmtT(T)} units`;
  });

  resetBtn?.addEventListener('click', resetSim);
  pauseBtn?.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  });

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const isVisible = container.classList.contains('is-active') || !document.body.classList.contains('is-slideshow-mode');
    if (isVisible) {
      if (!paused) stepFusionSim(sim, T, dt);
      draw();
    }
    requestAnimationFrame(loop);
  }

  updateUI();
  draw();
  requestAnimationFrame(loop);
}

/* ==========================================================================
   3. Slide 04: Inside a Star — Concentric Layers Linked to Atomic Reactions
   ========================================================================== */

export function initStarLayers(container, lessonId, totalActivities, ctx) {
  const { getLessonState, setActivityResult } = ctx;
  const activityId = container.dataset.activityId;
  const starBtns = Array.from(container.querySelectorAll('[data-star-type]'));
  const starSvg = container.querySelector('#star-layers-svg');
  const atomSvg = container.querySelector('#star-atom-svg');
  const layerListEl = container.querySelector('[data-star-layer-list]');
  const endBtn = container.querySelector('[data-star-end]');
  const summaryEl = container.querySelector('[data-star-summary]');
  const reactionTitleEl = container.querySelector('[data-star-reaction-title]');
  const reactionEqEl = container.querySelector('[data-star-reaction-eq]');
  const reactionDescEl = container.querySelector('[data-star-reaction-desc]');
  const exploredBadge = container.querySelector('[data-star-explored]');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Star Layers & Atomic Reactions';

  const STAR_MODELS = {
    sun: {
      label: 'Sun-like Star (~1× Sun’s mass)',
      summary:
        'A Sun-like star gets hot enough to fuse Hydrogen into Helium, then Helium into Carbon and Oxygen—then stops because it cannot get hot enough for Carbon fusion.',
      endSummary:
        'Outer gas gently puffs off as a glowing planetary nebula, spreading Carbon and Nitrogen into space. A dense Carbon-Oxygen white dwarf stays behind—no Iron is made.',
      layers: [
        {
          name: 'Outer Hydrogen envelope',
          short: 'H (non-fusing outer gas)',
          r: 146,
          color: '#cfe8fb',
          temp: '~5,500 °C surface',
          eq: 'Hydrogen gas (1 proton each)',
          desc: 'Gravity holds this cool outer blanket in place. It is not hot or dense enough to fuse here.',
          atom: { leftP: 1, leftN: 0, leftLabel: 'H (1p)', rightP: 1, rightN: 0, rightLabel: 'H (1p)', prodP: null, caption: 'Too cool to fuse' },
        },
        {
          name: 'Hydrogen-burning shell',
          short: 'H → He (~15M °C)',
          r: 102,
          color: '#93c5fd',
          temp: '~15 million °C',
          eq: '4 Hydrogen (1p) → 1 Helium-4 (2p, 2n)',
          desc: 'Fast-moving protons overcome repulsion and combine into Helium-4, releasing the energy that keeps the star shining.',
          atom: { leftP: 1, leftN: 0, leftLabel: 'H (1p)', rightP: 1, rightN: 0, rightLabel: 'H (1p)', prodP: 2, prodN: 2, prodLabel: 'He-4 (2p)', caption: 'Protons collide & fuse' },
        },
        {
          name: 'Carbon–Oxygen core',
          short: 'He → C, O (~150M °C)',
          r: 56,
          color: '#fcd34d',
          temp: '~150 million °C (stops before 600M °C)',
          eq: '3 He-4 (2p) → C-12 (6p)  &  C-12 + He-4 → O-16 (8p)',
          desc: 'Helium fuses into Carbon and Oxygen, but a Sun-like star lacks enough gravity to heat the core to ~600 million °C, so fusion stops here.',
          atom: { leftP: 6, leftN: 6, leftLabel: 'C-12 (6p)', rightP: 2, rightN: 2, rightLabel: 'He-4 (2p)', prodP: 8, prodN: 8, prodLabel: 'O-16 (8p)', caption: 'Stops at C and O' },
        },
      ],
    },
    massive: {
      label: 'Massive Star (>8× Sun’s mass)',
      summary:
        'Huge gravity squeezes the core far hotter (~3 billion °C), lighting up an “onion” of fusion shells—building elements step-by-step all the way to Iron.',
      endSummary:
        'An Iron core cannot release fusion energy. Gravity crushes the core and triggers a supernova explosion—blasting O, Si, and Fe into space and forging heavier elements via rapid neutron capture!',
      layers: [
        {
          name: 'Outer Hydrogen shell',
          short: 'H → He (~20M °C)',
          r: 148,
          color: '#cfe8fb',
          temp: '~20 million °C',
          eq: '4 Hydrogen (1p) → Helium-4 (2p)',
          desc: 'Hydrogen fusion forms Helium in the outermost burning shell.',
          atom: { leftP: 1, leftN: 0, leftLabel: 'H (1p)', rightP: 1, rightN: 0, rightLabel: 'H (1p)', prodP: 2, prodN: 2, prodLabel: 'He-4 (2p)', caption: 'Hydrogen fusion' },
        },
        {
          name: 'Helium shell',
          short: 'He → C, O (~200M °C)',
          r: 122,
          color: '#7dd3fc',
          temp: '~200 million °C',
          eq: '3 He-4 → C-12 (6p)  &  C-12 + He-4 → O-16 (8p)',
          desc: 'Helium nuclei fuse into Carbon-12 and Oxygen-16.',
          atom: { leftP: 6, leftN: 6, leftLabel: 'C-12 (6p)', rightP: 2, rightN: 2, rightLabel: 'He-4 (2p)', prodP: 8, prodN: 8, prodLabel: 'O-16 (8p)', caption: '+2 protons per alpha step' },
        },
        {
          name: 'Carbon & Neon shells',
          short: 'C → Ne, Mg (~800M °C)',
          r: 96,
          color: '#fcd34d',
          temp: '~800 million °C',
          eq: 'C-12 (6p) + C-12 (6p) → Mg-24 (12p) / Ne-20 (10p)',
          desc: 'Carbon nuclei need extreme speed to overcome 6+ vs 6+ proton repulsion, forming Neon and Magnesium.',
          atom: { leftP: 6, leftN: 6, leftLabel: 'C-12 (6p)', rightP: 6, rightN: 6, rightLabel: 'C-12 (6p)', prodP: 12, prodN: 12, prodLabel: 'Mg-24 (12p)', caption: '6+ vs 6+ needs 800M °C' },
        },
        {
          name: 'Oxygen & Silicon shells',
          short: 'O, Si → S, Ni/Fe (~2–3B °C)',
          r: 68,
          color: '#fb923c',
          temp: '~2–3 billion °C',
          eq: 'O-16 (8p) → Si-28 (14p) → Ni-56 / Fe-56 (26p)',
          desc: 'Silicon fuses in just days at 3 billion °C, racing toward Iron-group nuclei.',
          atom: { leftP: 8, leftN: 8, leftLabel: 'O-16 (8p)', rightP: 6, rightN: 6, rightLabel: 'C-12 (6p)', prodP: 14, prodN: 14, prodLabel: 'Si-28 (14p)', caption: 'Billion-degree core' },
        },
        {
          name: 'Iron core (Fusion stops)',
          short: 'Fe-56 core (26p)',
          r: 36,
          color: '#475569',
          temp: '>3 billion °C (no energy out)',
          eq: 'Fe-56 (26p) = end of energy-releasing fusion',
          desc: 'Fusing Iron absorbs energy instead of releasing it. Without outward pressure, gravity collapses the core in under a second!',
          atom: { leftP: 14, leftN: 14, leftLabel: 'Si-28 (14p)', rightP: 14, rightN: 14, rightLabel: 'Si-28 (14p)', prodP: 26, prodN: 30, prodLabel: 'Fe-56 (26p)', caption: 'Core hits Iron wall' },
        },
      ],
    },
  };

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let starType = STAR_MODELS[saved.starType] ? saved.starType : 'massive';
  let layerIdx = Number.isInteger(saved.layerIdx) ? saved.layerIdx : 1;
  let endMode = Boolean(saved.endMode);
  const explored = new Set(Array.isArray(saved.explored) ? saved.explored : [`${starType}-${layerIdx}`]);

  function miniNucleus(cx, cy, p, n, label, cls = '') {
    const total = Math.min(24, p + n);
    const rScale = total > 14 ? 4.4 : 5.4;
    const dotR = total > 14 ? 3.8 : 4.6;
    const coords = [];
    for (let i = 0; i < total; i += 1) {
      const r = i === 0 ? 0 : rScale * Math.sqrt(i + 0.35);
      const a = i * 2.39996;
      coords.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    const pDraw = Math.round((p / (p + n)) * total);
    const isP = assignProtonSlots(coords, pDraw);
    const dots = coords
      .map((pt, i) => {
        const x = pt.x.toFixed(1);
        const y = pt.y.toFixed(1);
        return `<circle cx="${x}" cy="${y}" r="${dotR}" fill="${isP[i] ? '#dc2626' : '#64748b'}" stroke="#ffffff" stroke-width="0.7" />${
          isP[i] ? `<text x="${x}" y="${(pt.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-size="${total > 14 ? 5.2 : 6.4}" font-weight="700">+</text>` : ''
        }`;
      })
      .join('');
    return `<g class="${cls}">${dots}<text x="${cx}" y="${cy + 46}" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="700">${label}</text></g>`;
  }

  function renderAtomAnim(layer) {
    if (!atomSvg) return;
    if (endMode) {
      if (starType === 'sun') {
        atomSvg.innerHTML = `
          <rect width="360" height="145" rx="8" fill="#0b1226" />
          <circle cx="180" cy="70" r="18" fill="#f8fafc" stroke="#93c5fd" stroke-width="3" />
          <circle cx="180" cy="70" r="48" fill="none" stroke="#56B4E9" stroke-width="5" stroke-dasharray="5 6" class="star-nebula-ring" />
          <text x="180" y="132" text-anchor="middle" fill="#e2e8f0" font-size="12" font-weight="600">C &amp; N drift gently into space · White dwarf left behind</text>
        `;
      } else {
        atomSvg.innerHTML = `
          <rect width="360" height="145" rx="8" fill="#0b1226" />
          ${miniNucleus(85, 62, 13, 15, 'Fe-56 (26p)', 'cosmic-fusion-input')}
          <circle cx="160" cy="62" r="6" fill="#94a3b8" stroke="#fff" class="cosmic-fusion-input" />
          <text x="160" y="108" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="700">+ neutrons</text>
          <text x="210" y="68" text-anchor="middle" fill="#fbbf24" font-size="22" font-weight="700">→</text>
          ${miniNucleus(282, 62, 16, 20, 'Heavy elements (Au, U)', 'cosmic-fusion-product')}
          <text x="180" y="135" text-anchor="middle" fill="#fde68a" font-size="11.5" font-weight="600">Supernova shockwave + neutron capture</text>
        `;
      }
      return;
    }

    const a = layer.atom;
    atomSvg.innerHTML = `
      <rect width="360" height="145" rx="8" fill="#0b1226" />
      ${miniNucleus(72, 62, a.leftP, a.leftN, a.leftLabel, a.prodP ? 'cosmic-fusion-input' : '')}
      <text x="122" y="67" text-anchor="middle" fill="#94a3b8" font-size="18" font-weight="700">${a.prodP ? '+' : '·'}</text>
      ${miniNucleus(172, 62, a.rightP, a.rightN, a.rightLabel, a.prodP ? 'cosmic-fusion-input' : '')}
      <text x="226" y="67" text-anchor="middle" fill="#fbbf24" font-size="20" font-weight="700">→</text>
      ${
        a.prodP
          ? miniNucleus(292, 62, a.prodP, a.prodN, a.prodLabel, 'cosmic-fusion-product')
          : '<text x="292" y="67" text-anchor="middle" fill="#94a3b8" font-size="13" font-weight="700">No fusion</text>'
      }
      <text x="180" y="134" text-anchor="middle" fill="#cbd5e1" font-size="11.5" font-weight="600">${a.caption} (${layer.temp})</text>
    `;
  }

  function render() {
    const model = STAR_MODELS[starType];
    if (layerIdx >= model.layers.length) layerIdx = model.layers.length - 1;
    const activeLayer = model.layers[layerIdx];

    starBtns.forEach((btn) => {
      const active = btn.dataset.starType === starType;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (starSvg) {
      let shapes = model.layers
        .map((layer, idx) => {
          const isSel = !endMode && idx === layerIdx;
          return `<circle cx="170" cy="165" r="${layer.r}" fill="${layer.color}" stroke="${isSel ? '#0f172a' : '#ffffff'}" stroke-width="${isSel ? 3.5 : 1.5}" opacity="${endMode ? 0.35 : 1}" data-shell-idx="${idx}" class="star-shell-circle" role="button" tabindex="0" aria-label="${layer.name}" />`;
        })
        .join('');

      if (endMode) {
        if (starType === 'massive') {
          let pts = '';
          for (let i = 0; i < 24; i += 1) {
            const ang = (i * Math.PI) / 12;
            const r = i % 2 ? 105 : 158;
            pts += `${(170 + r * Math.cos(ang)).toFixed(1)},${(165 + r * Math.sin(ang)).toFixed(1)} `;
          }
          shapes += `<polygon points="${pts}" fill="rgba(245, 158, 11, 0.72)" stroke="#c2410c" stroke-width="2.5" class="cosmic-shock-ring" />
            <text x="170" y="170" text-anchor="middle" font-size="16" font-weight="800" fill="#451a03">SUPERNOVA</text>`;
        } else {
          shapes += `<circle cx="170" cy="165" r="154" fill="none" stroke="#0284c7" stroke-width="9" stroke-dasharray="4 7" />
            <circle cx="170" cy="165" r="14" fill="#ffffff" stroke="#334155" stroke-width="2" />
            <text x="170" y="202" text-anchor="middle" font-size="13" font-weight="700" fill="#0f172a">White dwarf + Nebula</text>`;
        }
      }
      starSvg.innerHTML = shapes;
      starSvg.querySelectorAll('[data-shell-idx]').forEach((circle) => {
        const pick = () => {
          endMode = false;
          layerIdx = Number(circle.dataset.shellIdx);
          explored.add(`${starType}-${layerIdx}`);
          render();
          persist();
        };
        circle.addEventListener('click', pick);
        circle.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            pick();
          }
        });
      });
    }

    if (layerListEl) {
      layerListEl.innerHTML = model.layers
        .map(
          (layer, idx) => `
          <button type="button" class="star-layer-chip ${!endMode && idx === layerIdx ? 'is-active' : ''}" data-pick-layer="${idx}">
            <span class="star-layer-swatch" style="background-color: ${layer.color};"></span>
            <span>${layer.short}</span>
          </button>`
        )
        .join('');
      layerListEl.querySelectorAll('[data-pick-layer]').forEach((btn) => {
        btn.addEventListener('click', () => {
          endMode = false;
          layerIdx = Number(btn.dataset.pickLayer);
          explored.add(`${starType}-${layerIdx}`);
          render();
          persist();
        });
      });
    }

    if (endBtn) {
      endBtn.textContent = endMode ? 'Back to Star Layers' : 'Show End of Life';
      endBtn.classList.toggle('btn-primary', !endMode);
      endBtn.classList.toggle('btn-secondary', endMode);
    }

    if (summaryEl) summaryEl.textContent = endMode ? model.endSummary : model.summary;
    if (reactionTitleEl) {
      reactionTitleEl.textContent = endMode
        ? starType === 'sun'
          ? 'End of Life: Planetary Nebula & White Dwarf'
          : 'End of Life: Supernova & Neutron Capture'
        : `Atomic View · ${activeLayer.name}`;
    }
    if (reactionEqEl) {
      reactionEqEl.textContent = endMode
        ? starType === 'sun'
          ? 'C & N gases released → White Dwarf remains'
          : 'Iron core collapses → Shockwave + Rapid Neutron Capture'
        : activeLayer.eq;
    }
    if (reactionDescEl) {
      reactionDescEl.textContent = endMode ? model.endSummary : activeLayer.desc;
    }

    renderAtomAnim(activeLayer);
    if (exploredBadge) {
      exploredBadge.textContent = `Explored: ${explored.size} views`;
    }
  }

  function persist() {
    const hasSun = Array.from(explored).some((x) => x.startsWith('sun-'));
    const hasMassive = Array.from(explored).some((x) => x.startsWith('massive-'));
    const hasEnd = explored.has('sun-end') || explored.has('massive-end');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'star-layers',
        title: titleText,
        starType,
        layerIdx,
        endMode,
        explored: Array.from(explored),
        answerSummary: `${explored.size} star layers & fates explored`,
        completed: hasSun && hasMassive && hasEnd,
      },
      totalActivities
    );
  }

  starBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      starType = btn.dataset.starType;
      endMode = false;
      layerIdx = starType === 'massive' ? 4 : 2;
      explored.add(`${starType}-${layerIdx}`);
      render();
      persist();
    });
  });

  endBtn?.addEventListener('click', () => {
    endMode = !endMode;
    if (endMode) explored.add(`${starType}-end`);
    render();
    persist();
  });

  render();
}

/* ==========================================================================
   4. Slide 05: Solar System Abundance Explorer + Alpha Ladder (Lodders 2025)
   ========================================================================== */

export function initAbundanceChart(container, lessonId, totalActivities, ctx) {
  const { getLessonState, setActivityResult, slideAdvanceHandlers, slideRetreatHandlers } = ctx;
  const activityId = container.dataset.activityId;
  const svg = container.querySelector('#abundance-svg');
  const revealBtn = container.querySelector('[data-ab-reveal]');
  const retryBtn = container.querySelector('[data-ab-retry]');
  const statusEl = container.querySelector('[data-ab-status]');
  const controlsBar = container.querySelector('[data-ab-controls]');
  const scaleBtns = Array.from(container.querySelectorAll('[data-ab-scale]'));
  const modeBtns = Array.from(container.querySelectorAll('[data-abundance-mode]'));
  const summaryEl = container.querySelector('[data-abundance-summary]');
  const select = container.querySelector('#abundance-element');
  const inspector = container.querySelector('[data-abundance-inspector]');
  const alphaAddBtn = container.querySelector('[data-alpha-add]');
  const alphaResetBtn = container.querySelector('[data-alpha-reset]');
  const alphaChainEl = container.querySelector('[data-alpha-chain]');
  const alphaSvg = container.querySelector('#alpha-ladder-svg');
  const alphaInfoEl = container.querySelector('[data-alpha-info]');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Solar System Element Abundances';

  const ALPHA_LADDER = [
    { name: 'He-4', Z: 2, A: 4, note: 'Start with Helium-4 (2p, 2n)' },
    { name: 'C-12', Z: 6, A: 12, note: '3 × He-4 → Carbon-12 (6p)' },
    { name: 'O-16', Z: 8, A: 16, note: '+ He-4 → Oxygen-16 (8p)' },
    { name: 'Ne-20', Z: 10, A: 20, note: '+ He-4 → Neon-20 (10p)' },
    { name: 'Mg-24', Z: 12, A: 24, note: '+ He-4 → Magnesium-24 (12p)' },
    { name: 'Si-28', Z: 14, A: 28, note: '+ He-4 → Silicon-28 (14p)' },
    { name: 'S-32', Z: 16, A: 32, note: '+ He-4 → Sulfur-32 (16p)' },
    { name: 'Ar-36', Z: 18, A: 36, note: '+ He-4 → Argon-36 (18p)' },
    { name: 'Ca-40', Z: 20, A: 40, note: '+ He-4 → Calcium-40 (20p)' },
    { name: 'Ti-44', Z: 22, A: 44, note: '+ He-4 → Titanium-44 (22p)' },
    { name: 'Cr-48', Z: 24, A: 48, note: '+ He-4 → Chromium-48 (24p)' },
    { name: 'Fe-52', Z: 26, A: 52, note: '+ He-4 → Iron-52 (26p)' },
    { name: 'Ni-56 → Fe-56', Z: 28, A: 56, note: 'Ni-56 decays into Iron-56—creating the Iron Peak!' },
  ];

  const elementByNumber = new Map(SOLAR_ABUNDANCES.map((el) => [el[0], el]));
  const numberFormat = new Intl.NumberFormat('en-AU', { maximumSignificantDigits: 4 });
  const saved = getLessonState(lessonId).activities?.[activityId] || {};

  let revealed = true;
  let scale = saved.scale === 'lin' ? 'lin' : 'log';
  let mode = ['light', 'oddo', 'decline', 'li', 'fe'].includes(saved.mode) ? saved.mode : 'light';
  let selectedZ = Number.isInteger(saved.selectedZ) ? saved.selectedZ : 1;
  let alphaIdx = Number.isInteger(saved.alphaIdx) ? saved.alphaIdx : 0;
  let pathPts = [];
  let drawing = false;
  const seenModes = new Set(Array.isArray(saved.seenModes) ? saved.seenModes : ['light']);

  if (select) {
    select.innerHTML = SOLAR_ABUNDANCES.map(([z, symbol, name]) => `<option value="${z}">${z} · ${name} (${symbol})</option>`).join('');
  }

  const W = 820;
  const H = 305;
  const left = 56;
  const right = 804;
  const top = 18;
  const baseline = 251;
  const step = (right - left) / SOLAR_ABUNDANCES.length;
  const xOf = (z) => left + (z - 0.5) * step;
  const maxAb = 2.81e10; // Hydrogen

  function yOf(abundance) {
    if (scale === 'lin') {
      return baseline - (abundance / maxAb) * (baseline - top);
    }
    const exp = Math.log10(abundance);
    return baseline - ((exp + 3) / 14) * (baseline - top);
  }

  function predPathD() {
    return pathPts.length ? `M${pathPts.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join(' L')}` : '';
  }

  function svgPoint(e) {
    const r = svg.getBoundingClientRect();
    return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height];
  }

  function renderChart() {
    if (!svg) return;
    const ironBoundary = xOf(26) + step / 2;
    const grid =
      scale === 'lin'
        ? [0, 0.25, 0.5, 0.75, 1]
            .map((frac) => {
              const y = baseline - frac * (baseline - top);
              const label = frac === 0 ? '0' : `${Math.round(frac * 100)}%`;
              return `<line x1="${left}" y1="${y}" x2="${right}" y2="${y}" class="abundance-gridline" />
                <text x="${left - 7}" y="${y + 4}" text-anchor="end" class="abundance-axis-text">${label}</text>`;
            })
            .join('')
        : [
            [-2, '10<tspan baseline-shift="super" font-size="72%">−2</tspan>'],
            [0, '1'],
            [2, '10<tspan baseline-shift="super" font-size="72%">2</tspan>'],
            [4, '10<tspan baseline-shift="super" font-size="72%">4</tspan>'],
            [6, '10<tspan baseline-shift="super" font-size="72%">6</tspan>'],
            [8, '10<tspan baseline-shift="super" font-size="72%">8</tspan>'],
            [10, '10<tspan baseline-shift="super" font-size="72%">10</tspan>'],
          ]
            .map(
              ([exp, label]) => `<line x1="${left}" y1="${baseline - ((exp + 3) / 14) * (baseline - top)}" x2="${right}" y2="${baseline - ((exp + 3) / 14) * (baseline - top)}" class="abundance-gridline" />
                <text x="${left - 7}" y="${baseline - ((exp + 3) / 14) * (baseline - top) + 4}" text-anchor="end" class="abundance-axis-text">${label}</text>`
            )
            .join('');

    let highlightBand = '';
    if (mode === 'decline') {
      highlightBand = `<rect x="${ironBoundary}" y="${top}" width="${right - ironBoundary}" height="${baseline - top}" fill="rgba(180, 83, 9, 0.14)" />
        <text x="${ironBoundary + 9}" y="${top + 34}" fill="#92400e" font-size="11.5" font-weight="700">Broad decline past Iron (Z &gt; 26)</text>`;
    } else if (mode === 'li') {
      highlightBand = `<rect x="${xOf(3) - step}" y="${top}" width="${step * 4.5}" height="${baseline - top}" fill="rgba(190, 24, 93, 0.14)" />
        <text x="${xOf(4) + 12}" y="${top + 17}" fill="#9d174d" font-size="12" font-weight="700">Li–Be–B Dip (destroyed in stars)</text>`;
    } else if (mode === 'fe') {
      highlightBand = `<rect x="${xOf(24) - step / 2}" y="${top}" width="${step * 5.2}" height="${baseline - top}" fill="rgba(217, 119, 6, 0.16)" />
        <text x="${xOf(26)}" y="${top + 17}" text-anchor="middle" fill="#b45309" font-size="12" font-weight="700">Iron Peak</text>`;
    }

    const points = SOLAR_ABUNDANCES.map(([z, , , abundance]) => {
      if (abundance === null) return '';
      const y = yOf(abundance);
      let color = '#64748b';
      let highlighted = false;
      if (mode === 'light') {
        color = z <= 2 ? '#c2410c' : '#64748b';
        highlighted = z <= 2;
      } else if (mode === 'oddo') {
        color = z % 2 === 0 ? '#0284c7' : '#be185d';
        highlighted = [7, 8, 9].includes(z);
      } else if (mode === 'decline') {
        color = z > 26 ? '#b45309' : '#64748b';
        highlighted = z > 26 && [38, 47, 56, 79, 82, 92].includes(z);
      } else if (mode === 'li') {
        color = z >= 3 && z <= 5 ? '#be185d' : '#64748b';
        highlighted = z >= 3 && z <= 5;
      } else if (mode === 'fe') {
        color = z >= 24 && z <= 28 ? '#d97706' : '#64748b';
        highlighted = z >= 24 && z <= 28;
      }
      return `<g data-ab-z="${z}" class="abundance-point ${highlighted ? 'is-highlighted' : ''} ${selectedZ === z ? 'is-selected' : ''}" style="color: ${color};">
        <rect class="abundance-hit-area" x="${xOf(z) - step / 2}" y="${top}" width="${step}" height="${baseline - top}" fill="transparent" />
        <line x1="${xOf(z)}" y1="${y}" x2="${xOf(z)}" y2="${baseline}" class="abundance-stem" />
        <circle cx="${xOf(z)}" cy="${y}" r="2.8" class="abundance-dot" />
      </g>`;
    }).join('');

    const alphaRings = ALPHA_LADDER.slice(0, alphaIdx + 1)
      .map((item, idx) => {
        const entry = elementByNumber.get(item.Z);
        if (!entry || entry[3] === null) return '';
        const cy = yOf(entry[3]);
        return `<circle cx="${xOf(item.Z)}" cy="${cy}" r="${idx === alphaIdx ? 7.5 : 4.5}" fill="none" stroke="#d97706" stroke-width="${idx === alphaIdx ? 2.8 : 1.6}" />`;
      })
      .join('');

    const landmarks = [1, 2, 8, 14, 26, 38, 47, 56, 70, 79, 82, 92];
    const labels = landmarks
      .map((z) => {
        const [, symbol] = elementByNumber.get(z);
        if (z === 1 || z === 2) {
          return `<text x="${left + (z === 1 ? 0 : 14)}" y="${baseline + 19}" class="abundance-axis-text">${symbol}</text>`;
        }
        return `<text x="${xOf(z)}" y="${baseline + 19}" text-anchor="middle" class="abundance-axis-text">${symbol}</text>`;
      })
      .join('');

    svg.innerHTML = `
      <rect x="${ironBoundary}" y="${top}" width="${right - ironBoundary}" height="${baseline - top}" fill="#f1f5f9" />
      ${highlightBand}
      ${grid}
      <path d="M ${left} ${top} V ${baseline} H ${right}" fill="none" class="abundance-axis-line" />
      <line x1="${ironBoundary}" y1="${top}" x2="${ironBoundary}" y2="${baseline}" class="abundance-iron-line" />
      <text x="${ironBoundary + 9}" y="${top + 17}" class="abundance-region-label">Beyond iron (Z &gt; 26)</text>
      ${points}
      ${alphaRings}
      ${labels}
      <text x="${(left + right) / 2}" y="297" text-anchor="middle" class="abundance-region-label">Atomic number (proton count) →</text>`;
  }

  function updateInspector(z) {
    selectedZ = z;
    if (select) select.value = String(z);
    const entry = elementByNumber.get(z);
    if (!entry || !inspector) return;
    const [, symbol, name, abundance] = entry;
    if (!revealed) {
      inspector.textContent = 'Reveal real data first to inspect exact Solar System abundances.';
      return;
    }
    inspector.innerHTML =
      abundance === null
        ? `<strong>${name} (${symbol}, Z = ${z})</strong>: No stable isotope.`
        : `<strong>${name} (${symbol}, Z = ${z})</strong>: ${numberFormat.format(abundance)} atoms per 1,000,000 Si atoms · <strong>${z % 2 === 0 ? 'Even Z' : 'Odd Z'}</strong>.`;
  }

  function renderAlpha() {
    const item = ALPHA_LADDER[alphaIdx];
    if (alphaChainEl) {
      alphaChainEl.innerHTML = ALPHA_LADDER.map(
        (x, i) => `<span class="alpha-step-tag ${i <= alphaIdx ? 'is-reached' : ''} ${i === alphaIdx ? 'is-current' : ''}">${x.name}</span>`
      ).join('');
    }
    if (alphaInfoEl) {
      alphaInfoEl.innerHTML = `<strong>${item.name}</strong> · Protons: <strong>${item.Z} (even)</strong> · ${item.note}`;
    }
    if (alphaAddBtn) {
      alphaAddBtn.disabled = alphaIdx >= ALPHA_LADDER.length - 1;
      alphaAddBtn.textContent = alphaIdx === 0 ? '3 × He-4 → Carbon-12' : '+ Add Helium-4 (2p, 2n)';
    }
    if (alphaSvg) {
      const coords = [];
      for (let i = 0; i < item.A; i += 1) {
        const r = i === 0 ? 0 : 4.2 * Math.sqrt(i + 0.45);
        const t = i * 2.39996;
        coords.push({ x: 60 + r * Math.cos(t), y: 56 + r * Math.sin(t) });
      }
      const isP = assignProtonSlots(coords, item.Z);
      const dots = coords
        .map(
          (pt, i) =>
            `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.6" fill="${isP[i] ? '#dc2626' : '#64748b'}" stroke="#ffffff" stroke-width="0.6" />`
        )
        .join('');
      alphaSvg.innerHTML = `${dots}<text x="60" y="114" text-anchor="middle" fill="#475569" font-size="9.5" font-weight="600">${item.Z}p + ${item.A - item.Z}n</text>`;
    }
  }

  function updateSummary() {
    if (!summaryEl) return;
    const copy = {
      light: '<strong>Hydrogen &amp; Helium dominate</strong><p>Over 98% of ordinary matter was already H and He after the Big Bang—stars only converted a small fraction into heavier elements.</p>',
      oddo: '<strong>Oddo–Harkins zig-zag</strong><p><span class="abundance-even">Even Z</span> elements form peaks above <span class="abundance-odd">odd Z</span> neighbours because adding Helium-4 (+2 protons) builds even-Z nuclei and paired nucleons are extra stable.</p>',
      decline: '<strong>Broad Decline Past Iron (Z &gt; 26)</strong><p>Normal stellar fusion stops releasing energy at Iron (Z = 26). Heavier elements require rare supernovae and neutron-star mergers, so abundances fall sharply.</p>',
      li: '<strong>The Li–Be–B Dip (Z = 3–5)</strong><p>Lithium, Beryllium and Boron are millions of times rarer than Carbon/Oxygen because hot stellar cores quickly burn them up into Helium.</p>',
      fe: '<strong>The Iron Peak (Z = 24–28)</strong><p>Elements near Iron (Z = 26) accumulate as stellar fusion hits its energy wall—causing a prominent peak before abundance drops steeply for Z &gt; 26.</p>',
    };
    summaryEl.innerHTML = copy[mode] || copy.light;
  }

  function updateControlsUI() {
    if (revealBtn) revealBtn.hidden = true;
    if (retryBtn) retryBtn.hidden = true;
    if (controlsBar) controlsBar.hidden = false;
    if (statusEl) {
      statusEl.textContent =
        'Step through H + He, Even vs. Odd Z, and Decline Past Iron (Z > 26) on the projector, or inspect any element.';
    }
    scaleBtns.forEach((b) => {
      const active = b.dataset.abScale === scale;
      b.classList.toggle('btn-primary', active);
      b.classList.toggle('btn-secondary', !active);
      b.setAttribute('aria-pressed', String(active));
    });
    modeBtns.forEach((b) => {
      const active = b.dataset.abundanceMode === mode;
      b.classList.toggle('btn-primary', active);
      b.classList.toggle('btn-secondary', !active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  function persist() {
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'abundance-chart',
        title: titleText,
        revealed,
        scale,
        mode,
        selectedZ,
        alphaIdx,
        seenModes: Array.from(seenModes),
        answerSummary: revealed
          ? `Revealed Lodders (2025) chart · Alpha Ladder step ${alphaIdx + 1}/${ALPHA_LADDER.length}`
          : 'Prediction sketched',
        completed: revealed && (seenModes.size >= 2 || alphaIdx >= 2),
      },
      totalActivities
    );
  }

  svg?.addEventListener('pointerdown', (e) => {
    if (revealed) return;
    drawing = true;
    svg.setPointerCapture(e.pointerId);
    pathPts = [];
    const [px, py] = svgPoint(e);
    pathPts.push([Math.min(right, Math.max(left, px)), Math.min(baseline, Math.max(top, py))]);
    const p = svg.querySelector('#ab-pred-path');
    if (p) p.setAttribute('d', predPathD());
  });

  svg?.addEventListener('pointermove', (e) => {
    if (!revealed && drawing) {
      const [px, py] = svgPoint(e);
      const clampedX = Math.min(right, Math.max(left, px));
      const clampedY = Math.min(baseline, Math.max(top, py));
      const last = pathPts[pathPts.length - 1];
      if (!last || Math.hypot(last[0] - clampedX, last[1] - clampedY) >= 4) {
        pathPts.push([clampedX, clampedY]);
        const p = svg.querySelector('#ab-pred-path');
        if (p) p.setAttribute('d', predPathD());
      }
    }
  });

  svg?.addEventListener('pointerup', () => {
    drawing = false;
  });

  svg?.addEventListener('click', (e) => {
    if (!revealed) return;
    const mark = e.target.closest('[data-ab-z]');
    if (mark) {
      updateInspector(Number(mark.dataset.abZ));
      renderChart();
      persist();
    }
  });

  revealBtn?.addEventListener('click', () => {
    revealed = true;
    seenModes.add(mode);
    updateControlsUI();
    updateSummary();
    updateInspector(selectedZ);
    renderChart();
    persist();
  });

  retryBtn?.addEventListener('click', () => {
    revealed = false;
    pathPts = [];
    updateControlsUI();
    updateInspector(selectedZ);
    renderChart();
  });

  scaleBtns.forEach((b) =>
    b.addEventListener('click', () => {
      scale = b.dataset.abScale;
      updateControlsUI();
      renderChart();
      persist();
    })
  );

  modeBtns.forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.abundanceMode;
      seenModes.add(mode);
      if (mode === 'oddo') updateInspector(8);
      else if (mode === 'decline') updateInspector(79);
      else if (mode === 'li') updateInspector(3);
      else if (mode === 'fe') updateInspector(26);
      else updateInspector(1);
      updateControlsUI();
      updateSummary();
      renderChart();
      persist();
    })
  );

  select?.addEventListener('change', () => {
    updateInspector(Number(select.value));
    renderChart();
  });

  alphaAddBtn?.addEventListener('click', () => {
    if (alphaIdx < ALPHA_LADDER.length - 1) {
      alphaIdx += 1;
      seenModes.add('oddo');
      updateControlsUI();
      updateSummary();
      renderAlpha();
      updateInspector(ALPHA_LADDER[alphaIdx].Z === 28 ? 26 : ALPHA_LADDER[alphaIdx].Z);
      renderChart();
      persist();
    }
  });

  alphaResetBtn?.addEventListener('click', () => {
    alphaIdx = 0;
    renderAlpha();
    renderChart();
  });

  slideAdvanceHandlers.set(container, () => {
    if (mode === 'light') {
      modeBtns.find((b) => b.dataset.abundanceMode === 'oddo')?.click();
      return true;
    }
    if (mode === 'oddo') {
      modeBtns.find((b) => b.dataset.abundanceMode === 'decline')?.click();
      return true;
    }
    return false;
  });

  slideRetreatHandlers.set(container, () => {
    if (container.querySelector('[data-reveal-step]:not(.is-reveal-hidden)')) {
      return false;
    }
    if (mode === 'decline') {
      modeBtns.find((b) => b.dataset.abundanceMode === 'oddo')?.click();
      return true;
    }
    if (mode === 'oddo') {
      modeBtns.find((b) => b.dataset.abundanceMode === 'light')?.click();
      return true;
    }
    return false;
  });

  updateControlsUI();
  updateSummary();
  updateInspector(selectedZ);
  renderAlpha();
  renderChart();
}

/* ==========================================================================
   5. Slide 07: Nuclear Stability — Nucleon Limit & Proton-Neutron Balance
   ========================================================================== */

export function initNuclearStability(container, lessonId, totalActivities, ctx) {
  const { getLessonState, setActivityResult } = ctx;
  const activityId = container.dataset.activityId;
  const presetBtns = Array.from(container.querySelectorAll('[data-stab-preset]'));
  const svg = container.querySelector('#nuclear-stability-svg');
  const statusPill = container.querySelector('[data-stab-status]');
  const titleEl = container.querySelector('[data-stab-title]');
  const countsEl = container.querySelector('[data-stab-counts]');
  const descEl = container.querySelector('[data-stab-desc]');
  const strongBar = container.querySelector('[data-stab-strong-bar]');
  const repelBar = container.querySelector('[data-stab-repel-bar]');
  const visitedBadge = container.querySelector('[data-stab-visited]');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Nuclear Stability Explorer';

  const CASES = {
    he4: {
      name: 'Helium-4 (<sup>4</sup>He)',
      Z: 2,
      N: 2,
      stable: true,
      badge: '● STABLE · Balanced & Compact',
      strongPct: 95,
      repelPct: 14,
      desc: 'Small and perfectly balanced (2 protons, 2 neutrons). Every nucleon touches its neighbours, so the short-range strong force easily beats proton repulsion.',
    },
    c12: {
      name: 'Carbon-12 (<sup>12</sup>C)',
      Z: 6,
      N: 6,
      stable: true,
      badge: '● STABLE · Balanced (1 : 1 ratio)',
      strongPct: 88,
      repelPct: 28,
      desc: 'Equal protons and neutrons (6p, 6n) keep the nucleus compact and well inside the reach of the strong nuclear force.',
    },
    c14: {
      name: 'Carbon-14 (<sup>14</sup>C) — Too Many Neutrons',
      Z: 6,
      N: 8,
      stable: false,
      reason: 'imbalance',
      badge: '▲ UNSTABLE · Proton–Neutron Imbalance',
      strongPct: 68,
      repelPct: 32,
      desc: 'Adding extra neutrons throws off the balance! Too many neutrons makes the nucleus unstable, so one neutron turns into a proton (decaying into stable Nitrogen-14).',
    },
    o14: {
      name: 'Oxygen-14 (<sup>14</sup>O) — Too Few Neutrons',
      Z: 8,
      N: 6,
      stable: false,
      reason: 'imbalance',
      badge: '▲ UNSTABLE · Not Enough Neutron Spacing',
      strongPct: 60,
      repelPct: 64,
      desc: 'With 8 protons packed together and only 6 neutrons to space them out, proton–proton repulsion overwhelms the strong force and the nucleus quickly decays.',
    },
    fe56: {
      name: 'Iron-56 (<sup>56</sup>Fe)',
      Z: 26,
      N: 30,
      stable: true,
      badge: '● STABLE · Extra Neutrons Cushion Repulsion',
      strongPct: 84,
      repelPct: 72,
      desc: 'Medium-heavy nuclei need slightly MORE neutrons than protons (30n vs 26p) to add strong-force glue without adding positive charge. Iron-56 is one of the tightest nuclei known.',
    },
    u238: {
      name: 'Uranium-238 (<sup>238</sup>U) — Too Many Nucleons',
      Z: 92,
      N: 146,
      stable: false,
      reason: 'oversized',
      badge: '▲ UNSTABLE · Too Big for Strong Force (Z > 82)',
      strongPct: 52,
      repelPct: 96,
      desc: 'The strong nuclear force only reaches immediate neighbours, while proton repulsion pushes across the WHOLE nucleus. Past Lead (Z = 82), nuclei are simply too wide—so they shed pieces (radioactive decay), making them rare.',
    },
  };

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let activeKey = CASES[saved.activeKey] ? saved.activeKey : 'c12';
  const visited = new Set(Array.isArray(saved.visited) ? saved.visited : [activeKey]);

  function render() {
    const item = CASES[activeKey];
    presetBtns.forEach((btn) => {
      const active = btn.dataset.stabPreset === activeKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (statusPill) {
      statusPill.textContent = item.badge;
      statusPill.classList.toggle('is-stable', item.stable);
      statusPill.classList.toggle('is-unstable', !item.stable);
    }
    if (titleEl) titleEl.innerHTML = item.name;
    if (countsEl) {
      countsEl.textContent = `Protons: ${item.Z}  ·  Neutrons: ${item.N}  ·  Total nucleons: ${item.Z + item.N}`;
    }
    if (descEl) descEl.textContent = item.desc;
    if (strongBar) strongBar.style.width = `${item.strongPct}%`;
    if (repelBar) repelBar.style.width = `${item.repelPct}%`;
    if (visitedBadge) visitedBadge.textContent = `Cases explored: ${visited.size} / 6`;

    if (svg) {
      const total = item.Z + item.N;
      const drawCount = Math.min(48, total);
      const rScale = drawCount > 24 ? 7.5 : 10.5;
      const dotR = drawCount > 24 ? 5.2 : 7.4;
      const coords = [];
      for (let i = 0; i < drawCount; i += 1) {
        const r = i === 0 ? 0 : rScale * Math.sqrt(i + 0.35);
        const a = i * 2.39996;
        coords.push({ x: 180 + r * Math.cos(a), y: 104 + r * Math.sin(a) });
      }
      const pDraw = Math.round((item.Z / total) * drawCount);
      const isPArr = assignProtonSlots(coords, pDraw);
      const nodes = coords.map((pt, i) => ({ x: pt.x, y: pt.y, isP: isPArr[i] }));

      // Draw short-range strong force links between close neighbours, and proton repulsion lines where relevant
      let bonds = '';
      let closeRepel = '';
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
          if (d < rScale * 2.35) {
            bonds += `<line x1="${nodes[i].x.toFixed(1)}" y1="${nodes[i].y.toFixed(1)}" x2="${nodes[j].x.toFixed(1)}" y2="${nodes[j].y.toFixed(1)}" stroke="#10b981" stroke-width="1.6" opacity="0.55" />`;
            if (item.reason === 'imbalance' && item.Z > item.N && nodes[i].isP && nodes[j].isP) {
              closeRepel += `<line x1="${nodes[i].x.toFixed(1)}" y1="${nodes[i].y.toFixed(1)}" x2="${nodes[j].x.toFixed(1)}" y2="${nodes[j].y.toFixed(1)}" stroke="#f87171" stroke-width="2" stroke-dasharray="3 2" />`;
            }
          }
        }
      }

      let repelArcs = closeRepel;
      const protons = nodes.filter((n) => n.isP);
      if (protons.length >= 2 && item.reason === 'oversized') {
        let pA = protons[0];
        let pB = protons[protons.length - 1];
        let maxD = 0;
        for (let i = 0; i < protons.length; i += 1) {
          for (let j = i + 1; j < protons.length; j += 1) {
            const d = Math.hypot(protons[i].x - protons[j].x, protons[i].y - protons[j].y);
            if (d > maxD) {
              maxD = d;
              pA = protons[i];
              pB = protons[j];
            }
          }
        }
        repelArcs = `<line x1="${pA.x.toFixed(1)}" y1="${pA.y.toFixed(1)}" x2="${pB.x.toFixed(1)}" y2="${pB.y.toFixed(1)}" stroke="#f87171" stroke-width="2.2" stroke-dasharray="4 3" />`;
      }

      const dotsSvg = nodes
        .map(
          (n) =>
            `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${dotR}" fill="${n.isP ? '#dc2626' : '#64748b'}" stroke="#ffffff" stroke-width="1" />${
              n.isP
                ? `<text x="${n.x.toFixed(1)}" y="${(n.y + 0.4).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-size="${drawCount > 24 ? 7 : 9.5}" font-weight="700">+</text>`
                : ''
            }`
        )
        .join('');

      const reachCircle = `<circle cx="180" cy="104" r="${item.reason === 'oversized' ? 40 : 62}" fill="none" stroke="#10b981" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.7" />`;

      svg.innerHTML = `
        <rect width="360" height="215" rx="8" fill="#0b1226" />
        ${reachCircle}
        <g class="${item.stable ? '' : 'stability-wobble'}">
          ${bonds}
          ${repelArcs}
          ${dotsSvg}
        </g>
        <text x="180" y="198" text-anchor="middle" fill="#cbd5e1" font-size="11.5" font-weight="600">
          ${
            item.reason === 'oversized'
              ? 'Dashed green circle = short reach of strong force (outer protons push apart!)'
              : item.stable
                ? 'Green bonds = strong force grips every neighbour stably'
                : 'Imbalanced n:p ratio weakens nuclear grip → radioactive decay'
          }
        </text>
      `;
    }
  }

  function persist() {
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'nuclear-stability',
        title: titleText,
        activeKey,
        visited: Array.from(visited),
        answerSummary: `${visited.size}/6 nuclear stability cases explored`,
        completed: visited.size >= 4,
      },
      totalActivities
    );
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeKey = btn.dataset.stabPreset;
      visited.add(activeKey);
      render();
      persist();
    });
  });

  render();
}

/* ==========================================================================
   6. Slide 08: Universe vs. Earth's Crust Abundances
   ========================================================================== */

export function initEarthCrustComparison(container, lessonId, totalActivities, ctx) {
  const { getLessonState, setActivityResult } = ctx;
  const activityId = container.dataset.activityId;
  const viewBtns = Array.from(container.querySelectorAll('[data-crust-view]'));
  const barsContainer = container.querySelector('[data-crust-bars]');
  const cardBtns = Array.from(container.querySelectorAll('[data-crust-card]'));
  const cardAnswerEl = container.querySelector('[data-crust-answer]');
  const exploredBadge = container.querySelector('[data-crust-explored]');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || "Universe vs. Earth's Crust";

  const DATA = [
    { el: 'Hydrogen (H)', universe: 73.8, crust: 0.14, role: 'Light gas — escaped weak Earth gravity' },
    { el: 'Helium (He)', universe: 24.9, crust: 0.0, role: 'Unreactive light gas — drifted into space' },
    { el: 'Oxygen (O)', universe: 0.8, crust: 46.1, role: 'Locked into solid silicate rocks & minerals' },
    { el: 'Silicon (Si)', universe: 0.07, crust: 28.2, role: 'Backbone of crust rocks &amp; sand (SiO<sub>2</sub>)' },
    { el: 'Aluminium (Al)', universe: 0.006, crust: 8.2, role: 'Common metal locked inside clay &amp; feldspar' },
    { el: 'Iron (Fe)', universe: 0.11, crust: 5.6, role: 'Dense metal — most sank to Earth’s core!' },
    { el: 'Ca, Na, Mg, K', universe: 0.02, crust: 10.9, role: 'Rock-forming metals concentrated in crust' },
    { el: 'Carbon (C)', universe: 0.3, crust: 0.02, role: 'Essential for life, tiny share of rock mass' },
  ];

  const EXPLANATIONS = {
    hhe: '<strong>1. Where did Hydrogen &amp; Helium go?</strong> Hydrogen and Helium are ultra-light gases. When the hot young Earth formed, its gravity was too weak to hold onto free H<sub>2</sub> and He gas—so they escaped into space (unlike massive gas giants like Jupiter).',
    osi: '<strong>2. Why are Oxygen &amp; Silicon almost 75% of Earth’s crust?</strong> Oxygen and Silicon—forged inside massive stars—bond strongly together into solid silicate minerals (like quartz and feldspar). Because those rocks do not boil away easily, they stayed behind to build Earth’s rocky crust.',
    fe: '<strong>3. Where did most of Earth’s Iron go?</strong> Iron actually makes up ~32% of the whole Earth! When young Earth was molten, dense Iron sank to the centre to form Earth’s metallic core, leaving ~5.6% behind in the crust.',
    rare: '<strong>4. Why are Gold &amp; Uranium still rare on Earth?</strong> Elements heavier than Iron can only form in rare neutron-capture events (supernovae and colliding neutron stars), and very heavy nuclei (Z &gt; 82) are unstable—so Earth inherited very little of them to begin with.',
  };

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let view = ['compare', 'crust', 'universe'].includes(saved.view) ? saved.view : 'compare';
  let activeCard = EXPLANATIONS[saved.activeCard] ? saved.activeCard : 'hhe';
  const readCards = new Set(Array.isArray(saved.readCards) ? saved.readCards : [activeCard]);

  function render() {
    viewBtns.forEach((btn) => {
      const active = btn.dataset.crustView === view;
      btn.classList.toggle('btn-primary', active);
      btn.classList.toggle('btn-secondary', !active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (barsContainer) {
      barsContainer.innerHTML = DATA.map((row) => {
        const showU = view === 'compare' || view === 'universe';
        const showC = view === 'compare' || view === 'crust';
        return `<div class="crust-row">
          <div class="crust-row-label">
            <strong>${row.el}</strong>
            <span>${row.role}</span>
          </div>
          <div class="crust-row-bars">
            ${
              showU
                ? `<div class="crust-bar-line">
                    <span class="crust-bar-tag">Universe</span>
                    <div class="crust-bar-track"><div class="crust-bar-fill is-universe" style="width: ${Math.max(row.universe, row.universe > 0 ? 1.5 : 0)}%;"></div></div>
                    <span class="crust-bar-val tabular-nums">${row.universe < 0.1 && row.universe > 0 ? row.universe.toFixed(2) : row.universe.toFixed(1)}%</span>
                  </div>`
                : ''
            }
            ${
              showC
                ? `<div class="crust-bar-line">
                    <span class="crust-bar-tag">Earth’s Crust</span>
                    <div class="crust-bar-track"><div class="crust-bar-fill is-crust" style="width: ${Math.max(row.crust, row.crust > 0 ? 1.5 : 0)}%;"></div></div>
                    <span class="crust-bar-val tabular-nums">${row.crust.toFixed(1)}%</span>
                  </div>`
                : ''
            }
          </div>
        </div>`;
      }).join('');
    }

    cardBtns.forEach((btn) => {
      const active = btn.dataset.crustCard === activeCard;
      const seen = readCards.has(btn.dataset.crustCard);
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-seen', seen);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (cardAnswerEl) cardAnswerEl.innerHTML = EXPLANATIONS[activeCard];
    if (exploredBadge) exploredBadge.textContent = `Key reasons checked: ${readCards.size} / 4`;
  }

  function persist() {
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'earth-crust',
        title: titleText,
        view,
        activeCard,
        readCards: Array.from(readCards),
        answerSummary: `${readCards.size}/4 crust vs. universe reasons explored`,
        completed: readCards.size >= 4,
      },
      totalActivities
    );
  }

  viewBtns.forEach((btn) =>
    btn.addEventListener('click', () => {
      view = btn.dataset.crustView;
      render();
      persist();
    })
  );

  cardBtns.forEach((btn) =>
    btn.addEventListener('click', () => {
      activeCard = btn.dataset.crustCard;
      readCards.add(activeCard);
      render();
      persist();
    })
  );

  render();
}

/* ==========================================================================
   7. Slide 05: Extreme Conditions — Earth vs. Cosmic Temperature Ladder
   ========================================================================== */

export function initExtremeConditions(container, lessonId, totalActivities, ctx) {
  const { getLessonState, setActivityResult } = ctx;
  const activityId = container.dataset.activityId;
  const landmarkBtns = Array.from(container.querySelectorAll('[data-extreme-landmark]'));
  const slider = container.querySelector('[data-extreme-slider]');
  const tempOut = container.querySelector('[data-extreme-temp]');
  const statusEl = container.querySelector('[data-extreme-status]');
  const titleEl = container.querySelector('[data-extreme-title]');
  const atomsEl = container.querySelector('[data-extreme-atoms]');
  const fillEl = container.querySelector('[data-extreme-fill]');
  const visitedBadge = container.querySelector('[data-extreme-visited]');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Extreme Conditions: Earth vs. Space';

  const LANDMARKS = [
    {
      id: 'room',
      label: 'Classroom (20 °C)',
      logTemp: 1.3,
      tempText: '20 °C',
      zone: 'earth',
      badge: '● EARTH SURFACE · NO NUCLEAR REACTIONS',
      title: 'Classroom / Weather on Earth (~20 °C)',
      atoms: 'Atoms bounce gently and share electrons in chemistry, but nuclei stay far apart. Electrostatic repulsion keeps positive nuclei completely separated.',
    },
    {
      id: 'lava',
      label: 'Volcano Lava (1,200 °C)',
      logTemp: 3.08,
      tempText: '1,200 °C',
      zone: 'earth',
      badge: '● EARTH EXTREME · STILL ONLY CHEMICAL CHANGE',
      title: 'Molten Volcano Lava (~1,200 °C)',
      atoms: 'Hot enough to melt solid rock, yet atoms move ~10,000× too slowly to touch nuclei. Still zero new elements can form here.',
    },
    {
      id: 'earth-core',
      label: "Earth's Core (6,000 °C)",
      logTemp: 3.78,
      tempText: '~6,000 °C',
      zone: 'earth',
      badge: '● HOTTEST PLACE INSIDE EARTH · NO FUSION',
      title: "Earth's Iron Core (~6,000 °C + crushing rock pressure)",
      atoms: 'Even Earth’s hottest centre is ~2,500× cooler than the Sun’s core. No element on Earth was forged inside Earth itself.',
    },
    {
      id: 'sun-core',
      label: "Sun's Core (15M °C)",
      logTemp: 7.18,
      tempText: '~15,000,000 °C',
      zone: 'space',
      badge: '▲ STELLAR CORE · HYDROGEN FUSION IGNITES',
      title: "Inside the Sun's Core (~15 million °C)",
      atoms: 'Extreme gravity heats Hydrogen nuclei fast enough to overcome positive electrostatic repulsion, allowing the strong nuclear force to fuse H → He.',
    },
    {
      id: 'massive-core',
      label: 'Massive Star (3B °C)',
      logTemp: 9.48,
      tempText: '~3,000,000,000 °C',
      zone: 'space',
      badge: '▲ MASSIVE STAR · HEAVY SHELL FUSION',
      title: 'Massive Star Core (~3 billion °C)',
      atoms: 'Only stars >8× our Sun’s mass reach billions of degrees—overcoming stronger proton repulsion to build C, O, Ne, Mg, Si, and Fe.',
    },
    {
      id: 'supernova',
      label: 'Supernova / Merger (5B+ °C)',
      logTemp: 9.8,
      tempText: '>5,000,000,000 °C',
      zone: 'space',
      badge: '▲ COSMIC EXPLOSION · NEUTRON FLOOD',
      title: 'Supernovae & Neutron Star Mergers',
      atoms: 'Shockwaves and ultra-dense neutron floods build elements heavier than Iron (like Silver, Gold, and Uranium) and blast them into space.',
    },
  ];

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let activeId = LANDMARKS.some((l) => l.id === saved.activeId) ? saved.activeId : 'earth-core';
  const visited = new Set(Array.isArray(saved.visited) ? saved.visited : [activeId]);
  let currentLog = LANDMARKS.find((l) => l.id === activeId)?.logTemp ?? 3.78;

  function formatTempFromLog(logVal) {
    const t = Math.pow(10, logVal);
    if (t < 1e4) return `${Math.round(t).toLocaleString('en-AU')} °C`;
    if (t < 1e6) return `~${Math.round(t / 1000).toLocaleString('en-AU')} thousand °C`;
    if (t < 1e9) return `~${(t / 1e6).toFixed(1)} million °C`;
    return `~${(t / 1e9).toFixed(1)} billion °C`;
  }

  function nearestLandmark(logVal) {
    let best = LANDMARKS[0];
    let bestDist = Infinity;
    for (const lm of LANDMARKS) {
      const d = Math.abs(lm.logTemp - logVal);
      if (d < bestDist) {
        bestDist = d;
        best = lm;
      }
    }
    return best;
  }

  function render(useExactLandmarkText = true) {
    const lm = LANDMARKS.find((l) => l.id === activeId) || LANDMARKS[0];
    const pct = Math.min(100, Math.max(0, ((currentLog - 1) / 9) * 100));
    const canFuse = currentLog >= 7.0; // >= 10 million °C

    landmarkBtns.forEach((btn) => {
      const active = btn.dataset.extremeLandmark === activeId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (slider) slider.value = currentLog.toFixed(2);
    if (fillEl) {
      fillEl.style.width = `${pct}%`;
      fillEl.classList.toggle('is-fusion', canFuse);
    }
    if (tempOut) tempOut.textContent = useExactLandmarkText ? lm.tempText : formatTempFromLog(currentLog);
    if (statusEl) {
      statusEl.textContent = lm.badge;
      statusEl.classList.toggle('is-fusion', lm.zone === 'space');
    }
    if (titleEl) titleEl.textContent = lm.title;
    if (atomsEl) atomsEl.textContent = lm.atoms;
    if (visitedBadge) visitedBadge.textContent = `Landmarks explored: ${visited.size} / ${LANDMARKS.length}`;
  }

  function persist() {
    const hasEarth = ['room', 'lava', 'earth-core'].some((id) => visited.has(id));
    const hasSpace = ['sun-core', 'massive-core', 'supernova'].some((id) => visited.has(id));
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'extreme-conditions',
        title: titleText,
        activeId,
        visited: Array.from(visited),
        answerSummary: `${visited.size}/${LANDMARKS.length} Earth vs. cosmic temperatures compared`,
        completed: hasEarth && hasSpace && visited.size >= 4,
      },
      totalActivities
    );
  }

  landmarkBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeId = btn.dataset.extremeLandmark;
      const lm = LANDMARKS.find((l) => l.id === activeId);
      if (lm) currentLog = lm.logTemp;
      visited.add(activeId);
      render(true);
      persist();
    });
  });

  slider?.addEventListener('input', () => {
    currentLog = Number(slider.value);
    const near = nearestLandmark(currentLog);
    activeId = near.id;
    visited.add(activeId);
    render(false);
    persist();
  });

  render(true);
}

/* ==========================================================================
   8. Slide 06: Cosmic Origins Periodic Table (5 Origins)
   ========================================================================== */

export function initOriginsPeriodicTable(container, lessonId, totalActivities, ctx) {
  const { ELEMENTS, getLessonState, setActivityResult, escapeHtml } = ctx;
  const activityId = container.dataset.activityId;
  const filterBtns = Array.from(container.querySelectorAll('[data-origin-filter]'));
  const gridEl = container.querySelector('[data-origins-grid]');
  const filterBannerEl = container.querySelector('[data-origins-banner]');
  const inspectorEl = container.querySelector('[data-origins-inspector]');
  const visitedBadge = container.querySelector('[data-origins-visited]');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Cosmic Origins Periodic Table';

  const ORIGINS = {
    bb: {
      key: 'bb',
      label: 'Big Bang',
      short: 'Big Bang',
      color: '#7DD3FC',
      bg: '#E0F2FE',
      summary: 'Big Bang (first 20 minutes): Made Hydrogen (~75%), Helium (~25%), and tiny traces of Lithium.',
    },
    dying: {
      key: 'dying',
      label: 'Dying Low-Mass Stars',
      short: 'Dying Stars',
      color: '#6EE7B7',
      bg: '#D1FAE5',
      summary: 'Dying Low-Mass Stars (Sun-like): Release Carbon and Nitrogen in gentle nebulae, plus slow neutron capture making Sr, Ba, and Pb.',
    },
    sn: {
      key: 'sn',
      label: 'Supernovae (Massive Stars)',
      short: 'Supernovae',
      color: '#FCD34D',
      bg: '#FEF3C7',
      summary: 'Exploding Massive Stars (Supernovae): Forge and blast O, Si, Mg, S, Ca, Fe and nearby elements into space (plus cosmic-ray fragments Li, Be, B).',
    },
    ns: {
      key: 'ns',
      label: 'Neutron Star Mergers',
      short: 'Mergers',
      color: '#C4B5FD',
      bg: '#EDE9FE',
      summary: 'Neutron Star Mergers: Violent collisions flooded with free neutrons—forging most of our Gold, Platinum, Silver, and Uranium.',
    },
    hm: {
      key: 'hm',
      label: 'Human-made',
      short: 'Human-made',
      color: '#CBD5E1',
      bg: '#F1F5F9',
      summary: 'Human-made (No stable natural isotopes): Too unstable to survive since Earth formed; created in laboratories and nuclear reactors.',
    },
  };

  function getOriginWeights(z) {
    if (z === 1) return [{ key: 'bb', pct: 100 }];
    if (z === 2) return [{ key: 'bb', pct: 90 }, { key: 'dying', pct: 5 }, { key: 'sn', pct: 5 }];
    if (z === 3) return [{ key: 'bb', pct: 30 }, { key: 'dying', pct: 55 }, { key: 'sn', pct: 15 }];
    if (z === 4 || z === 5) return [{ key: 'sn', pct: 100, cosmicRayNote: true }];
    if (z === 6) return [{ key: 'dying', pct: 55 }, { key: 'sn', pct: 45 }];
    if (z === 7) return [{ key: 'dying', pct: 75 }, { key: 'sn', pct: 25 }];
    if (z === 8) return [{ key: 'sn', pct: 100 }];
    if (z === 9) return [{ key: 'dying', pct: 50 }, { key: 'sn', pct: 50 }];
    if (z >= 10 && z <= 21) return [{ key: 'sn', pct: 100 }];
    if (z >= 22 && z <= 28) return [{ key: 'sn', pct: 80 }, { key: 'dying', pct: 20 }]; // massive SN + exploding white dwarfs
    if (z >= 29 && z <= 36) return [{ key: 'sn', pct: 85 }, { key: 'dying', pct: 15 }];
    if (z === 37) return [{ key: 'dying', pct: 50 }, { key: 'ns', pct: 50 }];
    if (z >= 38 && z <= 40) return [{ key: 'dying', pct: 85 }, { key: 'ns', pct: 15 }];
    if (z === 41 || z === 42) return [{ key: 'dying', pct: 70 }, { key: 'ns', pct: 30 }];
    if (z === 43 || z === 61) return [{ key: 'hm', pct: 100 }];
    if (z === 44 || z === 45 || z === 46 || z === 48 || z === 49) return [{ key: 'dying', pct: 45 }, { key: 'ns', pct: 55 }];
    if (z === 47) return [{ key: 'ns', pct: 80 }, { key: 'dying', pct: 20 }];
    if (z === 50) return [{ key: 'dying', pct: 70 }, { key: 'ns', pct: 30 }];
    if (z >= 51 && z <= 55) return [{ key: 'ns', pct: 75 }, { key: 'dying', pct: 25 }];
    if (z >= 56 && z <= 60) return [{ key: 'dying', pct: 80 }, { key: 'ns', pct: 20 }];
    if (z === 62 || z === 64) return [{ key: 'ns', pct: 65 }, { key: 'dying', pct: 35 }];
    if (z === 63 || (z >= 65 && z <= 69)) return [{ key: 'ns', pct: 85 }, { key: 'dying', pct: 15 }];
    if (z >= 70 && z <= 72) return [{ key: 'dying', pct: 45 }, { key: 'ns', pct: 55 }];
    if (z === 73 || z === 74) return [{ key: 'dying', pct: 55 }, { key: 'ns', pct: 45 }];
    if (z >= 75 && z <= 79) return [{ key: 'ns', pct: 95 }, { key: 'dying', pct: 5 }];
    if (z === 80) return [{ key: 'dying', pct: 60 }, { key: 'ns', pct: 40 }];
    if (z === 81 || z === 82) return [{ key: 'dying', pct: 80 }, { key: 'ns', pct: 20 }];
    if (z === 83) return [{ key: 'dying', pct: 25 }, { key: 'ns', pct: 75 }];
    if (z >= 84 && z <= 92) return [{ key: 'ns', pct: 100 }];
    return [{ key: 'hm', pct: 100 }];
  }

  function tileGradient(weights) {
    if (weights.length === 1) return ORIGINS[weights[0].key].color;
    const stops = [];
    let acc = 0;
    weights.forEach((w) => {
      const c = ORIGINS[w.key].color;
      stops.push(`${c} ${acc}%`);
      acc += w.pct;
      stops.push(`${c} ${acc}%`);
    });
    return `linear-gradient(90deg, ${stops.join(', ')})`;
  }

  function describeElementOrigin(el, weights) {
    if (el.number === 1) return 'Made directly from free protons in the first 20 minutes after the Big Bang—never forged inside stars.';
    if (el.number === 2) return 'Mostly made in the Big Bang (~25% of cosmic mass), with a small top-up from Hydrogen fusion inside stars.';
    if (el.number === 3) return 'Trace Lithium formed in the Big Bang, while dying low-mass stars and cosmic rays boosted it slightly. Most is destroyed inside hot stars.';
    if (el.number === 4 || el.number === 5) return 'Beryllium and Boron are skipped/destroyed in stars! They form when fast cosmic rays from supernovae smash heavier Carbon/Oxygen nuclei apart in space.';
    if (el.number === 6 || el.number === 7) return 'Built inside stars by Helium fusion; dying Sun-like stars puff Carbon and Nitrogen gently into space, while supernovae scatter the rest.';
    if (el.number >= 8 && el.number <= 21) return 'Forged in the hot concentric fusion shells of massive stars and blasted across space during supernova explosions.';
    if (el.number >= 22 && el.number <= 28) return 'Iron-group elements mark the fusion energy limit in massive stars—released by supernovae and exploding white dwarfs from dying stars.';
    if (el.number === 43 || el.number === 61 || el.number >= 93) return 'Has no long-lived stable isotopes, so any primordial atoms decayed long ago. Synthesised by humans in labs and reactors.';
    if (el.number >= 84 && el.number <= 89) return 'Unstable radioactive elements formed today mainly as decay products of Neutron Star Merger Thorium and Uranium.';
    if (el.number >= 90 && el.number <= 92) return 'Built only in extreme rapid neutron-capture events during Neutron Star Mergers; radioactive decay makes them rare.';
    const top = weights[0];
    if (top.key === 'ns') return 'Heavier than Iron—forged mainly by rapid neutron capture when two ultra-dense neutron stars collide and merge.';
    return 'Built beyond Iron via slow neutron capture inside swollen, dying low-mass stars, with extra contributions from neutron star mergers.';
  }

  const saved = getLessonState(lessonId).activities?.[activityId] || {};
  let activeFilter = saved.activeFilter === 'all' || ORIGINS[saved.activeFilter] ? saved.activeFilter : 'all';
  let selectedZ = Number.isInteger(saved.selectedZ) && saved.selectedZ >= 1 && saved.selectedZ <= 118 ? saved.selectedZ : 79;
  const visitedFilters = new Set(Array.isArray(saved.visitedFilters) ? saved.visitedFilters : []);

  function buildGridOnce() {
    if (!gridEl || gridEl.dataset.built === 'true') return;
    const fragments = [];
    for (let g = 1; g <= 18; g += 1) {
      fragments.push(`<div class="pt-group-label" style="grid-column:${g};grid-row:1;">${g}</div>`);
    }
    fragments.push(`<button type="button" class="pt-fblock-marker" data-jump-z="57" style="grid-column:3;grid-row:7;">57–71<br/>La–Lu</button>`);
    fragments.push(`<button type="button" class="pt-fblock-marker" data-jump-z="89" style="grid-column:3;grid-row:8;">89–103<br/>Ac–Lr</button>`);
    fragments.push(`<div class="pt-fblock-label" style="grid-column:1 / 4;grid-row:10;">Lanthanides</div>`);
    fragments.push(`<div class="pt-fblock-label" style="grid-column:1 / 4;grid-row:11;">Actinides</div>`);

    ELEMENTS.forEach((el) => {
      const weights = getOriginWeights(el.number);
      const col = el.fCol || el.group;
      const row = el.fCol ? (el.number >= 89 ? 11 : 10) : el.period + 1;
      const bg = tileGradient(weights);
      const isCosmicRay = weights.some((w) => w.cosmicRayNote);
      fragments.push(`
        <button
          type="button"
          class="pt-tile opt-tile ${isCosmicRay ? 'opt-tile-cosmic-ray' : ''}"
          data-opt-z="${el.number}"
          style="grid-column:${col};grid-row:${row};background:${bg};"
          aria-label="${escapeHtml(el.name)} (${el.symbol}, atomic number ${el.number})"
        >
          <span class="pt-num">${el.number}</span>
          <span class="pt-sym">${escapeHtml(el.symbol)}</span>
          <span class="pt-name-mini">${escapeHtml(el.name)}</span>
        </button>
      `);
    });

    gridEl.innerHTML = fragments.join('');
    gridEl.dataset.built = 'true';

    gridEl.querySelectorAll('[data-opt-z]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedZ = Number(btn.dataset.optZ);
        render();
        persist();
      });
    });

    gridEl.querySelectorAll('[data-jump-z]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedZ = Number(btn.dataset.jumpZ);
        render();
        persist();
      });
    });
  }

  function render() {
    buildGridOnce();

    filterBtns.forEach((btn) => {
      const active = btn.dataset.originFilter === activeFilter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (filterBannerEl) {
      filterBannerEl.textContent =
        activeFilter === 'all'
          ? 'Showing all 5 main cosmic origins. Click any origin button above or click an element tile to inspect how it formed.'
          : ORIGINS[activeFilter].summary;
    }

    gridEl?.querySelectorAll('[data-opt-z]').forEach((btn) => {
      const z = Number(btn.dataset.optZ);
      const weights = getOriginWeights(z);
      const matches = activeFilter === 'all' || weights.some((w) => w.key === activeFilter && w.pct >= 15);
      btn.classList.toggle('is-dimmed', !matches);
      btn.classList.toggle('is-selected', z === selectedZ);
    });

    const el = ELEMENTS.find((item) => item.number === selectedZ) || ELEMENTS[0];
    const weights = getOriginWeights(el.number);
    if (inspectorEl) {
      const barsHtml = weights
        .map((w) => {
          const info = ORIGINS[w.key];
          return `<div class="opt-origin-bar-row">
            <span class="opt-origin-name">${w.cosmicRayNote ? 'Supernovae (Cosmic-ray knock-ons)' : info.label}</span>
            <div class="opt-origin-track"><div class="opt-origin-fill" style="width:${w.pct}%;background-color:${info.color};"></div></div>
            <span class="tabular-nums" style="font-weight:700;text-align:right;">${w.pct}%</span>
          </div>`;
        })
        .join('');

      inspectorEl.innerHTML = `
        <div class="opt-inspector-head">
          <div class="opt-inspector-badge" style="background:${tileGradient(weights)};">
            <span class="pt-num">Z = ${el.number}</span>
            <span class="pt-sym">${escapeHtml(el.symbol)}</span>
          </div>
          <div>
            <h3 style="margin:0;font-size:1.05rem;">${escapeHtml(el.name)}</h3>
            <p style="margin:2px 0 0;font-size:0.78rem;color:var(--text-muted);">${escapeHtml(el.categoryLabel)} · Mass ${escapeHtml(el.mass)}</p>
          </div>
        </div>
        <div class="opt-origin-bars">${barsHtml}</div>
        <p style="margin:0;font-size:0.86rem;line-height:1.45;color:var(--text-body);">${describeElementOrigin(el, weights)}</p>
      `;
    }

    if (visitedBadge) {
      visitedBadge.textContent = `Origins explored: ${visitedFilters.size} / 5`;
    }
  }

  function persist() {
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'origins-periodic-table',
        title: titleText,
        activeFilter,
        selectedZ,
        visitedFilters: Array.from(visitedFilters),
        answerSummary: `${visitedFilters.size}/5 element origins explored (inspecting ${ELEMENTS.find((e) => e.number === selectedZ)?.symbol || 'Au'})`,
        completed: visitedFilters.size >= 3,
      },
      totalActivities
    );
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.originFilter;
      if (activeFilter !== 'all') visitedFilters.add(activeFilter);
      render();
      persist();
    });
  });

  render();
}

