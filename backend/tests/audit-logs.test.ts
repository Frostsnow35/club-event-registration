import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';

const SYS_ADMIN = { Authorization: 'Bearer user-1' };
const CLUB_ADMIN_A = { Authorization: 'Bearer user-2' };
const CLUB_ADMIN_B = { Authorization: 'Bearer user-3' };
const STUDENT = { Authorization: 'Bearer user-4' };

function createFixture() {
  const database = new Database(':memory:');
  initializeDatabase(database);
  const user = database.prepare('INSERT INTO TBL_USER (id, username, role, created_at) VALUES (?, ?, ?, ?)');
  user.run(1, 'sysadmin', 'SYS_ADMIN', '2026-12-01 08:00:00');
  user.run(2, 'admin-a', 'CLUB_ADMIN', '2026-12-01 08:00:00');
  user.run(3, 'admin-b', 'CLUB_ADMIN', '2026-12-01 08:00:00');
  user.run(4, 'student', 'STUDENT', '2026-12-01 08:00:00');
  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, '社团A', 2, '2026-12-01 08:00:00')").run();
  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (2, '社团B', 3, '2026-12-01 08:00:00')").run();
  const activity = database.prepare(`
    INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
    VALUES (?, 1, '活动A', 10, 'PUBLISHED', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A301', '2026-12-01 08:00:00')
  `);
  activity.run(1);
  activity.run(2);
  database.prepare("UPDATE TBL_ACTIVITY SET club_id = 2 WHERE id = 2").run();

  const log = database.prepare(`
    INSERT INTO TBL_AUDIT_LOG (activity_id, user_id, action, reason_code, capacity_snapshot, valid_count_snapshot, waitlist_seq_snapshot, created_at)
    VALUES (?, 4, ?, ?, 10, ?, ?, ?)
  `);
  log.run(1, 'REGISTER', 'ADMITTED', 1, null, '2026-12-02 09:00:00');
  log.run(1, 'WITHDRAW', 'WITHDRAWN', 0, 2, '2026-12-02 09:10:00');
  log.run(1, 'PROMOTE', 'PROMOTED', 1, null, '2026-12-02 09:11:00');
  log.run(2, 'CANCEL', 'CANCELLED', 0, null, '2026-12-03 09:00:00');

  return { app: createApp(database, { now: () => '2026-12-04 10:00:00' }), database };
}

describe('AC-010 / API-012 审计日志查询（Issue #12）', () => {
  it('系统管理员可查全部，四类动作字段完整且无空值', async () => {
    const { app } = createFixture();
    const response = await request(app).get('/api/audit-logs').set(SYS_ADMIN).expect(200);
    expect(response.body.total).toBe(4);
    expect(response.body.items).toHaveLength(4);
    for (const item of response.body.items) {
      expect(item).toMatchObject({
        id: expect.any(Number),
        activityId: expect.any(Number),
        userId: expect.any(Number),
        action: expect.stringMatching(/^(REGISTER|WITHDRAW|PROMOTE|CANCEL)$/),
        reasonCode: expect.any(String),
        capacitySnapshot: expect.any(Number),
        validCountSnapshot: expect.any(Number),
        createdAt: expect.any(String),
      });
    }
    expect(new Set(response.body.items.map((item: { action: string }) => item.action)).size).toBe(4);
  });

  it('社团管理员仅查本社团，学生 403', async () => {
    const { app } = createFixture();
    const own = await request(app).get('/api/audit-logs').set(CLUB_ADMIN_A).expect(200);
    expect(own.body.total).toBe(3);
    expect(own.body.items.every((item: { activityId: number }) => item.activityId === 1)).toBe(true);

    const other = await request(app).get('/api/audit-logs').set(CLUB_ADMIN_B).expect(200);
    expect(other.body.total).toBe(1);
    expect(other.body.items[0].activityId).toBe(2);

    await request(app).get('/api/audit-logs').set(STUDENT)
      .expect(403).expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    await request(app).get('/api/audit-logs').expect(401);
  });

  it('按 activityId 与 action 过滤，分页生效', async () => {
    const { app } = createFixture();
    const byActivity = await request(app).get('/api/audit-logs?activityId=1').set(SYS_ADMIN).expect(200);
    expect(byActivity.body.total).toBe(3);
    expect(byActivity.body.items.every((item: { activityId: number }) => item.activityId === 1)).toBe(true);

    const byAction = await request(app).get('/api/audit-logs?action=PROMOTE').set(SYS_ADMIN).expect(200);
    expect(byAction.body.total).toBe(1);
    expect(byAction.body.items[0].action).toBe('PROMOTE');

    const combined = await request(app).get('/api/audit-logs?activityId=1&action=WITHDRAW').set(SYS_ADMIN).expect(200);
    expect(combined.body.total).toBe(1);
    expect(combined.body.items[0].reasonCode).toBe('WITHDRAWN');

    const page1 = await request(app).get('/api/audit-logs?page=1&pageSize=2').set(SYS_ADMIN).expect(200);
    const page2 = await request(app).get('/api/audit-logs?page=2&pageSize=2').set(SYS_ADMIN).expect(200);
    expect(page1.body.total).toBe(4);
    expect(page1.body.items).toHaveLength(2);
    expect(page2.body.items).toHaveLength(2);
    expect(page1.body.items[0].id).toBeGreaterThan(page2.body.items[0].id);
  });

  it('非法过滤参数返回 400 INVALID_INPUT', async () => {
    const { app } = createFixture();
    for (const query of ['activityId=0', 'activityId=abc', 'action=DELETE', 'page=0', 'pageSize=101', 'page=1.5']) {
      await request(app).get(`/api/audit-logs?${query}`).set(SYS_ADMIN)
        .expect(400).expect(({ body }) => expect(body.error.code).toBe('INVALID_INPUT'));
    }
  });

  it('审计日志只增不改不删：无 PATCH/DELETE 路由', async () => {
    const { app } = createFixture();
    await request(app).patch('/api/audit-logs/1').set(SYS_ADMIN).send({}).expect(404);
    await request(app).delete('/api/audit-logs/1').set(SYS_ADMIN).expect(404);
  });
});
