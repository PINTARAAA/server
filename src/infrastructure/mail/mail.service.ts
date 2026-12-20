import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type InvoiceIssuedMailInput,
  type InvoicePaidMailInput,
  type InvoiceReminderMailInput,
  type LessonRequestMailInput,
  type LessonRequestReminderMailInput,
  type MailEnqueueOptions,
  type MailRequest,
  type MailTemplateName,
  type MailTemplatePayloadMap,
  type SessionAttendanceVerificationMailInput,
  type SessionReminderMailInput,
  type TutorOfferMailInput,
} from './mail.types.js';
import { MailQueueService } from './queue/mail-queue.service.js';
import { renderMailTemplate } from './templates/index.js';

const PASSWORD_RESET_EXPIRY_MS = 60 * 60 * 1000;

@Injectable()
export class MailService {
  constructor(
    private readonly mailQueue: MailQueueService,
    private readonly configService: ConfigService,
  ) {}

  async sendPasswordReset(
    email: string | null | undefined,
    resetLink: string,
    recipientName?: string | null,
  ): Promise<void> {
    await this.sendTemplate(
      email,
      'password-reset',
      {
        recipientName: recipientName ?? null,
        resetLink,
        expiresInMinutes: PASSWORD_RESET_EXPIRY_MS / 60_000,
      },
      {
        kind: 'password-reset',
        template: 'password-reset',
        expiresAt: new Date(Date.now() + PASSWORD_RESET_EXPIRY_MS).toISOString(),
      },
    );
  }

  async sendLessonRequestNotification(
    email: string | null | undefined,
    data: LessonRequestMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'lesson-request-notification', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendTutorOffer(
    email: string | null | undefined,
    data: TutorOfferMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'tutor-offer', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendInvoiceIssued(
    email: string | null | undefined,
    data: InvoiceIssuedMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'invoice-issued', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendInvoicePaid(
    email: string | null | undefined,
    data: InvoicePaidMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'invoice-paid', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendSessionAttendanceVerification(
    email: string | null | undefined,
    data: SessionAttendanceVerificationMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'session-attendance-verification', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendLessonRequestReminder(
    email: string | null | undefined,
    data: LessonRequestReminderMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'lesson-request-reminder', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendInvoiceDueSoon(
    email: string | null | undefined,
    data: InvoiceReminderMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'invoice-due-soon', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendInvoiceOverdue(
    email: string | null | undefined,
    data: InvoiceReminderMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'invoice-overdue', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendSessionReminder(
    email: string | null | undefined,
    data: SessionReminderMailInput,
    options?: { notificationId?: string },
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'session-reminder', {
      ...rest,
      link: this.resolveLink(linkPath),
    }, options);
  }

  async sendRequest(
    email: string | null | undefined,
    request: MailRequest,
    options?: { notificationId?: string },
  ): Promise<void> {
    switch (request.template) {
      case 'lesson-request-notification':
        return this.sendLessonRequestNotification(email, request.data, options);
      case 'tutor-offer':
        return this.sendTutorOffer(email, request.data, options);
      case 'invoice-issued':
        return this.sendInvoiceIssued(email, request.data, options);
      case 'invoice-paid':
        return this.sendInvoicePaid(email, request.data, options);
      case 'session-attendance-verification':
        return this.sendSessionAttendanceVerification(email, request.data, options);
      case 'lesson-request-reminder':
        return this.sendLessonRequestReminder(email, request.data, options);
      case 'invoice-due-soon':
        return this.sendInvoiceDueSoon(email, request.data, options);
      case 'invoice-overdue':
        return this.sendInvoiceOverdue(email, request.data, options);
      case 'session-reminder':
        return this.sendSessionReminder(email, request.data, options);
      default: {
        const exhaustive: never = request;
        return exhaustive;
      }
    }
  }

  private async sendTemplate<K extends MailTemplateName>(
    email: string | null | undefined,
    template: K,
    data: MailTemplatePayloadMap[K],
    overrides?: Partial<MailEnqueueOptions>,
  ): Promise<void> {
    const to = email?.trim();
    if (!to) {
      return;
    }

    const rendered = renderMailTemplate(template, data);
    await this.mailQueue.enqueue(
      { to, ...rendered },
      {
        kind: 'notification',
        template,
        ...overrides,
      },
    );
  }

  private resolveLink(pathOrUrl: string): string {
    if (/^https?:\/\//i.test(pathOrUrl)) {
      return pathOrUrl;
    }
    const configured = this.configService.get<string>('FRONTEND_ORIGIN') ?? 'http://localhost:5173';
    const origin = configured.split(',')[0]?.trim().replace(/\/+$/, '') || 'http://localhost:5173';
    const path = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
    return `${origin}${path}`;
  }
}
