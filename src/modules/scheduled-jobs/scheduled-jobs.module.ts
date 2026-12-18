import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LessonRequestsModule } from '../lesson-requests/lesson-requests.module.js';
import { LessonSessionsModule } from '../lesson-sessions/lesson-sessions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { InvoiceRemindersService } from './invoice-reminders.service.js';
import { LessonRequestRemindersService } from './lesson-request-reminders.service.js';
import {
  loadRemindersConfig,
  REMINDERS_CONFIG,
} from './reminders.config.js';
import { ScheduledJobsScheduler } from './scheduled-jobs.scheduler.js';
import { SessionRemindersService } from './session-reminders.service.js';
import { ScheduledJobsService } from './scheduled-jobs.service.js';

@Module({
  imports: [LessonRequestsModule, LessonSessionsModule, NotificationsModule],
  providers: [
    {
      provide: REMINDERS_CONFIG,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        loadRemindersConfig(configService),
    },
    ScheduledJobsScheduler,
    ScheduledJobsService,
    LessonRequestRemindersService,
    InvoiceRemindersService,
    SessionRemindersService,
  ],
})
export class ScheduledJobsModule {}
