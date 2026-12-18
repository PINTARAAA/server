import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  payoutRuns,
  tutorPayoutItems,
  tutorPayouts,
} from '../../infrastructure/database/schema/index.js';
import { PayoutRunsService } from './services/payout-runs.service.js';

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
    tutorId: 'tutor-2',
    tutorName: 'Tutor Dua',
  },
];

const subjectRows = [
  { sessionId: 'session-a', name: 'Matematika' },
  { sessionId: 'session-b', name: 'Fisika' },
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
  return { select };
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
  const tx = { select: txSelect.select, insert: txInsert.insert, execute };
  const transaction = vi.fn(async (callback: (trx: unknown) => Promise<unknown>) =>
    callback(tx),
  );
  const db = { select: dbSelect.select, transaction };
  const service = new PayoutRunsService(db as unknown as DrizzleDB);
  return { service, txInsert, transaction, execute };
}

describe('PayoutRunsService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('builds a tutor payout preview from invoiced unpaid sessions', async () => {
    const { service } = buildService({
      dbSelectResults: [sessionRows, [], [], subjectRows],
    });

    const preview = await service.getPreview('2026-01');

    expect(preview.totalSessions).toBe(3);
    expect(preview.totalAmount).toBe(80000);
    expect(preview.tutors.map((tutor) => tutor.tutorName)).toEqual([
      'Tutor Dua',
      'Tutor Satu',
    ]);
    expect(preview.tutors[0].totalAmount).toBe(25000);
    expect(preview.tutors[1].totalAmount).toBe(55000);
    expect(preview.tutors[1].sessions[0].isOutsidePeriod).toBe(true);
  });

  it('returns a lightweight payout summary with parent invoice payment counts', async () => {
    const { service } = buildService({
      dbSelectResults: [
        [{ sessionCount: 4, tutorCount: 2, totalAmount: 100000 }],
        [],
        [],
        [
          { status: 'PAID', total: 3 },
          { status: 'ISSUED', total: 2 },
        ],
      ],
    });

    const summary = await service.getSummary('2026-01');

    expect(summary).toEqual({
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      totalSessions: 4,
      tutorCount: 2,
      totalAmount: 100000,
      paidInvoiceCount: 3,
      unpaidInvoiceCount: 2,
    });
  });

  it('issues tutor payouts atomically with a payout run', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-01T00:00:00.000Z'));
    const { service, txInsert, execute } = buildService({
      txSelectResults: [sessionRows, [], [], subjectRows],
      txInsertResults: [
        [{ id: 'payout-run-1' }],
        [{ id: 'payout-t2' }],
        [],
        [{ id: 'payout-t1' }],
        [],
      ],
    });

    const result = await service.createRun(adminUser, { period: '2026-01' });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      id: 'payout-run-1',
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      generatedBy: 'admin-1',
      generatedAt: '2026-02-01T00:00:00.000Z',
      sessionCount: 3,
      payoutCount: 2,
      totalPayout: 80000,
    });

    const calls = txInsert.calls;
    expect(calls).toHaveLength(5);
    expect(calls[0].table).toBe(payoutRuns);
    expect(calls[0].values).toMatchObject({
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      generatedBy: 'admin-1',
    });

    expect(calls[1].table).toBe(tutorPayouts);
    expect(calls[1].values).toMatchObject({
      payoutRunId: 'payout-run-1',
      tutorId: 'tutor-2',
      total: 25000,
      status: 'ISSUED',
    });

    expect(calls[2].table).toBe(tutorPayoutItems);
    expect(calls[2].values).toEqual([
      expect.objectContaining({
        payoutId: 'payout-t2',
        sessionId: 'session-c',
        studentName: 'Dewi',
        amount: 25000,
      }),
    ]);

    expect(calls[3].table).toBe(tutorPayouts);
    expect(calls[3].values).toMatchObject({
      payoutRunId: 'payout-run-1',
      tutorId: 'tutor-1',
      total: 55000,
    });

    expect(calls[4].table).toBe(tutorPayoutItems);
    expect(calls[4].values).toEqual([
      expect.objectContaining({ sessionId: 'session-a', amount: 25000 }),
      expect.objectContaining({ sessionId: 'session-b', amount: 30000 }),
    ]);
  });

  it('rejects issuing when there are no eligible invoiced sessions', async () => {
    const { service, txInsert, transaction } = buildService({
      txSelectResults: [[], [], []],
    });

    await expect(
      service.createRun(adminUser, { period: '2026-01' }),
    ).rejects.toThrow('Tidak ada sesi tertagih yang belum di-payout');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(txInsert.insert).not.toHaveBeenCalled();
  });
});
