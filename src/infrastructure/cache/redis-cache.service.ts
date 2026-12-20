import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { CacheConfig } from './cache.config.js';
import { CACHE_CONFIG } from './cache.constants.js';

export interface CacheService {
  get<T>(namespace: string, key: string): Promise<T | null>;
  set<T>(namespace: string, key: string, value: T, ttlSeconds: number): Promise<void>;
  getOrSet<T>(
    namespace: string,
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<T>;
  delete(namespace: string, key: string): Promise<void>;
  invalidateNamespace(namespace: string): Promise<void>;
}

@Injectable()
export class RedisCacheService implements CacheService, OnModuleDestroy {
  private readonly logger = new Logger(RedisCacheService.name);
  private readonly client: Redis | null = null;
  private lastErrorLogAt = 0;

  constructor(@Inject(CACHE_CONFIG) private readonly config: CacheConfig) {
    if (!config.enabled || !config.redisUrl) {
      return;
    }

    const client = new Redis(config.redisUrl, {
      enableOfflineQueue: false,
      connectTimeout: 1_000,
      commandTimeout: 500,
      maxRetriesPerRequest: 1,
    });
    client.on('error', (error: Error) => {
      this.logError('connection', error);
    });
    this.client = client;
  }

  private activeClient(): Redis | null {
    return this.config.enabled ? this.client : null;
  }

  private versionKey(namespace: string): string {
    return `${this.config.keyPrefix}:ver:${namespace}`;
  }

  private entryKey(namespace: string, version: number, key: string): string {
    return `${this.config.keyPrefix}:${namespace}:v${version}:${key}`;
  }

  private async resolveVersion(client: Redis, namespace: string): Promise<number> {
    const raw = await client.get(this.versionKey(namespace));
    if (!raw) {
      return 0;
    }
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }

  private logError(operation: string, error: unknown): void {
    const now = Date.now();
    if (now - this.lastErrorLogAt < 10_000) {
      return;
    }
    this.lastErrorLogAt = now;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.warn(
      `Redis cache ${operation} gagal; menggunakan fallback database: ${message}`,
    );
  }

  async get<T>(namespace: string, key: string): Promise<T | null> {
    const client = this.activeClient();
    if (!client) {
      return null;
    }

    try {
      const version = await this.resolveVersion(client, namespace);
      const cacheKey = this.entryKey(namespace, version, key);
      const raw = await client.get(cacheKey);
      if (raw === null) {
        return null;
      }
      try {
        return JSON.parse(raw) as T;
      } catch (error) {
        this.logError('parse', error);
        await client.del(cacheKey).catch(() => undefined);
        return null;
      }
    } catch (error) {
      this.logError('get', error);
      return null;
    }
  }

  async set<T>(
    namespace: string,
    key: string,
    value: T,
    ttlSeconds: number,
  ): Promise<void> {
    const client = this.activeClient();
    if (!client || !Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
      return;
    }

    const payload = JSON.stringify(value);
    if (payload === undefined) {
      return;
    }

    const ttlMs = Math.max(1, Math.floor(ttlSeconds)) * 1_000;
    try {
      const version = await this.resolveVersion(client, namespace);
      await client.set(
        this.entryKey(namespace, version, key),
        payload,
        'PX',
        ttlMs,
      );
    } catch (error) {
      this.logError('set', error);
    }
  }

  async getOrSet<T>(
    namespace: string,
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    const cached = await this.get<T>(namespace, key);
    if (cached !== null) {
      return cached;
    }

    const value = await loader();
    await this.set(namespace, key, value, ttlSeconds);
    return value;
  }

  async delete(namespace: string, key: string): Promise<void> {
    const client = this.activeClient();
    if (!client) {
      return;
    }

    try {
      const version = await this.resolveVersion(client, namespace);
      await client.del(this.entryKey(namespace, version, key));
    } catch (error) {
      this.logError('delete', error);
    }
  }

  async invalidateNamespace(namespace: string): Promise<void> {
    const client = this.activeClient();
    if (!client) {
      return;
    }

    try {
      await client.incr(this.versionKey(namespace));
    } catch (error) {
      this.logError('invalidate', error);
    }
  }

  onModuleDestroy(): void {
    this.client?.disconnect();
  }
}
