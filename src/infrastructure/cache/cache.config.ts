import type { ConfigService } from '@nestjs/config';
import { DEFAULT_CACHE_KEY_PREFIX } from './cache.constants.js';

export interface CacheConfig {
  enabled: boolean;
  redisUrl: string | null;
  keyPrefix: string;
}

function validateRedisUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Invalid REDIS_CACHE_URL');
  }
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
    throw new Error('Invalid REDIS_CACHE_URL: protocol must be redis:// or rediss://');
  }
  if (!url.hostname) {
    throw new Error('Invalid REDIS_CACHE_URL: host is required');
  }
  return raw;
}

function resolveKeyPrefix(raw: string | undefined): string {
  const prefix = raw?.trim();
  if (!prefix) {
    return DEFAULT_CACHE_KEY_PREFIX;
  }
  if (!/^[A-Za-z0-9._:-]+$/.test(prefix)) {
    throw new Error('Invalid CACHE_KEY_PREFIX');
  }
  return prefix;
}

export function loadCacheConfig(config: ConfigService): CacheConfig {
  const rawRedisUrl = config.get<string>('REDIS_CACHE_URL')?.trim();
  const redisUrl = rawRedisUrl ? validateRedisUrl(rawRedisUrl) : null;
  const keyPrefix = resolveKeyPrefix(config.get<string>('CACHE_KEY_PREFIX'));

  return {
    enabled: redisUrl !== null,
    redisUrl,
    keyPrefix,
  };
}
