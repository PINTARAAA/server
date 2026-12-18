import type {
  InvoiceReminderMailData,
  RenderedMail,
} from '../mail.types.js';
import {
  escapeHtml,
  formatDateId,
  formatPeriod,
  formatRupiah,
  renderDetailsTable,
} from './render.js';
import { renderBaseLayout } from './base-layout.js';
import { appendTextFooter } from './footer.js';

function renderInvoiceReminder(
  data: InvoiceReminderMailData,
  kind: 'DUE_SOON' | 'OVERDUE',
): RenderedMail {
  const periodLabel = formatPeriod(data.period);
  const dueDate = formatDateId(data.dueDate);
  const total = formatRupiah(data.total);
  const isOverdue = kind === 'OVERDUE';
  const subject = isOverdue
    ? `Invoice ${data.invoiceNumber} telah lewat jatuh tempo`
    : `Pengingat invoice ${data.invoiceNumber} mendekati jatuh tempo`;
  const intro = isOverdue
    ? `Invoice les periode ${periodLabel} telah melewati jatuh tempo pada ${dueDate}.`
    : `Invoice les periode ${periodLabel} akan jatuh tempo pada ${dueDate}.`;
  const details = renderDetailsTable([
    ['Nomor invoice', data.invoiceNumber],
    ['Jumlah sesi', `${data.sessionCount} sesi`],
    ['Total', total],
    ['Jatuh tempo', dueDate],
  ]);
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo ${escapeHtml(data.recipientName)},</p>
    <p style="margin:0 0 12px;">${escapeHtml(intro)}</p>
    ${details}
    <p style="margin:0;">Buka dashboard untuk melihat rincian dan melakukan pembayaran.</p>
  `;
  const text = appendTextFooter([
    `Halo ${data.recipientName},`,
    '',
    intro,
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
      preheader: isOverdue
        ? `Invoice ${data.invoiceNumber} lewat jatuh tempo`
        : `Invoice ${data.invoiceNumber} sebesar ${total}`,
      heading: isOverdue
        ? 'Invoice lewat jatuh tempo'
        : 'Pengingat jatuh tempo invoice',
      bodyHtml,
      ctaLabel: 'Lihat invoice',
      ctaUrl: data.link,
    }),
    text: text.join('\n'),
  };
}

export function renderInvoiceDueSoon(data: InvoiceReminderMailData): RenderedMail {
  return renderInvoiceReminder(data, 'DUE_SOON');
}

export function renderInvoiceOverdue(data: InvoiceReminderMailData): RenderedMail {
  return renderInvoiceReminder(data, 'OVERDUE');
}
