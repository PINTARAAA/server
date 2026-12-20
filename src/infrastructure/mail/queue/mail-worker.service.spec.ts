import { MailWorkerService } from './mail-worker.service.js';
import type { MailQueueConfig } from './mail-queue.config.js';
import type { MailJobStatusService } from './mail-job-status.service.js';
import type { MailTransport } from '../transport/mail-transport.interface.js';

const mocks = vi.hoisted(() => {
  const instances: Array<{
    processor: (job: unknown) => Promise<void>;
    opts: unknown;
    handlers: Record<string, (...args: any[]) => void>;
    close: ReturnType<typeof vi.fn>;
  }> = [];
  class UnrecoverableError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'UnrecoverableError';
    }
  }

  class WorkerMock {
    processor: (job: unknown) => Promise<void>;
    opts: unknown;
    handlers: Record<string, (...args: any[]) => void> = {};
    close = vi.fn(async () => undefined);

    constructor(_name: string, processor: (job: unknown) => Promise<void>, opts: unknown) {
      this.processor = processor;
      this.opts = opts;
      instances.push(this);
    }

    on(event: string, handler: (...args: any[]) => void) {
      this.handlers[event] = handler;
    }
  }

  return {
    instances,
    UnrecoverableError,
    WorkerMock,
  };
});

vi.mock('bullmq', () => ({
  Worker: mocks.WorkerMock,
  UnrecoverableError: mocks.UnrecoverableError,
}));

function createConfig(overrides: Partial<MailQueueConfig> = {}): MailQueueConfig {
  return {
    enabled: true,
    redisUrl: 'redis://localhost:6379/0',
    concurrency: 5,
    maxAttempts: 5,
    backoffMs: 30_000,
    enqueueTimeoutMs: 1_000,
    ...overrides,
  };
}

function build() {
  const send = vi.fn(async () => undefined);
  const statusService = {
    getNotificationEmailStatus: vi.fn(async () => ({ emailSentAt: null as Date | null })),
    markSent: vi.fn(async () => undefined),
    markError: vi.fn(async () => undefined),
  };
  const service = new MailWorkerService(
    createConfig(),
    { send } as unknown as MailTransport,
    statusService as unknown as MailJobStatusService,
  );
  const instance = mocks.instances.at(-1)!;
  return { service, send, statusService, instance };
}

function buildJob(data: unknown, overrides: Record<string, unknown> = {}) {
  return {
    id: 'job-1',
    data,
    opts: { attempts: 5 },
    attemptsMade: 1,
    ...overrides,
  };
}

const baseData = {
  version: 1,
  kind: 'notification',
  template: 'tutor-offer',
  mail: {
    to: 'user@example.com',
    subject: 'Subject',
    html: '<p>Halo</p>',
    text: 'Halo',
  },
  notificationId: 'notif-1',
};

describe('MailWorkerService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.instances.length = 0;
  });

  it('does not create worker when disabled', () => {
    new MailWorkerService(
      createConfig({ enabled: false, redisUrl: null }),
      { send: vi.fn() } as unknown as MailTransport,
      {} as MailJobStatusService,
    );

    expect(mocks.instances).toHaveLength(0);
  });

  it('creates worker with concurrency, lockDuration, and maxStalledCount', () => {
    const { instance } = build();

    expect(instance.opts).toMatchObject({
      concurrency: 5,
      lockDuration: 60_000,
      maxStalledCount: 2,
    });
  });

  it('sends email and marks notification sent on success', async () => {
    const { instance, send, statusService } = build();

    await instance.processor(buildJob(baseData));

    expect(statusService.getNotificationEmailStatus).toHaveBeenCalledWith('notif-1');
    expect(send).toHaveBeenCalledWith(baseData.mail);
    expect(statusService.markSent).toHaveBeenCalledWith('notif-1', expect.any(Date));
  });

  it('throws transport error for retry without marking sent', async () => {
    const { instance, send, statusService } = build();
    send.mockRejectedValueOnce(new Error('SMTP down'));

    await expect(instance.processor(buildJob(baseData))).rejects.toThrow('SMTP down');
    expect(statusService.markSent).not.toHaveBeenCalled();
  });

  it('skips already sent notification', async () => {
    const { instance, send, statusService } = build();
    statusService.getNotificationEmailStatus.mockResolvedValueOnce({
      emailSentAt: new Date(),
    });

    await instance.processor(buildJob(baseData));

    expect(send).not.toHaveBeenCalled();
    expect(statusService.markSent).not.toHaveBeenCalled();
  });

  it('skips expired job without sending', async () => {
    const { instance, send, statusService } = build();

    await instance.processor(
      buildJob({
        ...baseData,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    );

    expect(send).not.toHaveBeenCalled();
    expect(statusService.getNotificationEmailStatus).not.toHaveBeenCalled();
  });

  it('throws UnrecoverableError for invalid payload', async () => {
    const { instance, send } = build();

    await expect(instance.processor(buildJob({ version: 2 }))).rejects.toMatchObject({
      name: 'UnrecoverableError',
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('throws when status query fails without sending', async () => {
    const { instance, send, statusService } = build();
    statusService.getNotificationEmailStatus.mockRejectedValueOnce(new Error('db down'));

    await expect(instance.processor(buildJob(baseData))).rejects.toThrow('db down');
    expect(send).not.toHaveBeenCalled();
  });

  it('does not throw when marking sent fails after successful delivery', async () => {
    const { instance, send, statusService } = build();
    statusService.markSent.mockRejectedValueOnce(new Error('db down'));

    await expect(instance.processor(buildJob(baseData))).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('marks error only on final failed attempt', async () => {
    const { instance, statusService } = build();

    instance.handlers.failed?.(
      buildJob(baseData, { attemptsMade: 2 }),
      new Error('SMTP down'),
    );
    await Promise.resolve();
    expect(statusService.markError).not.toHaveBeenCalled();

    instance.handlers.failed?.(
      buildJob(baseData, { attemptsMade: 5 }),
      new Error('SMTP down'),
    );
    await vi.waitFor(() =>
      expect(statusService.markError).toHaveBeenCalledWith('notif-1', 'SMTP down'),
    );
  });

  it('closes worker on shutdown', async () => {
    const { service, instance } = build();

    await service.onApplicationShutdown();

    expect(instance.close).toHaveBeenCalled();
  });
});
