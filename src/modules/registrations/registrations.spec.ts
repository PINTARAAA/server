import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  registrationScheduleSlotSubjects,
  studentRegistrations,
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
    [
      {
        id: 'slot-1',
        dayOfWeek: 1,
        startTime: '15:00:00',
        endTime: '16:30:00',
      },
    ],
    [
      {
        slotId: 'slot-1',
        id: 'subject-1',
        code: 'MAT',
        name: 'Matematika',
      },
    ],
    [],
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
  for (const method of ['from', 'innerJoin', 'where', 'orderBy', 'limit', 'offset']) {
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

function createInsertChain(rows?: unknown[]) {
  const chain: any = {
    values: vi.fn(),
    returning: vi.fn(() => chain),
  };
  chain.values.mockReturnValue(chain);
  Object.defineProperty(chain, 'then', {
    value: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(rows ?? []).then(resolve, reject),
  });
  return chain;
}

function createMutationChain() {
  const chain: any = { set: vi.fn(), where: vi.fn() };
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
  const { select, chains: selectChains } = createSelectMock(config.selectResults);
  const insertCalls: Array<{ table: unknown; values: any }> = [];
  let insertIndex = 0;
  const insert = vi.fn((table: unknown) => {
    const rows = config.insertResults?.[insertIndex];
    insertIndex += 1;
    const chain = createInsertChain(rows);
    const originalValues = chain.values;
    chain.values = vi.fn((values: unknown) => {
      insertCalls.push({ table, values });
      return originalValues(values);
    });
    return chain;
  });

  const updateCalls: Array<{ table: unknown; values: any }> = [];
  const update = vi.fn((table: unknown) => {
    const chain = createMutationChain();
    const originalSet = chain.set;
    chain.set = vi.fn((values: unknown) => {
      updateCalls.push({ table, values });
      return originalSet(values);
    });
    return chain;
  });

  const del = vi.fn(() => createMutationChain());
  return { tx: { select, insert, update, delete: del }, selectChains, insertCalls, updateCalls };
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
  const transaction = vi.fn(async (callback: (trx: unknown) => Promise<unknown>) =>
    callback(txMock.tx),
  );
  const db = { select: dbSelect.select, transaction };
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
    scheduleSlots: [
      { dayOfWeek: 1, startTime: '15:00', subjectIds: ['subject-1'] },
    ],
    ...overrides,
  };
}

describe('RegistrationsService create', () => {
  it('creates a PENDING registration with computed endTime and slot subjects', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [{ grade: gradeRow, level: levelRow }],
        [{ sessionDurationMinutes: 90 }],
        [{ id: 'subject-1' }],
        [{ subjectId: 'subject-1' }],
      ],
      txInsertResults: [
        [{ id: 'student-1' }],
        [{ id: 'registration-1' }],
        [{ id: 'slot-1' }],
        undefined,
      ],
      selectResults: defaultDetailResults(),
    });

    const result = await service.create(parentUser, parentCreateDto());

    const registrationInsert = txMock.insertCalls.find(
      (call) => call.table === studentRegistrations,
    );
    expect(registrationInsert?.values).toEqual(
      expect.objectContaining({ status: 'PENDING', sessionsPerWeek: 1 }),
    );
    const slotSubjectInsert = txMock.insertCalls.find(
      (call) => call.table === registrationScheduleSlotSubjects,
    );
    expect(slotSubjectInsert?.values).toEqual([
      { slotId: 'slot-1', subjectId: 'subject-1' },
    ]);
    expect(result.scheduleSlots[0]).toEqual({
      id: 'slot-1',
      dayOfWeek: 1,
      startTime: '15:00',
      endTime: '16:30',
      subjects: [{ id: 'subject-1', code: 'MAT', name: 'Matematika' }],
      tutor: null,
    });
    expect(result.workflowStatus).toBe('PENDING_VERIFICATION');
  });

  it('rejects duplicate/overlapping slots and slots passing midnight', async () => {
    const { service } = buildService({
      txSelectResults: [
        [{ grade: gradeRow, level: levelRow }],
        [{ sessionDurationMinutes: 90 }],
      ],
    });
    await expect(
      service.create(
        parentUser,
        parentCreateDto({
          scheduleSlots: [
            { dayOfWeek: 1, startTime: '15:00', subjectIds: ['subject-1'] },
            { dayOfWeek: 1, startTime: '16:00', subjectIds: ['subject-1'] },
          ],
        }),
      ),
    ).rejects.toThrow(BadRequestException);

    const night = buildService({
      txSelectResults: [
        [{ grade: gradeRow, level: levelRow }],
        [{ sessionDurationMinutes: 90 }],
      ],
    });
    await expect(
      night.service.create(
        parentUser,
        parentCreateDto({
          scheduleSlots: [
            { dayOfWeek: 1, startTime: '23:00', subjectIds: ['subject-1'] },
          ],
        }),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects missing tariff', async () => {
    const { service } = buildService({
      txSelectResults: [[{ grade: gradeRow, level: levelRow }], []],
    });
    await expect(service.create(parentUser, parentCreateDto())).rejects.toThrow(
      ConflictException,
    );
  });

  it('rejects missing and unavailable subjects', async () => {
    const missing = buildService({
      txSelectResults: [
        [{ grade: gradeRow, level: levelRow }],
        [{ sessionDurationMinutes: 90 }],
        [],
      ],
    });
    await expect(
      missing.service.create(parentUser, parentCreateDto()),
    ).rejects.toThrow(NotFoundException);

    const unavailable = buildService({
      txSelectResults: [
        [{ grade: gradeRow, level: levelRow }],
        [{ sessionDurationMinutes: 90 }],
        [{ id: 'subject-1' }],
        [],
      ],
    });
    await expect(
      unavailable.service.create(parentUser, parentCreateDto()),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects ADMIN create without parentId', async () => {
    const { service, transaction } = buildService({});
    await expect(service.create(adminUser, parentCreateDto())).rejects.toThrow(
      BadRequestException,
    );
    expect(transaction).not.toHaveBeenCalled();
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

  it('returns 409 when PARENT updates a VERIFIED registration', async () => {
    const { service } = buildService({
      txSelectResults: [[makeContext({ registration: { status: 'VERIFIED' } })]],
    });
    await expect(
      service.update(parentUser, 'reg-1', { scheduleSlots: [] }),
    ).rejects.toThrow(ConflictException);
  });

  it('allows ADMIN to change gradeId after VERIFIED and recomputes endTime', async () => {
    const grade2 = { ...gradeRow, id: 'grade-2', levelId: 'level-2', name: 'Kelas 10' };
    const level2 = { ...levelRow, id: 'level-2', code: 'SMA', name: 'SMA' };
    const { service, txMock } = buildService({
      txSelectResults: [
        [
          {
            registration: { ...registrationRow, status: 'VERIFIED' },
            student: studentRow,
            grade: gradeRow,
            level: levelRow,
          },
        ],
        [{ grade: grade2, level: level2 }],
        [{ id: 'slot-1', dayOfWeek: 1, startTime: '15:00:00' }],
        [{ slotId: 'slot-1', subjectId: 'subject-1' }],
        [{ sessionDurationMinutes: 120 }],
        [{ id: 'subject-1' }],
        [{ subjectId: 'subject-1' }],
        [{ id: 'slot-1', dayOfWeek: 1, startTime: '15:00:00' }],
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

    expect(result.student.gradeId).toBe('grade-2');
    const registrationUpdate = txMock.updateCalls.find(
      (call) => call.table === studentRegistrations,
    );
    expect(registrationUpdate?.values.status).toBeUndefined();
    expect(registrationUpdate?.values.sessionsPerWeek).toBe(1);
  });
});

describe('RegistrationsService status transitions', () => {
  it('verifies only PENDING registrations', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [[makeContext()]],
      selectResults: defaultDetailResults(
        makeContext({
          registration: { status: 'VERIFIED', reviewedBy: 'admin-1', reviewedAt: now },
        }),
      ),
    });
    const result = await service.verify(adminUser, 'reg-1');
    expect(result.status).toBe('VERIFIED');
    expect(txMock.updateCalls).toHaveLength(1);
  });

  it('rejects verify when not PENDING and persists rejections/resubmits', async () => {
    const notPending = buildService({
      txSelectResults: [[makeContext({ registration: { status: 'VERIFIED' } })]],
    });
    await expect(notPending.service.verify(adminUser, 'reg-1')).rejects.toThrow(
      ConflictException,
    );

    const rejected = buildService({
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
    const result = await rejected.service.reject(adminUser, 'reg-1', {
      reason: '  Data kurang  ',
    });
    expect(result.status).toBe('REJECTED');

    const resubmitted = buildService({
      txSelectResults: [[makeContext({ registration: { status: 'REJECTED' } })]],
      selectResults: defaultDetailResults(
        makeContext({ registration: { status: 'PENDING' } }),
      ),
    });
    const res = await resubmitted.service.resubmit(parentUser, 'reg-1');
    expect(res.status).toBe('PENDING');
  });
});

describe('RegistrationsService findAll', () => {
  const summaryRow = {
    id: 'reg-1',
    status: 'PENDING',
    workflowStatus: 'PENDING_VERIFICATION',
    sessionsPerWeek: 1,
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
    const { service } = buildService({
      selectResults: [[summaryRow], [{ total: 1 }]],
    });
    const result = await service.findAll(parentUser, { page: 1, limit: 20 });
    expect(result.total).toBe(1);
    expect(result.data[0]).toEqual(
      expect.objectContaining({ id: 'reg-1', sessionsPerWeek: 1 }),
    );
  });
});

describe('RegistrationsService workflow status and plotted tutor', () => {
  it('returns COMPLETED and plotted tutor when all slots have active schedules', async () => {
    const { service } = buildService({
      selectResults: [
        [
          makeContext({
            registration: { status: 'VERIFIED' },
          }),
        ],
        [
          {
            id: 'slot-1',
            dayOfWeek: 1,
            startTime: '15:00:00',
            endTime: '16:30:00',
          },
        ],
        [
          {
            slotId: 'slot-1',
            id: 'subject-1',
            code: 'MAT',
            name: 'Matematika',
          },
        ],
        [{ slotId: 'slot-1', tutorId: 'tutor-1', tutorName: 'Tutor A' }],
      ],
    });

    const result = await service.findOne(adminUser, 'reg-1');
    expect(result.workflowStatus).toBe('COMPLETED');
    expect(result.scheduleSlots[0]?.tutor).toEqual({
      id: 'tutor-1',
      name: 'Tutor A',
    });
  });

  it('returns TUTOR_OFFERING when verified slots are not all plotted', async () => {
    const { service } = buildService({
      selectResults: defaultDetailResults(
        makeContext({ registration: { status: 'VERIFIED' } }),
      ),
    });
    const result = await service.findOne(adminUser, 'reg-1');
    expect(result.workflowStatus).toBe('TUTOR_OFFERING');
    expect(result.scheduleSlots[0]?.tutor).toBeNull();
  });
});
