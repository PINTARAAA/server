import { describe, expect, it, vi } from 'vitest';
import { SchedulerRegistry } from '@nestjs/schedule';
import { ScheduledJobsScheduler } from './scheduled-jobs.scheduler.js';
import type { ScheduledJobsService } from './scheduled-jobs.service.js';

describe('ScheduledJobsScheduler', () => {
  it('registers a dynamic cron job on init and removes it on destroy', () => {
    const registry = new SchedulerRegistry();
    const runAll = vi.fn(async () => undefined);
    const scheduler = new ScheduledJobsScheduler(
      registry,
      { runAll } as unknown as ScheduledJobsService,
      {
        enabled: true,
        cron: '0 * * * *',
        startDate: '2026-01-01',
        requestHours: 24,
      },
    );

    scheduler.onModuleInit();
    const job = registry.getCronJob('reminders');
    expect(job).toBeDefined();

    scheduler.onModuleDestroy();
    expect(() => registry.getCronJob('reminders')).toThrow();
  });

  it('ignores destroy when the cron job is not registered', () => {
    const registry = new SchedulerRegistry();
    const scheduler = new ScheduledJobsScheduler(
      registry,
      { runAll: vi.fn(async () => undefined) } as unknown as ScheduledJobsService,
      {
        enabled: false,
        cron: '0 * * * *',
        startDate: '2026-01-01',
        requestHours: 24,
      },
    );
    expect(() => scheduler.onModuleDestroy()).not.toThrow();
  });
});
