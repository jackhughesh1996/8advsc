// @ts-check

/**
 * South Oakleigh College Mid-Semester Report 5x5 criteria & levels,
 * plus deterministic observation-to-report rollup and comment draft utilities.
 */

export const SOC_REPORT_LEVELS = [
  { level: 1, label: 'Needs Attention', shortLabel: '1 · Needs Attn', badge: '1' },
  { level: 2, label: 'Acceptable', shortLabel: '2 · Acceptable', badge: '2' },
  { level: 3, label: 'Good', shortLabel: '3 · Good', badge: '3' },
  { level: 4, label: 'Very Good', shortLabel: '4 · Very Good', badge: '4' },
  { level: 5, label: 'Excellent', shortLabel: '5 · Excellent', badge: '5' },
];

export const SOC_REPORT_CRITERIA = [
  {
    key: 'highExpectations',
    label: 'High Expectations',
    shortLabel: 'High Exp.',
    descriptors: {
      1: 'Rarely attempts tasks; gives up quickly; work is incomplete.',
      2: 'Attempts all tasks, shows willingness to improve.',
      3: 'Completes tasks with steady effort; asks questions to extend understanding.',
      4: 'Perseveres with work, learns from mistakes and revises work when needed.',
      5: 'Consistently strives for personal best; applies feedback to improve.',
    },
  },
  {
    key: 'respect',
    label: 'Respect',
    shortLabel: 'Respect',
    descriptors: {
      1: 'May interrupt others; does not always follow classroom norms.',
      2: 'Generally follows instructions but may need minor redirections to stay on task.',
      3: 'Shows respect to peers and teachers.',
      4: 'Listens actively, uses respectful language, and contributes positively.',
      5: 'Consistently models respectful behaviour and supports a positive classroom culture.',
    },
  },
  {
    key: 'responsibility',
    label: 'Responsibility',
    shortLabel: 'Resp.',
    descriptors: {
      1: 'Often unprepared; is learning to organise both their time and/or materials.',
      2: 'Manages materials and deadlines with some support.',
      3: 'Usually prepared, organised, and manages time effectively.',
      4: 'Always prepared, organised, and self-manages learning independently.',
      5: 'Takes full ownership of learning; always prepared and meets deadlines independently.',
    },
  },
  {
    key: 'resilience',
    label: 'Resilience',
    shortLabel: 'Resilience',
    descriptors: {
      1: 'Gives up easily when faced with challenges; avoids difficult tasks.',
      2: 'Attempts challenges with support.',
      3: 'Tries to problem-solve with some assistance.',
      4: 'Persists through challenges and uses strategies to work through difficulties.',
      5: 'Embraces challenges, shows strong perseverance, and seeks strategies independently.',
    },
  },
  {
    key: 'teamwork',
    label: 'Teamwork',
    shortLabel: 'Teamwork',
    descriptors: {
      1: 'Working on their ability to work with others; may need redirection and support.',
      2: 'Participates in group work with occasional reminders.',
      3: 'Contributes positively when working in groups or teams.',
      4: 'Contributes positively, listens to others, and helps the group succeed.',
      5: 'Leads by example, supports group members, and enhances team success.',
    },
  },
];

export const REPORT_PERIODS = [
  { id: 't1', label: 'Term 1' },
  { id: 'sem1', label: 'Semester 1 (Mid-Semester Report)' },
  { id: 't3', label: 'Term 3' },
  { id: 'sem2', label: 'Semester 2 (End-of-Year Report)' },
  { id: 'year', label: 'Full Year' },
];

export const VALID_REPORT_PERIOD_IDS = REPORT_PERIODS.map((p) => p.id);

/**
 * Clamp/parse a rating value in 1..5, or return null if invalid.
 * @param {unknown} val
 * @returns {1 | 2 | 3 | 4 | 5 | null}
 */
export function normalizeReportLevel(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number.parseInt(String(val), 10);
  if (n >= 1 && n <= 5) return /** @type {1 | 2 | 3 | 4 | 5} */ (n);
  return null;
}

/**
 * Lookup level metadata (1..5).
 * @param {number | null | undefined} level
 */
export function getReportLevelMeta(level) {
  const n = normalizeReportLevel(level);
  if (!n) return null;
  return SOC_REPORT_LEVELS.find((l) => l.level === n) || null;
}

/**
 * Lookup exact SOC rubric descriptor text for a criterion + level.
 * @param {string} criterionKey
 * @param {number} level
 * @returns {string}
 */
export function getRubricDescriptor(criterionKey, level) {
  const crit = SOC_REPORT_CRITERIA.find((c) => c.key === criterionKey);
  const n = normalizeReportLevel(level) || 3;
  return crit?.descriptors?.[n] || '';
}

/**
 * Sanitize an arbitrary slotKey (e.g. "2027-02-01__a-mon-p5") into a Firestore-safe doc ID
 * matching ^[a-zA-Z0-9_-]+$ with max length 64.
 * @param {string} slotKey
 * @returns {string}
 */
export function sanitizeLessonLogId(slotKey) {
  const clean = String(slotKey || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!clean) return 'log-entry';
  if (clean.length <= 64) return clean;
  // Preserve prefix + deterministic short tail hash if ever > 64 chars
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = ((hash * 31) + clean.charCodeAt(i)) >>> 0;
  }
  const suffix = `_${hash.toString(36).slice(0, 6)}`;
  return `${clean.slice(0, 64 - suffix.length)}${suffix}`;
}

/**
 * Determine whether a dated lesson log belongs to the chosen reporting period.
 * Includes prior-year Step-Up logs (e.g. Nov/Dec 2026) in t1, sem1, and year.
 * @param {any} log
 * @param {string} periodId
 * @param {Array<{ id: string, startDate: string, endDate: string }>} [terms]
 * @returns {boolean}
 */
export function logMatchesReportPeriod(log, periodId, terms = []) {
  const date = String(log?.date || '').trim();
  const termId = String(log?.termId || '').trim();
  if (!periodId || periodId === 'year') return true;

  const t1 = terms.find((t) => t.id === 't1') || null;
  const t2 = terms.find((t) => t.id === 't2') || null;
  const t3 = terms.find((t) => t.id === 't3') || null;
  const t4 = terms.find((t) => t.id === 't4') || null;
  const isPriorStepUp = Boolean(t1?.startDate && date && date < t1.startDate);

  if (periodId === 't1') {
    if (isPriorStepUp || termId === 't1' || termId === 'prior') return true;
    return Boolean(date && t1 && date >= t1.startDate && date <= t1.endDate);
  }
  if (periodId === 'sem1') {
    if (isPriorStepUp || termId === 't1' || termId === 't2' || termId === 'prior') return true;
    const endBound = t2?.endDate || t1?.endDate || '';
    return Boolean(date && endBound && date <= endBound);
  }
  if (periodId === 't3') {
    if (termId === 't3') return true;
    return Boolean(date && t3 && date >= t3.startDate && date <= t3.endDate);
  }
  if (periodId === 'sem2') {
    if (termId === 't3' || termId === 't4') return true;
    const startBound = t3?.startDate || '';
    return Boolean(date && startBound && date >= startBound);
  }
  return true;
}

/**
 * Resolve a single student's effective rating for a criterion in a log entry.
 * Returns null when marked absent.
 * @param {any} entry
 * @param {number} baselineLevel
 * @param {string} criterionKey
 * @returns {1 | 2 | 3 | 4 | 5 | null}
 */
export function resolveEffectiveEntryLevel(entry, baselineLevel, criterionKey) {
  if (entry?.absent) return null;
  const explicit = normalizeReportLevel(entry?.[criterionKey]);
  if (explicit !== null) return explicit;
  return normalizeReportLevel(baselineLevel) || 3;
}

/**
 * Compute aggregated evidence rollup for a single student across matching lesson logs.
 * @param {Array<any>} logs
 * @param {string} studentUid
 * @param {string} periodId
 * @param {Array<{ id: string, startDate: string, endDate: string }>} [terms]
 */
export function computeStudentReportRollup(logs, studentUid, periodId, terms = []) {
  const matchingLogs = (Array.isArray(logs) ? logs : [])
    .filter((log) => logMatchesReportPeriod(log, periodId, terms))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  let presentCount = 0;
  let absentCount = 0;
  let exceptionCount = 0;
  /** @type {Record<string, number[]>} */
  const buckets = {
    highExpectations: [],
    respect: [],
    responsibility: [],
    resilience: [],
    teamwork: [],
  };

  /** @type {Array<{
   *   logId: string,
   *   date: string,
   *   lessonTitle: string,
   *   slotKey: string,
   *   absent: boolean,
   *   baselineLevel: number,
   *   ratings: Record<string, number | null>,
   *   note: string,
   *   classNote: string,
   *   hasException: boolean,
   * }>} */
  const evidence = [];

  for (const log of matchingLogs) {
    const baselineLevel = normalizeReportLevel(log?.baselineLevel) || 3;
    const entry = log?.entries && typeof log.entries === 'object' ? log.entries[studentUid] : null;
    if (!entry) continue;

    const absent = Boolean(entry.absent);
    const note = String(entry.note || '').trim();
    /** @type {Record<string, number | null>} */
    const ratings = {};
    let hasRatingException = false;

    if (absent) {
      absentCount += 1;
      for (const crit of SOC_REPORT_CRITERIA) {
        ratings[crit.key] = null;
      }
    } else {
      presentCount += 1;
      for (const crit of SOC_REPORT_CRITERIA) {
        const lvl = resolveEffectiveEntryLevel(entry, baselineLevel, crit.key) || 3;
        ratings[crit.key] = lvl;
        buckets[crit.key].push(lvl);
        if (lvl !== 3 && lvl !== baselineLevel) {
          hasRatingException = true;
        } else if (lvl !== 3) {
          hasRatingException = true;
        }
      }
    }

    const hasException = hasRatingException || Boolean(note);
    if (hasException) {
      exceptionCount += 1;
    }

    evidence.push({
      logId: log.logId || sanitizeLessonLogId(log.slotKey || ''),
      date: String(log.date || ''),
      lessonTitle: String(log.lessonTitle || 'Class session'),
      slotKey: String(log.slotKey || ''),
      absent,
      baselineLevel,
      ratings,
      note,
      classNote: String(log.classNote || '').trim(),
      hasException,
    });
  }

  /** @type {Record<string, { autoLevel: number | null, average: number | null, sampleCount: number, distribution: Record<number, number> }>} */
  const criteriaSummaries = {};
  for (const crit of SOC_REPORT_CRITERIA) {
    const vals = buckets[crit.key];
    /** @type {Record<number, number>} */
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const v of vals) {
      distribution[v] = (distribution[v] || 0) + 1;
    }
    if (vals.length === 0) {
      criteriaSummaries[crit.key] = { autoLevel: null, average: null, sampleCount: 0, distribution };
    } else {
      const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
      const rounded = Math.min(5, Math.max(1, Math.round(avg)));
      criteriaSummaries[crit.key] = {
        autoLevel: rounded,
        average: Math.round(avg * 10) / 10,
        sampleCount: vals.length,
        distribution,
      };
    }
  }

  return {
    logsInPeriod: matchingLogs.length,
    presentCount,
    absentCount,
    exceptionCount,
    criteriaSummaries,
    evidence,
  };
}

/**
 * Deterministic rubric-grounded comment draft builder (zero AI calls).
 * @param {{
 *   studentName: string,
 *   ratings: Record<string, number | null | undefined>,
 *   evidence?: Array<{ date: string, note: string, lessonTitle: string, absent?: boolean }>,
 * }} opts
 * @returns {string}
 */
export function buildRubricCommentDraft({ studentName, ratings, evidence = [] }) {
  const firstName = String(studentName || 'Student').trim().split(/\s+/)[0] || 'Student';

  const ratedEntries = SOC_REPORT_CRITERIA
    .map((c) => ({
      criterion: c,
      level: normalizeReportLevel(ratings?.[c.key]),
    }))
    .filter((item) => item.level !== null);

  if (ratedEntries.length === 0) {
    return `${firstName} does not yet have logged classroom observations for this reporting period.`;
  }

  const strengths = ratedEntries.filter((e) => Number(e.level) >= 4);
  const steady = ratedEntries.filter((e) => Number(e.level) === 3);
  const targets = ratedEntries.filter((e) => Number(e.level) <= 2);

  /** @type {string[]} */
  const parts = [];

  if (strengths.length > 0) {
    const lead = strengths[0];
    const leadPhrase = getRubricDescriptor(lead.criterion.key, Number(lead.level)).replace(/\.$/, '');
    const extraNames = strengths.slice(1).map((s) => s.criterion.label);
    if (extraNames.length > 0) {
      parts.push(
        `${firstName} demonstrates strong habits in ${lead.criterion.label} (${getReportLevelMeta(lead.level)?.label}): ${leadPhrase.charAt(0).toLowerCase()}${leadPhrase.slice(1)}, and also shows strengths in ${extraNames.join(' and ')}.`
      );
    } else {
      parts.push(
        `${firstName} demonstrates a notable strength in ${lead.criterion.label} (${getReportLevelMeta(lead.level)?.label}): ${leadPhrase.charAt(0).toLowerCase()}${leadPhrase.slice(1)}.`
      );
    }
  } else if (steady.length > 0) {
    const names = steady.map((s) => s.criterion.label);
    parts.push(
      `${firstName} maintains a steady Good standard across ${names.join(', ')}, completing classroom routines reliably.`
    );
  }

  if (strengths.length > 0 && steady.length > 0) {
    const names = steady.map((s) => s.criterion.label);
    parts.push(`Across ${names.join(', ')}, ${firstName} consistently meets expected classroom standards.`);
  }

  if (targets.length > 0) {
    const primary = targets[0];
    const targetPhrase = getRubricDescriptor(primary.criterion.key, Number(primary.level)).replace(/\.$/, '');
    const more = targets.slice(1).map((t) => t.criterion.label);
    parts.push(
      `Next step for ${primary.criterion.label}${more.length > 0 ? ` (alongside ${more.join(' and ')})` : ''}: ${targetPhrase.charAt(0).toLowerCase()}${targetPhrase.slice(1)}.`
    );
  } else {
    parts.push(`Encouraged to continue extending independent reflection and collaborative leadership in upcoming investigations.`);
  }

  const notedItems = (Array.isArray(evidence) ? evidence : []).filter((e) => !e.absent && e.note);
  if (notedItems.length > 0) {
    const recent = notedItems[0];
    parts.push(`Classroom evidence (${recent.date}): ${recent.note.replace(/\.$/, '')}.`);
  }

  return parts.join(' ');
}

/**
 * Guard spreadsheet formula injection and RFC-4180 quote CSV values.
 * @param {unknown} raw
 * @returns {string}
 */
export function escapeCsvCell(raw) {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Build RFC-4180 CSV content for the class's Mid-Semester Reports export.
 * @param {{
 *   className: string,
 *   periodLabel: string,
 *   rows: Array<{
 *     studentName: string,
 *     studentEmail: string,
 *     logsCount: number,
 *     absentCount: number,
 *     ratings: Record<string, { level: number | null, label: string, overridden: boolean }>,
 *     finalised: boolean,
 *     comment: string,
 *   }>,
 * }} opts
 * @returns {string}
 */
export function buildReportsCsv({ className, periodLabel, rows }) {
  const headers = [
    'Class',
    'Period',
    'Student',
    'Email',
    'Logs Observed',
    'Absences',
    'High Expectations Level',
    'High Expectations Label',
    'Respect Level',
    'Respect Label',
    'Responsibility Level',
    'Responsibility Label',
    'Resilience Level',
    'Resilience Label',
    'Teamwork Level',
    'Teamwork Label',
    'Status',
    'Report Comment',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows || []) {
    const cols = [
      className,
      periodLabel,
      r.studentName,
      r.studentEmail,
      r.logsCount,
      r.absentCount,
    ];
    for (const crit of SOC_REPORT_CRITERIA) {
      const cell = r.ratings?.[crit.key];
      cols.push(cell?.level ?? '');
      cols.push(cell?.label || 'Unlogged');
    }
    cols.push(r.finalised ? 'Finalised' : 'Draft');
    cols.push(r.comment || '');
    lines.push(cols.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}
