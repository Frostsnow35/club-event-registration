import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { readBearerToken, signToken, TokenError, verifyToken } from '../src/auth/jwt.js';

const SECRET = 'unit-test-secret-unit-test-secret';
const config = { secret: SECRET, expiresInSeconds: 3600 };
const claims = { sub: 7, username: 'student01', role: 'STUDENT' } as const;

const captured = (action: () => unknown): TokenError => {
  try {
    action();
  } catch (cause) {
    if (cause instanceof TokenError) {
      return cause;
    }
    throw cause;
  }
  throw new Error('预期抛出 TokenError，但调用成功返回');
};

const segments = (token: string) => token.split('.');

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

describe('JWT 签发与校验', () => {
  it('签发后可解出同一份 claims，且 exp = iat + expiresIn', () => {
    const token = signToken(claims, config, 1_800_000_000);
    const decoded = verifyToken(token, SECRET, 1_800_000_100);

    expect(decoded).toEqual({ ...claims, iat: 1_800_000_000, exp: 1_800_003_600 });
  });

  it('到期瞬间即视为过期', () => {
    const token = signToken(claims, config, 1_800_000_000);
    const error = captured(() => verifyToken(token, SECRET, 1_800_003_600));

    expect(error.code).toBe('EXPIRED');
  });

  it('篡改载荷后签名校验失败', () => {
    const [head, , signature] = segments(signToken(claims, config, 1_800_000_000));
    const forged = `${head}.${b64({ ...claims, role: 'SYS_ADMIN', iat: 1_800_000_000, exp: 1_800_003_600 })}.${signature}`;

    expect(captured(() => verifyToken(forged, SECRET, 1_800_000_100)).code).toBe('INVALID_SIGNATURE');
  });

  it('拒绝 alg=none 的无签名令牌', () => {
    const forged = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...claims, iat: 1_800_000_000, exp: 1_800_003_600 })}.`;

    expect(captured(() => verifyToken(forged, SECRET, 1_800_000_100)).code).toBe('UNSUPPORTED_ALG');
  });

  it('换用其他密钥无法通过校验', () => {
    const token = signToken(claims, config, 1_800_000_000);

    expect(captured(() => verifyToken(token, `${SECRET}-other`, 1_800_000_100)).code).toBe('INVALID_SIGNATURE');
  });

  it('段数不足或载荷不是 JSON 时判为格式非法', () => {
    expect(captured(() => verifyToken('abc.def', SECRET)).code).toBe('MALFORMED');
    expect(captured(() => verifyToken('abc.def.ghi', SECRET)).code).toBe('MALFORMED');
  });

  it('签名正确但载荷字段类型不符时判为格式非法', () => {
    const head = b64({ alg: 'HS256', typ: 'JWT' });
    const body = b64({ sub: '7', username: 'student01', role: 'STUDENT', iat: 1, exp: 9_999_999_999 });
    const signature = createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url');

    expect(captured(() => verifyToken(`${head}.${body}.${signature}`, SECRET, 2)).code).toBe('MALFORMED');
  });
});

describe('Bearer 头解析', () => {
  it('只接受 Bearer 方案，大小写与多余空白不敏感', () => {
    expect(readBearerToken(undefined)).toBeNull();
    expect(readBearerToken('')).toBeNull();
    expect(readBearerToken('Basic abc')).toBeNull();
    expect(readBearerToken('Bearer   token-value  ')).toBe('token-value');
    expect(readBearerToken('bearer token-value')).toBe('token-value');
  });
});
