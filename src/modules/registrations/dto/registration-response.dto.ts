import { ApiProperty } from '@nestjs/swagger';
import type {
  RegistrationStatus,
  StudentGender,
} from '../../../infrastructure/database/schema/index.js';
import type { RegistrationWorkflowStatus } from './list-registrations-query.dto.js';

export class RegistrationGradeDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Kelas 7' })
  name!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  levelId!: string;

  @ApiProperty({ example: 'SMP' })
  levelCode!: string;

  @ApiProperty({ example: 'Sekolah Menengah Pertama' })
  levelName!: string;
}

export class RegistrationParentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Siti Aminah' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: 'siti@example.com', nullable: true })
  email!: string | null;

  @ApiProperty({ example: '+6281234567890', nullable: true })
  phone!: string | null;
}

export class RegistrationStudentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  parentId!: string;

  @ApiProperty({ example: 'Budi' })
  name!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ enum: ['MALE', 'FEMALE'], example: 'MALE' })
  gender!: StudentGender;

  @ApiProperty({ example: '2012-05-10', format: 'date' })
  birthDate!: string;

  @ApiProperty({ example: 'SMPN 1' })
  schoolName!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  gradeId!: string;

  @ApiProperty({ type: RegistrationGradeDto })
  grade!: RegistrationGradeDto;

  @ApiProperty({ example: 'Jl. Merdeka No. 1' })
  address!: string;

  @ApiProperty({ example: -7.123456 })
  latitude!: number;

  @ApiProperty({ example: 110.123456 })
  longitude!: number;

  @ApiProperty({ example: 'Catatan identitas', nullable: true })
  identityNotes!: string | null;
}

export class RegistrationSubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'MATEMATIKA' })
  code!: string;

  @ApiProperty({ example: 'Matematika' })
  name!: string;
}

export class RegistrationPlottedTutorDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Tutor Budi' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;
}

export class RegistrationScheduleSlotDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '16:30' })
  endTime!: string;

  @ApiProperty({ type: [RegistrationSubjectDto] })
  subjects!: RegistrationSubjectDto[];

  @ApiProperty({
    type: RegistrationPlottedTutorDto,
    nullable: true,
    description: 'Tutor yang sudah menerima slot ini; null bila belum diplot',
  })
  tutor!: RegistrationPlottedTutorDto | null;
}

export class RegistrationSummaryDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({
    enum: ['PENDING', 'VERIFIED', 'REJECTED'],
    example: 'PENDING',
  })
  status!: RegistrationStatus;

  @ApiProperty({
    enum: ['PENDING_VERIFICATION', 'TUTOR_OFFERING', 'COMPLETED', 'REJECTED'],
    example: 'TUTOR_OFFERING',
  })
  workflowStatus!: RegistrationWorkflowStatus;

  @ApiProperty({ example: 4 })
  sessionsPerWeek!: number;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  studentId!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  gradeId!: string;

  @ApiProperty({ example: 'Kelas 7' })
  gradeName!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  levelId!: string;

  @ApiProperty({ example: 'SMP' })
  levelCode!: string;

  @ApiProperty({ example: 'Sekolah Menengah Pertama' })
  levelName!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  parentId!: string;

  @ApiProperty({ example: 'Siti Aminah' })
  parentName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  parentAvatarUrl!: string | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({
    example: '2026-01-01T00:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  reviewedAt!: string | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class RegistrationDetailDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({
    enum: ['PENDING', 'VERIFIED', 'REJECTED'],
    example: 'PENDING',
  })
  status!: RegistrationStatus;

  @ApiProperty({
    enum: ['PENDING_VERIFICATION', 'TUTOR_OFFERING', 'COMPLETED', 'REJECTED'],
    example: 'TUTOR_OFFERING',
  })
  workflowStatus!: RegistrationWorkflowStatus;

  @ApiProperty({ example: 4 })
  sessionsPerWeek!: number;

  @ApiProperty({ example: 'Data alamat belum lengkap', nullable: true })
  rejectionReason!: string | null;

  @ApiProperty({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    nullable: true,
  })
  reviewedBy!: string | null;

  @ApiProperty({
    example: '2026-01-01T00:00:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  reviewedAt!: string | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: string;

  @ApiProperty({ type: RegistrationParentDto })
  parent!: RegistrationParentDto;

  @ApiProperty({ type: RegistrationStudentDto })
  student!: RegistrationStudentDto;

  @ApiProperty({ type: [RegistrationScheduleSlotDto] })
  scheduleSlots!: RegistrationScheduleSlotDto[];
}

export class RegistrationListResponseDto {
  @ApiProperty({ type: [RegistrationSummaryDto] })
  data!: RegistrationSummaryDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
