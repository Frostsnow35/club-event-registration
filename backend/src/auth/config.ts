import type { JwtConfig } from './jwt.js';

export const MIN_SECRET_LENGTH = 32;

/** 仅用于本地开发与测试；生产环境必须显式配置 JWT_SECRET。 */
export const DEV_FALLBACK_SECRET = 'dev-only-insecure-jwt-secret-change-me';

const PLACEHOLDER_SECRETS = new Set([
  'replace_with_local_random_value',
  'replace_with_your_own_random_secret_32chars',
  DEV_FALLBACK_SECRET,
]);

const DEFAULT_EXPIRES_IN = 3600;

/**
 * 解析 JWT 配置并在启动期失败关闭：
 * - 生产环境缺 secret、或用示例值、或长度不足 32 字符，直接抛错不让服务起来；
 * - 非生产环境允许使用开发默认值，方便 `npm run dev` 直接跑通。
 */
export function resolveJwtConfig(env: NodeJS.ProcessEnv = process.env): JwtConfig {
  const expiresInSeconds = Number(env.JWT_EXPIRES_IN ?? DEFAULT_EXPIRES_IN);
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0) {
    throw new Error('JWT_EXPIRES_IN 必须为正整数秒');
  }

  const production = env.NODE_ENV === 'production';
  const secret = env.JWT_SECRET?.trim();
  if (!secret) {
    if (production) {
      throw new Error('生产环境必须配置 JWT_SECRET（至少 32 字符）');
    }
    return { secret: DEV_FALLBACK_SECRET, expiresInSeconds };
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET 长度至少 ${MIN_SECRET_LENGTH} 字符`);
  }
  if (production && PLACEHOLDER_SECRETS.has(secret)) {
    throw new Error('生产环境不得使用示例或开发默认的 JWT_SECRET');
  }
  return { secret, expiresInSeconds };
}

/** 生产环境默认禁止自助注册管理员账号；本地演示可用 ALLOW_ADMIN_SIGNUP=true 放开。 */
export function resolveAdminSignup(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.ALLOW_ADMIN_SIGNUP === 'true') {
    return true;
  }
  if (env.ALLOW_ADMIN_SIGNUP === 'false') {
    return false;
  }
  return env.NODE_ENV !== 'production';
}

export type VerifyCodeMode = 'console' | 'disabled';

/**
 * 注册验证码下发模式（Issue #15 / API-016）：
 * - `console`：开发与测试用，验证码经控制台与响应体 devCode 返回，不接外部短信服务；
 * - 未配置：生产一律不回显验证码，只写库，外部下发通道由部署方接入；
 * - 传 `disabled` 等其他值：显式拒绝启动，避免拼错配置静默降级。
 */
export function resolveVerifyCodeMode(env: NodeJS.ProcessEnv = process.env): VerifyCodeMode {
  const mode = env.DEV_VERIFY_CODE_MODE;
  if (mode === 'console') return 'console';
  if (mode === 'disabled') return 'disabled';
  if (mode !== undefined && mode !== '') {
    throw new Error('DEV_VERIFY_CODE_MODE 只允许 console 或 disabled');
  }
  // 未配置时默认：开发回显，生产不回显（外部下发通道由部署方接入）。
  return env.NODE_ENV === 'production' ? 'disabled' : 'console';
}
