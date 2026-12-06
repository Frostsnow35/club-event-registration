import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';

/** 非生产环境开发态身份：user-1 是该社团的社团管理员。 */
const ADMIN_AUTH = { Authorization: 'Bearer user-1' };

function createTestApp(now = '2026-12-03 12:00:00') {
  const database = new Database(':memory:');
  initializeDatabase(database);
  database.prepare("INSERT INTO TBL_USER (id, username, role, created_at) VALUES (1, 'admin', 'CLUB_ADMIN', '2026-12-01 09:00:00')").run();
  database.prepare("INSERT INTO TBL_USER (id, username, role, created_at) VALUES (2, 'student', 'STUDENT', '2026-12-01 09:00:00')").run();
  database.prepare("INSERT INTO TBL_CLUB (name, admin_user_id, created_at) VALUES ('测试社团', 1, '2026-12-01 09:00:00')").run();
  return { app: createApp(database, { now: () => now }), database };
}

describe('backend skeleton', () => {
  it('creates the three issue-scope tables with documented columns', () => {
    const { database } = createTestApp();
    const tables = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('TBL_ACTIVITY', 'TBL_REGISTRATION', 'TBL_AUDIT_LOG') ORDER BY name")
      .all() as Array<{ name: string }>;

    expect(tables.map(({ name }) => name)).toEqual([
      'TBL_ACTIVITY',
      'TBL_AUDIT_LOG',
      'TBL_REGISTRATION',
    ]);
    expect(database.prepare('PRAGMA table_info(TBL_ACTIVITY)').all()).toHaveLength(12);
    expect(database.prepare('PRAGMA table_info(TBL_REGISTRATION)').all()).toHaveLength(8);
    expect(database.prepare('PRAGMA table_info(TBL_AUDIT_LOG)').all()).toHaveLength(9);
  });

  it('supports activity create, list, detail, update and delete endpoints', async () => {
    const { app } = createTestApp();
    const payload = {
      clubId: 1,
      title: '招新说明会',
      capacity: 10,
      registrationStart: '2026-12-01 09:00:00',
      registrationEnd: '2026-12-05 18:00:00',
      eventStart: '2026-12-06 14:00:00',
      location: '教学楼 A301',
      description: '社团介绍与现场答疑',
    };

    const created = await request(app).post('/api/activities').set(ADMIN_AUTH).send(payload).expect(201);
    expect(created.body).toMatchObject({
      id: 1, title: payload.title, status: 'DRAFT',
      derivedStatus: 'REGISTRATION_CLOSED', validCount: 0, waitlistCount: 0,
    });
    await request(app).get('/api/activities').expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ total: 1, items: [{ id: 1, title: payload.title, derivedStatus: 'REGISTRATION_CLOSED' }] });
    });
    await request(app).get('/api/activities/1').expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ id: 1, title: payload.title });
    });
    await request(app).patch('/api/activities/1').set(ADMIN_AUTH).send({ description: '更新说明', expectedVersion: 1 }).expect(200);
    await request(app).patch('/api/activities/1').set(ADMIN_AUTH).send({ description: '过期更新', expectedVersion: 1 })
      .expect(409).expect(({ body }) => expect(body.error.code).toBe('VERSION_CONFLICT'));
    await request(app).delete('/api/activities/1').set(ADMIN_AUTH).expect(204);
    await request(app).get('/api/activities/1').expect(404);
  });

  it('API-004 derives clubId from the signed-in club admin instead of the request body', async () => {
    const { app, database } = createTestApp();
    database.prepare("INSERT INTO TBL_USER (id, username, role, created_at) VALUES (3, 'orphan', 'CLUB_ADMIN', '2026-12-01 09:00:00')").run();
    const payload = {
      title: '无 clubId 的活动',
      capacity: 10,
      registrationStart: '2026-12-01 09:00:00',
      registrationEnd: '2026-12-05 18:00:00',
      eventStart: '2026-12-06 14:00:00',
      location: '教学楼 A301',
    };

    const created = await request(app).post('/api/activities').set(ADMIN_AUTH).send(payload).expect(201);
    const row = database.prepare('SELECT club_id AS clubId FROM TBL_ACTIVITY WHERE id = ?').get(created.body.id) as { clubId: number };
    expect(row.clubId).toBe(1);

    await request(app).post('/api/activities')
      .set('Authorization', 'Bearer user-3')
      .send(payload)
      .expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
  });

  it('TC-001 / AC-003: publishes a draft, locks capacity, and allows registration', async () => {
    const { app } = createTestApp();
    const payload = {
      clubId: 1,
      title: '发布流程活动',
      capacity: 10,
      registrationStart: '2026-12-01 09:00:00',
      registrationEnd: '2026-12-05 18:00:00',
      eventStart: '2026-12-06 14:00:00',
      location: '教学楼 A301',
    };
    await request(app).post('/api/activities').set(ADMIN_AUTH).send(payload).expect(201);

    const published = await request(app).post('/api/activities/1/publish').set(ADMIN_AUTH).expect(200).expect(({ body }) => {
      expect(body.status).toBe('PUBLISHED');
      expect(body.derivedStatus).toBe('REGISTRATION_OPEN');
      expect(body.capacity).toBe(10);
    });
    expect(published.body).toMatchObject({ id: 1, capacity: 10 });

    await request(app).patch('/api/activities/1').set(ADMIN_AUTH).send({ capacity: 20 }).expect(409).expect(({ body }) => {
      expect(body.error.code).toBe('CAPACITY_LOCKED');
    });
    await request(app).get('/api/activities/1').expect(200).expect(({ body }) => {
      expect(body.capacity).toBe(10);
    });

    await request(app).post('/api/activities/1/publish').set(ADMIN_AUTH).expect(200).expect(({ body }) => {
      expect(body.status).toBe('PUBLISHED');
    });
    await request(app).post('/api/activities/1/registrations').set('Authorization', 'Bearer user-2').send({})
      .expect(201).expect(({ body }) => expect(body.reasonCode).toBe('ADMITTED'));
  });

  it('rejects publishing a cancelled activity and rejects invalid single-field time updates', async () => {
    const { app, database } = createTestApp();
    await request(app).post('/api/activities').set(ADMIN_AUTH).send({
      clubId: 1,
      title: '时间校验活动',
      capacity: 2,
      registrationStart: '2026-12-01 09:00:00',
      registrationEnd: '2026-12-05 18:00:00',
      eventStart: '2026-12-06 14:00:00',
      location: 'A301',
    }).expect(201);

    await request(app).patch('/api/activities/1').set(ADMIN_AUTH).send({ registrationStart: '2026-12-10 09:00:00' })
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('INVALID_TIME'));

    database.prepare("UPDATE TBL_ACTIVITY SET status = 'CANCELLED' WHERE id = 1").run();
    await request(app).post('/api/activities/1/publish').set(ADMIN_AUTH).expect(409).expect(({ body }) => {
      expect(body.error.code).toBe('INVALID_STATE');
    });
  });

  it('refuses to delete an activity that has registrations', async () => {
    const { app, database } = createTestApp();
    database.prepare(`
      INSERT INTO TBL_ACTIVITY (club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
      VALUES (1, '有报名的活动', 10, 'DRAFT', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A301', '2026-11-30 00:00:00')
    `).run();
    database.prepare(`
      INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, reason_code, created_at, updated_at)
      VALUES (1, 1, 'ADMITTED', 'ADMITTED', '2026-11-30 00:00:00', '2026-11-30 00:00:00')
    `).run();
    await request(app).delete('/api/activities/1').set(ADMIN_AUTH).expect(409).expect(({ body }) => {
      expect(body.error.code).toBe('ACTIVITY_IN_USE');
    });
  });

  it('exposes registration CRUD routes without making a capacity decision', async () => {
    const { app, database } = createTestApp();
    await request(app).post('/api/activities').set(ADMIN_AUTH).send({
      clubId: 1,
      title: '报名测试活动',
      capacity: 1,
      registrationStart: '2026-12-01 09:00:00',
      registrationEnd: '2026-12-05 18:00:00',
      eventStart: '2026-12-06 14:00:00',
      location: '教学楼 A301',
    }).expect(201);
    await request(app).post('/api/registrations').send({
      activityId: 1,
      userId: 2,
      status: 'WAITLISTED',
      waitlistSeq: 1,
      reasonCode: 'WAITLISTED',
    }).expect(201).expect(({ body }) => {
      expect(body).toMatchObject({ activityId: 1, userId: 2, status: 'WAITLISTED', waitlistSeq: 1 });
    });
    await request(app).post('/api/activities/1/registrations').set('Authorization', 'Bearer user-2').send({}).expect(409).expect(({ body }) => {
      expect(body.error.code).toBe('CLOSED');
    });
    await request(app).get('/api/registrations/1').expect(200);
    await request(app).get('/api/activities/1/waitlist').set(ADMIN_AUTH).expect(200).expect(({ body }) => {
      expect(body.items).toHaveLength(1);
    });
    await request(app).patch('/api/registrations/1').send({ reasonCode: 'UPDATED' }).expect(200);
    // 活动仍是草稿，不在报名窗口内：退报返回 CLOSED 且不写入。
    await request(app).delete('/api/registrations/1').set('Authorization', 'Bearer user-2').expect(409).expect(({ body }) => {
      expect(body.error.code).toBe('CLOSED');
    });
    expect(database.prepare('SELECT status, waitlist_seq FROM TBL_REGISTRATION WHERE id = 1').get())
      .toEqual({ status: 'WAITLISTED', waitlist_seq: 1 });

    await request(app).post('/api/activities/1/publish').set(ADMIN_AUTH).expect(200);
    await request(app).delete('/api/registrations/1').set('Authorization', 'Bearer user-2').expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ registrationId: 1, status: 'WAITLIST_LEFT', promotedRegistrationId: null, reasonCode: 'WAITLIST_LEFT' });
    });
    await request(app).get('/api/registrations/1').expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ id: 1, status: 'WAITLIST_LEFT', reasonCode: 'WAITLIST_LEFT', waitlistSeq: 1 });
    });
  });
});