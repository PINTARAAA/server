import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import {
  invoicePaymentMethodEnum,
  invoiceStatusEnum,
  paymentProviderEnum,
  tutorPayoutStatusEnum,
} from './enums.js';
import { lessonSessions } from './lesson-sessions.js';
import { students } from './student-registration.js';
import { users } from './users.js';

export const billingRuns = pgTable(
  'billing_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    period: varchar('period', { length: 7 }).notNull(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    generatedBy: uuid('generated_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('billing_runs_period_idx').on(table.period),
    index('billing_runs_generated_by_idx').on(table.generatedBy),
  ],
);

export const payoutRuns = pgTable(
  'payout_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    period: varchar('period', { length: 7 }).notNull(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    generatedBy: uuid('generated_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payout_runs_period_idx').on(table.period),
    index('payout_runs_generated_by_idx').on(table.generatedBy),
  ],
);

export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billingRunId: uuid('billing_run_id')
      .notNull()
      .references(() => billingRuns.id, { onDelete: 'restrict' }),
    parentId: uuid('parent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    invoiceNumber: varchar('invoice_number', { length: 32 }).notNull().unique(),
    period: varchar('period', { length: 7 }).notNull(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    total: integer('total').notNull(),
    status: invoiceStatusEnum('status').notNull().default('ISSUED'),
    dueDate: date('due_date').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    paymentMethod: invoicePaymentMethodEnum('payment_method'),
    paymentProvider: paymentProviderEnum('payment_provider'),
    paidBy: uuid('paid_by').references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('invoices_billing_run_id_parent_id_unique').on(table.billingRunId, table.parentId),
    index('invoices_parent_id_idx').on(table.parentId),
    index('invoices_period_idx').on(table.period),
    index('invoices_status_idx').on(table.status),
    index('invoices_paid_by_idx').on(table.paidBy),
    check('invoices_total_check', sql`${table.total} >= 0`),
    check(
      'invoices_payment_state_check',
      sql`(${table.status} = 'PAID' AND ${table.paidAt} IS NOT NULL) OR (${table.status} = 'ISSUED' AND ${table.paidAt} IS NULL)`,
    ),
  ],
);

export const invoiceItems = pgTable(
  'invoice_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .unique()
      .references(() => lessonSessions.id, { onDelete: 'restrict' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    studentName: varchar('student_name', { length: 120 }).notNull(),
    sessionDate: date('session_date').notNull(),
    subjectNames: text('subject_names').notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    amount: integer('amount').notNull(),
    tutorFee: integer('tutor_fee').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('invoice_items_invoice_id_idx').on(table.invoiceId),
    index('invoice_items_student_id_idx').on(table.studentId),
    index('invoice_items_session_date_idx').on(table.sessionDate),
    check('invoice_items_amount_check', sql`${table.amount} > 0`),
    check(
      'invoice_items_tutor_fee_check',
      sql`${table.tutorFee} >= 0 AND ${table.tutorFee} <= ${table.amount}`,
    ),
    check('invoice_items_duration_check', sql`${table.durationMinutes} > 0`),
  ],
);

export const tutorPayouts = pgTable(
  'tutor_payouts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    payoutRunId: uuid('payout_run_id')
      .notNull()
      .references(() => payoutRuns.id, { onDelete: 'restrict' }),
    tutorId: uuid('tutor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    period: varchar('period', { length: 7 }).notNull(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    total: integer('total').notNull(),
    status: tutorPayoutStatusEnum('status').notNull().default('ISSUED'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('tutor_payouts_payout_run_id_tutor_id_unique').on(
      table.payoutRunId,
      table.tutorId,
    ),
    index('tutor_payouts_tutor_id_idx').on(table.tutorId),
    index('tutor_payouts_period_idx').on(table.period),
    index('tutor_payouts_status_idx').on(table.status),
    check('tutor_payouts_total_check', sql`${table.total} >= 0`),
    check(
      'tutor_payouts_payment_state_check',
      sql`(${table.status} = 'PAID' AND ${table.paidAt} IS NOT NULL) OR (${table.status} = 'ISSUED' AND ${table.paidAt} IS NULL)`,
    ),
  ],
);

export const tutorPayoutItems = pgTable(
  'tutor_payout_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    payoutId: uuid('payout_id')
      .notNull()
      .references(() => tutorPayouts.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .unique()
      .references(() => lessonSessions.id, { onDelete: 'restrict' }),
    studentName: varchar('student_name', { length: 120 }).notNull(),
    sessionDate: date('session_date').notNull(),
    amount: integer('amount').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('tutor_payout_items_payout_id_idx').on(table.payoutId),
    index('tutor_payout_items_session_date_idx').on(table.sessionDate),
    check('tutor_payout_items_amount_check', sql`${table.amount} >= 0`),
  ],
);
