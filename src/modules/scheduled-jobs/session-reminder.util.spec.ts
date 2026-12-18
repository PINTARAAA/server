import { describe, expect, it } from 'vitest';
import {
  dayOfWeekFromDateOnly,
  isValidTimeZone,
  localDateOnly,
  localDateTimeToUtc,
} from './session-reminder.util.js';

describe('session reminder timezone utilities', () => {
  it('validates IANA time zones', () => {
    expect(isValidTimeZone('Asia/Jakarta')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('  ')).toBe(false);
  });

  it('returns local date from an instant', () => {
    expect(localDateOnly(new Date('2026-03-18T10:00:00.000Z'), 'Asia/Jakarta')).toBe(
      '2026-03-18',
    );
    expect(localDateOnly(new Date('2026-03-18T17:00:00.000Z'), 'Asia/Jakarta')).toBe(
      '2026-03-19',
    );
  });

  it('returns Monday=1..Sunday=7 day of week', () => {
    expect(dayOfWeekFromDateOnly('2026-03-16')).toBe(1);
    expect(dayOfWeekFromDateOnly('2026-03-18')).toBe(3);
    expect(dayOfWeekFromDateOnly('2026-03-22')).toBe(7);
  });

  it('converts local date and time in Jakarta to UTC', () => {
    expect(
      localDateTimeToUtc('2026-03-18', '16:00', 'Asia/Jakarta').toISOString(),
    ).toBe('2026-03-18T09:00:00.000Z');
    expect(
      localDateTimeToUtc('2026-03-18', '16:00:00', 'Asia/Jakarta').toISOString(),
    ).toBe('2026-03-18T09:00:00.000Z');
  });

  it('handles reminders that cross midnight, month, and year boundaries', () => {
    expect(
      localDateTimeToUtc('2026-03-19', '00:15', 'Asia/Jakarta').toISOString(),
    ).toBe('2026-03-18T17:15:00.000Z');
    expect(
      localDateTimeToUtc('2026-03-01', '00:00', 'Asia/Jakarta').toISOString(),
    ).toBe('2026-02-28T17:00:00.000Z');
    expect(
      localDateTimeToUtc('2027-01-01', '00:00', 'Asia/Jakarta').toISOString(),
    ).toBe('2026-12-31T17:00:00.000Z');
  });

  it('uses the timezone offset for daylight saving dates', () => {
    expect(
      localDateTimeToUtc('2026-01-15', '12:00', 'America/New_York').toISOString(),
    ).toBe('2026-01-15T17:00:00.000Z');
    expect(
      localDateTimeToUtc('2026-03-08', '12:00', 'America/New_York').toISOString(),
    ).toBe('2026-03-08T16:00:00.000Z');
  });

  it('rejects invalid local date or time', () => {
    expect(() =>
      localDateTimeToUtc('2026-02-30', '16:00', 'Asia/Jakarta'),
    ).toThrow('Invalid local date/time');
    expect(() =>
      localDateTimeToUtc('2026-03-18', '25:00', 'Asia/Jakarta'),
    ).toThrow('Invalid local date/time');
  });
});
