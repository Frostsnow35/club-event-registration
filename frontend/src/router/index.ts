import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import type { Role } from '../auth/types';
import { useAuth } from '../auth/useAuth';
import AppLayout from '../layout/AppLayout.vue';

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean;
    roles?: Role[];
    title?: string;
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
    meta: { public: true, title: '登录' },
  },
  {
    path: '/',
    component: AppLayout,
    children: [
      { path: '', redirect: { name: 'activities' } },
      { path: 'activities', name: 'activities', component: () => import('../views/ActivitiesView.vue'), meta: { roles: ['STUDENT', 'CLUB_ADMIN', 'SYSTEM_ADMIN'], title: '活动中心' } },
      { path: 'admin/activities', name: 'admin-activities', component: () => import('../views/AdminActivitiesView.vue'), meta: { roles: ['SYSTEM_ADMIN'], title: '全局活动' } },
      { path: 'my-registrations', name: 'my-registrations', component: () => import('../views/MyRegistrationsView.vue'), meta: { roles: ['STUDENT'], title: '我的报名' } },
      { path: 'manage', name: 'manage', component: () => import('../views/ActivityManageView.vue'), meta: { roles: ['CLUB_ADMIN'], title: '活动管理' } },
      { path: 'manage/roster', name: 'roster', component: () => import('../views/RosterView.vue'), meta: { roles: ['CLUB_ADMIN'], title: '名单管理' } },
      { path: 'clubs', name: 'clubs', component: () => import('../views/ClubManageView.vue'), meta: { roles: ['SYSTEM_ADMIN'], title: '社团管理' } },
      { path: 'audit', name: 'audit', component: () => import('../views/AuditLogView.vue'), meta: { roles: ['SYSTEM_ADMIN'], title: '审计日志' } },
    ],
  },
  { path: '/forbidden', name: 'forbidden', component: () => import('../views/ForbiddenView.vue'), meta: { public: true, title: '无权限' } },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('../views/NotFoundView.vue'), meta: { public: true, title: '页面不存在' } },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
});

router.beforeEach((to) => {
  const { state, isAuthenticated } = useAuth();
  if (to.meta.public) return true;
  if (!isAuthenticated.value) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }
  const allowed = to.meta.roles;
  const role = state.value.role;
  if (allowed && role && !allowed.includes(role)) {
    return { name: 'forbidden' };
  }
  return true;
});

export default router;
