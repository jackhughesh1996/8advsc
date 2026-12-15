/**
 * Shared Safe Stimulus Renderer & Schema Validator
 *
 * Renders declarative structured JSON stimuli (particle diagrams, data tables,
 * stacked nuclide equations, scientific SVG graphs, Periodic Table snippets,
 * and optional uploaded/local images) consistently across:
 *  - Spaced Practice (Plain Practice & Isotope Surge)
 *  - Formative Tests (Fixed & Adaptive, student live & released views)
 *  - Teacher Question Bank & Review Studio
 */

import { SOLAR_ABUNDANCES } from '../elements-and-compounds/assets/solar-abundances.js';

export const VALID_STIMULUS_KINDS = new Set([
  'particle_box',
  'data_table',
  'nuclide_equation',
  'svg_graph',
  'periodic_snippet',
  'image',
]);

let stimInputNonceSeq = 0;

function nextNoAutofillAttrs(prefix = 'qb-ans') {
  stimInputNonceSeq += 1;
  const nonce = `${Date.now().toString(36)}_${stimInputNonceSeq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return `name="${prefix}-${nonce}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-form-type="other"`;
}

function esc(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeImageSrc(src) {
  const s = String(src || '').trim();
  if (!s || s.length > 1000) return false;
  if (s.startsWith('https://')) {
    try {
      const u = new URL(s);
      return u.protocol === 'https:';
    } catch {
      return false;
    }
  }
  if (/^\.\/[a-zA-Z0-9_./-]+\.(png|jpe?g|webp|gif|svg)$/i.test(s) && !s.includes('..')) {
    return true;
  }
  return false;
}

/**
 * Validate a declarative stimulus object. Returns array of error strings (empty if valid).
 */
export function validateStimulus(stimulus) {
  if (stimulus == null) return [];
  if (typeof stimulus !== 'object' || Array.isArray(stimulus)) {
    return ['stimulus must be a JSON object.'];
  }
  const errors = [];
  if (!VALID_STIMULUS_KINDS.has(stimulus.kind)) {
    errors.push(`Unsupported stimulus.kind "${stimulus.kind || ''}".`);
    return errors;
  }

  if (stimulus.kind === 'particle_box') {
    if (!Array.isArray(stimulus.species) || stimulus.species.length === 0) {
      errors.push('particle_box stimulus must include a non-empty species[] array.');
    }
    if (!Array.isArray(stimulus.particles) || stimulus.particles.length === 0) {
      errors.push('particle_box stimulus must include a non-empty particles[] array.');
    }
  } else if (stimulus.kind === 'data_table') {
    if (!Array.isArray(stimulus.headers) || stimulus.headers.length < 2) {
      errors.push('data_table stimulus must have at least 2 headers.');
    }
    if (!Array.isArray(stimulus.rows) || stimulus.rows.length === 0) {
      errors.push('data_table stimulus must have at least 1 row.');
    }
  } else if (stimulus.kind === 'nuclide_equation') {
    if (!Array.isArray(stimulus.reactants) || stimulus.reactants.length === 0) {
      errors.push('nuclide_equation stimulus must include reactants[].');
    }
    if (!Array.isArray(stimulus.products) || stimulus.products.length === 0) {
      errors.push('nuclide_equation stimulus must include products[].');
    }
  } else if (stimulus.kind === 'svg_graph') {
    const validGraphs = new Set(['cosmic_abundance', 'binding_energy', 'decay_curve', 'shell_diagram']);
    if (!validGraphs.has(stimulus.graphType)) {
      errors.push(`svg_graph stimulus has unsupported graphType "${stimulus.graphType || ''}".`);
    }
  } else if (stimulus.kind === 'periodic_snippet') {
    if (!Array.isArray(stimulus.highlightSymbols) || stimulus.highlightSymbols.length === 0) {
      errors.push('periodic_snippet stimulus must specify at least one symbol in highlightSymbols[].');
    }
  } else if (stimulus.kind === 'image') {
    if (!isSafeImageSrc(stimulus.src)) {
      errors.push('image stimulus must use an HTTPS URL or clean relative path (./assets/images/...).');
    }
    if (!String(stimulus.alt || '').trim() || String(stimulus.alt || '').trim().length < 5) {
      errors.push('image stimulus must include descriptive alt text (at least 5 characters).');
    }
  }

  return errors;
}

function stripNestedArraysForFirestore(val, insideArray = false) {
  if (Array.isArray(val)) {
    const mapped = val.map((item) => stripNestedArraysForFirestore(item, true));
    return insideArray ? { __nestedArray: mapped } : mapped;
  }
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      out[k] = stripNestedArraysForFirestore(v, false);
    }
    return out;
  }
  return val;
}

function restoreNestedArraysFromFirestore(val) {
  if (Array.isArray(val)) {
    return val.map((item) => restoreNestedArraysFromFirestore(item));
  }
  if (val && typeof val === 'object') {
    if (Array.isArray(val.__nestedArray) && Object.keys(val).length === 1) {
      return val.__nestedArray.map((item) => restoreNestedArraysFromFirestore(item));
    }
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = restoreNestedArraysFromFirestore(v);
    }
    return out;
  }
  return val;
}

/**
 * Convert any valid stimulus object into a Cloud Firestore-safe representation
 * free of nested arrays (particle_box bonds -> { a, b }, data_table rows -> { cells }).
 */
export function encodeStimulusForFirestore(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (validateStimulus(raw).length > 0) return null;
  let clone;
  try {
    clone = JSON.parse(JSON.stringify(raw));
  } catch {
    return null;
  }

  if (clone.kind === 'particle_box' && Array.isArray(clone.particles)) {
    clone.particles = clone.particles.map((p) => {
      if (!p || typeof p !== 'object' || !Array.isArray(p.bonds)) return p;
      return {
        ...p,
        bonds: p.bonds
          .map((bond) => {
            if (Array.isArray(bond) && bond.length >= 2) {
              return { a: Number(bond[0]), b: Number(bond[1]) };
            }
            if (bond && typeof bond === 'object' && bond.a != null && bond.b != null) {
              return { a: Number(bond.a), b: Number(bond.b) };
            }
            return null;
          })
          .filter(Boolean),
      };
    });
  } else if (clone.kind === 'data_table' && Array.isArray(clone.rows)) {
    clone.rows = clone.rows.map((row) => {
      if (Array.isArray(row)) return { cells: row };
      if (row && typeof row === 'object' && Array.isArray(row.cells)) return { cells: row.cells };
      return { cells: [] };
    });
  }

  return stripNestedArraysForFirestore(clone, false);
}

/**
 * Restore a Firestore-encoded stimulus back into canonical JSON form
 * (particle_box bonds -> [a, b], data_table rows -> [...cells]).
 */
export function decodeStimulusFromFirestore(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let clone;
  try {
    clone = restoreNestedArraysFromFirestore(JSON.parse(JSON.stringify(raw)));
  } catch {
    return null;
  }

  if (clone.kind === 'particle_box' && Array.isArray(clone.particles)) {
    clone.particles = clone.particles.map((p) => {
      if (!p || typeof p !== 'object' || !Array.isArray(p.bonds)) return p;
      return {
        ...p,
        bonds: p.bonds
          .map((bond) => {
            if (Array.isArray(bond) && bond.length >= 2) return [Number(bond[0]), Number(bond[1])];
            if (bond && typeof bond === 'object' && bond.a != null && bond.b != null) {
              return [Number(bond.a), Number(bond.b)];
            }
            return null;
          })
          .filter(Boolean),
      };
    });
  } else if (clone.kind === 'data_table' && Array.isArray(clone.rows)) {
    clone.rows = clone.rows.map((row) => {
      if (Array.isArray(row)) return row;
      if (row && typeof row === 'object' && Array.isArray(row.cells)) return row.cells;
      return [];
    });
  }

  return clone;
}

const SPECIES_PALETTE = {
  blue: { fill: '#0284c7', stroke: '#0369a1', text: '#ffffff' },
  red: { fill: '#dc2626', stroke: '#991b1b', text: '#ffffff' },
  amber: { fill: '#d97706', stroke: '#92400e', text: '#ffffff' },
  emerald: { fill: '#059669', stroke: '#065f46', text: '#ffffff' },
  green: { fill: '#059669', stroke: '#065f46', text: '#ffffff' },
  teal: { fill: '#0d9488', stroke: '#115e59', text: '#ffffff' },
  slate: { fill: '#475569', stroke: '#1e293b', text: '#ffffff' },
  white: { fill: '#f8fafc', stroke: '#334155', text: '#0f172a' },
  violet: { fill: '#7c3aed', stroke: '#5b21b6', text: '#ffffff' },
  purple: { fill: '#7c3aed', stroke: '#5b21b6', text: '#ffffff' },
};

function renderParticleBox(stimulus) {
  const speciesMap = new Map();
  const speciesList = Array.isArray(stimulus.species) ? stimulus.species : [];
  for (const sp of speciesList) {
    const pal = SPECIES_PALETTE[sp.color] || SPECIES_PALETTE.blue;
    speciesMap.set(sp.id, {
      id: sp.id,
      label: sp.label || sp.id,
      radius: Number(sp.radius || 11),
      symbol: sp.symbol || '',
      ...pal,
    });
  }

  const w = 360;
  const h = 176;
  const svgParts = [
    `<rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>`,
  ];

  // Optional subtle container grid dots for spatial reference
  for (const p of stimulus.particles || []) {
    const cx = Number(p.x || 50);
    const cy = Number(p.y || 50);
    const atoms = Array.isArray(p.atoms) ? p.atoms : [{ species: p.species, dx: 0, dy: 0 }];

    // Draw covalent/lattice bond connectors first so spheres sit cleanly on top
    if (Array.isArray(p.bonds)) {
      for (const bond of p.bonds) {
        const aIdx = Array.isArray(bond) ? bond[0] : bond?.a;
        const bIdx = Array.isArray(bond) ? bond[1] : bond?.b;
        const a = atoms[aIdx];
        const b = atoms[bIdx];
        if (!a || !b) continue;
        svgParts.push(
          `<line x1="${cx + Number(a.dx || 0)}" y1="${cy + Number(a.dy || 0)}" x2="${cx + Number(b.dx || 0)}" y2="${cy + Number(b.dy || 0)}" stroke="#64748b" stroke-width="3.2" stroke-linecap="round"/>`
        );
      }
    }

    for (const atom of atoms) {
      const sp = speciesMap.get(atom.species) || {
        fill: '#0284c7',
        stroke: '#0369a1',
        text: '#ffffff',
        radius: 11,
        symbol: '',
      };
      const ax = cx + Number(atom.dx || 0);
      const ay = cy + Number(atom.dy || 0);
      const r = Number(atom.radius || sp.radius || 11);
      svgParts.push(
        `<circle cx="${ax}" cy="${ay}" r="${r}" fill="${sp.fill}" stroke="${sp.stroke}" stroke-width="1.6"/>`
      );
      if (sp.symbol) {
        svgParts.push(
          `<text x="${ax}" y="${ay + 3.5}" text-anchor="middle" font-size="9.5" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="${sp.text}">${esc(sp.symbol)}</text>`
        );
      }
    }
  }

  const legendHtml = speciesList.length
    ? `<div class="qb-stim-legend" aria-label="Particle key">
        ${speciesList
          .map((sp) => {
            const pal = SPECIES_PALETTE[sp.color] || SPECIES_PALETTE.blue;
            return `<span class="qb-stim-legend-item">
              <span class="qb-stim-swatch" style="background:${pal.fill};border-color:${pal.stroke};" aria-hidden="true"></span>
              <span>${esc(sp.label)}${sp.symbol ? ` (${esc(sp.symbol)})` : ''}</span>
            </span>`;
          })
          .join('')}
      </div>`
    : '';

  return `
    <figure class="qb-stimulus qb-stimulus-particle" data-stimulus-kind="particle_box">
      ${stimulus.title ? `<div class="qb-stim-title">${esc(stimulus.title)}</div>` : ''}
      <div class="qb-stim-svg-wrap">
        <svg viewBox="0 0 ${w} ${h}" class="qb-stim-svg" role="img" aria-label="${esc(stimulus.ariaLabel || stimulus.title || 'Particle diagram')}">
          ${svgParts.join('')}
        </svg>
      </div>
      ${legendHtml}
      ${stimulus.caption ? `<figcaption class="qb-stim-caption">${esc(stimulus.caption)}</figcaption>` : ''}
    </figure>
  `;
}

function renderDataTableCellBlank({
  inputHtml,
  prefix = '',
  suffix = '',
  inlineSentence = false,
  result = null,
}) {
  const stateCls = result ? (result.isCorrect ? 'is-blank-correct' : 'is-blank-wrong') : '';
  const resHtml = result
    ? `<span class="sp-blank-result qb-table-cell-result ${result.isCorrect ? 'is-ok' : 'is-err'}">${
        result.isCorrect ? '✓ Correct' : `✗ Expected: ${esc(result.expectedDisplay || '')}`
      }</span>`
    : '';
  const bodyHtml = inlineSentence
    ? `<span class="qb-table-inline-sentence">${prefix ? `${esc(prefix)}` : ''}${inputHtml}${suffix ? `${esc(suffix)}` : ''}</span>`
    : `<div class="qb-table-input-row">${prefix ? `<span class="qb-table-unit">${esc(prefix)}</span>` : ''}${inputHtml}${suffix ? `<span class="qb-table-unit">${esc(suffix)}</span>` : ''}</div>`;

  return `<div class="qb-table-blank-wrap ${inlineSentence ? 'is-inline-sentence' : ''} ${stateCls}">${bodyHtml}${resHtml}</div>`;
}

function splitInlineQuestionMarkCell(cell) {
  if (typeof cell !== 'string') return null;
  const m = /(?:^|[\s(])(\?)(?=$|[\s.,;:/)-])/.exec(cell);
  if (!m) return null;
  const qOffset = m[0].indexOf('?');
  const qIndex = m.index + qOffset;
  return {
    before: cell.slice(0, qIndex),
    after: cell.slice(qIndex + 1),
  };
}

function renderDataTable(stimulus, interactiveOptions = null) {
  const headers = Array.isArray(stimulus.headers) ? stimulus.headers : [];
  const rows = Array.isArray(stimulus.rows) ? stimulus.rows : [];
  const numericCols = new Set(Array.isArray(stimulus.numericCols) ? stimulus.numericCols : []);

  const isInteractive = Boolean(interactiveOptions?.enabled);
  const mode = interactiveOptions?.mode || 'multi_blank';
  const fields = Array.isArray(interactiveOptions?.fields) ? interactiveOptions.fields : [];
  const fieldsByKey = new Map(fields.map((f) => [f.key, f]));
  const renderedKeys = new Set();
  let usedStructuredInput = false;

  const takeNextPositionalField = () => fields.find((f) => !renderedKeys.has(f.key)) || null;

  const html = `
    <figure class="qb-stimulus qb-stimulus-table" data-stimulus-kind="data_table"${isInteractive ? ' data-qb-table-interactive="true"' : ''}>
      ${stimulus.title ? `<div class="qb-stim-title">${esc(stimulus.title)}</div>` : ''}
      <div class="qb-stim-table-scroll">
        <table class="qb-stim-table">
          <thead>
            <tr>
              ${headers
                .map((h, idx) => `<th scope="col" class="${numericCols.has(idx) ? 'ft-tabular qb-num' : ''}">${esc(h)}</th>`)
                .join('')}
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (row) => {
                  const rowCells = Array.isArray(row) ? row : Array.isArray(row?.cells) ? row.cells : [];
                  return `
              <tr>
                ${rowCells
                  .map((cell, idx) => {
                    const isExplicitBlank = cell === '?' || (cell && typeof cell === 'object' && cell.blank);
                    const inlineSplit = !isExplicitBlank ? splitInlineQuestionMarkCell(cell) : null;
                    const isNumCol = numericCols.has(idx);

                    if (isInteractive && mode === 'multi_blank' && (isExplicitBlank || inlineSplit)) {
                      const explicitKey =
                        typeof cell === 'object' && cell?.key && fieldsByKey.has(cell.key) ? cell.key : null;
                      const field = explicitKey ? fieldsByKey.get(explicitKey) : takeNextPositionalField();
                      if (field) {
                        renderedKeys.add(field.key);
                        const idPrefix = interactiveOptions.idPrefix || 'sp-blank-';
                        const inputAttr = interactiveOptions.inputAttr || 'data-sp-blank-key';
                        const extraAttrs = interactiveOptions.extraAttrs ? ` ${interactiveOptions.extraAttrs}` : '';
                        const val = interactiveOptions.values?.[field.key] ?? '';
                        const disabledAttr = interactiveOptions.disabled ? ' disabled' : '';
                        const fRes = interactiveOptions.fieldResults?.[field.key] || null;
                        const ariaLabel = field.label || headers[idx] || field.key;
                        const rawSuffix =
                          typeof cell === 'object' && typeof cell.suffix === 'string'
                            ? cell.suffix
                            : typeof cell === 'object' && typeof cell.label === 'string' && /^\?\s+\S/.test(cell.label)
                              ? cell.label.replace(/^\?\s*/, '')
                              : '';
                        const rawPrefix = typeof cell === 'object' && typeof cell.prefix === 'string' ? cell.prefix : '';
                        const inputHtml = `<input id="${esc(idPrefix + field.key)}" ${nextNoAutofillAttrs('qb-blank')} type="text" class="qb-table-input ${inlineSplit ? 'qb-table-input-inline' : ''} ${isNumCol ? 'ft-tabular' : ''}" maxlength="120" ${esc(inputAttr)}="${esc(field.key)}" aria-label="${esc(ariaLabel)}" value="${esc(val)}" placeholder="${esc(field.placeholder || 'Enter answer')}"${disabledAttr}${extraAttrs} />`;
                        const cellHtml = renderDataTableCellBlank({
                          inputHtml,
                          prefix: inlineSplit ? inlineSplit.before : rawPrefix,
                          suffix: inlineSplit ? inlineSplit.after : rawSuffix,
                          inlineSentence: Boolean(inlineSplit),
                          result: fRes,
                        });
                        return `<td class="${[isNumCol ? 'ft-tabular qb-num' : '', 'qb-stim-cell-blank', 'qb-stim-cell-interactive'].filter(Boolean).join(' ')}">${cellHtml}</td>`;
                      }
                    }

                    if (isInteractive && mode === 'structured' && !usedStructuredInput && (isExplicitBlank || inlineSplit)) {
                      usedStructuredInput = true;
                      const inputId = interactiveOptions.inputId || 'sp-structured-input';
                      const extraAttrs = interactiveOptions.extraAttrs ? ` ${interactiveOptions.extraAttrs}` : '';
                      const val = interactiveOptions.value ?? '';
                      const disabledAttr = interactiveOptions.disabled ? ' disabled' : '';
                      const ariaLabel = interactiveOptions.ariaLabel || headers[idx] || 'Your answer';
                      const rawSuffix =
                        typeof cell === 'object' && typeof cell.suffix === 'string'
                          ? cell.suffix
                          : typeof cell === 'object' && typeof cell.label === 'string' && /^\?\s+\S/.test(cell.label)
                            ? cell.label.replace(/^\?\s*/, '')
                            : '';
                      const rawPrefix = typeof cell === 'object' && typeof cell.prefix === 'string' ? cell.prefix : '';
                      const inputHtml = `<input id="${esc(inputId)}" ${nextNoAutofillAttrs('qb-struct')} type="text" class="qb-table-input ${inlineSplit ? 'qb-table-input-inline' : ''} ${isNumCol ? 'ft-tabular' : ''}" maxlength="120" aria-label="${esc(ariaLabel)}" value="${esc(val)}" placeholder="${esc(interactiveOptions.placeholder || 'Enter answer')}"${disabledAttr}${extraAttrs} />`;
                      const cellHtml = renderDataTableCellBlank({
                        inputHtml,
                        prefix: inlineSplit ? inlineSplit.before : rawPrefix,
                        suffix: inlineSplit ? inlineSplit.after : rawSuffix,
                        inlineSentence: Boolean(inlineSplit),
                        result: interactiveOptions.structuredResult || null,
                      });
                      return `<td class="${[isNumCol ? 'ft-tabular qb-num' : '', 'qb-stim-cell-blank', 'qb-stim-cell-interactive'].filter(Boolean).join(' ')}">${cellHtml}</td>`;
                    }

                    const label = isExplicitBlank
                      ? (typeof cell === 'object' && cell.label ? cell.label : '?')
                      : String(cell ?? '');
                    const cls = [
                      isNumCol ? 'ft-tabular qb-num' : '',
                      isExplicitBlank ? 'qb-stim-cell-blank' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return `<td class="${cls}">${isExplicitBlank ? `<span class="qb-blank-marker">${esc(label)}</span>` : esc(label)}</td>`;
                  })
                  .join('')}
              </tr>`;
                }
              )
              .join('')}
          </tbody>
        </table>
      </div>
      ${stimulus.caption ? `<figcaption class="qb-stim-caption">${esc(stimulus.caption)}</figcaption>` : ''}
    </figure>
  `;

  return { html, renderedKeys, usedStructuredInput };
}

function renderNuclideTerm(term) {
  if (!term || typeof term !== 'object') return '';
  if (term.text) {
    return `<span class="qb-eq-text">${esc(term.text)}</span>`;
  }
  const coeff =
    term.coeffBlank
      ? `<span class="qb-eq-blank-coeff" aria-label="Unknown coefficient">${esc(term.coeffLabel || '?')}</span>`
      : term.coeff != null
        ? `<span class="qb-eq-coeff ft-tabular">${esc(term.coeff)}</span>`
        : '';

  const aPart = term.aBlank
    ? `<span class="qb-eq-blank-az" aria-label="Unknown mass number A">${esc(term.aLabel || 'A?')}</span>`
    : `<span>${esc(term.a)}</span>`;
  const zPart = term.zBlank
    ? `<span class="qb-eq-blank-az" aria-label="Unknown atomic number Z">${esc(term.zLabel || 'Z?')}</span>`
    : `<span>${esc(term.z)}</span>`;
  const symPart = term.symBlank
    ? `<span class="qb-eq-blank-sym" aria-label="Unknown element symbol">${esc(term.symLabel || '?')}</span>`
    : `<span class="nuclide-sym">${esc(term.sym)}</span>`;

  return `${coeff}<span class="nuclide"><span class="nuclide-az ft-tabular">${aPart}${zPart}</span>${symPart}</span>`;
}

function renderNuclideEquation(stimulus) {
  const joinTerms = (terms) =>
    (Array.isArray(terms) ? terms : [])
      .map(renderNuclideTerm)
      .filter(Boolean)
      .join('<span class="qb-eq-op" aria-hidden="true">+</span>');

  const arrowLabel = stimulus.arrowLabel ? `<span class="qb-eq-arrow-label">${esc(stimulus.arrowLabel)}</span>` : '';

  return `
    <figure class="qb-stimulus qb-stimulus-equation" data-stimulus-kind="nuclide_equation">
      ${stimulus.title ? `<div class="qb-stim-title">${esc(stimulus.title)}</div>` : ''}
      <div class="qb-eq-stage" role="img" aria-label="${esc(stimulus.ariaLabel || stimulus.title || 'Nuclear equation')}">
        <div class="qb-eq-side">${joinTerms(stimulus.reactants)}</div>
        <div class="qb-eq-arrow-wrap">
          ${arrowLabel}
          <span class="qb-eq-arrow" aria-hidden="true">→</span>
        </div>
        <div class="qb-eq-side">${joinTerms(stimulus.products)}</div>
      </div>
      ${stimulus.caption ? `<figcaption class="qb-stim-caption">${esc(stimulus.caption)}</figcaption>` : ''}
    </figure>
  `;
}

function renderCosmicAbundanceSvg(stimulus) {
  if (stimulus.range === 'full') {
    const xMin = 52;
    const xMax = 374;
    const yTop = 24;
    const yBot = 144;
    const logMax = 10.8;
    const logMin = -2.4;
    const xForZ = (z) => Number((xMin + ((z - 1) / 91) * (xMax - xMin)).toFixed(1));
    const yForAbund = (val) => {
      const lv = Math.log10(val);
      const clamped = Math.max(logMin, Math.min(logMax, lv));
      return Number((yTop + ((logMax - clamped) / (logMax - logMin)) * (yBot - yTop)).toFixed(1));
    };

    const measuredPts = SOLAR_ABUNDANCES
      .filter(([, , , abund]) => typeof abund === 'number' && abund > 0)
      .map(([z, sym, , abund]) => ({
        z,
        sym,
        x: xForZ(z),
        y: yForAbund(abund),
        even: z % 2 === 0,
      }));

    const poly = measuredPts.map((p) => `${p.x},${p.y}`).join(' ');
    const fePt = measuredPts.find((p) => p.z === 26) || { x: xForZ(26), y: 68 };
    const uPt = measuredPts.find((p) => p.z === 92) || { x: xMax, y: 140 };
    const pbPt = measuredPts.find((p) => p.z === 82) || { x: xForZ(82), y: 117 };
    const xTicks = [1, 26, 50, 79, 92];

    return `
      <svg viewBox="0 0 400 184" class="qb-stim-svg" role="img" aria-label="${esc(stimulus.ariaLabel || 'Cosmic abundance across atomic numbers 1 to 92 (Lodders 2025) showing H and He peaks, Li to B trough, C/O/Si/Fe peak, and steep drop past Fe')}">
        <rect x="0" y="0" width="400" height="184" rx="8" fill="#f8fafc"/>
        <line x1="46" y1="18" x2="46" y2="148" stroke="#334155" stroke-width="1.5"/>
        <line x1="46" y1="148" x2="382" y2="148" stroke="#334155" stroke-width="1.5"/>
        <line x1="46" y1="44" x2="382" y2="44" stroke="#e2e8f0" stroke-dasharray="3 3"/>
        <line x1="46" y1="84" x2="382" y2="84" stroke="#e2e8f0" stroke-dasharray="3 3"/>
        <line x1="46" y1="124" x2="382" y2="124" stroke="#e2e8f0" stroke-dasharray="3 3"/>
        <line x1="${fePt.x}" y1="40" x2="${fePt.x}" y2="148" stroke="#64748b" stroke-width="1.2" stroke-dasharray="4 3"/>
        <text x="15" y="88" font-size="10" font-weight="600" fill="#334155" transform="rotate(-90 15 88)" text-anchor="middle">Relative Abundance (log)</text>
        <text x="214" y="175" font-size="10" font-weight="600" fill="#334155" text-anchor="middle">Atomic Number (Z = 1 to 92)</text>
        <text x="${fePt.x}" y="31" text-anchor="middle" font-size="8.5" font-weight="700" fill="#334155">Fe (26) fusion limit</text>
        <polyline points="${poly}" fill="none" stroke="#64748b" stroke-width="1.6" stroke-linejoin="round"/>
        ${measuredPts
          .map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${p.z === 26 ? 3.8 : 2.1}" fill="${p.even ? '#0284c7' : '#d97706'}" stroke="#ffffff" stroke-width="0.6"/>`)
          .join('')}
        <text x="53" y="20" text-anchor="middle" font-size="8.5" font-weight="700" fill="#92400e">H</text>
        <text x="67" y="42" text-anchor="start" font-size="8.5" font-weight="700" fill="#0369a1">He</text>
        <text x="72" y="137" text-anchor="middle" font-size="7.8" font-weight="700" fill="#92400e">Li–B</text>
        <text x="95" y="48" text-anchor="middle" font-size="8" font-weight="700" fill="#0369a1">C · O · Si</text>
        <text x="${fePt.x}" y="${fePt.y - 7}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#0369a1">Fe</text>
        <text x="${pbPt.x}" y="${pbPt.y - 6}" text-anchor="middle" font-size="8" font-weight="700" fill="#0369a1">Pb</text>
        <text x="${uPt.x}" y="${uPt.y - 6}" text-anchor="middle" font-size="8" font-weight="700" fill="#0369a1">U</text>
        ${xTicks
          .map((z) => `<text x="${xForZ(z)}" y="160" text-anchor="middle" font-size="8" fill="#475569">${z}</text>`)
          .join('')}
        <circle cx="292" cy="16" r="3.4" fill="#0284c7"/>
        <text x="299" y="19" font-size="8.5" font-weight="600" fill="#0369a1">Even Z</text>
        <circle cx="342" cy="16" r="3.4" fill="#d97706"/>
        <text x="349" y="19" font-size="8.5" font-weight="600" fill="#92400e">Odd Z</text>
      </svg>
    `;
  }

  // Schematic sawtooth log-abundance curve (Z = 6 C to Z = 16 S) showing Even-Z & Odd-Z alternation
  const pts = [
    { z: 6, sym: 'C', y: 42, even: true },
    { z: 7, sym: 'N', y: 66, even: false },
    { z: 8, sym: 'O', y: 34, even: true },
    { z: 9, sym: 'F', y: 128, even: false },
    { z: 10, sym: 'Ne', y: 56, even: true },
    { z: 11, sym: 'Na', y: 110, even: false },
    { z: 12, sym: 'Mg', y: 62, even: true },
    { z: 13, sym: 'Al', y: 104, even: false },
    { z: 14, sym: 'Si', y: 64, even: true },
    { z: 15, sym: 'P', y: 122, even: false },
    { z: 16, sym: 'S', y: 74, even: true },
  ];
  const xAt = (i) => 56 + i * 30;
  const poly = pts.map((p, i) => `${xAt(i)},${p.y}`).join(' ');

  return `
    <svg viewBox="0 0 400 184" class="qb-stim-svg" role="img" aria-label="${esc(stimulus.ariaLabel || 'Cosmic abundance sawtooth graph for atomic numbers 6 to 16')}">
      <rect x="0" y="0" width="400" height="184" rx="8" fill="#f8fafc"/>
      <line x1="46" y1="18" x2="46" y2="148" stroke="#334155" stroke-width="1.5"/>
      <line x1="46" y1="148" x2="376" y2="148" stroke="#334155" stroke-width="1.5"/>
      <line x1="46" y1="50" x2="376" y2="50" stroke="#e2e8f0" stroke-dasharray="3 3"/>
      <line x1="46" y1="95" x2="376" y2="95" stroke="#e2e8f0" stroke-dasharray="3 3"/>
      <text x="15" y="88" font-size="10" font-weight="600" fill="#334155" transform="rotate(-90 15 88)" text-anchor="middle">Relative Abundance (log)</text>
      <text x="210" y="174" font-size="10" font-weight="600" fill="#334155" text-anchor="middle">Atomic Number (Z)</text>
      <polyline points="${poly}" fill="none" stroke="#64748b" stroke-width="2.2"/>
      ${pts
        .map((p, i) => {
          const x = xAt(i);
          const fill = p.even ? '#0284c7' : '#d97706';
          const labelY = p.even ? p.y - 9 : p.y + 13;
          return `
            <circle cx="${x}" cy="${p.y}" r="4.2" fill="${fill}" stroke="#ffffff" stroke-width="1.2"/>
            <text x="${x}" y="${labelY}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${p.even ? '#0369a1' : '#92400e'}">${p.sym}</text>
            <text x="${x}" y="160" text-anchor="middle" font-size="8.5" fill="#475569">${p.z}</text>
          `;
        })
        .join('')}
      <circle cx="272" cy="18" r="3.5" fill="#0284c7"/>
      <text x="280" y="21" font-size="9" font-weight="600" fill="#0369a1">Even Z</text>
      <circle cx="326" cy="18" r="3.5" fill="#d97706"/>
      <text x="334" y="21" font-size="9" font-weight="600" fill="#92400e">Odd Z</text>
    </svg>
  `;
}

function renderBindingEnergySvg(stimulus) {
  const hidePeakLabel = Boolean(stimulus.hidePeakLabel);
  const hideRegionLabels = Boolean(stimulus.hideRegionLabels);
  return `
    <svg viewBox="0 0 400 186" class="qb-stim-svg" role="img" aria-label="${esc(stimulus.ariaLabel || 'Curve of binding energy per nucleon versus mass number A')}">
      <rect x="0" y="0" width="400" height="186" rx="8" fill="#f8fafc"/>
      <line x1="48" y1="20" x2="48" y2="148" stroke="#334155" stroke-width="1.5"/>
      <line x1="48" y1="148" x2="378" y2="148" stroke="#334155" stroke-width="1.5"/>
      <line x1="48" y1="42" x2="378" y2="42" stroke="#e2e8f0" stroke-dasharray="3 3"/>
      <line x1="48" y1="95" x2="378" y2="95" stroke="#e2e8f0" stroke-dasharray="3 3"/>
      <text x="15" y="88" font-size="9.5" font-weight="600" fill="#334155" transform="rotate(-90 15 88)" text-anchor="middle">Binding Energy / Nucleon (MeV)</text>
      <text x="212" y="175" font-size="10" font-weight="600" fill="#334155" text-anchor="middle">Mass Number (A)</text>
      <path d="M 56 138 Q 68 62, 82 58 Q 108 42, 146 38 Q 220 42, 360 60" fill="none" stroke="#0284c7" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="146" y1="38" x2="146" y2="148" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="4 3"/>
      <circle cx="146" cy="38" r="5" fill="#dc2626" stroke="#ffffff" stroke-width="1.4"/>
      <text x="146" y="26" text-anchor="middle" font-size="10" font-weight="700" fill="#991b1b">${hidePeakLabel ? 'Peak (A = 56, ?)' : 'Peak: Fe-56'}</text>
      <text x="58" y="160" text-anchor="middle" font-size="8.5" fill="#475569">0</text>
      <text x="146" y="160" text-anchor="middle" font-size="8.5" font-weight="700" fill="#991b1b">56</text>
      <text x="248" y="160" text-anchor="middle" font-size="8.5" fill="#475569">150</text>
      <text x="355" y="160" text-anchor="middle" font-size="8.5" fill="#475569">235</text>
      ${
        hideRegionLabels
          ? ''
          : `<text x="92" y="114" text-anchor="middle" font-size="9.5" font-weight="700" fill="#059669">Fusion →</text>
      <text x="92" y="126" text-anchor="middle" font-size="8.5" fill="#065f46">releases energy</text>
      <text x="268" y="88" text-anchor="middle" font-size="9.5" font-weight="700" fill="#d97706">← Fission</text>
      <text x="268" y="100" text-anchor="middle" font-size="8.5" fill="#92400e">releases energy</text>`
      }
    </svg>
  `;
}

function renderDecayCurveSvg(stimulus) {
  const n0 = Number(stimulus.initialValue || 100);
  const unit = String(stimulus.unit || 'g');
  const halfLife = Number(stimulus.halfLife || 6);
  const timeUnit = String(stimulus.timeUnit || 'h');
  const startOffset = Number(stimulus.startTimeOffset || 0);
  const spanHalfLives = Number(stimulus.spanHalfLives || (startOffset > 0 ? 3 : 4));
  const dualSeries = Boolean(stimulus.dualSeries || stimulus.showDaughter);
  const hideHalfLifeAxis = Boolean(stimulus.hideHalfLifeAxis);
  const cleanGrid = Boolean(stimulus.cleanGrid);
  const highlightHalfLives = cleanGrid
    ? null
    : Number.isInteger(stimulus.highlightHalfLives)
      ? stimulus.highlightHalfLives
      : null;

  // Plot hl = 0..spanHalfLives half-lives relative to graph left edge (t = startOffset)
  const x0 = 54;
  const xSpan = 304;
  const yTop = 26;
  const yBot = 146;
  const ySpan = yBot - yTop;

  const curvePts = [];
  const daughterPts = [];
  for (let k = 0; k <= 40; k += 1) {
    const hl = (k / 40) * spanHalfLives;
    const x = x0 + (hl / spanHalfLives) * xSpan;
    const frac = Math.pow(0.5, hl);
    const y = yBot - frac * ySpan;
    curvePts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    if (dualSeries) {
      const yDaughter = yBot - (1 - frac) * ySpan;
      daughterPts.push(`${x.toFixed(1)},${yDaughter.toFixed(1)}`);
    }
  }

  const xAxisTitle = hideHalfLifeAxis
    ? 'Time elapsed (half-lives)'
    : startOffset > 0
      ? `Clock time (${timeUnit})`
      : `Time elapsed (${timeUnit})`;
  const yAxisTitle = dualSeries ? `Nuclei (${unit})` : `Remaining (${unit})`;

  if (cleanGrid) {
    const xSteps = [];
    for (let s = 0; s <= spanHalfLives * 2; s += 1) {
      xSteps.push(s / 2);
    }
    const yFracs = [1, 0.75, 0.5, 0.25];
    const legendHtml = dualSeries
      ? `<line x1="234" y1="15" x2="250" y2="15" stroke="#0284c7" stroke-width="2.4"/>
         <text x="254" y="18" font-size="8.5" font-weight="600" fill="#0369a1">Parent</text>
         <line x1="296" y1="15" x2="312" y2="15" stroke="#059669" stroke-width="2.4" stroke-dasharray="5 3"/>
         <text x="316" y="18" font-size="8.5" font-weight="600" fill="#065f46">Daughter</text>`
      : '';
    return `
      <svg viewBox="0 0 400 184" class="qb-stim-svg" role="img" aria-label="${esc(stimulus.ariaLabel || `Radioactive decay curve starting at ${n0} ${unit}`)}">
        <rect x="0" y="0" width="400" height="184" rx="8" fill="#f8fafc"/>
        ${yFracs
          .map((frac) => {
            const y = yBot - frac * ySpan;
            const v = n0 * frac;
            const vText = Number.isInteger(v) ? String(v) : v.toFixed(1);
            return `
              <line x1="${x0}" y1="${y.toFixed(1)}" x2="${(x0 + xSpan).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>
              <text x="${x0 - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="#475569">${esc(vText)}</text>
            `;
          })
          .join('')}
        ${xSteps
          .map((step) => {
            const x = x0 + (step / spanHalfLives) * xSpan;
            const tVal = startOffset + step * halfLife;
            const tLabel = hideHalfLifeAxis
              ? `${step}`
              : Number.isInteger(tVal)
                ? `${tVal}`
                : tVal.toFixed(1);
            return `
              ${step > 0 ? `<line x1="${x.toFixed(1)}" y1="${yTop}" x2="${x.toFixed(1)}" y2="${yBot}" stroke="#e2e8f0" stroke-width="1"/>` : ''}
              <text x="${x.toFixed(1)}" y="160" text-anchor="middle" font-size="8.5" fill="#475569">${esc(tLabel)}</text>
            `;
          })
          .join('')}
        <text x="${x0 - 6}" y="${yBot + 3}" text-anchor="end" font-size="8.5" fill="#475569">0</text>
        <line x1="${x0}" y1="18" x2="${x0}" y2="${yBot}" stroke="#334155" stroke-width="1.5"/>
        <line x1="${x0}" y1="${yBot}" x2="374" y2="${yBot}" stroke="#334155" stroke-width="1.5"/>
        <text x="14" y="84" font-size="9.5" font-weight="600" fill="#334155" transform="rotate(-90 14 84)" text-anchor="middle">${esc(yAxisTitle)}</text>
        <text x="212" y="175" font-size="10" font-weight="600" fill="#334155" text-anchor="middle">${esc(xAxisTitle)}</text>
        ${legendHtml}
        <polyline points="${curvePts.join(' ')}" fill="none" stroke="#0284c7" stroke-width="2.5"/>
        ${dualSeries ? `<polyline points="${daughterPts.join(' ')}" fill="none" stroke="#059669" stroke-width="2.4" stroke-dasharray="5 3"/>` : ''}
      </svg>
    `;
  }

  const tickCount = Math.max(1, Math.round(spanHalfLives));
  const ticks = Array.from({ length: tickCount + 1 }, (_, n) => {
    const x = x0 + (n / spanHalfLives) * xSpan;
    const val = n0 / Math.pow(2, n);
    const y = yBot - (1 / Math.pow(2, n)) * ySpan;
    const tVal = startOffset + n * halfLife;
    const tLabel = hideHalfLifeAxis ? `${n} T` : `${Number.isInteger(tVal) ? tVal : tVal.toFixed(1)} ${timeUnit}`;
    const isHi = highlightHalfLives === n;
    return { n, x, y, val, tLabel, isHi };
  });

  return `
    <svg viewBox="0 0 400 184" class="qb-stim-svg" role="img" aria-label="${esc(stimulus.ariaLabel || `Radioactive decay curve starting at ${n0} ${unit}`)}">
      <rect x="0" y="0" width="400" height="184" rx="8" fill="#f8fafc"/>
      <line x1="${x0}" y1="18" x2="${x0}" y2="${yBot}" stroke="#334155" stroke-width="1.5"/>
      <line x1="${x0}" y1="${yBot}" x2="374" y2="${yBot}" stroke="#334155" stroke-width="1.5"/>
      ${[1, 0.5, 0.25]
        .map((frac) => {
          const y = yBot - frac * ySpan;
          const v = n0 * frac;
          const vText = Number.isInteger(v) ? String(v) : v.toFixed(1);
          return `
            <line x1="${x0}" y1="${y.toFixed(1)}" x2="368" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3"/>
            <text x="${x0 - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="#475569">${esc(vText)}</text>
          `;
        })
        .join('')}
      <text x="14" y="84" font-size="9.5" font-weight="600" fill="#334155" transform="rotate(-90 14 84)" text-anchor="middle">${esc(yAxisTitle)}</text>
      <text x="212" y="175" font-size="10" font-weight="600" fill="#334155" text-anchor="middle">${esc(xAxisTitle)}</text>
      <polyline points="${curvePts.join(' ')}" fill="none" stroke="#0284c7" stroke-width="2.5"/>
      ${dualSeries ? `<polyline points="${daughterPts.join(' ')}" fill="none" stroke="#059669" stroke-width="2.4" stroke-dasharray="5 3"/>` : ''}
      ${ticks
        .map(
          (tk) => `
          <line x1="${tk.x.toFixed(1)}" y1="${yBot}" x2="${tk.x.toFixed(1)}" y2="${tk.y.toFixed(1)}" stroke="${tk.isHi ? '#dc2626' : '#cbd5e1'}" stroke-width="${tk.isHi ? '1.4' : '1'}" stroke-dasharray="3 3"/>
          <circle cx="${tk.x.toFixed(1)}" cy="${tk.y.toFixed(1)}" r="${tk.isHi ? '5' : '3.6'}" fill="${tk.isHi ? '#dc2626' : '#0284c7'}" stroke="#ffffff" stroke-width="1.2"/>
          <text x="${tk.x.toFixed(1)}" y="160" text-anchor="middle" font-size="8.5" font-weight="${tk.isHi ? '700' : '500'}" fill="${tk.isHi ? '#991b1b' : '#475569'}">${esc(tk.tLabel)}</text>
        `
        )
        .join('')}
    </svg>
  `;
}

function renderShellDiagramSvg(stimulus) {
  // Supports comparing 1 or 2 Bohr atoms side-by-side (e.g. Li vs Na)
  const atoms = Array.isArray(stimulus.atoms) && stimulus.atoms.length > 0
    ? stimulus.atoms.slice(0, 2)
    : [{ symbol: stimulus.symbol || 'Na', label: stimulus.label || 'Sodium', shells: stimulus.shells || [2, 8, 1] }];

  const width = atoms.length === 2 ? 380 : 220;
  const height = 178;

  const drawAtom = (atom, cx) => {
    const cy = 84;
    const shells = Array.isArray(atom.shells) ? atom.shells : [2, 1];
    const parts = [];
    shells.forEach((count, sIdx) => {
      const r = 24 + sIdx * 16;
      const isOuter = sIdx === shells.length - 1;
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${isOuter ? '#0284c7' : '#94a3b8'}" stroke-width="${isOuter ? '1.6' : '1.2'}" stroke-dasharray="${isOuter ? '' : '3 2'}"/>`
      );
      for (let e = 0; e < count; e += 1) {
        const angle = -Math.PI / 2 + (e / count) * Math.PI * 2;
        const ex = cx + Math.cos(angle) * r;
        const ey = cy + Math.sin(angle) * r;
        parts.push(
          `<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="3.4" fill="${isOuter ? '#0284c7' : '#475569'}" stroke="#ffffff" stroke-width="0.9"/>`
        );
      }
    });
    parts.push(`<circle cx="${cx}" cy="${cy}" r="13" fill="#0f172a"/>`);
    parts.push(
      `<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#ffffff">${esc(atom.symbol || '?')}</text>`
    );
    parts.push(
      `<text x="${cx}" y="164" text-anchor="middle" font-size="10" font-weight="600" fill="#0f172a">${esc(atom.label || atom.symbol || '')}</text>`
    );
    return parts.join('');
  };

  return `
    <svg viewBox="0 0 ${width} ${height}" class="qb-stim-svg qb-stim-svg-compact" role="img" aria-label="${esc(stimulus.ariaLabel || 'Bohr electron shell diagram')}">
      <rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#f8fafc"/>
      ${atoms.length === 2 ? `${drawAtom(atoms[0], 100)}${drawAtom(atoms[1], 280)}` : drawAtom(atoms[0], 110)}
    </svg>
  `;
}

function renderSvgGraph(stimulus) {
  let svg = '';
  if (stimulus.graphType === 'cosmic_abundance') {
    svg = renderCosmicAbundanceSvg(stimulus);
  } else if (stimulus.graphType === 'binding_energy') {
    svg = renderBindingEnergySvg(stimulus);
  } else if (stimulus.graphType === 'decay_curve') {
    svg = renderDecayCurveSvg(stimulus);
  } else if (stimulus.graphType === 'shell_diagram') {
    svg = renderShellDiagramSvg(stimulus);
  }

  return `
    <figure class="qb-stimulus qb-stimulus-graph" data-stimulus-kind="svg_graph">
      ${stimulus.title ? `<div class="qb-stim-title">${esc(stimulus.title)}</div>` : ''}
      <div class="qb-stim-svg-wrap">${svg}</div>
      ${stimulus.caption ? `<figcaption class="qb-stim-caption">${esc(stimulus.caption)}</figcaption>` : ''}
    </figure>
  `;
}

// Compact main-group Periodic Table excerpt (Periods 1–4, Groups 1, 2, 13–18)
const MAIN_GROUP_CELLS = [
  // Period 1
  { p: 1, g: 1, z: 1, sym: 'H' },
  { p: 1, g: 18, z: 2, sym: 'He' },
  // Period 2
  { p: 2, g: 1, z: 3, sym: 'Li' },
  { p: 2, g: 2, z: 4, sym: 'Be' },
  { p: 2, g: 13, z: 5, sym: 'B' },
  { p: 2, g: 14, z: 6, sym: 'C' },
  { p: 2, g: 15, z: 7, sym: 'N' },
  { p: 2, g: 16, z: 8, sym: 'O' },
  { p: 2, g: 17, z: 9, sym: 'F' },
  { p: 2, g: 18, z: 10, sym: 'Ne' },
  // Period 3
  { p: 3, g: 1, z: 11, sym: 'Na' },
  { p: 3, g: 2, z: 12, sym: 'Mg' },
  { p: 3, g: 13, z: 13, sym: 'Al' },
  { p: 3, g: 14, z: 14, sym: 'Si' },
  { p: 3, g: 15, z: 15, sym: 'P' },
  { p: 3, g: 16, z: 16, sym: 'S' },
  { p: 3, g: 17, z: 17, sym: 'Cl' },
  { p: 3, g: 18, z: 18, sym: 'Ar' },
  // Period 4 (K, Ca, + p-block Ga–Kr)
  { p: 4, g: 1, z: 19, sym: 'K' },
  { p: 4, g: 2, z: 20, sym: 'Ca' },
  { p: 4, g: 13, z: 31, sym: 'Ga' },
  { p: 4, g: 14, z: 32, sym: 'Ge' },
  { p: 4, g: 15, z: 33, sym: 'As' },
  { p: 4, g: 16, z: 34, sym: 'Se' },
  { p: 4, g: 17, z: 35, sym: 'Br' },
  { p: 4, g: 18, z: 36, sym: 'Kr' },
];

const MAIN_GROUPS = [1, 2, 13, 14, 15, 16, 17, 18];

function renderPeriodicSnippet(stimulus) {
  const hiSet = new Set(Array.isArray(stimulus.highlightSymbols) ? stimulus.highlightSymbols : []);
  const maskSet = new Set(Array.isArray(stimulus.maskSymbols) ? stimulus.maskSymbols : []);
  const maskLabels = stimulus.maskLabels && typeof stimulus.maskLabels === 'object' ? stimulus.maskLabels : null;
  const byKey = new Map(MAIN_GROUP_CELLS.map((c) => [`${c.p}:${c.g}`, c]));

  return `
    <figure class="qb-stimulus qb-stimulus-pt" data-stimulus-kind="periodic_snippet">
      ${stimulus.title ? `<div class="qb-stim-title">${esc(stimulus.title)}</div>` : ''}
      <div class="qb-pt-grid" role="img" aria-label="${esc(stimulus.ariaLabel || stimulus.title || 'Main-group Periodic Table excerpt (Periods 1 to 4)')}">
        <div class="qb-pt-corner">P \\ G</div>
        ${MAIN_GROUPS.map((g) => `<div class="qb-pt-head ft-tabular">G${g}</div>`).join('')}
        ${[1, 2, 3, 4]
          .map(
            (p) => `
          <div class="qb-pt-row-head ft-tabular">P${p}</div>
          ${MAIN_GROUPS.map((g) => {
            const cell = byKey.get(`${p}:${g}`);
            if (!cell) return '<div class="qb-pt-empty" aria-hidden="true"></div>';
            const isHi = hiSet.has(cell.sym);
            const customLabel = maskLabels && Object.prototype.hasOwnProperty.call(maskLabels, cell.sym) ? maskLabels[cell.sym] : null;
            const isMasked = customLabel != null || maskSet.has(cell.sym);
            const displayZ = customLabel != null && !stimulus.showZWhenMasked ? '?' : String(cell.z);
            const displaySym = customLabel != null ? String(customLabel) : isMasked ? '?' : cell.sym;
            return `<div class="qb-pt-cell ${isHi ? 'is-highlight' : ''}">
              <span class="qb-pt-z ft-tabular">${esc(displayZ)}</span>
              <span class="qb-pt-sym">${esc(displaySym)}</span>
            </div>`;
          }).join('')}
        `
          )
          .join('')}
      </div>
      ${stimulus.caption ? `<figcaption class="qb-stim-caption">${esc(stimulus.caption)}</figcaption>` : ''}
    </figure>
  `;
}

function renderImageStimulus(stimulus) {
  if (!isSafeImageSrc(stimulus.src)) return '';
  return `
    <figure class="qb-stimulus qb-stimulus-image" data-stimulus-kind="image">
      ${stimulus.title ? `<div class="qb-stim-title">${esc(stimulus.title)}</div>` : ''}
      <div class="qb-stim-img-frame">
        <img src="${esc(stimulus.src)}" alt="${esc(stimulus.alt || 'Question diagram')}" referrerpolicy="no-referrer" loading="lazy" data-qb-stim-img />
        <div class="qb-stim-img-fallback" hidden>
          <strong>Diagram unavailable</strong>
          <span>${esc(stimulus.alt || 'Visual reference')}</span>
        </div>
      </div>
      ${stimulus.caption ? `<figcaption class="qb-stim-caption">${esc(stimulus.caption)}</figcaption>` : ''}
    </figure>
  `;
}

function extractCellText(cell) {
  if (cell == null) return '';
  if (typeof cell === 'object') {
    return [cell.prefix, cell.label, cell.suffix].filter(Boolean).join(' ');
  }
  return String(cell);
}

/**
 * Classify whether a declarative stimulus requires a full-width stacked layout ('wide')
 * or fits cleanly in a compact side-by-side column ('compact') on desktop question cards.
 */
export function classifyStimulusLayout(stimulus, { hasInlineInputs = false } = {}) {
  if (!stimulus || typeof stimulus !== 'object') return 'compact';
  switch (stimulus.kind) {
    case 'data_table': {
      if (hasInlineInputs) return 'wide';
      const headers = Array.isArray(stimulus.headers) ? stimulus.headers : [];
      const rows = Array.isArray(stimulus.rows) ? stimulus.rows : [];
      const maxCols = Math.max(
        headers.length,
        ...rows.map((r) => (Array.isArray(r) ? r.length : Array.isArray(r?.cells) ? r.cells.length : 0))
      );
      if (maxCols >= 4) return 'wide';
      if (maxCols >= 3) {
        const totalHeaderChars = headers.reduce((sum, h) => sum + String(h || '').length, 0);
        const hasLongCell =
          headers.some((h) => String(h || '').length > 22) ||
          rows.some((r) => {
            const cells = Array.isArray(r) ? r : Array.isArray(r?.cells) ? r.cells : [];
            return cells.some((c) => extractCellText(c).length > 24);
          });
        if (totalHeaderChars > 42 || hasLongCell) return 'wide';
      }
      return 'compact';
    }
    case 'periodic_snippet':
      return 'wide';
    case 'svg_graph': {
      if (stimulus.graphType === 'shell_diagram') {
        const atoms = Array.isArray(stimulus.atoms) ? stimulus.atoms : [];
        return atoms.length >= 2 ? 'wide' : 'compact';
      }
      return 'wide';
    }
    case 'nuclide_equation': {
      const reactants = Array.isArray(stimulus.reactants) ? stimulus.reactants : [];
      const products = Array.isArray(stimulus.products) ? stimulus.products : [];
      const termCount = reactants.length + products.length;
      const hasLongArrow = String(stimulus.arrowLabel || '').length > 14;
      const hasTextTerm = [...reactants, ...products].some((t) => String(t?.text || '').length > 12);
      return termCount >= 3 || hasLongArrow || hasTextTerm ? 'wide' : 'compact';
    }
    case 'particle_box':
    case 'image':
    default:
      return 'compact';
  }
}

/**
 * Render a validated stimulus object with optional interactive table cell inputs.
 * Returns `{ html, renderedKeys, usedStructuredInput, layoutMode }`.
 */
export function renderInteractiveStimulus(stimulus, interactiveOptions = null) {
  const empty = { html: '', renderedKeys: new Set(), usedStructuredInput: false, layoutMode: 'compact' };
  if (!stimulus || typeof stimulus !== 'object') return empty;
  switch (stimulus.kind) {
    case 'particle_box':
      return { ...empty, html: renderParticleBox(stimulus), layoutMode: classifyStimulusLayout(stimulus) };
    case 'data_table': {
      const res = renderDataTable(stimulus, interactiveOptions);
      const hasInlineInputs = res.renderedKeys.size > 0 || res.usedStructuredInput;
      return {
        ...res,
        layoutMode: classifyStimulusLayout(stimulus, { hasInlineInputs }),
      };
    }
    case 'nuclide_equation':
      return { ...empty, html: renderNuclideEquation(stimulus), layoutMode: classifyStimulusLayout(stimulus) };
    case 'svg_graph':
      return { ...empty, html: renderSvgGraph(stimulus), layoutMode: classifyStimulusLayout(stimulus) };
    case 'periodic_snippet':
      return { ...empty, html: renderPeriodicSnippet(stimulus), layoutMode: classifyStimulusLayout(stimulus) };
    case 'image':
      return { ...empty, html: renderImageStimulus(stimulus), layoutMode: classifyStimulusLayout(stimulus) };
    default:
      return empty;
  }
}

/**
 * Render any validated declarative stimulus object to safe HTML/SVG markup.
 * Returns empty string if stimulus is absent or invalid.
 */
export function renderStimulusHtml(stimulus, interactiveOptions = null) {
  return renderInteractiveStimulus(stimulus, interactiveOptions).html;
}

/**
 * Attach resilient Zero-Broken-Image error fallback listeners to any rendered stimulus images.
 */
export function wireStimulusFallbacks(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('img[data-qb-stim-img]').forEach((img) => {
    if (img.dataset.fallbackWired === '1') return;
    img.dataset.fallbackWired = '1';
    img.addEventListener('error', () => {
      img.hidden = true;
      const fallback = img.parentElement?.querySelector('.qb-stim-img-fallback');
      if (fallback) fallback.hidden = false;
    });
  });
}
