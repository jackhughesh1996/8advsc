/**
 * Shared N-day Practice Activity Heatmap & Streak Computation
 *
 * Kept dependency-free so portal shells and overview panels can render
 * 21-day activity streaks without pulling in the question bank or adaptive engine.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Day key in YYYY-MM-DD (local / UTC-safe) for active-day tracking.
 */
export function toDayKey(nowMs) {
  const d = new Date(Number(nowMs || Date.now()));
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Compute a real N-day activity consistency heatmap and consecutive active-day streak
 * strictly from persisted practiceProgress card timestamps and session run logs.
 */
export function computePracticeActivityHeatmap({ progressDoc = null, nowMs = Date.now(), days = 21 } = {}) {
  const safeDays = Math.max(7, Math.min(42, Number.parseInt(String(days || 21), 10) || 21));
  const countsByDay = new Map();
  const cards = progressDoc?.cards && typeof progressDoc.cards === 'object' ? progressDoc.cards : {};
  const recentRuns = Array.isArray(progressDoc?.recentRuns) ? progressDoc.recentRuns : [];

  const cardHitsByDay = new Map();
  for (const card of Object.values(cards)) {
    if (!card || typeof card !== 'object') continue;
    const key =
      (typeof card.lastDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(card.lastDayKey) && card.lastDayKey) ||
      (card.lastReviewedAtMs ? toDayKey(card.lastReviewedAtMs) : '');
    if (!key) continue;
    cardHitsByDay.set(key, (cardHitsByDay.get(key) || 0) + 1);
  }

  const runHitsByDay = new Map();
  for (const run of recentRuns) {
    if (!run || !run.finishedAtMs) continue;
    const key = toDayKey(run.finishedAtMs);
    const weight = Math.max(1, (Number(run.scienceAnswered || 0) + Number(run.freePlayAnswered || 0)) || 1);
    runHitsByDay.set(key, (runHitsByDay.get(key) || 0) + weight);
  }

  const allKeys = new Set([...cardHitsByDay.keys(), ...runHitsByDay.keys()]);
  const lastActiveDayKey = progressDoc?.scienceStats?.lastActiveDayKey;
  if (typeof lastActiveDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastActiveDayKey)) {
    allKeys.add(lastActiveDayKey);
  }

  for (const key of allKeys) {
    const count = Math.max(cardHitsByDay.get(key) || 0, runHitsByDay.get(key) || 0, 1);
    countsByDay.set(key, count);
  }

  const todayKey = toDayKey(nowMs);
  const cells = [];
  const fmtDayLabel = (ms) => {
    try {
      return new Intl.DateTimeFormat('en-AU', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(new Date(ms));
    } catch {
      return toDayKey(ms);
    }
  };
  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const cellMs = Number(nowMs) - offset * DAY_MS;
    const dayKey = toDayKey(cellMs);
    const count = countsByDay.get(dayKey) || 0;
    const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4;
    cells.push({
      dayKey,
      dayLabel: fmtDayLabel(cellMs),
      count,
      level,
      isToday: dayKey === todayKey,
    });
  }

  let streakDays = 0;
  const startOffset = (countsByDay.get(todayKey) || 0) > 0 ? 0 : 1;
  for (let offset = startOffset; offset < 90; offset += 1) {
    const key = toDayKey(Number(nowMs) - offset * DAY_MS);
    if ((countsByDay.get(key) || 0) > 0) {
      streakDays += 1;
    } else {
      break;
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
    streakDays,
    activeDaysInWindow,
    todayActive: (countsByDay.get(todayKey) || 0) > 0,
    cells,
  };
}
