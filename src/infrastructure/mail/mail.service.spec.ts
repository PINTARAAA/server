import type { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service.js';
import type { MailTransport } from './transport/mail-transport.interface.js';

function createConfig(): ConfigService {
  return {
    get: vi.fn((key: string) => {
      if (key === 'FRONTEND_ORIGIN') return 'https://app.test';
      return undefined;
    }),
  } as unknown as ConfigService;
}

describe('MailService', () => {
  it('renders and sends password reset email', async () => {
    const send = vi.fn(async () => undefined);
    const transport: MailTransport = { send };
    const service = new MailService(transport, createConfig());

    await service.sendPasswordReset('user@example.com', 'https://app.test/reset?token=abc', 'Budi');

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'Reset password akun LBB Jelajah Ilmu',
      }),
    );
    const sent = send.mock.calls[0]?.[0];
    expect(sent?.html).toContain('Budi');
    expect(sent?.html).toContain('https://app.test/reset?token=abc');
  });

  it('prefixes relative dashboard link paths with FRONTEND_ORIGIN', async () => {
    const send = vi.fn(async () => undefined);
    const transport: MailTransport = { send };
    const service = new MailService(transport, createConfig());

    await service.sendInvoiceIssued('parent@example.com', {
      recipientName: 'Ibu Ani',
      invoiceNumber: 'INV/202601/0001',
      period: '2026-01',
      total: 35000,
      dueDate: '2026-01-31',
      sessionCount: 1,
      linkPath: '/dashboard/invoices/inv-1',
    });

    const sent = send.mock.calls[0]?.[0];
    expect(sent?.html).toContain('https://app.test/dashboard/invoices/inv-1');
  });

  it('sends session attendance verification with prefixed dashboard link', async () => {
    const send = vi.fn(async () => undefined);
    const transport: MailTransport = { send };
    const service = new MailService(transport, createConfig());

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

    const sent = send.mock.calls[0]?.[0];
    expect(sent?.to).toBe('parent@example.com');
    expect(sent?.subject).toContain('Budi');
    expect(sent?.html).toContain('https://app.test/dashboard/sessions/session-1');
  });


  it('sends session reminder with prefixed dashboard link', async () => {
    const send = vi.fn(async () => undefined);
    const transport: MailTransport = { send };
    const service = new MailService(transport, createConfig());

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

    const sent = send.mock.calls[0]?.[0];
    expect(sent?.to).toBe('tutor@example.com');
    expect(sent?.subject).toBe('Pengingat sesi les Budi');
    expect(sent?.html).toContain('https://app.test/dashboard/schedule/slot-1');
    expect(sent?.text).toContain('18 Maret 2026');
  });

  it('skips sending when email is empty', async () => {
    const send = vi.fn(async () => undefined);
    const transport: MailTransport = { send };
    const service = new MailService(transport, createConfig());

    await service.sendPasswordReset(null, 'https://app.test/reset');
    await service.sendPasswordReset('   ', 'https://app.test/reset');

    expect(send).not.toHaveBeenCalled();
  });

  it('swallows transport failures', async () => {
    const transport: MailTransport = {
      send: vi.fn(async () => {
        throw new Error('SMTP down');
      }),
    };
    const service = new MailService(transport, createConfig());

    await expect(
      service.sendPasswordReset('user@example.com', 'https://app.test/reset'),
    ).resolves.toBeUndefined();
  });
});
