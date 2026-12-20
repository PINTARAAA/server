import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { CacheService } from '../../infrastructure/cache/index.js';
import type { MailService } from '../../infrastructure/mail/mail.service.js';
import type { StorageService } from '../../infrastructure/storage/storage.interface.js';
import { sessions, users } from '../../infrastructure/database/schema/index.js';
import { AuthService } from './auth.service.js';

vi.mock('argon2', () => ({
  hash: vi.fn(async () => 'new-hash'),
  verify: vi.fn(async () => true),
  argon2id: 2,
}));

const now = new Date('2026-01-01T00:00:00.000Z');

function createUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    name: 'Nama Lama',
    email: 'user@example.com',
    phone: null,
    passwordHash: 'old-hash',
    role: 'PARENT',
    status: 'ACTIVE',
    tokenVersion: 0,
    avatarKey: null,
    avatarMimeType: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createHarness(overrides: {
  user?: ReturnType<typeof createUser>;
  updateResult?: unknown[];
  cache?: CacheService;
} = {}) {
  const user = overrides.user ?? createUser();
  const selectLimit = vi.fn().mockResolvedValue([user]);
  const selectWhere = vi.fn().mockReturnValue({ limit: selectLimit });
  const selectFrom = vi.fn().mockReturnValue({ where: selectWhere });
  const select = vi.fn().mockReturnValue({ from: selectFrom });

  const returning = vi.fn().mockResolvedValue(overrides.updateResult ?? [user]);
  const updateWhere = vi.fn(() => ({ returning }));
  const set = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set }));

  const txUpdateWhere = vi.fn().mockResolvedValue(undefined);
  const txSet = vi.fn(() => ({ where: txUpdateWhere }));
  const txUpdate = vi.fn(() => ({ set: txSet }));
  const transaction = vi.fn(async (callback: (tx: { update: typeof txUpdate }) => Promise<unknown>) =>
    callback({ update: txUpdate }),
  );

  const db = { select, update, transaction };
  const put = vi.fn().mockResolvedValue(undefined);
  const get = vi.fn();
  const del = vi.fn().mockResolvedValue(undefined);
  const storageMock = { put, get, delete: del };
  const mail = { sendPasswordReset: vi.fn() } as unknown as MailService;
  const config = { get: vi.fn() } as unknown as ConfigService;
  const service = new AuthService(
    db as never,
    {} as JwtService,
    config,
    mail,
    storageMock as unknown as StorageService,
    overrides.cache,
  );

  return {
    service,
    db,
    storageMock,
    update,
    set,
    updateWhere,
    returning,
    transaction,
    txUpdate,
    txSet,
    txUpdateWhere,
    select,
  };
}

describe('AuthService profile', () => {
  it('updates the account name', async () => {
    const updated = createUser({ name: 'Nama Baru', updatedAt: new Date('2026-01-02T00:00:00.000Z') });
    const { service, update, set, updateWhere, returning } = createHarness({ updateResult: [updated] });

    const result = await service.updateMe('user-1', { name: '  Nama Baru  ' });

    expect(update).toHaveBeenCalledWith(users);
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ name: 'Nama Baru' }));
    expect(updateWhere).toHaveBeenCalledTimes(1);
    expect(returning).toHaveBeenCalled();
    expect(result.name).toBe('Nama Baru');
    expect(result.avatarUrl).toBeNull();
  });

  it('rejects avatar upload with unsupported content', async () => {
    const { service, storageMock } = createHarness();

    await expect(
      service.uploadAvatar('user-1', {
        buffer: Buffer.from('not an image'),
        mimetype: 'image/jpeg',
        size: 12,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(storageMock.put).not.toHaveBeenCalled();
  });

  it('stores the avatar and removes the previous file', async () => {
    const oldKey = 'avatars/user-1/old.png';
    const current = createUser({ avatarKey: oldKey, avatarMimeType: 'image/png' });
    const updated = createUser({
      avatarKey: 'avatars/user-1/new.png',
      avatarMimeType: 'image/png',
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    const { service, storageMock, set } = createHarness({ user: current, updateResult: [updated] });
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

    const result = await service.uploadAvatar('user-1', {
      buffer: png,
      mimetype: 'application/octet-stream',
      size: png.length,
    });

    expect(storageMock.put).toHaveBeenCalledWith(
      expect.stringMatching(/^avatars\/user-1\/.+\.png$/),
      png,
      'image/png',
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ avatarMimeType: 'image/png' }),
    );
    expect(storageMock.delete).toHaveBeenCalledWith(oldKey);
    expect(result.avatarUrl).toContain('/users/user-1/avatar?v=');
  });

  it('deletes the avatar file and clears the columns', async () => {
    const key = 'avatars/user-1/old.png';
    const current = createUser({ avatarKey: key, avatarMimeType: 'image/png' });
    const updated = createUser({ avatarKey: null, avatarMimeType: null });
    const { service, storageMock, set } = createHarness({ user: current, updateResult: [updated] });

    const result = await service.deleteAvatar('user-1');

    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ avatarKey: null, avatarMimeType: null }),
    );
    expect(storageMock.delete).toHaveBeenCalledWith(key);
    expect(result.avatarUrl).toBeNull();
  });

  it('rejects password change when the current password is wrong', async () => {
    const argon2 = await import('argon2');
    vi.mocked(argon2.verify).mockResolvedValueOnce(false);
    const { service, db } = createHarness();

    await expect(
      service.changePassword('user-1', 'family-1', {
        currentPassword: 'wrong-password',
        newPassword: 'new-password',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('revokes other sessions while keeping the current family', async () => {
    const invalidateNamespace = vi.fn(async () => undefined);
    const { service, transaction, txUpdate, txSet, txUpdateWhere } = createHarness({
      cache: { invalidateNamespace } as unknown as CacheService,
    });

    const result = await service.changePassword('user-1', 'family-current', {
      currentPassword: 'old-password',
      newPassword: 'new-password',
    });

    expect(result.message).toContain('Password');
    expect(invalidateNamespace).toHaveBeenCalledWith('auth:user:user-1');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledWith(users);
    expect(txUpdate).toHaveBeenCalledWith(sessions);
    expect(txSet).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ passwordHash: 'new-hash' }),
    );
    expect(txSet).toHaveBeenNthCalledWith(2, expect.objectContaining({ revokedAt: expect.any(Date) }));
    expect(txUpdateWhere).toHaveBeenCalledTimes(2);
  });
});
