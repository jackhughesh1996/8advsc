const items = [
  {
    name: 'chlorine',
    expected: 'Cl',
    hint: 'Use one capital letter followed by a lowercase letter for chlorine.',
  },
  {
    name: 'carbon-dioxide',
    expected: 'CO2',
    hint: 'Use C for carbon and O for oxygen. Put the subscript 2 after oxygen.',
  },
  {
    name: 'magnesium-chloride',
    expected: 'MgCl2',
    hint: 'Use two Cl⁻ ions to balance the +2 charge on one Mg²⁺ ion.',
  },
];

function normaliseFormula(value) {
  return value.trim().replace(/[₀-₉]/g, (subscript) => '₀₁₂₃₄₅₆₇₈₉'.indexOf(subscript));
}

export function initFormulaFixer(container, lessonId, totalActivities, { getLessonState, setActivityResult }) {
  const form = container.querySelector('[data-formula-form]');
  const status = form.querySelector('[data-formula-status]');
  const activityId = container.dataset.activityId;
  const saved = getLessonState(lessonId).activities?.[activityId];
  const fields = items.map((item) => ({
    ...item,
    input: form.elements.namedItem(item.name),
    feedback: form.querySelector(`#feedback-${item.name}`),
  }));

  function check(announce) {
    let correct = 0;
    fields.forEach(({ input, feedback, expected, hint }) => {
      const match = normaliseFormula(input.value) === expected;
      input.setAttribute('aria-invalid', String(!match));
      feedback.textContent = match ? 'Correct.' : hint;
      if (match) correct += 1;
    });
    status.textContent = `${correct} of ${fields.length} correct.`;
    if (announce && correct < fields.length) {
      form.querySelector('input[aria-invalid="true"]').focus();
    }
    return correct === fields.length;
  }

  function save(checked, completed = false) {
    const answers = Object.fromEntries(fields.map(({ name, input }) => [name, input.value]));
    setActivityResult(lessonId, activityId, {
      completed,
      checked,
      answers,
      title: 'Formula Fixer',
      answerSummary: status.textContent || 'Answers in progress',
    }, totalActivities);
  }

  fields.forEach(({ name, input }) => {
    input.value = saved?.answers?.[name] || '';
  });
  if (saved?.checked) check(false);

  form.addEventListener('input', () => {
    fields.forEach(({ feedback, input }) => {
      input.removeAttribute('aria-invalid');
      feedback.textContent = '';
    });
    status.textContent = '';
    save(false);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    save(true, check(true));
  });
}
