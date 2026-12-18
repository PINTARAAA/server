import type { ConfigService } from '@nestjs/config';

export const MIDTRANS_CONFIG = Symbol('MIDTRANS_CONFIG');

export interface MidtransConfig {
  serverKey: string;
  isProduction: boolean;
  snapBaseUrl: string;
  apiBaseUrl: string;
  frontendOrigin: string;
}

function parseBoolean(raw: string | undefined): boolean {
  if (raw === undefined) return false;
  return ['true', '1', 'yes'].includes(raw.trim().toLowerCase());
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

export function loadMidtransConfig(config: ConfigService): MidtransConfig {
  const serverKey = config.get<string>('MIDTRANS_SERVER_KEY')?.trim() ?? '';
  const isProduction = parseBoolean(
    config.get<string>('MIDTRANS_IS_PRODUCTION'),
  );
  const snapBaseUrl =
    config.get<string>('MIDTRANS_SNAP_BASE_URL')?.trim() ||
    (isProduction
      ? 'https://app.midtrans.com'
      : 'https://app.sandbox.midtrans.com');
  const apiBaseUrl =
    config.get<string>('MIDTRANS_API_BASE_URL')?.trim() ||
    (isProduction
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com');
  const frontendOriginRaw =
    config.get<string>('FRONTEND_ORIGIN')?.split(',')[0]?.trim() ??
    'http://localhost:5173';

  return {
    serverKey,
    isProduction,
    snapBaseUrl: trimTrailingSlash(snapBaseUrl),
    apiBaseUrl: trimTrailingSlash(apiBaseUrl),
    frontendOrigin: trimTrailingSlash(frontendOriginRaw || 'http://localhost:5173'),
  };
}
