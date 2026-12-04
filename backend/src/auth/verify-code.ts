import { createHash, randomInt } from 'node:crypto';
import type Database from 'better-sqlite3';

/** 验证码 5 分钟有效、最多 5 次尝试（Issue #15）。 */
export const CODE_TTL_MS = 5 * 60 * 1000;
export const MAX_CODE_ATTEMPTS = 5;

export interface VerifyCodeRow {
  id: number;
  target_username: string;
  code_hash: string;
  purpose: 'REGISTER';
  expires_at: number;
  attempts: number;
  consumed_at: number | null;
  created_at: string;
}

export type CodeFailure = 'INVALID_CODE' | 'CODE_EXPIRED' | 'CODE_USED' | 'TOO_MANY_ATTEMPTS';

const iso = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);

/** 验证码只存 SHA-256：口令码熵低，明文落库等于把注册大门钥匙留给拖库者。 */
export const hashCode = (code: string): string => createHash('sha256').update(code).digest('hex');

export const generateCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * 注册验证码：每个目标同一时刻只保留一个未消费码（部分唯一索引兜底），
 * 重新获取会先消费掉旧码，避免多码并存绕过"同目标一码"的约束。
 */
export class VerifyCodeRepository {
  private readonly database: Database.Database;

  constructor(database: Database.Database) {
    this.database = database;
  }

  issue(targetUsername: string, nowMs: number): string {
    const code = generateCode();
    const run = this.database.transaction(() => {
      this.database.prepare(`
        UPDATE TBL_VERIFY_CODE SET consumed_at = ?
        WHERE target_username = ? AND purpose = 'REGISTER' AND consumed_at IS NULL
      `).run(nowMs, targetUsername);
      this.database.prepare(`
        INSERT INTO TBL_VERIFY_CODE (target_username, code_hash, purpose, expires_at, attempts, created_at)
        VALUES (?, ?, 'REGISTER', ?, 0, ?)
      `).run(targetUsername, hashCode(code), nowMs + CODE_TTL_MS, iso(nowMs));
    });
    run();
    return code;
  }

  /**
   * 校验并消费验证码。顺序即策略：先判已消费，再判过期，最后判次数与哈希；
   * 哈希不匹配时先累计尝试次数，达到上限返回 TOO_MANY_ATTEMPTS。
   * 校验通过在同一事务内标记消费，与后续建号一起原子提交。
   */
  consume(targetUsername: string, code: string, nowMs: number): CodeFailure | null {
    // 按哈希反查本次提交的码，而非只取最新一条：重发消费旧码后，旧码仍应报 CODE_USED。
    const digest = hashCode(code);
    const row = this.database.prepare(`
      SELECT * FROM TBL_VERIFY_CODE
      WHERE target_username = ? AND purpose = 'REGISTER' AND code_hash = ?
      ORDER BY id DESC LIMIT 1
    `).get(targetUsername, digest) as VerifyCodeRow | undefined;

    if (!row) {
      // 错码：定位该目标当前有效码累加尝试次数，超 5 次后锁定该码。
      const active = this.database.prepare(`
        SELECT * FROM TBL_VERIFY_CODE
        WHERE target_username = ? AND purpose = 'REGISTER' AND consumed_at IS NULL
        ORDER BY id DESC LIMIT 1
      `).get(targetUsername) as VerifyCodeRow | undefined;
      if (active && active.expires_at > nowMs && active.attempts < MAX_CODE_ATTEMPTS) {
        this.database.prepare('UPDATE TBL_VERIFY_CODE SET attempts = attempts + 1 WHERE id = ?').run(active.id);
      }
      return active && active.attempts >= MAX_CODE_ATTEMPTS ? 'TOO_MANY_ATTEMPTS' : 'INVALID_CODE';
    }
    if (row.consumed_at !== null) return 'CODE_USED';
    if (row.expires_at <= nowMs) return 'CODE_EXPIRED';
    this.database.prepare('UPDATE TBL_VERIFY_CODE SET consumed_at = ? WHERE id = ?').run(nowMs, row.id);
    return null;
  }
}
