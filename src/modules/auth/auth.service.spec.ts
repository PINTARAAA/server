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
    const service = new AuthService(db, jwtService, createConfig(), mail, storage);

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
    const service = new AuthService(db, jwtService, createConfig(), mail, storage);

    const result = await service.forgotPassword({ email: 'unknown@example.com' });

    expect(result.message).toContain('Jika email terdaftar');
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });

  it('rejects reset password with unknown token', async () => {
    const limit = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const db = { select } as never;
    const sendPasswordReset = vi.fn();
    const mail = { sendPasswordReset } as unknown as MailService;
    const service = new AuthService(db, jwtService, createConfig(), mail, storage);

    await expect(
      service.resetPassword({ token: 'invalid-token', newPassword: 'newpassword123' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('does nothing on logout without refresh token', async () => {
    const db = {} as never;
    const sendPasswordReset = vi.fn();
    const mail = { sendPasswordReset } as unknown as MailService;
    const service = new AuthService(db, jwtService, createConfig(), mail, storage);
    await expect(service.logout(undefined)).resolves.toBeUndefined();
  });
});
