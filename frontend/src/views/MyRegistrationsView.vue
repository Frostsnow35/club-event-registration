<script setup lang="ts">
import { ref, watch } from 'vue';
import type { WithdrawalResult } from '../api';
import StatusBadge from '../components/StatusBadge.vue';

interface RegistrationItem {
  id: number;
  activityId: number;
  activityTitle: string;
  status: string;
  reasonCode: string | null;
  waitlistSeq: number | null;
}

// 骨架演示数据：真实数据应来自后端本人报名记录接口。
const sampleRows: RegistrationItem[] = [
  { id: 31, activityId: 12, activityTitle: '招新说明会', status: 'ADMITTED', reasonCode: 'ADMITTED', waitlistSeq: null },
  { id: 33, activityId: 14, activityTitle: '摄影外拍', status: 'WAITLISTED', reasonCode: 'WAITLISTED', waitlistSeq: 5 },
  { id: 40, activityId: 15, activityTitle: '算法夜话', status: 'CANCELLED', reasonCode: 'REQ_CANCEL_TIMEOUT', waitlistSeq: null },
  { id: 41, activityId: 16, activityTitle: '读书会', status: 'ADMITTED', reasonCode: 'PROMOTED', waitlistSeq: 1 },
];

const props = defineProps<{
  registrations?: RegistrationItem[];
  withdrawalResult?: WithdrawalResult;
}>();

const rows = ref<RegistrationItem[]>([]);
watch(() => props.registrations, records => {
  rows.value = records ?? sampleRows;
}, { immediate: true });
watch(() => props.withdrawalResult, result => {
  if (!result) return;
  // PROMOTED 描述另一人的递补；只更新退出者本人的报名和理由。
  rows.value = rows.value.map(row => row.id === result.registrationId
    ? { ...row, status: result.status, reasonCode: result.status }
    : row);
}, { immediate: true });

function badgeStatus(row: RegistrationItem): string {
  return row.status === 'ADMITTED' && row.reasonCode === 'PROMOTED' ? 'PROMOTED' : row.status;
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
            <td class="num">{{ row.status === 'WAITLISTED' ? (row.waitlistSeq ?? '—') : '—' }}</td>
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
