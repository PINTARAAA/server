import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, max, sql, type SQL } from 'drizzle-orm';
import { isPgErrorCode } from '../../../common/database/pg-error.js';
import {
  detectImageMimeType,
  extensionForImageMimeType,
} from '../../../common/upload/image-upload.util.js';
import {
  CACHE_SERVICE,
  CACHE_TTL_SECONDS,
  MASTER_DATA_CACHE_NAMESPACE,
  PUBLIC_CACHE_NAMESPACE,
  hashCacheKey,
  type CacheService,
} from '../../../infrastructure/cache/index.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  educationLevelTariffs,
  grades,
} from '../../../infrastructure/database/schema/index.js';
import type { CreateEducationLevelDto, UpdateEducationLevelDto } from '../dto/education-level.dto.js';
import type {
  CreateGradeDto,
  ListEducationLevelsQueryDto,
  UpdateGradeDto,
} from '../dto/grade.dto.js';
import type { ReorderDto } from '../dto/reorder.dto.js';
import {
  STORAGE,
  type StorageService,
} from '../../../infrastructure/storage/storage.interface.js';

type EducationLevel = typeof educationLevels.$inferSelect;
type EducationLevelPublic = Omit<EducationLevel, 'thumbnailKey' | 'thumbnailMimeType'> & {
  thumbnailUrl: string | null;
};
type Grade = typeof grades.$inferSelect;
type TariffRow = typeof educationLevelTariffs.$inferSelect;
type ActiveTariff = TariffRow & { institutionFee: number };
type EducationLevelWithGrades = EducationLevelPublic & {
  grades?: Grade[];
  activeTariff?: ActiveTariff | null;
};

export type UploadedThumbnailFile = {
  buffer: Buffer;
  mimetype: string;
  size: number;
};

function normalizeDescription(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class EducationLevelsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(STORAGE) private readonly storage?: StorageService,
    @Optional() @Inject(CACHE_SERVICE) private readonly cache?: CacheService,
  ) {}

  private toPublic(row: EducationLevel): EducationLevelPublic {
    const publicRow: Partial<EducationLevel> = { ...row };
    delete publicRow.thumbnailKey;
    delete publicRow.thumbnailMimeType;
    return {
      ...(publicRow as Omit<EducationLevel, 'thumbnailKey' | 'thumbnailMimeType'>),
      thumbnailUrl: row.thumbnailKey
        ? `/public/education-levels/${row.id}/thumbnail?v=${row.updatedAt.getTime()}`
        : null,
    };
  }

  async findAll(query: ListEducationLevelsQueryDto): Promise<EducationLevelWithGrades[]> {
    const loader = () => this.loadAll(query);
    if (!this.cache) {
      return loader();
    }
    return this.cache.getOrSet(
      MASTER_DATA_CACHE_NAMESPACE,
      `levels:list:${hashCacheKey(query)}`,
      CACHE_TTL_SECONDS.masterData,
      loader,
    );
  }

  private async loadAll(query: ListEducationLevelsQueryDto): Promise<EducationLevelWithGrades[]> {
    const conditions: SQL[] = [];
    if (query.isActive !== undefined) {
      conditions.push(eq(educationLevels.isActive, query.isActive));
    }

    const rows = await this.db
      .select()
      .from(educationLevels)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(educationLevels.sortOrder), asc(educationLevels.name));

    if (rows.length === 0) {
      return [];
    }

    const levelIds = rows.map((row) => row.id);

    let gradesByLevel: Map<string, Grade[]> | undefined;
    if (query.includeGrades) {
      const gradeRows = await this.db
        .select()
        .from(grades)
        .where(inArray(grades.levelId, levelIds))
        .orderBy(asc(grades.sortOrder), asc(grades.name));

      gradesByLevel = new Map<string, Grade[]>();
      for (const grade of gradeRows) {
        const list = gradesByLevel.get(grade.levelId) ?? [];
        list.push(grade);
        gradesByLevel.set(grade.levelId, list);
      }
    }

    let activeTariffByLevel: Map<string, ActiveTariff> | undefined;
    if (query.includeActiveTariff) {
      const tariffRows = await this.db
        .selectDistinctOn([educationLevelTariffs.levelId], {
          id: educationLevelTariffs.id,
          levelId: educationLevelTariffs.levelId,
          pricePerSession: educationLevelTariffs.pricePerSession,
          tutorFee: educationLevelTariffs.tutorFee,
          sessionDurationMinutes: educationLevelTariffs.sessionDurationMinutes,
          effectiveFrom: educationLevelTariffs.effectiveFrom,
          createdAt: educationLevelTariffs.createdAt,
        })
        .from(educationLevelTariffs)
        .where(
          and(
            inArray(educationLevelTariffs.levelId, levelIds),
            sql`${educationLevelTariffs.effectiveFrom} <= current_date`,
          ),
        )
        .orderBy(
          asc(educationLevelTariffs.levelId),
          desc(educationLevelTariffs.effectiveFrom),
        );

      activeTariffByLevel = new Map<string, ActiveTariff>();
      for (const tariff of tariffRows) {
        activeTariffByLevel.set(tariff.levelId, {
          ...tariff,
          institutionFee: tariff.pricePerSession - tariff.tutorFee,
        });
      }
    }

    return rows.map((row) => {
      const result: EducationLevelWithGrades = this.toPublic(row);
      if (gradesByLevel) {
        result.grades = gradesByLevel.get(row.id) ?? [];
      }
      if (activeTariffByLevel) {
        result.activeTariff = activeTariffByLevel.get(row.id) ?? null;
      }
      return result;
    });
  }

  async create(dto: CreateEducationLevelDto): Promise<EducationLevelPublic> {
    try {
      const created = await this.db.transaction(async (tx) => {
        let sortOrder = dto.sortOrder;
        if (sortOrder === undefined) {
          const [maxRow] = await tx
            .select({ maxSortOrder: max(educationLevels.sortOrder) })
            .from(educationLevels);
          sortOrder = (maxRow?.maxSortOrder ?? 0) + 1;
        }

        const [created] = await tx
          .insert(educationLevels)
          .values({
            code: dto.code,
            name: dto.name,
            description: normalizeDescription(dto.description),
            sortOrder,
            isActive: dto.isActive ?? true,
          })
          .returning();

        if (!created) {
          throw new BadRequestException('Gagal membuat jenjang');
        }
        return created;
      });
      await this.invalidateCaches();
      return this.toPublic(created);
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Kode jenjang sudah ada');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateEducationLevelDto): Promise<EducationLevelPublic> {
    const updates: Partial<typeof educationLevels.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (dto.name !== undefined) updates.name = dto.name;
    if (dto.description !== undefined) updates.description = normalizeDescription(dto.description);
    if (dto.sortOrder !== undefined) updates.sortOrder = dto.sortOrder;
    if (dto.isActive !== undefined) updates.isActive = dto.isActive;

    try {
      const [updated] = await this.db
        .update(educationLevels)
        .set(updates)
        .where(eq(educationLevels.id, id))
        .returning();

      if (!updated) {
        throw new NotFoundException('Jenjang tidak ditemukan');
      }
      await this.invalidateCaches();
      return this.toPublic(updated);
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Kode jenjang sudah ada');
      }
      throw error;
    }
  }

  async reorderLevels(dto: ReorderDto): Promise<EducationLevelPublic[]> {
    this.ensureValidReorderIds(dto.ids, 'jenjang');

    const reordered = await this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: educationLevels.id })
        .from(educationLevels)
        .where(inArray(educationLevels.id, dto.ids));

      if (existing.length !== dto.ids.length) {
        throw new NotFoundException('Jenjang tidak ditemukan');
      }

      const now = new Date();
      for (const [index, id] of dto.ids.entries()) {
        await tx
          .update(educationLevels)
          .set({ sortOrder: index + 1, updatedAt: now })
          .where(eq(educationLevels.id, id));
      }

      const rows = await tx
        .select()
        .from(educationLevels)
        .orderBy(asc(educationLevels.sortOrder), asc(educationLevels.name));

      return rows.map((row) => this.toPublic(row));
    });

    await this.invalidateCaches();
    return reordered;
  }

  async uploadThumbnail(
    id: string,
    file?: UploadedThumbnailFile,
  ): Promise<EducationLevelPublic> {
    if (!file) {
      throw new BadRequestException('Thumbnail wajib diunggah');
    }

    const mimeType = detectImageMimeType(file.buffer);
    if (!mimeType) {
      throw new BadRequestException('Format thumbnail harus JPEG, PNG, atau WebP');
    }

    if (!this.storage) {
      throw new BadRequestException('Penyimpanan thumbnail tidak tersedia');
    }

    const [level] = await this.db
      .select()
      .from(educationLevels)
      .where(eq(educationLevels.id, id))
      .limit(1);
    if (!level) {
      throw new NotFoundException('Jenjang tidak ditemukan');
    }

    const extension = extensionForImageMimeType(mimeType);
    const thumbnailKey = `education-level-thumbnails/${id}/${randomUUID()}.${extension}`;
    await this.storage.put(thumbnailKey, file.buffer, mimeType);

    let updated: EducationLevel | undefined;
    try {
      [updated] = await this.db
        .update(educationLevels)
        .set({ thumbnailKey, thumbnailMimeType: mimeType, updatedAt: new Date() })
        .where(eq(educationLevels.id, id))
        .returning();
    } catch (error) {
      await this.storage.delete(thumbnailKey).catch(() => undefined);
      throw error;
    }

    if (!updated) {
      await this.storage.delete(thumbnailKey).catch(() => undefined);
      throw new NotFoundException('Jenjang tidak ditemukan');
    }

    if (level.thumbnailKey && level.thumbnailKey !== thumbnailKey) {
      await this.storage.delete(level.thumbnailKey).catch(() => undefined);
    }

    await this.invalidateCaches();
    return this.toPublic(updated);
  }

  async deleteThumbnail(id: string): Promise<EducationLevelPublic> {
    const [level] = await this.db
      .select()
      .from(educationLevels)
      .where(eq(educationLevels.id, id))
      .limit(1);
    if (!level) {
      throw new NotFoundException('Jenjang tidak ditemukan');
    }

    if (!level.thumbnailKey) {
      return this.toPublic(level);
    }

    const [updated] = await this.db
      .update(educationLevels)
      .set({ thumbnailKey: null, thumbnailMimeType: null, updatedAt: new Date() })
      .where(eq(educationLevels.id, id))
      .returning();
    if (!updated) {
      throw new NotFoundException('Jenjang tidak ditemukan');
    }

    if (this.storage) {
      await this.storage.delete(level.thumbnailKey).catch(() => undefined);
    }

    await this.invalidateCaches();
    return this.toPublic(updated);
  }

  async findGrades(levelId: string): Promise<Grade[]> {
    const loader = async () => {
      await this.ensureLevelExists(levelId);

      return this.db
        .select()
        .from(grades)
        .where(eq(grades.levelId, levelId))
        .orderBy(asc(grades.sortOrder), asc(grades.name));
    };
    if (!this.cache) {
      return loader();
    }
    return this.cache.getOrSet(
      MASTER_DATA_CACHE_NAMESPACE,
      `levels:grades:${levelId}`,
      CACHE_TTL_SECONDS.masterData,
      loader,
    );
  }

  async createGrade(levelId: string, dto: CreateGradeDto): Promise<Grade> {
    try {
      const created = await this.db.transaction(async (tx) => {
        const [level] = await tx
          .select({ id: educationLevels.id })
          .from(educationLevels)
          .where(eq(educationLevels.id, levelId))
          .limit(1);

        if (!level) {
          throw new NotFoundException('Jenjang tidak ditemukan');
        }

        let sortOrder = dto.sortOrder;
        if (sortOrder === undefined) {
          const [maxRow] = await tx
            .select({ maxSortOrder: max(grades.sortOrder) })
            .from(grades)
            .where(eq(grades.levelId, levelId));
          sortOrder = (maxRow?.maxSortOrder ?? 0) + 1;
        }

        const [created] = await tx
          .insert(grades)
          .values({
            levelId,
            name: dto.name,
            sortOrder,
          })
          .returning();

        if (!created) {
          throw new BadRequestException('Gagal membuat kelas');
        }
        return created;
      });
      await this.invalidateCaches();
      return created;
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Nama kelas sudah ada di jenjang tersebut');
      }
      throw error;
    }
  }

  async reorderGrades(levelId: string, dto: ReorderDto): Promise<Grade[]> {
    this.ensureValidReorderIds(dto.ids, 'kelas');

    const reordered = await this.db.transaction(async (tx) => {
      const [level] = await tx
        .select({ id: educationLevels.id })
        .from(educationLevels)
        .where(eq(educationLevels.id, levelId))
        .limit(1);

      if (!level) {
        throw new NotFoundException('Jenjang tidak ditemukan');
      }

      const existing = await tx
        .select({ id: grades.id, levelId: grades.levelId })
        .from(grades)
        .where(inArray(grades.id, dto.ids));

      const existingById = new Map(existing.map((grade) => [grade.id, grade.levelId]));
      const missingIds = dto.ids.filter((id) => !existingById.has(id));
      if (missingIds.length > 0) {
        throw new NotFoundException('Kelas tidak ditemukan');
      }

      const wrongLevelIds = dto.ids.filter((id) => existingById.get(id) !== levelId);
      if (wrongLevelIds.length > 0) {
        throw new BadRequestException('Kelas tidak termasuk dalam jenjang tersebut');
      }

      const now = new Date();
      for (const [index, id] of dto.ids.entries()) {
        await tx
          .update(grades)
          .set({ sortOrder: index + 1, updatedAt: now })
          .where(eq(grades.id, id));
      }

      return tx
        .select()
        .from(grades)
        .where(eq(grades.levelId, levelId))
        .orderBy(asc(grades.sortOrder), asc(grades.name));
    });

    await this.invalidateCaches();
    return reordered;
  }

  async updateGrade(id: string, dto: UpdateGradeDto): Promise<Grade> {
    const updates: Partial<typeof grades.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (dto.name !== undefined) updates.name = dto.name;
    if (dto.sortOrder !== undefined) updates.sortOrder = dto.sortOrder;
    if (dto.isActive !== undefined) updates.isActive = dto.isActive;

    try {
      const [updated] = await this.db
        .update(grades)
        .set(updates)
        .where(eq(grades.id, id))
        .returning();

      if (!updated) {
        throw new NotFoundException('Kelas tidak ditemukan');
      }
      await this.invalidateCaches();
      return updated;
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Nama kelas sudah ada di jenjang tersebut');
      }
      throw error;
    }
  }

  private async invalidateCaches(): Promise<void> {
    if (!this.cache) {
      return;
    }
    await Promise.all([
      this.cache.invalidateNamespace(MASTER_DATA_CACHE_NAMESPACE),
      this.cache.invalidateNamespace(PUBLIC_CACHE_NAMESPACE),
    ]);
  }

  async ensureLevelExists(id: string): Promise<void> {
    const [level] = await this.db
      .select({ id: educationLevels.id })
      .from(educationLevels)
      .where(eq(educationLevels.id, id))
      .limit(1);

    if (!level) {
      throw new NotFoundException('Jenjang tidak ditemukan');
    }
  }

  private ensureValidReorderIds(ids: string[], label: string): void {
    if (ids.length === 0) {
      throw new BadRequestException('Daftar ID wajib diisi');
    }
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(`ID ${label} tidak boleh duplikat`);
    }
  }
}
