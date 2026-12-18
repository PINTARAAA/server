import { escapeHtml } from './render.js';
import { BRAND_LOGO_CID, BRAND_NAME, CONTACT } from './footer.js';
import { mailTheme } from './theme.js';

export interface BaseLayoutOptions {
  preheader: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}

export function renderBaseLayout(options: BaseLayoutOptions): string {
  const cta =
    options.ctaLabel && options.ctaUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px;">
          <tr>
            <td align="center" bgcolor="${mailTheme.primary}" style="border-radius:8px;background-color:${mailTheme.primary};">
              <a href="${escapeHtml(options.ctaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-family:'DM Sans','DM Sans Variable',Arial,Helvetica,sans-serif;color:${mailTheme.primaryForeground};font-size:14px;font-weight:600;line-height:1.2;text-decoration:none;border-radius:8px;">${escapeHtml(options.ctaLabel)}</a>
            </td>
          </tr>
        </table>`
      : '';
  const footerNote = options.footerNote
    ? `<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid ${mailTheme.border};font-size:12px;line-height:1.6;color:${mailTheme.mutedForeground};">${escapeHtml(options.footerNote)}</p>`
    : '';

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${escapeHtml(options.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:${mailTheme.muted};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;">${escapeHtml(options.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${mailTheme.muted}" style="background-color:${mailTheme.muted};padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
            <tr>
              <td align="center" style="padding:0 0 16px;">
                <img src="cid:${BRAND_LOGO_CID}" alt="${escapeHtml(BRAND_NAME)}" width="120" height="120" style="display:block;width:120px;height:120px;border:0;outline:none;text-decoration:none;border-radius:16px;" />
              </td>
            </tr>
            <tr>
              <td bgcolor="${mailTheme.card}" style="background-color:${mailTheme.card};border:1px solid ${mailTheme.border};border-radius:12px;padding:32px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="font-family:'DM Sans','DM Sans Variable',Arial,Helvetica,sans-serif;color:${mailTheme.foreground};">
                      <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;color:${mailTheme.foreground};">${escapeHtml(options.heading)}</h1>
                      <div style="font-size:14px;line-height:1.6;color:${mailTheme.foreground};">${options.bodyHtml}</div>
                      ${cta}
                      ${footerNote}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:24px 8px 0;font-family:'DM Sans','DM Sans Variable',Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:${mailTheme.mutedForeground};">
                <p style="margin:0 0 8px;font-weight:600;color:${mailTheme.foreground};">${escapeHtml(BRAND_NAME)}</p>
                <p style="margin:0 0 8px;">Alamat: ${escapeHtml(CONTACT.address)}</p>
                <p style="margin:0;">
                  <a href="${escapeHtml(CONTACT.instagramUrl)}" target="_blank" rel="noopener noreferrer" style="color:${mailTheme.primary};text-decoration:underline;">${escapeHtml(CONTACT.instagramLabel)}</a>
                  &nbsp;&middot;&nbsp;
                  <a href="${escapeHtml(CONTACT.whatsappUrl)}" target="_blank" rel="noopener noreferrer" style="color:${mailTheme.primary};text-decoration:underline;">${escapeHtml(CONTACT.whatsappLabel)}</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
