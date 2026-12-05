import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';
import { formatShanghaiNow } from '../src/types.js';

const OPEN_NOW = '2026-12-03 12:00:00';
const OPEN_START = '2026-12-01 09:00:00';
const OPEN_END = '2026-12-05 18:00:00';
const CLOSED_NOW = '2026-12-06 12:00:00';

function createRegistrationApp({ capacity = 10, now = OPEN_NOW } = {}) {
  const database = new Database(':memory:');
  initializeDatabase(database);
  for (let id = 1; id <= 50; id += 1) {
    database.prepare(`
      INSERT INTO TBL_USER (id, username, role, created_at)
      VALUES (?, ?, 'STUDENT', ?)
    `).run(id, `student-${id}`, OPEN_START);
  }
  database.prepare(`
    INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at)
    VALUES (1, '测试社团', 1, ?)
  `).run(OPEN_START);
  database.prepare(`
    INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, description, created_at)
    VALUES (1, 1, '并发测试活动', ?, 'PUBLISHED', ?, ?, ?, 'A301', '并发与边界测试', ?)
  `).run(capacity, OPEN_START, OPEN_END, '2026-12-10 19:00:00', OPEN_START);
  return { app: createApp(database, { now: () => now, allowDevelopmentAuth: true }), database };
}

function auth(userId: number) {
  return { Authorization: `Bearer user-${userId}` };
}

describe('registration engine', () => {
  it('formats the real clock in Asia/Shanghai instead of UTC', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T12:30:00Z'));
    try {
      expect(formatShanghaiNow()).toBe('2026-12-03 20:30:00');
    } finally {
      vi.useRealTimers();
    }
  });

  it('accepts a registration inside the Asia/Shanghai window using the real clock', async () => {
    const database = new Database(':memory:');
    initializeDatabase(database);
    database.prepare(`
      INSERT INTO TBL_USER (id, username, role, created_at)
      VALUES (1, 'student-1', 'STUDENT', ?)
    `).run(OPEN_START);
    database.prepare(`
      INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at)
      VALUES (1, '测试社团', 1, ?)
    `).run(OPEN_START);
    database.prepare(`
      INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, description, created_at)
      VALUES (1, 1, '东八区窗口活动', 10, 'PUBLISHED', ?, ?, ?, 'A301', '', ?)
    `).run('2026-12-03 20:00:00', '2026-12-03 21:00:00', '2026-12-10 19:00:00', OPEN_START);

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T12:30:00Z'));
    try {
      const app = createApp(database);
      await request(app).post('/api/activities/1/registrations').set(auth(1)).send({}).expect(201);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects development identities when production authentication is not configured', async () => {
    const { database } = createRegistrationApp({ capacity: 10 });
    const productionApp = createApp(database, { now: () => OPEN_NOW, allowDevelopmentAuth: false });
    await request(productionApp)
      .post('/api/activities/1/registrations')
      .set(auth(1))
      .send({})
      .expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));
    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION').get()).toEqual({ count: 0 });
  });

  it('TC-017: disables skeleton registration writes in production mode', async () => {
    const { database } = createRegistrationApp({ capacity: 10 });
    const existing = database.prepare(`
      INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, reason_code, created_at, updated_at)
      VALUES (1, 2, 'ADMITTED', 'ADMITTED', ?, ?)
    `).run(OPEN_NOW, OPEN_NOW);
    const registrationId = Number(existing.lastInsertRowid);
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    let productionApp: ReturnType<typeof createApp>;
    try {
      productionApp = createApp(database, {
        now: () => OPEN_NOW,
        // 生产模式必须显式提供 JWT 配置，否则创建应用即失败（#8）。
        jwt: { secret: 'test-secret-test-secret-test-secret', expiresInSeconds: 3600 },
      });
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
    }

    await request(productionApp).post('/api/registrations').send({
      activityId: 1,
      userId: 3,
      status: 'ADMITTED',
      reasonCode: 'ADMITTED',
    }).expect(404);
    await request(productionApp).get(`/api/registrations/${registrationId}`).expect(404);
    await request(productionApp).patch(`/api/registrations/${registrationId}`).send({ status: 'WITHDRAWN' }).expect(404);
    await request(productionApp).delete(`/api/registrations/${registrationId}`).expect(401);

    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = 1').get()).toEqual({ count: 1 });
    expect(database.prepare('SELECT status FROM TBL_REGISTRATION WHERE id = ?').get(registrationId)).toEqual({ status: 'ADMITTED' });
  });

  it('rejects non-student roles from the student registration endpoint', async () => {
    const { app, database } = createRegistrationApp({ capacity: 10 });
    database.prepare("UPDATE TBL_USER SET role = 'CLUB_ADMIN' WHERE id = 1").run();
    await request(app)
      .post('/api/activities/1/registrations')
      .set(auth(1))
      .send({})
      .expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION').get()).toEqual({ count: 0 });
  });

  it('rejects missing identity and client-supplied registration decisions', async () => {
    const { app, database } = createRegistrationApp({ capacity: 10 });
    await request(app)
      .post('/api/activities/1/registrations')
      .send({})
      .expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));
    await request(app)
      .post('/api/activities/1/registrations')
      .set(auth(1))
      .send({ userId: 2, status: 'ADMITTED', waitlistSeq: 1 })
      .expect(400)
      .expect(({ body }) => expect(body.error.code).toBe('INVALID_INPUT'));
    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION').get()).toEqual({ count: 0 });
  });

  it('TC-004: same user repeated 100 times creates one record and returns 99 duplicates', async () => {
    const { app, database } = createRegistrationApp({ capacity: 10 });
    const responses = await Promise.all(
      Array.from({ length: 100 }, () => request(app).post('/api/activities/1/registrations').set(auth(1)).send({})),
    );

    expect(responses.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(responses.filter(({ status, body }) => status === 409 && body.error.code === 'DUPLICATE')).toHaveLength(99);
    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = 1').get()).toEqual({ count: 1 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG WHERE activity_id = 1 AND action = 'REGISTER'").get()).toEqual({ count: 1 });
  });

  it('TC-005: registration after the deadline returns CLOSED without changing data', async () => {
    const { app, database } = createRegistrationApp({ now: CLOSED_NOW });
    await request(app)
      .post('/api/activities/1/registrations')
      .set(auth(1))
      .send({})
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('CLOSED'));

    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION').get()).toEqual({ count: 0 });
    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG').get()).toEqual({ count: 0 });
  });

  it('TC-011: 50 concurrent students produce 10 admitted, 40 waitlisted, and continuous queue numbers', async () => {
    const { app, database } = createRegistrationApp({ capacity: 10 });
    const responses = await Promise.all(
      Array.from({ length: 50 }, (_, index) => request(app)
        .post('/api/activities/1/registrations')
        .set(auth(index + 1))
        .send({})),
    );

    expect(responses.filter(({ status, body }) => status === 201 && body.reasonCode === 'ADMITTED')).toHaveLength(10);
    expect(responses.filter(({ status, body }) => status === 201 && body.reasonCode === 'WAITLISTED')).toHaveLength(40);
    expect(database.prepare("SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = 1 AND status = 'ADMITTED'").get()).toEqual({ count: 10 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = 1 AND status = 'WAITLISTED'").get()).toEqual({ count: 40 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG WHERE activity_id = 1 AND action = 'REGISTER'").get()).toEqual({ count: 50 });

    const waitlist = database.prepare("SELECT waitlist_seq AS seq FROM TBL_REGISTRATION WHERE activity_id = 1 AND status = 'WAITLISTED' ORDER BY waitlist_seq").all() as Array<{ seq: number }>;
    expect(waitlist.map(({ seq }) => seq)).toEqual(Array.from({ length: 40 }, (_, index) => index + 1));
  });

  it('TC-012: a student cannot withdraw another student\'s registration', async () => {
    const { app, database } = createRegistrationApp({ capacity: 1 });
    const created = await request(app).post('/api/activities/1/registrations').set(auth(1)).send({}).expect(201);
    const registrationId = created.body.registrationId as number;

    await request(app)
      .delete(`/api/registrations/${registrationId}`)
      .set(auth(2))
      .expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));

    expect(database.prepare('SELECT status, user_id FROM TBL_REGISTRATION WHERE id = ?').get(registrationId)).toEqual({ status: 'ADMITTED', user_id: 1 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG WHERE action = 'WITHDRAW'").get()).toEqual({ count: 0 });
  });

  it('withdraws an admitted student and promotes the first waitlisted student in one transaction', async () => {
    const { app, database } = createRegistrationApp({ capacity: 1 });
    const admitted = await request(app).post('/api/activities/1/registrations').set(auth(1)).send({}).expect(201);
    const waitlisted = await request(app).post('/api/activities/1/registrations').set(auth(2)).send({}).expect(201);
    expect(waitlisted.body).toMatchObject({ reasonCode: 'WAITLISTED', waitlistSeq: 1 });

    await request(app)
      .delete(`/api/registrations/${admitted.body.registrationId}`)
      .set(auth(1))
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'WITHDRAWN', promotedRegistrationId: waitlisted.body.registrationId, reasonCode: 'PROMOTED' }));

    expect(database.prepare('SELECT status, waitlist_seq FROM TBL_REGISTRATION WHERE id = ?').get(admitted.body.registrationId)).toEqual({ status: 'WITHDRAWN', waitlist_seq: null });
    // 递补者保留历史候补号；API-008 用同活动全部非空序号计算下一个号码。
    expect(database.prepare('SELECT status, waitlist_seq, reason_code FROM TBL_REGISTRATION WHERE id = ?').get(waitlisted.body.registrationId)).toEqual({ status: 'ADMITTED', waitlist_seq: 1, reason_code: 'PROMOTED' });

    const next = await request(app).post('/api/activities/1/registrations').set(auth(3)).send({}).expect(201);
    expect(next.body).toMatchObject({ reasonCode: 'WAITLISTED', waitlistSeq: 2 });
    expect(database.prepare("SELECT action, COUNT(*) AS count FROM TBL_AUDIT_LOG WHERE activity_id = 1 GROUP BY action ORDER BY action").all()).toEqual([
      { action: 'PROMOTE', count: 1 },
      { action: 'REGISTER', count: 3 },
      { action: 'WITHDRAW', count: 1 },
    ]);
  });
});
