import { BadRequestException } from '@nestjs/common';
import {
  buildInvoicePreview,
  buildPayoutPreview,
  formatInvoiceNumber,
  generateInvoiceCode,
  groupSessionsByParent,
  groupSessionsByTutor,
  lastDayOfMonth,
  parsePeriod,
  type UnbilledSessionSnapshot,
} from './billing.util.js';

function snapshot(
  overrides: Partial<UnbilledSessionSnapshot> & { sessionId: string },
): UnbilledSessionSnapshot {
  return {
    sessionId: overrides.sessionId,
    sessionDate: overrides.sessionDate ?? '2026-01-10',
    pricePerSession: overrides.pricePerSession ?? 35000,
    tutorFee: overrides.tutorFee ?? 25000,
    sessionDurationMinutes: overrides.sessionDurationMinutes ?? 90,
    studentId: overrides.studentId ?? 'student-1',
    studentName: overrides.studentName ?? 'Budi',
    parentId: overrides.parentId ?? 'parent-1',
    parentName: overrides.parentName ?? 'Ibu Ani',
    parentEmail: overrides.parentEmail ?? 'parent@example.com',
    parentPhone: overrides.parentPhone ?? '081234567890',
    tutorId: overrides.tutorId ?? 'tutor-1',
    tutorName: overrides.tutorName ?? 'Tutor Satu',
    subjectNames: overrides.subjectNames ?? ['Matematika'],
  };
}

const sessions = [
  snapshot({
    sessionId: 'session-a',
    sessionDate: '2026-01-10',
    pricePerSession: 35000,
    tutorFee: 25000,
  }),
  snapshot({
    sessionId: 'session-b',
    sessionDate: '2025-12-28',
    pricePerSession: 40000,
    tutorFee: 30000,
    subjectNames: ['Fisika'],
  }),
  snapshot({
    sessionId: 'session-c',
    sessionDate: '2026-01-15',
    studentId: 'student-2',
    studentName: 'Citra',
    parentId: 'parent-2',
    parentName: 'Bapak Budi',
    tutorId: 'tutor-2',
    tutorName: 'Tutor Dua',
  }),
];

describe('billing util', () => {
  it('parses a YYYY-MM period into inclusive month bounds', () => {
    expect(parsePeriod('2026-01')).toEqual({
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
    });
    expect(parsePeriod('2026-02').periodEnd).toBe('2026-02-28');
    expect(parsePeriod('2024-02').periodEnd).toBe('2024-02-29');
  });

  it('rejects invalid period formats', () => {
    for (const period of ['2026-13', '2026-00', '2026-1', '202601', 'abc']) {
      expect(() => parsePeriod(period)).toThrow(BadRequestException);
    }
  });

  it('returns the last day of the month for a date', () => {
    expect(lastDayOfMonth(new Date('2026-01-15T00:00:00.000Z'))).toBe('2026-01-31');
    expect(lastDayOfMonth(new Date('2026-02-01T00:00:00.000Z'))).toBe('2026-02-28');
    expect(lastDayOfMonth(new Date('2024-02-10T00:00:00.000Z'))).toBe('2024-02-29');
    expect(lastDayOfMonth(new Date('2026-12-25T00:00:00.000Z'))).toBe('2026-12-31');
  });

  it('formats invoice numbers per period with a 4-digit sequence and unique code', () => {
    expect(formatInvoiceNumber('2026-01', 1, '7KQ2M9')).toBe('INV/202601/0001-7KQ2M9');
    expect(formatInvoiceNumber('2026-01', 12, 'AB34CD')).toBe('INV/202601/0012-AB34CD');
  });

  it('generates 6-character invoice codes without ambiguous characters', () => {
    const code = generateInvoiceCode();
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    expect(code).not.toMatch(/[IO01]/);

    const codes = new Set(Array.from({ length: 100 }, () => generateInvoiceCode()));
    expect(codes.size).toBeGreaterThan(90);
  });

  it('groups unbilled sessions per parent and per tutor with totals', () => {
    const parentGroups = groupSessionsByParent(sessions);
    expect(parentGroups.map((group) => [group.parentId, group.total])).toEqual([
      ['parent-2', 35000],
      ['parent-1', 75000],
    ]);

    const tutorGroups = groupSessionsByTutor(sessions);
    expect(tutorGroups.map((group) => [group.tutorId, group.total])).toEqual([
      ['tutor-2', 25000],
      ['tutor-1', 55000],
    ]);
  });

  it('builds a grouped invoice preview with totals, sorting, and catch-up flags', () => {
    const preview = buildInvoicePreview(parsePeriod('2026-01'), sessions);

    expect(preview.totalSessions).toBe(3);
    expect(preview.totalAmount).toBe(110000);
    expect(preview.parents).toHaveLength(2);
    expect(preview.parents.map((parent) => parent.parentName)).toEqual([
      'Bapak Budi',
      'Ibu Ani',
    ]);

    const [bapakBudi, ibuAni] = preview.parents;
    expect(bapakBudi.students[0].totalAmount).toBe(35000);
    expect(ibuAni.sessionCount).toBe(2);
    expect(ibuAni.totalAmount).toBe(75000);
    expect(ibuAni.students[0].sessionCount).toBe(2);
    expect(ibuAni.students[0].totalAmount).toBe(75000);
    expect(ibuAni.students[0].sessions.map((session) => session.sessionId)).toEqual([
      'session-b',
      'session-a',
    ]);
    expect(ibuAni.students[0].sessions.map((session) => session.isOutsidePeriod)).toEqual([
      true,
      false,
    ]);
  });

  it('builds a grouped tutor payout preview with totals and catch-up flags', () => {
    const preview = buildPayoutPreview(parsePeriod('2026-01'), sessions);

    expect(preview.totalSessions).toBe(3);
    expect(preview.totalAmount).toBe(80000);
    expect(preview.tutors.map((tutor) => tutor.tutorName)).toEqual([
      'Tutor Dua',
      'Tutor Satu',
    ]);
    expect(preview.tutors[0].totalAmount).toBe(25000);
    expect(preview.tutors[1].totalAmount).toBe(55000);
    expect(preview.tutors[1].sessions.map((session) => session.sessionId)).toEqual([
      'session-b',
      'session-a',
    ]);
    expect(preview.tutors[1].sessions.map((session) => session.isOutsidePeriod)).toEqual([
      true,
      false,
    ]);
  });
});
