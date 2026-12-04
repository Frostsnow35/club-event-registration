import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { DatabaseMigrationError, initializeDatabase, MAX_SAFE_WAITLIST_SEQ } from '../src/db.js';

function createLegacyDatabase(): Database.Database {
  const database = new Database(':memory:');
  database.exec(`
    CREATE TABLE TBL_REGISTRATION (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      activity_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      waitlist_seq,
      reason_code TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  return database;
}

describe('waitlist sequence migration and constraints', () => {
  it('rejects duplicate historical sequences before creating the unique index', () => {
    const database = createLegacyDatabase();
    database.prepare(`
      INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
      VALUES (1, 1, 'WAITLIST_LEFT', 2, 'WAITLISTED', '2026-12-01 09:00:00', '2026-12-01 09:00:00'),
             (1, 2, 'WAITLISTED', 2, 'WAITLISTED', '2026-12-01 09:01:00', '2026-12-01 09:01:00')
    `).run();

    expect(() => initializeDatabase(database)).toThrowError(DatabaseMigrationError);
    expect(() => initializeDatabase(database)).toThrow(/重复的 waitlist_seq.*activityId=1.*waitlistSeq=2/);
    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION').get()).toEqual({ count: 2 });
    expect(database.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_registration_activity_waitlist_seq'").get()).toBeUndefined();
    database.close();
  });

  it('keeps historical sequences when assigning the next waitlist number', () => {
    const database = new Database(':memory:');
    initializeDatabase(database);
    database.prepare("INSERT INTO TBL_USER (id, username, password_hash, role, created_at) VALUES (1, 'club-admin', 'hash', 'CLUB_ADMIN', '2026-12-01 08:00:00')").run();
    database.prepare("INSERT INTO TBL_USER (id, username, password_hash, role, created_at) VALUES (2, 'student', 'hash', 'STUDENT', '2026-12-01 08:00:00')").run();
    database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, 'club', 1, '2026-12-01 08:00:00')").run();
    database.prepare(`
      INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
      VALUES (1, 1, 'activity', 1, 'PUBLISHED', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A1', '2026-12-01 08:00:00')
    `).run();
    database.prepare(`
      INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
      VALUES (1, 2, 'WAITLIST_LEFT', ?, 'WAITLISTED', '2026-12-01 09:00:00', '2026-12-01 09:00:00')
    `).run(MAX_SAFE_WAITLIST_SEQ - 1);

    expect(database.prepare('SELECT MAX(waitlist_seq) AS maxSeq FROM TBL_REGISTRATION WHERE activity_id = 1').get()).toEqual({ maxSeq: MAX_SAFE_WAITLIST_SEQ - 1 });
    expect(() => database.prepare(`
      INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
      VALUES (1, 1, 'WAITLISTED', ?, 'WAITLISTED', '2026-12-01 09:01:00', '2026-12-01 09:01:00')
    `).run(MAX_SAFE_WAITLIST_SEQ + 1)).toThrow(/CHECK|RangeError/i);
    database.close();
  });

  it('enforces positive safe integer values and the partial unique index on a new database', () => {
    const database = new Database(':memory:');
    initializeDatabase(database);
    database.prepare("INSERT INTO TBL_USER (id, username, password_hash, role, created_at) VALUES (1, 'club-admin', 'hash', 'CLUB_ADMIN', '2026-12-01 08:00:00')").run();
    database.prepare("INSERT INTO TBL_USER (id, username, password_hash, role, created_at) VALUES (2, 'student-1', 'hash', 'STUDENT', '2026-12-01 08:00:00')").run();
    database.prepare("INSERT INTO TBL_USER (id, username, password_hash, role, created_at) VALUES (3, 'student-2', 'hash', 'STUDENT', '2026-12-01 08:00:00')").run();
    database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, 'club', 1, '2026-12-01 08:00:00')").run();
    database.prepare(`
      INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
      VALUES (1, 1, 'activity', 1, 'PUBLISHED', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A1', '2026-12-01 08:00:00')
    `).run();
    const insert = database.prepare(`
      INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
      VALUES (1, ?, 'WAITLISTED', ?, 'WAITLISTED', '2026-12-01 09:00:00', '2026-12-01 09:00:00')
    `);
    insert.run(2, 1);
    expect(() => insert.run(3, 1)).toThrow(/UNIQUE/i);
    expect(() => insert.run(3, 0)).toThrow(/CHECK/i);
    expect(() => insert.run(3, -1)).toThrow(/CHECK/i);
    expect(() => insert.run(3, 1.5)).toThrow(/CHECK/i);
    database.close();
  });
});
