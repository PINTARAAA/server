import {
  countMatchedPreferenceSlots,
  filterOverlappingTutorSlots,
  haversineKm,
  roundDistance,
  slotsOverlap,
} from './matching.util.js';

describe('matching.util', () => {
  it('returns 0 for the same coordinate and computes a known distance', () => {
    expect(haversineKm(-7.1, 110.1, -7.1, 110.1)).toBe(0);
    const distance = haversineKm(-7.123456, 110.123456, -7.223456, 110.123456);
    expect(distance).toBeGreaterThan(11);
    expect(distance).toBeLessThan(12);
  });

  it('rounds distance to two decimals', () => {
    expect(roundDistance(2.3456)).toBe(2.35);
    expect(roundDistance(2.344)).toBe(2.34);
  });

  it('detects overlapping slots including touching-end boundaries', () => {
    const slot = { dayOfWeek: 1, startTime: '15:00:00', endTime: '16:30:00' };
    expect(
      slotsOverlap(slot, { dayOfWeek: 1, startTime: '16:00:00', endTime: '17:00:00' }),
    ).toBe(true);
    expect(
      slotsOverlap(slot, { dayOfWeek: 1, startTime: '16:30:00', endTime: '17:00:00' }),
    ).toBe(false);
    expect(
      slotsOverlap(slot, { dayOfWeek: 2, startTime: '15:00:00', endTime: '16:30:00' }),
    ).toBe(false);
  });

  it('counts distinct preference slots and filters overlapping tutor slots', () => {
    const preferences = [
      { dayOfWeek: 1, startTime: '15:00:00', endTime: '16:00:00' },
      { dayOfWeek: 2, startTime: '15:00:00', endTime: '16:00:00' },
      { dayOfWeek: 3, startTime: '15:00:00', endTime: '16:00:00' },
    ];
    const tutorSlots = [
      { dayOfWeek: 1, startTime: '15:30:00', endTime: '17:00:00' },
      { dayOfWeek: 1, startTime: '15:45:00', endTime: '16:30:00' },
      { dayOfWeek: 4, startTime: '15:00:00', endTime: '16:00:00' },
    ];
    expect(countMatchedPreferenceSlots(preferences, tutorSlots)).toBe(1);
    expect(filterOverlappingTutorSlots(preferences, tutorSlots)).toHaveLength(2);
  });
});
