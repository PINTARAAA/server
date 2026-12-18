import { createHash } from 'node:crypto';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PaymentsService } from './payments.service.js';
import { invoices, paymentTransactions } from '../../infrastructure/database/schema/index.js';

const now = new Date('2026-02-01T00:00:00.000Z');
const config = {
  serverKey: 'server-key',
  snapBaseUrl: '',
  apiBaseUrl: '',
  frontendOrigin: 'http://localhost:5173',
  isProduction: false,
};

function makePayload(overrides: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = {
    order_id: 'INV-202601-0001',
    status_code: '200',
    gross_amount: '140000.00',
    transaction_status: 'settlement',
    fraud_status: 'accept',
    payment_type: 'qris',
    transaction_id: 'tx-1',
    settlement_time: '2026-02-03 10:15:00',
    ...overrides,
  };
  const signature = createHash('sha512')
    .update(
      `${String(base.order_id)}${String(base.status_code)}${String(base.gross_amount)}server-key`,
    )
    .digest('hex');
  const signatureKey =
    typeof overrides.signature_key === 'string' ? overrides.signature_key : signature;
  return { ...base, signature_key: signatureKey };
}

const txRow = {
  id: 'pay-1',
  invoiceId: 'invoice-1',
  orderId: 'INV-202601-0001',
  provider: 'MIDTRANS',
  snapToken: 'snap-token',
  redirectUrl: 'https://snap.test/redirect',
  amount: 140000,
  status: 'PENDING',
  paymentType: null,
  transactionId: null,
  fraudStatus: null,
  rawPayload: {},
  expiresAt: new Date(now.getTime() + 60_000),
  settledAt: null,
  createdAt: now,
  updatedAt: now,
};

const issuedInvoice = {
  id: 'invoice-1',
  parentId: 'parent-1',
  invoiceNumber: 'INV/202601/0001',
  period: '2026-01',
  periodStart: '2026-01-01',
  periodEnd: '2026-01-31',
  total: 140000,
  status: 'ISSUED',
  dueDate: '2026-02-08',
  issuedAt: now,
  paidAt: null,
  paymentMethod: null,
  paymentProvider: null,
  paidBy: null,
  createdAt: now,
  updatedAt: now,
};

function createDbMock(params: {
  selectResults: unknown[][];
  updateCalls: Array<{ table: unknown; values: Record<string, unknown> }>;
}) {
  const { selectResults, updateCalls } = params;
  let selectIndex = 0;
  const select = vi.fn(() => {
    const result = selectResults[selectIndex++];
    if (!result) throw new Error(`Unexpected select call #${selectIndex}`);
    const chain: any = {};
    for (const method of ['from', 'innerJoin', 'where', 'limit', 'for', 'orderBy']) {
      chain[method] = vi.fn(() => chain);
    }
    Object.defineProperty(chain, 'then', {
      value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    });
    return chain;
  });
  const update = vi.fn((table: unknown) => {
    const chain: any = {};
    chain.set = vi.fn((values: Record<string, unknown>) => {
      updateCalls.push({ table, values });
      return chain;
    });
    chain.where = vi.fn(() => chain);
    chain.returning = vi.fn(() => chain);
    Object.defineProperty(chain, 'then', {
      value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
        Promise.resolve([{ id: 'pay-1' }]).then(resolve, reject),
    });
    return chain;
  });
  const db = {
    select,
    update,
    transaction: vi.fn(async (cb: (tx: any) => Promise<unknown>) =>
      cb({ select, update }),
    ),
  };
  return db;
}

function buildService(params: {
  selectResults: unknown[][];
  statusResponse?: Record<string, unknown>;
}) {
  const updateCalls: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  const db = createDbMock({
    selectResults: params.selectResults,
    updateCalls,
  });
  const midtransClient = {
    getTransactionStatus: vi.fn().mockResolvedValue(
      params.statusResponse ?? {
        order_id: 'INV-202601-0001',
        gross_amount: '140000.00',
        transaction_status: 'settlement',
        fraud_status: 'accept',
        payment_type: 'qris',
        transaction_id: 'tx-1',
        settlement_time: '2026-02-03 10:15:00',
      },
    ),
    expireTransaction: vi.fn().mockResolvedValue(undefined),
  };
  const notificationsService = {
    notify: vi.fn().mockResolvedValue({ created: 1, failed: false }),
  };
  const service = new PaymentsService(
    db as any,
    config,
    midtransClient as any,
    notificationsService as any,
  );
  return { service, db, updateCalls, midtransClient, notificationsService };
}

describe('PaymentsService', () => {
  it('rejects invalid webhook signature', async () => {
    const { service } = buildService({ selectResults: [] });
    await expect(
      service.handleMidtransNotification(makePayload({ signature_key: 'invalid' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects webhook when gross amount does not match transaction', async () => {
    const { service } = buildService({ selectResults: [[txRow]] });
    await expect(
      service.handleMidtransNotification(makePayload({ gross_amount: '1000.00' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('marks invoice PAID on verified settlement and notifies parent', async () => {
    const paidAt = now;
    const paidInvoice = {
      ...issuedInvoice,
      status: 'PAID',
      paidAt,
      paymentMethod: 'PAYMENT_GATEWAY',
      paymentProvider: 'MIDTRANS',
    };
    const { service, updateCalls, notificationsService } = buildService({
      selectResults: [
        [txRow],
        [txRow],
        [issuedInvoice],
        [{ invoice: paidInvoice, parentName: 'Ibu Ani', parentEmail: 'ani@example.com', parentPhone: '081234567890' }],
      ],
    });

    await service.handleMidtransNotification(makePayload());

    expect(
      updateCalls.some(
        (call) =>
          call.table === paymentTransactions && call.values.status === 'SETTLED',
      ),
    ).toBe(true);
    const invoiceUpdate = updateCalls.find(
      (call) =>
        call.table === invoices &&
        call.values.status === 'PAID' &&
        call.values.paymentMethod === 'PAYMENT_GATEWAY',
    );
    expect(invoiceUpdate).toBeDefined();
    expect(invoiceUpdate?.values.paidAt).toBeInstanceOf(Date);
    expect(notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'INVOICE_PAID', entityId: 'invoice-1' }),
    );
  });

  it('does not overwrite an already PAID invoice on late settlement', async () => {
    const paidInvoice = {
      ...issuedInvoice,
      status: 'PAID',
      paidAt: now,
      paymentMethod: 'CASH',
    };
    const { service, updateCalls, notificationsService } = buildService({
      selectResults: [
        [txRow],
        [txRow],
        [paidInvoice],
      ],
    });

    await service.handleMidtransNotification(makePayload());

    expect(
      updateCalls.some((call) => call.table === invoices && call.values.status === 'PAID'),
    ).toBe(false);
    expect(notificationsService.notify).not.toHaveBeenCalled();
  });

  it('syncs settlement from Midtrans status API and marks invoice PAID', async () => {
    const paidAt = now;
    const paidInvoice = {
      ...issuedInvoice,
      status: 'PAID',
      paidAt,
      paymentMethod: 'PAYMENT_GATEWAY',
      paymentProvider: 'MIDTRANS',
    };
    const { service, updateCalls, midtransClient, notificationsService } =
      buildService({
        selectResults: [
          [issuedInvoice],
          [txRow],
          [txRow],
          [issuedInvoice],
          [{ invoice: paidInvoice, parentName: 'Ibu Ani', parentEmail: 'ani@example.com', parentPhone: '081234567890' }],
        ],
      });

    await service.syncPaymentForAdmin('invoice-1', 'INV-202601-0001');

    expect(midtransClient.getTransactionStatus).toHaveBeenCalledWith(
      'INV-202601-0001',
    );
    expect(
      updateCalls.some(
        (call) =>
          call.table === invoices &&
          call.values.status === 'PAID' &&
          call.values.paymentMethod === 'PAYMENT_GATEWAY',
      ),
    ).toBe(true);
    expect(notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'INVOICE_PAID', entityId: 'invoice-1' }),
    );
  });

  it('forbids parent from syncing another parent invoice', async () => {
    const { service, midtransClient } = buildService({
      selectResults: [[{ ...issuedInvoice, parentId: 'parent-2' }]],
    });
    const parent = {
      id: 'parent-1',
      role: 'PARENT' as const,
      status: 'ACTIVE' as const,
      familyId: 'fam-1',
      tokenVersion: 0,
    };

    await expect(
      service.syncPaymentForParent(parent, 'invoice-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(midtransClient.getTransactionStatus).not.toHaveBeenCalled();
  });

  it('skips Midtrans call when invoice and transaction are already settled', async () => {
    const paidInvoice = {
      ...issuedInvoice,
      status: 'PAID',
      paidAt: now,
      paymentMethod: 'PAYMENT_GATEWAY',
    };
    const settledTx = { ...txRow, status: 'SETTLED', settledAt: now };
    const { service, midtransClient, notificationsService } = buildService({
      selectResults: [[paidInvoice], [settledTx]],
    });

    await service.syncPaymentForAdmin('invoice-1');

    expect(midtransClient.getTransactionStatus).not.toHaveBeenCalled();
    expect(notificationsService.notify).not.toHaveBeenCalled();
  });

  it('rejects sync when provider gross amount is mismatched', async () => {
    const { service } = buildService({
      selectResults: [[issuedInvoice], [txRow]],
      statusResponse: {
        order_id: 'INV-202601-0001',
        gross_amount: '1000.00',
        transaction_status: 'settlement',
        fraud_status: 'accept',
      },
    });

    await expect(service.syncPaymentForAdmin('invoice-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('expires active gateway transactions when admin marks cash paid', async () => {
    const { service, updateCalls, midtransClient } = buildService({
      selectResults: [[txRow]],
    });

    await service.expireActiveTransactions('invoice-1');

    expect(midtransClient.expireTransaction).toHaveBeenCalledWith('INV-202601-0001');
    expect(
      updateCalls.some(
        (call) =>
          call.table === paymentTransactions && call.values.status === 'CANCELLED',
      ),
    ).toBe(true);
  });
});
