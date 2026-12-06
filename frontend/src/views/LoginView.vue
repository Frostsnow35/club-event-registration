<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { describeError, loginWithPassword } from '../api';
import { useAuth } from '../auth/useAuth';

const { login } = useAuth();
const router = useRouter();

const DEMO_ACCOUNTS = [
  { label: '系统管理员', username: 'sysadmin' },
  { label: '社团管理员', username: 'clubadmin' },
  { label: '学生', username: 'student01' },
] as const;

const username = ref('student01');
const password = ref(import.meta.env.VITE_SEED_PASSWORD ?? 'dev_only_password');
const error = ref('');
const busy = ref(false);

async function submit(name = username.value, secret = password.value): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const { token, role } = await loginWithPassword(name, secret);
    login(token, role, name);
    const redirect = router.currentRoute.value.query.redirect;
    const homeByRole: Record<typeof role, string> = {
      SYSTEM_ADMIN: '/admin/activities',
      CLUB_ADMIN: '/manage',
      STUDENT: '/activities',
    };
    const target = typeof redirect === 'string' ? redirect : homeByRole[role];
    await router.replace(target);
  } catch (cause) {
    error.value = describeError(cause, '登录失败');
  } finally {
    busy.value = false;
  }
}

function loginAs(name: string): void {
  username.value = name;
  void submit(name, password.value);
}
</script>

<template>
  <div class="login-view">
    <div class="login-view__panel">
      <p class="code login-view__eyebrow">CER / SIGN IN</p>
      <h1 class="login-view__title">校园社团活动中心</h1>
      <p class="login-view__hint">使用 API-002 登录换取 JWT，管理端点按角色放行。</p>
      <form class="login-view__form" @submit.prevent="submit()">
        <label class="login-view__label">
          用户名
          <input v-model="username" class="login-view__input" type="text" autocomplete="username">
        </label>
        <label class="login-view__label">
          密码
          <input v-model="password" class="login-view__input" type="password" autocomplete="current-password">
        </label>
        <button class="login-view__primary" type="submit" :disabled="busy">登录</button>
      </form>
      <p v-if="error" class="code login-view__error">{{ error }}</p>
      <div class="login-view__actions">
        <button
          v-for="account in DEMO_ACCOUNTS"
          :key="account.username"
          type="button"
          class="login-view__button"
          @click="loginAs(account.username)"
        >
          以{{ account.label }}登录
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-view {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 24px;
  background: var(--color-canvas);
}

.login-view__panel {
  width: min(420px, 100%);
  padding: 32px;
  background: var(--color-surface);
  border: 1px solid var(--color-edge);
  border-radius: 8px;
}

.login-view__eyebrow {
  margin: 0 0 12px;
  color: var(--color-ink-faint);
  font-size: var(--text-caption);
}

.login-view__title {
  margin: 0 0 12px;
  font-size: var(--text-hero);
  line-height: 1.1;
}

.login-view__hint {
  margin: 0 0 24px;
  color: var(--color-ink-muted);
  font-size: var(--text-body);
}

.login-view__form {
  display: grid;
  gap: 12px;
  margin-bottom: 16px;
}

.login-view__label {
  display: grid;
  gap: 6px;
  color: var(--color-ink-muted);
  font-size: var(--text-caption);
}

.login-view__input {
  padding: 8px 10px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
}

.login-view__primary {
  padding: 10px 14px;
  border: 1px solid var(--color-accent);
  border-radius: 6px;
  background: var(--color-accent);
  color: var(--color-surface);
  cursor: pointer;
}

.login-view__primary:disabled {
  opacity: 0.6;
  cursor: wait;
}

.login-view__error {
  margin: 0 0 16px;
  color: var(--color-danger, #b42318);
  word-break: break-all;
}

.login-view__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.login-view__button {
  padding: 10px 14px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: transparent;
  color: var(--color-ink);
  font-size: var(--text-body);
  cursor: pointer;
}

.login-view__button:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
</style>
