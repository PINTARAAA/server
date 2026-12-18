import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  eq,
  gte,
  inArray,
  lte,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { DbExecutor } from '../../../common/database/db-executor.js';
import { isPgErrorCode } from '../../../common/database/pg-error.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { resolveOrderBy } from '../../../common/query/list-query.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  lessonRequests,
  lessonScheduleSlotSubjects,
  lessonScheduleSlots,
  lessonSchedules,
  scheduleSlotAdjustments,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type { ActivityLogDto } from '../dto/activity-log-response.dto.js';
import type { CreateLessonRequestDto } from '../dto/create-lesson-request.dto.js';
import type { CounterOfferDto } from '../dto/lesson-request-action.dto.js';
import type { ListLessonRequestsQueryDto } from '../dto/list-lesson-requests-query.dto.js';
import type {
  LessonRequestDetailDto,
  LessonRequestSummaryDto,
  ScheduleSlotAdjustmentDto,
} from '../dto/lesson-request-response.dto.js';
import {
  isPendingStatus,
  mapRequestTerms,
  normalizeTime,
  termsToDbColumns,
  todayUtcDateOnly,
} from '../lesson-request.util.js';
import { ActivityLogsService } from './activity-logs.service.js';
import {
  LessonRequestNotificationsService,
  type NotifyLessonRequestParams,
} from './lesson-request-notifications.service.js';
import {
  LessonRequestContextService,
  type SlotContext,
} from './lesson-request-context.service.js';
import {
  LessonRequestValidationService,
  type LessonRequestWarning,
} from './lesson-request-validation.service.js';

const requesterUsers = alias(users, 'requester_users');
const lastProposedByUsers = alias(users, 'last_proposed_by_users');
const tutorUsers = alias(users, 'tutor_users');

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

interface RequestDetailRow {
  request: typeof lessonRequests.$inferSelect;
  requesterName: string;
  lastProposedByName: string;
  context: SlotContext;
}

export function mapAdjustmentRow(
  row: typeof scheduleSlotAdjustments.$inferSelect,
): ScheduleSlotAdjustmentDto {
  return {
    id: row.id,
    scheduleSlotId: row.scheduleSlotId,
    requestId: row.requestId,
    kind: row.kind,
    status: row.status,
    effectiveFrom: row.effectiveFrom,
    effectiveTo: row.effectiveTo,
    newDayOfWeek:
      row.newDayOfWeek === null ? null : Number(row.newDayOfWeek),
    newStartTime: row.newStartTime ? normalizeTime(row.newStartTime) : null,
    newEndTime: row.newEndTime ? normalizeTime(row.newEndTime) : null,
    cancelledBy: row.cancelledBy,
    cancelledAt: row.cancelledAt ? toIso(row.cancelledAt) : null,
    cancelReason: row.cancelReason,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

@Injectable()
export class LessonRequestsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly contextService: LessonRequestContextService,
    private readonly validationService: LessonRequestValidationService,
    private readonly activityLogsService: ActivityLogsService,
    private readonly notificationsService: LessonRequestNotificationsService,
  ) {}

  async expireStalePending(
    db: DbExecutor,
    scope: { requestId?: string; scheduleSlotId?: string } = {},
  ): Promise<void> {
    const today = todayUtcDateOnly();
    const conditions: SQL[] = [
      inArray(lessonRequests.status, ['PENDING_RESPONSE', 'PENDING_ADMIN']),
    ];
    if (scope.requestId) {
      conditions.push(eq(lessonRequests.id, scope.requestId));
    }
    if (scope.scheduleSlotId) {
      conditions.push(eq(lessonRequests.scheduleSlotId, scope.scheduleSlotId));
    }

    const rows = await db
      .select({ request: lessonRequests, studentId: students.id })
      .from(lessonRequests)
      .innerJoin(
        lessonScheduleSlots,
        eq(lessonRequests.scheduleSlotId, lessonScheduleSlots.id),
      )
      .innerJoin(
        lessonSchedules,
        eq(lessonScheduleSlots.scheduleId, lessonSchedules.id),
      )
      .innerJoin(
        studentAssignments,
        eq(lessonSchedules.assignmentId, studentAssignments.id),
      )
      .innerJoin(
        studentRegistrations,
        eq(studentAssignments.registrationId, studentRegistrations.id),
      )
      .innerJoin(students, eq(studentRegistrations.studentId, students.id))
      .where(and(...conditions));

    if (rows.length === 0) return;

    const leaveTargetIds = Array.from(
      new Set(
        rows
          .filter(
            (row) =>
              row.request.type === 'LEAVE_CHANGE' &&
              row.request.targetRequestId !== null,
          )
          .map((row) => row.request.targetRequestId as string),
      ),
    );
    const targetAdjustments =
      leaveTargetIds.length === 0
        ? []
        : await db
            .select()
            .from(scheduleSlotAdjustments)
            .where(
              and(
                inArray(scheduleSlotAdjustments.requestId, leaveTargetIds),
                eq(scheduleSlotAdjustments.kind, 'LEAVE'),
              ),
            );
    const targetAdjustmentByRequest = new Map(
      targetAdjustments.map((adjustment) => [adjustment.requestId, adjustment]),
    );

    const now = new Date();
    for (const row of rows) {
      const request = row.request;
      let expired = false;
      if (request.type === 'LEAVE_CHANGE') {
        const adjustment = request.targetRequestId
          ? targetAdjustmentByRequest.get(request.targetRequestId)
          : undefined;
        expired =
          !adjustment ||
          adjustment.status !== 'ACTIVE' ||
          !adjustment.effectiveTo ||
          today > adjustment.effectiveTo;
      } else {
        expired = request.effectiveFrom !== null && today > request.effectiveFrom;
      }
      if (!expired) continue;

      const [updated] = await db
        .update(lessonRequests)
        .set({
          status: 'EXPIRED',
          resolvedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(lessonRequests.id, request.id),
            inArray(lessonRequests.status, [
              'PENDING_RESPONSE',
              'PENDING_ADMIN',
            ]),
          ),
        )
        .returning({ id: lessonRequests.id });
      if (!updated) continue;

      await this.activityLogsService.write(db, {
        actorId: null,
        actorRole: 'SYSTEM',
        action: 'REQUEST_EXPIRED',
        entityType: 'LESSON_REQUEST',
        entityId: request.id,
        requestId: request.id,
        studentId: row.studentId,
        scheduleSlotId: request.scheduleSlotId,
        summary: 'Permohonan kedaluwarsa karena melewati tanggal efektif',
        metadata: {
          expiredAt: now.toISOString(),
          effectiveFrom: request.effectiveFrom,
          effectiveTo: request.effectiveTo,
        },
      });
    }
  }

  private async expireStandalone(scope: {
    requestId?: string;
    scheduleSlotId?: string;
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.expireStalePending(tx, scope);
    });
  }

  async create(
    user: AuthUser,
    dto: CreateLessonRequestDto,
  ): Promise<LessonRequestDetailDto> {
    const initialContext = await this.contextService.getSlotContext(
      this.db,
      dto.scheduleSlotId,
    );
    const requesterRole = this.contextService.ensureRequester(user, initialContext);
    const today = todayUtcDateOnly();

    let createdId: string;
    let notification: NotifyLessonRequestParams | undefined;
    try {
      createdId = await this.db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`schedule-slot:${dto.scheduleSlotId}`}))`,
        );
        const context = await this.contextService.getSlotContext(
          tx,
          dto.scheduleSlotId,
        );
        this.contextService.ensureRequester(user, context);
        await this.expireStalePending(tx, {
          scheduleSlotId: dto.scheduleSlotId,
        });
        const { terms } = await this.validationService.validateTerms(
          tx,
          dto.type,
          dto,
          context,
          { today },
        );
        await this.validationService.validateForApply(
          tx,
          dto.type,
          terms,
          context,
          { today, isCreate: true },
        );
        const warnings = await this.validationService.buildWarnings(
          tx,
          context,
          terms,
        );
        const now = new Date();
        const [created] = await tx
          .insert(lessonRequests)
          .values({
            type: dto.type,
            status:
              dto.type === 'TERMINATION'
                ? 'PENDING_ADMIN'
                : 'PENDING_RESPONSE',
            scheduleSlotId: dto.scheduleSlotId,
            requesterId: user.id,
            requesterRole,
            reason: dto.reason?.trim() ? dto.reason.trim() : null,
            ...termsToDbColumns(dto.type, terms),
            lastProposedBy: user.id,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: lessonRequests.id });
        if (!created) {
          throw new ConflictException('Gagal membuat permohonan');
        }

        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
          action: 'REQUEST_CREATED',
          entityType: 'LESSON_REQUEST',
          entityId: created.id,
          requestId: created.id,
          studentId: context.studentId,
          scheduleSlotId: context.scheduleSlotId,
          summary: 'Permohonan baru dibuat',
          note: dto.reason?.trim() || null,
          metadata: { terms, warnings },
        });
        notification = {
          event: 'REQUEST_CREATED',
          audience: dto.type === 'TERMINATION' ? 'ADMINS' : 'OTHER_PARTY',
          actorId: user.id,
          requestId: created.id,
          type: dto.type,
          context,
          terms,
          note: dto.reason?.trim() || null,
        };

        return created.id;
      });
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException(
          'Sudah ada permohonan menunggu pada slot jadwal ini',
        );
      }
      throw error;
    }

    if (notification) {
      await this.notificationsService.notify(notification);
    }
    return this.findOne(user, createdId);
  }

  async counterOffer(
    user: AuthUser,
    id: string,
    dto: CounterOfferDto,
  ): Promise<LessonRequestDetailDto> {
    const today = todayUtcDateOnly();
    let notification: NotifyLessonRequestParams | undefined;
    await this.db.transaction(async (tx) => {
      const [initialRequest] = await tx
        .select()
        .from(lessonRequests)
        .where(eq(lessonRequests.id, id))
        .limit(1);
      if (!initialRequest) {
        throw new NotFoundException('Permohonan tidak ditemukan');
      }
      const initialContext = await this.contextService.getSlotContext(
        tx,
        initialRequest.scheduleSlotId,
      );
      this.contextService.ensureCanView(user, initialContext);

      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`schedule-slot:${initialRequest.scheduleSlotId}`}))`,
      );
      await this.expireStalePending(tx, { requestId: id });

      const [request] = await tx
        .select()
        .from(lessonRequests)
        .where(eq(lessonRequests.id, id))
        .limit(1);
      if (!request) {
        throw new NotFoundException('Permohonan tidak ditemukan');
      }
      const context = await this.contextService.getSlotContext(
        tx,
        request.scheduleSlotId,
      );
      this.contextService.ensureCanView(user, context);

      if (request.status !== 'PENDING_RESPONSE') {
        throw new ConflictException(
          'Permohonan tidak berstatus PENDING_RESPONSE',
        );
      }
      if (request.type === 'TERMINATION') {
        throw new ConflictException(
          'Counter-offer tidak diizinkan untuk permohonan berhenti',
        );
      }
      if (!this.contextService.isResponder(user, request, context)) {
        throw new ForbiddenException('Anda bukan responder aktif permohonan ini');
      }

      const { terms } = await this.validationService.validateTerms(
        tx,
        request.type,
        dto,
        context,
        { targetRequestId: request.targetRequestId, today },
      );
      await this.validationService.validateForApply(
        tx,
        request.type,
        terms,
        context,
        { requestId: request.id, today },
      );
      const warnings = await this.validationService.buildWarnings(
        tx,
        context,
        terms,
      );
      const previousTerms = mapRequestTerms(request);
      const now = new Date();
      const [updated] = await tx
        .update(lessonRequests)
        .set({
          ...termsToDbColumns(request.type, terms),
          lastProposedBy: user.id,
          updatedAt: now,
        })
        .where(
          and(
            eq(lessonRequests.id, id),
            eq(lessonRequests.status, 'PENDING_RESPONSE'),
          ),
        )
        .returning({ id: lessonRequests.id });
      if (!updated) {
        throw new ConflictException('Permohonan sudah tidak dapat diubah');
      }

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
        action: 'REQUEST_COUNTER_OFFERED',
        entityType: 'LESSON_REQUEST',
        entityId: request.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary: 'Counter-offer diajukan',
        note: dto.note || null,
        metadata: {
          previousTerms,
          newTerms: terms,
          warnings,
        },
      });
      notification = {
        event: 'REQUEST_COUNTER_OFFERED',
        audience: 'OTHER_PARTY',
        actorId: user.id,
        requestId: request.id,
        type: request.type,
        context,
        terms,
        note: dto.note || null,
      };
    });

    if (notification) {
      await this.notificationsService.notify(notification);
    }
    return this.findOne(user, id);
  }

  async cancel(
    user: AuthUser,
    id: string,
    dto: { note?: string },
  ): Promise<LessonRequestDetailDto> {
    let notification: NotifyLessonRequestParams | undefined;
    await this.db.transaction(async (tx) => {
      const [initialRequest] = await tx
        .select()
        .from(lessonRequests)
        .where(eq(lessonRequests.id, id))
        .limit(1);
      if (!initialRequest) {
        throw new NotFoundException('Permohonan tidak ditemukan');
      }
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`schedule-slot:${initialRequest.scheduleSlotId}`}))`,
      );
      await this.expireStalePending(tx, { requestId: id });

      const [request] = await tx
        .select()
        .from(lessonRequests)
        .where(eq(lessonRequests.id, id))
        .limit(1);
      if (!request) {
        throw new NotFoundException('Permohonan tidak ditemukan');
      }
      const context = await this.contextService.getSlotContext(
        tx,
        request.scheduleSlotId,
      );
      this.contextService.ensureCanView(user, context);

      if (request.requesterId !== user.id) {
        throw new ForbiddenException('Hanya pemohon yang dapat membatalkan');
      }
      if (!isPendingStatus(request.status)) {
        throw new ConflictException('Permohonan sudah tidak berstatus pending');
      }

      const now = new Date();
      const [updated] = await tx
        .update(lessonRequests)
        .set({
          status: 'CANCELLED',
          resolvedBy: user.id,
          resolvedAt: now,
          resolutionNote: dto.note?.trim() ? dto.note.trim() : null,
          updatedAt: now,
        })
        .where(
          and(
            eq(lessonRequests.id, id),
            inArray(lessonRequests.status, [
              'PENDING_RESPONSE',
              'PENDING_ADMIN',
            ]),
          ),
        )
        .returning({ id: lessonRequests.id });
      if (!updated) {
        throw new ConflictException('Permohonan sudah tidak berstatus pending');
      }

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
        action: 'REQUEST_CANCELLED',
        entityType: 'LESSON_REQUEST',
        entityId: request.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary: 'Permohonan dibatalkan oleh pemohon',
        note: dto.note?.trim() || null,
        metadata: { previousStatus: request.status },
      });
      notification = {
        event: 'REQUEST_CANCELLED',
        audience: request.type === 'TERMINATION' ? 'ADMINS' : 'OTHER_PARTY',
        actorId: user.id,
        requestId: request.id,
        type: request.type,
        context,
        terms: mapRequestTerms(request),
        note: dto.note?.trim() || null,
      };
    });

    if (notification) {
      await this.notificationsService.notify(notification);
    }
    return this.findOne(user, id);
  }

  async findAll(
    user: AuthUser,
    query: ListLessonRequestsQueryDto,
  ): Promise<PaginatedResult<LessonRequestSummaryDto>> {
    if (query.createdFrom && query.createdTo && query.createdFrom > query.createdTo) {
      throw new BadRequestException('createdFrom tidak boleh setelah createdTo');
    }
    await this.expireStandalone({});

    const conditions: SQL[] = [];
    if (user.role === 'TUTOR') {
      conditions.push(eq(studentAssignments.tutorId, user.id));
    } else if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    }
    if (query.status) {
      conditions.push(eq(lessonRequests.status, query.status));
    }
    if (query.type) {
      conditions.push(eq(lessonRequests.type, query.type));
    }
    if (query.studentId) {
      conditions.push(eq(students.id, query.studentId));
    }
    if (query.scheduleSlotId) {
      conditions.push(eq(lessonRequests.scheduleSlotId, query.scheduleSlotId));
    }
    if (query.createdFrom) {
      conditions.push(
        gte(
          lessonRequests.createdAt,
          new Date(`${query.createdFrom}T00:00:00.000Z`),
        ),
      );
    }
    if (query.createdTo) {
      conditions.push(
        lte(
          lessonRequests.createdAt,
          new Date(`${query.createdTo}T23:59:59.999Z`),
        ),
      );
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const orderBy = resolveOrderBy(
      query.sortBy ?? 'createdAt',
      query.sortOrder ?? 'desc',
      {
        allowed: {
          createdAt: lessonRequests.createdAt,
          updatedAt: lessonRequests.updatedAt,
          effectiveFrom: lessonRequests.effectiveFrom,
          type: lessonRequests.type,
          status: lessonRequests.status,
        },
        default: { column: lessonRequests.createdAt, direction: 'desc' },
      },
    );

    const baseSelect = {
      request: lessonRequests,
      requesterName: requesterUsers.name,
      lastProposedByName: lastProposedByUsers.name,
      assignmentId: studentAssignments.id,
      studentId: students.id,
      studentName: students.name,
      studentParentId: students.parentId,
      tutorId: tutorUsers.id,
      tutorName: tutorUsers.name,
      dayOfWeek: lessonScheduleSlots.dayOfWeek,
      startTime: lessonScheduleSlots.startTime,
      endTime: lessonScheduleSlots.endTime,
    };

    const buildBaseQuery = () =>
      this.db
        .select(baseSelect)
        .from(lessonRequests)
        .innerJoin(
          lessonScheduleSlots,
          eq(lessonRequests.scheduleSlotId, lessonScheduleSlots.id),
        )
        .innerJoin(
          lessonSchedules,
          eq(lessonScheduleSlots.scheduleId, lessonSchedules.id),
        )
        .innerJoin(
          studentAssignments,
          eq(lessonSchedules.assignmentId, studentAssignments.id),
        )
        .innerJoin(
          studentRegistrations,
          eq(studentAssignments.registrationId, studentRegistrations.id),
        )
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .innerJoin(tutorUsers, eq(studentAssignments.tutorId, tutorUsers.id))
        .innerJoin(
          requesterUsers,
          eq(lessonRequests.requesterId, requesterUsers.id),
        )
        .innerJoin(
          lastProposedByUsers,
          eq(lessonRequests.lastProposedBy, lastProposedByUsers.id),
        );

    const [rows, [totalRow]] = await Promise.all([
      buildBaseQuery()
        .where(where)
        .orderBy(orderBy)
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({ total: count() })
        .from(lessonRequests)
        .innerJoin(
          lessonScheduleSlots,
          eq(lessonRequests.scheduleSlotId, lessonScheduleSlots.id),
        )
        .innerJoin(
          lessonSchedules,
          eq(lessonScheduleSlots.scheduleId, lessonSchedules.id),
        )
        .innerJoin(
          studentAssignments,
          eq(lessonSchedules.assignmentId, studentAssignments.id),
        )
        .innerJoin(
          studentRegistrations,
          eq(studentAssignments.registrationId, studentRegistrations.id),
        )
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .where(where),
    ]);

    const slotIds = Array.from(new Set(rows.map((row) => row.request.scheduleSlotId)));
    const subjectRows =
      slotIds.length === 0
        ? []
        : await this.db
            .select({
              scheduleSlotId: lessonScheduleSlotSubjects.scheduleSlotId,
              id: subjects.id,
              name: subjects.name,
            })
            .from(lessonScheduleSlotSubjects)
            .innerJoin(
              subjects,
              eq(lessonScheduleSlotSubjects.subjectId, subjects.id),
            )
            .where(
              inArray(lessonScheduleSlotSubjects.scheduleSlotId, slotIds),
            )
            .orderBy(asc(subjects.name));

    const total = Number(totalRow?.total ?? 0);
    return {
      data: rows.map((row) => {
        const request = row.request;
        const lastProposedByRole: 'PARENT' | 'TUTOR' =
          request.lastProposedBy === row.studentParentId ? 'PARENT' : 'TUTOR';
        return {
          id: request.id,
          type: request.type,
          status: request.status,
          student: { id: row.studentId, name: row.studentName },
          assignmentId: row.assignmentId,
          scheduleSlot: {
            id: request.scheduleSlotId,
            dayOfWeek: Number(row.dayOfWeek),
            startTime: normalizeTime(row.startTime),
            endTime: normalizeTime(row.endTime),
            subjects: subjectRows
              .filter(
                (subject) => subject.scheduleSlotId === request.scheduleSlotId,
              )
              .map((subject) => ({ id: subject.id, name: subject.name })),
          },
          tutor: { id: row.tutorId, name: row.tutorName },
          requester: {
            id: request.requesterId,
            name: row.requesterName,
            role: request.requesterRole as 'PARENT' | 'TUTOR',
          },
          lastProposedBy: {
            id: request.lastProposedBy,
            name: row.lastProposedByName,
            role: lastProposedByRole,
          },
          reason: request.reason,
          ...mapRequestTerms(request),
          resolutionNote: request.resolutionNote,
          resolvedBy: request.resolvedBy,
          resolvedAt: request.resolvedAt ? toIso(request.resolvedAt) : null,
          createdAt: toIso(request.createdAt),
          updatedAt: toIso(request.updatedAt),
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(
    user: AuthUser,
    id: string,
  ): Promise<LessonRequestDetailDto> {
    await this.expireStandalone({ requestId: id });

    const row = await this.loadRequestDetailRow(this.db, id);
    if (!row) {
      throw new NotFoundException('Permohonan tidak ditemukan');
    }
    this.contextService.ensureCanView(user, row.context);
    return this.buildDetail(user, row);
  }

  async loadRequestDetailRow(
    db: DbExecutor,
    id: string,
  ): Promise<RequestDetailRow | null> {
    const [row] = await db
      .select({
        request: lessonRequests,
        requesterName: requesterUsers.name,
        lastProposedByName: lastProposedByUsers.name,
      })
      .from(lessonRequests)
      .innerJoin(
        requesterUsers,
        eq(lessonRequests.requesterId, requesterUsers.id),
      )
      .innerJoin(
        lastProposedByUsers,
        eq(lessonRequests.lastProposedBy, lastProposedByUsers.id),
      )
      .where(eq(lessonRequests.id, id))
      .limit(1);
    if (!row) return null;
    const context = await this.contextService.getSlotContext(
      db,
      row.request.scheduleSlotId,
    );
    return { ...row, context };
  }

  async buildDetail(
    user: AuthUser,
    row: RequestDetailRow,
    db: DbExecutor = this.db,
  ): Promise<LessonRequestDetailDto> {
    const { request, context } = row;
    const subjectRows = await db
      .select({
        id: subjects.id,
        name: subjects.name,
      })
      .from(lessonScheduleSlotSubjects)
      .innerJoin(
        subjects,
        eq(lessonScheduleSlotSubjects.subjectId, subjects.id),
      )
      .where(
        eq(lessonScheduleSlotSubjects.scheduleSlotId, request.scheduleSlotId),
      )
      .orderBy(asc(subjects.name));

    const terms = mapRequestTerms(request);
    let warnings: LessonRequestWarning[] = [];
    if (request.type === 'SCHEDULE_CHANGE' && isPendingStatus(request.status)) {
      warnings = await this.validationService.buildWarnings(
        db,
        context,
        terms,
      );
    }

    const availableActions = this.contextService.availableActions(
      user,
      request,
      context,
      todayUtcDateOnly(),
    );
    const counterparty = this.contextService.getCounterparty(
      context,
      request.requesterRole as 'PARENT' | 'TUTOR',
    );

    const adjustmentRows = await this.loadAdjustmentsForDetail(db, request);
    const timeline = await this.activityLogsService.findForRequest(
      request.id,
      db,
    );

    const lastProposedByRole: 'PARENT' | 'TUTOR' =
      request.lastProposedBy === context.studentParentId ? 'PARENT' : 'TUTOR';

    return {
      id: request.id,
      type: request.type,
      status: request.status,
      student: { id: context.studentId, name: context.studentName },
      assignmentId: context.assignmentId,
      scheduleSlot: {
        id: request.scheduleSlotId,
        dayOfWeek: context.dayOfWeek,
        startTime: context.startTime,
        endTime: context.endTime,
        subjects: subjectRows.map((subject) => ({
          id: subject.id,
          name: subject.name,
        })),
      },
      tutor: { id: context.tutorId, name: context.tutorName },
      requester: {
        id: request.requesterId,
        name: row.requesterName,
        role: request.requesterRole as 'PARENT' | 'TUTOR',
      },
      lastProposedBy: {
        id: request.lastProposedBy,
        name: row.lastProposedByName,
        role: lastProposedByRole,
      },
      reason: request.reason,
      ...terms,
      resolutionNote: request.resolutionNote,
      resolvedBy: request.resolvedBy,
      resolvedAt: request.resolvedAt ? toIso(request.resolvedAt) : null,
      createdAt: toIso(request.createdAt),
      updatedAt: toIso(request.updatedAt),
      counterparty,
      warnings,
      availableActions,
      adjustments: adjustmentRows.map(mapAdjustmentRow),
      timeline: timeline as ActivityLogDto[],
    };
  }

  private async loadAdjustmentsForDetail(
    db: DbExecutor,
    request: typeof lessonRequests.$inferSelect,
  ): Promise<Array<typeof scheduleSlotAdjustments.$inferSelect>> {
    if (request.type === 'TERMINATION') {
      return db
        .select()
        .from(scheduleSlotAdjustments)
        .where(
          eq(scheduleSlotAdjustments.scheduleSlotId, request.scheduleSlotId),
        )
        .orderBy(asc(scheduleSlotAdjustments.effectiveFrom));
    }
    const targetRequestId =
      request.type === 'LEAVE_CHANGE'
        ? request.targetRequestId ?? request.id
        : request.id;
    return db
      .select()
      .from(scheduleSlotAdjustments)
      .where(eq(scheduleSlotAdjustments.requestId, targetRequestId))
      .orderBy(asc(scheduleSlotAdjustments.effectiveFrom));
  }
}
