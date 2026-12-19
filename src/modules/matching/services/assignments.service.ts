import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { studentAvatarUrl, userAvatarUrl } from '../../../common/upload/avatar.util.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  grades,
  registrationScheduleSlotSubjects,
  registrationScheduleSlots,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type { ListAssignmentsQueryDto } from '../dto/list-assignments-query.dto.js';
import type {
  AssignmentSubjectDto,
  AssignmentSummaryDto,
} from '../dto/assignment-response.dto.js';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class AssignmentsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async findAll(
    user: AuthUser,
    query: ListAssignmentsQueryDto,
  ): Promise<PaginatedResult<AssignmentSummaryDto>> {
    const conditions: SQL[] = [];
    if (user.role === 'TUTOR') {
      conditions.push(eq(studentAssignments.tutorId, user.id));
    } else if (query.tutorId) {
      conditions.push(eq(studentAssignments.tutorId, query.tutorId));
    }
    if (query.assignmentId) {
      conditions.push(eq(studentAssignments.id, query.assignmentId));
    }
    if (query.registrationId) {
      conditions.push(eq(studentAssignments.registrationId, query.registrationId));
    }
    if (query.studentId) {
      conditions.push(eq(students.id, query.studentId));
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          assignment: studentAssignments,
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          tutorId: users.id,
          tutorName: users.name,
          tutorAvatarKey: users.avatarKey,
          tutorUpdatedAt: users.updatedAt,
          gradeName: grades.name,
          levelName: educationLevels.name,
        })
        .from(studentAssignments)
        .innerJoin(
          studentRegistrations,
          eq(studentAssignments.registrationId, studentRegistrations.id),
        )
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .innerJoin(grades, eq(students.gradeId, grades.id))
        .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
        .innerJoin(users, eq(studentAssignments.tutorId, users.id))
        .where(where)
        .orderBy(desc(studentAssignments.assignedAt))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({ total: count() })
        .from(studentAssignments)
        .innerJoin(
          studentRegistrations,
          eq(studentAssignments.registrationId, studentRegistrations.id),
        )
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);
    const registrationIds = [
      ...new Set(rows.map((row) => row.assignment.registrationId)),
    ];
    const subjectRows =
      registrationIds.length === 0
        ? []
        : await this.db
            .select({
              registrationId: registrationScheduleSlots.registrationId,
              id: subjects.id,
              name: subjects.name,
            })
            .from(registrationScheduleSlots)
            .innerJoin(
              registrationScheduleSlotSubjects,
              eq(registrationScheduleSlotSubjects.slotId, registrationScheduleSlots.id),
            )
            .innerJoin(
              subjects,
              eq(registrationScheduleSlotSubjects.subjectId, subjects.id),
            )
            .where(
              inArray(registrationScheduleSlots.registrationId, registrationIds),
            )
            .orderBy(asc(subjects.name));

    const subjectsByRegistration = new Map<string, AssignmentSubjectDto[]>();
    for (const row of subjectRows) {
      const list = subjectsByRegistration.get(row.registrationId) ?? [];
      if (!list.some((subject) => subject.id === row.id)) {
        list.push({ id: row.id, name: row.name });
      }
      subjectsByRegistration.set(row.registrationId, list);
    }

    return {
      data: rows.map((row) => {
        const assignment = row.assignment;
        return {
          id: assignment.id,
          registrationId: assignment.registrationId,
          studentId: row.studentId,
          studentName: row.studentName,
          studentAvatarUrl: studentAvatarUrl(
            row.studentId,
            row.studentAvatarKey,
            row.studentUpdatedAt,
          ),
          tutorId: row.tutorId,
          tutorName: row.tutorName,
          tutorAvatarUrl: userAvatarUrl(
            row.tutorId,
            row.tutorAvatarKey,
            row.tutorUpdatedAt,
          ),
          gradeName: row.gradeName,
          levelName: row.levelName,
          subjects: subjectsByRegistration.get(assignment.registrationId) ?? [],
          assignedAt: toIso(assignment.assignedAt),
          createdAt: toIso(assignment.createdAt),
          updatedAt: toIso(assignment.updatedAt),
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
