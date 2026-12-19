import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { userAvatarUrl } from '../../../common/upload/avatar.util.js';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import {
  educationLevels,
  grades,
  registrationScheduleSlotSubjects,
  registrationScheduleSlots,
  studentRegistrations,
  students,
  subjects,
  tutorAvailabilities,
  tutorProfiles,
  tutorSubjects,
  users,
} from '../../../infrastructure/database/schema/index.js';
import type { ListCandidatesQueryDto } from '../dto/list-candidates-query.dto.js';
import type {
  CandidateAvailabilitySlotDto,
  CandidateDto,
  CandidateListResponseDto,
} from '../dto/candidate-response.dto.js';
import {
  filterOverlappingTutorSlots,
  haversineKm,
  normalizeTime,
  roundDistance,
  type TimeSlotRange,
} from '../matching.util.js';

function toNullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

interface RankedCandidate {
  dto: CandidateDto;
  matchedSubjectCount: number;
  meetsAvailability: boolean;
  exactDistance: number | null;
  name: string;
}

@Injectable()
export class CandidatesService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async findCandidates(
    registrationId: string,
    slotId: string,
    query: ListCandidatesQueryDto,
  ): Promise<CandidateListResponseDto> {
    const [context] = await this.db
      .select({
        registrationId: studentRegistrations.id,
        status: studentRegistrations.status,
        levelId: educationLevels.id,
        studentLatitude: students.latitude,
        studentLongitude: students.longitude,
      })
      .from(studentRegistrations)
      .innerJoin(students, eq(studentRegistrations.studentId, students.id))
      .innerJoin(grades, eq(students.gradeId, grades.id))
      .innerJoin(educationLevels, eq(grades.levelId, educationLevels.id))
      .where(eq(studentRegistrations.id, registrationId))
      .limit(1);

    if (!context) {
      throw new NotFoundException('Pendaftaran tidak ditemukan');
    }
    if (context.status !== 'VERIFIED') {
      throw new ConflictException('Pendaftaran belum diverifikasi');
    }

    const [slotRow] = await this.db
      .select({
        id: registrationScheduleSlots.id,
        dayOfWeek: registrationScheduleSlots.dayOfWeek,
        startTime: registrationScheduleSlots.startTime,
        endTime: registrationScheduleSlots.endTime,
      })
      .from(registrationScheduleSlots)
      .where(
        and(
          eq(registrationScheduleSlots.id, slotId),
          eq(registrationScheduleSlots.registrationId, registrationId),
        ),
      )
      .limit(1);

    if (!slotRow) {
      throw new NotFoundException('Slot jadwal tidak ditemukan');
    }

    const subjectRows = await this.db
      .select({
        id: subjects.id,
        name: subjects.name,
      })
      .from(registrationScheduleSlotSubjects)
      .innerJoin(
        subjects,
        eq(registrationScheduleSlotSubjects.subjectId, subjects.id),
      )
      .where(eq(registrationScheduleSlotSubjects.slotId, slotId))
      .orderBy(asc(subjects.name));

    const tutorRows = await this.db
      .select({
        id: users.id,
        name: users.name,
        avatarKey: users.avatarKey,
        updatedAt: users.updatedAt,
        latitude: tutorProfiles.latitude,
        longitude: tutorProfiles.longitude,
      })
      .from(users)
      .leftJoin(tutorProfiles, eq(tutorProfiles.userId, users.id))
      .where(and(eq(users.role, 'TUTOR'), eq(users.status, 'ACTIVE')));

    if (tutorRows.length === 0) {
      return { data: [] };
    }

    const tutorIds = tutorRows.map((tutor) => tutor.id);
    const subjectIds = subjectRows.map((subject) => subject.id);

    const [subjectMatchRows, availabilityRows] = await Promise.all([
      subjectIds.length === 0
        ? Promise.resolve([] as Array<{ tutorId: string; subjectId: string }>)
        : this.db
            .select({
              tutorId: tutorSubjects.tutorId,
              subjectId: tutorSubjects.subjectId,
            })
            .from(tutorSubjects)
            .where(
              and(
                eq(tutorSubjects.levelId, context.levelId),
                inArray(tutorSubjects.tutorId, tutorIds),
                inArray(tutorSubjects.subjectId, subjectIds),
              ),
            ),
      this.db
        .select({
          tutorId: tutorAvailabilities.tutorId,
          dayOfWeek: tutorAvailabilities.dayOfWeek,
          startTime: tutorAvailabilities.startTime,
          endTime: tutorAvailabilities.endTime,
        })
        .from(tutorAvailabilities)
        .where(inArray(tutorAvailabilities.tutorId, tutorIds))
        .orderBy(
          asc(tutorAvailabilities.dayOfWeek),
          asc(tutorAvailabilities.startTime),
        ),
    ]);

    const subjectMatchesByTutor = new Map<string, Set<string>>();
    for (const row of subjectMatchRows) {
      const set = subjectMatchesByTutor.get(row.tutorId) ?? new Set<string>();
      set.add(row.subjectId);
      subjectMatchesByTutor.set(row.tutorId, set);
    }

    const availabilityByTutor = new Map<string, TimeSlotRange[]>();
    for (const row of availabilityRows) {
      const list = availabilityByTutor.get(row.tutorId) ?? [];
      list.push({
        dayOfWeek: Number(row.dayOfWeek),
        startTime: row.startTime,
        endTime: row.endTime,
      });
      availabilityByTutor.set(row.tutorId, list);
    }

    const studentLatitude = toNullableNumber(context.studentLatitude);
    const studentLongitude = toNullableNumber(context.studentLongitude);
    const slotRange: TimeSlotRange = {
      dayOfWeek: Number(slotRow.dayOfWeek),
      startTime: slotRow.startTime,
      endTime: slotRow.endTime,
    };

    const ranked: RankedCandidate[] = [];

    for (const tutor of tutorRows) {
      const matchedSubjectIds =
        subjectMatchesByTutor.get(tutor.id) ?? new Set<string>();
      const matchedSubjects = subjectRows
        .filter((subject) => matchedSubjectIds.has(subject.id))
        .map((subject) => ({ subjectId: subject.id, name: subject.name }));

      const tutorSlots = availabilityByTutor.get(tutor.id) ?? [];
      const overlappingSlots = filterOverlappingTutorSlots([slotRange], tutorSlots);
      const isAvailableForSlot = overlappingSlots.length > 0;

      const tutorLatitude = toNullableNumber(tutor.latitude);
      const tutorLongitude = toNullableNumber(tutor.longitude);
      const exactDistance =
        tutorLatitude !== null &&
        tutorLongitude !== null &&
        studentLatitude !== null &&
        studentLongitude !== null
          ? haversineKm(
              studentLatitude,
              studentLongitude,
              tutorLatitude,
              tutorLongitude,
            )
          : null;

      if (
        query.maxDistanceKm !== undefined &&
        (exactDistance === null || exactDistance > query.maxDistanceKm)
      ) {
        continue;
      }

      const availability: CandidateAvailabilitySlotDto[] = overlappingSlots.map(
        (slot) => ({
          dayOfWeek: slot.dayOfWeek,
          startTime: normalizeTime(slot.startTime),
          endTime: normalizeTime(slot.endTime),
        }),
      );

      ranked.push({
        dto: {
          tutorId: tutor.id,
          name: tutor.name,
          avatarUrl: userAvatarUrl(tutor.id, tutor.avatarKey, tutor.updatedAt),
          distanceKm: exactDistance === null ? null : roundDistance(exactDistance),
          matchedSubjects,
          isAvailableForSlot,
          availability,
        },
        matchedSubjectCount: matchedSubjects.length,
        meetsAvailability: isAvailableForSlot,
        exactDistance,
        name: tutor.name,
      });
    }

    ranked.sort((a, b) => {
      if (b.matchedSubjectCount !== a.matchedSubjectCount) {
        return b.matchedSubjectCount - a.matchedSubjectCount;
      }
      if (a.meetsAvailability !== b.meetsAvailability) {
        return a.meetsAvailability ? -1 : 1;
      }
      if (a.exactDistance === null && b.exactDistance !== null) {
        return 1;
      }
      if (a.exactDistance !== null && b.exactDistance === null) {
        return -1;
      }
      if (
        a.exactDistance !== null &&
        b.exactDistance !== null &&
        a.exactDistance !== b.exactDistance
      ) {
        return a.exactDistance - b.exactDistance;
      }
      return a.name.localeCompare(b.name);
    });

    const limit = query.limit ?? 20;
    return {
      data: ranked.slice(0, limit).map((candidate) => candidate.dto),
    };
  }
}
