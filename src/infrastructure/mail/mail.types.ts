export type LessonRequestType =
  | 'SCHEDULE_CHANGE'
  | 'LEAVE'
  | 'LEAVE_CHANGE'
  | 'TERMINATION';

export type LessonRequestNotificationEvent =
  | 'REQUEST_CREATED'
  | 'REQUEST_COUNTER_OFFERED'
  | 'REQUEST_ACCEPTED'
  | 'REQUEST_REJECTED'
  | 'REQUEST_CANCELLED'
  | 'REQUEST_ADMIN_APPROVED'
  | 'REQUEST_ADMIN_REJECTED'
  | 'REQUEST_REVOKED';

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

export interface OutgoingMail extends RenderedMail {
  to: string;
}

export type MailJobKind = 'notification' | 'password-reset';

export interface MailJobData {
  version: 1;
  kind: MailJobKind;
  template: MailTemplateName;
  mail: OutgoingMail;
  notificationId?: string;
  expiresAt?: string;
}

export interface MailEnqueueOptions {
  kind: MailJobKind;
  template: MailTemplateName;
  notificationId?: string;
  expiresAt?: string;
}

export interface PasswordResetMailData {
  recipientName?: string | null;
  resetLink: string;
  expiresInMinutes: number;
}

export interface LessonRequestMailData {
  recipientName: string;
  event: LessonRequestNotificationEvent;
  actorName: string;
  requestType: LessonRequestType;
  studentName: string;
  tutorName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  note?: string | null;
  link: string;
}

export interface TutorOfferMailData {
  recipientName: string;
  studentName: string;
  gradeName: string;
  levelName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subjectNames: string[];
  link: string;
}

export interface InvoiceIssuedMailData {
  recipientName: string;
  invoiceNumber: string;
  period: string;
  total: number;
  dueDate: string;
  sessionCount: number;
  link: string;
}

export interface InvoicePaidMailData {
  recipientName: string;
  invoiceNumber: string;
  period: string;
  total: number;
  paidAt: string;
  paymentMethod: 'CASH' | 'PAYMENT_GATEWAY' | null;
  link: string;
}

export interface SessionAttendanceVerificationMailData {
  recipientName: string;
  studentName: string;
  tutorName: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  subjectNames: string[];
  link: string;
}

export interface LessonRequestReminderMailData {
  recipientName: string;
  requestType: LessonRequestType;
  studentName: string;
  tutorName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  link: string;
}

export interface SessionReminderMailData {
  recipientName: string;
  studentName: string;
  tutorName: string;
  dayOfWeek: number;
  sessionDate: string;
  startTime: string;
  endTime: string;
  subjectNames: string[];
  link: string;
}

export interface InvoiceReminderMailData {
  recipientName: string;
  invoiceNumber: string;
  period: string;
  total: number;
  dueDate: string;
  sessionCount: number;
  link: string;
}

export interface MailTemplatePayloadMap {
  'password-reset': PasswordResetMailData;
  'lesson-request-notification': LessonRequestMailData;
  'tutor-offer': TutorOfferMailData;
  'invoice-issued': InvoiceIssuedMailData;
  'invoice-paid': InvoicePaidMailData;
  'session-attendance-verification': SessionAttendanceVerificationMailData;
  'lesson-request-reminder': LessonRequestReminderMailData;
  'invoice-due-soon': InvoiceReminderMailData;
  'invoice-overdue': InvoiceReminderMailData;
  'session-reminder': SessionReminderMailData;
}

export type MailTemplateName = keyof MailTemplatePayloadMap;

export type LessonRequestMailInput = Omit<LessonRequestMailData, 'link'> & {
  linkPath: string;
};

export type TutorOfferMailInput = Omit<TutorOfferMailData, 'link'> & {
  linkPath: string;
};

export type InvoiceIssuedMailInput = Omit<InvoiceIssuedMailData, 'link'> & {
  linkPath: string;
};

export type InvoicePaidMailInput = Omit<InvoicePaidMailData, 'link'> & {
  linkPath: string;
};

export type SessionAttendanceVerificationMailInput = Omit<
  SessionAttendanceVerificationMailData,
  'link'
> & {
  linkPath: string;
};

export type LessonRequestReminderMailInput = Omit<
  LessonRequestReminderMailData,
  'link'
> & {
  linkPath: string;
};

export type InvoiceReminderMailInput = Omit<
  InvoiceReminderMailData,
  'link'
> & {
  linkPath: string;
};

export type SessionReminderMailInput = Omit<
  SessionReminderMailData,
  'link'
> & {
  linkPath: string;
};

export type MailRequest =
  | { template: 'lesson-request-notification'; data: LessonRequestMailInput }
  | { template: 'tutor-offer'; data: TutorOfferMailInput }
  | { template: 'invoice-issued'; data: InvoiceIssuedMailInput }
  | { template: 'invoice-paid'; data: InvoicePaidMailInput }
  | {
      template: 'session-attendance-verification';
      data: SessionAttendanceVerificationMailInput;
    }
  | { template: 'lesson-request-reminder'; data: LessonRequestReminderMailInput }
  | { template: 'invoice-due-soon'; data: InvoiceReminderMailInput }
  | { template: 'invoice-overdue'; data: InvoiceReminderMailInput }
  | { template: 'session-reminder'; data: SessionReminderMailInput };
