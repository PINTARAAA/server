import {
  computeEffectiveState,
  resolveEffectiveForDate,
  type SlotAdjustmentRow,
} from './effective-schedule.service.js';

const base = { dayOfWeek: 3, startTime: '16:00:00', endTime: '17:30:00' };

function adjustment(
  overrides: Partial<SlotAdjustmentRow>,
): SlotAdjustmentRow {
  return {
    id: 'adj-1',
    scheduleSlotId: 'slot-1',
    requestId: 'req-1',
    kind: 'TEMPORARY_CHANGE',
    status: 'ACTIVE',
    effectiveFrom: '2026-03-01',
    effectiveTo: '2026-03-15',
    newDayOfWeek: 4,
    newStartTime: '17:00:00',
    newEndTime: '18:30:00',
    cancelledBy: null,
    cancelledAt: null,
    cancelReason: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  } as SlotAdjustmentRow;
}

describe('effective schedule helpers', () => {
  it('returns base pattern when no adjustment covers the date', () => {
    expect(resolveEffectiveForDate(base, [], '2026-03-04')).toEqual({
      blocked: false,
      dayOfWeek: 3,
      startTime: '16:00',
      endTime: '17:30',
      adjustmentId: null,
      adjustmentKind: null,
    });
  });

  it('resolves temporary and permanent change patterns', () => {
    const temp = adjustment({});
    const inside = resolveEffectiveForDate(base, [temp], '2026-03-04');
    expect(inside).toMatchObject({
      blocked: false,
      dayOfWeek: 4,
      startTime: '17:00',
      endTime: '18:30',
      adjustmentId: 'adj-1',
    });
    const after = resolveEffectiveForDate(base, [temp], '2026-03-18');
    expect(after).toMatchObject({ dayOfWeek: 3, adjustmentId: null });

    const permanent = adjustment({
      kind: 'PERMANENT_CHANGE',
      effectiveFrom: '2026-03-04',
      effectiveTo: null,
    });
    expect(
      resolveEffectiveForDate(base, [permanent], '2027-01-01'),
    ).toMatchObject({ dayOfWeek: 4, adjustmentId: 'adj-1' });
  });

  it('blocks leave and termination dates', () => {
    const leave = adjustment({
      kind: 'LEAVE',
      effectiveFrom: '2026-03-04',
      effectiveTo: '2026-03-18',
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
    });
    expect(resolveEffectiveForDate(base, [leave], '2026-03-11')).toMatchObject({
      blocked: true,
      reason: 'LEAVE',
      adjustmentId: 'adj-1',
    });

    const termination = adjustment({
      kind: 'TERMINATION',
      effectiveFrom: '2026-03-11',
      effectiveTo: null,
      newDayOfWeek: null,
      newStartTime: null,
      newEndTime: null,
    });
    expect(
      resolveEffectiveForDate(base, [termination], '2026-03-11'),
    ).toMatchObject({ blocked: true, reason: 'TERMINATION' });
    expect(
      resolveEffectiveForDate(base, [termination], '2026-03-04'),
    ).toMatchObject({ blocked: false, adjustmentId: null });
  });

  it('computes active, current, and upcoming effective states', () => {
    expect(computeEffectiveState([], '2026-03-04')).toBe('ACTIVE');
    expect(
      computeEffectiveState([adjustment({})], '2026-03-04'),
    ).toBe('CHANGED');
    expect(
      computeEffectiveState(
        [
          adjustment({
            kind: 'LEAVE',
            newDayOfWeek: null,
            newStartTime: null,
            newEndTime: null,
          }),
        ],
        '2026-03-04',
      ),
    ).toBe('ON_LEAVE');
    expect(
      computeEffectiveState(
        [
          adjustment({
            kind: 'TERMINATION',
            effectiveTo: null,
            newDayOfWeek: null,
            newStartTime: null,
            newEndTime: null,
          }),
        ],
        '2026-03-04',
      ),
    ).toBe('STOPPED');
    expect(
      computeEffectiveState([adjustment({})], '2026-02-20'),
    ).toBe('UPCOMING_CHANGE');
    expect(
      computeEffectiveState(
        [
          adjustment({
            kind: 'LEAVE',
            effectiveFrom: '2026-04-01',
            effectiveTo: '2026-04-03',
            newDayOfWeek: null,
            newStartTime: null,
            newEndTime: null,
          }),
        ],
        '2026-03-20',
      ),
    ).toBe('UPCOMING_LEAVE');
    expect(
      computeEffectiveState(
        [
          adjustment({
            kind: 'TERMINATION',
            effectiveFrom: '2026-04-01',
            effectiveTo: null,
            newDayOfWeek: null,
            newStartTime: null,
            newEndTime: null,
          }),
        ],
        '2026-03-20',
      ),
    ).toBe('UPCOMING_TERMINATION');
  });
});
