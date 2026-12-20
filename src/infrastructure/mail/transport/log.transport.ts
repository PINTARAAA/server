import { Logger } from '@nestjs/common';
import { maskEmail } from '../mask-email.js';
import type { OutgoingMail } from '../mail.types.js';
import type { MailTransport } from './mail-transport.interface.js';

export class LogTransport implements MailTransport {
  private readonly logger = new Logger(LogTransport.name);

  async send(mail: OutgoingMail): Promise<void> {
    this.logger.log(`[mail:log] to=${maskEmail(mail.to)} subject=${mail.subject}`);
  }
}
