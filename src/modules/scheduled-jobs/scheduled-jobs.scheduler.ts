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
export const SESSION_REMINDER_CRON_JOB = 'session-reminders';

@Injectable()
export class ScheduledJobsScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduledJobsScheduler.name);

  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly scheduledJobsService: ScheduledJobsService,
    @Inject(REMINDERS_CONFIG) private readonly config: RemindersConfig,
  ) {}

  onModuleInit(): void {
    this.registerCronJob(REMINDERS_CRON_JOB, this.config.cron, () =>
      this.scheduledJobsService.runAll(),
    );
    this.registerCronJob(
      SESSION_REMINDER_CRON_JOB,
      this.config.sessionCron,
      () => this.scheduledJobsService.runSessionReminders(),
    );
    this.logger.log(
      `Scheduler otomasi terdaftar (cron: ${this.config.cron}, enabled: ${this.config.enabled})`,
    );
    this.logger.log(
      `Scheduler pengingat sesi terdaftar (cron: ${this.config.sessionCron}, enabled: ${this.config.sessionEnabled})`,
    );
  }

  onModuleDestroy(): void {
    for (const name of [REMINDERS_CRON_JOB, SESSION_REMINDER_CRON_JOB]) {
      try {
        this.schedulerRegistry.deleteCronJob(name);
      } catch {
        this.logger.warn(`Cron job ${name} sudah tidak terdaftar`);
      }
    }
  }

  private registerCronJob(
    name: string,
    cron: string,
    run: () => Promise<void>,
  ): void {
    const job = new CronJob(cron, () => {
      void run().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Tick ${name} gagal: ${message}`);
      });
    });
    this.schedulerRegistry.addCronJob(name, job);
    job.start();
  }
}
