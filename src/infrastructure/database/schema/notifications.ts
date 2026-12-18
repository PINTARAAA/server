import { sql } from 'drizzle-orm';
import {
  index,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { notificationTypeEnum } from './enums.js';
import { users } from './users.js';

export const notificationOutbox = pgTable(
  'notification_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    type: notificationTypeEnum('type').notNull(),
    stage: varchar('stage', { length: 30 }),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    dedupeKey: varchar('dedupe_key', { length: 200 }).notNull(),
    payload: jsonb('payload')
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('notification_outbox_dedupe_key_unique').on(table.dedupeKey),
    index('notification_outbox_recipient_id_idx').on(table.recipientId),
    index('notification_outbox_type_idx').on(table.type),
    index('notification_outbox_entity_idx').on(table.entityType, table.entityId),
    index('notification_outbox_created_at_idx').on(table.createdAt),
  ],
);
