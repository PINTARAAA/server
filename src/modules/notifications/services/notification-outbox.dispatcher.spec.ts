import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import { NotificationOutboxDispatcher } from './notification-outbox.dispatcher.js';

function createChain(result: unknown) {
  const chain: any = {};
  for (const method of [
    'from',
    'innerJoin',
    'where',
    'orderBy',
    'limit',
    'set',
  ]) {
    chain[method] = vi.fn(() => chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function outboxRow(overrides: Record<string, unknown> = {}) {
  return {
    outbox: {
      id: 'outbox-1',
      recipientId: 'user-1',
      type: 'LESSON_REQUEST_REMINDER',
      stage: null,
      entityType: 'LESSON_REQUEST',
      entityId: 'req-1',
      dedupeKey: 'lesson-request-reminder:req-1:anchor:user-1',
      payload: {
        requestType: 'LEAVE',
        studentName: 'Budi',
        tutorName: 'Tutor A',
        dayOfWeek: 3,
        startTime: '16:00',
        endTime: '17:30',
        linkPath: '/dashboard/lesson-requests/req-1',
      },
      processedAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      ...overrides,
    },
    user: {
      id: 'user-1',
      name: 'Tutor A',
      email: 'tutor@example.com',
    },
  };
}

function build(rows: unknown[], notifyResult = { created: 1, failed: false }) {
  const selectChain = createChain(rows);
  const updateChain = createChain(undefined);
  const db = {
    select: vi.fn(() => selectChain),
    update: vi.fn(() => updateChain),
  } as unknown as DrizzleDB;
  const notificationsService = {
    notify: vi.fn(async () => notifyResult),
  };
  const dispatcher = new NotificationOutboxDispatcher(notificationsService as never);
  return { dispatcher, db, notificationsService, updateChain, selectChain };
}

type NotifyInput = {
  type: string;
  title: string;
  body: string;
  linkPath: string;
  recipients: Array<{ userId: string; name: string; email?: string | null }>;
  dedupeKey: (recipientId: string) => string;
  sendEmail: (recipient: {
    userId: string;
    name: string;
    email?: string | null;
  }) => unknown;
};

describe('NotificationOutboxDispatcher', () => {
  it('creates an in-app notification, sends reminder email, and marks outbox processed', async () => {
    const { dispatcher, db, notificationsService, updateChain } = build([
      outboxRow(),
    ]);

    await expect(dispatcher.dispatch(db as never)).resolves.toBe(1);

    expect(notificationsService.notify).toHaveBeenCalledTimes(1);
    const input = notificationsService.notify.mock.calls[0]?.[0] as NotifyInput;
    expect(input).toMatchObject({
      type: 'LESSON_REQUEST_REMINDER',
      linkPath: '/dashboard/lesson-requests/req-1',
      recipients: [
        { userId: 'user-1', name: 'Tutor A', email: 'tutor@example.com' },
      ],
    });
    expect(input.dedupeKey('user-1')).toBe(
      'lesson-request-reminder:req-1:anchor:user-1',
    );
    expect(input.sendEmail(input.recipients[0]!)).toEqual({
      template: 'lesson-request-reminder',
      data: expect.objectContaining({
        recipientName: 'Tutor A',
        requestType: 'LEAVE',
        studentName: 'Budi',
        linkPath: '/dashboard/lesson-requests/req-1',
      }),
    });
    expect(updateChain.set).toHaveBeenCalledWith({
      processedAt: expect.any(Date),
    });
  });

  it('builds invoice reminder content for overdue invoices', async () => {
    const { dispatcher, db, notificationsService } = build([
      outboxRow({
        type: 'INVOICE_OVERDUE',
        entityType: 'INVOICE',
        entityId: 'invoice-1',
        dedupeKey: 'invoice-reminder:invoice-1:OVERDUE:user-1',
        payload: {
          invoiceNumber: 'INV/202603/0001',
          period: '2026-03',
          total: 350000,
          dueDate: '2026-03-31',
          sessionCount: 10,
          linkPath: '/dashboard/invoices/invoice-1',
        },
      }),
    ]);

    await expect(dispatcher.dispatch(db as never)).resolves.toBe(1);

    const input = notificationsService.notify.mock.calls[0]?.[0] as NotifyInput;
    expect(input.type).toBe('INVOICE_OVERDUE');
    expect(input.title).toContain('lewat jatuh tempo');
    expect(input.sendEmail(input.recipients[0]!)).toEqual({
      template: 'invoice-overdue',
      data: expect.objectContaining({
        recipientName: 'Tutor A',
        invoiceNumber: 'INV/202603/0001',
        linkPath: '/dashboard/invoices/invoice-1',
      }),
    });
  });

  it('leaves outbox unprocessed when notification creation fails', async () => {
    const { dispatcher, db, updateChain } = build(
      [outboxRow()],
      { created: 0, failed: true },
    );

    await expect(dispatcher.dispatch(db as never)).resolves.toBe(0);
    expect(updateChain.set).not.toHaveBeenCalled();
  });
});
