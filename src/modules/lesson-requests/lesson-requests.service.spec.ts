import {
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import { LessonRequestsService } from './services/lesson-requests.service.js';
import type { SlotContext } from './services/lesson-request-context.service.js';

const now = new Date('2026-01-01T10:00:00.000Z'); // 2026-01-01 UTC

const parentUser: AuthUser = {
  id: 'parent-1',
  role: 'PARENT',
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

function createInsertChain(result: unknown[], calls?: unknown[]) {
  const chain: any = {
    values: vi.fn((values: unknown) => {
      calls?.push(values);
      return chain;
    }),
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

function buildService(options?: {
  dbSelectResults?: unknown[][];
  insertResults?: unknown[];
  updateResults?: unknown[];
}) {
  const dbChains = (options?.dbSelectResults ?? []).map(createSelectChain);
  let dbIndex = 0;
  const dbSelect = vi.fn(() => {
    const chain = dbChains[dbIndex];
    dbIndex += 1;
    if (!chain) throw new Error(`Unexpected db select #${dbIndex}`);
    return chain;
  });

  const insertCalls: unknown[] = [];
  const txInsert = vi.fn(() =>
    createInsertChain(options?.insertResults ?? [{ id: 'req-1' }], insertCalls),
  );
  let updateIndex = 0;
  const txUpdate = vi.fn(() => {
    const result = options?.updateResults?.[updateIndex] ?? [{ id: 'req-1' }];
    updateIndex += 1;
    return createUpdateChain(result);
  });
  const tx = {
    select: dbSelect,
    insert: txInsert,
    update: txUpdate,
    delete: vi.fn(),
    execute: vi.fn(async () => undefined),
  };
  const transaction = vi.fn(async (cb: (trx: unknown) => Promise<unknown>) =>
    cb(tx),
  );
  const db = { select: dbSelect, transaction } as unknown as DrizzleDB;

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
    validateTerms: vi.fn(async () => ({
      terms: {
        changeMode: 'TEMPORARY' as const,
        newDayOfWeek: 4,
        newStartTime: '17:00',
        newEndTime: '18:30',
        effectiveFrom: '2026-03-02',
        effectiveTo: '2026-03-15',
        leaveChangeAction: null,
        targetRequestId: null,
      },
    })),
    validateForApply: vi.fn(async () => undefined),
    buildWarnings: vi.fn(async () => []),
  };
  const activityLogsService = {
    write: vi.fn(async () => 'log-1'),
    findForRequest: vi.fn(async () => []),
  };
  const notificationsService = { notify: vi.fn(async () => undefined) };
  const service = new LessonRequestsService(
    db,
    contextService as never,
    validationService as never,
    activityLogsService as never,
    notificationsService as never,
  );
  vi.spyOn(service, 'findOne').mockResolvedValue({ id: 'req-1' } as never);
  vi.spyOn(service, 'expireStalePending').mockResolvedValue(undefined);
  return {
    service,
    dbSelect,
    transaction,
    txInsert,
    txUpdate,
    insertCalls,
    contextService,
    validationService,
    activityLogsService,
    notificationsService,
  };
}

describe('LessonRequestsService', () => {
  it('creates a schedule change request with warnings in activity metadata', async () => {
    const {
      service,
      insertCalls,
      validationService,
      activityLogsService,
      notificationsService,
    } = buildService();

    await service.create(parentUser, {
      type: 'SCHEDULE_CHANGE',
      scheduleSlotId: 'slot-1',
      changeMode: 'TEMPORARY',
      newDayOfWeek: 4,
      newStartTime: '17:00',
      effectiveFrom: '2026-03-02',
      effectiveTo: '2026-03-15',
    });

    expect(insertCalls[0]).toMatchObject({
      type: 'SCHEDULE_CHANGE',
      status: 'PENDING_RESPONSE',
      scheduleSlotId: 'slot-1',
      requesterId: 'parent-1',
      requesterRole: 'PARENT',
      lastProposedBy: 'parent-1',
      newStartTime: '17:00',
      newEndTime: '18:30',
    });
    expect(validationService.validateForApply).toHaveBeenCalledWith(
      expect.anything(),
      'SCHEDULE_CHANGE',
      expect.objectContaining({ effectiveFrom: '2026-03-02' }),
      context,
      expect.objectContaining({ isCreate: true }),
    );
    expect(activityLogsService.write).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'REQUEST_CREATED',
        requestId: 'req-1',
        metadata: expect.objectContaining({ warnings: [] }),
      }),
    );
    expect(notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'REQUEST_CREATED',
        audience: 'OTHER_PARTY',
        requestId: 'req-1',
      }),
    );
  });

  it('creates a termination request in PENDING_ADMIN', async () => {
    const { service, insertCalls, validationService } = buildService();
    validationService.validateTerms.mockResolvedValueOnce({
      terms: {
        changeMode: null,
        newDayOfWeek: null,
        newStartTime: null,
        newEndTime: null,
        effectiveFrom: '2026-03-11',
        effectiveTo: null,
        leaveChangeAction: null,
        targetRequestId: null,
      },
    } as never);

    await service.create(parentUser, {
      type: 'TERMINATION',
      scheduleSlotId: 'slot-1',
      effectiveDate: '2026-03-11',
    });

    expect(insertCalls[0]).toMatchObject({
      type: 'TERMINATION',
      status: 'PENDING_ADMIN',
      effectiveFrom: '2026-03-11',
      effectiveTo: null,
    });
  });

  it('rejects create by a non-owner before opening a transaction', async () => {
    const { service, contextService, transaction } = buildService();
    contextService.ensureRequester.mockImplementationOnce(() => {
      throw new ForbiddenException('bukan milik');
    });
    await expect(
      service.create(parentUser, {
        type: 'LEAVE',
        scheduleSlotId: 'slot-1',
        startDate: '2026-03-04',
        endDate: '2026-03-18',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('maps the partial unique pending violation to conflict', async () => {
    const { service, txInsert } = buildService();
    txInsert.mockImplementationOnce(
      () =>
        ({
          values: () => ({
            returning: () => Promise.reject({ code: '23505' }),
          }),
        }) as never,
    );
    await expect(
      service.create(parentUser, {
        type: 'LEAVE',
        scheduleSlotId: 'slot-1',
        startDate: '2026-03-04',
        endDate: '2026-03-18',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('updates terms and moves responder on counter-offer', async () => {
    const request = requestFixture();
    const { service, dbSelect, activityLogsService } = buildService({
      dbSelectResults: [[request], [request]],
      updateResults: [[{ id: 'req-1' }]],
    });
    vi.spyOn(service, 'expireStalePending').mockResolvedValueOnce(undefined);
    const tutorUser: AuthUser = {
      id: 'tutor-1',
      role: 'TUTOR',
      status: 'ACTIVE',
      familyId: 'fam-1',
      tokenVersion: 0,
    };

    await service.counterOffer(tutorUser, 'req-1', {
      changeMode: 'PERMANENT',
      newDayOfWeek: 5,
      newStartTime: '19:00',
      effectiveFrom: '2026-03-06',
      note: 'lebih baik Jumat',
    });

    expect(dbSelect).toHaveBeenCalled();
    expect(activityLogsService.write).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'REQUEST_COUNTER_OFFERED',
        actorId: 'tutor-1',
        metadata: expect.objectContaining({
          previousTerms: expect.objectContaining({ newDayOfWeek: 4 }),
          newTerms: expect.objectContaining({ effectiveFrom: '2026-03-02' }),
        }),
      }),
    );
  });

  it('rejects cancel by a non-requester', async () => {
    const request = requestFixture();
    const { service, dbSelect, contextService } = buildService({
      dbSelectResults: [[request], [request]],
    });
    vi.spyOn(service, 'expireStalePending').mockResolvedValueOnce(undefined);
    contextService.ensureCanView.mockImplementationOnce(() => undefined);
    const tutorUser: AuthUser = {
      id: 'tutor-1',
      role: 'TUTOR',
      status: 'ACTIVE',
      familyId: 'fam-1',
      tokenVersion: 0,
    };
    await expect(
      service.cancel(tutorUser, 'req-1', {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(dbSelect).toHaveBeenCalled();
  });

  it('expires stale pending requests and writes a SYSTEM activity log', async () => {
    const stale = requestFixture({
      effectiveFrom: '2025-12-31',
      status: 'PENDING_RESPONSE',
    });
    const dbSelectChains = [[{ request: stale, studentId: 'student-1' }]].map(
      createSelectChain,
    );
    const updateChain = createUpdateChain([{ id: 'req-1' }]);
    const tx = {
      select: vi.fn(() => dbSelectChains[0]),
      update: vi.fn(() => updateChain),
      insert: vi.fn(),
      delete: vi.fn(),
      execute: vi.fn(),
    };
    const activityLogsService = { write: vi.fn(async () => 'log-1') };
    const service = new LessonRequestsService(
      { transaction: vi.fn(), select: vi.fn() } as unknown as DrizzleDB,
      {} as never,
      {} as never,
      activityLogsService as never,
      {} as never,
    );

    await service.expireStalePending(tx as never, {});

    expect(activityLogsService.write).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorRole: 'SYSTEM',
        actorId: null,
        action: 'REQUEST_EXPIRED',
        requestId: 'req-1',
        studentId: 'student-1',
      }),
    );
  });

  it('hides detail from another parent', async () => {
    const request = requestFixture();
    const { service, contextService } = buildService({
      dbSelectResults: [
        [
          {
            request,
            requesterName: 'Ibu Budi',
            lastProposedByName: 'Ibu Budi',
          },
        ],
      ],
    });
    vi.spyOn(service, 'expireStalePending').mockResolvedValueOnce(undefined);
    (service.findOne as ReturnType<typeof vi.fn>).mockRestore();
    contextService.ensureCanView.mockImplementationOnce(() => {
      throw new ForbiddenException('tidak boleh melihat');
    });
    await expect(
      service.findOne({ ...parentUser, id: 'parent-2' }, 'req-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
