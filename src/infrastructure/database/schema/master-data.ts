import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const educationLevels = pgTable('education_levels', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 16 }).notNull().unique(),
  name: varchar('name', { length: 64 }).notNull(),
  description: varchar('description', { length: 500 }),
  thumbnailKey: varchar('thumbnail_key', { length: 500 }),
  thumbnailMimeType: varchar('thumbnail_mime_type', { length: 100 }),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const grades = pgTable(
  'grades',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    levelId: uuid('level_id')
      .notNull()
      .references(() => educationLevels.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 32 }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('grades_level_id_name_unique').on(table.levelId, table.name),
    index('grades_level_id_idx').on(table.levelId),
  ],
);

export const educationLevelTariffs = pgTable(
  'education_level_tariffs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    levelId: uuid('level_id')
      .notNull()
      .references(() => educationLevels.id, { onDelete: 'restrict' }),
    pricePerSession: integer('price_per_session').notNull(),
    tutorFee: integer('tutor_fee').notNull(),
    sessionDurationMinutes: integer('session_duration_minutes').notNull().default(90),
    effectiveFrom: date('effective_from').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('education_level_tariffs_level_id_effective_from_unique').on(table.levelId, table.effectiveFrom),
    index('education_level_tariffs_level_effective_idx').on(table.levelId, table.effectiveFrom.desc()),
    check('education_level_tariffs_price_per_session_check', sql`${table.pricePerSession} > 0`),
    check('education_level_tariffs_tutor_fee_check', sql`${table.tutorFee} >= 0`),
    check(
      'education_level_tariffs_tutor_fee_le_price_check',
      sql`${table.tutorFee} <= ${table.pricePerSession}`,
    ),
    check('education_level_tariffs_session_duration_check', sql`${table.sessionDurationMinutes} > 0`),
  ],
);

export const subjects = pgTable('subjects', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const subjectLevels = pgTable(
  'subject_levels',
  {
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    levelId: uuid('level_id')
      .notNull()
      .references(() => educationLevels.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.subjectId, table.levelId] }),
    index('subject_levels_level_id_idx').on(table.levelId),
  ],
);
