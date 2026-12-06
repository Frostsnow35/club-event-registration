import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { Role } from './auth/jwt.js';
import { hashPassword } from './auth/password.js';
import { CredentialRepository } from './auth/credentials.js';
import { UserRepository } from './auth/user-repository.js';
import { initializeDatabase } from './db.js';

interface SeedAccount {
  username: string;
  role: Role;
  studentNo?: string;
}

/** 三种角色各一个本地演示账号；学号只用于本地演示，不含真实个人信息。 */
export const SEED_ACCOUNTS: readonly SeedAccount[] = [
  { username: 'sysadmin', role: 'SYS_ADMIN' },
  { username: 'clubadmin', role: 'CLUB_ADMIN' },
  { username: 'student01', role: 'STUDENT', studentNo: '2027010101' },
];

const databasePath = process.env.DATABASE_PATH ?? 'data/club-event-registration.db';
const seedPassword = process.env.SEED_PASSWORD ?? 'dev_only_password';

if (process.env.NODE_ENV === 'production' && !process.env.SEED_PASSWORD) {
  console.error('生产环境禁止使用默认种子密码，请先设置 SEED_PASSWORD');
  process.exit(1);
}

fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const database = new Database(databasePath);
initializeDatabase(database);

// 保留 Issue #5 的开发态身份（前端 VITE_DEV_USER_ID=1 依赖它）。
if (process.env.NODE_ENV !== 'production') {
  database.prepare(`
    INSERT OR IGNORE INTO TBL_USER (id, username, role, student_no, created_at)
    VALUES (1, 'dev-student', 'STUDENT', 'DEV0001', datetime('now'))
  `).run();
}

const users = new UserRepository(database);
const credentials = new CredentialRepository(database);
let created = 0;

for (const account of SEED_ACCOUNTS) {
  const existing = users.findByUsername(account.username);
  if (existing) {
    console.log(`skip existing account: ${account.username} (${account.role})`);
    continue;
  }
  const passwordHash = await hashPassword(seedPassword);
  const user = users.create({ username: account.username, role: account.role, studentNo: account.studentNo });
  // 身份与凭证分离：先建身份再写凭证，两步在单条连接上顺序执行。
  credentials.create(user.id, passwordHash, Date.now());
  created += 1;
  console.log(`seeded account: ${account.username} (${account.role})`);
}

// 社团管理员需要一个可管理的社团，否则 API-004 无法按登录身份派生 clubId。
const clubAdmin = users.findByUsername('clubadmin');
if (clubAdmin) {
  const existingClub = database.prepare('SELECT id FROM TBL_CLUB WHERE name = ?').get('演示社团');
  if (!existingClub) {
    database.prepare('INSERT INTO TBL_CLUB (name, admin_user_id, created_at) VALUES (?, ?, ?)')
      .run('演示社团', clubAdmin.id, Date.now());
  }
}

console.log(`database schema initialized at ${databasePath}; seeded ${created} account(s)`);
database.close();
