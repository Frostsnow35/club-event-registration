import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { initializeDatabase } from '../src/db.js';

const WINDOW_START = '2026-12-01 09:00:00';
const WINDOW_END = '2026-12-05 18:00:00';
const OPEN_NOW = '2026-12-03 12:00:00';
const SEED_AT = '2026-12-01 10:00:00';
const JWT = { secret: 'test-secret-test-secret-test-secret', expiresInSeconds: 3600 };
const INTERNAL_ERROR = { error: { code: 'INTERNAL_ERROR', message: '服务端异常' } };

type App = ReturnType<typeof createApp>;
type RegistrationStatus = 'ADMITTED' | 'WAITLISTED' | 'WITHDRAWN' | 'WAITLIST_LEFT' | 'CANCELLED';

interface ActivitySeed {
  id?: number;
  capacity: number;
  status?: 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
  registrationStart?: string;
}

interface RegistrationSeed {
  activityId?: number;
  userId: number;
  status: RegistrationStatus;
  waitlistSeq?: number | null;
  reasonCode?: string;
  createdAt?: string;
}

function insertActivity(database: Database.Database, seed: ActivitySeed): void {
  const id = seed.id ?? 1;
  database.prepare(`
    INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
    VALUES (?, 1, ?, ?, ?, ?, ?, '2026-12-06 14:00:00', 'A301', '2026-12-01 08:00:00')
  `).run(id, `活动 ${id}`, seed.capacity, seed.status ?? 'PUBLISHED', seed.registrationStart ?? WINDOW_START, WINDOW_END);
}

function seedRegistration(database: Database.Database, seed: RegistrationSeed): number {
  const createdAt = seed.createdAt ?? SEED_AT;
  const result = database.prepare(`
    INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(seed.activityId ?? 1, seed.userId, seed.status, seed.waitlistSeq ?? null, seed.reasonCode ?? seed.status, createdAt, createdAt);
  return Number(result.lastInsertRowid);
}

/** 仅在本测试连接临时关闭 CHECK，模拟旧库绕过新约束写入的非法候补行；生产 schema 不变。 */
function seedLegacyWaitlistRow(database: Database.Database, activityId: number, userId: number, waitlistSeqLiteral: string): void {
  database.pragma('ignore_check_constraints = ON');
  try {
    database.prepare(`
      INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
      VALUES (?, ?, 'WAITLISTED', ${waitlistSeqLiteral}, 'WAITLISTED', ?, ?)
    `).run(activityId, userId, SEED_AT, SEED_AT);
  } finally {
    database.pragma('ignore_check_constraints = OFF');
  }
}

/** user-1 为社团管理员，user-2 至 user-14 为学生，user-15 为系统管理员；活动 1 已发布且窗口固定。 */
function createFixture({ capacity = 1, now = OPEN_NOW }: { capacity?: number; now?: string | (() => string) } = {}) {
  const database = new Database(':memory:');
  initializeDatabase(database);
  const user = database.prepare('INSERT INTO TBL_USER (id, username, role, created_at) VALUES (?, ?, ?, ?)');
  user.run(1, 'club-admin', 'CLUB_ADMIN', '2026-12-01 08:00:00');
  for (let id = 2; id <= 14; id += 1) {
    user.run(id, `student-${id}`, 'STUDENT', '2026-12-01 08:00:00');
  }
  user.run(15, 'sys-admin', 'SYS_ADMIN', '2026-12-01 08:00:00');
  database.prepare(`INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, '测试社团', 1, '2026-12-01 08:00:00')`).run();
  insertActivity(database, { capacity });
  const clock = typeof now === 'function' ? now : () => now;
  return { database, app: createApp(database, { now: clock }) };
}

const auth = (userId: number) => ({ Authorization: `Bearer user-${userId}` });
const ADMIN = auth(1);

async function register(app: App, userId: number, activityId = 1): Promise<{ registrationId: number; reasonCode: string; waitlistSeq: number | null }> {
  const response = await request(app).post(`/api/activities/${activityId}/registrations`).set(auth(userId)).send({}).expect(201);
  return response.body;
}

const registrationRow = (database: Database.Database, id: number) => database.prepare('SELECT * FROM TBL_REGISTRATION WHERE id = ?').get(id);

interface AuditLogView {
  user_id: number;
  action: string;
  reason_code: string;
  capacity_snapshot: number;
  valid_count_snapshot: number;
  waitlist_seq_snapshot: number | null;
  created_at: string;
}

const auditLogs = (database: Database.Database, activityId = 1) => database.prepare(`
  SELECT user_id, action, reason_code, capacity_snapshot, valid_count_snapshot, waitlist_seq_snapshot, created_at
  FROM TBL_AUDIT_LOG WHERE activity_id = ? ORDER BY id
`).all(activityId) as AuditLogView[];

/** 报名与审计两张表的完整快照，用于断言“无写入”和“整笔回滚”。 */
const snapshot = (database: Database.Database) => ({
  registrations: database.prepare('SELECT * FROM TBL_REGISTRATION ORDER BY id').all(),
  audits: database.prepare('SELECT * FROM TBL_AUDIT_LOG ORDER BY id').all(),
});

describe('AC-006 满额进入 FIFO 候补队列', () => {
  it('TC-003 / AC-006：满额后报名返回 WAITLISTED，序号为 1', async () => {
    const { app, database } = createFixture({ capacity: 1 });
    await register(app, 2);
    const waitlisted = await register(app, 3);

    expect(waitlisted).toMatchObject({ registrationId: 2, reasonCode: 'WAITLISTED', waitlistSeq: 1 });
    expect(registrationRow(database, waitlisted.registrationId)).toMatchObject({ status: 'WAITLISTED', waitlist_seq: 1 });
  });
});

describe('AC-007 本人退报与候补自动递补', () => {
  it('TC-007：已录取者单独退报后有效数减 1，无候补时不递补', async () => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);

    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toEqual({ registrationId: admitted.registrationId, status: 'WITHDRAWN', promotedRegistrationId: null, reasonCode: 'WITHDRAWN' }));

    expect(registrationRow(database, admitted.registrationId)).toEqual({
      id: admitted.registrationId, activity_id: 1, user_id: 2,
      status: 'WITHDRAWN', waitlist_seq: null, reason_code: 'WITHDRAWN', created_at: OPEN_NOW, updated_at: OPEN_NOW,
    });
    await request(app).get('/api/activities/1').expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ validCount: 0, waitlistCount: 0 }));
    expect(auditLogs(database).slice(1)).toEqual([
      { user_id: 2, action: 'WITHDRAW', reason_code: 'WITHDRAWN', capacity_snapshot: 1, valid_count_snapshot: 0, waitlist_seq_snapshot: null, created_at: OPEN_NOW },
    ]);
  });

  it('TC-021 / AC-013：最高候补号 2 主动退出后，新报名取得 3 号', async () => {
    const { app, database } = createFixture();
    await register(app, 2);
    await register(app, 3);
    const leaving = await register(app, 4);
    expect(leaving.waitlistSeq).toBe(2);
    await request(app).delete(`/api/registrations/${leaving.registrationId}`).set(auth(4)).expect(200);
    expect((await register(app, 5)).waitlistSeq).toBe(3);
    expect(database.prepare("SELECT waitlist_seq FROM TBL_REGISTRATION WHERE activity_id = 1 AND status = 'WAITLISTED' ORDER BY waitlist_seq").pluck().all()).toEqual([1, 3]);
  });

  it('TC-007：候补从队列中间退出时不递补，其余序号不重新编号', async () => {
    const { app, database } = createFixture();
    await register(app, 2);
    await register(app, 3);
    const leaving = await register(app, 4);
    await register(app, 5);

    await request(app).delete(`/api/registrations/${leaving.registrationId}`).set(auth(4)).expect(200)
      .expect(({ body }) => expect(body).toEqual({ registrationId: leaving.registrationId, status: 'WAITLIST_LEFT', promotedRegistrationId: null, reasonCode: 'WAITLIST_LEFT' }));

    expect(database.prepare('SELECT user_id, status, waitlist_seq FROM TBL_REGISTRATION WHERE activity_id = 1 ORDER BY waitlist_seq, id').all()).toEqual([
      { user_id: 2, status: 'ADMITTED', waitlist_seq: null },
      { user_id: 3, status: 'WAITLISTED', waitlist_seq: 1 },
      { user_id: 4, status: 'WAITLIST_LEFT', waitlist_seq: 2 },
      { user_id: 5, status: 'WAITLISTED', waitlist_seq: 3 },
    ]);
    await request(app).get('/api/activities/1').expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ validCount: 1, waitlistCount: 2 }));
    expect(auditLogs(database).slice(4)).toEqual([
      { user_id: 4, action: 'WITHDRAW', reason_code: 'WAITLIST_LEFT', capacity_snapshot: 1, valid_count_snapshot: 1, waitlist_seq_snapshot: 2, created_at: OPEN_NOW },
    ]);
  });

  it('TC-008 / AC-007：唯一的候补被递补并保留原序号，退报与递补各写一条审计', async () => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);
    const waitlisted = await register(app, 3);
    expect(waitlisted).toMatchObject({ reasonCode: 'WAITLISTED', waitlistSeq: 1 });

    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toEqual({
        registrationId: admitted.registrationId, status: 'WITHDRAWN', promotedRegistrationId: waitlisted.registrationId, reasonCode: 'PROMOTED',
      }));

    expect(registrationRow(database, admitted.registrationId)).toEqual({
      id: admitted.registrationId, activity_id: 1, user_id: 2,
      status: 'WITHDRAWN', waitlist_seq: null, reason_code: 'WITHDRAWN', created_at: OPEN_NOW, updated_at: OPEN_NOW,
    });
    expect(registrationRow(database, waitlisted.registrationId)).toEqual({
      id: waitlisted.registrationId, activity_id: 1, user_id: 3,
      status: 'ADMITTED', waitlist_seq: 1, reason_code: 'PROMOTED', created_at: OPEN_NOW, updated_at: OPEN_NOW,
    });
    // 退报不改动活动的容量、状态与版本。
    expect(database.prepare('SELECT capacity, status, version FROM TBL_ACTIVITY WHERE id = 1').get())
      .toEqual({ capacity: 1, status: 'PUBLISHED', version: 1 });
    expect(auditLogs(database).slice(2)).toEqual([
      { user_id: 2, action: 'WITHDRAW', reason_code: 'WITHDRAWN', capacity_snapshot: 1, valid_count_snapshot: 0, waitlist_seq_snapshot: null, created_at: OPEN_NOW },
      { user_id: 3, action: 'PROMOTE', reason_code: 'PROMOTED', capacity_snapshot: 1, valid_count_snapshot: 1, waitlist_seq_snapshot: 1, created_at: OPEN_NOW },
    ]);

    const next = await register(app, 4);
    expect(next).toMatchObject({ reasonCode: 'WAITLISTED', waitlistSeq: 2 });

    // 递补者再次退报：本人行与 WITHDRAW 审计都保留历史序号 1。
    await request(app).delete(`/api/registrations/${waitlisted.registrationId}`).set(auth(3)).expect(200)
      .expect(({ body }) => expect(body).toEqual({
        registrationId: waitlisted.registrationId, status: 'WITHDRAWN', promotedRegistrationId: next.registrationId, reasonCode: 'PROMOTED',
      }));
    expect(registrationRow(database, waitlisted.registrationId)).toMatchObject({ status: 'WITHDRAWN', waitlist_seq: 1, reason_code: 'WITHDRAWN' });
    expect(auditLogs(database).slice(5)).toEqual([
      { user_id: 3, action: 'WITHDRAW', reason_code: 'WITHDRAWN', capacity_snapshot: 1, valid_count_snapshot: 0, waitlist_seq_snapshot: 1, created_at: OPEN_NOW },
      { user_id: 4, action: 'PROMOTE', reason_code: 'PROMOTED', capacity_snapshot: 1, valid_count_snapshot: 1, waitlist_seq_snapshot: 2, created_at: OPEN_NOW },
    ]);
  });

  it('TC-009：连续两次退报按候补序号先后递补，不受记录 ID 与创建时间影响，其他活动不变', async () => {
    const { app, database } = createFixture({ capacity: 2 });
    const firstAdmitted = await register(app, 2);
    const secondAdmitted = await register(app, 3);
    // 夹具刻意让记录 ID 与创建时间都和序号顺序相反：序号 2 先插入，序号 1 后插入。
    const secondInQueue = seedRegistration(database, { userId: 4, status: 'WAITLISTED', waitlistSeq: 2, createdAt: '2026-12-01 10:00:00' });
    const firstInQueue = seedRegistration(database, { userId: 5, status: 'WAITLISTED', waitlistSeq: 1, createdAt: '2026-12-01 10:05:00' });
    seedRegistration(database, { userId: 8, status: 'WAITLISTED', waitlistSeq: 3, createdAt: '2026-12-01 10:10:00' });
    expect(firstInQueue).toBeGreaterThan(secondInQueue);
    insertActivity(database, { id: 2, capacity: 1 });
    await register(app, 6, 2);
    await register(app, 7, 2);

    await request(app).delete(`/api/registrations/${firstAdmitted.registrationId}`).set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'WITHDRAWN', promotedRegistrationId: firstInQueue, reasonCode: 'PROMOTED' }));
    await request(app).delete(`/api/registrations/${secondAdmitted.registrationId}`).set(auth(3)).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'WITHDRAWN', promotedRegistrationId: secondInQueue, reasonCode: 'PROMOTED' }));

    expect(database.prepare('SELECT user_id, status, waitlist_seq, reason_code FROM TBL_REGISTRATION WHERE activity_id = 1 ORDER BY id').all()).toEqual([
      { user_id: 2, status: 'WITHDRAWN', waitlist_seq: null, reason_code: 'WITHDRAWN' },
      { user_id: 3, status: 'WITHDRAWN', waitlist_seq: null, reason_code: 'WITHDRAWN' },
      { user_id: 4, status: 'ADMITTED', waitlist_seq: 2, reason_code: 'PROMOTED' },
      { user_id: 5, status: 'ADMITTED', waitlist_seq: 1, reason_code: 'PROMOTED' },
      { user_id: 8, status: 'WAITLISTED', waitlist_seq: 3, reason_code: 'WAITLISTED' },
    ]);
    // 按审计自增 id 核对顺序：同一秒内的日志也能区分先后。
    expect(auditLogs(database, 1).slice(2)).toEqual([
      { user_id: 2, action: 'WITHDRAW', reason_code: 'WITHDRAWN', capacity_snapshot: 2, valid_count_snapshot: 1, waitlist_seq_snapshot: null, created_at: OPEN_NOW },
      { user_id: 5, action: 'PROMOTE', reason_code: 'PROMOTED', capacity_snapshot: 2, valid_count_snapshot: 2, waitlist_seq_snapshot: 1, created_at: OPEN_NOW },
      { user_id: 3, action: 'WITHDRAW', reason_code: 'WITHDRAWN', capacity_snapshot: 2, valid_count_snapshot: 1, waitlist_seq_snapshot: null, created_at: OPEN_NOW },
      { user_id: 4, action: 'PROMOTE', reason_code: 'PROMOTED', capacity_snapshot: 2, valid_count_snapshot: 2, waitlist_seq_snapshot: 2, created_at: OPEN_NOW },
    ]);
    expect(database.prepare('SELECT user_id, status, waitlist_seq FROM TBL_REGISTRATION WHERE activity_id = 2 ORDER BY id').all()).toEqual([
      { user_id: 6, status: 'ADMITTED', waitlist_seq: null },
      { user_id: 7, status: 'WAITLISTED', waitlist_seq: 1 },
    ]);
    expect(auditLogs(database, 2).map(({ action }) => action)).toEqual(['REGISTER', 'REGISTER']);
  });

  it('存量超容：退报后人数仍不低于容量，只写 WITHDRAW，不递补', async () => {
    const { app, database } = createFixture({ capacity: 2 });
    for (const userId of [2, 3, 4]) {
      seedRegistration(database, { userId, status: 'ADMITTED' });
    }
    const waitlisted = seedRegistration(database, { userId: 5, status: 'WAITLISTED', waitlistSeq: 1 });
    const auditsBefore = auditLogs(database).length;

    await request(app).delete('/api/registrations/1').set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toEqual({ registrationId: 1, status: 'WITHDRAWN', promotedRegistrationId: null, reasonCode: 'WITHDRAWN' }));

    expect(database.prepare(`SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = 1 AND status = 'ADMITTED'`).get()).toEqual({ count: 2 });
    expect(registrationRow(database, waitlisted)).toMatchObject({ status: 'WAITLISTED', waitlist_seq: 1 });
    expect(auditLogs(database).slice(auditsBefore)).toEqual([
      { user_id: 2, action: 'WITHDRAW', reason_code: 'WITHDRAWN', capacity_snapshot: 2, valid_count_snapshot: 2, waitlist_seq_snapshot: null, created_at: OPEN_NOW },
    ]);
  });
});

describe('AC-007 退报窗口、状态与事务', () => {
  it('窗口起点与截止前一秒可退报，截止时刻与开始前返回 CLOSED 且无写入', async () => {
    let current = OPEN_NOW;
    const { app, database } = createFixture({ capacity: 10, now: () => current });
    const [atStart, beforeEnd, atEnd, beforeStart] = await Promise.all([2, 3, 4, 5].map((userId) => register(app, userId)));

    current = WINDOW_START;
    await request(app).delete(`/api/registrations/${atStart.registrationId}`).set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'WITHDRAWN' }));
    current = '2026-12-05 17:59:59';
    await request(app).delete(`/api/registrations/${beforeEnd.registrationId}`).set(auth(3)).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'WITHDRAWN' }));
    expect(registrationRow(database, beforeEnd.registrationId)).toMatchObject({ status: 'WITHDRAWN', updated_at: '2026-12-05 17:59:59' });

    current = WINDOW_END;
    await request(app).delete(`/api/registrations/${atEnd.registrationId}`).set(auth(4)).expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('CLOSED'));
    current = '2026-12-01 08:59:59';
    await request(app).delete(`/api/registrations/${beforeStart.registrationId}`).set(auth(5)).expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('CLOSED'));

    expect(registrationRow(database, atEnd.registrationId)).toMatchObject({ status: 'ADMITTED', updated_at: OPEN_NOW });
    expect(registrationRow(database, beforeStart.registrationId)).toMatchObject({ status: 'ADMITTED', updated_at: OPEN_NOW });
    expect(auditLogs(database).map(({ user_id, action }) => [user_id, action])).toEqual([
      [2, 'REGISTER'], [3, 'REGISTER'], [4, 'REGISTER'], [5, 'REGISTER'], [2, 'WITHDRAW'], [3, 'WITHDRAW'],
    ]);
  });

  it('活动为 DRAFT、CANCELLED 或报名窗口无法解析时返回 CLOSED 且无写入', async () => {
    const { app, database } = createFixture();
    insertActivity(database, { id: 2, capacity: 1, status: 'DRAFT' });
    insertActivity(database, { id: 3, capacity: 1, status: 'CANCELLED' });
    insertActivity(database, { id: 4, capacity: 1, registrationStart: '2026-02-30 00:00:00' });
    const inDraft = seedRegistration(database, { activityId: 2, userId: 2, status: 'WAITLISTED', waitlistSeq: 1 });
    const inCancelled = seedRegistration(database, { activityId: 3, userId: 3, status: 'ADMITTED' });
    const inUnparsable = seedRegistration(database, { activityId: 4, userId: 4, status: 'ADMITTED' });
    const before = snapshot(database);

    for (const [id, userId] of [[inDraft, 2], [inCancelled, 3], [inUnparsable, 4]]) {
      await request(app).delete(`/api/registrations/${id}`).set(auth(userId)).expect(409)
        .expect(({ body }) => expect(body.error.code).toBe('CLOSED'));
    }

    expect(snapshot(database)).toEqual(before);
  });

  it('本人记录已是终态时返回 INVALID_STATE，优先于窗口判定', async () => {
    const { app, database } = createFixture();
    insertActivity(database, { id: 2, capacity: 1, status: 'CANCELLED' });
    const cancelled = seedRegistration(database, { activityId: 2, userId: 2, status: 'CANCELLED', reasonCode: 'CANCELLED_BY_ADMIN' });
    const withdrawn = seedRegistration(database, { userId: 3, status: 'WITHDRAWN' });
    const left = seedRegistration(database, { userId: 4, status: 'WAITLIST_LEFT', waitlistSeq: 1 });
    const before = snapshot(database);

    // 已取消活动同时不满足窗口条件，仍先按终态返回 INVALID_STATE。
    for (const [id, userId] of [[cancelled, 2], [withdrawn, 3], [left, 4]]) {
      await request(app).delete(`/api/registrations/${id}`).set(auth(userId)).expect(409)
        .expect(({ body }) => expect(body.error.code).toBe('INVALID_STATE'));
    }

    expect(snapshot(database)).toEqual(before);
  });

  it('成功的退报事务只读取一次时钟', async () => {
    const clock = vi.fn(() => OPEN_NOW);
    const { app } = createFixture({ now: clock });
    const admitted = await register(app, 2);
    await register(app, 3);
    const readsBefore = clock.mock.calls.length;

    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ reasonCode: 'PROMOTED' }));

    expect(clock).toHaveBeenCalledTimes(readsBefore + 1);
  });

  it('注入时钟非法时退报返回 500，报名返回 CLOSED，两者均无写入', async () => {
    let current = OPEN_NOW;
    const { app, database } = createFixture({ now: () => current });
    const admitted = await register(app, 2);
    await register(app, 3);
    const before = snapshot(database);

    current = 'not-a-timestamp';
    await request(app).post('/api/activities/1/registrations').set(auth(4)).send({}).expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('CLOSED'));
    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(500)
      .expect(({ body }) => expect(body).toEqual(INTERNAL_ERROR));

    expect(snapshot(database)).toEqual(before);
  });

  it.each(['UNIQUE test fault', 'FOREIGN KEY test fault'])('递补审计写入失败（%s）时整笔回滚并返回通用 500', async (fault) => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);
    await register(app, 3);
    database.exec(`
      CREATE TRIGGER test_reject_promote
      BEFORE INSERT ON TBL_AUDIT_LOG
      WHEN NEW.action = 'PROMOTE'
      BEGIN
        SELECT RAISE(ABORT, '${fault}');
      END
    `);
    const before = snapshot(database);

    const response = await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(500);

    expect(response.body).toEqual(INTERNAL_ERROR);
    expect(JSON.stringify(response.body)).not.toMatch(/UNIQUE|FOREIGN KEY|PROMOTE/);
    // 先写的 WITHDRAW 也必须回滚。
    expect(snapshot(database)).toEqual(before);

    database.exec('DROP TRIGGER test_reject_promote');
    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'WITHDRAWN', reasonCode: 'PROMOTED' }));
    expect(auditLogs(database).map(({ action }) => action)).toEqual(['REGISTER', 'REGISTER', 'WITHDRAW', 'PROMOTE']);
  });
});

describe('AC-007 异常历史数据的处理', () => {
  it('本人候补序号为空时退报失败并整笔回滚', async () => {
    const { app, database } = createFixture();
    const broken = seedRegistration(database, { userId: 2, status: 'WAITLISTED', waitlistSeq: null });
    const before = snapshot(database);

    await request(app).delete(`/api/registrations/${broken}`).set(auth(2)).expect(500)
      .expect(({ body }) => expect(body).toEqual(INTERNAL_ERROR));

    expect(snapshot(database)).toEqual(before);
  });

  it.each([["'not-a-number'", 'text'], ['9007199254740992', 'integer'], ['NULL', 'null']])('同活动队列含非法序号 %s 时递补失败并整笔回滚', async (literal, expectedType) => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);
    await register(app, 3);
    // 合法的 1 号在排序上先于非法行；校验必须检查整个队列，而不是只看队首。
    seedLegacyWaitlistRow(database, 1, 4, literal);
    expect(database.prepare('SELECT typeof(waitlist_seq) AS type FROM TBL_REGISTRATION WHERE user_id = 4').get()).toEqual({ type: expectedType });
    const before = snapshot(database);

    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(500)
      .expect(({ body }) => expect(body).toEqual(INTERNAL_ERROR));

    expect(snapshot(database)).toEqual(before);
  });

  it('其他活动的非法候补行不影响本活动递补', async () => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);
    const waitlisted = await register(app, 3);
    insertActivity(database, { id: 2, capacity: 1 });
    seedLegacyWaitlistRow(database, 2, 4, "'not-a-number'");

    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toEqual({
        registrationId: admitted.registrationId, status: 'WITHDRAWN', promotedRegistrationId: waitlisted.registrationId, reasonCode: 'PROMOTED',
      }));
    expect(registrationRow(database, waitlisted.registrationId)).toMatchObject({ status: 'ADMITTED', waitlist_seq: 1 });
  });

  it('无空位时不扫描候补队列：存量超容且队列含非法行时仍可退报', async () => {
    const { app, database } = createFixture({ capacity: 2 });
    for (const userId of [2, 3, 4]) {
      seedRegistration(database, { userId, status: 'ADMITTED' });
    }
    seedLegacyWaitlistRow(database, 1, 5, "'not-a-number'");
    const auditsBefore = auditLogs(database).length;

    await request(app).delete('/api/registrations/1').set(auth(2)).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'WITHDRAWN', promotedRegistrationId: null }));

    expect(auditLogs(database).slice(auditsBefore).map(({ action }) => action)).toEqual(['WITHDRAW']);
  });

  it('报名行指向的活动已不存在时按数据一致性故障返回 500，不写退报结果', async () => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);
    // 仅测试连接临时关闭外键，构造悬空引用；生产 schema 与约束不变。
    database.pragma('foreign_keys = OFF');
    database.prepare('DELETE FROM TBL_ACTIVITY WHERE id = 1').run();
    database.pragma('foreign_keys = ON');
    const before = snapshot(database);

    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(500)
      .expect(({ body }) => expect(body).toEqual(INTERNAL_ERROR));

    expect(snapshot(database)).toEqual(before);
  });
});

describe('AC-012 / TC-012 退报的权限、输入与重复请求', () => {
  it('TC-012：非本人记录无论是否终态都返回 403 且无写入', async () => {
    const { app, database } = createFixture({ capacity: 2 });
    const admitted = await register(app, 2);
    const finished = seedRegistration(database, { userId: 3, status: 'WITHDRAWN' });
    const before = snapshot(database);

    for (const id of [admitted.registrationId, finished]) {
      await request(app).delete(`/api/registrations/${id}`).set(auth(4)).expect(403)
        .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    }

    expect(snapshot(database)).toEqual(before);
  });

  it('未登录返回 401，非学生角色返回 403，记录不存在返回 404', async () => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);
    const before = snapshot(database);
    const url = `/api/registrations/${admitted.registrationId}`;

    await request(app).delete(url).expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));
    await request(app).delete(url).set(ADMIN).expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    await request(app).delete(url).set(auth(15)).expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    await request(app).delete('/api/registrations/999').set(auth(3)).expect(404)
      .expect(({ body }) => expect(body.error.code).toBe('NOT_FOUND'));

    expect(snapshot(database)).toEqual(before);
  });

  it('已匹配端点的非法路径编号返回 400，权限策略未匹配的路径返回 404', async () => {
    const { app, database } = createFixture();
    await register(app, 2);
    const before = snapshot(database);

    for (const rawId of ['0', '01', '9007199254740992']) {
      await request(app).delete(`/api/registrations/${rawId}`).set(auth(2)).expect(400)
        .expect(({ body }) => expect(body.error.code).toBe('INVALID_INPUT'));
    }
    for (const rawId of ['abc', '-1', '1.5']) {
      await request(app).delete(`/api/registrations/${rawId}`).set(auth(2)).expect(404)
        .expect(({ body }) => expect(body.error.code).toBe('NOT_FOUND'));
    }

    expect(snapshot(database)).toEqual(before);
  });

  it('鉴权先于请求体解析，合法 JSON 请求体的字段被忽略', async () => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);
    const before = snapshot(database);
    const url = `/api/registrations/${admitted.registrationId}`;

    await request(app).delete(url).set('Content-Type', 'application/json').send('{"userId":').expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));
    // 沿用全局请求解析规则：已登录学生的畸形 JSON 由全局解析器返回 400。
    await request(app).delete(url).set(auth(2)).set('Content-Type', 'application/json').send('{"userId":').expect(400)
      .expect(({ body }) => expect(body.error.code).toBe('INVALID_INPUT'));
    await request(app).delete(url).set(auth(3)).send({ userId: 2 }).expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    expect(snapshot(database)).toEqual(before);

    await request(app).delete(url).set(auth(2)).send({ userId: 99 }).expect(200)
      .expect(({ body }) => expect(body).toEqual({
        registrationId: admitted.registrationId, status: 'WITHDRAWN', promotedRegistrationId: null, reasonCode: 'WITHDRAWN',
      }));
  });

  it('退报成功后重复请求返回 INVALID_STATE，开放窗口内同一学生再次报名返回 DUPLICATE', async () => {
    const { app, database } = createFixture();
    const admitted = await register(app, 2);
    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(200);
    const afterSuccess = snapshot(database);

    await request(app).delete(`/api/registrations/${admitted.registrationId}`).set(auth(2)).expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('INVALID_STATE'));
    await request(app).post('/api/activities/1/registrations').set(auth(2)).send({}).expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('DUPLICATE'));

    expect(snapshot(database)).toEqual(afterSuccess);
  });

  it('登录签发的学生 JWT 经正常入口完成退报', async () => {
    const { database } = createFixture();
    const passwordHash = await hashPassword('local_only_password');
    database.prepare(`INSERT INTO TBL_CREDENTIAL (user_id, password_hash, algorithm, failed_attempts, updated_at) VALUES (2, ?, 'bcrypt', 0, ?)`)
      .run(passwordHash, SEED_AT);
    // 关闭开发态身份，确保请求只能凭真实签发的 JWT 通过鉴权。
    const app = createApp(database, { now: () => OPEN_NOW, jwt: JWT, allowDevelopmentAuth: false });
    const login = await request(app).post('/api/auth/login').send({ username: 'student-2', password: 'local_only_password' }).expect(200);
    const bearer = { Authorization: `Bearer ${login.body.token}` };

    const registered = await request(app).post('/api/activities/1/registrations').set(bearer).send({}).expect(201);
    await request(app).delete(`/api/registrations/${registered.body.registrationId}`).set(bearer).expect(200)
      .expect(({ body }) => expect(body).toEqual({
        registrationId: registered.body.registrationId, status: 'WITHDRAWN', promotedRegistrationId: null, reasonCode: 'WITHDRAWN',
      }));
    await request(app).delete(`/api/registrations/${registered.body.registrationId}`).set(auth(2)).expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));
  });
});
