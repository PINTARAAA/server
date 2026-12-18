import {
  addDays,
  computeEndTime,
  isDateInRange,
  isValidDateOnly,
  isValidTimeOnly,
  mapRequestTerms,
  rangesOverlap,
  slotDurationMinutes,
  slotsOverlapPattern,
  termsToDbColumns,
  todayUtcDateOnly,
} from './lesson-request.util.js';

describe('lesson-request.util', () => {
  it('computes today in UTC and validates date-only values', () => {
    expect(todayUtcDateOnly(new Date('2026-03-01T23:30:00-05:00'))).toBe(
      '2026-03-02',
    );
    expect(isValidDateOnly('2026-02-28')).toBe(true);
    expect(isValidDateOnly('2026-02-30')).toBe(false);
    expect(isValidDateOnly('2026-2-3')).toBe(false);
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('checks inclusive ranges and open-ended overlap', () => {
    expect(
      rangesOverlap(
        { from: '2026-03-01', to: '2026-03-10' },
        { from: '2026-03-10', to: '2026-03-18' },
      ),
    ).toBe(true);
    expect(
      rangesOverlap(
        { from: '2026-03-01', to: '2026-03-09' },
        { from: '2026-03-10', to: '2026-03-18' },
      ),
    ).toBe(false);
    expect(
      rangesOverlap(
        { from: '2026-03-01', to: null },
        { from: '2026-03-10', to: '2026-03-18' },
      ),
    ).toBe(true);
    expect(
      rangesOverlap(
        { from: '2026-03-01', to: '2026-03-09' },
        { from: '2026-03-10', to: null },
      ),
    ).toBe(false);
    expect(isDateInRange('2026-03-10', '2026-03-01', '2026-03-10')).toBe(true);
    expect(isDateInRange('2026-03-11', '2026-03-01', null)).toBe(true);
  });

  it('validates times and computes end time from slot duration', () => {
    expect(isValidTimeOnly('17:00')).toBe(true);
    expect(isValidTimeOnly('24:00')).toBe(false);
    expect(isValidTimeOnly('7:00')).toBe(false);
    expect(slotDurationMinutes('15:00', '16:30')).toBe(90);
    expect(computeEndTime('17:00', 90)).toBe('18:30');
    expect(computeEndTime('23:00', 90)).toBeNull();
  });

  it('detects overlapping weekly patterns', () => {
    expect(
      slotsOverlapPattern(
        { dayOfWeek: 4, startTime: '17:00', endTime: '18:30' },
        { dayOfWeek: 4, startTime: '18:00', endTime: '19:00' },
      ),
    ).toBe(true);
    expect(
      slotsOverlapPattern(
        { dayOfWeek: 4, startTime: '17:00', endTime: '18:30' },
        { dayOfWeek: 5, startTime: '17:00', endTime: '18:30' },
      ),
    ).toBe(false);
  });

  it('maps terms to database columns according to request type', () => {
    const scheduleTerms = {
      changeMode: 'PERMANENT' as const,
      newDayOfWeek: 4,
      newStartTime: '17:00',
      newEndTime: '18:30',
      effectiveFrom: '2026-03-04',
      effectiveTo: '2026-03-20',
      leaveChangeAction: null,
      targetRequestId: null,
    };
    expect(termsToDbColumns('SCHEDULE_CHANGE', scheduleTerms)).toMatchObject({
      changeMode: 'PERMANENT',
      effectiveTo: null,
      newDayOfWeek: 4,
    });
    expect(
      mapRequestTerms({
        changeMode: 'TEMPORARY',
        newDayOfWeek: 4,
        newStartTime: '17:00:00',
        newEndTime: '18:30:00',
        effectiveFrom: '2026-03-04',
        effectiveTo: '2026-03-20',
        leaveChangeAction: null,
        targetRequestId: null,
      }),
    ).toMatchObject({ newStartTime: '17:00', newEndTime: '18:30' });
  });
});
