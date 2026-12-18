import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type InvoiceIssuedMailInput,
  type LessonRequestMailInput,
  type MailTemplateName,
  type MailTemplatePayloadMap,
  type SessionAttendanceVerificationMailInput,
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
