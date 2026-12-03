<script setup lang="ts">
import { useRouter } from 'vue-router';
import type { Role } from '../auth/types';
import { useAuth } from '../auth/useAuth';

const { login } = useAuth();
const router = useRouter();

const DEMO_ACCOUNTS: Array<{ role: Role; username: string }> = [
  { role: 'SYSTEM_ADMIN', username: 'sysadmin' },
  { role: 'CLUB_ADMIN', username: 'clubadmin' },
  { role: 'STUDENT', username: 'student01' },
];

function loginAs(role: Role, username: string): void {
  // 骨架：真实登录应调用 POST /api/auth/login（API-002）换取 token 后回填。
  login('demo-token', role, username);
  const redirect = router.currentRoute.value.query.redirect;
  const target = typeof redirect === 'string' ? redirect : '/activities';
  void router.replace(target);
}
</script>

<template>
  <div class="login-view">
    <div class="login-view__panel">
      <p class="code login-view__eyebrow">CER / SIGN IN</p>
      <h1 class="login-view__title">校园社团活动中心</h1>
      <p class="login-view__hint">演示登录（骨架）：选择角色进入对应菜单与路由。</p>
      <div class="login-view__actions">
        <button
          v-for="account in DEMO_ACCOUNTS"
          :key="account.role"
          type="button"
          class="login-view__button"
          @click="loginAs(account.role, account.username)"
        >
          以 {{ account.role }} 登录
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
