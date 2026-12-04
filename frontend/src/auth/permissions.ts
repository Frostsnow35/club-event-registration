import type { Role } from './types';

export interface MenuEntry {
  key: string;
  label: string;
  path: string;
  roles: Role[];
}

/**
 * 菜单入口按角色声明。无权限项不进入 `menuForRole` 的返回结果，
 * 因此在模板中永远不会被渲染到 DOM（不使用 disabled 占位）。
 */
export const MENU: MenuEntry[] = [
  { key: 'activities', label: '活动中心', path: '/activities', roles: ['STUDENT', 'CLUB_ADMIN', 'SYSTEM_ADMIN'] },
  { key: 'admin-activities', label: '全局活动', path: '/admin/activities', roles: ['SYSTEM_ADMIN'] },
  { key: 'my-registrations', label: '我的报名', path: '/my-registrations', roles: ['STUDENT'] },
  { key: 'manage', label: '活动管理', path: '/manage', roles: ['CLUB_ADMIN'] },
  { key: 'roster', label: '名单管理', path: '/manage/roster', roles: ['CLUB_ADMIN'] },
  { key: 'clubs', label: '社团管理', path: '/clubs', roles: ['SYSTEM_ADMIN'] },
  { key: 'audit', label: '审计日志', path: '/audit', roles: ['SYSTEM_ADMIN'] },
];

export function canAccess(role: Role | null, allowed: Role[]): boolean {
  return role !== null && allowed.includes(role);
}

export function menuForRole(role: Role | null): MenuEntry[] {
  return MENU.filter((entry) => canAccess(role, entry.roles));
}
