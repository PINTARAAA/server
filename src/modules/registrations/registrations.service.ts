import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  eq,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../common/interfaces/paginated-result.interface.js';
import {
  buildSearchCondition,
  resolveOrderBy,
} from '../../common/query/list-query.js';
import {
  studentAvatarUrl,
  userAvatarUrl,
} from '../../common/upload/avatar.util.js';
import {
  computeWorkflowStatus,
  ensureActiveParent,
  formatTime,
  getGradeWithLevel,
  loadRegistrationSlotInputs,
  prepareSlots,
  resolveDurationMinutes,
  validateSlotsSubjectsForLevel,
  type DbReader,
  type PreparedSlot,
} from '../../common/registrations/registration.helpers.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  grades,
  lessonScheduleSlots,
  lessonSchedules,
  registrationScheduleSlotSubjects,
  registrationScheduleSlots,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  tutorOffers,
  users,
} from '../../infrastructure/database/schema/index.js';
import type { CreateRegistrationDto } from './dto/create-registration.dto.js';
import type {
  ListRegistrationsQueryDto,
  RegistrationWorkflowStatus,
} from './dto/list-registrations-query.dto.js';
import type { RejectRegistrationDto } from './dto/reject-registration.dto.js';
import type {
  RegistrationDetailDto,
  RegistrationSummaryDto,
} from './dto/registration-response.dto.js';
import type { UpdateRegistrationDto } from './dto/update-registration.dto.js';

type RegistrationContext = {
  registration: typeof studentRegistrations.$inferSelect;
  student: typeof students.$inferSelect;
  grade: typeof grades.$inferSelect;
  level: typeof educationLevels.$inferSelect;
  parent: typeof users.$inferSelect;
};

type SubjectDto = { id: string; code: string; name: string };

type ScheduleSlotRow = {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subjects: SubjectDto[];
  tutor: { id: string; name: string; avatarUrl: string | null } | null;
};

function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

function formatDateOnly(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function toNumber(value: string | number): number {
  return Number(value);
}

@Injectable()
export class RegistrationsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async create(
    user: AuthUser,
    dto: CreateRegistrationDto,
  ): Promise<RegistrationDetailDto> {
    const hasStudentId = dto.studentId != null;
    const hasStudent = dto.student != null;
    if (hasStudentId === hasStudent) {
      throw new BadRequestException(
        'Isi tepat salah satu dari studentId atau student',
      );
    }

    const isAdmin = user.role === 'ADMIN';
    if (isAdmin && !dto.studentId && !dto.parentId) {
      throw new BadRequestException('parentId wajib diisi untuk Admin');
    }

    const registrationId = await this.db.transaction(async (tx) => {
      const now = new Date();
      let studentId: string | null = null;
      let levelId: string;
      let parentId: string;
      let newStudent: CreateRegistrationDto['student'] | null = null;

      if (dto.studentId) {
        const [studentContext] = await tx
          .select({
            student: students,
            grade: grades,
            level: educationLevels,
          })
          .from(students)
          .innerJoin(grades, eq(students.gradeId, grades.id))
          .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
          .where(eq(students.id, dto.studentId))
          .limit(1);

        if (!studentContext) {
          throw new NotFoundException('Siswa tidak ditemukan');
        }
        if (!isAdmin && studentContext.student.parentId !== user.id) {
          throw new NotFoundException('Siswa tidak ditemukan');
        }
        if (
          isAdmin &&
          dto.parentId &&
          dto.parentId !== studentContext.student.parentId
        ) {
          throw new BadRequestException(
            'parentId tidak cocok dengan wali murid siswa',
          );
        }
        studentId = studentContext.student.id;
        levelId = studentContext.level.id;
        parentId = studentContext.student.parentId;
      } else {
        parentId = isAdmin ? dto.parentId! : user.id;
        if (isAdmin) {
          await ensureActiveParent(tx, parentId);
        }
        const { level } = await getGradeWithLevel(tx, dto.student!.gradeId);
        levelId = level.id;
        newStudent = dto.student!;
      }

      const durationMinutes = await resolveDurationMinutes(tx, levelId);
      const slots = prepareSlots(dto.scheduleSlots, durationMinutes);
      await validateSlotsSubjectsForLevel(tx, slots, levelId);

      if (!studentId && newStudent) {
        const [student] = await tx
          .insert(students)
          .values({
            parentId,
            name: newStudent.name,
            gender: newStudent.gender,
            birthDate: newStudent.birthDate,
            schoolName: newStudent.schoolName,
            gradeId: newStudent.gradeId,
            address: newStudent.address,
            latitude: String(newStudent.latitude),
            longitude: String(newStudent.longitude),
            identityNotes: newStudent.identityNotes ?? null,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: students.id });
        if (!student) {
          throw new BadRequestException('Gagal membuat data siswa');
        }
        studentId = student.id;
      }
      if (!studentId) {
        throw new BadRequestException('Siswa tidak ditemukan');
      }

      const [registration] = await tx
        .insert(studentRegistrations)
        .values({
          studentId,
          status: isAdmin ? 'VERIFIED' : 'PENDING',
          sessionsPerWeek: slots.length,
          reviewedBy: isAdmin ? user.id : null,
          reviewedAt: isAdmin ? now : null,
          submittedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: studentRegistrations.id });

      if (!registration) {
        throw new BadRequestException('Gagal membuat pendaftaran');
      }

      await this.insertSlots(tx, registration.id, slots, now);

      return registration.id;
    });

    return this.loadDetail(registrationId);
  }

  async findAll(
    user: AuthUser,
    query: ListRegistrationsQueryDto,
  ): Promise<PaginatedResult<RegistrationSummaryDto>> {
    const totalSlotsSql = sql<number>`(
      select count(*)::int
      from ${registrationScheduleSlots}
      where ${registrationScheduleSlots.registrationId} = ${studentRegistrations.id}
    )`;
    const plottedSlotsSql = sql<number>`(
      select count(distinct ${lessonScheduleSlots.registrationSlotId})::int
      from ${lessonScheduleSlots}
      inner join ${lessonSchedules}
        on ${lessonSchedules.id} = ${lessonScheduleSlots.scheduleId}
      inner join ${studentAssignments}
        on ${studentAssignments.id} = ${lessonSchedules.assignmentId}
      where ${studentAssignments.registrationId} = ${studentRegistrations.id}
        and ${lessonScheduleSlots.isActive} = true
        and ${lessonSchedules.isActive} = true
    )`;
    const workflowStatusSql = sql<RegistrationWorkflowStatus>`case
      when ${studentRegistrations.status} = 'PENDING' then 'PENDING_VERIFICATION'
      when ${studentRegistrations.status} = 'REJECTED' then 'REJECTED'
      when ${totalSlotsSql} > 0 and ${plottedSlotsSql} >= ${totalSlotsSql} then 'COMPLETED'
      else 'TUTOR_OFFERING'
    end`;

    const conditions: SQL[] = [];
    if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    }
    if (query.status) {
      conditions.push(eq(studentRegistrations.status, query.status));
    }
    if (query.workflowStatus) {
      conditions.push(sql`${workflowStatusSql} = ${query.workflowStatus}`);
    }
    if (query.gradeId) {
      conditions.push(eq(students.gradeId, query.gradeId));
    }

    const searchCondition = buildSearchCondition(query.search, [students.name]);
    if (searchCondition) {
      conditions.push(searchCondition);
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const orderBy = resolveOrderBy(query.sortBy, query.sortOrder, {
      allowed: {
        createdAt: studentRegistrations.createdAt,
        submittedAt: studentRegistrations.submittedAt,
        updatedAt: studentRegistrations.updatedAt,
        status: studentRegistrations.status,
      },
      default: { column: studentRegistrations.createdAt, direction: 'desc' },
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const rowsQuery = this.db
      .select({
        id: studentRegistrations.id,
        status: studentRegistrations.status,
        workflowStatus: workflowStatusSql,
        sessionsPerWeek: studentRegistrations.sessionsPerWeek,
        studentId: students.id,
        studentName: students.name,
        studentAvatarKey: students.avatarKey,
        studentUpdatedAt: students.updatedAt,
        gradeId: grades.id,
        gradeName: grades.name,
        levelId: educationLevels.id,
        levelCode: educationLevels.code,
        levelName: educationLevels.name,
        parentId: users.id,
        parentName: users.name,
        parentAvatarKey: users.avatarKey,
        parentUpdatedAt: users.updatedAt,
        submittedAt: studentRegistrations.submittedAt,
        reviewedAt: studentRegistrations.reviewedAt,
        createdAt: studentRegistrations.createdAt,
        updatedAt: studentRegistrations.updatedAt,
      })
      .from(studentRegistrations)
      .innerJoin(students, eq(studentRegistrations.studentId, students.id))
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(students.parentId, users.id))
      .where(where)
      .orderBy(orderBy)
      .limit(limit)
      .offset((page - 1) * limit);

    const countQuery = this.db
      .select({ total: count() })
      .from(studentRegistrations)
      .innerJoin(students, eq(studentRegistrations.studentId, students.id))
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(students.parentId, users.id))
      .where(where);

    const [rows, [totalRow]] = await Promise.all([rowsQuery, countQuery]);
    const total = Number(totalRow?.total ?? 0);

    return {
      data: rows.map((row) => ({
        id: row.id,
        status: row.status,
        workflowStatus: row.workflowStatus,
        sessionsPerWeek: Number(row.sessionsPerWeek),
        studentId: row.studentId,
        studentName: row.studentName,
        studentAvatarUrl: studentAvatarUrl(
          row.studentId,
          row.studentAvatarKey,
          row.studentUpdatedAt,
        ),
        gradeId: row.gradeId,
        gradeName: row.gradeName,
        levelId: row.levelId,
        levelCode: row.levelCode,
        levelName: row.levelName,
        parentId: row.parentId,
        parentName: row.parentName,
        parentAvatarUrl: userAvatarUrl(
          row.parentId,
          row.parentAvatarKey,
          row.parentUpdatedAt,
        ),
        submittedAt: toIso(row.submittedAt),
        reviewedAt: row.reviewedAt ? toIso(row.reviewedAt) : null,
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(user: AuthUser, id: string): Promise<RegistrationDetailDto> {
    const detail = await this.loadDetail(id);
    this.ensureOwnership(user, detail.student.parentId);
    return detail;
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateRegistrationDto,
  ): Promise<RegistrationDetailDto> {
    await this.db.transaction(async (tx) => {
      const context = await this.getRegistrationStudentContext(tx, id);
      this.ensureOwnership(user, context.student.parentId);

      if (
        user.role === 'PARENT' &&
        !['PENDING', 'REJECTED'].includes(context.registration.status)
      ) {
        throw new ConflictException(
          'Pendaftaran yang sudah diverifikasi tidak dapat diubah',
        );
      }

      if (dto.scheduleSlots == null) {
        return;
      }

      const durationMinutes = await resolveDurationMinutes(tx, context.level.id);
      const preparedSlots = prepareSlots(dto.scheduleSlots, durationMinutes);
      await validateSlotsSubjectsForLevel(tx, preparedSlots, context.level.id);

      await this.ensureSlotsNotReferenced(tx, id);

      const now = new Date();
      await tx
        .update(studentRegistrations)
        .set({
          sessionsPerWeek: preparedSlots.length,
          updatedAt: now,
        })
        .where(eq(studentRegistrations.id, id));

      await tx
        .delete(registrationScheduleSlots)
        .where(eq(registrationScheduleSlots.registrationId, id));
      await this.insertSlots(tx, id, preparedSlots, now);
    });

    return this.loadDetail(id);
  }

  async resubmit(user: AuthUser, id: string): Promise<RegistrationDetailDto> {
    await this.db.transaction(async (tx) => {
      const context = await this.getRegistrationStudentContext(tx, id);
      this.ensureOwnership(user, context.student.parentId);

      if (context.registration.status !== 'REJECTED') {
        throw new ConflictException(
          'Hanya pendaftaran yang ditolak yang dapat diajukan ulang',
        );
      }

      const slotInputs = await loadRegistrationSlotInputs(tx, id);
      const durationMinutes = await resolveDurationMinutes(tx, context.level.id);
      const preparedSlots = prepareSlots(slotInputs, durationMinutes);
      await validateSlotsSubjectsForLevel(tx, preparedSlots, context.level.id);

      const now = new Date();
      const existingSlots = await tx
        .select({
          id: registrationScheduleSlots.id,
          dayOfWeek: registrationScheduleSlots.dayOfWeek,
          startTime: registrationScheduleSlots.startTime,
        })
        .from(registrationScheduleSlots)
        .where(eq(registrationScheduleSlots.registrationId, id));
      for (const slot of existingSlots) {
        const match = preparedSlots.find(
          (candidate) =>
            candidate.dayOfWeek === Number(slot.dayOfWeek) &&
            candidate.startTime === formatTime(slot.startTime),
        );
        if (match) {
          await tx
            .update(registrationScheduleSlots)
            .set({ endTime: match.endTime, updatedAt: now })
            .where(eq(registrationScheduleSlots.id, slot.id));
        }
      }

      await tx
        .update(studentRegistrations)
        .set({
          status: 'PENDING',
          sessionsPerWeek: preparedSlots.length,
          rejectionReason: null,
          reviewedBy: null,
          reviewedAt: null,
          submittedAt: now,
          updatedAt: now,
        })
        .where(eq(studentRegistrations.id, id));
    });

    return this.loadDetail(id);
  }

  async verify(user: AuthUser, id: string): Promise<RegistrationDetailDto> {
    await this.db.transaction(async (tx) => {
      const context = await this.getRegistrationStudentContext(tx, id);

      if (context.registration.status !== 'PENDING') {
        throw new ConflictException(
          'Hanya pendaftaran dengan status PENDING yang dapat diverifikasi',
        );
      }

      const now = new Date();
      await tx
        .update(studentRegistrations)
        .set({
          status: 'VERIFIED',
          reviewedBy: user.id,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(studentRegistrations.id, id));
    });

    return this.loadDetail(id);
  }

  async reject(
    user: AuthUser,
    id: string,
    dto: RejectRegistrationDto,
  ): Promise<RegistrationDetailDto> {
    const reason = dto.reason.trim();
    if (reason.length < 1 || reason.length > 1000) {
      throw new BadRequestException(
        'Alasan penolakan wajib diisi 1-1000 karakter',
      );
    }

    await this.db.transaction(async (tx) => {
      const context = await this.getRegistrationStudentContext(tx, id);

      if (context.registration.status !== 'PENDING') {
        throw new ConflictException(
          'Hanya pendaftaran dengan status PENDING yang dapat ditolak',
        );
      }

      const now = new Date();
      await tx
        .update(studentRegistrations)
        .set({
          status: 'REJECTED',
          rejectionReason: reason,
          reviewedBy: user.id,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(studentRegistrations.id, id));
    });

    return this.loadDetail(id);
  }

  private async ensureSlotsNotReferenced(
    db: DbReader,
    registrationId: string,
  ): Promise<void> {
    const [offer] = await db
      .select({ id: tutorOffers.id })
      .from(tutorOffers)
      .innerJoin(
        registrationScheduleSlots,
        eq(tutorOffers.registrationSlotId, registrationScheduleSlots.id),
      )
      .where(eq(registrationScheduleSlots.registrationId, registrationId))
      .limit(1);
    if (offer) {
      throw new ConflictException(
        'Jadwal pendaftaran sudah memiliki tawaran tutor dan tidak dapat diubah',
      );
    }

    const [scheduleSlot] = await db
      .select({ id: lessonScheduleSlots.id })
      .from(lessonScheduleSlots)
      .innerJoin(
        registrationScheduleSlots,
        eq(lessonScheduleSlots.registrationSlotId, registrationScheduleSlots.id),
      )
      .where(eq(registrationScheduleSlots.registrationId, registrationId))
      .limit(1);
    if (scheduleSlot) {
      throw new ConflictException(
        'Jadwal pendaftaran sudah aktif dan tidak dapat diubah',
      );
    }
  }

  private async insertSlots(
    tx: Pick<DrizzleDB, 'insert'>,
    registrationId: string,
    slots: PreparedSlot[],
    now: Date,
  ): Promise<void> {
    for (const slot of slots) {
      const [created] = await tx
        .insert(registrationScheduleSlots)
        .values({
          registrationId,
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: registrationScheduleSlots.id });
      if (!created) {
        throw new BadRequestException('Gagal membuat slot jadwal');
      }
      await tx.insert(registrationScheduleSlotSubjects).values(
        slot.subjectIds.map((subjectId) => ({
          slotId: created.id,
          subjectId,
        })),
      );
    }
  }

  private ensureOwnership(user: AuthUser, parentId: string): void {
    if (user.role === 'PARENT' && parentId !== user.id) {
      throw new NotFoundException('Pendaftaran tidak ditemukan');
    }
  }

  private async getRegistrationStudentContext(
    db: DbReader,
    id: string,
  ): Promise<Omit<RegistrationContext, 'parent'>> {
    const [row] = await db
      .select({
        registration: studentRegistrations,
        student: students,
        grade: grades,
        level: educationLevels,
      })
      .from(studentRegistrations)
      .innerJoin(students, eq(studentRegistrations.studentId, students.id))
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .where(eq(studentRegistrations.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Pendaftaran tidak ditemukan');
    }
    return row;
  }

  private async loadDetail(id: string): Promise<RegistrationDetailDto> {
    const [contextRows, slotRows, subjectRows, tutorRows] = await Promise.all([
      this.db
        .select({
          registration: studentRegistrations,
          student: students,
          grade: grades,
          level: educationLevels,
          parent: users,
        })
        .from(studentRegistrations)
        .innerJoin(students, eq(studentRegistrations.studentId, students.id))
        .innerJoin(grades, eq(students.gradeId, grades.id))
        .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
        .innerJoin(users, eq(students.parentId, users.id))
        .where(eq(studentRegistrations.id, id))
        .limit(1),
      this.db
        .select({
          id: registrationScheduleSlots.id,
          dayOfWeek: registrationScheduleSlots.dayOfWeek,
          startTime: registrationScheduleSlots.startTime,
          endTime: registrationScheduleSlots.endTime,
        })
        .from(registrationScheduleSlots)
        .where(eq(registrationScheduleSlots.registrationId, id))
        .orderBy(
          asc(registrationScheduleSlots.dayOfWeek),
          asc(registrationScheduleSlots.startTime),
          asc(registrationScheduleSlots.id),
        ),
      this.db
        .select({
          slotId: registrationScheduleSlotSubjects.slotId,
          id: subjects.id,
          code: subjects.code,
          name: subjects.name,
        })
        .from(registrationScheduleSlotSubjects)
        .innerJoin(
          registrationScheduleSlots,
          eq(registrationScheduleSlotSubjects.slotId, registrationScheduleSlots.id),
        )
        .innerJoin(
          subjects,
          eq(registrationScheduleSlotSubjects.subjectId, subjects.id),
        )
        .where(eq(registrationScheduleSlots.registrationId, id))
        .orderBy(asc(subjects.name)),
      this.db
        .select({
          slotId: lessonScheduleSlots.registrationSlotId,
          tutorId: users.id,
          tutorName: users.name,
          tutorAvatarKey: users.avatarKey,
          tutorUpdatedAt: users.updatedAt,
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
        .innerJoin(users, eq(studentAssignments.tutorId, users.id))
        .where(
          and(
            eq(studentAssignments.registrationId, id),
            eq(lessonScheduleSlots.isActive, true),
            eq(lessonSchedules.isActive, true),
          ),
        ),
    ]);

    const context = contextRows[0];
    if (!context) {
      throw new NotFoundException('Pendaftaran tidak ditemukan');
    }

    const tutorBySlot = new Map<
      string,
      { id: string; name: string; avatarUrl: string | null }
    >();
    for (const row of tutorRows) {
      if (!tutorBySlot.has(row.slotId)) {
        tutorBySlot.set(row.slotId, {
          id: row.tutorId,
          name: row.tutorName,
          avatarUrl: userAvatarUrl(
            row.tutorId,
            row.tutorAvatarKey,
            row.tutorUpdatedAt,
          ),
        });
      }
    }

    const formattedSlots: ScheduleSlotRow[] = slotRows.map((slot) => ({
      id: slot.id,
      dayOfWeek: Number(slot.dayOfWeek),
      startTime: formatTime(slot.startTime),
      endTime: formatTime(slot.endTime),
      subjects: subjectRows
        .filter((subject) => subject.slotId === slot.id)
        .map((subject) => ({
          id: subject.id,
          code: subject.code,
          name: subject.name,
        })),
      tutor: tutorBySlot.get(slot.id) ?? null,
    }));

    return this.mapDetail(context, formattedSlots);
  }

  private mapDetail(
    context: RegistrationContext,
    slotRows: ScheduleSlotRow[],
  ): RegistrationDetailDto {
    const { registration, student, grade, level, parent } = context;
    const plottedSlots = slotRows.filter((slot) => slot.tutor !== null).length;
    return {
      id: registration.id,
      status: registration.status,
      workflowStatus: computeWorkflowStatus(
        registration.status,
        slotRows.length,
        plottedSlots,
      ),
      sessionsPerWeek: Number(registration.sessionsPerWeek),
      rejectionReason: registration.rejectionReason ?? null,
      reviewedBy: registration.reviewedBy ?? null,
      reviewedAt: registration.reviewedAt
        ? toIso(registration.reviewedAt)
        : null,
      submittedAt: toIso(registration.submittedAt),
      createdAt: toIso(registration.createdAt),
      updatedAt: toIso(registration.updatedAt),
      parent: {
        id: parent.id,
        name: parent.name,
        avatarUrl: userAvatarUrl(parent.id, parent.avatarKey, parent.updatedAt),
        email: parent.email ?? null,
        phone: parent.phone ?? null,
      },
      student: {
        id: student.id,
        parentId: student.parentId,
        name: student.name,
        avatarUrl: studentAvatarUrl(
          student.id,
          student.avatarKey,
          student.updatedAt,
        ),
        gender: student.gender,
        birthDate: formatDateOnly(student.birthDate),
        schoolName: student.schoolName,
        gradeId: student.gradeId,
        grade: {
          id: grade.id,
          name: grade.name,
          levelId: level.id,
          levelCode: level.code,
          levelName: level.name,
        },
        address: student.address,
        latitude: toNumber(student.latitude),
        longitude: toNumber(student.longitude),
        identityNotes: student.identityNotes ?? null,
      },
      scheduleSlots: slotRows,
    };
  }
}
