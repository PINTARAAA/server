import type {
  LessonRequestReminderMailData,
  RenderedMail,
} from '../mail.types.js';
import {
  escapeHtml,
  formatSchedule,
  renderDetailsTable,
} from './render.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter } from './footer.js';

const TYPE_LABELS: Record<LessonRequestReminderMailData['requestType'], string> = {
  SCHEDULE_CHANGE: 'perubahan jadwal',
  LEAVE: 'cuti',
  LEAVE_CHANGE: 'perubahan cuti',
  TERMINATION: 'berhenti les',
};

export function renderLessonRequestReminder(
  data: LessonRequestReminderMailData,
): RenderedMail {
  const typeLabel = TYPE_LABELS[data.requestType];
  const schedule = formatSchedule(data.dayOfWeek, data.startTime, data.endTime);
  const subject = `Pengingat: permohonan ${typeLabel} menunggu respons`;
  const details = renderDetailsTable([
    ['Siswa', data.studentName],
    ['Tutor', data.tutorName],
    ['Jadwal', schedule],
  ]);
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo ${escapeHtml(data.recipientName)},</p>
    <p style="margin:0 0 12px;">Permohonan ${escapeHtml(typeLabel)} untuk ${escapeHtml(data.studentName)} masih menunggu respons Anda. Silakan buka dashboard untuk meninjau dan merespons.</p>
    ${details}
  `;
  const text = appendTextFooter([
    `Halo ${data.recipientName},`,
    '',
    `Permohonan ${typeLabel} untuk ${data.studentName} masih menunggu respons Anda. Silakan buka dashboard untuk meninjau dan merespons.`,
    '',
    `Siswa: ${data.studentName}`,
    `Tutor: ${data.tutorName}`,
    `Jadwal: ${schedule}`,
    '',
    `Lihat permohonan: ${data.link}`,
  ]);

  return {
    subject,
    html: renderBaseLayout({
      preheader: `Pengingat permohonan ${typeLabel} ${data.studentName}`,
      heading: 'Pengingat permohonan les',
      bodyHtml,
      ctaLabel: 'Lihat permohonan',
      ctaUrl: data.link,
    }),
    text: text.join('\n'),
  };
}
