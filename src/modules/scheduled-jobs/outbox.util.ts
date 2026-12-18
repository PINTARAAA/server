import type { DbExecutor } from '../../common/database/db-executor.js';
import { notificationOutbox } from '../../infrastructure/database/schema/index.js';
import type { NotificationType } from '../../infrastructure/database/schema/index.js';

export interface OutboxRow {
  recipientId: string;
  type: NotificationType;
  stage: string | null;
  entityType: string;
  entityId: string;
  dedupeKey: string;
  payload: Record<string, unknown>;
}

const BATCH_SIZE = 500;

export async function insertOutboxRows(
  db: DbExecutor,
  rows: OutboxRow[],
): Promise<number> {
  let inserted = 0;
  for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
    const batch = rows.slice(offset, offset + BATCH_SIZE);
    const result = await db
      .insert(notificationOutbox)
      .values(batch)
      .onConflictDoNothing({ target: notificationOutbox.dedupeKey })
      .returning({ id: notificationOutbox.id });
    inserted += result.length;
  }
  return inserted;
}
