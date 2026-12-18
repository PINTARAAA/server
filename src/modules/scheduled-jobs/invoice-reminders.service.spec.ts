import { describe, expect, it, vi } from 'vitest';
import {
  addDays,
  todayUtcDateOnly,
} from '../lesson-requests/lesson-request.util.js';
import {
  buildInvoiceReminderPayload,
  InvoiceRemindersService,
  resolveInvoiceReminderStage,
} from './invoice-reminders.service.js';

const today = '2026-03-28';
const now = new Date('2026-03-28T10:00:00.000Z');
const config = {
  enabled: true,
  cron: '0 * * * *',
  startDate: '2026-03-01',
  requestHours: 24,
  sessionEnabled: true,
  sessionLeadMinutes: 60,
  sessionCron: '*/5 * * * *',
  sessionTimezone: 'Asia/Jakarta',
};

function invoiceRow(
  invoiceOverrides: Record<string, unknown> = {},
  rowOverrides: Record<string, unknown> = {},
) {
  return {
    invoice: {
      id: 'invoice-1',
      billingRunId: 'run-1',
      parentId: 'parent-1',
      invoiceNumber: 'INV/202603/0001',
      period: '2026-03',
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
      total: 350000,
      status: 'ISSUED',
      dueDate: addDays(today, 3),
      issuedAt: now,
      paidAt: null,
      createdAt: now,
      updatedAt: now,
      ...invoiceOverrides,
    },
    parentName: 'Ibu Budi',
    parentStatus: 'ACTIVE',
    sessionCount: 10,
    ...rowOverrides,
  };
}

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    innerJoin: vi.fn(),
    leftJoin: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
  };
  for (const method of [
    'from',
    'innerJoin',
    'leftJoin',
    'where',
    'orderBy',
    'limit',
    'offset',
  ]) {
    chain[method].mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function buildService(selectResults: unknown[][], insertResults: unknown[] = []) {
  const chains = selectResults.map(createSelectChain);
  let selectIndex = 0;
  const insertCalls: unknown[] = [];
  const insertChain: any = {
    values: vi.fn((values: unknown) => {
      insertCalls.push(values);
      return insertChain;
    }),
    onConflictDoNothing: vi.fn(() => insertChain),
    returning: vi.fn(() => insertChain),
  };
  Object.defineProperty(insertChain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(insertResults).then(resolve, reject),
  });
  const db = {
    select: vi.fn(() => chains[selectIndex++]),
    insert: vi.fn(() => insertChain),
  };
  return {
    service: new InvoiceRemindersService(config),
    db,
    insertCalls,
  };
}

describe('resolveInvoiceReminderStage', () => {
  it('resolves precisely on H-3, H-1, and overdue', () => {
    expect(resolveInvoiceReminderStage(today, addDays(today, 3))).toBe(
      'DUE_SOON_3',
    );
    expect(resolveInvoiceReminderStage(today, addDays(today, 1))).toBe(
      'DUE_SOON_1',
    );
    expect(resolveInvoiceReminderStage(today, addDays(today, -1))).toBe(
      'OVERDUE',
    );
  });

  it('returns null on other dates', () => {
    for (const offset of [0, 2, 4]) {
      expect(resolveInvoiceReminderStage(today, addDays(today, offset))).toBeNull();
    }
  });
});

describe('buildInvoiceReminderPayload', () => {
  it('includes display fields and link path', () => {
    expect(
      buildInvoiceReminderPayload({
        invoiceId: 'invoice-1',
        invoiceNumber: 'INV/202603/0001',
        period: '2026-03',
        total: 350000,
        dueDate: '2026-03-31',
        sessionCount: 10,
        parentName: 'Ibu Budi',
      }),
    ).toEqual({
      invoiceNumber: 'INV/202603/0001',
      period: '2026-03',
      total: 350000,
      dueDate: '2026-03-31',
      sessionCount: 10,
      parentName: 'Ibu Budi',
      linkPath: '/dashboard/invoices/invoice-1',
    });
  });
});

describe('InvoiceRemindersService', () => {
  it('returns zero when there are no candidate invoices', async () => {
    const { service, db, insertCalls } = buildService([[]]);

    await expect(service.createReminders(db as never, now)).resolves.toBe(0);
    expect(db.select).toHaveBeenCalledTimes(1);
    expect(insertCalls).toHaveLength(0);
  });

  it('creates H-3 reminder for the active parent only', async () => {
    const { service, db, insertCalls } = buildService(
      [[invoiceRow()]],
      [{ id: 'outbox-1' }],
    );

    await expect(service.createReminders(db as never, now)).resolves.toBe(1);
    expect(db.select).toHaveBeenCalledTimes(1);
    expect(insertCalls[0]).toEqual([
      {
        recipientId: 'parent-1',
        type: 'INVOICE_DUE_SOON',
        stage: 'DUE_SOON_3',
        entityType: 'INVOICE',
        entityId: 'invoice-1',
        dedupeKey: 'invoice-reminder:invoice-1:DUE_SOON_3:parent-1',
        payload: {
          invoiceNumber: 'INV/202603/0001',
          period: '2026-03',
          total: 350000,
          dueDate: addDays(today, 3),
          sessionCount: 10,
          parentName: 'Ibu Budi',
          linkPath: '/dashboard/invoices/invoice-1',
        },
      },
    ]);
  });

  it('creates H-1 reminder on the exact due_date - 1 date', async () => {
    const { service, db, insertCalls } = buildService(
      [[invoiceRow({ dueDate: addDays(today, 1) })]],
      [{ id: 'outbox-1' }],
    );

    await service.createReminders(db as never, now);
    const rows = insertCalls[0] as { stage: string; dedupeKey: string }[];
    expect(rows[0].stage).toBe('DUE_SOON_1');
    expect(rows[0].dedupeKey).toContain(':DUE_SOON_1:');
  });

  it('creates overdue reminders for parent and every active admin once', async () => {
    const { service, db, insertCalls } = buildService(
      [
        [invoiceRow({ dueDate: addDays(today, -2) })],
        [
          { id: 'admin-1', name: 'Admin 1' },
          { id: 'admin-1', name: 'Admin 1' },
          { id: 'admin-2', name: 'Admin 2' },
        ],
      ],
      [{ id: 'o1' }, { id: 'o2' }, { id: 'o3' }],
    );

    await expect(service.createReminders(db as never, now)).resolves.toBe(3);
    const rows = insertCalls[0] as {
      recipientId: string;
      type: string;
      stage: string;
      dedupeKey: string;
    }[];
    expect(rows.map((row) => row.recipientId)).toEqual([
      'parent-1',
      'admin-1',
      'admin-2',
    ]);
    expect(rows.every((row) => row.type === 'INVOICE_OVERDUE')).toBe(true);
    expect(rows.every((row) => row.stage === 'OVERDUE')).toBe(true);
    expect(rows[1].dedupeKey).toBe(
      'invoice-reminder:invoice-1:OVERDUE:admin-1',
    );
  });

  it('skips a suspended parent for due-soon reminders', async () => {
    const { service, db, insertCalls } = buildService([
      [invoiceRow({}, { parentStatus: 'SUSPENDED' })],
    ]);

    await expect(service.createReminders(db as never, now)).resolves.toBe(0);
    expect(insertCalls).toHaveLength(0);
  });

  it('still creates overdue reminders for admins when the parent is suspended', async () => {
    const { service, db, insertCalls } = buildService(
      [
        [
          invoiceRow(
            { dueDate: addDays(today, -1) },
            { parentStatus: 'SUSPENDED' },
          ),
        ],
        [{ id: 'admin-1', name: 'Admin 1' }],
      ],
      [{ id: 'o1' }],
    );

    await expect(service.createReminders(db as never, now)).resolves.toBe(1);
    const rows = insertCalls[0] as { recipientId: string }[];
    expect(rows.map((row) => row.recipientId)).toEqual(['admin-1']);
  });

  it('ignores invoices outside reminder stages', async () => {
    const { service, db, insertCalls } = buildService([
      [invoiceRow({ dueDate: addDays(today, 2) })],
    ]);

    await expect(service.createReminders(db as never, now)).resolves.toBe(0);
    expect(insertCalls).toHaveLength(0);
  });

  it('returns only the number of newly inserted rows', async () => {
    const { service, db } = buildService(
      [[invoiceRow()]],
      [],
    );

    await expect(service.createReminders(db as never, now)).resolves.toBe(0);
  });
});

describe('todayUtcDateOnly', () => {
  it('matches the fixture date for the given instant', () => {
    expect(todayUtcDateOnly(now)).toBe(today);
  });
});
