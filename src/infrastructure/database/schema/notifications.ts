import { sql } from 'drizzle-orm';
import {
  index,
  jsonb,
  pgTable,
  text,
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
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('notification_outbox_dedupe_key_unique').on(table.dedupeKey),
    index('notification_outbox_recipient_id_idx').on(table.recipientId),
    index('notification_outbox_type_idx').on(table.type),
    index('notification_outbox_entity_idx').on(table.entityType, table.entityId),
    index('notification_outbox_created_at_idx').on(table.createdAt),
    index('notification_outbox_processed_at_idx').on(table.processedAt),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    type: notificationTypeEnum('type').notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    body: text('body').notNull(),
    linkPath: varchar('link_path', { length: 500 }),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    dedupeKey: varchar('dedupe_key', { length: 200 }).notNull(),
    payload: jsonb('payload')
      .notNull()
      .default(sql`'{}'::jsonb`),
    readAt: timestamp('read_at', { withTimezone: true }),
    emailSentAt: timestamp('email_sent_at', { withTimezone: true }),
    emailError: text('email_error'),
    whatsappSentAt: timestamp('whatsapp_sent_at', { withTimezone: true }),
    whatsappError: text('whatsapp_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('notifications_dedupe_key_unique').on(table.dedupeKey),
    index('notifications_recipient_created_idx').on(
      table.recipientId,
      table.createdAt,
    ),
    index('notifications_recipient_unread_idx')
      .on(table.recipientId)
      .where(sql`${table.readAt} is null`),
    index('notifications_entity_idx').on(table.entityType, table.entityId),
  ],
);
