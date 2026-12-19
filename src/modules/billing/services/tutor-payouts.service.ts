import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import { buildSearchCondition, resolveOrderBy } from '../../../common/query/list-query.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { userAvatarUrl } from '../../../common/upload/avatar.util.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  tutorPayoutItems,
  tutorPayouts,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type {
  ListTutorPayoutsQueryDto,
  MyTutorPayoutsQueryDto,
} from '../dto/billing-query.dto.js';
import type {
  TutorPayoutDetailDto,
  TutorPayoutListItemDto,
  TutorPayoutPeriodListResponseDto,
  TutorPayoutPeriodSummaryDto,
} from '../dto/tutor-payout-response.dto.js';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class TutorPayoutsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async findAll(
    query: ListTutorPayoutsQueryDto,
  ): Promise<PaginatedResult<TutorPayoutListItemDto>> {
    return this.listPayouts(query, query.tutorId);
  }

  async findAllForTutor(
    user: AuthUser,
    query: MyTutorPayoutsQueryDto,
  ): Promise<PaginatedResult<TutorPayoutListItemDto>> {
    return this.listPayouts(query, user.id);
  }

  async findPeriods(
    query: PaginationQueryDto,
  ): Promise<TutorPayoutPeriodListResponseDto> {
    return this.listPeriods(query);
  }

  async findPeriodsForTutor(
    user: AuthUser,
    query: PaginationQueryDto,
  ): Promise<TutorPayoutPeriodListResponseDto> {
    return this.listPeriods(query, user.id);
  }

  async findOne(id: string): Promise<TutorPayoutDetailDto> {
    return this.getDetail(id);
  }

  async findOneForTutor(user: AuthUser, id: string): Promise<TutorPayoutDetailDto> {
    const detail = await this.getDetail(id);
    if (detail.tutorId !== user.id) {
      throw new ForbiddenException('Rekap honor bukan milik Anda');
    }
    return detail;
  }

  async markPaid(id: string): Promise<TutorPayoutDetailDto> {
    const [existing] = await this.db
      .select({ id: tutorPayouts.id, status: tutorPayouts.status })
      .from(tutorPayouts)
      .where(eq(tutorPayouts.id, id))
      .limit(1);
    if (!existing) {
      throw new NotFoundException('Rekap honor tutor tidak ditemukan');
    }

    if (existing.status !== 'PAID') {
      const now = new Date();
      await this.db
        .update(tutorPayouts)
        .set({ status: 'PAID', paidAt: now, updatedAt: now })
        .where(eq(tutorPayouts.id, id));
    }

    return this.getDetail(id);
  }

  private async listPayouts(
    query: MyTutorPayoutsQueryDto,
    tutorId: string | undefined,
  ): Promise<PaginatedResult<TutorPayoutListItemDto>> {
    const conditions: SQL[] = [];
    if (tutorId) {
      conditions.push(eq(tutorPayouts.tutorId, tutorId));
    }
    if (query.period) {
      conditions.push(eq(tutorPayouts.period, query.period));
    }
    if (query.status) {
      conditions.push(eq(tutorPayouts.status, query.status));
    }
    const searchCondition = buildSearchCondition(query.search, [users.name]);
    if (searchCondition) {
      conditions.push(searchCondition);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const orderBy = resolveOrderBy(query.sortBy, query.sortOrder, {
      allowed: {
        issuedAt: tutorPayouts.issuedAt,
        period: tutorPayouts.period,
        total: tutorPayouts.total,
        status: tutorPayouts.status,
      },
      default: { column: tutorPayouts.issuedAt, direction: 'desc' },
    });

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          payout: tutorPayouts,
          tutorName: users.name,
          tutorAvatarKey: users.avatarKey,
          tutorUpdatedAt: users.updatedAt,
          sessionCount: sql<number>`(select count(*)::int from ${tutorPayoutItems} where ${tutorPayoutItems.payoutId} = ${tutorPayouts.id})`,
        })
        .from(tutorPayouts)
        .innerJoin(users, eq(tutorPayouts.tutorId, users.id))
        .where(where)
        .orderBy(orderBy)
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({ total: count() })
        .from(tutorPayouts)
        .innerJoin(users, eq(tutorPayouts.tutorId, users.id))
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);
    return {
      data: rows.map((row) =>
        this.mapListItem(
          row.payout,
          row.tutorName,
          Number(row.sessionCount ?? 0),
          userAvatarUrl(
            row.payout.tutorId,
            row.tutorAvatarKey,
            row.tutorUpdatedAt,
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
    tutorId?: string,
  ): Promise<TutorPayoutPeriodListResponseDto> {
    const where = tutorId ? eq(tutorPayouts.tutorId, tutorId) : undefined;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          period: tutorPayouts.period,
          periodStart: tutorPayouts.periodStart,
          periodEnd: tutorPayouts.periodEnd,
          payoutCount: count(),
          paidCount: sql<number>`(count(*) filter (where ${tutorPayouts.status} = 'PAID'))::int`,
          unpaidCount: sql<number>`(count(*) filter (where ${tutorPayouts.status} = 'ISSUED'))::int`,
          totalAmount: sql<number>`coalesce(sum(${tutorPayouts.total}), 0)::int`,
          paidAmount: sql<number>`coalesce(sum(${tutorPayouts.total}) filter (where ${tutorPayouts.status} = 'PAID'), 0)::int`,
          unpaidAmount: sql<number>`coalesce(sum(${tutorPayouts.total}) filter (where ${tutorPayouts.status} = 'ISSUED'), 0)::int`,
        })
        .from(tutorPayouts)
        .where(where)
        .groupBy(tutorPayouts.period, tutorPayouts.periodStart, tutorPayouts.periodEnd)
        .orderBy(desc(tutorPayouts.period))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({
          total: sql<number>`count(distinct ${tutorPayouts.period})::int`,
        })
        .from(tutorPayouts)
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);
    return {
      data: rows.map(
        (row): TutorPayoutPeriodSummaryDto => ({
          period: row.period,
          periodStart: row.periodStart,
          periodEnd: row.periodEnd,
          payoutCount: Number(row.payoutCount ?? 0),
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

  private async getDetail(id: string): Promise<TutorPayoutDetailDto> {
    const [row] = await this.db
      .select({
        payout: tutorPayouts,
        tutorName: users.name,
        tutorAvatarKey: users.avatarKey,
        tutorUpdatedAt: users.updatedAt,
      })
      .from(tutorPayouts)
      .innerJoin(users, eq(tutorPayouts.tutorId, users.id))
      .where(eq(tutorPayouts.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException('Rekap honor tutor tidak ditemukan');
    }

    const items = await this.db
      .select()
      .from(tutorPayoutItems)
      .where(eq(tutorPayoutItems.payoutId, id))
      .orderBy(
        asc(tutorPayoutItems.sessionDate),
        asc(tutorPayoutItems.studentName),
        asc(tutorPayoutItems.id),
      );

    const base = this.mapListItem(
      row.payout,
      row.tutorName,
      items.length,
      userAvatarUrl(
        row.payout.tutorId,
        row.tutorAvatarKey,
        row.tutorUpdatedAt,
      ),
    );
    return {
      id: base.id,
      period: base.period,
      periodStart: base.periodStart,
      periodEnd: base.periodEnd,
      tutorId: base.tutorId,
      tutorName: base.tutorName,
      tutorAvatarUrl: base.tutorAvatarUrl,
      sessionCount: base.sessionCount,
      total: base.total,
      status: base.status,
      issuedAt: base.issuedAt,
      paidAt: base.paidAt,
      items: items.map((item) => ({
        id: item.id,
        sessionId: item.sessionId,
        sessionDate: item.sessionDate,
        studentName: item.studentName,
        amount: item.amount,
      })),
    };
  }

  private mapListItem(
    payout: typeof tutorPayouts.$inferSelect,
    tutorName: string,
    sessionCount: number,
    tutorAvatarUrl: string | null,
  ): TutorPayoutListItemDto {
    return {
      id: payout.id,
      period: payout.period,
      periodStart: payout.periodStart,
      periodEnd: payout.periodEnd,
      tutorId: payout.tutorId,
      tutorName,
      tutorAvatarUrl,
      sessionCount,
      total: payout.total,
      status: payout.status,
      issuedAt: toIso(payout.issuedAt),
      paidAt: payout.paidAt ? toIso(payout.paidAt) : null,
    };
  }
}
