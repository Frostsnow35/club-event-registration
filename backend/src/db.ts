import type Database from 'better-sqlite3';

export const schemaSql = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS TBL_USER (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT    NOT NULL UNIQUE,
    password_hash TEXT    NOT NULL,
    role          TEXT    NOT NULL CHECK (role IN ('STUDENT', 'CLUB_ADMIN', 'SYS_ADMIN')),
    student_no    TEXT,
    created_at    TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS TBL_CLUB (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL UNIQUE,
    admin_user_id INTEGER NOT NULL,
    created_at    TEXT    NOT NULL,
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
    waitlist_seq  INTEGER,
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
    created_at             TEXT    NOT NULL,
    FOREIGN KEY (activity_id) REFERENCES TBL_ACTIVITY(id),
    FOREIGN KEY (user_id) REFERENCES TBL_USER(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_activity_user
    ON TBL_REGISTRATION (activity_id, user_id);
CREATE INDEX IF NOT EXISTS idx_registration_waitlist
    ON TBL_REGISTRATION (activity_id, status, waitlist_seq);
CREATE INDEX IF NOT EXISTS idx_registration_activity_status
    ON TBL_REGISTRATION (activity_id, status);
CREATE INDEX IF NOT EXISTS idx_activity_club_status
    ON TBL_ACTIVITY (club_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_activity_created
    ON TBL_AUDIT_LOG (activity_id, created_at);
`;

export function initializeDatabase(database: Database.Database): void {
  database.exec(schemaSql);
}