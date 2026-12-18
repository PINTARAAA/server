import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import { users } from '../../../infrastructure/database/schema/index.js';
import type {
  LessonRequestNotificationEvent,
  LessonRequestType,
} from '../../../infrastructure/mail/mail.types.js';
import { MailService } from '../../../infrastructure/mail/mail.service.js';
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
}

interface Recipient {
  name: string;
  email: string | null | undefined;
}

@Injectable()
export class LessonRequestNotificationsService {
  private readonly logger = new Logger(LessonRequestNotificationsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly mailService: MailService,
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

      await Promise.all(
        recipients.map((recipient) =>
          this.mailService.sendLessonRequestNotification(recipient.email, {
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
            linkPath: `/dashboard/lesson-requests/${params.requestId}`,
          }),
        ),
      );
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
  ): Promise<Recipient[]> {
    const { context, actorId, audience } = params;
    let recipients: Recipient[] = [];

    if (audience === 'ADMINS') {
      try {
        const rows = await this.db
          .select({ email: users.email })
          .from(users)
          .where(and(eq(users.role, 'ADMIN'), eq(users.status, 'ACTIVE')));
        recipients = rows
          .filter((row) => row.email)
          .map((row) => ({ name: 'Admin', email: row.email }));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Gagal memuat email admin: ${message}`);
        return [];
      }
    } else if (audience === 'BOTH_PARTIES') {
      recipients = [
        { name: context.parentName, email: context.parentEmail },
        { name: context.tutorName, email: context.tutorEmail },
      ];
    } else if (actorId === context.studentParentId) {
      recipients = [{ name: context.tutorName, email: context.tutorEmail }];
    } else if (actorId === context.tutorId) {
      recipients = [{ name: context.parentName, email: context.parentEmail }];
    }

    const seen = new Set<string>();
    return recipients.filter((recipient) => {
      const email = recipient.email?.trim().toLowerCase();
      if (!email || seen.has(email)) return false;
      seen.add(email);
      return true;
    });
  }
}
