import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, max, sql, type SQL } from 'drizzle-orm';
import { isPgErrorCode } from '../../../common/database/pg-error.js';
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

type EducationLevel = typeof educationLevels.$inferSelect;
type Grade = typeof grades.$inferSelect;
type TariffRow = typeof educationLevelTariffs.$inferSelect;
type ActiveTariff = TariffRow & { institutionFee: number };
type EducationLevelWithGrades = EducationLevel & {
  grades?: Grade[];
  activeTariff?: ActiveTariff | null;
};

@Injectable()
export class EducationLevelsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async findAll(query: ListEducationLevelsQueryDto): Promise<EducationLevelWithGrades[]> {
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
      return rows;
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
      const result: EducationLevelWithGrades = { ...row };
      if (gradesByLevel) {
        result.grades = gradesByLevel.get(row.id) ?? [];
      }
      if (activeTariffByLevel) {
        result.activeTariff = activeTariffByLevel.get(row.id) ?? null;
      }
      return result;
    });
  }

  async create(dto: CreateEducationLevelDto): Promise<EducationLevel> {
    try {
      return await this.db.transaction(async (tx) => {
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
            sortOrder,
            isActive: dto.isActive ?? true,
          })
          .returning();

        if (!created) {
          throw new BadRequestException('Gagal membuat jenjang');
        }
        return created;
      });
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Kode jenjang sudah ada');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateEducationLevelDto): Promise<EducationLevel> {
    const updates: Partial<typeof educationLevels.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (dto.name !== undefined) updates.name = dto.name;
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
      return updated;
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Kode jenjang sudah ada');
      }
      throw error;
    }
  }

  async reorderLevels(dto: ReorderDto): Promise<EducationLevel[]> {
    this.ensureValidReorderIds(dto.ids, 'jenjang');

    return this.db.transaction(async (tx) => {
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

      return tx
        .select()
        .from(educationLevels)
        .orderBy(asc(educationLevels.sortOrder), asc(educationLevels.name));
    });
  }

  async findGrades(levelId: string): Promise<Grade[]> {
    await this.ensureLevelExists(levelId);

    return this.db
      .select()
      .from(grades)
      .where(eq(grades.levelId, levelId))
      .orderBy(asc(grades.sortOrder), asc(grades.name));
  }

  async createGrade(levelId: string, dto: CreateGradeDto): Promise<Grade> {
    try {
      return await this.db.transaction(async (tx) => {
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
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Nama kelas sudah ada di jenjang tersebut');
      }
      throw error;
    }
  }

  async reorderGrades(levelId: string, dto: ReorderDto): Promise<Grade[]> {
    this.ensureValidReorderIds(dto.ids, 'kelas');

    return this.db.transaction(async (tx) => {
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
      return updated;
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Nama kelas sudah ada di jenjang tersebut');
      }
      throw error;
    }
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
