import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { JwtService } from '@nestjs/jwt';
import type { CacheService } from '../../infrastructure/cache/index.js';
import { authCacheNamespace, authSessionCacheKey } from '../../infrastructure/cache/index.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

interface GuardRequest {
  headers: Record<string, string | undefined>;
  user?: unknown;
}

function createContext(request: GuardRequest): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

function createDbRows(rows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn().mockReturnValue({ limit });
  const innerJoin = vi.fn().mockReturnValue({ where });
  const from = vi.fn().mockReturnValue({ innerJoin });
  const select = vi.fn().mockReturnValue({ from });
  return { db: { select }, limit };
}

function createCache(overrides: Partial<CacheService> = {}): CacheService {
  return {
    get: vi.fn(async () => null),
    set: vi.fn(async () => undefined),
    getOrSet: vi.fn(async (_namespace, _key, _ttl, loader) => loader()),
    delete: vi.fn(async () => undefined),
    invalidateNamespace: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe('JwtAuthGuard', () => {
  const verifyAsync = vi.fn();
  const jwtService = { verifyAsync } as unknown as JwtService;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips verification for public routes', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(true) } as unknown as Reflector;
    const { db, limit } = createDbRows([]);
    const guard = new JwtAuthGuard(reflector, jwtService, db as never, createCache());
    await expect(guard.canActivate(createContext({ headers: {} }))).resolves.toBe(true);
    expect(limit).not.toHaveBeenCalled();
  });

  it('rejects missing authorization header', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const { db } = createDbRows([]);
    const guard = new JwtAuthGuard(reflector, jwtService, db as never, createCache());
    await expect(guard.canActivate(createContext({ headers: {} }))).rejects.toThrow(UnauthorizedException);
  });

  it('rejects invalid access token', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const { db } = createDbRows([]);
    verifyAsync.mockRejectedValue(new Error('invalid'));
    const guard = new JwtAuthGuard(reflector, jwtService, db as never, createCache());
    await expect(
      guard.canActivate(createContext({ headers: { authorization: 'Bearer bad' } })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects when session is revoked/absent', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const { db } = createDbRows([]);
    verifyAsync.mockResolvedValue({ sub: 'u1', fid: 'f1', tv: 0 });
    const guard = new JwtAuthGuard(reflector, jwtService, db as never, createCache());
    await expect(
      guard.canActivate(createContext({ headers: { authorization: 'Bearer token' } })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects suspended user and mismatched token version', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    verifyAsync.mockResolvedValue({ sub: 'u1', fid: 'f1', tv: 1 });

    const suspended = createDbRows([{ id: 'u1', role: 'PARENT', status: 'SUSPENDED', tokenVersion: 1 }]);
    const guardSuspended = new JwtAuthGuard(reflector, jwtService, suspended.db as never, createCache());
    await expect(
      guardSuspended.canActivate(createContext({ headers: { authorization: 'Bearer token' } })),
    ).rejects.toThrow(UnauthorizedException);

    const staleVersion = createDbRows([{ id: 'u1', role: 'PARENT', status: 'ACTIVE', tokenVersion: 2 }]);
    const guardStale = new JwtAuthGuard(reflector, jwtService, staleVersion.db as never, createCache());
    await expect(
      guardStale.canActivate(createContext({ headers: { authorization: 'Bearer token' } })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('attaches authenticated user to request', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const { db } = createDbRows([
      {
        id: 'u1',
        role: 'ADMIN',
        status: 'ACTIVE',
        tokenVersion: 3,
        sessionExpiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    verifyAsync.mockResolvedValue({ sub: 'u1', fid: 'f1', tv: 3 });

    const request: GuardRequest = { headers: { authorization: 'Bearer token' } };
    const guard = new JwtAuthGuard(reflector, jwtService, db as never, createCache());

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(request.user).toEqual({
      id: 'u1',
      role: 'ADMIN',
      status: 'ACTIVE',
      familyId: 'f1',
      tokenVersion: 3,
    });
  });

  it('uses cached auth context without querying the database', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const { db, limit } = createDbRows([]);
    verifyAsync.mockResolvedValue({ sub: 'u1', fid: 'f1', tv: 3 });
    const cache = createCache({
      get: vi.fn(async () => ({
        role: 'ADMIN',
        status: 'ACTIVE',
        tokenVersion: 3,
        sessionExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      })),
    });
    const request: GuardRequest = { headers: { authorization: 'Bearer token' } };
    const guard = new JwtAuthGuard(reflector, jwtService, db as never, cache);

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(limit).not.toHaveBeenCalled();
    expect(request.user).toEqual({
      id: 'u1',
      role: 'ADMIN',
      status: 'ACTIVE',
      familyId: 'f1',
      tokenVersion: 3,
    });
  });

  it('caches a valid database session lookup with a bounded TTL', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const expiresAt = new Date(Date.now() + 300_000);
    const { db } = createDbRows([
      {
        id: 'u1',
        role: 'PARENT',
        status: 'ACTIVE',
        tokenVersion: 2,
        sessionExpiresAt: expiresAt,
      },
    ]);
    verifyAsync.mockResolvedValue({ sub: 'u1', fid: 'f1', tv: 2 });
    const cache = createCache();
    const guard = new JwtAuthGuard(reflector, jwtService, db as never, cache);

    await expect(
      guard.canActivate(
        createContext({ headers: { authorization: 'Bearer token' } }),
      ),
    ).resolves.toBe(true);

    expect(cache.set).toHaveBeenCalledWith(
      authCacheNamespace('u1'),
      authSessionCacheKey('f1'),
      {
        role: 'PARENT',
        status: 'ACTIVE',
        tokenVersion: 2,
        sessionExpiresAt: expiresAt.toISOString(),
      },
      60,
    );
  });

  it('falls back to the database when the cached session has expired', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const { db, limit } = createDbRows([
      {
        id: 'u1',
        role: 'PARENT',
        status: 'ACTIVE',
        tokenVersion: 1,
        sessionExpiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    verifyAsync.mockResolvedValue({ sub: 'u1', fid: 'f1', tv: 1 });
    const cache = createCache({
      get: vi.fn(async () => ({
        role: 'PARENT',
        status: 'ACTIVE',
        tokenVersion: 1,
        sessionExpiresAt: new Date(Date.now() - 1_000).toISOString(),
      })),
    });
    const guard = new JwtAuthGuard(reflector, jwtService, db as never, cache);

    await expect(
      guard.canActivate(
        createContext({ headers: { authorization: 'Bearer token' } }),
      ),
    ).resolves.toBe(true);
    expect(limit).toHaveBeenCalledTimes(1);
  });
});
