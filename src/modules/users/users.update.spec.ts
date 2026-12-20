import { ConflictException } from '@nestjs/common';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { users } from '../../infrastructure/database/schema/index.js';
import type { CacheService } from '../../infrastructure/cache/index.js';
import type { StorageService } from '../../infrastructure/storage/storage.interface.js';
import { UsersService } from './users.service.js';

const now = new Date('2026-01-01T00:00:00.000Z');
const baseUser = {
  id: 'user-1',
  name: 'Pengguna Lama',
  email: 'lama@example.com',
  phone: '+62811111111',
  passwordHash: 'hash',
  role: 'TUTOR',
  status: 'ACTIVE',
  avatarKey: 'avatars/user-1/old.png',
  avatarMimeType: 'image/png',
  tokenVersion: 2,
  createdAt: now,
  updatedAt: now,
};

function thenable(chain: any, result: unknown[]) {
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function buildSelectMock(results: unknown[][]) {
  let index = 0;
  const select = vi.fn(() => {
    const result = results[index] ?? [];
    index += 1;
    const chain: any = {};
    chain.from = vi.fn(() => chain);
    chain.where = vi.fn(() => chain);
    chain.limit = vi.fn(() => chain);
    return thenable(chain, result);
  });
  return select;
}

function buildUpdateMock(updatedRows: unknown[]) {
  const calls: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  const update = vi.fn((table: unknown) => {
    const chain: any = {};
    chain.set = vi.fn((values: Record<string, unknown>) => {
      calls.push({ table, values });
      return chain;
    });
    chain.where = vi.fn(() => chain);
    chain.returning = vi.fn(() => chain);
    return thenable(chain, updatedRows);
  });
  return { update, calls };
}

describe('UsersService admin account editing', () => {
  it('updates name only without incrementing tokenVersion', async () => {
    const select = buildSelectMock([[baseUser]]);
    const { update, calls } = buildUpdateMock([
      { ...baseUser, name: 'Nama Baru' },
    ]);
    const invalidateNamespace = vi.fn(async () => undefined);
    const service = new UsersService(
      { select, update } as unknown as DrizzleDB,
      undefined,
      { invalidateNamespace } as unknown as CacheService,
    );

    const result = await service.update('user-1', { name: 'Nama Baru' });

    expect(result.name).toBe('Nama Baru');
    expect(calls[0]?.values).not.toHaveProperty('tokenVersion');
    expect(invalidateNamespace).not.toHaveBeenCalled();
  });

  it('increments tokenVersion when email changes', async () => {
    const select = buildSelectMock([[baseUser], []]);
    const { update, calls } = buildUpdateMock([
      { ...baseUser, email: 'baru@example.com' },
    ]);
    const invalidateNamespace = vi.fn(async () => undefined);
    const service = new UsersService(
      { select, update } as unknown as DrizzleDB,
      undefined,
      { invalidateNamespace } as unknown as CacheService,
    );

    await service.update('user-1', { email: 'baru@example.com' });

    expect(calls[0]?.values).toHaveProperty('tokenVersion');
    expect(calls[0]?.values.email).toBe('baru@example.com');
    expect(invalidateNamespace).toHaveBeenCalledWith('auth:user:user-1');
  });

  it('rejects duplicate email owned by another account', async () => {
    const select = buildSelectMock([[baseUser], [{ id: 'user-2' }]]);
    const { update } = buildUpdateMock([]);
    const service = new UsersService({ select, update } as unknown as DrizzleDB);

    await expect(
      service.update('user-1', { email: 'dipakai@example.com' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects clearing both email and phone', async () => {
    const select = buildSelectMock([[{ ...baseUser, phone: null }]]);
    const { update } = buildUpdateMock([]);
    const service = new UsersService({ select, update } as unknown as DrizzleDB);

    await expect(
      service.update('user-1', { email: null }),
    ).rejects.toThrow('Email atau nomor telepon wajib diisi');
    expect(update).not.toHaveBeenCalled();
  });

  it('deletes previous avatar object after replacing it', async () => {
    const updated = {
      ...baseUser,
      avatarKey: 'avatars/user-1/new.jpg',
      avatarMimeType: 'image/jpeg',
    };
    const select = buildSelectMock([[baseUser]]);
    const { update } = buildUpdateMock([updated]);
    const storage = {
      put: vi.fn(async () => undefined),
      get: vi.fn(),
      delete: vi.fn(async () => undefined),
    };
    const service = new UsersService(
      { select, update } as unknown as DrizzleDB,
      storage as unknown as StorageService,
    );

    const result = await service.uploadAvatar('user-1', {
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xdb]),
      mimetype: 'image/jpeg',
      size: 4,
    });

    expect(storage.put).toHaveBeenCalledWith(
      expect.stringMatching(/^avatars\/user-1\/.+\.jpg$/),
      expect.any(Buffer),
      'image/jpeg',
    );
    expect(storage.delete).toHaveBeenCalledWith('avatars/user-1/old.png');
    expect(result.avatarUrl).toContain('/users/user-1/avatar?v=');
  });

  it('deletes avatar object when removing profile photo', async () => {
    const select = buildSelectMock([[baseUser]]);
    const { update, calls } = buildUpdateMock([
      { ...baseUser, avatarKey: null, avatarMimeType: null },
    ]);
    const storage = {
      put: vi.fn(),
      get: vi.fn(),
      delete: vi.fn(async () => undefined),
    };
    const service = new UsersService(
      { select, update } as unknown as DrizzleDB,
      storage as unknown as StorageService,
    );

    const result = await service.deleteAvatar('user-1');

    expect(calls[0]?.table).toBe(users);
    expect(calls[0]?.values).toMatchObject({
      avatarKey: null,
      avatarMimeType: null,
    });
    expect(storage.delete).toHaveBeenCalledWith('avatars/user-1/old.png');
    expect(result.avatarUrl).toBeNull();
  });
});
