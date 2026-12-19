import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  LessonRequestType,
  LessonSessionStatus,
  UserRole,
} from '../../../infrastructure/database/schema/index.js';

export class DashboardWeekDto {
  @ApiProperty({ example: '2026-12-14', format: 'date' })
  start!: string;

  @ApiProperty({ example: '2026-12-20', format: 'date' })
  end!: string;
}

export class DashboardUnpaidInvoicesStatDto {
  @ApiProperty({ example: 3 })
  count!: number;

  @ApiProperty({ example: 450000 })
  total!: number;

  @ApiProperty({ example: 1 })
  overdueCount!: number;
}

export class DashboardUnpaidPayoutsStatDto {
  @ApiProperty({ example: 2 })
  count!: number;

  @ApiProperty({ example: 300000 })
  total!: number;
}

export class DashboardStatsDto {
  @ApiPropertyOptional({ example: 4 })
  registrationsPendingVerification?: number;

  @ApiPropertyOptional({ example: 2 })
  registrationsNeedingOffer?: number;

  @ApiPropertyOptional({ example: 3 })
  pendingOffers?: number;

  @ApiPropertyOptional({ example: 1 })
  pendingAdminRequests?: number;

  @ApiPropertyOptional({ example: 2 })
  pendingResponseRequests?: number;

  @ApiProperty({ example: 2 })
  todaySessionCount!: number;

  @ApiProperty({ example: 3 })
  unrecordedSessionCount!: number;

  @ApiPropertyOptional({ example: 2 })
  pendingAttendanceVerification?: number;

  @ApiPropertyOptional({ type: DashboardUnpaidInvoicesStatDto })
  unpaidInvoices?: DashboardUnpaidInvoicesStatDto;

  @ApiPropertyOptional({ type: DashboardUnpaidPayoutsStatDto })
  unpaidPayouts?: DashboardUnpaidPayoutsStatDto;
}

export class RegistrationTaskDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl?: string | null;

  @ApiProperty({ example: 'Siti Aminah' })
  parentName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  parentAvatarUrl?: string | null;

  @ApiProperty({ example: 'Kelas 7' })
  gradeName!: string;

  @ApiProperty({ example: '2026-12-18T08:00:00.000Z', format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({ example: 2 })
  unofferedSlotCount!: number;
}

export class OfferTaskDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  registrationId!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl?: string | null;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl?: string | null;

  @ApiProperty({ example: 3 })
  dayOfWeek!: number;

  @ApiProperty({ example: '16:00' })
  startTime!: string;

  @ApiProperty({ example: '17:30' })
  endTime!: string;

  @ApiProperty({ example: '2026-12-18T08:00:00.000Z', format: 'date-time' })
  createdAt!: string;
}

export class RequestTaskDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({
    enum: ['SCHEDULE_CHANGE', 'LEAVE', 'LEAVE_CHANGE', 'TERMINATION'],
    example: 'LEAVE',
  })
  type!: LessonRequestType;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl?: string | null;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl?: string | null;

  @ApiProperty({ example: 3 })
  dayOfWeek!: number;

  @ApiProperty({ example: '16:00' })
  startTime!: string;

  @ApiProperty({ example: '17:30' })
  endTime!: string;

  @ApiProperty({
    example: '2026-12-21',
    format: 'date',
    nullable: true,
  })
  effectiveFrom!: string | null;

  @ApiProperty({ example: '2026-12-18T08:00:00.000Z', format: 'date-time' })
  createdAt!: string;
}

export class UnrecordedSessionTaskDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  scheduleSlotId!: string;

  @ApiProperty({ example: '2026-12-18', format: 'date' })
  sessionDate!: string;

  @ApiProperty({ example: '16:00' })
  startTime!: string;

  @ApiProperty({ example: '17:30' })
  endTime!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl?: string | null;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl?: string | null;

  @ApiProperty({ type: [String], example: ['Matematika'] })
  subjectNames!: string[];
}

export class SessionTaskDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl?: string | null;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl?: string | null;

  @ApiProperty({ example: '2026-12-18', format: 'date' })
  sessionDate!: string;

  @ApiProperty({ example: '16:00' })
  startTime!: string;

  @ApiProperty({ example: '17:30', nullable: true })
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
}

export class TodaySessionItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  scheduleSlotId!: string;

  @ApiProperty({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    nullable: true,
  })
  sessionId!: string | null;

  @ApiProperty({
    enum: [
      'SCHEDULED',
      'PENDING_VERIFICATION',
      'COMPLETED',
      'ABSENT',
      'CANCELLED',
    ],
    nullable: true,
  })
  sessionStatus!: LessonSessionStatus | null;

  @ApiProperty({ example: '2026-12-18', format: 'date' })
  sessionDate!: string;

  @ApiProperty({ example: '16:00' })
  startTime!: string;

  @ApiProperty({ example: '17:30' })
  endTime!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl?: string | null;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl?: string | null;

  @ApiProperty({ type: [String], example: ['Matematika'] })
  subjectNames!: string[];
}

export class InvoiceTaskDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'INV-2026-12-0001' })
  invoiceNumber!: string;

  @ApiProperty({ example: 'Siti Aminah' })
  parentName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  parentAvatarUrl?: string | null;

  @ApiProperty({ example: '2026-12' })
  period!: string;

  @ApiProperty({ example: 450000 })
  total!: number;

  @ApiProperty({ example: '2026-12-31', format: 'date' })
  dueDate!: string;
}

export class PayoutTaskDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl?: string | null;

  @ApiProperty({ example: '2026-12' })
  period!: string;

  @ApiProperty({ example: 300000 })
  total!: number;

  @ApiProperty({ example: '2026-12-18T08:00:00.000Z', format: 'date-time' })
  issuedAt!: string;
}

export class DashboardUrgentDto {
  @ApiProperty({ type: [RegistrationTaskDto] })
  registrationsPendingVerification!: RegistrationTaskDto[];

  @ApiProperty({ type: [RegistrationTaskDto] })
  registrationsNeedingOffer!: RegistrationTaskDto[];

  @ApiProperty({ type: [OfferTaskDto] })
  pendingOffers!: OfferTaskDto[];

  @ApiProperty({ type: [RequestTaskDto] })
  pendingAdminRequests!: RequestTaskDto[];

  @ApiProperty({ type: [RequestTaskDto] })
  pendingResponseRequests!: RequestTaskDto[];

  @ApiProperty({ type: [UnrecordedSessionTaskDto] })
  unrecordedSessions!: UnrecordedSessionTaskDto[];

  @ApiProperty({ type: [SessionTaskDto] })
  pendingVerificationSessions!: SessionTaskDto[];

  @ApiProperty({ type: [InvoiceTaskDto] })
  unpaidInvoices!: InvoiceTaskDto[];

  @ApiProperty({ type: [PayoutTaskDto] })
  unpaidPayouts!: PayoutTaskDto[];
}

export class DashboardSummaryDto {
  @ApiProperty({ example: '2026-12-18T08:00:00.000Z', format: 'date-time' })
  generatedAt!: string;

  @ApiProperty({ enum: ['ADMIN', 'TUTOR', 'PARENT'], example: 'ADMIN' })
  role!: UserRole;

  @ApiProperty({ example: '2026-12-18', format: 'date' })
  today!: string;

  @ApiProperty({ type: DashboardWeekDto })
  week!: DashboardWeekDto;

  @ApiProperty({ type: DashboardStatsDto })
  stats!: DashboardStatsDto;

  @ApiProperty({ type: DashboardUrgentDto })
  urgent!: DashboardUrgentDto;

  @ApiProperty({ type: [TodaySessionItemDto] })
  todaySessions!: TodaySessionItemDto[];
}
