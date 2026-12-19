import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Readable } from 'node:stream';
import type { DbExecutor } from '../../common/database/db-executor.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../common/interfaces/paginated-result.interface.js';
import {
  buildAvatarKey,
  prepareAvatarUpload,
  readAvatar,
  removeAvatar,
  storeAvatar,
  studentAvatarUrl,
  userAvatarUrl,
  type AvatarUploadFile,
} from '../../common/upload/avatar.util.js';
import {
  buildSearchCondition,
  resolveOrderBy,
} from '../../common/query/list-query.js';
import {
  computeWorkflowStatus,
  ensureActiveParent,
  formatDateOnly,
  formatTime,
  getGradeWithLevel,
  prepareSlots,
  resolveActiveTariff,
  validateSlotsSubjectsForLevel,
  type DbReader,
} from '../../common/registrations/registration.helpers.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { STORAGE, type StorageService } from '../../infrastructure/storage/storage.interface.js';
import {
  educationLevels,
  grades,
  lessonRequests,
  lessonScheduleSlots,
  lessonSchedules,
  registrationScheduleSlotSubjects,
  registrationScheduleSlots,
  scheduleSlotAdjustments,
  studentAssignments,
  studentRegistrations,
  students,
  tutorOffers,
  users,
} from '../../infrastructure/database/schema/index.js';
import { todayUtcDateOnly } from '../lesson-requests/lesson-request.util.js';
import { ActivityLogsService } from '../lesson-requests/services/activity-logs.service.js';
import { mapAdjustmentRow } from '../lesson-requests/services/lesson-requests.service.js';
import { applyTerminationAdjustment } from '../lesson-requests/termination-adjustment.util.js';
import type { CreateStudentDto } from './dto/create-student.dto.js';
import type { LevelChangeImpactDto } from './dto/level-change-impact.dto.js';
import type { ListStudentsQueryDto } from './dto/list-students-query.dto.js';
import type {
  StudentDetailDto,
  StudentRegistrationHistoryDto,
  StudentSummaryDto,
} from './dto/student-response.dto.js';
import type { UpdateStudentDto } from './dto/update-student.dto.js';

function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

function toNumber(value: string | number): number {
  return Number(value);
}

type StudentContext = {
  student: typeof students.$inferSelect;
  grade: typeof grades.$inferSelect;
  level: typeof educationLevels.$inferSelect;
  parent: typeof users.$inferSelect;
};

type ActiveScheduleSlot = {
  slotId: string;
  registrationSlotId: string;
  acceptedOfferId: string;
};

type RegistrationSlotUpdate = {
  registrationId: string;
  updates: Array<{ id: string; endTime: string }>;
};

@Injectable()
export class StudentsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly activityLogsService: ActivityLogsService,
    @Optional() @Inject(STORAGE) private readonly storage?: StorageService,
  ) {}

  async findAll(
    user: AuthUser,
    query: ListStudentsQueryDto,
  ): Promise<PaginatedResult<StudentSummaryDto>> {
    const registrationCountSql = sql<number>`(
      select count(*)::int
      from "student_registrations" sr
      where sr."student_id" = "students"."id"
    )`;
    const latestRegistrationIdSql = sql<string | null>`(
      select sr."id"
      from "student_registrations" sr
      where sr."student_id" = "students"."id"
      order by sr."created_at" desc, sr."id" desc
      limit 1
    )`;
    const latestRegistrationStatusSql = sql<string | null>`(
      select sr."status"
      from "student_registrations" sr
      where sr."student_id" = "students"."id"
      order by sr."created_at" desc, sr."id" desc
      limit 1
    )`;
    const latestRegistrationSubmittedAtSql = sql<string | Date | null>`(
      select sr."submitted_at"
      from "student_registrations" sr
      where sr."student_id" = "students"."id"
      order by sr."created_at" desc, sr."id" desc
      limit 1
    )`;

    const conditions: SQL[] = [];
    if (user.role === 'PARENT') {
      conditions.push(eq(students.parentId, user.id));
    } else if (query.parentId) {
      conditions.push(eq(students.parentId, query.parentId));
    }
    if (query.gradeId) {
      conditions.push(eq(students.gradeId, query.gradeId));
    }
    const searchCondition = buildSearchCondition(query.search, [
      students.name,
      students.schoolName,
    ]);
    if (searchCondition) {
      conditions.push(searchCondition);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const orderBy = resolveOrderBy(query.sortBy, query.sortOrder, {
      allowed: {
        name: students.name,
        createdAt: students.createdAt,
        updatedAt: students.updatedAt,
      },
      default: { column: students.name, direction: 'asc' },
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const rowsQuery = this.db
      .select({
        student: students,
        grade: grades,
        level: educationLevels,
        parentName: users.name,
        registrationCount: registrationCountSql,
        latestRegistrationId: latestRegistrationIdSql,
        latestRegistrationStatus: latestRegistrationStatusSql,
        latestRegistrationSubmittedAt: latestRegistrationSubmittedAtSql,
      })
      .from(students)
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(students.parentId, users.id))
      .where(where)
      .orderBy(orderBy)
      .limit(limit)
      .offset((page - 1) * limit);

    const countQuery = this.db
      .select({ total: count() })
      .from(students)
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(students.parentId, users.id))
      .where(where);

    const [rows, [totalRow]] = await Promise.all([rowsQuery, countQuery]);
    const total = Number(totalRow?.total ?? 0);

    return {
      data: rows.map((row) => {
        const latestId = row.latestRegistrationId;
        const latestSubmittedAt = row.latestRegistrationSubmittedAt;
        return {
          id: row.student.id,
          parentId: row.student.parentId,
          parentName: row.parentName,
          avatarUrl: studentAvatarUrl(
            row.student.id,
            row.student.avatarKey,
            row.student.updatedAt,
          ),
          name: row.student.name,
          gender: row.student.gender,
          birthDate: formatDateOnly(row.student.birthDate),
          schoolName: row.student.schoolName,
          gradeId: row.grade.id,
          gradeName: row.grade.name,
          levelId: row.level.id,
          levelCode: row.level.code,
          levelName: row.level.name,
          address: row.student.address,
          latitude: toNumber(row.student.latitude),
          longitude: toNumber(row.student.longitude),
          identityNotes: row.student.identityNotes ?? null,
          registrationCount: Number(row.registrationCount ?? 0),
          latestRegistration:
            latestId && row.latestRegistrationStatus && latestSubmittedAt
              ? {
                  id: latestId,
                  status: row.latestRegistrationStatus as
                    | 'PENDING'
                    | 'VERIFIED'
                    | 'REJECTED',
                  submittedAt: toIso(latestSubmittedAt),
                }
              : null,
          createdAt: toIso(row.student.createdAt),
          updatedAt: toIso(row.student.updatedAt),
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(user: AuthUser, id: string): Promise<StudentDetailDto> {
    const detail = await this.loadDetail(id);
    this.ensureOwnership(user, detail.parentId);
    return detail;
  }

  async create(
    user: AuthUser,
    dto: CreateStudentDto,
  ): Promise<StudentDetailDto> {
    const parentId = user.role === 'ADMIN' ? dto.parentId : user.id;
    if (user.role === 'ADMIN' && !parentId) {
      throw new BadRequestException('parentId wajib diisi untuk Admin');
    }

    const studentId = await this.db.transaction(async (tx) => {
      if (user.role === 'ADMIN') {
        await ensureActiveParent(tx, parentId!);
      }
      await getGradeWithLevel(tx, dto.gradeId);

      const now = new Date();
      const [student] = await tx
        .insert(students)
        .values({
          parentId: parentId!,
          name: dto.name,
          gender: dto.gender,
          birthDate: dto.birthDate,
          schoolName: dto.schoolName,
          gradeId: dto.gradeId,
          address: dto.address,
          latitude: String(dto.latitude),
          longitude: String(dto.longitude),
          identityNotes: dto.identityNotes ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: students.id });

      if (!student) {
        throw new BadRequestException('Gagal membuat data siswa');
      }

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: 'STUDENT_CREATED',
        entityType: 'STUDENT',
        entityId: student.id,
        studentId: student.id,
        summary: 'Data siswa dibuat',
        metadata: {
          before: null,
          after: {
            id: student.id,
            parentId,
            name: dto.name,
            gender: dto.gender,
            birthDate: dto.birthDate,
            schoolName: dto.schoolName,
            gradeId: dto.gradeId,
            address: dto.address,
            latitude: dto.latitude,
            longitude: dto.longitude,
            identityNotes: dto.identityNotes ?? null,
          },
        },
      });

      return student.id;
    });

    return this.loadDetail(studentId);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateStudentDto,
  ): Promise<StudentDetailDto> {
    const hasChanges = Object.values(dto).some((value) => value !== undefined);
    if (!hasChanges) {
      throw new BadRequestException('Minimal satu field harus diubah');
    }

    await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`student:${id}`}))`,
      );
      const context = await this.getStudentContext(tx, id);
      this.ensureOwnership(user, context.student.parentId);

      const gradeChanged =
        dto.gradeId !== undefined && dto.gradeId !== context.student.gradeId;
      const newGrade = gradeChanged
        ? await getGradeWithLevel(tx, dto.gradeId!)
        : null;
      const newLevel = newGrade?.level ?? context.level;
      const levelChanged = newLevel.id !== context.level.id;

      if (levelChanged && user.role === 'PARENT') {
        const hasVerified = await this.hasVerifiedRegistration(tx, id);
        if (hasVerified) {
          throw new ConflictException(
            'Perubahan jenjang siswa yang sudah memiliki pendaftaran terverifikasi hanya dapat dilakukan Admin',
          );
        }
      }

      let slotUpdates: RegistrationSlotUpdate[] = [];
      if (levelChanged) {
        const tariff = await resolveActiveTariff(tx, newLevel.id);
        slotUpdates = await this.prepareRegistrationSlotUpdates(
          tx,
          id,
          newLevel.id,
          Number(tariff.sessionDurationMinutes),
        );
      }

      const now = new Date();
      const today = todayUtcDateOnly(now);

      let effectCounts = {
        activeScheduleCount: 0,
        cancelledOfferCount: 0,
        supersededOfferCount: 0,
        cancelledRequestCount: 0,
      };

      if (levelChanged && user.role === 'ADMIN') {
        effectCounts = await this.applyAdminLevelChangeEffects(
          tx,
          user,
          id,
          now,
          today,
        );
      }

      const studentUpdates: Partial<typeof students.$inferInsert> = {
        updatedAt: now,
      };
      if (dto.name !== undefined) studentUpdates.name = dto.name;
      if (dto.gender !== undefined) studentUpdates.gender = dto.gender;
      if (dto.birthDate !== undefined) studentUpdates.birthDate = dto.birthDate;
      if (dto.schoolName !== undefined)
        studentUpdates.schoolName = dto.schoolName;
      if (dto.gradeId !== undefined) studentUpdates.gradeId = dto.gradeId;
      if (dto.address !== undefined) studentUpdates.address = dto.address;
      if (dto.latitude !== undefined)
        studentUpdates.latitude = String(dto.latitude);
      if (dto.longitude !== undefined)
        studentUpdates.longitude = String(dto.longitude);
      if (dto.identityNotes !== undefined)
        studentUpdates.identityNotes = dto.identityNotes;

      await tx
        .update(students)
        .set(studentUpdates)
        .where(eq(students.id, id));

      for (const registrationUpdate of slotUpdates) {
        for (const slot of registrationUpdate.updates) {
          await tx
            .update(registrationScheduleSlots)
            .set({ endTime: slot.endTime, updatedAt: now })
            .where(eq(registrationScheduleSlots.id, slot.id));
        }
      }

      await this.activityLogsService.write(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: 'STUDENT_UPDATED',
        entityType: 'STUDENT',
        entityId: id,
        studentId: id,
        summary: 'Data siswa diperbarui',
        metadata: {
          before: {
            name: context.student.name,
            gender: context.student.gender,
            birthDate: formatDateOnly(context.student.birthDate),
            schoolName: context.student.schoolName,
            gradeId: context.student.gradeId,
            address: context.student.address,
            latitude: toNumber(context.student.latitude),
            longitude: toNumber(context.student.longitude),
            identityNotes: context.student.identityNotes ?? null,
          },
          after: {
            name: dto.name ?? context.student.name,
            gender: dto.gender ?? context.student.gender,
            birthDate:
              dto.birthDate ?? formatDateOnly(context.student.birthDate),
            schoolName: dto.schoolName ?? context.student.schoolName,
            gradeId: dto.gradeId ?? context.student.gradeId,
            address: dto.address ?? context.student.address,
            latitude:
              dto.latitude ?? toNumber(context.student.latitude),
            longitude:
              dto.longitude ?? toNumber(context.student.longitude),
            identityNotes:
              dto.identityNotes !== undefined
                ? dto.identityNotes
                : context.student.identityNotes ?? null,
          },
        },
      });

      if (levelChanged) {
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: user.role,
          action: 'STUDENT_LEVEL_CHANGED',
          entityType: 'STUDENT',
          entityId: id,
          studentId: id,
          summary: 'Jenjang siswa diubah',
          metadata: {
            before: {
              gradeId: context.grade.id,
              gradeName: context.grade.name,
              levelId: context.level.id,
              levelCode: context.level.code,
              levelName: context.level.name,
            },
            after: {
              gradeId: newGrade?.grade.id ?? dto.gradeId,
              gradeName: newGrade?.grade.name ?? null,
              levelId: newLevel.id,
              levelCode: newLevel.code,
              levelName: newLevel.name,
            },
            ...effectCounts,
          },
        });
      }
    });

    return this.loadDetail(id);
  }

  async uploadAvatar(
    user: AuthUser,
    id: string,
    file?: AvatarUploadFile,
  ): Promise<StudentDetailDto> {
    const context = await this.getStudentContext(this.db, id);
    this.ensureOwnership(user, context.student.parentId);

    const { mimeType, extension } = prepareAvatarUpload(file);
    const avatarKey = buildAvatarKey('avatars/students', id, extension);
    await storeAvatar(this.storage, avatarKey, file!.buffer, mimeType);

    try {
      await this.db
        .update(students)
        .set({ avatarKey, avatarMimeType: mimeType, updatedAt: new Date() })
        .where(eq(students.id, id));
    } catch (error) {
      await removeAvatar(this.storage, avatarKey);
      throw error;
    }

    if (context.student.avatarKey && context.student.avatarKey !== avatarKey) {
      await removeAvatar(this.storage, context.student.avatarKey);
    }

    return this.loadDetail(id);
  }

  async deleteAvatar(user: AuthUser, id: string): Promise<StudentDetailDto> {
    const context = await this.getStudentContext(this.db, id);
    this.ensureOwnership(user, context.student.parentId);

    if (!context.student.avatarKey) {
      return this.loadDetail(id);
    }

    await this.db
      .update(students)
      .set({ avatarKey: null, avatarMimeType: null, updatedAt: new Date() })
      .where(eq(students.id, id));
    await removeAvatar(this.storage, context.student.avatarKey);

    return this.loadDetail(id);
  }

  async getAvatar(
    user: AuthUser,
    id: string,
  ): Promise<{ stream: Readable; mimeType: string }> {
    const [student] = await this.db
      .select({
        id: students.id,
        parentId: students.parentId,
        avatarKey: students.avatarKey,
        avatarMimeType: students.avatarMimeType,
      })
      .from(students)
      .where(eq(students.id, id))
      .limit(1);

    if (!student) {
      throw new NotFoundException('Siswa tidak ditemukan');
    }

    if (user.role === 'PARENT') {
      this.ensureOwnership(user, student.parentId);
    } else if (user.role === 'TUTOR') {
      const hasAccess = await this.tutorHasStudentRelation(user.id, id);
      if (!hasAccess) {
        throw new ForbiddenException('Anda tidak memiliki akses ke siswa ini');
      }
    } else if (user.role !== 'ADMIN') {
      throw new ForbiddenException('Role is not allowed');
    }

    return readAvatar(
      this.storage,
      student.avatarKey,
      student.avatarMimeType,
      'Foto profil siswa tidak ditemukan',
    );
  }

  private async tutorHasStudentRelation(
    tutorId: string,
    studentId: string,
  ): Promise<boolean> {
    const [assignment] = await this.db
      .select({ id: studentAssignments.id })
      .from(studentAssignments)
      .innerJoin(
        studentRegistrations,
        eq(studentAssignments.registrationId, studentRegistrations.id),
      )
      .where(
        and(
          eq(studentAssignments.tutorId, tutorId),
          eq(studentRegistrations.studentId, studentId),
        ),
      )
      .limit(1);
    if (assignment) {
      return true;
    }

    const [offer] = await this.db
      .select({ id: tutorOffers.id })
      .from(tutorOffers)
      .innerJoin(
        registrationScheduleSlots,
        eq(tutorOffers.registrationSlotId, registrationScheduleSlots.id),
      )
      .innerJoin(
        studentRegistrations,
        eq(registrationScheduleSlots.registrationId, studentRegistrations.id),
      )
      .where(
        and(
          eq(tutorOffers.tutorId, tutorId),
          eq(studentRegistrations.studentId, studentId),
        ),
      )
      .limit(1);
    return Boolean(offer);
  }

  async getLevelChangeImpact(
    user: AuthUser,
    id: string,
    gradeId: string,
  ): Promise<LevelChangeImpactDto> {
    const context = await this.getStudentContext(this.db, id);
    this.ensureOwnership(user, context.student.parentId);
    const { grade: newGrade, level: newLevel } = await getGradeWithLevel(
      this.db,
      gradeId,
    );

    const levelChanged = newLevel.id !== context.level.id;
    if (!levelChanged) {
      return {
        currentGradeId: context.grade.id,
        currentLevelId: context.level.id,
        newGradeId: newGrade.id,
        newLevelId: newLevel.id,
        levelChanged: false,
        activeScheduleCount: 0,
        pendingOfferCount: 0,
        pendingRequestCount: 0,
      };
    }

    if (user.role === 'PARENT') {
      const hasVerified = await this.hasVerifiedRegistration(this.db, id);
      if (hasVerified) {
        throw new ConflictException(
          'Perubahan jenjang siswa yang sudah memiliki pendaftaran terverifikasi hanya dapat dilakukan Admin',
        );
      }
    }

    const today = todayUtcDateOnly();
    const activeSlots = await this.getActiveScheduleSlots(
      this.db,
      id,
      today,
    );
    const pendingOffers = await this.getPendingOffers(this.db, id);
    const pendingRequests = await this.getPendingRequestsForSlots(
      this.db,
      activeSlots.map((slot) => slot.slotId),
    );

    return {
      currentGradeId: context.grade.id,
      currentLevelId: context.level.id,
      newGradeId: newGrade.id,
      newLevelId: newLevel.id,
      levelChanged: true,
      activeScheduleCount: activeSlots.length,
      pendingOfferCount: pendingOffers.length,
      pendingRequestCount: pendingRequests.length,
    };
  }

  private ensureOwnership(user: AuthUser, parentId: string): void {
    if (user.role === 'PARENT' && parentId !== user.id) {
      throw new NotFoundException('Siswa tidak ditemukan');
    }
  }

  private async getStudentContext(
    db: DbReader,
    id: string,
  ): Promise<StudentContext> {
    const [row] = await db
      .select({
        student: students,
        grade: grades,
        level: educationLevels,
        parent: users,
      })
      .from(students)
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(users, eq(students.parentId, users.id))
      .where(eq(students.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Siswa tidak ditemukan');
    }
    return row;
  }

  private async hasVerifiedRegistration(
    db: DbReader,
    studentId: string,
  ): Promise<boolean> {
    const [row] = await db
      .select({ id: studentRegistrations.id })
      .from(studentRegistrations)
      .where(
        and(
          eq(studentRegistrations.studentId, studentId),
          eq(studentRegistrations.status, 'VERIFIED'),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  private async prepareRegistrationSlotUpdates(
    db: DbReader,
    studentId: string,
    levelId: string,
    durationMinutes: number,
  ): Promise<RegistrationSlotUpdate[]> {
    const registrations = await db
      .select({
        id: studentRegistrations.id,
        status: studentRegistrations.status,
      })
      .from(studentRegistrations)
      .where(
        and(
          eq(studentRegistrations.studentId, studentId),
          inArray(studentRegistrations.status, ['PENDING', 'VERIFIED']),
        ),
      );

    const results: RegistrationSlotUpdate[] = [];
    for (const registration of registrations) {
      const slots = await db
        .select({
          id: registrationScheduleSlots.id,
          dayOfWeek: registrationScheduleSlots.dayOfWeek,
          startTime: registrationScheduleSlots.startTime,
        })
        .from(registrationScheduleSlots)
        .where(eq(registrationScheduleSlots.registrationId, registration.id))
        .orderBy(
          asc(registrationScheduleSlots.dayOfWeek),
          asc(registrationScheduleSlots.startTime),
        );
      if (slots.length === 0) continue;

      const subjectRows = await db
        .select({
          slotId: registrationScheduleSlotSubjects.slotId,
          subjectId: registrationScheduleSlotSubjects.subjectId,
        })
        .from(registrationScheduleSlotSubjects)
        .innerJoin(
          registrationScheduleSlots,
          eq(
            registrationScheduleSlotSubjects.slotId,
            registrationScheduleSlots.id,
          ),
        )
        .where(eq(registrationScheduleSlots.registrationId, registration.id));

      const inputs = slots.map((slot) => ({
        dayOfWeek: Number(slot.dayOfWeek),
        startTime: formatTime(slot.startTime),
        subjectIds: subjectRows
          .filter((row) => row.slotId === slot.id)
          .map((row) => row.subjectId),
      }));
      const prepared = prepareSlots(inputs, durationMinutes);
      await validateSlotsSubjectsForLevel(db, prepared, levelId);

      results.push({
        registrationId: registration.id,
        updates: slots.map((slot, index) => ({
          id: slot.id,
          endTime: prepared[index]!.endTime,
        })),
      });
    }
    return results;
  }

  private async getActiveScheduleSlots(
    db: DbReader,
    studentId: string,
    today: string,
  ): Promise<ActiveScheduleSlot[]> {
    const rows = await db
      .select({
        slotId: lessonScheduleSlots.id,
        registrationSlotId: lessonScheduleSlots.registrationSlotId,
        acceptedOfferId: lessonScheduleSlots.acceptedOfferId,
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
      .where(
        and(
          eq(studentRegistrations.studentId, studentId),
          eq(studentRegistrations.status, 'VERIFIED'),
          eq(lessonSchedules.isActive, true),
          eq(lessonScheduleSlots.isActive, true),
          sql`not exists (
            select 1 from ${scheduleSlotAdjustments}
            where ${scheduleSlotAdjustments.scheduleSlotId} = ${lessonScheduleSlots.id}
              and ${scheduleSlotAdjustments.kind} = 'TERMINATION'
              and ${scheduleSlotAdjustments.status} = 'ACTIVE'
              and ${scheduleSlotAdjustments.effectiveFrom} <= ${today}
          )`,
        ),
      );
    const seen = new Set<string>();
    return rows.filter((row) => {
      if (seen.has(row.slotId)) return false;
      seen.add(row.slotId);
      return true;
    });
  }

  private async getPendingOffers(
    db: DbReader,
    studentId: string,
  ): Promise<
    Array<{
      id: string;
      registrationSlotId: string;
    }>
  > {
    return db
      .select({
        id: tutorOffers.id,
        registrationSlotId: tutorOffers.registrationSlotId,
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
      .where(
        and(
          eq(studentRegistrations.studentId, studentId),
          eq(studentRegistrations.status, 'VERIFIED'),
          eq(tutorOffers.status, 'PENDING'),
        ),
      );
  }

  private async getPendingRequestsForSlots(
    db: DbReader,
    slotIds: string[],
  ): Promise<
    Array<{
      id: string;
      scheduleSlotId: string;
      status: 'PENDING_RESPONSE' | 'PENDING_ADMIN';
    }>
  > {
    if (slotIds.length === 0) return [];
    const rows = await db
      .select({
        id: lessonRequests.id,
        scheduleSlotId: lessonRequests.scheduleSlotId,
        status: lessonRequests.status,
      })
      .from(lessonRequests)
      .where(
        and(
          inArray(lessonRequests.scheduleSlotId, slotIds),
          inArray(lessonRequests.status, [
            'PENDING_RESPONSE',
            'PENDING_ADMIN',
          ]),
        ),
      );
    return rows as Array<{
      id: string;
      scheduleSlotId: string;
      status: 'PENDING_RESPONSE' | 'PENDING_ADMIN';
    }>;
  }

  private async applyAdminLevelChangeEffects(
    tx: DbExecutor,
    user: AuthUser,
    studentId: string,
    now: Date,
    today: string,
  ): Promise<{
    activeScheduleCount: number;
    cancelledOfferCount: number;
    supersededOfferCount: number;
    cancelledRequestCount: number;
  }> {
    const activeSlots = await this.getActiveScheduleSlots(
      tx,
      studentId,
      today,
    );
    const sortedSlots = [...activeSlots].sort((a, b) =>
      a.slotId.localeCompare(b.slotId),
    );
    const cancelReason = 'Dibatalkan otomatis karena perubahan jenjang siswa';

    let supersededOfferCount = 0;

    for (const slot of sortedSlots) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`schedule-slot:${slot.slotId}`}))`,
      );

      const termination = await applyTerminationAdjustment(tx, {
        scheduleSlotId: slot.slotId,
        effectiveFrom: today,
        source: 'STUDENT_LEVEL_CHANGE',
        requestId: null,
        userId: user.id,
        now,
        cancelReason,
      });

      if (termination.created) {
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'ADJUSTMENT_CREATED',
          entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
          entityId: termination.adjustment.id,
          studentId,
          scheduleSlotId: slot.slotId,
          summary: 'Penyesuaian berhenti les dibuat karena perubahan jenjang',
          metadata: {
            before: null,
            after: mapAdjustmentRow(termination.adjustment),
          },
        });
      } else if (termination.updated) {
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'ADJUSTMENT_UPDATED',
          entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
          entityId: termination.adjustment.id,
          studentId,
          scheduleSlotId: slot.slotId,
          summary: 'Penyesuaian berhenti les dimajukan karena perubahan jenjang',
          metadata: {
            before: mapAdjustmentRow(termination.updated.before),
            after: mapAdjustmentRow(termination.updated.after),
          },
        });
      }

      for (const item of termination.cancelled) {
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'ADJUSTMENT_CANCELLED',
          entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
          entityId: item.after.id,
          studentId,
          scheduleSlotId: slot.slotId,
          summary: 'Penyesuaian jadwal dibatalkan karena perubahan jenjang',
          metadata: {
            before: mapAdjustmentRow(item.before),
            after: mapAdjustmentRow(item.after),
          },
        });
      }

      for (const item of termination.trimmed) {
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'ADJUSTMENT_UPDATED',
          entityType: 'SCHEDULE_SLOT_ADJUSTMENT',
          entityId: item.after.id,
          studentId,
          scheduleSlotId: slot.slotId,
          summary: 'Penyesuaian jadwal dipangkas karena perubahan jenjang',
          metadata: {
            before: mapAdjustmentRow(item.before),
            after: mapAdjustmentRow(item.after),
          },
        });
      }

      const [updatedOffer] = await tx
        .update(tutorOffers)
        .set({ supersededAt: now, updatedAt: now })
        .where(
          and(
            eq(tutorOffers.id, slot.acceptedOfferId),
            isNull(tutorOffers.supersededAt),
          ),
        )
        .returning({ id: tutorOffers.id });
      if (updatedOffer) {
        supersededOfferCount += 1;
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'TUTOR_OFFER_SUPERSEDED',
          entityType: 'TUTOR_OFFER',
          entityId: updatedOffer.id,
          studentId,
          scheduleSlotId: slot.slotId,
          summary: 'Tawaran tutor lama dibatalkan karena perubahan jenjang',
          metadata: {
            acceptedOfferId: updatedOffer.id,
            supersededAt: now.toISOString(),
            registrationSlotId: slot.registrationSlotId,
          },
        });
      }
    }

    const pendingOffers = await this.getPendingOffers(tx, studentId);
    let cancelledOfferCount = 0;
    for (const offer of pendingOffers) {
      const [updated] = await tx
        .update(tutorOffers)
        .set({ status: 'CANCELLED', updatedAt: now })
        .where(
          and(eq(tutorOffers.id, offer.id), eq(tutorOffers.status, 'PENDING')),
        )
        .returning({ id: tutorOffers.id });
      if (updated) {
        cancelledOfferCount += 1;
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'TUTOR_OFFER_CANCELLED',
          entityType: 'TUTOR_OFFER',
          entityId: updated.id,
          studentId,
          summary: 'Tawaran tutor dibatalkan karena perubahan jenjang',
          metadata: {
            previousStatus: 'PENDING',
            registrationSlotId: offer.registrationSlotId,
          },
        });
      }
    }

    const pendingRequests = await this.getPendingRequestsForSlots(
      tx,
      sortedSlots.map((slot) => slot.slotId),
    );
    let cancelledRequestCount = 0;
    for (const request of pendingRequests) {
      const [updated] = await tx
        .update(lessonRequests)
        .set({
          status: 'CANCELLED',
          resolvedBy: user.id,
          resolvedAt: now,
          resolutionNote: cancelReason,
          updatedAt: now,
        })
        .where(
          and(
            eq(lessonRequests.id, request.id),
            inArray(lessonRequests.status, [
              'PENDING_RESPONSE',
              'PENDING_ADMIN',
            ]),
          ),
        )
        .returning({ id: lessonRequests.id });
      if (updated) {
        cancelledRequestCount += 1;
        await this.activityLogsService.write(tx, {
          actorId: user.id,
          actorRole: 'ADMIN',
          action: 'REQUEST_CANCELLED',
          entityType: 'LESSON_REQUEST',
          entityId: updated.id,
          requestId: updated.id,
          studentId,
          scheduleSlotId: request.scheduleSlotId,
          summary: 'Permohonan dibatalkan karena perubahan jenjang siswa',
          note: cancelReason,
          metadata: {
            beforeStatus: request.status,
            afterStatus: 'CANCELLED',
            resolutionNote: cancelReason,
          },
        });
      }
    }

    return {
      activeScheduleCount: sortedSlots.length,
      cancelledOfferCount,
      supersededOfferCount,
      cancelledRequestCount,
    };
  }

  private async loadDetail(id: string): Promise<StudentDetailDto> {
    const context = await this.getStudentContext(this.db, id);
    const totalSlotsSql = sql<number>`(
      select count(*)::int
      from "registration_schedule_slots" rss
      where rss."registration_id" = "student_registrations"."id"
    )`;
    const plottedSlotsSql = sql<number>`(
      select count(distinct lss."registration_slot_id")::int
      from "lesson_schedule_slots" lss
      inner join "lesson_schedules" ls
        on ls."id" = lss."schedule_id"
      inner join "student_assignments" sa
        on sa."id" = ls."assignment_id"
      where sa."registration_id" = "student_registrations"."id"
        and lss."is_active" = true
        and ls."is_active" = true
    )`;

    const registrationRows = await this.db
      .select({
        registration: studentRegistrations,
        totalSlots: totalSlotsSql,
        plottedSlots: plottedSlotsSql,
      })
      .from(studentRegistrations)
      .where(eq(studentRegistrations.studentId, id))
      .orderBy(
        desc(studentRegistrations.createdAt),
        desc(studentRegistrations.id),
      );

    const registrations: StudentRegistrationHistoryDto[] = registrationRows.map(
      (row) => ({
        id: row.registration.id,
        status: row.registration.status,
        workflowStatus: computeWorkflowStatus(
          row.registration.status,
          Number(row.totalSlots ?? 0),
          Number(row.plottedSlots ?? 0),
        ),
        sessionsPerWeek: Number(row.registration.sessionsPerWeek),
        submittedAt: toIso(row.registration.submittedAt),
        reviewedAt: row.registration.reviewedAt
          ? toIso(row.registration.reviewedAt)
          : null,
        createdAt: toIso(row.registration.createdAt),
        updatedAt: toIso(row.registration.updatedAt),
      }),
    );

    const { student, grade, level, parent } = context;
    return {
      id: student.id,
      parentId: student.parentId,
      avatarUrl: studentAvatarUrl(
        student.id,
        student.avatarKey,
        student.updatedAt,
      ),
      name: student.name,
      gender: student.gender,
      birthDate: formatDateOnly(student.birthDate),
      schoolName: student.schoolName,
      gradeId: grade.id,
      gradeName: grade.name,
      levelId: level.id,
      levelCode: level.code,
      levelName: level.name,
      address: student.address,
      latitude: toNumber(student.latitude),
      longitude: toNumber(student.longitude),
      identityNotes: student.identityNotes ?? null,
      createdAt: toIso(student.createdAt),
      updatedAt: toIso(student.updatedAt),
      parent: {
        id: parent.id,
        name: parent.name,
        avatarUrl: userAvatarUrl(
          parent.id,
          parent.avatarKey,
          parent.updatedAt ?? student.updatedAt,
        ),
        email: parent.email ?? null,
        phone: parent.phone ?? null,
      },
      registrations,
    };
  }
}
