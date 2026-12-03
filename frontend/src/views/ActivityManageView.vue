<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  ApiError,
  cancelActivity,
  createActivity,
  describeError,
  listActivities,
  publishActivity,
  updateActivity,
  type Activity,
} from '../api';

const activities = ref<Activity[]>([]);
const loading = ref(true);
const loadError = ref('');

const editingId = ref<number | null>(null);
const editingStatus = ref('');

const saving = ref(false);
const publishingId = ref<number | null>(null);
const cancellingId = ref<number | null>(null);
const pendingCancel = ref<Activity | null>(null);

/**
 * 验收红线：任何操作（发布/取消/保存）失败时，把后端原始 reason_code（ApiError.code）
 * 直接渲染到界面 Alert，不能只写“操作失败”。三个操作共用本 Alert。
 */
const alertCode = ref('');
const alertMessage = ref('');

const form = reactive({
  title: '',
  capacity: null as number | null,
  registrationStart: '',
  registrationEnd: '',
  eventStart: '',
  location: '',
  description: '',
});

const fieldErrors = ref<Record<string, string>>({});

const isEditing = computed(() => editingId.value !== null);
// 容量只读硬约束：编辑已发布（PUBLISHED）活动时容量不可修改。
const isCapacityLocked = computed(() => editingStatus.value === 'PUBLISHED');

function setAlert(error: unknown): void {
  if (error instanceof ApiError) {
    alertCode.value = error.code;
    alertMessage.value = error.message;
  } else {
    alertCode.value = 'REQUEST_FAILED';
    alertMessage.value = error instanceof Error ? error.message : '操作失败';
  }
}

function clearAlert(): void {
  alertCode.value = '';
  alertMessage.value = '';
}

function onCapacityInput(event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  form.capacity = value === '' ? null : Number(value);
}

function resetForm(): void {
  editingId.value = null;
  editingStatus.value = '';
  form.title = '';
  form.capacity = null;
  form.registrationStart = '';
  form.registrationEnd = '';
  form.eventStart = '';
  form.location = '';
  form.description = '';
  fieldErrors.value = {};
}

function startEdit(activity: Activity): void {
  editingId.value = activity.id;
  editingStatus.value = activity.status;
  form.title = activity.title;
  form.capacity = activity.capacity;
  form.registrationStart = activity.registrationStart;
  form.registrationEnd = activity.registrationEnd;
  form.eventStart = activity.eventStart;
  form.location = activity.location;
  form.description = activity.description;
  fieldErrors.value = {};
  clearAlert();
}

function validateForm(): boolean {
  const errors: Record<string, string> = {};
  if (!form.title.trim()) errors.title = '请输入活动标题';
  if (form.capacity === null || form.capacity <= 0) errors.capacity = '容量必须为正整数';
  if (!form.registrationStart.trim()) errors.registrationStart = '请输入报名开始时间';
  if (!form.registrationEnd.trim()) errors.registrationEnd = '请输入报名截止时间';
  if (!form.eventStart.trim()) errors.eventStart = '请输入活动时间';
  if (!form.location.trim()) errors.location = '请输入活动地点';
  const start = form.registrationStart.trim();
  const end = form.registrationEnd.trim();
  if (start && end && end <= start) {
    errors.registrationEnd = '报名截止时间必须晚于开始时间';
  }
  fieldErrors.value = errors;
  return Object.keys(errors).length === 0;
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

async function save(): Promise<void> {
  if (!validateForm()) return;
  const capacity = form.capacity;
  if (capacity === null) return; // validateForm 已保证非空，此处仅收窄类型。
  saving.value = true;
  clearAlert();
  const base = {
    title: form.title.trim(),
    registrationStart: form.registrationStart.trim(),
    registrationEnd: form.registrationEnd.trim(),
    eventStart: form.eventStart.trim(),
    location: form.location.trim(),
    description: form.description.trim(),
  };
  try {
    if (editingId.value === null) {
      await createActivity({ ...base, capacity });
    } else if (isCapacityLocked.value) {
      // 容量只读硬约束：已发布活动编辑时不提交 capacity，避免触碰后端 CAPACITY_LOCKED。
      await updateActivity(editingId.value, base);
    } else {
      await updateActivity(editingId.value, { ...base, capacity });
    }
    resetForm();
    await load();
  } catch (error) {
    setAlert(error);
  } finally {
    saving.value = false;
  }
}

async function publish(activity: Activity): Promise<void> {
  publishingId.value = activity.id;
  clearAlert();
  try {
    await publishActivity(activity.id);
    await load();
  } catch (error) {
    setAlert(error);
  } finally {
    publishingId.value = null;
  }
}

function requestCancel(activity: Activity): void {
  pendingCancel.value = activity;
}

function closeCancel(): void {
  pendingCancel.value = null;
}

async function confirmCancel(): Promise<void> {
  const target = pendingCancel.value;
  if (!target) return;
  pendingCancel.value = null;
  cancellingId.value = target.id;
  clearAlert();
  try {
    // 用户已在二次确认弹窗确认，才发起 API-010 取消请求。
    await cancelActivity(target.id);
    await load();
  } catch (error) {
    setAlert(error);
  } finally {
    cancellingId.value = null;
  }
}

onMounted(load);
</script>

<template>
  <section class="page">
    <p class="eyebrow code">CLUB ADMIN</p>
    <h2 class="page-title">活动管理</h2>
    <p class="page-desc">创建草稿、编辑、发布与取消活动（对接 API-004 / API-005 / API-010）。</p>

    <!-- 验收红线：任何操作失败时直接展示后端原始 reason_code（error.code）。 -->
    <div v-if="alertCode" class="alert" role="alert" data-testid="manage-alert">
      <span class="alert__code code">{{ alertCode }}</span>
      <span v-if="alertMessage" class="alert__message">{{ alertMessage }}</span>
    </div>

    <form class="panel manage-form" novalidate @submit.prevent="save">
      <div class="manage-form__head">
        <h3 class="manage-form__title">{{ isEditing ? `编辑活动 #${editingId}` : '新建活动草稿' }}</h3>
        <button v-if="isEditing" type="button" class="button" data-testid="form-reset" @click="resetForm">取消编辑</button>
      </div>

      <label class="field">
        <span class="field__label">标题</span>
        <input v-model="form.title" class="input" type="text" data-testid="form-title">
        <span v-if="fieldErrors.title" class="field__error">{{ fieldErrors.title }}</span>
      </label>

      <label class="field">
        <span class="field__label">容量</span>
        <input
          :value="form.capacity ?? ''"
          class="input"
          type="number"
          min="1"
          :readonly="isCapacityLocked"
          data-testid="form-capacity"
          @input="onCapacityInput"
        >
        <!-- 容量只读硬约束提示 -->
        <span v-if="isCapacityLocked" class="field__hint" data-testid="capacity-hint">已发布活动不可修改容量</span>
        <span v-if="fieldErrors.capacity" class="field__error">{{ fieldErrors.capacity }}</span>
      </label>

      <label class="field">
        <span class="field__label">报名开始时间</span>
        <input v-model="form.registrationStart" class="input" type="text" placeholder="YYYY-MM-DD HH:mm:ss" data-testid="form-reg-start">
        <span v-if="fieldErrors.registrationStart" class="field__error">{{ fieldErrors.registrationStart }}</span>
      </label>

      <label class="field">
        <span class="field__label">报名截止时间</span>
        <input v-model="form.registrationEnd" class="input" type="text" placeholder="YYYY-MM-DD HH:mm:ss" data-testid="form-reg-end">
        <span v-if="fieldErrors.registrationEnd" class="field__error">{{ fieldErrors.registrationEnd }}</span>
      </label>

      <label class="field">
        <span class="field__label">活动时间</span>
        <input v-model="form.eventStart" class="input" type="text" placeholder="YYYY-MM-DD HH:mm:ss" data-testid="form-event-start">
        <span v-if="fieldErrors.eventStart" class="field__error">{{ fieldErrors.eventStart }}</span>
      </label>

      <label class="field">
        <span class="field__label">地点</span>
        <input v-model="form.location" class="input" type="text" data-testid="form-location">
        <span v-if="fieldErrors.location" class="field__error">{{ fieldErrors.location }}</span>
      </label>

      <label class="field">
        <span class="field__label">描述</span>
        <textarea v-model="form.description" class="input" rows="3" data-testid="form-description" />
      </label>

      <div class="manage-form__actions">
        <button class="button button--primary" type="submit" data-testid="form-save" :disabled="saving">
          {{ saving ? '保存中…' : isEditing ? '保存' : '创建草稿' }}
        </button>
      </div>
    </form>

    <div class="table-wrap" data-testid="manage-table">
      <p v-if="loading" class="status-note">正在加载活动…</p>
      <p v-else-if="loadError" class="status-note status-note--error" role="alert">{{ loadError }}</p>
      <div v-else-if="activities?.length === 0" class="empty-state" data-testid="manage-empty-state">
        <p class="empty-state__text">暂无活动，可先在上方创建草稿</p>
      </div>
      <table v-else class="table-dense">
        <thead>
          <tr>
            <th>ID</th>
            <th>标题</th>
            <th>状态</th>
            <th>容量</th>
            <th>活动时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="activity in activities" :key="activity.id" :data-testid="`manage-row-${activity.id}`">
            <td class="code">{{ activity.id }}</td>
            <td>{{ activity.title }}</td>
            <td class="code">{{ activity.status }}</td>
            <td class="num">{{ activity.capacity }}</td>
            <td class="code">{{ activity.eventStart }}</td>
            <td class="actions">
              <button type="button" class="button button--sm" :data-testid="`edit-${activity.id}`" @click="startEdit(activity)">编辑</button>
              <button v-if="activity.status === 'DRAFT'" type="button" class="button button--sm" :data-testid="`publish-${activity.id}`" :disabled="publishingId === activity.id" @click="publish(activity)">发布</button>
              <button v-if="activity.status !== 'CANCELLED'" type="button" class="button button--sm button--danger" :data-testid="`cancel-${activity.id}`" @click="requestCancel(activity)">取消活动</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 取消活动二次确认弹窗（无第三方 UI 库，用原生 modal 实现同样的二次确认语义）。 -->
    <div v-if="pendingCancel" class="modal-backdrop" role="presentation" @click.self="closeCancel">
      <div class="modal" role="dialog" aria-modal="true" :aria-label="`确认取消活动 ${pendingCancel.title}`" data-testid="cancel-modal">
        <p class="modal__title">确认取消活动</p>
        <p class="modal__body">确定要取消活动「{{ pendingCancel.title }}」吗？取消后相关报名与候补将统一置为取消，且不可恢复。</p>
        <div class="modal__actions">
          <button type="button" class="button button--danger" data-testid="cancel-confirm" :disabled="cancellingId === pendingCancel.id" @click="confirmCancel">
            {{ cancellingId === pendingCancel.id ? '取消中…' : '确认取消' }}
          </button>
          <button type="button" class="button" data-testid="cancel-dismiss" @click="closeCancel">再想想</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.manage-form {
  display: grid;
  gap: 16px;
  max-width: 640px;
  margin: 0 0 24px;
}

.manage-form__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.manage-form__title {
  margin: 0;
  font-size: var(--text-section);
}

.manage-form__actions {
  display: flex;
  gap: 8px;
}

.alert {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 0 0 16px;
  padding: 10px 14px;
  border: 1px solid var(--color-danger);
  border-radius: 6px;
  color: var(--color-danger);
  background: var(--color-danger-dim);
  font-size: var(--text-body);
}

.alert__code {
  font-weight: 700;
  letter-spacing: 0.04em;
}

.alert__message {
  color: var(--color-ink);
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

.field__hint {
  color: var(--color-warning);
  font-size: var(--text-caption);
}

.field__error {
  color: var(--color-danger);
  font-size: var(--text-caption);
}

.input {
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

.input[readonly] {
  opacity: 0.7;
  cursor: not-allowed;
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

.button--danger {
  color: var(--color-danger);
  border-color: var(--color-danger);
}

.button--sm {
  padding: 4px 10px;
  font-size: var(--text-caption);
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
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

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(13, 17, 23, 0.6);
}

.modal {
  width: min(420px, calc(100% - 32px));
  padding: 20px;
  background: var(--color-surface);
  border: 1px solid var(--color-edge);
  border-radius: 8px;
}

.modal__title {
  margin: 0 0 8px;
  font-size: var(--text-section);
}

.modal__body {
  margin: 0 0 20px;
  color: var(--color-ink-muted);
  font-size: var(--text-body);
  line-height: 1.6;
}

.modal__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
