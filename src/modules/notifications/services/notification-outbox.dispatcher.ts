import { Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { DbExecutor } from '../../../common/database/db-executor.js';
import {
  notificationOutbox,
  users,
  type NotificationType,
} from '../../../infrastructure/database/schema/index.js';
import type {
  LessonRequestReminderMailInput,
  LessonRequestType,
  MailRequest,
  SessionReminderMailInput,
} from '../../../infrastructure/mail/mail.types.js';
import {
  buildInvoiceReminderContent,
  buildLessonRequestReminderContent,
  buildSessionReminderContent,
} from '../notification-content.js';
import { NotificationsService, type NotificationRecipient } from './notifications.service.js';

const BATCH_SIZE = 100;
const REQUEST_TYPES: LessonRequestType[] = [
  'SCHEDULE_CHANGE',
  'LEAVE',
  'LEAVE_CHANGE',
  'TERMINATION',
];
const WHATSAPP_REMINDER_TYPES: NotificationType[] = [
  'INVOICE_DUE_SOON',
  'INVOICE_OVERDUE',
  'SESSION_REMINDER',
];

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function asRequestType(value: unknown): LessonRequestType {
  return REQUEST_TYPES.includes(value as LessonRequestType)
    ? (value as LessonRequestType)
    : 'SCHEDULE_CHANGE';
}

interface ReminderContentAndEmail {
  type: NotificationType;
  title: string;
  body: string;
  linkPath: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
  requestFor: (recipient: NotificationRecipient) => MailRequest;
}

function buildLessonRequestReminder(
  row: typeof notificationOutbox.$inferSelect,
  payload: Record<string, unknown>,
): ReminderContentAndEmail {
  const requestType = asRequestType(payload.requestType);
  const studentName = asString(payload.studentName, 'Siswa');
  const tutorName = asString(payload.tutorName, 'Tutor');
  const dayOfWeek = asNumber(payload.dayOfWeek, 1);
  const startTime = asString(payload.startTime, '00:00');
  const endTime = asString(payload.endTime, '00:00');
  const linkPath = asString(
    payload.linkPath,
    `/dashboard/lesson-requests/${row.entityId}`,
  );
  const content = buildLessonRequestReminderContent({
    requestType,
    studentName,
    tutorName,
    dayOfWeek,
    startTime,
    endTime,
    linkPath,
  });
  const mailData: Omit<LessonRequestReminderMailInput, 'recipientName'> = {
    requestType,
    studentName,
    tutorName,
    dayOfWeek,
    startTime,
    endTime,
    linkPath,
  };
  return {
    type: 'LESSON_REQUEST_REMINDER',
    ...content,
    entityType: row.entityType,
    entityId: row.entityId,
    payload,
    requestFor: (recipient) => ({
      template: 'lesson-request-reminder',
      data: { ...mailData, recipientName: recipient.name },
    }),
  };
}

function buildInvoiceReminder(
  row: typeof notificationOutbox.$inferSelect,
  payload: Record<string, unknown>,
  type: 'INVOICE_DUE_SOON' | 'INVOICE_OVERDUE',
): ReminderContentAndEmail {
  const invoiceNumber = asString(payload.invoiceNumber, 'Invoice');
  const period = asString(payload.period, '');
  const total = asNumber(payload.total, 0);
  const dueDate = asString(payload.dueDate, '');
  const sessionCount = asNumber(payload.sessionCount, 0);
  const linkPath = asString(payload.linkPath, `/dashboard/invoices/${row.entityId}`);
  const content = buildInvoiceReminderContent({
    type,
    invoiceNumber,
    period,
    total,
    dueDate,
    sessionCount,
    linkPath,
  });
  const mailData = {
    invoiceNumber,
    period,
    total,
    dueDate,
    sessionCount,
    linkPath,
  };
  return {
    type,
    ...content,
    entityType: row.entityType,
    entityId: row.entityId,
    payload,
    requestFor: (recipient) => ({
      template: type === 'INVOICE_OVERDUE' ? 'invoice-overdue' : 'invoice-due-soon',
      data: { ...mailData, recipientName: recipient.name },
    }),
  };
}


function buildSessionReminder(
  row: typeof notificationOutbox.$inferSelect,
  payload: Record<string, unknown>,
): ReminderContentAndEmail {
  const studentName = asString(payload.studentName, 'Siswa');
  const tutorName = asString(payload.tutorName, 'Tutor');
  const dayOfWeek = asNumber(payload.dayOfWeek, 1);
  const sessionDate = asString(payload.sessionDate, '');
  const startTime = asString(payload.startTime, '00:00');
  const endTime = asString(payload.endTime, '00:00');
  const subjectNames = Array.isArray(payload.subjectNames)
    ? payload.subjectNames.filter(
        (subject): subject is string => typeof subject === 'string',
      )
    : [];
  const linkPath = asString(
    payload.linkPath,
    `/dashboard/schedule/${row.entityId}`,
  );
  const content = buildSessionReminderContent({
    studentName,
    tutorName,
    dayOfWeek,
    sessionDate,
    startTime,
    endTime,
    subjectNames,
    linkPath,
  });
  const mailData: Omit<SessionReminderMailInput, 'recipientName'> = {
    studentName,
    tutorName,
    dayOfWeek,
    sessionDate,
    startTime,
    endTime,
    subjectNames,
    linkPath,
  };
  return {
    type: 'SESSION_REMINDER',
    ...content,
    entityType: row.entityType,
    entityId: row.entityId,
    payload,
    requestFor: (recipient) => ({
      template: 'session-reminder',
      data: { ...mailData, recipientName: recipient.name },
    }),
  };
}

function buildReminder(
  row: typeof notificationOutbox.$inferSelect,
): ReminderContentAndEmail {
  const payload =
    row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : {};
  switch (row.type) {
    case 'LESSON_REQUEST_REMINDER':
      return buildLessonRequestReminder(row, payload);
    case 'INVOICE_DUE_SOON':
      return buildInvoiceReminder(row, payload, 'INVOICE_DUE_SOON');
    case 'INVOICE_OVERDUE':
      return buildInvoiceReminder(row, payload, 'INVOICE_OVERDUE');
    case 'SESSION_REMINDER':
      return buildSessionReminder(row, payload);
    default:
      throw new Error(`Tipe pengingat tidak didukung: ${row.type}`);
  }
}

@Injectable()
export class NotificationOutboxDispatcher {
  private readonly logger = new Logger(NotificationOutboxDispatcher.name);

  constructor(private readonly notificationsService: NotificationsService) {}

  async dispatch(db: DbExecutor, now: Date = new Date()): Promise<number> {
    const rows = await db
      .select({
        outbox: notificationOutbox,
        user: {
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
        },
      })
      .from(notificationOutbox)
      .innerJoin(users, eq(notificationOutbox.recipientId, users.id))
      .where(isNull(notificationOutbox.processedAt))
      .orderBy(asc(notificationOutbox.createdAt), asc(notificationOutbox.id))
      .limit(BATCH_SIZE);

    let processed = 0;
    for (const row of rows) {
      const outbox = row.outbox;
      try {
        const reminder = buildReminder(outbox);
        const sendWhatsApp =
          WHATSAPP_REMINDER_TYPES.includes(reminder.type) &&
          row.user.role !== 'ADMIN';
        const result = await this.notificationsService.notify({
          type: reminder.type,
          title: reminder.title,
          body: reminder.body,
          linkPath: reminder.linkPath,
          entityType: reminder.entityType,
          entityId: reminder.entityId,
          payload: reminder.payload,
          recipients: [
            {
              userId: row.user.id,
              name: row.user.name,
              email: row.user.email,
              phone: row.user.phone,
            },
          ],
          dedupeKey: () => outbox.dedupeKey,
          sendEmail: reminder.requestFor,
          sendWhatsApp,
        });
        if (result.failed) {
          this.logger.warn(
            `Notifikasi pengingat gagal dibuat, outbox=${outbox.id} akan dicoba lagi`,
          );
          continue;
        }
        await db
          .update(notificationOutbox)
          .set({ processedAt: now })
          .where(
            and(
              eq(notificationOutbox.id, outbox.id),
              isNull(notificationOutbox.processedAt),
            ),
          );
        processed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Gagal memproses outbox=${outbox.id}: ${message}`,
        );
      }
    }
    return processed;
  }
}
