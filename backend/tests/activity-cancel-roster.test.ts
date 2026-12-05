import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';

const ADMIN_A = { Authorization: 'Bearer user-1' };
const ADMIN_B = { Authorization: 'Bearer user-2' };
const STUDENT = { Authorization: 'Bearer user-3' };
const SYS_ADMIN = { Authorization: 'Bearer user-4' };

function createFixture() {
  const database = new Database(':memory:');
  initializeDatabase(database);
  const user = database.prepare('INSERT INTO TBL_USER (id, username, role, student_no, created_at) VALUES (?, ?, ?, ?, ?)');
  user.run(1, 'admin-a', 'CLUB_ADMIN', null, '2026-12-01 00:00:00');
  user.run(2, 'admin-b', 'CLUB_ADMIN', null, '2026-12-01 00:00:00');
  user.run(3, 'student-a', 'STUDENT', '2027010101', '2026-12-01 00:00:00');
  user.run(4, 'sysadmin', 'SYS_ADMIN', null, '2026-12-01 00:00:00');
  user.run(5, 'student-b', 'STUDENT', '2027010102', '2026-12-01 00:00:00');

  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, '社团A', 1, '2026-12-01 00:00:00')").run();
  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (2, '社团B', 2, '2026-12-01 00:00:00')").run();

  const activity = database.prepare(`
    INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
    VALUES (?, ?, ?, 2, 'PUBLISHED', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A301', '2026-12-01 00:00:00')
  `);
  activity.run(1, 1, '社团A的活动');
  activity.run(2, 2, '社团B的活动');
  activity.run(3, 1, '社团A的空活动');

  const registration = database.prepare(`
    INSERT INTO TBL_REGISTRATION (id, activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  registration.run(1, 1, 3, 'ADMITTED', null, 'ADMITTED', '2026-12-01 10:00:00', '2026-12-01 10:00:00');
  registration.run(2, 1, 5, 'WAITLISTED', 1, 'WAITLISTED', '2026-12-01 10:05:00', '2026-12-01 10:05:00');

  return { database, app: createApp(database, { now: () => '2026-12-04 10:00:00' }) };
}

describe('AC-008 活动取消', () => {
  it('取消活动：报名批量置 CANCELLED，写 CANCEL 审计，活动转 CANCELLED', async () => {
    const { app, database } = createFixture();
    const result = await request(app).post('/api/activities/1/cancel').set(ADMIN_A).expect(200);
    expect(result.body).toMatchObject({ activityId: 1, affectedRegistrations: 2, alreadyCancelled: false });

    expect(database.prepare("SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = 1 AND status IN ('ADMITTED','WAITLISTED')").get())
      .toEqual({ count: 0 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG WHERE activity_id = 1 AND action = 'CANCEL'").get())
      .toEqual({ count: 2 });
    expect(database.prepare('SELECT status FROM TBL_ACTIVITY WHERE id = 1').get()).toEqual({ status: 'CANCELLED' });

    await request(app).post('/api/activities/1/registrations').set(STUDENT).send({})
      .expect(409).expect(({ body }) => expect(body.error.code).toBe('CLOSED'));
  });

  it('重复取消返回 200、affectedRegistrations=0，且不重复写审计', async () => {
    const { app, database } = createFixture();
    await request(app).post('/api/activities/1/cancel').set(ADMIN_A).expect(200);
    const again = await request(app).post('/api/activities/1/cancel').set(ADMIN_A).expect(200);
    expect(again.body).toMatchObject({ affectedRegistrations: 0, alreadyCancelled: true });
    expect(database.prepare("SELECT COUNT(*) AS count FROM TBL_AUDIT_LOG WHERE activity_id = 1").get()).toEqual({ count: 2 });
  });

  it('跨社团 403、活动不存在 404、学生 403', async () => {
    const { app } = createFixture();
    await request(app).post('/api/activities/1/cancel').set(ADMIN_B).expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    await request(app).post('/api/activities/999/cancel').set(ADMIN_A).expect(404);
    await request(app).post('/api/activities/1/cancel').set(STUDENT).expect(403);
  });

  it('系统管理员可取消任意社团活动', async () => {
    const { app } = createFixture();
    await request(app).post('/api/activities/1/cancel').set(SYS_ADMIN).expect(200)
      .expect(({ body }) => expect(body.affectedRegistrations).toBe(2));
  });
});

describe('AC-009 名单导出', () => {
  it('CSV 表头固定，按 ADMITTED → WAITLISTED 排序', async () => {
    const { app } = createFixture();
    const result = await request(app).get('/api/activities/1/roster').set(ADMIN_A).expect(200);
    expect(result.headers['content-type']).toContain('text/csv');
    expect(result.headers['content-disposition']).toContain('activity-1-roster-');

    const lines = result.text.trim().split('\n');
    expect(lines[0]).toBe('studentNo,username,status,waitlistSeq,createdAt');
    expect(lines[1]).toBe('2027010101,student-a,ADMITTED,,2026-12-01 10:00:00');
    expect(lines[2]).toBe('2027010102,student-b,WAITLISTED,1,2026-12-01 10:05:00');
    expect(result.text).not.toContain('password');
  });

  it('空名单只返回表头', async () => {
    const { app } = createFixture();
    const result = await request(app).get('/api/activities/3/roster').set(ADMIN_A).expect(200);
    expect(result.text.trim().split('\n')).toEqual(['studentNo,username,status,waitlistSeq,createdAt']);
  });

  it('跨社团 403、活动不存在 404、系统管理员可导出', async () => {
    const { app } = createFixture();
    await request(app).get('/api/activities/1/roster').set(ADMIN_B).expect(403);
    await request(app).get('/api/activities/999/roster').set(ADMIN_A).expect(404);
    await request(app).get('/api/activities/1/roster').set(SYS_ADMIN).expect(200);
  });
});
