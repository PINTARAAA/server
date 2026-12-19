import { ApiProperty } from '@nestjs/swagger';
import type { LessonSessionStatus } from '../../../infrastructure/database/schema/index.js';

export class LessonSessionSubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Matematika' })
  name!: string;
}

export class LessonSessionDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  assignmentId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  scheduleSlotId!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  scheduleAdjustmentId!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  studentId!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  tutorId!: string;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl!: string | null;

  @ApiProperty({ example: '2026-01-10', format: 'date' })
  sessionDate!: string;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '16:30', nullable: true })
  endTime!: string | null;

  @ApiProperty({
    enum: [
      'SCHEDULED',
      'PENDING_VERIFICATION',
      'COMPLETED',
      'ABSENT',
      'CANCELLED',
    ],
    example: 'PENDING_VERIFICATION',
  })
  status!: LessonSessionStatus;

  @ApiProperty({ example: 'Membahas persamaan kuadrat.', nullable: true })
  material!: string | null;

  @ApiProperty({ example: true })
  hasPhoto!: boolean;

  @ApiProperty({ type: [LessonSessionSubjectDto] })
  subjects!: LessonSessionSubjectDto[];

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  recordedBy!: string | null;

  @ApiProperty({
    example: '2026-01-10T15:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  recordedAt!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  tutorVerifiedBy!: string | null;

  @ApiProperty({
    example: '2026-01-10T15:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  tutorVerifiedAt!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  parentVerifiedBy!: string | null;

  @ApiProperty({
    example: '2026-01-10T15:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  parentVerifiedAt!: string | null;

  @ApiProperty({ example: 5, nullable: true, type: Number, minimum: 1, maximum: 5 })
  parentRating!: number | null;

  @ApiProperty({
    example: 'Tutor menjelaskan materi dengan baik.',
    nullable: true,
  })
  parentRatingComment!: string | null;

  @ApiProperty({
    example: '2026-01-10T15:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  parentRatedAt!: string | null;

  @ApiProperty({
    example: '2026-01-11T15:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  parentRatingUpdatedAt!: string | null;

  @ApiProperty({ example: 0, type: Number, minimum: 0, maximum: 1 })
  parentRatingEditCount!: number;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  tariffId!: string | null;

  @ApiProperty({ example: 35000, nullable: true, type: Number })
  pricePerSession!: number | null;

  @ApiProperty({ example: 25000, nullable: true, type: Number })
  tutorFee!: number | null;

  @ApiProperty({ example: 10000, nullable: true, type: Number })
  institutionFee!: number | null;

  @ApiProperty({ example: 90, nullable: true, type: Number })
  sessionDurationMinutes!: number | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class LessonSessionListResponseDto {
  @ApiProperty({ type: [LessonSessionDto] })
  data!: LessonSessionDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}

export class SessionFilterOptionDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Budi' })
  name!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl?: string | null;
}

export class SessionFilterOptionsDto {
  @ApiProperty({ type: [SessionFilterOptionDto] })
  students!: SessionFilterOptionDto[];

  @ApiProperty({ type: [SessionFilterOptionDto] })
  tutors!: SessionFilterOptionDto[];

  @ApiProperty({ type: [SessionFilterOptionDto] })
  subjects!: SessionFilterOptionDto[];
}
