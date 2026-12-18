import type { ConfigService } from '@nestjs/config';

export type MailDriver = 'smtp' | 'log';

export interface MailConfig {
  driver: MailDriver;
  host: string | null;
  port: number;
  secure: boolean;
  user: string | null;
  password: string | null;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
}

export function loadMailConfig(config: ConfigService): MailConfig {
  const driver = (config.get<string>('MAIL_DRIVER') ?? 'log').trim().toLowerCase();
  if (driver !== 'smtp' && driver !== 'log') {
    throw new Error(`Unsupported MAIL_DRIVER: ${driver}`);
  }

  const fromName = config.get<string>('MAIL_FROM_NAME')?.trim() || 'Pintara';
  const fromEmail = config.get<string>('MAIL_FROM_EMAIL')?.trim() || '';
  const replyTo = config.get<string>('MAIL_REPLY_TO')?.trim() || null;
  const portRaw = config.get<string>('SMTP_PORT') ?? '587';
  const port = Number(portRaw);
  const secureRaw = config.get<string>('SMTP_SECURE');
  const secure =
    secureRaw === undefined
      ? port === 465
      : ['true', '1', 'yes'].includes(secureRaw.trim().toLowerCase());

  if (driver === 'smtp') {
    const host = config.get<string>('SMTP_HOST')?.trim() || '';
    if (!host) {
      throw new Error('SMTP mail requires SMTP_HOST');
    }
    if (!fromEmail) {
      throw new Error('SMTP mail requires MAIL_FROM_EMAIL');
    }
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      throw new Error(`Invalid SMTP_PORT: ${portRaw}`);
    }
    return {
      driver,
      host,
      port,
      secure,
      user: config.get<string>('SMTP_USER')?.trim() || null,
      password: config.get<string>('SMTP_PASSWORD') || null,
      fromName,
      fromEmail,
      replyTo,
    };
  }

  return {
    driver,
    host: null,
    port: Number.isInteger(port) && port > 0 ? port : 587,
    secure,
    user: null,
    password: null,
    fromName,
    fromEmail: fromEmail || 'no-reply@localhost',
    replyTo,
  };
}
