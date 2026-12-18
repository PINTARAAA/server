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
  const mailService = {
    sendLessonRequestNotification: vi.fn(async () => undefined),
  };
  const service = new LessonRequestNotificationsService(db, mailService as never);
  return { service, mailService };
}

describe('LessonRequestNotificationsService', () => {
  it('notifies the other party when a parent acts', async () => {
    const { service, mailService } = build();

    await service.notify({
      event: 'REQUEST_CREATED',
      audience: 'OTHER_PARTY',
      actorId: 'parent-1',
      requestId: 'req-1',
      type: 'LEAVE',
      context,
      note: 'Cuti keluarga',
    });

    expect(mailService.sendLessonRequestNotification).toHaveBeenCalledTimes(1);
    expect(mailService.sendLessonRequestNotification).toHaveBeenCalledWith(
      'tutor@example.com',
      expect.objectContaining({
        recipientName: 'Tutor A',
        actorName: 'Ibu Budi',
        event: 'REQUEST_CREATED',
        linkPath: '/dashboard/lesson-requests/req-1',
      }),
    );
  });

  it('notifies both parties for admin decisions', async () => {
    const { service, mailService } = build();

    await service.notify({
      event: 'REQUEST_ADMIN_APPROVED',
      audience: 'BOTH_PARTIES',
      actorId: 'admin-1',
      requestId: 'req-1',
      type: 'TERMINATION',
      context,
    });

    expect(mailService.sendLessonRequestNotification).toHaveBeenCalledTimes(2);
    const recipients = mailService.sendLessonRequestNotification.mock.calls.map(
      (call) => call[0],
    );
    expect(recipients).toEqual([
      'parent@example.com',
      'tutor@example.com',
    ]);
  });

  it('notifies all active admins for termination requests', async () => {
    const { service, mailService } = build([
      { email: 'admin1@example.com' },
      { email: 'admin2@example.com' },
      { email: null },
    ]);

    await service.notify({
      event: 'REQUEST_CREATED',
      audience: 'ADMINS',
      actorId: 'parent-1',
      requestId: 'req-1',
      type: 'TERMINATION',
      context,
    });

    expect(mailService.sendLessonRequestNotification).toHaveBeenCalledTimes(2);
    expect(
      mailService.sendLessonRequestNotification.mock.calls.map((call) => call[0]),
    ).toEqual(['admin1@example.com', 'admin2@example.com']);
  });

  it('uses the proposed schedule when present', async () => {
    const { service, mailService } = build();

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

    expect(mailService.sendLessonRequestNotification).toHaveBeenCalledWith(
      'tutor@example.com',
      expect.objectContaining({
        dayOfWeek: 5,
        startTime: '17:00',
        endTime: '18:30',
      }),
    );
  });
});
