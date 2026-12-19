import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  eq,
  exists,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import {
  buildSearchCondition,
  escapeLikePattern,
} from '../../../common/query/list-query.js';
import { studentAvatarUrl, userAvatarUrl } from '../../../common/upload/avatar.util.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  grades,
  lessonScheduleSlotSubjects,
  lessonScheduleSlots,
  lessonSchedules,
  lessonSessions,
  scheduleSlotAdjustments,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type {
  LessonScheduleDto,
  LessonScheduleSlotDto,
} from '../dto/lesson-schedule.dto.js';
import type { ListSchedulesQueryDto } from '../dto/list-schedules-query.dto.js';
import type {
  ScheduleDetailDto,
  ScheduleSlotItemDto,
  ScheduleSessionStatsDto,
} from '../dto/schedule-response.dto.js';
import { normalizeTime } from '../session-schedule.util.js';
import { EffectiveScheduleService } from './effective-schedule.service.js';
import { todayUtcDateOnly } from '../../lesson-requests/lesson-request.util.js';
import type { ScheduleSlotAdjustmentDto } from '../../lesson-requests/dto/lesson-request-response.dto.js';

const parentUsers = alias(users, 'parent_users');

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapAdjustment(
  row: typeof scheduleSlotAdjustments.$inferSelect,
): ScheduleSlotAdjustmentDto {
  return {
    id: row.id,
    scheduleSlotId: row.scheduleSlotId,
    requestId: row.requestId,
    source: row.source,
    kind: row.kind,
    status: row.status,
    effectiveFrom: row.effectiveFrom,
    effectiveTo: row.effectiveTo,
    newDayOfWeek: row.newDayOfWeek === null ? null : Number(row.newDayOfWeek),
    newStartTime: row.newStartTime ? normalizeTime(row.newStartTime) : null,
    newEndTime: row.newEndTime ? normalizeTime(row.newEndTime) : null,
    cancelledBy: row.cancelledBy,
    cancelledAt: row.cancelledAt ? toIso(row.cancelledAt) : null,
    cancelReason: row.cancelReason,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

@Injectable()
export class LessonSchedulesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly effectiveScheduleService: EffectiveScheduleService,
  ) {}

  async getForAssignment(
    user: AuthUser,
    assignmentId: string,
  ): Promise<LessonScheduleDto | null> {
    const [assignment] = await this.db
      .select({
        id: studentAssignments.id,
        tutorId: studentAssignments.tutorId,
      })
      .from(studentAssignments)
      .where(eq(studentAssignments.id, assignmentId))
      .limit(1);

    if (!assignment) {
      throw new NotFoundException('Penugasan tidak ditemukan');
    }
    if (user.role === 'TUTOR' && assignment.tutorId !== user.id) {
      throw new ForbiddenException('Penugasan bukan milik Anda');
    }

    const [schedule] = await this.db
      .select()
      .from(lessonSchedules)
      .where(eq(lessonSchedules.assignmentId, assignmentId))
      .limit(1);

    if (!schedule) {
      return null;
    }

    const slotRows = await this.db
      .select({
        id: lessonScheduleSlots.id,
        registrationSlotId: lessonScheduleSlots.registrationSlotId,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
      })
      .from(lessonScheduleSlots)
      .where(eq(lessonScheduleSlots.scheduleId, schedule.id))
      .orderBy(
        asc(lessonScheduleSlots.dayOfWeek),
        asc(lessonScheduleSlots.startTime),
      );

    const slotIds = slotRows.map((slot) => slot.id);
    const subjectRows =
      slotIds.length === 0
        ? []
        : await this.db
            .select({
              scheduleSlotId: lessonScheduleSlotSubjects.scheduleSlotId,
              id: subjects.id,
              name: subjects.name,
            })
            .from(lessonScheduleSlotSubjects)
            .innerJoin(
              subjects,
              eq(lessonScheduleSlotSubjects.subjectId, subjects.id),
            )
            .where(inArray(lessonScheduleSlotSubjects.scheduleSlotId, slotIds))
            .orderBy(asc(subjects.name));

    const adjustments =
      await this.effectiveScheduleService.loadActiveAdjustments(
        this.db,
        slotIds,
      );
    const adjustmentsBySlot = new Map<
      string,
      Array<typeof scheduleSlotAdjustments.$inferSelect>
    >();
    for (const adjustment of adjustments) {
      const list = adjustmentsBySlot.get(adjustment.scheduleSlotId) ?? [];
      list.push(adjustment);
      adjustmentsBySlot.set(adjustment.scheduleSlotId, list);
    }
    const today = todayUtcDateOnly();

    const slots: LessonScheduleSlotDto[] = slotRows.map((slot) => {
      const slotAdjustments = adjustmentsBySlot.get(slot.id) ?? [];
      return {
        id: slot.id,
        registrationSlotId: slot.registrationSlotId,
        dayOfWeek: Number(slot.dayOfWeek),
        startTime: normalizeTime(slot.startTime),
        endTime: normalizeTime(slot.endTime),
        subjects: subjectRows
          .filter((subject) => subject.scheduleSlotId === slot.id)
          .map((subject) => ({ id: subject.id, name: subject.name })),
        adjustments: slotAdjustments.map(mapAdjustment),
        effectiveState:
          this.effectiveScheduleService.computeEffectiveState(
            slotAdjustments,
            today,
          ),
      };
    });

    return {
      id: schedule.id,
      assignmentId: schedule.assignmentId,
      isActive: schedule.isActive,
      slots,
      createdAt: toIso(schedule.createdAt),
      updatedAt: toIso(schedule.updatedAt),
    };
  }


  async findOne(user: AuthUser, slotId: string): Promise<ScheduleDetailDto> {
    const [row] = await this.db
      .select({
        id: lessonScheduleSlots.id,
        scheduleId: lessonSchedules.id,
        assignmentId: studentAssignments.id,
        registrationId: studentRegistrations.id,
        registrationSlotId: lessonScheduleSlots.registrationSlotId,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
        studentId: students.id,
        studentName: students.name,
        studentAvatarKey: students.avatarKey,
        studentUpdatedAt: students.updatedAt,
        studentAddress: students.address,
        studentLatitude: students.latitude,
        studentLongitude: students.longitude,
        studentParentId: students.parentId,
        parentName: parentUsers.name,
        parentAvatarKey: parentUsers.avatarKey,
        parentUpdatedAt: parentUsers.updatedAt,
        parentEmail: parentUsers.email,
        parentPhone: parentUsers.phone,
        gradeName: grades.name,
        levelName: educationLevels.name,
        tutorId: users.id,
        tutorName: users.name,
        tutorAvatarKey: users.avatarKey,
        tutorUpdatedAt: users.updatedAt,
        isActive: lessonScheduleSlots.isActive,
        createdAt: lessonScheduleSlots.createdAt,
        updatedAt: lessonScheduleSlots.updatedAt,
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
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(studentAssignments.tutorId, users.id))
      .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
      .where(eq(lessonScheduleSlots.id, slotId))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Jadwal les tidak ditemukan');
    }
    if (user.role === 'TUTOR' && row.tutorId !== user.id) {
      throw new ForbiddenException('Jadwal les bukan milik Anda');
    }
    if (user.role === 'PARENT' && row.studentParentId !== user.id) {
      throw new ForbiddenException('Jadwal les bukan milik anak Anda');
    }

    const subjectRows = await this.db
      .select({
        scheduleSlotId: lessonScheduleSlotSubjects.scheduleSlotId,
        id: subjects.id,
        name: subjects.name,
      })
      .from(lessonScheduleSlotSubjects)
      .innerJoin(
        subjects,
        eq(lessonScheduleSlotSubjects.subjectId, subjects.id),
      )
      .where(eq(lessonScheduleSlotSubjects.scheduleSlotId, row.id))
      .orderBy(asc(subjects.name));

    const slotAdjustments =
      await this.effectiveScheduleService.loadActiveAdjustments(this.db, [
        row.id,
      ]);
    const effectiveState = this.effectiveScheduleService.computeEffectiveState(
      slotAdjustments,
      todayUtcDateOnly(),
    );

    const statusRows = await this.db
      .select({
        status: lessonSessions.status,
        total: count(),
      })
      .from(lessonSessions)
      .where(eq(lessonSessions.scheduleSlotId, row.id))
      .groupBy(lessonSessions.status);

    const stats: ScheduleSessionStatsDto = {
      totalSessions: 0,
      scheduled: 0,
      pendingVerification: 0,
      completed: 0,
      absent: 0,
      cancelled: 0,
    };
    for (const statusRow of statusRows) {
      const total = Number(statusRow.total ?? 0);
      stats.totalSessions += total;
      if (statusRow.status === 'SCHEDULED') {
        stats.scheduled += total;
      } else if (statusRow.status === 'PENDING_VERIFICATION') {
        stats.pendingVerification += total;
      } else if (statusRow.status === 'COMPLETED') {
        stats.completed += total;
      } else if (statusRow.status === 'ABSENT') {
        stats.absent += total;
      } else if (statusRow.status === 'CANCELLED') {
        stats.cancelled += total;
      }
    }

    return {
      id: row.id,
      scheduleId: row.scheduleId,
      assignmentId: row.assignmentId,
      registrationId: row.registrationId,
      registrationSlotId: row.registrationSlotId,
      dayOfWeek: Number(row.dayOfWeek),
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
      subjects: subjectRows
        .filter((subject) => subject.scheduleSlotId === row.id)
        .map((subject) => ({ id: subject.id, name: subject.name })),
      student: {
        id: row.studentId,
        name: row.studentName,
        avatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        address: row.studentAddress,
        gradeName: row.gradeName,
        levelName: row.levelName,
      },
      tutor: {
        id: row.tutorId,
        name: row.tutorName,
        avatarUrl: userAvatarUrl(
          row.tutorId,
          row.tutorAvatarKey,
          row.tutorUpdatedAt,
        ),
      },
      parent: {
        id: row.studentParentId,
        name: row.parentName,
        avatarUrl: userAvatarUrl(
          row.studentParentId,
          row.parentAvatarKey,
          row.parentUpdatedAt,
        ),
        email: row.parentEmail ?? null,
        phone: row.parentPhone ?? null,
      },
      isActive: row.isActive,
      adjustments: slotAdjustments.map(mapAdjustment),
      effectiveState,
      location: {
        address: row.studentAddress,
        latitude: Number(row.studentLatitude),
        longitude: Number(row.studentLongitude),
      },
      stats,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }

  async findAll(
    user: AuthUser,
    query: ListSchedulesQueryDto,
  ): Promise<PaginatedResult<ScheduleSlotItemDto>> {
    const today = todayUtcDateOnly();
    const conditions: SQL[] = [
      eq(lessonSchedules.isActive, true),
      eq(lessonScheduleSlots.isActive, true),
      sql`NOT EXISTS (
        SELECT 1 FROM ${scheduleSlotAdjustments}
        WHERE ${scheduleSlotAdjustments.scheduleSlotId} = ${lessonScheduleSlots.id}
          AND ${scheduleSlotAdjustments.kind} = 'TERMINATION'
          AND ${scheduleSlotAdjustments.status} = 'ACTIVE'
          AND ${scheduleSlotAdjustments.effectiveFrom} <= ${today}
      )`,
    ];

    if (user.role === 'TUTOR') {
      if (query.tutorId && query.tutorId !== user.id) {
        throw new ForbiddenException('Anda hanya dapat melihat jadwal sendiri');
      }
      conditions.push(eq(studentAssignments.tutorId, user.id));
    } else if (query.tutorId) {
      conditions.push(eq(studentAssignments.tutorId, query.tutorId));
    }

    if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    }
    if (query.studentId) {
      conditions.push(eq(students.id, query.studentId));
    }
    if (query.dayOfWeek) {
      conditions.push(eq(lessonScheduleSlots.dayOfWeek, query.dayOfWeek));
    }

    const keyword = query.search?.trim();
    const searchCondition = buildSearchCondition(query.search, [
      students.name,
      users.name,
    ]);
    if (keyword) {
      const pattern = `%${escapeLikePattern(keyword)}%`;
      const subjectCondition = exists(
        this.db
          .select({ scheduleSlotId: lessonScheduleSlotSubjects.scheduleSlotId })
          .from(lessonScheduleSlotSubjects)
          .innerJoin(
            subjects,
            eq(lessonScheduleSlotSubjects.subjectId, subjects.id),
          )
          .where(
            and(
              eq(
                lessonScheduleSlotSubjects.scheduleSlotId,
                lessonScheduleSlots.id,
              ),
              ilike(subjects.name, pattern),
            ),
          ),
      );
      conditions.push(
        searchCondition ? (or(searchCondition, subjectCondition) ?? subjectCondition) : subjectCondition,
      );
    }

    const where = and(...conditions);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const baseFrom = this.db
      .select({
        id: lessonScheduleSlots.id,
        scheduleId: lessonSchedules.id,
        assignmentId: studentAssignments.id,
        registrationId: studentRegistrations.id,
        registrationSlotId: lessonScheduleSlots.registrationSlotId,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
        studentId: students.id,
        studentName: students.name,
        studentAvatarKey: students.avatarKey,
        studentUpdatedAt: students.updatedAt,
        studentAddress: students.address,
        gradeName: grades.name,
        levelName: educationLevels.name,
        tutorId: users.id,
        tutorName: users.name,
        tutorAvatarKey: users.avatarKey,
        tutorUpdatedAt: users.updatedAt,
        isActive: lessonScheduleSlots.isActive,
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
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(studentAssignments.tutorId, users.id));

    const rowsQuery = baseFrom
      .where(where)
      .orderBy(
        asc(lessonScheduleSlots.dayOfWeek),
        asc(lessonScheduleSlots.startTime),
        asc(students.name),
        asc(users.name),
        asc(lessonScheduleSlots.id),
      )
      .limit(limit)
      .offset((page - 1) * limit);

    const countQuery = this.db
      .select({ total: count() })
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
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(studentAssignments.tutorId, users.id))
      .where(where);

    const [rows, [totalRow]] = await Promise.all([rowsQuery, countQuery]);
    const total = Number(totalRow?.total ?? 0);
    const slotIds = rows.map((row) => row.id);
    const subjectRows =
      slotIds.length === 0
        ? []
        : await this.db
            .select({
              scheduleSlotId: lessonScheduleSlotSubjects.scheduleSlotId,
              id: subjects.id,
              name: subjects.name,
            })
            .from(lessonScheduleSlotSubjects)
            .innerJoin(
              subjects,
              eq(lessonScheduleSlotSubjects.subjectId, subjects.id),
            )
            .where(inArray(lessonScheduleSlotSubjects.scheduleSlotId, slotIds))
            .orderBy(asc(subjects.name));

    const adjustments =
      await this.effectiveScheduleService.loadActiveAdjustments(
        this.db,
        slotIds,
      );
    const adjustmentsBySlot = new Map<
      string,
      Array<typeof scheduleSlotAdjustments.$inferSelect>
    >();
    for (const adjustment of adjustments) {
      const list = adjustmentsBySlot.get(adjustment.scheduleSlotId) ?? [];
      list.push(adjustment);
      adjustmentsBySlot.set(adjustment.scheduleSlotId, list);
    }

    return {
      data: rows.map((row) => {
        const slotAdjustments = adjustmentsBySlot.get(row.id) ?? [];
        return {
          id: row.id,
          scheduleId: row.scheduleId,
          assignmentId: row.assignmentId,
          registrationId: row.registrationId,
          registrationSlotId: row.registrationSlotId,
          dayOfWeek: Number(row.dayOfWeek),
          startTime: normalizeTime(row.startTime),
          endTime: normalizeTime(row.endTime),
          subjects: subjectRows
            .filter((subject) => subject.scheduleSlotId === row.id)
            .map((subject) => ({ id: subject.id, name: subject.name })),
          student: {
            id: row.studentId,
            name: row.studentName,
            avatarUrl: studentAvatarUrl(
              row.studentId,
              row.studentAvatarKey,
              row.studentUpdatedAt,
            ),
            address: row.studentAddress,
            gradeName: row.gradeName,
            levelName: row.levelName,
          },
          tutor: {
            id: row.tutorId,
            name: row.tutorName,
            avatarUrl: userAvatarUrl(
              row.tutorId,
              row.tutorAvatarKey,
              row.tutorUpdatedAt,
            ),
          },
          isActive: row.isActive,
          adjustments: slotAdjustments.map(mapAdjustment),
          effectiveState:
            this.effectiveScheduleService.computeEffectiveState(
              slotAdjustments,
              today,
            ),
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
