import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import {
  acquireSchedulerLock,
  releaseSchedulerLock,
} from './scheduled-jobs.lock.js';

function buildClient(locked: boolean) {
  const client = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('pg_try_advisory_lock')) {
        return { rows: [{ locked }] };
      }
      return { rows: [] };
    }),
    release: vi.fn(),
  };
  return client;
}

describe('scheduler advisory lock helpers', () => {
  it('acquires on a dedicated pool client and reports locked state', async () => {
    const client = buildClient(true);
    const pool = { connect: vi.fn(async () => client) };

    const lock = await acquireSchedulerLock(pool as unknown as Pool);

    expect(lock.acquired).toBe(true);
    expect(lock.client).toBe(client);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('pg_try_advisory_lock'),
    );
  });

  it('returns acquired=false when another instance holds the lock', async () => {
    const client = buildClient(false);
    const pool = { connect: vi.fn(async () => client) };

    const lock = await acquireSchedulerLock(pool as unknown as Pool);

    expect(lock.acquired).toBe(false);
  });

  it('releases the client when the lock query fails', async () => {
    const client = {
      query: vi.fn(async () => {
        throw new Error('query failed');
      }),
      release: vi.fn(),
    };
    const pool = { connect: vi.fn(async () => client) };

    await expect(
      acquireSchedulerLock(pool as unknown as Pool),
    ).rejects.toThrow('query failed');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('unlocks on the same client before releasing it', async () => {
    const client = buildClient(true);
    const pool = { connect: vi.fn(async () => client) };
    const lock = await acquireSchedulerLock(pool as unknown as Pool);
    client.query.mockClear();

    await releaseSchedulerLock(lock);

    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('pg_advisory_unlock'),
    );
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('skips unlock when the lock was not acquired but still releases client', async () => {
    const client = buildClient(false);
    const pool = { connect: vi.fn(async () => client) };
    const lock = await acquireSchedulerLock(pool as unknown as Pool);
    client.query.mockClear();

    await releaseSchedulerLock(lock);

    expect(client.query).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('releases the client even when unlock fails', async () => {
    const client = buildClient(true);
    const pool = { connect: vi.fn(async () => client) };
    const lock = await acquireSchedulerLock(pool as unknown as Pool);
    client.query.mockRejectedValueOnce(new Error('unlock failed'));

    await expect(releaseSchedulerLock(lock)).rejects.toThrow('unlock failed');
    expect(client.release).toHaveBeenCalledTimes(1);
  });
});
