import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { LessonReportsService } from './services/lesson-reports.service.js';

const parentUser: AuthUser = {
  id: 'parent-1',
  role: 'PARENT',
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

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    innerJoin: vi.fn(),
    leftJoin: vi.fn(),
    where: vi.fn(),
    groupBy: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
  };
  for (const method of [
    'from',
    'innerJoin',
    'leftJoin',
    'where',
    'groupBy',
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

function buildService(results: unknown[][]) {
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
  const service = new LessonReportsService({ select } as unknown as DrizzleDB);
  return { service, select };
}

describe('LessonReportsService', () => {
  it('rejects invalid date ranges', async () => {
    const { service } = buildService([]);

    await expect(
      service.getStudentBilling({ from: '2026-02-01', to: '2026-01-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns student billing grouped rows with pagination metadata', async () => {
    const { service } = buildService([
      [
        {
          studentId: 'student-1',
          studentName: 'Budi',
          studentAvatarUrl: null,
          parentId: 'parent-1',
          parentName: 'Ibu Budi',
          parentAvatarUrl: null,
          sessionCount: 8,
          totalAmount: 280000,
          totalInstitutionFee: 80000,
        },
      ],
      [{ total: 1 }],
    ]);

    const result = await service.getStudentBilling({
      from: '2026-01-01',
      to: '2026-01-31',
    });

    expect(result).toEqual({
      from: '2026-01-01',
      to: '2026-01-31',
      data: [
        {
          studentId: 'student-1',
          studentName: 'Budi',
          studentAvatarUrl: null,
          parentId: 'parent-1',
          parentName: 'Ibu Budi',
          parentAvatarUrl: null,
          sessionCount: 8,
          totalAmount: 280000,
          totalInstitutionFee: 80000,
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
  });

  it('rejects my-billing for a student that is not the parent child', async () => {
    const { service } = buildService([[]]);

    await expect(
      service.getMyBilling(parentUser, {
        from: '2026-01-01',
        to: '2026-01-31',
        studentId: 'student-other',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns parent billing rows without institution fee', async () => {
    const { service } = buildService([
      [{ id: 'student-1' }],
      [
        {
          studentId: 'student-1',
          studentName: 'Budi',
          parentId: 'parent-1',
          parentName: 'Ibu Budi',
          sessionCount: 4,
          totalAmount: 140000,
        },
      ],
      [{ total: 1 }],
    ]);

    const result = await service.getMyBilling(parentUser, {
      from: '2026-01-01',
      to: '2026-01-31',
      studentId: 'student-1',
    });

    expect(result.data).toEqual([
      {
        studentId: 'student-1',
        studentName: 'Budi',
        studentAvatarUrl: null,
        parentId: 'parent-1',
        parentName: 'Ibu Budi',
        parentAvatarUrl: null,
        sessionCount: 4,
        totalAmount: 140000,
      },
    ]);
  });

  it('prevents tutors from requesting another tutor honor report', async () => {
    const { service, select } = buildService([]);

    await expect(
      service.getTutorHonor(tutorUser, {
        from: '2026-01-01',
        to: '2026-01-31',
        tutorId: 'tutor-2',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(select).not.toHaveBeenCalled();
  });

  it('returns tutor honor grouped rows', async () => {
    const { service } = buildService([
      [
        {
          tutorId: 'tutor-1',
          tutorName: 'Tutor Baru',
          sessionCount: 12,
          totalTutorFee: 300000,
        },
      ],
      [{ total: 1 }],
    ]);

    const result = await service.getTutorHonor(tutorUser, {
      from: '2026-01-01',
      to: '2026-01-31',
      tutorId: 'tutor-1',
    });

    expect(result.data).toEqual([
      {
        tutorId: 'tutor-1',
        tutorName: 'Tutor Baru',
        tutorAvatarUrl: null,
        sessionCount: 12,
        totalTutorFee: 300000,
      },
    ]);
    expect(result.total).toBe(1);
  });
});
