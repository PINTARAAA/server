import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  and,
  asc,
  count,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { studentAvatarUrl, userAvatarUrl } from '../../common/upload/avatar.util.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  grades,
  invoices,
  lessonRequests,
  lessonScheduleSlotSubjects,
  lessonScheduleSlots,
  lessonSchedules,
  lessonSessions,
  registrationScheduleSlots,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  tutorOffers,
  tutorPayouts,
  users,
  type LessonRequestStatus,
  type LessonRequestType,
} from '../../infrastructure/database/schema/index.js';
import { normalizeTime } from '../lesson-requests/lesson-request.util.js';
import {
  EffectiveScheduleService,
  type SlotAdjustmentRow,
} from '../lesson-sessions/services/effective-schedule.service.js';
import { isValidTimeZone } from '../scheduled-jobs/session-reminder.util.js';
import {
  computeScheduleData,
  localTimeOnly,
  localToday,
  weekRangeForDate,
  type DashboardSlot,
  type DashboardSessionRow,
} from './dashboard.util.js';
import type {
  DashboardSummaryDto,
  DashboardUrgentDto,
  InvoiceTaskDto,
  OfferTaskDto,
  PayoutTaskDto,
  RegistrationTaskDto,
  RequestTaskDto,
  SessionTaskDto,
  TodaySessionItemDto,
  UnrecordedSessionTaskDto,
} from './dto/dashboard-summary.dto.js';

const DASHBOARD_LIMIT = 5;
const parentUsers = alias(users, 'dashboard_parent_users');
const tutorUsers = alias(users, 'dashboard_tutor_users');

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function normalizeTimeValue(value: string | null): string | null {
  return value ? normalizeTime(value) : null;
}

interface LoadedList<T> {
  count: number;
  items: T[];
}

@Injectable()
export class DashboardService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly effectiveScheduleService: EffectiveScheduleService,
    private readonly configService: ConfigService,
  ) {}

  async getSummary(user: AuthUser): Promise<DashboardSummaryDto> {
    const now = new Date();
    const timeZone = this.resolveTimeZone();
    const today = localToday(now, timeZone);
    const nowTime = localTimeOnly(now, timeZone);
    const week = weekRangeForDate(today);

    const schedulePromise = this.loadScheduleData(
      user,
      today,
      week.start,
      week.end,
      nowTime,
    );
    const pendingRegistrationsPromise =
      user.role === 'ADMIN'
        ? this.loadPendingRegistrations()
        : Promise.resolve({ count: 0, items: [] });
    const needsOfferPromise =
      user.role === 'ADMIN'
        ? this.loadRegistrationsNeedingOffer()
        : Promise.resolve({ count: 0, items: [] });
    const offersPromise =
      user.role === 'TUTOR' || user.role === 'ADMIN'
        ? this.loadPendingOffers(user)
        : Promise.resolve({ count: 0, items: [] });
    const adminRequestsPromise =
      user.role === 'ADMIN'
        ? this.loadPendingRequests(user, 'PENDING_ADMIN')
        : Promise.resolve({ count: 0, items: [] });
    const responseRequestsPromise =
      user.role === 'TUTOR' || user.role === 'PARENT'
        ? this.loadPendingRequests(user, 'PENDING_RESPONSE')
        : Promise.resolve({ count: 0, items: [] });
    const verificationPromise =
      user.role === 'PARENT' || user.role === 'ADMIN'
        ? this.loadPendingVerificationSessions(user)
        : Promise.resolve({ count: 0, items: [] });
    const invoicesPromise =
      user.role === 'PARENT' || user.role === 'ADMIN'
        ? this.loadUnpaidInvoices(user, today)
        : Promise.resolve(null);
    const payoutsPromise =
      user.role === 'TUTOR' || user.role === 'ADMIN'
        ? this.loadUnpaidPayouts(user)
        : Promise.resolve(null);

    const [
      schedule,
      pendingRegistrations,
      needsOffer,
      offers,
      adminRequests,
      responseRequests,
      verification,
      invoiceData,
      payoutData,
    ] = await Promise.all([
      schedulePromise,
      pendingRegistrationsPromise,
      needsOfferPromise,
      offersPromise,
      adminRequestsPromise,
      responseRequestsPromise,
      verificationPromise,
      invoicesPromise,
      payoutsPromise,
    ]);

    const stats: DashboardSummaryDto['stats'] = {
      todaySessionCount: schedule.todaySessions.length,
      unrecordedSessionCount: schedule.unrecordedSessions.length,
    };
    const urgent: DashboardUrgentDto = {
      registrationsPendingVerification: [],
      registrationsNeedingOffer: [],
      pendingOffers: [],
      pendingAdminRequests: [],
      pendingResponseRequests: [],
      unrecordedSessions: [],
      pendingVerificationSessions: [],
      unpaidInvoices: [],
      unpaidPayouts: [],
    };

    const unrecordedItems: UnrecordedSessionTaskDto[] =
      schedule.unrecordedSessions
        .slice(0, DASHBOARD_LIMIT)
        .map((item) => ({
          scheduleSlotId: item.scheduleSlotId,
          sessionDate: item.sessionDate,
          startTime: item.startTime,
          endTime: item.endTime,
          studentName: item.studentName,
          studentAvatarUrl: item.studentAvatarUrl,
          tutorName: item.tutorName,
          tutorAvatarUrl: item.tutorAvatarUrl,
          subjectNames: item.subjectNames,
        }));

    if (user.role === 'ADMIN') {
      stats.registrationsPendingVerification = pendingRegistrations.count;
      stats.registrationsNeedingOffer = needsOffer.count;
      stats.pendingOffers = offers.count;
      stats.pendingAdminRequests = adminRequests.count;
      stats.pendingAttendanceVerification = verification.count;
      if (invoiceData) stats.unpaidInvoices = invoiceData.stat;
      if (payoutData) stats.unpaidPayouts = payoutData.stat;

      urgent.registrationsPendingVerification = pendingRegistrations.items;
      urgent.registrationsNeedingOffer = needsOffer.items;
      urgent.pendingOffers = offers.items;
      urgent.pendingAdminRequests = adminRequests.items;
      urgent.pendingVerificationSessions = verification.items;
      urgent.unrecordedSessions = unrecordedItems;
      if (invoiceData) urgent.unpaidInvoices = invoiceData.items;
      if (payoutData) urgent.unpaidPayouts = payoutData.items;
    } else if (user.role === 'TUTOR') {
      stats.pendingOffers = offers.count;
      stats.pendingResponseRequests = responseRequests.count;
      if (payoutData) stats.unpaidPayouts = payoutData.stat;

      urgent.pendingOffers = offers.items;
      urgent.pendingResponseRequests = responseRequests.items;
      urgent.unrecordedSessions = unrecordedItems;
      if (payoutData) urgent.unpaidPayouts = payoutData.items;
    } else if (user.role === 'PARENT') {
      stats.pendingAttendanceVerification = verification.count;
      stats.pendingResponseRequests = responseRequests.count;
      if (invoiceData) stats.unpaidInvoices = invoiceData.stat;

      urgent.pendingVerificationSessions = verification.items;
      urgent.pendingResponseRequests = responseRequests.items;
      if (invoiceData) urgent.unpaidInvoices = invoiceData.items;
    }

    const todaySessions: TodaySessionItemDto[] = schedule.todaySessions.map(
      (item) => ({
        scheduleSlotId: item.scheduleSlotId,
        sessionId: item.sessionId,
        sessionStatus: item.sessionStatus,
        sessionDate: item.sessionDate,
        startTime: item.startTime,
        endTime: item.endTime,
        studentName: item.studentName,
        studentAvatarUrl: item.studentAvatarUrl,
        tutorName: item.tutorName,
        tutorAvatarUrl: item.tutorAvatarUrl,
        subjectNames: item.subjectNames,
      }),
    );

    return {
      generatedAt: now.toISOString(),
      role: user.role,
      today,
      week,
      stats,
      urgent,
      todaySessions,
    };
  }

  private resolveTimeZone(): string {
    const configured =
      this.configService.get<string>('SESSION_REMINDER_TIMEZONE')?.trim() ||
      'Asia/Jakarta';
    return isValidTimeZone(configured) ? configured : 'Asia/Jakarta';
  }

  private async loadScheduleData(
    user: AuthUser,
    today: string,
    weekStart: string,
    weekEnd: string,
    nowTime: string,
  ): Promise<ReturnType<typeof computeScheduleData>> {
    const conditions: SQL[] = [
      eq(lessonScheduleSlots.isActive, true),
      eq(lessonSchedules.isActive, true),
    ];
    if (user.role === 'TUTOR') {
      conditions.push(eq(studentAssignments.tutorId, user.id));
    } else if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    }

    const slotRows = await this.db
      .select({
        slotId: lessonScheduleSlots.id,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
        studentId: students.id,
        studentName: students.name,
        studentAvatarKey: students.avatarKey,
        studentUpdatedAt: students.updatedAt,
        tutorId: tutorUsers.id,
        tutorName: tutorUsers.name,
        tutorAvatarKey: tutorUsers.avatarKey,
        tutorUpdatedAt: tutorUsers.updatedAt,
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
      .innerJoin(tutorUsers, eq(studentAssignments.tutorId, tutorUsers.id))
      .where(and(...conditions))
      .orderBy(asc(lessonScheduleSlots.id));

    if (slotRows.length === 0) {
      return computeScheduleData([], new Map(), new Map(), [], {
        today,
        weekStart,
        weekEnd,
        nowTime,
      });
    }

    const slots: DashboardSlot[] = slotRows.map((row) => ({
      slotId: row.slotId,
      dayOfWeek: Number(row.dayOfWeek),
      startTime: row.startTime,
      endTime: row.endTime,
      studentName: row.studentName,
      tutorName: row.tutorName,
      studentAvatarUrl: studentAvatarUrl(
        row.studentId,
        row.studentAvatarKey,
        row.studentUpdatedAt,
      ),
      tutorAvatarUrl: userAvatarUrl(
        row.tutorId,
        row.tutorAvatarKey,
        row.tutorUpdatedAt,
      ),
    }));
    const slotIds = slots.map((slot) => slot.slotId);

    const [subjectRows, adjustments, sessionRows] = await Promise.all([
      this.db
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
        .orderBy(asc(subjects.name)),
      this.effectiveScheduleService.loadActiveAdjustments(this.db, slotIds),
      this.db
        .select({
          id: lessonSessions.id,
          scheduleSlotId: lessonSessions.scheduleSlotId,
          sessionDate: lessonSessions.sessionDate,
          status: lessonSessions.status,
        })
        .from(lessonSessions)
        .where(
          and(
            inArray(lessonSessions.scheduleSlotId, slotIds),
            gte(lessonSessions.sessionDate, weekStart),
            lte(lessonSessions.sessionDate, weekEnd),
          ),
        ),
    ]);

    const subjectsBySlot = new Map<string, string[]>();
    for (const row of subjectRows) {
      const names = subjectsBySlot.get(row.slotId) ?? [];
      names.push(row.name);
      subjectsBySlot.set(row.slotId, names);
    }

    const adjustmentsBySlot = new Map<string, SlotAdjustmentRow[]>();
    for (const adjustment of adjustments) {
      const list = adjustmentsBySlot.get(adjustment.scheduleSlotId) ?? [];
      list.push(adjustment);
      adjustmentsBySlot.set(adjustment.scheduleSlotId, list);
    }

    const sessions: DashboardSessionRow[] = sessionRows
      .filter(
        (
          row,
        ): row is typeof row & {
          scheduleSlotId: string;
        } => row.scheduleSlotId !== null,
      )
      .map((row) => ({
        id: row.id,
        scheduleSlotId: row.scheduleSlotId,
        sessionDate: row.sessionDate,
        status: row.status,
      }));

    return computeScheduleData(
      slots,
      subjectsBySlot,
      adjustmentsBySlot,
      sessions,
      { today, weekStart, weekEnd, nowTime },
    );
  }

  private async loadPendingRegistrations(): Promise<
    LoadedList<RegistrationTaskDto>
  > {
    const where = eq(studentRegistrations.status, 'PENDING');
    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          id: studentRegistrations.id,
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          parentId: parentUsers.id,
          parentName: parentUsers.name,
          parentAvatarKey: parentUsers.avatarKey,
          parentUpdatedAt: parentUsers.updatedAt,
          gradeName: grades.name,
          submittedAt: studentRegistrations.submittedAt,
        })
        .from(studentRegistrations)
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .innerJoin(grades, eq(students.gradeId, grades.id))
        .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
        .where(where)
        .orderBy(asc(studentRegistrations.submittedAt))
        .limit(DASHBOARD_LIMIT),
      this.db
        .select({ total: count() })
        .from(studentRegistrations)
        .where(where),
    ]);

    return {
      count: Number(totalRow?.total ?? 0),
      items: rows.map((row) => ({
        id: row.id,
        studentName: row.studentName,
        studentAvatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        parentName: row.parentName,
        parentAvatarUrl: userAvatarUrl(
          row.parentId,
          row.parentAvatarKey,
          row.parentUpdatedAt,
        ),
        gradeName: row.gradeName,
        submittedAt: toIso(row.submittedAt),
        unofferedSlotCount: 0,
      })),
    };
  }

  private async loadRegistrationsNeedingOffer(): Promise<
    LoadedList<RegistrationTaskDto>
  > {
    const unofferedSlotCountSql = sql<number>`(
      select count(*)::int
      from ${registrationScheduleSlots}
      where ${registrationScheduleSlots.registrationId} = ${studentRegistrations.id}
        and not exists (
          select 1
          from ${lessonScheduleSlots}
          inner join ${lessonSchedules}
            on ${lessonSchedules.id} = ${lessonScheduleSlots.scheduleId}
          where ${lessonScheduleSlots.registrationSlotId} = ${registrationScheduleSlots.id}
            and ${lessonScheduleSlots.isActive} = true
            and ${lessonSchedules.isActive} = true
        )
        and not exists (
          select 1
          from ${tutorOffers}
          where ${tutorOffers.registrationSlotId} = ${registrationScheduleSlots.id}
            and ${tutorOffers.status} = 'PENDING'
        )
    )`;
    const where = and(
      eq(studentRegistrations.status, 'VERIFIED'),
      sql`${unofferedSlotCountSql} > 0`,
    );

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          id: studentRegistrations.id,
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          parentId: parentUsers.id,
          parentName: parentUsers.name,
          parentAvatarKey: parentUsers.avatarKey,
          parentUpdatedAt: parentUsers.updatedAt,
          gradeName: grades.name,
          submittedAt: studentRegistrations.submittedAt,
          unofferedSlotCount: unofferedSlotCountSql,
        })
        .from(studentRegistrations)
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .innerJoin(grades, eq(students.gradeId, grades.id))
        .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
        .where(where)
        .orderBy(asc(studentRegistrations.submittedAt))
        .limit(DASHBOARD_LIMIT),
      this.db
        .select({ total: count() })
        .from(studentRegistrations)
        .where(where),
    ]);

    return {
      count: Number(totalRow?.total ?? 0),
      items: rows.map((row) => ({
        id: row.id,
        studentName: row.studentName,
        studentAvatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        parentName: row.parentName,
        parentAvatarUrl: userAvatarUrl(
          row.parentId,
          row.parentAvatarKey,
          row.parentUpdatedAt,
        ),
        gradeName: row.gradeName,
        submittedAt: toIso(row.submittedAt),
        unofferedSlotCount: Number(row.unofferedSlotCount ?? 0),
      })),
    };
  }

  private async loadPendingOffers(
    user: AuthUser,
  ): Promise<LoadedList<OfferTaskDto>> {
    const conditions: SQL[] = [eq(tutorOffers.status, 'PENDING')];
    if (user.role === 'TUTOR') {
      conditions.push(eq(tutorOffers.tutorId, user.id));
    }
    const where = and(...conditions);

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          id: tutorOffers.id,
          registrationId: registrationScheduleSlots.registrationId,
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          tutorId: users.id,
          tutorName: users.name,
          tutorAvatarKey: users.avatarKey,
          tutorUpdatedAt: users.updatedAt,
          dayOfWeek: registrationScheduleSlots.dayOfWeek,
          startTime: registrationScheduleSlots.startTime,
          endTime: registrationScheduleSlots.endTime,
          createdAt: tutorOffers.createdAt,
        })
        .from(tutorOffers)
        .innerJoin(
          registrationScheduleSlots,
          eq(tutorOffers.registrationSlotId, registrationScheduleSlots.id),
        )
        .innerJoin(
          studentRegistrations,
          eq(registrationScheduleSlots.registrationId, studentRegistrations.id),
        )
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .innerJoin(users, eq(tutorOffers.tutorId, users.id))
        .where(where)
        .orderBy(asc(tutorOffers.createdAt))
        .limit(DASHBOARD_LIMIT),
      this.db
        .select({ total: count() })
        .from(tutorOffers)
        .where(where),
    ]);

    return {
      count: Number(totalRow?.total ?? 0),
      items: rows.map((row) => ({
        id: row.id,
        registrationId: row.registrationId,
        studentName: row.studentName,
        studentAvatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        tutorName: row.tutorName,
        tutorAvatarUrl: userAvatarUrl(
          row.tutorId,
          row.tutorAvatarKey,
          row.tutorUpdatedAt,
        ),
        dayOfWeek: Number(row.dayOfWeek),
        startTime: normalizeTime(row.startTime),
        endTime: normalizeTime(row.endTime),
        createdAt: toIso(row.createdAt),
      })),
    };
  }

  private async loadPendingRequests(
    user: AuthUser,
    status: LessonRequestStatus,
  ): Promise<LoadedList<RequestTaskDto>> {
    const conditions: SQL[] = [eq(lessonRequests.status, status)];
    if (user.role === 'TUTOR') {
      conditions.push(eq(studentAssignments.tutorId, user.id));
    } else if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    }
    const where = and(...conditions);

    const buildBaseQuery = () =>
      this.db
        .select({
          id: lessonRequests.id,
          type: lessonRequests.type,
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          tutorId: tutorUsers.id,
          tutorName: tutorUsers.name,
          tutorAvatarKey: tutorUsers.avatarKey,
          tutorUpdatedAt: tutorUsers.updatedAt,
          dayOfWeek: lessonScheduleSlots.dayOfWeek,
          startTime: lessonScheduleSlots.startTime,
          endTime: lessonScheduleSlots.endTime,
          effectiveFrom: lessonRequests.effectiveFrom,
          createdAt: lessonRequests.createdAt,
        })
        .from(lessonRequests)
        .innerJoin(
          lessonScheduleSlots,
          eq(lessonRequests.scheduleSlotId, lessonScheduleSlots.id),
        )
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
        .innerJoin(
          tutorUsers,
          eq(studentAssignments.tutorId, tutorUsers.id),
        );

    const [rows, [totalRow]] = await Promise.all([
      buildBaseQuery()
        .where(where)
        .orderBy(asc(lessonRequests.createdAt))
        .limit(DASHBOARD_LIMIT),
      this.db
        .select({ total: count() })
        .from(lessonRequests)
        .innerJoin(
          lessonScheduleSlots,
          eq(lessonRequests.scheduleSlotId, lessonScheduleSlots.id),
        )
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
        .where(where),
    ]);

    return {
      count: Number(totalRow?.total ?? 0),
      items: rows.map((row) => ({
        id: row.id,
        type: row.type as LessonRequestType,
        studentName: row.studentName,
        studentAvatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        tutorName: row.tutorName,
        tutorAvatarUrl: userAvatarUrl(
          row.tutorId,
          row.tutorAvatarKey,
          row.tutorUpdatedAt,
        ),
        dayOfWeek: Number(row.dayOfWeek),
        startTime: normalizeTime(row.startTime),
        endTime: normalizeTime(row.endTime),
        effectiveFrom: row.effectiveFrom ?? null,
        createdAt: toIso(row.createdAt),
      })),
    };
  }

  private async loadPendingVerificationSessions(
    user: AuthUser,
  ): Promise<LoadedList<SessionTaskDto>> {
    const conditions: SQL[] = [
      eq(lessonSessions.status, 'PENDING_VERIFICATION'),
      isNull(lessonSessions.parentVerifiedAt),
    ];
    if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    }
    const where = and(...conditions);

    const buildBaseQuery = () =>
      this.db
        .select({
          id: lessonSessions.id,
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          tutorId: tutorUsers.id,
          tutorName: tutorUsers.name,
          tutorAvatarKey: tutorUsers.avatarKey,
          tutorUpdatedAt: tutorUsers.updatedAt,
          sessionDate: lessonSessions.sessionDate,
          startTime: lessonSessions.startTime,
          endTime: lessonSessions.endTime,
          status: lessonSessions.status,
        })
        .from(lessonSessions)
        .innerJoin(
          studentAssignments,
          eq(lessonSessions.assignmentId, studentAssignments.id),
        )
        .innerJoin(
          studentRegistrations,
          eq(studentAssignments.registrationId, studentRegistrations.id),
        )
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .innerJoin(
          tutorUsers,
          eq(studentAssignments.tutorId, tutorUsers.id),
        );

    const [rows, [totalRow]] = await Promise.all([
      buildBaseQuery()
        .where(where)
        .orderBy(
          asc(lessonSessions.sessionDate),
          asc(lessonSessions.startTime),
        )
        .limit(DASHBOARD_LIMIT),
      this.db
        .select({ total: count() })
        .from(lessonSessions)
        .innerJoin(
          studentAssignments,
          eq(lessonSessions.assignmentId, studentAssignments.id),
        )
        .innerJoin(
          studentRegistrations,
          eq(studentAssignments.registrationId, studentRegistrations.id),
        )
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .where(where),
    ]);

    return {
      count: Number(totalRow?.total ?? 0),
      items: rows.map((row) => ({
        id: row.id,
        studentName: row.studentName,
        studentAvatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        tutorName: row.tutorName,
        tutorAvatarUrl: userAvatarUrl(
          row.tutorId,
          row.tutorAvatarKey,
          row.tutorUpdatedAt,
        ),
        sessionDate: row.sessionDate,
        startTime: normalizeTime(row.startTime),
        endTime: normalizeTimeValue(row.endTime),
        status: row.status,
      })),
    };
  }

  private async loadUnpaidInvoices(
    user: AuthUser,
    today: string,
  ): Promise<{
    stat: { count: number; total: number; overdueCount: number };
    items: InvoiceTaskDto[];
  }> {
    const conditions: SQL[] = [eq(invoices.status, 'ISSUED')];
    if (user.role === 'PARENT') {
      conditions.push(eq(invoices.parentId, user.id));
    }
    const where = and(...conditions);

    const [rows, [aggRow]] = await Promise.all([
      this.db
        .select({
          id: invoices.id,
          invoiceNumber: invoices.invoiceNumber,
          parentId: users.id,
          parentName: users.name,
          parentAvatarKey: users.avatarKey,
          parentUpdatedAt: users.updatedAt,
          period: invoices.period,
          total: invoices.total,
          dueDate: invoices.dueDate,
        })
        .from(invoices)
        .innerJoin(users, eq(invoices.parentId, users.id))
        .where(where)
        .orderBy(asc(invoices.dueDate), asc(invoices.issuedAt))
        .limit(DASHBOARD_LIMIT),
      this.db
        .select({
          count: count(),
          total: sql<number>`coalesce(sum(${invoices.total}), 0)::int`,
          overdueCount: sql<number>`(count(*) filter (where ${invoices.dueDate} < ${today}))::int`,
        })
        .from(invoices)
        .where(where),
    ]);

    return {
      stat: {
        count: Number(aggRow?.count ?? 0),
        total: Number(aggRow?.total ?? 0),
        overdueCount: Number(aggRow?.overdueCount ?? 0),
      },
      items: rows.map((row) => ({
        id: row.id,
        invoiceNumber: row.invoiceNumber,
        parentName: row.parentName,
        parentAvatarUrl: userAvatarUrl(
          row.parentId,
          row.parentAvatarKey,
          row.parentUpdatedAt,
        ),
        period: row.period,
        total: Number(row.total),
        dueDate: row.dueDate,
      })),
    };
  }

  private async loadUnpaidPayouts(user: AuthUser): Promise<{
    stat: { count: number; total: number };
    items: PayoutTaskDto[];
  }> {
    const conditions: SQL[] = [eq(tutorPayouts.status, 'ISSUED')];
    if (user.role === 'TUTOR') {
      conditions.push(eq(tutorPayouts.tutorId, user.id));
    }
    const where = and(...conditions);

    const [rows, [aggRow]] = await Promise.all([
      this.db
        .select({
          id: tutorPayouts.id,
          tutorId: users.id,
          tutorName: users.name,
          tutorAvatarKey: users.avatarKey,
          tutorUpdatedAt: users.updatedAt,
          period: tutorPayouts.period,
          total: tutorPayouts.total,
          issuedAt: tutorPayouts.issuedAt,
        })
        .from(tutorPayouts)
        .innerJoin(users, eq(tutorPayouts.tutorId, users.id))
        .where(where)
        .orderBy(asc(tutorPayouts.issuedAt))
        .limit(DASHBOARD_LIMIT),
      this.db
        .select({
          count: count(),
          total: sql<number>`coalesce(sum(${tutorPayouts.total}), 0)::int`,
        })
        .from(tutorPayouts)
        .where(where),
    ]);

    return {
      stat: {
        count: Number(aggRow?.count ?? 0),
        total: Number(aggRow?.total ?? 0),
      },
      items: rows.map((row) => ({
        id: row.id,
        tutorName: row.tutorName,
        tutorAvatarUrl: userAvatarUrl(
          row.tutorId,
          row.tutorAvatarKey,
          row.tutorUpdatedAt,
        ),
        period: row.period,
        total: Number(row.total),
        issuedAt: toIso(row.issuedAt),
      })),
    };
  }
}
