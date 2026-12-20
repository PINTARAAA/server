import type { ConfigService } from '@nestjs/config';
import { CACHE_TTL_SECONDS, DEFAULT_CACHE_KEY_PREFIX } from './cache.constants.js';
import { loadCacheConfig } from './cache.config.js';
import { RedisCacheService } from './redis-cache.service.js';

const mocks = vi.hoisted(() => {
  let store = new Map<string, string>();

  const get = vi.fn(async (key: string) => store.get(key) ?? null);
  const set = vi.fn(async (key: string, value: string) => {
    store.set(key, value);
    return 'OK';
  });
  const del = vi.fn(async (key: string) => (store.delete(key) ? 1 : 0));
  const incr = vi.fn(async (key: string) => {
    const next = Number.parseInt(store.get(key) ?? '0', 10) + 1;
    store.set(key, String(next));
    return next;
  });
  const disconnect = vi.fn();
  const on = vi.fn();
  const constructorSpy = vi.fn();

  class RedisMock {
    on = on;
    disconnect = disconnect;
    get = get;
    set = set;
    del = del;
    incr = incr;
    constructor(...args: unknown[]) {
      constructorSpy(...args);
    }
  }

  return {
    get,
    set,
    del,
    incr,
    disconnect,
    on,
    constructorSpy,
    RedisMock,
    resetStore: () => {
      store = new Map();
    },
  };
});

vi.mock('ioredis', () => ({ Redis: mocks.RedisMock }));

const config = {
  enabled: true,
  redisUrl: 'redis://localhost:6379/1',
  keyPrefix: 'test:cache',
};

describe('loadCacheConfig', () => {
  it('disables the cache when REDIS_CACHE_URL is empty', () => {
    const configService = {
      get: vi.fn(() => undefined),
    } as unknown as ConfigService;

    expect(loadCacheConfig(configService)).toEqual({
      enabled: false,
      redisUrl: null,
      keyPrefix: DEFAULT_CACHE_KEY_PREFIX,
    });
  });

  it('validates the Redis URL and key prefix', () => {
    const configService = {
      get: vi.fn((key: string) =>
        key === 'REDIS_CACHE_URL'
          ? 'rediss://cache.example.com:6380/1'
          : 'custom:cache',
      ),
    } as unknown as ConfigService;

    expect(loadCacheConfig(configService)).toEqual({
      enabled: true,
      redisUrl: 'rediss://cache.example.com:6380/1',
      keyPrefix: 'custom:cache',
    });

    const invalidUrl = {
      get: vi.fn((key: string) =>
        key === 'REDIS_CACHE_URL' ? 'http://localhost:6379' : undefined,
      ),
    } as unknown as ConfigService;
    expect(() => loadCacheConfig(invalidUrl)).toThrow('Invalid REDIS_CACHE_URL');
  });
});

describe('RedisCacheService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resetStore();
  });

  it('does not connect to Redis when disabled and executes loaders directly', async () => {
    const service = new RedisCacheService({
      enabled: false,
      redisUrl: null,
      keyPrefix: 'test:cache',
    });
    const loader = vi.fn(async () => ({ value: 1 }));

    await expect(
      service.getOrSet('ns', 'key', 60, loader),
    ).resolves.toEqual({ value: 1 });
    await expect(service.get('ns', 'key')).resolves.toBeNull();
    await service.invalidateNamespace('ns');

    expect(mocks.constructorSpy).not.toHaveBeenCalled();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('connects with fail-fast options', () => {
    new RedisCacheService(config);

    expect(mocks.constructorSpy).toHaveBeenCalledWith(
      'redis://localhost:6379/1',
      expect.objectContaining({
        enableOfflineQueue: false,
        connectTimeout: 1_000,
        commandTimeout: 500,
        maxRetriesPerRequest: 1,
      }),
    );
    expect(mocks.on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  it('stores JSON with a TTL and reads it back', async () => {
    const service = new RedisCacheService(config);

    await service.set('public', 'landing', { stats: { tutors: 3 } }, 300);
    await expect(service.get('public', 'landing')).resolves.toEqual({
      stats: { tutors: 3 },
    });

    expect(mocks.set).toHaveBeenCalledWith(
      'test:cache:public:v0:landing',
      JSON.stringify({ stats: { tutors: 3 } }),
      'PX',
      300_000,
    );
  });

  it('caches loader results and skips the loader on the next call', async () => {
    const service = new RedisCacheService(config);
    const loader = vi.fn(async () => ({ value: 42 }));

    await expect(service.getOrSet('ns', 'key', 60, loader)).resolves.toEqual({
      value: 42,
    });
    await expect(service.getOrSet('ns', 'key', 60, loader)).resolves.toEqual({
      value: 42,
    });

    expect(loader).toHaveBeenCalledTimes(1);
    expect(mocks.set).toHaveBeenCalledTimes(1);
  });

  it('invalidates a whole namespace by bumping its version', async () => {
    const service = new RedisCacheService(config);
    const loader = vi.fn(async () => ({ value: 'fresh' }));

    await service.set('master-data', 'levels', { value: 'stale' }, 60);
    await service.invalidateNamespace('master-data');
    await expect(service.get('master-data', 'levels')).resolves.toBeNull();
    await expect(service.getOrSet('master-data', 'levels', 60, loader)).resolves.toEqual({
      value: 'fresh',
    });

    expect(mocks.incr).toHaveBeenCalledWith('test:cache:ver:master-data');
    expect(loader).toHaveBeenCalledTimes(1);
    expect(mocks.set).toHaveBeenLastCalledWith(
      'test:cache:master-data:v1:levels',
      JSON.stringify({ value: 'fresh' }),
      'PX',
      60_000,
    );
  });

  it('treats invalid JSON as a cache miss and removes the broken entry', async () => {
    const service = new RedisCacheService(config);
    mocks.get.mockResolvedValueOnce('0').mockResolvedValueOnce('{broken');

    await expect(service.get('ns', 'key')).resolves.toBeNull();
    expect(mocks.del).toHaveBeenCalledWith('test:cache:ns:v0:key');
  });

  it('fails open when Redis is unavailable', async () => {
    const service = new RedisCacheService(config);
    const loader = vi.fn(async () => 7);
    mocks.get.mockRejectedValueOnce(new Error('redis down'));
    mocks.set.mockRejectedValueOnce(new Error('redis down'));

    await expect(service.getOrSet('ns', 'key', 60, loader)).resolves.toBe(7);
    expect(loader).toHaveBeenCalledTimes(1);

    mocks.get.mockRejectedValueOnce(new Error('redis down'));
    await expect(service.get('ns', 'key')).resolves.toBeNull();

    mocks.incr.mockRejectedValueOnce(new Error('redis down'));
    await expect(service.invalidateNamespace('ns')).resolves.toBeUndefined();
  });

  it('disconnects the Redis client on module destroy', () => {
    const service = new RedisCacheService(config);
    service.onModuleDestroy();
    expect(mocks.disconnect).toHaveBeenCalledTimes(1);
  });

  it('exposes TTL defaults for feature caches', () => {
    expect(CACHE_TTL_SECONDS.authSession).toBe(60);
    expect(CACHE_TTL_SECONDS.publicLanding).toBe(300);
    expect(CACHE_TTL_SECONDS.notificationsUnread).toBe(300);
  });
});
