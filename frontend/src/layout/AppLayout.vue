<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import { menuForRole } from '../auth/permissions';
import { useAuth } from '../auth/useAuth';

const { state, logout } = useAuth();
const route = useRoute();
const router = useRouter();

const role = computed(() => state.value.role);
const username = computed(() => state.value.username);
const menuItems = computed(() => menuForRole(role.value));
const pageTitle = computed(() => (typeof route.meta.title === 'string' ? route.meta.title : ''));

function handleLogout(): void {
  logout();
  void router.replace({ name: 'login' });
}
</script>

<template>
  <div class="app-layout">
    <aside class="app-layout__sidebar">
      <div class="app-layout__brand">
        <span class="app-layout__brand-mark">&gt;_</span>
        <span class="app-layout__brand-name">CER</span>
      </div>
      <nav class="app-layout__menu" aria-label="主导航">
        <!-- 验收红线：菜单按角色用 v-for + menuForRole 条件渲染，无权限项不进数组、直接不渲染到 DOM；全站不使用 disabled 控制入口。 -->
        <RouterLink
          v-for="item in menuItems"
          :key="item.key"
          :to="item.path"
          class="app-layout__menu-item"
        >
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>

    <div class="app-layout__main">
      <header class="app-layout__topbar">
        <h1 class="app-layout__title">{{ pageTitle }}</h1>
        <div class="app-layout__account">
          <span class="app-layout__user">{{ username ?? '未登录' }}</span>
          <span v-if="role" class="code app-layout__role">{{ role }}</span>
          <button type="button" class="app-layout__logout" @click="handleLogout">退出</button>
        </div>
      </header>
      <main class="app-layout__content">
        <RouterView />
      </main>
    </div>
  </div>
</template>

<style scoped>
.app-layout {
  display: grid;
  grid-template-columns: 220px 1fr;
  min-height: 100vh;
  background: var(--color-canvas);
}

.app-layout__sidebar {
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 20px 12px;
  background: var(--color-surface);
  border-right: 1px solid var(--color-edge-muted);
}

.app-layout__brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
}

.app-layout__brand-mark {
  color: var(--color-success);
  font-family: var(--font-mono);
  font-weight: 700;
}

.app-layout__brand-name {
  font-family: var(--font-mono);
  font-weight: 700;
  letter-spacing: 0.12em;
}

.app-layout__menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.app-layout__menu-item {
  padding: 8px 12px;
  border-radius: 6px;
  color: var(--color-ink-muted);
  font-size: var(--text-body);
  text-decoration: none;
}

.app-layout__menu-item:hover {
  color: var(--color-ink);
  background: var(--color-surface-raised);
}

.app-layout__menu-item.router-link-active {
  color: var(--color-ink);
  background: var(--color-surface-raised);
}

.app-layout__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.app-layout__topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding: 14px 24px;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-edge-muted);
}

.app-layout__title {
  margin: 0;
  font-size: var(--text-page-title);
  line-height: 1.2;
}

.app-layout__account {
  display: flex;
  align-items: center;
  gap: 12px;
}

.app-layout__user {
  color: var(--color-ink-muted);
  font-size: var(--text-body);
}

.app-layout__role {
  color: var(--color-accent);
  font-size: var(--text-caption);
}

.app-layout__logout {
  padding: 6px 12px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: transparent;
  color: var(--color-ink-muted);
  font-size: var(--text-body);
  cursor: pointer;
}

.app-layout__logout:hover {
  color: var(--color-ink);
  border-color: var(--color-ink-muted);
}

.app-layout__content {
  flex: 1;
  padding: 24px;
}
</style>
