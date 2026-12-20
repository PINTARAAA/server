import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { UnrecoverableError, Worker, type Job } from 'bullmq';
import { maskEmail } from '../mask-email.js';
import type { MailJobData, OutgoingMail } from '../mail.types.js';
import {
  MAIL_JOB_VERSION,
  MAIL_QUEUE_NAME,
  MAIL_WORKER_OPTIONS,
} from './mail-queue.constants.js';
import {
  MAIL_QUEUE_CONFIG,
  type MailQueueConfig,
} from './mail-queue.config.js';
import { MailJobStatusService } from './mail-job-status.service.js';
import {
  MAIL_TRANSPORT,
  type MailTransport,
} from '../transport/mail-transport.interface.js';

function isValidJobData(data: unknown): data is MailJobData {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<MailJobData>;
  if (candidate.version !== MAIL_JOB_VERSION) return false;
  if (candidate.kind !== 'notification' && candidate.kind !== 'password-reset') {
    return false;
  }
  if (typeof candidate.template !== 'string') return false;
  const mail = candidate.mail as Partial<OutgoingMail> | undefined;
  if (!mail || typeof mail !== 'object') return false;
  return (
    typeof mail.to === 'string' &&
    mail.to.trim() !== '' &&
    typeof mail.subject === 'string' &&
    typeof mail.html === 'string' &&
    typeof mail.text === 'string'
  );
}

@Injectable()
export class MailWorkerService implements OnApplicationShutdown {
  private readonly logger = new Logger(MailWorkerService.name);
  private readonly worker: Worker<MailJobData> | null = null;

  constructor(
    @Inject(MAIL_QUEUE_CONFIG) config: MailQueueConfig,
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport,
    private readonly statusService: MailJobStatusService,
  ) {
    if (!config.enabled) {
      this.logger.warn('MAIL_QUEUE_ENABLED=false; worker email tidak memproses job');
      return;
    }

    const url = config.redisUrl;
    if (!url) {
      throw new Error('MAIL_QUEUE_ENABLED=true requires REDIS_QUEUE_URL');
    }

    const worker = new Worker<MailJobData>(
      MAIL_QUEUE_NAME,
      (job) => this.process(job),
      {
        connection: {
          url,
          maxRetriesPerRequest: null,
        },
        concurrency: config.concurrency,
        lockDuration: MAIL_WORKER_OPTIONS.lockDuration,
        maxStalledCount: MAIL_WORKER_OPTIONS.maxStalledCount,
      },
    );

    worker.on('completed', (job) => {
      this.logger.log(
        `Job email selesai id=${job.id} kind=${job.data?.kind} template=${job.data?.template}`,
      );
    });
    worker.on('failed', (job, error) => {
      void this.handleFailed(job, error);
    });
    worker.on('error', (error) => {
      this.logger.error(`Worker email error: ${error.message}`);
    });

    this.worker = worker;
  }

  private async process(job: Job<MailJobData>): Promise<void> {
    const data: unknown = job.data;
    if (!isValidJobData(data)) {
      throw new UnrecoverableError('Payload job email tidak valid');
    }

    if (data.expiresAt) {
      const expiry = new Date(data.expiresAt).getTime();
      if (Number.isNaN(expiry)) {
        throw new UnrecoverableError('expiresAt job email tidak valid');
      }
      if (expiry <= Date.now()) {
        this.logger.warn(
          `Job email kedaluwarsa, dilewati id=${job.id} kind=${data.kind} template=${data.template} to=${maskEmail(data.mail.to)}`,
        );
        return;
      }
    }

    if (data.notificationId) {
      const status = await this.statusService.getNotificationEmailStatus(
        data.notificationId,
      );
      if (status?.emailSentAt) {
        this.logger.log(
          `Email notifikasi sudah terkirim, dilewati id=${job.id} notificationId=${data.notificationId}`,
        );
        return;
      }
    }

    await this.transport.send(data.mail);

    if (data.notificationId) {
      try {
        await this.statusService.markSent(data.notificationId, new Date());
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Gagal memperbarui status email terkirim notificationId=${data.notificationId}: ${message}`,
        );
      }
    }
  }

  private async handleFailed(
    job: Job<MailJobData> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job) return;
    try {
      const attempts = job.opts.attempts ?? 1;
      const isFinal = job.attemptsMade >= attempts;
      const data = job.data as Partial<MailJobData> | undefined;
      const to = typeof data?.mail?.to === 'string' ? data.mail.to : '';
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Job email gagal id=${job.id} attempt=${job.attemptsMade}/${attempts} kind=${data?.kind} template=${data?.template} to=${to ? maskEmail(to) : '***'} final=${isFinal}: ${message.slice(0, 500)}`,
      );
      if (isFinal && data?.notificationId) {
        await this.statusService.markError(
          data.notificationId,
          message || 'Email delivery failed',
        );
      }
    } catch (handlerError) {
      const message =
        handlerError instanceof Error ? handlerError.message : String(handlerError);
      this.logger.error(`Gagal memproses event failed job email: ${message}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close().catch(() => undefined);
  }
}
