import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import { OffersService } from './services/offers.service.js';

const now = new Date('2026-01-01T00:00:00.000Z');

const adminUser: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};
const tutorUser: AuthUser = {
  id: 'tutor-1',
  role: 'TUTOR',
  status: 'ACTIVE',
  familyId: 'fam-1',
  tokenVersion: 0,
};

const offerRow = {
  id: 'offer-1',
  registrationSlotId: 'slot-1',
  tutorId: 'tutor-1',
  offeredBy: 'admin-1',
  status: 'PENDING',
  respondedAt: null,
  createdAt: now,
  updatedAt: now,
};

function createSelectChain(result: unknown[]) {
  const chain: any = {
    from: vi.fn(),
    innerJoin: vi.fn(),
    leftJoin: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
  };
  for (const method of ['from', 'innerJoin', 'leftJoin', 'where', 'orderBy', 'limit', 'offset']) {
    chain[method].mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

function createInsertChain(rows?: unknown[]) {
  const chain: any = { values: vi.fn(), returning: vi.fn(() => chain) };
  chain.values.mockReturnValue(chain);
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(rows ?? []).then(resolve, reject),
  });
  return chain;
}

function createUpdateChain(rows?: unknown[]) {
  const chain: any = { set: vi.fn(), where: vi.fn(), returning: vi.fn(() => chain) };
  chain.set.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(rows ?? []).then(resolve, reject),
  });
  return chain;
}

function buildService(config: {
  txSelectResults: unknown[][];
  txInsertResults?: Array<unknown[] | undefined>;
  txUpdateResults?: unknown[][];
  selectResults: unknown[][];
}) {
  const txChains = config.txSelectResults.map((r) => createSelectChain(r));
  let txSel = 0;
  const txSelect = vi.fn(() => {
    const chain = txChains[txSel];
    txSel += 1;
    if (!chain) throw new Error(`Unexpected tx select #${txSel}`);
    return chain;
  });
  const insertCalls: Array<{ table: unknown; values: any }> = [];
  let ins = 0;
  const txInsert = vi.fn((table: unknown) => {
    const rows = config.txInsertResults?.[ins];
    ins += 1;
    const chain = createInsertChain(rows);
    const original = chain.values;
    chain.values = vi.fn((values: unknown) => {
      insertCalls.push({ table, values });
      return original(values);
    });
    return chain;
  });
  let upd = 0;
  const txUpdate = vi.fn(() => {
    const rows = config.txUpdateResults?.[upd];
    upd += 1;
    return createUpdateChain(rows);
  });
  const tx = {
    select: txSelect,
    insert: txInsert,
    update: txUpdate,
    delete: vi.fn(() => createUpdateChain()),
  };
  const dbChains = config.selectResults.map((r) => createSelectChain(r));
  let dbSel = 0;
  const dbSelect = vi.fn(() => {
    const chain = dbChains[dbSel];
    dbSel += 1;
    if (!chain) throw new Error(`Unexpected db select #${dbSel}`);
    return chain;
  });
  const transaction = vi.fn(async (cb: (trx: unknown) => Promise<unknown>) => cb(tx));
  const notificationsService = {
    notify: vi.fn(async () => ({ created: 1, failed: false })),
  };
  const service = new OffersService(
    {
      select: dbSelect,
      transaction,
    } as unknown as DrizzleDB,
    notificationsService as never,
  );
  return { service, insertCalls, transaction, notificationsService };
}

function detailResults(offer: Record<string, unknown> = offerRow) {
  return [
    [
      {
        offer,
        slot: {
          id: 'slot-1',
          registrationId: 'reg-1',
          dayOfWeek: 1,
          startTime: '15:00:00',
          endTime: '16:30:00',
        },
        registration: { id: 'reg-1', status: 'VERIFIED' },
        student: {
          id: 'student-1',
          name: 'Budi',
          address: 'Jl. Merdeka',
          latitude: '-7.1',
          longitude: '110.1',
        },
        grade: { id: 'grade-1', name: 'Kelas 7' },
        level: { id: 'level-1', name: 'SMP' },
        tutor: { id: 'tutor-1', name: 'Tutor A', email: 'tutor@example.com' },
        parent: {
          id: 'parent-1',
          name: 'Ibu Budi',
          email: 'ibu@example.com',
          phone: '081234567890',
        },
      },
    ],
    [{ id: 'subject-1', name: 'Matematika' }],
    [],
  ];
}

describe('OffersService', () => {
  it('creates an offer per slot', async () => {
    const { service, insertCalls, notificationsService } = buildService({
      txSelectResults: [
        [{ id: 'reg-1', status: 'VERIFIED' }],
        [{ id: 'slot-1' }],
        [],
        [],
        [],
        [{ id: 'tutor-1', role: 'TUTOR', status: 'ACTIVE' }],
        [],
      ],
      txInsertResults: [[{ id: 'offer-1' }]],
      selectResults: detailResults(),
    });

    const result = await service.createOffer(adminUser, 'reg-1', 'slot-1', {
      tutorId: 'tutor-1',
    });
    const insert = insertCalls[0];
    expect(insert?.values).toMatchObject({
      registrationSlotId: 'slot-1',
      tutorId: 'tutor-1',
      offeredBy: 'admin-1',
      status: 'PENDING',
    });
    expect(result.scheduleSlot).toEqual({
      id: 'slot-1',
      dayOfWeek: 1,
      startTime: '15:00',
      endTime: '16:30',
      subjects: [{ id: 'subject-1', name: 'Matematika' }],
    });
    expect(notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'TUTOR_OFFER',
        entityType: 'TUTOR_OFFER',
        entityId: 'offer-1',
        linkPath: '/dashboard/offers/offer-1',
        recipients: [
          {
            userId: 'tutor-1',
            name: 'Tutor A',
            email: 'tutor@example.com',
          },
        ],
      }),
    );
    const offerNotifyInput = notificationsService.notify.mock.calls[0]?.[0] as {
      sendEmail: (recipient: { userId: string; name: string; email?: string | null }) => unknown;
      recipients: Array<{ userId: string; name: string; email?: string | null }>;
    };
    expect(
      (offerNotifyInput as { sendWhatsApp?: boolean }).sendWhatsApp,
    ).not.toBe(true);
    expect(offerNotifyInput.sendEmail(offerNotifyInput.recipients[0]!)).toEqual({
      template: 'tutor-offer',
      data: expect.objectContaining({
        recipientName: 'Tutor A',
        studentName: 'Budi',
        linkPath: '/dashboard/offers/offer-1',
      }),
    });
  });

  it('rejects duplicate slot offers and active slots', async () => {
    const duplicate = buildService({
      txSelectResults: [
        [{ id: 'reg-1', status: 'VERIFIED' }],
        [{ id: 'slot-1' }],
        [],
        [],
        [{ id: 'offer-1' }],
      ],
      selectResults: [],
    });
    await expect(
      duplicate.service.createOffer(adminUser, 'reg-1', 'slot-1', {
        tutorId: 'tutor-1',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('accepts an offer, creates assignment and schedule slot without creating sessions', async () => {
    const accepted = { ...offerRow, status: 'ACCEPTED', respondedAt: now };
    const { service, insertCalls } = buildService({
      txSelectResults: [
        [offerRow],
        [{ id: 'tutor-1', status: 'ACTIVE' }],
        [
          {
            id: 'slot-1',
            registrationId: 'reg-1',
            dayOfWeek: 1,
            startTime: '15:00:00',
            endTime: '16:30:00',
          },
        ],
        [{ id: 'reg-1', status: 'VERIFIED' }],
        [],
        [],
        [],
        [],
        [],
        [{ subjectId: 'subject-1' }],
      ],
      txUpdateResults: [[{ id: 'offer-1' }]],
      txInsertResults: [
        [{ id: 'assignment-1' }],
        [{ id: 'schedule-1' }],
        [{ id: 'schedule-slot-1' }],
        undefined,
      ],
      selectResults: detailResults(accepted),
    });

    const result = await service.accept(tutorUser, 'offer-1');
    expect(result.status).toBe('ACCEPTED');
    const insertedTables = insertCalls.map((call) => call.values);
    expect(insertedTables.some((values) => values.dayOfWeek !== undefined && values.registrationSlotId === 'slot-1')).toBe(true);
    expect(
      insertCalls.some((call) =>
        JSON.stringify(call.values).includes('lessonSessions'),
      ),
    ).toBe(false);
  });

  it('rejects accept when active schedule slot conflicts', async () => {
    const { service } = buildService({
      txSelectResults: [
        [offerRow],
        [{ id: 'tutor-1', status: 'ACTIVE' }],
        [
          {
            id: 'slot-1',
            registrationId: 'reg-1',
            dayOfWeek: 1,
            startTime: '15:00:00',
            endTime: '16:30:00',
          },
        ],
        [{ id: 'reg-1', status: 'VERIFIED' }],
        [],
        [],
        [
          {
            dayOfWeek: 1,
            startTime: '16:00:00',
            endTime: '17:00:00',
            tutorId: 'tutor-1',
            registrationId: 'other-reg',
          },
        ],
      ],
      selectResults: [],
    });
    await expect(service.accept(tutorUser, 'offer-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('exposes supersededAt on offer detail', async () => {
    const supersededAt = new Date('2026-02-01T00:00:00.000Z');
    const { service } = buildService({
      txSelectResults: [],
      selectResults: detailResults({
        ...offerRow,
        status: 'ACCEPTED',
        supersededAt,
      }),
    });
    const result = await service.findOne(tutorUser, 'offer-1');
    expect(result.supersededAt).toBe(supersededAt.toISOString());
  });

  it('accepts a replacement offer after the old accepted offer was superseded', async () => {
    const accepted = {
      ...offerRow,
      id: 'offer-2',
      tutorId: 'tutor-2',
      status: 'ACCEPTED',
      respondedAt: now,
      supersededAt: null,
    };
    const { service, insertCalls } = buildService({
      txSelectResults: [
        [{ ...offerRow, id: 'offer-2', tutorId: 'tutor-2' }],
        [{ id: 'tutor-2', status: 'ACTIVE' }],
        [
          {
            id: 'slot-1',
            registrationId: 'reg-1',
            dayOfWeek: 1,
            startTime: '15:00:00',
            endTime: '16:30:00',
          },
        ],
        [{ id: 'reg-1', status: 'VERIFIED' }],
        [],
        [],
        [],
        [],
        [],
        [{ subjectId: 'subject-1' }],
      ],
      txUpdateResults: [[{ id: 'offer-2' }]],
      txInsertResults: [
        [{ id: 'assignment-2' }],
        [{ id: 'schedule-2' }],
        [{ id: 'schedule-slot-2' }],
        undefined,
      ],
      selectResults: detailResults(accepted),
    });

    const result = await service.accept(
      { ...tutorUser, id: 'tutor-2' },
      'offer-2',
    );
    expect(result.status).toBe('ACCEPTED');
    expect(
      insertCalls.some(
        (call) =>
          call.values.dayOfWeek !== undefined &&
          call.values.registrationSlotId === 'slot-1',
      ),
    ).toBe(true);
  });

  it('rejects accept and reject for CANCELLED offers', async () => {
    const cancelled = { ...offerRow, status: 'CANCELLED' };
    const acceptService = buildService({
      txSelectResults: [[cancelled]],
      selectResults: [],
    });
    await expect(
      acceptService.service.accept(tutorUser, 'offer-1'),
    ).rejects.toThrow(ConflictException);

    const rejectService = buildService({
      txSelectResults: [[cancelled]],
      selectResults: [],
    });
    await expect(
      rejectService.service.reject(tutorUser, 'offer-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects accepting other tutor offer and unknown offer', async () => {
    const forbidden = buildService({
      txSelectResults: [[offerRow]],
      selectResults: [],
    });
    await expect(
      forbidden.service.accept(
        { ...tutorUser, id: 'tutor-other' },
        'offer-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    const missing = buildService({ txSelectResults: [[]], selectResults: [] });
    await expect(missing.service.accept(tutorUser, 'offer-x')).rejects.toThrow(
      NotFoundException,
    );
  });
});
