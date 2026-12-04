import type Database from 'better-sqlite3';

/** 连续登录失败达到该次数即锁定（Issue #15）。 */
export const MAX_FAILED_ATTEMPTS = 5;
/** 锁定时长 15 分钟（Issue #15）。 */
export const LOCK_DURATION_MS = 15 * 60 * 1000;

export interface CredentialRow {
  user_id: number;
  password_hash: string;
  algorithm: string;
  failed_attempts: number;
  locked_until: number | null;
  updated_at: string;
}

const iso = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);

/**
 * TBL_CREDENTIAL 访问层：身份与凭证分离后的唯一凭证来源。
 * 锁定判定统一走 isLocked，登录成功调用 resetFailures 清零。
 */
export class CredentialRepository {
  private readonly database: Database.Database;

  constructor(database: Database.Database) {
    this.database = database;
  }

  findByUserId(userId: number): CredentialRow | undefined {
    return this.database.prepare('SELECT * FROM TBL_CREDENTIAL WHERE user_id = ?').get(userId) as CredentialRow | undefined;
  }

  create(userId: number, passwordHash: string, nowMs: number): void {
    this.database.prepare(`
      INSERT INTO TBL_CREDENTIAL (user_id, password_hash, algorithm, failed_attempts, updated_at)
      VALUES (?, ?, 'bcrypt', 0, ?)
    `).run(userId, passwordHash, iso(nowMs));
  }

  isLocked(row: CredentialRow, nowMs: number): boolean {
    return row.locked_until !== null && row.locked_until > nowMs;
  }

  /** 记录一次失败：累计次数，第 5 次触发 15 分钟锁定。 */
  recordFailure(userId: number, nowMs: number): void {
    const row = this.findByUserId(userId);
    if (!row) return;
    const attempts = row.failed_attempts + 1;
    const lockedUntil = attempts >= MAX_FAILED_ATTEMPTS ? nowMs + LOCK_DURATION_MS : null;
    this.database.prepare(`
      UPDATE TBL_CREDENTIAL
      SET failed_attempts = ?, locked_until = ?, updated_at = ?
      WHERE user_id = ?
    `).run(attempts, lockedUntil, iso(nowMs), userId);
  }

  resetFailures(userId: number, nowMs: number): void {
    this.database.prepare(`
      UPDATE TBL_CREDENTIAL
      SET failed_attempts = 0, locked_until = NULL, updated_at = ?
      WHERE user_id = ?
    `).run(iso(nowMs), userId);
  }
}
