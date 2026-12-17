import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { tutorProfiles, users } from '../../infrastructure/database/schema/index.js';
import { UsersService } from './users.service.js';

vi.mock('argon2', () => ({
  hash: vi.fn(async () => 'hashed-password'),
  argon2id: 2,
}));

function createThenable(chain: any, result: unknown[]) {
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function buildService() {
  const selectChain = createThenable(
    {
      from: vi.fn(() => selectChain),
      where: vi.fn(() => selectChain),
      limit: vi.fn(() => selectChain),
    },
    [],
  );
  const insertCalls: Array<{ table: unknown; values: any }> = [];
  const createdUser = {
    id: 'user-1',
    name: 'Tutor Baru',
    email: 'tutor@example.com',
    phone: null,
    passwordHash: 'hashed-password',
    role: 'TUTOR',
    status: 'ACTIVE',
    tokenVersion: 0,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const insert = vi.fn((table: unknown) => {
    const chain: any = {};
    chain.values = vi.fn((values: unknown) => {
      insertCalls.push({ table, values });
      return chain;
    });
    chain.returning = vi.fn(() => chain);
    return createThenable(chain, table === users ? [createdUser] : []);
  });
  const transaction = vi.fn(async (callback: (trx: unknown) => Promise<unknown>) =>
    callback({ insert }),
  );
  const db = { select: vi.fn(() => selectChain), transaction };
  const service = new UsersService(db as unknown as DrizzleDB);
  return { service, insertCalls, transaction };
}

describe('UsersService tutor profile integration', () => {
  it('creates an empty tutor_profiles row when admin creates a TUTOR', async () => {
    const { service, insertCalls, transaction } = buildService();

    await service.create({
      name: 'Tutor Baru',
      email: 'tutor@example.com',
      password: 'password123',
      role: 'TUTOR',
    });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(insertCalls).toEqual([
      {
        table: users,
        values: expect.objectContaining({ role: 'TUTOR', status: 'ACTIVE' }),
      },
      { table: tutorProfiles, values: { userId: 'user-1' } },
    ]);
  });

  it('does not create tutor_profiles for non-TUTOR roles', async () => {
    const { service, insertCalls } = buildService();

    await service.create({
      name: 'Admin Baru',
      email: 'admin2@example.com',
      password: 'password123',
      role: 'ADMIN',
    });

    expect(insertCalls).toEqual([
      {
        table: users,
        values: expect.objectContaining({ role: 'ADMIN', status: 'ACTIVE' }),
      },
    ]);
  });
});
