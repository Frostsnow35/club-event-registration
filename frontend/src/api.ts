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
  reasonCode: string;
  waitlistSeq?: number | null;
}

interface ActivityListResponse {
  items: Activity[];
  total: number;
}

async function request<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = init ? await fetch(input, init) : await fetch(input);
  if (!response.ok) throw new Error(`请求失败（${response.status}）`);
  return response.json() as Promise<T>;
}

export function listActivities(): Promise<ActivityListResponse> {
  return request<ActivityListResponse>('/api/activities');
}

export function registerForActivity(activityId: number): Promise<RegistrationResult> {
  return request<RegistrationResult>(`/api/activities/${activityId}/registrations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
}