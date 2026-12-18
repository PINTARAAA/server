import { createHash } from 'node:crypto';
import {
  buildPaymentOrderId,
  mapMidtransTransactionStatus,
  midtransAmountMatches,
  parseMidtransTimestamp,
  verifyMidtransSignature,
} from './midtrans.util.js';

describe('midtrans util', () => {
  it('verifies valid signatures and rejects invalid ones', () => {
    const serverKey = 'server-key';
    const payload = {
      order_id: 'INV-202601-0001',
      status_code: '200',
      gross_amount: '140000.00',
    };
    const signature_key = createHash('sha512')
      .update(`${payload.order_id}${payload.status_code}${payload.gross_amount}${serverKey}`)
      .digest('hex');
    expect(verifyMidtransSignature({ ...payload, signature_key }, serverKey)).toBe(true);
    expect(verifyMidtransSignature({ ...payload, signature_key: 'bad' }, serverKey)).toBe(false);
    expect(verifyMidtransSignature({ ...payload, signature_key }, '')).toBe(false);
  });

  it('maps Midtrans statuses including capture fraud status', () => {
    expect(mapMidtransTransactionStatus('settlement')).toBe('SETTLED');
    expect(mapMidtransTransactionStatus('capture', 'accept')).toBe('SETTLED');
    expect(mapMidtransTransactionStatus('capture', 'challenge')).toBe('PENDING_REVIEW');
    expect(mapMidtransTransactionStatus('capture', 'deny')).toBe('DENIED');
    expect(mapMidtransTransactionStatus('pending')).toBe('PENDING');
    expect(mapMidtransTransactionStatus('expire')).toBe('EXPIRED');
    expect(mapMidtransTransactionStatus('refund')).toBe('REFUNDED');
    expect(mapMidtransTransactionStatus('unknown')).toBeNull();
  });

  it('matches decimal gross amounts against integer expected totals', () => {
    expect(midtransAmountMatches('140000.00', 140000)).toBe(true);
    expect(midtransAmountMatches('140000.50', 140000)).toBe(false);
    expect(midtransAmountMatches('abc', 140000)).toBe(false);
    expect(midtransAmountMatches(undefined, 140000)).toBe(false);
  });

  it('builds sanitized order ids with attempt suffix and length limit', () => {
    expect(buildPaymentOrderId('INV/202601/0001', 1)).toBe('INV-202601-0001');
    expect(buildPaymentOrderId('INV/202601/0001', 2)).toBe('INV-202601-0001-2');
    expect(buildPaymentOrderId('A'.repeat(80), 3).length).toBe(64);
    expect(buildPaymentOrderId('A'.repeat(80), 3).endsWith('-3')).toBe(true);
  });

  it('parses Midtrans local timestamps as GMT+7', () => {
    expect(parseMidtransTimestamp('2026-02-03 10:15:00')?.toISOString()).toBe(
      '2026-02-03T03:15:00.000Z',
    );
    expect(parseMidtransTimestamp('2026-02-03T03:15:00.000Z')?.toISOString()).toBe(
      '2026-02-03T03:15:00.000Z',
    );
    expect(parseMidtransTimestamp('invalid')).toBeNull();
    expect(parseMidtransTimestamp(null)).toBeNull();
  });
});
