import {
  CHECKLIST_SHIFT_WINDOWS,
  type ChecklistShift,
  type ChecklistTemplateCode,
} from '../../config/constants';

/**
 * Pure Africa/Cairo time helpers for the daily checklist (spec 003
 * FR-014/FR-017/FR-018/FR-034/FR-044/FR-045/FR-049, research R3).
 *
 * Everything is derived from the IANA zone rules via Intl — Egypt observes
 * DST, so a fixed UTC offset would bucket shifts wrong for part of the
 * year. A `serviceDate` is a Cairo calendar date string (YYYY-MM-DD);
 * instants are UTC Dates. No function here reads the wall clock except
 * through an explicit `now` parameter default.
 */

export const CAIRO_TIME_ZONE = 'Africa/Cairo';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isServiceDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = parseServiceDate(value);
  return formatServiceDate(parsed) === value;
}

function parseServiceDate(serviceDate: string): Date {
  const [year, month, day] = serviceDate.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

function formatServiceDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Calendar arithmetic on a serviceDate (DST-free: dates, not instants). */
export function addServiceDays(serviceDate: string, days: number): string {
  const date = parseServiceDate(serviceDate);
  date.setUTCDate(date.getUTCDate() + days);
  return formatServiceDate(date);
}

export interface CairoWallClock {
  serviceDate: string;
  hour: number;
  minute: number;
  second: number;
}

/** Cairo wall-clock reading of an instant. Midnight belongs to the new date. */
export function cairoWallClock(instant: Date): CairoWallClock {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAIRO_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    serviceDate: `${byType.year}-${byType.month}-${byType.day}`,
    // h23 can render midnight as 24 in some ICU versions; normalize.
    hour: Number(byType.hour) % 24,
    minute: Number(byType.minute),
    second: Number(byType.second),
  };
}

/** Africa/Cairo calendar date (YYYY-MM-DD) for an instant. */
export function cairoDateString(now: Date = new Date()): string {
  return cairoWallClock(now).serviceDate;
}

/**
 * UTC instant of a Cairo wall-clock time. Iteratively resolves the zone
 * offset at the candidate instant, which is exact outside the skipped /
 * repeated DST hours (shift boundaries at 08:00/16:00/24:00 never fall in
 * them — Egypt transitions at midnight, and 24:00 is resolved as the next
 * date's 00:00, the first instant of the new Cairo day).
 */
export function cairoWallTimeToUtc(
  serviceDate: string,
  hour: number,
  minute = 0,
  second = 0,
): Date {
  const dayOffset = Math.floor(hour / 24);
  const date = dayOffset === 0 ? serviceDate : addServiceDays(serviceDate, dayOffset);
  const wallHour = hour % 24;
  const [year, month, day] = date.split('-').map(Number);
  const targetWallAsUtc = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, wallHour, minute, second);

  let candidate = targetWallAsUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const wall = cairoWallClock(new Date(candidate));
    const [wallYear, wallMonth, wallDay] = wall.serviceDate.split('-').map(Number);
    const candidateWallAsUtc = Date.UTC(
      wallYear ?? 1970,
      (wallMonth ?? 1) - 1,
      wallDay ?? 1,
      wall.hour,
      wall.minute,
      wall.second,
    );
    const drift = targetWallAsUtc - candidateWallAsUtc;
    if (drift === 0) break;
    candidate += drift;
  }
  return new Date(candidate);
}

export interface ShiftWindow {
  /** Inclusive shift start instant. */
  start: Date;
  /** Exclusive shift end instant (next shift / next Cairo day begins). */
  end: Date;
}

/** MORNING 08:00–16:00, EVENING 16:00–24:00 Africa/Cairo (FR-034). */
export function shiftWindow(serviceDate: string, shift: ChecklistShift): ShiftWindow {
  const { startHour, endHour } = CHECKLIST_SHIFT_WINDOWS[shift];
  return {
    start: cairoWallTimeToUtc(serviceDate, startHour),
    end: cairoWallTimeToUtc(serviceDate, endHour),
  };
}

/** Shift containing an instant, or null in the 00:00–08:00 gap. */
export function shiftAt(instant: Date): ChecklistShift | null {
  const { hour } = cairoWallClock(instant);
  if (hour >= CHECKLIST_SHIFT_WINDOWS.MORNING.startHour && hour < CHECKLIST_SHIFT_WINDOWS.MORNING.endHour) {
    return 'MORNING';
  }
  if (hour >= CHECKLIST_SHIFT_WINDOWS.EVENING.startHour) {
    return 'EVENING';
  }
  return null;
}

/**
 * Late cutoff (FR-044): submissions for a serviceDate are accepted until
 * the end of the NEXT Cairo calendar day. Returned as the exclusive bound
 * (start of serviceDate + 2 days); `now < cutoff` accepts.
 */
export function lateCutoff(serviceDate: string): Date {
  return cairoWallTimeToUtc(addServiceDays(serviceDate, 2), 0);
}

export function isPastLateCutoff(serviceDate: string, now: Date): boolean {
  return now.getTime() >= lateCutoff(serviceDate).getTime();
}

/**
 * On-time window end (FR-049): receiving templates are on time when the
 * inspection happens within the first 2 hours of the shift; DC maintenance
 * any time within the morning shift. Exclusive bound.
 */
export function onTimeWindowEnd(
  templateCode: ChecklistTemplateCode,
  serviceDate: string,
  shift: ChecklistShift,
): Date {
  const window = shiftWindow(serviceDate, shift);
  if (templateCode === 'DC_MAINTENANCE') return window.end;
  return new Date(window.start.getTime() + 2 * 60 * 60 * 1000);
}

export function isLateInspection(
  templateCode: ChecklistTemplateCode,
  serviceDate: string,
  shift: ChecklistShift,
  inspectedAt: Date,
): boolean {
  return inspectedAt.getTime() >= onTimeWindowEnd(templateCode, serviceDate, shift).getTime();
}

/** Day of week for a serviceDate: 0 = Sunday … 6 = Saturday. */
export function serviceDateWeekday(serviceDate: string): number {
  return parseServiceDate(serviceDate).getUTCDay();
}

export function isSaturday(serviceDate: string): boolean {
  return serviceDateWeekday(serviceDate) === 6;
}

/** Saturday starting the reporting week containing a serviceDate (FR-045). */
export function weekStartSaturday(serviceDate: string): string {
  const daysSinceSaturday = (serviceDateWeekday(serviceDate) + 1) % 7;
  return addServiceDays(serviceDate, -daysSinceSaturday);
}

/** True once a shift has fully ended at `now` (report denominator rule). */
export function hasShiftEnded(
  serviceDate: string,
  shift: ChecklistShift,
  now: Date,
): boolean {
  return now.getTime() >= shiftWindow(serviceDate, shift).end.getTime();
}

export function hasShiftStarted(
  serviceDate: string,
  shift: ChecklistShift,
  now: Date,
): boolean {
  return now.getTime() >= shiftWindow(serviceDate, shift).start.getTime();
}
