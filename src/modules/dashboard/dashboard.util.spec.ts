import { describe, expect, it } from 'vitest';
import type { SlotAdjustmentRow } from '../lesson-sessions/services/effective-schedule.service.js';
import {
  computeScheduleData,
  localTimeOnly,
  localToday,
  weekRangeForDate,
} from './dashboard.util.js';

function slot(overrides: Record<string, unknown> = {}) {
  return {
    slotId: 'slot-1',
    dayOfWeek: 5,
    startTime: '16:00:00',
    endTime: '17:30:00',
    studentName: 'Budi',
    tutorName: 'Tutor A',
    ...overrides,
  };
}

function adjustment(
  overrides: Partial<SlotAdjustmentRow> = {},
): SlotAdjustmentRow {
  return {
    id: 'adjustment-1',
    scheduleSlotId: 'slot-1',
    requestId: 'request-1',
    source: 'LESSON_REQUEST',
    kind: 'TEMPORARY_CHANGE',
    status: 'ACTIVE',
    effectiveFrom: '2026-12-18',
    effectiveTo: '2026-12-18',
    newDayOfWeek: 5,
    newStartTime: '18:00:00',
    newEndTime: '19:30:00',
    cancelledBy: null,
    cancelledAt: null,
    cancelReason: null,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('dashboard.util', () => {
  it('computes local date, time, and Monday-Sunday week range', () => {
    const instant = new Date('2026-12-18T18:30:00.000Z');
    expect(localToday(instant, 'Asia/Jakarta')).toBe('2026-12-19');
    expect(localTimeOnly(instant, 'Asia/Jakarta')).toBe('01:30');
    expect(weekRangeForDate('2026-12-19')).toEqual({
      start: '2026-12-14',
      end: '2026-12-20',
    });
  });

  it('lists today sessions with effective adjustments and recorded status', () => {
    const result = computeScheduleData(
      [slot()],
      new Map([['slot-1', ['Matematika']]]),
      new Map([['slot-1', [adjustment()]]]),
      [
        {
          id: 'session-1',
          scheduleSlotId: 'slot-1',
          sessionDate: '2026-12-18',
          status: 'PENDING_VERIFICATION',
        },
      ],
      {
        today: '2026-12-18',
        weekStart: '2026-12-14',
        weekEnd: '2026-12-20',
        nowTime: '12:00',
      },
    );

    expect(result.todaySessions).toEqual([
      {
        scheduleSlotId: 'slot-1',
        sessionDate: '2026-12-18',
        startTime: '18:00',
        endTime: '19:30',
        studentName: 'Budi',
        tutorName: 'Tutor A',
        subjectNames: ['Matematika'],
        sessionId: 'session-1',
        sessionStatus: 'PENDING_VERIFICATION',
      },
    ]);
    expect(result.unrecordedSessions).toEqual([]);
  });

  it('finds unrecorded sessions in the current week up to now', () => {
    const result = computeScheduleData(
      [slot()],
      new Map([['slot-1', ['Matematika']]]),
      new Map(),
      [
        {
          id: 'session-1',
          scheduleSlotId: 'slot-1',
          sessionDate: '2026-12-11',
          status: 'COMPLETED',
        },
      ],
      {
        today: '2026-12-18',
        weekStart: '2026-12-14',
        weekEnd: '2026-12-20',
        nowTime: '15:00',
      },
    );

    expect(result.unrecordedSessions).toEqual([]);
  });

  it('includes today session only after start time and skips blocked dates', () => {
    const result = computeScheduleData(
      [slot()],
      new Map([['slot-1', ['Matematika']]]),
      new Map(),
      [],
      {
        today: '2026-12-18',
        weekStart: '2026-12-14',
        weekEnd: '2026-12-20',
        nowTime: '15:59',
      },
    );
    expect(result.todaySessions).toHaveLength(1);
    expect(result.unrecordedSessions).toEqual([]);

    const afterStart = computeScheduleData(
      [slot()],
      new Map([['slot-1', ['Matematika']]]),
      new Map(),
      [],
      {
        today: '2026-12-18',
        weekStart: '2026-12-14',
        weekEnd: '2026-12-20',
        nowTime: '16:00',
      },
    );
    expect(afterStart.unrecordedSessions).toHaveLength(1);

    const blocked = computeScheduleData(
      [slot()],
      new Map([['slot-1', ['Matematika']]]),
      new Map([
        [
          'slot-1',
          [
            adjustment({
              kind: 'LEAVE',
              newDayOfWeek: null,
              newStartTime: null,
              newEndTime: null,
            }),
          ],
        ],
      ]),
      [],
      {
        today: '2026-12-18',
        weekStart: '2026-12-14',
        weekEnd: '2026-12-20',
        nowTime: '20:00',
      },
    );
    expect(blocked.todaySessions).toEqual([]);
    expect(blocked.unrecordedSessions).toEqual([]);
  });
});
