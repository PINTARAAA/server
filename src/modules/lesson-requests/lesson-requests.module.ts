import { Module } from '@nestjs/common';
import { LessonSessionsModule } from '../lesson-sessions/lesson-sessions.module.js';
import { ActivitiesController } from './controllers/activities.controller.js';
import { LessonRequestsController } from './controllers/lesson-requests.controller.js';
import { ActivityLogsService } from './services/activity-logs.service.js';
import { LessonRequestContextService } from './services/lesson-request-context.service.js';
import { LessonRequestDecisionsService } from './services/lesson-request-decisions.service.js';
import { LessonRequestExpiryService } from './services/lesson-request-expiry.service.js';
import { LessonRequestNotificationsService } from './services/lesson-request-notifications.service.js';
import { LessonRequestValidationService } from './services/lesson-request-validation.service.js';
import { LessonRequestsService } from './services/lesson-requests.service.js';

@Module({
  imports: [LessonSessionsModule],
  controllers: [LessonRequestsController, ActivitiesController],
  providers: [
    ActivityLogsService,
    LessonRequestContextService,
    LessonRequestValidationService,
    LessonRequestExpiryService,
    LessonRequestsService,
    LessonRequestDecisionsService,
    LessonRequestNotificationsService,
  ],
  exports: [LessonRequestExpiryService, ActivityLogsService],
})
export class LessonRequestsModule {}
