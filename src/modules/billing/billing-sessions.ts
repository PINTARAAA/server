import {
  and,
  asc,
  count,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  lte,
  notExists,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { studentAvatarUrl, userAvatarUrl } from '../../common/upload/avatar.util.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  invoiceItems,
  lessonSessionSubjects,
  lessonSessions,
  studentAssignments,
  studentRegistrations,
  students,
  subjects,
  tutorPayoutItems,
  users,
} from '../../infrastructure/database/schema/index.js';
import type { PeriodRange, UnbilledSessionSnapshot } from './billing.util.js';

type DbReader = Pick<DrizzleDB, 'select'>;

const parentUsers = alias(users, 'billing_parent_users');
const tutorUsers = alias(users, 'billing_tutor_users');

async function loadSessions(
  db: DbReader,
  buildCondition: (reader: DbReader) => SQL,
): Promise<UnbilledSessionSnapshot[]> {
  const rows = await db
    .select({
      sessionId: lessonSessions.id,
      sessionDate: lessonSessions.sessionDate,
      pricePerSession: lessonSessions.pricePerSession,
      tutorFee: lessonSessions.tutorFee,
      sessionDurationMinutes: lessonSessions.sessionDurationMinutes,
      studentId: students.id,
      studentName: students.name,
      studentAvatarKey: students.avatarKey,
      studentUpdatedAt: students.updatedAt,
      parentId: students.parentId,
      parentName: parentUsers.name,
      parentAvatarKey: parentUsers.avatarKey,
      parentUpdatedAt: parentUsers.updatedAt,
      parentEmail: parentUsers.email,
      parentPhone: parentUsers.phone,
      tutorId: studentAssignments.tutorId,
      tutorName: tutorUsers.name,
      tutorAvatarKey: tutorUsers.avatarKey,
      tutorUpdatedAt: tutorUsers.updatedAt,
    })
    .from(lessonSessions)
    .innerJoin(
      studentAssignments,
      eq(lessonSessions.assignmentId, studentAssignments.id),
    )
    .innerJoin(
      studentRegistrations,
      eq(studentAssignments.registrationId, studentRegistrations.id),
    )
    .innerJoin(students, eq(studentRegistrations.studentId, students.id))
    .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
    .innerJoin(tutorUsers, eq(studentAssignments.tutorId, tutorUsers.id))
    .where(
      and(
        eq(lessonSessions.status, 'COMPLETED'),
        isNotNull(lessonSessions.pricePerSession),
        isNotNull(lessonSessions.tutorFee),
        isNotNull(lessonSessions.sessionDurationMinutes),
        buildCondition(db),
      ),
    )
    .orderBy(
      asc(lessonSessions.sessionDate),
      asc(lessonSessions.startTime),
      asc(lessonSessions.id),
    );

  const subjectMap = await loadSubjectNames(
    db,
    rows.map((row) => row.sessionId),
  );

  return rows.map((row) => ({
    sessionId: row.sessionId,
    sessionDate: row.sessionDate,
    pricePerSession: Number(row.pricePerSession ?? 0),
    tutorFee: Number(row.tutorFee ?? 0),
    sessionDurationMinutes: Number(row.sessionDurationMinutes ?? 0),
    studentId: row.studentId,
    studentName: row.studentName,
    studentAvatarUrl: studentAvatarUrl(
      row.studentId,
      row.studentAvatarKey,
      row.studentUpdatedAt,
    ),
    parentId: row.parentId,
    parentName: row.parentName,
    parentAvatarUrl: userAvatarUrl(
      row.parentId,
      row.parentAvatarKey,
      row.parentUpdatedAt,
    ),
    parentEmail: row.parentEmail ?? null,
    parentPhone: row.parentPhone ?? null,
    tutorId: row.tutorId,
    tutorName: row.tutorName,
    tutorAvatarUrl: userAvatarUrl(
      row.tutorId,
      row.tutorAvatarKey,
      row.tutorUpdatedAt,
    ),
    subjectNames: subjectMap.get(row.sessionId) ?? [],
  }));
}

async function loadSubjectNames(
  db: DbReader,
  sessionIds: string[],
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (sessionIds.length === 0) {
    return result;
  }

  const rows = await db
    .select({
      sessionId: lessonSessionSubjects.lessonSessionId,
      name: subjects.name,
    })
    .from(lessonSessionSubjects)
    .innerJoin(subjects, eq(lessonSessionSubjects.subjectId, subjects.id))
    .where(inArray(lessonSessionSubjects.lessonSessionId, sessionIds))
    .orderBy(asc(subjects.name));

  for (const row of rows) {
    const names = result.get(row.sessionId) ?? [];
    names.push(row.name);
    result.set(row.sessionId, names);
  }
  return result;
}

export function loadInvoiceableSessions(
  db: DbReader,
): Promise<UnbilledSessionSnapshot[]> {
  return loadSessions(db, (reader) =>
    notExists(
      reader
        .select({ one: sql`1` })
        .from(invoiceItems)
        .where(eq(invoiceItems.sessionId, lessonSessions.id)),
    ),
  );
}

export function loadPayoutableSessions(
  db: DbReader,
): Promise<UnbilledSessionSnapshot[]> {
  return loadSessions(
    db,
    (reader) =>
      and(
        exists(
          reader
            .select({ one: sql`1` })
            .from(invoiceItems)
            .where(eq(invoiceItems.sessionId, lessonSessions.id)),
        ),
        notExists(
          reader
            .select({ one: sql`1` })
            .from(tutorPayoutItems)
            .where(eq(tutorPayoutItems.sessionId, lessonSessions.id)),
        ),
      )!,
  );
}


export interface InvoiceableSummary {
  sessionCount: number;
  parentCount: number;
  totalAmount: number;
}

export interface PayoutableSummary {
  sessionCount: number;
  tutorCount: number;
  totalAmount: number;
}

export interface PeriodSessionStatusCounts {
  scheduledSessions: number;
  pendingVerificationSessions: number;
}

export async function loadInvoiceableSummary(
  db: DbReader,
): Promise<InvoiceableSummary> {
  const [row] = await db
    .select({
      sessionCount: count(),
      parentCount: sql<number>`count(distinct ${students.parentId})::int`,
      totalAmount: sql<number>`coalesce(sum(${lessonSessions.pricePerSession}), 0)::int`,
    })
    .from(lessonSessions)
    .innerJoin(
      studentAssignments,
      eq(lessonSessions.assignmentId, studentAssignments.id),
    )
    .innerJoin(
      studentRegistrations,
      eq(studentAssignments.registrationId, studentRegistrations.id),
    )
    .innerJoin(students, eq(studentRegistrations.studentId, students.id))
    .where(
      and(
        eq(lessonSessions.status, 'COMPLETED'),
        isNotNull(lessonSessions.pricePerSession),
        isNotNull(lessonSessions.tutorFee),
        isNotNull(lessonSessions.sessionDurationMinutes),
        notExists(
          db
            .select({ one: sql`1` })
            .from(invoiceItems)
            .where(eq(invoiceItems.sessionId, lessonSessions.id)),
        ),
      ),
    );

  return {
    sessionCount: Number(row?.sessionCount ?? 0),
    parentCount: Number(row?.parentCount ?? 0),
    totalAmount: Number(row?.totalAmount ?? 0),
  };
}

export async function loadPayoutableSummary(
  db: DbReader,
): Promise<PayoutableSummary> {
  const [row] = await db
    .select({
      sessionCount: count(),
      tutorCount: sql<number>`count(distinct ${studentAssignments.tutorId})::int`,
      totalAmount: sql<number>`coalesce(sum(${lessonSessions.tutorFee}), 0)::int`,
    })
    .from(lessonSessions)
    .innerJoin(
      studentAssignments,
      eq(lessonSessions.assignmentId, studentAssignments.id),
    )
    .where(
      and(
        eq(lessonSessions.status, 'COMPLETED'),
        isNotNull(lessonSessions.pricePerSession),
        isNotNull(lessonSessions.tutorFee),
        isNotNull(lessonSessions.sessionDurationMinutes),
        exists(
          db
            .select({ one: sql`1` })
            .from(invoiceItems)
            .where(eq(invoiceItems.sessionId, lessonSessions.id)),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(tutorPayoutItems)
            .where(eq(tutorPayoutItems.sessionId, lessonSessions.id)),
        ),
      ),
    );

  return {
    sessionCount: Number(row?.sessionCount ?? 0),
    tutorCount: Number(row?.tutorCount ?? 0),
    totalAmount: Number(row?.totalAmount ?? 0),
  };
}

export async function loadPeriodSessionStatusCounts(
  db: DbReader,
  range: PeriodRange,
): Promise<PeriodSessionStatusCounts> {
  const rows = await db
    .select({
      status: lessonSessions.status,
      total: count(),
    })
    .from(lessonSessions)
    .where(
      and(
        gte(lessonSessions.sessionDate, range.periodStart),
        lte(lessonSessions.sessionDate, range.periodEnd),
        inArray(lessonSessions.status, ['SCHEDULED', 'PENDING_VERIFICATION']),
      ),
    )
    .groupBy(lessonSessions.status);

  const counts: PeriodSessionStatusCounts = {
    scheduledSessions: 0,
    pendingVerificationSessions: 0,
  };
  for (const row of rows) {
    if (row.status === 'SCHEDULED') {
      counts.scheduledSessions = Number(row.total ?? 0);
    } else if (row.status === 'PENDING_VERIFICATION') {
      counts.pendingVerificationSessions = Number(row.total ?? 0);
    }
  }
  return counts;
}
