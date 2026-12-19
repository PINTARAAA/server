import { ApiProperty } from '@nestjs/swagger';
import { ScheduleSlotAdjustmentDto } from '../../lesson-requests/dto/lesson-request-response.dto.js';
import type { EffectiveScheduleState } from '../services/effective-schedule.service.js';

export class ScheduleSubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Matematika' })
  name!: string;
}

export class ScheduleSlotItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  scheduleId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  assignmentId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  registrationId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  registrationSlotId!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '16:30' })
  endTime!: string;

  @ApiProperty({ type: [ScheduleSubjectDto] })
  subjects!: ScheduleSubjectDto[];

  @ApiProperty({
    example: {
      id: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
      name: 'Budi',
      address: 'Jl. Merdeka No. 1, Surabaya',
      gradeName: 'Kelas 7',
      levelName: 'Sekolah Menengah Pertama',
    },
  })
  student!: {
    id: string;
    name: string;
    avatarUrl: string | null;
    address: string;
    gradeName: string;
    levelName: string;
  };

  @ApiProperty({
    example: {
      id: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
      name: 'Tutor Budi',
    },
  })
  tutor!: { id: string; name: string; avatarUrl: string | null };

  @ApiProperty({ example: true })
  isActive!: boolean;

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

export class ScheduleListResponseDto {
  @ApiProperty({ type: [ScheduleSlotItemDto] })
  data!: ScheduleSlotItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}

export class ScheduleSessionStatsDto {
  @ApiProperty({ example: 12 })
  totalSessions!: number;

  @ApiProperty({ example: 0 })
  scheduled!: number;

  @ApiProperty({ example: 2 })
  pendingVerification!: number;

  @ApiProperty({ example: 8 })
  completed!: number;

  @ApiProperty({ example: 1 })
  absent!: number;

  @ApiProperty({ example: 1 })
  cancelled!: number;
}

export class ScheduleLocationDto {
  @ApiProperty({ example: 'Jl. Merdeka No. 1, Surabaya' })
  address!: string;

  @ApiProperty({ example: -7.257472, type: Number })
  latitude!: number;

  @ApiProperty({ example: 112.75209, type: Number })
  longitude!: number;
}

export class ScheduleParentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Ibu Budi' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: 'ibu.budi@example.com', nullable: true })
  email!: string | null;

  @ApiProperty({ example: '081234567890', nullable: true })
  phone!: string | null;
}

export class ScheduleDetailDto extends ScheduleSlotItemDto {
  @ApiProperty({ type: ScheduleParentDto })
  parent!: ScheduleParentDto;

  @ApiProperty({ type: ScheduleLocationDto })
  location!: ScheduleLocationDto;

  @ApiProperty({ type: ScheduleSessionStatsDto })
  stats!: ScheduleSessionStatsDto;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}
