import { mailTheme } from './theme.js';

const DAY_NAMES = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
];

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatMultiline(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, '<br />');
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateId(dateOnly: string): string {
  const date = new Date(`${dateOnly}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return dateOnly;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function formatDayOfWeek(dayOfWeek: number): string {
  return DAY_NAMES[(Number(dayOfWeek) - 1 + 7) % 7] ?? `Hari ${dayOfWeek}`;
}

export function formatSchedule(
  dayOfWeek: number,
  startTime: string,
  endTime: string,
): string {
  return `${formatDayOfWeek(dayOfWeek)}, ${startTime.slice(0, 5)}–${endTime.slice(0, 5)}`;
}

export function renderDetailsTable(
  rows: ReadonlyArray<readonly [string, string]>,
): string {
  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 16px 4px 0;color:${mailTheme.mutedForeground};vertical-align:top;">${escapeHtml(label)}</td><td style="padding:4px 0;font-weight:600;color:${mailTheme.foreground};">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${mailTheme.secondary}" style="margin:16px 0;background-color:${mailTheme.secondary};border-radius:8px;">
      <tr>
        <td style="padding:12px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;line-height:1.5;">${body}</table>
        </td>
      </tr>
    </table>`;
}

export function renderNoteBox(note: string): string {
  return `<div style="margin:16px 0 0;padding:12px 16px;background-color:${mailTheme.secondary};border-radius:8px;font-size:14px;line-height:1.6;color:${mailTheme.foreground};"><strong>Catatan:</strong><br />${formatMultiline(note)}</div>`;
}

export function formatPeriod(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;
  const date = new Date(`${match[1]}-${match[2]}-01T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return period;
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}
