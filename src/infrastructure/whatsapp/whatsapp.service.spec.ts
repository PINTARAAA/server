import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { WhatsAppTransport } from './transport/whatsapp-transport.interface.js';
import { WhatsAppService } from './whatsapp.service.js';

function createConfig(origin?: string): ConfigService {
  return {
    get: vi.fn((key: string) => {
      if (key === 'FRONTEND_ORIGIN') return origin;
      return undefined;
    }),
  } as unknown as ConfigService;
}

function build(options: { origin?: string; sendError?: Error } = {}) {
  const send = options.sendError
    ? vi.fn(async () => {
        throw options.sendError;
      })
    : vi.fn(async () => undefined);
  const transport: WhatsAppTransport = { send };
  const service = new WhatsAppService(transport, createConfig(options.origin));
  return { service, send };
}

describe('WhatsAppService', () => {
  it('renders plain text with title, body, and first FRONTEND_ORIGIN link', async () => {
    const { service, send } = build({
      origin: 'https://app.test/, https://other.test',
    });

    await service.send('0812-3456-7890', {
      title: 'Judul',
      body: 'Isi pesan',
      linkPath: '/dashboard/invoices/inv-1',
    });

    expect(send).toHaveBeenCalledWith({
      phone: '6281234567890',
      text: '*Judul*\n\nIsi pesan\n\nhttps://app.test/dashboard/invoices/inv-1',
    });
  });

  it('omits link when linkPath is empty and supports absolute URLs', async () => {
    const { service, send } = build({ origin: 'https://app.test/' });

    await service.send('6281234567890', {
      title: 'Judul',
      body: 'Isi',
      linkPath: null,
    });
    expect(send).toHaveBeenLastCalledWith({
      phone: '6281234567890',
      text: '*Judul*\n\nIsi',
    });

    await service.send('6281234567890', {
      title: 'Judul',
      body: 'Isi',
      linkPath: 'https://external.test/x',
    });
    expect(send).toHaveBeenLastCalledWith({
      phone: '6281234567890',
      text: '*Judul*\n\nIsi\n\nhttps://external.test/x',
    });
  });

  it('uses default origin and skips invalid phone numbers', async () => {
    const { service, send } = build();

    await service.send('invalid', {
      title: 'Judul',
      body: 'Isi',
      linkPath: '/dashboard/x',
    });
    expect(send).not.toHaveBeenCalled();

    await service.send('6281234567890', {
      title: 'Judul',
      body: 'Isi',
      linkPath: 'dashboard/x',
    });
    expect(send).toHaveBeenCalledWith({
      phone: '6281234567890',
      text: '*Judul*\n\nIsi\n\nhttp://localhost:5173/dashboard/x',
    });
  });

  it('propagates transport errors', async () => {
    const { service } = build({ sendError: new Error('WAHA down') });
    await expect(
      service.send('6281234567890', { title: 'J', body: 'I' }),
    ).rejects.toThrow('WAHA down');
  });
});
