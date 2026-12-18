import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { lessonSessionStatusEnum } from './enums.js';
import { lessonScheduleSlots } from './lesson-schedules.js';
import { scheduleSlotAdjustments } from './lesson-requests.js';
import { educationLevels, educationLevelTariffs, subjects } from './master-data.js';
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
    scheduleAdjustmentId: uuid('schedule_adjustment_id').references(
      () => scheduleSlotAdjustments.id,
      { onDelete: 'set null' },
    ),
    studentLevelId: uuid('student_level_id')
      .notNull()
      .references(() => educationLevels.id, { onDelete: 'restrict' }),
    sessionDate: date('session_date').notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time'),
    status: lessonSessionStatusEnum('status').notNull().default('SCHEDULED'),
    material: text('material'),
    photoKey: text('photo_key'),
    photoMimeType: text('photo_mime_type'),
    photoSizeBytes: integer('photo_size_bytes'),
    recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }),
    tutorVerifiedBy: uuid('tutor_verified_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    tutorVerifiedAt: timestamp('tutor_verified_at', { withTimezone: true }),
    parentVerifiedBy: uuid('parent_verified_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    parentVerifiedAt: timestamp('parent_verified_at', { withTimezone: true }),
    parentRating: smallint('parent_rating'),
    parentRatingComment: varchar('parent_rating_comment', { length: 500 }),
    parentRatedAt: timestamp('parent_rated_at', { withTimezone: true }),
    parentRatingUpdatedAt: timestamp('parent_rating_updated_at', {
      withTimezone: true,
    }),
    parentRatingEditCount: smallint('parent_rating_edit_count')
      .notNull()
      .default(0),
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
    index('lesson_sessions_schedule_adjustment_id_idx').on(
      table.scheduleAdjustmentId,
    ),
    index('lesson_sessions_student_level_id_idx').on(table.studentLevelId),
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
    check(
      'lesson_sessions_attendance_content_check',
      sql`${table.status}::text NOT IN ('PENDING_VERIFICATION', 'COMPLETED') OR (
        ${table.material} IS NOT NULL
        AND length(trim(${table.material})) > 0
        AND ${table.photoKey} IS NOT NULL
        AND ${table.photoMimeType} IS NOT NULL
        AND ${table.photoSizeBytes} IS NOT NULL
        AND ${table.photoSizeBytes} > 0
      )`,
    ),
    check(
      'lesson_sessions_completion_verification_check',
      sql`${table.status}::text <> 'COMPLETED' OR (
        ${table.tutorVerifiedAt} IS NOT NULL
        AND ${table.parentVerifiedAt} IS NOT NULL
      )`,
    ),
    check(
      'lesson_sessions_parent_rating_range_check',
      sql`${table.parentRating} IS NULL OR (
        ${table.parentRating} >= 1
        AND ${table.parentRating} <= 5
      )`,
    ),
    check(
      'lesson_sessions_parent_rating_comment_check',
      sql`${table.parentRatingComment} IS NULL OR ${table.parentRating} IS NOT NULL`,
    ),
    check(
      'lesson_sessions_parent_rating_edit_count_check',
      sql`${table.parentRatingEditCount} >= 0 AND ${table.parentRatingEditCount} <= 1`,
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
