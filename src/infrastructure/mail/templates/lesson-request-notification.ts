import type {
  LessonRequestMailData,
  LessonRequestNotificationEvent,
  LessonRequestType,
  RenderedMail,
} from '../mail.types.js';
import {
  escapeHtml,
  formatSchedule,
  renderDetailsTable,
  renderNoteBox,
} from './render.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter } from './footer.js';

const TYPE_LABELS: Record<LessonRequestType, string> = {
  SCHEDULE_CHANGE: 'perubahan jadwal',
  LEAVE: 'cuti',
  LEAVE_CHANGE: 'perubahan cuti',
  TERMINATION: 'berhenti les',
};

interface EventCopy {
  label: string;
  subject: (typeLabel: string) => string;
  heading: (typeLabel: string) => string;
  body: (actorName: string, typeLabel: string, studentName: string) => string;
}

const EVENT_COPY: Record<LessonRequestNotificationEvent, EventCopy> = {
  REQUEST_CREATED: {
    label: 'Permohonan baru',
    subject: (type) => `Permohonan ${type} baru`,
    heading: (type) => `Permohonan ${type} baru`,
    body: (actor, type, student) =>
      `${actor} mengajukan permohonan ${type} untuk ${student}. Silakan buka dashboard untuk meninjau dan merespons.`,
  },
  REQUEST_COUNTER_OFFERED: {
    label: 'Counter-offer',
    subject: (type) => `Counter-offer permohonan ${type}`,
    heading: (type) => `Counter-offer permohonan ${type}`,
    body: (actor, type, student) =>
      `${actor} mengajukan opsi lain untuk permohonan ${type} ${student}. Silakan buka dashboard untuk meninjau dan merespons.`,
  },
  REQUEST_ACCEPTED: {
    label: 'Disetujui',
    subject: (type) => `Permohonan ${type} disetujui`,
    heading: (type) => `Permohonan ${type} disetujui`,
    body: (actor, type, student) =>
      `${actor} menyetujui permohonan ${type} untuk ${student}.`,
  },
  REQUEST_REJECTED: {
    label: 'Ditolak',
    subject: (type) => `Permohonan ${type} ditolak`,
    heading: (type) => `Permohonan ${type} ditolak`,
    body: (actor, type, student) =>
      `${actor} menolak permohonan ${type} untuk ${student}.`,
  },
  REQUEST_CANCELLED: {
    label: 'Dibatalkan',
    subject: (type) => `Permohonan ${type} dibatalkan`,
    heading: (type) => `Permohonan ${type} dibatalkan`,
    body: (actor, type, student) =>
      `${actor} membatalkan permohonan ${type} untuk ${student}.`,
  },
  REQUEST_ADMIN_APPROVED: {
    label: 'Disetujui Admin',
    subject: () => 'Permohonan berhenti les disetujui Admin',
    heading: () => 'Permohonan berhenti les disetujui Admin',
    body: (actor, _type, student) =>
      `${actor} menyetujui permohonan berhenti les untuk ${student}.`,
  },
  REQUEST_ADMIN_REJECTED: {
    label: 'Ditolak Admin',
    subject: () => 'Permohonan berhenti les ditolak Admin',
    heading: () => 'Permohonan berhenti les ditolak Admin',
    body: (actor, _type, student) =>
      `${actor} menolak permohonan berhenti les untuk ${student}.`,
  },
  REQUEST_REVOKED: {
    label: 'Dicabut Admin',
    subject: (type) => `Permohonan ${type} dicabut Admin`,
    heading: (type) => `Permohonan ${type} dicabut Admin`,
    body: (actor, type, student) =>
      `${actor} mencabut permohonan ${type} untuk ${student} yang sebelumnya telah disetujui.`,
  },
};

export function renderLessonRequestNotification(
  data: LessonRequestMailData,
): RenderedMail {
  const typeLabel = TYPE_LABELS[data.requestType];
  const copy = EVENT_COPY[data.event];
  const schedule = formatSchedule(data.dayOfWeek, data.startTime, data.endTime);
  const subject = copy.subject(typeLabel);
  const heading = copy.heading(typeLabel);
  const intro = copy.body(data.actorName, typeLabel, data.studentName);
  const noteHtml = data.note ? renderNoteBox(data.note) : '';
  const details = renderDetailsTable([
    ['Siswa', data.studentName],
    ['Tutor', data.tutorName],
    ['Jadwal', schedule],
  ]);

  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo ${escapeHtml(data.recipientName)},</p>
    <p style="margin:0 0 12px;">${escapeHtml(intro)}</p>
    ${details}
    ${noteHtml}
  `;

  const textLines = [
    `Halo ${data.recipientName},`,
    '',
    intro,
    '',
    `Siswa: ${data.studentName}`,
    `Tutor: ${data.tutorName}`,
    `Jadwal: ${schedule}`,
  ];
  if (data.note) {
    textLines.push('', `Catatan: ${data.note}`);
  }
  textLines.push('', `Buka detail permohonan: ${data.link}`);

  return {
    subject,
    html: renderBaseLayout({
      preheader: `${copy.label} ${typeLabel} untuk ${data.studentName}`,
      heading,
      bodyHtml,
      ctaLabel: 'Lihat permohonan',
      ctaUrl: data.link,
    }),
    text: appendTextFooter(textLines).join('\n'),
  };
}
