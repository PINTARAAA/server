import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { lessonSessionStatusEnum } from './enums.js';
import { lessonScheduleSlots } from './lesson-schedules.js';
import { educationLevelTariffs, subjects } from './master-data.js';
import { studentAssignments } from './tutor-matching.js';
import { users } from './users.js';

export const lessonSessions = pgTable(
  'lesson_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assignmentId: uuid('assignment_id')
      .notNull()
      .references(() => studentAssignments.id, { onDelete: 'restrict' }),
    scheduleSlotId: uuid('schedule_slot_id').references(() => lessonScheduleSlots.id, {
      onDelete: 'set null',
    }),
    sessionDate: date('session_date').notNull(),
    startTime: time('start_time').notNull(),
    status: lessonSessionStatusEnum('status').notNull().default('SCHEDULED'),
    recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }),
    tariffId: uuid('tariff_id').references(() => educationLevelTariffs.id, {
      onDelete: 'restrict',
    }),
    pricePerSession: integer('price_per_session'),
    tutorFee: integer('tutor_fee'),
    sessionDurationMinutes: integer('session_duration_minutes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('lesson_sessions_assignment_id_session_date_start_time_unique').on(
      table.assignmentId,
      table.sessionDate,
      table.startTime,
    ),
    index('lesson_sessions_assignment_id_idx').on(table.assignmentId),
    index('lesson_sessions_schedule_slot_id_idx').on(table.scheduleSlotId),
    index('lesson_sessions_session_date_idx').on(table.sessionDate),
    index('lesson_sessions_status_idx').on(table.status),
    uniqueIndex('lesson_sessions_schedule_slot_session_date_unique')
      .on(table.scheduleSlotId, table.sessionDate)
      .where(sql`${table.scheduleSlotId} IS NOT NULL`),
    check(
      'lesson_sessions_snapshot_check',
      sql`(
        ${table.status} = 'COMPLETED'
        AND ${table.tariffId} IS NOT NULL
        AND ${table.pricePerSession} IS NOT NULL
        AND ${table.tutorFee} IS NOT NULL
        AND ${table.sessionDurationMinutes} IS NOT NULL
        AND ${table.pricePerSession} > 0
        AND ${table.tutorFee} >= 0
        AND ${table.tutorFee} <= ${table.pricePerSession}
        AND ${table.sessionDurationMinutes} > 0
      ) OR (
        ${table.status} <> 'COMPLETED'
        AND ${table.tariffId} IS NULL
        AND ${table.pricePerSession} IS NULL
        AND ${table.tutorFee} IS NULL
        AND ${table.sessionDurationMinutes} IS NULL
      )`,
    ),
  ],
);

export const lessonSessionSubjects = pgTable(
  'lesson_session_subjects',
  {
    lessonSessionId: uuid('lesson_session_id')
      .notNull()
      .references(() => lessonSessions.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.lessonSessionId, table.subjectId] }),
    index('lesson_session_subjects_subject_id_idx').on(table.subjectId),
  ],
);
