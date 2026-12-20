export const PUBLIC_CACHE_NAMESPACE = 'public';
export const PUBLIC_LANDING_CACHE_KEY = 'landing';

export const MASTER_DATA_CACHE_NAMESPACE = 'master-data';

export function authCacheNamespace(userId: string): string {
  return `auth:user:${userId}`;
}

export function authSessionCacheKey(familyId: string): string {
  return `session:${familyId}`;
}

export function notificationsUnreadNamespace(userId: string): string {
  return `notifications:unread:${userId}`;
}

export const NOTIFICATIONS_UNREAD_CACHE_KEY = 'count';
