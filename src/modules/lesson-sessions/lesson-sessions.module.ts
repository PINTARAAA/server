import { Module } from '@nestjs/common';
import { StorageModule } from '../../infrastructure/storage/storage.module.js';
import { LessonReportsService } from './lesson-reports.service.js';
import { LessonSchedulesService } from './lesson-schedules.service.js';
import { LessonSessionsService } from './lesson-sessions.service.js';
import { ReportsController } from './reports.controller.js';
import { SchedulesController } from './schedules.controller.js';
import { ScheduleAttendanceController } from './schedule-attendance.controller.js';
import { SessionScheduleController } from './session-schedule.controller.js';
import { SessionsController } from './sessions.controller.js';

@Module({
  imports: [StorageModule],
  controllers: [
    SessionScheduleController,
    ScheduleAttendanceController,
    SessionsController,
    ReportsController,
    SchedulesController,
  ],
  providers: [LessonSchedulesService, LessonSessionsService, LessonReportsService],
})
export class LessonSessionsModule {}
