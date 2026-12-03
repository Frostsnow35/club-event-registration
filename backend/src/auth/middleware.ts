import type { RequestHandler, Response } from 'express';
import { readBearerToken, verifyToken, TokenError } from './jwt.js';

const unauthorized = (response: Response, message = '未提供有效的访问令牌') => response
  .status(401)
  .json({ error: { code: 'UNAUTHENTICATED', message } });

/**
 * #8 只提供“令牌是否有效”的鉴权中间件：
 * 有效则把 claims 放到 `response.locals.auth`，无效一律 401。
 * 角色判定、本人校验与默认拒绝策略由 #13 在此之上扩展，不在此处实现。
 */
export function createAuthenticate(secret: string): RequestHandler {
  return (request, response, next) => {
    const token = readBearerToken(request.get('authorization'));
    if (!token) {
      return unauthorized(response);
    }
    try {
      const claims = verifyToken(token, secret);
      response.locals.auth = claims;
    } catch (cause) {
      if (cause instanceof TokenError) {
        return unauthorized(response, cause.code === 'EXPIRED' ? '访问令牌已过期' : '访问令牌无效');
      }
      throw cause;
    }
    next();
  };
}
