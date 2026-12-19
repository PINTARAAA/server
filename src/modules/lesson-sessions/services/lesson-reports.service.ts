import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { studentAvatarUrl, userAvatarUrl } from '../../../common/upload/avatar.util.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  lessonSessions,
  studentAssignments,
  studentRegistrations,
  students,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type {
  MyBillingReportQueryDto,
  StudentBillingReportQueryDto,
  TutorHonorReportQueryDto,
} from '../dto/report-query.dto.js';
import type {
  MyBillingReportResponseDto,
  StudentBillingReportResponseDto,
  TutorHonorReportResponseDto,
} from '../dto/report-response.dto.js';

@Injectable()
export class LessonReportsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async getStudentBilling(
    query: StudentBillingReportQueryDto,
  ): Promise<StudentBillingReportResponseDto> {
    this.validateRange(query.from, query.to);

    const conditions: SQL[] = [
      eq(lessonSessions.status, 'COMPLETED'),
      gte(lessonSessions.sessionDate, query.from),
      lte(lessonSessions.sessionDate, query.to),
    ];
    if (query.parentId) {
      conditions.push(eq(students.parentId, query.parentId));
    }
    if (query.studentId) {
      conditions.push(eq(students.id, query.studentId));
    }
    const where = and(...conditions);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          parentId: users.id,
          parentName: users.name,
          parentAvatarKey: users.avatarKey,
          parentUpdatedAt: users.updatedAt,
          sessionCount: sql<number>`count(*)::int`,
          totalAmount: sql<number>`coalesce(sum(${lessonSessions.pricePerSession}), 0)::int`,
          totalInstitutionFee: sql<number>`coalesce(sum(${lessonSessions.pricePerSession} - ${lessonSessions.tutorFee}), 0)::int`,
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
        .innerJoin(users, eq(students.parentId, users.id))
        .where(where)
        .groupBy(
          students.id,
          students.name,
          students.avatarKey,
          students.updatedAt,
          users.id,
          users.name,
          users.avatarKey,
          users.updatedAt,
        )
        .orderBy(asc(students.name), asc(students.id))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({
          total: sql<number>`count(distinct ${students.id})::int`,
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
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);

    return {
      from: query.from,
      to: query.to,
      data: rows.map((row) => ({
        studentId: row.studentId,
        studentName: row.studentName,
        studentAvatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        parentId: row.parentId,
        parentName: row.parentName,
        parentAvatarUrl: userAvatarUrl(
          row.parentId,
          row.parentAvatarKey,
          row.parentUpdatedAt,
        ),
        sessionCount: Number(row.sessionCount ?? 0),
        totalAmount: Number(row.totalAmount ?? 0),
        totalInstitutionFee: Number(row.totalInstitutionFee ?? 0),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getMyBilling(
    user: AuthUser,
    query: MyBillingReportQueryDto,
  ): Promise<MyBillingReportResponseDto> {
    this.validateRange(query.from, query.to);

    if (query.studentId) {
      const [child] = await this.db
        .select({ id: students.id })
        .from(students)
        .where(
          and(
            eq(students.id, query.studentId),
            eq(students.parentId, user.id),
          ),
        )
        .limit(1);
      if (!child) {
        throw new NotFoundException('Siswa tidak ditemukan');
      }
    }

    const conditions: SQL[] = [
      eq(lessonSessions.status, 'COMPLETED'),
      gte(lessonSessions.sessionDate, query.from),
      lte(lessonSessions.sessionDate, query.to),
      eq(students.parentId, user.id),
    ];
    if (query.studentId) {
      conditions.push(eq(students.id, query.studentId));
    }
    const where = and(...conditions);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          parentId: users.id,
          parentName: users.name,
          parentAvatarKey: users.avatarKey,
          parentUpdatedAt: users.updatedAt,
          sessionCount: sql<number>`count(*)::int`,
          totalAmount: sql<number>`coalesce(sum(${lessonSessions.pricePerSession}), 0)::int`,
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
        .innerJoin(users, eq(students.parentId, users.id))
        .where(where)
        .groupBy(
          students.id,
          students.name,
          students.avatarKey,
          students.updatedAt,
          users.id,
          users.name,
          users.avatarKey,
          users.updatedAt,
        )
        .orderBy(asc(students.name), asc(students.id))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({
          total: sql<number>`count(distinct ${students.id})::int`,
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
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);

    return {
      from: query.from,
      to: query.to,
      data: rows.map((row) => ({
        studentId: row.studentId,
        studentName: row.studentName,
        studentAvatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        parentId: row.parentId,
        parentName: row.parentName,
        parentAvatarUrl: userAvatarUrl(
          row.parentId,
          row.parentAvatarKey,
          row.parentUpdatedAt,
        ),
        sessionCount: Number(row.sessionCount ?? 0),
        totalAmount: Number(row.totalAmount ?? 0),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getTutorHonor(
    user: AuthUser,
    query: TutorHonorReportQueryDto,
  ): Promise<TutorHonorReportResponseDto> {
    this.validateRange(query.from, query.to);

    const conditions: SQL[] = [
      eq(lessonSessions.status, 'COMPLETED'),
      gte(lessonSessions.sessionDate, query.from),
      lte(lessonSessions.sessionDate, query.to),
    ];

    if (user.role === 'TUTOR') {
      if (query.tutorId && query.tutorId !== user.id) {
        throw new ForbiddenException('Anda hanya dapat melihat honor sendiri');
      }
      conditions.push(eq(studentAssignments.tutorId, user.id));
    } else if (query.tutorId) {
      conditions.push(eq(studentAssignments.tutorId, query.tutorId));
    }

    const where = and(...conditions);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          tutorId: users.id,
          tutorName: users.name,
          tutorAvatarKey: users.avatarKey,
          tutorUpdatedAt: users.updatedAt,
          sessionCount: sql<number>`count(*)::int`,
          totalTutorFee: sql<number>`coalesce(sum(${lessonSessions.tutorFee}), 0)::int`,
        })
        .from(lessonSessions)
        .innerJoin(
          studentAssignments,
          eq(lessonSessions.assignmentId, studentAssignments.id),
        )
        .innerJoin(users, eq(studentAssignments.tutorId, users.id))
        .where(where)
        .groupBy(users.id, users.name, users.avatarKey, users.updatedAt)
        .orderBy(asc(users.name), asc(users.id))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({
          total: sql<number>`count(distinct ${users.id})::int`,
        })
        .from(lessonSessions)
        .innerJoin(
          studentAssignments,
          eq(lessonSessions.assignmentId, studentAssignments.id),
        )
        .innerJoin(users, eq(studentAssignments.tutorId, users.id))
        .where(where),
    ]);

    const total = Number(totalRow?.total ?? 0);

    return {
      from: query.from,
      to: query.to,
      data: rows.map((row) => ({
        tutorId: row.tutorId,
        tutorName: row.tutorName,
        tutorAvatarUrl: userAvatarUrl(
          row.tutorId,
          row.tutorAvatarKey,
          row.tutorUpdatedAt,
        ),
        sessionCount: Number(row.sessionCount ?? 0),
        totalTutorFee: Number(row.totalTutorFee ?? 0),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  private validateRange(from: string, to: string): void {
    if (from > to) {
      throw new BadRequestException('from tidak boleh setelah to');
    }
  }
}
