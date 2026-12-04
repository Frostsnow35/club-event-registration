export type ActivityStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED';

export interface ActivityInput {
  clubId: number;
  title: string;
  capacity: number;
  registrationStart: string;
  registrationEnd: string;
  eventStart: string;
  location: string;
  description?: string;
}

export interface ActivityRow {
  id: number;
  club_id: number;
  title: string;
  capacity: number;
  status: ActivityStatus;
  registration_start: string;
  registration_end: string;
  event_start: string;
  location: string;
  description: string;
  version: number;
  created_at: string;
}

export interface RegistrationRow {
  id: number;
  activity_id: number;
  user_id: number;
  status: string;
  waitlist_seq: number | null;
  reason_code: string;
  created_at: string;
  updated_at: string;
}

import { deriveActivityStatus, parseChinaDateTimeMs } from './time.js';

export type DerivedStatus = 'REGISTRATION_OPEN' | 'REGISTRATION_CLOSED' | 'CANCELLED';

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

// 活动时间按东八区约定写入，Date.toISOString() 返回 UTC，需要显式偏移后再格式化。
export const formatShanghaiNow = () => new Date(Date.now() + SHANGHAI_OFFSET_MS)
  .toISOString().replace('T', ' ').slice(0, 19);

export function toActivityResponse(
  row: ActivityRow,
  counts: { validCount: number; waitlistCount: number; now?: string } = { validCount: 0, waitlistCount: 0 },
) {
  const now = counts.now ?? formatShanghaiNow();
  const instantMs = parseChinaDateTimeMs(now);
  const derivedStatus: DerivedStatus = instantMs === null
    ? 'REGISTRATION_CLOSED'
    : deriveActivityStatus(row, new Date(instantMs));
  return {
    id: row.id,
    clubId: row.club_id,
    title: row.title,
    capacity: row.capacity,
    status: row.status,
    derivedStatus,
    validCount: counts.validCount,
    waitlistCount: counts.waitlistCount,
    registrationStart: row.registration_start,
    registrationEnd: row.registration_end,
    eventStart: row.event_start,
    location: row.location,
    description: row.description,
    version: row.version,
    createdAt: row.created_at,
  };
}

export function toRegistrationResponse(row: RegistrationRow) {
  return {
    id: row.id,
    activityId: row.activity_id,
    userId: row.user_id,
    status: row.status,
    waitlistSeq: row.waitlist_seq,
    reasonCode: row.reason_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface AuditLogRow {
  id: number;
  activity_id: number;
  user_id: number;
  action: 'REGISTER' | 'WITHDRAW' | 'PROMOTE' | 'CANCEL';
  reason_code: string;
  capacity_snapshot: number;
  valid_count_snapshot: number;
  waitlist_seq_snapshot: number | null;
  created_at: string;
}

export function toAuditLogResponse(row: AuditLogRow) {
  return {
    id: row.id,
    activityId: row.activity_id,
    userId: row.user_id,
    action: row.action,
    reasonCode: row.reason_code,
    capacitySnapshot: row.capacity_snapshot,
    validCountSnapshot: row.valid_count_snapshot,
    waitlistSeqSnapshot: row.waitlist_seq_snapshot,
    createdAt: row.created_at,
  };
}