import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import { LessonRequestDecisionsService } from './services/lesson-request-decisions.service.js';
import type { SlotContext } from './services/lesson-request-context.service.js';

const now = new Date('2026-01-01T10:00:00.000Z');

const adminUser: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};
const tutorUser: AuthUser = {
  id: 'tutor-1',
  role: 'TUTOR',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

const context: SlotContext = {
  scheduleSlotId: 'slot-1',
  scheduleId: 'schedule-1',
  assignmentId: 'assignment-1',
  registrationId: 'reg-1',
  registrationSlotId: 'reg-slot-1',
  dayOfWeek: 3,
  startTime: '16:00',
  endTime: '17:30',
  slotActive: true,
  scheduleActive: true,
  acceptedOfferId: 'offer-1',
  tutorId: 'tutor-1',
  tutorName: 'Tutor A',
  tutorStatus: 'ACTIVE',
  registrationStatus: 'VERIFIED',
  studentId: 'student-1',
  studentName: 'Budi',
  studentParentId: 'parent-1',
  parentName: 'Ibu Budi',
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
    newDayOfWeek: 4,
    newStartTime: '17:00:00',
    newEndTime: '18:30:00',
    effectiveFrom: '2026-03-02',
    effectiveTo: '2026-03-15',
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

function adjustmentFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'adj-1',
    scheduleSlotId: 'slot-1',
    requestId: 'req-1',
    source: 'LESSON_REQUEST',
    kind: 'TEMPORARY_CHANGE',
    status: 'ACTIVE',
    effectiveFrom: '2026-03-02',
    effectiveTo: '2026-03-15',
    newDayOfWeek: 4,
    newStartTime: '17:00:00',
    newEndTime: '18:30:00',
    cancelledBy: null,
    cancelledAt: null,
    cancelReason: null,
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

function createInsertChain(result: unknown[]) {
  const chain: any = {
    values: vi.fn(() => chain),
    returning: vi.fn(() => chain),
  };
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function createUpdateChain(result: unknown[]) {
  const chain: any = {
    set: vi.fn(() => chain),
    where: vi.fn(() => chain),
    returning: vi.fn(() => chain),
  };
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

interface MockOptions {
  selectResults: unknown[][];
  updateResults?: unknown[][];
  insertResults?: unknown[][];
}

function buildService(options: MockOptions) {
  const selectChains = options.selectResults.map(createSelectChain);
  let selectIndex = 0;
  const txSelect = vi.fn(() => {
    const chain = selectChains[selectIndex];
    selectIndex += 1;
    if (!chain) throw new Error(`Unexpected select #${selectIndex}`);
    return chain;
  });
  const updateCalls: Array<{ values: unknown }> = [];
  let updateIndex = 0;
  const txUpdate = vi.fn(() => {
    const result = options.updateResults?.[updateIndex] ?? [];
    updateIndex += 1;
    const chain = createUpdateChain(result);
    const originalSet = chain.set;
    chain.set = vi.fn((values: unknown) => {
      updateCalls.push({ values });
      return originalSet(values);
    });
    return chain;
  });
  const insertCalls: Array<{ values: unknown }> = [];
  let insertIndex = 0;
  const txInsert = vi.fn(() => {
    const result = options.insertResults?.[insertIndex] ?? [];
    insertIndex += 1;
    const chain = createInsertChain(result);
    const originalValues = chain.values;
    chain.values = vi.fn((values: unknown) => {
      insertCalls.push({ values });
      return originalValues(values);
    });
    return chain;
  });
  const execute = vi.fn(async () => undefined);
  const tx = {
    select: txSelect,
    insert: txInsert,
    update: txUpdate,
    delete: vi.fn(),
    execute,
  };
  const transaction = vi.fn(async (cb: (trx: unknown) => Promise<unknown>) =>
    cb(tx),
  );
  const db = { select: txSelect, transaction } as unknown as DrizzleDB;

  const contextService = {
    getSlotContext: vi.fn(async () => context),
    ensureRequester: vi.fn(() => 'PARENT' as const),
    ensureCanView: vi.fn(),
    isResponder: vi.fn(() => true),
    availableActions: vi.fn(() => []),
    getCounterparty: vi.fn(() => ({
      id: 'tutor-1',
      name: 'Tutor A',
      role: 'TUTOR' as const,
    })),
  };
  const validationService = {
    validateTerms: vi.fn(),
    validateForApply: vi.fn(async () => undefined),
    buildWarnings: vi.fn(async () => []),
    loadLeaveTarget: vi.fn(),
  };
  const activityLogsService = {
    write: vi.fn(async () => 'log-1'),
    findForRequest: vi.fn(async () => []),
  };
  const lessonRequestsService = {
    expireStalePending: vi.fn(async () => 0),
    findOne: vi.fn(async () => ({ id: 'req-1' })),
  };
  const notificationsService = { notify: vi.fn(async () => undefined) };
  const service = new LessonRequestDecisionsService(
    db,
    contextService as never,
    validationService as never,
    activityLogsService as never,
    lessonRequestsService as never,
    notificationsService as never,
  );
  return {
    service,
    insertCalls,
    updateCalls,
    contextService,
    validationService,
    activityLogsService,
    lessonRequestsService,
    notificationsService,
  };
}

describe('LessonRequestDecisionsService', () => {
  it('requires a non-empty note for reject', async () => {
    const { service } = buildService({ selectResults: [] });
    await expect(
      service.reject(tutorUser, 'req-1', { note: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects and stores the note with activity log', async () => {
    const request = requestFixture();
    const { service, updateCalls, activityLogsService } = buildService({
      selectResults: [[request], [request]],
      updateResults: [[{ id: 'req-1' }]],
    });
    await service.reject(tutorUser, 'req-1', { note: 'Jadwal tidak cocok' });
    expect(updateCalls[0]?.values).toMatchObject({
      status: 'REJECTED',
      resolutionNote: 'Jadwal tidak cocok',
      resolvedBy: 'tutor-1',
    });
    expect(activityLogsService.write).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'REQUEST_REJECTED',
        note: 'Jadwal tidak cocok',
      }),
    );
  });

  it('accepts a schedule change and creates an adjustment', async () => {
    const request = requestFixture();
    const adjustment = adjustmentFixture();
    const { service, insertCalls, activityLogsService } = buildService({
      selectResults: [[request], [request]],
      updateResults: [[{ id: 'req-1' }]],
      insertResults: [[adjustment]],
    });
    await service.accept(tutorUser, 'req-1', { note: 'disetujui' });
    expect(insertCalls[0]?.values).toMatchObject({
      scheduleSlotId: 'slot-1',
      requestId: 'req-1',
      kind: 'TEMPORARY_CHANGE',
      status: 'ACTIVE',
      effectiveFrom: '2026-03-02',
      effectiveTo: '2026-03-15',
      newDayOfWeek: 4,
    });
    const actions = activityLogsService.write.mock.calls.map(
      (call) => (call[1] as { action: string }).action,
    );
    expect(actions).toEqual(['REQUEST_ACCEPTED', 'ADJUSTMENT_CREATED']);
  });

  it('approves termination by tutor, trims/cancels adjustments, and supersedes offer', async () => {
    const request = requestFixture({
      type: 'TERMINATION',
      status: 'PENDING_ADMIN',
      requesterId: 'tutor-1',
      requesterRole: 'TUTOR',
      changeMode: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
      effectiveFrom: '2026-03-11',
      effectiveTo: null,
      lastProposedBy: 'tutor-1',
    });
    const futureAdj = adjustmentFixture({
      id: 'adj-future',
      requestId: 'req-future',
      effectiveFrom: '2026-03-12',
      effectiveTo: '2026-03-20',
    });
    const crossingAdj = adjustmentFixture({
      id: 'adj-cross',
      requestId: 'req-cross',
      effectiveFrom: '2026-03-01',
      effectiveTo: '2026-03-20',
    });
    const terminationAdj = adjustmentFixture({
      id: 'adj-term',
      requestId: 'req-1',
      kind: 'TERMINATION',
      effectiveFrom: '2026-03-11',
      effectiveTo: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
    });
    const { service, insertCalls, updateCalls, activityLogsService } = buildService({
      selectResults: [[request], [request], [futureAdj, crossingAdj]],
      insertResults: [[terminationAdj]],
      updateResults: [
        [{ ...futureAdj, status: 'CANCELLED', cancelledAt: now }],
        [{ ...crossingAdj, effectiveTo: '2026-03-10' }],
        [{ id: 'offer-1' }],
        [{ id: 'req-1' }],
      ],
    });

    await service.approve(adminUser, 'req-1', { note: 'disetujui admin' });

    expect(insertCalls[0]?.values).toMatchObject({
      requestId: 'req-1',
      source: 'LESSON_REQUEST',
      kind: 'TERMINATION',
    });
    expect(updateCalls[0]?.values).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: 'admin-1',
    });
    expect(updateCalls[1]?.values).toMatchObject({
      effectiveTo: '2026-03-10',
    });
    expect(updateCalls[2]?.values).toMatchObject({
      supersededAt: expect.any(Date),
    });
    const actions = activityLogsService.write.mock.calls.map(
      (call) => (call[1] as { action: string }).action,
    );
    expect(actions).toEqual([
      'REQUEST_ADMIN_APPROVED',
      'ADJUSTMENT_CREATED',
      'ADJUSTMENT_CANCELLED',
      'ADJUSTMENT_UPDATED',
      'TUTOR_OFFER_SUPERSEDED',
    ]);
  });

  it('approves termination by parent without superseding the tutor offer', async () => {
    const request = requestFixture({
      type: 'TERMINATION',
      status: 'PENDING_ADMIN',
      requesterId: 'parent-1',
      requesterRole: 'PARENT',
      changeMode: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
      effectiveFrom: '2026-03-11',
      effectiveTo: null,
    });
    const terminationAdj = adjustmentFixture({
      id: 'adj-term',
      requestId: 'req-1',
      kind: 'TERMINATION',
      effectiveFrom: '2026-03-11',
      effectiveTo: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
    });
    const { service, updateCalls, activityLogsService } = buildService({
      selectResults: [[request], [request], []],
      insertResults: [[terminationAdj]],
      updateResults: [[{ id: 'req-1' }]],
    });

    await service.approve(adminUser, 'req-1', {});

    expect(
      updateCalls.some(
        (call) =>
          typeof call.values === 'object' &&
          call.values !== null &&
          'supersededAt' in call.values,
      ),
    ).toBe(false);
    expect(
      activityLogsService.write.mock.calls.some(
        (call) => (call[1] as { action: string }).action === 'TUTOR_OFFER_SUPERSEDED',
      ),
    ).toBe(false);
  });

  it('cancels a not-yet-started leave when LEAVE_CHANGE CANCEL is accepted', async () => {
    const request = requestFixture({
      type: 'LEAVE_CHANGE',
      leaveChangeAction: 'CANCEL',
      changeMode: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
      effectiveFrom: null,
      effectiveTo: null,
      targetRequestId: 'req-leave',
      lastProposedBy: 'parent-1',
    });
    const leaveAdj = adjustmentFixture({
      id: 'adj-leave',
      requestId: 'req-leave',
      kind: 'LEAVE',
      effectiveFrom: '2099-03-10',
      effectiveTo: '2099-03-20',
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
    });
    const { service, validationService, updateCalls, activityLogsService } =
      buildService({
        selectResults: [[request], [request]],
        updateResults: [
          [{ id: 'req-1' }],
          [adjustmentFixture({ ...leaveAdj, status: 'CANCELLED', cancelledAt: now })],
        ],
      });
    validationService.loadLeaveTarget.mockResolvedValue({
      request: requestFixture({
        id: 'req-leave',
        type: 'LEAVE',
        status: 'APPROVED',
        effectiveFrom: '2099-03-10',
        effectiveTo: '2099-03-20',
      }),
      adjustment: leaveAdj,
    });

    await service.accept(tutorUser, 'req-1', { note: 'ok' });

    expect(updateCalls[1]?.values).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: 'tutor-1',
    });
    const actions = activityLogsService.write.mock.calls.map(
      (call) => (call[1] as { action: string }).action,
    );
    expect(actions).toEqual(['REQUEST_ACCEPTED', 'ADJUSTMENT_CANCELLED']);
  });

  it('rejects revoking a request that has already started', async () => {
    const request = requestFixture({
      status: 'APPROVED',
      effectiveFrom: '2025-01-01',
    });
    const { service } = buildService({
      selectResults: [[request], [request]],
    });
    await expect(
      service.revoke(adminUser, 'req-1', { note: 'batal' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('revokes an approved future change and cancels its adjustment', async () => {
    const request = requestFixture({
      status: 'APPROVED',
      effectiveFrom: '2099-01-01',
    });
    const adjustment = adjustmentFixture({
      effectiveFrom: '2099-01-01',
      effectiveTo: '2099-01-20',
    });
    const updatedAdjustment = { ...adjustment, status: 'CANCELLED', cancelledAt: now };
    const { service, updateCalls, activityLogsService } = buildService({
      selectResults: [[request], [request], [adjustment]],
      updateResults: [[updatedAdjustment], [{ id: 'req-1' }]],
    });
    await service.revoke(adminUser, 'req-1', { note: 'dibatalkan admin' });
    expect(updateCalls[0]?.values).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: 'admin-1',
      cancelReason: 'dibatalkan admin',
    });
    expect(updateCalls[1]?.values).toMatchObject({
      status: 'CANCELLED',
      resolutionNote: 'dibatalkan admin',
    });
    expect(activityLogsService.write).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'REQUEST_REVOKED',
        note: 'dibatalkan admin',
      }),
    );
  });
});
