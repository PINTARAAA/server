import type { OutgoingMail } from '../mail.types.js';

export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');

export interface MailTransport {
  send(mail: OutgoingMail): Promise<void>;
}
