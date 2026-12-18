import { ApiProperty } from '@nestjs/swagger';
import type { InvoiceStatus } from '../../../infrastructure/database/schema/index.js';

export class InvoiceListItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'INV/202601/0001' })
  invoiceNumber!: string;

  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  parentId!: string;

  @ApiProperty({ example: 'Siti Aminah' })
  parentName!: string;

  @ApiProperty({ example: 4 })
  sessionCount!: number;

  @ApiProperty({ example: 140000 })
  total!: number;

  @ApiProperty({ enum: ['ISSUED', 'PAID'], example: 'ISSUED' })
  status!: InvoiceStatus;

  @ApiProperty({ example: '2026-02-08', format: 'date' })
  dueDate!: string;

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

export class InvoiceListResponseDto {
  @ApiProperty({ type: [InvoiceListItemDto] })
  data!: InvoiceListItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}


export class InvoicePeriodSummaryDto {
  @ApiProperty({ example: '2026-01' })
  period!: string;

  @ApiProperty({ example: '2026-01-01', format: 'date' })
  periodStart!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  periodEnd!: string;

  @ApiProperty({ example: 4 })
  invoiceCount!: number;

  @ApiProperty({ example: 3 })
  paidCount!: number;

  @ApiProperty({ example: 1 })
  unpaidCount!: number;

  @ApiProperty({ example: 140000 })
  totalAmount!: number;

  @ApiProperty({ example: 105000 })
  paidAmount!: number;

  @ApiProperty({ example: 35000 })
  unpaidAmount!: number;
}

export class InvoicePeriodListResponseDto {
  @ApiProperty({ type: [InvoicePeriodSummaryDto] })
  data!: InvoicePeriodSummaryDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}

export class InvoiceItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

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
}

export class InvoiceStudentGroupDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  studentId!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: 4 })
  sessionCount!: number;

  @ApiProperty({ example: 140000 })
  total!: number;

  @ApiProperty({ type: [InvoiceItemDto] })
  items!: InvoiceItemDto[];
}

export class InvoiceDetailDto extends InvoiceListItemDto {
  @ApiProperty({ type: [InvoiceStudentGroupDto] })
  students!: InvoiceStudentGroupDto[];
}
