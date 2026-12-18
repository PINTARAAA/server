import { createHash, timingSafeEqual } from 'node:crypto';
import type { PaymentTransactionStatus } from '../../infrastructure/database/schema/index.js';

export interface MidtransSignaturePayload {
  order_id: string;
  status_code: string;
  gross_amount: string;
  signature_key: string;
}

export function verifyMidtransSignature(
  payload: MidtransSignaturePayload,
  serverKey: string,
): boolean {
  if (!serverKey) return false;
  const expected = createHash('sha512')
    .update(
      `${payload.order_id}${payload.status_code}${payload.gross_amount}${serverKey}`,
    )
    .digest('hex');
  const actualBuffer = Buffer.from(payload.signature_key, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  if (actualBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(actualBuffer, expectedBuffer);
}

export function mapMidtransTransactionStatus(
  transactionStatus: string,
  fraudStatus?: string | null,
): PaymentTransactionStatus | null {
  switch (transactionStatus) {
    case 'capture':
      if (fraudStatus === 'challenge') return 'PENDING_REVIEW';
      if (fraudStatus === 'deny') return 'DENIED';
      return 'SETTLED';
    case 'settlement':
      return 'SETTLED';
    case 'pending':
      return 'PENDING';
    case 'deny':
      return 'DENIED';
    case 'cancel':
      return 'CANCELLED';
    case 'expire':
      return 'EXPIRED';
    case 'failure':
      return 'FAILED';
    case 'refund':
    case 'partial_refund':
      return 'REFUNDED';
    default:
      return null;
  }
}

export function midtransAmountMatches(
  raw: string | undefined | null,
  expected: number,
): boolean {
  if (!raw || !/^\d+(\.\d+)?$/.test(raw.trim())) return false;
  const value = Number(raw);
  if (!Number.isFinite(value)) return false;
  return Math.abs(value - expected) < 0.005;
}

export function buildPaymentOrderId(
  invoiceNumber: string,
  attempt: number,
): string {
  const base = invoiceNumber
    .replace(/[^A-Za-z0-9._~-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const suffix = attempt > 1 ? `-${attempt}` : '';
  const maxBaseLength = 64 - suffix.length;
  return `${base.slice(0, maxBaseLength)}${suffix}`;
}

export function parseMidtransTimestamp(
  value: string | undefined | null,
): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const localMatch = /^(\d{4}-\d{2}-\d{2})[ ](\d{2}:\d{2}:\d{2})$/.exec(trimmed);
  if (localMatch) {
    const parsed = new Date(`${localMatch[1]}T${localMatch[2]}+07:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
