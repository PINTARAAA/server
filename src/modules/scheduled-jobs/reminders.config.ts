import type { ConfigService } from '@nestjs/config';
import { CronTime } from 'cron';
import {
  isValidDateOnly,
  todayUtcDateOnly,
} from '../lesson-requests/lesson-request.util.js';
import { isValidTimeZone } from './session-reminder.util.js';

export const REMINDERS_CONFIG = Symbol('REMINDERS_CONFIG');

export interface RemindersConfig {
  enabled: boolean;
  cron: string;
  startDate: string;
  requestHours: number;
  sessionEnabled: boolean;
  sessionLeadMinutes: number;
  sessionCron: string;
  sessionTimezone: string;
}

function parseEnabled(
  raw: string | undefined,
  name: string,
): boolean {
  if (raw === undefined) return true;
  const normalized = raw.trim().toLowerCase();
  if (normalized === '' || ['true', '1', 'yes'].includes(normalized)) {
    return true;
  }
  if (['false', '0', 'no'].includes(normalized)) {
    return false;
  }
  throw new Error(`Invalid ${name}: ${raw}`);
}

export function loadRemindersConfig(config: ConfigService): RemindersConfig {
  const enabled = parseEnabled(
    config.get<string>('REMINDERS_ENABLED'),
    'REMINDERS_ENABLED',
  );

  const cron = config.get<string>('REMINDERS_CRON')?.trim() || '0 * * * *';
  try {
    new CronTime(cron);
  } catch {
    throw new Error(`Invalid REMINDERS_CRON: ${cron}`);
  }

  const startDateRaw = config.get<string>('REMINDERS_START_DATE')?.trim();
  let startDate: string;
  if (startDateRaw) {
    if (!isValidDateOnly(startDateRaw)) {
      throw new Error(`Invalid REMINDERS_START_DATE: ${String(startDateRaw)}`);
    }
    startDate = startDateRaw;
  } else {
    startDate = todayUtcDateOnly();
  }

  const requestHoursRaw = config.get<string>('REMINDER_REQUEST_HOURS');
  const requestHours = requestHoursRaw?.trim()
    ? Number(requestHoursRaw.trim())
    : 24;
  if (
    !Number.isInteger(requestHours) ||
    requestHours <= 0
  ) {
    throw new Error(`Invalid REMINDER_REQUEST_HOURS: ${requestHoursRaw}`);
  }

  const sessionEnabled = parseEnabled(
    config.get<string>('SESSION_REMINDER_ENABLED'),
    'SESSION_REMINDER_ENABLED',
  );

  const sessionLeadRaw = config
    .get<string>('SESSION_REMINDER_LEAD_MINUTES')
    ?.trim();
  const sessionLeadMinutes = sessionLeadRaw ? Number(sessionLeadRaw) : 60;
  if (
    !Number.isInteger(sessionLeadMinutes) ||
    sessionLeadMinutes < 1 ||
    sessionLeadMinutes > 1440
  ) {
    throw new Error(
      `Invalid SESSION_REMINDER_LEAD_MINUTES: ${sessionLeadRaw}`,
    );
  }

  const sessionCron =
    config.get<string>('SESSION_REMINDER_CRON')?.trim() || '*/5 * * * *';
  try {
    new CronTime(sessionCron);
  } catch {
    throw new Error(`Invalid SESSION_REMINDER_CRON: ${sessionCron}`);
  }

  const sessionTimezone =
    config.get<string>('SESSION_REMINDER_TIMEZONE')?.trim() || 'Asia/Jakarta';
  if (!isValidTimeZone(sessionTimezone)) {
    throw new Error(`Invalid SESSION_REMINDER_TIMEZONE: ${sessionTimezone}`);
  }

  return {
    enabled,
    cron,
    startDate,
    requestHours,
    sessionEnabled,
    sessionLeadMinutes,
    sessionCron,
    sessionTimezone,
  };
}
