import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { LessonSchedulesService } from './lesson-schedules.service.js';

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
    limit: vi.fn(),
    offset: vi.fn(),
  };
  for (const method of ['from', 'innerJoin', 'where', 'orderBy', 'limit', 'offset']) {
    chain[method].mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function buildService(results: unknown[][]) {
  const chains = results.map((result) => createSelectChain(result));
  let index = 0;
  const select = vi.fn(() => {
    const chain = chains[index];
    index += 1;
    if (!chain) throw new Error(`Unexpected select #${index}`);
    return chain;
  });
  return {
    service: new LessonSchedulesService({ select } as unknown as DrizzleDB),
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
