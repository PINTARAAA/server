import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { and, asc, eq, inArray, type SQL } from 'drizzle-orm';
import { isPgErrorCode } from '../../../common/database/pg-error.js';
import type { PaginatedResult } from '../../../common/interfaces/paginated-result.interface.js';
import { executePaginatedList } from '../../../common/query/list-query.js';
import {
  CACHE_SERVICE,
  CACHE_TTL_SECONDS,
  MASTER_DATA_CACHE_NAMESPACE,
  hashCacheKey,
  type CacheService,
} from '../../../infrastructure/cache/index.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  subjectLevels,
  subjects,
} from '../../../infrastructure/database/schema/index.js';
import type { CreateSubjectDto, ListSubjectsQueryDto, UpdateSubjectDto } from '../dto/subject.dto.js';
import { MasterDataReferencesService } from './master-data-references.service.js';

type SubjectRow = typeof subjects.$inferSelect;
export type SubjectResponse = SubjectRow & {
  levelIds: string[];
  levels: Array<{ id: string; code: string; name: string }>;
};

@Injectable()
export class SubjectsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly referencesService: MasterDataReferencesService,
    @Optional() @Inject(CACHE_SERVICE) private readonly cache?: CacheService,
  ) {}

  async findAll(query: ListSubjectsQueryDto): Promise<PaginatedResult<SubjectResponse>> {
    const loader = () => this.loadAll(query);
    if (!this.cache) {
      return loader();
    }
    return this.cache.getOrSet(
      MASTER_DATA_CACHE_NAMESPACE,
      `subjects:list:${hashCacheKey(query)}`,
      CACHE_TTL_SECONDS.masterData,
      loader,
    );
  }

  private async loadAll(query: ListSubjectsQueryDto): Promise<PaginatedResult<SubjectResponse>> {
    const conditions: SQL[] = [];
    if (query.isActive !== undefined) {
      conditions.push(eq(subjects.isActive, query.isActive));
    }
    if (query.levelId) {
      const levelId = query.levelId;
      conditions.push(
        inArray(
          subjects.id,
          this.db
            .select({ subjectId: subjectLevels.subjectId })
            .from(subjectLevels)
            .where(eq(subjectLevels.levelId, levelId)),
        ),
      );
    }

    const result = await executePaginatedList<SubjectRow>({
      db: this.db,
      table: subjects,
      where: conditions.length > 0 ? and(...conditions) : undefined,
      query,
      options: {
        search: { term: query.search, columns: [subjects.name, subjects.code] },
        sort: {
          allowed: {
            code: subjects.code,
            name: subjects.name,
            isActive: subjects.isActive,
            createdAt: subjects.createdAt,
            updatedAt: subjects.updatedAt,
          },
          default: { column: subjects.name, direction: 'asc' },
        },
      },
    });

    return {
      ...result,
      data: await this.attachLevels(result.data),
    };
  }

  async findOne(id: string): Promise<SubjectResponse> {
    const loader = async () => {
      const [subject] = await this.db.select().from(subjects).where(eq(subjects.id, id)).limit(1);
      if (!subject) {
        throw new NotFoundException('Mata pelajaran tidak ditemukan');
      }

      const [enriched] = await this.attachLevels([subject]);
      return enriched!;
    };
    if (!this.cache) {
      return loader();
    }
    return this.cache.getOrSet(
      MASTER_DATA_CACHE_NAMESPACE,
      `subjects:detail:${id}`,
      CACHE_TTL_SECONDS.masterData,
      loader,
    );
  }

  async create(dto: CreateSubjectDto): Promise<SubjectResponse> {
    let subjectId: string;

    try {
      subjectId = await this.db.transaction(async (tx) => {
        await this.ensureLevelsExist(tx, dto.levelIds);

        const [created] = await tx
          .insert(subjects)
          .values({
            code: dto.code,
            name: dto.name,
            isActive: dto.isActive ?? true,
          })
          .returning({ id: subjects.id });

        if (!created) {
          throw new BadRequestException('Gagal membuat mata pelajaran');
        }

        await tx.insert(subjectLevels).values(
          dto.levelIds.map((levelId) => ({
            subjectId: created.id,
            levelId,
          })),
        );

        return created.id;
      });
    } catch (error) {
      if (isPgErrorCode(error, '23505')) {
        throw new ConflictException('Kode mata pelajaran sudah ada');
      }
      throw error;
    }

    await this.invalidateCache();
    return this.findOne(subjectId);
  }

  async update(id: string, dto: UpdateSubjectDto): Promise<SubjectResponse> {
    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Mata pelajaran tidak ditemukan');
      }

      if (dto.levelIds) {
        await this.ensureLevelsExist(tx, dto.levelIds);

        const currentRelations = await tx
          .select({ levelId: subjectLevels.levelId })
          .from(subjectLevels)
          .where(eq(subjectLevels.subjectId, id));

        const currentSet = new Set(currentRelations.map((relation) => relation.levelId));
        const nextSet = new Set(dto.levelIds);
        const removedLevelIds = [...currentSet].filter((levelId) => !nextSet.has(levelId));
        const addedLevelIds = [...nextSet].filter((levelId) => !currentSet.has(levelId));

        if (
          removedLevelIds.length > 0 &&
          (await this.referencesService.isSubjectLevelReferenced(id, removedLevelIds))
        ) {
          throw new ConflictException(
            'Relasi mata pelajaran dan jenjang masih dipakai data tutor atau siswa',
          );
        }

        if (removedLevelIds.length > 0) {
          await tx
            .delete(subjectLevels)
            .where(
              and(
                eq(subjectLevels.subjectId, id),
                inArray(subjectLevels.levelId, removedLevelIds),
              ),
            );
        }

        if (addedLevelIds.length > 0) {
          await tx.insert(subjectLevels).values(
            addedLevelIds.map((levelId) => ({
              subjectId: id,
              levelId,
            })),
          );
        }
      }

      const updates: Partial<typeof subjects.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (dto.name !== undefined) updates.name = dto.name;
      if (dto.isActive !== undefined) updates.isActive = dto.isActive;

      await tx.update(subjects).set(updates).where(eq(subjects.id, id));
    });

    await this.invalidateCache();
    return this.findOne(id);
  }

  private async invalidateCache(): Promise<void> {
    await this.cache?.invalidateNamespace(MASTER_DATA_CACHE_NAMESPACE);
  }

  private async ensureLevelsExist(
    tx: Pick<DrizzleDB, 'select'>,
    levelIds: string[],
  ): Promise<void> {
    const foundLevels = await tx
      .select({ id: educationLevels.id })
      .from(educationLevels)
      .where(inArray(educationLevels.id, levelIds));

    const foundIds = new Set(foundLevels.map((level) => level.id));
    const missingIds = levelIds.filter((levelId) => !foundIds.has(levelId));
    if (missingIds.length > 0) {
      throw new NotFoundException(`Jenjang tidak ditemukan: ${missingIds.join(', ')}`);
    }
  }

  private async attachLevels(rows: SubjectRow[]): Promise<SubjectResponse[]> {
    if (rows.length === 0) {
      return [];
    }

    const subjectIds = rows.map((row) => row.id);
    const relationRows = await this.db
      .select({
        subjectId: subjectLevels.subjectId,
        id: educationLevels.id,
        code: educationLevels.code,
        name: educationLevels.name,
      })
      .from(subjectLevels)
      .innerJoin(educationLevels, eq(subjectLevels.levelId, educationLevels.id))
      .where(inArray(subjectLevels.subjectId, subjectIds))
      .orderBy(asc(educationLevels.sortOrder), asc(educationLevels.name));

    const levelsBySubject = new Map<string, Array<{ id: string; code: string; name: string }>>();
    for (const relation of relationRows) {
      const level = {
        id: relation.id,
        code: relation.code,
        name: relation.name,
      };
      const list = levelsBySubject.get(relation.subjectId) ?? [];
      list.push(level);
      levelsBySubject.set(relation.subjectId, list);
    }

    return rows.map((row) => {
      const levels = levelsBySubject.get(row.id) ?? [];
      return {
        ...row,
        levelIds: levels.map((level) => level.id),
        levels,
      };
    });
  }
}
