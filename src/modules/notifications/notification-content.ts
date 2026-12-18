import type {
  LessonRequestNotificationEvent,
  LessonRequestType,
} from '../../infrastructure/mail/mail.types.js';
import {
  formatDateId,
  formatPeriod,
  formatRupiah,
  formatSchedule,
} from '../../infrastructure/mail/templates/render.js';
import type {
  InvoicePaymentMethod,
  NotificationType,
} from '../../infrastructure/database/schema/index.js';

export interface NotificationContent {
  title: string;
  body: string;
  linkPath: string;
}

const REQUEST_TYPE_LABELS: Record<LessonRequestType, string> = {
  SCHEDULE_CHANGE: 'perubahan jadwal',
  LEAVE: 'cuti',
  LEAVE_CHANGE: 'perubahan cuti',
  TERMINATION: 'berhenti les',
};

const LESSON_REQUEST_EVENT_TYPES: Record<
  LessonRequestNotificationEvent,
  NotificationType
> = {
  REQUEST_CREATED: 'LESSON_REQUEST_CREATED',
  REQUEST_COUNTER_OFFERED: 'LESSON_REQUEST_COUNTER_OFFERED',
  REQUEST_ACCEPTED: 'LESSON_REQUEST_ACCEPTED',
  REQUEST_REJECTED: 'LESSON_REQUEST_REJECTED',
  REQUEST_CANCELLED: 'LESSON_REQUEST_CANCELLED',
  REQUEST_ADMIN_APPROVED: 'LESSON_REQUEST_ADMIN_APPROVED',
  REQUEST_ADMIN_REJECTED: 'LESSON_REQUEST_ADMIN_REJECTED',
  REQUEST_REVOKED: 'LESSON_REQUEST_REVOKED',
};

export function lessonRequestNotificationType(
  event: LessonRequestNotificationEvent,
): NotificationType {
  return LESSON_REQUEST_EVENT_TYPES[event];
}

function lessonRequestIntro(params: {
  event: LessonRequestNotificationEvent;
  actorName: string;
  typeLabel: string;
  studentName: string;
}): string {
  const { event, actorName, typeLabel, studentName } = params;
  switch (event) {
    case 'REQUEST_CREATED':
      return `${actorName} mengajukan permohonan ${typeLabel} untuk ${studentName}. Silakan buka dashboard untuk meninjau dan merespons.`;
    case 'REQUEST_COUNTER_OFFERED':
      return `${actorName} mengajukan opsi lain untuk permohonan ${typeLabel} ${studentName}. Silakan buka dashboard untuk meninjau dan merespons.`;
    case 'REQUEST_ACCEPTED':
      return `${actorName} menyetujui permohonan ${typeLabel} untuk ${studentName}.`;
    case 'REQUEST_REJECTED':
      return `${actorName} menolak permohonan ${typeLabel} untuk ${studentName}.`;
    case 'REQUEST_CANCELLED':
      return `${actorName} membatalkan permohonan ${typeLabel} untuk ${studentName}.`;
    case 'REQUEST_ADMIN_APPROVED':
      return `${actorName} menyetujui permohonan berhenti les untuk ${studentName}.`;
    case 'REQUEST_ADMIN_REJECTED':
      return `${actorName} menolak permohonan berhenti les untuk ${studentName}.`;
    case 'REQUEST_REVOKED':
      return `${actorName} mencabut permohonan ${typeLabel} untuk ${studentName} yang sebelumnya telah disetujui.`;
  }
}

function lessonRequestTitle(
  event: LessonRequestNotificationEvent,
  typeLabel: string,
): string {
  switch (event) {
    case 'REQUEST_CREATED':
      return `Permohonan ${typeLabel} baru`;
    case 'REQUEST_COUNTER_OFFERED':
      return `Counter-offer permohonan ${typeLabel}`;
    case 'REQUEST_ACCEPTED':
      return `Permohonan ${typeLabel} disetujui`;
    case 'REQUEST_REJECTED':
      return `Permohonan ${typeLabel} ditolak`;
    case 'REQUEST_CANCELLED':
      return `Permohonan ${typeLabel} dibatalkan`;
    case 'REQUEST_ADMIN_APPROVED':
      return 'Permohonan berhenti les disetujui Admin';
    case 'REQUEST_ADMIN_REJECTED':
      return 'Permohonan berhenti les ditolak Admin';
    case 'REQUEST_REVOKED':
      return `Permohonan ${typeLabel} dicabut Admin`;
  }
}

export function buildLessonRequestContent(params: {
  event: LessonRequestNotificationEvent;
  actorName: string;
  requestType: LessonRequestType;
  studentName: string;
  tutorName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  note?: string | null;
  linkPath: string;
}): NotificationContent {
  const typeLabel = REQUEST_TYPE_LABELS[params.requestType];
  const intro = lessonRequestIntro({
    event: params.event,
    actorName: params.actorName,
    typeLabel,
    studentName: params.studentName,
  });
  const schedule = formatSchedule(
    params.dayOfWeek,
    params.startTime,
    params.endTime,
  );
  const note = params.note ? ` Catatan: ${params.note}` : '';
  return {
    title: lessonRequestTitle(params.event, typeLabel),
    body: `${intro} Siswa: ${params.studentName}. Tutor: ${params.tutorName}. Jadwal: ${schedule}.${note}`,
    linkPath: params.linkPath,
  };
}

export function buildTutorOfferContent(params: {
  studentName: string;
  gradeName: string;
  levelName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subjectNames: string[];
  linkPath: string;
}): NotificationContent {
  const schedule = formatSchedule(
    params.dayOfWeek,
    params.startTime,
    params.endTime,
  );
  const subjects = params.subjectNames.join(', ') || '-';
  return {
    title: `Tawaran mengajar baru untuk ${params.studentName}`,
    body: `Admin menawarkan slot mengajar ${params.studentName} (${params.gradeName}, ${params.levelName}) pada ${schedule}. Mapel: ${subjects}.`,
    linkPath: params.linkPath,
  };
}

export function buildInvoiceIssuedContent(params: {
  invoiceNumber: string;
  period: string;
  total: number;
  dueDate: string;
  sessionCount: number;
  linkPath: string;
}): NotificationContent {
  const periodLabel = formatPeriod(params.period);
  const total = formatRupiah(params.total);
  const dueDate = formatDateId(params.dueDate);
  return {
    title: `Invoice ${params.invoiceNumber} diterbitkan`,
    body: `Invoice untuk periode ${periodLabel} sebesar ${total} (${params.sessionCount} sesi) telah diterbitkan dan jatuh tempo pada ${dueDate}.`,
    linkPath: params.linkPath,
  };
}

export function paymentMethodLabel(method: InvoicePaymentMethod | null): string {
  return method === 'PAYMENT_GATEWAY' ? 'pembayaran online' : 'tunai';
}

export function buildInvoicePaidContent(params: {
  invoiceNumber: string;
  period: string;
  total: number;
  paidAt: string;
  paymentMethod: InvoicePaymentMethod | null;
  linkPath: string;
}): NotificationContent {
  const periodLabel = formatPeriod(params.period);
  const total = formatRupiah(params.total);
  const paidDate = formatDateId(params.paidAt.slice(0, 10));
  return {
    title: `Pembayaran invoice ${params.invoiceNumber} diterima`,
    body: `Invoice periode ${periodLabel} sebesar ${total} telah dilunasi melalui ${paymentMethodLabel(params.paymentMethod)} pada ${paidDate}.`,
    linkPath: params.linkPath,
  };
}

export function buildAttendanceVerificationContent(params: {
  studentName: string;
  tutorName: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  subjectNames: string[];
  linkPath: string;
}): NotificationContent {
  const sessionDate = formatDateId(params.sessionDate);
  const time = `${params.startTime.slice(0, 5)}–${params.endTime.slice(0, 5)}`;
  const subjects = params.subjectNames.join(', ') || '-';
  return {
    title: `Verifikasi absensi ${params.studentName}`,
    body: `${params.tutorName} telah mencatat absensi les untuk ${params.studentName} pada ${sessionDate}, ${time}. Mapel: ${subjects}.`,
    linkPath: params.linkPath,
  };
}

export function buildLessonRequestReminderContent(params: {
  requestType: LessonRequestType;
  studentName: string;
  tutorName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  linkPath: string;
}): NotificationContent {
  const typeLabel = REQUEST_TYPE_LABELS[params.requestType];
  const schedule = formatSchedule(
    params.dayOfWeek,
    params.startTime,
    params.endTime,
  );
  return {
    title: `Pengingat permohonan ${typeLabel}`,
    body: `Permohonan ${typeLabel} untuk ${params.studentName} bersama ${params.tutorName} masih menunggu respons Anda. Jadwal: ${schedule}.`,
    linkPath: params.linkPath,
  };
}

export function buildInvoiceReminderContent(params: {
  type: 'INVOICE_DUE_SOON' | 'INVOICE_OVERDUE';
  invoiceNumber: string;
  period: string;
  total: number;
  dueDate: string;
  sessionCount: number;
  linkPath: string;
}): NotificationContent {
  const periodLabel = formatPeriod(params.period);
  const total = formatRupiah(params.total);
  const dueDate = formatDateId(params.dueDate);
  const isOverdue = params.type === 'INVOICE_OVERDUE';
  return {
    title: isOverdue
      ? `Invoice ${params.invoiceNumber} lewat jatuh tempo`
      : `Invoice ${params.invoiceNumber} mendekati jatuh tempo`,
    body: isOverdue
      ? `Invoice periode ${periodLabel} sebesar ${total} (${params.sessionCount} sesi) telah melewati jatuh tempo ${dueDate}.`
      : `Invoice periode ${periodLabel} sebesar ${total} (${params.sessionCount} sesi) akan jatuh tempo pada ${dueDate}.`,
    linkPath: params.linkPath,
  };
}

export function buildSessionReminderContent(params: {
  studentName: string;
  tutorName: string;
  dayOfWeek: number;
  sessionDate: string;
  startTime: string;
  endTime: string;
  subjectNames: string[];
  linkPath: string;
}): NotificationContent {
  const schedule = formatSchedule(
    params.dayOfWeek,
    params.startTime,
    params.endTime,
  );
  const sessionDate = formatDateId(params.sessionDate);
  const subjects = params.subjectNames.join(', ') || '-';
  return {
    title: `Pengingat sesi les ${params.studentName}`,
    body: `${params.studentName} dijadwalkan les bersama ${params.tutorName} pada ${schedule} tanggal ${sessionDate}. Mapel: ${subjects}. Sesi akan segera dimulai.`,
    linkPath: params.linkPath,
  };
}
