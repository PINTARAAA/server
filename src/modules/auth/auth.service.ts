import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { and, eq, gt, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { CookieOptions, Request } from 'express';
import { MailService } from '../../infrastructure/mail/mail.service.js';
import { toPublicUser, type PublicUser } from '../../common/interfaces/public-user.interface.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  passwordResetTokens,
  sessions,
  users,
  type UserRole,
} from '../../infrastructure/database/schema/index.js';
import type { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { ResetPasswordDto } from './dto/reset-password.dto.js';
import { generateFamilyId, generateOpaqueToken, hashToken } from './token.util.js';

export const REFRESH_TOKEN_COOKIE = 'refresh_token';

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
  ) {}

  getRefreshCookieOptions(): CookieOptions {
    const ttlDays = this.refreshTtlDays();
    return {
      httpOnly: true,
      secure: this.configService.get<string>('NODE_ENV') === 'production',
      sameSite: 'lax',
      path: '/auth',
      maxAge: ttlDays * 24 * 60 * 60 * 1000,
    };
  }

  clearRefreshCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.configService.get<string>('NODE_ENV') === 'production',
      sameSite: 'lax',
      path: '/auth',
    };
  }

  async register(dto: RegisterDto, req?: Request): Promise<AuthResult> {
    const email = dto.email?.trim().toLowerCase() || undefined;
    const phone = dto.phone?.trim() || undefined;
    if (!email && !phone) {
      throw new BadRequestException('Email atau nomor telepon wajib diisi');
    }

    await this.ensureIdentifierAvailable(email, phone);

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });

    try {
      const [created] = await this.db
        .insert(users)
        .values({
          name: dto.name.trim(),
          email,
          phone,
          passwordHash,
          role: 'PARENT',
          status: 'ACTIVE',
        })
        .returning();

      if (!created) {
        throw new BadRequestException('Gagal mendaftarkan akun');
      }

      return this.issueSession(created, generateFamilyId(), req);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new BadRequestException('Email atau nomor telepon sudah terdaftar');
      }
      throw error;
    }
  }

  async login(dto: LoginDto, req?: Request): Promise<AuthResult> {
    const identifier = dto.identifier.trim();
    const emailIdentifier = identifier.toLowerCase();
    const [user] = await this.db
      .select()
      .from(users)
      .where(or(eq(users.email, emailIdentifier), eq(users.phone, identifier)))
      .limit(1);

    if (!user) {
      throw new UnauthorizedException('Email/nomor telepon atau password salah');
    }

    const passwordValid = await argon2.verify(user.passwordHash, dto.password).catch(() => false);
    if (!passwordValid) {
      throw new UnauthorizedException('Email/nomor telepon atau password salah');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Akun sedang ditangguhkan');
    }

    return this.issueSession(user, generateFamilyId(), req);
  }

  async refresh(refreshToken: string | undefined, req?: Request): Promise<AuthResult> {
    if (!refreshToken) {
      throw new UnauthorizedException();
    }

    const tokenHash = hashToken(refreshToken);
    const [session] = await this.db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);

    if (!session) {
      throw new UnauthorizedException();
    }

    if (session.revokedAt) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException();
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException();
    }

    const [user] = await this.db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException();
    }

    const newToken = generateOpaqueToken();
    const newTokenHash = hashToken(newToken);
    const newExpiresAt = this.refreshExpiresAt();

    return this.db.transaction(async (tx) => {
      const [newSession] = await tx
        .insert(sessions)
        .values({
          userId: user.id,
          familyId: session.familyId,
          tokenHash: newTokenHash,
          expiresAt: newExpiresAt,
          ip: req?.ip ?? null,
          userAgent: req?.get('user-agent') ?? null,
        })
        .returning();

      if (!newSession) {
        throw new UnauthorizedException();
      }

      await tx
        .update(sessions)
        .set({ revokedAt: new Date(), replacedById: newSession.id })
        .where(eq(sessions.id, session.id));

      const accessToken = await this.signAccessToken(user, session.familyId);

      return {
        accessToken,
        refreshToken: newToken,
        user: toPublicUser(user),
      };
    });
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }
    const tokenHash = hashToken(refreshToken);
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)));
  }

  async getMe(userId: string): Promise<PublicUser> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      throw new UnauthorizedException();
    }
    return toPublicUser(user);
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const email = dto.email.trim().toLowerCase();
    const [user] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.email, email), eq(users.status, 'ACTIVE')))
      .limit(1);

    if (user) {
      const token = generateOpaqueToken();
      const tokenHash = hashToken(token);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await this.db.transaction(async (tx) => {
        await tx
          .update(passwordResetTokens)
          .set({ usedAt: new Date() })
          .where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.usedAt)));

        await tx.insert(passwordResetTokens).values({
          userId: user.id,
          tokenHash,
          expiresAt,
        });
      });

      const frontendOrigin = this.configService.get<string>('FRONTEND_ORIGIN') ?? 'http://localhost:5173';
      const resetLink = `${frontendOrigin}/reset-password?token=${token}`;
      await this.mailService.sendPasswordReset(email, resetLink);
    }

    return { message: 'Jika email terdaftar, tautan reset password sudah dikirim' };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const tokenHash = hashToken(dto.token);
    const [resetToken] = await this.db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!resetToken) {
      throw new BadRequestException('Tautan reset tidak valid atau sudah kedaluwarsa');
    }

    const passwordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    const now = new Date();

    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          passwordHash,
          tokenVersion: sql`${users.tokenVersion} + 1`,
          updatedAt: now,
        })
        .where(eq(users.id, resetToken.userId));

      await tx
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, resetToken.userId), isNull(sessions.revokedAt)));

      await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(and(eq(passwordResetTokens.userId, resetToken.userId), isNull(passwordResetTokens.usedAt)));
    });

    return { message: 'Password berhasil diperbarui. Silakan login kembali.' };
  }

  private async issueSession(user: typeof users.$inferSelect, familyId: string, req?: Request): Promise<AuthResult> {
    const refreshToken = generateOpaqueToken();
    const tokenHash = hashToken(refreshToken);

    const [session] = await this.db
      .insert(sessions)
      .values({
        userId: user.id,
        familyId,
        tokenHash,
        expiresAt: this.refreshExpiresAt(),
        ip: req?.ip ?? null,
        userAgent: req?.get('user-agent') ?? null,
      })
      .returning();

    if (!session) {
      throw new BadRequestException('Gagal membuat sesi');
    }

    const accessToken = await this.signAccessToken(user, familyId);

    return {
      accessToken,
      refreshToken,
      user: toPublicUser(user),
    };
  }

  private async signAccessToken(user: { id: string; role: UserRole; tokenVersion: number }, familyId: string) {
    return this.jwtService.signAsync({
      sub: user.id,
      role: user.role,
      fid: familyId,
      tv: user.tokenVersion,
    });
  }

  private refreshTtlDays(): number {
    const raw = Number(this.configService.get<string>('REFRESH_TTL_DAYS') ?? 14);
    return Number.isFinite(raw) && raw > 0 ? raw : 14;
  }

  private refreshExpiresAt(): Date {
    return new Date(Date.now() + this.refreshTtlDays() * 24 * 60 * 60 * 1000);
  }

  private async ensureIdentifierAvailable(email: string | undefined, phone: string | undefined): Promise<void> {
    const conditions: SQL[] = [];
    if (email) {
      conditions.push(eq(users.email, email));
    }
    if (phone) {
      conditions.push(eq(users.phone, phone));
    }

    const identifierFilter = conditions.length === 1 ? conditions[0] : or(...conditions);

    const [existing] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(identifierFilter)
      .limit(1);

    if (existing) {
      throw new BadRequestException('Email atau nomor telepon sudah terdaftar');
    }
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.familyId, familyId), isNull(sessions.revokedAt)));
  }
}
