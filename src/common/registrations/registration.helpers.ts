import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  educationLevelTariffs,
  grades,
  registrationScheduleSlotSubjects,
  registrationScheduleSlots,
  subjects,
  subjectLevels,
  users,
} from '../../infrastructure/database/schema/index.js';
import type { RegistrationWorkflowStatus } from '../../modules/registrations/dto/list-registrations-query.dto.js';

export type DbReader = Pick<DrizzleDB, 'select'>;

export type ScheduleSlotInput = {
  dayOfWeek: number;
  startTime: string;
  subjectIds: string[];
};

export type PreparedSlot = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subjectIds: string[];
};

export function formatDateOnly(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

export function formatTime(value: string): string {
  return value.slice(0, 5);
}

export function timeToMinutes(value: string): number {
  const [hours, minutes] = formatTime(value).split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function computeWorkflowStatus(
  status: string,
  totalSlots: number,
  plottedSlots: number,
): RegistrationWorkflowStatus {
  if (status === 'PENDING') return 'PENDING_VERIFICATION';
  if (status === 'REJECTED') return 'REJECTED';
  if (totalSlots > 0 && plottedSlots >= totalSlots) return 'COMPLETED';
  return 'TUTOR_OFFERING';
}

export async function getGradeWithLevel(
  db: DbReader,
  gradeId: string,
): Promise<{
  grade: typeof grades.$inferSelect;
  level: typeof educationLevels.$inferSelect;
}> {
  const [row] = await db
    .select({
      grade: grades,
      level: educationLevels,
    })
    .from(grades)
    .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
    .where(eq(grades.id, gradeId))
    .limit(1);

  if (!row) {
    throw new NotFoundException('Kelas tidak ditemukan');
  }
  return row;
}

export async function resolveActiveTariff(
  db: DbReader,
  levelId: string,
  date = new Date().toISOString().slice(0, 10),
): Promise<typeof educationLevelTariffs.$inferSelect> {
  const [tariff] = await db
    .select()
    .from(educationLevelTariffs)
    .where(
      and(
        eq(educationLevelTariffs.levelId, levelId),
        lte(educationLevelTariffs.effectiveFrom, date),
      ),
    )
    .orderBy(desc(educationLevelTariffs.effectiveFrom))
    .limit(1);

  if (!tariff) {
    throw new ConflictException(
      'Tarif jenjang untuk tanggal berjalan belum tersedia',
    );
  }
  return tariff;
}

export async function resolveDurationMinutes(
  db: DbReader,
  levelId: string,
): Promise<number> {
  const tariff = await resolveActiveTariff(db, levelId);
  return Number(tariff.sessionDurationMinutes);
}

export function prepareSlots(
  inputs: ScheduleSlotInput[],
  durationMinutes: number,
): PreparedSlot[] {
  if (inputs.length < 1 || inputs.length > 7) {
    throw new BadRequestException('Jumlah slot jadwal harus 1 sampai 7');
  }

  const prepared: PreparedSlot[] = inputs.map((slot) => {
    if (
      !Number.isInteger(slot.dayOfWeek) ||
      slot.dayOfWeek < 1 ||
      slot.dayOfWeek > 7
    ) {
      throw new BadRequestException('dayOfWeek harus di antara 1 dan 7');
    }
    if (!slot.subjectIds || slot.subjectIds.length === 0) {
      throw new BadRequestException('Setiap slot wajib memiliki minimal 1 mapel');
    }
    const start = timeToMinutes(slot.startTime);
    const end = start + durationMinutes;
    if (end >= 24 * 60) {
      throw new BadRequestException(
        'Slot jadwal melewati batas 24:00 berdasarkan durasi jenjang',
      );
    }
    return {
      dayOfWeek: slot.dayOfWeek,
      startTime: formatTime(slot.startTime),
      endTime: formatMinutes(end),
      subjectIds: slot.subjectIds,
    };
  });

  for (let i = 0; i < prepared.length; i += 1) {
    for (let j = i + 1; j < prepared.length; j += 1) {
      const a = prepared[i]!;
      const b = prepared[j]!;
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      const aStart = timeToMinutes(a.startTime);
      const aEnd = timeToMinutes(a.endTime);
      const bStart = timeToMinutes(b.startTime);
      const bEnd = timeToMinutes(b.endTime);
      if (aStart < bEnd && bStart < aEnd) {
        throw new BadRequestException(
          'Slot jadwal tidak boleh overlap pada hari yang sama',
        );
      }
    }
  }

  return prepared;
}

export async function validateSubjectsForLevel(
  db: DbReader,
  subjectIds: string[],
  levelId: string,
): Promise<void> {
  const foundSubjects = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(inArray(subjects.id, subjectIds));

  const foundSubjectIds = new Set(foundSubjects.map((subject) => subject.id));
  const missingSubjectIds = subjectIds.filter(
    (subjectId) => !foundSubjectIds.has(subjectId),
  );
  if (missingSubjectIds.length > 0) {
    throw new NotFoundException(
      `Mata pelajaran tidak ditemukan: ${missingSubjectIds.join(', ')}`,
    );
  }

  const relations = await db
    .select({ subjectId: subjectLevels.subjectId })
    .from(subjectLevels)
    .where(
      and(
        inArray(subjectLevels.subjectId, subjectIds),
        eq(subjectLevels.levelId, levelId),
      ),
    );

  const relatedSubjectIds = new Set(
    relations.map((relation) => relation.subjectId),
  );
  const unavailableSubjectIds = subjectIds.filter(
    (subjectId) => !relatedSubjectIds.has(subjectId),
  );
  if (unavailableSubjectIds.length > 0) {
    throw new BadRequestException(
      `Mata pelajaran tidak tersedia untuk jenjang siswa: ${unavailableSubjectIds.join(', ')}`,
    );
  }
}

export async function validateSlotsSubjectsForLevel(
  db: DbReader,
  slots: PreparedSlot[],
  levelId: string,
): Promise<void> {
  const subjectIds = [...new Set(slots.flatMap((slot) => slot.subjectIds))];
  if (subjectIds.length === 0) {
    throw new BadRequestException('Setiap slot wajib memiliki minimal 1 mapel');
  }
  await validateSubjectsForLevel(db, subjectIds, levelId);
}

export async function loadRegistrationSlotInputs(
  db: DbReader,
  registrationId: string,
): Promise<ScheduleSlotInput[]> {
  const slots = await db
    .select({
      id: registrationScheduleSlots.id,
      dayOfWeek: registrationScheduleSlots.dayOfWeek,
      startTime: registrationScheduleSlots.startTime,
    })
    .from(registrationScheduleSlots)
    .where(eq(registrationScheduleSlots.registrationId, registrationId))
    .orderBy(
      asc(registrationScheduleSlots.dayOfWeek),
      asc(registrationScheduleSlots.startTime),
    );
  if (slots.length === 0) return [];
  const subjectRows = await db
    .select({
      slotId: registrationScheduleSlotSubjects.slotId,
      subjectId: registrationScheduleSlotSubjects.subjectId,
    })
    .from(registrationScheduleSlotSubjects)
    .innerJoin(
      registrationScheduleSlots,
      eq(registrationScheduleSlotSubjects.slotId, registrationScheduleSlots.id),
    )
    .where(eq(registrationScheduleSlots.registrationId, registrationId));

  return slots.map((slot) => ({
    dayOfWeek: Number(slot.dayOfWeek),
    startTime: formatTime(slot.startTime),
    subjectIds: subjectRows
      .filter((row) => row.slotId === slot.id)
      .map((row) => row.subjectId),
  }));
}

export async function ensureActiveParent(
  db: DbReader,
  userId: string,
): Promise<void> {
  const [parent] = await db
    .select({ id: users.id, role: users.role, status: users.status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!parent) {
    throw new NotFoundException('Wali murid tidak ditemukan');
  }
  if (parent.role !== 'PARENT' || parent.status !== 'ACTIVE') {
    throw new BadRequestException(
      'Target pengguna harus Wali Murid yang aktif',
    );
  }
}
