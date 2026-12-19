import { ApiProperty } from '@nestjs/swagger';

export class PayoutPreviewSessionDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  sessionId!: string;

  @ApiProperty({ example: '2026-01-10', format: 'date' })
  sessionDate!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl?: string | null;

  @ApiProperty({ example: 25000 })
  amount!: number;

  @ApiProperty({
    example: false,
    description: 'True jika tanggal sesi di luar periode (sesi susulan)',
  })
  isOutsidePeriod!: boolean;
}

export class PayoutPreviewTutorDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  tutorId!: string;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl?: string | null;

  @ApiProperty({ example: 4 })
  sessionCount!: number;

  @ApiProperty({ example: 100000 })
  totalAmount!: number;

  @ApiProperty({ type: [PayoutPreviewSessionDto] })
  sessions!: PayoutPreviewSessionDto[];
}

export class PayoutPreviewResponseDto {
  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: 4 })
  totalSessions!: number;

  @ApiProperty({ example: 100000 })
  totalAmount!: number;

  @ApiProperty({ type: [PayoutPreviewTutorDto] })
  tutors!: PayoutPreviewTutorDto[];
}


export class PayoutSummaryDto {
  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: 4 })
  totalSessions!: number;

  @ApiProperty({ example: 2 })
  tutorCount!: number;

  @ApiProperty({ example: 100000 })
  totalAmount!: number;

  @ApiProperty({
    example: 3,
    description: 'Jumlah invoice wali murid yang sudah lunas pada periode ini',
  })
  paidInvoiceCount!: number;

  @ApiProperty({
    example: 2,
    description: 'Jumlah invoice wali murid yang belum lunas pada periode ini',
  })
  unpaidInvoiceCount!: number;
}

export class PayoutRunResponseDto {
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

  @ApiProperty({ example: 4 })
  sessionCount!: number;

  @ApiProperty({ example: 2 })
  payoutCount!: number;

  @ApiProperty({ example: 100000 })
  totalPayout!: number;
}

export class PayoutRunSummaryDto {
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

  @ApiProperty({ example: 2 })
  payoutCount!: number;

  @ApiProperty({ example: 100000 })
  totalPayout!: number;
}

export class PayoutRunListResponseDto {
  @ApiProperty({ type: [PayoutRunSummaryDto] })
  data!: PayoutRunSummaryDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
