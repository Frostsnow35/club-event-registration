import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { initializeDatabase } from './db.js';

const databasePath = process.env.DATABASE_PATH ?? 'data/club-event-registration.db';
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const database = new Database(databasePath);
initializeDatabase(database);
if (process.env.NODE_ENV !== 'production') {
  database.prepare(`
    INSERT OR IGNORE INTO TBL_USER (id, username, password_hash, role, student_no, created_at)
    VALUES (1, 'dev-student', 'not-a-login-password', 'STUDENT', 'DEV0001', datetime('now'))
  `).run();
}
console.log('database schema initialized');
database.close();