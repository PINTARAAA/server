export interface TimeSlotRange {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function normalizeTime(value: string): string {
  return value.slice(0, 5);
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function roundDistance(distanceKm: number): number {
  return Math.round(distanceKm * 100) / 100;
}

export function slotsOverlap(a: TimeSlotRange, b: TimeSlotRange): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) {
    return false;
  }
  return (
    normalizeTime(a.startTime) < normalizeTime(b.endTime) &&
    normalizeTime(a.endTime) > normalizeTime(b.startTime)
  );
}

export function countMatchedPreferenceSlots(
  preferenceSlots: TimeSlotRange[],
  tutorSlots: TimeSlotRange[],
): number {
  return preferenceSlots.filter((preference) =>
    tutorSlots.some((slot) => slotsOverlap(preference, slot)),
  ).length;
}

export function filterOverlappingTutorSlots(
  preferenceSlots: TimeSlotRange[],
  tutorSlots: TimeSlotRange[],
): TimeSlotRange[] {
  return tutorSlots.filter((slot) =>
    preferenceSlots.some((preference) => slotsOverlap(preference, slot)),
  );
}
