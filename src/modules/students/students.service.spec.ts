import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  registrationScheduleSlots,
  scheduleSlotAdjustments,
  students,
  tutorOffers,
  lessonRequests,
} from '../../infrastructure/database/schema/index.js';
import type { ActivityLogsService } from '../lesson-requests/services/activity-logs.service.js';
import { StudentsService } from './students.service.js';

const now = new Date('2026-01-01T00:00:00.000Z');

const adminUser: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};
const parentUser: AuthUser = {
  id: 'parent-1',
  role: 'PARENT',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

const parentRow = {
  id: 'parent-1',
  name: 'Ibu Budi',
  email: 'ibu@example.com',
  phone: '+628123',
  role: 'PARENT',
  status: 'ACTIVE',
};

const levelRow = {
  id: 'level-1',
  code: 'SMP',
  name: 'Sekolah Menengah Pertama',
};
const level2Row = {
  id: 'level-2',
  code: 'SMA',
  name: 'Sekolah Menengah Atas',
};
const gradeRow = { id: 'grade-1', levelId: 'level-1', name: 'Kelas 7' };
const grade2Row = { id: 'grade-2', levelId: 'level-2', name: 'Kelas 10' };
const gradeSameLevelRow = { id: 'grade-1b', levelId: 'level-1', name: 'Kelas 8' };

const studentRow = {
  id: 'student-1',
  parentId: 'parent-1',
  name: 'Budi',
  gender: 'MALE',
  birthDate: '2012-05-10',
  schoolName: 'SMPN 1',
  gradeId: 'grade-1',
  address: 'Jl. Merdeka',
  latitude: '-7.123456',
  longitude: '110.123456',
  identityNotes: null,
  createdAt: now,
  updatedAt: now,
};

const contextRow = {
  student: studentRow,
  grade: gradeRow,
  level: levelRow,
  parent: parentRow,
};

function selectChain(result: unknown[]) {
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

function mutationChain(result: unknown[]) {
  let current = result;
  const chain: any = {
    set: vi.fn(() => chain),
    values: vi.fn(() => chain),
    where: vi.fn(() => chain),
    returning: vi.fn(() => {
      return chain;
    }),
  };
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(current).then(resolve, reject),
  });
  chain.__setResult = (value: unknown[]) => {
    current = value;
  };
  return chain;
}

function buildService(config: {
  txSelectResults?: unknown[][];
  dbSelectResults?: unknown[][];
  insertResults?: unknown[][];
  updateResults?: unknown[][];
}) {
  const txSelectChains = (config.txSelectResults ?? []).map(selectChain);
  let txSelectIndex = 0;
  const txSelect = vi.fn(() => {
    const chain = txSelectChains[txSelectIndex];
    txSelectIndex += 1;
    if (!chain) throw new Error(`Unexpected tx select #${txSelectIndex}`);
    return chain;
  });

  const insertCalls: Array<{ table: unknown; values: any }> = [];
  let insertIndex = 0;
  const txInsert = vi.fn((table: unknown) => {
    const result = config.insertResults?.[insertIndex] ?? [];
    insertIndex += 1;
    const chain = mutationChain(result);
    const originalValues = chain.values;
    chain.values = vi.fn((values: unknown) => {
      insertCalls.push({ table, values });
      return originalValues(values);
    });
    return chain;
  });

  const updateCalls: Array<{ table: unknown; values: any }> = [];
  let updateIndex = 0;
  const txUpdate = vi.fn((table: unknown) => {
    const result = config.updateResults?.[updateIndex] ?? [];
    updateIndex += 1;
    const chain = mutationChain(result);
    const originalSet = chain.set;
    chain.set = vi.fn((values: unknown) => {
      updateCalls.push({ table, values });
      return originalSet(values);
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

  const dbSelectChains = (config.dbSelectResults ?? []).map(selectChain);
  let dbSelectIndex = 0;
  const dbSelect = vi.fn(() => {
    const chain = dbSelectChains[dbSelectIndex];
    dbSelectIndex += 1;
    if (!chain) throw new Error(`Unexpected db select #${dbSelectIndex}`);
    return chain;
  });

  const db = {
    select: dbSelect,
    insert: txInsert,
    update: txUpdate,
    delete: vi.fn(),
    execute,
    transaction,
  } as unknown as DrizzleDB;

  const activityLogsService = {
    write: vi.fn(async () => 'log-1'),
  } as unknown as ActivityLogsService;

  const service = new StudentsService(db, activityLogsService);
  return {
    service,
    tx,
    insertCalls,
    updateCalls,
    activityLogsService,
    transaction,
  };
}

function createDto(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Budi',
    gender: 'MALE' as const,
    birthDate: '2012-05-10',
    schoolName: 'SMPN 1',
    gradeId: 'grade-1',
    address: 'Jl. Merdeka',
    latitude: -7.123456,
    longitude: 110.123456,
    ...overrides,
  };
}

function detailDbResults() {
  return [[contextRow], []];
}

describe('StudentsService list and detail', () => {
  it('lists students with latest registration', async () => {
    const { service } = buildService({
      dbSelectResults: [
        [
          {
            student: studentRow,
            grade: gradeRow,
            level: levelRow,
            parentName: parentRow.name,
            registrationCount: 2,
            latestRegistrationId: 'reg-2',
            latestRegistrationStatus: 'VERIFIED',
            latestRegistrationSubmittedAt: now,
          },
        ],
        [{ total: 1 }],
      ],
    });

    const result = await service.findAll(parentUser, { page: 1, limit: 20 });
    expect(result.total).toBe(1);
    expect(result.data[0]).toMatchObject({
      id: 'student-1',
      registrationCount: 2,
      latestRegistration: {
        id: 'reg-2',
        status: 'VERIFIED',
      },
    });
  });

  it('returns 404 when PARENT opens another parent student', async () => {
    const { service } = buildService({
      dbSelectResults: [
        [{ ...contextRow, student: { ...studentRow, parentId: 'other' } }],
        [],
      ],
    });
    await expect(service.findOne(parentUser, 'student-1')).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('StudentsService create', () => {
  it('creates a parent student and logs STUDENT_CREATED', async () => {
    const { service, insertCalls, activityLogsService } = buildService({
      txSelectResults: [[{ grade: gradeRow, level: levelRow }]],
      insertResults: [[{ id: 'student-1' }]],
      dbSelectResults: detailDbResults(),
    });

    const result = await service.create(parentUser, createDto());
    expect(result.id).toBe('student-1');
    expect(
      insertCalls.find((call) => call.table === students)?.values,
    ).toMatchObject({ parentId: 'parent-1', gradeId: 'grade-1' });
    expect(activityLogsService.write).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'STUDENT_CREATED' }),
    );
  });

  it('requires active PARENT for ADMIN create', async () => {
    const missing = buildService({ txSelectResults: [[]] });
    await expect(
      missing.service.create(adminUser, createDto({ parentId: 'parent-x' })),
    ).rejects.toThrow(NotFoundException);

    const wrongRole = buildService({
      txSelectResults: [[{ id: 'parent-1', role: 'TUTOR', status: 'ACTIVE' }]],
    });
    await expect(
      wrongRole.service.create(adminUser, createDto({ parentId: 'parent-1' })),
    ).rejects.toThrow(BadRequestException);

    const noParentId = buildService({});
    await expect(noParentId.service.create(adminUser, createDto())).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('StudentsService update', () => {
  it('updates profile fields without level change and does not create adjustment', async () => {
    const { service, updateCalls, insertCalls, activityLogsService } =
      buildService({
        txSelectResults: [[contextRow]],
        dbSelectResults: detailDbResults(),
      });

    await service.update(parentUser, 'student-1', { name: 'Budi Baru' });

    expect(
      updateCalls.find((call) => call.table === students)?.values.name,
    ).toBe('Budi Baru');
    expect(
      insertCalls.some((call) => call.table === scheduleSlotAdjustments),
    ).toBe(false);
    const actions = (activityLogsService.write as any).mock.calls.map(
      (call: any[]) => call[1].action,
    );
    expect(actions).toEqual(['STUDENT_UPDATED']);
  });

  it('allows same-level grade change without termination', async () => {
    const { service, insertCalls } = buildService({
      txSelectResults: [
        [contextRow],
        [{ grade: gradeSameLevelRow, level: levelRow }],
      ],
      dbSelectResults: detailDbResults(),
    });

    await service.update(parentUser, 'student-1', { gradeId: 'grade-1b' });
    expect(
      insertCalls.some((call) => call.table === scheduleSlotAdjustments),
    ).toBe(false);
  });

  it('rejects PARENT level change when VERIFIED registration exists', async () => {
    const { service } = buildService({
      txSelectResults: [
        [contextRow],
        [{ grade: grade2Row, level: level2Row }],
        [{ id: 'reg-1' }],
      ],
    });
    await expect(
      service.update(parentUser, 'student-1', { gradeId: 'grade-2' }),
    ).rejects.toThrow(ConflictException);
  });

  it('allows PARENT level change before VERIFIED and recalculates slot endTime', async () => {
    const { service, updateCalls } = buildService({
      txSelectResults: [
        [contextRow],
        [{ grade: grade2Row, level: level2Row }],
        [],
        [{ sessionDurationMinutes: 120 }],
        [{ id: 'reg-1', status: 'PENDING' }],
        [{ id: 'slot-1', dayOfWeek: 1, startTime: '15:00:00' }],
        [{ slotId: 'slot-1', subjectId: 'subject-1' }],
        [{ id: 'subject-1' }],
        [{ subjectId: 'subject-1' }],
      ],
      dbSelectResults: detailDbResults(),
    });

    await service.update(parentUser, 'student-1', { gradeId: 'grade-2' });
    expect(
      updateCalls.find((call) => call.table === registrationScheduleSlots)
        ?.values.endTime,
    ).toBe('17:00');
  });

  it('rejects ADMIN level change when slot subjects are unavailable', async () => {
    const { service, insertCalls, updateCalls } = buildService({
      txSelectResults: [
        [contextRow],
        [{ grade: grade2Row, level: level2Row }],
        [{ sessionDurationMinutes: 120 }],
        [{ id: 'reg-1', status: 'VERIFIED' }],
        [{ id: 'slot-1', dayOfWeek: 1, startTime: '15:00:00' }],
        [{ slotId: 'slot-1', subjectId: 'subject-1' }],
        [{ id: 'subject-1' }],
        [],
      ],
    });
    await expect(
      service.update(adminUser, 'student-1', { gradeId: 'grade-2' }),
    ).rejects.toThrow(BadRequestException);
    expect(insertCalls).toHaveLength(0);
    expect(updateCalls).toHaveLength(0);
  });

  it('ADMIN level change terminates schedules, cancels offers/requests and logs', async () => {
    const terminationRow = {
      id: 'adj-1',
      scheduleSlotId: 'lesson-slot-1',
      requestId: null,
      source: 'STUDENT_LEVEL_CHANGE',
      kind: 'TERMINATION',
      status: 'ACTIVE',
      effectiveFrom: '2026-01-01',
      effectiveTo: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
      cancelledBy: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: now,
      updatedAt: now,
    };

    const { service, updateCalls, insertCalls, activityLogsService } =
      buildService({
        txSelectResults: [
          [contextRow],
          [{ grade: grade2Row, level: level2Row }],
          [{ sessionDurationMinutes: 120 }],
          [{ id: 'reg-1', status: 'VERIFIED' }],
          [{ id: 'slot-1', dayOfWeek: 1, startTime: '15:00:00' }],
          [{ slotId: 'slot-1', subjectId: 'subject-1' }],
          [{ id: 'subject-1' }],
          [{ subjectId: 'subject-1' }],
          [
            {
              slotId: 'lesson-slot-1',
              registrationSlotId: 'reg-slot-1',
              acceptedOfferId: 'offer-1',
            },
          ],
          [],
          [{ id: 'offer-2', registrationSlotId: 'reg-slot-2' }],
          [{ id: 'req-1', scheduleSlotId: 'lesson-slot-1', status: 'PENDING_RESPONSE' }],
        ],
        insertResults: [[terminationRow]],
        updateResults: [[{ id: 'offer-1' }], [{ id: 'offer-2' }], [{ id: 'req-1' }]],
        dbSelectResults: detailDbResults(),
      });

    await service.update(adminUser, 'student-1', { gradeId: 'grade-2' });

    const adjustmentInsert = insertCalls.find(
      (call) => call.table === scheduleSlotAdjustments,
    );
    expect(adjustmentInsert?.values).toMatchObject({
      source: 'STUDENT_LEVEL_CHANGE',
      requestId: null,
      kind: 'TERMINATION',
      status: 'ACTIVE',
    });
    expect(
      updateCalls.some(
        (call) =>
          call.table === tutorOffers &&
          call.values.supersededAt instanceof Date,
      ),
    ).toBe(true);
    expect(
      updateCalls.some(
        (call) =>
          call.table === tutorOffers && call.values.status === 'CANCELLED',
      ),
    ).toBe(true);
    expect(
      updateCalls.some(
        (call) =>
          call.table === lessonRequests && call.values.status === 'CANCELLED',
      ),
    ).toBe(true);

    const actions = (activityLogsService.write as any).mock.calls.map(
      (call: any[]) => call[1].action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        'ADJUSTMENT_CREATED',
        'TUTOR_OFFER_SUPERSEDED',
        'TUTOR_OFFER_CANCELLED',
        'REQUEST_CANCELLED',
        'STUDENT_UPDATED',
        'STUDENT_LEVEL_CHANGED',
      ]),
    );
  });
});

describe('StudentsService level change impact', () => {
  it('returns impact counts for ADMIN', async () => {
    const { service } = buildService({
      dbSelectResults: [
        [contextRow],
        [{ grade: grade2Row, level: level2Row }],
        [
          { slotId: 'lesson-slot-1', registrationSlotId: 'r1', acceptedOfferId: 'o1' },
          { slotId: 'lesson-slot-2', registrationSlotId: 'r2', acceptedOfferId: 'o2' },
        ],
        [{ id: 'offer-1', registrationSlotId: 'reg-slot-1' }],
        [{ id: 'req-1', scheduleSlotId: 'lesson-slot-1', status: 'PENDING_ADMIN' }],
      ],
    });
    const impact = await service.getLevelChangeImpact(
      adminUser,
      'student-1',
      'grade-2',
    );
    expect(impact).toMatchObject({
      levelChanged: true,
      activeScheduleCount: 2,
      pendingOfferCount: 1,
      pendingRequestCount: 1,
    });
  });

  it('returns levelChanged false when level is the same', async () => {
    const { service } = buildService({
      dbSelectResults: [
        [contextRow],
        [{ grade: gradeSameLevelRow, level: levelRow }],
      ],
    });
    const impact = await service.getLevelChangeImpact(
      parentUser,
      'student-1',
      'grade-1b',
    );
    expect(impact).toMatchObject({
      levelChanged: false,
      activeScheduleCount: 0,
      pendingOfferCount: 0,
      pendingRequestCount: 0,
    });
  });
});
