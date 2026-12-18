import { isValidDateOnly } from '../lesson-requests/lesson-request.util.js';

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const values: Record<string, string> = {};
  for (const part of parts) {
    values[part.type] = part.value;
  }
  const hour = Number(values.hour);
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: hour === 24 ? 0 : hour,
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function localDateOnly(instant: Date, timeZone: string): string {
  const parts = getZonedParts(instant, timeZone);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function dayOfWeekFromDateOnly(dateOnly: string): number {
  const day = new Date(`${dateOnly}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function localDateTimeToUtc(
  dateOnly: string,
  time: string,
  timeZone: string,
): Date {
  const normalizedTime = time.slice(0, 5);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(normalizedTime);
  if (!isValidDateOnly(dateOnly) || !timeMatch) {
    throw new Error(`Invalid local date/time: ${dateOnly} ${time}`);
  }
  const [year, month, day] = dateOnly.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const [hour, minute] = [Number(timeMatch[1]), Number(timeMatch[2])];
  if (hour > 23 || minute > 59) {
    throw new Error(`Invalid local date/time: ${dateOnly} ${time}`);
  }

  const desired = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = desired;
  const seen = new Set<number>();
  for (let i = 0; i < 4; i += 1) {
    if (seen.has(guess)) break;
    seen.add(guess);
    const parts = getZonedParts(new Date(guess), timeZone);
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    const offset = asUtc - guess;
    const candidate = desired - offset;
    if (candidate === guess) {
      return new Date(candidate);
    }
    guess = candidate;
  }
  return new Date(guess);
}
