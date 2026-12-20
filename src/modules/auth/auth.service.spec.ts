import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { MailService } from '../../infrastructure/mail/mail.service.js';
import type { StorageService } from '../../infrastructure/storage/storage.interface.js';
import { AuthService } from './auth.service.js';

const storage = {
  put: vi.fn(),
  get: vi.fn(),
  delete: vi.fn(),
} as unknown as StorageService;

function createConfig(): ConfigService {
  return {
    get: vi.fn((key: string) => {
      if (key === 'FRONTEND_ORIGIN') return 'http://frontend.test';
      if (key === 'REFRESH_TTL_DAYS') return '14';
      return undefined;
    }),
  } as unknown as ConfigService;
}

describe('AuthService (validation paths)', () => {
  const jwtService = {} as JwtService;

  it('rejects registration without email or phone', async () => {
    const db = {} as never;
    const sendPasswordReset = vi.fn();
    const mail = { sendPasswordReset } as unknown as MailService;
    const service = new AuthService(
      db,
      jwtService,
      createConfig(),
      mail,
      storage,
    );

    await expect(
      service.register({ name: 'Parent', password: 'password123' } as never),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns generic message for forgot password when email is unknown', async () => {
    const limit = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const db = { select } as never;
    const sendPasswordReset = vi.fn();
    const mail = { sendPasswordReset } as unknown as MailService;
    const service = new AuthService(
      db,
      jwtService,
      createConfig(),
      mail,
      storage,
    );

    const result = await service.forgotPassword({
      email: 'unknown@example.com',
    });

    expect(result.message).toContain('Jika email terdaftar');
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });

  it('returns generic message for forgot password when email enqueue fails', async () => {
    const user = {
      id: 'user-1',
      name: 'Budi',
      email: 'budi@example.com',
      status: 'ACTIVE',
    };
    const limit = vi.fn().mockResolvedValue([user]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const tx = {
      update: vi.fn(() => ({
        set: vi.fn(() => ({ where: vi.fn(async () => undefined) })),
      })),
      insert: vi.fn(() => ({
        values: vi.fn(async () => undefined),
      })),
    };
    const transaction = vi.fn(async (cb: (trx: unknown) => Promise<unknown>) =>
      cb(tx),
    );
    const db = { select, transaction } as never;
    const sendPasswordReset = vi
      .fn()
      .mockRejectedValueOnce(new Error('redis down'));
    const mail = { sendPasswordReset } as unknown as MailService;
    const service = new AuthService(
      db,
      jwtService,
      createConfig(),
      mail,
      storage,
    );

    const result = await service.forgotPassword({ email: 'Budi@Example.com' });

    expect(result.message).toBe(
      'Jika email terdaftar, tautan reset password sudah dikirim',
    );
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(tx.insert).toHaveBeenCalled();
    expect(sendPasswordReset).toHaveBeenCalledTimes(1);
  });

  it('rejects reset password with unknown token', async () => {
    const limit = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const db = { select } as never;
    const sendPasswordReset = vi.fn();
    const mail = { sendPasswordReset } as unknown as MailService;
    const service = new AuthService(
      db,
      jwtService,
      createConfig(),
      mail,
      storage,
    );

    await expect(
      service.resetPassword({
        token: 'invalid-token',
        newPassword: 'newpassword123',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('does nothing on logout without refresh token', async () => {
    const db = {} as never;
    const sendPasswordReset = vi.fn();
    const mail = { sendPasswordReset } as unknown as MailService;
    const service = new AuthService(
      db,
      jwtService,
      createConfig(),
      mail,
      storage,
    );
    await expect(service.logout(undefined)).resolves.toBeUndefined();
  });
});

describe('AuthService refresh rotation grace', () => {
  const now = Date.now();
  const refreshToken = 'old-refresh-token';

  function createRefreshDb(
    sessionRow: Record<string, unknown>,
    userRow: Record<string, unknown>,
  ) {
    const limitFor = (rows: unknown[]) => vi.fn().mockResolvedValue(rows);
    const select = vi
      .fn()
      .mockReturnValueOnce({
        from: () => ({ where: () => ({ limit: limitFor([sessionRow]) }) }),
      })
      .mockReturnValueOnce({
        from: () => ({ where: () => ({ limit: limitFor([userRow]) }) }),
      });
    const txInsertValues = vi.fn(() => ({
      returning: vi.fn().mockResolvedValue([{ id: 'new-session' }]),
    }));
    const txSet = vi.fn(() => ({
      where: vi.fn().mockResolvedValue(undefined),
    }));
    const txUpdate = vi.fn(() => ({ set: txSet }));
    const tx = {
      insert: vi.fn(() => ({ values: txInsertValues })),
      update: txUpdate,
    };
    const transaction = vi.fn(async (cb: (trx: unknown) => Promise<unknown>) =>
      cb(tx),
    );
    const updateSet = vi.fn(() => ({
      where: vi.fn().mockResolvedValue(undefined),
    }));
    const update = vi.fn(() => ({ set: updateSet }));
    return { db: { select, transaction, update } as never, txSet, update };
  }

  function createService(db: never) {
    const signAsync = vi.fn().mockResolvedValue('new-access-token');
    const jwtService = { signAsync } as unknown as JwtService;
    const mail = { sendPasswordReset: vi.fn() } as unknown as MailService;
    return new AuthService(db, jwtService, createConfig(), mail, storage);
  }

  const userRow = {
    id: 'user-1',
    name: 'Budi',
    email: 'budi@example.com',
    phone: null,
    role: 'ADMIN',
    status: 'ACTIVE',
    avatarKey: null,
    tokenVersion: 1,
    createdAt: new Date(now - 1000),
    updatedAt: new Date(now - 1000),
  };

  function sessionRow(revokedAt: Date) {
    return {
      id: 'session-1',
      userId: 'user-1',
      familyId: 'family-1',
      tokenHash: 'hash',
      expiresAt: new Date(now + 60_000),
      revokedAt,
      replacedById: 'session-2',
      ip: null,
      userAgent: null,
      createdAt: new Date(now - 1000),
    };
  }

  it('accepts a recently rotated token without revoking the family', async () => {
    const revokedAt = new Date(now - 1000);
    const { db, txSet, update } = createRefreshDb(
      sessionRow(revokedAt),
      userRow,
    );
    const service = createService(db);

    const result = await service.refresh(refreshToken, {
      ip: '127.0.0.1',
      get: () => 'ua',
    } as never);

    expect(result.accessToken).toBe('new-access-token');
    expect(update).not.toHaveBeenCalled();
    expect(txSet).toHaveBeenCalledWith(
      expect.objectContaining({ revokedAt, replacedById: 'new-session' }),
    );
  });

  it('revokes the family when a rotated token is reused after the grace window', async () => {
    const revokedAt = new Date(now - 60_000);
    const { db, update } = createRefreshDb(sessionRow(revokedAt), userRow);
    const service = createService(db);

    await expect(service.refresh(refreshToken)).rejects.toThrow('Unauthorized');
    expect(update).toHaveBeenCalledTimes(1);
  });
});
