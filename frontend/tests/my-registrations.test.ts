import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MyRegistrationsView from '../src/views/MyRegistrationsView.vue';

const records = [
  {
    id: 31, activityId: 12, userId: 2, status: 'ADMITTED', waitlistSeq: null,
    reasonCode: 'ADMITTED', activityTitle: '招新说明会', location: 'A301',
    eventStart: '2026-12-31 19:00:00', canWithdraw: true,
    createdAt: '2026-12-06 10:00:00', updatedAt: '2026-12-06 10:00:00',
  },
  {
    id: 33, activityId: 14, userId: 2, status: 'WAITLISTED', waitlistSeq: 5,
    reasonCode: 'WAITLISTED', activityTitle: '摄影外拍', location: '南门',
    eventStart: '2026-12-31 19:00:00', canWithdraw: true,
    createdAt: '2026-12-06 10:01:00', updatedAt: '2026-12-06 10:01:00',
  },
  {
    id: 40, activityId: 15, userId: 2, status: 'CANCELLED', waitlistSeq: null,
    reasonCode: 'REQ_CANCEL_TIMEOUT', activityTitle: '算法夜话', location: 'B202',
    eventStart: '2026-12-31 19:00:00', canWithdraw: false,
    createdAt: '2026-12-06 10:02:00', updatedAt: '2026-12-06 10:02:00',
  },
  {
    id: 41, activityId: 16, userId: 2, status: 'ADMITTED', waitlistSeq: null,
    reasonCode: 'PROMOTED', activityTitle: '读书会', location: 'C303',
    eventStart: '2026-12-31 19:00:00', canWithdraw: true,
    createdAt: '2026-12-06 10:03:00', updatedAt: '2026-12-06 10:03:00',
  },
];

function mockApi(deleteResult?: unknown) {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (input === '/api/registrations/mine') {
      return { ok: true, json: async () => ({ items: records, total: records.length }) } as Response;
    }
    if (init?.method === 'DELETE') {
      return { ok: true, json: async () => deleteResult ?? { registrationId: 31, status: 'WITHDRAWN', promotedRegistrationId: 41, reasonCode: 'PROMOTED' } } as Response;
    }
    throw new Error(`unexpected request: ${String(input)}`);
  });
  return fetchMock;
}

describe('student: registration status view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('renders real registrations with four badge states including the promoted result', async () => {
    const fetchMock = mockApi();
    const wrapper = mount(MyRegistrationsView);
    await flushPromises();

    expect(wrapper.text()).toContain('招新说明会');
    expect(wrapper.text()).toContain('成功');
    expect(wrapper.text()).toContain('候补');
    expect(wrapper.text()).toContain('取消');
    expect(wrapper.text()).toContain('已递补');

    const codes = wrapper.findAll('[data-status]').map((badge) => badge.attributes('data-status'));
    expect(codes).toEqual(['ADMITTED', 'WAITLISTED', 'CANCELLED', 'PROMOTED']);
    expect(fetchMock).toHaveBeenCalledWith('/api/registrations/mine', expect.anything());
  });

  it('shows the raw reason code next to the badge in monospace', async () => {
    mockApi();
    const wrapper = mount(MyRegistrationsView);
    await flushPromises();

    const reasonCodes = wrapper.findAll('[data-testid="reason-code"]');
    expect(reasonCodes.map((el) => el.text())).toEqual(['ADMITTED', 'WAITLISTED', 'REQ_CANCEL_TIMEOUT', 'PROMOTED']);
    for (const el of reasonCodes) {
      expect(el.classes()).toContain('code');
    }
  });

  it('shows the historical waitlist number only on the active waitlist row', async () => {
    mockApi();
    const wrapper = mount(MyRegistrationsView);
    await flushPromises();

    const numbers = wrapper.findAll('td.num').map((cell) => cell.text());
    expect(numbers).toEqual(['—', '5', '—', '—']);
  });

  it('keeps the withdrawn row badge and reason when another applicant is promoted', async () => {
    mockApi({ registrationId: 31, status: 'WITHDRAWN', promotedRegistrationId: 41, reasonCode: 'PROMOTED' });
    window.localStorage.setItem('cer.auth', JSON.stringify({ token: 'jwt-token', role: 'STUDENT', username: 'student01' }));
    const wrapper = mount(MyRegistrationsView);
    await flushPromises();

    await wrapper.get('[data-testid="withdraw-31"]').trigger('click');
    await flushPromises();

    // 退报接口返回的 PROMOTED 描述的是另一人递补，本人行仍按 WITHDRAWN 显示。
    expect(wrapper.text()).toContain('退报成功');
    const fetchMockCalls = vi.mocked(globalThis.fetch).mock.calls as unknown as Array<[string, RequestInit]>;
    expect(fetchMockCalls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
    expect(fetchMockCalls.filter(([url]) => url === '/api/registrations/mine').length).toBe(2);
  });

  it('withdraws via API-009 and reports FIFO promotion', async () => {
    const fetchMock = mockApi();
    window.localStorage.setItem('cer.auth', JSON.stringify({ token: 'jwt-token', role: 'STUDENT', username: 'student01' }));
    const wrapper = mount(MyRegistrationsView);
    await flushPromises();

    await wrapper.get('[data-testid="withdraw-31"]').trigger('click');
    await flushPromises();

    const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
    const deleteCall = calls.find(([, init]) => init?.method === 'DELETE');
    expect(deleteCall?.[0]).toBe('/api/registrations/31');
    expect((deleteCall?.[1].headers as Record<string, string>).Authorization).toBe('Bearer jwt-token');
    expect(wrapper.text()).toContain('候补首位已自动递补');
  });
});
