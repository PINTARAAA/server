import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { count, desc, eq, sql } from 'drizzle-orm';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import type { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  billingRuns,
  invoiceItems,
  invoices,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type { CreateBillingRunDto } from '../dto/billing-query.dto.js';
import type {
  BillingPreviewResponseDto,
  BillingRunResponseDto,
  BillingRunSummaryDto,
  BillingSummaryDto,
} from '../dto/billing-response.dto.js';
import {
  loadInvoiceableSessions,
  loadInvoiceableSummary,
  loadPeriodSessionStatusCounts,
} from '../billing-sessions.js';
import { buildInvoiceIssuedContent } from '../../notifications/notification-content.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import {
  buildInvoicePreview,
  formatInvoiceNumber,
  generateInvoiceCode,
  groupSessionsByParent,
  lastDayOfMonth,
  parsePeriod,
} from '../billing.util.js';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class BillingService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly notificationsService: NotificationsService,
  ) {}

  async getPreview(period: string): Promise<BillingPreviewResponseDto> {
    const range = parsePeriod(period);
    const sessions = await loadInvoiceableSessions(this.db);
    return buildInvoicePreview(range, sessions);
  }

  async getSummary(period: string): Promise<BillingSummaryDto> {
    const range = parsePeriod(period);
    const summary = await loadInvoiceableSummary(this.db);
    const statusCounts = await loadPeriodSessionStatusCounts(this.db, range);
    return {
      period: range.period,
      periodStart: range.periodStart,
      periodEnd: range.periodEnd,
      totalSessions: summary.sessionCount,
      parentCount: summary.parentCount,
      totalAmount: summary.totalAmount,
      scheduledSessions: statusCounts.scheduledSessions,
      pendingVerificationSessions: statusCounts.pendingVerificationSessions,
    };
  }

  async createRun(
    user: AuthUser,
    dto: CreateBillingRunDto,
  ): Promise<BillingRunResponseDto> {
    const range = parsePeriod(dto.period);

    const { result, notifications } = await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('billing-run'))`);

      const sessions = await loadInvoiceableSessions(tx);
      if (sessions.length === 0) {
        throw new BadRequestException(
          'Tidak ada sesi terverifikasi yang belum ditagih',
        );
      }

      const now = new Date();
      const issueDate = now.toISOString().slice(0, 10);
      const dueDate = dto.dueDate ?? lastDayOfMonth(now);
      if (dueDate < issueDate) {
        throw new BadRequestException('dueDate tidak boleh sebelum tanggal terbit');
      }

      const [run] = await tx
        .insert(billingRuns)
        .values({
          period: range.period,
          periodStart: range.periodStart,
          periodEnd: range.periodEnd,
          generatedBy: user.id,
          generatedAt: now,
        })
        .returning();
      if (!run) {
        throw new BadRequestException('Gagal membuat billing run');
      }

      const [existingInvoices] = await tx
        .select({ total: count() })
        .from(invoices)
        .where(eq(invoices.period, range.period));
      let sequence = Number(existingInvoices?.total ?? 0);

      let invoiceCount = 0;
      let totalBilled = 0;
      const pendingNotifications: Array<{
        parentId: string;
        parentEmail: string | null;
        parentPhone: string | null;
        recipientName: string;
        invoiceId: string;
        invoiceNumber: string;
        total: number;
        dueDate: string;
        sessionCount: number;
      }> = [];
      for (const group of groupSessionsByParent(sessions)) {
        sequence += 1;
        const invoiceNumber = formatInvoiceNumber(
          range.period,
          sequence,
          generateInvoiceCode(),
        );
        const [invoice] = await tx
          .insert(invoices)
          .values({
            billingRunId: run.id,
            parentId: group.parentId,
            invoiceNumber,
            period: range.period,
            periodStart: range.periodStart,
            periodEnd: range.periodEnd,
            total: group.total,
            status: 'ISSUED',
            dueDate,
            issuedAt: now,
          })
          .returning();
        if (!invoice) {
          throw new BadRequestException('Gagal membuat invoice');
        }

        await tx.insert(invoiceItems).values(
          group.sessions.map((session) => ({
            invoiceId: invoice.id,
            sessionId: session.sessionId,
            studentId: session.studentId,
            studentName: session.studentName,
            sessionDate: session.sessionDate,
            subjectNames: session.subjectNames.join(', '),
            durationMinutes: session.sessionDurationMinutes,
            amount: session.pricePerSession,
            tutorFee: session.tutorFee,
          })),
        );

        invoiceCount += 1;
        totalBilled += group.total;
        pendingNotifications.push({
          parentId: group.parentId,
          parentEmail: group.parentEmail,
          parentPhone: group.parentPhone,
          recipientName: group.parentName,
          invoiceId: invoice.id,
          invoiceNumber,
          total: group.total,
          dueDate,
          sessionCount: group.sessions.length,
        });
      }

      return {
        result: {
          id: run.id,
          period: range.period,
          periodStart: range.periodStart,
          periodEnd: range.periodEnd,
          generatedBy: user.id,
          generatedAt: now.toISOString(),
          dueDate,
          sessionCount: sessions.length,
          invoiceCount,
          totalBilled,
        },
        notifications: pendingNotifications,
      };
    });

    await Promise.all(
      notifications.map((notification) => {
        const linkPath = `/dashboard/invoices/${notification.invoiceId}`;
        const content = buildInvoiceIssuedContent({
          invoiceNumber: notification.invoiceNumber,
          period: range.period,
          total: notification.total,
          dueDate: notification.dueDate,
          sessionCount: notification.sessionCount,
          linkPath,
        });
        return this.notificationsService.notify({
          type: 'INVOICE_ISSUED',
          title: content.title,
          body: content.body,
          linkPath: content.linkPath,
          entityType: 'INVOICE',
          entityId: notification.invoiceId,
          payload: {
            invoiceNumber: notification.invoiceNumber,
            period: range.period,
            total: notification.total,
            dueDate: notification.dueDate,
            sessionCount: notification.sessionCount,
            linkPath,
          },
          recipients: [
            {
              userId: notification.parentId,
              name: notification.recipientName,
              email: notification.parentEmail,
              phone: notification.parentPhone,
            },
          ],
          dedupeKey: (recipientId) =>
            `invoice-issued:${notification.invoiceId}:${recipientId}`,
          sendEmail: (recipient) => ({
            template: 'invoice-issued',
            data: {
              recipientName: recipient.name,
              invoiceNumber: notification.invoiceNumber,
              period: range.period,
              total: notification.total,
              dueDate: notification.dueDate,
              sessionCount: notification.sessionCount,
              linkPath,
            },
          }),
          sendWhatsApp: true,
        });
      }),
    );

    return result;
  }

  async listRuns(
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<BillingRunSummaryDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          run: billingRuns,
          generatedByName: users.name,
          invoiceCount: sql<number>`(select count(*)::int from ${invoices} where ${invoices.billingRunId} = ${billingRuns.id})`,
          totalBilled: sql<number>`(select coalesce(sum(${invoices.total}), 0)::int from ${invoices} where ${invoices.billingRunId} = ${billingRuns.id})`,
        })
        .from(billingRuns)
        .innerJoin(users, eq(billingRuns.generatedBy, users.id))
        .orderBy(desc(billingRuns.generatedAt), desc(billingRuns.id))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db.select({ total: count() }).from(billingRuns),
    ]);

    const total = Number(totalRow?.total ?? 0);
    return {
      data: rows.map((row) => ({
        id: row.run.id,
        period: row.run.period,
        periodStart: row.run.periodStart,
        periodEnd: row.run.periodEnd,
        generatedBy: row.run.generatedBy,
        generatedByName: row.generatedByName,
        generatedAt: toIso(row.run.generatedAt),
        invoiceCount: Number(row.invoiceCount ?? 0),
        totalBilled: Number(row.totalBilled ?? 0),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
