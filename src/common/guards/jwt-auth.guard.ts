import { type CanActivate, type ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { IS_PUBLIC_KEY } from '../auth.constants.js';
import type { AuthUser } from '../interfaces/auth-user.interface.js';
import {
  CACHE_SERVICE,
  CACHE_TTL_SECONDS,
  authCacheNamespace,
  authSessionCacheKey,
  type CacheService,
} from '../../infrastructure/cache/index.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  sessions,
  users,
  type UserRole,
  type UserStatus,
} from '../../infrastructure/database/schema/index.js';

interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  fid: string;
  tv: number;
}

interface CachedAuthSession {
  role: UserRole;
  status: UserStatus;
  tokenVersion: number;
  sessionExpiresAt: string;
}

function isUserRole(value: unknown): value is UserRole {
  return value === 'ADMIN' || value === 'TUTOR' || value === 'PARENT';
}

function isUserStatus(value: unknown): value is UserStatus {
  return value === 'ACTIVE' || value === 'SUSPENDED';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(CACHE_SERVICE) private readonly cache: CacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; user?: AuthUser }>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException();
    }

    const token = header.slice('Bearer '.length).trim();
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }

    if (!payload?.sub || !payload?.fid) {
      throw new UnauthorizedException();
    }

    const now = Date.now();
    const namespace = authCacheNamespace(payload.sub);
    const cacheKey = authSessionCacheKey(payload.fid);
    const cached = await this.cache.get<CachedAuthSession>(namespace, cacheKey);

    let row: {
      id: string;
      role: UserRole;
      status: UserStatus;
      tokenVersion: number;
    } | null = null;

    if (
      cached &&
      isUserRole(cached.role) &&
      isUserStatus(cached.status) &&
      typeof cached.tokenVersion === 'number' &&
      typeof cached.sessionExpiresAt === 'string'
    ) {
      const expiresAt = Date.parse(cached.sessionExpiresAt);
      if (Number.isFinite(expiresAt) && expiresAt > now) {
        row = {
          id: payload.sub,
          role: cached.role,
          status: cached.status,
          tokenVersion: cached.tokenVersion,
        };
      }
    }

    if (!row) {
      const [dbRow] = await this.db
        .select({
          id: users.id,
          role: users.role,
          status: users.status,
          tokenVersion: users.tokenVersion,
          sessionExpiresAt: sessions.expiresAt,
        })
        .from(users)
        .innerJoin(sessions, eq(sessions.userId, users.id))
        .where(
          and(
            eq(users.id, payload.sub),
            eq(sessions.familyId, payload.fid),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, new Date(now)),
          ),
        )
        .limit(1);

      if (dbRow) {
        row = {
          id: dbRow.id,
          role: dbRow.role,
          status: dbRow.status,
          tokenVersion: dbRow.tokenVersion,
        };

        if (row.status === 'ACTIVE' && row.tokenVersion === payload.tv) {
          const remainingSeconds = Math.floor(
            (dbRow.sessionExpiresAt.getTime() - now) / 1_000,
          );
          const ttlSeconds = Math.min(
            CACHE_TTL_SECONDS.authSession,
            remainingSeconds,
          );
          if (ttlSeconds > 0) {
            await this.cache.set(
              namespace,
              cacheKey,
              {
                role: row.role,
                status: row.status,
                tokenVersion: row.tokenVersion,
                sessionExpiresAt: dbRow.sessionExpiresAt.toISOString(),
              } satisfies CachedAuthSession,
              ttlSeconds,
            );
          }
        }
      }
    }

    if (!row || row.status !== 'ACTIVE' || row.tokenVersion !== payload.tv) {
      throw new UnauthorizedException();
    }

    request.user = {
      id: row.id,
      role: row.role,
      status: row.status,
      familyId: payload.fid,
      tokenVersion: row.tokenVersion,
    };

    return true;
  }
}
