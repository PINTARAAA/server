import { Injectable } from '@nestjs/common';
import { and, eq, inArray, type SQL } from 'drizzle-orm';
import type { DbExecutor } from '../../../common/database/db-executor.js';
import {
  lessonRequests,
  lessonSchedules,
  lessonScheduleSlots,
  scheduleSlotAdjustments,
  studentAssignments,
  studentRegistrations,
  students,
} from '../../../infrastructure/database/schema/index.js';
import { todayUtcDateOnly } from '../lesson-request.util.js';
import { ActivityLogsService } from './activity-logs.service.js';

export interface ExpiryScope {
  requestId?: string;
  scheduleSlotId?: string;
}

@Injectable()
export class LessonRequestExpiryService {
  constructor(private readonly activityLogsService: ActivityLogsService) {}

  async expireStalePending(
    db: DbExecutor,
    scope: ExpiryScope = {},
  ): Promise<number> {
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

    if (rows.length === 0) return 0;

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

    let expiredCount = 0;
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

      expiredCount += 1;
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

    return expiredCount;
  }
}
