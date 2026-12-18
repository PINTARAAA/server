import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import { users } from '../../../infrastructure/database/schema/index.js';
import type {
  LessonRequestNotificationEvent,
  LessonRequestType,
} from '../../../infrastructure/mail/mail.types.js';
import {
  buildLessonRequestContent,
  lessonRequestNotificationType,
} from '../../notifications/notification-content.js';
import {
  NotificationsService,
  type NotificationRecipient,
} from '../../notifications/services/notifications.service.js';
import type { SlotContext } from './lesson-request-context.service.js';

export type LessonRequestNotificationAudience =
  | 'OTHER_PARTY'
  | 'BOTH_PARTIES'
  | 'ADMINS';

export interface LessonRequestNotificationSchedule {
  newDayOfWeek: number | null;
  newStartTime: string | null;
  newEndTime: string | null;
}

export interface NotifyLessonRequestParams {
  event: LessonRequestNotificationEvent;
  audience: LessonRequestNotificationAudience;
  actorId: string;
  requestId: string;
  type: LessonRequestType;
  context: SlotContext;
  terms?: LessonRequestNotificationSchedule | null;
  note?: string | null;
  anchor?: string;
}

@Injectable()
export class LessonRequestNotificationsService {
  private readonly logger = new Logger(LessonRequestNotificationsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly notificationsService: NotificationsService,
  ) {}

  async notify(params: NotifyLessonRequestParams): Promise<void> {
    try {
      const recipients = await this.resolveRecipients(params);
      if (recipients.length === 0) return;

      const { context, terms } = params;
      const useProposedSchedule =
        terms?.newDayOfWeek != null &&
        terms.newStartTime != null &&
        terms.newEndTime != null;
      const dayOfWeek = useProposedSchedule ? Number(terms.newDayOfWeek) : context.dayOfWeek;
      const startTime = useProposedSchedule ? terms.newStartTime! : context.startTime;
      const endTime = useProposedSchedule ? terms.newEndTime! : context.endTime;
      const actorName = this.resolveActorName(params.actorId, context);
      const linkPath = `/dashboard/lesson-requests/${params.requestId}`;
      const content = buildLessonRequestContent({
        event: params.event,
        actorName,
        requestType: params.type,
        studentName: context.studentName,
        tutorName: context.tutorName,
        dayOfWeek,
        startTime,
        endTime,
        note: params.note ?? null,
        linkPath,
      });
      const anchor = params.anchor ?? randomUUID();

      await this.notificationsService.notify({
        type: lessonRequestNotificationType(params.event),
        title: content.title,
        body: content.body,
        linkPath: content.linkPath,
        entityType: 'LESSON_REQUEST',
        entityId: params.requestId,
        payload: {
          event: params.event,
          requestType: params.type,
          actorName,
          studentName: context.studentName,
          tutorName: context.tutorName,
          dayOfWeek,
          startTime,
          endTime,
          note: params.note ?? null,
          linkPath,
        },
        recipients,
        dedupeKey: (recipientId) =>
          `lesson-request:${params.requestId}:${params.event}:${anchor}:${recipientId}`,
        sendEmail: (recipient) => ({
          template: 'lesson-request-notification',
          data: {
            recipientName: recipient.name,
            event: params.event,
            actorName,
            requestType: params.type,
            studentName: context.studentName,
            tutorName: context.tutorName,
            dayOfWeek,
            startTime,
            endTime,
            note: params.note ?? null,
            linkPath,
          },
        }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Gagal menyiapkan notifikasi permohonan: ${message}`);
    }
  }

  private resolveActorName(actorId: string, context: SlotContext): string {
    if (actorId === context.studentParentId) return context.parentName;
    if (actorId === context.tutorId) return context.tutorName;
    return 'Admin';
  }

  private async resolveRecipients(
    params: NotifyLessonRequestParams,
  ): Promise<NotificationRecipient[]> {
    const { context, actorId, audience } = params;
    let recipients: NotificationRecipient[] = [];

    if (audience === 'ADMINS') {
      try {
        const rows = await this.db
          .select({ id: users.id, name: users.name, email: users.email })
          .from(users)
          .where(and(eq(users.role, 'ADMIN'), eq(users.status, 'ACTIVE')));
        recipients = rows.map((row) => ({
          userId: row.id,
          name: row.name,
          email: row.email,
        }));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Gagal memuat admin: ${message}`);
        return [];
      }
    } else if (audience === 'BOTH_PARTIES') {
      recipients = [
        {
          userId: context.studentParentId,
          name: context.parentName,
          email: context.parentEmail,
        },
        {
          userId: context.tutorId,
          name: context.tutorName,
          email: context.tutorEmail,
        },
      ];
    } else if (actorId === context.studentParentId) {
      recipients = [
        {
          userId: context.tutorId,
          name: context.tutorName,
          email: context.tutorEmail,
        },
      ];
    } else if (actorId === context.tutorId) {
      recipients = [
        {
          userId: context.studentParentId,
          name: context.parentName,
          email: context.parentEmail,
        },
      ];
    }

    const seen = new Set<string>();
    return recipients.filter((recipient) => {
      if (!recipient.userId || seen.has(recipient.userId)) return false;
      seen.add(recipient.userId);
      return true;
    });
  }
}
