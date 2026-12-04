import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, describeError, sanitizeAuditLogEntry } from '../src/api';
import AdminActivitiesView from '../src/views/AdminActivitiesView.vue';
import AuditLogView from '../src/views/AuditLogView.vue';
import ClubManageView from '../src/views/ClubManageView.vue';

const activity = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  clubId: 1,
  title: '招新说明会',
  capacity: 10,
  status: 'PUBLISHED',
  derivedStatus: 'REGISTRATION_OPEN',
  registrationStart: '2026-12-01 09:00:00',
  registrationEnd: '2026-12-05 18:00:00',
  eventStart: '2026-12-06 14:00:00',
  location: '教学楼 A301',
  description: '',
  validCount: 7,
  waitlistCount: 2,
  ...overrides,
});

describe('admin: club management (API-003)', () => {
  it('shows the raw backend error code in the form-top alert, not just "request failed"', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: 'DUPLICATE', message: '社团名称已存在' } }),
    } as Response);

    const wrapper = mount(ClubManageView);
    await wrapper.get('[data-testid="club-name"]').setValue('计算机协会');
    await wrapper.get('[data-testid="club-admin-username"]').setValue('clubadmin01');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    const alert = wrapper.get('[data-testid="club-alert"]');
    expect(alert.text()).toContain('DUPLICATE');
    expect(alert.text()).toContain('社团名称已存在');
    expect(alert.text()).not.toContain('请求失败');
    expect(fetchMock).toHaveBeenCalledWith('/api/clubs', expect.any(Object));
    fetchMock.mockRestore();
  });

  it('renders the created club on success', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: 3, name: '计算机协会', adminUserId: 8 }),
    } as Response);

    const wrapper = mount(ClubManageView);
    await wrapper.get('[data-testid="club-name"]').setValue('计算机协会');
    await wrapper.get('[data-testid="club-admin-username"]').setValue('clubadmin01');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[data-testid="club-result"]').text()).toContain('计算机协会');
    expect(wrapper.get('[data-testid="club-result"]').text()).toContain('8');
    expect(wrapper.find('[data-testid="club-alert"]').exists()).toBe(false);
    fetchMock.mockRestore();
  });
});

describe('admin: global activity list (API-006)', () => {
  it('renders an explicit empty state when the API returns an empty array', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: [], total: 0 }),
    } as Response);

    const wrapper = mount(AdminActivitiesView);
    await flushPromises();

    expect(wrapper.get('[data-testid="admin-empty-state"]').text()).toContain('没有找到符合条件的活动');
    fetchMock.mockRestore();
  });

  it('filters by status, club, and date', async () => {
    const rows = [
      activity(),
      activity({ id: 2, clubId: 2, title: '摄影外拍', capacity: 8, status: 'CANCELLED', derivedStatus: 'CANCELLED', eventStart: '2026-12-07 10:00:00', location: '校园南门', validCount: 0, waitlistCount: 0 }),
    ];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: rows, total: rows.length }),
    } as Response);

    const wrapper = mount(AdminActivitiesView);
    await flushPromises();
    expect(wrapper.text()).toContain('招新说明会');
    expect(wrapper.text()).toContain('摄影外拍');

    await wrapper.get('[data-testid="admin-status-filter"]').setValue('CANCELLED');
    expect(wrapper.text()).toContain('摄影外拍');
    expect(wrapper.text()).not.toContain('招新说明会');

    await wrapper.get('[data-testid="admin-status-filter"]').setValue('ALL');
    await wrapper.get('[data-testid="admin-club-filter"]').setValue('1');
    expect(wrapper.text()).toContain('招新说明会');
    expect(wrapper.text()).not.toContain('摄影外拍');

    await wrapper.get('[data-testid="admin-club-filter"]').setValue('ALL');
    await wrapper.get('[data-testid="admin-date-filter"]').setValue('2099-01-01');
    expect(wrapper.get('[data-testid="admin-empty-state"]').text()).toContain('没有找到符合条件的活动');
    fetchMock.mockRestore();
  });
});

describe('admin: audit log (API-012)', () => {
  it('strips password_hash / token / email before they reach state or DOM', () => {
    const raw = {
      id: 88,
      activityId: 12,
      userId: 7,
      action: 'PROMOTE',
      reasonCode: 'PROMOTED',
      capacitySnapshot: 10,
      validCountSnapshot: 9,
      waitlistSeqSnapshot: 1,
      createdAt: '2026-12-02 10:15:00',
      password_hash: 'hashed-secret',
      token: 'jwt-secret',
      email: 'student@example.com',
    };
    const safe = sanitizeAuditLogEntry(raw);
    expect(safe).not.toHaveProperty('password_hash');
    expect(safe).not.toHaveProperty('token');
    expect(safe).not.toHaveProperty('email');
    expect(safe.reasonCode).toBe('PROMOTED');
    expect(JSON.stringify(safe)).not.toContain('hashed-secret');
  });

  it('does not render sensitive fields leaked by the backend', async () => {
    const rows = [
      {
        id: 88,
        activityId: 12,
        userId: 7,
        action: 'PROMOTE',
        reasonCode: 'PROMOTED',
        capacitySnapshot: 10,
        validCountSnapshot: 9,
        waitlistSeqSnapshot: 1,
        createdAt: '2026-12-02 10:15:00',
        password_hash: 'hashed-secret',
        token: 'jwt-secret',
        email: 'student@example.com',
      },
    ];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: rows, total: 1 }),
    } as Response);

    const wrapper = mount(AuditLogView);
    await flushPromises();

    expect(wrapper.text()).toContain('PROMOTE');
    expect(wrapper.text()).toContain('PROMOTED');
    expect(wrapper.html()).not.toContain('hashed-secret');
    expect(wrapper.html()).not.toContain('jwt-secret');
    expect(wrapper.html()).not.toContain('student@example.com');
    fetchMock.mockRestore();
  });

  it('renders an explicit empty state when there are no audit logs', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: [], total: 0 }),
    } as Response);

    const wrapper = mount(AuditLogView);
    await flushPromises();

    expect(wrapper.get('[data-testid="audit-empty-state"]').text()).toContain('暂无审计日志');
    fetchMock.mockRestore();
  });
});

describe('api: describeError surfaces the raw reason_code', () => {
  it('prefixes ApiError with its code and falls back gracefully', () => {
    expect(describeError(new ApiError(404, 'NOT_FOUND', '活动不存在'), '加载失败')).toBe('NOT_FOUND: 活动不存在');
    expect(describeError(new Error('boom'), '加载失败')).toBe('boom');
    expect(describeError(null, '加载失败')).toBe('加载失败');
  });
});
