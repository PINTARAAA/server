import type { ConfigService } from '@nestjs/config';
import { loadMailQueueConfig } from './mail-queue.config.js';

function createConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('loadMailQueueConfig', () => {
  it('uses defaults when queue is enabled and only URL is set', () => {
    const config = loadMailQueueConfig(
      createConfig({
        MAIL_QUEUE_ENABLED: 'true',
        REDIS_QUEUE_URL: 'redis://localhost:6379/0',
      }),
    );

    expect(config).toEqual({
      enabled: true,
      redisUrl: 'redis://localhost:6379/0',
      concurrency: 5,
      maxAttempts: 5,
      backoffMs: 30_000,
      enqueueTimeoutMs: 1_000,
    });
  });

  it('accepts false/0/no for disabled mode without requiring URL', () => {
    for (const raw of ['false', '0', 'no', ' FALSE ']) {
      const config = loadMailQueueConfig(
        createConfig({ MAIL_QUEUE_ENABLED: raw }),
      );
      expect(config.enabled).toBe(false);
      expect(config.redisUrl).toBeNull();
    }
  });

  it('rejects invalid boolean values', () => {
    expect(() =>
      loadMailQueueConfig(createConfig({ MAIL_QUEUE_ENABLED: 'maybe' })),
    ).toThrow('Invalid MAIL_QUEUE_ENABLED');
  });

  it('requires REDIS_QUEUE_URL when enabled', () => {
    expect(() =>
      loadMailQueueConfig(createConfig({ MAIL_QUEUE_ENABLED: 'true' })),
    ).toThrow('requires REDIS_QUEUE_URL');
  });

  it('accepts redis and rediss URLs and rejects invalid URLs', () => {
    expect(
      loadMailQueueConfig(
        createConfig({
          MAIL_QUEUE_ENABLED: 'true',
          REDIS_QUEUE_URL: 'rediss://secure.example.com:6380/1',
        }),
      ).redisUrl,
    ).toBe('rediss://secure.example.com:6380/1');

    for (const url of ['http://localhost:6379', 'not-a-url', 'redis://', 'redis:///0']) {
      expect(() =>
        loadMailQueueConfig(
          createConfig({
            MAIL_QUEUE_ENABLED: 'true',
            REDIS_QUEUE_URL: url,
          }),
        ),
      ).toThrow('Invalid REDIS_QUEUE_URL');
    }
  });

  it('validates numeric ranges', () => {
    const base = {
      MAIL_QUEUE_ENABLED: 'true',
      REDIS_QUEUE_URL: 'redis://localhost:6379/0',
    };

    expect(() =>
      loadMailQueueConfig(createConfig({ ...base, MAIL_QUEUE_CONCURRENCY: '0' })),
    ).toThrow('Invalid MAIL_QUEUE_CONCURRENCY');
    expect(() =>
      loadMailQueueConfig(createConfig({ ...base, MAIL_QUEUE_CONCURRENCY: '51' })),
    ).toThrow('Invalid MAIL_QUEUE_CONCURRENCY');
    expect(() =>
      loadMailQueueConfig(createConfig({ ...base, MAIL_QUEUE_MAX_ATTEMPTS: '1.5' })),
    ).toThrow('Invalid MAIL_QUEUE_MAX_ATTEMPTS');
    expect(() =>
      loadMailQueueConfig(createConfig({ ...base, MAIL_QUEUE_BACKOFF_MS: '999' })),
    ).toThrow('Invalid MAIL_QUEUE_BACKOFF_MS');
    expect(() =>
      loadMailQueueConfig(createConfig({ ...base, MAIL_QUEUE_ENQUEUE_TIMEOUT_MS: '10001' })),
    ).toThrow('Invalid MAIL_QUEUE_ENQUEUE_TIMEOUT_MS');

    const custom = loadMailQueueConfig(
      createConfig({
        ...base,
        MAIL_QUEUE_CONCURRENCY: '10',
        MAIL_QUEUE_MAX_ATTEMPTS: '3',
        MAIL_QUEUE_BACKOFF_MS: '5000',
        MAIL_QUEUE_ENQUEUE_TIMEOUT_MS: '250',
      }),
    );
    expect(custom).toMatchObject({
      concurrency: 10,
      maxAttempts: 3,
      backoffMs: 5000,
      enqueueTimeoutMs: 250,
    });
  });
});
