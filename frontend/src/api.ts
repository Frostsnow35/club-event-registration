export interface Activity {
  id: number;
  clubId: number;
  title: string;
  capacity: number;
  status: string;
  derivedStatus?: string;
  registrationStart: string;
  registrationEnd: string;
  eventStart: string;
  location: string;
  description: string;
  validCount?: number;
  waitlistCount?: number;
}

export interface RegistrationResult {
  registrationId: number;
  reasonCode: string;
  waitlistSeq?: number | null;
  capacitySnapshot: number;
  validCountSnapshot: number;
}

interface ActivityListResponse {
  items: Activity[];
  total: number;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = init ? await fetch(input, init) : await fetch(input);
  const payload = await response.json().catch(() => undefined) as { error?: { code?: string; message?: string } } | undefined;
  if (!response.ok) {
    throw new ApiError(response.status, payload?.error?.code ?? 'REQUEST_FAILED', payload?.error?.message ?? `请求失败（${response.status}）`);
  }
  return payload as T;
}

export function listActivities(): Promise<ActivityListResponse> {
  return request<ActivityListResponse>('/api/activities');
}

export function registerForActivity(activityId: number): Promise<RegistrationResult> {
  const userId = import.meta.env.VITE_DEV_USER_ID ?? '1';
  return request<RegistrationResult>(`/api/activities/${activityId}/registrations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer user-${userId}`,
    },
    body: JSON.stringify({}),
  });
}