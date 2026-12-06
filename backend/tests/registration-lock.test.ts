import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';

const workerScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'helpers', 'lock-worker.mjs');

function createFileDatabase() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'club-registration-lock-'));
  const dbPath = path.join(tempDir, 'registration.db');
  const database = new Database(dbPath);
  initializeDatabase(database);
  database.prepare("INSERT INTO TBL_USER (id, username, role, created_at) VALUES (1, 'student', 'STUDENT', '2026-12-01 08:00:00')").run();
  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, 'club', 1, '2026-12-01 08:00:00')").run();
  database.prepare(`
    INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
    VALUES (1, 1, 'activity', 1, 'PUBLISHED', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A1', '2026-12-01 08:00:00')
  `).run();
  return { database, dbPath, tempDir };
}

async function startLockWorker(dbPath: string) {
  const worker = new Worker(workerScript, { workerData: { dbPath } });
  let releasedAt = 0;
  let exited = false;
  const exit = new Promise<void>((resolve) => worker.once('exit', () => { exited = true; resolve(); }));
  await new Promise<void>((resolve, reject) => {
    const onMessage = (message: { type?: string; at?: number; message?: string }) => {
      if (message.type === 'LOCKED') resolve();
      if (message.type === 'ERROR') reject(new Error(message.message ?? 'lock worker failed'));
      if (message.type === 'RELEASED' && message.at) releasedAt = message.at;
    };
    worker.on('message', onMessage);
    worker.once('error', reject);
  });
  return {
    release: async (delayMs = 0) => {
      if (!exited) worker.postMessage({ type: 'RELEASE', delayMs });
      await exit;
      return releasedAt;
    },
  };
}

async function runLockCase(timeout: number, releaseDelay: number, expectedStatus: number, preReleaseDelay = 0) {
  const { database, dbPath, tempDir } = createFileDatabase();
  database.pragma(`busy_timeout = ${timeout}`);
  const app = createApp(database, { now: () => '2026-12-02 12:00:00' });
  const holder = await startLockWorker(dbPath);
  try {
    // Supertest 在 then 被调用时才真正发请求，先挂 then 再计时释放锁。
    const registrationRequest = request(app)
      .post('/api/activities/1/registrations')
      .set('Authorization', 'Bearer user-1')
      .send({})
      .expect(expectedStatus)
      .then((response) => response);
    if (preReleaseDelay > 0) {
      await new Promise((resolve) => setTimeout(resolve, preReleaseDelay));
    }
    const releasePromise = holder.release(releaseDelay);
    const response = await registrationRequest;
    const releasedAt = await releasePromise;
    return { response, releasedAt, database, tempDir };
  } catch (error) {
    database.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }
}

describe('cross-connection SQLite write locks', () => {
  it('returns a generic 500 without partial writes after busy_timeout expires', async () => {
    const result = await runLockCase(120, 400, 500, 300);
    try {
      expect(result.response.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: '服务端异常' } });
      expect(JSON.stringify(result.response.body)).not.toContain('SQLITE_BUSY');
      expect(result.database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION').get()).toEqual({ count: 0 });
      expect(result.database.prepare('SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG').get()).toEqual({ count: 0 });
    } finally {
      result.database.close();
      fs.rmSync(result.tempDir, { recursive: true, force: true });
    }
  });

  it('waits for a released lock and commits registration plus audit atomically', async () => {
    const result = await runLockCase(2000, 200, 201);
    try {
      expect(result.releasedAt).toBeGreaterThan(0);
      expect(result.response.body).toMatchObject({
        registrationId: 1,
        reasonCode: 'ADMITTED',
        waitlistSeq: null,
        capacitySnapshot: 1,
        validCountSnapshot: 1,
      });
      expect(result.database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION').get()).toEqual({ count: 1 });
      expect(result.database.prepare('SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG').get()).toEqual({ count: 1 });
    } finally {
      result.database.close();
      fs.rmSync(result.tempDir, { recursive: true, force: true });
    }
  });
});
