import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { registrationStatusEnum, studentGenderEnum } from './enums.js';
import { grades, subjects } from './master-data.js';
import { users } from './users.js';

export const students = pgTable(
  'students',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    parentId: uuid('parent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 120 }).notNull(),
    gender: studentGenderEnum('gender').notNull(),
    birthDate: date('birth_date').notNull(),
    schoolName: varchar('school_name', { length: 160 }).notNull(),
    gradeId: uuid('grade_id')
      .notNull()
      .references(() => grades.id, { onDelete: 'restrict' }),
    address: text('address').notNull(),
    latitude: numeric('latitude', { precision: 9, scale: 6 }).notNull(),
    longitude: numeric('longitude', { precision: 9, scale: 6 }).notNull(),
    identityNotes: text('identity_notes'),
    avatarKey: varchar('avatar_key', { length: 500 }),
    avatarMimeType: varchar('avatar_mime_type', { length: 100 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('students_parent_id_idx').on(table.parentId),
    index('students_grade_id_idx').on(table.gradeId),
    check(
      'students_latitude_check',
      sql`${table.latitude} >= -90 AND ${table.latitude} <= 90`,
    ),
    check(
      'students_longitude_check',
      sql`${table.longitude} >= -180 AND ${table.longitude} <= 180`,
    ),
  ],
);

export const studentRegistrations = pgTable(
  'student_registrations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    status: registrationStatusEnum('status').notNull().default('PENDING'),
    sessionsPerWeek: smallint('sessions_per_week').notNull(),
    rejectionReason: text('rejection_reason'),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('student_registrations_status_idx').on(table.status),
    index('student_registrations_student_id_idx').on(table.studentId),
    check(
      'student_registrations_sessions_per_week_check',
      sql`${table.sessionsPerWeek} >= 1 AND ${table.sessionsPerWeek} <= 7`,
    ),
  ],
);

export const registrationScheduleSlots = pgTable(
  'registration_schedule_slots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    registrationId: uuid('registration_id')
      .notNull()
      .references(() => studentRegistrations.id, { onDelete: 'cascade' }),
    dayOfWeek: smallint('day_of_week').notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('registration_schedule_slots_registration_id_idx').on(table.registrationId),
    index('registration_schedule_slots_registration_day_idx').on(
      table.registrationId,
      table.dayOfWeek,
    ),
    check(
      'registration_schedule_slots_day_of_week_check',
      sql`${table.dayOfWeek} >= 1 AND ${table.dayOfWeek} <= 7`,
    ),
    check(
      'registration_schedule_slots_time_check',
      sql`${table.endTime} > ${table.startTime}`,
    ),
  ],
);

export const registrationScheduleSlotSubjects = pgTable(
  'registration_schedule_slot_subjects',
  {
    slotId: uuid('slot_id')
      .notNull()
      .references(() => registrationScheduleSlots.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.slotId, table.subjectId] }),
    index('registration_schedule_slot_subjects_subject_id_idx').on(table.subjectId),
  ],
);
