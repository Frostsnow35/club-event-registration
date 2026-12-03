import { Router, type Response } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { hashPassword, verifyPassword } from './password.js';
import { signToken, type JwtConfig } from './jwt.js';
import { DuplicateUsernameError, UserRepository } from './user-repository.js';

const USERNAME = /^[A-Za-z0-9_]+$/;
const MAX_PASSWORD_BYTES = 72;

const username = z.string().trim().min(3, '用户名至少 3 个字符').max(32).regex(USERNAME, '用户名仅允许字母、数字与下划线');
const password = z.string().min(8, '密码至少 8 个字符')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES, '密码不得超过 72 字节');

const registerSchema = z.object({
  username,
  password,
  role: z.enum(['STUDENT', 'CLUB_ADMIN', 'SYS_ADMIN']),
  studentNo: z.string().regex(/^\d{6,20}$/, '学号须为 6-20 位数字').optional(),
});

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export interface AuthRouterOptions {
  database: Database.Database;
  jwt: JwtConfig;
  /** 生产环境默认关闭管理员自助注册，见 docs/08_API接口.md API-001。 */
  allowAdminSignup?: boolean;
}

const fail = (response: Response, status: number, code: string, message: string) => response
  .status(status)
  .json({ error: { code, message } });

const firstIssue = (error: z.ZodError): string => error.issues[0]?.message ?? '请求参数无效';

export function createAuthRouter({ database, jwt, allowAdminSignup = false }: AuthRouterOptions) {
  const router = Router();
  const users = new UserRepository(database);

  router.post('/register', async (request, response) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(response, 400, 'INVALID_INPUT', firstIssue(parsed.error));
    }
    const { username: name, password: plain, role, studentNo } = parsed.data;
    if (!allowAdminSignup && role !== 'STUDENT') {
      return fail(response, 403, 'FORBIDDEN', '当前环境不允许自助注册管理员账号');
    }
    if (users.findByUsername(name)) {
      // 快速失败，避免为重复用户名白做一次 bcrypt 计算；并发下仍由唯一索引兜底。
      return fail(response, 400, 'DUPLICATE_USERNAME', '用户名已存在');
    }

    const passwordHash = await hashPassword(plain);
    try {
      const user = users.create({ username: name, passwordHash, role, studentNo });
      return response.status(201).json({ id: user.id, username: user.username, role: user.role });
    } catch (cause) {
      if (cause instanceof DuplicateUsernameError) {
        return fail(response, 400, 'DUPLICATE_USERNAME', '用户名已存在');
      }
      throw cause;
    }
  });

  router.post('/login', async (request, response) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(response, 400, 'INVALID_INPUT', '用户名与密码不能为空');
    }
    const { username: name, password: plain } = parsed.data;

    const user = users.findByUsername(name);
    const matched = user ? await verifyPassword(plain, user.password_hash) : false;
    if (!user || !matched) {
      // 用户不存在与密码错误返回同一错误码，避免用户名枚举。
      return fail(response, 401, 'INVALID_CREDENTIALS', '用户名或密码错误');
    }

    const token = signToken({ sub: user.id, username: user.username, role: user.role }, jwt);
    return response.json({ token, role: user.role, expiresIn: jwt.expiresInSeconds });
  });

  return router;
}
