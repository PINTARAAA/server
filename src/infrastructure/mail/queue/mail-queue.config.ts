import type { ConfigService } from '@nestjs/config';
import { MAIL_QUEUE_DEFAULTS } from './mail-queue.constants.js';

export const MAIL_QUEUE_CONFIG = Symbol('MAIL_QUEUE_CONFIG');

export interface MailQueueConfig {
  enabled: boolean;
  redisUrl: string | null;
  concurrency: number;
  maxAttempts: number;
  backoffMs: number;
  enqueueTimeoutMs: number;
}

function parseEnabled(raw: string | undefined, name: string): boolean {
  if (raw === undefined) return true;
  const normalized = raw.trim().toLowerCase();
  if (normalized === '' || ['true', '1', 'yes'].includes(normalized)) {
    return true;
  }
  if (['false', '0', 'no'].includes(normalized)) {
    return false;
  }
  throw new Error(`Invalid ${name}: ${raw}`);
}

function parseInteger(
  raw: string | undefined,
  name: string,
  defaultValue: number,
  min: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${name}: ${raw}`);
  }
  return value;
}

function validateRedisUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Invalid REDIS_QUEUE_URL');
  }
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
    throw new Error('Invalid REDIS_QUEUE_URL: protocol must be redis:// or rediss://');
  }
  if (!url.hostname) {
    throw new Error('Invalid REDIS_QUEUE_URL: host is required');
  }
  return raw;
}

export function loadMailQueueConfig(config: ConfigService): MailQueueConfig {
  const enabled = parseEnabled(
    config.get<string>('MAIL_QUEUE_ENABLED'),
    'MAIL_QUEUE_ENABLED',
  );

  const rawRedisUrl = config.get<string>('REDIS_QUEUE_URL')?.trim();
  let redisUrl: string | null = null;
  if (enabled) {
    if (!rawRedisUrl) {
      throw new Error('MAIL_QUEUE_ENABLED=true requires REDIS_QUEUE_URL');
    }
    redisUrl = validateRedisUrl(rawRedisUrl);
  } else if (rawRedisUrl) {
    redisUrl = validateRedisUrl(rawRedisUrl);
  }

  const concurrency = parseInteger(
    config.get<string>('MAIL_QUEUE_CONCURRENCY'),
    'MAIL_QUEUE_CONCURRENCY',
    MAIL_QUEUE_DEFAULTS.concurrency,
    1,
    50,
  );
  const maxAttempts = parseInteger(
    config.get<string>('MAIL_QUEUE_MAX_ATTEMPTS'),
    'MAIL_QUEUE_MAX_ATTEMPTS',
    MAIL_QUEUE_DEFAULTS.maxAttempts,
    1,
    10,
  );
  const backoffMs = parseInteger(
    config.get<string>('MAIL_QUEUE_BACKOFF_MS'),
    'MAIL_QUEUE_BACKOFF_MS',
    MAIL_QUEUE_DEFAULTS.backoffMs,
    1_000,
    3_600_000,
  );
  const enqueueTimeoutMs = parseInteger(
    config.get<string>('MAIL_QUEUE_ENQUEUE_TIMEOUT_MS'),
    'MAIL_QUEUE_ENQUEUE_TIMEOUT_MS',
    MAIL_QUEUE_DEFAULTS.enqueueTimeoutMs,
    100,
    10_000,
  );

  return {
    enabled,
    redisUrl,
    concurrency,
    maxAttempts,
    backoffMs,
    enqueueTimeoutMs,
  };
}
