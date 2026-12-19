import { Module } from '@nestjs/common';
import { StorageModule } from '../../infrastructure/storage/storage.module.js';
import { LessonRequestsModule } from '../lesson-requests/lesson-requests.module.js';
import { StudentsController } from './students.controller.js';
import { StudentsService } from './students.service.js';

@Module({
  imports: [LessonRequestsModule, StorageModule],
  controllers: [StudentsController],
  providers: [StudentsService],
})
export class StudentsModule {}
