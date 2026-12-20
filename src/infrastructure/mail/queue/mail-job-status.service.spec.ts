import type { DrizzleDB } from '../../database/database.provider.js';
import { MailJobStatusService } from './mail-job-status.service.js';

function createChain(result: unknown) {
  const chain: any = {};
  for (const method of ['from', 'where', 'limit', 'set']) {
    chain[method] = vi.fn(() => chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  chain.catch = vi.fn(
    (reject?: (reason: unknown) => unknown) => Promise.resolve(result).catch(reject),
  );
  return chain;
}

function build(options: { selectResult?: unknown; updateResult?: unknown } = {}) {
  const selectChain = createChain(options.selectResult ?? []);
  const updateChain = createChain(options.updateResult ?? undefined);
  const db = {
    select: vi.fn(() => selectChain),
    update: vi.fn(() => updateChain),
  } as unknown as DrizzleDB;
  const service = new MailJobStatusService(db);
  return { service, db, selectChain, updateChain };
}

describe('MailJobStatusService', () => {
  it('reads notification email status', async () => {
    const sentAt = new Date('2026-01-01T00:00:00.000Z');
    const { service, selectChain } = build({ selectResult: [{ emailSentAt: sentAt }] });

    const result = await service.getNotificationEmailStatus('notif-1');

    expect(selectChain.from).toHaveBeenCalled();
    expect(result).toEqual({ emailSentAt: sentAt });
  });

  it('marks notification as sent and clears error', async () => {
    const sentAt = new Date('2026-01-01T00:00:00.000Z');
    const { service, updateChain } = build();

    await service.markSent('notif-1', sentAt);

    expect(updateChain.set).toHaveBeenCalledWith({
      emailSentAt: sentAt,
      emailError: null,
    });
  });

  it('truncates email error to 1000 characters', async () => {
    const { service, updateChain } = build();

    await service.markError('notif-1', 'x'.repeat(1500));

    expect(updateChain.set).toHaveBeenCalledWith({ emailError: 'x'.repeat(1000) });
  });

  it('does not throw when update fails', async () => {
    const chain: any = {};
    chain.set = vi.fn(() => chain);
    chain.where = vi.fn(() => chain);
    Object.defineProperty(chain, 'then', {
      value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.reject(new Error('db down')).then(resolve, reject),
    });
    chain.catch = vi.fn(
      (reject?: (reason: unknown) => unknown) =>
        Promise.reject(new Error('db down')).catch(reject),
    );
    const db = {
      update: vi.fn(() => chain),
    } as unknown as DrizzleDB;
    const service = new MailJobStatusService(db);

    await expect(service.markSent('notif-1', new Date())).resolves.toBeUndefined();
    await expect(service.markError('notif-1', 'boom')).resolves.toBeUndefined();
  });
});
