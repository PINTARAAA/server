import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { TutorPayoutsService } from './services/tutor-payouts.service.js';

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    innerJoin: vi.fn(),
    where: vi.fn(),
    groupBy: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
  };
  for (const method of [
    'from',
    'innerJoin',
    'where',
    'groupBy',
    'orderBy',
    'limit',
    'offset',
  ]) {
    chain[method].mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function createSelectMock(results: unknown[][]) {
  const chains = results.map((result) => createSelectChain(result));
  let index = 0;
  const select = vi.fn(() => {
    const chain = chains[index];
    index += 1;
    if (!chain) {
      throw new Error(`Unexpected select call #${index}`);
    }
    return chain;
  });
  return { select };
}

describe('TutorPayoutsService', () => {
  it('lists payout period summaries with paid and unpaid totals', async () => {
    const select = createSelectMock([
      [
        {
          period: '2026-01',
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
          payoutCount: 4,
          paidCount: 3,
          unpaidCount: 1,
          totalAmount: 100000,
          paidAmount: 75000,
          unpaidAmount: 25000,
        },
      ],
      [{ total: 1 }],
    ]);
    const db = { select: select.select };
    const service = new TutorPayoutsService(db as unknown as DrizzleDB);

    const result = await service.findPeriods({ page: 1, limit: 20 });

    expect(result.total).toBe(1);
    expect(result.data[0]).toEqual({
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      payoutCount: 4,
      paidCount: 3,
      unpaidCount: 1,
      totalAmount: 100000,
      paidAmount: 75000,
      unpaidAmount: 25000,
    });
  });
});
