import type { ConfigService } from '@nestjs/config';

export type WhatsAppDriver = 'log' | 'waha';

export interface WhatsAppConfig {
  driver: WhatsAppDriver;
  baseUrl: string | null;
  apiKey: string | null;
  session: string;
  timeoutMs: number;
}

export function loadWhatsAppConfig(config: ConfigService): WhatsAppConfig {
  const driverRaw = (config.get<string>('WHATSAPP_DRIVER') ?? 'log')
    .trim()
    .toLowerCase();
  if (driverRaw !== 'log' && driverRaw !== 'waha') {
    throw new Error(`Unsupported WHATSAPP_DRIVER: ${driverRaw}`);
  }

  const session = config.get<string>('WAHA_SESSION')?.trim() || 'default';
  const apiKeyRaw = config.get<string>('WAHA_API_KEY')?.trim();
  const apiKey = apiKeyRaw ? apiKeyRaw : null;

  const timeoutRaw = config.get<string>('WHATSAPP_TIMEOUT_MS')?.trim();
  const timeoutMs = timeoutRaw ? Number(timeoutRaw) : 10000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw new Error(`Invalid WHATSAPP_TIMEOUT_MS: ${timeoutRaw}`);
  }

  let baseUrl: string | null = null;
  if (driverRaw === 'waha') {
    const rawBaseUrl = config.get<string>('WAHA_BASE_URL')?.trim();
    if (!rawBaseUrl) {
      throw new Error('WAHA driver requires WAHA_BASE_URL');
    }
    const normalized = rawBaseUrl.replace(/\/+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(normalized);
    } catch {
      throw new Error(`Invalid WAHA_BASE_URL: ${rawBaseUrl}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid WAHA_BASE_URL: ${rawBaseUrl}`);
    }
    baseUrl = normalized;
  }

  return {
    driver: driverRaw,
    baseUrl,
    apiKey,
    session,
    timeoutMs,
  };
}
