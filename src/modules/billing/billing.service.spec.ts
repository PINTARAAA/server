import { BadRequestException } from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { billingRuns, invoiceItems, invoices } from '../../infrastructure/database/schema/index.js';
import { BillingService } from './services/billing.service.js';

const adminUser: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

const sessionRows = [
  {
    sessionId: 'session-a',
    sessionDate: '2026-01-10',
    pricePerSession: 35000,
    tutorFee: 25000,
    sessionDurationMinutes: 90,
    studentId: 'student-1',
    studentName: 'Budi',
    parentId: 'parent-1',
    parentName: 'Ibu Ani',
    parentEmail: 'ibu.ani@example.com',
    parentPhone: '081111111111',
    tutorId: 'tutor-1',
    tutorName: 'Tutor Satu',
  },
  {
    sessionId: 'session-b',
    sessionDate: '2025-12-28',
    pricePerSession: 40000,
    tutorFee: 30000,
    sessionDurationMinutes: 90,
    studentId: 'student-1',
    studentName: 'Budi',
    parentId: 'parent-1',
    parentName: 'Ibu Ani',
    parentEmail: 'ibu.ani@example.com',
    parentPhone: '081111111111',
    tutorId: 'tutor-1',
    tutorName: 'Tutor Satu',
  },
  {
    sessionId: 'session-c',
    sessionDate: '2026-01-15',
    pricePerSession: 35000,
    tutorFee: 25000,
    sessionDurationMinutes: 90,
    studentId: 'student-3',
    studentName: 'Dewi',
    parentId: 'parent-2',
    parentName: 'Bapak Budi',
    parentEmail: 'bapak.budi@example.com',
    parentPhone: '082222222222',
    tutorId: 'tutor-2',
    tutorName: 'Tutor Dua',
  },
];

const subjectRows = [
  { sessionId: 'session-a', name: 'Matematika' },
  { sessionId: 'session-b', name: 'Fisika' },
  { sessionId: 'session-c', name: 'Biologi' },
  { sessionId: 'session-c', name: 'Matematika' },
];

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
  return { select, chains };
}

function createInsertMock(results: unknown[][]) {
  const calls: Array<{ table: unknown; values: any }> = [];
  let index = 0;
  const insert = vi.fn((table: unknown) => {
    const result = results[index] ?? [];
    index += 1;
    const chain: any = {};
    chain.values = vi.fn((values: unknown) => {
      calls.push({ table, values });
      return chain;
    });
    chain.returning = vi.fn(() => chain);
    Object.defineProperty(chain, 'then', {
      value: (
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve(result).then(resolve, reject),
    });
    return chain;
  });
  return { insert, calls };
}

function buildService(config: {
  dbSelectResults?: unknown[][];
  txSelectResults?: unknown[][];
  txInsertResults?: unknown[][];
}) {
  const dbSelect = createSelectMock(config.dbSelectResults ?? []);
  const txSelect = createSelectMock(config.txSelectResults ?? []);
  const txInsert = createInsertMock(config.txInsertResults ?? []);
  const execute = vi.fn(async () => []);
  const tx = {
    select: txSelect.select,
    insert: txInsert.insert,
    execute,
  };
  const transaction = vi.fn(async (callback: (trx: unknown) => Promise<unknown>) =>
    callback(tx),
  );
  const db = { select: dbSelect.select, transaction };
  const notificationsService = {
    notify: vi.fn(async () => ({ created: 1, failed: false })),
  };
  const service = new BillingService(
    db as unknown as DrizzleDB,
    notificationsService as never,
  );
  return { service, dbSelect, txSelect, txInsert, transaction, execute, notificationsService };
}

describe('BillingService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('builds a parent invoice preview from unbilled completed sessions with subject snapshots', async () => {
    const { service } = buildService({
      dbSelectResults: [sessionRows, [], subjectRows],
    });

    const preview = await service.getPreview('2026-01');

    expect(preview.totalSessions).toBe(3);
    expect(preview.totalAmount).toBe(110000);
    expect(preview.parents.map((parent) => parent.parentName)).toEqual([
      'Bapak Budi',
      'Ibu Ani',
    ]);

    const ibuAni = preview.parents.find((parent) => parent.parentId === 'parent-1')!;
    const budi = ibuAni.students[0];
    expect(budi.sessions[0].subjectNames).toEqual(['Fisika']);
    expect(budi.sessions[0].isOutsidePeriod).toBe(true);
    expect(budi.sessions[1].subjectNames).toEqual(['Matematika']);
    expect(budi.sessions[1].isOutsidePeriod).toBe(false);

    const dewi = preview.parents[0].students[0];
    expect(dewi.sessions[0].subjectNames).toEqual(['Biologi', 'Matematika']);
  });

  it('returns a lightweight issuance summary with period session status counts', async () => {
    const { service } = buildService({
      dbSelectResults: [
        [{ sessionCount: 4, parentCount: 2, totalAmount: 140000 }],
        [],
        [
          { status: 'SCHEDULED', total: 3 },
          { status: 'PENDING_VERIFICATION', total: 2 },
        ],
      ],
    });

    const summary = await service.getSummary('2026-01');

    expect(summary).toEqual({
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      totalSessions: 4,
      parentCount: 2,
      totalAmount: 140000,
      scheduledSessions: 3,
      pendingVerificationSessions: 2,
    });
  });

  it('issues parent invoices only, using month-end due date by default and continued numbering', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-01T00:00:00.000Z'));
    const { service, txInsert, execute, notificationsService } = buildService({
      txSelectResults: [sessionRows, [], subjectRows, [{ total: 1 }]],
      txInsertResults: [
        [{ id: 'run-1' }],
        [{ id: 'invoice-p2' }],
        [],
        [{ id: 'invoice-p1' }],
        [],
      ],
    });

    const result = await service.createRun(adminUser, { period: '2026-01' });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      id: 'run-1',
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      dueDate: '2026-02-28',
      sessionCount: 3,
      invoiceCount: 2,
      totalBilled: 110000,
    });
    expect(notificationsService.notify).toHaveBeenCalledTimes(2);
    expect(notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'INVOICE_ISSUED',
        entityType: 'INVOICE',
        entityId: 'invoice-p2',
        sendWhatsApp: true,
        recipients: [
          {
            userId: 'parent-2',
            name: 'Bapak Budi',
            email: 'bapak.budi@example.com',
            phone: '082222222222',
          },
        ],
      }),
    );
    const invoiceNotifyInput = notificationsService.notify.mock.calls[0]?.[0] as {
      sendEmail: (recipient: {
        userId: string;
        name: string;
        email?: string | null;
        phone?: string | null;
      }) => unknown;
      recipients: Array<{
        userId: string;
        name: string;
        email?: string | null;
        phone?: string | null;
      }>;
    };
    expect(invoiceNotifyInput.sendEmail(invoiceNotifyInput.recipients[0]!)).toEqual({
      template: 'invoice-issued',
      data: expect.objectContaining({
        recipientName: 'Bapak Budi',
        invoiceNumber: expect.stringMatching(
          /^INV\/202601\/0002-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/,
        ),
        total: 35000,
        period: '2026-01',
      }),
    });

    const calls = txInsert.calls;
    expect(calls).toHaveLength(5);
    expect(calls[0].table).toBe(billingRuns);
    expect(calls[0].values).toMatchObject({
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      generatedBy: 'admin-1',
    });

    expect(calls[1].table).toBe(invoices);
    expect(calls[1].values).toMatchObject({
      billingRunId: 'run-1',
      parentId: 'parent-2',
      invoiceNumber: expect.stringMatching(
        /^INV\/202601\/0002-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/,
      ),
      total: 35000,
      status: 'ISSUED',
      dueDate: '2026-02-28',
    });

    expect(calls[2].table).toBe(invoiceItems);
    expect(calls[2].values).toEqual([
      expect.objectContaining({
        invoiceId: 'invoice-p2',
        sessionId: 'session-c',
        studentName: 'Dewi',
        subjectNames: 'Biologi, Matematika',
        durationMinutes: 90,
        amount: 35000,
        tutorFee: 25000,
      }),
    ]);

    expect(calls[3].table).toBe(invoices);
    expect(calls[3].values).toMatchObject({
      parentId: 'parent-1',
      invoiceNumber: expect.stringMatching(
        /^INV\/202601\/0003-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/,
      ),
      total: 75000,
    });
    expect(calls[4].table).toBe(invoiceItems);
    expect(calls[4].values).toHaveLength(2);
    expect(calls[4].values).toEqual([
      expect.objectContaining({
        sessionId: 'session-a',
        subjectNames: 'Matematika',
        amount: 35000,
      }),
      expect.objectContaining({
        sessionId: 'session-b',
        subjectNames: 'Fisika',
        amount: 40000,
      }),
    ]);
  });

  it('rejects issuing when there are no unbilled completed sessions', async () => {
    const { service, txInsert, transaction } = buildService({
      txSelectResults: [[], []],
    });

    await expect(
      service.createRun(adminUser, { period: '2026-01' }),
    ).rejects.toThrow('Tidak ada sesi terverifikasi yang belum ditagih');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(txInsert.insert).not.toHaveBeenCalled();
  });

  it('rejects a due date before the issue date', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-01T00:00:00.000Z'));
    const { service, txInsert } = buildService({
      txSelectResults: [sessionRows, [], subjectRows],
    });

    await expect(
      service.createRun(adminUser, { period: '2026-01', dueDate: '2026-01-31' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(txInsert.insert).not.toHaveBeenCalled();
  });
});
