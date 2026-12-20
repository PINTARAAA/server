import type { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service.js';
import type { MailQueueService } from './queue/mail-queue.service.js';

function createConfig(): ConfigService {
  return {
    get: vi.fn((key: string) => {
      if (key === 'FRONTEND_ORIGIN') return 'https://app.test';
      return undefined;
    }),
  } as unknown as ConfigService;
}

function createQueue() {
  const enqueue = vi.fn(async () => undefined);
  return {
    enqueue,
    service: new MailService({ enqueue } as unknown as MailQueueService, createConfig()),
  };
}

describe('MailService', () => {
  it('renders and enqueues password reset email with expiry', async () => {
    const { enqueue, service } = createQueue();
    const before = Date.now();

    await service.sendPasswordReset('user@example.com', 'https://app.test/reset?token=abc', 'Budi');

    const after = Date.now();
    expect(enqueue).toHaveBeenCalledTimes(1);
    const [mail, options] = enqueue.mock.calls[0] as unknown as [
      { to: string; subject: string; html: string; text: string },
      { kind: string; template: string; expiresAt: string },
    ];
    expect(mail.to).toBe('user@example.com');
    expect(mail.subject).toBe('Reset password akun LBB Jelajah Ilmu');
    expect(mail.html).toContain('Budi');
    expect(mail.html).toContain('https://app.test/reset?token=abc');
    expect(options.kind).toBe('password-reset');
    expect(options.template).toBe('password-reset');
    const expiresAt = new Date(options.expiresAt).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + 60 * 60 * 1000);
    expect(expiresAt).toBeLessThanOrEqual(after + 60 * 60 * 1000);
  });

  it('prefixes relative dashboard link paths with FRONTEND_ORIGIN', async () => {
    const { enqueue, service } = createQueue();

    await service.sendInvoiceIssued('parent@example.com', {
      recipientName: 'Ibu Ani',
      invoiceNumber: 'INV/202601/0001',
      period: '2026-01',
      total: 35000,
      dueDate: '2026-01-31',
      sessionCount: 1,
      linkPath: '/dashboard/invoices/inv-1',
    });

    const [mail] = enqueue.mock.calls[0] as unknown as [{ html: string }];
    expect(mail.html).toContain('https://app.test/dashboard/invoices/inv-1');
  });

  it('sends session attendance verification with prefixed dashboard link', async () => {
    const { enqueue, service } = createQueue();

    await service.sendSessionAttendanceVerification('parent@example.com', {
      recipientName: 'Ibu Ani',
      studentName: 'Budi',
      tutorName: 'Tutor A',
      sessionDate: '2026-01-10',
      startTime: '15:00:00',
      endTime: '16:30:00',
      subjectNames: ['Matematika'],
      linkPath: '/dashboard/sessions/session-1',
    });

    const [mail] = enqueue.mock.calls[0] as unknown as [{ to: string; subject: string; html: string }];
    expect(mail.to).toBe('parent@example.com');
    expect(mail.subject).toContain('Budi');
    expect(mail.html).toContain('https://app.test/dashboard/sessions/session-1');
  });

  it('sends session reminder with prefixed dashboard link', async () => {
    const { enqueue, service } = createQueue();

    await service.sendSessionReminder('tutor@example.com', {
      recipientName: 'Tutor A',
      studentName: 'Budi',
      tutorName: 'Tutor A',
      dayOfWeek: 3,
      sessionDate: '2026-03-18',
      startTime: '16:00:00',
      endTime: '17:30:00',
      subjectNames: ['Matematika'],
      linkPath: '/dashboard/schedule/slot-1',
    });

    const [mail] = enqueue.mock.calls[0] as unknown as [
      { to: string; subject: string; html: string; text: string },
    ];
    expect(mail.to).toBe('tutor@example.com');
    expect(mail.subject).toBe('Pengingat sesi les Budi');
    expect(mail.html).toContain('https://app.test/dashboard/schedule/slot-1');
    expect(mail.text).toContain('18 Maret 2026');
  });

  it('skips enqueue when email is empty', async () => {
    const { enqueue, service } = createQueue();

    await service.sendPasswordReset(null, 'https://app.test/reset');
    await service.sendPasswordReset('   ', 'https://app.test/reset');

    expect(enqueue).not.toHaveBeenCalled();
  });

  it('throws queue failures to caller', async () => {
    const enqueue = vi.fn(async () => {
      throw new Error('Redis down');
    });
    const service = new MailService(
      { enqueue } as unknown as MailQueueService,
      createConfig(),
    );

    await expect(
      service.sendPasswordReset('user@example.com', 'https://app.test/reset'),
    ).rejects.toThrow('Redis down');
  });

  it('passes notificationId through sendRequest', async () => {
    const { enqueue, service } = createQueue();

    await service.sendRequest(
      'tutor@example.com',
      {
        template: 'tutor-offer',
        data: {
          recipientName: 'Tutor',
          studentName: 'Budi',
          gradeName: 'Kelas 7',
          levelName: 'SMP',
          dayOfWeek: 1,
          startTime: '15:00',
          endTime: '16:30',
          subjectNames: ['Matematika'],
          linkPath: '/dashboard/offers/offer-1',
        },
      },
      { notificationId: 'notif-1' },
    );

    const [, options] = enqueue.mock.calls[0] as unknown as [
      unknown,
      { kind: string; template: string; notificationId?: string },
    ];
    expect(options).toMatchObject({
      kind: 'notification',
      template: 'tutor-offer',
      notificationId: 'notif-1',
    });
  });
});
