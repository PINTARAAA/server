import { describe, expect, it, vi } from 'vitest';
import type { DbExecutor } from '../../common/database/db-executor.js';
import type { EffectiveScheduleService } from '../lesson-sessions/services/effective-schedule.service.js';
import type { RemindersConfig } from './reminders.config.js';
import { SessionRemindersService } from './session-reminders.service.js';

const config: RemindersConfig = {
  enabled: true,
  cron: '0 * * * *',
  startDate: '2026-01-01',
  requestHours: 24,
  sessionEnabled: true,
  sessionLeadMinutes: 60,
  sessionCron: '*/5 * * * *',
  sessionTimezone: 'Asia/Jakarta',
};

function slotRow(overrides: Record<string, unknown> = {}) {
  return {
    slotId: 'slot-1',
    assignmentId: 'assignment-1',
    dayOfWeek: 3,
    startTime: '16:00:00',
    endTime: '17:30:00',
    studentName: 'Budi',
    parentId: 'parent-1',
    parentName: 'Ibu Ani',
    parentEmail: 'ani@example.com',
    parentPhone: '081234567890',
    parentStatus: 'ACTIVE',
    tutorId: 'tutor-1',
    tutorName: 'Tutor A',
    tutorEmail: 'tutor@example.com',
    tutorPhone: '081298765432',
    tutorStatus: 'ACTIVE',
    ...overrides,
  };
}

function createSelectChain(result: unknown) {
  const chain: any = {};
  for (const method of ['from', 'innerJoin', 'where', 'orderBy']) {
    chain[method] = vi.fn(() => chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  return chain;
}

interface BuildOptions {
  slotRows?: unknown[][];
  subjects?: unknown[][];
  existing?: unknown[][];
  adjustments?: unknown[];
  insertedBatches?: unknown[][][];
}

function buildService(options: BuildOptions = {}) {
  const slotResults = options.slotRows ?? [[slotRow()]];
  const subjectResults = options.subjects ?? [
    [{ slotId: 'slot-1', name: 'Matematika' }],
  ];
  const existingResults = options.existing ?? [[]];
  const selectResults: unknown[][] = [];
  for (let i = 0; i < slotResults.length; i += 1) {
    selectResults.push(slotResults[i]!);
    selectResults.push(subjectResults[i] ?? []);
    selectResults.push(existingResults[i] ?? []);
  }
  const selectChains = selectResults.map(createSelectChain);
  let selectIndex = 0;
  const insertedBatches: unknown[][] = [];
  const insertedResults = options.insertedBatches?.map((batch) => ({ batch })) ?? [];
  let insertCallIndex = 0;

  const insertChain: any = {};
  for (const method of ['onConflictDoNothing', 'returning']) {
    insertChain[method] = vi.fn(() => insertChain);
  }
  insertChain.values = vi.fn((values: unknown[]) => {
    insertedBatches.push(values);
    return insertChain;
  });
  Object.defineProperty(insertChain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
      const preset = insertedResults[insertCallIndex];
      insertCallIndex += 1;
      const result = preset
        ? preset.batch
        : (insertedBatches.at(-1) ?? []).map((_, index) => ({
            id: `outbox-${index + 1}`,
          }));
      return Promise.resolve(result).then(resolve, reject);
    },
  });

  const db = {
    select: vi.fn(() => {
      const chain = selectChains[selectIndex];
      selectIndex += 1;
      if (!chain) throw new Error('Unexpected select');
      return chain;
    }),
    insert: vi.fn(() => insertChain),
  } as unknown as DbExecutor;

  const effectiveScheduleService = {
    loadActiveAdjustments: vi.fn(async () => options.adjustments ?? []),
  } as unknown as EffectiveScheduleService;

  const service = new SessionRemindersService(
    config,
    effectiveScheduleService,
  );
  return { service, db, insertChain, insertedBatches, effectiveScheduleService };
}

describe('SessionRemindersService', () => {
  const now = new Date('2026-03-18T08:30:00.000Z');

  it('creates outbox rows for active parent and tutor within lead window', async () => {
    const { service, db, insertedBatches, insertChain } = buildService();

    await expect(service.createReminders(db, now)).resolves.toBe(2);

    expect(insertedBatches).toHaveLength(1);
    const rows = insertedBatches[0] as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      recipientId: 'parent-1',
      type: 'SESSION_REMINDER',
      stage: null,
      entityType: 'SCHEDULE_SLOT',
      entityId: 'slot-1',
      dedupeKey: 'session-reminder:slot-1:2026-03-18:16:00:parent-1',
      payload: {
        scheduleSlotId: 'slot-1',
        assignmentId: 'assignment-1',
        studentName: 'Budi',
        tutorName: 'Tutor A',
        dayOfWeek: 3,
        sessionDate: '2026-03-18',
        startTime: '16:00',
        endTime: '17:30',
        subjectNames: ['Matematika'],
        linkPath: '/dashboard/schedule/slot-1',
      },
    });
    expect(rows[1]).toMatchObject({
      recipientId: 'tutor-1',
      dedupeKey: 'session-reminder:slot-1:2026-03-18:16:00:tutor-1',
      payload: rows[0]?.payload,
    });
    expect(insertChain.onConflictDoNothing).toHaveBeenCalledTimes(1);
  });

  it('skips sessions outside the lead window and sessions already started', async () => {
    const beforeWindow = buildService();
    await expect(
      beforeWindow.service.createReminders(
        beforeWindow.db,
        new Date('2026-03-18T07:30:00.000Z'),
      ),
    ).resolves.toBe(0);
    expect(beforeWindow.insertedBatches).toHaveLength(0);

    const started = buildService();
    await expect(
      started.service.createReminders(
        started.db,
        new Date('2026-03-18T09:00:00.000Z'),
      ),
    ).resolves.toBe(0);
    expect(started.insertedBatches).toHaveLength(0);
  });

  it('applies temporary and permanent schedule adjustments to effective day and time', async () => {
    for (const adjustment of [
      {
        id: 'adj-1',
        scheduleSlotId: 'slot-1',
        kind: 'TEMPORARY_CHANGE',
        status: 'ACTIVE',
        effectiveFrom: '2026-03-19',
        effectiveTo: '2026-03-19',
        newDayOfWeek: 4,
        newStartTime: '17:00:00',
        newEndTime: '18:30:00',
      },
      {
        id: 'adj-2',
        scheduleSlotId: 'slot-1',
        kind: 'PERMANENT_CHANGE',
        status: 'ACTIVE',
        effectiveFrom: '2026-03-19',
        effectiveTo: null,
        newDayOfWeek: 4,
        newStartTime: '17:00:00',
        newEndTime: '18:30:00',
      },
    ]) {
      const { service, db, insertedBatches } = buildService({
        adjustments: [adjustment],
      });

      await expect(
        service.createReminders(db, new Date('2026-03-19T09:30:00.000Z')),
      ).resolves.toBe(2);
      const rows = insertedBatches[0] as Array<Record<string, unknown>>;
      expect(rows[0]).toMatchObject({
        dedupeKey: 'session-reminder:slot-1:2026-03-19:17:00:parent-1',
        payload: {
          dayOfWeek: 4,
          sessionDate: '2026-03-19',
          startTime: '17:00',
          endTime: '18:30',
        },
      });
    }
  });

  it('skips blocked dates for leave and termination adjustments', async () => {
    for (const kind of ['LEAVE', 'TERMINATION']) {
      const { service, db, insertedBatches } = buildService({
        adjustments: [
          {
            id: 'adj-1',
            scheduleSlotId: 'slot-1',
            kind,
            status: 'ACTIVE',
            effectiveFrom: '2026-03-18',
            effectiveTo: '2026-03-18',
            newDayOfWeek: null,
            newStartTime: null,
            newEndTime: null,
          },
        ],
      });

      await expect(service.createReminders(db, now)).resolves.toBe(0);
      expect(insertedBatches).toHaveLength(0);
    }
  });

  it('skips slots with an existing lesson session on the same date', async () => {
    const { service, db, insertedBatches } = buildService({
      existing: [[{ scheduleSlotId: 'slot-1', sessionDate: '2026-03-18' }]],
    });

    await expect(service.createReminders(db, now)).resolves.toBe(0);
    expect(insertedBatches).toHaveLength(0);
  });

  it('sends only to active recipients and supports multiple subjects', async () => {
    const { service, db, insertedBatches } = buildService({
      slotRows: [[slotRow({ parentStatus: 'SUSPENDED' })]],
      subjects: [[
        { slotId: 'slot-1', name: 'Fisika' },
        { slotId: 'slot-1', name: 'Matematika' },
      ]],
    });

    await expect(service.createReminders(db, now)).resolves.toBe(1);
    const rows = insertedBatches[0] as Array<Record<string, unknown>>;
    expect(rows[0]?.recipientId).toBe('tutor-1');
    expect(rows[0]?.payload).toMatchObject({
      subjectNames: ['Fisika', 'Matematika'],
    });

    const noneActive = buildService({
      slotRows: [[slotRow({ parentStatus: 'SUSPENDED', tutorStatus: 'SUSPENDED' })]],
    });
    await expect(noneActive.service.createReminders(noneActive.db, now)).resolves.toBe(0);
    expect(noneActive.insertedBatches).toHaveLength(0);
  });

  it('returns zero without querying details when there are no active slots', async () => {
    const { service, db, insertedBatches, effectiveScheduleService } = buildService({
      slotRows: [[]],
    });

    await expect(service.createReminders(db, now)).resolves.toBe(0);
    expect(effectiveScheduleService.loadActiveAdjustments).not.toHaveBeenCalled();
    expect(insertedBatches).toHaveLength(0);
  });

  it('uses deterministic dedupe keys across repeated ticks', async () => {
    const { service, db, insertedBatches } = buildService({
      slotRows: [[slotRow()], [slotRow()]],
      subjects: [
        [{ slotId: 'slot-1', name: 'Matematika' }],
        [{ slotId: 'slot-1', name: 'Matematika' }],
      ],
      existing: [[], []],
      insertedBatches: [
        [{ id: 'outbox-1' }, { id: 'outbox-2' }],
        [],
      ],
    });

    await expect(service.createReminders(db, now)).resolves.toBe(2);
    await expect(service.createReminders(db, now)).resolves.toBe(0);
    expect(insertedBatches).toHaveLength(2);
    const first = insertedBatches[0] as Array<{ dedupeKey: string }>;
    const second = insertedBatches[1] as Array<{ dedupeKey: string }>;
    expect(second.map((row) => row.dedupeKey)).toEqual(
      first.map((row) => row.dedupeKey),
    );
  });
});
