import { toChatId } from '../phone.js';
import type { WhatsAppConfig } from '../whatsapp.config.js';
import type {
  OutgoingWhatsApp,
  WhatsAppTransport,
} from './whatsapp-transport.interface.js';

const MAX_ERROR_BODY_LENGTH = 500;

export class WahaTransport implements WhatsAppTransport {
  constructor(private readonly config: WhatsAppConfig) {
    if (!config.baseUrl) {
      throw new Error('WAHA_BASE_URL is required');
    }
  }

  async send(message: OutgoingWhatsApp): Promise<void> {
    const baseUrl = this.config.baseUrl;
    if (!baseUrl) {
      throw new Error('WAHA_BASE_URL is required');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.config.apiKey) {
      headers['X-Api-Key'] = this.config.apiKey;
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/sendText`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          session: this.config.session,
          chatId: toChatId(message.phone),
          text: message.text,
        }),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      throw new Error(`WAHA request failed: ${messageText}`);
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const snippet = body.slice(0, MAX_ERROR_BODY_LENGTH);
      throw new Error(
        `WAHA request failed with status ${response.status}${snippet ? `: ${snippet}` : ''}`,
      );
    }

    await response.text().catch(() => undefined);
  }
}
