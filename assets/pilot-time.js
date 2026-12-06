export const PILOT_TIMEZONE = 'Australia/Melbourne';

const melbourneDisplayFormatter = new Intl.DateTimeFormat('en-AU', {
  timeZone: PILOT_TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZoneName: 'short',
});

const melbournePartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PILOT_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/**
 * Normalize Date, Firestore Timestamp, or epoch ms into a JS Date.
 * @param {unknown} value
 * @returns {Date | null}
 */
export function toDateValue(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'object' && typeof /** @type {{ toDate?: () => Date }} */ (value).toDate === 'function') {
    const d = /** @type {{ toDate: () => Date }} */ (value).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof value === 'object' && typeof /** @type {{ seconds?: number }} */ (value).seconds === 'number') {
    const v = /** @type {{ seconds: number, nanoseconds?: number }} */ (value);
    const d = new Date(v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Extract YYYY, MM, DD, HH, mm in Australia/Melbourne for any Date.
 * @param {Date} date
 */
function getMelbourneParts(date) {
  const parts = melbournePartsFormatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = Number.parseInt(part.value, 10);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Format an instant in Australia/Melbourne timezone.
 * @param {unknown} value
 * @returns {string}
 */
export function formatMelbourneDateTime(value) {
  const date = toDateValue(value);
  if (!date) return 'Available immediately';
  return melbourneDisplayFormatter.format(date);
}

/**
 * Format a Date/Timestamp for an <input type="datetime-local"> interpreted in Australia/Melbourne.
 * @param {unknown} value
 * @returns {string}
 */
export function toMelbourneInputValue(value) {
  const date = toDateValue(value);
  if (!date) return '';
  const p = getMelbourneParts(date);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/**
 * Convert an HTML datetime-local string (YYYY-MM-DDTHH:mm) interpreted in Australia/Melbourne
 * into a UTC Date object, accounting cleanly for AEST (+10) / AEDT (+11) DST transitions.
 * @param {string} localStr
 * @returns {Date | null}
 */
export function parseMelbourneInputValue(localStr) {
  const trimmed = String(localStr || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);

  // Initial UTC estimate assuming +10:00 (AEST), then refine iteratively via Intl parts
  let utcMs = Date.UTC(year, month - 1, day, hour - 10, minute, 0, 0);
  for (let i = 0; i < 3; i += 1) {
    const p = getMelbourneParts(new Date(utcMs));
    const gotUtcEquivalent = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
    const targetUtcEquivalent = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const diffMs = targetUtcEquivalent - gotUtcEquivalent;
    if (diffMs === 0) break;
    utcMs += diffMs;
  }

  const resolved = new Date(utcMs);
  return Number.isNaN(resolved.getTime()) ? null : resolved;
}
