/**
 * Lesson 3 Consolidation Worksheet renderer & Teacher Answer Key toggle.
 * Renders vector SVGs for:
 *  1) Massive star concentric fusion shells (student blanks + key labels)
 *  2) Solar System abundance curve from Lodders (2025) data (log scale Z = 1–92)
 *  3) Nuclear stability spacer models (He-4, O-14, U-238)
 */

import { SOLAR_ABUNDANCES } from './solar-abundances.js';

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

function renderStarLayersDiagram() {
  const mount = document.getElementById('ws-l3-star-mount');
  if (!mount) return;

  const shells = [
    { r: 74, fill: '#E0F2FE', stroke: '#0284C7', labelY: 20, answer: 'Hydrogen (H)', targetY: 22 },
    { r: 58, fill: '#FEF3C7', stroke: '#D97706', labelY: 50, answer: 'Helium (He)', targetY: 44 },
    { r: 43, fill: '#D1FAE5', stroke: '#059669', labelY: 80, answer: 'C, O, Ne, Mg', targetY: 66 },
    { r: 28, fill: '#EDE9FE', stroke: '#7C3AED', labelY: 110, answer: 'Silicon (Si)', targetY: 85 },
    { r: 14, fill: '#FEE2E2', stroke: '#DC2626', labelY: 140, answer: 'Iron core (Fe)', targetY: 96 },
  ];

  const cx = 82;
  const cy = 96;

  const circles = shells
    .map(
      (s) =>
        `<circle cx="${cx}" cy="${cy}" r="${s.r}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="1.3" />`
    )
    .join('');

  const callouts = shells
    .map((s, idx) => {
      const startX = cx + Math.sqrt(Math.max(16, s.r * s.r - (s.targetY - cy) * (s.targetY - cy))) * 0.65;
      const lineEndX = 166;
      return `
        <line x1="${startX.toFixed(1)}" y1="${s.targetY}" x2="${lineEndX}" y2="${s.labelY}" stroke="#475569" stroke-width="1" stroke-dasharray="2.5 2" />
        <circle cx="${startX.toFixed(1)}" cy="${s.targetY}" r="2.2" fill="#0F172A" />
        <text x="${lineEndX + 4}" y="${s.labelY + 3}" font-size="8.5" font-weight="700" fill="#475569">${idx + 1}.</text>
        <line class="ws-student-blank" x1="${lineEndX + 16}" y1="${s.labelY + 5}" x2="262" y2="${s.labelY + 5}" stroke="#64748B" stroke-width="1" />
        <g class="ws-key-svg-layer">
          <text x="${lineEndX + 17}" y="${s.labelY + 3}" font-size="8.8" font-weight="700" fill="#B91C1C">${s.answer}</text>
        </g>
      `;
    })
    .join('');

  mount.innerHTML = `
    <svg class="ws-l3-svg" viewBox="0 0 268 176" role="img" aria-label="Cross-section of a massive star showing 5 concentric fusion shells">
      ${circles}
      ${callouts}
      <text x="${cx}" y="170" text-anchor="middle" font-size="8" font-weight="600" fill="#475569">Hottest at centre (~3B °C)</text>
    </svg>
  `;
}

function renderAbundanceDiagram() {
  const mount = document.getElementById('ws-l3-abundance-mount');
  if (!mount) return;

  const left = 36;
  const right = 342;
  const top = 16;
  const bottom = 128;
  const minLog = -4;
  const maxLog = 11;

  const xOf = (z) => left + ((z - 1) / 91) * (right - left);
  const yOf = (val) => {
    const lv = Math.min(maxLog, Math.max(minLog, Math.log10(val)));
    return bottom - ((lv - minLog) / (maxLog - minLog)) * (bottom - top);
  };

  const gridLines = [10, 6, 2, -2]
    .map((exp) => {
      const y = bottom - ((exp - minLog) / (maxLog - minLog)) * (bottom - top);
      return `
        <line x1="${left}" y1="${y.toFixed(1)}" x2="${right}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="0.9" />
        <text x="${left - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="7.5" fill="#64748B">10^${exp}</text>
      `;
    })
    .join('');

  const pts = [];
  const bars = [];
  SOLAR_ABUNDANCES.forEach(([z, , , val]) => {
    if (val === null) return;
    const x = xOf(z);
    const y = yOf(val);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    const even = z % 2 === 0;
    bars.push(
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${z === 1 || z === 2 || z === 6 || z === 8 || z === 26 ? 2.6 : 1.5}" fill="${even ? '#0284C7' : '#64748B'}" />`
    );
  });

  const feX = xOf(26);
  const liX = xOf(4);
  const liY = yOf(0.657);
  const hX = xOf(1);
  const hY = yOf(2.81e10);
  const oX = xOf(8);
  const oY = yOf(1.62e7);
  const feY = yOf(8.74e5);

  mount.innerHTML = `
    <svg class="ws-l3-svg" viewBox="0 0 356 150" role="img" aria-label="Solar System element abundance curve from Hydrogen Z=1 to Uranium Z=92">
      <rect x="${feX.toFixed(1)}" y="${top}" width="${(right - feX).toFixed(1)}" height="${bottom - top}" fill="#F8FAFC" />
      ${gridLines}
      <path d="M ${left} ${top} V ${bottom} H ${right}" fill="none" stroke="#334155" stroke-width="1.2" />
      <line x1="${feX.toFixed(1)}" y1="${top}" x2="${feX.toFixed(1)}" y2="${bottom}" stroke="#DC2626" stroke-width="1.1" stroke-dasharray="3 2.5" />
      <polyline points="${pts.join(' ')}" fill="none" stroke="#0F172A" stroke-width="1.25" />
      ${bars.join('')}

      <text x="${hX + 6}" y="${hY + 4}" font-size="8" font-weight="700" fill="#0F172A">H, He</text>
      <text x="${liX + 6}" y="${liY + 9}" font-size="7.5" font-weight="700" fill="#B45309">Li–Be–B dip</text>
      <text x="${oX + 4}" y="${oY - 4}" font-size="7.5" font-weight="700" fill="#0369A1">C, O (even Z)</text>
      <text x="${feX + 4}" y="${feY - 5}" font-size="7.5" font-weight="700" fill="#B91C1C">Fe (Z=26)</text>
      <text x="${(feX + right) / 2}" y="${top + 11}" text-anchor="middle" font-size="7.5" font-weight="600" fill="#475569">Z &gt; 26 (Supernovae &amp; Mergers)</text>

      <text x="${xOf(1)}" y="${bottom + 11}" text-anchor="middle" font-size="7.5" fill="#475569">1 (H)</text>
      <text x="${xOf(26)}" y="${bottom + 11}" text-anchor="middle" font-size="7.5" fill="#475569">26 (Fe)</text>
      <text x="${xOf(56)}" y="${bottom + 11}" text-anchor="middle" font-size="7.5" fill="#475569">56 (Ba)</text>
      <text x="${xOf(79)}" y="${bottom + 11}" text-anchor="middle" font-size="7.5" fill="#475569">79 (Au)</text>
      <text x="${xOf(92) - 4}" y="${bottom + 11}" text-anchor="middle" font-size="7.5" fill="#475569">92 (U)</text>
    </svg>
  `;
}

function renderStabilityDiagrams() {
  const grid = document.getElementById('ws-l3-stability-grid');
  if (!grid) return;

  const CASES = [
    {
      title: 'Helium-4 (<sup>4</sup>He)',
      ariaTitle: 'Helium-4 (4He)',
      meta: '2p<sup>+</sup>, 2n<sup>0</sup> · Stable',
      Z: 2,
      total: 4,
      draw: 4,
      mode: 'stable',
      caption: 'Balanced & compact: neutrons space protons apart.',
    },
    {
      title: 'Oxygen-14 (<sup>14</sup>O)',
      ariaTitle: 'Oxygen-14 (14O)',
      meta: '8p<sup>+</sup>, 6n<sup>0</sup> · Unstable',
      Z: 8,
      total: 14,
      draw: 14,
      mode: 'imbalance',
      caption: 'Too few neutrons: close protons repel hard.',
    },
    {
      title: 'Uranium-238 (<sup>238</sup>U)',
      ariaTitle: 'Uranium-238 (238U)',
      meta: '92p<sup>+</sup>, 146n<sup>0</sup> · Unstable',
      Z: 92,
      total: 238,
      draw: 42,
      mode: 'oversized',
      caption: 'Too wide: dashed circle = short strong-force reach.',
    },
  ];

  grid.innerHTML = CASES.map((c) => {
    const rScale = c.draw > 20 ? 5.1 : c.draw > 6 ? 6.9 : 8.5;
    const dotR = c.draw > 20 ? 3.7 : 5.2;
    const coords = [];
    for (let i = 0; i < c.draw; i += 1) {
      const r = i === 0 ? 0 : rScale * Math.sqrt(i + 0.35);
      const a = i * 2.39996;
      coords.push({ x: 75 + r * Math.cos(a), y: 45 + r * Math.sin(a) });
    }
    const pDraw = Math.round((c.Z / c.total) * c.draw);
    const isPArr = assignProtonSlots(coords, pDraw);
    const nodes = coords.map((pt, i) => ({ x: pt.x, y: pt.y, isP: isPArr[i] }));

    let repelSvg = '';
    if (c.mode === 'imbalance') {
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          if (nodes[i].isP && nodes[j].isP) {
            const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
            if (d < rScale * 2.35) {
              repelSvg += `<line x1="${nodes[i].x.toFixed(1)}" y1="${nodes[i].y.toFixed(1)}" x2="${nodes[j].x.toFixed(1)}" y2="${nodes[j].y.toFixed(1)}" stroke="#DC2626" stroke-width="1.4" stroke-dasharray="2.5 1.5" />`;
            }
          }
        }
      }
    } else if (c.mode === 'oversized') {
      const protons = nodes.filter((n) => n.isP);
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
      repelSvg = `<line x1="${pA.x.toFixed(1)}" y1="${pA.y.toFixed(1)}" x2="${pB.x.toFixed(1)}" y2="${pB.y.toFixed(1)}" stroke="#DC2626" stroke-width="1.6" stroke-dasharray="3 2" />`;
    }

    const reachCircle =
      c.mode === 'oversized'
        ? '<circle cx="75" cy="45" r="26" fill="none" stroke="#059669" stroke-width="1.3" stroke-dasharray="3 2.5" />'
        : '';

    const dotsSvg = nodes
      .map(
        (n) =>
          `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${dotR}" fill="${n.isP ? '#DC2626' : '#64748B'}" stroke="#FFFFFF" stroke-width="0.7" />${
            n.isP
              ? `<text x="${n.x.toFixed(1)}" y="${(n.y + 0.3).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="${c.draw > 20 ? 5.2 : 7}" font-weight="700">+</text>`
              : ''
          }`
      )
      .join('');

    return `
      <article class="ws-l3-stab-card">
        <div class="ws-l3-stab-head">
          <strong>${c.title}</strong>
          <span class="tabular-nums">${c.meta}</span>
        </div>
        <svg class="ws-l3-svg" viewBox="0 0 150 92" role="img" aria-label="${c.ariaTitle} nucleus model">
          <rect width="150" height="92" rx="4" fill="#F8FAFC" stroke="#E2E8F0" />
          ${reachCircle}
          ${repelSvg}
          ${dotsSvg}
        </svg>
        <p class="ws-l3-stab-cap">${c.caption}</p>
      </article>
    `;
  }).join('');
}

function initWorksheetControls() {
  const modeButtons = Array.from(document.querySelectorAll('[data-ws-mode]'));
  const banner = document.getElementById('ws-mode-banner');
  const printBtn = document.getElementById('ws-print-btn');

  function setMode(mode) {
    const nextMode = mode === 'key' ? 'key' : 'student';
    document.body.dataset.worksheetMode = nextMode;

    modeButtons.forEach((btn) => {
      const active = btn.dataset.wsMode === nextMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (banner) {
      banner.textContent =
        nextMode === 'key'
          ? 'Teacher Answer Key — model answers and labelled diagrams visible for projection or printing.'
          : 'Student Copy — blank spaces formatted for handwriting on 1 double-sided A4 page.';
    }
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setMode(btn.dataset.wsMode);
    });
  });

  if (printBtn) {
    printBtn.addEventListener('click', () => {
      window.print();
    });
  }

  setMode('student');
}

function init() {
  renderStarLayersDiagram();
  renderAbundanceDiagram();
  renderStabilityDiagrams();
  initWorksheetControls();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
