export const CACHE_CONFIG = Symbol('CACHE_CONFIG');
export const CACHE_SERVICE = Symbol('CACHE_SERVICE');

export const DEFAULT_CACHE_KEY_PREFIX = 'pintara:cache:v1';

export const CACHE_TTL_SECONDS = {
  authSession: 60,
  publicLanding: 300,
  masterData: 3_600,
  masterDataTariff: 900,
  notificationsUnread: 300,
} as const;
