import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { invoices } from '../../infrastructure/database/schema/index.js';
import { InvoicesService } from './services/invoices.service.js';

const parentUser: AuthUser = {
  id: 'parent-1',
  role: 'PARENT',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

const now = new Date('2026-02-01T00:00:00.000Z');

function invoiceRow(overrides?: Record<string, unknown>) {
  return {
    id: 'invoice-1',
    billingRunId: 'run-1',
    parentId: 'parent-1',
    invoiceNumber: 'INV/202601/0001',
    period: '2026-01',
    periodStart: '2026-01-01',
    periodEnd: '2026-01-31',
    total: 35000,
    status: 'ISSUED',
    dueDate: '2026-02-08',
    issuedAt: now,
    paidAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function invoiceItemRow(overrides?: Record<string, unknown>) {
  return {
    id: 'item-1',
    invoiceId: 'invoice-1',
    sessionId: 'session-1',
    studentId: 'student-1',
    studentName: 'Budi',
    sessionDate: '2026-01-10',
    subjectNames: 'Matematika, Fisika',
    durationMinutes: 90,
    amount: 35000,
    tutorFee: 25000,
    createdAt: now,
    ...overrides,
  };
}

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    innerJoin: vi.fn(),
    leftJoin: vi.fn(),
    where: vi.fn(),
    groupBy: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
  };
  for (const method of [
    'from',
    'innerJoin',
    'leftJoin',
    'where',
    'groupBy',
    'orderBy',
    'limit',
    'offset',
  ]) {
    chain[method].mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function createSelectMock(results: unknown[][]) {
  const chains = results.map((result) => createSelectChain(result));
  let index = 0;
  const select = vi.fn(() => {
    const chain = chains[index];
    index += 1;
    if (!chain) {
      throw new Error(`Unexpected select call #${index}`);
    }
    return chain;
  });
  return { select };
}

function createUpdateMock() {
  const calls: Array<{ table: unknown; values: any }> = [];
  const update = vi.fn((table: unknown) => {
    const chain: any = {};
    chain.set = vi.fn((values: unknown) => {
      calls.push({ table, values });
      return chain;
    });
    chain.where = vi.fn(() => chain);
    chain.returning = vi.fn(() => chain);
    Object.defineProperty(chain, 'then', {
      value: (
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve([{ id: 'invoice-1' }]).then(resolve, reject),
    });
    return chain;
  });
  return { update, calls };
}

function buildService(selectResults: unknown[][]) {
  const select = createSelectMock(selectResults);
  const update = createUpdateMock();
  const db = { select: select.select, update: update.update };
  const paymentsService = {
    expireActiveTransactions: vi.fn().mockResolvedValue(undefined),
    notifyInvoicePaid: vi.fn().mockResolvedValue(undefined),
  };
  const service = new InvoicesService(
    db as unknown as DrizzleDB,
    paymentsService as any,
  );
  return { service, update, paymentsService };
}

describe('InvoicesService', () => {
  it('lists invoice period summaries with paid and unpaid totals', async () => {
    const { service } = buildService([
      [
        {
          period: '2026-01',
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
          invoiceCount: 4,
          paidCount: 3,
          unpaidCount: 1,
          totalAmount: 140000,
          paidAmount: 105000,
          unpaidAmount: 35000,
        },
      ],
      [{ total: 1 }],
    ]);

    const result = await service.findPeriods({ page: 1, limit: 20 });

    expect(result.total).toBe(1);
    expect(result.data).toEqual([
      {
        period: '2026-01',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        invoiceCount: 4,
        paidCount: 3,
        unpaidCount: 1,
        totalAmount: 140000,
        paidAmount: 105000,
        unpaidAmount: 35000,
      },
    ]);
  });

  it('returns invoice detail grouped per student and splits subjects', async () => {
    const { service } = buildService([
      [{ invoice: invoiceRow(), parentName: 'Ibu Ani' }],
      [invoiceItemRow(), invoiceItemRow({ id: 'item-2', subjectNames: 'Biologi' })],
      [],
      [{ id: 'student-1', avatarKey: null, updatedAt: now }],
    ]);

    const detail = await service.findOne('invoice-1');

    expect(detail.invoiceNumber).toBe('INV/202601/0001');
    expect(detail.parentName).toBe('Ibu Ani');
    expect(detail.sessionCount).toBe(2);
    expect(detail.students).toHaveLength(1);
    expect(detail.students[0].total).toBe(70000);
    expect(detail.students[0].items[0].subjectNames).toEqual([
      'Matematika',
      'Fisika',
    ]);
    expect(detail.students[0].items[1].subjectNames).toEqual(['Biologi']);
  });

  it('forbids a parent from viewing another parent invoice', async () => {
    const { service } = buildService([
      [{ invoice: invoiceRow(), parentName: 'Ibu Ani' }],
      [],
      [],
    ]);

    await expect(
      service.findOneForParent({ ...parentUser, id: 'parent-2' }, 'invoice-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows a parent to view their own invoice', async () => {
    const { service } = buildService([
      [{ invoice: invoiceRow(), parentName: 'Ibu Ani' }],
      [],
      [],
    ]);

    const detail = await service.findOneForParent(parentUser, 'invoice-1');
    expect(detail.id).toBe('invoice-1');
  });

  it('marks an issued invoice as paid', async () => {
    const paidAt = new Date('2026-02-03T00:00:00.000Z');
    const { service, update } = buildService([
      [{ id: 'invoice-1', status: 'ISSUED' }],
      [
        {
          invoice: invoiceRow({ status: 'PAID', paidAt }),
          parentName: 'Ibu Ani',
        },
      ],
      [],
      [],
    ]);

    const detail = await service.markPaid('invoice-1');

    expect(update.calls).toHaveLength(1);
    expect(update.calls[0].table).toBe(invoices);
    expect(update.calls[0].values).toMatchObject({ status: 'PAID' });
    expect(update.calls[0].values.paidAt).toBeInstanceOf(Date);
    expect(detail.status).toBe('PAID');
    expect(detail.paidAt).toBe(paidAt.toISOString());
  });

  it('is idempotent when marking an already paid invoice', async () => {
    const paidAt = new Date('2026-02-03T00:00:00.000Z');
    const { service, update } = buildService([
      [{ id: 'invoice-1', status: 'PAID' }],
      [
        {
          invoice: invoiceRow({ status: 'PAID', paidAt }),
          parentName: 'Ibu Ani',
        },
      ],
      [],
      [],
    ]);

    const detail = await service.markPaid('invoice-1');

    expect(update.update).not.toHaveBeenCalled();
    expect(detail.status).toBe('PAID');
  });
});
