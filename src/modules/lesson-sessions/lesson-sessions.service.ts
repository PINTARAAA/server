import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, desc, eq, gte, inArray, lte, ne, notInArray, type SQL } from 'drizzle-orm';
import { isPgErrorCode } from '../../common/database/pg-error.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../common/interfaces/paginated-result.interface.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  educationLevelTariffs,
  grades,
  lessonSessionSubjects,
  lessonSessions,
  registrationScheduleSlotSubjects,
  registrationScheduleSlots,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  users,
} from '../../infrastructure/database/schema/index.js';
import type { CreateSessionDto } from './dto/create-session.dto.js';
import type { ListSessionsQueryDto } from './dto/list-sessions-query.dto.js';
import type { UpdateSessionAttendanceDto } from './dto/update-session-attendance.dto.js';
import type { UpdateSessionScheduleDto } from './dto/update-session-schedule.dto.js';
import type {
  LessonSessionDto,
  LessonSessionSubjectDto,
} from './dto/session-response.dto.js';
import {
  DEFAULT_SESSION_DURATION_MINUTES,
  normalizeTime,
  timesOverlap,
  todayDateOnly,
} from './session-schedule.util.js';

type DbReader = Pick<DrizzleDB, 'select'>;

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function formatDateOnly(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function formatTime(value: string): string {
  return value.slice(0, 5);
}

function toNullableNumber(value: string | number | null): number | null {
  if (value === null) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

type SessionContext = {
  session: typeof lessonSessions.$inferSelect;
  assignment: typeof studentAssignments.$inferSelect;
  registration: typeof studentRegistrations.$inferSelect;
  student: typeof students.$inferSelect;
  grade: typeof grades.$inferSelect;
  level: typeof educationLevels.$inferSelect;
  tutorId: string;
  tutorName: string;
};

@Injectable()
export class LessonSessionsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async createSession(
    user: AuthUser,
    assignmentId: string,
    dto: CreateSessionDto,
  ): Promise<LessonSessionDto> {
    const [assignment] = await this.db
      .select({
        id: studentAssignments.id,
        tutorId: studentAssignments.tutorId,
        registrationId: studentAssignments.registrationId,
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

    const sessionId = await this.db.transaction(async (tx) => {
      await this.validateSubjectsForRegistration(
        tx,
        assignment.registrationId,
        dto.subjectIds,
      );
      await this.ensureNoConflict(
        tx,
        assignment.registrationId,
        dto.sessionDate,
        dto.startTime,
      );

      const now = new Date();
      try {
        const [created] = await tx
          .insert(lessonSessions)
          .values({
            assignmentId,
            sessionDate: dto.sessionDate,
            startTime: dto.startTime,
            status: 'SCHEDULED',
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: lessonSessions.id });

        if (!created) {
          throw new BadRequestException('Gagal membuat sesi les');
        }

        await tx.insert(lessonSessionSubjects).values(
          dto.subjectIds.map((subjectId) => ({
            lessonSessionId: created.id,
            subjectId,
          })),
        );
        return created.id;
      } catch (error) {
        if (isPgErrorCode(error, '23505')) {
          throw new ConflictException(
            'Jadwal sesi bentrok dengan sesi lain siswa pada tanggal dan jam yang sama',
          );
        }
        if (isPgErrorCode(error, '23514')) {
          throw new BadRequestException('Data sesi les tidak valid');
        }
        throw error;
      }
    });

    return this.loadDetail(sessionId);
  }

  async findAll(
    user: AuthUser,
    query: ListSessionsQueryDto,
  ): Promise<PaginatedResult<LessonSessionDto>> {
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
      throw new BadRequestException('dateFrom tidak boleh setelah dateTo');
    }

    const conditions: SQL[] = [];
    if (user.role === 'TUTOR') {
      conditions.push(eq(studentAssignments.tutorId, user.id));
    } else if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    }
    if (query.assignmentId) {
      conditions.push(eq(lessonSessions.assignmentId, query.assignmentId));
    }
    if (query.status) {
      conditions.push(eq(lessonSessions.status, query.status));
    }
    if (query.dateFrom) {
      conditions.push(gte(lessonSessions.sessionDate, query.dateFrom));
    }
    if (query.dateTo) {
      conditions.push(lte(lessonSessions.sessionDate, query.dateTo));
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
          session: lessonSessions,
          studentId: students.id,
          studentName: students.name,
          tutorId: users.id,
          tutorName: users.name,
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
        .innerJoin(users, eq(studentAssignments.tutorId, users.id))
        .where(where)
        .orderBy(
          desc(lessonSessions.sessionDate),
          desc(lessonSessions.startTime),
        )
        .limit(limit)
        .offset((page - 1) * limit),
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

    const total = Number(totalRow?.total ?? 0);
    const subjectMap = await this.loadSubjectsBySession(
      this.db,
      rows.map((row) => row.session.id),
    );

    return {
      data: rows.map((row) =>
        this.mapSession(
          row.session,
          { id: row.studentId, name: row.studentName },
          { id: row.tutorId, name: row.tutorName },
          subjectMap.get(row.session.id) ?? [],
        ),
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(user: AuthUser, id: string): Promise<LessonSessionDto> {
    const context = await this.getSessionContext(this.db, id);
    this.ensureViewAccess(user, context);
    const subjectMap = await this.loadSubjectsBySession(this.db, [id]);
    return this.mapSession(
      context.session,
      context.student,
      { id: context.tutorId, name: context.tutorName },
      subjectMap.get(id) ?? [],
    );
  }

  async updateSchedule(
    user: AuthUser,
    id: string,
    dto: UpdateSessionScheduleDto,
  ): Promise<LessonSessionDto> {
    if (
      dto.sessionDate === undefined &&
      dto.startTime === undefined &&
      dto.subjectIds === undefined
    ) {
      throw new BadRequestException('Minimal satu field harus diisi');
    }

    await this.db.transaction(async (tx) => {
      const context = await this.getSessionContext(tx, id);
      this.ensureMutateAccess(user, context);

      if (context.session.status !== 'SCHEDULED') {
        throw new ConflictException(
          'Hanya sesi berstatus SCHEDULED yang dapat dijadwalkan ulang',
        );
      }

      const finalDate =
        dto.sessionDate ??
        formatDateOnly(context.session.sessionDate as unknown as string | Date);
      const finalTime = dto.startTime ?? formatTime(context.session.startTime);

      if (dto.subjectIds !== undefined) {
        await this.validateSubjectsForRegistration(
          tx,
          context.assignment.registrationId,
          dto.subjectIds,
        );
      }

      await this.ensureNoConflict(
        tx,
        context.assignment.registrationId,
        finalDate,
        finalTime,
        id,
      );

      try {
        await tx
          .update(lessonSessions)
          .set({
            sessionDate: finalDate,
            startTime: finalTime,
            updatedAt: new Date(),
          })
          .where(eq(lessonSessions.id, id));

        if (dto.subjectIds !== undefined) {
          await tx
            .delete(lessonSessionSubjects)
            .where(eq(lessonSessionSubjects.lessonSessionId, id));
          await tx.insert(lessonSessionSubjects).values(
            dto.subjectIds.map((subjectId) => ({
              lessonSessionId: id,
              subjectId,
            })),
          );
        }
      } catch (error) {
        if (isPgErrorCode(error, '23505')) {
          throw new ConflictException(
            'Jadwal sesi bentrok dengan sesi lain siswa pada tanggal dan jam yang sama',
          );
        }
        if (isPgErrorCode(error, '23514')) {
          throw new BadRequestException('Data sesi les tidak valid');
        }
        throw error;
      }
    });

    return this.loadDetail(id);
  }

  async updateAttendance(
    user: AuthUser,
    id: string,
    dto: UpdateSessionAttendanceDto,
  ): Promise<LessonSessionDto> {
    await this.db.transaction(async (tx) => {
      const context = await this.getSessionContext(tx, id);
      this.ensureMutateAccess(user, context);

      if (
        user.role === 'TUTOR' &&
        context.session.status !== 'SCHEDULED'
      ) {
        throw new ConflictException(
          'Tutor tidak dapat mengubah sesi yang sudah terminal',
        );
      }

      if (context.session.status === dto.status) {
        return;
      }

      const sessionDate = formatDateOnly(
        context.session.sessionDate as unknown as string | Date,
      );
      if (dto.status !== 'CANCELLED' && sessionDate > todayDateOnly()) {
        throw new ConflictException(
          'Sesi belum dapat dicatat sebelum tanggal sesi berlangsung',
        );
      }

      const now = new Date();

      if (dto.status === 'COMPLETED') {
        const [tariff] = await tx
          .select()
          .from(educationLevelTariffs)
          .where(
            and(
              eq(educationLevelTariffs.levelId, context.level.id),
              lte(educationLevelTariffs.effectiveFrom, sessionDate),
            ),
          )
          .orderBy(desc(educationLevelTariffs.effectiveFrom))
          .limit(1);

        if (!tariff) {
          throw new ConflictException(
            'Tarif untuk tanggal sesi tersebut tidak ditemukan',
          );
        }

        await tx
          .update(lessonSessions)
          .set({
            status: 'COMPLETED',
            tariffId: tariff.id,
            pricePerSession: tariff.pricePerSession,
            tutorFee: tariff.tutorFee,
            sessionDurationMinutes: tariff.sessionDurationMinutes,
            recordedBy: user.id,
            recordedAt: now,
            updatedAt: now,
          })
          .where(eq(lessonSessions.id, id));
      } else {
        await tx
          .update(lessonSessions)
          .set({
            status: dto.status,
            tariffId: null,
            pricePerSession: null,
            tutorFee: null,
            sessionDurationMinutes: null,
            recordedBy: user.id,
            recordedAt: now,
            updatedAt: now,
          })
          .where(eq(lessonSessions.id, id));
      }
    });

    return this.loadDetail(id);
  }

  private ensureViewAccess(user: AuthUser, context: SessionContext): void {
    if (user.role === 'ADMIN') {
      return;
    }
    if (user.role === 'TUTOR') {
      if (context.assignment.tutorId !== user.id) {
        throw new ForbiddenException('Sesi les bukan milik Anda');
      }
      return;
    }
    if (user.role === 'PARENT') {
      if (context.student.parentId !== user.id) {
        throw new ForbiddenException('Sesi les bukan milik anak Anda');
      }
      return;
    }
    throw new ForbiddenException();
  }

  private ensureMutateAccess(user: AuthUser, context: SessionContext): void {
    if (user.role === 'ADMIN') {
      return;
    }
    if (user.role === 'TUTOR' && context.assignment.tutorId === user.id) {
      return;
    }
    throw new ForbiddenException('Anda tidak memiliki akses ke sesi les ini');
  }

  private async getSessionContext(
    db: DbReader,
    id: string,
  ): Promise<SessionContext> {
    const [row] = await db
      .select({
        session: lessonSessions,
        assignment: studentAssignments,
        registration: studentRegistrations,
        student: students,
        grade: grades,
        level: educationLevels,
        tutorId: users.id,
        tutorName: users.name,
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
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(studentAssignments.tutorId, users.id))
      .where(eq(lessonSessions.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Sesi les tidak ditemukan');
    }
    return row;
  }

  private async validateSubjectsForRegistration(
    db: DbReader,
    registrationId: string,
    subjectIds: string[],
  ): Promise<void> {
    if (subjectIds.length === 0) {
      throw new BadRequestException('Minimal satu mata pelajaran harus diisi');
    }

    const rows = await db
      .select({ subjectId: registrationScheduleSlotSubjects.subjectId })
      .from(registrationScheduleSlotSubjects)
      .innerJoin(
        registrationScheduleSlots,
        eq(registrationScheduleSlotSubjects.slotId, registrationScheduleSlots.id),
      )
      .where(
        and(
          eq(registrationScheduleSlots.registrationId, registrationId),
          inArray(registrationScheduleSlotSubjects.subjectId, subjectIds),
        ),
      );

    const found = new Set(rows.map((row) => row.subjectId));
    const missing = subjectIds.filter((subjectId) => !found.has(subjectId));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Mata pelajaran tidak termasuk pendaftaran: ${missing.join(', ')}`,
      );
    }
  }

  private async ensureNoConflict(
    db: DbReader,
    registrationId: string,
    sessionDate: string,
    startTime: string,
    excludeSessionId?: string,
  ): Promise<void> {
    const conditions: SQL[] = [
      eq(studentAssignments.registrationId, registrationId),
      eq(lessonSessions.sessionDate, sessionDate),
      notInArray(lessonSessions.status, ['CANCELLED', 'ABSENT']),
    ];
    if (excludeSessionId) {
      conditions.push(ne(lessonSessions.id, excludeSessionId));
    }

    const rows = await db
      .select({
        id: lessonSessions.id,
        startTime: lessonSessions.startTime,
        sessionDurationMinutes: lessonSessions.sessionDurationMinutes,
      })
      .from(lessonSessions)
      .innerJoin(
        studentAssignments,
        eq(lessonSessions.assignmentId, studentAssignments.id),
      )
      .where(and(...conditions));

    const candidateStart = normalizeTime(startTime);
    const conflict = rows.find((row) =>
      timesOverlap(
        candidateStart,
        DEFAULT_SESSION_DURATION_MINUTES,
        row.startTime,
        row.sessionDurationMinutes ?? DEFAULT_SESSION_DURATION_MINUTES,
      ),
    );

    if (conflict) {
      throw new ConflictException(
        'Jadwal sesi bentrok dengan sesi lain siswa pada tanggal dan jam yang sama',
      );
    }
  }

  private async loadSubjectsBySession(
    db: DbReader,
    sessionIds: string[],
  ): Promise<Map<string, LessonSessionSubjectDto[]>> {
    const map = new Map<string, LessonSessionSubjectDto[]>();
    if (sessionIds.length === 0) {
      return map;
    }

    const rows = await db
      .select({
        sessionId: lessonSessionSubjects.lessonSessionId,
        id: subjects.id,
        name: subjects.name,
      })
      .from(lessonSessionSubjects)
      .innerJoin(subjects, eq(lessonSessionSubjects.subjectId, subjects.id))
      .where(inArray(lessonSessionSubjects.lessonSessionId, sessionIds))
      .orderBy(asc(subjects.name));

    for (const row of rows) {
      const list = map.get(row.sessionId) ?? [];
      list.push({ id: row.id, name: row.name });
      map.set(row.sessionId, list);
    }
    return map;
  }

  private async loadDetail(id: string): Promise<LessonSessionDto> {
    const context = await this.getSessionContext(this.db, id);
    const subjectMap = await this.loadSubjectsBySession(this.db, [id]);
    return this.mapSession(
      context.session,
      context.student,
      { id: context.tutorId, name: context.tutorName },
      subjectMap.get(id) ?? [],
    );
  }

  private mapSession(
    session: typeof lessonSessions.$inferSelect,
    student: { id: string; name: string },
    tutor: { id: string; name: string },
    subjects: LessonSessionSubjectDto[],
  ): LessonSessionDto {
    const pricePerSession = toNullableNumber(session.pricePerSession);
    const tutorFee = toNullableNumber(session.tutorFee);
    const isCompleted = session.status === 'COMPLETED';

    return {
      id: session.id,
      assignmentId: session.assignmentId,
      scheduleSlotId: session.scheduleSlotId ?? null,
      studentId: student.id,
      studentName: student.name,
      tutorId: tutor.id,
      tutorName: tutor.name,
      sessionDate: formatDateOnly(session.sessionDate as unknown as string | Date),
      startTime: formatTime(session.startTime),
      status: session.status,
      subjects,
      recordedBy: session.recordedBy ?? null,
      recordedAt: session.recordedAt ? toIso(session.recordedAt) : null,
      tariffId: session.tariffId ?? null,
      pricePerSession,
      tutorFee,
      institutionFee:
        isCompleted && pricePerSession !== null && tutorFee !== null
          ? pricePerSession - tutorFee
          : null,
      sessionDurationMinutes: toNullableNumber(session.sessionDurationMinutes),
      createdAt: toIso(session.createdAt),
      updatedAt: toIso(session.updatedAt),
    };
  }
}
