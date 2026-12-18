import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SyncInvoicePaymentDto {
  @ApiPropertyOptional({
    example: 'INV-202601-0001',
    description: 'Order ID transaksi Midtrans; default transaksi terakhir invoice',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  orderId?: string;
}
