import { createHmac, timingSafeEqual } from 'node:crypto';

export type Role = 'STUDENT' | 'CLUB_ADMIN' | 'SYS_ADMIN';

export const ROLES: readonly Role[] = ['STUDENT', 'CLUB_ADMIN', 'SYS_ADMIN'];

export interface JwtConfig {
  secret: string;
  expiresInSeconds: number;
}

export interface TokenClaims {
  sub: number;
  username: string;
  role: Role;
  iat: number;
  exp: number;
}

export type TokenErrorCode = 'MALFORMED' | 'UNSUPPORTED_ALG' | 'INVALID_SIGNATURE' | 'EXPIRED';

export class TokenError extends Error {
  readonly code: TokenErrorCode;

  constructor(code: TokenErrorCode, message: string) {
    super(message);
    this.name = 'TokenError';
    this.code = code;
  }
}

const HEADER = { alg: 'HS256', typ: 'JWT' };
const SEGMENT_COUNT = 3;

const encodeSegment = (value: unknown): string => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

const signSegment = (data: string, secret: string): Buffer => createHmac('sha256', secret).update(data).digest();

const decodeSegment = (segment: string): unknown => {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
  } catch {
    throw new TokenError('MALFORMED', '令牌格式非法');
  }
};

const seconds = (): number => Math.floor(Date.now() / 1000);

/**
 * 签发 HS256 JWT。算法与密钥由本地实现，不引入第三方 JWT 库：
 * 只支持 HS256，签发与校验共用同一份 payload 校验，避免 alg 混淆。
 */
export function signToken(
  claims: Pick<TokenClaims, 'sub' | 'username' | 'role'>,
  config: JwtConfig,
  issuedAt: number = seconds(),
): string {
  const payload: TokenClaims = {
    sub: claims.sub,
    username: claims.username,
    role: claims.role,
    iat: issuedAt,
    exp: issuedAt + config.expiresInSeconds,
  };
  const head = encodeSegment(HEADER);
  const body = encodeSegment(payload);
  const signature = signSegment(`${head}.${body}`, config.secret).toString('base64url');
  return `${head}.${body}.${signature}`;
}

/**
 * 校验签名、算法、过期时间与载荷类型，任一不满足即抛 TokenError。
 * `now` 可注入，便于测试过期边界。
 */
export function verifyToken(token: string, secret: string, now: number = seconds()): TokenClaims {
  const segments = token.split('.');
  if (segments.length !== SEGMENT_COUNT) {
    throw new TokenError('MALFORMED', '令牌格式非法');
  }
  const [head, body, signature] = segments;

  const header = decodeSegment(head);
  if (typeof header !== 'object' || header === null || (header as { alg?: unknown }).alg !== 'HS256') {
    throw new TokenError('UNSUPPORTED_ALG', '不支持的令牌算法');
  }

  const expected = signSegment(`${head}.${body}`, secret);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new TokenError('INVALID_SIGNATURE', '令牌签名无效');
  }

  const payload = decodeSegment(body);
  if (typeof payload !== 'object' || payload === null) {
    throw new TokenError('MALFORMED', '令牌载荷非法');
  }
  const claims = payload as Partial<TokenClaims>;
  if (
    typeof claims.sub !== 'number'
    || typeof claims.username !== 'string'
    || !ROLES.includes(claims.role as Role)
    || typeof claims.iat !== 'number'
    || typeof claims.exp !== 'number'
  ) {
    throw new TokenError('MALFORMED', '令牌载荷非法');
  }
  if (now >= claims.exp) {
    throw new TokenError('EXPIRED', '令牌已过期');
  }
  return {
    sub: claims.sub,
    username: claims.username,
    role: claims.role as Role,
    iat: claims.iat,
    exp: claims.exp,
  };
}

/** 从 `Authorization: Bearer <token>` 中取令牌；缺失或格式不符返回 null。 */
export function readBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null;
  }
  const matched = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return matched?.[1] ?? null;
}
