import { Logger } from '@nestjs/common';
import type { OutgoingMail } from '../mail.types.js';
import type { MailTransport } from './mail-transport.interface.js';

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export class LogTransport implements MailTransport {
  private readonly logger = new Logger(LogTransport.name);

  async send(mail: OutgoingMail): Promise<void> {
    this.logger.log(`[mail:log] to=${maskEmail(mail.to)} subject=${mail.subject}`);
  }
}
