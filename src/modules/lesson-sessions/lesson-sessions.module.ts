import { Module } from '@nestjs/common';
import { LessonReportsService } from './lesson-reports.service.js';
import { LessonSchedulesService } from './lesson-schedules.service.js';
import { LessonSessionsService } from './lesson-sessions.service.js';
import { ReportsController } from './reports.controller.js';
import { SchedulesController } from './schedules.controller.js';
import { SessionAssignmentsController } from './session-assignments.controller.js';
import { SessionScheduleController } from './session-schedule.controller.js';
import { SessionsController } from './sessions.controller.js';

@Module({
  controllers: [
    SessionAssignmentsController,
    SessionScheduleController,
    SessionsController,
    ReportsController,
    SchedulesController,
  ],
  providers: [LessonSchedulesService, LessonSessionsService, LessonReportsService],
})
export class LessonSessionsModule {}
