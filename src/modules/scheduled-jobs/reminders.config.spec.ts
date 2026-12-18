import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { todayUtcDateOnly } from '../lesson-requests/lesson-request.util.js';
import { loadRemindersConfig } from './reminders.config.js';

function createConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('loadRemindersConfig', () => {
  it('uses defaults', () => {
    const config = loadRemindersConfig(createConfig({}));
    expect(config).toEqual({
      enabled: true,
      cron: '0 * * * *',
      startDate: todayUtcDateOnly(),
      requestHours: 24,
    });
  });

  it('parses enabled flags', () => {
    expect(
      loadRemindersConfig(createConfig({ REMINDERS_ENABLED: 'false' })).enabled,
    ).toBe(false);
    expect(
      loadRemindersConfig(createConfig({ REMINDERS_ENABLED: 'NO' })).enabled,
    ).toBe(false);
    expect(
      loadRemindersConfig(createConfig({ REMINDERS_ENABLED: '1' })).enabled,
    ).toBe(true);
    expect(() =>
      loadRemindersConfig(createConfig({ REMINDERS_ENABLED: 'maybe' })),
    ).toThrow('Invalid REMINDERS_ENABLED');
  });

  it('validates cron expression', () => {
    expect(
      loadRemindersConfig(createConfig({ REMINDERS_CRON: '*/5 * * * * *' })).cron,
    ).toBe('*/5 * * * * *');
    expect(() =>
      loadRemindersConfig(createConfig({ REMINDERS_CRON: 'not a cron' })),
    ).toThrow('Invalid REMINDERS_CRON');
  });

  it('validates REMINDERS_START_DATE', () => {
    expect(
      loadRemindersConfig(
        createConfig({ REMINDERS_START_DATE: '2026-03-01' }),
      ).startDate,
    ).toBe('2026-03-01');
    expect(() =>
      loadRemindersConfig(createConfig({ REMINDERS_START_DATE: '2026-02-30' })),
    ).toThrow('Invalid REMINDERS_START_DATE');
  });

  it('requires a positive integer for REMINDER_REQUEST_HOURS', () => {
    expect(
      loadRemindersConfig(createConfig({ REMINDER_REQUEST_HOURS: '48' }))
        .requestHours,
    ).toBe(48);
    for (const value of ['0', '-1', '1.5', 'abc']) {
      expect(() =>
        loadRemindersConfig(createConfig({ REMINDER_REQUEST_HOURS: value })),
      ).toThrow('Invalid REMINDER_REQUEST_HOURS');
    }
  });
});
