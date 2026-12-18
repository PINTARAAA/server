import { renderMailTemplate } from './index.js';

describe('mail templates', () => {
  it('renders password reset with link and escaped name', () => {
    const result = renderMailTemplate('password-reset', {
      recipientName: '<Budi>',
      resetLink: 'https://app.test/reset-password?token=abc',
      expiresInMinutes: 60,
    });

    expect(result.subject).toContain('Reset password');
    expect(result.html).toContain('&lt;Budi&gt;');
    expect(result.html).toContain('https://app.test/reset-password?token=abc');
    expect(result.text).toContain('https://app.test/reset-password?token=abc');
  });

  it('renders lesson request notification with proposed schedule and sanitized note', () => {
    const result = renderMailTemplate('lesson-request-notification', {
      recipientName: 'Tutor A',
      event: 'REQUEST_COUNTER_OFFERED',
      actorName: 'Ibu Budi',
      requestType: 'SCHEDULE_CHANGE',
      studentName: 'Budi',
      tutorName: 'Tutor A',
      dayOfWeek: 4,
      startTime: '17:00:00',
      endTime: '18:30:00',
      note: 'Coba <script>alert(1)</script>',
      link: 'https://app.test/dashboard/lesson-requests/req-1',
    });

    expect(result.subject).toContain('Counter-offer');
    expect(result.html).toContain('Kamis, 17:00–18:30');
    expect(result.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(result.html).not.toContain('<script>');
    expect(result.text).toContain('Catatan: Coba <script>alert(1)</script>');
  });

  it('renders tutor offer with schedule and subjects', () => {
    const result = renderMailTemplate('tutor-offer', {
      recipientName: 'Tutor A',
      studentName: 'Budi',
      gradeName: 'Kelas 7',
      levelName: 'SMP',
      dayOfWeek: 1,
      startTime: '15:00:00',
      endTime: '16:30:00',
      subjectNames: ['Matematika', 'Fisika'],
      link: 'https://app.test/dashboard/offers/offer-1',
    });

    expect(result.subject).toContain('Budi');
    expect(result.html).toContain('Senin, 15:00–16:30');
    expect(result.html).toContain('Matematika, Fisika');
    expect(result.text).toContain('https://app.test/dashboard/offers/offer-1');
  });

  it('renders invoice with Rupiah total and formatted due date', () => {
    const result = renderMailTemplate('invoice-issued', {
      recipientName: 'Ibu Ani',
      invoiceNumber: 'INV/202601/0001',
      period: '2026-01',
      total: 75000,
      dueDate: '2026-02-28',
      sessionCount: 2,
      link: 'https://app.test/dashboard/invoices/inv-1',
    });

    expect(result.subject).toContain('INV/202601/0001');
    expect(result.html).toContain('75.000');
    expect(result.html).toContain('28 Februari 2026');
    expect(result.text).toContain('Lihat invoice');
  });

  it('renders invoice paid email with method and date', () => {
    const result = renderMailTemplate('invoice-paid', {
      recipientName: 'Ibu Ani',
      invoiceNumber: 'INV/202601/0001',
      period: '2026-01',
      total: 140000,
      paidAt: '2026-02-03T03:15:00.000Z',
      paymentMethod: 'PAYMENT_GATEWAY',
      link: 'https://app.test/dashboard/invoices/inv-1',
    });

    expect(result.subject).toContain('INV/202601/0001');
    expect(result.html).toContain('140.000');
    expect(result.html).toContain('Pembayaran online');
    expect(result.html).toContain('3 Februari 2026');
    expect(result.text).toContain('Pembayaran invoice les periode Januari 2026');
  });

  it('renders session attendance verification with formatted date, time, and subjects', () => {
    const result = renderMailTemplate('session-attendance-verification', {
      recipientName: 'Ibu <Budi>',
      studentName: 'Budi',
      tutorName: 'Tutor A',
      sessionDate: '2026-01-10',
      startTime: '15:00:00',
      endTime: '16:30:00',
      subjectNames: ['Matematika', 'Fisika'],
      link: 'https://app.test/dashboard/sessions/session-1',
    });

    expect(result.subject).toContain('Budi');
    expect(result.html).toContain('Ibu &lt;Budi&gt;');
    expect(result.html).toContain('10 Januari 2026');
    expect(result.html).toContain('15:00–16:30');
    expect(result.html).toContain('Matematika, Fisika');
    expect(result.html).toContain('https://app.test/dashboard/sessions/session-1');
    expect(result.text).toContain('Verifikasi sesi: https://app.test/dashboard/sessions/session-1');
  });

  it('renders lesson request reminder with schedule and link', () => {
    const result = renderMailTemplate('lesson-request-reminder', {
      recipientName: 'Tutor A',
      requestType: 'LEAVE',
      studentName: 'Budi',
      tutorName: 'Tutor A',
      dayOfWeek: 3,
      startTime: '16:00:00',
      endTime: '17:30:00',
      link: 'https://app.test/dashboard/lesson-requests/req-1',
    });

    expect(result.subject).toContain('menunggu respons');
    expect(result.html).toContain('16:00–17:30');
    expect(result.text).toContain('https://app.test/dashboard/lesson-requests/req-1');
  });

  it('renders due soon and overdue invoice reminders', () => {
    const data = {
      recipientName: 'Ibu Ani',
      invoiceNumber: 'INV/202603/0001',
      period: '2026-03',
      total: 350000,
      dueDate: '2026-03-31',
      sessionCount: 10,
      link: 'https://app.test/dashboard/invoices/invoice-1',
    };
    const dueSoon = renderMailTemplate('invoice-due-soon', data);
    const overdue = renderMailTemplate('invoice-overdue', data);

    expect(dueSoon.subject).toContain('mendekati jatuh tempo');
    expect(dueSoon.html).toContain('350.000');
    expect(overdue.subject).toContain('lewat jatuh tempo');
    expect(overdue.html).toContain('31 Maret 2026');
  });


  it('renders session reminder with escaped details, schedule, and link', () => {
    const result = renderMailTemplate('session-reminder', {
      recipientName: 'Ibu <Ani>',
      studentName: 'Budi & Co',
      tutorName: 'Tutor <A>',
      dayOfWeek: 3,
      sessionDate: '2026-03-18',
      startTime: '16:00:00',
      endTime: '17:30:00',
      subjectNames: ['Matematika', 'Fisika'],
      linkPath: '/dashboard/schedule/slot-1',
      link: 'https://app.test/dashboard/schedule/slot-1',
    });

    expect(result.subject).toBe('Pengingat sesi les Budi & Co');
    expect(result.html).toContain('Ibu &lt;Ani&gt;');
    expect(result.html).toContain('Tutor &lt;A&gt;');
    expect(result.html).toContain('Budi &amp; Co');
    expect(result.html).toContain('18 Maret 2026');
    expect(result.html).toContain('Rabu, 16:00–17:30');
    expect(result.html).toContain('Matematika, Fisika');
    expect(result.html).toContain('https://app.test/dashboard/schedule/slot-1');
    expect(result.text).toContain('Sesi akan segera dimulai.');
    expect(result.text).toContain('Lihat jadwal: https://app.test/dashboard/schedule/slot-1');
  });

  it('renders brand, dashboard-token colors, and contact footer in all templates', () => {
    const result = renderMailTemplate('invoice-issued', {
      recipientName: 'Ibu Ani',
      invoiceNumber: 'INV/202601/0001',
      period: '2026-01',
      total: 75000,
      dueDate: '2026-02-28',
      sessionCount: 2,
      link: 'https://app.test/dashboard/invoices/inv-1',
    });

    expect(result.html).toContain('LBB Jelajah Ilmu');
    expect(result.html).toContain('src="cid:lbb-jelajah-ilmu-logo"');
    expect(result.html).toContain('alt="LBB Jelajah Ilmu"');
    expect(result.html).toContain('#1447e6');
    expect(result.html).toContain('#eff6ff');
    expect(result.html).toContain('#f5f5f5');
    expect(result.html).toContain(
      'Jl. Durinan Gg. 2, Kelurahan Bancaran, Kecamatan Bangkalan, Kabupaten Bangkalan, Jawa Timur.',
    );
    expect(result.html).toContain('https://www.instagram.com/lbbjelajahilmu/');
    expect(result.html).toContain('https://wa.me/6285104045417');
    expect(result.text).toContain('Instagram: https://www.instagram.com/lbbjelajahilmu/');
    expect(result.text).toContain('WhatsApp: https://wa.me/6285104045417');
  });
});
