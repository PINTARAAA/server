import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { REMINDERS_CONFIG, type RemindersConfig } from './reminders.config.js';
import { ScheduledJobsService } from './scheduled-jobs.service.js';

export const REMINDERS_CRON_JOB = 'reminders';

@Injectable()
export class ScheduledJobsScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduledJobsScheduler.name);

  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly scheduledJobsService: ScheduledJobsService,
    @Inject(REMINDERS_CONFIG) private readonly config: RemindersConfig,
  ) {}

  onModuleInit(): void {
    const job = new CronJob(this.config.cron, () => {
      void this.scheduledJobsService.runAll().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Tick otomasi terjadwal gagal: ${message}`);
      });
    });
    this.schedulerRegistry.addCronJob(REMINDERS_CRON_JOB, job);
    job.start();
    this.logger.log(
      `Scheduler otomasi terdaftar (cron: ${this.config.cron}, enabled: ${this.config.enabled})`,
    );
  }

  onModuleDestroy(): void {
    try {
      this.schedulerRegistry.deleteCronJob(REMINDERS_CRON_JOB);
    } catch {
      this.logger.warn('Cron job reminders sudah tidak terdaftar');
    }
  }
}
