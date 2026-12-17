export const DEFAULT_SESSION_DURATION_MINUTES = 90;

export function normalizeTime(value: string): string {
  return value.slice(0, 5);
}

export function timeToMinutes(value: string): number {
  const [hours, minutes] = normalizeTime(value).split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function timesOverlap(
  startA: string,
  durationA: number,
  startB: string,
  durationB: number,
): boolean {
  const aStart = timeToMinutes(startA);
  const aEnd = aStart + durationA;
  const bStart = timeToMinutes(startB);
  const bEnd = bStart + durationB;
  return aStart < bEnd && bStart < aEnd;
}

export function todayDateOnly(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
