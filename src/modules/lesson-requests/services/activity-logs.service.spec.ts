import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { ActivityLogsService } from './activity-logs.service.js';

const now = new Date('2026-01-01T10:00:00.000Z');

const parentUser: AuthUser = {
  id: 'parent-1',
  role: 'PARENT',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    leftJoin: vi.fn(),
    innerJoin: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
  };
  for (const method of [
    'from',
    'leftJoin',
    'innerJoin',
    'where',
    'orderBy',
    'limit',
    'offset',
  ]) {
    chain[method].mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function createInsertChain(result: unknown[]) {
  const chain: any = { values: vi.fn(), returning: vi.fn(() => chain) };
  chain.values.mockReturnValue(chain);
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function buildService(results: unknown[][]) {
  const chains = results.map(createSelectChain);
  let index = 0;
  const select = vi.fn(() => {
    const chain = chains[index];
    index += 1;
    if (!chain) throw new Error(`Unexpected select #${index}`);
    return chain;
  });
  const insertCalls: unknown[] = [];
  const insert = vi.fn(() => {
    const chain = createInsertChain([{ id: 'log-1' }]);
    const original = chain.values;
    chain.values = vi.fn((values: unknown) => {
      insertCalls.push(values);
      return original(values);
    });
    return chain;
  });
  const db = {
    select,
    insert,
    update: vi.fn(),
    delete: vi.fn(),
    execute: vi.fn(),
    transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(tx)),
  };
  return {
    service: new ActivityLogsService(db as unknown as DrizzleDB),
    db,
    chains,
    insertCalls,
  };
}

const logRow = {
  id: 'log-1',
  actorId: 'parent-1',
  actorRole: 'PARENT',
  action: 'REQUEST_CREATED',
  entityType: 'LESSON_REQUEST',
  entityId: 'req-1',
  requestId: 'req-1',
  studentId: 'student-1',
  scheduleSlotId: 'slot-1',
  summary: 'Permohonan dibuat',
  note: null,
  metadata: { terms: { effectiveFrom: '2026-03-04' } },
  createdAt: now,
};

const actorRow = {
  id: 'parent-1',
  name: 'Ibu Budi',
  role: 'PARENT',
};

describe('ActivityLogsService', () => {
  it('writes append-only activity with default metadata', async () => {
    const { service, insertCalls, db } = buildService([]);
    const id = await service.write(db as never, {
      actorRole: 'SYSTEM',
      action: 'REQUEST_EXPIRED',
      entityType: 'LESSON_REQUEST',
      entityId: 'req-1',
      summary: 'Permohonan kedaluwarsa',
    });
    expect(id).toBe('log-1');
    expect(insertCalls[0]).toMatchObject({
      actorId: null,
      actorRole: 'SYSTEM',
      action: 'REQUEST_EXPIRED',
      metadata: {},
    });
  });

  it('lists activity scoped for parent with pagination and actor mapping', async () => {
    const { service, chains } = buildService([
      [{ log: logRow, actor: actorRow }],
      [{ total: 1 }],
    ]);
    const result = await service.findAll(parentUser, {
      page: 1,
      limit: 20,
      requestId: 'req-1',
      dateFrom: '2026-01-01',
    });
    expect(result).toMatchObject({
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    expect(result.data[0]).toMatchObject({
      id: 'log-1',
      actor: { id: 'parent-1', name: 'Ibu Budi', role: 'PARENT' },
      metadata: { terms: { effectiveFrom: '2026-03-04' } },
    });
    expect(chains[0].where).toHaveBeenCalled();
    expect(chains[0].orderBy).toHaveBeenCalled();
  });

  it('maps system activity to a null actor in request timeline', async () => {
    const { service } = buildService([
      [
        {
          log: { ...logRow, actorId: null, actorRole: 'SYSTEM' },
          actor: null,
        },
      ],
    ]);
    const timeline = await service.findForRequest('req-1');
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      actor: null,
      actorRole: 'SYSTEM',
      createdAt: now.toISOString(),
    });
  });

  it('rejects reversed activity date filters', async () => {
    const { service } = buildService([]);
    await expect(
      service.findAll(parentUser, {
        dateFrom: '2026-02-01',
        dateTo: '2026-01-01',
      }),
    ).rejects.toThrow('dateFrom tidak boleh setelah dateTo');
  });
});
