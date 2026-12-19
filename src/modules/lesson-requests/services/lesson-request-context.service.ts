import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { DbExecutor } from '../../../common/database/db-executor.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { userAvatarUrl } from '../../../common/upload/avatar.util.js';
import {
  lessonScheduleSlots,
  lessonSchedules,
  studentAssignments,
  studentRegistrations,
  students,
  users,
  type LessonRequestStatus,
  type LessonRequestType,
} from '../../../infrastructure/database/schema/index.js';
import { normalizeTime } from '../lesson-request.util.js';

const parentUsers = alias(users, 'parent_users');

export interface SlotContext {
  scheduleSlotId: string;
  scheduleId: string;
  assignmentId: string;
  registrationId: string;
  registrationSlotId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotActive: boolean;
  scheduleActive: boolean;
  acceptedOfferId: string;
  tutorId: string;
  tutorName: string;
  tutorAvatarKey: string | null;
  tutorUpdatedAt: Date;
  tutorEmail?: string | null;
  tutorStatus: string;
  registrationStatus: string;
  studentId: string;
  studentName: string;
  studentAvatarKey: string | null;
  studentUpdatedAt: Date;
  studentParentId: string;
  parentName: string;
  parentAvatarKey: string | null;
  parentUpdatedAt: Date;
  parentEmail?: string | null;
}

export interface PartyDto {
  id: string;
  name: string;
  avatarUrl: string | null;
  role: 'PARENT' | 'TUTOR';
}

export type AvailableAction =
  | 'ACCEPT'
  | 'REJECT'
  | 'COUNTER_OFFER'
  | 'CANCEL'
  | 'APPROVE'
  | 'REVOKE';

export interface RequestActionContext {
  id: string;
  type: LessonRequestType;
  status: LessonRequestStatus;
  requesterId: string;
  requesterRole: 'ADMIN' | 'PARENT' | 'TUTOR';
  lastProposedBy: string;
  effectiveFrom: string | null;
}

export class LessonRequestContextService {
  async loadSlotContext(
    db: DbExecutor,
    scheduleSlotId: string,
  ): Promise<SlotContext | null> {
    const [row] = await db
      .select({
        scheduleSlotId: lessonScheduleSlots.id,
        scheduleId: lessonSchedules.id,
        assignmentId: studentAssignments.id,
        registrationId: studentRegistrations.id,
        registrationSlotId: lessonScheduleSlots.registrationSlotId,
        dayOfWeek: lessonScheduleSlots.dayOfWeek,
        startTime: lessonScheduleSlots.startTime,
        endTime: lessonScheduleSlots.endTime,
        slotActive: lessonScheduleSlots.isActive,
        scheduleActive: lessonSchedules.isActive,
        acceptedOfferId: lessonScheduleSlots.acceptedOfferId,
        tutorId: users.id,
        tutorName: users.name,
        tutorAvatarKey: users.avatarKey,
        tutorUpdatedAt: users.updatedAt,
        tutorEmail: users.email,
        tutorStatus: users.status,
        registrationStatus: studentRegistrations.status,
        studentId: students.id,
        studentName: students.name,
        studentAvatarKey: students.avatarKey,
        studentUpdatedAt: students.updatedAt,
        studentParentId: students.parentId,
        parentName: parentUsers.name,
        parentAvatarKey: parentUsers.avatarKey,
        parentUpdatedAt: parentUsers.updatedAt,
        parentEmail: parentUsers.email,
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
      .innerJoin(students, eq(studentRegistrations.studentId, students.id))
      .innerJoin(users, eq(studentAssignments.tutorId, users.id))
      .innerJoin(parentUsers, eq(students.parentId, parentUsers.id))
      .where(eq(lessonScheduleSlots.id, scheduleSlotId))
      .limit(1);

    if (!row) return null;
    return {
      ...row,
      dayOfWeek: Number(row.dayOfWeek),
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
    };
  }

  async getSlotContext(
    db: DbExecutor,
    scheduleSlotId: string,
  ): Promise<SlotContext> {
    const context = await this.loadSlotContext(db, scheduleSlotId);
    if (!context) {
      throw new NotFoundException('Slot jadwal tidak ditemukan');
    }
    return context;
  }

  ensureCanView(user: AuthUser, context: SlotContext): void {
    if (user.role === 'ADMIN') return;
    if (user.role === 'PARENT' && context.studentParentId === user.id) return;
    if (user.role === 'TUTOR' && context.tutorId === user.id) return;
    throw new ForbiddenException('Anda tidak memiliki akses ke permohonan ini');
  }

  ensureRequester(user: AuthUser, context: SlotContext): 'PARENT' | 'TUTOR' {
    if (user.role === 'PARENT') {
      if (context.studentParentId !== user.id) {
        throw new ForbiddenException('Slot jadwal bukan milik anak Anda');
      }
      return 'PARENT';
    }
    if (user.role === 'TUTOR') {
      if (context.tutorId !== user.id) {
        throw new ForbiddenException('Slot jadwal bukan milik Anda');
      }
      return 'TUTOR';
    }
    throw new ForbiddenException('Admin tidak dapat membuat permohonan');
  }

  getParentParty(context: SlotContext): PartyDto {
    return {
      id: context.studentParentId,
      name: context.parentName,
      avatarUrl: userAvatarUrl(
        context.studentParentId,
        context.parentAvatarKey,
        context.parentUpdatedAt,
      ),
      role: 'PARENT',
    };
  }

  getTutorParty(context: SlotContext): PartyDto {
    return {
      id: context.tutorId,
      name: context.tutorName,
      avatarUrl: userAvatarUrl(
        context.tutorId,
        context.tutorAvatarKey,
        context.tutorUpdatedAt,
      ),
      role: 'TUTOR',
    };
  }

  getPartyById(context: SlotContext, userId: string): PartyDto | null {
    if (context.studentParentId === userId) return this.getParentParty(context);
    if (context.tutorId === userId) return this.getTutorParty(context);
    return null;
  }

  getCounterparty(
    context: SlotContext,
    requesterRole: 'PARENT' | 'TUTOR',
  ): PartyDto {
    return requesterRole === 'PARENT'
      ? this.getTutorParty(context)
      : this.getParentParty(context);
  }

  getActiveResponderId(
    request: RequestActionContext,
    context: SlotContext,
  ): string | null {
    if (request.type === 'TERMINATION') return null;
    if (
      request.lastProposedBy === context.studentParentId ||
      request.lastProposedBy === context.tutorId
    ) {
      return request.lastProposedBy === context.studentParentId
        ? context.tutorId
        : context.studentParentId;
    }
    return null;
  }

  isResponder(
    user: AuthUser,
    request: RequestActionContext,
    context: SlotContext,
  ): boolean {
    if (user.role !== 'PARENT' && user.role !== 'TUTOR') return false;
    return this.getActiveResponderId(request, context) === user.id;
  }

  availableActions(
    user: AuthUser,
    request: RequestActionContext,
    context: SlotContext,
    today: string,
  ): AvailableAction[] {
    const actions: AvailableAction[] = [];

    if (
      request.status === 'PENDING_RESPONSE' ||
      request.status === 'PENDING_ADMIN'
    ) {
      if (request.requesterId === user.id) {
        actions.push('CANCEL');
      }
      if (
        request.status === 'PENDING_RESPONSE' &&
        request.type !== 'TERMINATION' &&
        this.isResponder(user, request, context)
      ) {
        actions.push('ACCEPT', 'REJECT', 'COUNTER_OFFER');
      }
      if (
        request.status === 'PENDING_ADMIN' &&
        request.type === 'TERMINATION' &&
        user.role === 'ADMIN'
      ) {
        actions.push('APPROVE', 'REJECT');
      }
    } else if (
      request.status === 'APPROVED' &&
      user.role === 'ADMIN' &&
      (request.type === 'SCHEDULE_CHANGE' || request.type === 'LEAVE') &&
      request.effectiveFrom !== null &&
      request.effectiveFrom > today
    ) {
      actions.push('REVOKE');
    }

    return actions;
  }
}
