import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { loadWhatsAppConfig } from './whatsapp.config.js';

function createConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('loadWhatsAppConfig', () => {
  it('uses defaults', () => {
    const config = loadWhatsAppConfig(createConfig({}));
    expect(config).toEqual({
      driver: 'log',
      baseUrl: null,
      apiKey: null,
      session: 'default',
      timeoutMs: 10000,
    });
  });

  it('accepts waha configuration and strips trailing slashes', () => {
    const config = loadWhatsAppConfig(
      createConfig({
        WHATSAPP_DRIVER: 'WAHA',
        WAHA_BASE_URL: 'https://waha.example.com/ ',
        WAHA_API_KEY: ' secret ',
        WAHA_SESSION: ' lembaga ',
        WHATSAPP_TIMEOUT_MS: '15000',
      }),
    );
    expect(config).toEqual({
      driver: 'waha',
      baseUrl: 'https://waha.example.com',
      apiKey: 'secret',
      session: 'lembaga',
      timeoutMs: 15000,
    });
  });

  it('uses default session when blank and omits blank api key', () => {
    const config = loadWhatsAppConfig(
      createConfig({
        WHATSAPP_DRIVER: 'waha',
        WAHA_BASE_URL: 'http://localhost:3001',
        WAHA_API_KEY: '   ',
        WAHA_SESSION: '  ',
      }),
    );
    expect(config.apiKey).toBeNull();
    expect(config.session).toBe('default');
  });

  it('rejects unsupported driver', () => {
    expect(() =>
      loadWhatsAppConfig(createConfig({ WHATSAPP_DRIVER: 'twilio' })),
    ).toThrow('Unsupported WHATSAPP_DRIVER');
    expect(() =>
      loadWhatsAppConfig(createConfig({ WHATSAPP_DRIVER: ' ' })),
    ).toThrow('Unsupported WHATSAPP_DRIVER');
  });

  it('requires valid http(s) base url for waha', () => {
    expect(() =>
      loadWhatsAppConfig(createConfig({ WHATSAPP_DRIVER: 'waha' })),
    ).toThrow('WAHA driver requires WAHA_BASE_URL');
    expect(() =>
      loadWhatsAppConfig(
        createConfig({ WHATSAPP_DRIVER: 'waha', WAHA_BASE_URL: 'not-a-url' }),
      ),
    ).toThrow('Invalid WAHA_BASE_URL');
    expect(() =>
      loadWhatsAppConfig(
        createConfig({
          WHATSAPP_DRIVER: 'waha',
          WAHA_BASE_URL: 'ftp://waha.local',
        }),
      ),
    ).toThrow('Invalid WAHA_BASE_URL');
  });

  it('validates timeout bounds and integer', () => {
    for (const value of ['0', '-1', '1.5', '60001', 'abc']) {
      expect(() =>
        loadWhatsAppConfig(createConfig({ WHATSAPP_TIMEOUT_MS: value })),
      ).toThrow('Invalid WHATSAPP_TIMEOUT_MS');
    }
    expect(
      loadWhatsAppConfig(createConfig({ WHATSAPP_TIMEOUT_MS: '60000' }))
        .timeoutMs,
    ).toBe(60000);
    expect(
      loadWhatsAppConfig(createConfig({ WHATSAPP_TIMEOUT_MS: '1' })).timeoutMs,
    ).toBe(1);
  });
});
