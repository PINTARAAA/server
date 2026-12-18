import type { ConfigService } from '@nestjs/config';
import { CronTime } from 'cron';
import {
  isValidDateOnly,
  todayUtcDateOnly,
} from '../lesson-requests/lesson-request.util.js';

export const REMINDERS_CONFIG = Symbol('REMINDERS_CONFIG');

export interface RemindersConfig {
  enabled: boolean;
  cron: string;
  startDate: string;
  requestHours: number;
}

function parseEnabled(raw: string | undefined): boolean {
  if (raw === undefined) return true;
  const normalized = raw.trim().toLowerCase();
  if (normalized === '' || ['true', '1', 'yes'].includes(normalized)) {
    return true;
  }
  if (['false', '0', 'no'].includes(normalized)) {
    return false;
  }
  throw new Error(`Invalid REMINDERS_ENABLED: ${raw}`);
}

export function loadRemindersConfig(config: ConfigService): RemindersConfig {
  const enabled = parseEnabled(config.get<string>('REMINDERS_ENABLED'));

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

  return { enabled, cron, startDate, requestHours };
}
