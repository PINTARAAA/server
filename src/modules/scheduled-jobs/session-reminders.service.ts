import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { DbExecutor } from '../../common/database/db-executor.js';
import {
  lessonScheduleSlotSubjects,
  lessonSchedules,
  lessonScheduleSlots,
  lessonSessions,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  users,
} from '../../infrastructure/database/schema/index.js';
import {
  addDays,
  normalizeTime,
} from '../lesson-requests/lesson-request.util.js';
import {
  EffectiveScheduleService,
  resolveEffectiveForDate,
  type SlotAdjustmentRow,
} from '../lesson-sessions/services/effective-schedule.service.js';
import { insertOutboxRows, type OutboxRow } from './outbox.util.js';
import { REMINDERS_CONFIG, type RemindersConfig } from './reminders.config.js';
import {
  dayOfWeekFromDateOnly,
  localDateOnly,
  localDateTimeToUtc,
} from './session-reminder.util.js';

const parentUsers = alias(users, 'session_reminder_parent_users');
const tutorUsers = alias(users, 'session_reminder_tutor_users');

@Injectable()
export class SessionRemindersService {
  constructor(
    @Inject(REMINDERS_CONFIG) private readonly config: RemindersConfig,
    private readonly effectiveScheduleService: EffectiveScheduleService,
  ) {}

  async createReminders(db: DbExecutor, now: Date = new Date()): Promise<number> {
    const timezone = this.config.sessionTimezone;
    const leadMs = this.config.sessionLeadMinutes * 60_000;
    const localToday = localDateOnly(now, timezone);
    const dates = [localToday, addDays(localToday, 1)];

    const slotRows = await db
      .select({
        slotId: lessonScheduleSlots.id,
        assignmentId: lessonSchedules.assignmentId,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
        studentName: students.name,
        parentId: parentUsers.id,
        parentName: parentUsers.name,
        parentEmail: parentUsers.email,
        parentPhone: parentUsers.phone,
        parentStatus: parentUsers.status,
        tutorId: tutorUsers.id,
        tutorName: tutorUsers.name,
        tutorEmail: tutorUsers.email,
        tutorPhone: tutorUsers.phone,
        tutorStatus: tutorUsers.status,
      })
      .from(lessonScheduleSlots)
      .innerJoin(
        lessonSchedules,
        eq(lessonScheduleSlots.scheduleId, lessonSchedules.id),
      )
      .innerJoin(
        studentAssignments,
        eq(lessonSchedules.assignmentId, studentAssignments.id),
      )
      .innerJoin(
        studentRegistrations,
        eq(studentAssignments.registrationId, studentRegistrations.id),
      )
      .innerJoin(students, eq(studentRegistrations.studentId, students.id))
      .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
      .innerJoin(tutorUsers, eq(studentAssignments.tutorId, tutorUsers.id))
      .where(
        and(
          eq(lessonScheduleSlots.isActive, true),
          eq(lessonSchedules.isActive, true),
        ),
      )
      .orderBy(asc(lessonScheduleSlots.id));

    if (slotRows.length === 0) return 0;

    const slotIds = [...new Set(slotRows.map((row) => row.slotId))];

    const subjectRows = await db
      .select({
        slotId: lessonScheduleSlotSubjects.scheduleSlotId,
        name: subjects.name,
      })
      .from(lessonScheduleSlotSubjects)
      .innerJoin(
        subjects,
        eq(lessonScheduleSlotSubjects.subjectId, subjects.id),
      )
      .where(inArray(lessonScheduleSlotSubjects.scheduleSlotId, slotIds))
      .orderBy(asc(subjects.name));

    const subjectNamesBySlot = new Map<string, string[]>();
    for (const row of subjectRows) {
      const names = subjectNamesBySlot.get(row.slotId) ?? [];
      names.push(row.name);
      subjectNamesBySlot.set(row.slotId, names);
    }

    const adjustments = await this.effectiveScheduleService.loadActiveAdjustments(
      db,
      slotIds,
    );
    const adjustmentsBySlot = new Map<string, SlotAdjustmentRow[]>();
    for (const adjustment of adjustments) {
      const list = adjustmentsBySlot.get(adjustment.scheduleSlotId) ?? [];
      list.push(adjustment);
      adjustmentsBySlot.set(adjustment.scheduleSlotId, list);
    }

    const existingRows = await db
      .select({
        scheduleSlotId: lessonSessions.scheduleSlotId,
        sessionDate: lessonSessions.sessionDate,
      })
      .from(lessonSessions)
      .where(
        and(
          inArray(lessonSessions.scheduleSlotId, slotIds),
          inArray(lessonSessions.sessionDate, dates),
        ),
      );

    const existingSessions = new Set<string>();
    for (const row of existingRows) {
      if (row.scheduleSlotId) {
        existingSessions.add(`${row.scheduleSlotId}:${row.sessionDate}`);
      }
    }

    const nowMs = now.getTime();
    const windowEndMs = nowMs + leadMs;
    const outboxRows: OutboxRow[] = [];

    for (const slot of slotRows) {
      const baseSchedule = {
        dayOfWeek: Number(slot.dayOfWeek),
        startTime: normalizeTime(slot.startTime),
        endTime: normalizeTime(slot.endTime),
      };
      const slotAdjustments = adjustmentsBySlot.get(slot.slotId) ?? [];

      for (const date of dates) {
        const resolved = resolveEffectiveForDate(
          baseSchedule,
          slotAdjustments,
          date,
        );
        if (resolved.blocked) continue;
        if (resolved.dayOfWeek !== dayOfWeekFromDateOnly(date)) continue;

        const startTime = normalizeTime(resolved.startTime);
        const endTime = normalizeTime(resolved.endTime);
        const startUtc = localDateTimeToUtc(date, startTime, timezone);
        const startMs = startUtc.getTime();
        if (startMs <= nowMs || startMs > windowEndMs) continue;
        if (existingSessions.has(`${slot.slotId}:${date}`)) continue;

        const recipients: Array<{ id: string }> = [];
        const seenRecipients = new Set<string>();
        if (slot.parentStatus === 'ACTIVE') {
          seenRecipients.add(slot.parentId);
          recipients.push({ id: slot.parentId });
        }
        if (
          slot.tutorStatus === 'ACTIVE' &&
          !seenRecipients.has(slot.tutorId)
        ) {
          recipients.push({ id: slot.tutorId });
        }
        if (recipients.length === 0) continue;

        const payload = {
          scheduleSlotId: slot.slotId,
          assignmentId: slot.assignmentId,
          studentName: slot.studentName,
          tutorName: slot.tutorName,
          dayOfWeek: resolved.dayOfWeek,
          sessionDate: date,
          startTime,
          endTime,
          subjectNames: subjectNamesBySlot.get(slot.slotId) ?? [],
          linkPath: `/dashboard/schedule/${slot.slotId}`,
        };

        for (const recipient of recipients) {
          outboxRows.push({
            recipientId: recipient.id,
            type: 'SESSION_REMINDER',
            stage: null,
            entityType: 'SCHEDULE_SLOT',
            entityId: slot.slotId,
            dedupeKey: `session-reminder:${slot.slotId}:${date}:${startTime}:${recipient.id}`.slice(
              0,
              200,
            ),
            payload,
          });
        }
      }
    }

    if (outboxRows.length === 0) return 0;
    return insertOutboxRows(db, outboxRows);
  }
}
