import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import { LessonRequestNotificationsService } from './lesson-request-notifications.service.js';
import type { SlotContext } from './lesson-request-context.service.js';

const context: SlotContext = {
  scheduleSlotId: 'slot-1',
  scheduleId: 'schedule-1',
  assignmentId: 'assignment-1',
  registrationId: 'reg-1',
  registrationSlotId: 'reg-slot-1',
  dayOfWeek: 3,
  startTime: '16:00',
  endTime: '17:30',
  slotActive: true,
  scheduleActive: true,
  acceptedOfferId: 'offer-1',
  tutorId: 'tutor-1',
  tutorName: 'Tutor A',
  tutorEmail: 'tutor@example.com',
  tutorStatus: 'ACTIVE',
  registrationStatus: 'VERIFIED',
  studentId: 'student-1',
  studentName: 'Budi',
  studentParentId: 'parent-1',
  parentName: 'Ibu Budi',
  parentEmail: 'parent@example.com',
};

function build(dbSelectResult: unknown[] = []) {
  const chain: any = { from: vi.fn(), where: vi.fn() };
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
      Promise.resolve(dbSelectResult).then(resolve, reject),
  });
  const db = { select: vi.fn(() => chain) } as unknown as DrizzleDB;
  const notificationsService = {
    notify: vi.fn(async () => ({ created: 1, failed: false })),
  };
  const service = new LessonRequestNotificationsService(
    db,
    notificationsService as never,
  );
  return { service, notificationsService };
}

type NotifyInput = {
  type: string;
  title: string;
  body: string;
  linkPath: string;
  recipients: Array<{ userId: string; name: string; email?: string | null }>;
  dedupeKey: (recipientId: string) => string;
  sendEmail: (recipient: {
    userId: string;
    name: string;
    email?: string | null;
  }) => unknown;
};

describe('LessonRequestNotificationsService', () => {
  it('notifies the other party when a parent acts', async () => {
    const { service, notificationsService } = build();

    await service.notify({
      event: 'REQUEST_CREATED',
      audience: 'OTHER_PARTY',
      actorId: 'parent-1',
      requestId: 'req-1',
      type: 'LEAVE',
      context,
      note: 'Cuti keluarga',
      anchor: 'activity-1',
    });

    expect(notificationsService.notify).toHaveBeenCalledTimes(1);
    const input = notificationsService.notify.mock.calls[0]?.[0] as NotifyInput;
    expect(input).toMatchObject({
      type: 'LESSON_REQUEST_CREATED',
      entityType: 'LESSON_REQUEST',
      entityId: 'req-1',
      linkPath: '/dashboard/lesson-requests/req-1',
      recipients: [
        {
          userId: 'tutor-1',
          name: 'Tutor A',
          email: 'tutor@example.com',
        },
      ],
    });
    expect(input.dedupeKey('tutor-1')).toBe(
      'lesson-request:req-1:REQUEST_CREATED:activity-1:tutor-1',
    );
    expect((input as { sendWhatsApp?: boolean }).sendWhatsApp).not.toBe(true);
    expect(input.sendEmail(input.recipients[0]!)).toEqual({
      template: 'lesson-request-notification',
      data: expect.objectContaining({
        recipientName: 'Tutor A',
        actorName: 'Ibu Budi',
        event: 'REQUEST_CREATED',
        linkPath: '/dashboard/lesson-requests/req-1',
      }),
    });
  });

  it('notifies both parties for admin decisions', async () => {
    const { service, notificationsService } = build();

    await service.notify({
      event: 'REQUEST_ADMIN_APPROVED',
      audience: 'BOTH_PARTIES',
      actorId: 'admin-1',
      requestId: 'req-1',
      type: 'TERMINATION',
      context,
    });

    expect(notificationsService.notify).toHaveBeenCalledTimes(1);
    const input = notificationsService.notify.mock.calls[0]?.[0] as NotifyInput;
    expect(input.type).toBe('LESSON_REQUEST_ADMIN_APPROVED');
    expect(input.recipients.map((recipient) => recipient.userId)).toEqual([
      'parent-1',
      'tutor-1',
    ]);
  });

  it('notifies all active admins for termination requests, keeping accounts without email', async () => {
    const { service, notificationsService } = build([
      { id: 'admin-1', name: 'Admin 1', email: 'admin1@example.com' },
      { id: 'admin-2', name: 'Admin 2', email: 'admin2@example.com' },
      { id: 'admin-3', name: 'Admin 3', email: null },
    ]);

    await service.notify({
      event: 'REQUEST_CREATED',
      audience: 'ADMINS',
      actorId: 'parent-1',
      requestId: 'req-1',
      type: 'TERMINATION',
      context,
    });

    expect(notificationsService.notify).toHaveBeenCalledTimes(1);
    const input = notificationsService.notify.mock.calls[0]?.[0] as NotifyInput;
    expect(input.recipients).toEqual([
      { userId: 'admin-1', name: 'Admin 1', email: 'admin1@example.com' },
      { userId: 'admin-2', name: 'Admin 2', email: 'admin2@example.com' },
      { userId: 'admin-3', name: 'Admin 3', email: null },
    ]);
  });

  it('uses the proposed schedule when present', async () => {
    const { service, notificationsService } = build();

    await service.notify({
      event: 'REQUEST_COUNTER_OFFERED',
      audience: 'OTHER_PARTY',
      actorId: 'parent-1',
      requestId: 'req-1',
      type: 'SCHEDULE_CHANGE',
      context,
      terms: {
        newDayOfWeek: 5,
        newStartTime: '17:00',
        newEndTime: '18:30',
      },
    });

    const input = notificationsService.notify.mock.calls[0]?.[0] as NotifyInput;
    expect(input.sendEmail(input.recipients[0]!)).toEqual({
      template: 'lesson-request-notification',
      data: expect.objectContaining({
        dayOfWeek: 5,
        startTime: '17:00',
        endTime: '18:30',
      }),
    });
  });
});
