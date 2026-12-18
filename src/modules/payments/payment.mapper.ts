import type { paymentTransactions } from '../../infrastructure/database/schema/index.js';
import type { InvoicePaymentDto } from './dto/payment-response.dto.js';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toInvoicePaymentDto(
  row: typeof paymentTransactions.$inferSelect,
): InvoicePaymentDto {
  return {
    id: row.id,
    provider: row.provider,
    orderId: row.orderId,
    status: row.status,
    amount: row.amount,
    paymentType: row.paymentType,
    transactionId: row.transactionId,
    redirectUrl: row.redirectUrl,
    expiresAt: row.expiresAt ? toIso(row.expiresAt) : null,
    settledAt: row.settledAt ? toIso(row.settledAt) : null,
    createdAt: toIso(row.createdAt),
  };
}
