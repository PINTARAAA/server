import type { Pool, PoolClient } from 'pg';

export const SCHEDULER_LOCK_KEY = 'scheduled-jobs';
const LOCK_SQL = `SELECT pg_try_advisory_lock(hashtext('${SCHEDULER_LOCK_KEY}')::bigint) AS locked`;
const UNLOCK_SQL = `SELECT pg_advisory_unlock(hashtext('${SCHEDULER_LOCK_KEY}')::bigint)`;

export interface SchedulerLock {
  client: PoolClient;
  acquired: boolean;
}

export async function acquireSchedulerLock(pool: Pool): Promise<SchedulerLock> {
  const client = await pool.connect();
  try {
    const result = await client.query<{ locked: boolean }>(LOCK_SQL);
    return { client, acquired: Boolean(result.rows[0]?.locked) };
  } catch (error) {
    client.release();
    throw error;
  }
}

export async function releaseSchedulerLock(lock: SchedulerLock): Promise<void> {
  try {
    if (lock.acquired) {
      await lock.client.query(UNLOCK_SQL);
    }
  } finally {
    lock.client.release();
  }
}
