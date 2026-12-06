<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { describeError, getRoster, listActivities, type Activity, type RosterResponse } from '../api';
import { buildRosterCsv, rosterCsvFilename } from '../utils/rosterCsv';

const activities = ref<Activity[]>([]);
const selectedId = ref('');
const roster = ref<RosterResponse | null>(null);
const loading = ref(true);
const loadError = ref('');
const activeTab = ref<'roster' | 'waitlist'>('roster');

const selectedActivityId = computed<number | null>(() => {
  const n = Number(selectedId.value);
  return Number.isFinite(n) && n > 0 ? n : null;
});

/** 列名严格取自 API-011 的 `columns`，顺序即表头顺序（硬约束：不得重排）。 */
const columns = computed<string[]>(() => roster.value?.columns ?? []);
const rows = computed<(string | number | null)[][]>(() => roster.value?.rows ?? []);

/** 列名 → 下标，供按字段名取行内值（rows 为二维数组）。 */
const columnIndex = computed<Record<string, number>>(() => {
  const map: Record<string, number> = {};
  columns.value.forEach((name, index) => {
    map[name] = index;
  });
  return map;
});

function toSeq(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}

/**
 * 候补队列：只取 status === 'WAITLISTED' 的行，并强制按候补序号升序排序。
 * 硬约束：前端必须执行一次 `sort((a, b) => a.waitlistSeq - b.waitlistSeq)` 语义。
 * `.filter` 已返回新数组，原地 `.sort` 不影响 `rows` 源数据。
 */
const waitlistRows = computed<(string | number | null)[][]>(() => {
  const statusIndex = columnIndex.value['status'] ?? -1;
  if (statusIndex < 0) return [];
  const seqIndex = columnIndex.value['waitlistSeq'] ?? -1;
  return rows.value
    .filter((row) => row[statusIndex] === 'WAITLISTED')
    .sort((a, b) => toSeq(a[seqIndex]) - toSeq(b[seqIndex]));
});

const visibleRows = computed<(string | number | null)[][]>(() =>
  activeTab.value === 'waitlist' ? waitlistRows.value : rows.value,
);

async function loadRoster(): Promise<void> {
  const activityId = selectedActivityId.value;
  if (activityId === null) {
    roster.value = null;
    loading.value = false;
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    roster.value = await getRoster(activityId);
  } catch (error) {
    loadError.value = describeError(error, '名单加载失败');
  } finally {
    loading.value = false;
  }
}

async function loadAll(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const response = await listActivities();
    activities.value = response.items;
    selectedId.value = activities.value.length > 0 ? String(activities.value[0].id) : '';
  } catch (error) {
    loadError.value = describeError(error, '活动加载失败');
    loading.value = false;
    return;
  }
  await loadRoster();
}

function onSelectActivity(event: Event): void {
  selectedId.value = (event.target as HTMLSelectElement).value;
  void loadRoster();
}

function exportCsv(): void {
  const data = roster.value;
  if (!data || selectedActivityId.value === null) return;
  const csv = buildRosterCsv(data.columns, data.rows);
  // 前缀 UTF-8 BOM，避免 Excel 打开含中文内容时乱码。
  const blob = new Blob([String.fromCharCode(0xfeff) + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = rosterCsvFilename(selectedActivityId.value);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

onMounted(loadAll);
</script>

<template>
  <section class="page">
    <p class="eyebrow code">CLUB ADMIN</p>
    <h2 class="page-title">名单管理</h2>
    <p class="page-desc">查看活动名单与候补队列，导出名单（对接 API-011）。</p>

    <div class="roster-toolbar">
      <label class="field">
        <span class="field__label">选择活动</span>
        <select class="input" data-testid="roster-activity-select" :value="selectedId" @change="onSelectActivity">
          <option v-if="activities.length === 0" value="" disabled>暂无活动</option>
          <option v-for="activity in activities" :key="activity.id" :value="activity.id">
            #{{ activity.id }} · {{ activity.title }}
          </option>
        </select>
      </label>

      <button
        type="button"
        class="button button--primary"
        data-testid="export-roster"
        :disabled="!roster"
        @click="exportCsv"
      >
        导出名单
      </button>
    </div>

    <div class="roster-tabs" role="tablist" aria-label="名单视图切换">
      <button
        type="button"
        class="tab"
        :class="{ 'tab--active': activeTab === 'roster' }"
        data-testid="tab-roster"
        @click="activeTab = 'roster'"
      >名单（{{ rows.length }}）</button>
      <button
        type="button"
        class="tab"
        :class="{ 'tab--active': activeTab === 'waitlist' }"
        data-testid="tab-waitlist"
        @click="activeTab = 'waitlist'"
      >候补队列（{{ waitlistRows.length }}）</button>
    </div>

    <div class="table-wrap" data-testid="roster-table">
      <p v-if="loading" class="status-note">正在加载名单…</p>
      <p v-else-if="loadError" class="status-note status-note--error" role="alert" data-testid="roster-error">{{ loadError }}</p>
      <div v-else-if="visibleRows.length === 0" class="empty-state" data-testid="roster-empty-state">
        <p class="empty-state__text">{{ activeTab === 'waitlist' ? '当前没有候补记录' : '当前没有名单记录' }}</p>
      </div>
      <table v-else class="table-dense">
        <thead>
          <tr>
            <!-- 硬约束：表头严格按 API-011 返回的 columns 顺序渲染，不做任何重排。 -->
            <th v-for="name in columns" :key="name">{{ name }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, rowIndex) in visibleRows" :key="rowIndex" data-testid="roster-row">
            <td
              v-for="(value, cellIndex) in row"
              :key="cellIndex"
              :class="columns[cellIndex] === 'waitlistSeq' ? 'num' : columns[cellIndex] === 'status' ? 'code' : undefined"
              :data-testid="columns[cellIndex] === 'waitlistSeq' ? 'waitlist-seq' : undefined"
              :data-seq="columns[cellIndex] === 'waitlistSeq' ? value : undefined"
            >{{ value === null || value === undefined ? '—' : value }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.roster-toolbar {
  display: flex;
  align-items: end;
  gap: 16px;
  margin: 0 0 16px;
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
  min-width: 240px;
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

.button {
  padding: 8px 16px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: transparent;
  color: var(--color-ink);
  font-size: var(--text-body);
  cursor: pointer;
}

.button--primary {
  background: var(--color-accent-strong);
  border-color: var(--color-accent-strong);
  color: #fff;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.roster-tabs {
  display: flex;
  gap: 4px;
  margin: 0 0 12px;
  border-bottom: 1px solid var(--color-edge-muted);
}

.tab {
  padding: 8px 16px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--color-ink-muted);
  font-size: var(--text-body);
  cursor: pointer;
}

.tab--active {
  color: var(--color-ink);
  border-bottom-color: var(--color-accent);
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
  justify-content: center;
  padding: 48px 24px;
  color: var(--color-ink-faint);
}

.empty-state__text {
  margin: 0;
  font-size: var(--text-body);
}
</style>
