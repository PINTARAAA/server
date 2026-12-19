import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { PaginatedResult } from '../../common/interfaces/paginated-result.interface.js';
import { userAvatarUrl } from '../../common/upload/avatar.util.js';
import { buildSearchCondition, resolveOrderBy } from '../../common/query/list-query.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  subjects,
  subjectLevels,
  tutorAvailabilities,
  tutorProfiles,
  tutorSubjects,
  users,
} from '../../infrastructure/database/schema/index.js';
import type { ListTutorsQueryDto } from './dto/list-tutors-query.dto.js';
import type { ReplaceTutorAvailabilityDto } from './dto/replace-tutor-availability.dto.js';
import type { ReplaceTutorSubjectsDto } from './dto/replace-tutor-subjects.dto.js';
import type { UpdateTutorProfileDto } from './dto/update-tutor-profile.dto.js';
import type {
  TutorAvailabilityDto,
  TutorProfileDetailDto,
  TutorSubjectDto,
  TutorSummaryDto,
} from './dto/tutor-response.dto.js';

type DbReader = Pick<DrizzleDB, 'select'>;

type ProfileContextRow = {
  userId: string;
  role: string;
  name: string;
  avatarKey: string | null;
  userUpdatedAt: Date;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  bio: string | null;
  lastEducation: string | null;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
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

function normalizeNullableText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class TutorsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async getMe(user: AuthUser): Promise<TutorProfileDetailDto> {
    return this.loadDetail(user.id, true);
  }

  async updateMe(user: AuthUser, dto: UpdateTutorProfileDto): Promise<TutorProfileDetailDto> {
    return this.updateProfile(user.id, dto, true);
  }

  async replaceMySubjects(
    user: AuthUser,
    dto: ReplaceTutorSubjectsDto,
  ): Promise<TutorSubjectDto[]> {
    return this.replaceSubjects(user.id, dto);
  }

  async replaceMyAvailability(
    user: AuthUser,
    dto: ReplaceTutorAvailabilityDto,
  ): Promise<TutorAvailabilityDto[]> {
    return this.replaceAvailability(user.id, dto);
  }

  async findAll(query: ListTutorsQueryDto): Promise<PaginatedResult<TutorSummaryDto>> {
    const conditions: SQL[] = [eq(users.role, 'TUTOR')];
    if (query.status) {
      conditions.push(eq(users.status, query.status));
    }
    if (query.subjectId || query.levelId) {
      const pairConditions: SQL[] = [];
      if (query.subjectId) {
        pairConditions.push(eq(tutorSubjects.subjectId, query.subjectId));
      }
      if (query.levelId) {
        pairConditions.push(eq(tutorSubjects.levelId, query.levelId));
      }
      conditions.push(
        inArray(
          users.id,
          this.db
            .select({ tutorId: tutorSubjects.tutorId })
            .from(tutorSubjects)
            .where(and(...pairConditions)),
        ),
      );
    }

    const searchCondition = buildSearchCondition(query.search, [
      users.name,
      users.email,
      users.phone,
    ]);
    if (searchCondition) {
      conditions.push(searchCondition);
    }

    const where = and(...conditions);
    const orderBy = resolveOrderBy(query.sortBy, query.sortOrder, {
      allowed: {
        name: users.name,
        email: users.email,
        phone: users.phone,
        status: users.status,
        createdAt: tutorProfiles.createdAt,
        updatedAt: tutorProfiles.updatedAt,
      },
      default: { column: tutorProfiles.createdAt, direction: 'desc' },
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const rowsQuery = this.db
      .select({
        userId: users.id,
        name: users.name,
        avatarKey: users.avatarKey,
        userUpdatedAt: users.updatedAt,
        email: users.email,
        phone: users.phone,
        status: users.status,
        bio: tutorProfiles.bio,
        lastEducation: tutorProfiles.lastEducation,
        latitude: tutorProfiles.latitude,
        subjectCount: sql<number>`(select count(*)::int from tutor_subjects ts where ts.tutor_id = ${users.id})`,
        availabilityCount: sql<number>`(select count(*)::int from tutor_availabilities ta where ta.tutor_id = ${users.id})`,
        createdAt: tutorProfiles.createdAt,
        updatedAt: tutorProfiles.updatedAt,
      })
      .from(users)
      .innerJoin(tutorProfiles, eq(tutorProfiles.userId, users.id))
      .where(where)
      .orderBy(orderBy)
      .limit(limit)
      .offset((page - 1) * limit);

    const countQuery = this.db
      .select({ total: count() })
      .from(users)
      .innerJoin(tutorProfiles, eq(tutorProfiles.userId, users.id))
      .where(where);

    const [rows, [totalRow]] = await Promise.all([rowsQuery, countQuery]);
    const total = Number(totalRow?.total ?? 0);

    return {
      data: rows.map((row) => ({
        userId: row.userId,
        name: row.name,
        avatarUrl: userAvatarUrl(row.userId, row.avatarKey, row.userUpdatedAt),
        email: row.email,
        phone: row.phone,
        status: row.status,
        bio: row.bio,
        lastEducation: row.lastEducation,
        subjectCount: Number(row.subjectCount ?? 0),
        availabilityCount: Number(row.availabilityCount ?? 0),
        hasLocation: row.latitude !== null,
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(userId: string): Promise<TutorProfileDetailDto> {
    return this.loadDetail(userId, false);
  }

  async updateProfileForAdmin(
    userId: string,
    dto: UpdateTutorProfileDto,
  ): Promise<TutorProfileDetailDto> {
    return this.updateProfile(userId, dto, false);
  }

  async replaceSubjectsForAdmin(
    userId: string,
    dto: ReplaceTutorSubjectsDto,
  ): Promise<TutorSubjectDto[]> {
    return this.replaceSubjects(userId, dto);
  }

  async replaceAvailabilityForAdmin(
    userId: string,
    dto: ReplaceTutorAvailabilityDto,
  ): Promise<TutorAvailabilityDto[]> {
    return this.replaceAvailability(userId, dto);
  }

  private async loadProfileContext(userId: string): Promise<ProfileContextRow | undefined> {
    const [row] = await this.db
      .select({
        userId: users.id,
        role: users.role,
        name: users.name,
        avatarKey: users.avatarKey,
        userUpdatedAt: users.updatedAt,
        email: users.email,
        phone: users.phone,
        status: users.status,
        bio: tutorProfiles.bio,
        lastEducation: tutorProfiles.lastEducation,
        address: tutorProfiles.address,
        latitude: tutorProfiles.latitude,
        longitude: tutorProfiles.longitude,
        createdAt: tutorProfiles.createdAt,
        updatedAt: tutorProfiles.updatedAt,
      })
      .from(users)
      .innerJoin(tutorProfiles, eq(tutorProfiles.userId, users.id))
      .where(eq(users.id, userId))
      .limit(1);

    return row;
  }

  private async ensureProfileForTutor(userId: string): Promise<void> {
    const [user] = await this.db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user || user.role !== 'TUTOR') {
      throw new NotFoundException('Tutor tidak ditemukan');
    }

    const [profile] = await this.db
      .select({ userId: tutorProfiles.userId })
      .from(tutorProfiles)
      .where(eq(tutorProfiles.userId, userId))
      .limit(1);

    if (!profile) {
      await this.db
        .insert(tutorProfiles)
        .values({ userId })
        .onConflictDoNothing();
    }
  }

  private async getProfileRowForUpdate(
    userId: string,
    createIfMissing: boolean,
  ): Promise<ProfileContextRow> {
    let row = await this.loadProfileContext(userId);

    if (!row && createIfMissing) {
      await this.ensureProfileForTutor(userId);
      row = await this.loadProfileContext(userId);
    }

    if (!row || row.role !== 'TUTOR') {
      throw new NotFoundException('Tutor tidak ditemukan');
    }

    return row;
  }

  private async loadDetail(
    userId: string,
    createIfMissing: boolean,
  ): Promise<TutorProfileDetailDto> {
    let row = await this.loadProfileContext(userId);

    if (!row && createIfMissing) {
      await this.ensureProfileForTutor(userId);
      row = await this.loadProfileContext(userId);
    }

    if (!row || row.role !== 'TUTOR') {
      throw new NotFoundException('Tutor tidak ditemukan');
    }

    const [subjectsRows, availabilityRows] = await Promise.all([
      this.db
        .select({
          subjectId: subjects.id,
          subjectCode: subjects.code,
          subjectName: subjects.name,
          levelId: educationLevels.id,
          levelCode: educationLevels.code,
          levelName: educationLevels.name,
        })
        .from(tutorSubjects)
        .innerJoin(subjects, eq(tutorSubjects.subjectId, subjects.id))
        .innerJoin(educationLevels, eq(tutorSubjects.levelId, educationLevels.id))
        .where(eq(tutorSubjects.tutorId, userId))
        .orderBy(
          asc(educationLevels.sortOrder),
          asc(educationLevels.name),
          asc(subjects.name),
        ),
      this.db
        .select({
          id: tutorAvailabilities.id,
          dayOfWeek: tutorAvailabilities.dayOfWeek,
          startTime: tutorAvailabilities.startTime,
          endTime: tutorAvailabilities.endTime,
        })
        .from(tutorAvailabilities)
        .where(eq(tutorAvailabilities.tutorId, userId))
        .orderBy(
          asc(tutorAvailabilities.dayOfWeek),
          asc(tutorAvailabilities.startTime),
        ),
    ]);

    return {
      userId: row.userId,
      name: row.name,
      avatarUrl: userAvatarUrl(row.userId, row.avatarKey, row.userUpdatedAt),
      email: row.email,
      phone: row.phone,
      status: row.status,
      bio: row.bio,
      lastEducation: row.lastEducation,
      address: row.address,
      latitude: toNullableNumber(row.latitude),
      longitude: toNullableNumber(row.longitude),
      subjects: subjectsRows.map((subject) => ({
        subjectId: subject.subjectId,
        subjectCode: subject.subjectCode,
        subjectName: subject.subjectName,
        levelId: subject.levelId,
        levelCode: subject.levelCode,
        levelName: subject.levelName,
      })),
      availability: availabilityRows.map((slot) => ({
        id: slot.id,
        dayOfWeek: slot.dayOfWeek,
        startTime: formatTime(slot.startTime),
        endTime: formatTime(slot.endTime),
      })),
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }

  private async updateProfile(
    userId: string,
    dto: UpdateTutorProfileDto,
    createIfMissing: boolean,
  ): Promise<TutorProfileDetailDto> {
    const row = await this.getProfileRowForUpdate(userId, createIfMissing);

    const existingLatitude = toNullableNumber(row.latitude);
    const existingLongitude = toNullableNumber(row.longitude);
    const finalLatitude =
      dto.latitude === undefined ? existingLatitude : dto.latitude;
    const finalLongitude =
      dto.longitude === undefined ? existingLongitude : dto.longitude;

    const bothNull = finalLatitude === null && finalLongitude === null;
    const bothSet =
      typeof finalLatitude === 'number' && typeof finalLongitude === 'number';

    if (!bothNull && !bothSet) {
      throw new BadRequestException(
        'Latitude dan longitude harus diisi keduanya atau dikosongkan keduanya',
      );
    }

    if (bothSet) {
      if (
        !Number.isFinite(finalLatitude) ||
        finalLatitude < -90 ||
        finalLatitude > 90
      ) {
        throw new BadRequestException('Latitude harus di antara -90 dan 90');
      }
      if (
        !Number.isFinite(finalLongitude) ||
        finalLongitude < -180 ||
        finalLongitude > 180
      ) {
        throw new BadRequestException('Longitude harus di antara -180 dan 180');
      }
    }

    const updates: Partial<typeof tutorProfiles.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (dto.bio !== undefined) {
      updates.bio = normalizeNullableText(dto.bio);
    }
    if (dto.lastEducation !== undefined) {
      const lastEducation = normalizeNullableText(dto.lastEducation);
      if (!lastEducation) {
        throw new BadRequestException('Pendidikan terakhir wajib diisi');
      }
      updates.lastEducation = lastEducation;
    }
    if (dto.address !== undefined) {
      updates.address = normalizeNullableText(dto.address);
    }
    if (dto.latitude !== undefined || dto.longitude !== undefined) {
      updates.latitude = finalLatitude === null ? null : String(finalLatitude);
      updates.longitude = finalLongitude === null ? null : String(finalLongitude);
    }

    await this.db
      .update(tutorProfiles)
      .set(updates)
      .where(eq(tutorProfiles.userId, userId));

    return this.loadDetail(userId, false);
  }

  private async assertTutorExists(tx: DbReader, userId: string): Promise<void> {
    const [user] = await tx
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user || user.role !== 'TUTOR') {
      throw new NotFoundException('Tutor tidak ditemukan');
    }
  }

  private async replaceSubjects(
    userId: string,
    dto: ReplaceTutorSubjectsDto,
  ): Promise<TutorSubjectDto[]> {
    const pairs = dto.subjects ?? [];
    const seenPairs = new Set<string>();
    for (const pair of pairs) {
      const key = `${pair.subjectId}:${pair.levelId}`;
      if (seenPairs.has(key)) {
        throw new BadRequestException(
          'Pasangan mata pelajaran dan jenjang tidak boleh duplikat',
        );
      }
      seenPairs.add(key);
    }

    await this.db.transaction(async (tx) => {
      await this.assertTutorExists(tx, userId);

      if (pairs.length > 0) {
        const subjectIds = [...new Set(pairs.map((pair) => pair.subjectId))];
        const levelIds = [...new Set(pairs.map((pair) => pair.levelId))];

        const foundSubjects = await tx
          .select({ id: subjects.id })
          .from(subjects)
          .where(inArray(subjects.id, subjectIds));
        const foundSubjectIds = new Set(foundSubjects.map((subject) => subject.id));
        const missingSubjectIds = subjectIds.filter((id) => !foundSubjectIds.has(id));
        if (missingSubjectIds.length > 0) {
          throw new NotFoundException(
            `Mata pelajaran tidak ditemukan: ${missingSubjectIds.join(', ')}`,
          );
        }

        const foundLevels = await tx
          .select({ id: educationLevels.id })
          .from(educationLevels)
          .where(inArray(educationLevels.id, levelIds));
        const foundLevelIds = new Set(foundLevels.map((level) => level.id));
        const missingLevelIds = levelIds.filter((id) => !foundLevelIds.has(id));
        if (missingLevelIds.length > 0) {
          throw new NotFoundException(
            `Jenjang tidak ditemukan: ${missingLevelIds.join(', ')}`,
          );
        }

        const relationRows = await tx
          .select({
            subjectId: subjectLevels.subjectId,
            levelId: subjectLevels.levelId,
          })
          .from(subjectLevels)
          .where(
            and(
              inArray(subjectLevels.subjectId, subjectIds),
              inArray(subjectLevels.levelId, levelIds),
            ),
          );
        const availablePairs = new Set(
          relationRows.map((relation) => `${relation.subjectId}:${relation.levelId}`),
        );
        if (pairs.some((pair) => !availablePairs.has(`${pair.subjectId}:${pair.levelId}`))) {
          throw new ConflictException(
            'Pasangan mata pelajaran dan jenjang tidak tersedia',
          );
        }
      }

      await tx.delete(tutorSubjects).where(eq(tutorSubjects.tutorId, userId));

      if (pairs.length > 0) {
        await tx.insert(tutorSubjects).values(
          pairs.map((pair) => ({
            tutorId: userId,
            subjectId: pair.subjectId,
            levelId: pair.levelId,
          })),
        );
      }
    });

    return this.loadSubjects(userId);
  }

  private async loadSubjects(userId: string): Promise<TutorSubjectDto[]> {
    const rows = await this.db
      .select({
        subjectId: subjects.id,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        levelId: educationLevels.id,
        levelCode: educationLevels.code,
        levelName: educationLevels.name,
      })
      .from(tutorSubjects)
      .innerJoin(subjects, eq(tutorSubjects.subjectId, subjects.id))
      .innerJoin(educationLevels, eq(tutorSubjects.levelId, educationLevels.id))
      .where(eq(tutorSubjects.tutorId, userId))
      .orderBy(
        asc(educationLevels.sortOrder),
        asc(educationLevels.name),
        asc(subjects.name),
      );

    return rows.map((subject) => ({
      subjectId: subject.subjectId,
      subjectCode: subject.subjectCode,
      subjectName: subject.subjectName,
      levelId: subject.levelId,
      levelCode: subject.levelCode,
      levelName: subject.levelName,
    }));
  }

  private async replaceAvailability(
    userId: string,
    dto: ReplaceTutorAvailabilityDto,
  ): Promise<TutorAvailabilityDto[]> {
    const slots = dto.slots ?? [];

    for (const slot of slots) {
      if (!Number.isInteger(slot.dayOfWeek) || slot.dayOfWeek < 1 || slot.dayOfWeek > 7) {
        throw new BadRequestException('dayOfWeek harus di antara 1 dan 7');
      }
      if (!TIME_PATTERN.test(slot.startTime) || !TIME_PATTERN.test(slot.endTime)) {
        throw new BadRequestException('Format jam harus HH:mm (00:00-23:59)');
      }
      if (slot.endTime <= slot.startTime) {
        throw new BadRequestException(
          'Waktu selesai harus lebih besar dari waktu mulai',
        );
      }
    }

    const slotsByDay = new Map<number, typeof slots>();
    for (const slot of slots) {
      const daySlots = slotsByDay.get(slot.dayOfWeek) ?? [];
      daySlots.push(slot);
      slotsByDay.set(slot.dayOfWeek, daySlots);
    }

    for (const daySlots of slotsByDay.values()) {
      const sorted = [...daySlots].sort(
        (a, b) =>
          a.startTime.localeCompare(b.startTime) ||
          a.endTime.localeCompare(b.endTime),
      );
      for (let index = 1; index < sorted.length; index += 1) {
        if (sorted[index]!.startTime < sorted[index - 1]!.endTime) {
          throw new BadRequestException(
            'Slot ketersediaan waktu tidak boleh saling tumpang tindih',
          );
        }
      }
    }

    await this.db.transaction(async (tx) => {
      await this.assertTutorExists(tx, userId);
      await tx.delete(tutorAvailabilities).where(eq(tutorAvailabilities.tutorId, userId));

      if (slots.length > 0) {
        await tx.insert(tutorAvailabilities).values(
          slots.map((slot) => ({
            tutorId: userId,
            dayOfWeek: slot.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
          })),
        );
      }
    });

    return this.loadAvailability(userId);
  }

  private async loadAvailability(userId: string): Promise<TutorAvailabilityDto[]> {
    const rows = await this.db
      .select({
        id: tutorAvailabilities.id,
        dayOfWeek: tutorAvailabilities.dayOfWeek,
        startTime: tutorAvailabilities.startTime,
        endTime: tutorAvailabilities.endTime,
      })
      .from(tutorAvailabilities)
      .where(eq(tutorAvailabilities.tutorId, userId))
      .orderBy(
        asc(tutorAvailabilities.dayOfWeek),
        asc(tutorAvailabilities.startTime),
      );

    return rows.map((slot) => ({
      id: slot.id,
      dayOfWeek: slot.dayOfWeek,
      startTime: formatTime(slot.startTime),
      endTime: formatTime(slot.endTime),
    }));
  }
}
