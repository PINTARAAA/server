import { describe, expect, it, vi } from 'vitest';
import {
  buildRequestReminderPayload,
  LessonRequestRemindersService,
  resolvePendingRecipients,
} from './lesson-request-reminders.service.js';

const now = new Date('2026-01-01T10:00:00.000Z');
const config = {
  enabled: true,
  cron: '0 * * * *',
  startDate: '2026-01-01',
  requestHours: 24,
  sessionEnabled: true,
  sessionLeadMinutes: 60,
  sessionCron: '*/5 * * * *',
  sessionTimezone: 'Asia/Jakarta',
};

function requestFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'req-1',
    type: 'SCHEDULE_CHANGE',
    status: 'PENDING_RESPONSE',
    scheduleSlotId: 'slot-1',
    requesterId: 'parent-1',
    requesterRole: 'PARENT',
    reason: null,
    changeMode: 'TEMPORARY',
    newDayOfWeek: 5,
    newStartTime: '17:00:00',
    newEndTime: '18:30:00',
    effectiveFrom: '2026-01-02',
    effectiveTo: '2026-01-10',
    leaveChangeAction: null,
    targetRequestId: null,
    lastProposedBy: 'parent-1',
    resolutionNote: null,
    resolvedBy: null,
    resolvedAt: null,
    createdAt: now,
    updatedAt: new Date(now.getTime() - 48 * 3_600_000),
    ...overrides,
  };
}

function rowFixture(overrides: Record<string, unknown> = {}) {
  return {
    request: requestFixture(),
    studentId: 'student-1',
    studentName: 'Budi',
    parentId: 'parent-1',
    parentName: 'Ibu Budi',
    parentStatus: 'ACTIVE',
    tutorId: 'tutor-1',
    tutorName: 'Tutor A',
    tutorStatus: 'ACTIVE',
    slotDayOfWeek: 3,
    slotStartTime: '16:00:00',
    slotEndTime: '17:30:00',
    ...overrides,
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
  const service = new LessonRequestRemindersService(config);
  return { service, db, insertCalls };
}

describe('resolvePendingRecipients', () => {
  const parent = { id: 'parent-1', name: 'Ibu', status: 'ACTIVE' };
  const tutor = { id: 'tutor-1', name: 'Tutor', status: 'ACTIVE' };

  it('targets the counterparty when the requester was the last proposer', () => {
    expect(
      resolvePendingRecipients(
        {
          requesterId: 'parent-1',
          requesterRole: 'PARENT',
          lastProposedBy: 'parent-1',
        },
        parent,
        tutor,
      ),
    ).toEqual([{ id: 'tutor-1', name: 'Tutor' }]);
  });

  it('targets the requester after a counter-offer by the counterparty', () => {
    expect(
      resolvePendingRecipients(
        {
          requesterId: 'parent-1',
          requesterRole: 'PARENT',
          lastProposedBy: 'tutor-1',
        },
        parent,
        tutor,
      ),
    ).toEqual([{ id: 'parent-1', name: 'Ibu' }]);
  });

  it('skips suspended recipients', () => {
    expect(
      resolvePendingRecipients(
        {
          requesterId: 'parent-1',
          requesterRole: 'PARENT',
          lastProposedBy: 'parent-1',
        },
        parent,
        { ...tutor, status: 'SUSPENDED' },
      ),
    ).toEqual([]);
  });
});

describe('buildRequestReminderPayload', () => {
  it('uses proposed schedule when terms are complete', () => {
    expect(
      buildRequestReminderPayload({
        requestId: 'req-1',
        requestType: 'SCHEDULE_CHANGE',
        studentName: 'Budi',
        tutorName: 'Tutor A',
        schedule: {
          dayOfWeek: 3,
          startTime: '16:00:00',
          endTime: '17:30:00',
          terms: {
            newDayOfWeek: 5,
            newStartTime: '17:00:00',
            newEndTime: '18:30:00',
          },
        },
      }),
    ).toEqual({
      requestType: 'SCHEDULE_CHANGE',
      studentName: 'Budi',
      tutorName: 'Tutor A',
      dayOfWeek: 5,
      startTime: '17:00',
      endTime: '18:30',
      linkPath: '/dashboard/lesson-requests/req-1',
    });
  });

  it('falls back to slot schedule for other request types', () => {
    const payload = buildRequestReminderPayload({
      requestId: 'req-2',
      requestType: 'LEAVE',
      studentName: 'Budi',
      tutorName: 'Tutor A',
      schedule: {
        dayOfWeek: 3,
        startTime: '16:00:00',
        endTime: '17:30:00',
        terms: { newDayOfWeek: null, newStartTime: null, newEndTime: null },
      },
    });
    expect(payload).toMatchObject({
      dayOfWeek: 3,
      startTime: '16:00',
      endTime: '17:30',
    });
  });
});

describe('LessonRequestRemindersService', () => {
  it('returns zero when there are no pending requests', async () => {
    const { service, db, insertCalls } = buildService([[]]);

    await expect(service.createReminders(db as never, now)).resolves.toBe(0);
    expect(db.select).toHaveBeenCalledTimes(1);
    expect(insertCalls).toHaveLength(0);
  });

  it('does not create reminders before the response window elapses', async () => {
    const row = rowFixture({
      request: requestFixture({
        updatedAt: new Date(now.getTime() - 23 * 3_600_000),
      }),
    });
    const { service, db, insertCalls } = buildService([[row], []]);

    await expect(service.createReminders(db as never, now)).resolves.toBe(0);
    expect(insertCalls).toHaveLength(0);
  });

  it('creates a reminder for the counterparty using the latest proposal anchor', async () => {
    const { service, db, insertCalls } = buildService(
      [
        [rowFixture()],
        [
          {
            requestId: 'req-1',
            id: 'log-counter',
            createdAt: new Date(now.getTime() - 25 * 3_600_000),
          },
          {
            requestId: 'req-1',
            id: 'log-created',
            createdAt: new Date(now.getTime() - 48 * 3_600_000),
          },
        ],
      ],
      [{ id: 'outbox-1' }],
    );

    await expect(service.createReminders(db as never, now)).resolves.toBe(1);
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0]).toEqual([
      {
        recipientId: 'tutor-1',
        type: 'LESSON_REQUEST_REMINDER',
        stage: null,
        entityType: 'LESSON_REQUEST',
        entityId: 'req-1',
        dedupeKey: 'lesson-request-reminder:req-1:log-counter:tutor-1',
        payload: {
          requestType: 'SCHEDULE_CHANGE',
          studentName: 'Budi',
          tutorName: 'Tutor A',
          dayOfWeek: 5,
          startTime: '17:00',
          endTime: '18:30',
          linkPath: '/dashboard/lesson-requests/req-1',
        },
      },
    ]);
  });

  it('targets the original requester after a counter-offer', async () => {
    const { service, db, insertCalls } = buildService(
      [
        [
          rowFixture({
            request: requestFixture({
              lastProposedBy: 'tutor-1',
            }),
          }),
        ],
        [
          {
            requestId: 'req-1',
            id: 'log-counter',
            createdAt: new Date(now.getTime() - 24 * 3_600_000),
          },
        ],
      ],
      [{ id: 'outbox-1' }],
    );

    await service.createReminders(db as never, now);
    const rows = insertCalls[0] as { recipientId: string; dedupeKey: string }[];
    expect(rows[0].recipientId).toBe('parent-1');
    expect(rows[0].dedupeKey).toBe(
      'lesson-request-reminder:req-1:log-counter:parent-1',
    );
  });

  it('falls back to updated_at as proposal anchor when activity is missing', async () => {
    const updatedAt = new Date(now.getTime() - 25 * 3_600_000);
    const { service, db, insertCalls } = buildService(
      [[rowFixture({ request: requestFixture({ updatedAt }) })], []],
      [{ id: 'outbox-1' }],
    );

    await service.createReminders(db as never, now);
    const rows = insertCalls[0] as { dedupeKey: string }[];
    expect(rows[0].dedupeKey).toBe(
      `lesson-request-reminder:req-1:legacy-${updatedAt.getTime()}:tutor-1`,
    );
  });

  it('creates one reminder per active admin for PENDING_ADMIN and dedupes recipients', async () => {
    const { service, db, insertCalls } = buildService(
      [
        [
          rowFixture({
            request: requestFixture({
              type: 'TERMINATION',
              status: 'PENDING_ADMIN',
              changeMode: null,
              newDayOfWeek: null,
              newStartTime: null,
              newEndTime: null,
              effectiveFrom: '2026-01-02',
              effectiveTo: null,
            }),
          }),
        ],
        [],
        [
          { id: 'admin-1', name: 'Admin 1' },
          { id: 'admin-1', name: 'Admin 1' },
          { id: 'admin-2', name: 'Admin 2' },
        ],
      ],
      [{ id: 'outbox-1' }, { id: 'outbox-2' }],
    );

    await expect(service.createReminders(db as never, now)).resolves.toBe(2);
    const rows = insertCalls[0] as { recipientId: string; payload: any }[];
    expect(rows.map((row) => row.recipientId)).toEqual(['admin-1', 'admin-2']);
    expect(rows[0].payload.dayOfWeek).toBe(3);
  });

  it('skips a suspended recipient and does not insert', async () => {
    const { service, db, insertCalls } = buildService([
      [
        rowFixture({
          request: requestFixture({
            requesterRole: 'TUTOR',
            requesterId: 'tutor-1',
            lastProposedBy: 'tutor-1',
          }),
          parentStatus: 'SUSPENDED',
        }),
      ],
      [],
    ]);

    await expect(service.createReminders(db as never, now)).resolves.toBe(0);
    expect(insertCalls).toHaveLength(0);
  });

  it('returns the count of newly inserted rows only', async () => {
    const { service, db } = buildService(
      [[rowFixture()], []],
      [],
    );

    await expect(service.createReminders(db as never, now)).resolves.toBe(0);
  });
});
