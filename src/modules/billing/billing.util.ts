import { randomInt } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import type {
  BillingPreviewParentDto,
  BillingPreviewResponseDto,
  BillingPreviewStudentDto,
} from './dto/billing-response.dto.js';
import type {
  PayoutPreviewResponseDto,
  PayoutPreviewTutorDto,
} from './dto/payout-run-response.dto.js';

const PERIOD_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export interface PeriodRange {
  period: string;
  periodStart: string;
  periodEnd: string;
}

export interface UnbilledSessionSnapshot {
  sessionId: string;
  sessionDate: string;
  pricePerSession: number;
  tutorFee: number;
  sessionDurationMinutes: number;
  studentId: string;
  studentName: string;
  studentAvatarUrl?: string | null;
  parentId: string;
  parentName: string;
  parentAvatarUrl?: string | null;
  parentEmail: string | null;
  parentPhone: string | null;
  tutorId: string;
  tutorName: string;
  tutorAvatarUrl?: string | null;
  subjectNames: string[];
}

export interface ParentSessionGroup {
  parentId: string;
  parentName: string;
  parentAvatarUrl?: string | null;
  parentEmail: string | null;
  parentPhone: string | null;
  total: number;
  sessions: UnbilledSessionSnapshot[];
}

export interface TutorSessionGroup {
  tutorId: string;
  tutorName: string;
  tutorAvatarUrl?: string | null;
  total: number;
  sessions: UnbilledSessionSnapshot[];
}

export function parsePeriod(period: string): PeriodRange {
  const match = PERIOD_PATTERN.exec(period);
  if (!match) {
    throw new BadRequestException('Format periode harus YYYY-MM');
  }
  const [year, month] = [match[1], match[2]];
  const lastDay = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return {
    period,
    periodStart: `${year}-${month}-01`,
    periodEnd: `${year}-${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function lastDayOfMonth(date: Date): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

const INVOICE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INVOICE_CODE_LENGTH = 6;

export function generateInvoiceCode(): string {
  let code = '';
  for (let index = 0; index < INVOICE_CODE_LENGTH; index += 1) {
    code += INVOICE_CODE_ALPHABET.charAt(randomInt(INVOICE_CODE_ALPHABET.length));
  }
  return code;
}

export function formatInvoiceNumber(
  period: string,
  sequence: number,
  code: string,
): string {
  return `INV/${period.replace('-', '')}/${String(sequence).padStart(4, '0')}-${code}`;
}

export function groupSessionsByParent(
  sessions: UnbilledSessionSnapshot[],
): ParentSessionGroup[] {
  const groups = new Map<string, ParentSessionGroup>();
  for (const session of sessions) {
    let group = groups.get(session.parentId);
    if (!group) {
      group = {
        parentId: session.parentId,
        parentName: session.parentName,
        parentAvatarUrl: session.parentAvatarUrl,
        parentEmail: session.parentEmail ?? null,
        parentPhone: session.parentPhone ?? null,
        total: 0,
        sessions: [],
      };
      groups.set(session.parentId, group);
    }
    group.sessions.push(session);
    group.total += session.pricePerSession;
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.parentName.localeCompare(b.parentName) || a.parentId.localeCompare(b.parentId),
  );
}

export function groupSessionsByTutor(
  sessions: UnbilledSessionSnapshot[],
): TutorSessionGroup[] {
  const groups = new Map<string, TutorSessionGroup>();
  for (const session of sessions) {
    let group = groups.get(session.tutorId);
    if (!group) {
      group = {
        tutorId: session.tutorId,
        tutorName: session.tutorName,
        tutorAvatarUrl: session.tutorAvatarUrl,
        total: 0,
        sessions: [],
      };
      groups.set(session.tutorId, group);
    }
    group.sessions.push(session);
    group.total += session.tutorFee;
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.tutorName.localeCompare(b.tutorName) || a.tutorId.localeCompare(b.tutorId),
  );
}

export function buildInvoicePreview(
  period: PeriodRange,
  sessions: UnbilledSessionSnapshot[],
): BillingPreviewResponseDto {
  const parents = new Map<string, BillingPreviewParentDto>();
  const studentsByParent = new Map<string, Map<string, BillingPreviewStudentDto>>();
  let totalAmount = 0;

  for (const session of sessions) {
    totalAmount += session.pricePerSession;

    let parent = parents.get(session.parentId);
    if (!parent) {
      parent = {
        parentId: session.parentId,
        parentName: session.parentName,
        parentAvatarUrl: session.parentAvatarUrl,
        sessionCount: 0,
        totalAmount: 0,
        students: [],
      };
      parents.set(session.parentId, parent);
      studentsByParent.set(session.parentId, new Map());
    }
    parent.sessionCount += 1;
    parent.totalAmount += session.pricePerSession;

    const students = studentsByParent.get(session.parentId)!;
    let student = students.get(session.studentId);
    if (!student) {
      student = {
        studentId: session.studentId,
        studentName: session.studentName,
        studentAvatarUrl: session.studentAvatarUrl,
        sessionCount: 0,
        totalAmount: 0,
        sessions: [],
      };
      students.set(session.studentId, student);
    }
    student.sessionCount += 1;
    student.totalAmount += session.pricePerSession;
    student.sessions.push({
      sessionId: session.sessionId,
      sessionDate: session.sessionDate,
      subjectNames: session.subjectNames,
      durationMinutes: session.sessionDurationMinutes,
      amount: session.pricePerSession,
      isOutsidePeriod:
        session.sessionDate < period.periodStart || session.sessionDate > period.periodEnd,
    });
  }

  const parentList = [...parents.values()]
    .sort(
      (a, b) =>
        a.parentName.localeCompare(b.parentName) || a.parentId.localeCompare(b.parentId),
    )
    .map((parent) => {
      const students = [...studentsByParent.get(parent.parentId)!.values()]
        .sort(
          (a, b) =>
            a.studentName.localeCompare(b.studentName) ||
            a.studentId.localeCompare(b.studentId),
        )
        .map((student) => ({
          studentId: student.studentId,
          studentName: student.studentName,
          ...(student.studentAvatarUrl !== undefined
            ? { studentAvatarUrl: student.studentAvatarUrl }
            : {}),
          sessionCount: student.sessionCount,
          totalAmount: student.totalAmount,
          sessions: student.sessions.sort(
            (a, b) =>
              a.sessionDate.localeCompare(b.sessionDate) ||
              a.sessionId.localeCompare(b.sessionId),
          ),
        }));
      return {
        parentId: parent.parentId,
        parentName: parent.parentName,
        ...(parent.parentAvatarUrl !== undefined
          ? { parentAvatarUrl: parent.parentAvatarUrl }
          : {}),
        sessionCount: parent.sessionCount,
        totalAmount: parent.totalAmount,
        students,
      };
    });

  return {
    period: period.period,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    totalSessions: sessions.length,
    totalAmount,
    parents: parentList,
  };
}

export function buildPayoutPreview(
  period: PeriodRange,
  sessions: UnbilledSessionSnapshot[],
): PayoutPreviewResponseDto {
  const tutors = new Map<string, PayoutPreviewTutorDto>();
  let totalAmount = 0;

  for (const session of sessions) {
    totalAmount += session.tutorFee;

    let tutor = tutors.get(session.tutorId);
    if (!tutor) {
      tutor = {
        tutorId: session.tutorId,
        tutorName: session.tutorName,
        tutorAvatarUrl: session.tutorAvatarUrl,
        sessionCount: 0,
        totalAmount: 0,
        sessions: [],
      };
      tutors.set(session.tutorId, tutor);
    }
    tutor.sessionCount += 1;
    tutor.totalAmount += session.tutorFee;
    tutor.sessions.push({
      sessionId: session.sessionId,
      sessionDate: session.sessionDate,
      studentName: session.studentName,
      ...(session.studentAvatarUrl !== undefined
        ? { studentAvatarUrl: session.studentAvatarUrl }
        : {}),
      amount: session.tutorFee,
      isOutsidePeriod:
        session.sessionDate < period.periodStart || session.sessionDate > period.periodEnd,
    });
  }

  const tutorList = [...tutors.values()]
    .sort(
      (a, b) =>
        a.tutorName.localeCompare(b.tutorName) || a.tutorId.localeCompare(b.tutorId),
    )
    .map((tutor) => ({
      tutorId: tutor.tutorId,
      tutorName: tutor.tutorName,
      ...(tutor.tutorAvatarUrl !== undefined
        ? { tutorAvatarUrl: tutor.tutorAvatarUrl }
        : {}),
      sessionCount: tutor.sessionCount,
      totalAmount: tutor.totalAmount,
      sessions: tutor.sessions.sort(
        (a, b) =>
          a.sessionDate.localeCompare(b.sessionDate) ||
          a.sessionId.localeCompare(b.sessionId),
      ),
    }));

  return {
    period: period.period,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    totalSessions: sessions.length,
    totalAmount,
    tutors: tutorList,
  };
}
