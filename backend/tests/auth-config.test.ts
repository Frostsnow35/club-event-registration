import { describe, expect, it } from 'vitest';
import { DEV_FALLBACK_SECRET, MIN_SECRET_LENGTH, resolveAdminSignup, resolveJwtConfig } from '../src/auth/config.js';

const longSecret = 'a'.repeat(MIN_SECRET_LENGTH);

describe('JWT 配置解析', () => {
  it('开发环境缺省时使用开发密钥，保持 npm run dev 可用', () => {
    expect(resolveJwtConfig({ NODE_ENV: 'development' })).toEqual({
      secret: DEV_FALLBACK_SECRET,
      expiresInSeconds: 3600,
    });
  });

  it('控制有效期并拒绝非法值', () => {
    expect(resolveJwtConfig({ NODE_ENV: 'development', JWT_EXPIRES_IN: '600' }).expiresInSeconds).toBe(600);
    expect(() => resolveJwtConfig({ NODE_ENV: 'development', JWT_EXPIRES_IN: '0' })).toThrow(/JWT_EXPIRES_IN/);
    expect(() => resolveJwtConfig({ NODE_ENV: 'development', JWT_EXPIRES_IN: 'abc' })).toThrow(/JWT_EXPIRES_IN/);
  });

  it('生产环境缺密钥、密钥过短或仍是示例值时直接启动失败', () => {
    expect(() => resolveJwtConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() => resolveJwtConfig({ NODE_ENV: 'production', JWT_SECRET: 'short-secret' })).toThrow(/32/);
    expect(() => resolveJwtConfig({
      NODE_ENV: 'production',
      JWT_SECRET: 'replace_with_your_own_random_secret_32chars',
    })).toThrow(/示例/);
  });

  it('生产环境使用本地随机密钥时通过', () => {
    expect(resolveJwtConfig({ NODE_ENV: 'production', JWT_SECRET: longSecret })).toEqual({
      secret: longSecret,
      expiresInSeconds: 3600,
    });
  });
});

describe('管理员自助注册开关', () => {
  it('非生产默认放开，生产默认关闭，显式配置优先', () => {
    expect(resolveAdminSignup({ NODE_ENV: 'development' })).toBe(true);
    expect(resolveAdminSignup({ NODE_ENV: 'production' })).toBe(false);
    expect(resolveAdminSignup({ NODE_ENV: 'production', ALLOW_ADMIN_SIGNUP: 'true' })).toBe(true);
    expect(resolveAdminSignup({ NODE_ENV: 'development', ALLOW_ADMIN_SIGNUP: 'false' })).toBe(false);
  });
});
