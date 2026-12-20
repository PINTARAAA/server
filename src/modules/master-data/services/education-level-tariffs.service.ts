import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { and, desc, eq, lte } from 'drizzle-orm';
import { isPgErrorCode } from '../../../common/database/pg-error.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { executePaginatedList } from '../../../common/query/list-query.js';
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
import { educationLevelTariffs } from '../../../infrastructure/database/schema/index.js';
import type {
  CreateEducationLevelTariffDto,
  UpdateEducationLevelTariffDto,
} from '../dto/education-level-tariff.dto.js';
import type { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import { EducationLevelsService } from './education-levels.service.js';
import { MasterDataReferencesService } from './master-data-references.service.js';

type TariffRow = typeof educationLevelTariffs.$inferSelect;
export type TariffResponse = TariffRow & { institutionFee: number };

function toTariffResponse(row: TariffRow): TariffResponse {
  return {
    ...row,
    institutionFee: row.pricePerSession - row.tutorFee,
  };
}

@Injectable()
export class EducationLevelTariffsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly educationLevelsService: EducationLevelsService,
    private readonly referencesService: MasterDataReferencesService,
    @Optional() @Inject(CACHE_SERVICE) private readonly cache?: CacheService,
  ) {}

  async findAll(
    levelId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<TariffResponse>> {
    const loader = async () => {
      await this.educationLevelsService.ensureLevelExists(levelId);

      const result = await executePaginatedList<TariffRow>({
        db: this.db,
        table: educationLevelTariffs,
        where: eq(educationLevelTariffs.levelId, levelId),
        query,
        options: {
          sort: {
            allowed: { effectiveFrom: educationLevelTariffs.effectiveFrom },
            default: { column: educationLevelTariffs.effectiveFrom, direction: 'desc' },
          },
        },
      });

      return {
        ...result,
        data: result.data.map(toTariffResponse),
      };
    };
    if (!this.cache) {
      return loader();
    }
    return this.cache.getOrSet(
      MASTER_DATA_CACHE_NAMESPACE,
      `tariffs:list:${levelId}:${hashCacheKey(query)}`,
      CACHE_TTL_SECONDS.masterDataTariff,
      loader,
    );
  }

  async create(levelId: string, dto: CreateEducationLevelTariffDto): Promise<TariffResponse> {
    await this.educationLevelsService.ensureLevelExists(levelId);
    this.validateFee(dto.pricePerSession, dto.tutorFee);

    try {
      const [created] = await this.db
        .insert(educationLevelTariffs)
        .values({
          levelId,
          pricePerSession: dto.pricePerSession,
          tutorFee: dto.tutorFee,
          sessionDurationMinutes: dto.sessionDurationMinutes ?? 90,
          effectiveFrom: dto.effectiveFrom,
        })
        .returning();

      if (!created) {
        throw new BadRequestException('Gagal membuat tarif');
      }
      await this.invalidateCaches();
      return toTariffResponse(created);
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Tarif dengan tanggal mulai berlaku tersebut sudah ada untuk jenjang ini');
      }
      if (isPgErrorCode(error, '23514')) {
        throw new BadRequestException('Nominal tarif tidak valid');
      }
      throw error;
    }
  }

  async findEffective(levelId: string, date: string): Promise<TariffResponse> {
    const loader = async () => {
      await this.educationLevelsService.ensureLevelExists(levelId);

      const [tariff] = await this.db
        .select()
        .from(educationLevelTariffs)
        .where(
          and(
            eq(educationLevelTariffs.levelId, levelId),
            lte(educationLevelTariffs.effectiveFrom, date),
          ),
        )
        .orderBy(desc(educationLevelTariffs.effectiveFrom))
        .limit(1);

      if (!tariff) {
        throw new NotFoundException('Tarif untuk tanggal tersebut tidak ditemukan');
      }
      return toTariffResponse(tariff);
    };
    if (!this.cache) {
      return loader();
    }
    return this.cache.getOrSet(
      MASTER_DATA_CACHE_NAMESPACE,
      `tariffs:effective:${levelId}:${date}`,
      CACHE_TTL_SECONDS.masterDataTariff,
      loader,
    );
  }

  async update(id: string, dto: UpdateEducationLevelTariffDto): Promise<TariffResponse> {
    const [existing] = await this.db
      .select()
      .from(educationLevelTariffs)
      .where(eq(educationLevelTariffs.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException('Tarif tidak ditemukan');
    }

    if (await this.referencesService.isTariffReferenced(id)) {
      throw new ConflictException('Tarif sudah dipakai sesi les dan tidak dapat diubah');
    }

    const pricePerSession = dto.pricePerSession ?? existing.pricePerSession;
    const tutorFee = dto.tutorFee ?? existing.tutorFee;
    const sessionDurationMinutes =
      dto.sessionDurationMinutes ?? existing.sessionDurationMinutes;
    this.validateFee(pricePerSession, tutorFee);

    try {
      const [updated] = await this.db
        .update(educationLevelTariffs)
        .set({
          pricePerSession,
          tutorFee,
          sessionDurationMinutes,
        })
        .where(eq(educationLevelTariffs.id, id))
        .returning();

      if (!updated) {
        throw new NotFoundException('Tarif tidak ditemukan');
      }
      await this.invalidateCaches();
      return toTariffResponse(updated);
    } catch (error) {
      if (isPgErrorCode(error, '23514')) {
        throw new BadRequestException('Nominal tarif tidak valid');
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

  private validateFee(pricePerSession: number, tutorFee: number): void {
    if (tutorFee > pricePerSession) {
      throw new BadRequestException('Honor tutor tidak boleh melebihi tarif wali murid');
    }
  }
}
