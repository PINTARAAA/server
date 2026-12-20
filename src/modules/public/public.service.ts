import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Readable } from 'node:stream';
import { BRAND_NAME, CONTACT } from '../../common/brand.js';
import {
  CACHE_SERVICE,
  CACHE_TTL_SECONDS,
  PUBLIC_CACHE_NAMESPACE,
  PUBLIC_LANDING_CACHE_KEY,
  type CacheService,
} from '../../infrastructure/cache/index.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  educationLevelTariffs,
  lessonSessions,
  studentRegistrations,
  tutorProfiles,
  users,
} from '../../infrastructure/database/schema/index.js';
import {
  STORAGE,
  type StorageService,
} from '../../infrastructure/storage/storage.interface.js';
import type {
  PublicLandingResponseDto,
  PublicLandingServiceDto,
  PublicLandingStatsDto,
  PublicTutorDto,
} from './dto/public-landing-response.dto.js';

type ActiveTariffRow = {
  levelId: string;
  pricePerSession: number;
  sessionDurationMinutes: number;
};

function toNullableNumber(
  value: string | number | null | undefined,
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeNullableText(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class PublicService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(STORAGE) private readonly storage: StorageService,
    @Optional() @Inject(CACHE_SERVICE) private readonly cache?: CacheService,
  ) {}

  async getLanding(): Promise<PublicLandingResponseDto> {
    const data = this.cache
      ? await this.cache.getOrSet(
          PUBLIC_CACHE_NAMESPACE,
          PUBLIC_LANDING_CACHE_KEY,
          CACHE_TTL_SECONDS.publicLanding,
          () => this.loadLandingData(),
        )
      : await this.loadLandingData();

    return {
      ...data,
      generatedAt: new Date().toISOString(),
    };
  }

  private async loadLandingData(): Promise<Omit<PublicLandingResponseDto, 'generatedAt'>> {
    const [stats, services, tutors] = await Promise.all([
      this.loadStats(),
      this.loadServices(),
      this.loadTutors(),
    ]);

    return {
      brand: {
        name: BRAND_NAME,
        contact: { ...CONTACT },
      },
      stats,
      services,
      tutors,
    };
  }

  async getEducationLevelThumbnail(
    levelId: string,
  ): Promise<{ stream: Readable; mimeType: string }> {
    const [row] = await this.db
      .select({
        thumbnailKey: educationLevels.thumbnailKey,
        thumbnailMimeType: educationLevels.thumbnailMimeType,
      })
      .from(educationLevels)
      .where(eq(educationLevels.id, levelId))
      .limit(1);

    if (!row?.thumbnailKey || !row.thumbnailMimeType) {
      throw new NotFoundException('Thumbnail jenjang tidak ditemukan');
    }

    try {
      const stream = await this.storage.get(row.thumbnailKey);
      return { stream, mimeType: row.thumbnailMimeType };
    } catch {
      throw new NotFoundException('Thumbnail jenjang tidak ditemukan');
    }
  }

  async getTutorAvatar(
    userId: string,
  ): Promise<{ stream: Readable; mimeType: string }> {
    const [row] = await this.db
      .select({
        avatarKey: users.avatarKey,
        avatarMimeType: users.avatarMimeType,
      })
      .from(users)
      .where(
        and(
          eq(users.id, userId),
          eq(users.role, 'TUTOR'),
          eq(users.status, 'ACTIVE'),
        ),
      )
      .limit(1);

    if (!row?.avatarKey || !row.avatarMimeType) {
      throw new NotFoundException('Foto profil tutor tidak ditemukan');
    }

    try {
      const stream = await this.storage.get(row.avatarKey);
      return { stream, mimeType: row.avatarMimeType };
    } catch {
      throw new NotFoundException('Foto profil tutor tidak ditemukan');
    }
  }

  private async loadStats(): Promise<PublicLandingStatsDto> {
    const [studentRows, tutorRows, ratingRows] = await Promise.all([
      this.db
        .select({
          count: sql<number>`count(distinct ${studentRegistrations.studentId})::int`,
        })
        .from(studentRegistrations)
        .where(eq(studentRegistrations.status, 'VERIFIED')),
      this.db
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(users)
        .where(and(eq(users.role, 'TUTOR'), eq(users.status, 'ACTIVE'))),
      this.db
        .select({
          average: sql<
            string | null
          >`round(avg(${lessonSessions.parentRating})::numeric, 1)`,
          count: sql<number>`count(${lessonSessions.parentRating})::int`,
        })
        .from(lessonSessions)
        .where(
          and(
            eq(lessonSessions.status, 'COMPLETED'),
            isNotNull(lessonSessions.parentRating),
          ),
        ),
    ]);

    return {
      students: Number(studentRows[0]?.count ?? 0),
      tutors: Number(tutorRows[0]?.count ?? 0),
      rating: toNullableNumber(ratingRows[0]?.average),
      ratingCount: Number(ratingRows[0]?.count ?? 0),
    };
  }

  private async loadServices(): Promise<PublicLandingServiceDto[]> {
    const levels = await this.db
      .select({
        id: educationLevels.id,
        code: educationLevels.code,
        name: educationLevels.name,
        description: educationLevels.description,
        thumbnailKey: educationLevels.thumbnailKey,
        updatedAt: educationLevels.updatedAt,
      })
      .from(educationLevels)
      .where(eq(educationLevels.isActive, true))
      .orderBy(asc(educationLevels.sortOrder), asc(educationLevels.name));

    if (levels.length === 0) {
      return [];
    }

    const tariffs: ActiveTariffRow[] = await this.db
      .selectDistinctOn([educationLevelTariffs.levelId], {
        levelId: educationLevelTariffs.levelId,
        pricePerSession: educationLevelTariffs.pricePerSession,
        sessionDurationMinutes: educationLevelTariffs.sessionDurationMinutes,
      })
      .from(educationLevelTariffs)
      .where(
        and(
          inArray(
            educationLevelTariffs.levelId,
            levels.map((level) => level.id),
          ),
          sql`${educationLevelTariffs.effectiveFrom} <= current_date`,
        ),
      )
      .orderBy(
        asc(educationLevelTariffs.levelId),
        desc(educationLevelTariffs.effectiveFrom),
      );

    const tariffByLevel = new Map(
      tariffs.map((tariff) => [tariff.levelId, tariff]),
    );

    return levels.flatMap((level) => {
      const tariff = tariffByLevel.get(level.id);
      if (!tariff) {
        return [];
      }
      return [
        {
          levelCode: level.code,
          levelName: level.name,
          description: normalizeNullableText(level.description),
          thumbnailUrl: level.thumbnailKey
            ? `/public/education-levels/${level.id}/thumbnail?v=${level.updatedAt.getTime()}`
            : null,
          pricePerSession: Number(tariff.pricePerSession),
          sessionDurationMinutes: Number(tariff.sessionDurationMinutes),
        },
      ];
    });
  }

  private async loadTutors(): Promise<PublicTutorDto[]> {
    const rows = await this.db
      .select({
        id: users.id,
        name: users.name,
        lastEducation: tutorProfiles.lastEducation,
        avatarKey: users.avatarKey,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .innerJoin(tutorProfiles, eq(tutorProfiles.userId, users.id))
      .where(and(eq(users.role, 'TUTOR'), eq(users.status, 'ACTIVE')))
      .orderBy(asc(users.name));

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      lastEducation: normalizeNullableText(row.lastEducation),
      avatarUrl: row.avatarKey
        ? `/public/tutors/${row.id}/avatar?v=${row.updatedAt.getTime()}`
        : null,
    }));
  }
}
