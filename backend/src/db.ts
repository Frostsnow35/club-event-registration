import type Database from 'better-sqlite3';

export const MAX_SAFE_WAITLIST_SEQ = Number.MAX_SAFE_INTEGER;

export class DatabaseMigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseMigrationError';
  }
}

const tablesSql = `
CREATE TABLE IF NOT EXISTS TBL_USER (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT    NOT NULL UNIQUE,
    role          TEXT    NOT NULL CHECK (role IN ('STUDENT', 'CLUB_ADMIN', 'SYS_ADMIN')),
    student_no    TEXT,
    created_at    TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS TBL_CREDENTIAL (
    user_id         INTEGER PRIMARY KEY,
    password_hash   TEXT    NOT NULL,
    algorithm       TEXT    NOT NULL DEFAULT 'bcrypt',
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until    INTEGER,
    updated_at      TEXT    NOT NULL,
    FOREIGN KEY (user_id) REFERENCES TBL_USER(id)
);

CREATE TABLE IF NOT EXISTS TBL_VERIFY_CODE (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    target_username TEXT    NOT NULL,
    code_hash       TEXT    NOT NULL,
    purpose         TEXT    NOT NULL CHECK (purpose IN ('REGISTER')),
    expires_at      INTEGER NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 0,
    consumed_at     INTEGER,
    created_at      TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS TBL_CLUB (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    name               TEXT    NOT NULL UNIQUE,
    admin_user_id      INTEGER NOT NULL,
    created_at         TEXT    NOT NULL,
    FOREIGN KEY (admin_user_id) REFERENCES TBL_USER(id)
);

CREATE TABLE IF NOT EXISTS TBL_ACTIVITY (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    club_id            INTEGER NOT NULL,
    title              TEXT    NOT NULL,
    capacity           INTEGER NOT NULL CHECK (capacity > 0),
    status             TEXT    NOT NULL CHECK (status IN ('DRAFT', 'PUBLISHED', 'CANCELLED')),
    registration_start TEXT    NOT NULL,
    registration_end   TEXT    NOT NULL,
    event_start        TEXT    NOT NULL,
    location           TEXT    NOT NULL,
    description        TEXT    NOT NULL DEFAULT '',
    version            INTEGER NOT NULL DEFAULT 1,
    created_at         TEXT    NOT NULL,
    FOREIGN KEY (club_id) REFERENCES TBL_CLUB(id),
    CHECK (registration_end > registration_start)
);

CREATE TABLE IF NOT EXISTS TBL_REGISTRATION (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    activity_id   INTEGER NOT NULL,
    user_id       INTEGER NOT NULL,
    status        TEXT    NOT NULL CHECK (status IN ('ADMITTED', 'WAITLISTED', 'WITHDRAWN', 'WAITLIST_LEFT', 'CANCELLED')),
    waitlist_seq  INTEGER CHECK (
      waitlist_seq IS NULL
      OR (typeof(waitlist_seq) = 'integer' AND waitlist_seq > 0 AND waitlist_seq <= ${MAX_SAFE_WAITLIST_SEQ})
    ),
    reason_code   TEXT    NOT NULL,
    created_at    TEXT    NOT NULL,
    updated_at    TEXT    NOT NULL,
    FOREIGN KEY (activity_id) REFERENCES TBL_ACTIVITY(id),
    FOREIGN KEY (user_id) REFERENCES TBL_USER(id)
);

CREATE TABLE IF NOT EXISTS TBL_AUDIT_LOG (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    activity_id           INTEGER NOT NULL,
    user_id               INTEGER NOT NULL,
    action                TEXT    NOT NULL CHECK (action IN ('REGISTER', 'WITHDRAW', 'PROMOTE', 'CANCEL')),
    reason_code           TEXT    NOT NULL,
    capacity_snapshot     INTEGER NOT NULL,
    valid_count_snapshot  INTEGER NOT NULL,
    waitlist_seq_snapshot INTEGER,
    created_at            TEXT    NOT NULL,
    FOREIGN KEY (activity_id) REFERENCES TBL_ACTIVITY(id),
    FOREIGN KEY (user_id) REFERENCES TBL_USER(id)
);
`;

const indexesSql = `
CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_activity_user
    ON TBL_REGISTRATION (activity_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_activity_waitlist_seq
    ON TBL_REGISTRATION (activity_id, waitlist_seq)
    WHERE waitlist_seq IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_registration_waitlist
    ON TBL_REGISTRATION (activity_id, status, waitlist_seq);
CREATE INDEX IF NOT EXISTS idx_registration_activity_status
    ON TBL_REGISTRATION (activity_id, status);
CREATE INDEX IF NOT EXISTS idx_activity_club_status
    ON TBL_ACTIVITY (club_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_activity_created
    ON TBL_AUDIT_LOG (activity_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_verify_code_target_active
    ON TBL_VERIFY_CODE (target_username, purpose)
    WHERE consumed_at IS NULL;
`;

export const schemaSql = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
${tablesSql}
${indexesSql}
`;

interface InvalidWaitlistSeqRow {
  id: number;
  activity_id: number;
  seq_type: string;
  seq_text: string;
}

interface DuplicateWaitlistSeqRow {
  activity_id: number;
  seq_text: string;
  registration_ids: string;
}

function validateLegacyWaitlistSequences(database: Database.Database): void {
  const invalidTypeRows = database.prepare(`
    SELECT id, activity_id, typeof(waitlist_seq) AS seq_type, CAST(waitlist_seq AS TEXT) AS seq_text
    FROM TBL_REGISTRATION
    WHERE waitlist_seq IS NOT NULL
      AND typeof(waitlist_seq) != 'integer'
    ORDER BY activity_id, id
  `).all() as InvalidWaitlistSeqRow[];

  if (invalidTypeRows.length > 0) {
    const details = invalidTypeRows
      .map((row) => `registrationId=${row.id}(activityId=${row.activity_id}, type=${row.seq_type}, value=${row.seq_text})`)
      .join(', ');
    throw new DatabaseMigrationError(`数据库迁移校验失败：检测到非整数类型的 waitlist_seq（${details}）`);
  }

  const outOfRangeRows = database.prepare(`
    SELECT id, activity_id, typeof(waitlist_seq) AS seq_type, CAST(waitlist_seq AS TEXT) AS seq_text
    FROM TBL_REGISTRATION
    WHERE waitlist_seq IS NOT NULL
      AND (waitlist_seq <= 0 OR waitlist_seq > ?)
    ORDER BY activity_id, id
  `).all(MAX_SAFE_WAITLIST_SEQ) as InvalidWaitlistSeqRow[];

  if (outOfRangeRows.length > 0) {
    const details = outOfRangeRows
      .map((row) => `registrationId=${row.id}(activityId=${row.activity_id}, value=${row.seq_text})`)
      .join(', ');
    throw new DatabaseMigrationError(`数据库迁移校验失败：检测到超出正安全整数范围的 waitlist_seq（${details}）`);
  }

  const duplicateRows = database.prepare(`
    SELECT
      activity_id,
      CAST(waitlist_seq AS TEXT) AS seq_text,
      GROUP_CONCAT(id) AS registration_ids
    FROM TBL_REGISTRATION
    WHERE waitlist_seq IS NOT NULL
    GROUP BY activity_id, waitlist_seq
    HAVING COUNT(*) > 1
    ORDER BY activity_id, waitlist_seq
  `).all() as DuplicateWaitlistSeqRow[];

  if (duplicateRows.length > 0) {
    const details = duplicateRows
      .map((row) => `activityId=${row.activity_id}, waitlistSeq=${row.seq_text}, registrationIds=[${row.registration_ids}]`)
      .join('; ');
    throw new DatabaseMigrationError(`数据库迁移校验失败：检测到重复的 waitlist_seq（${details}）`);
  }
}

/**
 * 身份与凭证分离迁移（Issue #15）：
 * 旧库 TBL_USER 带 password_hash，先整列回填进 TBL_CREDENTIAL，再从 TBL_USER 删列，
 * 保证只存在一份凭证，避免两处哈希漂移。全新库直接建出分离后的表，无需回填。
 */
function migrateCredentialSeparation(database: Database.Database): void {
  const columns = database.prepare('PRAGMA table_info(TBL_USER)').all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === 'password_hash')) {
    return;
  }

  database.prepare(`
    INSERT OR IGNORE INTO TBL_CREDENTIAL (user_id, password_hash, algorithm, failed_attempts, updated_at)
    SELECT id, password_hash, 'bcrypt', 0, created_at FROM TBL_USER
  `).run();
  database.exec('ALTER TABLE TBL_USER DROP COLUMN password_hash');
}

export function initializeDatabase(database: Database.Database): void {
  database.pragma('foreign_keys = ON');
  database.pragma('journal_mode = WAL');
  database.pragma('busy_timeout = 5000');

  const runMigration = database.transaction(() => {
    database.exec(tablesSql);
    validateLegacyWaitlistSequences(database);
    migrateCredentialSeparation(database);
    database.exec(indexesSql);
  });

  runMigration.immediate();
}
