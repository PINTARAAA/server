import { ApiProperty } from '@nestjs/swagger';
import { ActivityLogDto } from './activity-log-response.dto.js';

export class ScheduleSlotAdjustmentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  scheduleSlotId!: string;

  @ApiProperty({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    nullable: true,
  })
  requestId!: string | null;

  @ApiProperty({
    enum: ['LESSON_REQUEST', 'STUDENT_LEVEL_CHANGE'],
    example: 'LESSON_REQUEST',
  })
  source!: 'LESSON_REQUEST' | 'STUDENT_LEVEL_CHANGE';

  @ApiProperty({
    enum: ['TEMPORARY_CHANGE', 'PERMANENT_CHANGE', 'LEAVE', 'TERMINATION'],
    example: 'LEAVE',
  })
  kind!: 'TEMPORARY_CHANGE' | 'PERMANENT_CHANGE' | 'LEAVE' | 'TERMINATION';

  @ApiProperty({ enum: ['ACTIVE', 'CANCELLED'], example: 'ACTIVE' })
  status!: 'ACTIVE' | 'CANCELLED';

  @ApiProperty({ example: '2026-03-04', format: 'date' })
  effectiveFrom!: string;

  @ApiProperty({ example: '2026-03-18', format: 'date', nullable: true })
  effectiveTo!: string | null;

  @ApiProperty({ example: 4, nullable: true })
  newDayOfWeek!: number | null;

  @ApiProperty({ example: '17:00', nullable: true })
  newStartTime!: string | null;

  @ApiProperty({ example: '18:30', nullable: true })
  newEndTime!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  cancelledBy!: string | null;

  @ApiProperty({
    example: '2026-01-01T00:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  cancelledAt!: string | null;

  @ApiProperty({ example: 'Dibatalkan oleh admin', nullable: true })
  cancelReason!: string | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class LessonRequestWarningDto {
  @ApiProperty({
    enum: ['STUDENT_SLOT_CONFLICT', 'TUTOR_SLOT_CONFLICT', 'TUTOR_UNAVAILABLE'],
    example: 'STUDENT_SLOT_CONFLICT',
  })
  code!: 'STUDENT_SLOT_CONFLICT' | 'TUTOR_SLOT_CONFLICT' | 'TUTOR_UNAVAILABLE';

  @ApiProperty({ example: 'Jadwal bentrok dengan slot siswa lain' })
  message!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', required: false })
  relatedScheduleSlotId?: string;
}

export class LessonRequestPartyDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Budi' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ enum: ['PARENT', 'TUTOR'], example: 'PARENT' })
  role!: 'PARENT' | 'TUTOR';
}

export class LessonRequestStudentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Budi' })
  name!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;
}

export class LessonRequestScheduleSlotDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '16:30' })
  endTime!: string;

  @ApiProperty({
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
      },
    },
  })
  subjects!: Array<{ id: string; name: string }>;
}

export class LessonRequestSummaryDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({
    enum: ['SCHEDULE_CHANGE', 'LEAVE', 'LEAVE_CHANGE', 'TERMINATION'],
    example: 'LEAVE',
  })
  type!: 'SCHEDULE_CHANGE' | 'LEAVE' | 'LEAVE_CHANGE' | 'TERMINATION';

  @ApiProperty({
    enum: [
      'PENDING_RESPONSE',
      'PENDING_ADMIN',
      'APPROVED',
      'REJECTED',
      'CANCELLED',
      'EXPIRED',
    ],
    example: 'PENDING_RESPONSE',
  })
  status!:
    | 'PENDING_RESPONSE'
    | 'PENDING_ADMIN'
    | 'APPROVED'
    | 'REJECTED'
    | 'CANCELLED'
    | 'EXPIRED';

  @ApiProperty({ type: LessonRequestStudentDto })
  student!: LessonRequestStudentDto;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  assignmentId!: string;

  @ApiProperty({ type: LessonRequestScheduleSlotDto })
  scheduleSlot!: LessonRequestScheduleSlotDto;

  @ApiProperty({
    example: {
      id: 'uuid',
      name: 'Tutor',
      avatarUrl: '/users/uuid/avatar?v=1',
    },
  })
  tutor!: { id: string; name: string; avatarUrl: string | null };

  @ApiProperty({ type: LessonRequestPartyDto })
  requester!: LessonRequestPartyDto;

  @ApiProperty({ type: LessonRequestPartyDto })
  lastProposedBy!: LessonRequestPartyDto;

  @ApiProperty({ example: 'Alasan cuti', nullable: true })
  reason!: string | null;

  @ApiProperty({ enum: ['TEMPORARY', 'PERMANENT'], nullable: true })
  changeMode!: 'TEMPORARY' | 'PERMANENT' | null;

  @ApiProperty({ example: 4, nullable: true })
  newDayOfWeek!: number | null;

  @ApiProperty({ example: '17:00', nullable: true })
  newStartTime!: string | null;

  @ApiProperty({ example: '18:30', nullable: true })
  newEndTime!: string | null;

  @ApiProperty({ example: '2026-03-02', format: 'date', nullable: true })
  effectiveFrom!: string | null;

  @ApiProperty({ example: '2026-03-15', format: 'date', nullable: true })
  effectiveTo!: string | null;

  @ApiProperty({ enum: ['SHORTEN', 'CANCEL'], nullable: true })
  leaveChangeAction!: 'SHORTEN' | 'CANCEL' | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  targetRequestId!: string | null;

  @ApiProperty({ example: 'Catatan keputusan', nullable: true })
  resolutionNote!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  resolvedBy!: string | null;

  @ApiProperty({
    example: '2026-01-01T00:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  resolvedAt!: string | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class LessonRequestDetailDto extends LessonRequestSummaryDto {
  @ApiProperty({ type: LessonRequestPartyDto, nullable: true })
  counterparty!: LessonRequestPartyDto | null;

  @ApiProperty({ type: [LessonRequestWarningDto] })
  warnings!: LessonRequestWarningDto[];

  @ApiProperty({
    enum: ['ACCEPT', 'REJECT', 'COUNTER_OFFER', 'CANCEL', 'APPROVE', 'REVOKE'],
    isArray: true,
    example: ['ACCEPT', 'REJECT', 'COUNTER_OFFER', 'CANCEL'],
  })
  availableActions!: Array<
    'ACCEPT' | 'REJECT' | 'COUNTER_OFFER' | 'CANCEL' | 'APPROVE' | 'REVOKE'
  >;

  @ApiProperty({ type: [ScheduleSlotAdjustmentDto] })
  adjustments!: ScheduleSlotAdjustmentDto[];

  @ApiProperty({ type: [ActivityLogDto] })
  timeline!: ActivityLogDto[];
}

export class LessonRequestListResponseDto {
  @ApiProperty({ type: [LessonRequestSummaryDto] })
  data!: LessonRequestSummaryDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
