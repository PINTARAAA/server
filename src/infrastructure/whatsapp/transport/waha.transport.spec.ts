import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WhatsAppConfig } from '../whatsapp.config.js';
import { WahaTransport } from './waha.transport.js';

const config: WhatsAppConfig = {
  driver: 'waha',
  baseUrl: 'http://waha.local:3001',
  apiKey: 'secret-key',
  session: 'lembaga',
  timeoutMs: 5000,
};

function mockResponse(options: { ok: boolean; status: number; body?: string }) {
  return {
    ok: options.ok,
    status: options.status,
    text: vi.fn(async () => options.body ?? ''),
  };
}

describe('WahaTransport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('posts sendText with headers, session, chatId, text, and timeout signal', async () => {
    const fetchMock = vi.fn(async () => mockResponse({ ok: true, status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const transport = new WahaTransport(config);

    await transport.send({
      phone: '628123456789',
      text: '*Judul*\n\nIsi',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://waha.local:3001/api/sendText');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'X-Api-Key': 'secret-key',
    });
    expect(JSON.parse(String(init.body))).toEqual({
      session: 'lembaga',
      chatId: '628123456789@c.us',
      text: '*Judul*\n\nIsi',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('omits X-Api-Key header when api key is absent', async () => {
    const fetchMock = vi.fn(async () => mockResponse({ ok: true, status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const transport = new WahaTransport({ ...config, apiKey: null });

    await transport.send({ phone: '628123456789', text: 'Hai' });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('throws status and truncated body on non-2xx response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        mockResponse({ ok: false, status: 500, body: 'x'.repeat(1200) }),
      ),
    );
    const transport = new WahaTransport(config);

    await expect(
      transport.send({ phone: '628123456789', text: 'Hai' }),
    ).rejects.toThrow(/WAHA request failed with status 500/);
    await expect(
      transport.send({ phone: '628123456789', text: 'Hai' }),
    ).rejects.toMatchObject({
      message: expect.stringContaining('x'.repeat(500)),
    });
  });

  it('throws on network error or timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('The operation was aborted due to timeout');
      }),
    );
    const transport = new WahaTransport(config);

    await expect(
      transport.send({ phone: '628123456789', text: 'Hai' }),
    ).rejects.toThrow('The operation was aborted due to timeout');
  });

  it('requires base url', () => {
    expect(() => new WahaTransport({ ...config, baseUrl: null })).toThrow(
      'WAHA_BASE_URL is required',
    );
  });
});
