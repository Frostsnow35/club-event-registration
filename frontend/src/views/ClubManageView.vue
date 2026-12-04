<script setup lang="ts">
import { ref } from 'vue';
import { ApiError, createClub, type Club } from '../api';

const name = ref('');
const adminUsername = ref('');
const submitting = ref(false);

/**
 * 验收红线：表单顶部 Alert 必须直接展示后端返回的原始错误码（ApiError.code，即 reason_code），
 * 不能只提示“请求失败”。因此单独保存 `alertCode` 与 `alertMessage`，Alert 文案由二者拼装。
 */
const alertCode = ref('');
const alertMessage = ref('');
const createdClub = ref<Club | null>(null);
const fieldErrors = ref<{ name?: string; adminUsername?: string }>({});

function validate(): boolean {
  const errors: { name?: string; adminUsername?: string } = {};
  if (!name.value.trim()) errors.name = '请输入社团名称';
  if (!adminUsername.value.trim()) errors.adminUsername = '请输入管理员用户名';
  fieldErrors.value = errors;
  return Object.keys(errors).length === 0;
}

async function submit(): Promise<void> {
  if (!validate()) return;
  submitting.value = true;
  alertCode.value = '';
  alertMessage.value = '';
  createdClub.value = null;
  try {
    // API-003：创建社团并指派管理员，一次请求携带 name + adminUsername。
    createdClub.value = await createClub({
      name: name.value.trim(),
      adminUsername: adminUsername.value.trim(),
    });
    name.value = '';
    adminUsername.value = '';
  } catch (error) {
    if (error instanceof ApiError) {
      alertCode.value = error.code;
      alertMessage.value = error.message;
    } else {
      alertCode.value = 'REQUEST_FAILED';
      alertMessage.value = error instanceof Error ? error.message : '创建社团请求失败';
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <section class="page">
    <p class="eyebrow code">SYSTEM ADMIN</p>
    <h2 class="page-title">社团管理</h2>
    <p class="page-desc">创建社团并指派管理员（对接 API-003）。</p>

    <!-- 验收红线：Alert 展示后端原始错误码 + 信息，绝不只显示“请求失败”。 -->
    <div v-if="alertCode" class="alert" role="alert" data-testid="club-alert">
      <span class="alert__label">创建失败</span>
      <span class="alert__code code">{{ alertCode }}</span>
      <span v-if="alertMessage" class="alert__message">{{ alertMessage }}</span>
    </div>

    <form class="panel club-form" novalidate @submit.prevent="submit">
      <label class="field">
        <span class="field__label">社团名称</span>
        <input
          v-model="name"
          data-testid="club-name"
          class="input"
          type="text"
          placeholder="如：计算机协会"
          autocomplete="off"
        >
        <span v-if="fieldErrors.name" class="field__error" role="alert">{{ fieldErrors.name }}</span>
      </label>

      <label class="field">
        <span class="field__label">管理员用户名</span>
        <input
          v-model="adminUsername"
          data-testid="club-admin-username"
          class="input"
          type="text"
          placeholder="如：clubadmin01"
          autocomplete="off"
        >
        <span v-if="fieldErrors.adminUsername" class="field__error" role="alert">{{ fieldErrors.adminUsername }}</span>
      </label>

      <button class="button button--primary" data-testid="club-submit" type="submit" :disabled="submitting">
        {{ submitting ? '创建中…' : '创建社团' }}
      </button>
    </form>

    <div v-if="createdClub" class="panel club-result" data-testid="club-result">
      <p class="eyebrow code">CREATED</p>
      <dl class="club-result__grid">
        <div><dt>社团 ID</dt><dd class="code">{{ createdClub.id }}</dd></div>
        <div><dt>社团名称</dt><dd>{{ createdClub.name }}</dd></div>
        <div><dt>管理员用户 ID</dt><dd class="code">{{ createdClub.adminUserId }}</dd></div>
      </dl>
    </div>
  </section>
</template>

<style scoped>
.club-form {
  display: grid;
  gap: 16px;
  max-width: 420px;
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

.alert__label {
  font-weight: 600;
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

.field__error {
  color: var(--color-danger);
  font-size: var(--text-caption);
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

.club-result {
  margin-top: 20px;
  max-width: 420px;
}

.club-result__grid {
  margin: 0;
  display: grid;
  gap: 8px;
}

.club-result__grid div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.club-result__grid dt {
  color: var(--color-ink-muted);
  font-size: var(--text-caption);
}

.club-result__grid dd {
  margin: 0;
  font-size: var(--text-body);
}
</style>
