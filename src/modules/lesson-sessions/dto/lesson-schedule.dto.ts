import { ApiProperty } from '@nestjs/swagger';
import { ScheduleSlotAdjustmentDto } from '../../lesson-requests/dto/lesson-request-response.dto.js';
import type { EffectiveScheduleState } from '../services/effective-schedule.service.js';

export class LessonScheduleSubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Matematika' })
  name!: string;
}

export class LessonScheduleSlotDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  registrationSlotId!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '16:30' })
  endTime!: string;

  @ApiProperty({ type: [LessonScheduleSubjectDto] })
  subjects!: LessonScheduleSubjectDto[];

  @ApiProperty({ type: [ScheduleSlotAdjustmentDto] })
  adjustments!: ScheduleSlotAdjustmentDto[];

  @ApiProperty({
    enum: [
      'ACTIVE',
      'CHANGED',
      'ON_LEAVE',
      'STOPPED',
      'UPCOMING_CHANGE',
      'UPCOMING_LEAVE',
      'UPCOMING_TERMINATION',
    ],
    example: 'ACTIVE',
  })
  effectiveState!: EffectiveScheduleState;
}

export class LessonScheduleDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  assignmentId!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ type: [LessonScheduleSlotDto] })
  slots!: LessonScheduleSlotDto[];

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}
