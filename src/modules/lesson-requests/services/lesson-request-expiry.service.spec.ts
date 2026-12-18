import { describe, expect, it, vi } from 'vitest';
import { addDays, todayUtcDateOnly } from '../lesson-request.util.js';
import { LessonRequestExpiryService } from './lesson-request-expiry.service.js';

const now = new Date('2026-01-01T10:00:00.000Z');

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
    newDayOfWeek: 4,
    newStartTime: '17:00:00',
    newEndTime: '18:30:00',
    effectiveFrom: addDays(todayUtcDateOnly(), 1),
    effectiveTo: addDays(todayUtcDateOnly(), 5),
    leaveChangeAction: null,
    targetRequestId: null,
    lastProposedBy: 'parent-1',
    resolutionNote: null,
    resolvedBy: null,
    resolvedAt: null,
    createdAt: now,
    updatedAt: now,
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

function createUpdateChain(result: unknown[]) {
  const chain: any = {
    set: vi.fn(),
    where: vi.fn(),
    returning: vi.fn(),
  };
  chain.set.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.returning.mockReturnValue(chain);
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function buildService(selectResults: unknown[][]) {
  const chains = selectResults.map(createSelectChain);
  let selectIndex = 0;
  const updateCalls: unknown[] = [];
  const tx = {
    select: vi.fn(() => chains[selectIndex++]),
    update: vi.fn(() => {
      const chain = createUpdateChain([{ id: 'req-1' }]);
      const originalSet = chain.set;
      chain.set = vi.fn((values: unknown) => {
        updateCalls.push(values);
        return originalSet(values);
      });
      return chain;
    }),
    insert: vi.fn(),
    delete: vi.fn(),
    execute: vi.fn(),
  };
  const activityLogsService = { write: vi.fn(async () => 'log-1') };
  const service = new LessonRequestExpiryService(activityLogsService as never);
  return { service, tx, updateCalls, activityLogsService };
}

describe('LessonRequestExpiryService', () => {
  it('expires a pending request whose effective_from is yesterday and logs SYSTEM', async () => {
    const stale = requestFixture({
      effectiveFrom: addDays(todayUtcDateOnly(), -1),
    });
    const { service, tx, activityLogsService } = buildService([
      [{ request: stale, studentId: 'student-1' }],
    ]);

    await expect(service.expireStalePending(tx as never, {})).resolves.toBe(1);

    expect(activityLogsService.write).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorRole: 'SYSTEM',
        actorId: null,
        action: 'REQUEST_EXPIRED',
        requestId: 'req-1',
        studentId: 'student-1',
        scheduleSlotId: 'slot-1',
      }),
    );
  });

  it('does not expire a pending request on its effective_from day', async () => {
    const current = requestFixture({
      effectiveFrom: todayUtcDateOnly(),
    });
    const { service, tx, activityLogsService } = buildService([
      [{ request: current, studentId: 'student-1' }],
    ]);

    await expect(service.expireStalePending(tx as never, {})).resolves.toBe(0);
    expect(activityLogsService.write).not.toHaveBeenCalled();
  });

  it('expires LEAVE_CHANGE when the target leave is cancelled', async () => {
    const leaveChange = requestFixture({
      type: 'LEAVE_CHANGE',
      targetRequestId: 'leave-req-1',
      changeMode: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
      effectiveFrom: null,
      effectiveTo: null,
      leaveChangeAction: 'SHORTEN',
    });
    const { service, tx, activityLogsService } = buildService([
      [{ request: leaveChange, studentId: 'student-1' }],
      [
        {
          id: 'adj-1',
          requestId: 'leave-req-1',
          kind: 'LEAVE',
          status: 'CANCELLED',
          effectiveFrom: addDays(todayUtcDateOnly(), -3),
          effectiveTo: addDays(todayUtcDateOnly(), 3),
        },
      ],
    ]);

    await expect(service.expireStalePending(tx as never, {})).resolves.toBe(1);
    expect(activityLogsService.write).toHaveBeenCalled();
  });

  it('does not expire LEAVE_CHANGE while the target leave is active and not ended', async () => {
    const leaveChange = requestFixture({
      type: 'LEAVE_CHANGE',
      targetRequestId: 'leave-req-1',
      changeMode: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
      effectiveFrom: null,
      effectiveTo: null,
      leaveChangeAction: 'CANCEL',
    });
    const { service, tx, activityLogsService } = buildService([
      [{ request: leaveChange, studentId: 'student-1' }],
      [
        {
          id: 'adj-1',
          requestId: 'leave-req-1',
          kind: 'LEAVE',
          status: 'ACTIVE',
          effectiveFrom: todayUtcDateOnly(),
          effectiveTo: addDays(todayUtcDateOnly(), 2),
        },
      ],
    ]);

    await expect(service.expireStalePending(tx as never, {})).resolves.toBe(0);
    expect(activityLogsService.write).not.toHaveBeenCalled();
  });

  it('does not log or count when the conditional update loses a race with a user action', async () => {
    const stale = requestFixture({
      effectiveFrom: addDays(todayUtcDateOnly(), -2),
    });
    const { service, tx, activityLogsService } = buildService(
      [[{ request: stale, studentId: 'student-1' }]],
    );
    tx.update.mockImplementationOnce(() => createUpdateChain([]));

    await expect(service.expireStalePending(tx as never, {})).resolves.toBe(0);
    expect(activityLogsService.write).not.toHaveBeenCalled();
  });

  it('returns zero without touching activity when there are no pending rows', async () => {
    const { service, tx, activityLogsService } = buildService([[]]);

    await expect(service.expireStalePending(tx as never, {})).resolves.toBe(0);
    expect(activityLogsService.write).not.toHaveBeenCalled();
  });
});
