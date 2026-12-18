import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTransport, type Transporter } from 'nodemailer';
import type { MailConfig } from '../mail.config.js';
import type { OutgoingMail } from '../mail.types.js';
import { BRAND_LOGO_CID } from '../templates/footer.js';
import type { MailTransport } from './mail-transport.interface.js';

const logoPath = fileURLToPath(new URL('../templates/icon.png', import.meta.url));
let cachedLogo: Buffer | null = null;

function loadLogo(): Buffer {
  cachedLogo ??= readFileSync(logoPath);
  return cachedLogo;
}

export class SmtpTransport implements MailTransport {
  private readonly transporter: Transporter;

  constructor(private readonly config: MailConfig) {
    this.transporter = createTransport({
      host: config.host ?? undefined,
      port: config.port,
      secure: config.secure,
      auth:
        config.user || config.password
          ? {
              user: config.user ?? '',
              pass: config.password ?? '',
            }
          : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }

  async send(mail: OutgoingMail): Promise<void> {
    await this.transporter.sendMail({
      from: {
        name: this.config.fromName,
        address: this.config.fromEmail,
      },
      to: mail.to,
      replyTo: this.config.replyTo ?? undefined,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: [
        {
          filename: 'icon.png',
          content: loadLogo(),
          cid: BRAND_LOGO_CID,
          contentDisposition: 'inline',
        },
      ],
    });
  }
}
