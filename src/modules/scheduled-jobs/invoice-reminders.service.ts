import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/database/db-executor.js';
import {
  invoiceItems,
  invoices,
  users,
} from '../../infrastructure/database/schema/index.js';
import {
  addDays,
  todayUtcDateOnly,
} from '../lesson-requests/lesson-request.util.js';
import { insertOutboxRows, type OutboxRow } from './outbox.util.js';
import { REMINDERS_CONFIG, type RemindersConfig } from './reminders.config.js';

export type InvoiceReminderStage = 'DUE_SOON_3' | 'DUE_SOON_1' | 'OVERDUE';

export function resolveInvoiceReminderStage(
  today: string,
  dueDate: string,
): InvoiceReminderStage | null {
  if (today === addDays(dueDate, -3)) return 'DUE_SOON_3';
  if (today === addDays(dueDate, -1)) return 'DUE_SOON_1';
  if (today > dueDate) return 'OVERDUE';
  return null;
}

export function buildInvoiceReminderPayload(params: {
  invoiceId: string;
  invoiceNumber: string;
  period: string;
  total: number;
  dueDate: string;
  sessionCount: number;
  parentName: string;
}): Record<string, unknown> {
  return {
    invoiceNumber: params.invoiceNumber,
    period: params.period,
    total: params.total,
    dueDate: params.dueDate,
    sessionCount: params.sessionCount,
    parentName: params.parentName,
    linkPath: `/dashboard/invoices/${params.invoiceId}`,
  };
}

@Injectable()
export class InvoiceRemindersService {
  constructor(
    @Inject(REMINDERS_CONFIG) private readonly config: RemindersConfig,
  ) {}

  async createReminders(
    db: DbExecutor,
    now: Date = new Date(),
  ): Promise<number> {
    const today = todayUtcDateOnly(now);
    const rows = await db
      .select({
        invoice: invoices,
        parentName: users.name,
        parentStatus: users.status,
        sessionCount: sql<number>`(select count(*)::int from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoices.id})`,
      })
      .from(invoices)
      .innerJoin(users, eq(invoices.parentId, users.id))
      .where(
        and(
          eq(invoices.status, 'ISSUED'),
          gte(invoices.dueDate, this.config.startDate),
        ),
      );

    const candidates = rows
      .map((row) => ({
        row,
        stage: resolveInvoiceReminderStage(today, row.invoice.dueDate),
      }))
      .filter(
        (candidate): candidate is { row: (typeof rows)[number]; stage: InvoiceReminderStage } =>
          candidate.stage !== null,
      );

    if (candidates.length === 0) return 0;

    const hasOverdue = candidates.some((candidate) => candidate.stage === 'OVERDUE');
    const admins = hasOverdue
      ? await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(and(eq(users.role, 'ADMIN'), eq(users.status, 'ACTIVE')))
      : [];

    const outboxRows: OutboxRow[] = [];
    for (const { row, stage } of candidates) {
      const invoice = row.invoice;
      const payload = buildInvoiceReminderPayload({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        period: invoice.period,
        total: invoice.total,
        dueDate: invoice.dueDate,
        sessionCount: Number(row.sessionCount ?? 0),
        parentName: row.parentName,
      });

      const recipients: { id: string }[] = [];
      if (row.parentStatus === 'ACTIVE') {
        recipients.push({ id: invoice.parentId });
      }
      if (stage === 'OVERDUE') {
        recipients.push(...admins);
      }

      const seen = new Set<string>();
      for (const recipient of recipients) {
        if (seen.has(recipient.id)) continue;
        seen.add(recipient.id);
        outboxRows.push({
          recipientId: recipient.id,
          type:
            stage === 'OVERDUE' ? 'INVOICE_OVERDUE' : 'INVOICE_DUE_SOON',
          stage,
          entityType: 'INVOICE',
          entityId: invoice.id,
          dedupeKey: `invoice-reminder:${invoice.id}:${stage}:${recipient.id}`,
          payload,
        });
      }
    }

    if (outboxRows.length === 0) return 0;
    return insertOutboxRows(db, outboxRows);
  }
}
