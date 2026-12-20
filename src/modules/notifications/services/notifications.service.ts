import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import {
  CACHE_SERVICE,
  CACHE_TTL_SECONDS,
  NOTIFICATIONS_UNREAD_CACHE_KEY,
  notificationsUnreadNamespace,
  type CacheService,
} from '../../../infrastructure/cache/index.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  notifications,
  type NotificationType,
} from '../../../infrastructure/database/schema/index.js';
import type { MailRequest } from '../../../infrastructure/mail/mail.types.js';
import { MailService } from '../../../infrastructure/mail/mail.service.js';
import { MailJobStatusService } from '../../../infrastructure/mail/queue/mail-job-status.service.js';
import { maskPhone, normalizePhone } from '../../../infrastructure/whatsapp/phone.js';
import { WhatsAppService } from '../../../infrastructure/whatsapp/whatsapp.service.js';
import type { ListNotificationsQueryDto } from '../dto/list-notifications-query.dto.js';
import {
  type NotificationDto,
  type NotificationListResponseDto,
} from '../dto/notification-response.dto.js';

export interface NotificationRecipient {
  userId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
}

export interface NotifyInput {
  type: NotificationType;
  title: string;
  body: string;
  linkPath?: string | null;
  entityType: string;
  entityId: string;
  payload?: Record<string, unknown>;
  recipients: NotificationRecipient[];
  dedupeKey: (recipientId: string) => string;
  sendEmail?: (recipient: NotificationRecipient) => MailRequest;
  sendWhatsApp?: boolean;
}

export interface NotifyResult {
  created: number;
  failed: boolean;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly mailService: MailService,
    private readonly whatsappService: WhatsAppService,
    private readonly mailJobStatusService: MailJobStatusService,
    @Optional() @Inject(CACHE_SERVICE) private readonly cache?: CacheService,
  ) {}

  async notify(input: NotifyInput): Promise<NotifyResult> {
    const recipients = new Map<string, NotificationRecipient>();
    for (const recipient of input.recipients) {
      if (!recipients.has(recipient.userId)) {
        recipients.set(recipient.userId, recipient);
      }
    }
    if (recipients.size === 0) {
      return { created: 0, failed: false };
    }

    const recipientList = [...recipients.values()];
    const dedupeKeys = new Map<string, string>();
    const rows = recipientList.map((recipient) => {
      const dedupeKey = input.dedupeKey(recipient.userId).slice(0, 200);
      dedupeKeys.set(recipient.userId, dedupeKey);
      return {
        recipientId: recipient.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        linkPath: input.linkPath ?? null,
        entityType: input.entityType,
        entityId: input.entityId,
        dedupeKey,
        payload: input.payload ?? {},
      };
    });

    try {
      const inserted = await this.db
        .insert(notifications)
        .values(rows)
        .onConflictDoNothing({ target: notifications.dedupeKey })
        .returning({
          id: notifications.id,
          recipientId: notifications.recipientId,
          dedupeKey: notifications.dedupeKey,
        });

      if (inserted.length > 0) {
        await Promise.all(
          [...new Set(inserted.map((row) => row.recipientId))].map((userId) =>
            this.invalidateUnreadCache(userId),
          ),
        );
        const insertedByRecipient = new Map(
          inserted.map((row) => [row.recipientId, row]),
        );
        const emailTask =
          input.sendEmail !== undefined
            ? Promise.all(
                recipientList.map(async (recipient) => {
                  const insertedRow = insertedByRecipient.get(recipient.userId);
                  if (!insertedRow) return;
                  const email = recipient.email?.trim();
                  if (!email) return;
                  try {
                    const request = input.sendEmail!(recipient);
                    await this.mailService.sendRequest(email, request, {
                      notificationId: insertedRow.id,
                    });
                  } catch (error) {
                    const message =
                      error instanceof Error ? error.message : String(error);
                    this.logger.error(
                      `Gagal enqueue email notifikasi id=${insertedRow.id}: ${message}`,
                    );
                    await this.mailJobStatusService
                      .markError(
                        insertedRow.id,
                        `QUEUE_ENQUEUE_FAILED: ${message}`,
                      )
                      .catch(() => undefined);
                  }
                }),
              )
            : Promise.resolve();
        const whatsappTask =
          input.sendWhatsApp === true
            ? Promise.all(
                recipientList.map(async (recipient) => {
                  const insertedRow = insertedByRecipient.get(recipient.userId);
                  if (!insertedRow) return;
                  const phone = normalizePhone(recipient.phone);
                  if (!phone) return;
                  try {
                    await this.whatsappService.send(phone, {
                      title: input.title,
                      body: input.body,
                      linkPath: input.linkPath,
                    });
                    await this.db
                      .update(notifications)
                      .set({ whatsappSentAt: new Date(), whatsappError: null })
                      .where(eq(notifications.id, insertedRow.id));
                  } catch (error) {
                    const message =
                      error instanceof Error ? error.message : String(error);
                    this.logger.error(
                      `Gagal mengirim WhatsApp notifikasi id=${insertedRow.id} to=${maskPhone(phone)}: ${message}`,
                    );
                    await this.db
                      .update(notifications)
                      .set({ whatsappError: message.slice(0, 1000) })
                      .where(eq(notifications.id, insertedRow.id))
                      .catch(() => undefined);
                  }
                }),
              )
            : Promise.resolve();
        await Promise.all([emailTask, whatsappTask]);
      }

      return { created: inserted.length, failed: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Gagal membuat notifikasi in-app: ${message}`);
      return { created: 0, failed: true };
    }
  }

  async findAll(
    userId: string,
    query: ListNotificationsQueryDto,
  ): Promise<NotificationListResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const conditions = [eq(notifications.recipientId, userId)];
    if (query.unreadOnly) {
      conditions.push(isNull(notifications.readAt));
    }
    const where = and(...conditions);

    const [rows, [totalRow], [unreadRow]] = await Promise.all([
      this.db
        .select()
        .from(notifications)
        .where(where)
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db.select({ value: count() }).from(notifications).where(where),
      this.db
        .select({ value: count() })
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientId, userId),
            isNull(notifications.readAt),
          ),
        ),
    ]);

    const total = Number(totalRow?.value ?? 0);
    return {
      data: rows.map((row) => this.mapRow(row)),
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      unreadCount: Number(unreadRow?.value ?? 0),
    };
  }

  async unreadCount(userId: string): Promise<number> {
    const loader = async () => {
      const [row] = await this.db
        .select({ value: count() })
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientId, userId),
            isNull(notifications.readAt),
          ),
        );
      return Number(row?.value ?? 0);
    };
    if (!this.cache) {
      return loader();
    }
    return this.cache.getOrSet(
      notificationsUnreadNamespace(userId),
      NOTIFICATIONS_UNREAD_CACHE_KEY,
      CACHE_TTL_SECONDS.notificationsUnread,
      loader,
    );
  }

  async markRead(userId: string, id: string): Promise<NotificationDto> {
    const [existing] = await this.db
      .select()
      .from(notifications)
      .where(
        and(eq(notifications.id, id), eq(notifications.recipientId, userId)),
      )
      .limit(1);
    if (!existing) {
      throw new NotFoundException('Notifikasi tidak ditemukan');
    }
    if (existing.readAt) {
      return this.mapRow(existing);
    }

    const [updated] = await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(eq(notifications.id, id), eq(notifications.recipientId, userId)),
      )
      .returning();
    await this.invalidateUnreadCache(userId);
    return this.mapRow(updated ?? existing);
  }

  async markAllRead(userId: string): Promise<number> {
    const rows = await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.recipientId, userId),
          isNull(notifications.readAt),
        ),
      )
      .returning({ id: notifications.id });
    if (rows.length > 0) {
      await this.invalidateUnreadCache(userId);
    }
    return rows.length;
  }

  private async invalidateUnreadCache(userId: string): Promise<void> {
    await this.cache?.invalidateNamespace(notificationsUnreadNamespace(userId));
  }

  private mapRow(row: typeof notifications.$inferSelect): NotificationDto {
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      linkPath: row.linkPath ?? null,
      entityType: row.entityType,
      entityId: row.entityId,
      payload: (row.payload ?? {}) as Record<string, unknown>,
      readAt: row.readAt ? toIso(row.readAt) : null,
      createdAt: toIso(row.createdAt),
    };
  }
}
