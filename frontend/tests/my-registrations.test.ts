import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import MyRegistrationsView from '../src/views/MyRegistrationsView.vue';

describe('student: registration status view', () => {
  it('按本人报名 ID 应用退报结果，历史号仅在候补期间展示', async () => {
    const base = { activityId: 9, activityTitle: '春游', waitlistSeq: 2 };
    const registrations = [
      { ...base, id: 71, status: 'ADMITTED', reasonCode: 'PROMOTED' },
      { ...base, id: 72, status: 'WAITLISTED', reasonCode: 'WAITLISTED', waitlistSeq: 3 },
      { ...base, id: 73, status: 'WITHDRAWN', reasonCode: 'PROMOTED' },
    ];
    const wrapper = mount(MyRegistrationsView, { props: { registrations } });
    const rows = () => wrapper.findAll('[data-testid="registration-row"]');
    const badges = () => rows().map(row => row.get('[data-status]').attributes('data-status'));
    const numbers = () => rows().map(row => row.get('td.num').text());
    expect(badges()).toEqual(['PROMOTED', 'WAITLISTED', 'WITHDRAWN']);
    expect(numbers()).toEqual(['—', '3', '—']);
    await wrapper.setProps({ withdrawalResult: {
      registrationId: 71, status: 'WITHDRAWN', promotedRegistrationId: 72, reasonCode: 'PROMOTED',
    } });
    expect(badges()).toEqual(['WITHDRAWN', 'WAITLISTED', 'WITHDRAWN']);
    expect(rows()[0].get('[data-testid="reason-code"]').text()).toBe('WITHDRAWN');
    await wrapper.setProps({ withdrawalResult: {
      registrationId: 72, status: 'WAITLIST_LEFT', promotedRegistrationId: null, reasonCode: 'WAITLIST_LEFT',
    } });
    expect(badges()).toEqual(['WITHDRAWN', 'WAITLIST_LEFT', 'WITHDRAWN']);
    expect(numbers()).toEqual(['—', '—', '—']);
  });

  it('renders all four badge states including the promoted result', () => {
    const wrapper = mount(MyRegistrationsView);

    // 状态徽章标签：报名成功 / 候补中 / 已取消 / 已递补
    expect(wrapper.text()).toContain('成功');
    expect(wrapper.text()).toContain('候补');
    expect(wrapper.text()).toContain('取消');
    expect(wrapper.text()).toContain('已递补');

    // 徽章根节点保留原始状态码，递补行映射为 PROMOTED
    const codes = wrapper.findAll('[data-status]').map((badge) => badge.attributes('data-status'));
    expect(codes).toEqual(['ADMITTED', 'WAITLISTED', 'CANCELLED', 'PROMOTED']);
  });

  it('shows the raw reason code next to the badge in monospace', () => {
    const wrapper = mount(MyRegistrationsView);

    const reasonCodes = wrapper.findAll('[data-testid="reason-code"]');
    expect(reasonCodes.map((el) => el.text())).toEqual(['ADMITTED', 'WAITLISTED', 'REQ_CANCEL_TIMEOUT', 'PROMOTED']);

    // 等宽字体硬约束：每个理由码元素都带等宽字体类名 .code
    for (const el of reasonCodes) {
      expect(el.classes()).toContain('code');
    }
  });
});
