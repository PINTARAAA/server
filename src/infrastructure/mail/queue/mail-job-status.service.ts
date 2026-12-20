import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DRIZZLE } from '../../database/database.constants.js';
import type { DrizzleDB } from '../../database/database.provider.js';
import { notifications } from '../../database/schema/index.js';

export const MAX_EMAIL_ERROR_LENGTH = 1000;

@Injectable()
export class MailJobStatusService {
  private readonly logger = new Logger(MailJobStatusService.name);

  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async getNotificationEmailStatus(
    notificationId: string,
  ): Promise<{ emailSentAt: Date | null } | undefined> {
    const [row] = await this.db
      .select({ emailSentAt: notifications.emailSentAt })
      .from(notifications)
      .where(eq(notifications.id, notificationId))
      .limit(1);
    return row;
  }

  async markSent(notificationId: string, sentAt: Date): Promise<void> {
    try {
      await this.db
        .update(notifications)
        .set({ emailSentAt: sentAt, emailError: null })
        .where(eq(notifications.id, notificationId));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Gagal memperbarui status email terkirim notificationId=${notificationId}: ${message}`,
      );
    }
  }

  async markError(notificationId: string, message: string): Promise<void> {
    const truncated = message.slice(0, MAX_EMAIL_ERROR_LENGTH);
    try {
      await this.db
        .update(notifications)
        .set({ emailError: truncated })
        .where(eq(notifications.id, notificationId));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Gagal memperbarui emailError notificationId=${notificationId}: ${errorMessage}`,
      );
    }
  }
}
