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
      sessionEnabled: true,
      sessionLeadMinutes: 60,
      sessionCron: '*/5 * * * *',
      sessionTimezone: 'Asia/Jakarta',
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


  it('parses session reminder configuration', () => {
    const config = loadRemindersConfig(
      createConfig({
        SESSION_REMINDER_ENABLED: 'false',
        SESSION_REMINDER_LEAD_MINUTES: '90',
        SESSION_REMINDER_CRON: '*/10 * * * *',
        SESSION_REMINDER_TIMEZONE: 'Asia/Makassar',
      }),
    );
    expect(config.sessionEnabled).toBe(false);
    expect(config.sessionLeadMinutes).toBe(90);
    expect(config.sessionCron).toBe('*/10 * * * *');
    expect(config.sessionTimezone).toBe('Asia/Makassar');
  });

  it('validates session reminder lead, cron, and timezone', () => {
    for (const value of ['0', '1441', '1.5', 'abc']) {
      expect(() =>
        loadRemindersConfig(
          createConfig({ SESSION_REMINDER_LEAD_MINUTES: value }),
        ),
      ).toThrow('Invalid SESSION_REMINDER_LEAD_MINUTES');
    }
    expect(
      loadRemindersConfig(
        createConfig({ SESSION_REMINDER_LEAD_MINUTES: '1440' }),
      ).sessionLeadMinutes,
    ).toBe(1440);
    expect(() =>
      loadRemindersConfig(
        createConfig({ SESSION_REMINDER_CRON: 'not a cron' }),
      ),
    ).toThrow('Invalid SESSION_REMINDER_CRON');
    expect(() =>
      loadRemindersConfig(
        createConfig({ SESSION_REMINDER_TIMEZONE: 'Mars/Olympus' }),
      ),
    ).toThrow('Invalid SESSION_REMINDER_TIMEZONE');
    expect(() =>
      loadRemindersConfig(
        createConfig({ SESSION_REMINDER_ENABLED: 'maybe' }),
      ),
    ).toThrow('Invalid SESSION_REMINDER_ENABLED');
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
