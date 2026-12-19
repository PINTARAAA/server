import { Readable } from 'node:stream';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  lessonSessions,
  lessonSessionSubjects,
} from '../../infrastructure/database/schema/index.js';
import type { StorageService } from '../../infrastructure/storage/storage.interface.js';
import { LessonSessionsService } from './services/lesson-sessions.service.js';
import type { EffectiveScheduleService } from './services/effective-schedule.service.js';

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

const slotRow = {
  slotId: 'slot-1',
  assignmentId: 'assignment-1',
  tutorId: 'tutor-1',
  dayOfWeek: 6,
  startTime: '15:00:00',
  endTime: '16:30:00',
  slotActive: true,
  scheduleActive: true,
  studentLevelId: 'level-1',
  parentId: 'parent-1',
  parentName: 'Ibu Budi',
  parentEmail: 'parent@example.com',
  parentPhone: '081234567890',
};

const tariffRow = {
  id: 'tariff-1',
  levelId: 'level-1',
  pricePerSession: 35000,
  tutorFee: 25000,
  sessionDurationMinutes: 90,
  effectiveFrom: '2026-01-01',
  createdAt: now,
};

function sessionRow(overrides?: Record<string, unknown>) {
  return {
    id: 'session-1',
    assignmentId: 'assignment-1',
    scheduleSlotId: 'slot-1',
    studentLevelId: 'level-1',
    sessionDate: '2026-01-10',
    startTime: '15:00:00',
    endTime: '16:30:00',
    status: 'PENDING_VERIFICATION',
    material: 'Persamaan kuadrat',
    photoKey: 'lesson-sessions/session-1/photo.jpg',
    photoMimeType: 'image/jpeg',
    photoSizeBytes: 3,
    recordedBy: 'tutor-1',
    recordedAt: now,
    tutorVerifiedBy: 'tutor-1',
    tutorVerifiedAt: now,
    parentVerifiedBy: null,
    parentVerifiedAt: null,
    parentRating: null,
    parentRatingComment: null,
    parentRatedAt: null,
    parentRatingUpdatedAt: null,
    parentRatingEditCount: 0,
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
  return { select, selectDistinct: select, chains };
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

function createStorageMock() {
  const put = vi.fn(async () => undefined);
  const get = vi.fn(async () => Readable.from(Buffer.from('img')));
  const del = vi.fn(async () => undefined);
  return { put, get, delete: del };
}

function createEffectiveScheduleMock(
  resolved: Record<string, unknown> = {
    blocked: false,
    dayOfWeek: 6,
    startTime: '15:00',
    endTime: '16:30',
    adjustmentId: null,
    adjustmentKind: null,
  },
) {
  return {
    resolveForSlotDate: vi.fn(async () => resolved),
  } as unknown as EffectiveScheduleService;
}

function createNotificationsMock() {
  return {
    notify: vi.fn(async () => ({ created: 1, failed: false })),
  };
}

function buildService(config: {
  selectResults?: unknown[][];
  txSelectResults?: unknown[][];
  txInsertResults?: unknown[][];
  effectiveScheduleService?: EffectiveScheduleService;
}) {
  const dbSelect = createSelectMock(config.selectResults ?? []);
  const txSelect = createSelectMock(config.txSelectResults ?? []);
  const txInsert = createInsertMock(config.txInsertResults ?? []);
  const txUpdate = createUpdateMock();
  const tx = {
    select: txSelect.select,
    insert: txInsert.insert,
    update: txUpdate.update,
  };
  const transaction = vi.fn(async (callback: (trx: unknown) => Promise<unknown>) =>
    callback(tx),
  );
  const db = { select: dbSelect.select, transaction };
  const storage = createStorageMock();
  const effectiveScheduleService =
    config.effectiveScheduleService ?? createEffectiveScheduleMock();
  const notificationsService = createNotificationsMock();
  const service = new LessonSessionsService(
    db as unknown as DrizzleDB,
    storage as unknown as StorageService,
    effectiveScheduleService,
    notificationsService as never,
  );
  return {
    service,
    effectiveScheduleService,
    notificationsService,
    db,
    storage,
    transaction,
    dbSelect,
    txSelect,
    txInsert,
    txUpdate,
  };
}

const jpegFile = {
  buffer: Buffer.from('img'),
  mimetype: 'image/jpeg',
  size: 3,
};

describe('LessonSessionsService', () => {
  it('creates a pending session from a schedule slot with material, photo and subject snapshot', async () => {
    const createdSession = sessionRow();
    const { service, storage, txInsert, notificationsService } = buildService({
      selectResults: [
        [slotRow],
        [],
        [
          { subjectId: 'subject-1', name: 'Matematika' },
          { subjectId: 'subject-2', name: 'Fisika' },
        ],
        contextRows({ session: createdSession }),
        subjectRows,
      ],
      txInsertResults: [[], []],
    });

    const result = await service.submitAttendance(
      tutorUser,
      'slot-1',
      {
        sessionDate: '2026-01-10',
        status: 'PRESENT',
        material: 'Persamaan kuadrat',
      },
      jpegFile,
    );

    expect(result.status).toBe('PENDING_VERIFICATION');
    expect(result.material).toBe('Persamaan kuadrat');
    expect(result.hasPhoto).toBe(true);
    expect(result.tutorVerifiedBy).toBe('tutor-1');
    expect(result.parentVerifiedAt).toBeNull();

    expect(storage.put).toHaveBeenCalledWith(
      expect.stringMatching(
        /^lesson-sessions\/[0-9a-f-]+\/[0-9a-f-]+\.jpg$/,
      ),
      jpegFile.buffer,
      'image/jpeg',
    );

    const sessionInsert = txInsert.calls.find(
      (call) => call.table === lessonSessions,
    );
    expect(sessionInsert?.values).toMatchObject({
      assignmentId: 'assignment-1',
      scheduleSlotId: 'slot-1',
      studentLevelId: 'level-1',
      sessionDate: '2026-01-10',
      startTime: '15:00',
      endTime: '16:30',
      status: 'PENDING_VERIFICATION',
      material: 'Persamaan kuadrat',
      photoMimeType: 'image/jpeg',
      photoSizeBytes: 3,
      recordedBy: 'tutor-1',
      tutorVerifiedBy: 'tutor-1',
    });
    const subjectInsert = txInsert.calls.find(
      (call) => call.table === lessonSessionSubjects,
    );
    expect(subjectInsert?.values).toEqual([
      { lessonSessionId: expect.any(String), subjectId: 'subject-1' },
      { lessonSessionId: expect.any(String), subjectId: 'subject-2' },
    ]);
    expect(notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'SESSION_ATTENDANCE_VERIFICATION',
        entityType: 'LESSON_SESSION',
        entityId: result.id,
        linkPath: `/dashboard/sessions/${result.id}`,
        sendWhatsApp: true,
        recipients: [
          {
            userId: 'parent-1',
            name: 'Ibu Budi',
            email: 'parent@example.com',
            phone: '081234567890',
          },
        ],
      }),
    );
    const notifyInput = notificationsService.notify.mock.calls[0]?.[0] as {
      sendEmail: (recipient: {
        userId: string;
        name: string;
        email?: string | null;
        phone?: string | null;
      }) => unknown;
      recipients: Array<{
        userId: string;
        name: string;
        email?: string | null;
        phone?: string | null;
      }>;
    };
    expect(notifyInput.sendEmail(notifyInput.recipients[0]!)).toEqual({
      template: 'session-attendance-verification',
      data: expect.objectContaining({
        recipientName: 'Ibu Budi',
        studentName: 'Budi',
        tutorName: 'Tutor Baru',
        sessionDate: '2026-01-10',
        startTime: '15:00',
        endTime: '16:30',
        subjectNames: ['Matematika', 'Fisika'],
        linkPath: `/dashboard/sessions/${result.id}`,
      }),
    });
  });

  it('automatically verifies the tutor when admin records a PRESENT session', async () => {
    const { service, txInsert, notificationsService } = buildService({
      selectResults: [
        [slotRow],
        [],
        [{ subjectId: 'subject-1', name: 'Matematika' }],
        contextRows({ session: sessionRow({ tutorVerifiedBy: null, tutorVerifiedAt: null }) }),
        subjectRows,
      ],
      txInsertResults: [[], []],
    });

    await service.submitAttendance(
      adminUser,
      'slot-1',
      {
        sessionDate: '2026-01-10',
        status: 'PRESENT',
        material: 'Persamaan kuadrat',
      },
      jpegFile,
    );

    const sessionInsert = txInsert.calls.find(
      (call) => call.table === lessonSessions,
    );
    expect(sessionInsert?.values).toMatchObject({
      status: 'PENDING_VERIFICATION',
      tutorVerifiedBy: 'tutor-1',
      tutorVerifiedAt: expect.any(Date),
    });
    expect(notificationsService.notify).not.toHaveBeenCalled();
  });

  it('requires material and exactly one photo for PRESENT', async () => {
    const { service } = buildService({});

    await expect(
      service.submitAttendance(tutorUser, 'slot-1', {
        sessionDate: '2026-01-10',
        status: 'PRESENT',
        material: 'Materi',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.submitAttendance(
        tutorUser,
        'slot-1',
        { sessionDate: '2026-01-10', status: 'PRESENT', material: '   ' },
        jpegFile,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsupported photo mime type', async () => {
    const { service, storage } = buildService({});

    await expect(
      service.submitAttendance(
        tutorUser,
        'slot-1',
        { sessionDate: '2026-01-10', status: 'PRESENT', material: 'Materi' },
        { buffer: Buffer.from('x'), mimetype: 'application/pdf', size: 1 },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('rejects attendance for a slot owned by another tutor', async () => {
    const { service } = buildService({
      selectResults: [[slotRow]],
    });

    await expect(
      service.submitAttendance(
        { ...tutorUser, id: 'tutor-2' },
        'slot-1',
        { sessionDate: '2026-01-10', status: 'PRESENT', material: 'Materi' },
        jpegFile,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a session date that does not match the slot day', async () => {
    const { service } = buildService({
      selectResults: [[slotRow]],
    });

    await expect(
      service.submitAttendance(
        tutorUser,
        'slot-1',
        { sessionDate: '2026-01-09', status: 'PRESENT', material: 'Materi' },
        jpegFile,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects duplicate attendance for the same slot and date', async () => {
    const { service, txInsert } = buildService({
      selectResults: [[slotRow], [{ id: 'session-1' }]],
    });

    await expect(
      service.submitAttendance(
        tutorUser,
        'slot-1',
        { sessionDate: '2026-01-10', status: 'PRESENT', material: 'Materi' },
        jpegFile,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txInsert.insert).not.toHaveBeenCalled();
  });

  it('records ABSENT directly without photo or material', async () => {
    const absentSession = sessionRow({
      status: 'ABSENT',
      material: null,
      photoKey: null,
      photoMimeType: null,
      photoSizeBytes: null,
      tutorVerifiedBy: null,
      tutorVerifiedAt: null,
    });
    const { service, storage, txInsert, notificationsService } = buildService({
      selectResults: [
        [slotRow],
        [],
        [{ subjectId: 'subject-1', name: 'Matematika' }],
        contextRows({ session: absentSession }),
        subjectRows,
      ],
      txInsertResults: [[], []],
    });

    const result = await service.submitAttendance(tutorUser, 'slot-1', {
      sessionDate: '2026-01-10',
      status: 'ABSENT',
    });

    expect(result.status).toBe('ABSENT');
    expect(result.material).toBeNull();
    expect(result.hasPhoto).toBe(false);
    expect(storage.put).not.toHaveBeenCalled();
    const sessionInsert = txInsert.calls.find(
      (call) => call.table === lessonSessions,
    );
    expect(sessionInsert?.values).toMatchObject({
      status: 'ABSENT',
      material: null,
      photoKey: null,
      photoMimeType: null,
      photoSizeBytes: null,
      tutorVerifiedBy: null,
    });
    expect(notificationsService.notify).not.toHaveBeenCalled();
  });

  it('does not send verification email when tutor records a CANCELLED session', async () => {
    const cancelledSession = sessionRow({
      status: 'CANCELLED',
      material: null,
      photoKey: null,
      photoMimeType: null,
      photoSizeBytes: null,
      tutorVerifiedBy: null,
      tutorVerifiedAt: null,
    });
    const { service, notificationsService } = buildService({
      selectResults: [
        [slotRow],
        [],
        [{ subjectId: 'subject-1', name: 'Matematika' }],
        contextRows({ session: cancelledSession }),
        subjectRows,
      ],
      txInsertResults: [[], []],
    });

    const result = await service.submitAttendance(tutorUser, 'slot-1', {
      sessionDate: '2026-01-10',
      status: 'CANCELLED',
    });

    expect(result.status).toBe('CANCELLED');
    expect(notificationsService.notify).not.toHaveBeenCalled();
  });

  it('completes a session when the parent verifies after tutor verification', async () => {
    const completedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: now,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows(), [tariffRow]],
      selectResults: [contextRows({ session: completedSession }), subjectRows],
    });

    const result = await service.verifySession(parentUser, 'session-1');

    expect(result.status).toBe('COMPLETED');
    expect(result.pricePerSession).toBe(35000);
    expect(result.tutorFee).toBe(25000);
    expect(result.institutionFee).toBe(10000);
    expect(result.parentVerifiedBy).toBe('parent-1');

    const completionUpdate = txUpdate.calls.find(
      (call) =>
        call.table === lessonSessions && call.values?.status === 'COMPLETED',
    );
    expect(completionUpdate?.values).toMatchObject({
      status: 'COMPLETED',
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
  });

  it('verifies a pending session using the saved student level snapshot', async () => {
    const completedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: now,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const snapshotLevel = {
      id: 'level-1',
      code: 'SMP',
      name: 'Sekolah Menengah Pertama',
    };
    const changedContext = contextRows();
    changedContext[0] = {
      ...changedContext[0]!,
      student: { ...studentRow, gradeId: 'grade-10' },
      level: snapshotLevel,
    };
    const { service, txUpdate } = buildService({
      txSelectResults: [changedContext, [tariffRow]],
      selectResults: [contextRows({ session: completedSession }), subjectRows],
    });

    const result = await service.verifySession(parentUser, 'session-1');
    expect(result.status).toBe('COMPLETED');
    expect(
      txUpdate.calls.find(
        (call) =>
          call.table === lessonSessions &&
          call.values?.status === 'COMPLETED',
      )?.values,
    ).toMatchObject({
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
    });
  });

  it('completes a legacy pending session and auto-verifies the tutor when parent verifies', async () => {
    const legacyPendingSession = sessionRow({
      tutorVerifiedBy: null,
      tutorVerifiedAt: null,
      parentVerifiedBy: null,
      parentVerifiedAt: null,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [
        contextRows({ session: legacyPendingSession }),
        [tariffRow],
      ],
      selectResults: [
        contextRows({
          session: sessionRow({
            status: 'COMPLETED',
            parentVerifiedBy: 'parent-1',
            parentVerifiedAt: now,
            tariffId: 'tariff-1',
            pricePerSession: 35000,
            tutorFee: 25000,
            sessionDurationMinutes: 90,
          }),
        }),
        subjectRows,
      ],
    });

    const result = await service.verifySession(parentUser, 'session-1');

    expect(result.status).toBe('COMPLETED');
    const verificationUpdate = txUpdate.calls.find(
      (call) =>
        call.table === lessonSessions &&
        call.values?.parentVerifiedBy === 'parent-1',
    );
    expect(verificationUpdate?.values).toMatchObject({
      tutorVerifiedBy: 'tutor-1',
      tutorVerifiedAt: expect.any(Date),
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: expect.any(Date),
    });
    const completionUpdate = txUpdate.calls.find(
      (call) =>
        call.table === lessonSessions && call.values?.status === 'COMPLETED',
    );
    expect(completionUpdate?.values).toMatchObject({
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
    });
  });

  it('saves an optional rating and comment during parent verification', async () => {
    const completedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: now,
      parentRating: 5,
      parentRatingComment: 'Mantap',
      parentRatedAt: now,
      parentRatingUpdatedAt: null,
      parentRatingEditCount: 0,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows(), [tariffRow]],
      selectResults: [contextRows({ session: completedSession }), subjectRows],
    });

    const result = await service.verifySession(parentUser, 'session-1', {
      rating: 5,
      comment: '  Mantap  ',
    });

    expect(result.parentRating).toBe(5);
    expect(result.parentRatingComment).toBe('Mantap');
    expect(result.parentRatingEditCount).toBe(0);

    const verificationUpdate = txUpdate.calls.find(
      (call) =>
        call.table === lessonSessions &&
        call.values?.parentVerifiedBy === 'parent-1',
    );
    expect(verificationUpdate?.values).toMatchObject({
      parentRating: 5,
      parentRatingComment: 'Mantap',
      parentRatedAt: expect.any(Date),
      parentRatingUpdatedAt: null,
      parentRatingEditCount: 0,
    });
  });

  it('rejects a rating comment without a rating during verification', async () => {
    const { service, transaction } = buildService({});

    await expect(
      service.verifySession(parentUser, 'session-1', {
        comment: 'Bagus',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('allows a parent to add a rating after verification within 7 days', async () => {
    const verifiedAt = new Date(Date.now() - 60_000);
    const verifiedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: verifiedAt,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const ratedSession = sessionRow({
      ...verifiedSession,
      parentRating: 4,
      parentRatingComment: 'Bagus',
      parentRatedAt: new Date(),
      parentRatingUpdatedAt: null,
      parentRatingEditCount: 0,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: verifiedSession })],
      selectResults: [contextRows({ session: ratedSession }), subjectRows],
    });

    const result = await service.rateSession(parentUser, 'session-1', {
      rating: 4,
      comment: '  Bagus  ',
    });

    expect(result.parentRating).toBe(4);
    expect(result.parentRatingComment).toBe('Bagus');
    const update = txUpdate.calls.find(
      (call) =>
        call.table === lessonSessions && call.values?.parentRating === 4,
    );
    expect(update?.values).toMatchObject({
      parentRating: 4,
      parentRatingComment: 'Bagus',
      parentRatedAt: expect.any(Date),
      parentRatingUpdatedAt: null,
      parentRatingEditCount: 0,
    });
  });

  it('rejects adding a rating more than 7 days after verification', async () => {
    const verifiedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: verifiedSession })],
    });

    await expect(
      service.rateSession(parentUser, 'session-1', { rating: 4 }),
    ).rejects.toThrow('Rating hanya dapat diisi dalam 7 hari setelah verifikasi Wali');
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('allows editing a rating once within 7 days of the first rating', async () => {
    const ratedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: new Date(Date.now() - 60_000),
      parentRating: 4,
      parentRatingComment: 'Bagus',
      parentRatedAt: new Date(Date.now() - 60_000),
      parentRatingUpdatedAt: null,
      parentRatingEditCount: 0,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const editedSession = sessionRow({
      ...ratedSession,
      parentRating: 5,
      parentRatingComment: 'Sangat baik',
      parentRatingUpdatedAt: new Date(),
      parentRatingEditCount: 1,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: ratedSession })],
      selectResults: [contextRows({ session: editedSession }), subjectRows],
    });

    const result = await service.rateSession(parentUser, 'session-1', {
      rating: 5,
      comment: 'Sangat baik',
    });

    expect(result.parentRating).toBe(5);
    expect(result.parentRatingEditCount).toBe(1);
    const update = txUpdate.calls.find(
      (call) =>
        call.table === lessonSessions && call.values?.parentRating === 5,
    );
    expect(update?.values).toMatchObject({
      parentRating: 5,
      parentRatingComment: 'Sangat baik',
      parentRatingUpdatedAt: expect.any(Date),
      parentRatingEditCount: 1,
    });
    expect(update?.values).not.toHaveProperty('parentRatedAt');
  });

  it('rejects a second rating edit', async () => {
    const ratedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: new Date(Date.now() - 120_000),
      parentRating: 5,
      parentRatingComment: 'Sangat baik',
      parentRatedAt: new Date(Date.now() - 60_000),
      parentRatingUpdatedAt: new Date(Date.now() - 30_000),
      parentRatingEditCount: 1,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: ratedSession })],
    });

    await expect(
      service.rateSession(parentUser, 'session-1', { rating: 3 }),
    ).rejects.toThrow('Rating hanya dapat diubah satu kali');
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('rejects editing a rating more than 7 days after it was first created', async () => {
    const ratedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000),
      parentRating: 4,
      parentRatingComment: 'Bagus',
      parentRatedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      parentRatingUpdatedAt: null,
      parentRatingEditCount: 0,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: ratedSession })],
    });

    await expect(
      service.rateSession(parentUser, 'session-1', { rating: 5 }),
    ).rejects.toThrow('Batas waktu 7 hari untuk mengubah rating telah lewat');
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('rejects rating before parent verification and by non-owner', async () => {
    const pendingSession = sessionRow();
    const { service } = buildService({
      txSelectResults: [contextRows({ session: pendingSession })],
    });
    await expect(
      service.rateSession(parentUser, 'session-1', { rating: 4 }),
    ).rejects.toBeInstanceOf(ConflictException);

    const verifiedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: new Date(),
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const second = buildService({
      txSelectResults: [contextRows({ session: verifiedSession })],
    });
    await expect(
      second.service.rateSession(
        { ...parentUser, id: 'parent-2' },
        'session-1',
        { rating: 4 },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('is idempotent when parent has already verified', async () => {
    const parentVerifiedSession = sessionRow({
      tutorVerifiedBy: null,
      tutorVerifiedAt: null,
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: now,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: parentVerifiedSession })],
      selectResults: [contextRows({ session: parentVerifiedSession }), subjectRows],
    });

    const result = await service.verifySession(parentUser, 'session-1');

    expect(result.status).toBe('PENDING_VERIFICATION');
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('rejects completion when no tariff applies to session date', async () => {
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows(), []],
    });

    await expect(
      service.verifySession(parentUser, 'session-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      txUpdate.calls.some((call) => call.values?.status === 'COMPLETED'),
    ).toBe(false);
  });

  it('rejects verification by a tutor or non-owner parent', async () => {
    const { service } = buildService({
      txSelectResults: [
        contextRows({ session: sessionRow({ tutorVerifiedBy: null, tutorVerifiedAt: null }) }),
      ],
    });

    await expect(
      service.verifySession({ ...tutorUser, id: 'tutor-2' }, 'session-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const second = buildService({
      txSelectResults: [
        contextRows({ session: sessionRow({ tutorVerifiedBy: null, tutorVerifiedAt: null }) }),
      ],
    });
    await expect(
      second.service.verifySession({ ...parentUser, id: 'parent-2' }, 'session-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects verification on a non-pending session', async () => {
    const { service } = buildService({
      txSelectResults: [
        contextRows({
          session: sessionRow({
            status: 'ABSENT',
            tutorVerifiedBy: null,
            tutorVerifiedAt: null,
          }),
        }),
      ],
    });

    await expect(
      service.verifySession(parentUser, 'session-1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns the session photo for an authorized user', async () => {
    const { service, storage } = buildService({
      selectResults: [contextRows()],
    });

    const photo = await service.getPhoto(parentUser, 'session-1');

    expect(photo.mimeType).toBe('image/jpeg');
    expect(photo.stream).toBeInstanceOf(Readable);
    expect(storage.get).toHaveBeenCalledWith('lesson-sessions/session-1/photo.jpg');
  });

  it('rejects photo access for another parent and when no photo exists', async () => {
    const { service } = buildService({
      selectResults: [contextRows()],
    });

    await expect(
      service.getPhoto({ ...parentUser, id: 'parent-2' }, 'session-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const noPhoto = buildService({
      selectResults: [
        contextRows({
          session: sessionRow({ photoKey: null, photoMimeType: null, photoSizeBytes: null }),
        }),
      ],
    });
    await expect(
      noPhoto.service.getPhoto(adminUser, 'session-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('allows admin correction to ABSENT and clears snapshot and verifications', async () => {
    const completedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: now,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const absentSession = sessionRow({
      status: 'ABSENT',
      tutorVerifiedBy: null,
      tutorVerifiedAt: null,
      parentVerifiedBy: null,
      parentVerifiedAt: null,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: completedSession }), [], []],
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
      tutorVerifiedBy: null,
      tutorVerifiedAt: null,
      parentVerifiedBy: null,
      parentVerifiedAt: null,
      recordedBy: 'admin-1',
    });
  });

  it('rejects admin marking COMPLETED before parent verifies', async () => {
    const pendingSession = sessionRow({
      status: 'PENDING_VERIFICATION',
      parentVerifiedBy: null,
      parentVerifiedAt: null,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [contextRows({ session: pendingSession }), [], []],
    });

    await expect(
      service.updateAttendance(adminUser, 'session-1', { status: 'COMPLETED' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('rejects attendance correction when session is already billed', async () => {
    const completedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: now,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [
        contextRows({ session: completedSession }),
        [{ id: 'invoice-item-1' }],
        [],
      ],
    });

    await expect(
      service.updateAttendance(adminUser, 'session-1', { status: 'ABSENT' }),
    ).rejects.toThrow('Sesi sudah ditagihkan dan tidak dapat dikoreksi');
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('rejects attendance correction when session is already paid out to tutor', async () => {
    const completedSession = sessionRow({
      status: 'COMPLETED',
      parentVerifiedBy: 'parent-1',
      parentVerifiedAt: now,
      tariffId: 'tariff-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
    });
    const { service, txUpdate } = buildService({
      txSelectResults: [
        contextRows({ session: completedSession }),
        [],
        [{ id: 'payout-item-1' }],
      ],
    });

    await expect(
      service.updateAttendance(adminUser, 'session-1', { status: 'ABSENT' }),
    ).rejects.toThrow('Sesi sudah ditagihkan dan tidak dapat dikoreksi');
    expect(txUpdate.update).not.toHaveBeenCalled();
  });

  it('rejects attendance correction by a tutor', async () => {
    const { service } = buildService({
      txSelectResults: [contextRows()],
    });

    await expect(
      service.updateAttendance(tutorUser, 'session-1', { status: 'ABSENT' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('hides a session from a parent who does not own the student', async () => {
    const { service } = buildService({
      selectResults: [contextRows()],
    });

    await expect(
      service.findOne({ ...parentUser, id: 'parent-2' }, 'session-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('filters sessions by schedule slot id', async () => {
    const dbSelect = createSelectMock([[], [{ total: 0 }], []]);
    const storage = createStorageMock();
    const service = new LessonSessionsService(
      { select: dbSelect.select } as unknown as DrizzleDB,
      storage as unknown as StorageService,
      createEffectiveScheduleMock(),
      createNotificationsMock() as never,
    );

    const result = await service.findAll(adminUser, {
      page: 1,
      limit: 20,
      scheduleSlotId: 'slot-1',
    });

    expect(result.data).toEqual([]);
    expect(dbSelect.chains[0].where).toHaveBeenCalled();
  });

  it('supports combined search, filters, and sorting', async () => {
    const dbSelect = createSelectMock([[], [], [], [{ total: 0 }]]);
    const storage = createStorageMock();
    const service = new LessonSessionsService(
      { select: dbSelect.select } as unknown as DrizzleDB,
      storage as unknown as StorageService,
      createEffectiveScheduleMock(),
      createNotificationsMock() as never,
    );

    const result = await service.findAll(adminUser, {
      page: 1,
      limit: 20,
      search: 'Matematika',
      sortBy: 'studentName',
      sortOrder: 'asc',
      subjectId: 'subject-1',
      tutorId: 'tutor-1',
      verificationStatus: 'PARENT_PENDING',
    });

    expect(result.data).toEqual([]);
    expect(dbSelect.chains[2].where).toHaveBeenCalled();
    expect(dbSelect.chains[2].orderBy).toHaveBeenCalled();
  });

  it('rejects an unsupported sort column', async () => {
    const dbSelect = createSelectMock([]);
    const storage = createStorageMock();
    const service = new LessonSessionsService(
      { select: dbSelect.select } as unknown as DrizzleDB,
      storage as unknown as StorageService,
      createEffectiveScheduleMock(),
      createNotificationsMock() as never,
    );

    await expect(
      service.findAll(adminUser, { sortBy: 'unknown' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects attendance on a date blocked by leave or termination', async () => {
    const effectiveScheduleService = createEffectiveScheduleMock({
      blocked: true,
      reason: 'LEAVE',
      adjustmentId: 'adj-leave',
      adjustmentKind: 'LEAVE',
    });
    const { service, txInsert } = buildService({
      selectResults: [[slotRow]],
      effectiveScheduleService,
    });

    await expect(
      service.submitAttendance(
        tutorUser,
        'slot-1',
        { sessionDate: '2026-01-10', status: 'CANCELLED' },
        undefined,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txInsert.insert).not.toHaveBeenCalled();
  });

  it('uses effective schedule day, times, and adjustment id for attendance', async () => {
    const effectiveScheduleService = createEffectiveScheduleMock({
      blocked: false,
      dayOfWeek: 4,
      startTime: '17:00',
      endTime: '18:30',
      adjustmentId: 'adj-1',
      adjustmentKind: 'TEMPORARY_CHANGE',
    });
    const createdSession = sessionRow({
      sessionDate: '2026-01-08',
      startTime: '17:00:00',
      endTime: '18:30:00',
      scheduleAdjustmentId: 'adj-1',
    });
    const { service, txInsert } = buildService({
      selectResults: [
        [slotRow],
        [],
        [{ subjectId: 'subject-1', name: 'Matematika' }],
        contextRows({ session: createdSession }),
        subjectRows,
      ],
      txInsertResults: [[], []],
      effectiveScheduleService,
    });

    const result = await service.submitAttendance(
      tutorUser,
      'slot-1',
      {
        sessionDate: '2026-01-08',
        status: 'PRESENT',
        material: 'Materi',
      },
      jpegFile,
    );

    expect(txInsert.calls[0]?.values).toMatchObject({
      scheduleSlotId: 'slot-1',
      scheduleAdjustmentId: 'adj-1',
      startTime: '17:00',
      endTime: '18:30',
    });
    expect(result.scheduleAdjustmentId).toBe('adj-1');
  });

  it('returns role-aware filter options', async () => {
    const dbSelect = createSelectMock([
      [{ id: 'student-1', name: 'Budi' }],
      [{ id: 'tutor-1', name: 'Tutor Baru' }],
      [{ id: 'subject-1', name: 'Matematika' }],
    ]);
    const storage = createStorageMock();
    const service = new LessonSessionsService(
      {
        select: dbSelect.select,
        selectDistinct: dbSelect.selectDistinct,
      } as unknown as DrizzleDB,
      storage as unknown as StorageService,
      createEffectiveScheduleMock(),
      createNotificationsMock() as never,
    );

    const result = await service.getFilterOptions(adminUser);

    expect(result).toEqual({
      students: [{ id: 'student-1', name: 'Budi', avatarUrl: null }],
      tutors: [{ id: 'tutor-1', name: 'Tutor Baru', avatarUrl: null }],
      subjects: [{ id: 'subject-1', name: 'Matematika' }],
    });

    const tutorSelect = createSelectMock([
      [],
      [{ id: 'student-1', name: 'Budi' }],
      [{ id: 'subject-1', name: 'Matematika' }],
    ]);
    const tutorService = new LessonSessionsService(
      {
        select: tutorSelect.select,
        selectDistinct: tutorSelect.selectDistinct,
      } as unknown as DrizzleDB,
      storage as unknown as StorageService,
      createEffectiveScheduleMock(),
      createNotificationsMock() as never,
    );

    const tutorResult = await tutorService.getFilterOptions(tutorUser);

    expect(tutorResult.tutors).toEqual([]);
    expect(tutorResult.students).toEqual([{ id: 'student-1', name: 'Budi', avatarUrl: null }]);
  });
});
