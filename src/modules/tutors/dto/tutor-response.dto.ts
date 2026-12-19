import { ApiProperty } from '@nestjs/swagger';
import type { UserStatus } from '../../../infrastructure/database/schema/index.js';

export class TutorSubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  subjectId!: string;

  @ApiProperty({ example: 'MATEMATIKA' })
  subjectCode!: string;

  @ApiProperty({ example: 'Matematika' })
  subjectName!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  levelId!: string;

  @ApiProperty({ example: 'SMA' })
  levelCode!: string;

  @ApiProperty({ example: 'Sekolah Menengah Atas' })
  levelName!: string;
}

export class TutorAvailabilityDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '18:00' })
  endTime!: string;
}

export class TutorProfileDetailDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  userId!: string;

  @ApiProperty({ example: 'Tutor Baru' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: 'tutor@example.com', nullable: true, type: String })
  email!: string | null;

  @ApiProperty({ example: '+628123456789', nullable: true, type: String })
  phone!: string | null;

  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'], example: 'ACTIVE' })
  status!: UserStatus;

  @ApiProperty({ example: 'Tutor matematika untuk SMA', nullable: true })
  bio!: string | null;

  @ApiProperty({ example: 'S1 Pendidikan Matematika Universitas Surabaya', nullable: true })
  lastEducation!: string | null;

  @ApiProperty({ example: 'Jl. Merdeka No. 1', nullable: true })
  address!: string | null;

  @ApiProperty({ example: -7.123456, nullable: true, type: Number })
  latitude!: number | null;

  @ApiProperty({ example: 110.123456, nullable: true, type: Number })
  longitude!: number | null;

  @ApiProperty({ type: [TutorSubjectDto] })
  subjects!: TutorSubjectDto[];

  @ApiProperty({ type: [TutorAvailabilityDto] })
  availability!: TutorAvailabilityDto[];

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class TutorSummaryDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  userId!: string;

  @ApiProperty({ example: 'Tutor Baru' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: 'tutor@example.com', nullable: true, type: String })
  email!: string | null;

  @ApiProperty({ example: '+628123456789', nullable: true, type: String })
  phone!: string | null;

  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'], example: 'ACTIVE' })
  status!: UserStatus;

  @ApiProperty({ example: 'Tutor matematika untuk SMA', nullable: true })
  bio!: string | null;

  @ApiProperty({ example: 'S1 Pendidikan Matematika Universitas Surabaya', nullable: true })
  lastEducation!: string | null;

  @ApiProperty({ example: 2 })
  subjectCount!: number;

  @ApiProperty({ example: 3 })
  availabilityCount!: number;

  @ApiProperty({ example: true })
  hasLocation!: boolean;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class TutorListResponseDto {
  @ApiProperty({ type: [TutorSummaryDto] })
  data!: TutorSummaryDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
