import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, eq, inArray, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../common/interfaces/paginated-result.interface.js';
import {
  buildSearchCondition,
  resolveOrderBy,
} from '../../common/query/list-query.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  grades,
  registrationScheduleSlots,
  registrationSubjects,
  studentRegistrations,
  students,
  subjects,
  subjectLevels,
  users,
} from '../../infrastructure/database/schema/index.js';
import type { CreateRegistrationDto } from './dto/create-registration.dto.js';
import type { ListRegistrationsQueryDto } from './dto/list-registrations-query.dto.js';
import type { RejectRegistrationDto } from './dto/reject-registration.dto.js';
import type {
  RegistrationDetailDto,
  RegistrationSummaryDto,
} from './dto/registration-response.dto.js';
import type { UpdateRegistrationDto } from './dto/update-registration.dto.js';

type DbReader = Pick<DrizzleDB, 'select'>;

type RegistrationContext = {
  registration: typeof studentRegistrations.$inferSelect;
  student: typeof students.$inferSelect;
  grade: typeof grades.$inferSelect;
  level: typeof educationLevels.$inferSelect;
  parent: typeof users.$inferSelect;
};

type SubjectRow = { id: string; code: string; name: string };

type ScheduleSlotRow = {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

type ScheduleSlotInput = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

function formatDateOnly(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function formatTime(value: string): string {
  return value.slice(0, 5);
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
    const isAdmin = user.role === 'ADMIN';
    const parentId = isAdmin ? dto.parentId : user.id;
    if (!parentId) {
      throw new BadRequestException('parentId wajib diisi untuk Admin');
    }

    const registrationId = await this.db.transaction(async (tx) => {
      if (isAdmin) {
        await this.ensureParentActive(tx, parentId);
      }

      const { level } = await this.getGradeWithLevel(tx, dto.student.gradeId);
      await this.validateSubjectsForLevel(tx, dto.subjects, level.id);
      this.validateSchedule(dto.scheduleSlots, dto.sessionsPerWeek);

      const now = new Date();
      const [student] = await tx
        .insert(students)
        .values({
          parentId,
          name: dto.student.name,
          gender: dto.student.gender,
          birthDate: dto.student.birthDate,
          schoolName: dto.student.schoolName,
          gradeId: dto.student.gradeId,
          address: dto.student.address,
          latitude: String(dto.student.latitude),
          longitude: String(dto.student.longitude),
          identityNotes: dto.student.identityNotes ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: students.id });

      if (!student) {
        throw new BadRequestException('Gagal membuat data siswa');
      }

      const [registration] = await tx
        .insert(studentRegistrations)
        .values({
          studentId: student.id,
          status: isAdmin ? 'VERIFIED' : 'PENDING',
          sessionsPerWeek: dto.sessionsPerWeek,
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

      await tx.insert(registrationSubjects).values(
        dto.subjects.map((subjectId) => ({
          registrationId: registration.id,
          subjectId,
        })),
      );

      await tx.insert(registrationScheduleSlots).values(
        dto.scheduleSlots.map((slot) => ({
          registrationId: registration.id,
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
        })),
      );

      return registration.id;
    });

    return this.loadDetail(registrationId);
  }

  async findAll(
    user: AuthUser,
    query: ListRegistrationsQueryDto,
  ): Promise<PaginatedResult<RegistrationSummaryDto>> {
    const conditions: SQL[] = [];
    if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    }
    if (query.status) {
      conditions.push(eq(studentRegistrations.status, query.status));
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
        sessionsPerWeek: studentRegistrations.sessionsPerWeek,
        studentId: students.id,
        studentName: students.name,
        gradeId: grades.id,
        gradeName: grades.name,
        levelId: educationLevels.id,
        levelCode: educationLevels.code,
        levelName: educationLevels.name,
        parentId: users.id,
        parentName: users.name,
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
        sessionsPerWeek: Number(row.sessionsPerWeek),
        studentId: row.studentId,
        studentName: row.studentName,
        gradeId: row.gradeId,
        gradeName: row.gradeName,
        levelId: row.levelId,
        levelCode: row.levelCode,
        levelName: row.levelName,
        parentId: row.parentId,
        parentName: row.parentName,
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

      const finalGradeId = dto.student?.gradeId ?? context.student.gradeId;
      const gradeChanged = finalGradeId !== context.student.gradeId;
      const finalSessions =
        dto.sessionsPerWeek ?? Number(context.registration.sessionsPerWeek);
      const subjectsProvided = dto.subjects != null;
      const slotsProvided = dto.scheduleSlots != null;

      const currentSubjectRows = await tx
        .select({ subjectId: registrationSubjects.subjectId })
        .from(registrationSubjects)
        .where(eq(registrationSubjects.registrationId, id));
      const finalSubjects = subjectsProvided
        ? dto.subjects!
        : currentSubjectRows.map((row) => row.subjectId);

      if (gradeChanged || subjectsProvided) {
        let levelId = context.level.id;
        if (gradeChanged) {
          const { level } = await this.getGradeWithLevel(tx, finalGradeId);
          levelId = level.id;
        }
        await this.validateSubjectsForLevel(tx, finalSubjects, levelId);
      }

      const currentSlotRows: ScheduleSlotInput[] = slotsProvided
        ? dto.scheduleSlots!
        : await tx
            .select({
              dayOfWeek: registrationScheduleSlots.dayOfWeek,
              startTime: registrationScheduleSlots.startTime,
              endTime: registrationScheduleSlots.endTime,
            })
            .from(registrationScheduleSlots)
            .where(eq(registrationScheduleSlots.registrationId, id));

      this.validateSchedule(currentSlotRows, finalSessions);

      const now = new Date();
      const studentUpdates: Partial<typeof students.$inferInsert> = {
        updatedAt: now,
      };
      const studentInput = dto.student;
      if (studentInput) {
        if (studentInput.name != null) studentUpdates.name = studentInput.name;
        if (studentInput.gender != null)
          studentUpdates.gender = studentInput.gender;
        if (studentInput.birthDate != null)
          studentUpdates.birthDate = studentInput.birthDate;
        if (studentInput.schoolName != null)
          studentUpdates.schoolName = studentInput.schoolName;
        if (studentInput.gradeId != null)
          studentUpdates.gradeId = studentInput.gradeId;
        if (studentInput.address != null)
          studentUpdates.address = studentInput.address;
        if (studentInput.latitude != null) {
          studentUpdates.latitude = String(studentInput.latitude);
        }
        if (studentInput.longitude != null) {
          studentUpdates.longitude = String(studentInput.longitude);
        }
        if (studentInput.identityNotes !== undefined) {
          studentUpdates.identityNotes = studentInput.identityNotes;
        }
      }

      await tx
        .update(students)
        .set(studentUpdates)
        .where(eq(students.id, context.student.id));

      await tx
        .update(studentRegistrations)
        .set({
          sessionsPerWeek: finalSessions,
          updatedAt: now,
        })
        .where(eq(studentRegistrations.id, id));

      if (subjectsProvided) {
        await tx
          .delete(registrationSubjects)
          .where(eq(registrationSubjects.registrationId, id));
        await tx.insert(registrationSubjects).values(
          finalSubjects.map((subjectId) => ({
            registrationId: id,
            subjectId,
          })),
        );
      }

      if (slotsProvided) {
        await tx
          .delete(registrationScheduleSlots)
          .where(eq(registrationScheduleSlots.registrationId, id));
        await tx.insert(registrationScheduleSlots).values(
          currentSlotRows.map((slot) => ({
            registrationId: id,
            dayOfWeek: slot.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
          })),
        );
      }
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

      const now = new Date();
      await tx
        .update(studentRegistrations)
        .set({
          status: 'PENDING',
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

  private async ensureParentActive(
    db: DbReader,
    userId: string,
  ): Promise<void> {
    const [parent] = await db
      .select({ id: users.id, role: users.role, status: users.status })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!parent) {
      throw new NotFoundException('Wali murid tidak ditemukan');
    }
    if (parent.role !== 'PARENT' || parent.status !== 'ACTIVE') {
      throw new BadRequestException(
        'Target pengguna harus Wali Murid yang aktif',
      );
    }
  }

  private async getGradeWithLevel(
    db: DbReader,
    gradeId: string,
  ): Promise<{
    grade: typeof grades.$inferSelect;
    level: typeof educationLevels.$inferSelect;
  }> {
    const [row] = await db
      .select({
        grade: grades,
        level: educationLevels,
      })
      .from(grades)
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .where(eq(grades.id, gradeId))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Kelas tidak ditemukan');
    }
    return row;
  }

  private async validateSubjectsForLevel(
    db: DbReader,
    subjectIds: string[],
    levelId: string,
  ): Promise<void> {
    const foundSubjects = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(inArray(subjects.id, subjectIds));

    const foundSubjectIds = new Set(foundSubjects.map((subject) => subject.id));
    const missingSubjectIds = subjectIds.filter(
      (subjectId) => !foundSubjectIds.has(subjectId),
    );
    if (missingSubjectIds.length > 0) {
      throw new NotFoundException(
        `Mata pelajaran tidak ditemukan: ${missingSubjectIds.join(', ')}`,
      );
    }

    const relations = await db
      .select({ subjectId: subjectLevels.subjectId })
      .from(subjectLevels)
      .where(
        and(
          inArray(subjectLevels.subjectId, subjectIds),
          eq(subjectLevels.levelId, levelId),
        ),
      );

    const relatedSubjectIds = new Set(
      relations.map((relation) => relation.subjectId),
    );
    const unavailableSubjectIds = subjectIds.filter(
      (subjectId) => !relatedSubjectIds.has(subjectId),
    );
    if (unavailableSubjectIds.length > 0) {
      throw new BadRequestException(
        `Mata pelajaran tidak tersedia untuk jenjang siswa: ${unavailableSubjectIds.join(', ')}`,
      );
    }
  }

  private ensureOwnership(user: AuthUser, parentId: string): void {
    if (user.role === 'PARENT' && parentId !== user.id) {
      throw new NotFoundException('Pendaftaran tidak ditemukan');
    }
  }

  private validateSchedule(
    slots: ScheduleSlotInput[],
    sessionsPerWeek: number,
  ): void {
    if (
      !Number.isInteger(sessionsPerWeek) ||
      sessionsPerWeek < 1 ||
      sessionsPerWeek > 7
    ) {
      throw new BadRequestException('sessionsPerWeek harus di antara 1 dan 7');
    }
    if (slots.length < sessionsPerWeek) {
      throw new BadRequestException(
        `Jumlah slot jadwal minimal ${sessionsPerWeek} sesuai sessionsPerWeek`,
      );
    }
    for (const slot of slots) {
      if (
        !Number.isInteger(slot.dayOfWeek) ||
        slot.dayOfWeek < 1 ||
        slot.dayOfWeek > 7
      ) {
        throw new BadRequestException('dayOfWeek harus di antara 1 dan 7');
      }
      if (slot.endTime <= slot.startTime) {
        throw new BadRequestException(
          'Waktu selesai harus lebih besar dari waktu mulai',
        );
      }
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
    const [contextRows, subjectRows, slotRows] = await Promise.all([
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
          id: subjects.id,
          code: subjects.code,
          name: subjects.name,
        })
        .from(registrationSubjects)
        .innerJoin(subjects, eq(registrationSubjects.subjectId, subjects.id))
        .where(eq(registrationSubjects.registrationId, id))
        .orderBy(asc(subjects.name)),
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
    ]);

    const context = contextRows[0];
    if (!context) {
      throw new NotFoundException('Pendaftaran tidak ditemukan');
    }

    return this.mapDetail(
      context,
      subjectRows as SubjectRow[],
      slotRows as ScheduleSlotRow[],
    );
  }

  private mapDetail(
    context: RegistrationContext,
    subjectRows: SubjectRow[],
    slotRows: ScheduleSlotRow[],
  ): RegistrationDetailDto {
    const { registration, student, grade, level, parent } = context;
    return {
      id: registration.id,
      status: registration.status,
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
        email: parent.email ?? null,
        phone: parent.phone ?? null,
      },
      student: {
        id: student.id,
        parentId: student.parentId,
        name: student.name,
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
      subjects: subjectRows.map((subject) => ({
        id: subject.id,
        code: subject.code,
        name: subject.name,
      })),
      scheduleSlots: slotRows.map((slot) => ({
        id: slot.id,
        dayOfWeek: Number(slot.dayOfWeek),
        startTime: formatTime(slot.startTime),
        endTime: formatTime(slot.endTime),
      })),
    };
  }
}
