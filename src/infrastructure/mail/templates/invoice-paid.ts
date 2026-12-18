import type { InvoicePaidMailData, RenderedMail } from '../mail.types.js';
import {
  escapeHtml,
  formatDateId,
  formatPeriod,
  formatRupiah,
  renderDetailsTable,
} from './render.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter } from './footer.js';

function formatPaymentMethod(method: InvoicePaidMailData['paymentMethod']): string {
  return method === 'PAYMENT_GATEWAY' ? 'Pembayaran online' : 'Tunai';
}

export function renderInvoicePaid(data: InvoicePaidMailData): RenderedMail {
  const periodLabel = formatPeriod(data.period);
  const total = formatRupiah(data.total);
  const paidDate = formatDateId(data.paidAt.slice(0, 10));
  const methodLabel = formatPaymentMethod(data.paymentMethod);
  const subject = `Pembayaran invoice ${data.invoiceNumber} diterima`;
  const details = renderDetailsTable([
    ['Nomor invoice', data.invoiceNumber],
    ['Periode', periodLabel],
    ['Total dibayar', total],
    ['Metode pembayaran', methodLabel],
    ['Tanggal bayar', paidDate],
  ]);
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo ${escapeHtml(data.recipientName)},</p>
    <p style="margin:0 0 12px;">Terima kasih, pembayaran invoice les periode ${escapeHtml(periodLabel)} telah kami terima.</p>
    ${details}
    <p style="margin:0;">Buka dashboard untuk melihat rincian invoice.</p>
  `;
  const text = appendTextFooter([
    `Halo ${data.recipientName},`,
    '',
    `Pembayaran invoice les periode ${periodLabel} telah kami terima.`,
    '',
    `Nomor invoice: ${data.invoiceNumber}`,
    `Total dibayar: ${total}`,
    `Metode pembayaran: ${methodLabel}`,
    `Tanggal bayar: ${paidDate}`,
    '',
    `Lihat invoice: ${data.link}`,
  ]);

  return {
    subject,
    html: renderBaseLayout({
      preheader: `Pembayaran invoice ${data.invoiceNumber} sebesar ${total} diterima`,
      heading: 'Pembayaran invoice diterima',
      bodyHtml,
      ctaLabel: 'Lihat invoice',
      ctaUrl: data.link,
    }),
    text: text.join('\n'),
  };
}
