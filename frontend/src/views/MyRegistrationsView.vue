<script setup lang="ts">
import StatusBadge from '../components/StatusBadge.vue';

interface SampleRegistration {
  id: number;
  activityId: number;
  activityTitle: string;
  status: string;
  reasonCode: string | null;
  waitlistSeq: number | null;
}

// 骨架演示数据：真实数据应来自后端本人报名记录接口。
const rows: SampleRegistration[] = [
  { id: 31, activityId: 12, activityTitle: '招新说明会', status: 'ADMITTED', reasonCode: 'ADMITTED', waitlistSeq: null },
  { id: 33, activityId: 14, activityTitle: '摄影外拍', status: 'WAITLISTED', reasonCode: 'WAITLISTED', waitlistSeq: 5 },
  { id: 40, activityId: 15, activityTitle: '算法夜话', status: 'CANCELLED', reasonCode: 'REQ_CANCEL_TIMEOUT', waitlistSeq: null },
  { id: 41, activityId: 16, activityTitle: '读书会', status: 'ADMITTED', reasonCode: 'PROMOTED', waitlistSeq: null },
];

/**
 * 递补结果映射：reasonCode 为 PROMOTED 时，徽章展示“已递补”（递补成功），否则展示报名状态。
 * PROMOTED 是 reason_code，而非 TBL_REGISTRATION.status 的枚举值，故在此派生展示态。
 */
function badgeStatus(row: SampleRegistration): string {
  return row.reasonCode === 'PROMOTED' ? 'PROMOTED' : row.status;
}
</script>

<template>
  <section class="page">
    <p class="eyebrow code">MY REGISTRATIONS</p>
    <h2 class="page-title">我的报名</h2>
    <p class="page-desc">报名状态与反馈：状态徽章 + 等宽理由码。</p>
    <div class="table-wrap">
      <table class="table-dense">
        <thead>
          <tr>
            <th>报名 ID</th>
            <th>活动 ID</th>
            <th>活动</th>
            <th>状态</th>
            <th>候补序号</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id" data-testid="registration-row">
            <td class="code">{{ row.id }}</td>
            <td class="code">{{ row.activityId }}</td>
            <td>{{ row.activityTitle }}</td>
            <td>
              <div class="status-cell">
                <StatusBadge :status="badgeStatus(row)" />
                <!-- 理由码原样展示（等宽字体）：后端原值，如 REQ_CANCEL_TIMEOUT / PROMOTED。 -->
                <span v-if="row.reasonCode" class="reason-code code" data-testid="reason-code">{{ row.reasonCode }}</span>
              </div>
            </td>
            <td class="num">{{ row.waitlistSeq ?? '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.status-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* 理由码：等宽字体（硬约束），原样展示后端值。 */
.reason-code {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--color-ink-muted);
  letter-spacing: 0.04em;
}
</style>
