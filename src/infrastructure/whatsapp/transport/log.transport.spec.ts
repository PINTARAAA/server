import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LogTransport } from './log.transport.js';

describe('LogTransport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs masked metadata without phone number or message content', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const transport = new LogTransport();

    await transport.send({
      phone: '628123456789',
      text: 'Rahasia isi pesan',
    });

    expect(log).toHaveBeenCalledTimes(1);
    const output = String(log.mock.calls[0]?.[0]);
    expect(output).toContain('62****789');
    expect(output).toContain('chars=17');
    expect(output).not.toContain('628123456789');
    expect(output).not.toContain('Rahasia');
  });
});
