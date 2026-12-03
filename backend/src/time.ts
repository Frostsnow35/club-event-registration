import type { ActivityStatus, DerivedStatus } from './types.js';

const CHINA_DATETIME_REGEX = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

export function parseChinaDateTimeMs(value: string): number | null {
  const match = CHINA_DATETIME_REGEX.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;

  const probe = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    probe.getUTCFullYear() !== year
    || probe.getUTCMonth() !== month - 1
    || probe.getUTCDate() !== day
    || probe.getUTCHours() !== hour
    || probe.getUTCMinutes() !== minute
    || probe.getUTCSeconds() !== second
  ) return null;

  return probe.getTime() - SHANGHAI_OFFSET_MS;
}

export function isValidChinaDateTime(value: string): boolean {
  return parseChinaDateTimeMs(value) !== null;
}

export function formatChinaDateTime(date: Date): string {
  const epochMs = date.getTime();
  if (!Number.isFinite(epochMs)) throw new RangeError('Invalid date instant');
  const shifted = new Date(epochMs + SHANGHAI_OFFSET_MS);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`;
}

export interface ActivityWindowLike {
  status: ActivityStatus;
  registration_start: string;
  registration_end: string;
}

export function deriveActivityStatus(activity: ActivityWindowLike, instant: Date): DerivedStatus {
  if (activity.status === 'CANCELLED') return 'CANCELLED';
  if (activity.status !== 'PUBLISHED') return 'REGISTRATION_CLOSED';
  const startMs = parseChinaDateTimeMs(activity.registration_start);
  const endMs = parseChinaDateTimeMs(activity.registration_end);
  const instantMs = instant.getTime();
  if (startMs === null || endMs === null || endMs <= startMs || !Number.isFinite(instantMs)) {
    return 'REGISTRATION_CLOSED';
  }
  return instantMs >= startMs && instantMs < endMs ? 'REGISTRATION_OPEN' : 'REGISTRATION_CLOSED';
}

export function isRegistrationWindowOpen(activity: ActivityWindowLike, instant: Date): boolean {
  return deriveActivityStatus(activity, instant) === 'REGISTRATION_OPEN';
}
