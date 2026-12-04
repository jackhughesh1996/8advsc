/**
 * Lesson 6 Interactive Activities:
 * 1. Electronegativity Tug-of-War Bond Predictor (Slide 03)
 * 2. Formula Element & Atom Counter (Slide 08)
 * 3. Spot the Mistake & Fix the Formula (Slide 10)
 * 4. Multi-Step Bonding & Formula Synthesis Exit Check (Slide 11)
 */

function normaliseFormula(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[\u2080-\u2089]/g, (sub) => String(sub.charCodeAt(0) - 0x2080));
}

function parseAtomBreakdown(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;

  const tokens = cleaned
    .split(/[,;+/\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (tokens.length === 0) return null;

  const map = {};
  for (const token of tokens) {
    // Supports: "2 H", "2H", "H 2", "H: 2", "H = 2", "H2"
    let match = token.match(/^(\d+)\s*([A-Z][a-z]?)$/);
    if (match) {
      const count = Number(match[1]);
      const sym = match[2];
      map[sym] = (map[sym] || 0) + count;
      continue;
    }
    match = token.match(/^([A-Z][a-z]?)\s*[:=]?\s*(\d+)$/);
    if (match) {
      const sym = match[1];
      const count = Number(match[2]);
      map[sym] = (map[sym] || 0) + count;
      continue;
    }
    return null;
  }

  return map;
}

function breakdownMatches(parsed, expected) {
  if (!parsed) return false;
  const parsedKeys = Object.keys(parsed);
  const expectedKeys = Object.keys(expected);
  if (parsedKeys.length !== expectedKeys.length) return false;
  return expectedKeys.every((sym) => parsed[sym] === expected[sym]);
}

/* ==========================================================================
   1. Bond Type Predictor (Slide 03)
   ========================================================================== */

const BOND_PAIRS = [
  {
    id: 'nacl',
    label: 'Na + Cl',
    expected: 'ionic',
    reason: 'Na (metal, EN 0.93) + Cl (non-metal, EN 3.16) → ΔEN = 2.23; Cl wins the electron.',
  },
  {
    id: 'co',
    label: 'C + O',
    expected: 'covalent',
    reason: 'C (non-metal, EN 2.55) + O (non-metal, EN 3.44) → both pull strongly (ΔEN = 0.89), so they share.',
  },
  {
    id: 'cuzn',
    label: 'Cu + Zn',
    expected: 'metallic',
    reason: 'Cu (metal, EN 1.90) + Zn (metal, EN 1.65) → both have low EN; valence electrons delocalise.',
  },
  {
    id: 'mgf',
    label: 'Mg + F',
    expected: 'ionic',
    reason: 'Mg (metal, EN 1.31) + F (non-metal, EN 3.98) → large ΔEN = 2.67; electrons transfer to F.',
  },
  {
    id: 'hcl',
    label: 'H + Cl',
    expected: 'covalent',
    reason: 'H (non-metal, EN 2.20) + Cl (non-metal, EN 3.16) → both are non-metals (ΔEN = 0.96), so they share a pair.',
  },
];

export function initBondPredictor(container, lessonId, totalActivities, { getLessonState, setActivityResult }) {
  const activityId = container.dataset.activityId;
  const rows = Array.from(container.querySelectorAll('[data-pair-id]'));
  const checkBtn = container.querySelector('[data-bond-check]');
  const resetBtn = container.querySelector('[data-bond-reset]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Predict the Bond Type';

  const saved = (lessonId && getLessonState(lessonId).activities?.[activityId]) || {};
  const choices = { ...(saved.choices || {}) };

  function syncButtons() {
    rows.forEach((row) => {
      const id = row.dataset.pairId;
      const chosen = choices[id] || '';
      row.querySelectorAll('[data-bond-choice]').forEach((btn) => {
        const active = btn.dataset.bondChoice === chosen;
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    });
  }

  function persist(completed) {
    if (!lessonId || !activityId) return;
    const summary = BOND_PAIRS.map((p) => `${p.label}: ${choices[p.id] || '?'}`).join(' | ');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'bond-predictor',
        title: titleText,
        choices,
        answerSummary: summary,
        completed: Boolean(completed),
      },
      totalActivities
    );
  }

  function evaluate(save) {
    let answered = 0;
    let correct = 0;

    rows.forEach((row) => {
      const id = row.dataset.pairId;
      const spec = BOND_PAIRS.find((p) => p.id === id);
      const chosen = choices[id] || '';
      const rowNote = row.querySelector('[data-pair-feedback]');
      row.classList.remove('is-correct', 'is-incorrect');

      if (!spec) return;
      if (chosen) {
        answered += 1;
        const ok = chosen === spec.expected;
        row.classList.add(ok ? 'is-correct' : 'is-incorrect');
        if (ok) correct += 1;
        if (rowNote) {
          rowNote.hidden = false;
          rowNote.textContent = ok
            ? `✓ ${spec.reason}`
            : `✕ Re-check element types & EN values for ${spec.label}.`;
        }
      } else if (rowNote) {
        rowNote.hidden = true;
        rowNote.textContent = '';
      }
    });

    const allCorrect = answered === BOND_PAIRS.length && correct === BOND_PAIRS.length;
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      if (answered < BOND_PAIRS.length) {
        feedbackEl.textContent = `Select a bond type for all ${BOND_PAIRS.length} pairs (${answered}/${BOND_PAIRS.length} selected).`;
      } else if (allCorrect) {
        feedbackEl.textContent = `✓ All ${BOND_PAIRS.length} bond predictions correct!`;
      } else {
        feedbackEl.textContent = `✕ ${correct} of ${BOND_PAIRS.length} correct. Check the EN values above and adjust the highlighted pairs.`;
      }
    }

    if (save) persist(allCorrect);
  }

  rows.forEach((row) => {
    const id = row.dataset.pairId;
    row.querySelectorAll('[data-bond-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        choices[id] = btn.dataset.bondChoice || '';
        row.classList.remove('is-correct', 'is-incorrect');
        const note = row.querySelector('[data-pair-feedback]');
        if (note) {
          note.hidden = true;
          note.textContent = '';
        }
        syncButtons();
        persist(false);
      });
    });
  });

  checkBtn?.addEventListener('click', () => evaluate(true));

  resetBtn?.addEventListener('click', () => {
    BOND_PAIRS.forEach((p) => {
      delete choices[p.id];
    });
    rows.forEach((row) => {
      row.classList.remove('is-correct', 'is-incorrect');
      const note = row.querySelector('[data-pair-feedback]');
      if (note) {
        note.hidden = true;
        note.textContent = '';
      }
    });
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    syncButtons();
    persist(false);
  });

  syncButtons();
  if (saved.completed) evaluate(false);
}

/* ==========================================================================
   2. Formula Element & Atom Counter (Slide 08)
   ========================================================================== */

const COUNTER_ITEMS = [
  {
    id: 'h2o',
    label: 'H<sub>2</sub>O',
    elements: 2,
    atoms: 3,
    counts: { H: 2, O: 1 },
    hint: 'H<sub>2</sub>O has 2 elements (H and O) and 3 atoms total: 2 H, 1 O.',
  },
  {
    id: 'ch4',
    label: 'CH<sub>4</sub>',
    elements: 2,
    atoms: 5,
    counts: { C: 1, H: 4 },
    hint: 'CH<sub>4</sub> has 2 elements (C and H) and 5 atoms total: 1 C, 4 H.',
  },
  {
    id: 'al2o3',
    label: 'Al<sub>2</sub>O<sub>3</sub>',
    elements: 2,
    atoms: 5,
    counts: { Al: 2, O: 3 },
    hint: 'Al<sub>2</sub>O<sub>3</sub> has 2 elements (Al and O) and 5 ions/atoms total: 2 Al, 3 O.',
  },
  {
    id: 'cocl2',
    label: 'CoCl<sub>2</sub>',
    elements: 2,
    atoms: 3,
    counts: { Co: 1, Cl: 2 },
    hint: 'Watch the lowercase o! Co is Cobalt (1 element) and Cl is Chlorine (1 element) → 2 elements, 3 atoms total: 1 Co, 2 Cl.',
  },
];

export function initFormulaCounter(container, lessonId, totalActivities, { getLessonState, setActivityResult }) {
  const activityId = container.dataset.activityId;
  const rows = Array.from(container.querySelectorAll('[data-counter-id]'));
  const checkBtn = container.querySelector('[data-counter-check]');
  const resetBtn = container.querySelector('[data-counter-reset]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Count Elements & Atoms';

  const saved = (lessonId && getLessonState(lessonId).activities?.[activityId]) || {};
  const values = { ...(saved.values || {}) };

  function readRowInputs(row) {
    const id = row.dataset.counterId;
    const elInput = row.querySelector(`[data-counter-field="elements"]`);
    const atomInput = row.querySelector(`[data-counter-field="atoms"]`);
    const breakdownInput = row.querySelector(`[data-counter-field="breakdown"]`);
    return {
      id,
      elInput,
      atomInput,
      breakdownInput,
      elVal: elInput?.value.trim() || '',
      atomVal: atomInput?.value.trim() || '',
      breakdownVal: breakdownInput?.value.trim() || '',
    };
  }

  function persist(completed) {
    if (!lessonId || !activityId) return;
    const summary = COUNTER_ITEMS.map((item) => {
      const v = values[item.id] || {};
      return `${item.label}: ${v.elements || '?'} el / ${v.atoms || '?'} atoms (${v.breakdown || '?'})`;
    }).join(' | ');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'formula-counter',
        title: titleText,
        values,
        answerSummary: summary,
        completed: Boolean(completed),
      },
      totalActivities
    );
  }

  function evaluate(save) {
    let correctRows = 0;
    let filledRows = 0;

    rows.forEach((row) => {
      const { id, elInput, atomInput, breakdownInput, elVal, atomVal, breakdownVal } = readRowInputs(row);
      const spec = COUNTER_ITEMS.find((item) => item.id === id);
      const rowNote = row.querySelector('[data-counter-feedback]');
      if (!spec) return;

      values[id] = { elements: elVal, atoms: atomVal, breakdown: breakdownVal };
      [elInput, atomInput, breakdownInput].forEach((inp) => inp?.classList.remove('is-correct', 'is-incorrect'));
      row.classList.remove('is-correct', 'is-incorrect');

      const anyFilled = Boolean(elVal || atomVal || breakdownVal);
      if (!anyFilled) {
        if (rowNote) {
          rowNote.hidden = true;
          rowNote.textContent = '';
        }
        return;
      }

      filledRows += 1;
      const elOk = Number(elVal) === spec.elements;
      const atomOk = Number(atomVal) === spec.atoms;
      const parsed = parseAtomBreakdown(breakdownVal);
      const breakOk = breakdownMatches(parsed, spec.counts);

      elInput?.classList.add(elOk ? 'is-correct' : 'is-incorrect');
      atomInput?.classList.add(atomOk ? 'is-correct' : 'is-incorrect');
      breakdownInput?.classList.add(breakOk ? 'is-correct' : 'is-incorrect');

      const rowOk = elOk && atomOk && breakOk;
      row.classList.add(rowOk ? 'is-correct' : 'is-incorrect');
      if (rowOk) correctRows += 1;

      if (rowNote) {
        rowNote.hidden = false;
        if (rowOk) {
          rowNote.innerHTML = `✓ ${spec.hint}`;
        } else if (id === 'cocl2' && (Number(elVal) === 3 || (parsed && parsed.C && parsed.O))) {
          rowNote.textContent = '✕ Co has a lowercase o, so Co is one element (Cobalt), not C + O!';
        } else if (!breakOk && breakdownVal) {
          rowNote.textContent = '✕ Check the breakdown format (e.g. "2 H, 1 O") and symbol capitalisation.';
        } else {
          rowNote.innerHTML = `✕ Check your counts for ${spec.label}. Remember: no subscript means 1.`;
        }
      }
    });

    const allCorrect = filledRows === COUNTER_ITEMS.length && correctRows === COUNTER_ITEMS.length;
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      if (filledRows < COUNTER_ITEMS.length) {
        feedbackEl.textContent = `Complete all ${COUNTER_ITEMS.length} formulas (${filledRows}/${COUNTER_ITEMS.length} started) then check.`;
      } else if (allCorrect) {
        feedbackEl.textContent = `✓ All ${COUNTER_ITEMS.length} formulas counted accurately!`;
      } else {
        feedbackEl.textContent = `✕ ${correctRows} of ${COUNTER_ITEMS.length} formulas completely correct. Check any red boxes.`;
      }
    }

    if (save) persist(allCorrect);
  }

  rows.forEach((row) => {
    const id = row.dataset.counterId;
    const savedRow = values[id];
    const elInput = row.querySelector(`[data-counter-field="elements"]`);
    const atomInput = row.querySelector(`[data-counter-field="atoms"]`);
    const breakdownInput = row.querySelector(`[data-counter-field="breakdown"]`);

    if (savedRow) {
      if (elInput && typeof savedRow.elements === 'string') elInput.value = savedRow.elements;
      if (atomInput && typeof savedRow.atoms === 'string') atomInput.value = savedRow.atoms;
      if (breakdownInput && typeof savedRow.breakdown === 'string') breakdownInput.value = savedRow.breakdown;
    }

    [elInput, atomInput, breakdownInput].forEach((inp) => {
      inp?.addEventListener('input', () => {
        inp.classList.remove('is-correct', 'is-incorrect');
        row.classList.remove('is-correct', 'is-incorrect');
        values[id] = {
          elements: elInput?.value.trim() || '',
          atoms: atomInput?.value.trim() || '',
          breakdown: breakdownInput?.value.trim() || '',
        };
        persist(false);
      });
    });
  });

  checkBtn?.addEventListener('click', () => evaluate(true));

  resetBtn?.addEventListener('click', () => {
    rows.forEach((row) => {
      const id = row.dataset.counterId;
      delete values[id];
      row.classList.remove('is-correct', 'is-incorrect');
      row.querySelectorAll('input').forEach((inp) => {
        inp.value = '';
        inp.classList.remove('is-correct', 'is-incorrect');
      });
      const note = row.querySelector('[data-counter-feedback]');
      if (note) {
        note.hidden = true;
        note.textContent = '';
      }
    });
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    persist(false);
  });

  if (saved.completed) evaluate(false);
}

/* ==========================================================================
   3. Fix the Formula Practice (Slide 10)
   ========================================================================== */

const FIXER_ITEMS = [
  {
    name: 'nacl',
    brokenDisplay: 'nacl',
    expectedMistake: 'capitalisation',
    expectedFormula: 'NaCl',
    hint: 'First letter of each element symbol must be UPPERCASE, second letter lowercase: NaCl.',
  },
  {
    name: 'h2o',
    brokenDisplay: 'H2o',
    expectedMistake: 'capitalisation',
    expectedFormula: 'H2O',
    hint: 'Oxygen is a capital O (and 2 is a subscript): H<sub>2</sub>O.',
  },
  {
    name: 'mgcl2',
    brokenDisplay: 'MgCl2 (normal-size 2)',
    expectedMistake: 'subscript',
    expectedFormula: 'MgCl2',
    hint: 'The 2 belongs as a subscript after Cl (MgCl<sub>2</sub>), not a full-size number.',
  },
  {
    name: 'kbr',
    brokenDisplay: 'K<sub>1</sub>Br<sub>1</sub>',
    expectedMistake: 'omit-one',
    expectedFormula: 'KBr',
    hint: 'Never write the subscript "1" in a chemical formula: KBr.',
  },
  {
    name: 'cacl2',
    brokenDisplay: 'CaCl',
    expectedMistake: 'charge-balance',
    expectedFormula: 'CaCl2',
    hint: 'Ca<sup>2+</sup> (+2) needs two Cl<sup>−</sup> (−1) ions to balance to zero charge: CaCl<sub>2</sub>.',
  },
  {
    name: 'clna',
    brokenDisplay: 'ClNa',
    expectedMistake: 'element-order',
    expectedFormula: 'NaCl',
    hint: 'Write the metal (positive ion) first and the non-metal second: NaCl.',
  },
];

export function initFormulaFixer(container, lessonId, totalActivities, { getLessonState, setActivityResult }) {
  const form = container.querySelector('[data-formula-form]');
  if (!form) return;
  const statusEl = form.querySelector('[data-formula-status]');
  const resetBtn = form.querySelector('[data-formula-reset]');
  const activityId = container.dataset.activityId;
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Fix the Formula';
  const saved = (lessonId && getLessonState(lessonId).activities?.[activityId]) || {};

  const rows = FIXER_ITEMS.map((item) => {
    const rowEl = form.querySelector(`[data-fixer-row="${item.name}"]`);
    return {
      ...item,
      rowEl,
      select: rowEl?.querySelector('select'),
      input: rowEl?.querySelector('input'),
      feedback: rowEl?.querySelector('[data-formula-feedback]'),
    };
  });

  function check(announce) {
    let correct = 0;
    let firstInvalid = null;

    rows.forEach(({ rowEl, select, input, feedback, expectedMistake, expectedFormula, hint }) => {
      const diagOk = select ? select.value === expectedMistake : true;
      const formulaOk = input ? normaliseFormula(input.value) === expectedFormula : false;
      const bothOk = diagOk && formulaOk;

      select?.setAttribute('aria-invalid', String(!diagOk));
      input?.setAttribute('aria-invalid', String(!formulaOk));
      rowEl?.classList.toggle('is-correct', bothOk);
      rowEl?.classList.toggle('is-incorrect', !bothOk);

      if (!bothOk && !firstInvalid) {
        firstInvalid = !diagOk ? select : input;
      }

      if (feedback) {
        feedback.hidden = false;
        if (bothOk) {
          feedback.textContent = '✓ Diagnosed and fixed!';
        } else if (!diagOk && formulaOk) {
          feedback.textContent = `✕ Formula is right—now select the mistake rule that was broken.`;
        } else {
          feedback.innerHTML = `✕ ${hint}`;
        }
      }

      if (bothOk) correct += 1;
    });

    if (statusEl) {
      statusEl.classList.add('is-visible');
      statusEl.classList.toggle('is-success', correct === rows.length);
      statusEl.classList.toggle('is-error', correct !== rows.length);
      statusEl.textContent = `${correct} of ${rows.length} formulas diagnosed and fixed.`;
    }

    if (announce && firstInvalid) {
      firstInvalid.focus();
    }
    return correct === rows.length;
  }

  function save(checked, completed = false) {
    if (!lessonId || !activityId) return;
    const entries = Object.fromEntries(
      rows.map(({ name, select, input }) => [
        name,
        { mistake: select?.value || '', formula: input?.value || '' },
      ])
    );
    const summary = rows
      .map(({ name, input }) => `${name}→${input?.value.trim() || '?'}`)
      .join(', ');

    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'formula-fixer',
        title: titleText,
        entries,
        checked,
        answerSummary: summary,
        completed: Boolean(completed),
      },
      totalActivities
    );
  }

  rows.forEach(({ name, rowEl, select, input, feedback }) => {
    const savedEntry = saved?.entries?.[name];
    if (savedEntry) {
      if (select && typeof savedEntry.mistake === 'string') select.value = savedEntry.mistake;
      if (input && typeof savedEntry.formula === 'string') input.value = savedEntry.formula;
    }

    const clearRowState = () => {
      select?.removeAttribute('aria-invalid');
      input?.removeAttribute('aria-invalid');
      rowEl?.classList.remove('is-correct', 'is-incorrect');
      if (feedback) {
        feedback.hidden = true;
        feedback.textContent = '';
      }
      if (statusEl) {
        statusEl.classList.remove('is-visible', 'is-success', 'is-error');
        statusEl.textContent = '';
      }
      save(false, false);
    };

    select?.addEventListener('change', clearRowState);
    input?.addEventListener('input', clearRowState);
  });

  if (saved?.checked) check(false);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const allDone = check(true);
    save(true, allDone);
  });

  resetBtn?.addEventListener('click', () => {
    rows.forEach(({ rowEl, select, input, feedback }) => {
      if (select) {
        select.value = '';
        select.removeAttribute('aria-invalid');
      }
      if (input) {
        input.value = '';
        input.removeAttribute('aria-invalid');
      }
      rowEl?.classList.remove('is-correct', 'is-incorrect');
      if (feedback) {
        feedback.hidden = true;
        feedback.textContent = '';
      }
    });
    if (statusEl) {
      statusEl.classList.remove('is-visible', 'is-success', 'is-error');
      statusEl.textContent = '';
    }
    save(false, false);
  });
}

/* ==========================================================================
   4. Multi-Step Synthesis Challenge & Exit Check (Slide 11)
   ========================================================================== */

const SYNTHESIS_ITEMS = [
  {
    id: 'ko',
    label: 'Potassium (K, EN 0.82) + Oxygen (O, EN 3.44)',
    bondType: 'ionic',
    electrons: 'transfer',
    formulas: ['K2O'],
    worked: 'K (Group 1 metal, +1) + O (Group 16 non-metal, −2), ΔEN = 2.62 → Ionic bond. Two K atoms each transfer 1 electron to O → K<sub>2</sub>O (2 K<sup>+</sup> : 1 O<sup>2−</sup>).',
  },
  {
    id: 'cf',
    label: 'Carbon (C, EN 2.55) + Fluorine (F, EN 3.98)',
    bondType: 'covalent',
    electrons: 'share',
    formulas: ['CF4'],
    worked: 'C (Group 14 non-metal) + F (Group 17 non-metal), both high EN → Covalent bond. C shares 4 pairs of valence electrons with 4 F atoms → CF<sub>4</sub> discrete molecules (1 C : 4 F).',
  },
  {
    id: 'alal',
    label: 'Aluminium (Al, EN 1.61) + Aluminium (Al, EN 1.61)',
    bondType: 'metallic',
    electrons: 'delocalised',
    formulas: ['Al'],
    worked: 'Al + Al (both Group 13 metals, low EN, ΔEN = 0) → Metallic bond. Valence electrons release into a delocalised sea around a lattice of positive Al ions → written simply as Al (metallic lattice).',
  },
];

export function initBondingSynthesis(container, lessonId, totalActivities, { getLessonState, setActivityResult }) {
  const activityId = container.dataset.activityId;
  const rows = Array.from(container.querySelectorAll('[data-synth-id]'));
  const checkBtn = container.querySelector('[data-synth-check]');
  const revealBtn = container.querySelector('[data-synth-reveal]');
  const resetBtn = container.querySelector('[data-synth-reset]');
  const feedbackEl = container.querySelector('.activity-feedback');
  const titleText = container.querySelector('.activity-title')?.textContent?.trim() || 'Synthesis Challenge';

  const saved = (lessonId && getLessonState(lessonId).activities?.[activityId]) || {};
  const values = { ...(saved.values || {}) };
  let showingWorked = false;

  function readRow(row) {
    const id = row.dataset.synthId;
    const bondSel = row.querySelector('[data-synth-field="bond"]');
    const elecSel = row.querySelector('[data-synth-field="electrons"]');
    const formInp = row.querySelector('[data-synth-field="formula"]');
    return {
      id,
      bondSel,
      elecSel,
      formInp,
      bond: bondSel?.value || '',
      electrons: elecSel?.value || '',
      formula: formInp?.value || '',
    };
  }

  function persist(completed) {
    if (!lessonId || !activityId) return;
    const summary = SYNTHESIS_ITEMS.map((item) => {
      const v = values[item.id] || {};
      return `${item.id.toUpperCase()}: ${v.bond || '?'} / ${v.electrons || '?'} / ${v.formula || '?'}`;
    }).join(' | ');
    setActivityResult(
      lessonId,
      activityId,
      {
        type: 'bonding-synthesis',
        title: titleText,
        values,
        answerSummary: summary,
        completed: Boolean(completed),
      },
      totalActivities
    );
  }

  function evaluate(save) {
    let filled = 0;
    let correct = 0;

    rows.forEach((row) => {
      const { id, bondSel, elecSel, formInp, bond, electrons, formula } = readRow(row);
      const spec = SYNTHESIS_ITEMS.find((s) => s.id === id);
      const noteEl = row.querySelector('[data-synth-feedback]');
      if (!spec) return;

      values[id] = { bond, electrons, formula };
      [bondSel, elecSel, formInp].forEach((el) => el?.classList.remove('is-correct', 'is-incorrect'));
      row.classList.remove('is-correct', 'is-incorrect');

      const anyFilled = Boolean(bond || electrons || formula.trim());
      if (!anyFilled) {
        if (noteEl && !showingWorked) {
          noteEl.hidden = true;
          noteEl.textContent = '';
        }
        return;
      }

      filled += 1;
      const bondOk = bond === spec.bondType;
      const elecOk = electrons === spec.electrons;
      const formOk = spec.formulas.includes(normaliseFormula(formula));

      bondSel?.classList.add(bondOk ? 'is-correct' : 'is-incorrect');
      elecSel?.classList.add(elecOk ? 'is-correct' : 'is-incorrect');
      formInp?.classList.add(formOk ? 'is-correct' : 'is-incorrect');

      const rowOk = bondOk && elecOk && formOk;
      row.classList.add(rowOk ? 'is-correct' : 'is-incorrect');
      if (rowOk) correct += 1;

      if (noteEl) {
        noteEl.hidden = false;
        noteEl.innerHTML = rowOk
          ? `✓ ${spec.worked}`
          : showingWorked
            ? spec.worked
            : '✕ Check Periodic Table classification, electron behaviour, and symbol/subscript formatting.';
      }
    });

    const allCorrect = filled === SYNTHESIS_ITEMS.length && correct === SYNTHESIS_ITEMS.length;
    if (feedbackEl) {
      feedbackEl.classList.add('is-visible');
      feedbackEl.classList.toggle('is-success', allCorrect);
      feedbackEl.classList.toggle('is-error', !allCorrect);
      if (filled < SYNTHESIS_ITEMS.length) {
        feedbackEl.textContent = `Complete all ${SYNTHESIS_ITEMS.length} rows (${filled}/${SYNTHESIS_ITEMS.length} started) then check.`;
      } else if (allCorrect) {
        feedbackEl.textContent = `✓ All ${SYNTHESIS_ITEMS.length} synthesis challenges mastered!`;
      } else {
        feedbackEl.textContent = `✕ ${correct} of ${SYNTHESIS_ITEMS.length} rows completely correct. Revise any red fields and re-check.`;
      }
    }

    if (save) persist(allCorrect);
  }

  rows.forEach((row) => {
    const id = row.dataset.synthId;
    const savedRow = values[id];
    const bondSel = row.querySelector('[data-synth-field="bond"]');
    const elecSel = row.querySelector('[data-synth-field="electrons"]');
    const formInp = row.querySelector('[data-synth-field="formula"]');

    if (savedRow) {
      if (bondSel && typeof savedRow.bond === 'string') bondSel.value = savedRow.bond;
      if (elecSel && typeof savedRow.electrons === 'string') elecSel.value = savedRow.electrons;
      if (formInp && typeof savedRow.formula === 'string') formInp.value = savedRow.formula;
    }

    const onUpdate = () => {
      [bondSel, elecSel, formInp].forEach((el) => el?.classList.remove('is-correct', 'is-incorrect'));
      row.classList.remove('is-correct', 'is-incorrect');
      values[id] = {
        bond: bondSel?.value || '',
        electrons: elecSel?.value || '',
        formula: formInp?.value || '',
      };
      persist(false);
    };

    bondSel?.addEventListener('change', onUpdate);
    elecSel?.addEventListener('change', onUpdate);
    formInp?.addEventListener('input', onUpdate);
  });

  checkBtn?.addEventListener('click', () => evaluate(true));

  revealBtn?.addEventListener('click', () => {
    showingWorked = !showingWorked;
    revealBtn.textContent = showingWorked ? 'Hide Worked Breakdown' : 'Show Worked Breakdown';
    rows.forEach((row) => {
      const spec = SYNTHESIS_ITEMS.find((s) => s.id === row.dataset.synthId);
      const noteEl = row.querySelector('[data-synth-feedback]');
      if (!spec || !noteEl) return;
      if (showingWorked) {
        noteEl.hidden = false;
        noteEl.innerHTML = spec.worked;
      } else {
        noteEl.hidden = true;
        noteEl.textContent = '';
      }
    });
  });

  resetBtn?.addEventListener('click', () => {
    showingWorked = false;
    if (revealBtn) revealBtn.textContent = 'Show Worked Breakdown';
    rows.forEach((row) => {
      const id = row.dataset.synthId;
      delete values[id];
      row.classList.remove('is-correct', 'is-incorrect');
      row.querySelectorAll('select, input').forEach((el) => {
        el.value = '';
        el.classList.remove('is-correct', 'is-incorrect');
      });
      const noteEl = row.querySelector('[data-synth-feedback]');
      if (noteEl) {
        noteEl.hidden = true;
        noteEl.textContent = '';
      }
    });
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
      feedbackEl.textContent = '';
    }
    persist(false);
  });

  if (saved.completed) evaluate(false);
}

/* ==========================================================================
   5. Slide 02 Interactive Full Periodic Table (Non-Graded Recap Bridge)
   ========================================================================== */

const PAULING_EN_EXTENDED = {
  31: 1.81, 32: 2.01, 33: 2.18, 34: 2.55,
  38: 0.95, 39: 1.22, 40: 1.33, 41: 1.60, 42: 2.16, 43: 1.90, 44: 2.20,
  45: 2.28, 46: 2.20, 48: 1.69, 49: 1.78, 50: 1.96, 51: 2.05, 52: 2.10,
  56: 0.89, 57: 1.10, 58: 1.12, 59: 1.13, 60: 1.14, 61: 1.13, 62: 1.17,
  63: 1.20, 64: 1.20, 65: 1.10, 66: 1.22, 67: 1.23, 68: 1.24, 69: 1.25,
  70: 1.10, 71: 1.27, 72: 1.30, 73: 1.50, 74: 2.36, 75: 1.90, 76: 2.20,
  77: 2.20, 78: 2.28, 80: 2.00, 81: 1.62, 82: 2.33, 83: 2.02, 84: 2.00,
  85: 2.20, 87: 0.70, 88: 0.90, 89: 1.10, 90: 1.30, 91: 1.50, 93: 1.36,
  94: 1.28, 95: 1.30, 96: 1.30, 97: 1.30, 98: 1.30, 99: 1.30, 100: 1.30,
  101: 1.30, 102: 1.30, 103: 1.30,
};

const ZONE_META = {
  metal: {
    label: 'Metal',
    badgeClass: 'zone-metal',
    defaultZ: 11, // Sodium
    behaviour: 'Low electronegativity and loosely held valence electrons mean it gives up outer electrons easily to form cations (ionic) or a delocalised electron sea (metallic).',
  },
  nonmetal: {
    label: 'Non-metal',
    badgeClass: 'zone-nonmetal',
    defaultZ: 17, // Chlorine
    behaviour: 'High electronegativity and nearly full valence shells pull electrons strongly—gaining electrons from metals (ionic) or sharing pairs with non-metals (covalent).',
  },
  'noble-gas': {
    label: 'Noble Gas (Group 18)',
    badgeClass: 'zone-noble-gas',
    defaultZ: 10, // Neon
    behaviour: 'Its outer valence shell is already full, so it does not gain, lose, or share electrons and exists as single unreactive atoms.',
  },
  metalloid: {
    label: 'Metalloid Boundary',
    badgeClass: 'zone-metalloid',
    defaultZ: 14, // Silicon
    behaviour: 'Sits on the diagonal staircase between metals and non-metals with intermediate electronegativity, typically sharing valence electrons in covalent/network solids.',
  },
};

function getElementBondingZone(el) {
  if (el.category === 'noble-gas') return 'noble-gas';
  if (el.category === 'metalloid') return 'metalloid';
  if (el.category === 'nonmetal' || el.category === 'halogen') return 'nonmetal';
  return 'metal';
}

function getElementEn(el, zone) {
  if (zone === 'noble-gas') return null;
  if (typeof el.electronegativity === 'number') return el.electronegativity;
  return typeof PAULING_EN_EXTENDED[el.number] === 'number' ? PAULING_EN_EXTENDED[el.number] : null;
}

function getValenceSummary(el) {
  if (Array.isArray(el.shells) && el.shells.length > 0) {
    const outer = el.shells[el.shells.length - 1];
    return `${outer} valence e<sup>−</sup> (${el.shells.join(', ')})`;
  }
  if (el.fCol != null || (el.group >= 3 && el.group <= 12)) {
    return 'Typically 1–2 outer s e<sup>−</sup>';
  }
  if (el.number === 2) return '2 valence e<sup>−</sup> (full 1st shell)';
  const mainValence = el.group <= 2 ? el.group : el.group - 10;
  return `${mainValence} valence e<sup>−</sup> (Group ${el.group})`;
}

export function initBondingPeriodicTable(container, elements) {
  if (!container || !Array.isArray(elements) || elements.length === 0) return;

  const gridEl = container.querySelector('[data-pt-grid]');
  const filterBtns = Array.from(container.querySelectorAll('[data-pt-zone]'));
  const shortcutCards = Array.from(container.querySelectorAll('[data-pt-zone-shortcut]'));
  const inspectorEl = container.querySelector('[data-pt-inspector]');
  if (!gridEl || !inspectorEl) return;

  let activeZone = 'all';
  let selectedZ = 11; // Start with Sodium (Na)

  const tileByZ = new Map();

  function renderGrid() {
    gridEl.innerHTML = '';
    tileByZ.clear();

    // Group column headers 1–18
    for (let g = 1; g <= 18; g += 1) {
      const colLabel = document.createElement('div');
      colLabel.className = 'l6-pt-group-hdr';
      colLabel.style.gridRow = '1';
      colLabel.style.gridColumn = String(g);
      colLabel.textContent = String(g);
      colLabel.setAttribute('aria-hidden', 'true');
      gridEl.appendChild(colLabel);
    }

    // Main-table Lanthanide & Actinide placeholder slots (Group 3, Periods 6 & 7)
    const fBlockPlaceholders = [
      { row: 7, text: '57–71', label: 'Lanthanides (57 to 71, shown below)' },
      { row: 8, text: '89–103', label: 'Actinides (89 to 103, shown below)' },
    ];
    fBlockPlaceholders.forEach(({ row, text, label }) => {
      const marker = document.createElement('div');
      marker.className = 'l6-pt-marker zone-metal';
      marker.style.gridRow = String(row);
      marker.style.gridColumn = '3';
      marker.textContent = text;
      marker.title = label;
      marker.setAttribute('aria-label', label);
      gridEl.appendChild(marker);
    });

    // F-block row series labels
    const fRowLabels = [
      { row: 10, text: 'Lanthanides' },
      { row: 11, text: 'Actinides' },
    ];
    fRowLabels.forEach(({ row, text }) => {
      const rowHdr = document.createElement('div');
      rowHdr.className = 'l6-pt-series-label';
      rowHdr.style.gridRow = String(row);
      rowHdr.style.gridColumn = '1 / span 3';
      rowHdr.textContent = text;
      gridEl.appendChild(rowHdr);
    });

    elements.forEach((el) => {
      const zone = getElementBondingZone(el);
      const en = getElementEn(el, zone);

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = `l6-pt-tile zone-${zone}`;
      tile.dataset.ptZ = String(el.number);
      tile.dataset.ptZoneGroup = zone;
      tile.setAttribute(
        'aria-label',
        `${el.name} (${el.symbol}), atomic number ${el.number}, ${ZONE_META[zone].label}, ${en != null ? `electronegativity ${en.toFixed(2)}` : 'full shell, no standard Pauling electronegativity'}`
      );
      tile.setAttribute('aria-pressed', el.number === selectedZ ? 'true' : 'false');

      if (el.fCol != null) {
        tile.style.gridRow = el.period === 6 ? '10' : '11';
        tile.style.gridColumn = String(el.fCol);
      } else {
        tile.style.gridRow = String(el.period + 1);
        tile.style.gridColumn = String(el.group);
      }

      const numSpan = document.createElement('span');
      numSpan.className = 'l6-pt-num';
      numSpan.textContent = String(el.number);

      const symSpan = document.createElement('span');
      symSpan.className = 'l6-pt-sym';
      symSpan.textContent = el.symbol;

      const enSpan = document.createElement('span');
      enSpan.className = 'l6-pt-en';
      enSpan.textContent = en != null ? en.toFixed(2) : '—';

      tile.append(numSpan, symSpan, enSpan);

      tile.addEventListener('click', () => {
        selectedZ = el.number;
        syncTileStates();
        renderInspector();
      });

      tileByZ.set(el.number, tile);
      gridEl.appendChild(tile);
    });
  }

  function syncTileStates() {
    tileByZ.forEach((tile, z) => {
      const zone = tile.dataset.ptZoneGroup;
      const isSelected = z === selectedZ;
      const isDimmed = activeZone !== 'all' && zone !== activeZone;
      tile.classList.toggle('is-selected', isSelected);
      tile.classList.toggle('is-dimmed', isDimmed);
      tile.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    });

    filterBtns.forEach((btn) => {
      const matches = btn.dataset.ptZone === activeZone;
      btn.classList.toggle('is-active', matches);
      btn.setAttribute('aria-pressed', matches ? 'true' : 'false');
    });

    shortcutCards.forEach((card) => {
      const matches = card.dataset.ptZoneShortcut === activeZone;
      card.classList.toggle('is-zone-focused', matches);
    });
  }

  function renderInspector() {
    const el = elements.find((item) => item.number === selectedZ) || elements[10] || elements[0];
    if (!el) return;

    const zone = getElementBondingZone(el);
    const zoneMeta = ZONE_META[zone];
    const en = getElementEn(el, zone);
    const valence = getValenceSummary(el);

    inspectorEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'l6-insp-head';

    const title = document.createElement('div');
    title.className = 'l6-insp-title';
    const symStrong = document.createElement('strong');
    symStrong.textContent = `${el.symbol} · ${el.name}`;
    const metaSpan = document.createElement('span');
    metaSpan.className = 'l6-insp-sub';
    metaSpan.textContent = `Z = ${el.number} · Group ${el.group}, Period ${el.period}`;
    title.append(symStrong, metaSpan);

    const zoneLabel = document.createElement('span');
    zoneLabel.className = `l6-insp-zone ${zoneMeta.badgeClass}`;
    zoneLabel.textContent = zoneMeta.label;

    head.append(title, zoneLabel);

    const metrics = document.createElement('div');
    metrics.className = 'l6-insp-metrics';

    const metricPairs = [
      ['Pauling EN', en != null ? en.toFixed(2) : '— (Excluded · full shell)'],
      ['Valence Shell', valence],
    ];

    metricPairs.forEach(([labelText, valueText]) => {
      const box = document.createElement('div');
      box.className = 'l6-insp-stat';
      const lbl = document.createElement('span');
      lbl.className = 'l6-insp-stat-label';
      lbl.textContent = labelText;
      const val = document.createElement('strong');
      val.className = 'l6-insp-stat-val';
      val.innerHTML = valueText;
      box.append(lbl, val);
      metrics.appendChild(box);
    });

    const note = document.createElement('p');
    note.className = 'l6-insp-note';
    note.textContent = zoneMeta.behaviour;

    inspectorEl.append(head, metrics, note);
  }

  function setZoneFilter(nextZone) {
    activeZone = nextZone || 'all';
    if (activeZone !== 'all') {
      const currentEl = elements.find((item) => item.number === selectedZ);
      if (!currentEl || getElementBondingZone(currentEl) !== activeZone) {
        selectedZ = ZONE_META[activeZone]?.defaultZ || selectedZ;
      }
    }
    syncTileStates();
    renderInspector();
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setZoneFilter(btn.dataset.ptZone || 'all');
    });
  });

  shortcutCards.forEach((card) => {
    card.addEventListener('click', () => {
      const targetZone = card.dataset.ptZoneShortcut;
      setZoneFilter(activeZone === targetZone ? 'all' : targetZone);
    });
  });

  renderGrid();
  syncTileStates();
  renderInspector();
}

