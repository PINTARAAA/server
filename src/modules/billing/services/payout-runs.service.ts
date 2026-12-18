import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { count, desc, eq, sql } from 'drizzle-orm';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import type { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  invoices,
  payoutRuns,
  tutorPayoutItems,
  tutorPayouts,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type { CreatePayoutRunDto } from '../dto/billing-query.dto.js';
import type {
  PayoutPreviewResponseDto,
  PayoutRunResponseDto,
  PayoutRunSummaryDto,
  PayoutSummaryDto,
} from '../dto/payout-run-response.dto.js';
import {
  loadPayoutableSessions,
  loadPayoutableSummary,
} from '../billing-sessions.js';
import {
  buildPayoutPreview,
  groupSessionsByTutor,
  parsePeriod,
} from '../billing.util.js';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class PayoutRunsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async getPreview(period: string): Promise<PayoutPreviewResponseDto> {
    const range = parsePeriod(period);
    const sessions = await loadPayoutableSessions(this.db);
    return buildPayoutPreview(range, sessions);
  }

  async getSummary(period: string): Promise<PayoutSummaryDto> {
    const range = parsePeriod(period);
    const summary = await loadPayoutableSummary(this.db);
    const rows = await this.db
      .select({
        status: invoices.status,
        total: count(),
      })
      .from(invoices)
      .where(eq(invoices.period, range.period))
      .groupBy(invoices.status);

    let paidInvoiceCount = 0;
    let unpaidInvoiceCount = 0;
    for (const row of rows) {
      if (row.status === 'PAID') {
        paidInvoiceCount = Number(row.total ?? 0);
      } else if (row.status === 'ISSUED') {
        unpaidInvoiceCount = Number(row.total ?? 0);
      }
    }

    return {
      period: range.period,
      periodStart: range.periodStart,
      periodEnd: range.periodEnd,
      totalSessions: summary.sessionCount,
      tutorCount: summary.tutorCount,
      totalAmount: summary.totalAmount,
      paidInvoiceCount,
      unpaidInvoiceCount,
    };
  }

  async createRun(
    user: AuthUser,
    dto: CreatePayoutRunDto,
  ): Promise<PayoutRunResponseDto> {
    const range = parsePeriod(dto.period);

    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('payout-run'))`);

      const sessions = await loadPayoutableSessions(tx);
      if (sessions.length === 0) {
        throw new BadRequestException(
          'Tidak ada sesi tertagih yang belum di-payout',
        );
      }

      const now = new Date();
      const [run] = await tx
        .insert(payoutRuns)
        .values({
          period: range.period,
          periodStart: range.periodStart,
          periodEnd: range.periodEnd,
          generatedBy: user.id,
          generatedAt: now,
        })
        .returning();
      if (!run) {
        throw new BadRequestException('Gagal membuat payout run');
      }

      let payoutCount = 0;
      let totalPayout = 0;
      for (const group of groupSessionsByTutor(sessions)) {
        const [payout] = await tx
          .insert(tutorPayouts)
          .values({
            payoutRunId: run.id,
            tutorId: group.tutorId,
            period: range.period,
            periodStart: range.periodStart,
            periodEnd: range.periodEnd,
            total: group.total,
            status: 'ISSUED',
            issuedAt: now,
          })
          .returning();
        if (!payout) {
          throw new BadRequestException('Gagal membuat rekap honor tutor');
        }

        await tx.insert(tutorPayoutItems).values(
          group.sessions.map((session) => ({
            payoutId: payout.id,
            sessionId: session.sessionId,
            studentName: session.studentName,
            sessionDate: session.sessionDate,
            amount: session.tutorFee,
          })),
        );

        payoutCount += 1;
        totalPayout += group.total;
      }

      return {
        id: run.id,
        period: range.period,
        periodStart: range.periodStart,
        periodEnd: range.periodEnd,
        generatedBy: user.id,
        generatedAt: now.toISOString(),
        sessionCount: sessions.length,
        payoutCount,
        totalPayout,
      };
    });
  }

  async listRuns(
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<PayoutRunSummaryDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          run: payoutRuns,
          generatedByName: users.name,
          payoutCount: sql<number>`(select count(*)::int from ${tutorPayouts} where ${tutorPayouts.payoutRunId} = ${payoutRuns.id})`,
          totalPayout: sql<number>`(select coalesce(sum(${tutorPayouts.total}), 0)::int from ${tutorPayouts} where ${tutorPayouts.payoutRunId} = ${payoutRuns.id})`,
        })
        .from(payoutRuns)
        .innerJoin(users, eq(payoutRuns.generatedBy, users.id))
        .orderBy(desc(payoutRuns.generatedAt), desc(payoutRuns.id))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db.select({ total: count() }).from(payoutRuns),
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
        payoutCount: Number(row.payoutCount ?? 0),
        totalPayout: Number(row.totalPayout ?? 0),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
