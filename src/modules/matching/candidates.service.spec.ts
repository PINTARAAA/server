import { ConflictException, NotFoundException } from '@nestjs/common';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { CandidatesService } from './services/candidates.service.js';

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    innerJoin: vi.fn(),
    leftJoin: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
  };
  for (const method of ['from', 'innerJoin', 'leftJoin', 'where', 'orderBy', 'limit']) {
    chain[method].mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function buildService(results: unknown[][]) {
  const chains = results.map((result) => createSelectChain(result));
  let index = 0;
  const select = vi.fn(() => {
    const chain = chains[index];
    index += 1;
    if (!chain) throw new Error(`Unexpected select call #${index}`);
    return chain;
  });
  return { service: new CandidatesService({ select } as unknown as DrizzleDB), chains };
}

const baseResults = (overrides?: Record<string, unknown[]>) => {
  const context = [
    {
      registrationId: 'reg-1',
      status: 'VERIFIED',
      levelId: 'level-1',
      studentLatitude: '-7.000000',
      studentLongitude: '110.000000',
    },
  ];
  const slot = [
    {
      id: 'slot-1',
      dayOfWeek: 1,
      startTime: '15:00:00',
      endTime: '16:30:00',
    },
  ];
  const subjects = [
    { id: 's1', name: 'Matematika' },
    { id: 's2', name: 'Fisika' },
  ];
  const tutors = [
    { id: 't1', name: 'Alpha', latitude: '-7.001000', longitude: '110.000000' },
    { id: 't2', name: 'Beta', latitude: '-7.000000', longitude: '110.000000' },
    { id: 't3', name: 'Gamma', latitude: null, longitude: null },
  ];
  const matches = [
    { tutorId: 't1', subjectId: 's1' },
    { tutorId: 't1', subjectId: 's2' },
    { tutorId: 't2', subjectId: 's1' },
    { tutorId: 't3', subjectId: 's1' },
    { tutorId: 't3', subjectId: 's2' },
  ];
  const availabilities = [
    { tutorId: 't1', dayOfWeek: 1, startTime: '15:00:00', endTime: '18:00:00' },
    { tutorId: 't2', dayOfWeek: 1, startTime: '18:00:00', endTime: '19:00:00' },
    { tutorId: 't3', dayOfWeek: 1, startTime: '15:00:00', endTime: '16:00:00' },
  ];
  return [
    overrides?.context ?? context,
    overrides?.slot ?? slot,
    overrides?.subjects ?? subjects,
    overrides?.tutors ?? tutors,
    overrides?.matches ?? matches,
    overrides?.availabilities ?? availabilities,
  ];
};

describe('CandidatesService', () => {
  it('ranks candidates per slot by matched subjects, availability, distance, then name', async () => {
    const { service } = buildService(baseResults());
    const result = await service.findCandidates('reg-1', 'slot-1', {});
    expect(result.data.map((candidate) => candidate.tutorId)).toEqual([
      't1',
      't3',
      't2',
    ]);
    expect(result.data[0]).toMatchObject({
      isAvailableForSlot: true,
      matchedSubjects: [
        { subjectId: 's1', name: 'Matematika' },
        { subjectId: 's2', name: 'Fisika' },
      ],
    });
    expect(result.data.find((c) => c.tutorId === 't2')?.isAvailableForSlot).toBe(
      false,
    );
    expect(result.data.find((c) => c.tutorId === 't3')?.distanceKm).toBeNull();
  });

  it('filters by maxDistanceKm and includes tutors without coordinates only when no filter', async () => {
    const { service } = buildService(baseResults());
    const filtered = await service.findCandidates('reg-1', 'slot-1', {
      maxDistanceKm: 0.05,
    });
    expect(filtered.data.map((candidate) => candidate.tutorId)).toEqual(['t2']);
  });

  it('rejects unverified registration and unknown/foreign slot', async () => {
    const unverified = buildService(
      baseResults({
        context: [
          {
            registrationId: 'reg-1',
            status: 'PENDING',
            levelId: 'level-1',
            studentLatitude: '0',
            studentLongitude: '0',
          },
        ],
      }),
    );
    await expect(
      unverified.service.findCandidates('reg-1', 'slot-1', {}),
    ).rejects.toThrow(ConflictException);

    const missingSlot = buildService(
      baseResults({ slot: [] as unknown[] }),
    );
    await expect(
      missingSlot.service.findCandidates('reg-1', 'slot-x', {}),
    ).rejects.toThrow(NotFoundException);

    const missingReg = buildService(baseResults({ context: [] as unknown[] }));
    await expect(
      missingReg.service.findCandidates('reg-x', 'slot-1', {}),
    ).rejects.toThrow(NotFoundException);
  });
});
