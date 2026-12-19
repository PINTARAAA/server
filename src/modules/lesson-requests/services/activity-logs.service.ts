import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import type { DbExecutor } from '../../../common/database/db-executor.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { userAvatarUrl } from '../../../common/upload/avatar.util.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  activityLogs,
  users,
  type ActivityAction,
  type ActivityActorRole,
} from '../../../infrastructure/database/schema/index.js';
import type { ActivityLogDto } from '../dto/activity-log-response.dto.js';
import type { ListActivitiesQueryDto } from '../dto/list-activities-query.dto.js';

export interface ActivityLogEntry {
  actorId?: string | null;
  actorRole: ActivityActorRole;
  action: ActivityAction;
  entityType: string;
  entityId: string;
  requestId?: string | null;
  studentId?: string | null;
  scheduleSlotId?: string | null;
  summary: string;
  note?: string | null;
  metadata?: Record<string, unknown>;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class ActivityLogsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async write(db: DbExecutor, entry: ActivityLogEntry): Promise<string> {
    const [created] = await db
      .insert(activityLogs)
      .values({
        actorId: entry.actorId ?? null,
        actorRole: entry.actorRole,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        requestId: entry.requestId ?? null,
        studentId: entry.studentId ?? null,
        scheduleSlotId: entry.scheduleSlotId ?? null,
        summary: entry.summary,
        note: entry.note ?? null,
        metadata: entry.metadata ?? {},
      })
      .returning({ id: activityLogs.id });

    return created?.id ?? '';
  }

  async findForRequest(
    requestId: string,
    db: DbExecutor = this.db,
  ): Promise<ActivityLogDto[]> {
    const rows = await db
      .select({ log: activityLogs, actor: users })
      .from(activityLogs)
      .leftJoin(users, eq(activityLogs.actorId, users.id))
      .where(eq(activityLogs.requestId, requestId))
      .orderBy(asc(activityLogs.createdAt), asc(activityLogs.id));

    return rows.map((row) => this.mapRow(row.log, row.actor));
  }

  async findAll(
    user: AuthUser,
    query: ListActivitiesQueryDto,
  ): Promise<PaginatedResult<ActivityLogDto>> {
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
      throw new BadRequestException('dateFrom tidak boleh setelah dateTo');
    }

    const conditions: SQL[] = [];
    if (query.requestId) {
      conditions.push(eq(activityLogs.requestId, query.requestId));
    }
    if (query.studentId) {
      conditions.push(eq(activityLogs.studentId, query.studentId));
    }
    if (query.scheduleSlotId) {
      conditions.push(eq(activityLogs.scheduleSlotId, query.scheduleSlotId));
    }
    if (query.action) {
      conditions.push(eq(activityLogs.action, query.action));
    }
    if (query.entityType) {
      conditions.push(eq(activityLogs.entityType, query.entityType));
    }
    if (query.dateFrom) {
      conditions.push(
        gte(activityLogs.createdAt, new Date(`${query.dateFrom}T00:00:00.000Z`)),
      );
    }
    if (query.dateTo) {
      conditions.push(
        lte(activityLogs.createdAt, new Date(`${query.dateTo}T23:59:59.999Z`)),
      );
    }

    if (user.role === 'PARENT') {
      conditions.push(
        sql`(
          ${activityLogs.studentId} IN (
            SELECT id FROM students WHERE parent_id = ${user.id}
          ) OR ${activityLogs.requestId} IN (
            SELECT lr.id
            FROM lesson_requests lr
            JOIN lesson_schedule_slots lss ON lr.schedule_slot_id = lss.id
            JOIN lesson_schedules ls ON lss.schedule_id = ls.id
            JOIN student_assignments sa ON ls.assignment_id = sa.id
            JOIN student_registrations sr ON sa.registration_id = sr.id
            JOIN students s ON sr.student_id = s.id
            WHERE s.parent_id = ${user.id}
          )
        )`,
      );
    } else if (user.role === 'TUTOR') {
      conditions.push(
        sql`(
          ${activityLogs.scheduleSlotId} IN (
            SELECT lss.id
            FROM lesson_schedule_slots lss
            JOIN lesson_schedules ls ON lss.schedule_id = ls.id
            JOIN student_assignments sa ON ls.assignment_id = sa.id
            WHERE sa.tutor_id = ${user.id}
          ) OR ${activityLogs.requestId} IN (
            SELECT lr.id
            FROM lesson_requests lr
            JOIN lesson_schedule_slots lss ON lr.schedule_slot_id = lss.id
            JOIN lesson_schedules ls ON lss.schedule_id = ls.id
            JOIN student_assignments sa ON ls.assignment_id = sa.id
            WHERE sa.tutor_id = ${user.id}
          )
        )`,
      );
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({ log: activityLogs, actor: users })
        .from(activityLogs)
        .leftJoin(users, eq(activityLogs.actorId, users.id))
        .where(where)
        .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({ total: count() })
        .from(activityLogs)
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);
    return {
      data: rows.map((row) => this.mapRow(row.log, row.actor)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  private mapRow(
    log: typeof activityLogs.$inferSelect,
    actor: typeof users.$inferSelect | null,
  ): ActivityLogDto {
    return {
      id: log.id,
      actor:
        log.actorId && actor
          ? {
              id: actor.id,
              name: actor.name,
              avatarUrl: userAvatarUrl(
                actor.id,
                actor.avatarKey,
                actor.updatedAt,
              ),
              role: actor.role as 'ADMIN' | 'TUTOR' | 'PARENT',
            }
          : null,
      actorRole: log.actorRole,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      requestId: log.requestId,
      studentId: log.studentId,
      scheduleSlotId: log.scheduleSlotId,
      summary: log.summary,
      note: log.note,
      metadata: (log.metadata ?? {}) as Record<string, unknown>,
      createdAt: toIso(log.createdAt),
    };
  }
}
