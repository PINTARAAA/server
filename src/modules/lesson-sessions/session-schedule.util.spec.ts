import { normalizeTime, timesOverlap } from './session-schedule.util.js';

describe('session-schedule util', () => {
  it('detects overlapping 90-minute sessions', () => {
    expect(timesOverlap('15:00', 90, '16:00', 90)).toBe(true);
    expect(timesOverlap('15:00', 90, '16:30', 90)).toBe(false);
    expect(timesOverlap('15:00', 90, '14:00', 60)).toBe(false);
  });

  it('normalizes time values', () => {
    expect(normalizeTime('15:00:00')).toBe('15:00');
  });
});
