import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ActivityManageView from '../src/views/ActivityManageView.vue';

const activityBase = () => ({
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
});

describe('club admin: activity lifecycle (API-004 / API-005 / API-010)', () => {
  it('creates a draft with the submitted fields', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      // 列表 GET 与提交 POST 都请求 /api/activities，需用 method 区分。
      if (input === '/api/activities' && (init as RequestInit | undefined)?.method === 'POST') {
        // 提交表单的 POST 请求返回单条对象
        return { ok: true, status: 201, json: async () => ({ id: 1, status: 'DRAFT' }) } as Response;
      }
      // 拉取列表的 GET 请求返回空数组
      return { ok: true, json: async () => ({ items: [], total: 0 }) } as Response;
    });

    const wrapper = mount(ActivityManageView);
    await flushPromises();
    await wrapper.get('[data-testid="form-title"]').setValue('招新说明会');
    await wrapper.get('[data-testid="form-capacity"]').setValue('10');
    await wrapper.get('[data-testid="form-reg-start"]').setValue('2026-12-01 09:00:00');
    await wrapper.get('[data-testid="form-reg-end"]').setValue('2026-12-05 18:00:00');
    await wrapper.get('[data-testid="form-event-start"]').setValue('2026-12-06 14:00:00');
    await wrapper.get('[data-testid="form-location"]').setValue('教学楼 A301');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    const postCall = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
    expect(postCall).toBeDefined();
    const body = JSON.parse((postCall![1] as RequestInit).body as string) as Record<string, unknown>;
    expect(body.capacity).toBe(10);
    expect(body.title).toBe('招新说明会');
    expect(body.registrationStart).toBe('2026-12-01 09:00:00');
    fetchMock.mockRestore();
  });

  it('makes capacity readonly with a hint when editing a PUBLISHED activity', async () => {
    const published = { ...activityBase(), id: 1, status: 'PUBLISHED', derivedStatus: 'REGISTRATION_OPEN' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: [published], total: 1 }),
    } as Response);

    const wrapper = mount(ActivityManageView);
    await flushPromises();
    await wrapper.get('[data-testid="edit-1"]').trigger('click');

    expect(wrapper.get('[data-testid="form-capacity"]').attributes('readonly')).toBeDefined();
    expect(wrapper.get('[data-testid="capacity-hint"]').text()).toBe('已发布活动不可修改容量');
    fetchMock.mockRestore();
  });

  it('omits capacity from the PATCH payload when saving a PUBLISHED activity', async () => {
    const published = { ...activityBase(), id: 1, status: 'PUBLISHED', derivedStatus: 'REGISTRATION_OPEN' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (input === '/api/activities') {
        return { ok: true, json: async () => ({ items: [published], total: 1 }) } as Response;
      }
      if (input === '/api/activities/1' && (init as RequestInit | undefined)?.method === 'PATCH') {
        return { ok: true, json: async () => published } as Response;
      }
      return { ok: false, status: 500 } as Response;
    });

    const wrapper = mount(ActivityManageView);
    await flushPromises();
    await wrapper.get('[data-testid="edit-1"]').trigger('click');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    const patchCall = fetchMock.mock.calls.find(
      ([input, init]) => input === '/api/activities/1' && (init as RequestInit | undefined)?.method === 'PATCH',
    );
    expect(patchCall).toBeDefined();
    const body = JSON.parse((patchCall![1] as RequestInit).body as string) as Record<string, unknown>;
    expect(body).not.toHaveProperty('capacity');
    expect(body.title).toBe('招新说明会');
    fetchMock.mockRestore();
  });

  it('only cancels after the confirm dialog is accepted', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (input === '/api/activities') {
        return { ok: true, json: async () => ({ items: [activityBase()], total: 1 }) } as Response;
      }
      if (input === '/api/activities/1/cancel') {
        return { ok: true, json: async () => ({ id: 1, status: 'CANCELLED' }) } as Response;
      }
      return { ok: false, status: 500 } as Response;
    });

    const wrapper = mount(ActivityManageView);
    await flushPromises();
    expect(wrapper.find('[data-testid="cancel-modal"]').exists()).toBe(false);

    await wrapper.get('[data-testid="cancel-1"]').trigger('click');
    expect(wrapper.find('[data-testid="cancel-modal"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="cancel-modal"]').text()).toContain('招新说明会');

    await wrapper.get('[data-testid="cancel-dismiss"]').trigger('click');
    expect(wrapper.find('[data-testid="cancel-modal"]').exists()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalledWith('/api/activities/1/cancel', expect.any(Object));

    await wrapper.get('[data-testid="cancel-1"]').trigger('click');
    await wrapper.get('[data-testid="cancel-confirm"]').trigger('click');
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledWith('/api/activities/1/cancel', expect.any(Object));
    fetchMock.mockRestore();
  });

  it('renders the raw reason_code in the alert on operation failure', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (input === '/api/activities') {
        return { ok: true, json: async () => ({ items: [{ ...activityBase(), status: 'DRAFT' }], total: 1 }) } as Response;
      }
      if (input === '/api/activities/1/publish') {
        return { ok: false, status: 409, json: async () => ({ error: { code: 'CAPACITY_LOCKED', message: '已发布活动不可修改容量' } }) } as Response;
      }
      return { ok: false, status: 500 } as Response;
    });

    const wrapper = mount(ActivityManageView);
    await flushPromises();
    await wrapper.get('[data-testid="publish-1"]').trigger('click');
    await flushPromises();

    const alert = wrapper.get('[data-testid="manage-alert"]');
    expect(alert.text()).toContain('CAPACITY_LOCKED');
    expect(alert.text()).not.toContain('操作失败');
    fetchMock.mockRestore();
  });

  it('renders an explicit empty state when the club admin has no activities', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: [], total: 0 }),
    } as Response);

    const wrapper = mount(ActivityManageView);
    await flushPromises();

    expect(wrapper.get('[data-testid="manage-empty-state"]').text()).toContain('暂无活动');
    fetchMock.mockRestore();
  });
});
