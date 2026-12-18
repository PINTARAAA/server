import { and, eq } from 'drizzle-orm';
import { addDays } from './lesson-request.util.js';
import type { DbExecutor } from '../../common/database/db-executor.js';
import {
  scheduleSlotAdjustments,
  type SlotAdjustmentSource,
} from '../../infrastructure/database/schema/index.js';

export type AdjustmentRow = typeof scheduleSlotAdjustments.$inferSelect;

export type AdjustmentChange = {
  before: AdjustmentRow;
  after: AdjustmentRow;
};

export type TerminationResult = {
  created: boolean;
  adjustment: AdjustmentRow;
  updated: AdjustmentChange | null;
  cancelled: AdjustmentChange[];
  trimmed: AdjustmentChange[];
};

export async function applyTerminationAdjustment(
  tx: DbExecutor,
  params: {
    scheduleSlotId: string;
    effectiveFrom: string;
    source: SlotAdjustmentSource;
    requestId: string | null;
    userId: string;
    now: Date;
    cancelReason: string;
  },
): Promise<TerminationResult> {
  const activeAdjustments = await tx
    .select()
    .from(scheduleSlotAdjustments)
    .where(
      and(
        eq(scheduleSlotAdjustments.scheduleSlotId, params.scheduleSlotId),
        eq(scheduleSlotAdjustments.status, 'ACTIVE'),
      ),
    );

  const existingTermination = activeAdjustments.find(
    (adjustment) => adjustment.kind === 'TERMINATION',
  );

  let termination: AdjustmentRow;
  let created = false;
  let updated: AdjustmentChange | null = null;

  if (existingTermination) {
    if (existingTermination.effectiveFrom <= params.effectiveFrom) {
      return {
        created: false,
        adjustment: existingTermination,
        updated: null,
        cancelled: [],
        trimmed: [],
      };
    }

    const [row] = await tx
      .update(scheduleSlotAdjustments)
      .set({
        effectiveFrom: params.effectiveFrom,
        updatedAt: params.now,
      })
      .where(eq(scheduleSlotAdjustments.id, existingTermination.id))
      .returning();
    if (!row) {
      throw new Error('Gagal memperbarui penyesuaian berhenti');
    }
    termination = row;
    updated = { before: existingTermination, after: row };
  } else {
    const [row] = await tx
      .insert(scheduleSlotAdjustments)
      .values({
        scheduleSlotId: params.scheduleSlotId,
        requestId: params.requestId,
        source: params.source,
        kind: 'TERMINATION',
        status: 'ACTIVE',
        effectiveFrom: params.effectiveFrom,
        effectiveTo: null,
        newDayOfWeek: null,
        newStartTime: null,
        newEndTime: null,
        createdAt: params.now,
        updatedAt: params.now,
      })
      .returning();
    if (!row) {
      throw new Error('Gagal membuat penyesuaian berhenti');
    }
    termination = row;
    created = true;
  }

  const cancelled: AdjustmentChange[] = [];
  const trimmed: AdjustmentChange[] = [];

  for (const adjustment of activeAdjustments) {
    if (adjustment.id === termination.id) continue;
    if (adjustment.effectiveFrom >= params.effectiveFrom) {
      const [row] = await tx
        .update(scheduleSlotAdjustments)
        .set({
          status: 'CANCELLED',
          cancelledBy: params.userId,
          cancelledAt: params.now,
          cancelReason: params.cancelReason,
          updatedAt: params.now,
        })
        .where(eq(scheduleSlotAdjustments.id, adjustment.id))
        .returning();
      if (row) {
        cancelled.push({ before: adjustment, after: row });
      }
    } else if (
      adjustment.effectiveTo === null ||
      adjustment.effectiveTo >= params.effectiveFrom
    ) {
      const [row] = await tx
        .update(scheduleSlotAdjustments)
        .set({
          effectiveTo: addDays(params.effectiveFrom, -1),
          updatedAt: params.now,
        })
        .where(eq(scheduleSlotAdjustments.id, adjustment.id))
        .returning();
      if (row) {
        trimmed.push({ before: adjustment, after: row });
      }
    }
  }

  return { created, adjustment: termination, updated, cancelled, trimmed };
}
