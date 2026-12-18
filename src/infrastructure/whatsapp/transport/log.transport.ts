import { Logger } from '@nestjs/common';
import { maskPhone } from '../phone.js';
import type {
  OutgoingWhatsApp,
  WhatsAppTransport,
} from './whatsapp-transport.interface.js';

export class LogTransport implements WhatsAppTransport {
  private readonly logger = new Logger(LogTransport.name);

  async send(message: OutgoingWhatsApp): Promise<void> {
    this.logger.log(
      `[whatsapp:log] to=${maskPhone(message.phone)} chars=${message.text.length}`,
    );
  }
}
