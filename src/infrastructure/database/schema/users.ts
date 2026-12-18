import { index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { userRoleEnum, userStatusEnum } from './enums.js';

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 255 }).unique(),
    phone: varchar('phone', { length: 32 }).unique(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    avatarKey: varchar('avatar_key', { length: 500 }),
    avatarMimeType: varchar('avatar_mime_type', { length: 100 }),
    role: userRoleEnum('role').notNull(),
    status: userStatusEnum('status').notNull().default('ACTIVE'),
    tokenVersion: integer('token_version').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('users_role_idx').on(table.role), index('users_status_idx').on(table.status)],
);
