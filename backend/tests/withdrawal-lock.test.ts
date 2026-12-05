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

const workerScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'helpers', 'withdraw-lock-worker.mjs');
const NOW = '2026-12-02 12:00:00';
const SEED_AT = '2026-12-01 10:00:00';
const INTERNAL_ERROR = { error: { code: 'INTERNAL_ERROR', message: '服务端异常' } };

/** A 在锁内写入的“已提交退报”夹具：模拟另一条业务路径先完成了同一条记录的退出。 */
const COMMITTED_BY_A = {
  registrationId: 1,
  userId: 1,
  activityId: 1,
  capacity: 1,
  validCount: 0,
  waitlistSeq: null,
  updatedAt: '2026-12-02 11:59:00',
};

interface FileFixture {
  database: Database.Database;
  dbPath: string;
  tempDir: string;
}

/** 临时文件库：user-1 至 user-6 为学生；活动 1 已发布且窗口开放。 */
function createFileFixture(capacity = 1): FileFixture {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'club-registration-withdraw-'));
  const dbPath = path.join(tempDir, 'registration.db');
  const database = new Database(dbPath);
  initializeDatabase(database);
  const user = database.prepare(`INSERT INTO TBL_USER (id, username, role, created_at) VALUES (?, ?, 'STUDENT', ?)`);
  for (let id = 1; id <= 6; id += 1) {
    user.run(id, `student-${id}`, SEED_AT);
  }
  database.prepare(`INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, 'club', 1, ?)`).run(SEED_AT);
  database.prepare(`
    INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
    VALUES (1, 1, 'activity', ?, 'PUBLISHED', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A1', ?)
  `).run(capacity, SEED_AT);
  return { database, dbPath, tempDir };
}

function cleanup(fixture: FileFixture, ...extraConnections: Database.Database[]): void {
  for (const connection of [fixture.database, ...extraConnections]) {
    try {
      connection.close();
    } catch {
      // 连接可能已关闭。
    }
  }
  fs.rmSync(fixture.tempDir, { recursive: true, force: true });
}

/** 启动连接 A：等到 LOCKED 即表示 A 已持有写锁。 */
function startLockWorker(dbPath: string) {
  const worker = new Worker(workerScript, { workerData: { dbPath } });
  let exited = false;
  let committedAt = 0;
  const exit = new Promise<void>((resolve) => worker.once('exit', () => { exited = true; resolve(); }));
  const locked = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('锁工作线程未在限定时间内报告 LOCKED')), 5000);
    const onMessage = (message: { type?: string; at?: number; message?: string }) => {
      if (message.type === 'LOCKED') {
        clearTimeout(timer);
        resolve();
      }
      if (message.type === 'RELEASED' && message.at) committedAt = message.at;
      if (message.type === 'ERROR') {
        clearTimeout(timer);
        reject(new Error(message.message ?? 'lock worker failed'));
      }
    };
    worker.on('message', onMessage);
    worker.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
  return {
    locked,
    requestRelease: (options: { delayMs?: number; finalize?: typeof COMMITTED_BY_A } = {}) => {
      if (!exited) worker.postMessage({ type: 'RELEASE', delayMs: options.delayMs ?? 0, finalize: options.finalize });
    },
    finished: async () => {
      await exit;
      return committedAt;
    },
  };
}

const auth = (userId: number) => ({ Authorization: `Bearer user-${userId}` });

async function register(app: ReturnType<typeof createApp>, userId: number) {
  const response = await request(app).post('/api/activities/1/registrations').set(auth(userId)).send({}).expect(201);
  return response.body as { registrationId: number; waitlistSeq: number | null };
}

const auditActions = (database: Database.Database) => (database.prepare('SELECT action FROM TBL_AUDIT_LOG ORDER BY id').all() as Array<{ action: string }>)
  .map(({ action }) => action);

describe('TC-023 退报的跨连接写锁', () => {
  it('另一连接持续持有写锁时退报超时返回通用 500，且无残留', async () => {
    const fixture = createFileFixture();
    fixture.database.prepare(`
      INSERT INTO TBL_REGISTRATION (id, activity_id, user_id, status, reason_code, created_at, updated_at)
      VALUES (1, 1, 1, 'ADMITTED', 'ADMITTED', ?, ?)
    `).run(SEED_AT, SEED_AT);
    fixture.database.pragma('busy_timeout = 100');
    const app = createApp(fixture.database, { now: () => NOW });
    const holder = startLockWorker(fixture.dbPath);
    try {
      await holder.locked;

      const response = await request(app).delete('/api/registrations/1').set(auth(1)).expect(500);

      expect(response.body).toEqual(INTERNAL_ERROR);
      expect(JSON.stringify(response.body)).not.toContain('SQLITE_BUSY');
      expect(fixture.database.prepare('SELECT status, updated_at FROM TBL_REGISTRATION WHERE id = 1').get())
        .toEqual({ status: 'ADMITTED', updated_at: SEED_AT });
      expect(fixture.database.prepare('SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG').get()).toEqual({ count: 0 });
    } finally {
      await holder.requestRelease();
      await holder.finished();
      cleanup(fixture);
    }
  });

  it('写锁在等待期内释放后，退报重读已提交的终态并返回 INVALID_STATE，不产生第二次退出', async () => {
    const fixture = createFileFixture();
    fixture.database.prepare(`
      INSERT INTO TBL_REGISTRATION (id, activity_id, user_id, status, reason_code, created_at, updated_at)
      VALUES (1, 1, 1, 'ADMITTED', 'ADMITTED', ?, ?)
    `).run(SEED_AT, SEED_AT);
    const holder = startLockWorker(fixture.dbPath);
    const events: Array<{ type: string; at: number }> = [];
    // B 调用真实 BEGIN IMMEDIATE 的瞬间记录“尝试”并通知 A；A 用自己的定时器延迟 200ms 提交。
    const beginImmediate = fixture.database.exec.bind(fixture.database);
    fixture.database.exec = (sql: string) => {
      if (sql === 'BEGIN IMMEDIATE') {
        events.push({ type: 'attempt', at: Date.now() });
        holder.requestRelease({ delayMs: 200, finalize: COMMITTED_BY_A });
      }
      return beginImmediate(sql);
    };
    const app = createApp(fixture.database, { now: () => NOW });
    try {
      await holder.locked;

      const response = await request(app).delete('/api/registrations/1').set(auth(1)).expect(409);
      events.push({ type: 'result', at: Date.now() });
      events.push({ type: 'commit', at: await holder.finished() });

      expect(response.body.error.code).toBe('INVALID_STATE');
      // A 在 B 尝试取得写锁之后才提交；B 的结果晚于 A 的提交，说明读到的是 A 已提交的状态。
      const at = Object.fromEntries(events.map(({ type, at: time }) => [type, time]));
      expect(events.map(({ type }) => type).sort()).toEqual(['attempt', 'commit', 'result']);
      expect(at.commit).toBeGreaterThanOrEqual(at.attempt);
      expect(at.result).toBeGreaterThanOrEqual(at.commit);
      expect(at.result - at.attempt).toBeGreaterThanOrEqual(100);
      expect(fixture.database.prepare('SELECT status, reason_code, updated_at FROM TBL_REGISTRATION WHERE id = 1').get())
        .toEqual({ status: 'WITHDRAWN', reason_code: 'WITHDRAWN', updated_at: COMMITTED_BY_A.updatedAt });
      expect(fixture.database.prepare('SELECT action, user_id, created_at FROM TBL_AUDIT_LOG').all())
        .toEqual([{ action: 'WITHDRAW', user_id: 1, created_at: COMMITTED_BY_A.updatedAt }]);
    } finally {
      await holder.requestRelease();
      await holder.finished();
      cleanup(fixture);
    }
  });
});

describe('AC-011 并发退报只释放一次名额', () => {
  it('两个独立应用连接并发退报同一记录：一人成功，另一人得到 INVALID_STATE，只递补一人', async () => {
    const fixture = createFileFixture();
    const connectionB = new Database(fixture.dbPath);
    const appA = createApp(fixture.database, { now: () => NOW });
    const appB = createApp(connectionB, { now: () => NOW });
    try {
      const admitted = await register(appA, 1);
      const promoted = await register(appA, 2);
      await register(appA, 3);

      const responses = await Promise.all([
        request(appA).delete(`/api/registrations/${admitted.registrationId}`).set(auth(1)),
        request(appB).delete(`/api/registrations/${admitted.registrationId}`).set(auth(1)),
      ]);

      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
      const succeeded = responses.find(({ status }) => status === 200);
      const rejected = responses.find(({ status }) => status === 409);
      expect(succeeded?.body).toEqual({ registrationId: admitted.registrationId, status: 'WITHDRAWN', promotedRegistrationId: promoted.registrationId, reasonCode: 'PROMOTED' });
      expect(rejected?.body.error.code).toBe('INVALID_STATE');
      expect(fixture.database.prepare('SELECT user_id, status, waitlist_seq FROM TBL_REGISTRATION ORDER BY id').all()).toEqual([
        { user_id: 1, status: 'WITHDRAWN', waitlist_seq: null },
        { user_id: 2, status: 'ADMITTED', waitlist_seq: 1 },
        { user_id: 3, status: 'WAITLISTED', waitlist_seq: 2 },
      ]);
      expect(auditActions(fixture.database)).toEqual(['REGISTER', 'REGISTER', 'REGISTER', 'WITHDRAW', 'PROMOTE']);
    } finally {
      cleanup(fixture, connectionB);
    }
  });

  it('两个独立应用连接并发退报不同记录：各递补一人，对象为队首两人且互不相同', async () => {
    const fixture = createFileFixture(2);
    const connectionB = new Database(fixture.dbPath);
    const appA = createApp(fixture.database, { now: () => NOW });
    const appB = createApp(connectionB, { now: () => NOW });
    try {
      const first = await register(appA, 1);
      const second = await register(appA, 2);
      const headOfQueue = await register(appA, 3);
      const nextInQueue = await register(appA, 4);
      await register(appA, 5);

      const responses = await Promise.all([
        request(appA).delete(`/api/registrations/${first.registrationId}`).set(auth(1)),
        request(appB).delete(`/api/registrations/${second.registrationId}`).set(auth(2)),
      ]);

      expect(responses.map(({ status }) => status)).toEqual([200, 200]);
      const promotedIds = responses.map(({ body }) => body.promotedRegistrationId as number);
      expect(promotedIds).toHaveLength(2);
      expect(new Set(promotedIds).size).toBe(2);
      expect([...promotedIds].sort((a, b) => a - b))
        .toEqual([headOfQueue.registrationId, nextInQueue.registrationId].sort((a, b) => a - b));
      expect(fixture.database.prepare('SELECT user_id, status, waitlist_seq FROM TBL_REGISTRATION ORDER BY id').all()).toEqual([
        { user_id: 1, status: 'WITHDRAWN', waitlist_seq: null },
        { user_id: 2, status: 'WITHDRAWN', waitlist_seq: null },
        { user_id: 3, status: 'ADMITTED', waitlist_seq: 1 },
        { user_id: 4, status: 'ADMITTED', waitlist_seq: 2 },
        { user_id: 5, status: 'WAITLISTED', waitlist_seq: 3 },
      ]);
      expect(auditActions(fixture.database)).toEqual(['REGISTER', 'REGISTER', 'REGISTER', 'REGISTER', 'REGISTER', 'WITHDRAW', 'PROMOTE', 'WITHDRAW', 'PROMOTE']);
      // 不要求哪条连接先完成，但两次递补必须按序号先后。
      expect(fixture.database.prepare(`SELECT waitlist_seq_snapshot FROM TBL_AUDIT_LOG WHERE action = 'PROMOTE' ORDER BY id`).all())
        .toEqual([{ waitlist_seq_snapshot: 1 }, { waitlist_seq_snapshot: 2 }]);
    } finally {
      cleanup(fixture, connectionB);
    }
  });
});
