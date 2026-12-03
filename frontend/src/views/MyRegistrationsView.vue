<script setup lang="ts">
import StatusBadge from '../components/StatusBadge.vue';

interface SampleRegistration {
  id: number;
  activityId: number;
  activityTitle: string;
  status: string;
  waitlistSeq: number | null;
}

// 骨架演示数据：真实数据应来自后端本人报名记录接口。
const rows: SampleRegistration[] = [
  { id: 31, activityId: 12, activityTitle: '招新说明会', status: 'ADMITTED', waitlistSeq: null },
  { id: 33, activityId: 14, activityTitle: '摄影外拍', status: 'WAITLISTED', waitlistSeq: 5 },
  { id: 40, activityId: 15, activityTitle: '算法夜话', status: 'CANCELLED', waitlistSeq: null },
];
</script>

<template>
  <section class="page">
    <p class="eyebrow code">MY REGISTRATIONS</p>
    <h2 class="page-title">我的报名</h2>
    <p class="page-desc">骨架演示：数据密集表格 + 状态徽章 + 等宽活动 ID。</p>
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
          <tr v-for="row in rows" :key="row.id">
            <td class="code">{{ row.id }}</td>
            <td class="code">{{ row.activityId }}</td>
            <td>{{ row.activityTitle }}</td>
            <td><StatusBadge :status="row.status" /></td>
            <td class="num">{{ row.waitlistSeq ?? '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
