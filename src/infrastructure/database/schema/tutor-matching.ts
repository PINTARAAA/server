import { sql } from 'drizzle-orm';
import {
  index,
  pgTable,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { offerStatusEnum } from './enums.js';
import { registrationScheduleSlots, studentRegistrations } from './student-registration.js';
import { users } from './users.js';

export const tutorOffers = pgTable(
  'tutor_offers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    registrationSlotId: uuid('registration_slot_id')
      .notNull()
      .references(() => registrationScheduleSlots.id, { onDelete: 'restrict' }),
    tutorId: uuid('tutor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    offeredBy: uuid('offered_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: offerStatusEnum('status').notNull().default('PENDING'),
    supersededAt: timestamp('superseded_at', { withTimezone: true }),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('tutor_offers_registration_slot_id_idx').on(table.registrationSlotId),
    index('tutor_offers_tutor_id_idx').on(table.tutorId),
    uniqueIndex('tutor_offers_one_pending_per_slot')
      .on(table.registrationSlotId)
      .where(sql`${table.status} = 'PENDING'`),
    uniqueIndex('tutor_offers_one_accepted_per_slot')
      .on(table.registrationSlotId)
      .where(sql`${table.status} = 'ACCEPTED' AND ${table.supersededAt} IS NULL`),
  ],
);

export const studentAssignments = pgTable(
  'student_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    registrationId: uuid('registration_id')
      .notNull()
      .references(() => studentRegistrations.id, { onDelete: 'restrict' }),
    tutorId: uuid('tutor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('student_assignments_registration_id_tutor_id_unique').on(
      table.registrationId,
      table.tutorId,
    ),
    index('student_assignments_tutor_id_idx').on(table.tutorId),
  ],
);
