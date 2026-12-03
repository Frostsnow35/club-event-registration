import bcrypt from 'bcryptjs';

/** bcrypt cost 固定为 12：与 docs/04_测试与安全.md 第 5 节一致。 */
export const BCRYPT_COST = 12;

/** `$2a$` / `$2b$` / `$2y$` 三种版本前缀的 60 字符 bcrypt 摘要。 */
export const BCRYPT_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export function hashPassword(plain: string, cost: number = BCRYPT_COST): Promise<string> {
  return bcrypt.hash(plain, cost);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function isBcryptHash(value: string): boolean {
  return BCRYPT_PATTERN.test(value);
}
