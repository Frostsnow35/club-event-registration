import type Database from 'better-sqlite3';
import type { Role } from './jwt.js';

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: Role;
  student_no: string | null;
  created_at: string;
}

export interface CreateUserInput {
  username: string;
  passwordHash: string;
  role: Role;
  studentNo?: string;
}

export class DuplicateUsernameError extends Error {
  constructor(username: string) {
    super(`用户名已存在：${username}`);
    this.name = 'DuplicateUsernameError';
  }
}

const timestamp = (): string => new Date().toISOString().replace('T', ' ').slice(0, 19);

const isUniqueViolation = (cause: unknown): boolean => {
  if (!(cause instanceof Error)) {
    return false;
  }
  const code = (cause as { code?: string }).code;
  return code === 'SQLITE_CONSTRAINT_UNIQUE'
    || /UNIQUE constraint failed: TBL_USER\.username/.test(cause.message);
};

export class UserRepository {
  private readonly database: Database.Database;

  constructor(database: Database.Database) {
    this.database = database;
  }

  create(input: CreateUserInput, createdAt: string = timestamp()): UserRow {
    try {
      const result = this.database.prepare(`
        INSERT INTO TBL_USER (username, password_hash, role, student_no, created_at)
        VALUES (@username, @passwordHash, @role, @studentNo, @createdAt)
      `).run({
        username: input.username,
        passwordHash: input.passwordHash,
        role: input.role,
        studentNo: input.studentNo ?? null,
        createdAt,
      });
      const row = this.findById(Number(result.lastInsertRowid));
      if (!row) {
        throw new Error('用户写入后无法读回');
      }
      return row;
    } catch (cause) {
      if (isUniqueViolation(cause)) {
        throw new DuplicateUsernameError(input.username);
      }
      throw cause;
    }
  }

  findById(id: number): UserRow | undefined {
    return this.database.prepare('SELECT * FROM TBL_USER WHERE id = ?').get(id) as UserRow | undefined;
  }

  findByUsername(username: string): UserRow | undefined {
    return this.database.prepare('SELECT * FROM TBL_USER WHERE username = ?').get(username) as UserRow | undefined;
  }

  listByRole(role: Role): UserRow[] {
    return this.database.prepare('SELECT * FROM TBL_USER WHERE role = ? ORDER BY id').all(role) as UserRow[];
  }
}
