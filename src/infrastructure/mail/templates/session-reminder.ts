import type {
  RenderedMail,
  SessionReminderMailData,
} from '../mail.types.js';
import {
  escapeHtml,
  formatDateId,
  formatSchedule,
  renderDetailsTable,
} from './render.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter } from './footer.js';

export function renderSessionReminder(
  data: SessionReminderMailData,
): RenderedMail {
  const sessionDate = formatDateId(data.sessionDate);
  const schedule = formatSchedule(data.dayOfWeek, data.startTime, data.endTime);
  const time = `${data.startTime.slice(0, 5)}–${data.endTime.slice(0, 5)}`;
  const subjects = data.subjectNames.join(', ') || '-';
  const subject = `Pengingat sesi les ${data.studentName}`;
  const details = renderDetailsTable([
    ['Siswa', data.studentName],
    ['Tutor', data.tutorName],
    ['Tanggal', sessionDate],
    ['Jam', time],
    ['Mapel', subjects],
  ]);
  const summary = `${data.studentName} dijadwalkan les bersama ${data.tutorName} pada ${schedule} tanggal ${sessionDate}. Mapel: ${subjects}. Sesi akan segera dimulai.`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo ${escapeHtml(data.recipientName)},</p>
    <p style="margin:0 0 12px;">${escapeHtml(summary)}</p>
    ${details}
  `;
  const text = appendTextFooter([
    `Halo ${data.recipientName},`,
    '',
    summary,
    '',
    `Siswa: ${data.studentName}`,
    `Tutor: ${data.tutorName}`,
    `Tanggal: ${sessionDate}`,
    `Jam: ${time}`,
    `Mapel: ${subjects}`,
    '',
    `Lihat jadwal: ${data.link}`,
  ]);

  return {
    subject,
    html: renderBaseLayout({
      preheader: `Pengingat sesi les ${data.studentName} - ${sessionDate}`,
      heading: 'Pengingat sesi les',
      bodyHtml,
      ctaLabel: 'Lihat jadwal',
      ctaUrl: data.link,
    }),
    text: text.join('\n'),
  };
}
