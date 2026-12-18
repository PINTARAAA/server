import type { PasswordResetMailData, RenderedMail } from '../mail.types.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter, BRAND_NAME } from './footer.js';
import { escapeHtml } from './render.js';

export function renderPasswordReset(data: PasswordResetMailData): RenderedMail {
  const greeting = data.recipientName ? `Halo ${data.recipientName},` : 'Halo,';
  const subject = `Reset password akun ${BRAND_NAME}`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 12px;">Kami menerima permintaan untuk mengatur ulang password akun ${escapeHtml(BRAND_NAME)} Anda. Klik tombol di bawah ini untuk membuat password baru.</p>
    <p style="margin:0 0 12px;">Tautan ini berlaku selama ${data.expiresInMinutes} menit. Jika Anda tidak meminta reset password, abaikan email ini.</p>
  `;
  const text = appendTextFooter([
    greeting,
    '',
    `Kami menerima permintaan untuk mengatur ulang password akun ${BRAND_NAME} Anda.`,
    `Buka tautan berikut untuk membuat password baru (berlaku ${data.expiresInMinutes} menit):`,
    data.resetLink,
    '',
    'Jika Anda tidak meminta reset password, abaikan email ini.',
  ]);

  return {
    subject,
    html: renderBaseLayout({
      preheader: `Tautan reset password akun ${BRAND_NAME} Anda`,
      heading: 'Reset password',
      bodyHtml,
      ctaLabel: 'Reset password',
      ctaUrl: data.resetLink,
      footerNote: `Jika tombol tidak dapat diklik, salin dan buka tautan ini: ${data.resetLink}`,
    }),
    text: text.join('\n'),
  };
}
