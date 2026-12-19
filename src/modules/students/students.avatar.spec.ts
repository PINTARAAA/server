import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import type { StorageService } from '../../infrastructure/storage/storage.interface.js';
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
const tutorUser: AuthUser = {
  id: 'tutor-1',
  role: 'TUTOR',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

function thenable(chain: any, result: unknown[]) {
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function buildService(results: unknown[][]) {
  let index = 0;
  const select = vi.fn(() => {
    const result = results[index] ?? [];
    index += 1;
    const chain: any = {};
    chain.from = vi.fn(() => chain);
    chain.innerJoin = vi.fn(() => chain);
    chain.where = vi.fn(() => chain);
    chain.limit = vi.fn(() => chain);
    return thenable(chain, result);
  });
  const readStream = { read: vi.fn() };
  const storage = {
    put: vi.fn(async () => undefined),
    get: vi.fn(async () => readStream),
    delete: vi.fn(async () => undefined),
  };
  const service = new StudentsService(
    { select } as unknown as DrizzleDB,
    {} as ActivityLogsService,
    storage as unknown as StorageService,
  );
  return { service, storage };
}

const studentRow = {
  id: 'student-1',
  parentId: 'parent-1',
  avatarKey: 'avatars/students/student-1/photo.png',
  avatarMimeType: 'image/png',
  updatedAt: now,
};

describe('StudentsService avatar access', () => {
  it('allows owner parent to read student avatar', async () => {
    const { service, storage } = buildService([[studentRow]]);

    const result = await service.getAvatar(parentUser, 'student-1');

    expect(storage.get).toHaveBeenCalledWith(
      'avatars/students/student-1/photo.png',
    );
    expect(result.mimeType).toBe('image/png');
  });

  it('hides student avatar from another parent', async () => {
    const { service, storage } = buildService([[studentRow]]);

    await expect(
      service.getAvatar({ ...parentUser, id: 'parent-2' }, 'student-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('allows admin to read student avatar', async () => {
    const { service } = buildService([[studentRow]]);

    const result = await service.getAvatar(adminUser, 'student-1');
    expect(result.mimeType).toBe('image/png');
  });

  it('allows tutor with an active assignment relation', async () => {
    const { service } = buildService([
      [studentRow],
      [{ id: 'assignment-1' }],
    ]);

    const result = await service.getAvatar(tutorUser, 'student-1');
    expect(result.mimeType).toBe('image/png');
  });

  it('allows tutor with only an offer relation', async () => {
    const { service } = buildService([
      [studentRow],
      [],
      [{ id: 'offer-1' }],
    ]);

    const result = await service.getAvatar(tutorUser, 'student-1');
    expect(result.mimeType).toBe('image/png');
  });

  it('forbids tutor without assignment or offer relation', async () => {
    const { service, storage } = buildService([[studentRow], [], []]);

    await expect(
      service.getAvatar(tutorUser, 'student-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('returns not found when student has no avatar', async () => {
    const { service } = buildService([
      [{ ...studentRow, avatarKey: null, avatarMimeType: null }],
    ]);

    await expect(
      service.getAvatar(adminUser, 'student-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
