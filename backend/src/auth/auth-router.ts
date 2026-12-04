import { Router, type Response } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { hashPassword, verifyPassword } from './password.js';
import { signToken, type JwtConfig } from './jwt.js';
import { DuplicateUsernameError, UserRepository } from './user-repository.js';
import { CredentialRepository } from './credentials.js';
import { VerifyCodeRepository, type CodeFailure } from './verify-code.js';
import type { VerifyCodeMode } from './config.js';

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
  verifyCode: z.string().regex(/^\d{6}$/, '验证码须为 6 位数字'),
});

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

const codeTargetSchema = z.object({ username });

export interface AuthRouterOptions {
  database: Database.Database;
  jwt: JwtConfig;
  /** 生产环境默认关闭管理员自助注册，见 docs/08_API接口.md API-001。 */
  allowAdminSignup?: boolean;
  /** 验证码下发模式：console 在响应体回显 devCode，disabled 不回显。 */
  verifyCodeMode?: VerifyCodeMode;
  /** 测试注入时钟，单位毫秒；缺省取系统时间。 */
  nowMs?: () => number;
}

const fail = (response: Response, status: number, code: string, message: string) => response
  .status(status)
  .json({ error: { code, message } });

const firstIssue = (error: z.ZodError): string => error.issues[0]?.message ?? '请求参数无效';

const CODE_MESSAGES: Record<CodeFailure, string> = {
  INVALID_CODE: '验证码错误',
  CODE_EXPIRED: '验证码已过期',
  CODE_USED: '验证码已被使用',
  TOO_MANY_ATTEMPTS: '验证码尝试次数过多',
};

export function createAuthRouter({
  database,
  jwt,
  allowAdminSignup = false,
  verifyCodeMode = 'disabled',
  nowMs = () => Date.now(),
}: AuthRouterOptions) {
  const router = Router();
  const users = new UserRepository(database);
  const credentials = new CredentialRepository(database);
  const codes = new VerifyCodeRepository(database);

  // API-016 注册验证码下发；同一目标重发先消费旧码，始终只保留一个有效码。
  router.get('/verify-code', (request, response) => {
    const parsed = codeTargetSchema.safeParse(request.query);
    if (!parsed.success) {
      return fail(response, 400, 'INVALID_INPUT', 'username 参数缺失或格式非法');
    }
    const target = parsed.data.username.trim();
    if (!USERNAME.test(target) || target.length < 3 || target.length > 32) {
      return fail(response, 400, 'INVALID_INPUT', 'username 参数缺失或格式非法');
    }

    const code = codes.issue(target, nowMs());
    console.log(`[verify-code] target=${target} code=${code} purpose=REGISTER expiresInSeconds=300`);
    if (verifyCodeMode === 'console') {
      return response.json({ target, purpose: 'REGISTER', expiresInSeconds: 300, devCode: code });
    }
    return response.json({ target, purpose: 'REGISTER', expiresInSeconds: 300 });
  });

  router.post('/register', async (request, response) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(response, 400, 'INVALID_INPUT', firstIssue(parsed.error));
    }
    const { username: name, password: plain, role, studentNo, verifyCode } = parsed.data;
    if (!allowAdminSignup && role !== 'STUDENT') {
      return fail(response, 403, 'FORBIDDEN', '当前环境不允许自助注册管理员账号');
    }
    if (users.findByUsername(name)) {
      // 快速失败，避免为重复用户名白做一次 bcrypt 计算；并发下仍由唯一索引兜底。
      return fail(response, 400, 'DUPLICATE_USERNAME', '用户名已存在');
    }

    // 先验码：码在校验中即被标记消费，注册事务随后建号并写凭证，任一步失败整体回滚。
    const codeFailure = codes.consume(name, verifyCode, nowMs());
    if (codeFailure) {
      return fail(response, 400, codeFailure, CODE_MESSAGES[codeFailure]);
    }

    const passwordHash = await hashPassword(plain);
    try {
      const user = users.create({ username: name, role, studentNo });
      credentials.create(user.id, passwordHash, nowMs());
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
    if (!user) {
      // 用户不存在与密码错误返回同一错误码，避免用户名枚举。
      return fail(response, 401, 'INVALID_CREDENTIALS', '用户名或密码错误');
    }

    const credential = credentials.findByUserId(user.id);
    if (!credential) {
      return fail(response, 401, 'INVALID_CREDENTIALS', '用户名或密码错误');
    }
    const now = nowMs();
    if (credentials.isLocked(credential, now)) {
      return fail(response, 423, 'ACCOUNT_LOCKED', '登录失败次数过多，账号已锁定 15 分钟');
    }

    const matched = await verifyPassword(plain, credential.password_hash);
    if (!matched) {
      credentials.recordFailure(user.id, now);
      return fail(response, 401, 'INVALID_CREDENTIALS', '用户名或密码错误');
    }

    credentials.resetFailures(user.id, now);
    const token = signToken({ sub: user.id, username: user.username, role: user.role }, jwt);
    return response.json({ token, role: user.role, expiresIn: jwt.expiresInSeconds });
  });

  return router;
}
