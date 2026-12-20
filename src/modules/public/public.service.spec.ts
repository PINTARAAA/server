import { NotFoundException } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import type { CacheService } from '../../infrastructure/cache/index.js';
import type { StorageService } from '../../infrastructure/storage/storage.interface.js';
import { PublicService } from './public.service.js';

function createThenable(chain: any, result: unknown[]) {
  Object.defineProperty(chain, 'then', {
    value: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function createQueryChain(result: unknown[]) {
  const chain: any = {};
  for (const method of [
    'from',
    'innerJoin',
    'leftJoin',
    'where',
    'orderBy',
    'limit',
  ]) {
    chain[method] = vi.fn(() => chain);
  }
  return createThenable(chain, result);
}

function buildService(config: {
  selectResults: unknown[][];
  distinctResults?: unknown[][];
  storage?: Partial<StorageService>;
  cache?: Partial<CacheService>;
}) {
  const selectChains = config.selectResults.map((result) =>
    createQueryChain(result),
  );
  const distinctChains = (config.distinctResults ?? []).map((result) =>
    createQueryChain(result),
  );
  let selectIndex = 0;
  let distinctIndex = 0;

  const select = vi.fn(() => {
    const chain = selectChains[selectIndex];
    selectIndex += 1;
    if (!chain) {
      throw new Error(`Unexpected select call #${selectIndex}`);
    }
    return chain;
  });

  const selectDistinctOn = vi.fn(() => {
    const chain = distinctChains[distinctIndex];
    distinctIndex += 1;
    if (!chain) {
      throw new Error(`Unexpected selectDistinctOn call #${distinctIndex}`);
    }
    return chain;
  });

  const storage: StorageService = {
    put: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
    ...config.storage,
  };

  const service = new PublicService(
    { select, selectDistinctOn } as unknown as DrizzleDB,
    storage,
    config.cache as CacheService | undefined,
  );

  return { service, select, selectDistinctOn, storage };
}

describe('PublicService', () => {
  it('returns landing data from active levels, active tutors, and database aggregates', async () => {
    const updatedAt = new Date('2026-12-19T08:00:00.000Z');
    const { service } = buildService({
      selectResults: [
        [{ count: 12 }],
        [{ count: 5 }],
        [{ average: '4.8', count: 40 }],
        [
          { id: 'level-tk', code: 'TK', name: 'Taman Kanak-kanak' },
          { id: 'level-smp', code: 'SMP', name: 'Sekolah Menengah Pertama' },
          { id: 'level-sma', code: 'SMA', name: 'Sekolah Menengah Atas' },
        ],
        [
          {
            id: 'tutor-1',
            name: 'Tutor Satu',
            lastEducation: '  S1 Pendidikan Matematika  ',
            avatarKey: 'avatars/tutor-1/photo.png',
            updatedAt,
          },
          {
            id: 'tutor-2',
            name: 'Tutor Dua',
            lastEducation: '   ',
            avatarKey: null,
            updatedAt,
          },
        ],
      ],
      distinctResults: [
        [
          {
            levelId: 'level-tk',
            pricePerSession: 35000,
            sessionDurationMinutes: 90,
          },
          {
            levelId: 'level-smp',
            pricePerSession: 40000,
            sessionDurationMinutes: 90,
          },
        ],
      ],
    });

    const result = await service.getLanding();

    expect(result.brand.name).toBe('LBB Jelajah Ilmu');
    expect(result.brand.contact.whatsappUrl).toBe(
      'https://wa.me/6285104045417',
    );
    expect(result.stats).toEqual({
      students: 12,
      tutors: 5,
      rating: 4.8,
      ratingCount: 40,
    });
    expect(result.services).toEqual([
      {
        levelCode: 'TK',
        levelName: 'Taman Kanak-kanak',
        description: null,
        thumbnailUrl: null,
        pricePerSession: 35000,
        sessionDurationMinutes: 90,
      },
      {
        levelCode: 'SMP',
        levelName: 'Sekolah Menengah Pertama',
        description: null,
        thumbnailUrl: null,
        pricePerSession: 40000,
        sessionDurationMinutes: 90,
      },
    ]);
    expect(result.tutors).toEqual([
      {
        id: 'tutor-1',
        name: 'Tutor Satu',
        lastEducation: 'S1 Pendidikan Matematika',
        avatarUrl: `/public/tutors/tutor-1/avatar?v=${updatedAt.getTime()}`,
      },
      {
        id: 'tutor-2',
        name: 'Tutor Dua',
        lastEducation: null,
        avatarUrl: null,
      },
    ]);
    expect(result.tutors[0]).not.toHaveProperty('email');
    expect(result.tutors[0]).not.toHaveProperty('phone');
    expect(result.tutors[0]).not.toHaveProperty('address');
    expect(result.generatedAt).toEqual(expect.any(String));
  });

  it('returns null rating and empty lists when there is no public data yet', async () => {
    const { service, selectDistinctOn } = buildService({
      selectResults: [
        [{ count: 0 }],
        [{ count: 0 }],
        [{ average: null, count: 0 }],
        [],
        [],
      ],
    });

    const result = await service.getLanding();

    expect(result.stats).toEqual({
      students: 0,
      tutors: 0,
      rating: null,
      ratingCount: 0,
    });
    expect(result.services).toEqual([]);
    expect(result.tutors).toEqual([]);
    expect(selectDistinctOn).not.toHaveBeenCalled();
  });

  it('returns an active tutor avatar stream', async () => {
    const stream = Readable.from(Buffer.from('avatar'));
    const get = vi.fn(async () => stream);
    const { service } = buildService({
      selectResults: [
        [
          {
            avatarKey: 'avatars/tutor-1/photo.png',
            avatarMimeType: 'image/png',
          },
        ],
      ],
      storage: { get },
    });

    const result = await service.getTutorAvatar('tutor-1');

    expect(get).toHaveBeenCalledWith('avatars/tutor-1/photo.png');
    expect(result).toEqual({ stream, mimeType: 'image/png' });
  });

  it('returns an education level thumbnail stream', async () => {
    const stream = Readable.from(Buffer.from('thumbnail'));
    const get = vi.fn(async () => stream);
    const { service } = buildService({
      selectResults: [
        [
          {
            thumbnailKey: 'education-level-thumbnails/level-1/photo.png',
            thumbnailMimeType: 'image/png',
          },
        ],
      ],
      storage: { get },
    });

    const result = await service.getEducationLevelThumbnail('level-1');

    expect(get).toHaveBeenCalledWith(
      'education-level-thumbnails/level-1/photo.png',
    );
    expect(result).toEqual({ stream, mimeType: 'image/png' });
  });

  it('returns 404 when the education level has no thumbnail', async () => {
    const get = vi.fn();
    const { service } = buildService({
      selectResults: [[{ thumbnailKey: null, thumbnailMimeType: null }]],
      storage: { get },
    });

    await expect(
      service.getEducationLevelThumbnail('level-1'),
    ).rejects.toThrow(NotFoundException);
    expect(get).not.toHaveBeenCalled();
  });

  it('returns 404 when the tutor is not active or has no avatar', async () => {
    const get = vi.fn();
    const { service } = buildService({
      selectResults: [[]],
      storage: { get },
    });

    await expect(service.getTutorAvatar('tutor-1')).rejects.toThrow(
      NotFoundException,
    );
    expect(get).not.toHaveBeenCalled();
  });

  it('returns 404 when the avatar file cannot be read', async () => {
    const { service } = buildService({
      selectResults: [
        [
          {
            avatarKey: 'avatars/tutor-1/photo.png',
            avatarMimeType: 'image/png',
          },
        ],
      ],
      storage: { get: vi.fn(async () => Promise.reject(new Error('missing'))) },
    });

    await expect(service.getTutorAvatar('tutor-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns cached landing data without querying the database', async () => {
    const cached = {
      brand: { name: 'Cached', contact: { whatsappUrl: 'https://wa.me/1' } },
      stats: { students: 1, tutors: 1, rating: null, ratingCount: 0 },
      services: [],
      tutors: [],
    };
    const getOrSet = vi.fn(async () => cached);
    const { service, select, selectDistinctOn } = buildService({
      selectResults: [],
      cache: { getOrSet } as unknown as Partial<CacheService>,
    });

    const result = await service.getLanding();

    expect(getOrSet).toHaveBeenCalledWith(
      'public',
      'landing',
      300,
      expect.any(Function),
    );
    expect(select).not.toHaveBeenCalled();
    expect(selectDistinctOn).not.toHaveBeenCalled();
    expect(result).toMatchObject(cached);
    expect(result.generatedAt).toEqual(expect.any(String));
  });
});
