import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, gte, inArray, lte, ne } from 'drizzle-orm';
import type { DbExecutor } from '../../../common/database/db-executor.js';
import {
  lessonRequests,
  lessonScheduleSlots,
  lessonSchedules,
  lessonSessions,
  scheduleSlotAdjustments,
  studentAssignments,
  studentRegistrations,
  tutorAvailabilities,
  type LeaveChangeAction,
  type LessonRequestType,
  type ScheduleChangeMode,
} from '../../../infrastructure/database/schema/index.js';
import {
  EffectiveScheduleService,
  resolveEffectiveForDate,
  type SlotAdjustmentRow,
} from '../../lesson-sessions/services/effective-schedule.service.js';
import {
  computeEndTime,
  isValidDateOnly,
  isValidTimeOnly,
  normalizeTime,
  rangesOverlap,
  slotDurationMinutes,
  slotsOverlapPattern,
  timeToMinutes,
  todayUtcDateOnly,
  type LessonRequestTerms,
} from '../lesson-request.util.js';
import type { SlotContext } from './lesson-request-context.service.js';

export interface RequestTermsInput {
  changeMode?: string | null;
  newDayOfWeek?: number | null;
  newStartTime?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  leaveChangeAction?: string | null;
  targetRequestId?: string | null;
  newEndDate?: string | null;
  effectiveDate?: string | null;
}

export interface LessonRequestWarning {
  code: 'STUDENT_SLOT_CONFLICT' | 'TUTOR_SLOT_CONFLICT' | 'TUTOR_UNAVAILABLE';
  message: string;
  relatedScheduleSlotId?: string;
}

export interface LeaveTarget {
  request: typeof lessonRequests.$inferSelect;
  adjustment: SlotAdjustmentRow;
}

function provided(value: unknown): value is string | number {
  return value !== undefined && value !== null && value !== '';
}

function requireDate(value: unknown, field: string): string {
  if (!provided(value) || !isValidDateOnly(value)) {
    throw new BadRequestException(`${field} wajib berupa tanggal YYYY-MM-DD`);
  }
  return value;
}

function requireTime(value: unknown, field: string): string {
  if (!provided(value) || !isValidTimeOnly(value)) {
    throw new BadRequestException(`${field} harus berformat HH:mm`);
  }
  return normalizeTime(value);
}

function ensureNotPast(date: string, today: string, field: string): void {
  if (date < today) {
    throw new BadRequestException(`${field} tidak boleh tanggal yang sudah lewat`);
  }
}

@Injectable()
export class LessonRequestValidationService {
  constructor(
    private readonly effectiveScheduleService: EffectiveScheduleService,
  ) {}

  async loadLeaveTarget(
    db: DbExecutor,
    targetRequestId: string,
    context: SlotContext,
  ): Promise<LeaveTarget> {
    const [target] = await db
      .select()
      .from(lessonRequests)
      .where(eq(lessonRequests.id, targetRequestId))
      .limit(1);

    if (!target) {
      throw new NotFoundException('Permohonan target tidak ditemukan');
    }
    if (
      target.type !== 'LEAVE' ||
      target.status !== 'APPROVED' ||
      target.scheduleSlotId !== context.scheduleSlotId
    ) {
      throw new ConflictException(
        'Permohonan target harus berupa cuti APPROVED pada slot yang sama',
      );
    }

    const [adjustment] = await db
      .select()
      .from(scheduleSlotAdjustments)
      .where(
        and(
          eq(scheduleSlotAdjustments.requestId, target.id),
          eq(scheduleSlotAdjustments.kind, 'LEAVE'),
        ),
      )
      .limit(1);

    if (!adjustment || adjustment.status !== 'ACTIVE') {
      throw new ConflictException('Cuti target sudah tidak aktif');
    }

    return { request: target, adjustment };
  }

  async validateTerms(
    db: DbExecutor,
    type: LessonRequestType,
    input: RequestTermsInput,
    context: SlotContext,
    options: { targetRequestId?: string | null; today?: string } = {},
  ): Promise<{ terms: LessonRequestTerms; targetLeave?: LeaveTarget }> {
    const today = options.today ?? todayUtcDateOnly();

    switch (type) {
      case 'SCHEDULE_CHANGE': {
        const mode = input.changeMode;
        if (mode !== 'TEMPORARY' && mode !== 'PERMANENT') {
          throw new BadRequestException('changeMode wajib TEMPORARY atau PERMANENT');
        }
        const newDayOfWeek = input.newDayOfWeek;
        if (
          typeof newDayOfWeek !== 'number' ||
          !Number.isInteger(newDayOfWeek) ||
          newDayOfWeek < 1 ||
          newDayOfWeek > 7
        ) {
          throw new BadRequestException('newDayOfWeek harus antara 1 sampai 7');
        }
        const newStartTime = requireTime(input.newStartTime, 'newStartTime');
        const effectiveFrom = requireDate(input.effectiveFrom, 'effectiveFrom');
        ensureNotPast(effectiveFrom, today, 'effectiveFrom');

        let effectiveTo: string | null = null;
        if (mode === 'TEMPORARY') {
          effectiveTo = requireDate(input.effectiveTo, 'effectiveTo');
          ensureNotPast(effectiveTo, today, 'effectiveTo');
          if (effectiveTo < effectiveFrom) {
            throw new BadRequestException('effectiveTo harus >= effectiveFrom');
          }
        } else if (provided(input.effectiveTo)) {
          throw new BadRequestException(
            'effectiveTo harus kosong untuk perubahan PERMANENT',
          );
        }

        const duration = slotDurationMinutes(context.startTime, context.endTime);
        const newEndTime = computeEndTime(newStartTime, duration);
        if (!newEndTime) {
          throw new BadRequestException(
            'Jam berakhir hasil perhitungan melewati 24:00 atau tidak valid',
          );
        }

        const effective = await this.effectiveScheduleService.resolveForSlotDate(
          db,
          context.scheduleSlotId,
          effectiveFrom,
        );
        if (
          !effective.blocked &&
          effective.dayOfWeek === newDayOfWeek &&
          effective.startTime === newStartTime &&
          effective.endTime === newEndTime
        ) {
          throw new BadRequestException(
            'Jadwal baru tidak boleh sama persis dengan jadwal efektif saat ini',
          );
        }

        return {
          terms: {
            changeMode: mode as ScheduleChangeMode,
            newDayOfWeek,
            newStartTime,
            newEndTime,
            effectiveFrom,
            effectiveTo,
            leaveChangeAction: null,
            targetRequestId: null,
          },
        };
      }
      case 'LEAVE': {
        const startDate = requireDate(input.startDate, 'startDate');
        const endDate = requireDate(input.endDate, 'endDate');
        ensureNotPast(startDate, today, 'startDate');
        if (endDate < startDate) {
          throw new BadRequestException('endDate harus >= startDate');
        }
        return {
          terms: {
            changeMode: null,
            newDayOfWeek: null,
            newStartTime: null,
            newEndTime: null,
            effectiveFrom: startDate,
            effectiveTo: endDate,
            leaveChangeAction: null,
            targetRequestId: null,
          },
        };
      }
      case 'LEAVE_CHANGE': {
        const targetRequestId =
          options.targetRequestId ?? input.targetRequestId ?? null;
        if (!provided(targetRequestId)) {
          throw new BadRequestException('targetRequestId wajib diisi');
        }
        const action = input.leaveChangeAction;
        if (action !== 'SHORTEN' && action !== 'CANCEL') {
          throw new BadRequestException('action wajib SHORTEN atau CANCEL');
        }

        const target = await this.loadLeaveTarget(
          db,
          targetRequestId,
          context,
        );
        const leaveFrom = target.adjustment.effectiveFrom;
        const leaveTo = target.adjustment.effectiveTo;
        if (!leaveTo || today > leaveTo) {
          throw new ConflictException('Cuti target sudah berakhir');
        }

        if (action === 'SHORTEN') {
          const newEndDate = requireDate(input.newEndDate, 'newEndDate');
          if (newEndDate >= leaveTo) {
            throw new BadRequestException(
              'newEndDate harus lebih awal dari tanggal akhir cuti saat ini',
            );
          }
          if (today < leaveFrom) {
            if (newEndDate < leaveFrom) {
              throw new BadRequestException(
                'newEndDate tidak boleh sebelum tanggal mulai cuti',
              );
            }
          } else if (newEndDate < today) {
            throw new BadRequestException(
              'newEndDate tidak boleh tanggal yang sudah lewat',
            );
          }
          return {
            terms: {
              changeMode: null,
              newDayOfWeek: null,
              newStartTime: null,
              newEndTime: null,
              effectiveFrom: null,
              effectiveTo: newEndDate,
              leaveChangeAction: 'SHORTEN' as LeaveChangeAction,
              targetRequestId,
            },
            targetLeave: target,
          };
        }

        if (provided(input.newEndDate)) {
          throw new BadRequestException(
            'newEndDate harus kosong untuk action CANCEL',
          );
        }
        return {
          terms: {
            changeMode: null,
            newDayOfWeek: null,
            newStartTime: null,
            newEndTime: null,
            effectiveFrom: null,
            effectiveTo: null,
            leaveChangeAction: 'CANCEL' as LeaveChangeAction,
            targetRequestId,
          },
          targetLeave: target,
        };
      }
      case 'TERMINATION': {
        const effectiveFrom = requireDate(input.effectiveDate, 'effectiveDate');
        ensureNotPast(effectiveFrom, today, 'effectiveDate');
        return {
          terms: {
            changeMode: null,
            newDayOfWeek: null,
            newStartTime: null,
            newEndTime: null,
            effectiveFrom,
            effectiveTo: null,
            leaveChangeAction: null,
            targetRequestId: null,
          },
        };
      }
      default:
        throw new BadRequestException('Tipe permohonan tidak valid');
    }
  }

  async validateForApply(
    db: DbExecutor,
    type: LessonRequestType,
    terms: LessonRequestTerms,
    context: SlotContext,
    options: {
      requestId?: string;
      today?: string;
      isCreate?: boolean;
    } = {},
  ): Promise<void> {
    const today = options.today ?? todayUtcDateOnly();

    if (!context.slotActive || !context.scheduleActive) {
      throw new ConflictException('Slot jadwal sudah tidak aktif');
    }
    if (context.tutorStatus !== 'ACTIVE') {
      throw new ConflictException('Tutor tidak aktif');
    }
    if (context.registrationStatus !== 'VERIFIED') {
      throw new ConflictException(
        'Pendaftaran siswa tidak lagi berstatus VERIFIED',
      );
    }

    if (type !== 'TERMINATION') {
      const [pending] = await db
        .select({ id: lessonRequests.id })
        .from(lessonRequests)
        .where(
          and(
            eq(lessonRequests.scheduleSlotId, context.scheduleSlotId),
            inArray(lessonRequests.status, ['PENDING_RESPONSE', 'PENDING_ADMIN']),
            options.requestId
              ? ne(lessonRequests.id, options.requestId)
              : undefined,
          ),
        )
        .limit(1);
      if (pending) {
        throw new ConflictException(
          'Sudah ada permohonan menunggu pada slot jadwal ini',
        );
      }
    } else {
      const [pending] = await db
        .select({ id: lessonRequests.id })
        .from(lessonRequests)
        .where(
          and(
            eq(lessonRequests.scheduleSlotId, context.scheduleSlotId),
            inArray(lessonRequests.status, ['PENDING_RESPONSE', 'PENDING_ADMIN']),
            options.requestId
              ? ne(lessonRequests.id, options.requestId)
              : undefined,
          ),
        )
        .limit(1);
      if (pending) {
        throw new ConflictException(
          'Sudah ada permohonan menunggu pada slot jadwal ini',
        );
      }
    }

    const activeAdjustments = await db
      .select()
      .from(scheduleSlotAdjustments)
      .where(
        and(
          eq(scheduleSlotAdjustments.scheduleSlotId, context.scheduleSlotId),
          eq(scheduleSlotAdjustments.status, 'ACTIVE'),
        ),
      );

    if (type === 'TERMINATION') {
      if (activeAdjustments.some((item) => item.kind === 'TERMINATION')) {
        throw new ConflictException('Slot jadwal sudah memiliki permohonan berhenti');
      }
      await this.assertSessionsNotBlocked(db, type, terms, context);
      return;
    }

    const termination = activeAdjustments.find(
      (item) => item.kind === 'TERMINATION',
    );

    if (type === 'LEAVE_CHANGE') {
      const targetRequestId = terms.targetRequestId;
      if (!targetRequestId) {
        throw new BadRequestException('targetRequestId wajib diisi');
      }
      const target = await this.loadLeaveTarget(db, targetRequestId, context);
      const leaveTo = target.adjustment.effectiveTo;
      if (!leaveTo || today > leaveTo) {
        throw new ConflictException('Cuti target sudah berakhir');
      }
      if (target.adjustment.requestId === options.requestId) {
        throw new ConflictException('Permohonan target tidak valid');
      }
      if (termination && leaveTo >= termination.effectiveFrom) {
        throw new ConflictException(
          'Cuti beririsan dengan jadwal berhenti yang sudah berlaku',
        );
      }
      if (terms.leaveChangeAction === 'SHORTEN') {
        const newEnd = terms.effectiveTo;
        if (!newEnd || newEnd >= leaveTo) {
          throw new ConflictException(
            'Tanggal akhir cuti baru tidak lagi valid',
          );
        }
        if (today < target.adjustment.effectiveFrom) {
          if (newEnd < target.adjustment.effectiveFrom) {
            throw new ConflictException(
              'Tanggal akhir cuti baru tidak lagi valid',
            );
          }
        } else if (newEnd < today) {
          throw new ConflictException(
            'Tanggal akhir cuti baru tidak lagi valid',
          );
        }
      }
      return;
    }

    const from = terms.effectiveFrom;
    const to = terms.effectiveTo;
    if (!from) {
      throw new BadRequestException('effectiveFrom wajib diisi');
    }

    if (termination && (to === null || to >= termination.effectiveFrom)) {
      throw new ConflictException(
        'Permohonan tidak boleh beririsan dengan jadwal berhenti yang sudah berlaku',
      );
    }

    for (const adjustment of activeAdjustments) {
      if (adjustment.kind === 'TERMINATION') continue;
      if (options.requestId && adjustment.requestId === options.requestId) {
        continue;
      }
      if (
        rangesOverlap(
          { from, to },
          { from: adjustment.effectiveFrom, to: adjustment.effectiveTo },
        )
      ) {
        throw new ConflictException(
          'Rentang permohonan beririsan dengan penyesuaian jadwal aktif',
        );
      }
    }

    await this.assertSessionsNotBlocked(db, type, terms, context);
  }

  private async assertSessionsNotBlocked(
    db: DbExecutor,
    type: LessonRequestType,
    terms: LessonRequestTerms,
    context: SlotContext,
  ): Promise<void> {
    if (type === 'LEAVE_CHANGE') return;
    const from = terms.effectiveFrom;
    if (!from) return;
    const conditions = [
      eq(lessonSessions.scheduleSlotId, context.scheduleSlotId),
      inArray(lessonSessions.status, ['PENDING_VERIFICATION', 'COMPLETED']),
      gte(lessonSessions.sessionDate, from),
    ];
    if (
      (type === 'SCHEDULE_CHANGE' || type === 'LEAVE') &&
      terms.effectiveTo !== null
    ) {
      conditions.push(lte(lessonSessions.sessionDate, terms.effectiveTo));
    }
    const [session] = await db
      .select({ id: lessonSessions.id })
      .from(lessonSessions)
      .where(and(...conditions))
      .limit(1);
    if (session) {
      throw new ConflictException(
        'Sudah ada sesi terverifikasi atau menunggu verifikasi pada rentang tanggal tersebut',
      );
    }
  }

  async buildWarnings(
    db: DbExecutor,
    context: SlotContext,
    terms: LessonRequestTerms,
  ): Promise<LessonRequestWarning[]> {
    if (
      terms.changeMode === null ||
      terms.newDayOfWeek === null ||
      terms.newStartTime === null ||
      terms.newEndTime === null ||
      terms.effectiveFrom === null
    ) {
      return [];
    }

    const warnings: LessonRequestWarning[] = [];
    const newPattern = {
      dayOfWeek: terms.newDayOfWeek,
      startTime: terms.newStartTime,
      endTime: terms.newEndTime,
    };

    const studentSlots = await db
      .select({
        id: lessonScheduleSlots.id,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
      })
      .from(lessonScheduleSlots)
      .innerJoin(
        lessonSchedules,
        eq(lessonScheduleSlots.scheduleId, lessonSchedules.id),
      )
      .innerJoin(
        studentAssignments,
        eq(lessonSchedules.assignmentId, studentAssignments.id),
      )
      .innerJoin(
        studentRegistrations,
        eq(studentAssignments.registrationId, studentRegistrations.id),
      )
      .where(
        and(
          eq(lessonSchedules.isActive, true),
          eq(lessonScheduleSlots.isActive, true),
          eq(studentRegistrations.studentId, context.studentId),
          ne(lessonScheduleSlots.id, context.scheduleSlotId),
        ),
      );

    const tutorSlots = await db
      .select({
        id: lessonScheduleSlots.id,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
      })
      .from(lessonScheduleSlots)
      .innerJoin(
        lessonSchedules,
        eq(lessonScheduleSlots.scheduleId, lessonSchedules.id),
      )
      .innerJoin(
        studentAssignments,
        eq(lessonSchedules.assignmentId, studentAssignments.id),
      )
      .where(
        and(
          eq(lessonSchedules.isActive, true),
          eq(lessonScheduleSlots.isActive, true),
          eq(studentAssignments.tutorId, context.tutorId),
          ne(lessonScheduleSlots.id, context.scheduleSlotId),
        ),
      );

    const allSlotIds = Array.from(
      new Set([...studentSlots, ...tutorSlots].map((slot) => slot.id)),
    );
    const adjustments = await this.effectiveScheduleService.loadActiveAdjustments(
      db,
      allSlotIds,
    );
    const adjustmentsBySlot = new Map<string, SlotAdjustmentRow[]>();
    for (const adjustment of adjustments) {
      const list = adjustmentsBySlot.get(adjustment.scheduleSlotId) ?? [];
      list.push(adjustment);
      adjustmentsBySlot.set(adjustment.scheduleSlotId, list);
    }

    const checkSlots = (
      slots: Array<{
        id: string;
        dayOfWeek: number;
        startTime: string;
        endTime: string;
      }>,
      code: 'STUDENT_SLOT_CONFLICT' | 'TUTOR_SLOT_CONFLICT',
      message: string,
    ) => {
      for (const slot of slots) {
        const resolved = resolveEffectiveForDate(
          {
            dayOfWeek: Number(slot.dayOfWeek),
            startTime: normalizeTime(slot.startTime),
            endTime: normalizeTime(slot.endTime),
          },
          adjustmentsBySlot.get(slot.id) ?? [],
          terms.effectiveFrom as string,
        );
        if (resolved.blocked) continue;
        if (
          slotsOverlapPattern(newPattern, {
            dayOfWeek: resolved.dayOfWeek,
            startTime: resolved.startTime,
            endTime: resolved.endTime,
          })
        ) {
          warnings.push({
            code,
            message,
            relatedScheduleSlotId: slot.id,
          });
        }
      }
    };

    checkSlots(
      studentSlots,
      'STUDENT_SLOT_CONFLICT',
      'Jadwal baru beririsan dengan slot aktif siswa lain',
    );
    checkSlots(
      tutorSlots,
      'TUTOR_SLOT_CONFLICT',
      'Jadwal baru beririsan dengan slot aktif tutor lain',
    );

    const availabilityRows = await db
      .select({
        startTime: tutorAvailabilities.startTime,
        endTime: tutorAvailabilities.endTime,
      })
      .from(tutorAvailabilities)
      .where(
        and(
          eq(tutorAvailabilities.tutorId, context.tutorId),
          eq(tutorAvailabilities.dayOfWeek, terms.newDayOfWeek),
        ),
      );

    const newStart = timeToMinutes(terms.newStartTime);
    const newEnd = timeToMinutes(terms.newEndTime);
    const available = availabilityRows.some(
      (row) =>
        timeToMinutes(row.startTime) <= newStart &&
        timeToMinutes(row.endTime) >= newEnd,
    );
    if (!available) {
      warnings.push({
        code: 'TUTOR_UNAVAILABLE',
        message: 'Tutor tidak memiliki ketersediaan pada hari dan jam baru',
      });
    }

    return warnings;
  }
}
