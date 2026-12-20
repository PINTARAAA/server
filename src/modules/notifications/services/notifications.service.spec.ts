import { NotFoundException } from '@nestjs/common';
import type { CacheService } from '../../../infrastructure/cache/index.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';
import { NotificationsService } from './notifications.service.js';

function createChain(result: unknown) {
  const chain: any = {};
  for (const method of [
    'from',
    'where',
    'orderBy',
    'limit',
    'offset',
    'values',
    'onConflictDoNothing',
    'returning',
    'set',
  ]) {
    chain[method] = vi.fn(() => chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });
  chain.catch = vi.fn(
    (reject?: (reason: unknown) => unknown) => Promise.resolve(result).catch(reject),
  );
  return chain;
}

function build(options: {
  insertResult?: unknown;
  selectResults?: unknown[];
  updateResults?: unknown[];
  cache?: Partial<CacheService>;
} = {}) {
  const insertChain = createChain(options.insertResult ?? []);
  const selectChains = (options.selectResults ?? []).map((result) => createChain(result));
  const updateChains = (options.updateResults ?? []).map((result) => createChain(result));
  let selectIndex = 0;
  let updateIndex = 0;
  const db = {
    insert: vi.fn(() => insertChain),
    select: vi.fn(() => {
      const chain = selectChains[selectIndex];
      selectIndex += 1;
      if (!chain) throw new Error('Unexpected select');
      return chain;
    }),
    update: vi.fn(() => {
      const chain = updateChains[updateIndex];
      updateIndex += 1;
      if (!chain) throw new Error('Unexpected update');
      return chain;
    }),
  } as unknown as DrizzleDB;
  const mailService = { sendRequest: vi.fn(async () => undefined) };
  const whatsappService = { send: vi.fn(async () => undefined) };
  const mailJobStatusService = {
    markError: vi.fn(async () => undefined),
    markSent: vi.fn(async () => undefined),
  };
  const service = new NotificationsService(
    db,
    mailService as never,
    whatsappService as never,
    mailJobStatusService as never,
    options.cache as CacheService | undefined,
  );
  return {
    service,
    db,
    mailService,
    whatsappService,
    mailJobStatusService,
    insertChain,
    updateChains,
    selectChains,
  };
}

describe('NotificationsService', () => {
  it('creates in-app notifications and sends email only to recipients with email', async () => {
    const { service, mailService, insertChain } = build({
      insertResult: [
        { id: 'notif-1', recipientId: 'user-1', dedupeKey: 'key-1' },
        { id: 'notif-2', recipientId: 'user-2', dedupeKey: 'key-2' },
      ],
      updateResults: [undefined, undefined],
    });

    const result = await service.notify({
      type: 'TUTOR_OFFER',
      title: 'Judul',
      body: 'Isi',
      linkPath: '/dashboard/offers/offer-1',
      entityType: 'TUTOR_OFFER',
      entityId: 'offer-1',
      recipients: [
        { userId: 'user-1', name: 'Tutor A', email: 'tutor@example.com' },
        { userId: 'user-2', name: 'Tutor B', email: null },
      ],
      dedupeKey: (userId) => `key-${userId}`,
      sendEmail: (recipient) => ({
        template: 'tutor-offer',
        data: {
          recipientName: recipient.name,
          studentName: 'Budi',
          gradeName: 'Kelas 7',
          levelName: 'SMP',
          dayOfWeek: 1,
          startTime: '15:00',
          endTime: '16:30',
          subjectNames: ['Matematika'],
          linkPath: '/dashboard/offers/offer-1',
        },
      }),
    });

    expect(result).toEqual({ created: 2, failed: false });
    expect(insertChain.values).toHaveBeenCalledWith([
      expect.objectContaining({
        recipientId: 'user-1',
        dedupeKey: 'key-user-1',
        title: 'Judul',
        linkPath: '/dashboard/offers/offer-1',
      }),
      expect.objectContaining({
        recipientId: 'user-2',
        dedupeKey: 'key-user-2',
      }),
    ]);
    expect(mailService.sendRequest).toHaveBeenCalledTimes(1);
    expect(mailService.sendRequest).toHaveBeenCalledWith(
      'tutor@example.com',
      expect.objectContaining({ template: 'tutor-offer' }),
      { notificationId: 'notif-1' },
    );
  });


  it('sends WhatsApp for newly inserted notifications and records status', async () => {
    const { service, whatsappService, updateChains } = build({
      insertResult: [{ id: 'notif-1', recipientId: 'user-1', dedupeKey: 'key-1' }],
      updateResults: [undefined],
    });

    const result = await service.notify({
      type: 'INVOICE_ISSUED',
      title: 'Judul',
      body: 'Isi',
      linkPath: '/dashboard/invoices/inv-1',
      entityType: 'INVOICE',
      entityId: 'inv-1',
      recipients: [
        {
          userId: 'user-1',
          name: 'Ibu Ani',
          email: null,
          phone: '0812-3456-7890',
        },
      ],
      dedupeKey: () => 'key-1',
      sendWhatsApp: true,
    });

    expect(result).toEqual({ created: 1, failed: false });
    expect(whatsappService.send).toHaveBeenCalledWith('6281234567890', {
      title: 'Judul',
      body: 'Isi',
      linkPath: '/dashboard/invoices/inv-1',
    });
    expect(updateChains[0]?.set).toHaveBeenCalledWith({
      whatsappSentAt: expect.any(Date),
      whatsappError: null,
    });
  });

  it('records truncated WhatsApp error without failing notification', async () => {
    const { service, whatsappService, updateChains } = build({
      insertResult: [{ id: 'notif-1', recipientId: 'user-1', dedupeKey: 'key-1' }],
      updateResults: [undefined],
    });
    whatsappService.send.mockRejectedValueOnce(new Error('x'.repeat(1200)));

    const result = await service.notify({
      type: 'INVOICE_ISSUED',
      title: 'Judul',
      body: 'Isi',
      entityType: 'INVOICE',
      entityId: 'inv-1',
      recipients: [{ userId: 'user-1', name: 'Ibu Ani', phone: '081234567890' }],
      dedupeKey: () => 'key-1',
      sendWhatsApp: true,
    });

    expect(result).toEqual({ created: 1, failed: false });
    expect(updateChains[0]?.set).toHaveBeenCalledWith({
      whatsappError: 'x'.repeat(1000),
    });
  });

  it('skips WhatsApp for missing/invalid phone, disabled flag, and duplicates', async () => {
    const disabled = build({
      insertResult: [{ id: 'notif-1', recipientId: 'user-1', dedupeKey: 'key-1' }],
    });
    await disabled.service.notify({
      type: 'INVOICE_ISSUED',
      title: 'Judul',
      body: 'Isi',
      entityType: 'INVOICE',
      entityId: 'inv-1',
      recipients: [{ userId: 'user-1', name: 'Ibu Ani', phone: '081234567890' }],
      dedupeKey: () => 'key-1',
    });
    expect(disabled.whatsappService.send).not.toHaveBeenCalled();
    expect(disabled.updateChains).toHaveLength(0);

    const invalidPhone = build({
      insertResult: [{ id: 'notif-1', recipientId: 'user-1', dedupeKey: 'key-1' }],
    });
    await invalidPhone.service.notify({
      type: 'INVOICE_ISSUED',
      title: 'Judul',
      body: 'Isi',
      entityType: 'INVOICE',
      entityId: 'inv-1',
      recipients: [
        { userId: 'user-1', name: 'Ibu Ani', phone: '123' },
        { userId: 'user-2', name: 'Ibu Dewi', phone: null },
      ],
      dedupeKey: (id) => `key-${id}`,
      sendWhatsApp: true,
    });
    expect(invalidPhone.whatsappService.send).not.toHaveBeenCalled();
    expect(invalidPhone.updateChains).toHaveLength(0);

    const duplicate = build({
      insertResult: [],
    });
    await duplicate.service.notify({
      type: 'INVOICE_ISSUED',
      title: 'Judul',
      body: 'Isi',
      entityType: 'INVOICE',
      entityId: 'inv-1',
      recipients: [{ userId: 'user-1', name: 'Ibu Ani', phone: '081234567890' }],
      dedupeKey: () => 'key-1',
      sendWhatsApp: true,
    });
    expect(duplicate.whatsappService.send).not.toHaveBeenCalled();
  });

  it('keeps email and WhatsApp delivery independent on failure', async () => {
    const { service, mailService, whatsappService, mailJobStatusService, updateChains } = build({
      insertResult: [{ id: 'notif-1', recipientId: 'user-1', dedupeKey: 'key-1' }],
      updateResults: [undefined],
    });
    mailService.sendRequest.mockRejectedValueOnce(new Error('smtp down'));

    const result = await service.notify({
      type: 'INVOICE_ISSUED',
      title: 'Judul',
      body: 'Isi',
      entityType: 'INVOICE',
      entityId: 'inv-1',
      recipients: [
        {
          userId: 'user-1',
          name: 'Ibu Ani',
          email: 'ani@example.com',
          phone: '081234567890',
        },
      ],
      dedupeKey: () => 'key-1',
      sendEmail: () => ({
        template: 'invoice-issued',
        data: {
          recipientName: 'Ibu Ani',
          invoiceNumber: 'INV/202601/0001',
          period: '2026-01',
          total: 35000,
          dueDate: '2026-01-31',
          sessionCount: 1,
          linkPath: '/dashboard/invoices/inv-1',
        },
      }),
      sendWhatsApp: true,
    });

    expect(result).toEqual({ created: 1, failed: false });
    expect(whatsappService.send).toHaveBeenCalledTimes(1);
    expect(mailJobStatusService.markError).toHaveBeenCalledWith(
      'notif-1',
      expect.stringContaining('QUEUE_ENQUEUE_FAILED: smtp down'),
    );
    expect(updateChains[0]?.set).toHaveBeenCalledWith({
      whatsappSentAt: expect.any(Date),
      whatsappError: null,
    });
  });

  it('does not resend email for duplicate notifications', async () => {
    const { service, mailService } = build({ insertResult: [] });

    const result = await service.notify({
      type: 'TUTOR_OFFER',
      title: 'Judul',
      body: 'Isi',
      entityType: 'TUTOR_OFFER',
      entityId: 'offer-1',
      recipients: [{ userId: 'user-1', name: 'Tutor', email: 'tutor@example.com' }],
      dedupeKey: () => 'key-1',
      sendEmail: () => ({
        template: 'tutor-offer',
        data: {
          recipientName: 'Tutor',
          studentName: 'Budi',
          gradeName: 'Kelas 7',
          levelName: 'SMP',
          dayOfWeek: 1,
          startTime: '15:00',
          endTime: '16:30',
          subjectNames: [],
          linkPath: '/dashboard/offers/offer-1',
        },
      }),
    });

    expect(result).toEqual({ created: 0, failed: false });
    expect(mailService.sendRequest).not.toHaveBeenCalled();
  });

  it('returns failed and skips email when insert fails', async () => {
    const { service, mailService, insertChain } = build();
    insertChain.values.mockImplementation(() => {
      throw new Error('db down');
    });

    const result = await service.notify({
      type: 'TUTOR_OFFER',
      title: 'Judul',
      body: 'Isi',
      entityType: 'TUTOR_OFFER',
      entityId: 'offer-1',
      recipients: [{ userId: 'user-1', name: 'Tutor', email: 'tutor@example.com' }],
      dedupeKey: () => 'key-1',
      sendEmail: () => ({
        template: 'tutor-offer',
        data: {
          recipientName: 'Tutor',
          studentName: 'Budi',
          gradeName: 'Kelas 7',
          levelName: 'SMP',
          dayOfWeek: 1,
          startTime: '15:00',
          endTime: '16:30',
          subjectNames: [],
          linkPath: '/dashboard/offers/offer-1',
        },
      }),
    });

    expect(result).toEqual({ created: 0, failed: true });
    expect(mailService.sendRequest).not.toHaveBeenCalled();
  });

  it('lists notifications with unread count', async () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    const { service } = build({
      selectResults: [
        [
          {
            id: 'notif-1',
            recipientId: 'user-1',
            type: 'TUTOR_OFFER',
            title: 'Judul',
            body: 'Isi',
            linkPath: '/dashboard/offers/offer-1',
            entityType: 'TUTOR_OFFER',
            entityId: 'offer-1',
            dedupeKey: 'key-1',
            payload: {},
            readAt: null,
            emailSentAt: null,
            emailError: null,
            createdAt: now,
          },
        ],
        [{ value: 1 }],
        [{ value: 1 }],
      ],
    });

    const result = await service.findAll('user-1', { page: 1, limit: 20 });

    expect(result).toMatchObject({
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
      unreadCount: 1,
      data: [
        {
          id: 'notif-1',
          title: 'Judul',
          readAt: null,
          createdAt: now.toISOString(),
        },
      ],
    });
  });

  it('marks a notification as read and enforces ownership', async () => {
    const row = {
      id: 'notif-1',
      recipientId: 'user-1',
      type: 'TUTOR_OFFER',
      title: 'Judul',
      body: 'Isi',
      linkPath: null,
      entityType: 'TUTOR_OFFER',
      entityId: 'offer-1',
      dedupeKey: 'key-1',
      payload: {},
      readAt: null,
      emailSentAt: null,
      emailError: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const { service } = build({
      selectResults: [[row]],
      updateResults: [[{ ...row, readAt: new Date('2026-01-02T00:00:00.000Z') }]],
    });

    const result = await service.markRead('user-1', 'notif-1');

    expect(result.readAt).toBe('2026-01-02T00:00:00.000Z');

    const missing = build({ selectResults: [[]] });
    await expect(missing.service.markRead('other', 'notif-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('marks all unread notifications as read', async () => {
    const { service } = build({ updateResults: [[{ id: 'a' }, { id: 'b' }]] });

    await expect(service.markAllRead('user-1')).resolves.toBe(2);
  });

  it('invalidates unread count caches for recipients with new notifications', async () => {
    const invalidateNamespace = vi.fn(async () => undefined);
    const { service } = build({
      insertResult: [
        { id: 'notif-1', recipientId: 'user-1', dedupeKey: 'key-1' },
        { id: 'notif-2', recipientId: 'user-2', dedupeKey: 'key-2' },
      ],
      cache: { invalidateNamespace } as unknown as Partial<CacheService>,
    });

    await service.notify({
      type: 'TUTOR_OFFER',
      title: 'Judul',
      body: 'Isi',
      entityType: 'TUTOR_OFFER',
      entityId: 'offer-1',
      recipients: [
        { userId: 'user-1', name: 'Tutor A' },
        { userId: 'user-2', name: 'Tutor B' },
      ],
      dedupeKey: (userId) => `key-${userId}`,
    });

    expect(invalidateNamespace).toHaveBeenCalledTimes(2);
    expect(invalidateNamespace).toHaveBeenCalledWith('notifications:unread:user-1');
    expect(invalidateNamespace).toHaveBeenCalledWith('notifications:unread:user-2');
  });

  it('serves unread count from cache when available', async () => {
    const getOrSet = vi.fn(async () => 4);
    const { service, db } = build({
      cache: { getOrSet } as unknown as Partial<CacheService>,
    });

    await expect(service.unreadCount('user-1')).resolves.toBe(4);

    expect(getOrSet).toHaveBeenCalledWith(
      'notifications:unread:user-1',
      'count',
      300,
      expect.any(Function),
    );
    expect(db.select).not.toHaveBeenCalled();
  });

  it('invalidates the unread count cache after marking notifications read', async () => {
    const row = {
      id: 'notif-1',
      recipientId: 'user-1',
      type: 'TUTOR_OFFER',
      title: 'Judul',
      body: 'Isi',
      linkPath: null,
      entityType: 'TUTOR_OFFER',
      entityId: 'offer-1',
      dedupeKey: 'key-1',
      payload: {},
      readAt: null,
      emailSentAt: null,
      emailError: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const invalidateNamespace = vi.fn(async () => undefined);
    const { service } = build({
      selectResults: [[row]],
      updateResults: [[{ ...row, readAt: new Date('2026-01-02T00:00:00.000Z') }]],
      cache: { invalidateNamespace } as unknown as Partial<CacheService>,
    });

    await service.markRead('user-1', 'notif-1');

    expect(invalidateNamespace).toHaveBeenCalledWith('notifications:unread:user-1');
  });
});
