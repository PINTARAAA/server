import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { buildSearchCondition, resolveOrderBy } from '../../../common/query/list-query.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { studentAvatarUrl, userAvatarUrl } from '../../../common/upload/avatar.util.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  invoiceItems,
  invoices,
  paymentTransactions,
  students,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import type { ListInvoicesQueryDto, MyInvoicesQueryDto } from '../dto/billing-query.dto.js';
import type {
  InvoiceDetailDto,
  InvoiceListItemDto,
  InvoicePeriodListResponseDto,
  InvoicePeriodSummaryDto,
} from '../dto/invoice-response.dto.js';
import { PaymentsService } from '../../payments/payments.service.js';
import { toInvoicePaymentDto } from '../../payments/payment.mapper.js';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function splitSubjectNames(value: string): string[] {
  return value
    .split(', ')
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
}

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly paymentsService: PaymentsService,
  ) {}

  async findAll(
    query: ListInvoicesQueryDto,
  ): Promise<PaginatedResult<InvoiceListItemDto>> {
    return this.listInvoices(query, query.parentId);
  }

  async findAllForParent(
    user: AuthUser,
    query: MyInvoicesQueryDto,
  ): Promise<PaginatedResult<InvoiceListItemDto>> {
    return this.listInvoices(query, user.id);
  }

  async findPeriods(
    query: PaginationQueryDto,
  ): Promise<InvoicePeriodListResponseDto> {
    return this.listPeriods(query);
  }

  async findPeriodsForParent(
    user: AuthUser,
    query: PaginationQueryDto,
  ): Promise<InvoicePeriodListResponseDto> {
    return this.listPeriods(query, user.id);
  }

  async findOne(id: string): Promise<InvoiceDetailDto> {
    return this.getDetail(id);
  }

  async findOneForParent(user: AuthUser, id: string): Promise<InvoiceDetailDto> {
    const detail = await this.getDetail(id);
    if (detail.parentId !== user.id) {
      throw new ForbiddenException('Invoice bukan milik Anda');
    }
    return detail;
  }

  async markPaid(id: string, actor?: AuthUser): Promise<InvoiceDetailDto> {
    const [existing] = await this.db
      .select({ id: invoices.id, status: invoices.status })
      .from(invoices)
      .where(eq(invoices.id, id))
      .limit(1);
    if (!existing) {
      throw new NotFoundException('Invoice tidak ditemukan');
    }

    if (existing.status !== 'PAID') {
      const now = new Date();
      const updated = await this.db
        .update(invoices)
        .set({
          status: 'PAID',
          paidAt: now,
          paymentMethod: 'CASH',
          paymentProvider: null,
          paidBy: actor?.id ?? null,
          updatedAt: now,
        })
        .where(and(eq(invoices.id, id), eq(invoices.status, 'ISSUED')))
        .returning({ id: invoices.id });
      if (updated.length > 0) {
        await this.paymentsService.expireActiveTransactions(id).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `Gagal expire transaksi pembayaran aktif invoice ${id}: ${message}`,
          );
        });
        await this.paymentsService.notifyInvoicePaid(id).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(`Gagal mengirim notifikasi invoice lunas ${id}: ${message}`);
        });
      }
    }

    return this.getDetail(id);
  }

  private async listInvoices(
    query: MyInvoicesQueryDto,
    parentId: string | undefined,
  ): Promise<PaginatedResult<InvoiceListItemDto>> {
    const conditions: SQL[] = [];
    if (parentId) {
      conditions.push(eq(invoices.parentId, parentId));
    }
    if (query.period) {
      conditions.push(eq(invoices.period, query.period));
    }
    if (query.status) {
      conditions.push(eq(invoices.status, query.status));
    }
    const searchCondition = buildSearchCondition(query.search, [
      invoices.invoiceNumber,
      users.name,
    ]);
    if (searchCondition) {
      conditions.push(searchCondition);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const orderBy = resolveOrderBy(query.sortBy, query.sortOrder, {
      allowed: {
        issuedAt: invoices.issuedAt,
        period: invoices.period,
        total: invoices.total,
        status: invoices.status,
        dueDate: invoices.dueDate,
        invoiceNumber: invoices.invoiceNumber,
      },
      default: { column: invoices.issuedAt, direction: 'desc' },
    });

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          invoice: invoices,
          parentName: users.name,
          parentAvatarKey: users.avatarKey,
          parentUpdatedAt: users.updatedAt,
          sessionCount: sql<number>`(select count(*)::int from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoices.id})`,
        })
        .from(invoices)
        .innerJoin(users, eq(invoices.parentId, users.id))
        .where(where)
        .orderBy(orderBy)
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({ total: count() })
        .from(invoices)
        .innerJoin(users, eq(invoices.parentId, users.id))
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);
    return {
      data: rows.map((row) =>
        this.mapListItem(
          row.invoice,
          row.parentName,
          Number(row.sessionCount ?? 0),
          userAvatarUrl(
            row.invoice.parentId,
            row.parentAvatarKey,
            row.parentUpdatedAt,
          ),
        ),
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  private async listPeriods(
    query: PaginationQueryDto,
    parentId?: string,
  ): Promise<InvoicePeriodListResponseDto> {
    const where = parentId ? eq(invoices.parentId, parentId) : undefined;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          period: invoices.period,
          periodStart: invoices.periodStart,
          periodEnd: invoices.periodEnd,
          invoiceCount: count(),
          paidCount: sql<number>`(count(*) filter (where ${invoices.status} = 'PAID'))::int`,
          unpaidCount: sql<number>`(count(*) filter (where ${invoices.status} = 'ISSUED'))::int`,
          totalAmount: sql<number>`coalesce(sum(${invoices.total}), 0)::int`,
          paidAmount: sql<number>`coalesce(sum(${invoices.total}) filter (where ${invoices.status} = 'PAID'), 0)::int`,
          unpaidAmount: sql<number>`coalesce(sum(${invoices.total}) filter (where ${invoices.status} = 'ISSUED'), 0)::int`,
        })
        .from(invoices)
        .where(where)
        .groupBy(invoices.period, invoices.periodStart, invoices.periodEnd)
        .orderBy(desc(invoices.period))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({
          total: sql<number>`count(distinct ${invoices.period})::int`,
        })
        .from(invoices)
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);
    return {
      data: rows.map(
        (row): InvoicePeriodSummaryDto => ({
          period: row.period,
          periodStart: row.periodStart,
          periodEnd: row.periodEnd,
          invoiceCount: Number(row.invoiceCount ?? 0),
          paidCount: Number(row.paidCount ?? 0),
          unpaidCount: Number(row.unpaidCount ?? 0),
          totalAmount: Number(row.totalAmount ?? 0),
          paidAmount: Number(row.paidAmount ?? 0),
          unpaidAmount: Number(row.unpaidAmount ?? 0),
        }),
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  private async getDetail(id: string): Promise<InvoiceDetailDto> {
    const [row] = await this.db
      .select({
        invoice: invoices,
        parentName: users.name,
        parentAvatarKey: users.avatarKey,
        parentUpdatedAt: users.updatedAt,
      })
      .from(invoices)
      .innerJoin(users, eq(invoices.parentId, users.id))
      .where(eq(invoices.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException('Invoice tidak ditemukan');
    }

    const items = await this.db
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, id))
      .orderBy(
        asc(invoiceItems.sessionDate),
        asc(invoiceItems.studentName),
        asc(invoiceItems.id),
      );

    const [latestPayment] = await this.db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.invoiceId, id))
      .orderBy(desc(paymentTransactions.createdAt), desc(paymentTransactions.id))
      .limit(1);

    const studentIds = [...new Set(items.map((item) => item.studentId))];
    const studentRows =
      studentIds.length === 0
        ? []
        : await this.db
            .select({
              id: students.id,
              avatarKey: students.avatarKey,
              updatedAt: students.updatedAt,
            })
            .from(students)
            .where(inArray(students.id, studentIds));
    const studentAvatarById = new Map(
      studentRows.map((row) => [
        row.id,
        studentAvatarUrl(row.id, row.avatarKey, row.updatedAt),
      ]),
    );

    const studentsMap = new Map<
      string,
      InvoiceDetailDto['students'][number]
    >();
    for (const item of items) {
      let group = studentsMap.get(item.studentId);
      if (!group) {
        group = {
          studentId: item.studentId,
          studentName: item.studentName,
          studentAvatarUrl: studentAvatarById.get(item.studentId) ?? null,
          sessionCount: 0,
          total: 0,
          items: [],
        };
        studentsMap.set(item.studentId, group);
      }
      group.sessionCount += 1;
      group.total += item.amount;
      group.items.push({
        id: item.id,
        sessionId: item.sessionId,
        sessionDate: item.sessionDate,
        subjectNames: splitSubjectNames(item.subjectNames),
        durationMinutes: item.durationMinutes,
        amount: item.amount,
      });
    }

    const base = this.mapListItem(
      row.invoice,
      row.parentName,
      items.length,
      userAvatarUrl(
        row.invoice.parentId,
        row.parentAvatarKey,
        row.parentUpdatedAt,
      ),
    );
    return {
      id: base.id,
      invoiceNumber: base.invoiceNumber,
      period: base.period,
      periodStart: base.periodStart,
      periodEnd: base.periodEnd,
      parentId: base.parentId,
      parentName: base.parentName,
      parentAvatarUrl: base.parentAvatarUrl,
      sessionCount: base.sessionCount,
      total: base.total,
      status: base.status,
      dueDate: base.dueDate,
      issuedAt: base.issuedAt,
      paidAt: base.paidAt,
      paymentMethod: base.paymentMethod,
      paymentProvider: base.paymentProvider,
      paidBy: base.paidBy,
      payment: latestPayment ? toInvoicePaymentDto(latestPayment) : null,
      students: [...studentsMap.values()],
    };
  }

  private mapListItem(
    invoice: typeof invoices.$inferSelect,
    parentName: string,
    sessionCount: number,
    parentAvatarUrl: string | null,
  ): InvoiceListItemDto {
    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      period: invoice.period,
      periodStart: invoice.periodStart,
      periodEnd: invoice.periodEnd,
      parentId: invoice.parentId,
      parentName,
      parentAvatarUrl,
      sessionCount,
      total: invoice.total,
      status: invoice.status,
      dueDate: invoice.dueDate,
      issuedAt: toIso(invoice.issuedAt),
      paidAt: invoice.paidAt ? toIso(invoice.paidAt) : null,
      paymentMethod: invoice.paymentMethod,
      paymentProvider: invoice.paymentProvider,
      paidBy: invoice.paidBy,
    };
  }
}
