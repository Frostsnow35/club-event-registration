<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ApiError, listActivities, registerForActivity, type Activity } from './api';
import { validateRegistrationForm } from './validation';

const activities = ref<Activity[]>([]);
const loading = ref(true);
const errorMessage = ref('');
const selectedActivity = ref<Activity | null>(null);
const statusFilter = ref('ALL');
const clubFilter = ref('ALL');
const registrationMessage = ref('');
const registering = ref(false);
const registrationConfirmed = ref(false);
const registrationError = ref('');

const clubOptions = computed(() => [...new Set(activities.value.map((activity) => activity.clubId))]);
const filteredActivities = computed(() => activities.value.filter((activity) => {
  const matchesStatus = statusFilter.value === 'ALL' || activity.derivedStatus === statusFilter.value || activity.status === statusFilter.value;
  const matchesClub = clubFilter.value === 'ALL' || String(activity.clubId) === clubFilter.value;
  return matchesStatus && matchesClub;
}));

const statusLabel: Record<string, string> = {
  REGISTRATION_OPEN: '报名中',
  REGISTRATION_CLOSED: '报名已结束',
  PUBLISHED: '已发布',
  DRAFT: '草稿',
  CANCELLED: '已取消',
};

function labelForStatus(activity: Activity) {
  return statusLabel[activity.derivedStatus ?? activity.status] ?? activity.derivedStatus ?? activity.status;
}

function statusClass(activity: Activity) {
  return `status-${(activity.derivedStatus ?? activity.status).toLowerCase().replaceAll('_', '-')}`;
}

async function loadActivities() {
  loading.value = true;
  errorMessage.value = '';
  try {
    const response = await listActivities();
    activities.value = response.items;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '活动加载失败';
  } finally {
    loading.value = false;
  }
}

async function submitRegistration() {
  if (!selectedActivity.value) return;
  const errors = validateRegistrationForm({ confirmed: registrationConfirmed.value });
  registrationError.value = errors.confirmed ?? '';
  if (registrationError.value) return;
  registering.value = true;
  registrationMessage.value = '';
  try {
    const result = await registerForActivity(selectedActivity.value.id);
    registrationMessage.value = result.reasonCode === 'ADMITTED'
      ? '报名成功，已获得名额'
      : result.reasonCode === 'WAITLISTED'
        ? `已进入候补${result.waitlistSeq ? `，当前序号 ${result.waitlistSeq}` : ''}`
        : `报名结果：${result.reasonCode}`;
    await loadActivities();
    const refreshed = activities.value.find((item) => item.id === selectedActivity.value?.id);
    if (refreshed) selectedActivity.value = refreshed;
  } catch (error) {
    if (error instanceof ApiError) {
      registrationMessage.value = error.code === 'CLOSED'
        ? '报名已截止或活动暂未开放'
        : error.code === 'DUPLICATE'
          ? '你已提交过该活动报名'
          : error.code === 'AUTH_REQUIRED' || error.code === 'INVALID_TOKEN'
            ? '本地开发用户身份无效，请检查 VITE_DEV_USER_ID 配置'
            : error.message;
    } else {
      registrationMessage.value = error instanceof Error ? error.message : '报名请求失败';
    }
  } finally {
    registering.value = false;
  }
}

function selectActivity(activity: Activity) {
  selectedActivity.value = activity;
  registrationConfirmed.value = false;
  registrationError.value = '';
  registrationMessage.value = '';
}

onMounted(loadActivities);
</script>

<template>
  <main class="app-shell">
    <header class="page-header">
      <div>
        <p class="eyebrow">CAMPUS CLUBS / EVENTS</p>
        <h1>活动中心</h1>
        <p class="subtitle">浏览活动安排，查看名额状态并提交报名。</p>
      </div>
      <button class="refresh-button" type="button" aria-label="刷新活动" @click="loadActivities">刷新</button>
    </header>

    <section class="filter-bar" aria-label="活动筛选">
      <label>
        <span>活动状态</span>
        <select v-model="statusFilter" data-testid="status-filter">
          <option value="ALL">全部状态</option>
          <option value="REGISTRATION_OPEN">报名中</option>
          <option value="REGISTRATION_CLOSED">报名已结束</option>
          <option value="CANCELLED">已取消</option>
        </select>
      </label>
      <label>
        <span>社团</span>
        <select v-model="clubFilter">
          <option value="ALL">全部社团</option>
          <option v-for="clubId in clubOptions" :key="clubId" :value="String(clubId)">社团 {{ clubId }}</option>
        </select>
      </label>
      <p class="result-count">{{ filteredActivities.length }} 项活动</p>
    </section>

    <p v-if="loading" class="empty-state">正在加载活动...</p>
    <p v-else-if="errorMessage" class="error-state" role="alert">{{ errorMessage }}</p>
    <p v-else-if="filteredActivities.length === 0" class="empty-state">没有符合条件的活动</p>
    <section v-else class="activity-grid" aria-label="活动列表">
      <article v-for="activity in filteredActivities" :key="activity.id" :data-testid="`activity-${activity.id}`" class="activity-card" tabindex="0" @click="selectActivity(activity)">
        <div class="card-topline">
          <span class="status-pill" :class="statusClass(activity)">{{ labelForStatus(activity) }}</span>
          <span class="club-label">社团 {{ activity.clubId }}</span>
        </div>
        <h2>{{ activity.title }}</h2>
        <p class="card-description">{{ activity.description }}</p>
        <dl class="activity-meta">
          <div><dt>时间</dt><dd>{{ activity.eventStart }}</dd></div>
          <div><dt>地点</dt><dd>{{ activity.location }}</dd></div>
          <div><dt>名额</dt><dd>{{ activity.validCount ?? 0 }} / {{ activity.capacity }}</dd></div>
        </dl>
        <button type="button" class="text-action" @click.stop="selectActivity(activity)">查看详情 <span aria-hidden="true">→</span></button>
      </article>
    </section>

    <div v-if="selectedActivity" class="detail-overlay" role="presentation" @click.self="selectedActivity = null">
      <aside class="detail-panel" aria-label="活动详情">
        <button class="close-button" type="button" aria-label="关闭详情" @click="selectedActivity = null">×</button>
        <p class="eyebrow">ACTIVITY {{ selectedActivity.id }}</p>
        <h2>{{ selectedActivity.title }}</h2>
        <span class="status-pill" :class="statusClass(selectedActivity)">{{ labelForStatus(selectedActivity) }}</span>
        <p class="detail-description">{{ selectedActivity.description }}</p>
        <dl class="detail-list">
          <div><dt>活动时间</dt><dd>{{ selectedActivity.eventStart }}</dd></div>
          <div><dt>报名时间</dt><dd>{{ selectedActivity.registrationStart }} 至 {{ selectedActivity.registrationEnd }}</dd></div>
          <div><dt>地点</dt><dd>{{ selectedActivity.location }}</dd></div>
          <div><dt>名额状态</dt><dd>{{ selectedActivity.validCount ?? 0 }} / {{ selectedActivity.capacity }}，候补 {{ selectedActivity.waitlistCount ?? 0 }} 人</dd></div>
        </dl>
        <label class="confirmation-field">
          <input v-model="registrationConfirmed" data-testid="registration-confirmation" type="checkbox">
          <span>我已确认活动时间、地点和报名规则</span>
        </label>
        <p v-if="registrationError" class="field-error" role="alert">{{ registrationError }}</p>
        <button data-testid="register-button" class="primary-button" type="button" :disabled="registering || selectedActivity.derivedStatus !== 'REGISTRATION_OPEN'" @click="submitRegistration">
          {{ registering ? '提交中...' : '立即报名' }}
        </button>
        <p v-if="registrationMessage" class="registration-result" role="status">{{ registrationMessage }}</p>
      </aside>
    </div>
  </main>
</template>

<style scoped>
:global(*) { box-sizing: border-box; }
:global(body) { margin: 0; background: #f4f7f5; color: #17342b; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
:global(button), :global(select) { font: inherit; }
.app-shell { min-height: 100vh; padding: 48px clamp(20px, 5vw, 80px); }
.page-header { max-width: 1180px; margin: 0 auto 32px; display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
.eyebrow { margin: 0 0 12px; color: #4b7766; font-size: 12px; font-weight: 800; letter-spacing: .12em; }
h1 { margin: 0; font-size: clamp(32px, 5vw, 56px); line-height: 1; letter-spacing: 0; }
.subtitle { margin: 16px 0 0; color: #668075; font-size: 16px; }
.refresh-button, .close-button { border: 1px solid #c8d9d0; background: white; color: #245744; cursor: pointer; }
.refresh-button { padding: 12px 18px; border-radius: 8px; }
.filter-bar { max-width: 1180px; margin: 0 auto 24px; padding: 16px; background: #fff; border: 1px solid #d9e5df; display: flex; align-items: end; gap: 16px; flex-wrap: wrap; }
label { display: grid; gap: 6px; color: #668075; font-size: 12px; font-weight: 700; }
select { min-width: 180px; padding: 10px 12px; border: 1px solid #c8d9d0; border-radius: 6px; color: #17342b; background: #fff; }
.result-count { margin: 0 0 10px auto; color: #668075; font-size: 13px; }
.activity-grid { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
.activity-card { padding: 22px; background: white; border: 1px solid #d9e5df; border-radius: 8px; cursor: pointer; transition: border-color .2s ease, transform .2s ease, box-shadow .2s ease; }
.activity-card:hover, .activity-card:focus-visible { border-color: #4e9a78; box-shadow: 0 8px 20px rgba(27, 77, 58, .1); transform: translateY(-2px); outline: none; }
.card-topline { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.status-pill { display: inline-flex; align-items: center; width: fit-content; padding: 5px 9px; border-radius: 999px; font-size: 12px; font-weight: 800; }
.status-registration-open { color: #166534; background: #dcfce7; }.status-cancelled { color: #991b1b; background: #fee2e2; }.status-registration-closed { color: #854d0e; background: #fef3c7; }.status-draft { color: #475569; background: #e2e8f0; }
.club-label { color: #668075; font-size: 12px; }
h2 { margin: 18px 0 10px; font-size: 22px; line-height: 1.25; }
.card-description { min-height: 44px; margin: 0; color: #668075; line-height: 1.6; }
.activity-meta, .detail-list { margin: 20px 0; display: grid; gap: 10px; }.activity-meta div, .detail-list div { display: flex; justify-content: space-between; gap: 12px; }.activity-meta dt, .detail-list dt { color: #668075; font-size: 12px; }.activity-meta dd, .detail-list dd { margin: 0; text-align: right; font-size: 13px; }
.text-action { padding: 0; border: 0; background: transparent; color: #257653; font-weight: 800; cursor: pointer; }.text-action span { margin-left: 6px; }
.empty-state, .error-state { max-width: 1180px; margin: 48px auto; padding: 28px; text-align: center; background: white; border: 1px solid #d9e5df; }.error-state { color: #991b1b; }
.detail-overlay { position: fixed; inset: 0; z-index: 10; display: flex; justify-content: flex-end; background: rgba(13, 35, 27, .48); }
.detail-panel { position: relative; width: min(520px, 100%); height: 100%; overflow: auto; padding: 56px clamp(24px, 5vw, 48px); background: #fbfdfb; box-shadow: -12px 0 30px rgba(13, 35, 27, .16); }.close-button { position: absolute; top: 20px; right: 20px; width: 44px; height: 44px; border-radius: 50%; font-size: 28px; line-height: 1; }.detail-description { margin: 24px 0; color: #526e62; line-height: 1.7; }.primary-button { width: 100%; min-height: 48px; border: 0; border-radius: 6px; background: #1f754e; color: white; font-weight: 800; cursor: pointer; }.primary-button:disabled { cursor: not-allowed; background: #a9bbb2; }.registration-result { margin: 16px 0 0; padding: 12px; background: #e7f6ed; color: #17613f; line-height: 1.5; }
.confirmation-field { display: flex; grid-template-columns: auto 1fr; align-items: start; gap: 10px; margin: 20px 0 8px; color: #526e62; font-size: 13px; font-weight: 500; line-height: 1.5; }.confirmation-field input { width: 18px; height: 18px; margin: 0; accent-color: #1f754e; }.field-error { margin: 0 0 12px; color: #a33a32; font-size: 13px; }
@media (max-width: 640px) { .app-shell { padding: 28px 16px; }.page-header { display: block; }.refresh-button { margin-top: 20px; }.filter-bar { align-items: stretch; }.filter-bar label, select { width: 100%; }.result-count { width: 100%; margin: 0; } }
</style>