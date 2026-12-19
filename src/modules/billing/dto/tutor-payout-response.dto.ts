import { ApiProperty } from '@nestjs/swagger';
import type { TutorPayoutStatus } from '../../../infrastructure/database/schema/index.js';

export class TutorPayoutListItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  tutorId!: string;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl!: string | null;

  @ApiProperty({ example: 4 })
  sessionCount!: number;

  @ApiProperty({ example: 100000 })
  total!: number;

  @ApiProperty({ enum: ['ISSUED', 'PAID'], example: 'ISSUED' })
  status!: TutorPayoutStatus;

  @ApiProperty({ example: '2026-02-01T00:00:00.000Z', format: 'date-time' })
  issuedAt!: string;

  @ApiProperty({
    example: null,
    format: 'date-time',
    nullable: true,
    type: String,
  })
  paidAt!: string | null;
}

export class TutorPayoutListResponseDto {
  @ApiProperty({ type: [TutorPayoutListItemDto] })
  data!: TutorPayoutListItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}


export class TutorPayoutPeriodSummaryDto {
  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: 4 })
  payoutCount!: number;

  @ApiProperty({ example: 3 })
  paidCount!: number;

  @ApiProperty({ example: 1 })
  unpaidCount!: number;

  @ApiProperty({ example: 100000 })
  totalAmount!: number;

  @ApiProperty({ example: 75000 })
  paidAmount!: number;

  @ApiProperty({ example: 25000 })
  unpaidAmount!: number;
}

export class TutorPayoutPeriodListResponseDto {
  @ApiProperty({ type: [TutorPayoutPeriodSummaryDto] })
  data!: TutorPayoutPeriodSummaryDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}

export class TutorPayoutItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  sessionId!: string;

  @ApiProperty({ example: '2026-01-10', format: 'date' })
  sessionDate!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: 25000 })
  amount!: number;
}

export class TutorPayoutDetailDto extends TutorPayoutListItemDto {
  @ApiProperty({ type: [TutorPayoutItemDto] })
  items!: TutorPayoutItemDto[];
}
