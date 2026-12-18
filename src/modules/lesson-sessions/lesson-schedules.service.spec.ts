import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { LessonSchedulesService } from './services/lesson-schedules.service.js';
import type { EffectiveScheduleService } from './services/effective-schedule.service.js';

const parentUser: AuthUser = {
  id: 'parent-1',
  role: 'PARENT',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    innerJoin: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    groupBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
  };
  for (const method of [
    'from',
    'innerJoin',
    'where',
    'orderBy',
    'groupBy',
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

function buildService(
  results: unknown[][],
  effectiveOverride?: EffectiveScheduleService,
) {
  const chains = results.map((result) => createSelectChain(result));
  let index = 0;
  const select = vi.fn(() => {
    const chain = chains[index];
    index += 1;
    if (!chain) throw new Error(`Unexpected select #${index}`);
    return chain;
  });
  const effectiveScheduleService =
    effectiveOverride ??
    ({
      loadActiveAdjustments: vi.fn(async () => []),
      computeEffectiveState: vi.fn(() => 'ACTIVE'),
    } as unknown as EffectiveScheduleService);
  return {
    service: new LessonSchedulesService(
      { select } as unknown as DrizzleDB,
      effectiveScheduleService,
    ),
    chains,
  };
}

describe('LessonSchedulesService.findAll', () => {
  it('returns active schedule slot items scoped to parent children', async () => {
    const { service } = buildService([
      [
        {
          id: 'slot-1',
          scheduleId: 'schedule-1',
          assignmentId: 'assignment-1',
          registrationId: 'reg-1',
          registrationSlotId: 'reg-slot-1',
          dayOfWeek: 1,
          startTime: '15:00:00',
          endTime: '16:30:00',
          studentId: 'student-1',
          studentName: 'Budi',
          gradeName: 'Kelas 7',
          levelName: 'SMP',
          tutorId: 'tutor-1',
          tutorName: 'Tutor A',
          isActive: true,
        },
      ],
      [{ total: 1 }],
      [{ scheduleSlotId: 'slot-1', id: 'subject-1', name: 'Matematika' }],
    ]);

    const result = await service.findAll(parentUser, { page: 1, limit: 20 });
    expect(result.total).toBe(1);
    expect(result.data[0]).toMatchObject({
      dayOfWeek: 1,
      startTime: '15:00',
      endTime: '16:30',
      student: { id: 'student-1', name: 'Budi' },
      tutor: { id: 'tutor-1', name: 'Tutor A' },
      subjects: [{ id: 'subject-1', name: 'Matematika' }],
    });
  });

  it('supports searching schedule slots by subject name', async () => {
    const { service, chains } = buildService([
      [],
      [
        {
          id: 'slot-1',
          scheduleId: 'schedule-1',
          assignmentId: 'assignment-1',
          registrationId: 'reg-1',
          registrationSlotId: 'reg-slot-1',
          dayOfWeek: 1,
          startTime: '15:00:00',
          endTime: '16:30:00',
          studentId: 'student-1',
          studentName: 'Budi',
          gradeName: 'Kelas 7',
          levelName: 'SMP',
          tutorId: 'tutor-1',
          tutorName: 'Tutor A',
          isActive: true,
        },
      ],
      [{ total: 1 }],
      [{ scheduleSlotId: 'slot-1', id: 'subject-1', name: 'Matematika' }],
    ]);

    const result = await service.findAll(parentUser, {
      page: 1,
      limit: 20,
      search: 'Matematika',
    });

    expect(result.total).toBe(1);
    expect(result.data[0].subjects).toEqual([
      { id: 'subject-1', name: 'Matematika' },
    ]);
    expect(chains[0].where).toHaveBeenCalled();
  });

  it('rejects tutor filtering another tutor', async () => {
    const { service } = buildService([]);
    const tutorUser: AuthUser = {
      id: 'tutor-1',
      role: 'TUTOR',
      status: 'ACTIVE',
      familyId: 'fam-1',
      tokenVersion: 0,
    };
    await expect(
      service.findAll(tutorUser, { tutorId: 'tutor-other' }),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe('LessonSchedulesService.findOne', () => {
  const slotRow = {
    id: 'slot-1',
    scheduleId: 'schedule-1',
    assignmentId: 'assignment-1',
    registrationId: 'reg-1',
    registrationSlotId: 'reg-slot-1',
    dayOfWeek: 1,
    startTime: '15:00:00',
    endTime: '16:30:00',
    studentId: 'student-1',
    studentName: 'Budi',
    studentAddress: 'Jl. Merdeka No. 1',
    studentLatitude: '-7.257472',
    studentLongitude: '112.752090',
    studentParentId: 'parent-1',
    parentName: 'Ibu Budi',
    parentEmail: 'ibu.budi@example.com',
    parentPhone: '081234567890',
    gradeName: 'Kelas 7',
    levelName: 'SMP',
    tutorId: 'tutor-1',
    tutorName: 'Tutor A',
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };

  it('returns schedule slot detail with session stats', async () => {
    const { service } = buildService([
      [slotRow],
      [{ scheduleSlotId: 'slot-1', id: 'subject-1', name: 'Matematika' }],
      [
        { status: 'COMPLETED', total: 8 },
        { status: 'PENDING_VERIFICATION', total: 2 },
        { status: 'ABSENT', total: 1 },
        { status: 'CANCELLED', total: 1 },
      ],
    ]);

    const result = await service.findOne(parentUser, 'slot-1');

    expect(result).toMatchObject({
      id: 'slot-1',
      dayOfWeek: 1,
      startTime: '15:00',
      endTime: '16:30',
      student: { id: 'student-1', name: 'Budi' },
      tutor: { id: 'tutor-1', name: 'Tutor A' },
      subjects: [{ id: 'subject-1', name: 'Matematika' }],
      parent: {
        id: 'parent-1',
        name: 'Ibu Budi',
        email: 'ibu.budi@example.com',
        phone: '081234567890',
      },
      location: {
        address: 'Jl. Merdeka No. 1',
        latitude: -7.257472,
        longitude: 112.75209,
      },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    expect(result.stats).toEqual({
      totalSessions: 12,
      scheduled: 0,
      pendingVerification: 2,
      completed: 8,
      absent: 1,
      cancelled: 1,
    });
  });

  it('throws 404 when the schedule slot does not exist', async () => {
    const { service } = buildService([[]]);
    await expect(service.findOne(parentUser, 'slot-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects a tutor who does not own the schedule slot', async () => {
    const { service } = buildService([[slotRow]]);
    const tutorUser: AuthUser = {
      id: 'tutor-2',
      role: 'TUTOR',
      status: 'ACTIVE',
      familyId: 'fam-1',
      tokenVersion: 0,
    };
    await expect(service.findOne(tutorUser, 'slot-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects a parent who does not own the student', async () => {
    const { service } = buildService([[slotRow]]);
    const otherParent: AuthUser = {
      ...parentUser,
      id: 'parent-2',
    };
    await expect(service.findOne(otherParent, 'slot-1')).rejects.toThrow(
      ForbiddenException,
    );
  });
});


describe('LessonSchedulesService adjustment state', () => {
  const adjustmentRow = {
    id: 'adj-1',
    scheduleSlotId: 'slot-1',
    requestId: 'req-1',
    kind: 'TEMPORARY_CHANGE',
    status: 'ACTIVE',
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-01-31',
    newDayOfWeek: 4,
    newStartTime: '17:00:00',
    newEndTime: '18:30:00',
    cancelledBy: null,
    cancelledAt: null,
    cancelReason: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  function adjustmentEffectiveMock() {
    return {
      loadActiveAdjustments: vi.fn(async () => [adjustmentRow]),
      computeEffectiveState: vi.fn(() => 'CHANGED'),
    } as unknown as EffectiveScheduleService;
  }

  it('includes adjustments and effective state in list results', async () => {
    const { service } = buildService(
      [
        [
          {
            id: 'slot-1',
            scheduleId: 'schedule-1',
            assignmentId: 'assignment-1',
            registrationId: 'reg-1',
            registrationSlotId: 'reg-slot-1',
            dayOfWeek: 1,
            startTime: '15:00:00',
            endTime: '16:30:00',
            studentId: 'student-1',
            studentName: 'Budi',
            studentAddress: 'Jl. Merdeka',
            gradeName: 'Kelas 7',
            levelName: 'SMP',
            tutorId: 'tutor-1',
            tutorName: 'Tutor A',
            isActive: true,
          },
        ],
        [{ total: 1 }],
        [],
      ],
      adjustmentEffectiveMock(),
    );

    const result = await service.findAll(parentUser, { page: 1, limit: 20 });
    expect(result.data[0]).toMatchObject({
      effectiveState: 'CHANGED',
      adjustments: [
        {
          id: 'adj-1',
          kind: 'TEMPORARY_CHANGE',
          newDayOfWeek: 4,
          newStartTime: '17:00',
          newEndTime: '18:30',
        },
      ],
    });
  });

  it('includes adjustments and effective state on assignment schedule', async () => {
    const { service } = buildService(
      [
        [{ id: 'assignment-1', tutorId: 'tutor-1' }],
        [
          {
            id: 'schedule-1',
            assignmentId: 'assignment-1',
            isActive: true,
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
            updatedAt: new Date('2026-01-02T00:00:00.000Z'),
          },
        ],
        [
          {
            id: 'slot-1',
            registrationSlotId: 'reg-slot-1',
            dayOfWeek: 1,
            startTime: '15:00:00',
            endTime: '16:30:00',
          },
        ],
        [],
      ],
      adjustmentEffectiveMock(),
    );

    const result = await service.getForAssignment(parentUser, 'assignment-1');
    expect(result?.slots[0]).toMatchObject({
      effectiveState: 'CHANGED',
      adjustments: [expect.objectContaining({ id: 'adj-1' })],
    });
  });
});
