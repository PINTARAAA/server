export const MAIL_QUEUE_NAME = 'mail';
export const MAIL_JOB_NAME = 'send';
export const MAIL_JOB_VERSION = 1;

export const MAIL_QUEUE_DEFAULTS = {
  concurrency: 5,
  maxAttempts: 5,
  backoffMs: 30_000,
  enqueueTimeoutMs: 1_000,
} as const;

export const MAIL_QUEUE_RETENTION = {
  removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 60 * 60, count: 5_000 },
} as const;

export const MAIL_WORKER_OPTIONS = {
  lockDuration: 60_000,
  maxStalledCount: 2,
} as const;
