<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { describeError, listAuditLogs, sanitizeAuditLogEntry, type AuditLogEntry } from '../api';

const logs = ref<AuditLogEntry[]>([]);
const total = ref(0);
const loading = ref(true);
const loadError = ref('');

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const response = await listAuditLogs();
    // 数据脱敏（验收红线）：请求成功后、写入响应式状态之前，逐条用 delete 剔除
    // password_hash / token / email。敏感字段不进入 logs 状态，自然也不会渲染到 DOM。
    logs.value = response.items.map(sanitizeAuditLogEntry);
    total.value = response.total;
  } catch (error) {
    loadError.value = describeError(error, '审计日志加载失败');
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="page">
    <p class="eyebrow code">SYSTEM ADMIN</p>
    <h2 class="page-title">审计日志</h2>
    <p class="page-desc">名额变更审计，只读数据密集表格（对接 API-012）。共 {{ total }} 条。</p>

    <div class="table-wrap" data-testid="audit-table">
      <p v-if="loading" class="status-note">正在加载审计日志…</p>
      <p v-else-if="loadError" class="status-note status-note--error" role="alert">{{ loadError }}</p>
      <div v-else-if="logs.length === 0" class="empty-state" data-testid="audit-empty-state">
        <p class="empty-state__text">暂无审计日志</p>
      </div>
      <table v-else class="table-dense">
        <thead>
          <tr>
            <th>ID</th>
            <th>活动 ID</th>
            <th>用户 ID</th>
            <th>动作</th>
            <th>理由码</th>
            <th>容量快照</th>
            <th>有效数快照</th>
            <th>候补序号快照</th>
            <th>时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="log in logs" :key="log.id" :data-testid="`audit-row-${log.id}`">
            <td class="code">{{ log.id }}</td>
            <td class="code">{{ log.activityId }}</td>
            <td class="code">{{ log.userId }}</td>
            <td class="code">{{ log.action }}</td>
            <td class="code">{{ log.reasonCode }}</td>
            <td class="num">{{ log.capacitySnapshot }}</td>
            <td class="num">{{ log.validCountSnapshot }}</td>
            <td class="num">{{ log.waitlistSeqSnapshot ?? '—' }}</td>
            <td class="code">{{ log.createdAt }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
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
