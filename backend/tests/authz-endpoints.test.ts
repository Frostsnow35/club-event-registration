import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';

interface Fixture {
  database: Database.Database;
  app: ReturnType<typeof createApp>;
}

const ADMIN_A = { Authorization: 'Bearer user-1' };
const ADMIN_B = { Authorization: 'Bearer user-2' };
const STUDENT = { Authorization: 'Bearer user-3' };
const SYS_ADMIN = { Authorization: 'Bearer user-4' };

function createFixture(): Fixture {
  const database = new Database(':memory:');
  initializeDatabase(database);
  const user = database.prepare('INSERT INTO TBL_USER (id, username, role, created_at) VALUES (?, ?, ?, ?)');
  user.run(1, 'admin-a', 'CLUB_ADMIN', '2026-12-01 00:00:00');
  user.run(2, 'admin-b', 'CLUB_ADMIN', '2026-12-01 00:00:00');
  user.run(3, 'student-a', 'STUDENT', '2026-12-01 00:00:00');
  user.run(4, 'sysadmin', 'SYS_ADMIN', '2026-12-01 00:00:00');
  user.run(5, 'student-b', 'STUDENT', '2026-12-01 00:00:00');

  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, '社团A', 1, '2026-12-01 00:00:00')").run();
  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (2, '社团B', 2, '2026-12-01 00:00:00')").run();

  const activity = database.prepare(`
    INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
    VALUES (?, ?, ?, 10, 'DRAFT', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A301', '2026-12-01 00:00:00')
  `);
  activity.run(1, 2, '社团B的活动');
  activity.run(2, 1, '社团A的活动');

  database.prepare(`
    INSERT INTO TBL_REGISTRATION (id, activity_id, user_id, status, reason_code, created_at, updated_at)
    VALUES (1, 1, 5, 'ADMITTED', 'ADMITTED', '2026-12-01 00:00:00', '2026-12-01 00:00:00')
  `).run();

  return { database, app: createApp(database, { now: () => '2026-12-03 12:00:00' }) };
}

describe('AC-012 端点级鉴权与越权拦截', () => {
  it('未登录 401；学生调用管理员接口 403', async () => {
    const { app } = createFixture();
    await request(app).post('/api/activities').send({}).expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));
    await request(app).post('/api/activities').set(STUDENT).send({}).expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
  });

  it('社团管理员跨社团操作 403 且不产生数据变更', async () => {
    const { app, database } = createFixture();
    await request(app).patch('/api/activities/1').set(ADMIN_A).send({ title: '被篡改' }).expect(403);
    await request(app).post('/api/activities/1/publish').set(ADMIN_A).expect(403);
    await request(app).delete('/api/activities/1').set(ADMIN_A).expect(403);

    expect(database.prepare('SELECT title, status FROM TBL_ACTIVITY WHERE id = 1').get())
      .toEqual({ title: '社团B的活动', status: 'DRAFT' });
  });

  it('本社团管理员可操作；系统管理员不代管社团活动（403）', async () => {
    const { app } = createFixture();
    await request(app).patch('/api/activities/1').set(ADMIN_B).send({ title: '社团B改名' }).expect(200);
    await request(app).patch('/api/activities/2').set(ADMIN_A).send({ title: '社团A改名' }).expect(200);
    await request(app).patch('/api/activities/1').set(SYS_ADMIN).send({ title: '越权改名' }).expect(403);
  });

  it('学生 A 退报学生 B 的记录返回 403 且状态不变', async () => {
    const { app, database } = createFixture();
    await request(app).delete('/api/registrations/1').set(STUDENT).expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    expect(database.prepare('SELECT status FROM TBL_REGISTRATION WHERE id = 1').get())
      .toEqual({ status: 'ADMITTED' });
  });

  it('未声明的端点在鉴权层直接 404（默认拒绝）', async () => {
    const { app } = createFixture();
    await request(app).get('/api/clubs').set(ADMIN_A).expect(404)
      .expect(({ body }) => expect(body.error.code).toBe('NOT_FOUND'));
    await request(app).get('/api/activities/1/export').set(ADMIN_A).expect(404);
  });

  it('候补队列仅本社团管理员或系统管理员可读', async () => {
    const { app } = createFixture();
    await request(app).get('/api/activities/1/waitlist').set(ADMIN_A).expect(403);
    await request(app).get('/api/activities/1/waitlist').set(ADMIN_B).expect(200);
    await request(app).get('/api/activities/1/waitlist').set(SYS_ADMIN).expect(200);
  });

  it('API-017 本人报名只返回当前学生的记录并带活动信息', async () => {
    const { app, database } = createFixture();
    database.prepare(`
      INSERT INTO TBL_REGISTRATION (id, activity_id, user_id, status, reason_code, waitlist_seq, created_at, updated_at)
      VALUES (2, 2, 3, 'WAITLISTED', 'PROMOTED', 4, '2026-12-02 00:00:00', '2026-12-02 00:00:00')
    `).run();
    const response = await request(app).get('/api/registrations/mine').set(STUDENT).expect(200);
    expect(response.body.total).toBe(1);
    expect(response.body.items[0]).toMatchObject({
      id: 2,
      activityTitle: '社团A的活动',
      status: 'WAITLISTED',
      reasonCode: 'PROMOTED',
      waitlistSeq: 4,
      canWithdraw: true,
    });
    const other = await request(app).get('/api/registrations/mine').set({ Authorization: 'Bearer user-5' }).expect(200);
    expect(other.body.total).toBe(1);
    expect(other.body.items[0].id).toBe(1);
  });

  it('API-017 非学生角色 403，未登录 401', async () => {
    const { app } = createFixture();
    await request(app).get('/api/registrations/mine').expect(401);
    await request(app).get('/api/registrations/mine').set(ADMIN_B).expect(403);
    await request(app).get('/api/registrations/mine').set(SYS_ADMIN).expect(403);
  });
});
