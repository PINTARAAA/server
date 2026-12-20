import { MailQueueService } from './mail-queue.service.js';
import type { MailQueueConfig } from './mail-queue.config.js';

const mocks = vi.hoisted(() => {
  const add = vi.fn();
  const close = vi.fn(async () => undefined);
  const on = vi.fn();
  const connectionOn = vi.fn();
  const disconnect = vi.fn();
  const constructorSpy = vi.fn();
  const queueConstructorSpy = vi.fn();

  class QueueMock {
    add = add;
    close = close;
    on = on;
    constructor(name: string, opts: unknown) {
      queueConstructorSpy(name, opts);
    }
  }

  class RedisMock {
    on = connectionOn;
    disconnect = disconnect;
    constructor(...args: unknown[]) {
      constructorSpy(...args);
    }
  }

  return {
    add,
    close,
    on,
    connectionOn,
    disconnect,
    constructorSpy,
    queueConstructorSpy,
    QueueMock,
    RedisMock,
  };
});

vi.mock('bullmq', () => ({ Queue: mocks.QueueMock }));
vi.mock('ioredis', () => ({ Redis: mocks.RedisMock }));

function createConfig(overrides: Partial<MailQueueConfig> = {}): MailQueueConfig {
  return {
    enabled: true,
    redisUrl: 'redis://localhost:6379/0',
    concurrency: 5,
    maxAttempts: 4,
    backoffMs: 15_000,
    enqueueTimeoutMs: 1_000,
    ...overrides,
  };
}

const mail = {
  to: 'user@example.com',
  subject: 'Subject',
  html: '<p>Halo</p>',
  text: 'Halo',
};

describe('MailQueueService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.add.mockResolvedValue({ id: 'job-1' });
  });

  it('creates queue but no Redis connection when disabled', async () => {
    const service = new MailQueueService(createConfig({ enabled: false, redisUrl: null }));

    await service.enqueue(mail, { kind: 'notification', template: 'tutor-offer' });

    expect(mocks.constructorSpy).not.toHaveBeenCalled();
    expect(mocks.queueConstructorSpy).not.toHaveBeenCalled();
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it('enqueues notification job with snapshot, retry options, retention, and deterministic jobId', async () => {
    const service = new MailQueueService(createConfig());

    await service.enqueue(mail, {
      kind: 'notification',
      template: 'tutor-offer',
      notificationId: 'notif-1',
      expiresAt: '2026-01-01T00:00:00.000Z',
    });

    expect(mocks.add).toHaveBeenCalledWith(
      'send',
      {
        version: 1,
        kind: 'notification',
        template: 'tutor-offer',
        mail,
        notificationId: 'notif-1',
        expiresAt: '2026-01-01T00:00:00.000Z',
      },
      {
        jobId: 'notification-notif-1',
        attempts: 4,
        backoff: { type: 'exponential', delay: 15_000 },
        removeOnComplete: { age: 86_400, count: 1_000 },
        removeOnFail: { age: 604_800, count: 5_000 },
      },
    );
    expect(mocks.add.mock.calls[0]?.[2]?.jobId).not.toContain(':');
    await service.onModuleDestroy();
    expect(mocks.close).toHaveBeenCalled();
    expect(mocks.disconnect).toHaveBeenCalled();
  });

  it('enqueues password reset with unique jobId', async () => {
    const service = new MailQueueService(createConfig());

    await service.enqueue(mail, {
      kind: 'password-reset',
      template: 'password-reset',
      expiresAt: '2026-01-01T01:00:00.000Z',
    });

    const opts = mocks.add.mock.calls[0]?.[2] as { jobId: string };
    expect(opts.jobId).toMatch(/^password-reset-[0-9a-f-]+$/);
    expect(opts.jobId).not.toContain(':');
  });

  it('throws queue rejection to caller', async () => {
    mocks.add.mockRejectedValueOnce(new Error('redis down'));
    const service = new MailQueueService(createConfig());

    await expect(
      service.enqueue(mail, { kind: 'notification', template: 'tutor-offer' }),
    ).rejects.toThrow('redis down');
  });

  it('rejects when enqueue exceeds timeout', async () => {
    vi.useFakeTimers();
    mocks.add.mockImplementationOnce(() => new Promise(() => undefined));
    const service = new MailQueueService(createConfig({ enqueueTimeoutMs: 100 }));

    const promise = service.enqueue(mail, {
      kind: 'notification',
      template: 'tutor-offer',
    });
    const expectation = expect(promise).rejects.toThrow('timeout setelah 100 ms');
    await vi.advanceTimersByTimeAsync(100);
    await expectation;
    vi.useRealTimers();
  });
});
