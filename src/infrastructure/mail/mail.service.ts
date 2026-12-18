import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type InvoiceIssuedMailInput,
  type InvoicePaidMailInput,
  type InvoiceReminderMailInput,
  type LessonRequestMailInput,
  type LessonRequestReminderMailInput,
  type MailRequest,
  type MailTemplateName,
  type MailTemplatePayloadMap,
  type SessionAttendanceVerificationMailInput,
  type SessionReminderMailInput,
  type TutorOfferMailInput,
} from './mail.types.js';
import { renderMailTemplate } from './templates/index.js';
import {
  MAIL_TRANSPORT,
  type MailTransport,
} from './transport/mail-transport.interface.js';

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport,
    private readonly configService: ConfigService,
  ) {}

  async sendPasswordReset(
    email: string | null | undefined,
    resetLink: string,
    recipientName?: string | null,
  ): Promise<void> {
    await this.sendTemplate(email, 'password-reset', {
      recipientName: recipientName ?? null,
      resetLink,
      expiresInMinutes: 60,
    });
  }

  async sendLessonRequestNotification(
    email: string | null | undefined,
    data: LessonRequestMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'lesson-request-notification', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendTutorOffer(
    email: string | null | undefined,
    data: TutorOfferMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'tutor-offer', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendInvoiceIssued(
    email: string | null | undefined,
    data: InvoiceIssuedMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'invoice-issued', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendInvoicePaid(
    email: string | null | undefined,
    data: InvoicePaidMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'invoice-paid', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendSessionAttendanceVerification(
    email: string | null | undefined,
    data: SessionAttendanceVerificationMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'session-attendance-verification', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendLessonRequestReminder(
    email: string | null | undefined,
    data: LessonRequestReminderMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'lesson-request-reminder', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendInvoiceDueSoon(
    email: string | null | undefined,
    data: InvoiceReminderMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'invoice-due-soon', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendInvoiceOverdue(
    email: string | null | undefined,
    data: InvoiceReminderMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'invoice-overdue', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendSessionReminder(
    email: string | null | undefined,
    data: SessionReminderMailInput,
  ): Promise<void> {
    const { linkPath, ...rest } = data;
    await this.sendTemplate(email, 'session-reminder', {
      ...rest,
      link: this.resolveLink(linkPath),
    });
  }

  async sendRequest(
    email: string | null | undefined,
    request: MailRequest,
  ): Promise<void> {
    switch (request.template) {
      case 'lesson-request-notification':
        return this.sendLessonRequestNotification(email, request.data);
      case 'tutor-offer':
        return this.sendTutorOffer(email, request.data);
      case 'invoice-issued':
        return this.sendInvoiceIssued(email, request.data);
      case 'invoice-paid':
        return this.sendInvoicePaid(email, request.data);
      case 'session-attendance-verification':
        return this.sendSessionAttendanceVerification(email, request.data);
      case 'lesson-request-reminder':
        return this.sendLessonRequestReminder(email, request.data);
      case 'invoice-due-soon':
        return this.sendInvoiceDueSoon(email, request.data);
      case 'invoice-overdue':
        return this.sendInvoiceOverdue(email, request.data);
      case 'session-reminder':
        return this.sendSessionReminder(email, request.data);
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
  ): Promise<void> {
    const to = email?.trim();
    if (!to) {
      return;
    }

    try {
      const rendered = renderMailTemplate(template, data);
      await this.transport.send({ to, ...rendered });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Gagal mengirim email template=${template} to=${maskEmail(to)}: ${message}`,
      );
    }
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
