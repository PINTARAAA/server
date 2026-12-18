import type { RenderedMail, TutorOfferMailData } from '../mail.types.js';
import {
  escapeHtml,
  formatSchedule,
  renderDetailsTable,
} from './render.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter } from './footer.js';

export function renderTutorOffer(data: TutorOfferMailData): RenderedMail {
  const schedule = formatSchedule(data.dayOfWeek, data.startTime, data.endTime);
  const subjects = data.subjectNames.join(', ') || '-';
  const subject = `Tawaran mengajar baru untuk ${data.studentName}`;
  const details = renderDetailsTable([
    ['Siswa', data.studentName],
    ['Jenjang', `${data.gradeName} (${data.levelName})`],
    ['Jadwal', schedule],
    ['Mapel', subjects],
  ]);
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo ${escapeHtml(data.recipientName)},</p>
    <p style="margin:0 0 12px;">Admin menawarkan satu slot mengajar baru kepada Anda.</p>
    ${details}
    <p style="margin:0;">Buka dashboard untuk menerima atau menolak tawaran ini.</p>
  `;
  const text = appendTextFooter([
    `Halo ${data.recipientName},`,
    '',
    'Admin menawarkan satu slot mengajar baru kepada Anda.',
    '',
    `Siswa: ${data.studentName}`,
    `Jenjang: ${data.gradeName} (${data.levelName})`,
    `Jadwal: ${schedule}`,
    `Mapel: ${subjects}`,
    '',
    `Lihat tawaran: ${data.link}`,
  ]);

  return {
    subject,
    html: renderBaseLayout({
      preheader: `Tawaran mengajar ${data.studentName} - ${schedule}`,
      heading: 'Tawaran mengajar baru',
      bodyHtml,
      ctaLabel: 'Lihat tawaran',
      ctaUrl: data.link,
    }),
    text: text.join('\n'),
  };
}
