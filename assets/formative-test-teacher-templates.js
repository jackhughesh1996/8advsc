import { toDateValue, formatMelbourneDateTime } from './pilot-time.js';
import {
  DEFAULT_ADAPTIVE_CONFIG,
  DEFAULT_RUBRIC_LEVELS,
  PARAMETRIC_TEMPLATE_CATALOG,
  createLessons1To4AdaptiveSampleDraft,
} from './adaptive-engine.js';
import {
  isTestEndedByClock,
  formatObservedAwayDuration,
} from './formative-test-service.js';

export const STALE_HEARTBEAT_MS = 45_000;

export function makeBlankQuestion(type = 'mcq', order = 1) {
  return {
    id: `q${order}_${Math.random().toString(36).slice(2, 7)}`,
    order,
    type,
    prompt: '',
    maxMarks: 1,
    parts: [],
    options: type === 'mcq' ? ['Option A', 'Option B'] : [],
    correctOptionIndex: 0,
    markingGuide: '',
  };
}

export function makeBlankAdaptiveItem(kind = 'static_mcq', order = 1, defaultSkillId = 'skill-1') {
  const base = {
    itemId: `ad_${order}_${Math.random().toString(36).slice(2, 6)}`,
    skillId: defaultSkillId,
    tier: kind === 'written_synthesis' ? 3 : 1,
    kind,
  };
  if (kind === 'parametric_mcq' || kind === 'parametric_structured') {
    const first = PARAMETRIC_TEMPLATE_CATALOG[0];
    return {
      ...base,
      templateKey: first.key,
    };
  }
  if (kind === 'written_synthesis') {
    return {
      ...base,
      maxMarks: 2,
      parts: [],
      prompt: '',
      markingGuide: '',
    };
  }
  return {
    ...base,
    prompt: '',
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    correctOptionIndex: 0,
    optionMisconceptions: [null, null, null, null],
    shuffleOptions: true,
  };
}

export function makeDefaultDraft(mode = 'fixed') {
  const sampleAdaptive = createLessons1To4AdaptiveSampleDraft();
  return {
    mode,
    title: '',
    durationMinutes: mode === 'adaptive' ? 10 : 5,
    questions: [makeBlankQuestion('mcq', 1)],
    adaptiveConfig: { ...DEFAULT_ADAPTIVE_CONFIG },
    rubricLevels: DEFAULT_RUBRIC_LEVELS.map((l) => ({ ...l })),
    microSkills: [
      { skillId: 'skill-1', lessonRef: 'Lesson 1', label: 'Core skill 1', minChecks: 1 },
    ],
    misconceptions: { ...sampleAdaptive.misconceptions },
    items: [makeBlankAdaptiveItem('static_mcq', 1, 'skill-1')],
  };
}

export function makeLessons1To4SampleDraft() {
  const base = makeDefaultDraft('fixed');
  return {
    ...base,
    mode: 'fixed',
    title: 'Lessons 1–4 Check: Elements, Atoms, Origins & Radiation (Sample)',
    durationMinutes: 10,
    questions: [
      {
        id: 'l1_mix',
        order: 1,
        type: 'mcq',
        prompt: 'Lesson 1 · Which statement best describes a container holding both O₂ molecules and H₂O molecules with no chemical bonds between them?',
        maxMarks: 1,
        options: [
          'A pure element made of oxygen and hydrogen atoms',
          'A pure compound because H₂O contains bonded atoms',
          'A mixture of two different molecular substances',
          'A metallic lattice of oxygen and hydrogen',
        ],
        correctOptionIndex: 2,
        markingGuide: '',
      },
      {
        id: 'l1_sym',
        order: 2,
        type: 'mcq',
        prompt: 'Lesson 1 · Which chemical symbol correctly represents the element potassium (from its Latin name kalium)?',
        maxMarks: 1,
        options: ['P', 'K', 'Po', 'Pt'],
        correctOptionIndex: 1,
        markingGuide: '',
      },
      {
        id: 'l2_shells',
        order: 3,
        type: 'mcq',
        prompt: 'Lesson 2 · A neutral calcium atom has atomic number Z = 20. Using the shell-filling pattern for the first 20 elements, what is its electron arrangement?',
        maxMarks: 1,
        options: ['2, 8, 10', '2, 8, 8, 2', '2, 8, 9, 1', '2, 10, 8'],
        correctOptionIndex: 1,
        markingGuide: '',
      },
      {
        id: 'l2_forces_ion',
        order: 4,
        type: 'written',
        prompt: 'Lesson 2 · Explain why an atomic nucleus does not fly apart even though protons repel one another, and state the net charge of a fluoride ion with 9 protons and 10 electrons.',
        maxMarks: 2,
        options: [],
        correctOptionIndex: 0,
        markingGuide:
          '1 mark: Strong nuclear force (aided by neutrons) overcomes electrostatic repulsion between protons over short nuclear distances. 1 mark: Net charge = 9 − 10 = −1 (1−).',
      },
      {
        id: 'l3_iron',
        order: 5,
        type: 'mcq',
        prompt: 'Lesson 3 · Why are elements heavier than iron (Z > 26) much rarer in the Universe than lighter, even-atomic-number elements such as carbon and oxygen?',
        maxMarks: 1,
        options: [
          'Iron atoms cannot react with oxygen in Earth’s crust',
          'Stellar core fusion stops releasing energy at iron, so heavier elements require supernova or neutron-star collision events',
          'Hydrogen and helium formed after iron during Big Bang cooling',
          'Earth’s core fuses silicon directly into uranium',
        ],
        correctOptionIndex: 1,
        markingGuide: '',
      },
      {
        id: 'l3_abundance',
        order: 6,
        type: 'written',
        prompt: 'Lesson 3 · Compare the most abundant elements in the Universe with those in Earth’s crust, and give one reason why they differ.',
        maxMarks: 2,
        options: [],
        correctOptionIndex: 0,
        markingGuide:
          '1 mark: Universe is mostly hydrogen (~75%) and helium (~25%), whereas Earth’s crust is dominated by heavier elements such as oxygen, silicon, aluminium, and iron. 1 mark: Earth’s gravity was too weak to hold light H/He gas (or solar heating/rocky differentiation concentrated silicate and oxide minerals in the crust).',
      },
      {
        id: 'l4_alpha',
        order: 7,
        type: 'mcq',
        prompt: 'Lesson 4 · When Uranium-238 (A = 238, Z = 92) undergoes alpha (α) decay by emitting a helium-4 nucleus (A = 4, Z = 2), what are the mass number A and atomic number Z of the daughter nucleus?',
        maxMarks: 1,
        options: [
          'A = 234, Z = 90 (Thorium-234)',
          'A = 238, Z = 93 (Neptunium-238)',
          'A = 234, Z = 92 (Uranium-234)',
          'A = 236, Z = 90 (Thorium-236)',
        ],
        correctOptionIndex: 0,
        markingGuide: '',
      },
      {
        id: 'l4_tissue',
        order: 8,
        type: 'written',
        prompt: 'Lesson 4 · A sheet of paper stops alpha particles outside the body while gamma rays pass through. Answer parts (a)–(c) about radiation hazards:',
        maxMarks: 3,
        parts: [
          {
            label: 'a',
            prompt: 'Explain why an external alpha source is much less hazardous outside the body than an external gamma source.',
            maxMarks: 1,
            markingGuide: 'External alpha particles are stopped by air or the dead outer layer of skin, whereas gamma rays penetrate into tissues.',
          },
          {
            label: 'b',
            prompt: 'Explain why inhaling alpha-emitting dust removes this protection.',
            maxMarks: 1,
            markingGuide: 'When inhaled, the alpha-emitting source sits directly next to unprotected living cells inside the lungs.',
          },
          {
            label: 'c',
            prompt: 'Explain why alpha radiation causes severe biological damage once inside the lungs.',
            maxMarks: 1,
            markingGuide: 'Alpha particles are strongly ionising and deposit concentrated energy over a short range, increasing DNA damage.',
          },
        ],
        options: [],
        correctOptionIndex: 0,
        markingGuide:
          '1 mark: (a) External alpha stopped by air/dead outer skin while gamma penetrates. 1 mark: (b) Inhaled source sits directly next to living lung cells. 1 mark: (c) Strongly ionising alpha deposits concentrated energy over a short range, damaging DNA.',
      },
    ],
  };
}

export function makeAdaptiveL1To4Draft() {
  const base = makeDefaultDraft('adaptive');
  const sample = createLessons1To4AdaptiveSampleDraft();
  return {
    ...base,
    ...sample,
    mode: 'adaptive',
  };
}

export function statusBadgeMeta(test, serverNowMs) {
  if (!test) return { label: 'Draft', cls: '' };
  if (test.status === 'released' || test.resultsReleased) {
    return { label: 'Results released', cls: 'pilot-badge-public' };
  }
  if (test.status === 'ended' || isTestEndedByClock(test, serverNowMs)) {
    return { label: 'Ended', cls: 'pilot-badge-withdrawn' };
  }
  if (test.status === 'live') {
    return { label: 'Live', cls: 'pilot-badge-private' };
  }
  if (test.status === 'waiting') {
    return { label: 'Waiting room open', cls: 'pilot-badge-warn' };
  }
  return { label: 'Draft', cls: '' };
}

export function formatAdaptiveRosterSummary(attempt, test) {
  const adaptive = attempt?.adaptive;
  if (!adaptive) return 'Waiting to draw first question';
  const hist = Array.isArray(adaptive.turnHistory) ? adaptive.turnHistory : [];
  const tier = adaptive.currentTier || 1;
  const skillCount = new Set(hist.map((t) => t.skillId).filter(Boolean)).size;
  const correctCount = hist.filter((t) => t.isCorrect === true).length;
  const autoCount = hist.filter((t) => t.isAutoMarked !== false && t.kind !== 'written_synthesis').length;
  const label = adaptive.summary?.rubricLabel
    ? `${adaptive.summary.rubricLabel}`
    : `Tier ${tier}`;
  const writtenCount = hist.filter((t) => t.kind === 'written_synthesis').length;
  const extraWritten = writtenCount > 0 ? ` · ${writtenCount} written` : '';
  const totalSkills = test?.adaptiveConfig ? '' : '';
  return `${label} · ${correctCount}/${autoCount} checks · ${skillCount} skills${extraWritten}${totalSkills}`;
}

export function formatRosterStudentRow(member, attempt, test, serverNowMs) {
  const status = test?.status;
  const expired = isTestEndedByClock(test, serverNowMs);
  const isAdaptive = test?.mode === 'adaptive';

  if (!attempt) {
    return {
      statusLabel: 'No recorded activity',
      statusCls: '',
      tabLabel: '—',
      tabNote: 'No check-in or attempt recorded',
      adaptiveProgress: isAdaptive ? 'No recorded activity' : '',
    };
  }

  if (attempt.status === 'waiting') {
    if (status === 'waiting') {
      return {
        statusLabel: 'Waiting',
        statusCls: 'pilot-badge-warn',
        tabLabel: 'Waiting room',
        tabNote: 'Ready for Start',
        adaptiveProgress: isAdaptive ? 'In waiting room' : '',
      };
    }
    return {
      statusLabel: expired ? 'No attempt submitted' : 'Waiting (not started)',
      statusCls: '',
      tabLabel: '0 departures',
      tabNote: 'Entered waiting room only',
      adaptiveProgress: isAdaptive ? 'Did not start' : '',
    };
  }

  const count = Number(attempt.tabHiddenCount || 0);
  const awayText = formatObservedAwayDuration(attempt.tabHiddenMs || 0);
  const departureWord = count === 1 ? 'departure' : 'departures';
  const lastSeenMs = toDateValue(attempt.lastSeenAt)?.getTime() ?? 0;
  const isStale = !lastSeenMs || serverNowMs - lastSeenMs > STALE_HEARTBEAT_MS;
  const adaptiveProgress = isAdaptive ? formatAdaptiveRosterSummary(attempt, test) : '';

  if (attempt.status === 'submitted') {
    const tabLabel =
      attempt.visibilityStatus === 'unknown'
        ? `${count} ${departureWord} · Unknown`
        : `${count} ${departureWord} · ${awayText} away`;
    return {
      statusLabel: 'Submitted',
      statusCls: 'pilot-badge-public',
      tabLabel,
      tabNote: attempt.submittedAt ? `Submitted ${formatMelbourneDateTime(attempt.submittedAt)}` : 'Submitted',
      adaptiveProgress,
    };
  }

  if (expired || status === 'ended' || status === 'released') {
    return {
      statusLabel: 'Locked (not submitted)',
      statusCls: 'pilot-badge-withdrawn',
      tabLabel:
        attempt.visibilityStatus === 'unknown' || isStale
          ? `${count} ${departureWord} · Unknown`
          : `${count} ${departureWord} · ${awayText} away`,
      tabNote: 'Ended before explicit submission; saved answers preserved',
      adaptiveProgress,
    };
  }

  if (attempt.visibilityStatus === 'unknown' || isStale) {
    return {
      statusLabel: 'Taking test',
      statusCls: 'pilot-badge-private',
      tabLabel: 'Unknown',
      tabNote: lastSeenMs
        ? `Connection unconfirmed (last seen ${formatObservedAwayDuration(serverNowMs - lastSeenMs)} ago)`
        : 'Connection unconfirmed',
      adaptiveProgress,
    };
  }

  if (attempt.visibilityStatus === 'hidden') {
    return {
      statusLabel: 'Taking test',
      statusCls: 'pilot-badge-private',
      tabLabel: `${count} ${departureWord} · Away now (${awayText} prior)`,
      tabNote: 'Tab currently hidden',
      adaptiveProgress,
    };
  }

  return {
    statusLabel: 'Taking test',
    statusCls: 'pilot-badge-private',
    tabLabel: `${count} ${departureWord} · ${awayText} away`,
    tabNote: 'Active in test tab',
    adaptiveProgress,
  };
}
