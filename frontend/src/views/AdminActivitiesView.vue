<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { describeError, listActivities, type Activity } from '../api';

const activities = ref<Activity[]>([]);
const loading = ref(true);
const loadError = ref('');

const statusFilter = ref('ALL');
const clubFilter = ref('ALL');
// 时间筛选：按“活动日期”（eventStart 的 YYYY-MM-DD 前缀）精确匹配。API-006 未提供时间参数，故在前端过滤。
const dateFilter = ref('');

const clubOptions = computed(() => [...new Set(activities.value.map((activity) => activity.clubId))].sort((a, b) => a - b));

const filteredActivities = computed(() => activities.value.filter((activity) => {
  const matchesStatus = statusFilter.value === 'ALL' || activity.derivedStatus === statusFilter.value || activity.status === statusFilter.value;
  const matchesClub = clubFilter.value === 'ALL' || String(activity.clubId) === clubFilter.value;
  const matchesDate = dateFilter.value === '' || activity.eventStart.startsWith(dateFilter.value);
  return matchesStatus && matchesClub && matchesDate;
}));

const statusLabel: Record<string, string> = {
  REGISTRATION_OPEN: '报名中',
  REGISTRATION_CLOSED: '报名已结束',
  PUBLISHED: '已发布',
  DRAFT: '草稿',
  CANCELLED: '已取消',
};

function labelForStatus(activity: Activity): string {
  return statusLabel[activity.derivedStatus ?? activity.status] ?? activity.derivedStatus ?? activity.status;
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const response = await listActivities();
    activities.value = response.items;
  } catch (error) {
    loadError.value = describeError(error, '活动加载失败');
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="page">
    <p class="eyebrow code">SYSTEM ADMIN</p>
    <h2 class="page-title">全局活动</h2>
    <p class="page-desc">跨社团查看全部活动，按状态、社团、时间筛选（对接 API-006）。</p>

    <div class="filter-bar" aria-label="活动筛选">
      <label class="field">
        <span class="field__label">状态</span>
        <select v-model="statusFilter" class="input" data-testid="admin-status-filter">
          <option value="ALL">全部状态</option>
          <option value="REGISTRATION_OPEN">报名中</option>
          <option value="REGISTRATION_CLOSED">报名已结束</option>
          <option value="DRAFT">草稿</option>
          <option value="CANCELLED">已取消</option>
        </select>
      </label>

      <label class="field">
        <span class="field__label">社团</span>
        <select v-model="clubFilter" class="input" data-testid="admin-club-filter">
          <option value="ALL">全部社团</option>
          <option v-for="clubId in clubOptions" :key="clubId" :value="String(clubId)">社团 {{ clubId }}</option>
        </select>
      </label>

      <label class="field">
        <span class="field__label">活动日期</span>
        <input v-model="dateFilter" class="input" type="date" data-testid="admin-date-filter">
      </label>
    </div>

    <div class="table-wrap" data-testid="admin-activity-table">
      <p v-if="loading" class="status-note">正在加载活动…</p>
      <p v-else-if="loadError" class="status-note status-note--error" role="alert">{{ loadError }}</p>
      <!-- 验收红线：接口返回空数组或筛选结果为空时，必须在表格位置渲染空状态占位图 + 明确文案。 -->
      <div v-else-if="filteredActivities.length === 0" class="empty-state" data-testid="admin-empty-state">
        <svg class="empty-state__icon" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" />
          <line x1="3" y1="9" x2="21" y2="9" stroke="currentColor" stroke-width="1.5" />
          <line x1="9" y1="21" x2="9" y2="9" stroke="currentColor" stroke-width="1.5" />
        </svg>
        <p class="empty-state__text">没有找到符合条件的活动</p>
      </div>
      <table v-else class="table-dense">
        <thead>
          <tr>
            <th>ID</th>
            <th>标题</th>
            <th>状态</th>
            <th>社团</th>
            <th>有效 / 容量</th>
            <th>活动时间</th>
            <th>地点</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="activity in filteredActivities" :key="activity.id" :data-testid="`admin-activity-${activity.id}`">
            <td class="code">{{ activity.id }}</td>
            <td>{{ activity.title }}</td>
            <td class="code">{{ labelForStatus(activity) }}</td>
            <td class="code">{{ activity.clubId }}</td>
            <td class="num">{{ activity.validCount ?? 0 }} / {{ activity.capacity }}</td>
            <td class="code">{{ activity.eventStart }}</td>
            <td>{{ activity.location }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.filter-bar {
  display: flex;
  align-items: end;
  gap: 16px;
  flex-wrap: wrap;
  margin: 0 0 16px;
  padding: 16px;
  background: var(--color-surface);
  border: 1px solid var(--color-edge-muted);
  border-radius: 8px;
}

.field {
  display: grid;
  gap: 6px;
}

.field__label {
  color: var(--color-ink-muted);
  font-size: var(--text-caption);
  font-weight: 600;
}

.input {
  min-width: 160px;
  padding: 8px 12px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: var(--color-surface-raised);
  color: var(--color-ink);
  font-size: var(--text-body);
}

.input:focus {
  outline: none;
  border-color: var(--color-accent);
}

.status-note {
  padding: 24px;
  text-align: center;
  color: var(--color-ink-muted);
  font-size: var(--text-body);
}

.status-note--error {
  color: var(--color-danger);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 48px 24px;
  color: var(--color-ink-faint);
}

.empty-state__icon {
  width: 40px;
  height: 40px;
}

.empty-state__text {
  margin: 0;
  font-size: var(--text-body);
}
</style>
