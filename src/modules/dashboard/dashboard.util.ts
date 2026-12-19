import type { LessonSessionStatus } from '../../infrastructure/database/schema/index.js';
import {
  addDays,
  normalizeTime,
} from '../lesson-requests/lesson-request.util.js';
import {
  dayOfWeekFromDateOnly,
  localDateOnly,
} from '../scheduled-jobs/session-reminder.util.js';
import {
  resolveEffectiveForDate,
  type SlotAdjustmentRow,
} from '../lesson-sessions/services/effective-schedule.service.js';

export interface DashboardSlot {
  slotId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  studentName: string;
  tutorName: string;
  studentAvatarUrl?: string | null;
  tutorAvatarUrl?: string | null;
}

export interface DashboardSessionRow {
  id: string;
  scheduleSlotId: string;
  sessionDate: string;
  status: LessonSessionStatus;
}

export interface ResolvedOccurrence {
  scheduleSlotId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  studentName: string;
  tutorName: string;
  studentAvatarUrl?: string | null;
  tutorAvatarUrl?: string | null;
  subjectNames: string[];
}

export interface TodaySessionResult extends ResolvedOccurrence {
  sessionId: string | null;
  sessionStatus: LessonSessionStatus | null;
}

export interface ScheduleComputationResult {
  todaySessions: TodaySessionResult[];
  unrecordedSessions: ResolvedOccurrence[];
}

function getZonedTimeParts(instant: Date, timeZone: string): {
  hour: string;
  minute: string;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const values: Record<string, string> = {};
  for (const part of parts) {
    values[part.type] = part.value;
  }
  const hour = Number(values.hour);
  return {
    hour: String(hour === 24 ? 0 : hour).padStart(2, '0'),
    minute: values.minute ?? '00',
  };
}

export function localTimeOnly(instant: Date, timeZone: string): string {
  const { hour, minute } = getZonedTimeParts(instant, timeZone);
  return `${hour}:${minute}`;
}

export function weekRangeForDate(today: string): {
  start: string;
  end: string;
} {
  const dayOfWeek = dayOfWeekFromDateOnly(today);
  const start = addDays(today, -(dayOfWeek - 1));
  return { start, end: addDays(start, 6) };
}

export function datesBetween(start: string, end: string): string[] {
  const dates: string[] = [];
  let current = start;
  while (current <= end) {
    dates.push(current);
    current = addDays(current, 1);
  }
  return dates;
}

export function localToday(instant: Date, timeZone: string): string {
  return localDateOnly(instant, timeZone);
}

function sessionKey(scheduleSlotId: string, sessionDate: string): string {
  return `${scheduleSlotId}:${sessionDate}`;
}

export function computeScheduleData(
  slots: DashboardSlot[],
  subjectsBySlot: Map<string, string[]>,
  adjustmentsBySlot: Map<string, SlotAdjustmentRow[]>,
  sessions: DashboardSessionRow[],
  options: {
    today: string;
    weekStart: string;
    weekEnd: string;
    nowTime: string;
  },
): ScheduleComputationResult {
  const { today, weekStart, nowTime } = options;
  const weekEnd = options.weekEnd < today ? options.weekEnd : today;
  const dates = weekStart <= weekEnd ? datesBetween(weekStart, weekEnd) : [];
  const sessionByKey = new Map<string, DashboardSessionRow>();
  for (const session of sessions) {
    sessionByKey.set(
      sessionKey(session.scheduleSlotId, session.sessionDate),
      session,
    );
  }

  const todaySessions: TodaySessionResult[] = [];
  const unrecordedSessions: ResolvedOccurrence[] = [];

  for (const slot of slots) {
    const adjustments = adjustmentsBySlot.get(slot.slotId) ?? [];
    const subjectNames = subjectsBySlot.get(slot.slotId) ?? [];

    for (const date of dates) {
      const resolved = resolveEffectiveForDate(
        {
          dayOfWeek: Number(slot.dayOfWeek),
          startTime: normalizeTime(slot.startTime),
          endTime: normalizeTime(slot.endTime),
        },
        adjustments,
        date,
      );
      if (resolved.blocked) continue;
      if (resolved.dayOfWeek !== dayOfWeekFromDateOnly(date)) continue;

      const startTime = normalizeTime(resolved.startTime);
      const endTime = normalizeTime(resolved.endTime);
      const existing = sessionByKey.get(sessionKey(slot.slotId, date));
      const base = {
        scheduleSlotId: slot.slotId,
        sessionDate: date,
        startTime,
        endTime,
        studentName: slot.studentName,
        tutorName: slot.tutorName,
        studentAvatarUrl: slot.studentAvatarUrl,
        tutorAvatarUrl: slot.tutorAvatarUrl,
        subjectNames,
      };

      if (date === today) {
        todaySessions.push({
          ...base,
          sessionId: existing?.id ?? null,
          sessionStatus: existing?.status ?? null,
        });
      }

      if (existing) continue;
      if (date === today && startTime > nowTime) continue;

      unrecordedSessions.push(base);
    }
  }

  todaySessions.sort(
    (a, b) =>
      a.startTime.localeCompare(b.startTime) ||
      a.studentName.localeCompare(b.studentName),
  );
  unrecordedSessions.sort(
    (a, b) =>
      a.sessionDate.localeCompare(b.sessionDate) ||
      a.startTime.localeCompare(b.startTime) ||
      a.studentName.localeCompare(b.studentName),
  );

  return { todaySessions, unrecordedSessions };
}
