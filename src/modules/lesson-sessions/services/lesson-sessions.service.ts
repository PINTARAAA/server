import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { isPgErrorCode } from '../../../common/database/pg-error.js';
import {
  buildSearchCondition,
  escapeLikePattern,
  resolveOrderBy,
} from '../../../common/query/list-query.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { studentAvatarUrl, userAvatarUrl } from '../../../common/upload/avatar.util.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  educationLevelTariffs,
  grades,
  invoiceItems,
  lessonScheduleSlotSubjects,
  lessonScheduleSlots,
  lessonSchedules,
  lessonSessionSubjects,
  lessonSessions,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  tutorPayoutItems,
  users,
} from '../../../infrastructure/database/schema/index.js';
import { buildAttendanceVerificationContent } from '../../notifications/notification-content.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { STORAGE, type StorageService } from '../../../infrastructure/storage/storage.interface.js';
import type { ListSessionsQueryDto } from '../dto/list-sessions-query.dto.js';
import type { SubmitAttendanceDto } from '../dto/submit-attendance.dto.js';
import type { UpdateSessionAttendanceDto } from '../dto/update-session-attendance.dto.js';
import type { VerifySessionDto } from '../dto/verify-session.dto.js';
import type { RateSessionDto } from '../dto/rate-session.dto.js';
import type {
  LessonSessionDto,
  LessonSessionSubjectDto,
  SessionFilterOptionsDto,
} from '../dto/session-response.dto.js';
import {
  ALLOWED_SESSION_PHOTO_MIME_TYPES,
  MAX_SESSION_PHOTO_BYTES,
  extensionForPhotoMimeType,
} from '../session-photo.util.js';
import { todayDateOnly } from '../session-schedule.util.js';
import { EffectiveScheduleService } from './effective-schedule.service.js';

type DbReader = Pick<DrizzleDB, 'select'>;

const parentUsers = alias(users, 'parent_users');

const SESSION_RATING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export interface UploadedPhotoFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function normalizeRatingComment(comment: string | undefined): string | null {
  const trimmed = comment?.trim();
  return trimmed ? trimmed : null;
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

function dayOfWeekFromDateOnly(value: string): number {
  const day = new Date(`${value}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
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
  tutorAvatarKey: string | null;
  tutorUpdatedAt: Date;
};

@Injectable()
export class LessonSessionsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(STORAGE) private readonly storage: StorageService,
    private readonly effectiveScheduleService: EffectiveScheduleService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async submitAttendance(
    user: AuthUser,
    scheduleSlotId: string,
    dto: SubmitAttendanceDto,
    file?: UploadedPhotoFile,
  ): Promise<LessonSessionDto> {
    const isPresent = dto.status === 'PRESENT';
    const material = isPresent ? dto.material?.trim() : null;

    if (isPresent) {
      if (!material) {
        throw new BadRequestException('Materi wajib diisi untuk sesi terlaksana');
      }
      if (!file) {
        throw new BadRequestException('Foto dokumentasi wajib diunggah');
      }
      if (!ALLOWED_SESSION_PHOTO_MIME_TYPES.includes(file.mimetype as (typeof ALLOWED_SESSION_PHOTO_MIME_TYPES)[number])) {
        throw new BadRequestException('Format foto harus JPEG, PNG, atau WebP');
      }
      if (file.size <= 0 || file.buffer.length === 0) {
        throw new BadRequestException('Foto dokumentasi tidak valid');
      }
      if (file.size > MAX_SESSION_PHOTO_BYTES || file.buffer.length > MAX_SESSION_PHOTO_BYTES) {
        throw new BadRequestException('Ukuran foto maksimal 5 MB');
      }
    }

    const [slot] = await this.db
      .select({
        slotId: lessonScheduleSlots.id,
        assignmentId: studentAssignments.id,
        tutorId: studentAssignments.tutorId,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
        slotActive: lessonScheduleSlots.isActive,
        scheduleActive: lessonSchedules.isActive,
        studentLevelId: educationLevels.id,
        parentId: parentUsers.id,
        parentName: parentUsers.name,
        parentEmail: parentUsers.email,
        parentPhone: parentUsers.phone,
      })
      .from(lessonScheduleSlots)
      .innerJoin(lessonSchedules, eq(lessonScheduleSlots.scheduleId, lessonSchedules.id))
      .innerJoin(studentAssignments, eq(lessonSchedules.assignmentId, studentAssignments.id))
      .innerJoin(
        studentRegistrations,
        eq(studentAssignments.registrationId, studentRegistrations.id),
      )
      .innerJoin(students, eq(studentRegistrations.studentId, students.id))
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
      .where(eq(lessonScheduleSlots.id, scheduleSlotId))
      .limit(1);

    if (!slot) {
      throw new NotFoundException('Slot jadwal tidak ditemukan');
    }
    if (user.role === 'TUTOR' && slot.tutorId !== user.id) {
      throw new ForbiddenException('Slot jadwal bukan milik Anda');
    }
    if (!slot.slotActive || !slot.scheduleActive) {
      throw new ConflictException('Slot jadwal sudah tidak aktif');
    }

    const effectiveSchedule = await this.effectiveScheduleService.resolveForSlotDate(
      this.db,
      scheduleSlotId,
      dto.sessionDate,
    );
    if (effectiveSchedule.blocked) {
      throw new ConflictException(
        effectiveSchedule.reason === 'LEAVE'
          ? 'Sesi terblokir karena cuti pada tanggal tersebut'
          : 'Sesi terblokir karena jadwal les telah berhenti',
      );
    }
    if (dto.status !== 'CANCELLED' && dto.sessionDate > todayDateOnly()) {
      throw new ConflictException('Sesi belum dapat dicatat sebelum tanggal sesi berlangsung');
    }
    if (dayOfWeekFromDateOnly(dto.sessionDate) !== effectiveSchedule.dayOfWeek) {
      throw new BadRequestException('Tanggal sesi tidak sesuai dengan hari pada slot jadwal');
    }

    const [existing] = await this.db
      .select({ id: lessonSessions.id })
      .from(lessonSessions)
      .where(
        and(
          eq(lessonSessions.scheduleSlotId, scheduleSlotId),
          eq(lessonSessions.sessionDate, dto.sessionDate),
        ),
      )
      .limit(1);
    if (existing) {
      throw new ConflictException('Sesi untuk slot jadwal dan tanggal tersebut sudah dicatat');
    }

    const subjectRows = await this.db
      .select({
        subjectId: lessonScheduleSlotSubjects.subjectId,
        name: subjects.name,
      })
      .from(lessonScheduleSlotSubjects)
      .innerJoin(
        subjects,
        eq(lessonScheduleSlotSubjects.subjectId, subjects.id),
      )
      .where(eq(lessonScheduleSlotSubjects.scheduleSlotId, scheduleSlotId));
    if (subjectRows.length === 0) {
      throw new ConflictException('Slot jadwal belum memiliki mata pelajaran');
    }

    const sessionId = randomUUID();
    const now = new Date();
    const status: 'PENDING_VERIFICATION' | 'ABSENT' | 'CANCELLED' =
      dto.status === 'PRESENT' ? 'PENDING_VERIFICATION' : dto.status;

    let photoKey: string | null = null;
    let photoMimeType: string | null = null;
    let photoSizeBytes: number | null = null;
    let uploaded = false;

    if (isPresent && file && material) {
      const extension = extensionForPhotoMimeType(file.mimetype);
      if (!extension) {
        throw new BadRequestException('Format foto harus JPEG, PNG, atau WebP');
      }
      photoKey = `lesson-sessions/${sessionId}/${randomUUID()}.${extension}`;
      photoMimeType = file.mimetype;
      photoSizeBytes = file.buffer.length;
      await this.storage.put(photoKey, file.buffer, file.mimetype);
      uploaded = true;
    }

    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(lessonSessions).values({
          id: sessionId,
          assignmentId: slot.assignmentId,
          scheduleSlotId,
          scheduleAdjustmentId: effectiveSchedule.adjustmentId,
          studentLevelId: slot.studentLevelId,
          sessionDate: dto.sessionDate,
          startTime: effectiveSchedule.startTime,
          endTime: effectiveSchedule.endTime,
          status,
          material,
          photoKey,
          photoMimeType,
          photoSizeBytes,
          recordedBy: user.id,
          recordedAt: now,
          tutorVerifiedBy: isPresent ? slot.tutorId : null,
          tutorVerifiedAt: isPresent ? now : null,
          createdAt: now,
          updatedAt: now,
        });

        await tx.insert(lessonSessionSubjects).values(
          subjectRows.map((row) => ({
            lessonSessionId: sessionId,
            subjectId: row.subjectId,
          })),
        );
      });
    } catch (error) {
      if (uploaded && photoKey) {
        await this.storage.delete(photoKey).catch(() => undefined);
      }
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Sesi untuk slot jadwal dan tanggal tersebut sudah dicatat');
      }
      if (isPgErrorCode(error, '23514')) {
        throw new BadRequestException('Data sesi les tidak valid');
      }
      throw error;
    }

    const detail = await this.loadDetail(sessionId);

    if (user.role === 'TUTOR' && isPresent) {
      const linkPath = `/dashboard/sessions/${detail.id}`;
      const attendanceData = {
        studentName: detail.studentName,
        tutorName: detail.tutorName,
        sessionDate: detail.sessionDate,
        startTime: detail.startTime,
        endTime: detail.endTime ?? effectiveSchedule.endTime,
        subjectNames: subjectRows.map((subject) => subject.name),
        linkPath,
      };
      const content = buildAttendanceVerificationContent(attendanceData);
      await this.notificationsService.notify({
        type: 'SESSION_ATTENDANCE_VERIFICATION',
        title: content.title,
        body: content.body,
        linkPath: content.linkPath,
        entityType: 'LESSON_SESSION',
        entityId: detail.id,
        payload: attendanceData,
        recipients: [
          {
            userId: slot.parentId,
            name: slot.parentName,
            email: slot.parentEmail,
            phone: slot.parentPhone,
          },
        ],
        dedupeKey: (recipientId) =>
          `session-attendance-verification:${detail.id}:${recipientId}`,
        sendEmail: (recipient) => ({
          template: 'session-attendance-verification',
          data: { ...attendanceData, recipientName: recipient.name },
        }),
        sendWhatsApp: true,
      });
    }

    return detail;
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
    if (query.scheduleSlotId) {
      conditions.push(eq(lessonSessions.scheduleSlotId, query.scheduleSlotId));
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
    if (query.tutorId) {
      conditions.push(eq(studentAssignments.tutorId, query.tutorId));
    }
    if (query.subjectId) {
      conditions.push(
        exists(
          this.db
            .select({ sessionId: lessonSessionSubjects.lessonSessionId })
            .from(lessonSessionSubjects)
            .where(
              and(
                eq(lessonSessionSubjects.lessonSessionId, lessonSessions.id),
                eq(lessonSessionSubjects.subjectId, query.subjectId),
              ),
            ),
        ),
      );
    }
    if (query.verificationStatus === 'PARENT_PENDING') {
      conditions.push(eq(lessonSessions.status, 'PENDING_VERIFICATION'));
      conditions.push(isNull(lessonSessions.parentVerifiedAt));
    } else if (query.verificationStatus === 'VERIFIED') {
      conditions.push(isNotNull(lessonSessions.tutorVerifiedAt));
      conditions.push(isNotNull(lessonSessions.parentVerifiedAt));
    }

    const keyword = query.search?.trim();
    const searchCondition = buildSearchCondition(query.search, [
      students.name,
      users.name,
      lessonSessions.material,
    ]);
    if (keyword) {
      const pattern = `%${escapeLikePattern(keyword)}%`;
      const subjectCondition = exists(
        this.db
          .select({ sessionId: lessonSessionSubjects.lessonSessionId })
          .from(lessonSessionSubjects)
          .innerJoin(
            subjects,
            eq(lessonSessionSubjects.subjectId, subjects.id),
          )
          .where(
            and(
              eq(lessonSessionSubjects.lessonSessionId, lessonSessions.id),
              ilike(subjects.name, pattern),
            ),
          ),
      );
      conditions.push(
        searchCondition
          ? (or(searchCondition, subjectCondition) ?? subjectCondition)
          : subjectCondition,
      );
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const orderBy = query.sortBy
      ? [
          resolveOrderBy(query.sortBy, query.sortOrder, {
            allowed: {
              sessionDate: lessonSessions.sessionDate,
              startTime: lessonSessions.startTime,
              studentName: students.name,
              tutorName: users.name,
              status: lessonSessions.status,
              pricePerSession: lessonSessions.pricePerSession,
              tutorFee: lessonSessions.tutorFee,
              createdAt: lessonSessions.createdAt,
            },
            default: {
              column: lessonSessions.sessionDate,
              direction: 'desc',
            },
          }),
        ]
      : [desc(lessonSessions.sessionDate), desc(lessonSessions.startTime)];

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          session: lessonSessions,
          studentId: students.id,
          studentName: students.name,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          tutorId: users.id,
          tutorName: users.name,
          tutorAvatarKey: users.avatarKey,
          tutorUpdatedAt: users.updatedAt,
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
        .orderBy(...orderBy)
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
        .innerJoin(users, eq(studentAssignments.tutorId, users.id))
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
          {
            id: row.studentId,
            name: row.studentName,
            avatarUrl: studentAvatarUrl(
              row.studentId,
              row.studentAvatarKey,
              row.studentUpdatedAt,
            ),
          },
          {
            id: row.tutorId,
            name: row.tutorName,
            avatarUrl: userAvatarUrl(
              row.tutorId,
              row.tutorAvatarKey,
              row.tutorUpdatedAt,
            ),
          },
          subjectMap.get(row.session.id) ?? [],
        ),
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getFilterOptions(user: AuthUser): Promise<SessionFilterOptionsDto> {
    const studentConditions: SQL[] = [];
    if (user.role === 'TUTOR') {
      studentConditions.push(
        inArray(
          students.id,
          this.db
            .select({ studentId: studentRegistrations.studentId })
            .from(studentAssignments)
            .innerJoin(
              studentRegistrations,
              eq(studentAssignments.registrationId, studentRegistrations.id),
            )
            .where(eq(studentAssignments.tutorId, user.id)),
        ),
      );
    } else if (user.role === 'PARENT') {
      studentConditions.push(eq(students.parentId, user.id));
    }

    const [studentRows, tutorRows, subjectOptions] = await Promise.all([
      this.db
        .selectDistinct({
          id: students.id,
          name: students.name,
          avatarKey: students.avatarKey,
          updatedAt: students.updatedAt,
        })
        .from(students)
        .where(
          studentConditions.length > 0 ? and(...studentConditions) : undefined,
        )
        .orderBy(asc(students.name)),
      user.role === 'ADMIN'
        ? this.db
            .select({
              id: users.id,
              name: users.name,
              avatarKey: users.avatarKey,
              updatedAt: users.updatedAt,
            })
            .from(users)
            .where(eq(users.role, 'TUTOR'))
            .orderBy(asc(users.name))
        : Promise.resolve(
            [] as Array<{
              id: string;
              name: string;
              avatarKey: string | null;
              updatedAt: Date;
            }>,
          ),
      this.db
        .select({ id: subjects.id, name: subjects.name })
        .from(subjects)
        .orderBy(asc(subjects.name)),
    ]);

    return {
      students: studentRows.map((row) => ({
        id: row.id,
        name: row.name,
        avatarUrl: studentAvatarUrl(row.id, row.avatarKey, row.updatedAt),
      })),
      tutors: tutorRows.map((row) => ({
        id: row.id,
        name: row.name,
        avatarUrl: userAvatarUrl(row.id, row.avatarKey, row.updatedAt),
      })),
      subjects: subjectOptions,
    };
  }

  async findOne(user: AuthUser, id: string): Promise<LessonSessionDto> {
    const context = await this.getSessionContext(this.db, id);
    this.ensureViewAccess(user, context);
    const subjectMap = await this.loadSubjectsBySession(this.db, [id]);
    return this.mapSession(
      context.session,
      context.student,
      {
        id: context.tutorId,
        name: context.tutorName,
        avatarUrl: userAvatarUrl(
          context.tutorId,
          context.tutorAvatarKey,
          context.tutorUpdatedAt,
        ),
      },
      subjectMap.get(id) ?? [],
    );
  }

  async verifySession(
    user: AuthUser,
    id: string,
    dto: VerifySessionDto = {},
  ): Promise<LessonSessionDto> {
    const rating = dto.rating;
    const comment = normalizeRatingComment(dto.comment);
    if (comment && rating === undefined) {
      throw new BadRequestException('Rating wajib diisi jika menyertakan pesan');
    }

    await this.db.transaction(async (tx) => {
      const context = await this.getSessionContext(tx, id);

      if (user.role !== 'PARENT') {
        throw new ForbiddenException('Hanya Wali yang dapat memverifikasi sesi');
      }
      if (context.student.parentId !== user.id) {
        throw new ForbiddenException('Sesi les bukan milik anak Anda');
      }
      if (context.session.parentVerifiedAt) {
        return;
      }

      if (context.session.status !== 'PENDING_VERIFICATION') {
        throw new ConflictException('Sesi tidak menunggu verifikasi');
      }

      const now = new Date();
      await tx
        .update(lessonSessions)
        .set({
          tutorVerifiedBy:
            context.session.tutorVerifiedBy ?? context.assignment.tutorId,
          tutorVerifiedAt: context.session.tutorVerifiedAt ?? now,
          parentVerifiedBy: user.id,
          parentVerifiedAt: now,
          ...(rating !== undefined
            ? {
                parentRating: rating,
                parentRatingComment: comment,
                parentRatedAt: now,
                parentRatingUpdatedAt: null,
                parentRatingEditCount: 0,
              }
            : {}),
          updatedAt: now,
        })
        .where(eq(lessonSessions.id, id));

      const sessionDate = formatDateOnly(
        context.session.sessionDate as unknown as string | Date,
      );
      const tariff = await this.findTariff(tx, context.level.id, sessionDate);
      await tx
        .update(lessonSessions)
        .set({
          status: 'COMPLETED',
          tariffId: tariff.id,
          pricePerSession: tariff.pricePerSession,
          tutorFee: tariff.tutorFee,
          sessionDurationMinutes: tariff.sessionDurationMinutes,
          updatedAt: now,
        })
        .where(eq(lessonSessions.id, id));
    });

    return this.loadDetail(id);
  }

  async rateSession(
    user: AuthUser,
    id: string,
    dto: RateSessionDto,
  ): Promise<LessonSessionDto> {
    const comment = normalizeRatingComment(dto.comment);

    await this.db.transaction(async (tx) => {
      const context = await this.getSessionContext(tx, id);

      if (user.role !== 'PARENT') {
        throw new ForbiddenException('Hanya Wali yang dapat memberi rating sesi');
      }
      if (context.student.parentId !== user.id) {
        throw new ForbiddenException('Sesi les bukan milik anak Anda');
      }
      if (!context.session.parentVerifiedAt) {
        throw new ConflictException(
          'Sesi harus diverifikasi Wali terlebih dahulu sebelum memberi rating',
        );
      }

      const now = new Date();
      const existingRating = context.session.parentRating ?? null;

      if (existingRating === null) {
        const verifiedAt = toDate(context.session.parentVerifiedAt);
        if (now.getTime() - verifiedAt.getTime() > SESSION_RATING_WINDOW_MS) {
          throw new ConflictException(
            'Rating hanya dapat diisi dalam 7 hari setelah verifikasi Wali',
          );
        }
        await tx
          .update(lessonSessions)
          .set({
            parentRating: dto.rating,
            parentRatingComment: comment,
            parentRatedAt: now,
            parentRatingUpdatedAt: null,
            parentRatingEditCount: 0,
            updatedAt: now,
          })
          .where(eq(lessonSessions.id, id));
        return;
      }

      if ((context.session.parentRatingEditCount ?? 0) >= 1) {
        throw new ConflictException('Rating hanya dapat diubah satu kali');
      }
      const ratedAt = context.session.parentRatedAt;
      if (
        !ratedAt ||
        now.getTime() - toDate(ratedAt).getTime() > SESSION_RATING_WINDOW_MS
      ) {
        throw new ConflictException(
          'Batas waktu 7 hari untuk mengubah rating telah lewat',
        );
      }
      if (
        existingRating === dto.rating &&
        (context.session.parentRatingComment ?? null) === comment
      ) {
        return;
      }
      await tx
        .update(lessonSessions)
        .set({
          parentRating: dto.rating,
          parentRatingComment: comment,
          parentRatingUpdatedAt: now,
          parentRatingEditCount: 1,
          updatedAt: now,
        })
        .where(eq(lessonSessions.id, id));
    });

    return this.loadDetail(id);
  }

  async getPhoto(
    user: AuthUser,
    id: string,
  ): Promise<{ stream: Readable; mimeType: string }> {
    const context = await this.getSessionContext(this.db, id);
    this.ensureViewAccess(user, context);

    if (!context.session.photoKey || !context.session.photoMimeType) {
      throw new NotFoundException('Foto sesi tidak ditemukan');
    }

    const stream = await this.storage.get(context.session.photoKey);
    return { stream, mimeType: context.session.photoMimeType };
  }

  async updateAttendance(
    user: AuthUser,
    id: string,
    dto: UpdateSessionAttendanceDto,
  ): Promise<LessonSessionDto> {
    await this.db.transaction(async (tx) => {
      const context = await this.getSessionContext(tx, id);
      if (user.role !== 'ADMIN') {
        throw new ForbiddenException('Hanya Admin yang dapat mengoreksi kehadiran');
      }

      if (context.session.status === dto.status) {
        return;
      }

      const [[billedItem], [paidOutItem]] = await Promise.all([
        tx
          .select({ id: invoiceItems.id })
          .from(invoiceItems)
          .where(eq(invoiceItems.sessionId, id))
          .limit(1),
        tx
          .select({ id: tutorPayoutItems.id })
          .from(tutorPayoutItems)
          .where(eq(tutorPayoutItems.sessionId, id))
          .limit(1),
      ]);
      if (billedItem || paidOutItem) {
        throw new ConflictException(
          'Sesi sudah ditagihkan dan tidak dapat dikoreksi',
        );
      }

      const now = new Date();

      if (dto.status === 'COMPLETED') {
        if (!context.session.parentVerifiedAt) {
          throw new ConflictException(
            'Sesi harus diverifikasi Wali terlebih dahulu',
          );
        }
        if (!context.session.material || !context.session.photoKey) {
          throw new ConflictException('Sesi belum memiliki materi dan foto dokumentasi');
        }
        const sessionDate = formatDateOnly(
          context.session.sessionDate as unknown as string | Date,
        );
        const tariff = await this.findTariff(tx, context.level.id, sessionDate);
        await tx
          .update(lessonSessions)
          .set({
            status: 'COMPLETED',
            tariffId: tariff.id,
            pricePerSession: tariff.pricePerSession,
            tutorFee: tariff.tutorFee,
            sessionDurationMinutes: tariff.sessionDurationMinutes,
            tutorVerifiedBy:
              context.session.tutorVerifiedBy ?? context.assignment.tutorId,
            tutorVerifiedAt: context.session.tutorVerifiedAt ?? now,
            recordedBy: user.id,
            recordedAt: now,
            updatedAt: now,
          })
          .where(eq(lessonSessions.id, id));
        return;
      }

      if (dto.status === 'PENDING_VERIFICATION') {
        if (!context.session.material || !context.session.photoKey) {
          throw new ConflictException('Sesi belum memiliki materi dan foto dokumentasi');
        }
        await tx
          .update(lessonSessions)
          .set({
            status: 'PENDING_VERIFICATION',
            tariffId: null,
            pricePerSession: null,
            tutorFee: null,
            sessionDurationMinutes: null,
            tutorVerifiedBy: context.assignment.tutorId,
            tutorVerifiedAt: now,
            parentVerifiedBy: null,
            parentVerifiedAt: null,
            parentRating: null,
            parentRatingComment: null,
            parentRatedAt: null,
            parentRatingUpdatedAt: null,
            parentRatingEditCount: 0,
            recordedBy: user.id,
            recordedAt: now,
            updatedAt: now,
          })
          .where(eq(lessonSessions.id, id));
        return;
      }

      await tx
        .update(lessonSessions)
        .set({
          status: dto.status,
          tariffId: null,
          pricePerSession: null,
          tutorFee: null,
          sessionDurationMinutes: null,
          tutorVerifiedBy: null,
          tutorVerifiedAt: null,
          parentVerifiedBy: null,
          parentVerifiedAt: null,
          parentRating: null,
          parentRatingComment: null,
          parentRatedAt: null,
          parentRatingUpdatedAt: null,
          parentRatingEditCount: 0,
          recordedBy: user.id,
          recordedAt: now,
          updatedAt: now,
        })
        .where(eq(lessonSessions.id, id));
    });

    return this.loadDetail(id);
  }

  private async findTariff(
    db: DbReader,
    levelId: string,
    sessionDate: string,
  ): Promise<typeof educationLevelTariffs.$inferSelect> {
    const [tariff] = await db
      .select()
      .from(educationLevelTariffs)
      .where(
        and(
          eq(educationLevelTariffs.levelId, levelId),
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
    return tariff;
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
        tutorAvatarKey: users.avatarKey,
        tutorUpdatedAt: users.updatedAt,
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
      .innerJoin(
        educationLevels,
        eq(lessonSessions.studentLevelId, educationLevels.id),
      )
      .innerJoin(users, eq(studentAssignments.tutorId, users.id))
      .where(eq(lessonSessions.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Sesi les tidak ditemukan');
    }
    return row;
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
      {
        id: context.tutorId,
        name: context.tutorName,
        avatarUrl: userAvatarUrl(
          context.tutorId,
          context.tutorAvatarKey,
          context.tutorUpdatedAt,
        ),
      },
      subjectMap.get(id) ?? [],
    );
  }

  private mapSession(
    session: typeof lessonSessions.$inferSelect,
    student: {
      id: string;
      name: string;
      avatarUrl?: string | null;
      avatarKey?: string | null;
      updatedAt?: Date;
    },
    tutor: { id: string; name: string; avatarUrl: string | null },
    subjects: LessonSessionSubjectDto[],
  ): LessonSessionDto {
    const pricePerSession = toNullableNumber(session.pricePerSession);
    const tutorFee = toNullableNumber(session.tutorFee);
    const isCompleted = session.status === 'COMPLETED';

    return {
      id: session.id,
      assignmentId: session.assignmentId,
      scheduleSlotId: session.scheduleSlotId ?? null,
      scheduleAdjustmentId: session.scheduleAdjustmentId ?? null,
      studentId: student.id,
      studentName: student.name,
      studentAvatarUrl:
        student.avatarUrl !== undefined
          ? student.avatarUrl
          : studentAvatarUrl(
              student.id,
              student.avatarKey,
              student.updatedAt ?? session.updatedAt,
            ),
      tutorId: tutor.id,
      tutorName: tutor.name,
      tutorAvatarUrl: tutor.avatarUrl,
      sessionDate: formatDateOnly(session.sessionDate as unknown as string | Date),
      startTime: formatTime(session.startTime),
      endTime: session.endTime ? formatTime(session.endTime) : null,
      status: session.status,
      material: session.material ?? null,
      hasPhoto: Boolean(session.photoKey),
      subjects,
      recordedBy: session.recordedBy ?? null,
      recordedAt: session.recordedAt ? toIso(session.recordedAt) : null,
      tutorVerifiedBy: session.tutorVerifiedBy ?? null,
      tutorVerifiedAt: session.tutorVerifiedAt
        ? toIso(session.tutorVerifiedAt)
        : null,
      parentVerifiedBy: session.parentVerifiedBy ?? null,
      parentVerifiedAt: session.parentVerifiedAt
        ? toIso(session.parentVerifiedAt)
        : null,
      parentRating:
        session.parentRating === null || session.parentRating === undefined
          ? null
          : Number(session.parentRating),
      parentRatingComment: session.parentRatingComment ?? null,
      parentRatedAt: session.parentRatedAt ? toIso(session.parentRatedAt) : null,
      parentRatingUpdatedAt: session.parentRatingUpdatedAt
        ? toIso(session.parentRatingUpdatedAt)
        : null,
      parentRatingEditCount: Number(session.parentRatingEditCount ?? 0),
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
