import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, desc, eq, isNull, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { isPgErrorCode } from '../../../common/database/pg-error.js';
import { buildSearchCondition } from '../../../common/query/list-query.js';
import { studentAvatarUrl, userAvatarUrl } from '../../../common/upload/avatar.util.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  grades,
  lessonScheduleSlotSubjects,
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
  type OfferStatus,
} from '../../../infrastructure/database/schema/index.js';
import type { CreateOfferDto } from '../dto/create-offer.dto.js';
import type { ListOffersQueryDto } from '../dto/list-offers-query.dto.js';
import type {
  OfferSummaryDto,
  TutorOfferDetailDto,
} from '../dto/offer-response.dto.js';
import { buildTutorOfferContent } from '../../notifications/notification-content.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { normalizeTime, slotsOverlap } from '../matching.util.js';

const parentUsers = alias(users, 'parent_users');

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNumber(value: string | number): number {
  return Number(value);
}

interface OfferContext {
  offer: typeof tutorOffers.$inferSelect;
  registration: typeof studentRegistrations.$inferSelect;
  student: typeof students.$inferSelect;
  grade: typeof grades.$inferSelect;
  level: typeof educationLevels.$inferSelect;
  tutor: typeof users.$inferSelect;
  parent: typeof users.$inferSelect;
  slot: typeof registrationScheduleSlots.$inferSelect;
  assignmentId: string | null;
  scheduleSlotId: string | null;
}

@Injectable()
export class OffersService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly notificationsService: NotificationsService,
  ) {}

  async findAll(
    user: AuthUser,
    query: ListOffersQueryDto,
  ): Promise<PaginatedResult<OfferSummaryDto>> {
    const conditions: SQL[] = [];
    if (user.role === 'TUTOR') {
      conditions.push(eq(tutorOffers.tutorId, user.id));
    }
    if (query.status) {
      conditions.push(eq(tutorOffers.status, query.status));
    }
    if (query.registrationId) {
      conditions.push(eq(registrationScheduleSlots.registrationId, query.registrationId));
    }
    if (query.registrationSlotId) {
      conditions.push(eq(tutorOffers.registrationSlotId, query.registrationSlotId));
    }
    const searchCondition = buildSearchCondition(query.search, [
      students.name,
      users.name,
    ]);
    if (searchCondition) {
      conditions.push(searchCondition);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, [totalRow]] = await Promise.all([
      this.db
        .select({
          offer: tutorOffers,
          registrationId: registrationScheduleSlots.registrationId,
          studentName: students.name,
          studentId: students.id,
          studentAvatarKey: students.avatarKey,
          studentUpdatedAt: students.updatedAt,
          tutorName: users.name,
          tutorAvatarKey: users.avatarKey,
          tutorUpdatedAt: users.updatedAt,
          assignmentId: lessonSchedules.assignmentId,
          scheduleSlotId: lessonScheduleSlots.id,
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
        .leftJoin(
          lessonScheduleSlots,
          eq(lessonScheduleSlots.acceptedOfferId, tutorOffers.id),
        )
        .leftJoin(
          lessonSchedules,
          eq(lessonScheduleSlots.scheduleId, lessonSchedules.id),
        )
        .where(where)
        .orderBy(desc(tutorOffers.createdAt))
        .limit(limit)
        .offset((page - 1) * limit),
      this.db
        .select({ total: count() })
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
        .where(where),
    ]);
    const total = Number(totalRow?.total ?? 0);

    return {
      data: rows.map((row) =>
        this.mapSummary(row.offer, {
          registrationId: row.registrationId,
          studentName: row.studentName,
          studentAvatarUrl: studentAvatarUrl(
            row.studentId,
            row.studentAvatarKey,
            row.studentUpdatedAt,
          ),
          tutorName: row.tutorName,
          tutorAvatarUrl: userAvatarUrl(
            row.offer.tutorId,
            row.tutorAvatarKey,
            row.tutorUpdatedAt,
          ),
          assignmentId: row.assignmentId ?? null,
          scheduleSlotId: row.scheduleSlotId ?? null,
        }),
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(user: AuthUser, id: string): Promise<TutorOfferDetailDto> {
    const { offer, detail } = await this.loadDetail(id);
    this.ensureCanView(user, offer.tutorId);
    return detail;
  }

  async createOffer(
    user: AuthUser,
    registrationId: string,
    slotId: string,
    dto: CreateOfferDto,
  ): Promise<TutorOfferDetailDto> {
    const createdId = await this.db.transaction(async (tx) => {
      const [registration] = await tx
        .select({
          id: studentRegistrations.id,
          status: studentRegistrations.status,
        })
        .from(studentRegistrations)
        .where(eq(studentRegistrations.id, registrationId))
        .limit(1);

      if (!registration) {
        throw new NotFoundException('Pendaftaran tidak ditemukan');
      }
      if (registration.status !== 'VERIFIED') {
        throw new ConflictException('Pendaftaran belum diverifikasi');
      }

      const [slot] = await tx
        .select({ id: registrationScheduleSlots.id })
        .from(registrationScheduleSlots)
        .where(
          and(
            eq(registrationScheduleSlots.id, slotId),
            eq(registrationScheduleSlots.registrationId, registrationId),
          ),
        )
        .limit(1);

      if (!slot) {
        throw new NotFoundException('Slot jadwal tidak ditemukan');
      }

      const [acceptedOffer] = await tx
        .select({ id: tutorOffers.id })
        .from(tutorOffers)
        .where(
          and(
            eq(tutorOffers.registrationSlotId, slotId),
            eq(tutorOffers.status, 'ACCEPTED'),
            isNull(tutorOffers.supersededAt),
          ),
        )
        .limit(1);
      if (acceptedOffer) {
        throw new ConflictException('Slot jadwal sudah aktif');
      }

      const [activeSlot] = await tx
        .select({ id: lessonScheduleSlots.id })
        .from(lessonScheduleSlots)
        .innerJoin(
          tutorOffers,
          eq(lessonScheduleSlots.acceptedOfferId, tutorOffers.id),
        )
        .where(
          and(
            eq(lessonScheduleSlots.registrationSlotId, slotId),
            eq(lessonScheduleSlots.isActive, true),
            isNull(tutorOffers.supersededAt),
          ),
        )
        .limit(1);
      if (activeSlot) {
        throw new ConflictException('Slot jadwal sudah aktif');
      }

      const [pendingOffer] = await tx
        .select({ id: tutorOffers.id })
        .from(tutorOffers)
        .where(
          and(
            eq(tutorOffers.registrationSlotId, slotId),
            eq(tutorOffers.status, 'PENDING'),
          ),
        )
        .limit(1);
      if (pendingOffer) {
        throw new ConflictException(
          'Slot jadwal sudah memiliki tawaran menunggu',
        );
      }

      const [tutor] = await tx
        .select({
          id: users.id,
          role: users.role,
          status: users.status,
        })
        .from(users)
        .where(eq(users.id, dto.tutorId))
        .limit(1);

      if (!tutor || tutor.role !== 'TUTOR') {
        throw new NotFoundException('Tutor tidak ditemukan');
      }
      if (tutor.status !== 'ACTIVE') {
        throw new ConflictException('Tutor tidak aktif');
      }

      const [existingOffer] = await tx
        .select({ id: tutorOffers.id })
        .from(tutorOffers)
        .where(
          and(
            eq(tutorOffers.registrationSlotId, slotId),
            eq(tutorOffers.tutorId, dto.tutorId),
          ),
        )
        .limit(1);

      if (existingOffer) {
        throw new ConflictException(
          'Tutor sudah pernah ditawari untuk slot ini',
        );
      }

      const now = new Date();
      try {
        const [created] = await tx
          .insert(tutorOffers)
          .values({
            registrationSlotId: slotId,
            tutorId: dto.tutorId,
            offeredBy: user.id,
            status: 'PENDING',
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: tutorOffers.id });

        if (!created) {
          throw new ConflictException('Gagal membuat tawaran');
        }
        return created.id;
      } catch (error) {
        if (isPgErrorCode(error, '23505')) {
          throw new ConflictException(
            'Sudah ada tawaran menunggu untuk slot ini',
          );
        }
        throw error;
      }
    });

    const { detail, tutorEmail } = await this.loadDetail(createdId);
    const linkPath = `/dashboard/offers/${detail.id}`;
    const offerData = {
      studentName: detail.student.name,
      gradeName: detail.student.gradeName,
      levelName: detail.student.levelName,
      dayOfWeek: detail.scheduleSlot.dayOfWeek,
      startTime: detail.scheduleSlot.startTime,
      endTime: detail.scheduleSlot.endTime,
      subjectNames: detail.scheduleSlot.subjects.map((subject) => subject.name),
      linkPath,
    };
    const content = buildTutorOfferContent(offerData);
    await this.notificationsService.notify({
      type: 'TUTOR_OFFER',
      title: content.title,
      body: content.body,
      linkPath: content.linkPath,
      entityType: 'TUTOR_OFFER',
      entityId: detail.id,
      payload: offerData,
      recipients: [
        {
          userId: detail.tutorId,
          name: detail.tutorName,
          email: tutorEmail,
        },
      ],
      dedupeKey: (recipientId) => `tutor-offer:${detail.id}:${recipientId}`,
      sendEmail: (recipient) => ({
        template: 'tutor-offer',
        data: { ...offerData, recipientName: recipient.name },
      }),
    });
    return detail;
  }

  async accept(user: AuthUser, id: string): Promise<TutorOfferDetailDto> {
    await this.db.transaction(async (tx) => {
      const [offer] = await tx
        .select()
        .from(tutorOffers)
        .where(eq(tutorOffers.id, id))
        .limit(1);

      if (!offer) {
        throw new NotFoundException('Tawaran tidak ditemukan');
      }
      if (offer.tutorId !== user.id) {
        throw new ForbiddenException('Tawaran bukan milik Anda');
      }
      if (offer.status !== 'PENDING') {
        throw new ConflictException('Tawaran sudah tidak berstatus PENDING');
      }

      const [tutor] = await tx
        .select({ id: users.id, status: users.status })
        .from(users)
        .where(eq(users.id, offer.tutorId))
        .limit(1);

      if (!tutor) {
        throw new NotFoundException('Tutor tidak ditemukan');
      }
      if (tutor.status !== 'ACTIVE') {
        throw new ConflictException('Akun tutor tidak aktif');
      }

      const [slot] = await tx
        .select()
        .from(registrationScheduleSlots)
        .where(eq(registrationScheduleSlots.id, offer.registrationSlotId))
        .limit(1);

      if (!slot) {
        throw new NotFoundException('Slot jadwal tidak ditemukan');
      }

      const [registration] = await tx
        .select({
          id: studentRegistrations.id,
          status: studentRegistrations.status,
        })
        .from(studentRegistrations)
        .where(eq(studentRegistrations.id, slot.registrationId))
        .limit(1);

      if (!registration) {
        throw new NotFoundException('Pendaftaran tidak ditemukan');
      }
      if (registration.status !== 'VERIFIED') {
        throw new ConflictException('Pendaftaran tidak lagi berstatus VERIFIED');
      }

      const [acceptedOffer] = await tx
        .select({ id: tutorOffers.id })
        .from(tutorOffers)
        .where(
          and(
            eq(tutorOffers.registrationSlotId, slot.id),
            eq(tutorOffers.status, 'ACCEPTED'),
            isNull(tutorOffers.supersededAt),
          ),
        )
        .limit(1);
      if (acceptedOffer) {
        throw new ConflictException('Slot jadwal sudah aktif');
      }

      const [activeSlot] = await tx
        .select({ id: lessonScheduleSlots.id })
        .from(lessonScheduleSlots)
        .innerJoin(
          tutorOffers,
          eq(lessonScheduleSlots.acceptedOfferId, tutorOffers.id),
        )
        .where(
          and(
            eq(lessonScheduleSlots.registrationSlotId, slot.id),
            eq(lessonScheduleSlots.isActive, true),
            isNull(tutorOffers.supersededAt),
          ),
        )
        .limit(1);
      if (activeSlot) {
        throw new ConflictException('Slot jadwal sudah aktif');
      }

      const activeScheduleSlots = await tx
        .select({
          dayOfWeek: lessonScheduleSlots.dayOfWeek,
          startTime: lessonScheduleSlots.startTime,
          endTime: lessonScheduleSlots.endTime,
          tutorId: studentAssignments.tutorId,
          registrationId: studentAssignments.registrationId,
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
          tutorOffers,
          eq(lessonScheduleSlots.acceptedOfferId, tutorOffers.id),
        )
        .where(
          and(
            eq(lessonSchedules.isActive, true),
            eq(lessonScheduleSlots.isActive, true),
            isNull(tutorOffers.supersededAt),
            or(
              eq(studentAssignments.tutorId, offer.tutorId),
              eq(studentAssignments.registrationId, slot.registrationId),
            ),
          ),
        );

      const candidateRange = {
        dayOfWeek: Number(slot.dayOfWeek),
        startTime: normalizeTime(slot.startTime),
        endTime: normalizeTime(slot.endTime),
      };
      const hasConflict = activeScheduleSlots.some((active) =>
        slotsOverlap(candidateRange, {
          dayOfWeek: Number(active.dayOfWeek),
          startTime: normalizeTime(active.startTime),
          endTime: normalizeTime(active.endTime),
        }),
      );
      if (hasConflict) {
        throw new ConflictException(
          'Jadwal rutin bentrok dengan jadwal aktif tutor atau siswa',
        );
      }

      const now = new Date();
      try {
        const [updatedOffer] = await tx
          .update(tutorOffers)
          .set({
            status: 'ACCEPTED',
            respondedAt: now,
            updatedAt: now,
          })
          .where(and(eq(tutorOffers.id, id), eq(tutorOffers.status, 'PENDING')))
          .returning({ id: tutorOffers.id });

        if (!updatedOffer) {
          throw new ConflictException('Tawaran sudah tidak berstatus PENDING');
        }

        const [existingAssignment] = await tx
          .select({ id: studentAssignments.id })
          .from(studentAssignments)
          .where(
            and(
              eq(studentAssignments.registrationId, slot.registrationId),
              eq(studentAssignments.tutorId, offer.tutorId),
            ),
          )
          .limit(1);

        let assignmentId: string;
        if (existingAssignment) {
          assignmentId = existingAssignment.id;
        } else {
          const [createdAssignment] = await tx
            .insert(studentAssignments)
            .values({
              registrationId: slot.registrationId,
              tutorId: offer.tutorId,
              assignedAt: now,
              createdAt: now,
              updatedAt: now,
            })
            .returning({ id: studentAssignments.id });
          if (!createdAssignment) {
            throw new BadRequestException('Gagal membuat penugasan');
          }
          assignmentId = createdAssignment.id;
        }

        const [existingSchedule] = await tx
          .select({ id: lessonSchedules.id })
          .from(lessonSchedules)
          .where(eq(lessonSchedules.assignmentId, assignmentId))
          .limit(1);

        let scheduleId: string;
        if (existingSchedule) {
          scheduleId = existingSchedule.id;
          await tx
            .update(lessonSchedules)
            .set({ isActive: true, updatedAt: now })
            .where(eq(lessonSchedules.id, scheduleId));
        } else {
          const [createdSchedule] = await tx
            .insert(lessonSchedules)
            .values({
              assignmentId,
              isActive: true,
              createdAt: now,
              updatedAt: now,
            })
            .returning({ id: lessonSchedules.id });
          if (!createdSchedule) {
            throw new BadRequestException('Gagal membuat jadwal rutin');
          }
          scheduleId = createdSchedule.id;
        }

        const [scheduleSlot] = await tx
          .insert(lessonScheduleSlots)
          .values({
            scheduleId,
            registrationSlotId: slot.id,
            acceptedOfferId: offer.id,
            dayOfWeek: Number(slot.dayOfWeek),
            startTime: normalizeTime(slot.startTime),
            endTime: normalizeTime(slot.endTime),
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: lessonScheduleSlots.id });

        if (!scheduleSlot) {
          throw new BadRequestException('Gagal membuat slot jadwal rutin');
        }

        const subjectRows = await tx
          .select({ subjectId: registrationScheduleSlotSubjects.subjectId })
          .from(registrationScheduleSlotSubjects)
          .where(eq(registrationScheduleSlotSubjects.slotId, slot.id));

        if (subjectRows.length > 0) {
          await tx.insert(lessonScheduleSlotSubjects).values(
            subjectRows.map((row) => ({
              scheduleSlotId: scheduleSlot.id,
              subjectId: row.subjectId,
            })),
          );
        }
      } catch (error) {
        if (isPgErrorCode(error, '23505')) {
          throw new ConflictException('Slot jadwal sudah aktif atau bentrok');
        }
        throw error;
      }
    });

    const { detail } = await this.loadDetail(id);
    return detail;
  }

  async reject(user: AuthUser, id: string): Promise<TutorOfferDetailDto> {
    await this.db.transaction(async (tx) => {
      const [offer] = await tx
        .select()
        .from(tutorOffers)
        .where(eq(tutorOffers.id, id))
        .limit(1);

      if (!offer) {
        throw new NotFoundException('Tawaran tidak ditemukan');
      }
      if (offer.tutorId !== user.id) {
        throw new ForbiddenException('Tawaran bukan milik Anda');
      }
      if (offer.status !== 'PENDING') {
        throw new ConflictException('Tawaran sudah tidak berstatus PENDING');
      }

      const now = new Date();
      const [updatedOffer] = await tx
        .update(tutorOffers)
        .set({
          status: 'REJECTED',
          respondedAt: now,
          updatedAt: now,
        })
        .where(and(eq(tutorOffers.id, id), eq(tutorOffers.status, 'PENDING')))
        .returning({ id: tutorOffers.id });

      if (!updatedOffer) {
        throw new ConflictException('Tawaran sudah tidak berstatus PENDING');
      }
    });

    const { detail } = await this.loadDetail(id);
    return detail;
  }

  private ensureCanView(user: AuthUser, offerTutorId: string): void {
    if (user.role === 'TUTOR' && offerTutorId !== user.id) {
      throw new ForbiddenException('Tawaran bukan milik Anda');
    }
  }

  private mapSummary(
    offer: typeof tutorOffers.$inferSelect,
    context: {
      registrationId: string;
      studentName: string;
      studentAvatarUrl: string | null;
      tutorName: string;
      tutorAvatarUrl: string | null;
      assignmentId: string | null;
      scheduleSlotId: string | null;
    },
  ): OfferSummaryDto {
    return {
      id: offer.id,
      registrationId: context.registrationId,
      registrationSlotId: offer.registrationSlotId,
      tutorId: offer.tutorId,
      studentName: context.studentName,
      studentAvatarUrl: context.studentAvatarUrl,
      tutorName: context.tutorName,
      tutorAvatarUrl: context.tutorAvatarUrl,
      assignmentId: context.assignmentId,
      scheduleSlotId: context.scheduleSlotId,
      status: offer.status as OfferStatus,
      respondedAt: offer.respondedAt ? toIso(offer.respondedAt) : null,
      supersededAt: offer.supersededAt ? toIso(offer.supersededAt) : null,
      createdAt: toIso(offer.createdAt),
      updatedAt: toIso(offer.updatedAt),
    };
  }

  private async loadDetail(
    id: string,
  ): Promise<{
    offer: typeof tutorOffers.$inferSelect;
    detail: TutorOfferDetailDto;
    tutorEmail: string | null;
  }> {
    const [contextRows, subjectRows, assignmentRows] = await Promise.all([
      this.db
        .select({
          offer: tutorOffers,
          slot: registrationScheduleSlots,
          registration: studentRegistrations,
          student: students,
          grade: grades,
          level: educationLevels,
          tutor: users,
          parent: parentUsers,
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
        .innerJoin(grades, eq(students.gradeId, grades.id))
        .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
        .innerJoin(users, eq(tutorOffers.tutorId, users.id))
        .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
        .where(eq(tutorOffers.id, id))
        .limit(1),
      this.db
        .select({
          id: subjects.id,
          name: subjects.name,
        })
        .from(registrationScheduleSlotSubjects)
        .innerJoin(
          subjects,
          eq(registrationScheduleSlotSubjects.subjectId, subjects.id),
        )
        .innerJoin(
          tutorOffers,
          eq(
            registrationScheduleSlotSubjects.slotId,
            tutorOffers.registrationSlotId,
          ),
        )
        .where(eq(tutorOffers.id, id))
        .orderBy(asc(subjects.name)),
      this.db
        .select({
          assignmentId: lessonSchedules.assignmentId,
          scheduleSlotId: lessonScheduleSlots.id,
        })
        .from(lessonScheduleSlots)
        .innerJoin(
          lessonSchedules,
          eq(lessonScheduleSlots.scheduleId, lessonSchedules.id),
        )
        .where(eq(lessonScheduleSlots.acceptedOfferId, id))
        .limit(1),
    ]);

    const context = contextRows[0] as OfferContext | undefined;
    if (!context) {
      throw new NotFoundException('Tawaran tidak ditemukan');
    }

    const { offer, student, grade, level, tutor, parent, slot } = context;
    const assignment = assignmentRows[0];
    const detail: TutorOfferDetailDto = {
      id: offer.id,
      registrationId: slot.registrationId,
      registrationSlotId: offer.registrationSlotId,
      tutorId: offer.tutorId,
      studentName: student.name,
      studentAvatarUrl: studentAvatarUrl(
        student.id,
        student.avatarKey,
        student.updatedAt,
      ),
      tutorName: tutor.name,
      tutorAvatarUrl: userAvatarUrl(tutor.id, tutor.avatarKey, tutor.updatedAt),
      assignmentId: assignment?.assignmentId ?? null,
      scheduleSlotId: assignment?.scheduleSlotId ?? null,
      status: offer.status as OfferStatus,
      respondedAt: offer.respondedAt ? toIso(offer.respondedAt) : null,
      supersededAt: offer.supersededAt ? toIso(offer.supersededAt) : null,
      createdAt: toIso(offer.createdAt),
      updatedAt: toIso(offer.updatedAt),
      student: {
        id: student.id,
        name: student.name,
        avatarUrl: studentAvatarUrl(
          student.id,
          student.avatarKey,
          student.updatedAt,
        ),
        gradeName: grade.name,
        levelName: level.name,
      },
      parent: {
        id: parent.id,
        name: parent.name,
        avatarUrl: userAvatarUrl(parent.id, parent.avatarKey, parent.updatedAt),
        email: parent.email ?? null,
        phone: parent.phone ?? null,
      },
      scheduleSlot: {
        id: slot.id,
        dayOfWeek: Number(slot.dayOfWeek),
        startTime: normalizeTime(slot.startTime),
        endTime: normalizeTime(slot.endTime),
        subjects: subjectRows.map((subject) => ({
          id: subject.id,
          name: subject.name,
        })),
      },
      location: {
        address: student.address,
        latitude: toNumber(student.latitude),
        longitude: toNumber(student.longitude),
      },
    };

    return { offer, detail, tutorEmail: tutor.email ?? null };
  }
}
