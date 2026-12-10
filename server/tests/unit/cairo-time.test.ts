import { describe, expect, it } from 'vitest';
import {
  addServiceDays,
  cairoDateString,
  cairoWallClock,
  cairoWallTimeToUtc,
  hasShiftEnded,
  isLateInspection,
  isPastLateCutoff,
  isSaturday,
  isServiceDate,
  lateCutoff,
  onTimeWindowEnd,
  shiftAt,
  shiftWindow,
  weekStartSaturday,
} from '../../src/shared/utils/cairoTime';

// Spec 003 T019: pure Cairo time — serviceDate/shift derivation, windows,
// late cutoff end-of-next-day, Saturday weekStart, denominators.
// FR-014/FR-017/FR-018/FR-034/FR-044/FR-045/FR-049.

describe('cairoTime service dates', () => {
  it('validates real calendar dates only', () => {
    expect(isServiceDate('2026-12-10')).toBe(true);
    expect(isServiceDate('2026-02-29')).toBe(false);
    expect(isServiceDate('2024-02-29')).toBe(true);
    expect(isServiceDate('10/12/2026')).toBe(false);
    expect(isServiceDate('2026-13-01')).toBe(false);
  });

  it('adds calendar days across month and year boundaries', () => {
    expect(addServiceDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addServiceDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addServiceDays('2026-12-10', 2)).toBe('2026-12-12');
  });

  it('midnight belongs to the new Cairo date', () => {
    // 22:00Z in winter (UTC+2) is exactly 00:00 Cairo next day.
    const instant = new Date('2026-01-15T22:00:00Z');
    expect(cairoDateString(instant)).toBe('2026-01-16');
    expect(cairoWallClock(instant)).toMatchObject({ hour: 0, minute: 0 });
    expect(cairoDateString(new Date('2026-01-15T21:59:59Z'))).toBe('2026-01-15');
  });
});

describe('cairoTime wall time conversion (DST-aware)', () => {
  it('winter offset is UTC+2 and summer offset is UTC+3', () => {
    expect(cairoWallTimeToUtc('2026-01-15', 8).toISOString()).toBe(
      '2026-01-15T06:00:00.000Z',
    );
    expect(cairoWallTimeToUtc('2026-07-15', 8).toISOString()).toBe(
      '2026-07-15T05:00:00.000Z',
    );
  });

  it('24:00 resolves to the next Cairo day start', () => {
    expect(cairoWallTimeToUtc('2026-01-15', 24).toISOString()).toBe(
      '2026-01-15T22:00:00.000Z',
    );
    expect(cairoDateString(cairoWallTimeToUtc('2026-01-15', 24))).toBe('2026-01-16');
  });

  it('round-trips wall clock readings', () => {
    const instant = cairoWallTimeToUtc('2026-07-15', 16, 30);
    expect(cairoWallClock(instant)).toMatchObject({
      serviceDate: '2026-07-15',
      hour: 16,
      minute: 30,
    });
  });
});

describe('cairoTime shifts and windows', () => {
  it('morning is 08:00-16:00 and evening 16:00-24:00 Cairo', () => {
    const morning = shiftWindow('2026-01-15', 'MORNING');
    expect(morning.start.toISOString()).toBe('2026-01-15T06:00:00.000Z');
    expect(morning.end.toISOString()).toBe('2026-01-15T14:00:00.000Z');
    const evening = shiftWindow('2026-01-15', 'EVENING');
    expect(evening.start.toISOString()).toBe('2026-01-15T14:00:00.000Z');
    expect(evening.end.toISOString()).toBe('2026-01-15T22:00:00.000Z');
  });

  it('shiftAt has a 00:00-08:00 gap', () => {
    expect(shiftAt(cairoWallTimeToUtc('2026-01-15', 7, 59))).toBeNull();
    expect(shiftAt(cairoWallTimeToUtc('2026-01-15', 8))).toBe('MORNING');
    expect(shiftAt(cairoWallTimeToUtc('2026-01-15', 15, 59))).toBe('MORNING');
    expect(shiftAt(cairoWallTimeToUtc('2026-01-15', 16))).toBe('EVENING');
    expect(shiftAt(cairoWallTimeToUtc('2026-01-15', 23, 59))).toBe('EVENING');
    expect(shiftAt(cairoWallTimeToUtc('2026-01-16', 0))).toBeNull();
  });

  it('receiving on-time window is the first 2 hours; maintenance is the whole morning', () => {
    expect(
      onTimeWindowEnd('DC_RECEIVING', '2026-01-15', 'MORNING').toISOString(),
    ).toBe('2026-01-15T08:00:00.000Z'); // 10:00 Cairo
    expect(
      onTimeWindowEnd('CCTV_RECEIVING', '2026-01-15', 'EVENING').toISOString(),
    ).toBe('2026-01-15T16:00:00.000Z'); // 18:00 Cairo
    expect(
      onTimeWindowEnd('DC_MAINTENANCE', '2026-01-15', 'MORNING').toISOString(),
    ).toBe('2026-01-15T14:00:00.000Z'); // 16:00 Cairo
  });

  it('late is judged on inspectedAt against the window (boundary is late)', () => {
    const onTime = cairoWallTimeToUtc('2026-01-15', 9, 59);
    const boundary = cairoWallTimeToUtc('2026-01-15', 10, 0);
    expect(isLateInspection('DC_RECEIVING', '2026-01-15', 'MORNING', onTime)).toBe(false);
    expect(isLateInspection('DC_RECEIVING', '2026-01-15', 'MORNING', boundary)).toBe(true);
    expect(isLateInspection('DC_MAINTENANCE', '2026-01-15', 'MORNING', boundary)).toBe(false);
  });

  it('denominator rule: only ended shifts count', () => {
    const during = cairoWallTimeToUtc('2026-01-15', 12);
    const atEnd = cairoWallTimeToUtc('2026-01-15', 16);
    expect(hasShiftEnded('2026-01-15', 'MORNING', during)).toBe(false);
    expect(hasShiftEnded('2026-01-15', 'MORNING', atEnd)).toBe(true);
    expect(hasShiftEnded('2026-01-15', 'EVENING', atEnd)).toBe(false);
  });
});

describe('cairoTime late cutoff and week', () => {
  it('cutoff is end of next Cairo calendar day (exclusive bound)', () => {
    expect(lateCutoff('2026-01-15').toISOString()).toBe('2026-01-16T22:00:00.000Z');
    const lastAccepted = new Date(lateCutoff('2026-01-15').getTime() - 1000);
    expect(isPastLateCutoff('2026-01-15', lastAccepted)).toBe(false);
    expect(isPastLateCutoff('2026-01-15', lateCutoff('2026-01-15'))).toBe(true);
    // Same-day evening submission is always inside the cutoff.
    expect(
      isPastLateCutoff('2026-01-15', cairoWallTimeToUtc('2026-01-15', 23, 59)),
    ).toBe(false);
  });

  it('week starts Saturday (2026-12-05 was a Saturday)', () => {
    expect(isSaturday('2026-12-05')).toBe(true);
    expect(isSaturday('2026-12-10')).toBe(false);
    expect(weekStartSaturday('2026-12-05')).toBe('2026-12-05');
    expect(weekStartSaturday('2026-12-10')).toBe('2026-12-05'); // Thursday
    expect(weekStartSaturday('2026-12-11')).toBe('2026-12-05'); // Friday
    expect(weekStartSaturday('2026-12-12')).toBe('2026-12-12'); // next Saturday
  });
});
