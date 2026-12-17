import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  lessonSessionSubjects,
  lessonSessions,
} from '../../infrastructure/database/schema/index.js';
import { LessonSessionsService } from './lesson-sessions.service.js';

const now = new Date('2026-01-01T00:00:00.000Z');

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

const parentUser: AuthUser = {
  id: 'parent-1',
  role: 'PARENT',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

const assignmentRow = {
  id: 'assignment-1',
  registrationId: 'reg-1',
  tutorId: 'tutor-1',
  acceptedOfferId: 'offer-1',
  assignedAt: now,
  createdAt: now,
  updatedAt: now,
};

const registrationRow = {
  id: 'reg-1',
  studentId: 'student-1',
  status: 'VERIFIED',
};

const studentRow = {
  id: 'student-1',
  parentId: 'parent-1',
  name: 'Budi',
};

const gradeRow = { id: 'grade-1', levelId: 'level-1', name: 'Kelas 7' };
const levelRow = { id: 'level-1', name: 'Sekolah Menengah Pertama' };

function sessionRow(overrides?: Record<string, unknown>) {
  return {
    id: 'session-1',
    assignmentId: 'assignment-1',
    sessionDate: '2026-01-10',
    startTime: '15:00:00',
    status: 'SCHEDULED',
    recordedBy: null,
    recordedAt: null,
    tariffId: null,
    pricePerSession: null,
    tutorFee: null,
    sessionDurationMinutes: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function contextRows(overrides?: { session?: Record<string, unknown> }) {
  return [
    {
      session: sessionRow(overrides?.session),
      assignment: assignmentRow,
      registration: registrationRow,
      student: studentRow,
      grade: gradeRow,
      level: levelRow,
      tutorId: 'tutor-1',
      tutorName: 'Tutor Baru',
    },
  ];
}

const subjectRows = [
  { sessionId: 'session-1', id: 'subject-1', name: 'Matematika' },
];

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

function createInsertMock(results: unknown[][] = []) {
  const calls: Array<{ table: unknown; values: any }> = [];
  let index = 0;
  const insert = vi.fn((table: unknown) => {
    const result = results[index] ?? [];
    index += 1;
    const chain: any = {
      values: vi.fn((values: unknown) => {
        calls.push({ table, values });
        return chain;
      }),
      returning: vi.fn(() => chain),
    };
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

function createUpdateMock() {
  const calls: Array<{ table: unknown; values: any }> = [];
  const update = vi.fn((table: unknown) => {
    const chain: any = {};
    chain.set = vi.fn((values: unknown) => {
      calls.push({ table, values });
      return chain;
    });
    chain.where = vi.fn(() => chain);
    chain.returning = vi.fn(() => chain);
    Object.defineProperty(chain, 'then', {
      value: (
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve([]).then(resolve, reject),
    });
    return chain;
  });
  return { update, calls };
}

function createDeleteMock() {
  const calls: Array<{ table: unknown }> = [];
  const del = vi.fn((table: unknown) => {
    calls.push({ table });
    const chain: any = { where: vi.fn(() => chain) };
    Object.defineProperty(chain, 'then', {
      value: (
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve([]).then(resolve, reject),
    });
    return chain;
  });
  return { delete: del, calls };
}

function buildService(config: {
  selectResults?: unknown[][];
  txSelectResults?: unknown[][];
  txInsertResults?: unknown[][];
}) {
  const dbSelect = createSelectMock(config.selectResults ?? []);
  const txSelect = createSelectMock(config.txSelectResults ?? []);
  const txInsert = createInsertMock(config.txInsertResults ?? []);
  const txUpdate = createUpdateMock();
  const txDelete = createDeleteMock();
  const tx = {
    select: txSelect.select,
    insert: txInsert.insert,
    update: txUpdate.update,
    delete: txDelete.delete,
  };
  const transaction = vi.fn(async (callback: (trx: unknown) => Promise<unknown>) =>
    callback(tx),
  );
  const db = { select: dbSelect.select, transaction };
  const service = new LessonSessionsService(db as unknown as DrizzleDB);
  return {
    service,
    db,
    transaction,
    dbSelect,
    txSelect,
    txInsert,
    txUpdate,
    txDelete,
  };
}

describe('LessonSessionsService', () => {
  it('creates a scheduled session with multiple subjects', async () => {
    const { service, txInsert, txDelete } = buildService({
      selectResults: [
        [assignmentRow],
        contextRows(),
        subjectRows,
      ],
      txSelectResults: [
        [{ subjectId: 'subject-1' }, { subjectId: 'subject-2' }],
        [],
      ],
      txInsertResults: [[{ id: 'session-1' }], []],
    });

    const result = await service.createSession(adminUser, 'assignment-1', {
      sessionDate: '2026-01-10',
      startTime: '15:00',
      subjectIds: ['subject-1', 'subject-2'],
    });

    expect(result.id).toBe('session-1');
    expect(result.status).toBe('SCHEDULED');
    expect(result.subjects).toEqual([{ id: 'subject-1', name: 'Matematika' }]);

    const sessionInsert = txInsert.calls.find(
      (call) => call.table === lessonSessions,
    );
    expect(sessionInsert?.values).toMatchObject({
      assignmentId: 'assignment-1',
      status: 'SCHEDULED',
    });
    const subjectInsert = txInsert.calls.find(
      (call) => call.table === lessonSessionSubjects,
    );
    expect(subjectInsert?.values).toEqual([
      { lessonSessionId: 'session-1', subjectId: 'subject-1' },
      { lessonSessionId: 'session-1', subjectId: 'subject-2' },
    ]);
    expect(txDelete.delete).not.toHaveBeenCalled();
  });

  it('rejects sessions with subjects outside the registration', async () => {
    const { service } = buildService({
      selectResults: [[assignmentRow]],
      txSelectResults: [[]],
    });

    await expect(
      service.createSession(adminUser, 'assignment-1', {
        sessionDate: '2026-01-10',
        startTime: '15:00',
        subjectIds: ['subject-unknown'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a schedule conflict for the same student across assignments', async () => {
    const { service, txInsert } = buildService({
      selectResults: [[assignmentRow]],
      txSelectResults: [
        [{ subjectId: 'subject-1' }],
        [
          {
            id: 'other-session',
            startTime: '15:00',
            sessionDurationMinutes: null,
          },
        ],
      ],
    });

    await expect(
      service.createSession(adminUser, 'assignment-1', {
        sessionDate: '2026-01-10',
        startTime: '15:00',
        subjectIds: ['subject-1'],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txInsert.insert).not.toHaveBeenCalled();
  });

  it('rejects session creation for another tutor assignment', async () => {
    const { service } = buildService({
      selectResults: [[assignmentRow]],
    });

    await expect(
      service.createSession({ ...tutorUser, id: 'tutor-2' }, 'assignment-1', {
        sessionDate: '2026-01-10',
        startTime: '15:00',
        subjectIds: ['subject-1'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('completes a session using the tariff effective on session date', async () => {
    const completedSession = sessionRow({
      status: 'COMPLETED',
      recordedBy: 'tutor-1',
      recordedAt: now,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [
        contextRows(),
        [
          {
            id: 'tariff-1',
            levelId: 'level-1',
            pricePerSession: 35000,
            tutorFee: 25000,
            sessionDurationMinutes: 90,
            effectiveFrom: '2026-01-01',
            createdAt: now,
          },
        ],
      ],
      selectResults: [contextRows({ session: completedSession }), subjectRows],
    });

    const result = await service.updateAttendance(tutorUser, 'session-1', {
      status: 'COMPLETED',
    });

    expect(result.status).toBe('COMPLETED');
    expect(result.pricePerSession).toBe(35000);
    expect(result.tutorFee).toBe(25000);
    expect(result.institutionFee).toBe(10000);
    const update = txUpdate.calls.find((call) => call.table === lessonSessions);
    expect(update?.values).toMatchObject({
      status: 'COMPLETED',
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
      recordedBy: 'tutor-1',
    });
  });

  it('rejects COMPLETED when no tariff applies to session date', async () => {
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows(), []],
    });

    await expect(
      service.updateAttendance(adminUser, 'session-1', { status: 'COMPLETED' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('clears snapshots when marking a session ABSENT', async () => {
    const absentSession = sessionRow({
      status: 'ABSENT',
      recordedBy: 'admin-1',
      recordedAt: now,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows()],
      selectResults: [contextRows({ session: absentSession }), subjectRows],
    });

    const result = await service.updateAttendance(adminUser, 'session-1', {
      status: 'ABSENT',
    });

    expect(result.status).toBe('ABSENT');
    expect(result.institutionFee).toBeNull();
    const update = txUpdate.calls.find((call) => call.table === lessonSessions);
    expect(update?.values).toMatchObject({
      status: 'ABSENT',
      tariffId: null,
      pricePerSession: null,
      tutorFee: null,
      sessionDurationMinutes: null,
      recordedBy: 'admin-1',
    });
  });

  it('prevents tutors from changing terminal sessions', async () => {
    const { service, txSelect, txUpdate } = buildService({
      txSelectResults: [
        contextRows({
          session: { status: 'COMPLETED', pricePerSession: 35000, tutorFee: 25000 },
        }),
      ],
    });

    await expect(
      service.updateAttendance(tutorUser, 'session-1', { status: 'ABSENT' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txSelect.select).toHaveBeenCalledTimes(1);
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('prevents rescheduling a non-scheduled session', async () => {
    const { service } = buildService({
      txSelectResults: [
        contextRows({ session: { status: 'COMPLETED' } }),
      ],
    });

    await expect(
      service.updateSchedule(adminUser, 'session-1', { startTime: '16:00' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects rescheduling into a conflicting slot', async () => {
    const { service, txUpdate } = buildService({
      txSelectResults: [
        contextRows(),
        [
          {
            id: 'other-session',
            startTime: '16:30',
            sessionDurationMinutes: null,
          },
        ],
      ],
    });

    await expect(
      service.updateSchedule(adminUser, 'session-1', { startTime: '16:00' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('rejects completing a session before its session date', async () => {
    const { service, txUpdate } = buildService({
      txSelectResults: [
        contextRows({ session: { sessionDate: '2999-01-10' } }),
      ],
    });

    await expect(
      service.updateAttendance(adminUser, 'session-1', { status: 'COMPLETED' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('does not recalculate the snapshot when status stays COMPLETED', async () => {
    const completedSession = sessionRow({
      status: 'COMPLETED',
      recordedBy: 'tutor-1',
      recordedAt: now,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: completedSession })],
      selectResults: [contextRows({ session: completedSession }), subjectRows],
    });

    const result = await service.updateAttendance(adminUser, 'session-1', {
      status: 'COMPLETED',
    });

    expect(result.pricePerSession).toBe(35000);
    expect(result.tutorFee).toBe(25000);
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('hides a session from a parent who does not own the student', async () => {
    const { service } = buildService({
      selectResults: [contextRows()],
    });

    await expect(
      service.findOne({ ...parentUser, id: 'parent-2' }, 'session-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
