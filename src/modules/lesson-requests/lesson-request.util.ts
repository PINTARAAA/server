import type {
  LeaveChangeAction,
  LessonRequestStatus,
  LessonRequestType,
  ScheduleChangeMode,
} from '../../infrastructure/database/schema/index.js';

export interface DateRange {
  from: string;
  to: string | null;
}

export interface SlotPattern {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface LessonRequestTerms {
  changeMode: ScheduleChangeMode | null;
  newDayOfWeek: number | null;
  newStartTime: string | null;
  newEndTime: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  leaveChangeAction: LeaveChangeAction | null;
  targetRequestId: string | null;
}

export function todayUtcDateOnly(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function compareDateOnly(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function addDays(dateOnly: string, days: number): string {
  const date = new Date(`${dateOnly}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isDateInRange(
  date: string,
  from: string,
  to: string | null,
): boolean {
  return date >= from && (to === null || date <= to);
}

export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  const aEndsBeforeB = a.to !== null && a.to < b.from;
  const bEndsBeforeA = b.to !== null && b.to < a.from;
  return !aEndsBeforeB && !bEndsBeforeA;
}

export function normalizeTime(value: string): string {
  return value.slice(0, 5);
}

export function isValidTimeOnly(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

export function timeToMinutes(value: string): number {
  const [hours, minutes] = normalizeTime(value).split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function minutesToTime(totalMinutes: number): string {
  if (!Number.isInteger(totalMinutes) || totalMinutes < 0 || totalMinutes > 1440) {
    throw new Error('Waktu hasil tidak valid');
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function slotDurationMinutes(startTime: string, endTime: string): number {
  const duration = timeToMinutes(endTime) - timeToMinutes(startTime);
  if (duration <= 0) {
    throw new Error('Durasi slot tidak valid');
  }
  return duration;
}

export function computeEndTime(
  startTime: string,
  durationMinutes: number,
): string | null {
  if (!isValidTimeOnly(startTime) || durationMinutes <= 0) {
    return null;
  }
  const end = timeToMinutes(startTime) + durationMinutes;
  if (end > 1440) {
    return null;
  }
  return minutesToTime(end);
}

export function slotsOverlapPattern(a: SlotPattern, b: SlotPattern): boolean {
  if (Number(a.dayOfWeek) !== Number(b.dayOfWeek)) {
    return false;
  }
  const aStart = timeToMinutes(a.startTime);
  const aEnd = timeToMinutes(a.endTime);
  const bStart = timeToMinutes(b.startTime);
  const bEnd = timeToMinutes(b.endTime);
  return aStart < bEnd && bStart < aEnd;
}

export function isPendingStatus(status: LessonRequestStatus): boolean {
  return status === 'PENDING_RESPONSE' || status === 'PENDING_ADMIN';
}

export function isAdminResolvedType(type: LessonRequestType): boolean {
  return type === 'TERMINATION';
}

export function mapRequestTerms(row: {
  changeMode: ScheduleChangeMode | null;
  newDayOfWeek: number | null;
  newStartTime: string | null;
  newEndTime: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  leaveChangeAction: LeaveChangeAction | null;
  targetRequestId: string | null;
}): LessonRequestTerms {
  return {
    changeMode: row.changeMode,
    newDayOfWeek: row.newDayOfWeek === null ? null : Number(row.newDayOfWeek),
    newStartTime: row.newStartTime ? normalizeTime(row.newStartTime) : null,
    newEndTime: row.newEndTime ? normalizeTime(row.newEndTime) : null,
    effectiveFrom: row.effectiveFrom,
    effectiveTo: row.effectiveTo,
    leaveChangeAction: row.leaveChangeAction,
    targetRequestId: row.targetRequestId,
  };
}

export function termsToDbColumns(type: LessonRequestType, terms: LessonRequestTerms) {
  switch (type) {
    case 'SCHEDULE_CHANGE':
      return {
        changeMode: terms.changeMode,
        newDayOfWeek: terms.newDayOfWeek,
        newStartTime: terms.newStartTime,
        newEndTime: terms.newEndTime,
        effectiveFrom: terms.effectiveFrom,
        effectiveTo: terms.changeMode === 'PERMANENT' ? null : terms.effectiveTo,
        leaveChangeAction: null,
        targetRequestId: null,
      };
    case 'LEAVE':
      return {
        changeMode: null,
        newDayOfWeek: null,
        newStartTime: null,
        newEndTime: null,
        effectiveFrom: terms.effectiveFrom,
        effectiveTo: terms.effectiveTo,
        leaveChangeAction: null,
        targetRequestId: null,
      };
    case 'LEAVE_CHANGE':
      return {
        changeMode: null,
        newDayOfWeek: null,
        newStartTime: null,
        newEndTime: null,
        effectiveFrom: null,
        effectiveTo: terms.leaveChangeAction === 'SHORTEN' ? terms.effectiveTo : null,
        leaveChangeAction: terms.leaveChangeAction,
        targetRequestId: terms.targetRequestId,
      };
    case 'TERMINATION':
      return {
        changeMode: null,
        newDayOfWeek: null,
        newStartTime: null,
        newEndTime: null,
        effectiveFrom: terms.effectiveFrom,
        effectiveTo: null,
        leaveChangeAction: null,
        targetRequestId: null,
      };
  }
}
