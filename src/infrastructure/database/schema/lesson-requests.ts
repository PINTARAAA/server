import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  date,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import {
  activityActionEnum,
  activityActorRoleEnum,
  leaveChangeActionEnum,
  lessonRequestStatusEnum,
  lessonRequestTypeEnum,
  scheduleChangeModeEnum,
  slotAdjustmentKindEnum,
  slotAdjustmentSourceEnum,
  slotAdjustmentStatusEnum,
  userRoleEnum,
} from './enums.js';
import { lessonScheduleSlots } from './lesson-schedules.js';
import { students } from './student-registration.js';
import { users } from './users.js';

export const lessonRequests = pgTable(
  'lesson_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: lessonRequestTypeEnum('type').notNull(),
    status: lessonRequestStatusEnum('status').notNull(),
    scheduleSlotId: uuid('schedule_slot_id')
      .notNull()
      .references(() => lessonScheduleSlots.id, { onDelete: 'restrict' }),
    requesterId: uuid('requester_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    requesterRole: userRoleEnum('requester_role').notNull(),
    reason: text('reason'),
    changeMode: scheduleChangeModeEnum('change_mode'),
    newDayOfWeek: smallint('new_day_of_week'),
    newStartTime: time('new_start_time'),
    newEndTime: time('new_end_time'),
    effectiveFrom: date('effective_from'),
    effectiveTo: date('effective_to'),
    leaveChangeAction: leaveChangeActionEnum('leave_change_action'),
    targetRequestId: uuid('target_request_id').references(
      (): AnyPgColumn => lessonRequests.id,
      { onDelete: 'restrict' },
    ),
    lastProposedBy: uuid('last_proposed_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    resolutionNote: text('resolution_note'),
    resolvedBy: uuid('resolved_by').references(() => users.id, {
      onDelete: 'restrict',
    }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('lesson_requests_schedule_slot_id_idx').on(table.scheduleSlotId),
    index('lesson_requests_status_idx').on(table.status),
    index('lesson_requests_type_idx').on(table.type),
    index('lesson_requests_requester_id_idx').on(table.requesterId),
    index('lesson_requests_effective_from_idx').on(table.effectiveFrom),
    uniqueIndex('lesson_requests_one_pending_per_slot')
      .on(table.scheduleSlotId)
      .where(sql`${table.status} IN ('PENDING_RESPONSE', 'PENDING_ADMIN')`),
    check(
      'lesson_requests_requester_role_check',
      sql`${table.requesterRole} IN ('PARENT', 'TUTOR')`,
    ),
    check(
      'lesson_requests_schedule_change_terms_check',
      sql`${table.type} <> 'SCHEDULE_CHANGE' OR (
        ${table.changeMode} IS NOT NULL
        AND ${table.newDayOfWeek} IS NOT NULL
        AND ${table.newDayOfWeek} >= 1
        AND ${table.newDayOfWeek} <= 7
        AND ${table.newStartTime} IS NOT NULL
        AND ${table.newEndTime} IS NOT NULL
        AND ${table.newEndTime} > ${table.newStartTime}
        AND ${table.effectiveFrom} IS NOT NULL
        AND (
          (${table.changeMode} = 'TEMPORARY' AND ${table.effectiveTo} IS NOT NULL AND ${table.effectiveTo} >= ${table.effectiveFrom})
          OR (${table.changeMode} = 'PERMANENT' AND ${table.effectiveTo} IS NULL)
        )
        AND ${table.leaveChangeAction} IS NULL
        AND ${table.targetRequestId} IS NULL
      )`,
    ),
    check(
      'lesson_requests_leave_terms_check',
      sql`${table.type} <> 'LEAVE' OR (
        ${table.effectiveFrom} IS NOT NULL
        AND ${table.effectiveTo} IS NOT NULL
        AND ${table.effectiveTo} >= ${table.effectiveFrom}
        AND ${table.changeMode} IS NULL
        AND ${table.newDayOfWeek} IS NULL
        AND ${table.newStartTime} IS NULL
        AND ${table.newEndTime} IS NULL
        AND ${table.leaveChangeAction} IS NULL
        AND ${table.targetRequestId} IS NULL
      )`,
    ),
    check(
      'lesson_requests_leave_change_terms_check',
      sql`${table.type} <> 'LEAVE_CHANGE' OR (
        ${table.targetRequestId} IS NOT NULL
        AND ${table.leaveChangeAction} IS NOT NULL
        AND ${table.effectiveFrom} IS NULL
        AND (
          (${table.leaveChangeAction} = 'SHORTEN' AND ${table.effectiveTo} IS NOT NULL)
          OR (${table.leaveChangeAction} = 'CANCEL' AND ${table.effectiveTo} IS NULL)
        )
        AND ${table.changeMode} IS NULL
        AND ${table.newDayOfWeek} IS NULL
        AND ${table.newStartTime} IS NULL
        AND ${table.newEndTime} IS NULL
      )`,
    ),
    check(
      'lesson_requests_termination_terms_check',
      sql`${table.type} <> 'TERMINATION' OR (
        ${table.effectiveFrom} IS NOT NULL
        AND ${table.effectiveTo} IS NULL
        AND ${table.changeMode} IS NULL
        AND ${table.newDayOfWeek} IS NULL
        AND ${table.newStartTime} IS NULL
        AND ${table.newEndTime} IS NULL
        AND ${table.leaveChangeAction} IS NULL
        AND ${table.targetRequestId} IS NULL
      )`,
    ),
  ],
);

export const scheduleSlotAdjustments = pgTable(
  'schedule_slot_adjustments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    scheduleSlotId: uuid('schedule_slot_id')
      .notNull()
      .references(() => lessonScheduleSlots.id, { onDelete: 'restrict' }),
    requestId: uuid('request_id')
      .unique()
      .references(() => lessonRequests.id, { onDelete: 'restrict' }),
    source: slotAdjustmentSourceEnum('source').notNull().default('LESSON_REQUEST'),
    kind: slotAdjustmentKindEnum('kind').notNull(),
    status: slotAdjustmentStatusEnum('status').notNull().default('ACTIVE'),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    newDayOfWeek: smallint('new_day_of_week'),
    newStartTime: time('new_start_time'),
    newEndTime: time('new_end_time'),
    cancelledBy: uuid('cancelled_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('schedule_slot_adjustments_schedule_slot_id_idx').on(
      table.scheduleSlotId,
    ),
    index('schedule_slot_adjustments_request_id_idx').on(table.requestId),
    index('schedule_slot_adjustments_effective_idx').on(
      table.effectiveFrom,
      table.effectiveTo,
    ),
    index('schedule_slot_adjustments_status_idx').on(table.status),
    check(
      'schedule_slot_adjustments_source_request_check',
      sql`(${table.source} = 'LESSON_REQUEST' AND ${table.requestId} IS NOT NULL) OR (${table.source} = 'STUDENT_LEVEL_CHANGE' AND ${table.requestId} IS NULL)`,
    ),
    check(
      'schedule_slot_adjustments_kind_terms_check',
      sql`(
        ${table.kind} = 'TEMPORARY_CHANGE'
        AND ${table.effectiveTo} IS NOT NULL
        AND ${table.effectiveTo} >= ${table.effectiveFrom}
        AND ${table.newDayOfWeek} IS NOT NULL
        AND ${table.newDayOfWeek} >= 1
        AND ${table.newDayOfWeek} <= 7
        AND ${table.newStartTime} IS NOT NULL
        AND ${table.newEndTime} IS NOT NULL
        AND ${table.newEndTime} > ${table.newStartTime}
      ) OR (
        ${table.kind} = 'PERMANENT_CHANGE'
        AND ${table.effectiveTo} IS NULL
        AND ${table.newDayOfWeek} IS NOT NULL
        AND ${table.newDayOfWeek} >= 1
        AND ${table.newDayOfWeek} <= 7
        AND ${table.newStartTime} IS NOT NULL
        AND ${table.newEndTime} IS NOT NULL
        AND ${table.newEndTime} > ${table.newStartTime}
      ) OR (
        ${table.kind} = 'LEAVE'
        AND ${table.effectiveTo} IS NOT NULL
        AND ${table.effectiveTo} >= ${table.effectiveFrom}
        AND ${table.newDayOfWeek} IS NULL
        AND ${table.newStartTime} IS NULL
        AND ${table.newEndTime} IS NULL
      ) OR (
        ${table.kind} = 'TERMINATION'
        AND ${table.effectiveTo} IS NULL
        AND ${table.newDayOfWeek} IS NULL
        AND ${table.newStartTime} IS NULL
        AND ${table.newEndTime} IS NULL
      )`,
    ),
    check(
      'schedule_slot_adjustments_cancellation_check',
      sql`(
        ${table.status} = 'CANCELLED' AND ${table.cancelledAt} IS NOT NULL
      ) OR (
        ${table.status} = 'ACTIVE' AND ${table.cancelledAt} IS NULL
      )`,
    ),
  ],
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    actorRole: activityActorRoleEnum('actor_role').notNull(),
    action: activityActionEnum('action').notNull(),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    requestId: uuid('request_id').references(() => lessonRequests.id, {
      onDelete: 'restrict',
    }),
    studentId: uuid('student_id').references(() => students.id, {
      onDelete: 'restrict',
    }),
    scheduleSlotId: uuid('schedule_slot_id').references(
      () => lessonScheduleSlots.id,
      { onDelete: 'restrict' },
    ),
    summary: text('summary').notNull(),
    note: text('note'),
    metadata: jsonb('metadata')
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('activity_logs_created_at_idx').on(table.createdAt),
    index('activity_logs_request_id_idx').on(table.requestId),
    index('activity_logs_entity_idx').on(table.entityType, table.entityId),
    index('activity_logs_student_id_idx').on(table.studentId),
    index('activity_logs_schedule_slot_id_idx').on(table.scheduleSlotId),
    index('activity_logs_actor_id_idx').on(table.actorId),
  ],
);
