import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createActivity, getRoster, listAuditLogs, loginWithPassword, publishActivity } from '../src/api';

const ok = (payload: unknown) => ({ ok: true, json: async () => payload });

describe('API 客户端鉴权接线', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('API-002 登录把 SYS_ADMIN 映射为前端 SYSTEM_ADMIN', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({ token: 'jwt-token', role: 'SYS_ADMIN', expiresIn: 3600 })));
    await expect(loginWithPassword('sysadmin', 'secret')).resolves.toEqual({
      token: 'jwt-token',
      role: 'SYSTEM_ADMIN',
    });
  });

  it('管理端点携带本地 JWT，发布使用 POST', async () => {
    window.localStorage.setItem('cer.auth', JSON.stringify({
      token: 'jwt-token',
      role: 'CLUB_ADMIN',
      username: 'clubadmin',
    }));
    const fetchMock = vi.fn(async () => ok({ id: 1, columns: [], rows: [], items: [], total: 0 }));
    vi.stubGlobal('fetch', fetchMock);

    await createActivity({
      title: '测试活动',
      capacity: 10,
      registrationStart: '2026-12-10 09:00:00',
      registrationEnd: '2026-12-10 18:00:00',
      eventStart: '2026-12-11 19:00:00',
      location: 'A301',
    });
    await publishActivity(1);
    await listAuditLogs({ activityId: 1 });
    await getRoster(1);

    const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls).toHaveLength(4);
    expect(calls[0][0]).toBe('/api/activities');
    expect(calls[1][0]).toBe('/api/activities/1/publish');
    expect(calls[1][1].method).toBe('POST');
    for (const [, init] of calls) {
      expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-token');
    }
  });
});
