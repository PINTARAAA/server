import type { InvoiceIssuedMailData, RenderedMail } from '../mail.types.js';
import {
  escapeHtml,
  formatDateId,
  formatPeriod,
  formatRupiah,
  renderDetailsTable,
} from './render.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter } from './footer.js';

export function renderInvoiceIssued(data: InvoiceIssuedMailData): RenderedMail {
  const periodLabel = formatPeriod(data.period);
  const dueDate = formatDateId(data.dueDate);
  const total = formatRupiah(data.total);
  const subject = `Invoice ${data.invoiceNumber} periode ${periodLabel}`;
  const details = renderDetailsTable([
    ['Nomor invoice', data.invoiceNumber],
    ['Jumlah sesi', `${data.sessionCount} sesi`],
    ['Total', total],
    ['Jatuh tempo', dueDate],
  ]);
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo ${escapeHtml(data.recipientName)},</p>
    <p style="margin:0 0 12px;">Invoice les untuk periode ${escapeHtml(periodLabel)} telah diterbitkan.</p>
    ${details}
    <p style="margin:0;">Buka dashboard untuk melihat rincian invoice.</p>
  `;
  const text = appendTextFooter([
    `Halo ${data.recipientName},`,
    '',
    `Invoice les untuk periode ${periodLabel} telah diterbitkan.`,
    '',
    `Nomor invoice: ${data.invoiceNumber}`,
    `Jumlah sesi: ${data.sessionCount}`,
    `Total: ${total}`,
    `Jatuh tempo: ${dueDate}`,
    '',
    `Lihat invoice: ${data.link}`,
  ]);

  return {
    subject,
    html: renderBaseLayout({
      preheader: `Invoice ${data.invoiceNumber} sebesar ${total}`,
      heading: 'Invoice telah diterbitkan',
      bodyHtml,
      ctaLabel: 'Lihat invoice',
      ctaUrl: data.link,
    }),
    text: text.join('\n'),
  };
}
