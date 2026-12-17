import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, lte, sql, type SQL } from 'drizzle-orm';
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
  educationLevelTariffs,
  grades,
  lessonScheduleSlots,
  lessonSchedules,
  registrationScheduleSlotSubjects,
  registrationScheduleSlots,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  subjectLevels,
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

type DbReader = Pick<DrizzleDB, 'select'>;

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
  tutor: { id: string; name: string } | null;
};

type ScheduleSlotInput = {
  dayOfWeek: number;
  startTime: string;
  subjectIds: string[];
};

type PreparedSlot = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subjectIds: string[];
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

function timeToMinutes(value: string): number {
  const [hours, minutes] = formatTime(value).split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function toNumber(value: string | number): number {
  return Number(value);
}

function computeWorkflowStatus(
  status: string,
  totalSlots: number,
  plottedSlots: number,
): RegistrationWorkflowStatus {
  if (status === 'PENDING') return 'PENDING_VERIFICATION';
  if (status === 'REJECTED') return 'REJECTED';
  if (totalSlots > 0 && plottedSlots >= totalSlots) return 'COMPLETED';
  return 'TUTOR_OFFERING';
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
      const durationMinutes = await this.resolveDurationMinutes(tx, level.id);
      const slots = this.prepareSlots(dto.scheduleSlots, durationMinutes);
      await this.validateSlotsSubjectsForLevel(tx, slots, level.id);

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
        workflowStatus: row.workflowStatus,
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
      const slotsProvided = dto.scheduleSlots != null;
      const finalLevel = gradeChanged
        ? (await this.getGradeWithLevel(tx, finalGradeId)).level
        : context.level;

      const currentSlots = slotsProvided
        ? []
        : await this.loadSlotInputs(tx, id);

      const finalSlotInputs: ScheduleSlotInput[] = slotsProvided
        ? dto.scheduleSlots!
        : currentSlots;

      let preparedSlots: PreparedSlot[] | null = null;
      if (slotsProvided || gradeChanged) {
        const durationMinutes = await this.resolveDurationMinutes(tx, finalLevel.id);
        preparedSlots = this.prepareSlots(finalSlotInputs, durationMinutes);
        await this.validateSlotsSubjectsForLevel(tx, preparedSlots, finalLevel.id);
      }

      const finalSessions = finalSlotInputs.length;
      if (finalSessions < 1 || finalSessions > 7) {
        throw new BadRequestException('Jumlah slot jadwal harus 1 sampai 7');
      }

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

      if (slotsProvided && preparedSlots) {
        await tx
          .delete(registrationScheduleSlots)
          .where(eq(registrationScheduleSlots.registrationId, id));
        await this.insertSlots(tx, id, preparedSlots, now);
      } else if (preparedSlots) {
        const existing = await tx
          .select({
            id: registrationScheduleSlots.id,
            dayOfWeek: registrationScheduleSlots.dayOfWeek,
            startTime: registrationScheduleSlots.startTime,
          })
          .from(registrationScheduleSlots)
          .where(eq(registrationScheduleSlots.registrationId, id))
          .orderBy(
            asc(registrationScheduleSlots.dayOfWeek),
            asc(registrationScheduleSlots.startTime),
          );
        for (const slot of existing) {
          const match = preparedSlots.find(
            (candidate) =>
              candidate.dayOfWeek === slot.dayOfWeek &&
              candidate.startTime === formatTime(slot.startTime),
          );
          if (match) {
            await tx
              .update(registrationScheduleSlots)
              .set({ endTime: match.endTime, updatedAt: now })
              .where(eq(registrationScheduleSlots.id, slot.id));
          }
        }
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

  private async resolveDurationMinutes(
    db: DbReader,
    levelId: string,
  ): Promise<number> {
    const today = new Date().toISOString().slice(0, 10);
    const [tariff] = await db
      .select({ sessionDurationMinutes: educationLevelTariffs.sessionDurationMinutes })
      .from(educationLevelTariffs)
      .where(
        and(
          eq(educationLevelTariffs.levelId, levelId),
          lte(educationLevelTariffs.effectiveFrom, today),
        ),
      )
      .orderBy(desc(educationLevelTariffs.effectiveFrom))
      .limit(1);

    if (!tariff) {
      throw new ConflictException(
        'Tarif jenjang untuk tanggal berjalan belum tersedia',
      );
    }
    return Number(tariff.sessionDurationMinutes);
  }

  private prepareSlots(
    inputs: ScheduleSlotInput[],
    durationMinutes: number,
  ): PreparedSlot[] {
    if (inputs.length < 1 || inputs.length > 7) {
      throw new BadRequestException('Jumlah slot jadwal harus 1 sampai 7');
    }

    const prepared: PreparedSlot[] = inputs.map((slot) => {
      if (
        !Number.isInteger(slot.dayOfWeek) ||
        slot.dayOfWeek < 1 ||
        slot.dayOfWeek > 7
      ) {
        throw new BadRequestException('dayOfWeek harus di antara 1 dan 7');
      }
      if (!slot.subjectIds || slot.subjectIds.length === 0) {
        throw new BadRequestException('Setiap slot wajib memiliki minimal 1 mapel');
      }
      const start = timeToMinutes(slot.startTime);
      const end = start + durationMinutes;
      if (end >= 24 * 60) {
        throw new BadRequestException(
          'Slot jadwal melewati batas 24:00 berdasarkan durasi jenjang',
        );
      }
      return {
        dayOfWeek: slot.dayOfWeek,
        startTime: formatTime(slot.startTime),
        endTime: formatMinutes(end),
        subjectIds: slot.subjectIds,
      };
    });

    for (let i = 0; i < prepared.length; i += 1) {
      for (let j = i + 1; j < prepared.length; j += 1) {
        const a = prepared[i]!;
        const b = prepared[j]!;
        if (a.dayOfWeek !== b.dayOfWeek) continue;
        const aStart = timeToMinutes(a.startTime);
        const aEnd = timeToMinutes(a.endTime);
        const bStart = timeToMinutes(b.startTime);
        const bEnd = timeToMinutes(b.endTime);
        if (aStart < bEnd && bStart < aEnd) {
          throw new BadRequestException(
            'Slot jadwal tidak boleh overlap pada hari yang sama',
          );
        }
      }
    }

    return prepared;
  }

  private async validateSlotsSubjectsForLevel(
    db: DbReader,
    slots: PreparedSlot[],
    levelId: string,
  ): Promise<void> {
    const subjectIds = [...new Set(slots.flatMap((slot) => slot.subjectIds))];
    if (subjectIds.length === 0) {
      throw new BadRequestException('Setiap slot wajib memiliki minimal 1 mapel');
    }
    await this.validateSubjectsForLevel(db, subjectIds, levelId);
  }

  private async loadSlotInputs(db: DbReader, registrationId: string): Promise<ScheduleSlotInput[]> {
    const slots = await db
      .select({
        id: registrationScheduleSlots.id,
        dayOfWeek: registrationScheduleSlots.dayOfWeek,
        startTime: registrationScheduleSlots.startTime,
      })
      .from(registrationScheduleSlots)
      .where(eq(registrationScheduleSlots.registrationId, registrationId))
      .orderBy(
        asc(registrationScheduleSlots.dayOfWeek),
        asc(registrationScheduleSlots.startTime),
      );
    if (slots.length === 0) return [];
    const subjectRows = await db
      .select({
        slotId: registrationScheduleSlotSubjects.slotId,
        subjectId: registrationScheduleSlotSubjects.subjectId,
      })
      .from(registrationScheduleSlotSubjects)
      .innerJoin(
        registrationScheduleSlots,
        eq(registrationScheduleSlotSubjects.slotId, registrationScheduleSlots.id),
      )
      .where(eq(registrationScheduleSlots.registrationId, registrationId));

    return slots.map((slot) => ({
      dayOfWeek: Number(slot.dayOfWeek),
      startTime: formatTime(slot.startTime),
      subjectIds: subjectRows
        .filter((row) => row.slotId === slot.id)
        .map((row) => row.subjectId),
    }));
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

    const tutorBySlot = new Map<string, { id: string; name: string }>();
    for (const row of tutorRows) {
      if (!tutorBySlot.has(row.slotId)) {
        tutorBySlot.set(row.slotId, { id: row.tutorId, name: row.tutorName });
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
      scheduleSlots: slotRows,
    };
  }
}
