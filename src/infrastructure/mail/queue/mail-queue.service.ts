import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Queue, type JobsOptions } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { maskEmail } from '../mask-email.js';
import type { MailEnqueueOptions, MailJobData, OutgoingMail } from '../mail.types.js';
import {
  MAIL_JOB_NAME,
  MAIL_JOB_VERSION,
  MAIL_QUEUE_NAME,
  MAIL_QUEUE_RETENTION,
} from './mail-queue.constants.js';
import {
  MAIL_QUEUE_CONFIG,
  type MailQueueConfig,
} from './mail-queue.config.js';

@Injectable()
export class MailQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(MailQueueService.name);
  private readonly queue: Queue<MailJobData> | null = null;
  private readonly connection: Redis | null = null;

  constructor(
    @Inject(MAIL_QUEUE_CONFIG) private readonly config: MailQueueConfig,
  ) {
    if (!config.enabled) {
      this.logger.warn('MAIL_QUEUE_ENABLED=false; pengiriman email dinonaktifkan');
      return;
    }

    const url = config.redisUrl;
    if (!url) {
      throw new Error('MAIL_QUEUE_ENABLED=true requires REDIS_QUEUE_URL');
    }

    const connection = new Redis(url, {
      enableOfflineQueue: false,
      connectTimeout: 2_000,
      maxRetriesPerRequest: 1,
    });
    connection.on('error', (error: Error) => {
      this.logger.error(`Koneksi Redis queue error: ${error.message}`);
    });

    const queue = new Queue<MailJobData>(MAIL_QUEUE_NAME, {
      connection,
      defaultJobOptions: MAIL_QUEUE_RETENTION,
    });
    queue.on('error', (error: Error) => {
      this.logger.error(`Queue email error: ${error.message}`);
    });

    this.connection = connection;
    this.queue = queue;
  }

  async enqueue(mail: OutgoingMail, options: MailEnqueueOptions): Promise<void> {
    if (!this.config.enabled) {
      this.logger.debug(
        `MAIL_QUEUE_ENABLED=false; email template=${options.template} to=${maskEmail(mail.to)} dilewati`,
      );
      return;
    }

    const queue = this.queue;
    if (!queue) {
      throw new Error('Mail queue is not initialized');
    }

    const data: MailJobData = {
      version: MAIL_JOB_VERSION,
      kind: options.kind,
      template: options.template,
      mail,
    };
    if (options.notificationId) {
      data.notificationId = options.notificationId;
    }
    if (options.expiresAt) {
      data.expiresAt = options.expiresAt;
    }

    const jobId =
      options.kind === 'notification' && options.notificationId
        ? `notification-${options.notificationId}`
        : options.kind === 'password-reset'
          ? `password-reset-${randomUUID()}`
          : `notification-${randomUUID()}`;

    const jobOptions: JobsOptions = {
      jobId,
      attempts: this.config.maxAttempts,
      backoff: { type: 'exponential', delay: this.config.backoffMs },
      removeOnComplete: MAIL_QUEUE_RETENTION.removeOnComplete,
      removeOnFail: MAIL_QUEUE_RETENTION.removeOnFail,
    };

    const addPromise = queue.add(MAIL_JOB_NAME, data, jobOptions);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        addPromise.then(() => undefined),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(
              new Error(
                `Enqueue email timeout setelah ${this.config.enqueueTimeoutMs} ms`,
              ),
            );
          }, this.config.enqueueTimeoutMs);
        }),
      ]);
    } catch (error) {
      addPromise.catch(() => undefined);
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Gagal enqueue email template=${options.template} to=${maskEmail(mail.to)}: ${message}`,
      );
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue?.close().catch(() => undefined);
    this.connection?.disconnect();
  }
}
