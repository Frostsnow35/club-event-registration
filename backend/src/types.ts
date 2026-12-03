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

export type DerivedStatus = 'REGISTRATION_OPEN' | 'REGISTRATION_CLOSED' | 'CANCELLED';

export function toActivityResponse(
  row: ActivityRow,
  counts: { validCount: number; waitlistCount: number; now?: string } = { validCount: 0, waitlistCount: 0 },
) {
  const now = counts.now ?? new Date().toISOString().replace('T', ' ').slice(0, 19);
  const derivedStatus: DerivedStatus = row.status === 'CANCELLED'
    ? 'CANCELLED'
    : row.status !== 'PUBLISHED' || now < row.registration_start || now >= row.registration_end
      ? 'REGISTRATION_CLOSED'
      : 'REGISTRATION_OPEN';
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