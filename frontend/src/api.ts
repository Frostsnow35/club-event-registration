import type { Role } from './auth/types';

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
  version?: number;
  createdAt?: string;
}

export interface RegistrationResult {
  registrationId: number;
  reasonCode: string;
  waitlistSeq?: number | null;
  capacitySnapshot: number;
  validCountSnapshot: number;
}

/** API-003 创建社团并指派管理员（系统管理员）。 */
export interface Club {
  id: number;
  name: string;
  adminUserId: number;
}

export interface ClubCreateInput {
  name: string;
  adminUsername: string;
}

/** API-012 审计日志条目（只读展示字段）。 */
export interface AuditLogEntry {
  id: number;
  activityId: number;
  userId: number;
  action: string;
  reasonCode: string;
  capacitySnapshot: number;
  validCountSnapshot: number;
  waitlistSeqSnapshot: number | null;
  createdAt: string;
}

interface ListResponse<T> {
  items: T[];
  total: number;
}

export interface ActivityListQuery {
  status?: string;
  clubId?: number;
  page?: number;
  pageSize?: number;
}

export interface AuditLogQuery {
  activityId?: number;
  action?: string;
  page?: number;
  pageSize?: number;
}

/**
 * 后端错误体的结构化封装。
 *
 * 后端约定错误响应为 `{ "error": { "code", "message", "traceId" } }`（见 docs/08_API接口.md §2），
 * `code` 即原始错误码 / 理由码（`DUPLICATE`、`NOT_FOUND`、`CLOSED`、`CAPACITY_LOCKED`、`FORBIDDEN`…）。
 * 视图层拿到 `ApiError.code` 后必须原样展示，不能只提示“请求失败”。
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(
    status: number,
    code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const AUTH_STORAGE_KEY = 'cer.auth';

/** 从本地会话取 JWT；管理端点必须携带，否则统一鉴权返回 401。 */
function authHeaders(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    const token = raw ? (JSON.parse(raw) as { token?: unknown }).token : undefined;
    return typeof token === 'string' && token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/** API-002 登录：后端 role 为 SYS_ADMIN，前端路由使用 SYSTEM_ADMIN。 */
export function loginWithPassword(username: string, password: string): Promise<{ token: string; role: Role }> {
  return request<{ token: string; role: 'SYS_ADMIN' | 'CLUB_ADMIN' | 'STUDENT' }>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  }).then(({ token, role }) => ({
    token,
    role: role === 'SYS_ADMIN' ? 'SYSTEM_ADMIN' : role,
  }));
}

async function request<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = init ? await fetch(input, init) : await fetch(input);
  const payload = await response.json().catch(() => undefined) as {
    error?: { code?: string; message?: string }
  } | undefined;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? `请求失败（${response.status}）`,
    );
  }
  return payload as T;
}


function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

export function listActivities(query: ActivityListQuery = {}): Promise<ListResponse<Activity>> {
  return request<ListResponse<Activity>>(
    `/api/activities${buildQuery({
      status: query.status,
      clubId: query.clubId,
      page: query.page,
      pageSize: query.pageSize,
    })}`,
  );
}

/** API-017 学生本人报名记录（含活动标题、地点、时间与是否可退报）。 */
export interface MyRegistration {
  id: number;
  activityId: number;
  userId: number;
  status: string;
  waitlistSeq: number | null;
  reasonCode: string;
  activityTitle: string;
  location: string;
  eventStart: string;
  canWithdraw: boolean;
  createdAt: string;
  updatedAt: string;
}

export function listMyRegistrations(): Promise<ListResponse<MyRegistration>> {
  return request<ListResponse<MyRegistration>>('/api/registrations/mine', { headers: authHeaders() });
}

export function withdrawRegistration(id: number): Promise<{ registrationId: number; status: string; promotedRegistrationId: number | null; reasonCode: string }> {
  return request(`/api/registrations/${id}`, { method: 'DELETE', headers: authHeaders() });
}

/**
 * API-008 报名：优先使用 API-002 登录签发的 JWT；未登录时回退开发态身份，
 * 保证本地未走登录流程的演示仍可提交，登录后的报名落到真实账号上。
 */
export function registerForActivity(activityId: number): Promise<RegistrationResult> {
  const userId = import.meta.env.VITE_DEV_USER_ID ?? '1';
  return request<RegistrationResult>(`/api/activities/${activityId}/registrations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeaders().Authorization ?? `Bearer user-${userId}`,
    },
    body: JSON.stringify({}),
  });
}

/** API-003 创建社团并指派管理员。 */
export function createClub(input: ClubCreateInput): Promise<Club> {
  return request<Club>('/api/clubs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(input),
  });
}

/** API-012 审计日志查询。 */
export function listAuditLogs(query: AuditLogQuery = {}): Promise<ListResponse<AuditLogEntry>> {
  return request<ListResponse<AuditLogEntry>>(
    `/api/audit-logs${buildQuery({
      activityId: query.activityId,
      action: query.action,
      page: query.page,
      pageSize: query.pageSize,
    })}`,
    { headers: authHeaders() },
  );
}

/** API-004 创建活动草稿（社团管理员）。`clubId` 由后端按登录身份派生，前端不传。 */
export interface ActivityCreateInput {
  title: string;
  capacity: number;
  registrationStart: string;
  registrationEnd: string;
  eventStart: string;
  location: string;
  description?: string;
}

/** PATCH /api/activities/:id 的编辑入参（全部可选 + 乐观锁版本号）。 */
export interface ActivityUpdateInput {
  title?: string;
  capacity?: number;
  registrationStart?: string;
  registrationEnd?: string;
  eventStart?: string;
  location?: string;
  description?: string;
  expectedVersion?: number;
}

export function createActivity(input: ActivityCreateInput): Promise<Activity> {
  return request<Activity>('/api/activities', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(input),
  });
}

export function updateActivity(id: number, input: ActivityUpdateInput): Promise<Activity> {
  return request<Activity>(`/api/activities/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(input),
  });
}

/** API-005 发布活动并锁定容量。 */
export function publishActivity(id: number): Promise<Activity> {
  return request<Activity>(`/api/activities/${id}/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({}),
  });
}

/** API-010 取消活动。 */
export function cancelActivity(id: number): Promise<Activity> {
  return request<Activity>(`/api/activities/${id}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({}),
  });
}

/**
 * 审计日志数据脱敏（验收红线）。
 *
 * 接口契约（API-012）只返回 TBL_AUDIT_LOG 字段，本不应携带用户敏感字段；但为防御后端
 * 意外联查带出账号信息，这里在“请求成功、进入前端状态之前”逐条剔除 `password_hash` / `token` / `email`。
 * 采用 `delete` 操作（等价于 ES6 解构剔除），返回值类型为 `AuditLogEntry`，从类型与运行时双重保证
 * 敏感字段不进入 Vue 响应式状态、也不会在 DOM 渲染。
 */
export interface RawAuditLogEntry extends AuditLogEntry {
  password_hash?: unknown;
  token?: unknown;
  email?: unknown;
}

export function sanitizeAuditLogEntry(raw: RawAuditLogEntry): AuditLogEntry {
  const entry: RawAuditLogEntry = { ...raw };
  delete entry.password_hash;
  delete entry.token;
  delete entry.email;
  return entry;
}

/** API-011 名单导出数据。`columns` 的顺序即表头顺序，前端必须原样渲染，不得重排。 */
export interface RosterResponse {
  columns: string[];
  rows: (string | number | null)[][];
}

/**
 * API-011 获取活动名单（社团管理员）。
 * 后端返回 text/csv；测试与旧契约使用 JSON `{columns, rows}`，两者都兼容。
 */
export async function getRoster(activityId: number): Promise<RosterResponse> {
  const response = await fetch(`/api/activities/${activityId}/roster`, { headers: authHeaders() });
  if (!response.ok) {
    const payload = await response.json().catch(() => undefined) as { error?: { code?: string; message?: string } } | undefined;
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? `请求失败（${response.status}）`,
    );
  }
  const contentType = response.headers?.get('content-type') ?? '';
  if (contentType.includes('text/csv')) {
    const { parseRosterCsv } = await import('./utils/rosterCsv');
    return parseRosterCsv(await response.text());
  }
  return response.json() as Promise<RosterResponse>;
}

/** 统一错误文案：ApiError 输出原始 reason_code（code）与后端 message，其余输出兜底文案。 */
export function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return `${error.code}: ${error.message}`;
  return error instanceof Error ? error.message : fallback;
}

/** API-009 成功响应；两个 ID 都指向报名记录。 */
export interface WithdrawalResult {
  registrationId: number;
  status: 'WITHDRAWN' | 'WAITLIST_LEFT';
  promotedRegistrationId: number | null;
  reasonCode: 'WITHDRAWN' | 'WAITLIST_LEFT' | 'PROMOTED';
}
