import type { Role } from './jwt.js';

export type Access =
  | { kind: 'public' }
  | { kind: 'roles'; roles: Role[] }
  | { kind: 'development-only' };

export interface PolicyRule {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  pattern: RegExp;
  access: Access;
  summary: string;
}

const roles = (...list: Role[]): Access => ({ kind: 'roles', roles: list });

/**
 * 端点权限矩阵（Issue #13 / AC-012）。
 * 未在此表出现的 `/api/**` 一律视为未声明端点，由 authorize 统一返回 404（默认拒绝）。
 * 路径相对于 `/api` 挂载点，例如 `/activities/1/publish`。
 */
export const POLICY_RULES: readonly PolicyRule[] = [
  { method: 'POST', pattern: /^\/auth\/(register|login)$/, access: { kind: 'public' }, summary: '注册与登录' },
  { method: 'GET', pattern: /^\/auth\/verify-code$/, access: { kind: 'public' }, summary: '获取注册验证码（注册前，未登录）' },

  { method: 'POST', pattern: /^\/clubs$/, access: roles('SYS_ADMIN'), summary: '创建社团并指派管理员' },

  { method: 'GET', pattern: /^\/activities$/, access: { kind: 'public' }, summary: '活动列表' },
  { method: 'GET', pattern: /^\/activities\/\d+$/, access: { kind: 'public' }, summary: '活动详情' },
  { method: 'POST', pattern: /^\/activities$/, access: roles('CLUB_ADMIN'), summary: '创建活动草稿' },
  { method: 'PATCH', pattern: /^\/activities\/\d+$/, access: roles('CLUB_ADMIN'), summary: '编辑活动' },
  { method: 'POST', pattern: /^\/activities\/\d+\/publish$/, access: roles('CLUB_ADMIN'), summary: '发布活动' },
  { method: 'DELETE', pattern: /^\/activities\/\d+$/, access: roles('CLUB_ADMIN'), summary: '删除活动' },
  { method: 'POST', pattern: /^\/activities\/\d+\/cancel$/, access: roles('CLUB_ADMIN', 'SYS_ADMIN'), summary: '取消活动' },
  { method: 'GET', pattern: /^\/activities\/\d+\/roster$/, access: roles('CLUB_ADMIN', 'SYS_ADMIN'), summary: '名单导出' },
  { method: 'GET', pattern: /^\/activities\/\d+\/waitlist$/, access: roles('CLUB_ADMIN', 'SYS_ADMIN'), summary: '候补队列' },
  { method: 'GET', pattern: /^\/audit-logs$/, access: roles('SYS_ADMIN', 'CLUB_ADMIN'), summary: '审计日志查询（学生 403）' },

  { method: 'POST', pattern: /^\/activities\/\d+\/registrations$/, access: roles('STUDENT'), summary: '报名' },
  { method: 'GET', pattern: /^\/registrations\/mine$/, access: roles('STUDENT'), summary: '查询本人报名与递补状态' },
  { method: 'DELETE', pattern: /^\/registrations\/\d+$/, access: roles('STUDENT'), summary: '退报（本人校验由端点负责）' },

  { method: 'POST', pattern: /^\/registrations$/, access: { kind: 'development-only' }, summary: '内部骨架写入（仅非生产）' },
  { method: 'GET', pattern: /^\/registrations\/\d+$/, access: { kind: 'development-only' }, summary: '内部骨架查询（仅非生产）' },
  { method: 'PATCH', pattern: /^\/registrations\/\d+$/, access: { kind: 'development-only' }, summary: '内部骨架修改（仅非生产）' },
];

/** 命中返回访问策略，未命中返回 null（调用方按默认拒绝处理）。 */
export function resolveAccess(method: string, path: string): Access | null {
  const normalizedMethod = method.toUpperCase();
  for (const rule of POLICY_RULES) {
    if (rule.method === normalizedMethod && rule.pattern.test(path)) {
      return rule.access;
    }
  }
  return null;
}

/** 供文档与测试枚举当前全部已声明端点。 */
export function listDeclaredEndpoints(): string[] {
  return POLICY_RULES.map((rule) => `${rule.method} /api${rule.pattern.source.replace(/\\\//g, '/').replace(/\^|\$/g, '').replace(/\\d\+/g, ':id')}`);
}
