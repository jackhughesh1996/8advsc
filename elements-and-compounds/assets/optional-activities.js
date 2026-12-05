import { escapeHtml, formatChemHtml } from './modal.js';

export function createOptionalActivityHandlers(context) {
  const { ELEMENTS, getLessonState, setActivityResult } = context;

  const PT_CLASS_LAYOUT = [
    // Period 1
    ['H', 1, 1, 'nonmetal', 'Hydrogen'], ['He', 1, 18, 'nonmetal', 'Helium'],
    // Period 2
    ['Li', 2, 1, 'metal', 'Lithium'], ['Be', 2, 2, 'metal', 'Beryllium'],
    ['B', 2, 13, 'metalloid', 'Boron'], ['C', 2, 14, 'nonmetal', 'Carbon'],
    ['N', 2, 15, 'nonmetal', 'Nitrogen'], ['O', 2, 16, 'nonmetal', 'Oxygen'],
    ['F', 2, 17, 'nonmetal', 'Fluorine'], ['Ne', 2, 18, 'nonmetal', 'Neon'],
    // Period 3
    ['Na', 3, 1, 'metal', 'Sodium'], ['Mg', 3, 2, 'metal', 'Magnesium'],
    ['Al', 3, 13, 'metal', 'Aluminium'], ['Si', 3, 14, 'metalloid', 'Silicon'],
    ['P', 3, 15, 'nonmetal', 'Phosphorus'], ['S', 3, 16, 'nonmetal', 'Sulfur'],
    ['Cl', 3, 17, 'nonmetal', 'Chlorine'], ['Ar', 3, 18, 'nonmetal', 'Argon'],
    // Period 4
    ['K', 4, 1, 'metal', 'Potassium'], ['Ca', 4, 2, 'metal', 'Calcium'],
    ['Sc', 4, 3, 'metal', 'Scandium'], ['Ti', 4, 4, 'metal', 'Titanium'],
    ['V', 4, 5, 'metal', 'Vanadium'], ['Cr', 4, 6, 'metal', 'Chromium'],
    ['Mn', 4, 7, 'metal', 'Manganese'], ['Fe', 4, 8, 'metal', 'Iron'],
    ['Co', 4, 9, 'metal', 'Cobalt'], ['Ni', 4, 10, 'metal', 'Nickel'],
    ['Cu', 4, 11, 'metal', 'Copper'], ['Zn', 4, 12, 'metal', 'Zinc'],
    ['Ga', 4, 13, 'metal', 'Gallium'], ['Ge', 4, 14, 'metalloid', 'Germanium'],
    ['As', 4, 15, 'metalloid', 'Arsenic'], ['Se', 4, 16, 'nonmetal', 'Selenium'],
    ['Br', 4, 17, 'nonmetal', 'Bromine'], ['Kr', 4, 18, 'nonmetal', 'Krypton'],
    // Period 5
    ['Rb', 5, 1, 'metal', 'Rubidium'], ['Sr', 5, 2, 'metal', 'Strontium'],
    ['Y', 5, 3, 'metal', 'Yttrium'], ['Zr', 5, 4, 'metal', 'Zirconium'],
    ['Nb', 5, 5, 'metal', 'Niobium'], ['Mo', 5, 6, 'metal', 'Molybdenum'],
    ['Tc', 5, 7, 'metal', 'Technetium'], ['Ru', 5, 8, 'metal', 'Ruthenium'],
    ['Rh', 5, 9, 'metal', 'Rhodium'], ['Pd', 5, 10, 'metal', 'Palladium'],
    ['Ag', 5, 11, 'metal', 'Silver'], ['Cd', 5, 12, 'metal', 'Cadmium'],
    ['In', 5, 13, 'metal', 'Indium'], ['Sn', 5, 14, 'metal', 'Tin'],
    ['Sb', 5, 15, 'metalloid', 'Antimony'], ['Te', 5, 16, 'metalloid', 'Tellurium'],
    ['I', 5, 17, 'nonmetal', 'Iodine'], ['Xe', 5, 18, 'nonmetal', 'Xenon'],
    // Period 6
    ['Cs', 6, 1, 'metal', 'Cesium'], ['Ba', 6, 2, 'metal', 'Barium'],
    ['La*', 6, 3, 'metal', 'Lanthanum'], ['Hf', 6, 4, 'metal', 'Hafnium'],
    ['Ta', 6, 5, 'metal', 'Tantalum'], ['W', 6, 6, 'metal', 'Tungsten'],
    ['Re', 6, 7, 'metal', 'Rhenium'], ['Os', 6, 8, 'metal', 'Osmium'],
    ['Ir', 6, 9, 'metal', 'Iridium'], ['Pt', 6, 10, 'metal', 'Platinum'],
    ['Au', 6, 11, 'metal', 'Gold'], ['Hg', 6, 12, 'metal', 'Mercury'],
    ['Tl', 6, 13, 'metal', 'Thallium'], ['Pb', 6, 14, 'metal', 'Lead'],
    ['Bi', 6, 15, 'metal', 'Bismuth'], ['Po', 6, 16, 'metal', 'Polonium'],
    ['At', 6, 17, 'metalloid', 'Astatine'], ['Rn', 6, 18, 'nonmetal', 'Radon'],
    // Period 7
    ['Fr', 7, 1, 'metal', 'Francium'], ['Ra', 7, 2, 'metal', 'Radium'],
    ['Ac*', 7, 3, 'metal', 'Actinium'], ['Rf', 7, 4, 'metal', 'Rutherfordium'],
    ['Db', 7, 5, 'metal', 'Dubnium'], ['Sg', 7, 6, 'metal', 'Seaborgium'],
    ['Bh', 7, 7, 'metal', 'Bohrium'], ['Hs', 7, 8, 'metal', 'Hassium'],
    ['Mt', 7, 9, 'metal', 'Meitnerium'], ['Ds', 7, 10, 'metal', 'Darmstadtium'],
    ['Rg', 7, 11, 'metal', 'Roentgenium'], ['Cn', 7, 12, 'metal', 'Copernicium'],
    ['Nh', 7, 13, 'metal', 'Nihonium'], ['Fl', 7, 14, 'metal', 'Flerovium'],
    ['Mc', 7, 15, 'metal', 'Moscovium'], ['Lv', 7, 16, 'metal', 'Livermorium'],
    ['Ts', 7, 17, 'nonmetal', 'Tennessine'], ['Og', 7, 18, 'nonmetal', 'Oganesson'],
  ];

  const CLASS_DESCRIPTIONS = {
    all: {
      title: 'All Three Regions',
      body: 'Most elements on the Periodic Table (over 75%) are metals on the left and centre. A diagonal staircase of metalloids separates metals from the non-metals on the upper right.',
    },
    metal: {
      title: 'Metals (Left & Centre)',
      body: 'Metals sit on the left and across the middle of the Periodic Table (Groups 1–12 and lower Groups 13–16). They are typically shiny, solid, malleable, and great conductors of heat and electricity.',
    },
    metalloid: {
      title: 'Metalloids (The Diagonal Staircase)',
      body: 'Metalloids (B, Si, Ge, As, Sb, Te, At) sit along the zig-zag boundary between metals and non-metals. They share properties of both—like silicon, which looks shiny like a metal but conducts electricity as a semiconductor.',
    },
    nonmetal: {
      title: 'Non-Metals (Upper Right + Hydrogen)',
      body: 'Non-metals sit in the upper-right corner (plus Hydrogen at top left). Many are gases at room temperature (O<sub>2</sub>, N<sub>2</sub>, Cl<sub>2</sub>, He), while solids like carbon and sulfur are dull and brittle.',
    },
  };


  const ALL_IUPAC_ELEMENTS = [
    ['H', 'Hydrogen'], ['He', 'Helium'], ['Li', 'Lithium'], ['Be', 'Beryllium'],
    ['B', 'Boron'], ['C', 'Carbon'], ['N', 'Nitrogen'], ['O', 'Oxygen'],
    ['F', 'Fluorine'], ['Ne', 'Neon'], ['Na', 'Sodium'], ['Mg', 'Magnesium'],
    ['Al', 'Aluminium'], ['Si', 'Silicon'], ['P', 'Phosphorus'], ['S', 'Sulfur'],
    ['Cl', 'Chlorine'], ['Ar', 'Argon'], ['K', 'Potassium'], ['Ca', 'Calcium'],
    ['Sc', 'Scandium'], ['Ti', 'Titanium'], ['V', 'Vanadium'], ['Cr', 'Chromium'],
    ['Mn', 'Manganese'], ['Fe', 'Iron'], ['Co', 'Cobalt'], ['Ni', 'Nickel'],
    ['Cu', 'Copper'], ['Zn', 'Zinc'], ['Ga', 'Gallium'], ['Ge', 'Germanium'],
    ['As', 'Arsenic'], ['Se', 'Selenium'], ['Br', 'Bromine'], ['Kr', 'Krypton'],
    ['Rb', 'Rubidium'], ['Sr', 'Strontium'], ['Y', 'Yttrium'], ['Zr', 'Zirconium'],
    ['Nb', 'Niobium'], ['Mo', 'Molybdenum'], ['Tc', 'Technetium'], ['Ru', 'Ruthenium'],
    ['Rh', 'Rhodium'], ['Pd', 'Palladium'], ['Ag', 'Silver'], ['Cd', 'Cadmium'],
    ['In', 'Indium'], ['Sn', 'Tin'], ['Sb', 'Antimony'], ['Te', 'Tellurium'],
    ['I', 'Iodine'], ['Xe', 'Xenon'], ['Cs', 'Cesium'], ['Ba', 'Barium'],
    ['La', 'Lanthanum'], ['Ce', 'Cerium'], ['Pr', 'Praseodymium'], ['Nd', 'Neodymium'],
    ['Pm', 'Promethium'], ['Sm', 'Samarium'], ['Eu', 'Europium'], ['Gd', 'Gadolinium'],
    ['Tb', 'Terbium'], ['Dy', 'Dysprosium'], ['Ho', 'Holmium'], ['Er', 'Erbium'],
    ['Tm', 'Thulium'], ['Yb', 'Ytterbium'], ['Lu', 'Lutetium'], ['Hf', 'Hafnium'],
    ['Ta', 'Tantalum'], ['W', 'Tungsten'], ['Re', 'Rhenium'], ['Os', 'Osmium'],
    ['Ir', 'Iridium'], ['Pt', 'Platinum'], ['Au', 'Gold'], ['Hg', 'Mercury'],
    ['Tl', 'Thallium'], ['Pb', 'Lead'], ['Bi', 'Bismuth'], ['Po', 'Polonium'],
    ['At', 'Astatine'], ['Rn', 'Radon'], ['Fr', 'Francium'], ['Ra', 'Radium'],
    ['Ac', 'Actinium'], ['Th', 'Thorium'], ['Pa', 'Protactinium'], ['U', 'Uranium'],
    ['Np', 'Neptunium'], ['Pu', 'Plutonium'], ['Am', 'Americium'], ['Cm', 'Curium'],
    ['Bk', 'Berkelium'], ['Cf', 'Californium'], ['Es', 'Einsteinium'], ['Fm', 'Fermium'],
    ['Md', 'Mendelevium'], ['No', 'Nobelium'], ['Lr', 'Lawrencium'], ['Rf', 'Rutherfordium'],
    ['Db', 'Dubnium'], ['Sg', 'Seaborgium'], ['Bh', 'Bohrium'], ['Hs', 'Hassium'],
    ['Mt', 'Meitnerium'], ['Ds', 'Darmstadtium'], ['Rg', 'Roentgenium'], ['Cn', 'Copernicum'],
    ['Nh', 'Nihonium'], ['Fl', 'Flerovium'], ['Mc', 'Moscovium'], ['Lv', 'Livermorium'],
    ['Ts', 'Tennessine'], ['Og', 'Oganesson'],
  ];

  const SYMBOL_LOOKUP = new Map(
    ALL_IUPAC_ELEMENTS.map(([sym, name], idx) => [
      sym.toLowerCase(),
      { symbol: sym, name, number: idx + 1 },
    ])
  );

  function spellWithSymbols(rawWord) {
    const clean = rawWord.replace(/[^a-zA-Z]/g, '').toLowerCase();
    if (!clean) return null;

    const memo = new Map();
    function solve(index) {
      if (index === clean.length) return [];
      if (memo.has(index)) return memo.get(index);

      // Prefer 2-letter symbols first, then 1-letter symbols for natural element chunks
      for (const len of [2, 1]) {
        if (index + len <= clean.length) {
          const slice = clean.slice(index, index + len);
          const match = SYMBOL_LOOKUP.get(slice);
          if (match) {
            const rest = solve(index + len);
            if (rest) {
              const result = [match, ...rest];
              memo.set(index, result);
              return result;
            }
          }
        }
      }
      memo.set(index, null);
      return null;
    }

    return solve(0);
  }



  function initClassify(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const bankEl = container.querySelector('.classify-bank');
    const bins = Array.from(container.querySelectorAll('[data-bin]'));
    const items = Array.from(container.querySelectorAll('[data-item-id]'));
    const checkBtn = container.querySelector('[data-classify-check]');
    const resetBtn = container.querySelector('[data-classify-reset]');
    const feedbackEl = container.querySelector('.activity-feedback');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || activityId;

    let selectedItemEl = null;

    function clearFeedback() {
      items.forEach((item) => item.classList.remove('is-correct', 'is-incorrect'));
      if (feedbackEl) {
        feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
        feedbackEl.textContent = '';
      }
    }

    function selectItem(itemEl) {
      if (selectedItemEl === itemEl) {
        itemEl.classList.remove('is-selected');
        selectedItemEl = null;
        return;
      }
      items.forEach((i) => i.classList.remove('is-selected'));
      selectedItemEl = itemEl;
      itemEl.classList.add('is-selected');
    }

    function moveItemToContainer(itemEl, targetContainer) {
      if (!itemEl || !targetContainer) return;
      targetContainer.appendChild(itemEl);
      itemEl.classList.remove('is-selected');
      selectedItemEl = null;
      clearFeedback();
      persistPlacements(false);
    }

    function getCurrentPlacements() {
      const placements = {};
      bins.forEach((bin) => {
        const binId = bin.dataset.bin;
        const binItems = bin.querySelectorAll('[data-item-id]');
        binItems.forEach((item) => {
          placements[item.dataset.itemId] = binId;
        });
      });
      return placements;
    }

    function persistPlacements(completedFlag) {
      if (!lessonId || !activityId) return;
      const placements = getCurrentPlacements();
      const summaryPairs = items
        .map((item) => {
          const binId = placements[item.dataset.itemId];
          return `${item.textContent.trim()} -> ${binId || 'unplaced'}`;
        })
        .join('; ');

      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'classify',
          title: titleText,
          placements,
          answerSummary: summaryPairs,
          completed: Boolean(completedFlag),
        },
        totalActivities
      );
    }

    function evaluateClassification(save = true) {
      let correctCount = 0;
      let placedCount = 0;

      items.forEach((item) => {
        const parentBin = item.closest('[data-bin]');
        item.classList.remove('is-correct', 'is-incorrect');
        if (parentBin) {
          placedCount += 1;
          const isMatch = parentBin.dataset.bin === item.dataset.target;
          item.classList.add(isMatch ? 'is-correct' : 'is-incorrect');
          if (isMatch) correctCount += 1;
        }
      });

      const allCorrect = placedCount === items.length && correctCount === items.length;

      if (feedbackEl) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allCorrect);
        feedbackEl.classList.toggle('is-error', !allCorrect);
        if (placedCount < items.length) {
          feedbackEl.textContent = `Place all ${items.length} items into a category first (${placedCount}/${items.length} placed).`;
        } else if (allCorrect) {
          feedbackEl.textContent = `✓ All ${items.length} items classified correctly.`;
        } else {
          feedbackEl.textContent = `✕ ${correctCount} of ${items.length} correct. Move any red items to another category and check again.`;
        }
      }

      if (save) {
        persistPlacements(allCorrect);
      }
    }

    // Click-to-select & drag-and-drop on items
    items.forEach((item) => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        selectItem(item);
      });

      item.addEventListener('dragstart', (e) => {
        selectedItemEl = item;
        e.dataTransfer?.setData('text/plain', item.dataset.itemId || '');
      });
    });

    // Bins accept clicks and drops
    bins.forEach((bin) => {
      const dropZone = bin.querySelector('.classify-bin-items') || bin;

      bin.addEventListener('click', () => {
        if (selectedItemEl) {
          moveItemToContainer(selectedItemEl, dropZone);
        }
      });

      bin.addEventListener('dragover', (e) => {
        e.preventDefault();
        bin.classList.add('is-drop-target');
      });

      bin.addEventListener('dragleave', () => {
        bin.classList.remove('is-drop-target');
      });

      bin.addEventListener('drop', (e) => {
        e.preventDefault();
        bin.classList.remove('is-drop-target');
        const draggedId = e.dataTransfer?.getData('text/plain');
        const itemEl =
          items.find((i) => i.dataset.itemId === draggedId) || selectedItemEl;
        moveItemToContainer(itemEl, dropZone);
      });
    });

    // Clicking bank returns selected item to bank
    if (bankEl) {
      bankEl.addEventListener('click', () => {
        if (selectedItemEl) {
          moveItemToContainer(selectedItemEl, bankEl);
        }
      });
      bankEl.addEventListener('dragover', (e) => e.preventDefault());
      bankEl.addEventListener('drop', (e) => {
        e.preventDefault();
        const draggedId = e.dataTransfer?.getData('text/plain');
        const itemEl =
          items.find((i) => i.dataset.itemId === draggedId) || selectedItemEl;
        moveItemToContainer(itemEl, bankEl);
      });
    }

    checkBtn?.addEventListener('click', () => evaluateClassification(true));

    resetBtn?.addEventListener('click', () => {
      items.forEach((item) => {
        item.classList.remove('is-selected', 'is-correct', 'is-incorrect');
        bankEl?.appendChild(item);
      });
      selectedItemEl = null;
      clearFeedback();
      persistPlacements(false);
    });

    // Restore saved state
    if (lessonId && activityId) {
      const saved = getLessonState(lessonId).activities?.[activityId];
      if (saved?.placements) {
        Object.entries(saved.placements).forEach(([itemId, binId]) => {
          const itemEl = items.find((i) => i.dataset.itemId === itemId);
          const binEl = bins.find((b) => b.dataset.bin === binId);
          const dropZone = binEl?.querySelector('.classify-bin-items') || binEl;
          if (itemEl && dropZone) {
            dropZone.appendChild(itemEl);
          }
        });
        if (saved.completed) {
          evaluateClassification(false);
        }
      }
    }
  }


  function initEditableTable(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const inputs = Array.from(container.querySelectorAll('[data-cell-id]'));
    const sampleBtn = container.querySelector('[data-table-toggle-samples]');
    const statusEl = container.querySelector('[data-table-status]');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || activityId;

    let showingSamples = false;

    function saveTable() {
      const values = {};
      let filledCount = 0;

      inputs.forEach((input) => {
        const cellId = input.dataset.cellId;
        const val = input.value;
        values[cellId] = val;
        if (val.trim().length > 0) filledCount += 1;
      });

      const isComplete = inputs.length > 0 && filledCount === inputs.length;
      if (statusEl) {
        statusEl.textContent =
          filledCount === 0
            ? 'Type your notes to auto-save'
            : `Saved (${filledCount}/${inputs.length} cells filled)`;
      }

      if (lessonId && activityId) {
        const summary = inputs
          .filter((i) => i.value.trim())
          .map((i) => `${i.dataset.cellLabel || i.dataset.cellId}: ${i.value.trim()}`)
          .join(' | ');

        setActivityResult(
          lessonId,
          activityId,
          {
            type: 'table',
            title: titleText,
            cells: values,
            answerSummary: summary || 'No entries yet',
            completed: isComplete,
          },
          totalActivities
        );
      }
    }

    let debounceTimer = null;
    inputs.forEach((input) => {
      input.addEventListener('input', () => {
        window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(saveTable, 180);
      });
    });

    sampleBtn?.addEventListener('click', () => {
      showingSamples = !showingSamples;
      sampleBtn.textContent = showingSamples ? 'Hide Sample Answers' : 'Show Sample Answers';
      inputs.forEach((input) => {
        const sample = input.dataset.sample;
        if (!sample) return;
        let note = input.parentElement?.querySelector('.table-sample-note');
        if (showingSamples) {
          if (!note) {
            note = document.createElement('div');
            note.className = 'table-sample-note';
            input.parentElement?.appendChild(note);
          }
          note.textContent = `Sample: ${sample}`;
        } else if (note) {
          note.remove();
        }
      });
    });

    // Restore saved cell values
    if (lessonId && activityId) {
      const saved = getLessonState(lessonId).activities?.[activityId];
      if (saved?.cells) {
        let filledCount = 0;
        inputs.forEach((input) => {
          const val = saved.cells[input.dataset.cellId];
          if (typeof val === 'string') {
            input.value = val;
            if (val.trim().length > 0) filledCount += 1;
          }
        });
        if (statusEl && filledCount > 0) {
          statusEl.textContent = `Saved (${filledCount}/${inputs.length} cells filled)`;
        }
      }
    }
  }


  function initParticleMatch(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const cards = Array.from(container.querySelectorAll('[data-particle-card]'));
    const checkBtn = container.querySelector('[data-particle-check]');
    const resetBtn = container.querySelector('[data-particle-reset]');
    const feedbackEl = container.querySelector('.activity-feedback');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Particle Classification';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    const selections = { ...(saved.selections || {}) };

    function syncCardButtons() {
      cards.forEach((card) => {
        const cardId = card.dataset.particleCard;
        const chosen = selections[cardId] || '';
        card.querySelectorAll('[data-choice]').forEach((btn) => {
          const isActive = btn.dataset.choice === chosen;
          btn.classList.toggle('is-active', isActive);
          btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
      });
    }

    function persist(completed) {
      const summary = cards
        .map((c) => `${c.dataset.label}: ${selections[c.dataset.particleCard] || 'unanswered'}`)
        .join('; ');
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'particle-match',
          title: titleText,
          selections,
          answerSummary: summary,
          completed: Boolean(completed),
        },
        totalActivities
      );
    }

    function evaluate(save) {
      let correctCount = 0;
      let answeredCount = 0;

      cards.forEach((card) => {
        const cardId = card.dataset.particleCard;
        const target = card.dataset.answer;
        const chosen = selections[cardId];
        card.classList.remove('is-correct', 'is-incorrect');
        if (chosen) {
          answeredCount += 1;
          const ok = chosen === target;
          card.classList.add(ok ? 'is-correct' : 'is-incorrect');
          if (ok) correctCount += 1;
        }
      });

      const allCorrect = answeredCount === cards.length && correctCount === cards.length;
      if (feedbackEl) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allCorrect);
        feedbackEl.classList.toggle('is-error', !allCorrect);
        if (answeredCount < cards.length) {
          feedbackEl.textContent = `Choose an arrangement for all ${cards.length} elements (${answeredCount}/${cards.length} selected).`;
        } else if (allCorrect) {
          feedbackEl.textContent = `✓ Excellent! All 6 elements are classified accurately.`;
        } else {
          feedbackEl.textContent = `✕ ${correctCount} of ${cards.length} correct. Check the hints on any highlighted red cards.`;
        }
      }

      if (save) persist(allCorrect);
    }

    cards.forEach((card) => {
      const cardId = card.dataset.particleCard;
      card.querySelectorAll('[data-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selections[cardId] = btn.dataset.choice;
          card.classList.remove('is-correct', 'is-incorrect');
          syncCardButtons();
          persist(false);
        });
      });

      const hintBtn = card.querySelector('[data-hint-toggle]');
      const hintBox = card.querySelector('.hint-box');
      hintBtn?.addEventListener('click', () => {
        if (!hintBox) return;
        const hidden = hintBox.hasAttribute('hidden');
        if (hidden) {
          hintBox.removeAttribute('hidden');
          hintBtn.textContent = 'Hide Hint';
        } else {
          hintBox.setAttribute('hidden', '');
          hintBtn.textContent = 'Show Hint';
        }
      });
    });

    checkBtn?.addEventListener('click', () => evaluate(true));
    resetBtn?.addEventListener('click', () => {
      Object.keys(selections).forEach((k) => delete selections[k]);
      cards.forEach((c) => c.classList.remove('is-correct', 'is-incorrect'));
      if (feedbackEl) {
        feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
        feedbackEl.textContent = '';
      }
      syncCardButtons();
      persist(false);
    });

    syncCardButtons();
    if (saved.completed) evaluate(false);
  }


  function initSymbolSpeller(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const input = container.querySelector('#speller-word-input');
    const testBtn = container.querySelector('#speller-test-btn');
    const clearBtn = container.querySelector('#speller-clear-btn');
    const tilesOut = container.querySelector('#speller-tiles-out');
    const feedbackEl = container.querySelector('.activity-feedback');
    const savedListEl = container.querySelector('#speller-saved-words');
    const bestLabelEl = container.querySelector('#speller-best-score');
    const chips = Array.from(container.querySelectorAll('[data-speller-chip]'));
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Spell Words with Element Symbols';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    const validWords = Array.isArray(saved.validWords) ? [...saved.validWords] : [];

    function renderSavedWords() {
      if (savedListEl) {
        savedListEl.innerHTML = validWords
          .map((w) => `<span class="speller-saved-item">${escapeHtml(w.formatted)} (${w.length} letters)</span>`)
          .join('');
      }
      if (bestLabelEl) {
        const best = validWords.reduce((max, item) => Math.max(max, item.length), 0);
        bestLabelEl.textContent = best > 0 ? `Longest valid word: ${best} letters` : 'No valid words tested yet';
      }
    }

    function renderMatch(word, matches) {
      if (!tilesOut || !feedbackEl) return;
      feedbackEl.classList.add('is-visible');

      if (!matches) {
        tilesOut.innerHTML = '';
        tilesOut.setAttribute('hidden', '');
        feedbackEl.classList.remove('is-success');
        feedbackEl.classList.add('is-error');
        feedbackEl.textContent = `✕ "${word}" cannot be spelled purely with Periodic Table symbols. Try swapping letters or testing another word!`;
        return;
      }

      const formatted = matches.map((m) => m.symbol).join('-');
      tilesOut.removeAttribute('hidden');
      tilesOut.innerHTML = matches
        .map(
          (m) => `
        <div class="speller-tile">
          <span class="pt-num">${m.number}</span>
          <span class="speller-tile-sym">${m.symbol}</span>
          <span class="speller-tile-name">${escapeHtml(m.name)}</span>
        </div>`
        )
        .join('');

      const lettersLen = matches.map((m) => m.symbol).join('').length;
      feedbackEl.classList.remove('is-error');
      feedbackEl.classList.add('is-success');
      feedbackEl.textContent = `✓ Valid! ${formatted} (${lettersLen} letters using ${matches.length} element symbols).`;

      if (!validWords.some((item) => item.formatted.toLowerCase() === formatted.toLowerCase())) {
        validWords.push({ formatted, length: lettersLen });
        validWords.sort((a, b) => b.length - a.length);
      }
      renderSavedWords();

      const best = validWords[0];
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'symbol-speller',
          title: titleText,
          validWords,
          answerSummary: best
            ? `Best word: ${best.formatted} (${best.length} letters)`
            : formatted,
          completed: validWords.length > 0,
        },
        totalActivities
      );
    }

    function handleTest() {
      const raw = (input?.value || '').trim();
      if (!raw) return;
      const matches = spellWithSymbols(raw);
      renderMatch(raw, matches);
    }

    testBtn?.addEventListener('click', handleTest);
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleTest();
      }
    });

    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        if (!input) return;
        input.value = `${input.value}${chip.dataset.spellerChip || ''}`;
        input.focus();
      });
    });

    clearBtn?.addEventListener('click', () => {
      if (input) input.value = '';
      if (tilesOut) {
        tilesOut.innerHTML = '';
        tilesOut.setAttribute('hidden', '');
      }
      feedbackEl?.classList.remove('is-visible', 'is-success', 'is-error');
    });

    renderSavedWords();
  }


  function initQuickCheckGrid(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const items = Array.from(container.querySelectorAll('[data-symbol-answer]'));
    const checkBtn = container.querySelector('[data-symbol-quiz-check]');
    const feedbackEl = container.querySelector('.activity-feedback');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Symbol Quick Check';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};

    function evaluate(save) {
      let correct = 0;
      const answers = {};

      items.forEach((box) => {
        const sym = box.dataset.symbolKey;
        const expectedList = (box.dataset.symbolAnswer || '')
          .toLowerCase()
          .split('|')
          .map((s) => s.trim());
        const input = box.querySelector('input');
        const val = (input?.value || '').trim();
        answers[sym] = val;

        box.classList.remove('is-correct', 'is-incorrect');
        if (val) {
          const ok = expectedList.includes(val.toLowerCase());
          box.classList.add(ok ? 'is-correct' : 'is-incorrect');
          if (ok) correct += 1;
        }
      });

      const allCorrect = correct === items.length;
      if (feedbackEl) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allCorrect);
        feedbackEl.classList.toggle('is-error', !allCorrect);
        feedbackEl.textContent = allCorrect
          ? `✓ All ${items.length} element symbols identified correctly!`
          : `${correct} of ${items.length} correct. Tip: K comes from the Latin name "kalium" (Potassium).`;
      }

      if (save) {
        const summary = Object.entries(answers)
          .map(([k, v]) => `${k}=${v || '?'}`)
          .join(', ');
        setActivityResult(
          lessonId,
          activityId,
          {
            type: 'symbol-quiz',
            title: titleText,
            answers,
            answerSummary: summary,
            completed: allCorrect,
          },
          totalActivities
        );
      }
    }

    checkBtn?.addEventListener('click', () => evaluate(true));

    if (saved.answers) {
      items.forEach((box) => {
        const sym = box.dataset.symbolKey;
        const input = box.querySelector('input');
        if (input && typeof saved.answers[sym] === 'string') {
          input.value = saved.answers[sym];
        }
      });
      if (saved.completed) evaluate(false);
    }
  }


  function initPtClassMap(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const gridEl = container.querySelector('#pt-map-grid');
    const summaryEl = container.querySelector('#pt-map-summary');
    const buttons = Array.from(container.querySelectorAll('[data-class-filter]'));
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Periodic Table Classification Map';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    let activeGroup = saved.activeGroup || 'all';
    const visited = new Set(Array.isArray(saved.visited) ? saved.visited : []);

    function renderSummary(clickedElement = null) {
      if (!summaryEl) return;
      const info = CLASS_DESCRIPTIONS[activeGroup] || CLASS_DESCRIPTIONS.all;
      const extra = clickedElement
        ? `<p style="font-size: 0.875rem; color: var(--accent-accessible); font-weight: 600;">Selected: ${escapeHtml(clickedElement[4])} (${clickedElement[0]}) — classified as ${clickedElement[3].toUpperCase()}.</p>`
        : '';
      summaryEl.innerHTML = `
        <strong>${escapeHtml(info.title)}</strong>
        <p style="font-size: 0.9375rem;">${formatChemHtml(info.body)}</p>
        ${extra}
      `;
    }

    function renderGrid() {
      if (!gridEl) return;
      gridEl.innerHTML = '';

      PT_CLASS_LAYOUT.forEach((item) => {
        const [sym, period, group, cat, name] = item;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = `pt-map-cell class-${cat}`;
        if (activeGroup !== 'all' && cat !== activeGroup) {
          cell.classList.add('is-dimmed');
        }
        cell.style.gridRow = `${period}`;
        cell.style.gridColumn = `${group}`;
        cell.textContent = sym;
        cell.title = `${name} (${cat})`;
        cell.setAttribute('aria-label', `${name}, ${cat}`);
        cell.addEventListener('click', () => {
          activeGroup = cat;
          visited.add(cat);
          buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.classFilter === cat));
          renderGrid();
          renderSummary(item);
          persist();
        });
        gridEl.appendChild(cell);
      });
    }

    function persist() {
      const completed = visited.has('metal') && visited.has('metalloid') && visited.has('nonmetal');
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'pt-class-map',
          title: titleText,
          activeGroup,
          visited: Array.from(visited),
          answerSummary: `Explored ${visited.size}/3 element regions (${Array.from(visited).join(', ') || 'none'})`,
          completed,
        },
        totalActivities
      );
    }

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeGroup = btn.dataset.classFilter || 'all';
        if (activeGroup !== 'all') visited.add(activeGroup);
        buttons.forEach((b) => b.classList.toggle('is-active', b === btn));
        renderGrid();
        renderSummary();
        persist();
      });
    });

    buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.classFilter === activeGroup));
    renderGrid();
    renderSummary();
  }


  function initDetective(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const choiceBtns = Array.from(container.querySelectorAll('[data-unknown-choice]'));
    const textarea = container.querySelector('#detective-reasoning');
    const saveBtn = container.querySelector('#detective-save-btn');
    const sampleBtn = container.querySelector('#detective-sample-btn');
    const sampleBox = container.querySelector('#detective-sample-box');
    const feedbackEl = container.querySelector('.activity-feedback');
    const checkConduct = container.querySelector('[data-check-keyword="conduct"]');
    const checkLustre = container.querySelector('[data-check-keyword="lustre"]');
    const checkMalleable = container.querySelector('[data-check-keyword="malleable"]');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Unknown Metal Detective';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    let selectedUnknown = saved.selectedUnknown || '';

    if (saved.reasoning && textarea) {
      textarea.value = saved.reasoning;
    }

    function updateChecklist() {
      const text = (textarea?.value || '').toLowerCase();
      const hasConduct = /(conduct|electric|electricity|circuit)/.test(text);
      const hasLustre = /(lustr|shiny|shine|reflect)/.test(text);
      const hasMalleable = /(malleab|bend|bent|break|brittle|shape)/.test(text);

      checkConduct?.classList.toggle('is-met', hasConduct);
      checkLustre?.classList.toggle('is-met', hasLustre);
      checkMalleable?.classList.toggle('is-met', hasMalleable);

      return { hasConduct, hasLustre, hasMalleable };
    }

    function applyChoiceUI() {
      choiceBtns.forEach((btn) => {
        const val = btn.dataset.unknownChoice;
        const isSelected = val === selectedUnknown;
        btn.classList.toggle('is-selected', isSelected);
        btn.classList.toggle('is-correct', isSelected && val === 'B');
        btn.classList.toggle('is-incorrect', isSelected && val !== 'B');
      });
    }

    function persist(showFeedback = true) {
      const { hasConduct, hasLustre, hasMalleable } = updateChecklist();
      const reasoning = (textarea?.value || '').trim();
      const isChoiceRight = selectedUnknown === 'B';
      const hasReasoning = reasoning.length >= 20 && hasConduct && hasMalleable;
      const completed = isChoiceRight && hasReasoning;

      if (showFeedback && feedbackEl) {
        feedbackEl.classList.add('is-visible');
        if (!selectedUnknown) {
          feedbackEl.classList.remove('is-success');
          feedbackEl.classList.add('is-error');
          feedbackEl.textContent = 'Select Unknown A, B, or C first.';
        } else if (!isChoiceRight) {
          feedbackEl.classList.remove('is-success');
          feedbackEl.classList.add('is-error');
          feedbackEl.textContent = `✕ Unknown ${selectedUnknown} is shiny, but it cannot conduct electricity and breaks when bent. Look for the unknown that passes all three metal tests.`;
        } else if (!hasReasoning) {
          feedbackEl.classList.remove('is-error');
          feedbackEl.classList.add('is-success');
          feedbackEl.textContent =
            '✓ Unknown B is indeed the metal! Now write a short paragraph mentioning conductivity, lustre, and malleability to complete this task.';
        } else {
          feedbackEl.classList.remove('is-error');
          feedbackEl.classList.add('is-success');
          feedbackEl.textContent =
            '✓ Great scientific reasoning! Unknown B is the metal, and your explanation covers the key evidence.';
        }
      }

      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'detective',
          title: titleText,
          selectedUnknown,
          reasoning: textarea?.value || '',
          answerSummary: `Selected Unknown ${selectedUnknown || '?'} — ${reasoning || 'No explanation yet'}`,
          completed,
        },
        totalActivities
      );
    }

    choiceBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedUnknown = btn.dataset.unknownChoice || '';
        applyChoiceUI();
        persist(true);
      });
    });

    let timer = null;
    textarea?.addEventListener('input', () => {
      updateChecklist();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => persist(false), 220);
    });

    saveBtn?.addEventListener('click', () => persist(true));

    sampleBtn?.addEventListener('click', () => {
      if (!sampleBox) return;
      const hidden = sampleBox.hasAttribute('hidden');
      if (hidden) {
        sampleBox.removeAttribute('hidden');
        sampleBtn.textContent = 'Hide Model Explanation';
      } else {
        sampleBox.setAttribute('hidden', '');
        sampleBtn.textContent = 'Show Model Explanation';
      }
    });

    applyChoiceUI();
    updateChecklist();
    if (saved.selectedUnknown) {
      persist(false);
    }
  }


  function initMetalPoster(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const metalSelect = container.querySelector('#poster-metal-select');
    const useInput = container.querySelector('#poster-use-input');
    const propBtns = Array.from(container.querySelectorAll('[data-poster-prop]'));
    const prop1Input = container.querySelector('#poster-prop1-explain');
    const prop2Input = container.querySelector('#poster-prop2-explain');
    const deepInput = container.querySelector('#poster-deep-explain');
    const statusEl = container.querySelector('#poster-status');
    const hintBtn = container.querySelector('#poster-hint-toggle');
    const hintBox = container.querySelector('#poster-hint-box');
    const propLimitNote = container.querySelector('#poster-prop-limit-note');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Metal Poster Planner';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    let selectedProps = Array.isArray(saved.selectedProps) ? [...saved.selectedProps] : [];

    if (metalSelect && saved.metal) metalSelect.value = saved.metal;
    if (useInput && saved.use) useInput.value = saved.use;
    if (prop1Input && saved.prop1Explain) prop1Input.value = saved.prop1Explain;
    if (prop2Input && saved.prop2Explain) prop2Input.value = saved.prop2Explain;
    if (deepInput && saved.deepExplain) deepInput.value = saved.deepExplain;

    function syncPropButtons() {
      propBtns.forEach((btn) => {
        const prop = btn.dataset.posterProp;
        const active = selectedProps.includes(prop);
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (propLimitNote) {
        propLimitNote.textContent = `Selected (${selectedProps.length}/2): ${selectedProps.join(' & ') || 'Choose any 2 properties'}`;
      }
    }

    function savePoster() {
      const metal = metalSelect?.value || '';
      const use = (useInput?.value || '').trim();
      const prop1Explain = (prop1Input?.value || '').trim();
      const prop2Explain = (prop2Input?.value || '').trim();
      const deepExplain = (deepInput?.value || '').trim();

      const completed =
        Boolean(metal) &&
        use.length > 0 &&
        selectedProps.length === 2 &&
        prop1Explain.length > 0 &&
        prop2Explain.length > 0 &&
        deepExplain.length > 0;

      if (statusEl) {
        statusEl.textContent = completed
          ? '✓ Poster plan complete and auto-saved'
          : 'All fields auto-save locally';
      }

      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'metal-poster',
          title: titleText,
          metal,
          use,
          selectedProps,
          prop1Explain,
          prop2Explain,
          deepExplain,
          answerSummary: `${metal || 'No metal'} for ${use || 'unspecified use'} (${selectedProps.join(', ') || 'no properties'})`,
          completed,
        },
        totalActivities
      );
    }

    propBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const prop = btn.dataset.posterProp;
        if (selectedProps.includes(prop)) {
          selectedProps = selectedProps.filter((p) => p !== prop);
        } else {
          if (selectedProps.length >= 2) {
            selectedProps.shift();
          }
          selectedProps.push(prop);
        }
        syncPropButtons();
        savePoster();
      });
    });

    let timer = null;
    [metalSelect, useInput, prop1Input, prop2Input, deepInput].forEach((el) => {
      el?.addEventListener('input', () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(savePoster, 200);
      });
      el?.addEventListener('change', savePoster);
    });

    hintBtn?.addEventListener('click', () => {
      if (!hintBox) return;
      const hidden = hintBox.hasAttribute('hidden');
      if (hidden) {
        hintBox.removeAttribute('hidden');
        hintBtn.textContent = 'Hide Particle Explanation Hint';
      } else {
        hintBox.setAttribute('hidden', '');
        hintBtn.textContent = 'Show Particle Explanation Hint';
      }
    });

    syncPropButtons();
    if (saved.completed && statusEl) {
      statusEl.textContent = '✓ Poster plan complete and auto-saved';
    }
  }


  function initAtomLabeler(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const pins = Array.from(container.querySelectorAll('[data-atom-pin]'));
    const rows = Array.from(container.querySelectorAll('[data-hotspot-row]'));
    const selects = Array.from(container.querySelectorAll('[data-hotspot-select]'));
    const checkBtn = container.querySelector('[data-atom-check]');
    const resetBtn = container.querySelector('[data-atom-reset]');
    const detailEl = container.querySelector('[data-atom-detail]');
    const feedbackEl = container.querySelector('.activity-feedback');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Label the Atom';

    const PIN_HINTS = {
      '1': 'Pin 1 points to the tiny negatively charged particle orbiting outside the nucleus.',
      '2': 'Pin 2 points to an uncharged (neutral) nucleon packed inside the central core.',
      '3': 'Pin 3 brackets the dense central core made of both protons and neutrons.',
      '4': 'Pin 4 points to a positively charged nucleon inside the central core.',
      '5': 'Pin 5 points to the concentric circular energy ring where electrons move.',
    };

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    const values = { ...(saved.values || {}) };
    let activePin = '1';

    function setActivePin(pinId) {
      activePin = pinId;
      pins.forEach((p) => p.classList.toggle('is-active', p.dataset.atomPin === pinId));
      rows.forEach((r) => r.classList.toggle('is-active', r.dataset.hotspotRow === pinId));
      if (detailEl) {
        detailEl.textContent = PIN_HINTS[pinId] || '';
      }
    }

    function persist(completed) {
      const summary = selects
        .map((s) => `#${s.dataset.hotspotSelect}=${s.value || '?'}`)
        .join(', ');
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'atom-label',
          title: titleText,
          values,
          answerSummary: summary,
          completed: Boolean(completed),
        },
        totalActivities
      );
    }

    function evaluate(save) {
      let correct = 0;
      let answered = 0;

      selects.forEach((sel) => {
        const pinId = sel.dataset.hotspotSelect;
        const expected = sel.dataset.answer;
        const chosen = sel.value;
        values[pinId] = chosen;

        const row = rows.find((r) => r.dataset.hotspotRow === pinId);
        const pin = pins.find((p) => p.dataset.atomPin === pinId);
        row?.classList.remove('is-correct', 'is-incorrect');
        pin?.classList.remove('is-correct', 'is-incorrect');

        if (chosen) {
          answered += 1;
          const ok = chosen === expected;
          row?.classList.add(ok ? 'is-correct' : 'is-incorrect');
          pin?.classList.add(ok ? 'is-correct' : 'is-incorrect');
          if (ok) correct += 1;
        }
      });

      const allCorrect = answered === selects.length && correct === selects.length;
      if (feedbackEl) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allCorrect);
        feedbackEl.classList.toggle('is-error', !allCorrect);
        if (answered < selects.length) {
          feedbackEl.textContent = `Label all 5 parts (${answered}/5 selected) before checking.`;
        } else if (allCorrect) {
          feedbackEl.textContent = '✓ All 5 parts of the atom labeled accurately!';
        } else {
          feedbackEl.textContent = `✕ ${correct} of ${selects.length} correct. Click any red pin to read its hint and try again.`;
        }
      }

      if (save) persist(allCorrect);
    }

    pins.forEach((pin) => {
      pin.addEventListener('click', () => {
        const id = pin.dataset.atomPin;
        setActivePin(id);
        const sel = selects.find((s) => s.dataset.hotspotSelect === id);
        sel?.focus();
      });
    });

    selects.forEach((sel) => {
      const pinId = sel.dataset.hotspotSelect;
      if (typeof values[pinId] === 'string') {
        sel.value = values[pinId];
      }
      sel.addEventListener('focus', () => setActivePin(pinId));
      sel.addEventListener('change', () => {
        values[pinId] = sel.value;
        const row = rows.find((r) => r.dataset.hotspotRow === pinId);
        const pin = pins.find((p) => p.dataset.atomPin === pinId);
        row?.classList.remove('is-correct', 'is-incorrect');
        pin?.classList.remove('is-correct', 'is-incorrect');
        persist(false);
      });
    });

    checkBtn?.addEventListener('click', () => evaluate(true));
    resetBtn?.addEventListener('click', () => {
      selects.forEach((s) => {
        s.value = '';
        values[s.dataset.hotspotSelect] = '';
      });
      rows.forEach((r) => r.classList.remove('is-correct', 'is-incorrect'));
      pins.forEach((p) => p.classList.remove('is-correct', 'is-incorrect'));
      if (feedbackEl) {
        feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
        feedbackEl.textContent = '';
      }
      setActivePin('1');
      persist(false);
    });

    setActivePin(activePin);
    if (saved.completed) evaluate(false);
  }


  function initSubatomicTable(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const selects = Array.from(container.querySelectorAll('[data-sub-cell]'));
    const checkBtn = container.querySelector('[data-sub-check]');
    const resetBtn = container.querySelector('[data-sub-reset]');
    const feedbackEl = container.querySelector('.activity-feedback');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Subatomic Particles Table';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    const values = { ...(saved.values || {}) };

    function persist(completed) {
      const summary = selects.map((s) => `${s.dataset.subCell}=${s.value || '?'}`).join(', ');
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'subatomic-table',
          title: titleText,
          values,
          answerSummary: summary,
          completed: Boolean(completed),
        },
        totalActivities
      );
    }

    function evaluate(save) {
      let correct = 0;
      let answered = 0;

      selects.forEach((sel) => {
        const key = sel.dataset.subCell;
        const expected = sel.dataset.answer;
        const chosen = sel.value;
        values[key] = chosen;
        sel.classList.remove('is-correct', 'is-incorrect');

        if (chosen) {
          answered += 1;
          const ok = chosen === expected;
          sel.classList.add(ok ? 'is-correct' : 'is-incorrect');
          if (ok) correct += 1;
        }
      });

      const allCorrect = answered === selects.length && correct === selects.length;
      if (feedbackEl) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allCorrect);
        feedbackEl.classList.toggle('is-error', !allCorrect);
        if (answered < selects.length) {
          feedbackEl.textContent = `Complete all ${selects.length} cells (${answered}/${selects.length} filled) then check.`;
        } else if (allCorrect) {
          feedbackEl.textContent =
            '✓ Perfect! Protons (+1, 1 amu) and Neutrons (0, 1 amu) sit in the nucleus; Electrons (-1, ~1/1836 amu) orbit in shells.';
        } else {
          feedbackEl.textContent = `✕ ${correct} of ${selects.length} cells correct. Remember: protons and neutrons have ~1 amu mass in the nucleus, while electrons are tiny (~1/1836 amu) in shells.`;
        }
      }

      if (save) persist(allCorrect);
    }

    selects.forEach((sel) => {
      const key = sel.dataset.subCell;
      if (typeof values[key] === 'string') sel.value = values[key];
      sel.addEventListener('change', () => {
        values[key] = sel.value;
        sel.classList.remove('is-correct', 'is-incorrect');
        persist(false);
      });
    });

    checkBtn?.addEventListener('click', () => evaluate(true));
    resetBtn?.addEventListener('click', () => {
      selects.forEach((sel) => {
        sel.value = '';
        sel.classList.remove('is-correct', 'is-incorrect');
        values[sel.dataset.subCell] = '';
      });
      if (feedbackEl) {
        feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
        feedbackEl.textContent = '';
      }
      persist(false);
    });

    if (saved.completed) evaluate(false);
  }


  function initProblemSet(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const inputs = Array.from(container.querySelectorAll('[data-prob-id]'));
    const checkBtn = container.querySelector('[data-prob-check]');
    const revealBtn = container.querySelector('[data-prob-reveal]');
    const resetBtn = container.querySelector('[data-prob-reset]');
    const feedbackEl = container.querySelector('.activity-feedback');
    const workedNotes = Array.from(container.querySelectorAll('[data-worked-note]'));
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Problem Set';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    const values = { ...(saved.values || {}) };
    let solutionsRevealed = false;

    function normalize(str, mode) {
      const raw = String(str || '').trim().toLowerCase();
      if (mode === 'shells') {
        return raw.replace(/[\s.,;-]+/g, ',').replace(/^,|,$/g, '');
      }
      if (mode === 'charge') {
        return raw.replace(/\s+/g, '');
      }
      return raw.replace(/\s+/g, ' ');
    }

    function parseNumericAnswer(str) {
      const cleaned = String(str || '')
        .replace(/,/g, '')
        .replace(/\s*(?:mbq|kbq|bq|years?|yrs?|days?|d|hours?|hrs?|h|mins?|minutes?|secs?|s|nuclei|parents|daughters|g|mg|kg|%)\s*$/i, '')
        .trim();
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return Number.NaN;
      return Number.parseFloat(cleaned);
    }

    function isInputCorrect(input) {
      const mode = input.dataset.norm || 'text';
      const val = input.value;
      if (!val.trim()) return false;

      if (mode === 'number') {
        const parsed = parseNumericAnswer(val);
        const target = Number.parseFloat(input.dataset.answer || '');
        const tol = Number.parseFloat(input.dataset.tolerance || '0.01');
        return Number.isFinite(parsed) && Number.isFinite(target) && Math.abs(parsed - target) <= tol;
      }

      const accepted = (input.dataset.answer || '')
        .split('|')
        .map((a) => normalize(a, mode));
      return accepted.includes(normalize(val, mode));
    }

    function syncRevealButton() {
      if (!revealBtn) return;
      revealBtn.textContent = solutionsRevealed ? 'Hide Worked Solutions' : 'Show Worked Solutions';
      revealBtn.setAttribute('aria-pressed', solutionsRevealed ? 'true' : 'false');
    }

    function evaluate(save) {
      let correct = 0;
      let filled = 0;

      inputs.forEach((input) => {
        const id = input.dataset.probId;
        const val = input.value;
        values[id] = val;

        input.classList.remove('is-correct', 'is-incorrect');
        if (val.trim()) {
          filled += 1;
          const ok = isInputCorrect(input);
          input.classList.add(ok ? 'is-correct' : 'is-incorrect');
          if (ok) correct += 1;
        }
      });

      const allCorrect = filled === inputs.length && correct === inputs.length;
      if (filled > 0) {
        solutionsRevealed = true;
        workedNotes.forEach((note) => note.removeAttribute('hidden'));
        syncRevealButton();
      }

      if (feedbackEl) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allCorrect);
        feedbackEl.classList.toggle('is-error', !allCorrect);
        if (filled < inputs.length) {
          feedbackEl.textContent = `Fill in all ${inputs.length} fields (${filled}/${inputs.length} entered) then check.`;
        } else if (allCorrect) {
          feedbackEl.textContent = `✓ All ${inputs.length} calculations correct! Review the worked notes below.`;
        } else {
          feedbackEl.textContent = `✕ ${correct} of ${inputs.length} correct. Check any red boxes using the worked hints.`;
        }
      }

      if (save) {
        const summary = inputs.map((i) => `${i.dataset.probId}=${i.value.trim() || '?'}`).join(', ');
        setActivityResult(
          lessonId,
          activityId,
          {
            type: 'problem-set',
            title: titleText,
            values,
            answerSummary: summary,
            completed: allCorrect,
          },
          totalActivities
        );
      }
    }

    inputs.forEach((input) => {
      const id = input.dataset.probId;
      if (typeof values[id] === 'string') input.value = values[id];
      input.addEventListener('input', () => {
        input.classList.remove('is-correct', 'is-incorrect');
        values[id] = input.value;
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          evaluate(true);
        }
      });
    });

    checkBtn?.addEventListener('click', () => evaluate(true));

    revealBtn?.addEventListener('click', () => {
      solutionsRevealed = !solutionsRevealed;
      workedNotes.forEach((note) => {
        if (solutionsRevealed) note.removeAttribute('hidden');
        else note.setAttribute('hidden', '');
      });
      syncRevealButton();
    });

    resetBtn?.addEventListener('click', () => {
      inputs.forEach((input) => {
        input.value = '';
        input.classList.remove('is-correct', 'is-incorrect');
        values[input.dataset.probId] = '';
      });
      solutionsRevealed = false;
      workedNotes.forEach((note) => note.setAttribute('hidden', ''));
      syncRevealButton();
      if (feedbackEl) {
        feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
        feedbackEl.textContent = '';
      }
      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'problem-set',
          title: titleText,
          values,
          answerSummary: 'Reset',
          completed: false,
        },
        totalActivities
      );
    });

    syncRevealButton();
    if (saved.completed) evaluate(false);
  }


  function initRubricExplain(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const cards = Array.from(container.querySelectorAll('[data-rubric-card]'));
    const checkBtn = container.querySelector('[data-rubric-check]');
    const modelBtn = container.querySelector('[data-rubric-model-btn]');
    const feedbackEl = container.querySelector('.activity-feedback');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Written Explanations';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    const texts = { ...(saved.texts || {}) };
    let showingModels = false;

    function evaluateCard(card) {
      const textarea = card.querySelector('textarea');
      const text = (textarea?.value || '').toLowerCase();
      const checks = Array.from(card.querySelectorAll('[data-kw-pattern]'));
      let metCount = 0;

      checks.forEach((item) => {
        const pattern = new RegExp(item.dataset.kwPattern || '', 'i');
        const met = pattern.test(text);
        item.classList.toggle('is-met', met);
        if (met) metCount += 1;
      });

      return text.trim().length >= 25 && metCount === checks.length;
    }

    function persist(showFeedback) {
      let cardsMet = 0;
      cards.forEach((card) => {
        const id = card.dataset.rubricCard;
        const textarea = card.querySelector('textarea');
        texts[id] = textarea?.value || '';
        if (evaluateCard(card)) cardsMet += 1;
      });

      const allDone = cards.length > 0 && cardsMet === cards.length;
      if (showFeedback && feedbackEl) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allDone);
        feedbackEl.classList.toggle('is-error', !allDone);
        feedbackEl.textContent = allDone
          ? '✓ Both scientific explanations include all key force mechanisms!'
          : `${cardsMet} of ${cards.length} explanations complete. Include all listed rubric concepts in full sentences.`;
      }

      const summary = cards
        .map((c) => `${c.dataset.rubricCard}: ${(texts[c.dataset.rubricCard] || '').trim() || 'empty'}`)
        .join(' | ');

      setActivityResult(
        lessonId,
        activityId,
        {
          type: 'rubric-explain',
          title: titleText,
          texts,
          answerSummary: summary,
          completed: allDone,
        },
        totalActivities
      );
    }

    cards.forEach((card) => {
      const id = card.dataset.rubricCard;
      const textarea = card.querySelector('textarea');
      if (textarea && typeof texts[id] === 'string') {
        textarea.value = texts[id];
      }
      evaluateCard(card);
      let timer = null;
      textarea?.addEventListener('input', () => {
        evaluateCard(card);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => persist(false), 220);
      });
    });

    checkBtn?.addEventListener('click', () => persist(true));
    modelBtn?.addEventListener('click', () => {
      showingModels = !showingModels;
      modelBtn.textContent = showingModels ? 'Hide Model Answers' : 'Show Model Answers';
      cards.forEach((card) => {
        const box = card.querySelector('[data-rubric-model]');
        if (!box) return;
        if (showingModels) box.removeAttribute('hidden');
        else box.setAttribute('hidden', '');
      });
    });

    if (saved.completed) persist(false);
  }


  function initMultiQuiz(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const cards = Array.from(container.querySelectorAll('[data-q-id]'));
    const feedbackEl = container.querySelector('.activity-feedback');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Concept Check Quiz';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    const answers = { ...(saved.answers || {}) };

    function render(save = false) {
      let correctCount = 0;
      let answeredCount = 0;

      cards.forEach((card) => {
        const qId = card.dataset.qId;
        const correctVal = card.dataset.answer;
        const chosen = answers[qId];
        const opts = Array.from(card.querySelectorAll('[data-option]'));
        const noteEl = card.querySelector('[data-q-note]');

        if (chosen) answeredCount += 1;
        const isRight = chosen === correctVal;
        if (isRight) correctCount += 1;

        let chosenExp = '';
        opts.forEach((btn) => {
          const val = btn.dataset.option;
          const active = val === chosen;
          btn.classList.toggle('is-correct', active && isRight);
          btn.classList.toggle('is-incorrect', active && !isRight);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
          if (active) chosenExp = btn.dataset.explanation || '';
        });

        if (noteEl) {
          if (!chosen) {
            noteEl.textContent = '';
            noteEl.hidden = true;
          } else {
            noteEl.hidden = false;
            noteEl.textContent = `${isRight ? '✓' : '✕'} ${chosenExp}`;
            noteEl.style.color = isRight ? 'var(--success)' : 'var(--error)';
          }
        }
      });

      const allDone = cards.length > 0 && correctCount === cards.length;
      if (feedbackEl && answeredCount > 0) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allDone);
        feedbackEl.classList.toggle('is-error', !allDone);
        feedbackEl.textContent = allDone
          ? `✓ All ${cards.length} concept checks mastered!`
          : `${correctCount} of ${cards.length} correct so far.`;
      }

      if (save && lessonId && activityId) {
        setActivityResult(
          lessonId,
          activityId,
          {
            type: 'multi-quiz',
            title: titleText,
            answers,
            answerSummary: `${correctCount}/${cards.length} correct`,
            completed: allDone,
          },
          totalActivities
        );
      }
    }

    cards.forEach((card) => {
      const qId = card.dataset.qId;
      card.querySelectorAll('[data-option]').forEach((btn) => {
        btn.addEventListener('click', () => {
          answers[qId] = btn.dataset.option || '';
          render(true);
        });
      });
    });

    render(false);
  }


  function initTrendVisualizer(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const gridEl = container.querySelector('#trend-pt-grid');
    const modeBtns = Array.from(container.querySelectorAll('[data-trend-mode]'));
    const bannerEl = container.querySelector('[data-trend-banner]');
    const inspectorEl = container.querySelector('[data-trend-inspector]');
    const exploredBadge = container.querySelector('[data-trend-explored]');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Periodic Trend Visualizer';

    const MAIN_GROUP_MAP = { 1: 1, 2: 2, 13: 3, 14: 4, 15: 5, 16: 6, 17: 7, 18: 8 };
    const TREND_ELEMENTS = ELEMENTS.filter(
      (e) =>
        (e.number >= 1 && e.number <= 20) ||
        e.number === 35 ||
        e.number === 36 ||
        e.number === 37 ||
        e.number === 53 ||
        e.number === 54
    );

    const MODES = {
      mass: 'Atomic Mass increases steadily left-to-right across a Period and down every Group as atoms gain more protons and neutrons.',
      radius: 'Atomic Radius SHRINKS left-to-right across a Period (more protons pull the same shells tighter) and GROWS down a Group (new electron shells added).',
      electronegativity: 'Electronegativity (pull on bonding electrons) increases UP and RIGHT toward Fluorine (3.98). Noble Gases (Group 18) are excluded—their outer shells are already full.',
      reactivity: 'Reactivity splits by side: Group 1 Alkali Metals get MORE reactive going DOWN (outer electron is farther out & easier to lose); Group 17 Halogens get MORE reactive going UP (smaller atoms pull electrons harder).',
    };

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    let mode = MODES[saved.mode] ? saved.mode : 'radius';
    let selectedZ = Number.isInteger(saved.selectedZ) ? saved.selectedZ : 11;
    const visited = new Set(Array.isArray(saved.visited) ? saved.visited : ['radius']);

    function getHeatmapBg(en) {
      if (en == null) return '';
      const t = Math.min(1, Math.max(0, (en - 0.75) / (4.0 - 0.75)));
      const alpha = (0.1 + t * 0.52).toFixed(2);
      return `rgba(242, 92, 94, ${alpha})`;
    }

    function renderGrid() {
      if (!gridEl) return;
      gridEl.innerHTML = '';

      [1, 2, 13, 14, 15, 16, 17, 18].forEach((g) => {
        const head = document.createElement('div');
        head.className = 'trend-col-head';
        head.textContent = `G${g}`;
        gridEl.appendChild(head);
      });

      const lookup = new Map();
      TREND_ELEMENTS.forEach((el) => {
        const col = MAIN_GROUP_MAP[el.group];
        if (col) lookup.set(`${el.period}-${col}`, el);
      });

      for (let p = 1; p <= 5; p += 1) {
        for (let c = 1; c <= 8; c += 1) {
          const el = lookup.get(`${p}-${c}`);
          if (!el) {
            const spacer = document.createElement('div');
            spacer.style.gridRow = `${p + 1}`;
            spacer.style.gridColumn = `${c}`;
            gridEl.appendChild(spacer);
            continue;
          }

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `trend-pt-tile ${el.number === selectedZ ? 'is-selected' : ''}`;
          btn.style.gridRow = `${p + 1}`;
          btn.style.gridColumn = `${c}`;

          let midContent = '';
          let valText = '';

          if (mode === 'mass') {
            valText = `${el.mass} u`;
            const m = Number.parseFloat(el.mass) || 1;
            const tint = Math.min(0.42, 0.05 + (m / 132) * 0.35).toFixed(2);
            btn.style.backgroundColor = `rgba(15, 23, 42, ${tint})`;
            if (m > 70) btn.style.color = '#FFFFFF';
          } else if (mode === 'radius') {
            const rPx = Math.max(8, Math.min(28, Math.round((el.radiusPm / 265) * 28)));
            midContent = `<div class="trend-radius-dot" style="width:${rPx}px; height:${rPx}px;"></div>`;
            valText = `${el.radiusPm} pm`;
          } else if (mode === 'electronegativity') {
            if (el.group === 18) {
              btn.classList.add('is-muted');
              valText = 'Full shell';
            } else {
              btn.style.backgroundColor = getHeatmapBg(el.electronegativity);
              valText = el.electronegativity != null ? el.electronegativity.toFixed(2) : '—';
            }
          } else if (mode === 'reactivity') {
            if (el.group === 1 && el.period >= 2) {
              const ranks = { 2: 'Reactive', 3: 'More', 4: 'Very', 5: 'Violent ↓' };
              btn.style.backgroundColor = 'rgba(242, 92, 94, 0.16)';
              btn.style.borderColor = '#C93336';
              valText = ranks[el.period] || '';
            } else if (el.group === 17) {
              const ranks = { 2: 'Most ↑', 3: 'Very', 4: 'Moderate', 5: 'Less' };
              btn.style.backgroundColor = 'rgba(2, 132, 199, 0.14)';
              btn.style.borderColor = '#0284C7';
              valText = ranks[el.period] || '';
            } else if (el.group === 18) {
              btn.classList.add('is-muted');
              valText = 'Unreactive';
            } else {
              valText = el.simpleLabel;
            }
          }

          btn.innerHTML = `
            <div class="trend-tile-top"><span>${el.number}</span><span>P${el.period}</span></div>
            ${midContent || `<span class="trend-tile-sym">${el.symbol}</span>`}
            <span class="trend-tile-val">${midContent ? `${el.symbol} · ${valText}` : valText}</span>
          `;

          btn.addEventListener('click', () => {
            selectedZ = el.number;
            renderGrid();
            renderInspector();
          });

          gridEl.appendChild(btn);
        }
      }
    }

    function renderInspector() {
      if (!inspectorEl) return;
      const el = TREND_ELEMENTS.find((item) => item.number === selectedZ) || TREND_ELEMENTS[0];
      const shellsStr = el.shells ? el.shells.join(', ') : '—';
      const enStr =
        el.group === 18
          ? 'Excluded (full outer shell)'
          : el.electronegativity != null
            ? `${el.electronegativity.toFixed(2)} (Pauling)`
            : '—';

      inspectorEl.innerHTML = `
        <div style="display:flex; align-items:baseline; justify-content:space-between; gap:8px;">
          <h3 style="font-size:1.15rem;">${escapeHtml(el.name)} (${el.symbol})</h3>
          <span class="tabular-nums" style="font-size:0.8125rem; color:var(--accent-accessible); font-weight:700;">Z = ${el.number}</span>
        </div>
        <div class="sea-readout-grid">
          <div class="sea-stat-box">
            <span class="sea-stat-label">Position</span>
            <span class="sea-stat-val">Group ${el.group} · Period ${el.period}</span>
          </div>
          <div class="sea-stat-box">
            <span class="sea-stat-label">Electron Shells</span>
            <span class="sea-stat-val">${shellsStr}</span>
          </div>
          <div class="sea-stat-box">
            <span class="sea-stat-label">Atomic Radius</span>
            <span class="sea-stat-val">${el.radiusPm} pm</span>
          </div>
          <div class="sea-stat-box">
            <span class="sea-stat-label">Electronegativity</span>
            <span class="sea-stat-val">${enStr}</span>
          </div>
        </div>
        <p style="font-size:0.85rem; color:var(--text-body); margin:0;">
          <strong>Atomic Mass:</strong> ${escapeHtml(el.mass)} amu · ${escapeHtml(el.fact)}
        </p>
      `;
    }

    function renderAll(save = false) {
      modeBtns.forEach((btn) => {
        const active = btn.dataset.trendMode === mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (bannerEl) bannerEl.textContent = MODES[mode];
      if (exploredBadge) exploredBadge.textContent = `Overlays viewed: ${visited.size} / 4`;
      renderGrid();
      renderInspector();

      if (save && lessonId && activityId) {
        setActivityResult(
          lessonId,
          activityId,
          {
            type: 'trend-visualizer',
            title: titleText,
            mode,
            selectedZ,
            visited: Array.from(visited),
            answerSummary: `${visited.size}/4 trend overlays viewed`,
            completed: visited.size >= 4,
          },
          totalActivities
        );
      }
    }

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.trendMode;
        if (!MODES[nextMode]) return;
        mode = nextMode;
        visited.add(nextMode);
        renderAll(true);
      });
    });

    renderAll(false);
  }


  function initTrendChallenge(container, lessonId, totalActivities) {
    const activityId = container.dataset.activityId;
    const pairCards = Array.from(container.querySelectorAll('[data-pair-id]'));
    const puzzleCards = Array.from(container.querySelectorAll('[data-puzzle-id]'));
    const checkBtn = container.querySelector('[data-trend-check]');
    const resetBtn = container.querySelector('[data-trend-reset]');
    const feedbackEl = container.querySelector('.activity-feedback');
    const titleText =
      container.querySelector('.activity-title')?.textContent?.trim() || 'Trend Predictor Challenge';

    const saved = getLessonState(lessonId).activities?.[activityId] || {};
    const pairChoices = { ...(saved.pairChoices || {}) };
    const puzzleInputs = { ...(saved.puzzleInputs || {}) };

    function syncUI() {
      pairCards.forEach((card) => {
        const id = card.dataset.pairId;
        const chosen = pairChoices[id];
        card.querySelectorAll('[data-pair-choice]').forEach((btn) => {
          const active = btn.dataset.pairChoice === chosen;
          btn.classList.toggle('is-selected', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      });

      puzzleCards.forEach((card) => {
        const pId = card.dataset.puzzleId;
        const savedP = puzzleInputs[pId] || {};
        card.querySelectorAll('[data-puzzle-field]').forEach((input) => {
          const fKey = input.dataset.puzzleField;
          if (typeof savedP[fKey] === 'string') {
            input.value = savedP[fKey];
          }
        });
      });
    }

    function evaluate(save = true) {
      let correctCount = 0;
      let totalChecks = 0;

      pairCards.forEach((card) => {
        totalChecks += 1;
        const id = card.dataset.pairId;
        const ans = card.dataset.answer;
        const chosen = pairChoices[id];
        const ok = chosen === ans;
        if (ok) correctCount += 1;
        card.querySelectorAll('[data-pair-choice]').forEach((btn) => {
          const active = btn.dataset.pairChoice === chosen;
          btn.classList.toggle('is-correct', active && ok);
          btn.classList.toggle('is-incorrect', active && !ok);
        });
      });

      puzzleCards.forEach((card) => {
        const pId = card.dataset.puzzleId;
        puzzleInputs[pId] = puzzleInputs[pId] || {};
        card.querySelectorAll('[data-puzzle-field]').forEach((input) => {
          totalChecks += 1;
          const fKey = input.dataset.puzzleField;
          const val = input.value.trim().replace(/\s+/g, '');
          puzzleInputs[pId][fKey] = input.value;
          const expected = (input.dataset.answer || '').trim();
          const ok = val.toLowerCase() === expected.toLowerCase();
          input.classList.toggle('is-correct', ok);
          input.classList.toggle('is-incorrect', !ok);
          if (ok) correctCount += 1;
        });
      });

      const allDone = totalChecks > 0 && correctCount === totalChecks;
      if (feedbackEl) {
        feedbackEl.classList.add('is-visible');
        feedbackEl.classList.toggle('is-success', allDone);
        feedbackEl.classList.toggle('is-error', !allDone);
        feedbackEl.innerHTML = allDone
          ? `✓ Perfect! All ${totalChecks} periodic trend predictions verified.`
          : `${correctCount} of ${totalChecks} predictions correct. Check red fields using Group = valence e<sup>−</sup> and Period = shells.`;
      }

      if (save && lessonId && activityId) {
        setActivityResult(
          lessonId,
          activityId,
          {
            type: 'trend-challenge',
            title: titleText,
            pairChoices,
            puzzleInputs,
            answerSummary: `${correctCount}/${totalChecks} trend checks solved`,
            completed: allDone,
          },
          totalActivities
        );
      }
    }

    pairCards.forEach((card) => {
      const id = card.dataset.pairId;
      card.querySelectorAll('[data-pair-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pairChoices[id] = btn.dataset.pairChoice || '';
          card.querySelectorAll('[data-pair-choice]').forEach((b) => {
            b.classList.remove('is-correct', 'is-incorrect');
          });
          syncUI();
        });
      });
    });

    checkBtn?.addEventListener('click', () => evaluate(true));

    resetBtn?.addEventListener('click', () => {
      Object.keys(pairChoices).forEach((k) => delete pairChoices[k]);
      Object.keys(puzzleInputs).forEach((k) => delete puzzleInputs[k]);
      pairCards.forEach((c) => {
        c.querySelectorAll('[data-pair-choice]').forEach((b) =>
          b.classList.remove('is-selected', 'is-correct', 'is-incorrect')
        );
      });
      puzzleCards.forEach((c) => {
        c.querySelectorAll('[data-puzzle-field]').forEach((inp) => {
          inp.value = '';
          inp.classList.remove('is-correct', 'is-incorrect');
        });
      });
      if (feedbackEl) {
        feedbackEl.classList.remove('is-visible', 'is-success', 'is-error');
        feedbackEl.textContent = '';
      }
      if (lessonId && activityId) {
        setActivityResult(
          lessonId,
          activityId,
          {
            type: 'trend-challenge',
            title: titleText,
            pairChoices: {},
            puzzleInputs: {},
            answerSummary: 'Reset',
            completed: false,
          },
          totalActivities
        );
      }
    });

    syncUI();
    if (saved.completed) evaluate(false);
  }

  return {
    'classify': initClassify,
    'table': initEditableTable,
    'particle-match': initParticleMatch,
    'symbol-speller': initSymbolSpeller,
    'symbol-quiz': initQuickCheckGrid,
    'pt-class-map': initPtClassMap,
    'detective': initDetective,
    'metal-poster': initMetalPoster,
    'atom-label': initAtomLabeler,
    'subatomic-table': initSubatomicTable,
    'problem-set': initProblemSet,
    'rubric-explain': initRubricExplain,
    'multi-quiz': initMultiQuiz,
    'trend-visualizer': initTrendVisualizer,
    'trend-challenge': initTrendChallenge,
  };
}
