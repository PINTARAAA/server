import { pgEnum } from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['ADMIN', 'TUTOR', 'PARENT']);

export const userStatusEnum = pgEnum('user_status', ['ACTIVE', 'SUSPENDED']);

export const studentGenderEnum = pgEnum('student_gender', ['MALE', 'FEMALE']);

export const registrationStatusEnum = pgEnum('registration_status', [
  'PENDING',
  'VERIFIED',
  'REJECTED',
]);

export const offerStatusEnum = pgEnum('offer_status', [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'CANCELLED',
]);

export const lessonSessionStatusEnum = pgEnum('lesson_session_status', [
  'SCHEDULED',
  'PENDING_VERIFICATION',
  'COMPLETED',
  'ABSENT',
  'CANCELLED',
]);

export const invoiceStatusEnum = pgEnum('invoice_status', ['ISSUED', 'PAID']);

export const invoicePaymentMethodEnum = pgEnum('invoice_payment_method', [
  'CASH',
  'PAYMENT_GATEWAY',
]);

export const paymentProviderEnum = pgEnum('payment_provider', ['MIDTRANS']);

export const paymentTransactionStatusEnum = pgEnum('payment_transaction_status', [
  'PENDING',
  'PENDING_REVIEW',
  'SETTLED',
  'EXPIRED',
  'CANCELLED',
  'DENIED',
  'FAILED',
  'REFUNDED',
]);

export const tutorPayoutStatusEnum = pgEnum('tutor_payout_status', [
  'ISSUED',
  'PAID',
]);

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type UserStatus = (typeof userStatusEnum.enumValues)[number];
export type StudentGender = (typeof studentGenderEnum.enumValues)[number];
export type RegistrationStatus = (typeof registrationStatusEnum.enumValues)[number];
export type OfferStatus = (typeof offerStatusEnum.enumValues)[number];
export type LessonSessionStatus = (typeof lessonSessionStatusEnum.enumValues)[number];
export type InvoiceStatus = (typeof invoiceStatusEnum.enumValues)[number];
export type InvoicePaymentMethod = (typeof invoicePaymentMethodEnum.enumValues)[number];
export type PaymentProvider = (typeof paymentProviderEnum.enumValues)[number];
export type PaymentTransactionStatus =
  (typeof paymentTransactionStatusEnum.enumValues)[number];
export type TutorPayoutStatus = (typeof tutorPayoutStatusEnum.enumValues)[number];

export const lessonRequestTypeEnum = pgEnum('lesson_request_type', [
  'SCHEDULE_CHANGE',
  'LEAVE',
  'LEAVE_CHANGE',
  'TERMINATION',
]);

export const lessonRequestStatusEnum = pgEnum('lesson_request_status', [
  'PENDING_RESPONSE',
  'PENDING_ADMIN',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED',
]);

export const scheduleChangeModeEnum = pgEnum('schedule_change_mode', [
  'TEMPORARY',
  'PERMANENT',
]);

export const leaveChangeActionEnum = pgEnum('leave_change_action', [
  'SHORTEN',
  'CANCEL',
]);

export const slotAdjustmentKindEnum = pgEnum('slot_adjustment_kind', [
  'TEMPORARY_CHANGE',
  'PERMANENT_CHANGE',
  'LEAVE',
  'TERMINATION',
]);

export const slotAdjustmentStatusEnum = pgEnum('slot_adjustment_status', [
  'ACTIVE',
  'CANCELLED',
]);

export const slotAdjustmentSourceEnum = pgEnum('slot_adjustment_source', [
  'LESSON_REQUEST',
  'STUDENT_LEVEL_CHANGE',
]);

export const activityActorRoleEnum = pgEnum('activity_actor_role', [
  'ADMIN',
  'TUTOR',
  'PARENT',
  'SYSTEM',
]);

export const activityActionEnum = pgEnum('activity_action', [
  'REQUEST_CREATED',
  'REQUEST_COUNTER_OFFERED',
  'REQUEST_ACCEPTED',
  'REQUEST_REJECTED',
  'REQUEST_CANCELLED',
  'REQUEST_EXPIRED',
  'REQUEST_ADMIN_APPROVED',
  'REQUEST_ADMIN_REJECTED',
  'REQUEST_REVOKED',
  'ADJUSTMENT_CREATED',
  'ADJUSTMENT_UPDATED',
  'ADJUSTMENT_CANCELLED',
  'TUTOR_OFFER_SUPERSEDED',
  'TUTOR_OFFER_CANCELLED',
  'STUDENT_CREATED',
  'STUDENT_UPDATED',
  'STUDENT_LEVEL_CHANGED',
]);

export type LessonRequestType = (typeof lessonRequestTypeEnum.enumValues)[number];
export type LessonRequestStatus = (typeof lessonRequestStatusEnum.enumValues)[number];
export type ScheduleChangeMode = (typeof scheduleChangeModeEnum.enumValues)[number];
export type LeaveChangeAction = (typeof leaveChangeActionEnum.enumValues)[number];
export type SlotAdjustmentKind = (typeof slotAdjustmentKindEnum.enumValues)[number];
export type SlotAdjustmentStatus = (typeof slotAdjustmentStatusEnum.enumValues)[number];
export type SlotAdjustmentSource = (typeof slotAdjustmentSourceEnum.enumValues)[number];
export type ActivityActorRole = (typeof activityActorRoleEnum.enumValues)[number];
export type ActivityAction = (typeof activityActionEnum.enumValues)[number];

export const notificationTypeEnum = pgEnum('notification_type', [
  'LESSON_REQUEST_REMINDER',
  'INVOICE_DUE_SOON',
  'INVOICE_OVERDUE',
  'LESSON_REQUEST_CREATED',
  'LESSON_REQUEST_COUNTER_OFFERED',
  'LESSON_REQUEST_ACCEPTED',
  'LESSON_REQUEST_REJECTED',
  'LESSON_REQUEST_CANCELLED',
  'LESSON_REQUEST_ADMIN_APPROVED',
  'LESSON_REQUEST_ADMIN_REJECTED',
  'LESSON_REQUEST_REVOKED',
  'TUTOR_OFFER',
  'INVOICE_ISSUED',
  'INVOICE_PAID',
  'SESSION_ATTENDANCE_VERIFICATION',
  'SESSION_REMINDER',
]);

export type NotificationType = (typeof notificationTypeEnum.enumValues)[number];
