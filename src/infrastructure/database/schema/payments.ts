import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { invoices } from './billing.js';
import { paymentProviderEnum, paymentTransactionStatusEnum } from './enums.js';

export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'restrict' }),
    provider: paymentProviderEnum('provider').notNull().default('MIDTRANS'),
    orderId: varchar('order_id', { length: 64 }).notNull(),
    snapToken: text('snap_token'),
    redirectUrl: text('redirect_url'),
    amount: integer('amount').notNull(),
    status: paymentTransactionStatusEnum('status').notNull().default('PENDING'),
    paymentType: varchar('payment_type', { length: 50 }),
    transactionId: varchar('transaction_id', { length: 100 }),
    fraudStatus: varchar('fraud_status', { length: 50 }),
    rawPayload: jsonb('raw_payload')
      .notNull()
      .default(sql`'{}'::jsonb`),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    settledAt: timestamp('settled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('payment_transactions_order_id_unique').on(table.orderId),
    uniqueIndex('payment_transactions_active_invoice_unique')
      .on(table.invoiceId)
      .where(sql`${table.status} in ('PENDING', 'PENDING_REVIEW')`),
    index('payment_transactions_invoice_id_idx').on(table.invoiceId),
    index('payment_transactions_status_idx').on(table.status),
    index('payment_transactions_transaction_id_idx').on(table.transactionId),
    check('payment_transactions_amount_check', sql`${table.amount} > 0`),
    check(
      'payment_transactions_settled_at_check',
      sql`(${table.status} = 'SETTLED' AND ${table.settledAt} IS NOT NULL) OR (${table.status} <> 'SETTLED')`,
    ),
  ],
);
