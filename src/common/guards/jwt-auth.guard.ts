import { type CanActivate, type ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { IS_PUBLIC_KEY } from '../auth.constants.js';
import type { AuthUser } from '../interfaces/auth-user.interface.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { sessions, users, type UserRole } from '../../infrastructure/database/schema/index.js';

interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  fid: string;
  tv: number;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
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

    const [row] = await this.db
      .select({
        id: users.id,
        role: users.role,
        status: users.status,
        tokenVersion: users.tokenVersion,
      })
      .from(users)
      .innerJoin(sessions, eq(sessions.userId, users.id))
      .where(
        and(
          eq(users.id, payload.sub),
          eq(sessions.familyId, payload.fid),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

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
