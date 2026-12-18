import { Module } from '@nestjs/common';
import { StorageModule } from '../../infrastructure/storage/storage.module.js';
import { EffectiveScheduleService } from './services/effective-schedule.service.js';
import { LessonReportsService } from './services/lesson-reports.service.js';
import { LessonSchedulesService } from './services/lesson-schedules.service.js';
import { LessonSessionsService } from './services/lesson-sessions.service.js';
import { ReportsController } from './controllers/reports.controller.js';
import { SchedulesController } from './controllers/schedules.controller.js';
import { ScheduleAttendanceController } from './controllers/schedule-attendance.controller.js';
import { SessionScheduleController } from './controllers/session-schedule.controller.js';
import { SessionsController } from './controllers/sessions.controller.js';

@Module({
  imports: [StorageModule],
  controllers: [
    SessionScheduleController,
    ScheduleAttendanceController,
    SessionsController,
    ReportsController,
    SchedulesController,
  ],
  providers: [
    EffectiveScheduleService,
    LessonSchedulesService,
    LessonSessionsService,
    LessonReportsService,
  ],
  exports: [EffectiveScheduleService],
})
export class LessonSessionsModule {}
