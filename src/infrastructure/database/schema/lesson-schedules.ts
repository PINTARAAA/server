import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  time,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { subjects } from './master-data.js';
import { registrationScheduleSlots } from './student-registration.js';
import { studentAssignments, tutorOffers } from './tutor-matching.js';

export const lessonSchedules = pgTable(
  'lesson_schedules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assignmentId: uuid('assignment_id')
      .notNull()
      .unique()
      .references(() => studentAssignments.id, { onDelete: 'cascade' }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('lesson_schedules_assignment_id_idx').on(table.assignmentId)],
);

export const lessonScheduleSlots = pgTable(
  'lesson_schedule_slots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    scheduleId: uuid('schedule_id')
      .notNull()
      .references(() => lessonSchedules.id, { onDelete: 'cascade' }),
    registrationSlotId: uuid('registration_slot_id')
      .notNull()
      .references(() => registrationScheduleSlots.id, { onDelete: 'restrict' }),
    acceptedOfferId: uuid('accepted_offer_id')
      .notNull()
      .unique()
      .references(() => tutorOffers.id, { onDelete: 'restrict' }),
    dayOfWeek: smallint('day_of_week').notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('lesson_schedule_slots_schedule_day_time_unique').on(
      table.scheduleId,
      table.dayOfWeek,
      table.startTime,
    ),
    index('lesson_schedule_slots_schedule_id_idx').on(table.scheduleId),
    index('lesson_schedule_slots_registration_slot_id_idx').on(table.registrationSlotId),
    check(
      'lesson_schedule_slots_day_of_week_check',
      sql`${table.dayOfWeek} >= 1 AND ${table.dayOfWeek} <= 7`,
    ),
    check(
      'lesson_schedule_slots_time_check',
      sql`${table.endTime} > ${table.startTime}`,
    ),
  ],
);

export const lessonScheduleSlotSubjects = pgTable(
  'lesson_schedule_slot_subjects',
  {
    scheduleSlotId: uuid('schedule_slot_id')
      .notNull()
      .references(() => lessonScheduleSlots.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.scheduleSlotId, table.subjectId] }),
    index('lesson_schedule_slot_subjects_subject_id_idx').on(table.subjectId),
  ],
);
