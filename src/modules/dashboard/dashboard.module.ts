import { Module } from '@nestjs/common';
import { LessonSessionsModule } from '../lesson-sessions/lesson-sessions.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [LessonSessionsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
