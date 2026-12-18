import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import type { DbExecutor } from '../../../common/database/db-executor.js';
import {
  lessonScheduleSlots,
  scheduleSlotAdjustments,
  type SlotAdjustmentKind,
} from '../../../infrastructure/database/schema/index.js';
import {
  isDateInRange,
  normalizeTime,
} from '../../lesson-requests/lesson-request.util.js';

export type SlotAdjustmentRow = typeof scheduleSlotAdjustments.$inferSelect;

export interface BaseSlotSchedule {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export type ResolvedSchedule =
  | {
      blocked: false;
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      adjustmentId: string | null;
      adjustmentKind: SlotAdjustmentKind | null;
    }
  | {
      blocked: true;
      reason: 'LEAVE' | 'TERMINATION';
      adjustmentId: string;
      adjustmentKind: SlotAdjustmentKind;
    };

export type EffectiveScheduleState =
  | 'ACTIVE'
  | 'CHANGED'
  | 'ON_LEAVE'
  | 'STOPPED'
  | 'UPCOMING_CHANGE'
  | 'UPCOMING_LEAVE'
  | 'UPCOMING_TERMINATION';

export function resolveFromAdjustment(
  base: BaseSlotSchedule,
  adjustment: SlotAdjustmentRow | undefined | null,
): ResolvedSchedule {
  if (!adjustment) {
    return {
      blocked: false,
      dayOfWeek: Number(base.dayOfWeek),
      startTime: normalizeTime(base.startTime),
      endTime: normalizeTime(base.endTime),
      adjustmentId: null,
      adjustmentKind: null,
    };
  }

  if (
    adjustment.kind === 'LEAVE' ||
    adjustment.kind === 'TERMINATION'
  ) {
    return {
      blocked: true,
      reason: adjustment.kind,
      adjustmentId: adjustment.id,
      adjustmentKind: adjustment.kind,
    };
  }

  return {
    blocked: false,
    dayOfWeek: Number(adjustment.newDayOfWeek),
    startTime: normalizeTime(adjustment.newStartTime ?? base.startTime),
    endTime: normalizeTime(adjustment.newEndTime ?? base.endTime),
    adjustmentId: adjustment.id,
    adjustmentKind: adjustment.kind,
  };
}

function findAdjustmentForDate(
  adjustments: SlotAdjustmentRow[],
  date: string,
): SlotAdjustmentRow | undefined {
  return adjustments.find((adjustment) =>
    isDateInRange(date, adjustment.effectiveFrom, adjustment.effectiveTo),
  );
}

export function resolveEffectiveForDate(
  base: BaseSlotSchedule,
  adjustments: SlotAdjustmentRow[],
  date: string,
): ResolvedSchedule {
  return resolveFromAdjustment(base, findAdjustmentForDate(adjustments, date));
}

export function computeEffectiveState(
  adjustments: SlotAdjustmentRow[],
  today: string,
): EffectiveScheduleState {
  const current = findAdjustmentForDate(adjustments, today);
  if (current) {
    if (current.kind === 'LEAVE') return 'ON_LEAVE';
    if (current.kind === 'TERMINATION') return 'STOPPED';
    return 'CHANGED';
  }

  const upcoming = adjustments
    .filter((adjustment) => adjustment.effectiveFrom > today)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];

  if (upcoming) {
    if (upcoming.kind === 'LEAVE') return 'UPCOMING_LEAVE';
    if (upcoming.kind === 'TERMINATION') return 'UPCOMING_TERMINATION';
    return 'UPCOMING_CHANGE';
  }

  return 'ACTIVE';
}

@Injectable()
export class EffectiveScheduleService {
  async resolveForSlotDate(
    db: DbExecutor,
    scheduleSlotId: string,
    date: string,
  ): Promise<ResolvedSchedule> {
    const [slot] = await db
      .select({
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
      })
      .from(lessonScheduleSlots)
      .where(eq(lessonScheduleSlots.id, scheduleSlotId))
      .limit(1);

    if (!slot) {
      throw new NotFoundException('Slot jadwal tidak ditemukan');
    }

    const [adjustment] = await db
      .select()
      .from(scheduleSlotAdjustments)
      .where(
        and(
          eq(scheduleSlotAdjustments.scheduleSlotId, scheduleSlotId),
          eq(scheduleSlotAdjustments.status, 'ACTIVE'),
          lte(scheduleSlotAdjustments.effectiveFrom, date),
          or(
            isNull(scheduleSlotAdjustments.effectiveTo),
            gte(scheduleSlotAdjustments.effectiveTo, date),
          ),
        ),
      )
      .limit(1);

    return resolveFromAdjustment(slot, adjustment);
  }

  async loadActiveAdjustments(
    db: DbExecutor,
    slotIds: string[],
  ): Promise<SlotAdjustmentRow[]> {
    if (slotIds.length === 0) {
      return [];
    }
    return db
      .select()
      .from(scheduleSlotAdjustments)
      .where(
        and(
          inArray(scheduleSlotAdjustments.scheduleSlotId, slotIds),
          eq(scheduleSlotAdjustments.status, 'ACTIVE'),
        ),
      )
      .orderBy(asc(scheduleSlotAdjustments.effectiveFrom));
  }

  computeEffectiveState(
    adjustments: SlotAdjustmentRow[],
    today: string,
  ): EffectiveScheduleState {
    return computeEffectiveState(adjustments, today);
  }
}
