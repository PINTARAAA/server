import { describe, expect, it, vi } from 'vitest';
import { SchedulerRegistry } from '@nestjs/schedule';
import {
  REMINDERS_CRON_JOB,
  SESSION_REMINDER_CRON_JOB,
  ScheduledJobsScheduler,
} from './scheduled-jobs.scheduler.js';
import type { ScheduledJobsService } from './scheduled-jobs.service.js';

describe('ScheduledJobsScheduler', () => {
  it('registers a dynamic cron job on init and removes it on destroy', () => {
    const registry = new SchedulerRegistry();
    const runAll = vi.fn(async () => undefined);
    const runSessionReminders = vi.fn(async () => undefined);
    const scheduler = new ScheduledJobsScheduler(
      registry,
      { runAll, runSessionReminders } as unknown as ScheduledJobsService,
      {
        enabled: true,
        cron: '0 * * * *',
        startDate: '2026-01-01',
        requestHours: 24,
        sessionEnabled: true,
        sessionLeadMinutes: 60,
        sessionCron: '*/5 * * * *',
        sessionTimezone: 'Asia/Jakarta',
      },
    );

    scheduler.onModuleInit();
    expect(registry.getCronJob(REMINDERS_CRON_JOB)).toBeDefined();
    expect(registry.getCronJob(SESSION_REMINDER_CRON_JOB)).toBeDefined();

    scheduler.onModuleDestroy();
    expect(() => registry.getCronJob(REMINDERS_CRON_JOB)).toThrow();
    expect(() => registry.getCronJob(SESSION_REMINDER_CRON_JOB)).toThrow();
  });

  it('ignores destroy when the cron job is not registered', () => {
    const registry = new SchedulerRegistry();
    const scheduler = new ScheduledJobsScheduler(
      registry,
      {
        runAll: vi.fn(async () => undefined),
        runSessionReminders: vi.fn(async () => undefined),
      } as unknown as ScheduledJobsService,
      {
        enabled: false,
        cron: '0 * * * *',
        startDate: '2026-01-01',
        requestHours: 24,
        sessionEnabled: false,
        sessionLeadMinutes: 60,
        sessionCron: '*/5 * * * *',
        sessionTimezone: 'Asia/Jakarta',
      },
    );
    expect(() => scheduler.onModuleDestroy()).not.toThrow();
  });
});
