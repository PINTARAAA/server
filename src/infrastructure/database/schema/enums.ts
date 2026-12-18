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
]);

export const lessonSessionStatusEnum = pgEnum('lesson_session_status', [
  'SCHEDULED',
  'PENDING_VERIFICATION',
  'COMPLETED',
  'ABSENT',
  'CANCELLED',
]);

export const invoiceStatusEnum = pgEnum('invoice_status', ['ISSUED', 'PAID']);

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
export type TutorPayoutStatus = (typeof tutorPayoutStatusEnum.enumValues)[number];
