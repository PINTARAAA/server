import { ApiProperty } from '@nestjs/swagger';
import type { OfferStatus } from '../../../infrastructure/database/schema/index.js';

export class OfferSummaryDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  registrationId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  registrationSlotId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  tutorId!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl!: string | null;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl!: string | null;

  @ApiProperty({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    nullable: true,
  })
  assignmentId!: string | null;

  @ApiProperty({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    nullable: true,
  })
  scheduleSlotId!: string | null;

  @ApiProperty({ enum: ['PENDING', 'ACCEPTED', 'REJECTED'], example: 'PENDING' })
  status!: OfferStatus;

  @ApiProperty({
    example: '2026-01-01T00:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  respondedAt!: string | null;

  @ApiProperty({
    example: '2026-01-01T00:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  supersededAt!: string | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class OfferStudentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Budi' })
  name!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: 'Kelas 7' })
  gradeName!: string;

  @ApiProperty({ example: 'Sekolah Menengah Pertama' })
  levelName!: string;
}

export class OfferParentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Siti Aminah' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: 'siti@example.com', nullable: true })
  email!: string | null;

  @ApiProperty({ example: '081234567890', nullable: true })
  phone!: string | null;
}

export class OfferSubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Matematika' })
  name!: string;
}

export class OfferScheduleSlotDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '16:30' })
  endTime!: string;

  @ApiProperty({ type: [OfferSubjectDto] })
  subjects!: OfferSubjectDto[];
}

export class OfferLocationDto {
  @ApiProperty({ example: 'Jl. Merdeka No. 1' })
  address!: string;

  @ApiProperty({ example: -7.123456 })
  latitude!: number;

  @ApiProperty({ example: 110.123456 })
  longitude!: number;
}

export class TutorOfferDetailDto extends OfferSummaryDto {
  @ApiProperty({ type: OfferStudentDto })
  student!: OfferStudentDto;

  @ApiProperty({ type: OfferParentDto })
  parent!: OfferParentDto;

  @ApiProperty({ type: OfferScheduleSlotDto })
  scheduleSlot!: OfferScheduleSlotDto;

  @ApiProperty({ type: OfferLocationDto })
  location!: OfferLocationDto;
}

export class OfferListResponseDto {
  @ApiProperty({ type: [OfferSummaryDto] })
  data!: OfferSummaryDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
