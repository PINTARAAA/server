import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  acquireSchedulerLock,
  releaseSchedulerLock,
} from './scheduled-jobs.lock.js';
import { ScheduledJobsService } from './scheduled-jobs.service.js';

vi.mock('./scheduled-jobs.lock.js', () => ({
  acquireSchedulerLock: vi.fn(),
  releaseSchedulerLock: vi.fn(),
}));

const config = {
  enabled: true,
  cron: '0 * * * *',
  startDate: '2026-01-01',
  requestHours: 24,
};

const lockClient = { release: vi.fn(), query: vi.fn() };

function buildService(overrides: { enabled?: boolean } = {}) {
  const tx = { tx: true };
  const order: string[] = [];
  const expiry = {
    expireStalePending: vi.fn(async () => {
      order.push('expiry');
      return 1;
    }),
  };
  const requestReminders = {
    createReminders: vi.fn(async () => {
      order.push('request');
      return 2;
    }),
  };
  const invoiceReminders = {
    createReminders: vi.fn(async () => {
      order.push('invoice');
      return 3;
    }),
  };
  const outboxDispatcher = {
    dispatch: vi.fn(async () => {
      order.push('dispatch');
      return 4;
    }),
  };
  const transaction = vi.fn(async (cb: (trx: unknown) => Promise<unknown>) =>
    cb(tx),
  );
  const db = { transaction } as unknown as DrizzleDB;
  const service = new ScheduledJobsService(
    db,
    {} as Pool,
    { ...config, enabled: overrides.enabled ?? true },
    expiry as never,
    requestReminders as never,
    invoiceReminders as never,
    outboxDispatcher as never,
  );
  return {
    service,
    tx,
    order,
    transaction,
    expiry,
    requestReminders,
    invoiceReminders,
    outboxDispatcher,
  };
}

describe('ScheduledJobsService', () => {
  beforeEach(() => {
    vi.mocked(acquireSchedulerLock).mockReset();
    vi.mocked(releaseSchedulerLock).mockReset();
    lockClient.release.mockReset();
    vi.mocked(releaseSchedulerLock).mockResolvedValue(undefined);
  });

  it('does nothing when reminders are disabled', async () => {
    const { service, transaction } = buildService({ enabled: false });

    await service.runAll();

    expect(acquireSchedulerLock).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('skips the tick when another instance holds the advisory lock', async () => {
    vi.mocked(acquireSchedulerLock).mockResolvedValue({
      client: lockClient as never,
      acquired: false,
    });
    const { service, transaction } = buildService();

    await service.runAll();

    expect(transaction).not.toHaveBeenCalled();
    expect(releaseSchedulerLock).toHaveBeenCalledWith({
      client: lockClient,
      acquired: false,
    });
  });

  it('runs expiry, reminder detection, then notification dispatch in separate transactions', async () => {
    const lock = { client: lockClient as never, acquired: true };
    vi.mocked(acquireSchedulerLock).mockResolvedValue(lock);
    const {
      service,
      order,
      transaction,
      expiry,
      requestReminders,
      invoiceReminders,
      outboxDispatcher,
    } = buildService();

    await service.runAll();

    expect(order).toEqual(['expiry', 'request', 'invoice', 'dispatch']);
    expect(transaction).toHaveBeenCalledTimes(4);
    expect(expiry.expireStalePending).toHaveBeenCalledWith({ tx: true });
    expect(requestReminders.createReminders).toHaveBeenCalledWith({ tx: true });
    expect(invoiceReminders.createReminders).toHaveBeenCalledWith({ tx: true });
    expect(outboxDispatcher.dispatch).toHaveBeenCalledWith({ tx: true });
    expect(releaseSchedulerLock).toHaveBeenCalledWith(lock);
  });

  it('continues with the remaining jobs when one job fails', async () => {
    vi.mocked(acquireSchedulerLock).mockResolvedValue({
      client: lockClient as never,
      acquired: true,
    });
    const { service, order, expiry, invoiceReminders } = buildService();
    expiry.expireStalePending.mockImplementationOnce(async () => {
      order.push('expiry');
      throw new Error('boom');
    });

    await service.runAll();

    expect(order).toEqual(['expiry', 'request', 'invoice', 'dispatch']);
    expect(invoiceReminders.createReminders).toHaveBeenCalled();
    expect(releaseSchedulerLock).toHaveBeenCalled();
  });

  it('releases the lock even when releasing throws', async () => {
    vi.mocked(acquireSchedulerLock).mockResolvedValue({
      client: lockClient as never,
      acquired: true,
    });
    vi.mocked(releaseSchedulerLock).mockRejectedValueOnce(new Error('unlock fail'));
    const { service } = buildService();

    await expect(service.runAll()).resolves.toBeUndefined();
  });

  it('returns quietly when acquiring the lock throws', async () => {
    vi.mocked(acquireSchedulerLock).mockRejectedValueOnce(new Error('connect fail'));
    const { service, transaction } = buildService();

    await expect(service.runAll()).resolves.toBeUndefined();
    expect(transaction).not.toHaveBeenCalled();
  });
});
