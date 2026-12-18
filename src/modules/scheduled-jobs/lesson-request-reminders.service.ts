import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { DbExecutor } from '../../common/database/db-executor.js';
import {
  activityLogs,
  lessonRequests,
  lessonSchedules,
  lessonScheduleSlots,
  studentAssignments,
  studentRegistrations,
  students,
  users,
} from '../../infrastructure/database/schema/index.js';
import type {
  LessonRequestType,
  UserRole,
} from '../../infrastructure/database/schema/index.js';
import { normalizeTime } from '../lesson-requests/lesson-request.util.js';
import { insertOutboxRows, type OutboxRow } from './outbox.util.js';
import { REMINDERS_CONFIG, type RemindersConfig } from './reminders.config.js';

export interface ReminderRecipient {
  id: string;
  name: string;
}

export interface ReminderParty extends ReminderRecipient {
  status: string;
}

export interface PendingRequestParties {
  requesterId: string;
  requesterRole: UserRole;
  lastProposedBy: string;
}

const parentUsers = alias(users, 'reminder_parent_users');
const tutorUsers = alias(users, 'reminder_tutor_users');

export function resolvePendingRecipients(
  request: PendingRequestParties,
  parent: ReminderParty,
  tutor: ReminderParty,
): ReminderRecipient[] {
  const counterparty =
    request.requesterRole === 'PARENT' ? tutor : parent;
  const requester = request.requesterRole === 'PARENT' ? parent : tutor;
  const recipient =
    request.lastProposedBy === request.requesterId ? counterparty : requester;
  return recipient.status === 'ACTIVE'
    ? [{ id: recipient.id, name: recipient.name }]
    : [];
}

export interface RequestReminderScheduleInput {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  terms: {
    newDayOfWeek: number | null;
    newStartTime: string | null;
    newEndTime: string | null;
  } | null;
}

export function buildRequestReminderPayload(params: {
  requestId: string;
  requestType: LessonRequestType;
  studentName: string;
  tutorName: string;
  schedule: RequestReminderScheduleInput;
}): Record<string, unknown> {
  const { terms } = params.schedule;
  const hasProposed =
    terms?.newDayOfWeek != null &&
    terms.newStartTime != null &&
    terms.newEndTime != null;
  const dayOfWeek = hasProposed
    ? Number(terms.newDayOfWeek)
    : Number(params.schedule.dayOfWeek);
  const startTime = normalizeTime(
    hasProposed ? terms.newStartTime! : params.schedule.startTime,
  );
  const endTime = normalizeTime(
    hasProposed ? terms.newEndTime! : params.schedule.endTime,
  );
  return {
    requestType: params.requestType,
    studentName: params.studentName,
    tutorName: params.tutorName,
    dayOfWeek,
    startTime,
    endTime,
    linkPath: `/dashboard/lesson-requests/${params.requestId}`,
  };
}

@Injectable()
export class LessonRequestRemindersService {
  constructor(
    @Inject(REMINDERS_CONFIG) private readonly config: RemindersConfig,
  ) {}

  async createReminders(
    db: DbExecutor,
    now: Date = new Date(),
  ): Promise<number> {
    const rows = await db
      .select({
        request: lessonRequests,
        studentId: students.id,
        studentName: students.name,
        parentId: students.parentId,
        parentName: parentUsers.name,
        parentStatus: parentUsers.status,
        tutorId: studentAssignments.tutorId,
        tutorName: tutorUsers.name,
        tutorStatus: tutorUsers.status,
        slotDayOfWeek: lessonScheduleSlots.dayOfWeek,
        slotStartTime: lessonScheduleSlots.startTime,
        slotEndTime: lessonScheduleSlots.endTime,
      })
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
      .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
      .innerJoin(tutorUsers, eq(studentAssignments.tutorId, tutorUsers.id))
      .where(
        inArray(lessonRequests.status, ['PENDING_RESPONSE', 'PENDING_ADMIN']),
      );

    if (rows.length === 0) return 0;

    const requestIds = rows.map((row) => row.request.id);
    const activities = await db
      .select({
        requestId: activityLogs.requestId,
        id: activityLogs.id,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .where(
        and(
          inArray(activityLogs.requestId, requestIds),
          inArray(activityLogs.action, [
            'REQUEST_CREATED',
            'REQUEST_COUNTER_OFFERED',
          ]),
        ),
      )
      .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id));

    const latestActivityByRequest = new Map<
      string,
      { id: string; createdAt: Date }
    >();
    for (const activity of activities) {
      if (!activity.requestId) continue;
      if (latestActivityByRequest.has(activity.requestId)) continue;
      latestActivityByRequest.set(activity.requestId, {
        id: activity.id,
        createdAt:
          activity.createdAt instanceof Date
            ? activity.createdAt
            : new Date(activity.createdAt),
      });
    }

    const hasPendingAdmin = rows.some(
      (row) => row.request.status === 'PENDING_ADMIN',
    );
    const admins: ReminderRecipient[] = hasPendingAdmin
      ? await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(and(eq(users.role, 'ADMIN'), eq(users.status, 'ACTIVE')))
      : [];

    const thresholdMs = this.config.requestHours * 3_600_000;
    const outboxRows: OutboxRow[] = [];

    for (const row of rows) {
      const request = row.request;
      const activity = latestActivityByRequest.get(request.id);
      const proposalAt = activity
        ? activity.createdAt
        : request.updatedAt instanceof Date
          ? request.updatedAt
          : new Date(request.updatedAt);
      if (now.getTime() - proposalAt.getTime() < thresholdMs) continue;

      const proposalAnchor = activity
        ? activity.id
        : `legacy-${proposalAt.getTime()}`;

      let recipients: ReminderRecipient[];
      if (request.status === 'PENDING_ADMIN') {
        recipients = admins;
      } else {
        recipients = resolvePendingRecipients(
          request,
          {
            id: row.parentId,
            name: row.parentName,
            status: row.parentStatus,
          },
          {
            id: row.tutorId,
            name: row.tutorName,
            status: row.tutorStatus,
          },
        );
      }

      const seen = new Set<string>();
      for (const recipient of recipients) {
        if (seen.has(recipient.id)) continue;
        seen.add(recipient.id);

        const payload = buildRequestReminderPayload({
          requestId: request.id,
          requestType: request.type,
          studentName: row.studentName,
          tutorName: row.tutorName,
          schedule: {
            dayOfWeek: Number(row.slotDayOfWeek),
            startTime: row.slotStartTime,
            endTime: row.slotEndTime,
            terms: {
              newDayOfWeek:
                request.newDayOfWeek === null
                  ? null
                  : Number(request.newDayOfWeek),
              newStartTime: request.newStartTime,
              newEndTime: request.newEndTime,
            },
          },
        });

        outboxRows.push({
          recipientId: recipient.id,
          type: 'LESSON_REQUEST_REMINDER',
          stage: null,
          entityType: 'LESSON_REQUEST',
          entityId: request.id,
          dedupeKey: `lesson-request-reminder:${request.id}:${proposalAnchor}:${recipient.id}`,
          payload,
        });
      }
    }

    if (outboxRows.length === 0) return 0;
    return insertOutboxRows(db, outboxRows);
  }
}
