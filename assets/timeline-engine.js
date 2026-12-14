// @ts-check
import { TIMELINE_TIMEZONE } from './timeline-seed.js';
import { LESSONS as ELEMENTS_LESSONS } from '../elements-and-compounds/assets/lessons.js';

const MS_PER_DAY = 86_400_000;

const melbourneDateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMELINE_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const auShortDateFormatter = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const auFullDateFormatter = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * Return today's YYYY-MM-DD key in Australia/Melbourne timezone.
 * @param {number} [nowMs]
 * @returns {string}
 */
export function getMelbourneTodayKey(nowMs = Date.now()) {
  return melbourneDateKeyFormatter.format(new Date(nowMs));
}

/**
 * Parse YYYY-MM-DD into UTC epoch day number.
 * @param {string} dateKey
 * @returns {number | null}
 */
export function parseDateKeyToDayNumber(dateKey) {
  const m = String(dateKey || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return Math.floor(utc / MS_PER_DAY);
}

/**
 * Convert UTC epoch day number back to YYYY-MM-DD.
 * @param {number} dayNumber
 * @returns {string}
 */
export function dayNumberToDateKey(dayNumber) {
  const d = new Date(dayNumber * MS_PER_DAY);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * ISO weekday: 1 = Mon ... 7 = Sun.
 * @param {number} dayNumber
 * @returns {number}
 */
export function getIsoWeekdayFromDayNumber(dayNumber) {
  const dow = new Date(dayNumber * MS_PER_DAY).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/**
 * Format YYYY-MM-DD cleanly for display (e.g. "Tue 12 May").
 * @param {string} dateKey
 * @param {boolean} [includeYear]
 * @returns {string}
 */
export function formatTimelineDateKey(dateKey, includeYear = false) {
  const dayNum = parseDateKeyToDayNumber(dateKey);
  if (dayNum === null) return String(dateKey || '');
  const d = new Date(dayNum * MS_PER_DAY);
  return includeYear ? auFullDateFormatter.format(d) : auShortDateFormatter.format(d);
}

/**
 * Build deterministic slot key for a specific calendar date and timetable slot.
 * @param {string} dateKey
 * @param {string} slotId
 * @returns {string}
 */
export function makeTimelineSlotKey(dateKey, slotId) {
  return `${dateKey}__${slotId}`;
}

/**
 * Infer closure category from holiday name when missing on legacy saved plans.
 * @param {string} name
 * @returns {'non-school' | 'whole-school-event' | 'camp' | 'exam-period'}
 */
function inferHolidayCategory(name) {
  const lower = String(name || '').toLowerCase();
  if (/yr\s*8\s*camp|year\s*8\s*camp|\bcamp\b/.test(lower)) return 'camp';
  if (/exam\s*period|exams?\s*end/.test(lower)) return 'exam-period';
  if (/carnival|walkathon|gala\s*day|conference|whole\s*school|yr\s*7,\s*11/.test(lower)) return 'whole-school-event';
  return 'non-school';
}

/**
 * Generate all chronological teaching slots across the 4 terms using the Week A / Week B cycle.
 * Timetable slots landing on holidays, whole-school events, Year 8 Camp, or exam periods are
 * surfaced separately in `autoCancelledSlots` so they can render inline without consuming buffer.
 * @param {{
 *   terms: Array<{ id: string, name: string, startDate: string, endDate: string, startCycle: 'A' | 'B' }>,
 *   timetableSlots: Array<{ id: string, cycle: 'A' | 'B', weekday: number, periodLabel: string, startTime?: string, weight?: number }>,
 *   holidays?: Array<{ date: string, name: string, category?: string }>,
 *   missedSlots?: Array<{ slotKey: string, date: string, slotId?: string, reason?: string, note?: string }>,
 * }} plan
 */
export function generateSchoolYearCalendarSlots(plan) {
  const terms = Array.isArray(plan?.terms) ? [...plan.terms] : [];
  const timetableSlots = Array.isArray(plan?.timetableSlots) ? plan.timetableSlots : [];
  /** @type {Map<string, { name: string, category: 'non-school' | 'whole-school-event' | 'camp' | 'exam-period' }>} */
  const holidayMap = new Map();
  for (const h of Array.isArray(plan?.holidays) ? plan.holidays : []) {
    if (h?.date) {
      const name = String(h.name || 'Holiday');
      const rawCat = String(h.category || '');
      const category = ['non-school', 'whole-school-event', 'camp', 'exam-period'].includes(rawCat)
        ? /** @type {'non-school' | 'whole-school-event' | 'camp' | 'exam-period'} */ (rawCat)
        : inferHolidayCategory(name);
      holidayMap.set(String(h.date), { name, category });
    }
  }
  const missedByKey = new Map();
  for (const m of Array.isArray(plan?.missedSlots) ? plan.missedSlots : []) {
    if (m?.slotKey) missedByKey.set(String(m.slotKey), m);
  }

  /** @type {Array<any>} */
  const slots = [];
  /** @type {Array<{ date: string, termId: string, termName: string, name: string, category: string }>} */
  const holidayEvents = [];
  /** @type {Array<any>} */
  const autoCancelledSlots = [];

  const sortedTerms = [...terms].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));

  for (const term of sortedTerms) {
    const startDay = parseDateKeyToDayNumber(term.startDate);
    const endDay = parseDateKeyToDayNumber(term.endDate);
    if (startDay === null || endDay === null || endDay < startDay) continue;

    const startDow = getIsoWeekdayFromDayNumber(startDay);
    const termMonday = startDay - (startDow - 1);
    const startCycle = term.startCycle === 'B' ? 'B' : 'A';

    for (let dayNum = startDay; dayNum <= endDay; dayNum += 1) {
      const weekday = getIsoWeekdayFromDayNumber(dayNum);
      if (weekday > 5) continue;

      const dateKey = dayNumberToDateKey(dayNum);
      const weekIndex = Math.floor((dayNum - termMonday) / 7);
      const termWeek = weekIndex + 1;
      const cycle = weekIndex % 2 === 0 ? startCycle : (startCycle === 'A' ? 'B' : 'A');

      const matching = timetableSlots
        .filter((s) => (s.cycle === 'B' ? 'B' : 'A') === cycle && Number(s.weekday) === weekday)
        .sort((a, b) => {
          const tA = String(a.startTime || '');
          const tB = String(b.startTime || '');
          if (tA && tB && tA !== tB) return tA.localeCompare(tB);
          return String(a.periodLabel || '').localeCompare(String(b.periodLabel || ''));
        });

      const holidayInfo = holidayMap.get(dateKey);
      if (holidayInfo) {
        holidayEvents.push({
          date: dateKey,
          termId: term.id,
          termName: term.name,
          name: holidayInfo.name,
          category: holidayInfo.category,
        });
        for (const tm of matching) {
          autoCancelledSlots.push({
            slotIndex: -1,
            slotKey: makeTimelineSlotKey(dateKey, tm.id),
            date: dateKey,
            dayNumber: dayNum,
            termId: term.id,
            termName: term.name,
            termWeek,
            cycle,
            weekday,
            slotId: tm.id,
            periodLabel: String(tm.periodLabel || 'Period'),
            startTime: String(tm.startTime || ''),
            weight: Math.max(1, Math.min(4, Number(tm.weight) || 1)),
            holidayName: holidayInfo.name,
            holidayCategory: holidayInfo.category,
          });
        }
        continue;
      }

      for (const tm of matching) {
        const slotKey = makeTimelineSlotKey(dateKey, tm.id);
        const missed = missedByKey.get(slotKey) || null;
        slots.push({
          slotIndex: slots.length,
          slotKey,
          date: dateKey,
          dayNumber: dayNum,
          termId: term.id,
          termName: term.name,
          termWeek,
          cycle,
          weekday,
          slotId: tm.id,
          periodLabel: String(tm.periodLabel || 'Period'),
          startTime: String(tm.startTime || ''),
          weight: Math.max(1, Math.min(4, Number(tm.weight) || 1)),
          missed,
        });
      }
    }
  }

  return { slots, holidayEvents, autoCancelledSlots, missedByKey };
}

/**
 * Resolve assignment status overrides (if a class assignment exists for a lesson resourceId,
 * surface its releaseAt / classTitle / withdrawn state cleanly without leaking unpublished private work).
 * @param {any} item
 * @param {Map<string, any>} assignmentMap
 * @param {number} nowMs
 */
function resolveItemReleaseMeta(item, assignmentMap, nowMs) {
  const key = item.unitRepoId && item.resourceId ? `${item.unitRepoId}__${item.resourceId}` : '';
  const assignment = key ? assignmentMap.get(key) : null;
  const matchedLesson = item.unitRepoId === 'elements-and-compounds' && item.resourceId
    ? ELEMENTS_LESSONS.find((l) => l.id === item.resourceId) || null
    : null;
  const fallbackPub = matchedLesson?.status === 'published';
  const planHref = item.planHref
    || (fallbackPub && matchedLesson?.planHref ? `./elements-and-compounds/${matchedLesson.planHref.replace(/^\.\//, '')}` : '');
  const baseWorksheetHref = item.worksheetHref
    || (fallbackPub && matchedLesson?.worksheetHref ? `./elements-and-compounds/${matchedLesson.worksheetHref.replace(/^\.\//, '')}` : '');
  const basePublicLessonHref = item.publicLessonHref
    || (fallbackPub && matchedLesson?.href ? `./elements-and-compounds/${matchedLesson.href.replace(/^\.\//, '')}` : '');

  if (!assignment) {
    return {
      effectiveTitle: item.title,
      releasedToStudents: Boolean(basePublicLessonHref && item.status === 'ready'),
      assignmentStatus: null,
      assignment: null,
      lessonHref: basePublicLessonHref,
      planHref,
      worksheetHref: baseWorksheetHref,
      teacherSlidesHref: basePublicLessonHref,
      teacherWorksheetHref: baseWorksheetHref,
    };
  }
  const active = assignment.status === 'active';
  const releaseMs = assignment.releaseAt?.toDate ? assignment.releaseAt.toDate().getTime() : (assignment.releaseAt ? new Date(assignment.releaseAt).getTime() : 0);
  const releasedByTime = !releaseMs || releaseMs <= nowMs;
  const isAvailable = active && releasedByTime;

  let lessonHref = basePublicLessonHref;
  if (assignment.resourceVisibility === 'private' && assignment.assignmentId && assignment.classId) {
    lessonHref = `./class-lesson.html?classId=${encodeURIComponent(assignment.classId)}&assignmentId=${encodeURIComponent(assignment.assignmentId)}`;
  } else if (assignment.publicHref) {
    lessonHref = assignment.publicHref;
  }

  return {
    effectiveTitle: assignment.classTitle || item.title,
    releasedToStudents: isAvailable && Boolean(lessonHref),
    assignmentStatus: active ? (releasedByTime ? 'released' : 'scheduled') : 'withdrawn',
    assignment,
    lessonHref: isAvailable ? lessonHref : '',
    planHref,
    worksheetHref: isAvailable ? baseWorksheetHref : '',
    teacherSlidesHref: lessonHref,
    teacherWorksheetHref: baseWorksheetHref,
  };
}

/**
 * Project a full year's class timeline given timetable, terms, holidays, missed slots, units, and items.
 * - Pinned assessments remain fixed to `pinnedDate`.
 * - Unpinned lessons shift forward on missed classes.
 * - Each unit reserves `bufferPeriods` at its tail so missed classes inside the unit consume buffer
 *   before shifting downstream units or colliding with pinned CATs.
 *
 * @param {{
 *   plan: any,
 *   todayKey?: string,
 *   nowMs?: number,
 *   assignments?: Array<any>,
 *   notesByItemId?: Record<string, string> | null,
 * }} opts
 */
export function projectClassTimeline({ plan, todayKey, nowMs = Date.now(), assignments = [], notesByItemId = null }) {
  const effectiveTodayKey = todayKey || getMelbourneTodayKey(nowMs);
  const { slots, holidayEvents, autoCancelledSlots } = generateSchoolYearCalendarSlots(plan || {});

  const assignmentMap = new Map();
  for (const a of Array.isArray(assignments) ? assignments : []) {
    if (a?.unitId && a?.resourceId) {
      assignmentMap.set(`${a.unitId}__${a.resourceId}`, a);
    }
  }

  const units = [...(Array.isArray(plan?.units) ? plan.units : [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const rawItems = [...(Array.isArray(plan?.items) ? plan.items : [])];

  // Reserve pinned assessments on calendar dates first (supports multi-period pinned CAT blocks)
  const pinnedSlotIndexes = new Set();
  /** @type {Map<number, Array<any>>} */
  const pinnedOnSlot = new Map();
  /** @type {Array<any>} */
  const standalonePinnedRows = [];
  /** @type {Map<string, any>} */
  const pinnedPlacementByItemId = new Map();

  for (const item of rawItems) {
    if (!item?.pinnedDate) continue;
    const pinnedDate = String(item.pinnedDate);
    const matchingSlots = slots.filter((s) => s.date === pinnedDate);
    let chosenSlot = null;
    if (matchingSlots.length > 0) {
      chosenSlot = item.pinnedSlotId
        ? matchingSlots.find((s) => s.slotId === item.pinnedSlotId) || matchingSlots[0]
        : matchingSlots[0];
    }

    const releaseMeta = resolveItemReleaseMeta(item, assignmentMap, nowMs);
    const termObj = (Array.isArray(plan?.terms) ? plan.terms : []).find((/** @type {any} */ t) => pinnedDate >= t.startDate && pinnedDate <= t.endDate) || null;
    const pinnedMissedConflict = Boolean(chosenSlot?.missed);
    const periodsNeeded = Math.max(1, Number(item.periodsNeeded) || 1);

    if (chosenSlot && !pinnedMissedConflict) {
      /** @type {Array<any>} */
      const reservedSlots = [];
      let periodsLeft = periodsNeeded;
      let cursor = chosenSlot.slotIndex;
      while (cursor < slots.length && periodsLeft > 0) {
        const cand = slots[cursor];
        cursor += 1;
        if (cand.missed || pinnedSlotIndexes.has(cand.slotIndex)) continue;
        reservedSlots.push(cand);
        pinnedSlotIndexes.add(cand.slotIndex);
        periodsLeft -= cand.weight;
      }

      if (reservedSlots.length > 0) {
        /** @type {any} */
        let firstEntry = null;
        reservedSlots.forEach((slot, partIdx) => {
          const entry = {
            rowType: 'pinned',
            slotIndex: slot.slotIndex,
            slotKey: slot.slotKey,
            date: slot.date,
            dayNumber: slot.dayNumber,
            termId: slot.termId,
            termName: slot.termName,
            termWeek: slot.termWeek,
            cycle: slot.cycle,
            periodLabel: slot.periodLabel,
            startTime: slot.startTime,
            weight: slot.weight,
            unitId: item.unitId,
            item,
            effectiveTitle: releaseMeta.effectiveTitle,
            releasedToStudents: releaseMeta.releasedToStudents,
            assignmentStatus: releaseMeta.assignmentStatus,
            assignment: releaseMeta.assignment,
            lessonHref: releaseMeta.lessonHref,
            planHref: releaseMeta.planHref,
            worksheetHref: releaseMeta.worksheetHref,
            teacherSlidesHref: releaseMeta.teacherSlidesHref,
            teacherWorksheetHref: releaseMeta.teacherWorksheetHref,
            teacherNote: notesByItemId ? String(notesByItemId[item.id] || '') : '',
            pinnedMissedConflict: false,
            partIndex: partIdx + 1,
            partTotal: reservedSlots.length,
          };
          if (!firstEntry) firstEntry = entry;
          const existingPinnedList = pinnedOnSlot.get(slot.slotIndex) || [];
          existingPinnedList.push(entry);
          pinnedOnSlot.set(slot.slotIndex, existingPinnedList);
        });
        pinnedPlacementByItemId.set(item.id, firstEntry);
        continue;
      }
    }

    const dayNum = parseDateKeyToDayNumber(pinnedDate) || 0;
    const entry = {
      rowType: 'pinned',
      slotIndex: chosenSlot ? chosenSlot.slotIndex : -1,
      slotKey: chosenSlot ? chosenSlot.slotKey : `${pinnedDate}__pinned_${item.id}`,
      date: pinnedDate,
      dayNumber: dayNum,
      termId: termObj?.id || item.unitId,
      termName: termObj?.name || 'Scheduled Assessment',
      termWeek: chosenSlot?.termWeek || null,
      cycle: chosenSlot?.cycle || null,
      periodLabel: chosenSlot ? chosenSlot.periodLabel : 'Assessment Block',
      startTime: chosenSlot?.startTime || '',
      weight: periodsNeeded,
      unitId: item.unitId,
      item,
      effectiveTitle: releaseMeta.effectiveTitle,
      releasedToStudents: releaseMeta.releasedToStudents,
      assignmentStatus: releaseMeta.assignmentStatus,
      assignment: releaseMeta.assignment,
      lessonHref: releaseMeta.lessonHref,
      planHref: releaseMeta.planHref,
      worksheetHref: releaseMeta.worksheetHref,
      teacherSlidesHref: releaseMeta.teacherSlidesHref,
      teacherWorksheetHref: releaseMeta.teacherWorksheetHref,
      teacherNote: notesByItemId ? String(notesByItemId[item.id] || '') : '',
      pinnedMissedConflict,
      partIndex: 1,
      partTotal: 1,
    };
    standalonePinnedRows.push(entry);
    pinnedPlacementByItemId.set(item.id, entry);
  }

  /** @type {Array<any>} */
  const scheduledRows = [];
  /** @type {Array<any>} */
  const unscheduledItems = [];
  /** @type {Array<any>} */
  const unitSummaries = [];
  /** @type {Array<{ unitId: string, unitTitle: string, type: string, message: string }>} */
  const warnings = [];

  let liveCursor = 0;

  for (const unit of units) {
    const unitItems = rawItems
      .filter((i) => i.unitId === unit.id)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    const completedPriorItems = unitItems
      .filter((i) => !i.pinnedDate && i.status === 'completed' && i.completedDate)
      .sort((a, b) => String(a.completedDate).localeCompare(String(b.completedDate)) || (a.order || 0) - (b.order || 0));
    const unpinnedItems = unitItems.filter((i) => !i.pinnedDate && !(i.status === 'completed' && i.completedDate));
    const pinnedItems = unitItems.filter((i) => Boolean(i.pinnedDate));

    for (const priorItem of completedPriorItems) {
      const releaseMeta = resolveItemReleaseMeta(priorItem, assignmentMap, nowMs);
      scheduledRows.push({
        rowType: 'completed-prior',
        slotIndex: -1,
        slotKey: `prior_${priorItem.completedDate}__${priorItem.id}`,
        date: String(priorItem.completedDate),
        dayNumber: parseDateKeyToDayNumber(String(priorItem.completedDate)) || 0,
        termId: unit.preferredTermId || 't1',
        termName: '2026 Step Up',
        termWeek: null,
        cycle: null,
        periodLabel: '2026 Step Up',
        startTime: '',
        weight: Math.max(1, Number(priorItem.periodsNeeded) || 1),
        unitId: unit.id,
        item: priorItem,
        effectiveTitle: releaseMeta.effectiveTitle,
        releasedToStudents: releaseMeta.releasedToStudents,
        assignmentStatus: releaseMeta.assignmentStatus,
        assignment: releaseMeta.assignment,
        lessonHref: releaseMeta.lessonHref,
        planHref: releaseMeta.planHref,
        worksheetHref: releaseMeta.worksheetHref,
        teacherSlidesHref: releaseMeta.teacherSlidesHref,
        teacherWorksheetHref: releaseMeta.teacherWorksheetHref,
        teacherNote: notesByItemId ? String(notesByItemId[priorItem.id] || '') : '',
        partIndex: 1,
        partTotal: 1,
        shiftedPastBuffer: false,
      });
    }

    // Advance to preferred term start if current cursor is earlier than that term
    let unitStartCursor = liveCursor;
    if (unit.preferredTermId) {
      const termFirstIdx = slots.findIndex((s) => s.termId === unit.preferredTermId);
      if (termFirstIdx !== -1 && termFirstIdx > unitStartCursor) {
        unitStartCursor = termFirstIdx;
      }
    }

    // Count pinned assessment slots that actually consume regular calendar slots inside this unit
    let pinnedInTermPeriods = 0;
    let lastInTermPinnedOrder = -1;
    let lastInTermPinnedLastSlotIdx = -1;
    for (const pi of pinnedItems) {
      let itemLastSlotIdx = -1;
      for (const [slotIdx, pinnedList] of pinnedOnSlot.entries()) {
        for (const pr of pinnedList) {
          if (pr.item?.id === pi.id) {
            pinnedInTermPeriods += pr.weight || 1;
            if (slotIdx > itemLastSlotIdx) itemLastSlotIdx = slotIdx;
          }
        }
      }
      if (itemLastSlotIdx >= 0 && (Number(pi.order) || 0) >= lastInTermPinnedOrder) {
        lastInTermPinnedOrder = Number(pi.order) || 0;
        lastInTermPinnedLastSlotIdx = itemLastSlotIdx;
      }
    }

    const plannedUnpinnedPeriods = unpinnedItems.reduce((sum, i) => sum + Math.max(1, Number(i.periodsNeeded) || 1), 0);
    const bufferAllocated = Math.max(0, Number(unit.bufferPeriods) || 0);
    const hasTargetBudget = unit.targetPeriods != null && Number(unit.targetPeriods) > 0;
    const openPeriods = hasTargetBudget
      ? Math.max(0, Number(unit.targetPeriods) - plannedUnpinnedPeriods - bufferAllocated - pinnedInTermPeriods)
      : 0;

    // Split unpinned items around the last in-term CAT so post-CAT exam revision sits after the CAT
    const postCatItems = lastInTermPinnedOrder >= 0
      ? unpinnedItems.filter((i) => (Number(i.order) || 0) > lastInTermPinnedOrder)
      : [];
    const preCatAll = postCatItems.length > 0
      ? unpinnedItems.filter((i) => (Number(i.order) || 0) < lastInTermPinnedOrder)
      : unpinnedItems;

    // Keep trailing revision items after Open Lesson Slots so filling an open slot inserts before unit revision
    let trailingRevCount = 0;
    for (let idx = preCatAll.length - 1; idx >= 0; idx -= 1) {
      if (preCatAll[idx].kind === 'revision') {
        trailingRevCount += 1;
      } else {
        break;
      }
    }
    const preCatCore = trailingRevCount > 0 ? preCatAll.slice(0, preCatAll.length - trailingRevCount) : preCatAll;
    const preCatTrailingRev = trailingRevCount > 0 ? preCatAll.slice(preCatAll.length - trailingRevCount) : [];

    /** @type {Array<{ isOpenSlot: boolean, item?: any, openSlotIndex?: number, openSlotTotal?: number, periodsNeeded: number }>} */
    const preCatEntries = [
      ...preCatCore.map((item) => ({ isOpenSlot: false, item, periodsNeeded: Math.max(1, Number(item.periodsNeeded) || 1) })),
      ...Array.from({ length: openPeriods }, (_, idx) => ({
        isOpenSlot: true,
        openSlotIndex: idx + 1,
        openSlotTotal: openPeriods,
        periodsNeeded: 1,
      })),
      ...preCatTrailingRev.map((item) => ({ isOpenSlot: false, item, periodsNeeded: Math.max(1, Number(item.periodsNeeded) || 1) })),
    ];

    // 1. Compute baseline unit window (no missed slots: preCatEntries + buffer + optional postCatItems)
    let baselinePreCatLessonsEndIdx = unitStartCursor - 1;
    let scanBaseline = unitStartCursor;
    for (const entry of preCatEntries) {
      let itemBaselineLeft = entry.periodsNeeded;
      while (scanBaseline < slots.length && itemBaselineLeft > 0) {
        const s = slots[scanBaseline];
        scanBaseline += 1;
        if (!pinnedSlotIndexes.has(s.slotIndex)) {
          itemBaselineLeft -= s.weight;
          baselinePreCatLessonsEndIdx = s.slotIndex;
        }
      }
    }
    let baselinePreCatEndIdx = baselinePreCatLessonsEndIdx;
    let bufferToReserve = bufferAllocated;
    while (scanBaseline < slots.length && bufferToReserve > 0) {
      const s = slots[scanBaseline];
      scanBaseline += 1;
      if (!pinnedSlotIndexes.has(s.slotIndex)) {
        bufferToReserve -= s.weight;
        baselinePreCatEndIdx = s.slotIndex;
      }
    }

    let baselineEndIdx = baselinePreCatEndIdx;
    if (postCatItems.length > 0) {
      if (lastInTermPinnedLastSlotIdx >= 0 && scanBaseline <= lastInTermPinnedLastSlotIdx) {
        scanBaseline = lastInTermPinnedLastSlotIdx + 1;
      }
      for (const item of postCatItems) {
        let itemBaselineLeft = Math.max(1, Number(item.periodsNeeded) || 1);
        while (scanBaseline < slots.length && itemBaselineLeft > 0) {
          const s = slots[scanBaseline];
          scanBaseline += 1;
          if (!pinnedSlotIndexes.has(s.slotIndex)) {
            itemBaselineLeft -= s.weight;
            baselineEndIdx = s.slotIndex;
          }
        }
      }
    }

    // 2. Schedule pre-CAT items + Open Lesson Slots live (skipping missed slots and pinned slots)
    let cur = unitStartCursor;
    let firstScheduledDate = null;
    let lastScheduledDate = null;
    let lastPreCatSlotIdx = unitStartCursor - 1;
    let lastScheduledSlotIdx = unitStartCursor - 1;
    /** @type {Array<any>} */
    const unitLessonRows = [];

    for (const entry of preCatEntries) {
      let periodsLeft = entry.periodsNeeded;
      const itemAssignedSlots = [];

      while (cur < slots.length && periodsLeft > 0) {
        const slot = slots[cur];
        cur += 1;

        if (pinnedSlotIndexes.has(slot.slotIndex)) {
          continue;
        }
        if (slot.missed) {
          scheduledRows.push({
            rowType: 'missed',
            slotIndex: slot.slotIndex,
            slotKey: slot.slotKey,
            date: slot.date,
            dayNumber: slot.dayNumber,
            termId: slot.termId,
            termName: slot.termName,
            termWeek: slot.termWeek,
            cycle: slot.cycle,
            periodLabel: slot.periodLabel,
            startTime: slot.startTime,
            weight: slot.weight,
            unitId: unit.id,
            missed: slot.missed,
          });
          continue;
        }

        itemAssignedSlots.push(slot);
        periodsLeft -= slot.weight;
        lastPreCatSlotIdx = slot.slotIndex;
        lastScheduledSlotIdx = slot.slotIndex;
        if (!firstScheduledDate) firstScheduledDate = slot.date;
        lastScheduledDate = slot.date;
      }

      if (entry.isOpenSlot) {
        for (const slot of itemAssignedSlots) {
          scheduledRows.push({
            rowType: 'open-slot',
            slotIndex: slot.slotIndex,
            slotKey: slot.slotKey,
            date: slot.date,
            dayNumber: slot.dayNumber,
            termId: slot.termId,
            termName: slot.termName,
            termWeek: slot.termWeek,
            cycle: slot.cycle,
            periodLabel: slot.periodLabel,
            startTime: slot.startTime,
            weight: slot.weight,
            unitId: unit.id,
            openSlotIndex: entry.openSlotIndex,
            openSlotTotal: entry.openSlotTotal,
            effectiveTitle: `Open Lesson Slot (${entry.openSlotIndex}/${entry.openSlotTotal})`,
            shiftedPastBuffer: baselinePreCatEndIdx >= unitStartCursor && slot.slotIndex > baselinePreCatEndIdx,
          });
        }
        continue;
      }

      const item = entry.item;
      const releaseMeta = resolveItemReleaseMeta(item, assignmentMap, nowMs);
      if (itemAssignedSlots.length === 0) {
        unscheduledItems.push({
          unitId: unit.id,
          unitTitle: unit.title,
          item,
          effectiveTitle: releaseMeta.effectiveTitle,
          reason: 'Out of calendar slots before end of school year.',
        });
        continue;
      }

      if (periodsLeft > 0) {
        unscheduledItems.push({
          unitId: unit.id,
          unitTitle: unit.title,
          item,
          effectiveTitle: releaseMeta.effectiveTitle,
          reason: `Partially placed (${periodsLeft} period(s) past end of Term 4).`,
        });
      }

      itemAssignedSlots.forEach((slot, partIdx) => {
        const row = {
          rowType: 'lesson',
          slotIndex: slot.slotIndex,
          slotKey: slot.slotKey,
          date: slot.date,
          dayNumber: slot.dayNumber,
          termId: slot.termId,
          termName: slot.termName,
          termWeek: slot.termWeek,
          cycle: slot.cycle,
          periodLabel: slot.periodLabel,
          startTime: slot.startTime,
          weight: slot.weight,
          unitId: unit.id,
          item,
          effectiveTitle: releaseMeta.effectiveTitle,
          releasedToStudents: releaseMeta.releasedToStudents,
          assignmentStatus: releaseMeta.assignmentStatus,
          assignment: releaseMeta.assignment,
          lessonHref: releaseMeta.lessonHref,
          planHref: releaseMeta.planHref,
          worksheetHref: releaseMeta.worksheetHref,
          teacherSlidesHref: releaseMeta.teacherSlidesHref,
          teacherWorksheetHref: releaseMeta.teacherWorksheetHref,
          teacherNote: notesByItemId ? String(notesByItemId[item.id] || '') : '',
          partIndex: partIdx + 1,
          partTotal: itemAssignedSlots.length,
          shiftedPastBuffer: baselinePreCatEndIdx >= unitStartCursor && slot.slotIndex > baselinePreCatEndIdx,
        };
        scheduledRows.push(row);
        unitLessonRows.push(row);
      });
    }

    // 2b. Schedule post-CAT items (e.g. Semester 1 / Semester 2 Exam Revision) after the unit's CAT
    if (postCatItems.length > 0) {
      if (lastInTermPinnedLastSlotIdx >= 0 && cur <= lastInTermPinnedLastSlotIdx) {
        cur = lastInTermPinnedLastSlotIdx + 1;
      }
      for (const item of postCatItems) {
        let periodsLeft = Math.max(1, Number(item.periodsNeeded) || 1);
        const itemAssignedSlots = [];
        while (cur < slots.length && periodsLeft > 0) {
          const slot = slots[cur];
          cur += 1;
          if (pinnedSlotIndexes.has(slot.slotIndex)) continue;
          if (slot.missed) {
            scheduledRows.push({
              rowType: 'missed',
              slotIndex: slot.slotIndex,
              slotKey: slot.slotKey,
              date: slot.date,
              dayNumber: slot.dayNumber,
              termId: slot.termId,
              termName: slot.termName,
              termWeek: slot.termWeek,
              cycle: slot.cycle,
              periodLabel: slot.periodLabel,
              startTime: slot.startTime,
              weight: slot.weight,
              unitId: unit.id,
              missed: slot.missed,
            });
            continue;
          }
          itemAssignedSlots.push(slot);
          periodsLeft -= slot.weight;
          lastScheduledSlotIdx = slot.slotIndex;
          if (!firstScheduledDate) firstScheduledDate = slot.date;
          lastScheduledDate = slot.date;
        }

        const releaseMeta = resolveItemReleaseMeta(item, assignmentMap, nowMs);
        if (itemAssignedSlots.length === 0) {
          unscheduledItems.push({
            unitId: unit.id,
            unitTitle: unit.title,
            item,
            effectiveTitle: releaseMeta.effectiveTitle,
            reason: 'Out of calendar slots before end of school year.',
          });
          continue;
        }
        if (periodsLeft > 0) {
          unscheduledItems.push({
            unitId: unit.id,
            unitTitle: unit.title,
            item,
            effectiveTitle: releaseMeta.effectiveTitle,
            reason: `Partially placed (${periodsLeft} period(s) past end of Term 4).`,
          });
        }
        itemAssignedSlots.forEach((slot, partIdx) => {
          const row = {
            rowType: 'lesson',
            slotIndex: slot.slotIndex,
            slotKey: slot.slotKey,
            date: slot.date,
            dayNumber: slot.dayNumber,
            termId: slot.termId,
            termName: slot.termName,
            termWeek: slot.termWeek,
            cycle: slot.cycle,
            periodLabel: slot.periodLabel,
            startTime: slot.startTime,
            weight: slot.weight,
            unitId: unit.id,
            item,
            effectiveTitle: releaseMeta.effectiveTitle,
            releasedToStudents: releaseMeta.releasedToStudents,
            assignmentStatus: releaseMeta.assignmentStatus,
            assignment: releaseMeta.assignment,
            lessonHref: releaseMeta.lessonHref,
            planHref: releaseMeta.planHref,
            worksheetHref: releaseMeta.worksheetHref,
            teacherSlidesHref: releaseMeta.teacherSlidesHref,
            teacherWorksheetHref: releaseMeta.teacherWorksheetHref,
            teacherNote: notesByItemId ? String(notesByItemId[item.id] || '') : '',
            partIndex: partIdx + 1,
            partTotal: itemAssignedSlots.length,
            shiftedPastBuffer: baselineEndIdx >= unitStartCursor && slot.slotIndex > baselineEndIdx,
          };
          scheduledRows.push(row);
          unitLessonRows.push(row);
        });
      }
    }

    // 3. Account for missed slots & remaining buffer inside baseline pre-CAT buffer window
    let missedPeriodsInUnit = 0;
    const preCatScanEnd = Math.max(baselinePreCatEndIdx, lastPreCatSlotIdx);
    const totalUnitScanEnd = Math.max(baselineEndIdx, lastScheduledSlotIdx);
    for (let idx = unitStartCursor; idx <= totalUnitScanEnd && idx < slots.length; idx += 1) {
      const s = slots[idx];
      if (s.missed) {
        missedPeriodsInUnit += s.weight;
        if (idx > lastPreCatSlotIdx && idx <= baselinePreCatEndIdx) {
          scheduledRows.push({
            rowType: 'missed',
            slotIndex: s.slotIndex,
            slotKey: s.slotKey,
            date: s.date,
            dayNumber: s.dayNumber,
            termId: s.termId,
            termName: s.termName,
            termWeek: s.termWeek,
            cycle: s.cycle,
            periodLabel: s.periodLabel,
            startTime: s.startTime,
            weight: s.weight,
            unitId: unit.id,
            missed: s.missed,
          });
        }
      }
    }

    let rawBufferRemainingPeriods = 0;
    if (lastPreCatSlotIdx < baselinePreCatEndIdx) {
      for (let idx = Math.max(unitStartCursor, lastPreCatSlotIdx + 1); idx <= baselinePreCatEndIdx && idx < slots.length; idx += 1) {
        const s = slots[idx];
        if (!s.missed && !pinnedSlotIndexes.has(s.slotIndex)) {
          rawBufferRemainingPeriods += s.weight;
          scheduledRows.push({
            rowType: 'buffer',
            slotIndex: s.slotIndex,
            slotKey: s.slotKey,
            date: s.date,
            dayNumber: s.dayNumber,
            termId: s.termId,
            termName: s.termName,
            termWeek: s.termWeek,
            cycle: s.cycle,
            periodLabel: s.periodLabel,
            startTime: s.startTime,
            weight: s.weight,
            unitId: unit.id,
          });
        }
      }
    }

    const bufferRemainingPeriods = Math.min(bufferAllocated, rawBufferRemainingPeriods);
    const bufferUsedPeriods = Math.min(bufferAllocated, Math.max(0, bufferAllocated - bufferRemainingPeriods));
    let overflowPeriods = 0;
    if (lastPreCatSlotIdx > baselinePreCatEndIdx && baselinePreCatEndIdx >= unitStartCursor) {
      for (let idx = baselinePreCatEndIdx + 1; idx <= preCatScanEnd && idx < slots.length; idx += 1) {
        const s = slots[idx];
        if (!s.missed && !pinnedSlotIndexes.has(s.slotIndex)) {
          overflowPeriods += s.weight;
        }
      }
    } else if (postCatItems.length > 0 && lastScheduledSlotIdx > baselineEndIdx && baselineEndIdx >= unitStartCursor) {
      for (let idx = baselineEndIdx + 1; idx <= lastScheduledSlotIdx && idx < slots.length; idx += 1) {
        const s = slots[idx];
        if (!s.missed && !pinnedSlotIndexes.has(s.slotIndex)) {
          overflowPeriods += s.weight;
        }
      }
    }

    // 4. Detect collisions with pinned CATs in this unit (compare against prerequisite items ordered before each CAT)
    /** @type {Array<string>} */
    const unitCollisions = [];
    for (const pinnedItem of pinnedItems) {
      const placed = pinnedPlacementByItemId.get(pinnedItem.id);
      if (!placed) continue;
      if (placed.pinnedMissedConflict) {
        const msg = `${pinnedItem.title} on ${formatTimelineDateKey(placed.date)} falls on a slot marked missed.`;
        unitCollisions.push(msg);
        warnings.push({ unitId: unit.id, unitTitle: unit.title, type: 'missed-cat-conflict', message: msg });
      }
      const pinnedOrder = Number(pinnedItem.order) || 0;
      let latestPrereqDate = null;
      for (const row of unitLessonRows) {
        const rowOrder = Number(row.item?.order) || 0;
        if (rowOrder < pinnedOrder && (!latestPrereqDate || row.date > latestPrereqDate)) {
          latestPrereqDate = row.date;
        }
      }
      if (latestPrereqDate && placed.date < latestPrereqDate) {
        const msg = `${pinnedItem.title} stays fixed on ${formatTimelineDateKey(placed.date)}, while preceding lessons now finish ${formatTimelineDateKey(latestPrereqDate)}.`;
        unitCollisions.push(msg);
        warnings.push({ unitId: unit.id, unitTitle: unit.title, type: 'cat-collision', message: msg });
      }
    }

    if (overflowPeriods > 0) {
      warnings.push({
        unitId: unit.id,
        unitTitle: unit.title,
        type: 'buffer-overflow',
        message: `${unit.title} exceeded its ${bufferAllocated}-period buffer by ${overflowPeriods} period(s).`,
      });
    }

    const baselineEndDate = baselineEndIdx >= unitStartCursor && slots[baselineEndIdx]
      ? slots[baselineEndIdx].date
      : lastScheduledDate;
    const unitEndDisplayDate = lastInTermPinnedLastSlotIdx >= 0 && slots[lastInTermPinnedLastSlotIdx] && (!lastScheduledDate || slots[lastInTermPinnedLastSlotIdx].date > lastScheduledDate)
      ? slots[lastInTermPinnedLastSlotIdx].date
      : lastScheduledDate;

    unitSummaries.push({
      id: unit.id,
      title: unit.title,
      order: unit.order,
      preferredTermId: unit.preferredTermId || 't1',
      targetPeriods: hasTargetBudget ? Number(unit.targetPeriods) : null,
      plannedPeriods: plannedUnpinnedPeriods,
      openPeriods,
      pinnedPeriods: pinnedInTermPeriods,
      bufferAllocated,
      bufferUsed: bufferUsedPeriods,
      bufferRemaining: bufferRemainingPeriods,
      missedPeriodsInUnit,
      overflowPeriods,
      bufferNote: unit.bufferNote || '',
      firstDate: firstScheduledDate,
      lastDate: unitEndDisplayDate,
      baselineEndDate,
      collisions: unitCollisions,
      pinnedAssessments: pinnedItems.map((pi) => ({
        item: pi,
        placement: pinnedPlacementByItemId.get(pi.id) || null,
      })),
      lessonCount: unpinnedItems.length,
    });

    // Downstream unit starts after baseline window OR actual end OR unit's final in-term pinned CAT
    liveCursor = Math.max(cur, baselineEndIdx + 1, lastInTermPinnedLastSlotIdx + 1);
  }

  // Merge pinned assessment rows into scheduledRows in chronological order
  const pinnedDates = new Set();
  for (const pinnedRows of pinnedOnSlot.values()) {
    for (const pr of pinnedRows) {
      if (pr?.date) pinnedDates.add(String(pr.date));
    }
    scheduledRows.push(...pinnedRows);
  }
  for (const pr of standalonePinnedRows) {
    if (pr?.date) pinnedDates.add(String(pr.date));
  }
  scheduledRows.push(...standalonePinnedRows);

  // Identify post-exam Term 4 cutoff (after latest Term 4 exam-period holiday, e.g. 2027-11-16)
  const term4ExamDates = holidayEvents
    .filter((h) => h.termId === 't4' && h.category === 'exam-period')
    .map((h) => String(h.date))
    .sort();
  const postExamCutoffDate = term4ExamDates.length > 0 ? term4ExamDates[term4ExamDates.length - 1] : '';

  /** @type {Array<any>} */
  const postExamRows = [];
  if (postExamCutoffDate) {
    const postSlots = [];
    for (let idx = liveCursor; idx < slots.length; idx += 1) {
      const slot = slots[idx];
      if (slot.date > postExamCutoffDate && !pinnedSlotIndexes.has(slot.slotIndex)) {
        postSlots.push(slot);
      }
    }
    const postActiveCount = postSlots.filter((s) => !s.missed).length;
    let postOpenIdx = 0;
    for (const slot of postSlots) {
      if (slot.missed) {
        postExamRows.push({
          rowType: 'missed',
          slotIndex: slot.slotIndex,
          slotKey: slot.slotKey,
          date: slot.date,
          dayNumber: slot.dayNumber,
          termId: slot.termId,
          termName: slot.termName,
          termWeek: slot.termWeek,
          cycle: slot.cycle,
          periodLabel: slot.periodLabel,
          startTime: slot.startTime,
          weight: slot.weight,
          unitId: 'post-exam-step-up',
          missed: slot.missed,
        });
      } else {
        postOpenIdx += 1;
        postExamRows.push({
          rowType: 'post-exam-open',
          slotIndex: slot.slotIndex,
          slotKey: slot.slotKey,
          date: slot.date,
          dayNumber: slot.dayNumber,
          termId: slot.termId,
          termName: slot.termName,
          termWeek: slot.termWeek,
          cycle: slot.cycle,
          periodLabel: slot.periodLabel,
          startTime: slot.startTime,
          weight: slot.weight,
          unitId: 'post-exam-step-up',
          openSlotIndex: postOpenIdx,
          openSlotTotal: postActiveCount,
          effectiveTitle: `Post-Exam / Step-Up Open Slot (${postOpenIdx}/${postActiveCount})`,
        });
      }
    }
  }

  // Assign auto-cancelled slots (non-school, whole-school event, Year 8 Camp, exam period without a pinned exam on that day)
  // to their enclosing unit (or Post-Exam Term 4 section) without consuming any unit buffer or manual missed counts.
  const unitBoundaries = unitSummaries.map((u, idx) => {
    const nextStart = unitSummaries[idx + 1]?.firstDate || '9999-12-31';
    return { id: u.id, firstDate: u.firstDate || '9999-12-31', nextStart };
  });
  let autoCancelledCount = 0;
  for (const ac of autoCancelledSlots) {
    if (pinnedDates.has(ac.date)) continue;
    if (postExamCutoffDate && ac.date > postExamCutoffDate && postExamRows.length > 0) {
      autoCancelledCount += 1;
      postExamRows.push({
        rowType: 'auto-cancelled',
        slotIndex: -1,
        slotKey: ac.slotKey,
        date: ac.date,
        dayNumber: ac.dayNumber,
        termId: ac.termId,
        termName: ac.termName,
        termWeek: ac.termWeek,
        cycle: ac.cycle,
        periodLabel: ac.periodLabel,
        startTime: ac.startTime,
        weight: ac.weight,
        unitId: 'post-exam-step-up',
        holidayName: ac.holidayName,
        holidayCategory: ac.holidayCategory,
      });
      continue;
    }
    let targetUnitId = unitBoundaries[0]?.id || '';
    for (let i = 0; i < unitBoundaries.length; i += 1) {
      const b = unitBoundaries[i];
      if (i === 0 && ac.date < b.nextStart) {
        targetUnitId = b.id;
        break;
      }
      if (ac.date >= b.firstDate && ac.date < b.nextStart) {
        targetUnitId = b.id;
        break;
      }
      if (i === unitBoundaries.length - 1 && ac.date >= b.firstDate) {
        targetUnitId = b.id;
      }
    }
    if (!targetUnitId) continue;
    autoCancelledCount += 1;
    scheduledRows.push({
      rowType: 'auto-cancelled',
      slotIndex: -1,
      slotKey: ac.slotKey,
      date: ac.date,
      dayNumber: ac.dayNumber,
      termId: ac.termId,
      termName: ac.termName,
      termWeek: ac.termWeek,
      cycle: ac.cycle,
      periodLabel: ac.periodLabel,
      startTime: ac.startTime,
      weight: ac.weight,
      unitId: targetUnitId,
      holidayName: ac.holidayName,
      holidayCategory: ac.holidayCategory,
    });
  }

  scheduledRows.sort((a, b) => {
    const cmpDate = String(a.date).localeCompare(String(b.date));
    if (cmpDate !== 0) return cmpDate;
    const idxA = typeof a.slotIndex === 'number' && a.slotIndex >= 0 ? a.slotIndex : 99999;
    const idxB = typeof b.slotIndex === 'number' && b.slotIndex >= 0 ? b.slotIndex : 99999;
    if (idxA !== idxB) return idxA - idxB;
    return String(a.rowType).localeCompare(String(b.rowType));
  });

  postExamRows.sort((a, b) => {
    const cmpDate = String(a.date).localeCompare(String(b.date));
    if (cmpDate !== 0) return cmpDate;
    const idxA = typeof a.slotIndex === 'number' && a.slotIndex >= 0 ? a.slotIndex : 99999;
    const idxB = typeof b.slotIndex === 'number' && b.slotIndex >= 0 ? b.slotIndex : 99999;
    return idxA - idxB;
  });

  // Mark Today / Past / Up Next (completed-prior rows are always past; auto-cancelled rows are never Up Next)
  let upNextRowKey = null;
  for (const row of scheduledRows) {
    if (row.rowType === 'completed-prior') {
      row.isPast = true;
      row.isToday = false;
      row.isUpNext = false;
      continue;
    }
    const isPast = row.date < effectiveTodayKey;
    const isToday = row.date === effectiveTodayKey;
    row.isPast = isPast;
    row.isToday = isToday;
    if (!upNextRowKey && !isPast && (row.rowType === 'lesson' || row.rowType === 'pinned')) {
      upNextRowKey = row.slotKey + '__' + (row.item?.id || row.rowType);
      row.isUpNext = true;
    } else {
      row.isUpNext = false;
    }
  }

  const nextLessonRow = scheduledRows.find((r) => r.isUpNext) || scheduledRows.find((r) => r.rowType === 'lesson') || null;
  const upcomingPinnedCat = scheduledRows.find((r) => r.rowType === 'pinned' && r.date >= effectiveTodayKey) || scheduledRows.find((r) => r.rowType === 'pinned') || null;
  const currentUnitSummary = nextLessonRow
    ? unitSummaries.find((u) => u.id === nextLessonRow.unitId) || unitSummaries[0] || null
    : unitSummaries[0] || null;
  const totalOpenSlotsCount = unitSummaries.reduce((sum, u) => sum + (u.openPeriods || 0), 0);
  const postExamOpenCount = postExamRows.filter((r) => r.rowType === 'post-exam-open').length;
  const postExamDates = postExamRows.filter((r) => r.rowType === 'post-exam-open').map((r) => r.date);

  return {
    todayKey: effectiveTodayKey,
    totalCalendarSlots: slots.length,
    missedCount: Array.isArray(plan?.missedSlots) ? plan.missedSlots.length : 0,
    autoCancelledCount,
    totalOpenSlotsCount,
    postExamOpenCount,
    postExamSection: {
      id: 'post-exam-step-up',
      title: 'Post-Exam / Step-Up Open Slots (Term 4)',
      termId: 't4',
      firstDate: postExamDates[0] || null,
      lastDate: postExamDates[postExamDates.length - 1] || null,
      openCount: postExamOpenCount,
      rows: postExamRows,
    },
    holidayEvents,
    rows: scheduledRows,
    unitSummaries,
    unscheduledItems,
    warnings,
    nextLessonRow,
    upcomingPinnedCat,
    currentUnitSummary,
  };
}
