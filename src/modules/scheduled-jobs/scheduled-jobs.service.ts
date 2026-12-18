import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Pool } from 'pg';
import type { DbExecutor } from '../../common/database/db-executor.js';
import { DRIZZLE, PG_POOL } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { LessonRequestExpiryService } from '../lesson-requests/services/lesson-request-expiry.service.js';
import { NotificationOutboxDispatcher } from '../notifications/services/notification-outbox.dispatcher.js';
import { InvoiceRemindersService } from './invoice-reminders.service.js';
import { LessonRequestRemindersService } from './lesson-request-reminders.service.js';
import { REMINDERS_CONFIG, type RemindersConfig } from './reminders.config.js';
import {
  acquireSchedulerLock,
  releaseSchedulerLock,
  type SchedulerLock,
} from './scheduled-jobs.lock.js';

type JobTask = {
  name: string;
  run: (tx: DbExecutor) => Promise<number>;
};

@Injectable()
export class ScheduledJobsService {
  private readonly logger = new Logger(ScheduledJobsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REMINDERS_CONFIG) private readonly config: RemindersConfig,
    private readonly expiryService: LessonRequestExpiryService,
    private readonly requestRemindersService: LessonRequestRemindersService,
    private readonly invoiceRemindersService: InvoiceRemindersService,
    private readonly outboxDispatcher: NotificationOutboxDispatcher,
  ) {}

  async runAll(): Promise<void> {
    if (!this.config.enabled) {
      this.logger.debug('REMINDERS_ENABLED=false; tick dilewati');
      return;
    }

    let lock: SchedulerLock;
    try {
      lock = await acquireSchedulerLock(this.pool);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Gagal mengambil advisory lock scheduler: ${message}`);
      return;
    }

    if (!lock.acquired) {
      this.logger.warn('Advisory lock scheduler dipegang instance lain; tick dilewati');
      await this.release(lock);
      return;
    }

    const startedAt = Date.now();
    try {
      const tasks: JobTask[] = [
        {
          name: 'expiry permohonan',
          run: (tx) => this.expiryService.expireStalePending(tx),
        },
        {
          name: 'pengingat permohonan',
          run: (tx) => this.requestRemindersService.createReminders(tx),
        },
        {
          name: 'pengingat invoice',
          run: (tx) => this.invoiceRemindersService.createReminders(tx),
        },
        {
          name: 'pengiriman notifikasi',
          run: (tx) => this.outboxDispatcher.dispatch(tx),
        },
      ];

      for (const task of tasks) {
        const taskStartedAt = Date.now();
        try {
          const count = await this.db.transaction((tx) => task.run(tx));
          this.logger.log(
            `Job ${task.name} selesai: ${count} baris (${Date.now() - taskStartedAt} ms)`,
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.error(`Job ${task.name} gagal: ${message}`);
        }
      }
    } finally {
      this.logger.log(
        `Tick otomasi terjadwal selesai dalam ${Date.now() - startedAt} ms`,
      );
      await this.release(lock);
    }
  }

  private async release(lock: SchedulerLock): Promise<void> {
    try {
      await releaseSchedulerLock(lock);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Gagal melepas advisory lock scheduler: ${message}`);
    }
  }
}
