import type {
  RenderedMail,
  SessionAttendanceVerificationMailData,
} from '../mail.types.js';
import { escapeHtml, formatDateId, renderDetailsTable } from './render.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter } from './footer.js';

export function renderSessionAttendanceVerification(
  data: SessionAttendanceVerificationMailData,
): RenderedMail {
  const sessionDate = formatDateId(data.sessionDate);
  const time = `${data.startTime.slice(0, 5)}–${data.endTime.slice(0, 5)}`;
  const subjects = data.subjectNames.join(', ') || '-';
  const subject = `Verifikasi absensi les ${data.studentName}`;
  const details = renderDetailsTable([
    ['Siswa', data.studentName],
    ['Tutor', data.tutorName],
    ['Tanggal', sessionDate],
    ['Jam', time],
    ['Mapel', subjects],
  ]);
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo ${escapeHtml(data.recipientName)},</p>
    <p style="margin:0 0 12px;">${escapeHtml(data.tutorName)} telah mencatat absensi les untuk ${escapeHtml(data.studentName)}. Silakan buka dashboard untuk memverifikasi sesi ini.</p>
    ${details}
  `;
  const text = appendTextFooter([
    `Halo ${data.recipientName},`,
    '',
    `${data.tutorName} telah mencatat absensi les untuk ${data.studentName}. Silakan buka dashboard untuk memverifikasi sesi ini.`,
    '',
    `Siswa: ${data.studentName}`,
    `Tutor: ${data.tutorName}`,
    `Tanggal: ${sessionDate}`,
    `Jam: ${time}`,
    `Mapel: ${subjects}`,
    '',
    `Verifikasi sesi: ${data.link}`,
  ]);

  return {
    subject,
    html: renderBaseLayout({
      preheader: `Verifikasi absensi ${data.studentName} - ${sessionDate}`,
      heading: 'Verifikasi absensi les',
      bodyHtml,
      ctaLabel: 'Verifikasi sesi',
      ctaUrl: data.link,
    }),
    text: text.join('\n'),
  };
}
