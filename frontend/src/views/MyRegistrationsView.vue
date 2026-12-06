<script setup lang="ts">
import { onMounted, ref } from 'vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  ApiError,
  describeError,
  listMyRegistrations,
  withdrawRegistration,
  type MyRegistration,
} from '../api';

const rows = ref<MyRegistration[]>([]);
const total = ref(0);
const loading = ref(true);
const loadError = ref('');
const actionMessage = ref('');
const actingId = ref<number | null>(null);

// 退报人的 reasonCode 可能为 PROMOTED（描述另一人递补），徽章须按本人状态判定。
function badgeStatus(row: MyRegistration): string {
  return row.status === 'ADMITTED' && row.reasonCode === 'PROMOTED' ? 'PROMOTED' : row.status;
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const response = await listMyRegistrations();
    rows.value = response.items;
    total.value = response.total;
  } catch (error) {
    loadError.value = describeError(error, '报名记录加载失败');
  } finally {
    loading.value = false;
  }
}

async function withdraw(row: MyRegistration): Promise<void> {
  actingId.value = row.id;
  actionMessage.value = '';
  try {
    const result = await withdrawRegistration(row.id);
    actionMessage.value = result.reasonCode === 'PROMOTED'
      ? '退报成功，候补首位已自动递补'
      : '退报成功';
    await load();
  } catch (error) {
    actionMessage.value = error instanceof ApiError
      ? `${error.code}: ${error.message}`
      : describeError(error, '退报失败');
  } finally {
    actingId.value = null;
  }
}

onMounted(load);
</script>

<template>
  <section class="page">
    <p class="eyebrow code">MY REGISTRATIONS</p>
    <h2 class="page-title">我的报名</h2>
    <p class="page-desc">本人报名、候补与递补状态。共 {{ total }} 条记录。</p>

    <p v-if="actionMessage" class="action-message" role="status" data-testid="withdraw-message">{{ actionMessage }}</p>

    <div class="table-wrap">
      <p v-if="loading" class="status-note">正在加载报名记录…</p>
      <p v-else-if="loadError" class="status-note status-note--error" role="alert">{{ loadError }}</p>
      <div v-else-if="rows.length === 0" class="empty-state" data-testid="my-registrations-empty">
        <p class="empty-state__text">暂无报名记录，前往活动中心报名。</p>
      </div>
      <table v-else class="table-dense">
        <thead>
          <tr>
            <th>报名 ID</th>
            <th>活动</th>
            <th>地点</th>
            <th>活动时间</th>
            <th>状态</th>
            <th>候补序号</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id" data-testid="registration-row">
            <td class="code">{{ row.id }}</td>
            <td>{{ row.activityTitle }}</td>
            <td>{{ row.location }}</td>
            <td class="code">{{ row.eventStart }}</td>
            <td>
              <div class="status-cell">
                <StatusBadge :status="badgeStatus(row)" />
                <span v-if="row.reasonCode" class="reason-code code" data-testid="reason-code">{{ row.reasonCode }}</span>
              </div>
            </td>
            <!-- 历史候补号仅在当前候补行显示，避免把退报人的旧号误作当前候补号。 -->
            <td class="num">{{ row.status === 'WAITLISTED' ? (row.waitlistSeq ?? '—') : '—' }}</td>
            <td>
              <button
                v-if="row.canWithdraw"
                type="button"
                class="withdraw-button"
                :disabled="actingId === row.id"
                :data-testid="`withdraw-${row.id}`"
                @click="withdraw(row)"
              >{{ actingId === row.id ? '退报中…' : '退报' }}</button>
              <span v-else class="code muted">—</span>
            </td>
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

.reason-code {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--color-ink-muted);
  letter-spacing: 0.04em;
}

.withdraw-button {
  padding: 4px 10px;
  border: 1px solid var(--color-edge);
  border-radius: 4px;
  background: transparent;
  color: var(--color-ink);
  font-size: var(--text-caption);
  cursor: pointer;
}

.withdraw-button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.muted {
  color: var(--color-ink-faint);
}

.action-message {
  margin: 0 0 12px;
  padding: 10px 14px;
  border: 1px solid var(--color-accent);
  border-radius: 6px;
  background: var(--color-surface-raised);
  color: var(--color-ink);
  font-size: var(--text-body);
}

.status-note {
  padding: 24px;
  text-align: center;
  color: var(--color-ink-muted);
}

.status-note--error {
  color: var(--color-danger);
}

.empty-state {
  display: flex;
  justify-content: center;
  padding: 48px 24px;
  color: var(--color-ink-faint);
}

.empty-state__text {
  margin: 0;
}
</style>
