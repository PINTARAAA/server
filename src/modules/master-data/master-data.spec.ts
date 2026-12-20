import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { isValidDateOnly } from '../../common/validators/is-date-only.validator.js';
import type { CacheService } from '../../infrastructure/cache/index.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { EducationLevelsService } from './services/education-levels.service.js';
import { EducationLevelTariffsService } from './services/education-level-tariffs.service.js';
import { MasterDataReferencesService } from './services/master-data-references.service.js';
import { SubjectsService } from './services/subjects.service.js';

function createSelectChain(rows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  return { select: vi.fn().mockReturnValue({ from }) };
}

describe('date-only validation', () => {
  it('accepts valid YYYY-MM-DD dates', () => {
    expect(isValidDateOnly('2026-02-28')).toBe(true);
    expect(isValidDateOnly('2028-02-29')).toBe(true);
  });

  it('rejects invalid formats and calendar dates', () => {
    expect(isValidDateOnly('2026-2-8')).toBe(false);
    expect(isValidDateOnly('2026-02-30')).toBe(false);
    expect(isValidDateOnly('2026-01-01T00:00:00Z')).toBe(false);
  });
});

describe('EducationLevelsService', () => {
  it('maps duplicate level code to 409', async () => {
    const returning = vi.fn().mockRejectedValue({ code: '23505' });
    const values = vi.fn().mockReturnValue({ returning });
    const insert = vi.fn().mockReturnValue({ values });
    const from = vi.fn().mockResolvedValue([{ maxSortOrder: 0 }]);
    const select = vi.fn().mockReturnValue({ from });
    const tx = { select, insert };
    const db = {
      transaction: vi.fn(async (callback: (trx: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new EducationLevelsService(db as unknown as DrizzleDB);

    await expect(
      service.create({ code: 'SD', name: 'Sekolah Dasar' }),
    ).rejects.toThrow(ConflictException);
  });

  it('assigns max sortOrder + 1 when creating a level without sortOrder', async () => {
    const created = {
      id: 'level-id',
      code: 'SD',
      name: 'Sekolah Dasar',
      sortOrder: 5,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const returning = vi.fn().mockResolvedValue([created]);
    const values = vi.fn().mockReturnValue({ returning });
    const insert = vi.fn().mockReturnValue({ values });
    const from = vi.fn().mockResolvedValue([{ maxSortOrder: 4 }]);
    const select = vi.fn().mockReturnValue({ from });
    const tx = { select, insert };
    const db = {
      transaction: vi.fn(async (callback: (trx: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const invalidateNamespace = vi.fn(async () => undefined);
    const service = new EducationLevelsService(
      db as unknown as DrizzleDB,
      undefined,
      { invalidateNamespace } as unknown as CacheService,
    );

    await expect(service.create({ code: 'SD', name: 'Sekolah Dasar' })).resolves.toEqual({
      ...created,
      thumbnailUrl: null,
    });
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({ sortOrder: 5 }),
    );
    expect(invalidateNamespace).toHaveBeenCalledWith('master-data');
    expect(invalidateNamespace).toHaveBeenCalledWith('public');
  });

  it('stores a normalized description when creating a level', async () => {
    const created = {
      id: 'level-id',
      code: 'SD',
      name: 'Sekolah Dasar',
      description: 'Deskripsi SD',
      thumbnailKey: null,
      thumbnailMimeType: null,
      sortOrder: 1,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const returning = vi.fn().mockResolvedValue([created]);
    const values = vi.fn().mockReturnValue({ returning });
    const insert = vi.fn().mockReturnValue({ values });
    const from = vi.fn().mockResolvedValue([{ maxSortOrder: 0 }]);
    const select = vi.fn().mockReturnValue({ from });
    const tx = { select, insert };
    const db = {
      transaction: vi.fn(async (callback: (trx: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new EducationLevelsService(db as unknown as DrizzleDB);

    const result = await service.create({
      code: 'SD',
      name: 'Sekolah Dasar',
      description: '  Deskripsi SD  ',
    });

    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Deskripsi SD' }),
    );
    expect(result).toEqual({
      id: created.id,
      code: created.code,
      name: created.name,
      description: created.description,
      sortOrder: created.sortOrder,
      isActive: created.isActive,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      thumbnailUrl: null,
    });
    expect(result).not.toHaveProperty('thumbnailKey');
  });

  it('uploads a thumbnail and replaces the previous file', async () => {
    const now = new Date();
    const level = {
      id: 'level-id',
      code: 'SD',
      name: 'Sekolah Dasar',
      description: null,
      thumbnailKey: 'education-level-thumbnails/level-id/old.png',
      thumbnailMimeType: 'image/png',
      sortOrder: 1,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const updated = {
      ...level,
      thumbnailKey: 'education-level-thumbnails/level-id/new.png',
      thumbnailMimeType: 'image/png',
      updatedAt: now,
    };
    const limit = vi.fn().mockResolvedValue([level]);
    const whereSelect = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where: whereSelect });
    const select = vi.fn().mockReturnValue({ from });
    const returning = vi.fn().mockResolvedValue([updated]);
    const whereUpdate = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where: whereUpdate });
    const update = vi.fn().mockReturnValue({ set });
    const storage = {
      put: vi.fn().mockResolvedValue(undefined),
      get: vi.fn(),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    const service = new EducationLevelsService(
      { select, update } as unknown as DrizzleDB,
      storage,
    );

    const result = await service.uploadThumbnail('level-id', {
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      mimetype: 'image/png',
      size: 8,
    });

    expect(storage.put).toHaveBeenCalledWith(
      expect.stringMatching(/^education-level-thumbnails\/level-id\/.*\.png$/),
      expect.any(Buffer),
      'image/png',
    );
    expect(storage.delete).toHaveBeenCalledWith(
      'education-level-thumbnails/level-id/old.png',
    );
    expect(result.thumbnailUrl).toBe(
      `/public/education-levels/level-id/thumbnail?v=${now.getTime()}`,
    );
  });

  it('rejects unsupported thumbnail formats', async () => {
    const service = new EducationLevelsService({} as DrizzleDB);

    await expect(
      service.uploadThumbnail('level-id', {
        buffer: Buffer.from('not an image'),
        mimetype: 'image/png',
        size: 12,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('includes the active tariff for each level when requested', async () => {
    const levelRows = [
      {
        id: 'level-1',
        code: 'SD',
        name: 'Sekolah Dasar',
        sortOrder: 1,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'level-2',
        code: 'SMP',
        name: 'Sekolah Menengah Pertama',
        sortOrder: 2,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
    const tariffRow = {
      id: 'tariff-1',
      levelId: 'level-1',
      pricePerSession: 35000,
      tutorFee: 25000,
      sessionDurationMinutes: 90,
      effectiveFrom: '2026-01-01',
      createdAt: new Date(),
    };
    const levelOrderBy = vi.fn().mockResolvedValue(levelRows);
    const levelWhere = vi.fn().mockReturnValue({ orderBy: levelOrderBy });
    const levelFrom = vi.fn().mockReturnValue({ where: levelWhere });
    const select = vi.fn().mockReturnValue({ from: levelFrom });

    const tariffOrderBy = vi.fn().mockResolvedValue([tariffRow]);
    const tariffWhere = vi.fn().mockReturnValue({ orderBy: tariffOrderBy });
    const tariffFrom = vi.fn().mockReturnValue({ where: tariffWhere });
    const selectDistinctOn = vi.fn().mockReturnValue({ from: tariffFrom });

    const service = new EducationLevelsService({
      select,
      selectDistinctOn,
    } as unknown as DrizzleDB);

    const result = await service.findAll({ includeActiveTariff: true });

    expect(selectDistinctOn).toHaveBeenCalledTimes(1);
    expect(result[0]?.activeTariff).toEqual({
      ...tariffRow,
      institutionFee: 10000,
    });
    expect(result[1]?.activeTariff).toBeNull();
  });

  it('rejects duplicate ids when reordering levels', async () => {
    const service = new EducationLevelsService({} as DrizzleDB);

    await expect(
      service.reorderLevels({ ids: ['level-1', 'level-1'] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects reorder levels when an id is missing', async () => {
    const where = vi.fn().mockResolvedValue([{ id: 'level-1' }]);
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const update = vi.fn();
    const tx = { select, update };
    const db = {
      transaction: vi.fn(async (callback: (trx: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new EducationLevelsService(db as unknown as DrizzleDB);

    await expect(
      service.reorderLevels({ ids: ['level-1', 'level-2'] }),
    ).rejects.toThrow(NotFoundException);
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects reordering a grade that belongs to another level', async () => {
    const select = vi
      .fn()
      .mockImplementationOnce(() => {
        const limit = vi.fn().mockResolvedValue([{ id: 'level-1' }]);
        const where = vi.fn().mockReturnValue({ limit });
        const from = vi.fn().mockReturnValue({ where });
        return { from };
      })
      .mockImplementationOnce(() => {
        const where = vi.fn().mockResolvedValue([{ id: 'grade-1', levelId: 'level-2' }]);
        const from = vi.fn().mockReturnValue({ where });
        return { from };
      });
    const update = vi.fn();
    const tx = { select, update };
    const db = {
      transaction: vi.fn(async (callback: (trx: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new EducationLevelsService(db as unknown as DrizzleDB);

    await expect(
      service.reorderGrades('level-1', { ids: ['grade-1'] }),
    ).rejects.toThrow(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('EducationLevelTariffsService', () => {
  const educationLevelsService = {
    ensureLevelExists: vi.fn().mockResolvedValue(undefined),
  } as never;

  it('rejects tutorFee greater than pricePerSession on create', async () => {
    const service = new EducationLevelTariffsService(
      {} as DrizzleDB,
      educationLevelsService,
      { isTariffReferenced: vi.fn() } as unknown as MasterDataReferencesService,
    );

    await expect(
      service.create('level-id', {
        pricePerSession: 35000,
        tutorFee: 40000,
        effectiveFrom: '2026-01-01',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects update when tariff is referenced by lesson sessions', async () => {
    const db = createSelectChain([
      {
        id: 'tariff-id',
        levelId: 'level-id',
        pricePerSession: 35000,
        tutorFee: 25000,
        sessionDurationMinutes: 90,
        effectiveFrom: '2026-01-01',
        createdAt: new Date(),
      },
    ]);
    const references = {
      isTariffReferenced: vi.fn().mockResolvedValue(true),
    } as unknown as MasterDataReferencesService;
    const service = new EducationLevelTariffsService(
      db as unknown as DrizzleDB,
      educationLevelsService,
      references,
    );

    await expect(service.update('tariff-id', { pricePerSession: 40000 })).rejects.toThrow(
      ConflictException,
    );
  });

  it('validates combined values when updating only tutorFee', async () => {
    const db = createSelectChain([
      {
        id: 'tariff-id',
        levelId: 'level-id',
        pricePerSession: 35000,
        tutorFee: 25000,
        sessionDurationMinutes: 90,
        effectiveFrom: '2026-01-01',
        createdAt: new Date(),
      },
    ]);
    const references = {
      isTariffReferenced: vi.fn().mockResolvedValue(false),
    } as unknown as MasterDataReferencesService;
    const service = new EducationLevelTariffsService(
      db as unknown as DrizzleDB,
      educationLevelsService,
      references,
    );

    await expect(service.update('tariff-id', { tutorFee: 36000 })).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('SubjectsService', () => {
  it('rejects removing a subject-level relation still in use', async () => {
    const select = vi
      .fn()
      .mockImplementationOnce(() => {
        const limit = vi.fn().mockResolvedValue([{ id: 'subject-id' }]);
        const where = vi.fn().mockReturnValue({ limit });
        const from = vi.fn().mockReturnValue({ where });
        return { from };
      })
      .mockImplementationOnce(() => {
        const where = vi.fn().mockResolvedValue([{ id: 'level-1' }]);
        const from = vi.fn().mockReturnValue({ where });
        return { from };
      })
      .mockImplementationOnce(() => {
        const where = vi
          .fn()
          .mockResolvedValue([{ levelId: 'level-1' }, { levelId: 'level-2' }]);
        const from = vi.fn().mockReturnValue({ where });
        return { from };
      });

    const tx = {
      select,
      update: vi.fn(),
      delete: vi.fn(),
      insert: vi.fn(),
    };
    const db = {
      transaction: vi.fn(async (callback: (trx: typeof tx) => Promise<void>) => callback(tx)),
    };
    const references = {
      isSubjectLevelReferenced: vi.fn().mockResolvedValue(true),
    } as unknown as MasterDataReferencesService;
    const service = new SubjectsService(db as unknown as DrizzleDB, references);

    await expect(service.update('subject-id', { levelIds: ['level-1'] })).rejects.toThrow(
      ConflictException,
    );
    expect(tx.delete).not.toHaveBeenCalled();
  });

  it('uses cached subject detail without querying the database', async () => {
    const cached = {
      id: 'subject-1',
      code: 'MAT',
      name: 'Matematika',
      isActive: true,
      levelIds: ['level-1'],
      levels: [{ id: 'level-1', code: 'SD', name: 'SD' }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const getOrSet = vi.fn(async () => cached);
    const references = {} as unknown as MasterDataReferencesService;
    const service = new SubjectsService(
      {} as DrizzleDB,
      references,
      { getOrSet } as unknown as CacheService,
    );

    await expect(service.findOne('subject-1')).resolves.toEqual(cached);
    expect(getOrSet).toHaveBeenCalledWith(
      'master-data',
      'subjects:detail:subject-1',
      3_600,
      expect.any(Function),
    );
  });
});
