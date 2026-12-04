import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';

const SYS_ADMIN = { Authorization: 'Bearer user-3' };
const CLUB_ADMIN = { Authorization: 'Bearer user-1' };
const STUDENT = { Authorization: 'Bearer user-2' };

function createFixture() {
  const database = new Database(':memory:');
  initializeDatabase(database);
  const user = database.prepare('INSERT INTO TBL_USER (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)');
  user.run(1, 'admin-a', 'x', 'CLUB_ADMIN', '2026-12-01 00:00:00');
  user.run(2, 'student-a', 'x', 'STUDENT', '2026-12-01 00:00:00');
  user.run(3, 'sysadmin', 'x', 'SYS_ADMIN', '2026-12-01 00:00:00');
  user.run(4, 'new-admin', 'x', 'STUDENT', '2026-12-01 00:00:00');
  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, '既有社团', 1, '2026-12-01 00:00:00')").run();

  return { database, app: createApp(database, { now: () => '2026-12-04 10:00:00' }) };
}

describe('AC-002 创建社团并指派管理员', () => {
  it('系统管理员创建社团，被指派用户角色变为 CLUB_ADMIN', async () => {
    const { app, database } = createFixture();
    await request(app).post('/api/clubs').set(SYS_ADMIN)
      .send({ name: '计算机协会', adminUsername: 'new-admin' })
      .expect(201)
      .expect(({ body }) => {
        expect(body).toMatchObject({ name: '计算机协会', adminUserId: 4 });
        expect(typeof body.id).toBe('number');
      });

    expect(database.prepare('SELECT role FROM TBL_USER WHERE id = 4').get()).toEqual({ role: 'CLUB_ADMIN' });
    expect(database.prepare('SELECT name, admin_user_id FROM TBL_CLUB WHERE admin_user_id = 4').get())
      .toEqual({ name: '计算机协会', admin_user_id: 4 });
  });

  it('重名社团返回 400 DUPLICATE_CLUB，且不产生新行', async () => {
    const { app, database } = createFixture();
    await request(app).post('/api/clubs').set(SYS_ADMIN)
      .send({ name: '既有社团', adminUsername: 'new-admin' })
      .expect(400)
      .expect(({ body }) => expect(body.error.code).toBe('DUPLICATE_CLUB'));

    expect(database.prepare('SELECT COUNT(*) AS total FROM TBL_CLUB').get()).toEqual({ total: 1 });
    expect(database.prepare('SELECT role FROM TBL_USER WHERE id = 4').get()).toEqual({ role: 'STUDENT' });
  });

  it('被指派账号不存在返回 404，且不写入社团', async () => {
    const { app, database } = createFixture();
    await request(app).post('/api/clubs').set(SYS_ADMIN)
      .send({ name: '新社团', adminUsername: 'nobody' })
      .expect(404)
      .expect(({ body }) => expect(body.error.code).toBe('NOT_FOUND'));
    expect(database.prepare('SELECT COUNT(*) AS total FROM TBL_CLUB').get()).toEqual({ total: 1 });
  });

  it('非系统管理员调用返回 403', async () => {
    const { app } = createFixture();
    for (const auth of [CLUB_ADMIN, STUDENT]) {
      await request(app).post('/api/clubs').set(auth)
        .send({ name: '越权社团', adminUsername: 'new-admin' })
        .expect(403)
        .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));
    }
  });

  it('未登录返回 401，参数非法返回 400', async () => {
    const { app } = createFixture();
    await request(app).post('/api/clubs').send({ name: '社团', adminUsername: 'new-admin' }).expect(401);

    await request(app).post('/api/clubs').set(SYS_ADMIN).send({ name: 'x', adminUsername: 'new-admin' })
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('INVALID_INPUT'));
    await request(app).post('/api/clubs').set(SYS_ADMIN).send({ name: '合法名称' })
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('INVALID_INPUT'));
  });
});
