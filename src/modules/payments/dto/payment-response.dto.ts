import { ApiProperty } from '@nestjs/swagger';
import type {
  PaymentProvider,
  PaymentTransactionStatus,
} from '../../../infrastructure/database/schema/index.js';

export class InvoicePaymentDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ enum: ['MIDTRANS'], example: 'MIDTRANS' })
  provider!: PaymentProvider;

  @ApiProperty({ example: 'INV-202601-0001' })
  orderId!: string;

  @ApiProperty({
    enum: [
      'PENDING',
      'PENDING_REVIEW',
      'SETTLED',
      'EXPIRED',
      'CANCELLED',
      'DENIED',
      'FAILED',
      'REFUNDED',
    ],
    example: 'PENDING',
  })
  status!: PaymentTransactionStatus;

  @ApiProperty({ example: 140000 })
  amount!: number;

  @ApiProperty({ example: 'qris', nullable: true, type: String })
  paymentType!: string | null;

  @ApiProperty({ example: null, nullable: true, type: String })
  transactionId!: string | null;

  @ApiProperty({ example: null, nullable: true, type: String })
  redirectUrl!: string | null;

  @ApiProperty({
    example: '2026-02-02T00:00:00.000Z',
    format: 'date-time',
    nullable: true,
    type: String,
  })
  expiresAt!: string | null;

  @ApiProperty({
    example: null,
    format: 'date-time',
    nullable: true,
    type: String,
  })
  settledAt!: string | null;

  @ApiProperty({ example: '2026-02-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;
}

export class InvoicePaymentInitDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  paymentId!: string;

  @ApiProperty({ example: 'INV-202601-0001' })
  orderId!: string;

  @ApiProperty({ example: 'snap-token' })
  token!: string;

  @ApiProperty({
    example: 'https://app.sandbox.midtrans.com/snap/v2/vtweb/abc',
  })
  redirectUrl!: string;
}
