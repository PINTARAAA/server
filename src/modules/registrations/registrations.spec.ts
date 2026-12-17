import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { inspect } from 'node:util';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  studentRegistrations,
  students,
} from '../../infrastructure/database/schema/index.js';
import { RegistrationsService } from './registrations.service.js';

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

const registrationRow = {
  id: 'reg-1',
  studentId: 'student-1',
  status: 'PENDING',
  sessionsPerWeek: 1,
  rejectionReason: null,
  reviewedBy: null,
  reviewedAt: null,
  submittedAt: now,
  createdAt: now,
  updatedAt: now,
};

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

const gradeRow = {
  id: 'grade-1',
  levelId: 'level-1',
  name: 'Kelas 7',
  sortOrder: 1,
  isActive: true,
  createdAt: now,
  updatedAt: now,
};

const levelRow = {
  id: 'level-1',
  code: 'SMP',
  name: 'Sekolah Menengah Pertama',
  sortOrder: 1,
  isActive: true,
  createdAt: now,
  updatedAt: now,
};

const parentRow = {
  id: 'parent-1',
  name: 'Ibu Budi',
  email: 'ibu.budi@example.com',
  phone: '+6281234567890',
  passwordHash: 'hash',
  role: 'PARENT',
  status: 'ACTIVE',
  tokenVersion: 0,
  createdAt: now,
  updatedAt: now,
};

function makeContext(overrides?: {
  registration?: Record<string, unknown>;
  student?: Record<string, unknown>;
  grade?: Record<string, unknown>;
  level?: Record<string, unknown>;
  parent?: Record<string, unknown>;
}) {
  return {
    registration: { ...registrationRow, ...overrides?.registration },
    student: { ...studentRow, ...overrides?.student },
    grade: { ...gradeRow, ...overrides?.grade },
    level: { ...levelRow, ...overrides?.level },
    parent: { ...parentRow, ...overrides?.parent },
  };
}

function defaultDetailResults(context = makeContext()) {
  return [
    [context],
    [{ id: 'subject-1', code: 'MAT', name: 'Matematika' }],
    [
      {
        id: 'slot-1',
        dayOfWeek: 1,
        startTime: '15:00:00',
        endTime: '16:30:00',
      },
    ],
  ];
}

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    innerJoin: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
  };
  chain.from.mockReturnValue(chain);
  chain.innerJoin.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  chain.offset.mockReturnValue(chain);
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

function createInsertChain(rows?: unknown[]) {
  let result: unknown = rows;
  const chain: any = {
    values: vi.fn(),
    returning: vi.fn(() => {
      result = rows ?? [];
      return chain;
    }),
  };
  chain.values.mockReturnValue(chain);
  Object.defineProperty(chain, 'then', {
    value: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function createMutationChain() {
  const chain: any = {
    set: vi.fn(),
    where: vi.fn(),
  };
  chain.set.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  Object.defineProperty(chain, 'then', {
    value: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve([]).then(resolve, reject),
  });
  return chain;
}

function createTxMock(config: {
  selectResults: unknown[][];
  insertResults?: Array<unknown[] | undefined>;
}) {
  const { select, chains: selectChains } = createSelectMock(
    config.selectResults,
  );
  const insertCalls: Array<{ table: unknown; values: any }> = [];
  const insertChains: any[] = [];
  let insertIndex = 0;
  const insert = vi.fn((table: unknown) => {
    const rows = config.insertResults?.[insertIndex];
    insertIndex += 1;
    const chain = createInsertChain(rows);
    insertChains.push(chain);
    chain.values = vi.fn((values: unknown) => {
      insertCalls.push({ table, values });
      return chain;
    });
    return chain;
  });

  const updateCalls: Array<{ table: unknown; values: any }> = [];
  const updateChains: any[] = [];
  const update = vi.fn((table: unknown) => {
    const chain = createMutationChain();
    updateChains.push(chain);
    const originalSet = chain.set;
    chain.set = vi.fn((values: unknown) => {
      updateCalls.push({ table, values });
      return originalSet(values);
    });
    return chain;
  });

  const deleteChains: any[] = [];
  const del = vi.fn(() => {
    const chain = createMutationChain();
    deleteChains.push(chain);
    return chain;
  });

  return {
    tx: { select, insert, update, delete: del },
    selectChains,
    insertCalls,
    insertChains,
    updateCalls,
    updateChains,
    deleteChains,
  };
}

function buildService(config: {
  txSelectResults?: unknown[][];
  txInsertResults?: Array<unknown[] | undefined>;
  selectResults?: unknown[][];
}) {
  const txMock = createTxMock({
    selectResults: config.txSelectResults ?? [],
    insertResults: config.txInsertResults,
  });
  const dbSelect = createSelectMock(config.selectResults ?? []);
  const transaction = vi.fn(
    async (callback: (trx: unknown) => Promise<unknown>) => callback(txMock.tx),
  );
  const db = {
    select: dbSelect.select,
    transaction,
  };
  const service = new RegistrationsService(db as unknown as DrizzleDB);
  return { service, db, dbSelect, txMock, transaction };
}

function parentCreateDto(overrides?: Record<string, unknown>) {
  return {
    student: {
      name: 'Budi',
      gender: 'MALE' as const,
      birthDate: '2012-05-10',
      schoolName: 'SMPN 1',
      gradeId: 'grade-1',
      address: 'Jl. Merdeka',
      latitude: -7.1,
      longitude: 110.1,
    },
    sessionsPerWeek: 1,
    subjects: ['subject-1'],
    scheduleSlots: [{ dayOfWeek: 1, startTime: '15:00', endTime: '16:30' }],
    ...overrides,
  };
}

describe('RegistrationsService create', () => {
  it('creates a PENDING registration for PARENT and ignores parentId', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [{ grade: gradeRow, level: levelRow }],
        [{ id: 'subject-1' }],
        [{ subjectId: 'subject-1' }],
      ],
      txInsertResults: [
        [{ id: 'student-1' }],
        [{ id: 'registration-1' }],
        undefined,
        undefined,
      ],
      selectResults: defaultDetailResults(),
    });

    const result = await service.create(parentUser, {
      ...parentCreateDto(),
      parentId: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    });

    const studentInsert = txMock.insertCalls.find(
      (call) => call.table === students,
    );
    expect(studentInsert?.values.parentId).toBe('parent-1');
    const registrationInsert = txMock.insertCalls.find(
      (call) => call.table === studentRegistrations,
    );
    expect(registrationInsert?.values).toEqual(
      expect.objectContaining({
        status: 'PENDING',
        reviewedBy: null,
        reviewedAt: null,
      }),
    );
    expect(result.id).toBe('reg-1');
    expect(result.parent).toEqual({
      id: 'parent-1',
      name: 'Ibu Budi',
      email: 'ibu.budi@example.com',
      phone: '+6281234567890',
    });
    expect(result.student.latitude).toBe(-7.123456);
    expect(result.scheduleSlots[0]).toEqual({
      id: 'slot-1',
      dayOfWeek: 1,
      startTime: '15:00',
      endTime: '16:30',
    });
  });

  it('creates a VERIFIED registration for ADMIN with active PARENT target', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [{ id: 'parent-1', role: 'PARENT', status: 'ACTIVE' }],
        [{ grade: gradeRow, level: levelRow }],
        [{ id: 'subject-1' }],
        [{ subjectId: 'subject-1' }],
      ],
      txInsertResults: [
        [{ id: 'student-1' }],
        [{ id: 'registration-1' }],
        undefined,
        undefined,
      ],
      selectResults: defaultDetailResults(
        makeContext({
          registration: {
            status: 'VERIFIED',
            reviewedBy: 'admin-1',
            reviewedAt: now,
          },
        }),
      ),
    });

    await service.create(adminUser, {
      ...parentCreateDto(),
      parentId: 'parent-1',
    });

    const registrationInsert = txMock.insertCalls.find(
      (call) => call.table === studentRegistrations,
    );
    expect(registrationInsert?.values).toEqual(
      expect.objectContaining({
        status: 'VERIFIED',
        reviewedBy: 'admin-1',
      }),
    );
    expect(registrationInsert?.values.reviewedAt).toBeInstanceOf(Date);
  });

  it('rejects ADMIN create without parentId', async () => {
    const { service, transaction } = buildService({});

    await expect(service.create(adminUser, parentCreateDto())).rejects.toThrow(
      BadRequestException,
    );
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects ADMIN create when target is not an active PARENT', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [[{ id: 'parent-1', role: 'TUTOR', status: 'ACTIVE' }]],
    });

    await expect(
      service.create(adminUser, { ...parentCreateDto(), parentId: 'parent-1' }),
    ).rejects.toThrow(BadRequestException);
    expect(txMock.insertCalls).toHaveLength(0);
  });

  it('rejects ADMIN create when target parent does not exist', async () => {
    const { service } = buildService({
      txSelectResults: [[]],
    });

    await expect(
      service.create(adminUser, {
        ...parentCreateDto(),
        parentId: 'parent-404',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects missing subjects with 404', async () => {
    const { service } = buildService({
      txSelectResults: [[{ grade: gradeRow, level: levelRow }], []],
    });

    await expect(service.create(parentUser, parentCreateDto())).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects subjects unavailable for the student level with 400', async () => {
    const { service } = buildService({
      txSelectResults: [
        [{ grade: gradeRow, level: levelRow }],
        [{ id: 'subject-1' }],
        [],
      ],
    });

    await expect(service.create(parentUser, parentCreateDto())).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects when schedule slots are fewer than sessionsPerWeek', async () => {
    const { service } = buildService({
      txSelectResults: [
        [{ grade: gradeRow, level: levelRow }],
        [{ id: 'subject-1' }],
        [{ subjectId: 'subject-1' }],
      ],
    });

    await expect(
      service.create(parentUser, parentCreateDto({ sessionsPerWeek: 2 })),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('RegistrationsService access and update', () => {
  it('returns 404 when PARENT views another parent registration', async () => {
    const { service } = buildService({
      selectResults: defaultDetailResults(
        makeContext({ student: { parentId: 'other-parent' } }),
      ),
    });

    await expect(service.findOne(parentUser, 'reg-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns 404 when PARENT updates another parent registration', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [makeContext({ student: { parentId: 'other-parent' } })],
      ],
    });

    await expect(
      service.update(parentUser, 'reg-1', { sessionsPerWeek: 2 }),
    ).rejects.toThrow(NotFoundException);
    expect(txMock.updateCalls).toHaveLength(0);
  });

  it('returns 409 when PARENT updates a VERIFIED registration', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [makeContext({ registration: { status: 'VERIFIED' } })],
      ],
    });

    await expect(
      service.update(parentUser, 'reg-1', { sessionsPerWeek: 2 }),
    ).rejects.toThrow(ConflictException);
    expect(txMock.updateCalls).toHaveLength(0);
  });

  it('allows ADMIN to change gradeId after VERIFIED, revalidates subjects, and creates no new registration', async () => {
    const grade2 = {
      ...gradeRow,
      id: 'grade-2',
      levelId: 'level-2',
      name: 'Kelas 10',
    };
    const level2 = {
      ...levelRow,
      id: 'level-2',
      code: 'SMA',
      name: 'Sekolah Menengah Atas',
    };
    const { service, txMock } = buildService({
      txSelectResults: [
        [makeContext({ registration: { status: 'VERIFIED' } })],
        [{ subjectId: 'subject-1' }],
        [{ grade: grade2, level: level2 }],
        [{ id: 'subject-1' }],
        [{ subjectId: 'subject-1' }],
        [{ dayOfWeek: 1, startTime: '15:00:00', endTime: '16:30:00' }],
      ],
      selectResults: defaultDetailResults(
        makeContext({
          registration: { status: 'VERIFIED' },
          student: { gradeId: 'grade-2' },
          grade: grade2,
          level: level2,
        }),
      ),
    });

    const result = await service.update(adminUser, 'reg-1', {
      student: { gradeId: 'grade-2' },
    });

    expect(result.id).toBe('reg-1');
    expect(result.student.gradeId).toBe('grade-2');
    expect(txMock.insertCalls).toHaveLength(0);

    const studentUpdate = txMock.updateCalls.find(
      (call) => call.table === students,
    );
    expect(studentUpdate?.values.gradeId).toBe('grade-2');
    const registrationUpdate = txMock.updateCalls.find(
      (call) => call.table === studentRegistrations,
    );
    expect(registrationUpdate?.values.status).toBeUndefined();
    expect(registrationUpdate?.values.reviewedBy).toBeUndefined();
    expect(registrationUpdate?.values.reviewedAt).toBeUndefined();

    const relationQuery = txMock.selectChains[4]?.where.mock.calls[0]?.[0];
    expect(inspect(relationQuery, { depth: 10 })).toContain('level-2');
  });
});

describe('RegistrationsService status transitions', () => {
  it('verifies only PENDING registrations', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [[makeContext()]],
      selectResults: defaultDetailResults(
        makeContext({
          registration: {
            status: 'VERIFIED',
            reviewedBy: 'admin-1',
            reviewedAt: now,
          },
        }),
      ),
    });

    const result = await service.verify(adminUser, 'reg-1');

    expect(result.status).toBe('VERIFIED');
    const update = txMock.updateCalls.find(
      (call) => call.table === studentRegistrations,
    );
    expect(update?.values).toEqual(
      expect.objectContaining({ status: 'VERIFIED', reviewedBy: 'admin-1' }),
    );
    expect(update?.values.reviewedAt).toBeInstanceOf(Date);
  });

  it('rejects verify when registration is not PENDING', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [makeContext({ registration: { status: 'VERIFIED' } })],
      ],
    });

    await expect(service.verify(adminUser, 'reg-1')).rejects.toThrow(
      ConflictException,
    );
    expect(txMock.updateCalls).toHaveLength(0);
  });

  it('rejects PENDING registration with trimmed reason', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [[makeContext()]],
      selectResults: defaultDetailResults(
        makeContext({
          registration: {
            status: 'REJECTED',
            rejectionReason: 'Data kurang',
            reviewedBy: 'admin-1',
            reviewedAt: now,
          },
        }),
      ),
    });

    const result = await service.reject(adminUser, 'reg-1', {
      reason: '  Data kurang  ',
    });

    expect(result.status).toBe('REJECTED');
    const update = txMock.updateCalls.find(
      (call) => call.table === studentRegistrations,
    );
    expect(update?.values).toEqual(
      expect.objectContaining({
        status: 'REJECTED',
        rejectionReason: 'Data kurang',
        reviewedBy: 'admin-1',
      }),
    );
  });

  it('rejects reject when registration is not PENDING', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [makeContext({ registration: { status: 'REJECTED' } })],
      ],
    });

    await expect(
      service.reject(adminUser, 'reg-1', { reason: 'alasan' }),
    ).rejects.toThrow(ConflictException);
    expect(txMock.updateCalls).toHaveLength(0);
  });

  it('resubmits REJECTED registration and clears rejection and review fields', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [
          makeContext({
            registration: {
              status: 'REJECTED',
              rejectionReason: 'Data kurang',
              reviewedBy: 'admin-1',
              reviewedAt: now,
            },
          }),
        ],
      ],
      selectResults: defaultDetailResults(
        makeContext({ registration: { status: 'PENDING' } }),
      ),
    });

    const result = await service.resubmit(parentUser, 'reg-1');

    expect(result.status).toBe('PENDING');
    const update = txMock.updateCalls.find(
      (call) => call.table === studentRegistrations,
    );
    expect(update?.values).toEqual(
      expect.objectContaining({
        status: 'PENDING',
        rejectionReason: null,
        reviewedBy: null,
        reviewedAt: null,
      }),
    );
    expect(update?.values.submittedAt).toBeInstanceOf(Date);
    expect(update?.values.updatedAt).toBeInstanceOf(Date);
  });

  it('rejects resubmit when registration is not REJECTED', async () => {
    const { service } = buildService({
      txSelectResults: [[makeContext({ registration: { status: 'PENDING' } })]],
    });

    await expect(service.resubmit(parentUser, 'reg-1')).rejects.toThrow(
      ConflictException,
    );
  });
});

describe('RegistrationsService findAll', () => {
  const summaryRow = {
    id: 'reg-1',
    status: 'PENDING',
    sessionsPerWeek: 4,
    studentId: 'student-1',
    studentName: 'Budi',
    gradeId: 'grade-1',
    gradeName: 'Kelas 7',
    levelId: 'level-1',
    levelCode: 'SMP',
    levelName: 'Sekolah Menengah Pertama',
    parentId: 'parent-1',
    parentName: 'Ibu Budi',
    submittedAt: now,
    reviewedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  it('filters PARENT list by the current user parent_id', async () => {
    const { service, dbSelect } = buildService({
      selectResults: [[summaryRow], [{ total: 1 }]],
    });

    const result = await service.findAll(parentUser, { page: 1, limit: 20 });

    expect(result.total).toBe(1);
    expect(result.page).toBe(1);
    expect(result.totalPages).toBe(1);
    expect(result.data[0]).toEqual(
      expect.objectContaining({
        id: 'reg-1',
        sessionsPerWeek: 4,
        submittedAt: now.toISOString(),
        reviewedAt: null,
      }),
    );

    const rowsWhere = dbSelect.chains[0]?.where.mock.calls[0]?.[0];
    const countWhere = dbSelect.chains[1]?.where.mock.calls[0]?.[0];
    expect(inspect(rowsWhere, { depth: 10 })).toContain('parent-1');
    expect(inspect(countWhere, { depth: 10 })).toContain('parent-1');
  });

  it('does not apply parent filter for ADMIN', async () => {
    const { service, dbSelect } = buildService({
      selectResults: [[summaryRow], [{ total: 1 }]],
    });

    await service.findAll(adminUser, { page: 1, limit: 20 });

    expect(dbSelect.chains[0]?.where).toHaveBeenCalledWith(undefined);
    expect(dbSelect.chains[1]?.where).toHaveBeenCalledWith(undefined);
  });
});
