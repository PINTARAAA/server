import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import type { DbExecutor } from '../../../common/database/db-executor.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  lessonRequests,
  scheduleSlotAdjustments,
  tutorOffers,
} from '../../../infrastructure/database/schema/index.js';
import type { LessonRequestDetailDto } from '../dto/lesson-request-response.dto.js';
import {
  addDays,
  isPendingStatus,
  mapRequestTerms,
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
import { LessonRequestValidationService } from './lesson-request-validation.service.js';
import {
  LessonRequestsService,
  mapAdjustmentRow,
} from './lesson-requests.service.js';

type RequestRow = typeof lessonRequests.$inferSelect;

@Injectable()
export class LessonRequestDecisionsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly contextService: LessonRequestContextService,
    private readonly validationService: LessonRequestValidationService,
    private readonly activityLogsService: ActivityLogsService,
    private readonly lessonRequestsService: LessonRequestsService,
    private readonly notificationsService: LessonRequestNotificationsService,
  ) {}

  private async lockAndLoad(
    db: DbExecutor,
    id: string,
  ): Promise<{
    request: RequestRow;
    context: SlotContext;
    initialRequest: RequestRow;
  }> {
    const [initialRequest] = await db
      .select()
      .from(lessonRequests)
      .where(eq(lessonRequests.id, id))
      .limit(1);
    if (!initialRequest) {
      throw new NotFoundException('Permohonan tidak ditemukan');
    }
    await db.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`schedule-slot:${initialRequest.scheduleSlotId}`}))`,
    );
    await this.lessonRequestsService.expireStalePending(db, { requestId: id });
    const [request] = await db
      .select()
      .from(lessonRequests)
      .where(eq(lessonRequests.id, id))
      .limit(1);
    if (!request) {
      throw new NotFoundException('Permohonan tidak ditemukan');
    }
    const context = await this.contextService.getSlotContext(
      db,
      request.scheduleSlotId,
    );
    return { request, context, initialRequest };
  }

  async accept(
    user: AuthUser,
    id: string,
    dto: { note?: string },
  ): Promise<LessonRequestDetailDto> {
    const today = todayUtcDateOnly();
    let notification: NotifyLessonRequestParams | undefined;
    await this.db.transaction(async (tx) => {
      const { request, context } = await this.lockAndLoad(tx, id);
      if (request.status !== 'PENDING_RESPONSE') {
        throw new ConflictException(
          'Permohonan tidak berstatus PENDING_RESPONSE',
        );
      }
      if (request.type === 'TERMINATION') {
        throw new ConflictException(
          'Permohonan berhenti hanya dapat diproses oleh Admin',
        );
      }
      if (!this.contextService.isResponder(user, request, context)) {
        throw new ForbiddenException('Anda bukan responder aktif permohonan ini');
      }

      const terms = mapRequestTerms(request);
      await this.validationService.validateForApply(
        tx,
        request.type,
        terms,
        context,
        { requestId: request.id, today },
      );
      const warnings =
        request.type === 'SCHEDULE_CHANGE'
          ? await this.validationService.buildWarnings(tx, context, terms)
          : [];
      const now = new Date();
      const note = dto.note?.trim() || null;

      const [updated] = await tx
        .update(lessonRequests)
        .set({
          status: 'APPROVED',
          resolvedBy: user.id,
          resolvedAt: now,
          resolutionNote: note,
          updatedAt: now,
        })
        .where(
          and(
            eq(lessonRequests.id, request.id),
            eq(lessonRequests.status, 'PENDING_RESPONSE'),
          ),
        )
        .returning({ id: lessonRequests.id });
      if (!updated) {
        throw new ConflictException('Permohonan sudah tidak berstatus pending');
      }

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
        action: 'REQUEST_ACCEPTED',
        entityType: 'LESSON_REQUEST',
        entityId: request.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary: 'Permohonan disetujui',
        note,
        metadata: { terms, warnings },
      });
      notification = {
        event: 'REQUEST_ACCEPTED',
        audience: 'OTHER_PARTY',
        actorId: user.id,
        requestId: request.id,
        type: request.type,
        context,
        terms,
        note,
      };

      if (request.type === 'LEAVE_CHANGE') {
        await this.applyLeaveChange(tx, user, request, terms, context, note, now);
      } else {
        await this.createAdjustment(
          tx,
          user,
          request,
          terms,
          context,
          now,
        );
      }
    });

    if (notification) {
      await this.notificationsService.notify(notification);
    }
    return this.lessonRequestsService.findOne(user, id);
  }

  private async createAdjustment(
    tx: DbExecutor,
    user: AuthUser,
    request: RequestRow,
    terms: ReturnType<typeof mapRequestTerms>,
    context: SlotContext,
    now: Date,
  ): Promise<void> {
    const kind =
      request.type === 'LEAVE'
        ? 'LEAVE'
        : terms.changeMode === 'TEMPORARY'
          ? 'TEMPORARY_CHANGE'
          : 'PERMANENT_CHANGE';
    const [adjustment] = await tx
      .insert(scheduleSlotAdjustments)
      .values({
        scheduleSlotId: request.scheduleSlotId,
        requestId: request.id,
        kind,
        status: 'ACTIVE',
        effectiveFrom: terms.effectiveFrom as string,
        effectiveTo: kind === 'PERMANENT_CHANGE' ? null : terms.effectiveTo,
        newDayOfWeek: kind === 'LEAVE' ? null : terms.newDayOfWeek,
        newStartTime: kind === 'LEAVE' ? null : terms.newStartTime,
        newEndTime: kind === 'LEAVE' ? null : terms.newEndTime,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    if (!adjustment) {
      throw new ConflictException('Gagal membuat penyesuaian jadwal');
    }

    await this.activityLogsService.write(tx, {
      actorId: user.id,
      actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
      action: 'ADJUSTMENT_CREATED',
      entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
      entityId: adjustment.id,
      requestId: request.id,
      studentId: context.studentId,
      scheduleSlotId: context.scheduleSlotId,
      summary: 'Penyesuaian jadwal dibuat',
      metadata: {
        before: null,
        after: mapAdjustmentRow(adjustment),
      },
    });
  }

  private async applyLeaveChange(
    tx: DbExecutor,
    user: AuthUser,
    request: RequestRow,
    terms: ReturnType<typeof mapRequestTerms>,
    context: SlotContext,
    note: string | null,
    now: Date,
  ): Promise<void> {
    const targetRequestId = terms.targetRequestId;
    if (!targetRequestId) {
      throw new BadRequestException('targetRequestId wajib diisi');
    }
    const target = await this.validationService.loadLeaveTarget(
      tx,
      targetRequestId,
      context,
    );
    const before = mapAdjustmentRow(target.adjustment);
    const today = todayUtcDateOnly(now);

    if (terms.leaveChangeAction === 'SHORTEN') {
      const [updated] = await tx
        .update(scheduleSlotAdjustments)
        .set({
          effectiveTo: terms.effectiveTo,
          updatedAt: now,
        })
        .where(
          and(
            eq(scheduleSlotAdjustments.id, target.adjustment.id),
            eq(scheduleSlotAdjustments.status, 'ACTIVE'),
          ),
        )
        .returning();
      if (!updated) {
        throw new ConflictException('Cuti target sudah tidak aktif');
      }
      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
        action: 'ADJUSTMENT_UPDATED',
        entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
        entityId: updated.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary: 'Cuti diperpendek',
        note,
        metadata: { before, after: mapAdjustmentRow(updated) },
      });
      return;
    }

    const shouldCancel = today <= target.adjustment.effectiveFrom;
    if (shouldCancel) {
      const [updated] = await tx
        .update(scheduleSlotAdjustments)
        .set({
          status: 'CANCELLED',
          cancelledBy: user.id,
          cancelledAt: now,
          cancelReason: note,
          updatedAt: now,
        })
        .where(
          and(
            eq(scheduleSlotAdjustments.id, target.adjustment.id),
            eq(scheduleSlotAdjustments.status, 'ACTIVE'),
          ),
        )
        .returning();
      if (!updated) {
        throw new ConflictException('Cuti target sudah tidak aktif');
      }
      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
        action: 'ADJUSTMENT_CANCELLED',
        entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
        entityId: updated.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary: 'Cuti dibatalkan',
        note,
        metadata: { before, after: mapAdjustmentRow(updated) },
      });
      return;
    }

    const newEffectiveTo = addDays(today, -1);
    const [updated] = await tx
      .update(scheduleSlotAdjustments)
      .set({
        effectiveTo: newEffectiveTo,
        updatedAt: now,
      })
      .where(
        and(
          eq(scheduleSlotAdjustments.id, target.adjustment.id),
          eq(scheduleSlotAdjustments.status, 'ACTIVE'),
        ),
      )
      .returning();
    if (!updated) {
      throw new ConflictException('Cuti target sudah tidak aktif');
    }
    await this.activityLogsService.write(tx, {
      actorId: user.id,
      actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
      action: 'ADJUSTMENT_UPDATED',
      entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
      entityId: updated.id,
      requestId: request.id,
      studentId: context.studentId,
      scheduleSlotId: context.scheduleSlotId,
      summary: 'Cuti berjalan dibatalkan mulai besok',
      note,
      metadata: { before, after: mapAdjustmentRow(updated) },
    });
  }

  async reject(
    user: AuthUser,
    id: string,
    dto: { note: string },
  ): Promise<LessonRequestDetailDto> {
    const note = dto.note?.trim();
    if (!note) {
      throw new BadRequestException('note wajib diisi untuk penolakan');
    }
    let notification: NotifyLessonRequestParams | undefined;
    await this.db.transaction(async (tx) => {
      const { request, context } = await this.lockAndLoad(tx, id);
      if (!isPendingStatus(request.status)) {
        throw new ConflictException('Permohonan sudah tidak berstatus pending');
      }

      let action: 'REQUEST_REJECTED' | 'REQUEST_ADMIN_REJECTED';
      if (request.status === 'PENDING_RESPONSE') {
        if (user.role === 'ADMIN') {
          throw new ForbiddenException(
            'Admin tidak dapat menolak permohonan perubahan jadwal atau cuti',
          );
        }
        if (
          request.type === 'TERMINATION' ||
          !this.contextService.isResponder(user, request, context)
        ) {
          throw new ForbiddenException(
            'Anda bukan responder aktif permohonan ini',
          );
        }
        action = 'REQUEST_REJECTED';
      } else {
        if (request.type !== 'TERMINATION' || user.role !== 'ADMIN') {
          throw new ForbiddenException(
            'Hanya Admin yang dapat menolak permohonan berhenti',
          );
        }
        action = 'REQUEST_ADMIN_REJECTED';
      }

      const now = new Date();
      const [updated] = await tx
        .update(lessonRequests)
        .set({
          status: 'REJECTED',
          resolvedBy: user.id,
          resolvedAt: now,
          resolutionNote: note,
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
      if (!updated) {
        throw new ConflictException('Permohonan sudah tidak berstatus pending');
      }

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: user.role as 'ADMIN' | 'TUTOR' | 'PARENT',
        action,
        entityType: 'LESSON_REQUEST',
        entityId: request.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary:
          action === 'REQUEST_ADMIN_REJECTED'
            ? 'Permohonan berhenti ditolak Admin'
            : 'Permohonan ditolak',
        note,
        metadata: {
          previousStatus: request.status,
          terms: mapRequestTerms(request),
        },
      });
      notification = {
        event:
          action === 'REQUEST_ADMIN_REJECTED'
            ? 'REQUEST_ADMIN_REJECTED'
            : 'REQUEST_REJECTED',
        audience:
          action === 'REQUEST_ADMIN_REJECTED' ? 'BOTH_PARTIES' : 'OTHER_PARTY',
        actorId: user.id,
        requestId: request.id,
        type: request.type,
        context,
        terms: mapRequestTerms(request),
        note,
      };
    });

    if (notification) {
      await this.notificationsService.notify(notification);
    }
    return this.lessonRequestsService.findOne(user, id);
  }

  async approve(
    user: AuthUser,
    id: string,
    dto: { note?: string },
  ): Promise<LessonRequestDetailDto> {
    if (user.role !== 'ADMIN') {
      throw new ForbiddenException('Hanya Admin yang dapat menyetujui');
    }
    const today = todayUtcDateOnly();
    let notification: NotifyLessonRequestParams | undefined;
    await this.db.transaction(async (tx) => {
      const { request, context } = await this.lockAndLoad(tx, id);
      if (request.type !== 'TERMINATION' || request.status !== 'PENDING_ADMIN') {
        throw new ConflictException(
          'Hanya permohonan berhenti berstatus PENDING_ADMIN yang dapat disetujui',
        );
      }
      const terms = mapRequestTerms(request);
      await this.validationService.validateForApply(
        tx,
        request.type,
        terms,
        context,
        { requestId: request.id, today },
      );
      const effectiveFrom = terms.effectiveFrom as string;
      const now = new Date();
      const note = dto.note?.trim() || null;

      const [terminationAdjustment] = await tx
        .insert(scheduleSlotAdjustments)
        .values({
          scheduleSlotId: request.scheduleSlotId,
          requestId: request.id,
          kind: 'TERMINATION',
          status: 'ACTIVE',
          effectiveFrom,
          effectiveTo: null,
          newDayOfWeek: null,
          newStartTime: null,
          newEndTime: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      if (!terminationAdjustment) {
        throw new ConflictException('Gagal membuat penyesuaian berhenti');
      }

      const otherAdjustments = await tx
        .select()
        .from(scheduleSlotAdjustments)
        .where(
          and(
            eq(scheduleSlotAdjustments.scheduleSlotId, request.scheduleSlotId),
            eq(scheduleSlotAdjustments.status, 'ACTIVE'),
            ne(scheduleSlotAdjustments.id, terminationAdjustment.id),
          ),
        );

      const cancelledRows: Array<{
        before: ReturnType<typeof mapAdjustmentRow>;
        after: ReturnType<typeof mapAdjustmentRow>;
      }> = [];
      const updatedRows: Array<{
        before: ReturnType<typeof mapAdjustmentRow>;
        after: ReturnType<typeof mapAdjustmentRow>;
      }> = [];

      for (const adjustment of otherAdjustments) {
        const before = mapAdjustmentRow(adjustment);
        if (adjustment.effectiveFrom >= effectiveFrom) {
          const [updated] = await tx
            .update(scheduleSlotAdjustments)
            .set({
              status: 'CANCELLED',
              cancelledBy: user.id,
              cancelledAt: now,
              cancelReason:
                note ?? 'Dibatalkan karena permohonan berhenti disetujui',
              updatedAt: now,
            })
            .where(eq(scheduleSlotAdjustments.id, adjustment.id))
            .returning();
          if (updated) {
            cancelledRows.push({ before, after: mapAdjustmentRow(updated) });
          }
        } else if (
          adjustment.effectiveTo === null ||
          adjustment.effectiveTo >= effectiveFrom
        ) {
          const [updated] = await tx
            .update(scheduleSlotAdjustments)
            .set({
              effectiveTo: addDays(effectiveFrom, -1),
              updatedAt: now,
            })
            .where(eq(scheduleSlotAdjustments.id, adjustment.id))
            .returning();
          if (updated) {
            updatedRows.push({ before, after: mapAdjustmentRow(updated) });
          }
        }
      }

      let supersededOfferId: string | null = null;
      if (request.requesterRole === 'TUTOR') {
        const acceptedOfferId = context.acceptedOfferId;
        const [updatedOffer] = await tx
          .update(tutorOffers)
          .set({ supersededAt: now, updatedAt: now })
          .where(
            and(
              eq(tutorOffers.id, acceptedOfferId),
              isNull(tutorOffers.supersededAt),
            ),
          )
          .returning({ id: tutorOffers.id });
        if (updatedOffer) {
          supersededOfferId = updatedOffer.id;
        }
      }

      const [updated] = await tx
        .update(lessonRequests)
        .set({
          status: 'APPROVED',
          resolvedBy: user.id,
          resolvedAt: now,
          resolutionNote: note,
          updatedAt: now,
        })
        .where(
          and(
            eq(lessonRequests.id, request.id),
            eq(lessonRequests.status, 'PENDING_ADMIN'),
          ),
        )
        .returning({ id: lessonRequests.id });
      if (!updated) {
        throw new ConflictException('Permohonan sudah tidak berstatus pending');
      }

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: 'ADMIN',
        action: 'REQUEST_ADMIN_APPROVED',
        entityType: 'LESSON_REQUEST',
        entityId: request.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary: 'Permohonan berhenti disetujui Admin',
        note,
        metadata: { terms },
      });
      notification = {
        event: 'REQUEST_ADMIN_APPROVED',
        audience: 'BOTH_PARTIES',
        actorId: user.id,
        requestId: request.id,
        type: request.type,
        context,
        terms,
        note,
      };

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: 'ADMIN',
        action: 'ADJUSTMENT_CREATED',
        entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
        entityId: terminationAdjustment.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary: 'Penyesuaian berhenti les dibuat',
        metadata: {
          before: null,
          after: mapAdjustmentRow(terminationAdjustment),
        },
      });

      for (const item of cancelledRows) {
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'ADJUSTMENT_CANCELLED',
          entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
          entityId: item.after.id,
          requestId: request.id,
          studentId: context.studentId,
          scheduleSlotId: context.scheduleSlotId,
          summary: 'Penyesuaian jadwal dibatalkan karena berhenti les',
          metadata: { before: item.before, after: item.after },
        });
      }
      for (const item of updatedRows) {
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'ADJUSTMENT_UPDATED',
          entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
          entityId: item.after.id,
          requestId: request.id,
          studentId: context.studentId,
          scheduleSlotId: context.scheduleSlotId,
          summary: 'Penyesuaian jadwal dipangkas karena berhenti les',
          metadata: { before: item.before, after: item.after },
        });
      }

      if (supersededOfferId) {
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'TUTOR_OFFER_SUPERSEDED',
          entityType: 'TUTOR_OFFER',
          entityId: supersededOfferId,
          requestId: request.id,
          studentId: context.studentId,
          scheduleSlotId: context.scheduleSlotId,
          summary: 'Tawaran tutor lama dibatalkan karena tutor berhenti mengajar',
          metadata: {
            acceptedOfferId: supersededOfferId,
            supersededAt: now.toISOString(),
            registrationSlotId: context.registrationSlotId,
          },
        });
      }
    });

    if (notification) {
      await this.notificationsService.notify(notification);
    }
    return this.lessonRequestsService.findOne(user, id);
  }

  async revoke(
    user: AuthUser,
    id: string,
    dto: { note: string },
  ): Promise<LessonRequestDetailDto> {
    if (user.role !== 'ADMIN') {
      throw new ForbiddenException('Hanya Admin yang dapat mencabut permohonan');
    }
    const note = dto.note?.trim();
    if (!note) {
      throw new BadRequestException('note wajib diisi untuk pencabutan');
    }
    const today = todayUtcDateOnly();
    let notification: NotifyLessonRequestParams | undefined;
    await this.db.transaction(async (tx) => {
      const { request, context } = await this.lockAndLoad(tx, id);
      if (
        request.status !== 'APPROVED' ||
        (request.type !== 'SCHEDULE_CHANGE' && request.type !== 'LEAVE')
      ) {
        throw new ConflictException(
          'Hanya perubahan jadwal atau cuti APPROVED yang dapat dicabut',
        );
      }
      if (!request.effectiveFrom || request.effectiveFrom <= today) {
        throw new ConflictException(
          'Permohonan yang sudah mulai berlaku tidak dapat dicabut',
        );
      }

      const [adjustment] = await tx
        .select()
        .from(scheduleSlotAdjustments)
        .where(eq(scheduleSlotAdjustments.requestId, request.id))
        .limit(1);
      if (!adjustment || adjustment.status !== 'ACTIVE') {
        throw new ConflictException('Penyesuaian jadwal sudah tidak aktif');
      }

      const now = new Date();
      const before = mapAdjustmentRow(adjustment);
      const [updatedAdjustment] = await tx
        .update(scheduleSlotAdjustments)
        .set({
          status: 'CANCELLED',
          cancelledBy: user.id,
          cancelledAt: now,
          cancelReason: note,
          updatedAt: now,
        })
        .where(
          and(
            eq(scheduleSlotAdjustments.id, adjustment.id),
            eq(scheduleSlotAdjustments.status, 'ACTIVE'),
          ),
        )
        .returning();
      if (!updatedAdjustment) {
        throw new ConflictException('Penyesuaian jadwal sudah tidak aktif');
      }

      const [updated] = await tx
        .update(lessonRequests)
        .set({
          status: 'CANCELLED',
          resolvedBy: user.id,
          resolvedAt: now,
          resolutionNote: note,
          updatedAt: now,
        })
        .where(
          and(
            eq(lessonRequests.id, request.id),
            eq(lessonRequests.status, 'APPROVED'),
          ),
        )
        .returning({ id: lessonRequests.id });
      if (!updated) {
        throw new ConflictException('Permohonan sudah tidak dapat dicabut');
      }

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: 'ADMIN',
        action: 'REQUEST_REVOKED',
        entityType: 'LESSON_REQUEST',
        entityId: request.id,
        requestId: request.id,
        studentId: context.studentId,
        scheduleSlotId: context.scheduleSlotId,
        summary: 'Permohonan dicabut oleh Admin',
        note,
        metadata: {
          before,
          after: mapAdjustmentRow(updatedAdjustment),
          terms: mapRequestTerms(request),
        },
      });
      notification = {
        event: 'REQUEST_REVOKED',
        audience: 'BOTH_PARTIES',
        actorId: user.id,
        requestId: request.id,
        type: request.type,
        context,
        terms: mapRequestTerms(request),
        note,
      };
    });

    if (notification) {
      await this.notificationsService.notify(notification);
    }
    return this.lessonRequestsService.findOne(user, id);
  }
}
