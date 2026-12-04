import type Database from 'better-sqlite3';
import type { RequestHandler, Response } from 'express';
import { readBearerToken, TokenError, verifyToken, type JwtConfig, type Role } from './jwt.js';
import { resolveAccess } from './policy.js';

export interface AuthorizerOptions {
  database: Database.Database;
  jwt: JwtConfig;
  /** 非生产环境额外接受开发态 `Bearer user-<id>`。 */
  allowDevelopmentAuth: boolean;
  /** 内部骨架路由（/registrations）仅在非生产开放。 */
  allowDevelopmentSkeleton: boolean;
}

export interface Identity {
  id: number;
  role: Role;
}

interface IdentityRow {
  id: number;
  role: Role;
}

const fail = (response: Response, status: number, code: string, message: string) => response
  .status(status)
  .json({ error: { code, message } });

const developmentIdentity = (database: Database.Database, token: string): Identity | null => {
  const matched = /^user-(\d+)$/.exec(token);
  if (!matched) return null;
  const row = database.prepare('SELECT id, role FROM TBL_USER WHERE id = ?')
    .get(Number(matched[1])) as IdentityRow | undefined;
  return row ? { id: row.id, role: row.role } : null;
};

/**
 * 统一鉴权与授权入口（Issue #13 / AC-012）：
 * 1. 未声明的端点直接 404，实现“默认拒绝”；
 * 2. 公开端点放行；
 * 3. 其余端点解析 JWT（非生产兼容开发态令牌），校验角色，失败 401/403；
 * 4. 通过后把身份写入 `response.locals.auth`，供端点做本人/社团归属校验。
 */
export function createAuthorizer({ database, jwt, allowDevelopmentAuth, allowDevelopmentSkeleton }: AuthorizerOptions): RequestHandler {
  return (request, response, next) => {
    const access = resolveAccess(request.method, request.path);
    if (!access) {
      return fail(response, 404, 'NOT_FOUND', '资源不存在');
    }
    if (access.kind === 'development-only') {
      if (!allowDevelopmentSkeleton) {
        return fail(response, 404, 'NOT_FOUND', '资源不存在');
      }
      return next();
    }
    if (access.kind === 'public') {
      return next();
    }

    const token = readBearerToken(request.get('authorization'));
    if (!token) {
      return fail(response, 401, 'UNAUTHENTICATED', '未提供有效的访问令牌');
    }

    let identity: Identity | null = null;
    try {
      const claims = verifyToken(token, jwt.secret);
      identity = { id: claims.sub, role: claims.role };
    } catch (cause) {
      if (!(cause instanceof TokenError)) throw cause;
      if (cause.code === 'EXPIRED') {
        return fail(response, 401, 'UNAUTHENTICATED', '访问令牌已过期');
      }
      if (allowDevelopmentAuth) {
        identity = developmentIdentity(database, token);
      }
      if (!identity) {
        return fail(response, 401, 'UNAUTHENTICATED', '访问令牌无效');
      }
    }

    if (!access.roles.includes(identity.role)) {
      return fail(response, 403, 'FORBIDDEN', '当前角色无权访问该资源');
    }

    response.locals.auth = identity;
    next();
  };
}
