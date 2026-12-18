import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  tutorAvailabilities,
  tutorProfiles,
  tutorSubjects,
} from '../../infrastructure/database/schema/index.js';
import { TutorsService } from './tutors.service.js';

const now = new Date('2026-01-01T00:00:00.000Z');

const tutorUser: AuthUser = {
  id: 'tutor-1',
  role: 'TUTOR',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

const profileContext = {
  userId: 'tutor-1',
  role: 'TUTOR',
  name: 'Tutor Satu',
  email: 'tutor@example.com',
  phone: null,
  status: 'ACTIVE',
  bio: null,
  lastEducation: null,
  address: null,
  latitude: '-7.123456',
  longitude: '110.123456',
  createdAt: now,
  updatedAt: now,
};

const subjectRow = {
  subjectId: 'subject-1',
  subjectCode: 'MAT',
  subjectName: 'Matematika',
  levelId: 'level-1',
  levelCode: 'SMP',
  levelName: 'Sekolah Menengah Pertama',
};

const availabilityRow = {
  id: 'slot-1',
  dayOfWeek: 1,
  startTime: '15:00:00',
  endTime: '18:00:00',
};

function createThenable(chain: any, result: unknown[]) {
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function createQueryChain(result: unknown[]) {
  const chain: any = {};
  for (const method of ['from', 'innerJoin', 'leftJoin', 'where', 'orderBy', 'limit', 'offset']) {
    chain[method] = vi.fn(() => chain);
  }
  return createThenable(chain, result);
}

function createSelectMock(results: unknown[][]) {
  const chains = results.map((result) => createQueryChain(result));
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

function createInsertChain(table: unknown, result: unknown[], calls: Array<{ table: unknown; values: any }>) {
  const chain: any = {};
  chain.values = vi.fn((values: unknown) => {
    calls.push({ table, values });
    return chain;
  });
  chain.returning = vi.fn(() => chain);
  chain.onConflictDoNothing = vi.fn(() => chain);
  return createThenable(chain, result);
}

function createMutationChain(result: unknown[] = []) {
  const chain: any = {};
  chain.set = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  return createThenable(chain, result);
}

function createTxMock(config: {
  selectResults?: unknown[][];
  insertResults?: unknown[][];
}) {
  const { select } = createSelectMock(config.selectResults ?? []);
  const insertCalls: Array<{ table: unknown; values: any }> = [];
  const deleteCalls: Array<{ table: unknown }> = [];
  let insertIndex = 0;
  const insert = vi.fn((table: unknown) => {
    const result = config.insertResults?.[insertIndex] ?? [];
    insertIndex += 1;
    return createInsertChain(table, result, insertCalls);
  });
  const del = vi.fn((table: unknown) => {
    deleteCalls.push({ table });
    return createMutationChain();
  });
  return { tx: { select, insert, delete: del }, insertCalls, deleteCalls };
}

function buildService(config: {
  selectResults?: unknown[][];
  txSelectResults?: unknown[][];
  txInsertResults?: unknown[][];
}) {
  const dbSelect = createSelectMock(config.selectResults ?? []);
  const txMock = createTxMock({
    selectResults: config.txSelectResults ?? [],
    insertResults: config.txInsertResults,
  });
  const transaction = vi.fn(async (callback: (trx: unknown) => Promise<unknown>) =>
    callback(txMock.tx),
  );
  const updateCalls: Array<{ table: unknown; values: any }> = [];
  const update = vi.fn((table: unknown) => {
    const chain = createMutationChain();
    const set = vi.fn((values: unknown) => {
      updateCalls.push({ table, values });
      return chain;
    });
    chain.set = set;
    return chain;
  });
  const insertCalls: Array<{ table: unknown; values: any }> = [];
  const insert = vi.fn((table: unknown) =>
    createInsertChain(table, [], insertCalls),
  );
  const db = {
    select: dbSelect.select,
    transaction,
    update,
    insert,
  };
  const service = new TutorsService(db as unknown as DrizzleDB);
  return { service, db, update, updateCalls, insert, insertCalls, transaction, txMock };
}

describe('TutorsService profile', () => {
  it('creates a missing profile row when getting /tutors/me', async () => {
    const { service, insertCalls } = buildService({
      selectResults: [
        [],
        [{ id: 'tutor-1', role: 'TUTOR' }],
        [],
        [profileContext],
        [subjectRow],
        [availabilityRow],
      ],
    });

    const result = await service.getMe(tutorUser);

    expect(insertCalls).toEqual([
      { table: tutorProfiles, values: { userId: 'tutor-1' } },
    ]);
    expect(result.userId).toBe('tutor-1');
    expect(result.latitude).toBe(-7.123456);
    expect(result.subjects).toEqual([subjectRow]);
    expect(result.availability).toEqual([
      { id: 'slot-1', dayOfWeek: 1, startTime: '15:00', endTime: '18:00' },
    ]);
  });

  it('returns 404 for a non-tutor user on admin detail', async () => {
    const { service } = buildService({ selectResults: [[]] });

    await expect(service.findOne('parent-1')).rejects.toThrow(NotFoundException);
  });

  it('rejects partial coordinate updates', async () => {
    const { service, update } = buildService({
      selectResults: [[profileContext]],
    });

    await expect(
      service.updateMe(tutorUser, { latitude: null }),
    ).rejects.toThrow(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });

  it('clears both coordinates and trims bio', async () => {
    const updatedContext = {
      ...profileContext,
      bio: 'Hello',
      lastEducation: 'S1 Pendidikan Matematika Universitas Surabaya',
      latitude: null,
      longitude: null,
    };
    const { service, updateCalls } = buildService({
      selectResults: [
        [profileContext],
        [updatedContext],
        [],
        [],
      ],
    });

    const result = await service.updateMe(tutorUser, {
      bio: '  Hello  ',
      lastEducation: '  S1 Pendidikan Matematika Universitas Surabaya  ',
      latitude: null,
      longitude: null,
    });

    expect(updateCalls[0]?.table).toBe(tutorProfiles);
    expect(updateCalls[0]?.values).toEqual(
      expect.objectContaining({
        bio: 'Hello',
        lastEducation: 'S1 Pendidikan Matematika Universitas Surabaya',
        latitude: null,
        longitude: null,
      }),
    );
    expect(result.latitude).toBeNull();
    expect(result.longitude).toBeNull();
    expect(result.bio).toBe('Hello');
    expect(result.lastEducation).toBe('S1 Pendidikan Matematika Universitas Surabaya');
  });

  it('rejects blank last education', async () => {
    const { service, update } = buildService({
      selectResults: [[profileContext]],
    });

    await expect(
      service.updateMe(tutorUser, { lastEducation: '   ' }),
    ).rejects.toThrow(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('TutorsService subjects', () => {
  it('rejects duplicate subject-level pairs', async () => {
    const { service, transaction } = buildService({});

    await expect(
      service.replaceMySubjects(tutorUser, {
        subjects: [
          { subjectId: 'subject-1', levelId: 'level-1' },
          { subjectId: 'subject-1', levelId: 'level-1' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects subject-level pairs not in subject_levels with 409', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [{ id: 'tutor-1', role: 'TUTOR' }],
        [{ id: 'subject-1' }],
        [{ id: 'level-1' }],
        [],
      ],
    });

    await expect(
      service.replaceMySubjects(tutorUser, {
        subjects: [{ subjectId: 'subject-1', levelId: 'level-1' }],
      }),
    ).rejects.toThrow(ConflictException);
    expect(txMock.deleteCalls).toHaveLength(0);
    expect(txMock.insertCalls).toHaveLength(0);
  });

  it('rejects missing subjects with 404', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [{ id: 'tutor-1', role: 'TUTOR' }],
        [],
      ],
    });

    await expect(
      service.replaceMySubjects(tutorUser, {
        subjects: [{ subjectId: 'subject-404', levelId: 'level-1' }],
      }),
    ).rejects.toThrow(NotFoundException);
    expect(txMock.deleteCalls).toHaveLength(0);
  });

  it('replaces all subjects atomically and returns mapped pairs', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [
        [{ id: 'tutor-1', role: 'TUTOR' }],
        [{ id: 'subject-1' }],
        [{ id: 'level-1' }],
        [{ subjectId: 'subject-1', levelId: 'level-1' }],
      ],
      selectResults: [[subjectRow]],
    });

    const result = await service.replaceMySubjects(tutorUser, {
      subjects: [{ subjectId: 'subject-1', levelId: 'level-1' }],
    });

    expect(txMock.deleteCalls).toEqual([{ table: tutorSubjects }]);
    expect(txMock.insertCalls).toEqual([
      {
        table: tutorSubjects,
        values: [
          { tutorId: 'tutor-1', subjectId: 'subject-1', levelId: 'level-1' },
        ],
      },
    ]);
    expect(result).toEqual([subjectRow]);
  });

  it('allows an empty subject list', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [[{ id: 'tutor-1', role: 'TUTOR' }]],
      selectResults: [[]],
    });

    const result = await service.replaceMySubjects(tutorUser, { subjects: [] });

    expect(result).toEqual([]);
    expect(txMock.deleteCalls).toEqual([{ table: tutorSubjects }]);
    expect(txMock.insertCalls).toHaveLength(0);
  });
});

describe('TutorsService availability', () => {
  it('rejects end time before or equal to start time', async () => {
    const { service, transaction } = buildService({});

    await expect(
      service.replaceMyAvailability(tutorUser, {
        slots: [{ dayOfWeek: 1, startTime: '15:00', endTime: '15:00' }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects overlapping slots on the same day', async () => {
    const { service, transaction } = buildService({});

    await expect(
      service.replaceMyAvailability(tutorUser, {
        slots: [
          { dayOfWeek: 1, startTime: '15:00', endTime: '17:00' },
          { dayOfWeek: 1, startTime: '16:00', endTime: '18:00' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('allows adjacent slots and replaces availability', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [[{ id: 'tutor-1', role: 'TUTOR' }]],
      selectResults: [[availabilityRow]],
    });

    const result = await service.replaceMyAvailability(tutorUser, {
      slots: [
        { dayOfWeek: 1, startTime: '15:00', endTime: '16:00' },
        { dayOfWeek: 1, startTime: '16:00', endTime: '18:00' },
      ],
    });

    expect(txMock.deleteCalls).toEqual([{ table: tutorAvailabilities }]);
    expect(txMock.insertCalls).toEqual([
      {
        table: tutorAvailabilities,
        values: [
          { tutorId: 'tutor-1', dayOfWeek: 1, startTime: '15:00', endTime: '16:00' },
          { tutorId: 'tutor-1', dayOfWeek: 1, startTime: '16:00', endTime: '18:00' },
        ],
      },
    ]);
    expect(result).toEqual([
      { id: 'slot-1', dayOfWeek: 1, startTime: '15:00', endTime: '18:00' },
    ]);
  });

  it('allows an empty availability list', async () => {
    const { service, txMock } = buildService({
      txSelectResults: [[{ id: 'tutor-1', role: 'TUTOR' }]],
      selectResults: [[]],
    });

    const result = await service.replaceMyAvailability(tutorUser, { slots: [] });

    expect(result).toEqual([]);
    expect(txMock.deleteCalls).toEqual([{ table: tutorAvailabilities }]);
    expect(txMock.insertCalls).toHaveLength(0);
  });
});

describe('TutorsService admin list', () => {
  it('maps tutor summaries with counts and location flag', async () => {
    const { service } = buildService({
      selectResults: [
        [
          {
            userId: 'tutor-1',
            name: 'Tutor Satu',
            email: 'tutor@example.com',
            phone: null,
            status: 'ACTIVE',
            bio: 'Bio',
            latitude: '-7.1',
            subjectCount: 2,
            availabilityCount: 3,
            createdAt: now,
            updatedAt: now,
          },
        ],
        [{ total: 1 }],
      ],
    });

    const result = await service.findAll({ page: 1, limit: 20 });

    expect(result.total).toBe(1);
    expect(result.totalPages).toBe(1);
    expect(result.data[0]).toEqual(
      expect.objectContaining({
        userId: 'tutor-1',
        subjectCount: 2,
        availabilityCount: 3,
        hasLocation: true,
      }),
    );
  });
});
