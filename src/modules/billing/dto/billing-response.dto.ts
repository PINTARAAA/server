import { ApiProperty } from '@nestjs/swagger';

export class BillingPreviewSessionDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  sessionId!: string;

  @ApiProperty({ example: '2026-01-10', format: 'date' })
  sessionDate!: string;

  @ApiProperty({ example: ['Matematika', 'Fisika'] })
  subjectNames!: string[];

  @ApiProperty({ example: 90 })
  durationMinutes!: number;

  @ApiProperty({ example: 35000 })
  amount!: number;

  @ApiProperty({
    example: false,
    description: 'True jika tanggal sesi di luar periode (sesi susulan)',
  })
  isOutsidePeriod!: boolean;
}

export class BillingPreviewStudentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  studentId!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl?: string | null;

  @ApiProperty({ example: 4 })
  sessionCount!: number;

  @ApiProperty({ example: 140000 })
  totalAmount!: number;

  @ApiProperty({ type: [BillingPreviewSessionDto] })
  sessions!: BillingPreviewSessionDto[];
}

export class BillingPreviewParentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  parentId!: string;

  @ApiProperty({ example: 'Siti Aminah' })
  parentName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  parentAvatarUrl?: string | null;

  @ApiProperty({ example: 4 })
  sessionCount!: number;

  @ApiProperty({ example: 140000 })
  totalAmount!: number;

  @ApiProperty({ type: [BillingPreviewStudentDto] })
  students!: BillingPreviewStudentDto[];
}

export class BillingPreviewResponseDto {
  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: 4 })
  totalSessions!: number;

  @ApiProperty({ example: 140000 })
  totalAmount!: number;

  @ApiProperty({ type: [BillingPreviewParentDto] })
  parents!: BillingPreviewParentDto[];
}


export class BillingSummaryDto {
  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: 4 })
  totalSessions!: number;

  @ApiProperty({ example: 2 })
  parentCount!: number;

  @ApiProperty({ example: 140000 })
  totalAmount!: number;

  @ApiProperty({
    example: 3,
    description: 'Sesi terjadwal yang belum terlaksana pada periode ini',
  })
  scheduledSessions!: number;

  @ApiProperty({
    example: 2,
    description: 'Absensi yang belum divalidasi pada periode ini',
  })
  pendingVerificationSessions!: number;
}

export class BillingRunResponseDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  generatedBy!: string;

  @ApiProperty({ example: '2026-02-01T00:00:00.000Z', format: 'date-time' })
  generatedAt!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  dueDate!: string;

  @ApiProperty({ example: 4 })
  sessionCount!: number;

  @ApiProperty({ example: 1 })
  invoiceCount!: number;

  @ApiProperty({ example: 140000 })
  totalBilled!: number;
}

export class BillingRunSummaryDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  generatedBy!: string;

  @ApiProperty({ example: 'Admin' })
  generatedByName!: string;

  @ApiProperty({ example: '2026-02-01T00:00:00.000Z', format: 'date-time' })
  generatedAt!: string;

  @ApiProperty({ example: 1 })
  invoiceCount!: number;

  @ApiProperty({ example: 140000 })
  totalBilled!: number;
}

export class BillingRunListResponseDto {
  @ApiProperty({ type: [BillingRunSummaryDto] })
  data!: BillingRunSummaryDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
