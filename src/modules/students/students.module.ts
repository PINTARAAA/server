import { Module } from '@nestjs/common';
import { LessonRequestsModule } from '../lesson-requests/lesson-requests.module.js';
import { StudentsController } from './students.controller.js';
import { StudentsService } from './students.service.js';

@Module({
  imports: [LessonRequestsModule],
  controllers: [StudentsController],
  providers: [StudentsService],
})
export class StudentsModule {}
