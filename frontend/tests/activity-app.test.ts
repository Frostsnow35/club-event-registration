import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ActivityApp from '../src/ActivityApp.vue';
import { validateRegistrationForm } from '../src/validation';

const activities = [
  {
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
    description: '社团介绍与现场答疑',
    validCount: 7,
    waitlistCount: 2,
  },
  {
    id: 2,
    clubId: 2,
    title: '摄影外拍',
    capacity: 8,
    status: 'CANCELLED',
    derivedStatus: 'CANCELLED',
    registrationStart: '2026-12-01 09:00:00',
    registrationEnd: '2026-12-05 18:00:00',
    eventStart: '2026-12-07 10:00:00',
    location: '校园南门',
    description: '校园风光采风',
    validCount: 0,
    waitlistCount: 0,
  },
];

describe('activity app', () => {
  it('requires an explicit registration confirmation before submitting', () => {
    expect(validateRegistrationForm({ confirmed: false })).toEqual({ confirmed: '请确认报名信息' });
    expect(validateRegistrationForm({ confirmed: true })).toEqual({});
  });

  it('loads activities, filters by status, and opens detail', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: activities, total: activities.length }),
    } as Response);
    const wrapper = mount(ActivityApp);
    await flushPromises();

    expect(wrapper.text()).toContain('招新说明会');
    expect(wrapper.text()).toContain('摄影外拍');
    await wrapper.get('[data-testid="status-filter"]').setValue('REGISTRATION_OPEN');
    expect(wrapper.text()).toContain('招新说明会');
    expect(wrapper.text()).not.toContain('摄影外拍');
    await wrapper.get('[data-testid="activity-1"]').trigger('click');
    expect(wrapper.text()).toContain('社团介绍与现场答疑');
    expect(fetchMock).toHaveBeenCalledWith('/api/activities');
    fetchMock.mockRestore();
  });

  it('shows the not-open message when the backend returns 501', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (input === '/api/activities') return { ok: true, json: async () => ({ items: [activities[0]], total: 1 }) } as Response;
      return { ok: false, status: 501 } as Response;
    });
    const wrapper = mount(ActivityApp);
    await flushPromises();
    await wrapper.get('[data-testid="activity-1"]').trigger('click');
    await wrapper.get('[data-testid="registration-confirmation"]').setValue(true);
    await wrapper.get('[data-testid="register-button"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('报名功能未开放');
    expect(wrapper.text()).not.toContain('已进入候补');
    fetchMock.mockRestore();
  });
});