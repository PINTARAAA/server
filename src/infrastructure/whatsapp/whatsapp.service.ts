import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizePhone } from './phone.js';
import {
  WHATSAPP_TRANSPORT,
  type WhatsAppTransport,
} from './transport/whatsapp-transport.interface.js';
import type { WhatsAppMessageInput } from './whatsapp.types.js';

@Injectable()
export class WhatsAppService {
  constructor(
    @Inject(WHATSAPP_TRANSPORT) private readonly transport: WhatsAppTransport,
    private readonly configService: ConfigService,
  ) {}

  async send(
    phone: string | null | undefined,
    message: WhatsAppMessageInput,
  ): Promise<void> {
    const normalized = normalizePhone(phone);
    if (!normalized) {
      return;
    }
    await this.transport.send({
      phone: normalized,
      text: this.renderText(message),
    });
  }

  private renderText(message: WhatsAppMessageInput): string {
    const lines = [`*${message.title}*`, '', message.body];
    const link = this.resolveLink(message.linkPath);
    if (link) {
      lines.push('', link);
    }
    return lines.join('\n');
  }

  private resolveLink(linkPath?: string | null): string | null {
    const raw = linkPath?.trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) {
      return raw;
    }
    const configured =
      this.configService.get<string>('FRONTEND_ORIGIN') ??
      'http://localhost:5173';
    const origin =
      configured.split(',')[0]?.trim().replace(/\/+$/, '') ||
      'http://localhost:5173';
    const path = raw.startsWith('/') ? raw : `/${raw}`;
    return `${origin}${path}`;
  }
}
