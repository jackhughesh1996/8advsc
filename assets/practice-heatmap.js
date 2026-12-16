/**
 * Shared N-day Practice Activity Heatmap & Streak Computation
 *
 * Kept dependency-free so portal shells and overview panels can render
 * 21-day activity streaks without pulling in the question bank or adaptive engine.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const PRACTICE_TIMEZONE = 'Australia/Melbourne';
export const DEFAULT_DAILY_GOAL = 8;
export const WEEKLY_ACTIVE_TARGET = 4;

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

let melbourneDayKeyFormatter = null;
let utcDayLabelFormatter = null;

try {
  melbourneDayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: PRACTICE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
} catch {
  melbourneDayKeyFormatter = null;
}

try {
  utcDayLabelFormatter = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
} catch {
  utcDayLabelFormatter = null;
}

/**
 * Day key in YYYY-MM-DD in Australia/Melbourne timezone for consistent school-day streak tracking.
 */
export function toDayKey(nowMs) {
  const d = new Date(Number(nowMs ?? Date.now()));
  if (Number.isNaN(d.getTime())) {
    return toDayKey(Date.now());
  }
  if (melbourneDayKeyFormatter) {
    try {
      const formatted = melbourneDayKeyFormatter.format(d);
      if (DAY_KEY_RE.test(formatted)) {
        return formatted;
      }
      const parts = melbourneDayKeyFormatter.formatToParts(d);
      const map = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value;
      }
      if (map.year && map.month && map.day) {
        return `${String(map.year).padStart(4, '0')}-${String(map.month).padStart(2, '0')}-${String(map.day).padStart(2, '0')}`;
      }
    } catch {
      // Fallback to UTC below
    }
  }
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Calendar-safe date arithmetic on YYYY-MM-DD day keys (immune to 23h/25h DST transitions).
 */
export function addDaysToDayKey(dayKey, deltaDays = 0) {
  const m = DAY_KEY_RE.exec(String(dayKey || ''));
  if (!m) return toDayKey(Date.now() + Number(deltaDays || 0) * DAY_MS);
  const y = Number.parseInt(m[1], 10);
  const mo = Number.parseInt(m[2], 10);
  const d = Number.parseInt(m[3], 10);
  const shifted = new Date(Date.UTC(y, mo - 1, d + Number(deltaDays || 0), 12, 0, 0));
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Monday-start week key (YYYY-MM-DD) in Australia/Melbourne calendar.
 */
export function getMelbourneWeekStartDayKey(dayKey) {
  const m = DAY_KEY_RE.exec(String(dayKey || ''));
  const cleanKey = m ? dayKey : toDayKey(Date.now());
  const parsed = DAY_KEY_RE.exec(cleanKey);
  if (!parsed) return cleanKey;
  const y = Number.parseInt(parsed[1], 10);
  const mo = Number.parseInt(parsed[2], 10);
  const d = Number.parseInt(parsed[3], 10);
  const dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  const daysSinceMonday = (dt.getUTCDay() + 6) % 7;
  return addDaysToDayKey(cleanKey, -daysSinceMonday);
}

/**
 * Monday–Sunday ISO-8601 week key (YYYY-Www) in Australia/Melbourne calendar.
 */
export function getMelbourneIsoWeekKey(nowMsOrDayKey = Date.now()) {
  const rawStr = typeof nowMsOrDayKey === 'string' ? nowMsOrDayKey.trim() : '';
  const dayKey = DAY_KEY_RE.test(rawStr) ? rawStr : toDayKey(nowMsOrDayKey ?? Date.now());
  const weekStartKey = getMelbourneWeekStartDayKey(dayKey);
  const thuKey = addDaysToDayKey(weekStartKey, 3);
  const m = DAY_KEY_RE.exec(thuKey);
  if (!m) return '2026-W01';
  const isoYear = Number.parseInt(m[1], 10);
  const thuMs = Date.UTC(isoYear, Number.parseInt(m[2], 10) - 1, Number.parseInt(m[3], 10), 12, 0, 0);
  const jan4Ms = Date.UTC(isoYear, 0, 4, 12, 0, 0);
  const jan4Day = (new Date(jan4Ms).getUTCDay() + 6) % 7;
  const week1MonMs = jan4Ms - jan4Day * DAY_MS;
  const weekNum = Math.floor(Math.round((thuMs - week1MonMs) / DAY_MS) / 7) + 1;
  return `${isoYear}-W${String(weekNum).padStart(2, '0')}`;
}

export function weekdayInitialForDayKey(dayKey) {
  const m = DAY_KEY_RE.exec(String(dayKey || ''));
  if (!m) return 'M';
  const y = Number.parseInt(m[1], 10);
  const mo = Number.parseInt(m[2], 10);
  const d = Number.parseInt(m[3], 10);
  const dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  return WEEKDAY_INITIALS[dt.getUTCDay()] || 'M';
}

function formatDayKeyLabel(dayKey) {
  const m = DAY_KEY_RE.exec(String(dayKey || ''));
  if (!m) return String(dayKey || '');
  const y = Number.parseInt(m[1], 10);
  const mo = Number.parseInt(m[2], 10);
  const d = Number.parseInt(m[3], 10);
  const dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  if (utcDayLabelFormatter) {
    try {
      return utcDayLabelFormatter.format(dt);
    } catch {
      return dayKey;
    }
  }
  return dayKey;
}

/**
 * Compute a real N-day activity consistency heatmap, daily goal progress, weekly consistency,
 * and Lab Shield-protected consecutive active-day streak from persisted dailyActivity & progression.
 */
export function computePracticeActivityHeatmap({
  progressDoc = null,
  nowMs = Date.now(),
  days = 21,
  dailyGoal = DEFAULT_DAILY_GOAL,
} = {}) {
  const safeDays = Math.max(7, Math.min(42, Number.parseInt(String(days || 21), 10) || 21));
  const safeDailyGoal = Math.max(1, Math.round(Number(dailyGoal) || DEFAULT_DAILY_GOAL));
  const countsByDay = new Map();
  const dailyActivity =
    progressDoc?.dailyActivity && typeof progressDoc.dailyActivity === 'object' ? progressDoc.dailyActivity : {};
  const cards = progressDoc?.cards && typeof progressDoc.cards === 'object' ? progressDoc.cards : {};
  const recentRuns = Array.isArray(progressDoc?.recentRuns) ? progressDoc.recentRuns : [];
  const rawFrozen = Array.isArray(progressDoc?.progression?.frozenDayKeys)
    ? progressDoc.progression.frozenDayKeys
    : [];
  const frozenSet = new Set(rawFrozen.filter((k) => DAY_KEY_RE.test(String(k || ''))));
  const streakShields = Math.max(
    0,
    Math.min(2, Math.round(Number(progressDoc?.progression?.streakShields || 0)))
  );

  const persistedByDay = new Map();
  for (const [key, rawCount] of Object.entries(dailyActivity)) {
    if (!DAY_KEY_RE.test(key)) continue;
    const count = Math.round(Number(rawCount || 0));
    if (count > 0) {
      persistedByDay.set(key, count);
    }
  }

  const cardHitsByDay = new Map();
  for (const card of Object.values(cards)) {
    if (!card || typeof card !== 'object') continue;
    const key =
      (typeof card.lastDayKey === 'string' && DAY_KEY_RE.test(card.lastDayKey) && card.lastDayKey) ||
      (card.lastReviewedAtMs ? toDayKey(card.lastReviewedAtMs) : '');
    if (!key) continue;
    cardHitsByDay.set(key, (cardHitsByDay.get(key) || 0) + 1);
  }

  const runHitsByDay = new Map();
  for (const run of recentRuns) {
    if (!run || !run.finishedAtMs) continue;
    const key = toDayKey(run.finishedAtMs);
    const weight = Math.max(1, Number(run.scienceAnswered || 0) + Number(run.freePlayAnswered || 0) || 1);
    runHitsByDay.set(key, (runHitsByDay.get(key) || 0) + weight);
  }

  const allKeys = new Set([...persistedByDay.keys(), ...cardHitsByDay.keys(), ...runHitsByDay.keys()]);
  const lastActiveDayKey = progressDoc?.scienceStats?.lastActiveDayKey;
  if (typeof lastActiveDayKey === 'string' && DAY_KEY_RE.test(lastActiveDayKey)) {
    allKeys.add(lastActiveDayKey);
  }

  for (const key of allKeys) {
    const count = Math.max(
      persistedByDay.get(key) || 0,
      cardHitsByDay.get(key) || 0,
      runHitsByDay.get(key) || 0,
      1
    );
    countsByDay.set(key, count);
  }

  const todayKey = toDayKey(nowMs);
  const todayCount = countsByDay.get(todayKey) || 0;
  const dailyGoalMet = todayCount >= safeDailyGoal;
  const dailyGoalPct = Math.min(100, Math.round((todayCount / safeDailyGoal) * 100));

  const weekStartKey = getMelbourneWeekStartDayKey(todayKey);
  let activeDaysThisWeek = 0;
  for (let i = 0; i < 7; i += 1) {
    const wkKey = addDaysToDayKey(weekStartKey, i);
    if (wkKey > todayKey) break;
    if ((countsByDay.get(wkKey) || 0) > 0) {
      activeDaysThisWeek += 1;
    }
  }
  const weeklyGoalMet = activeDaysThisWeek >= WEEKLY_ACTIVE_TARGET;

  const cells = [];
  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const dayKey = addDaysToDayKey(todayKey, -offset);
    const count = countsByDay.get(dayKey) || 0;
    const isFrozen = count === 0 && frozenSet.has(dayKey);
    const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4;
    cells.push({
      dayKey,
      dayLabel: formatDayKeyLabel(dayKey),
      weekdayInitial: weekdayInitialForDayKey(dayKey),
      count,
      level,
      isToday: dayKey === todayKey,
      isFrozen,
    });
  }

  const weekdayHeaders = cells.slice(0, 7).map((c) => c.weekdayInitial);

  const yesterdayKey = addDaysToDayKey(todayKey, -1);
  const twoDaysAgoKey = addDaysToDayKey(todayKey, -2);
  let shieldProtected = false;
  let startDayKey = '';
  if ((countsByDay.get(todayKey) || 0) > 0) {
    startDayKey = todayKey;
  } else if ((countsByDay.get(yesterdayKey) || 0) > 0 || frozenSet.has(yesterdayKey)) {
    startDayKey = yesterdayKey;
  } else if ((countsByDay.get(twoDaysAgoKey) || 0) > 0 && streakShields >= 1) {
    startDayKey = twoDaysAgoKey;
    shieldProtected = true;
  }

  let streakDays = 0;
  if (startDayKey) {
    for (let offset = 0; offset < 90; offset += 1) {
      const key = addDaysToDayKey(startDayKey, -offset);
      if ((countsByDay.get(key) || 0) > 0) {
        streakDays += 1;
      } else if (frozenSet.has(key)) {
        shieldProtected = true;
      } else {
        break;
      }
    }
  }

  const activeDaysInWindow = cells.filter((c) => c.count > 0).length;
  const firstDayLabel = cells[0]?.dayLabel || '';
  const lastDayLabel = cells[cells.length - 1]?.dayLabel || '';

  return {
    days: safeDays,
    todayKey,
    firstDayLabel,
    lastDayLabel,
    weekdayHeaders,
    streakDays,
    activeDaysInWindow,
    todayActive: todayCount > 0,
    todayCount,
    dailyGoal: safeDailyGoal,
    dailyGoalMet,
    dailyGoalPct,
    activeDaysThisWeek,
    weeklyTarget: WEEKLY_ACTIVE_TARGET,
    weeklyGoalMet,
    streakShields,
    frozenDayKeys: [...frozenSet],
    shieldProtected,
    cells,
  };
}
