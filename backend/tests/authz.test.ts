import Database from 'better-sqlite3';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createAuthorizer } from '../src/auth/authorize.js';
import { signToken, type Role } from '../src/auth/jwt.js';
import { initializeDatabase } from '../src/db.js';

const JWT = { secret: 'test-secret-test-secret-test-secret', expiresInSeconds: 3600 };

const USERS: Array<{ id: number; role: Role }> = [
  { id: 1, role: 'CLUB_ADMIN' },
  { id: 2, role: 'STUDENT' },
  { id: 3, role: 'SYS_ADMIN' },
];

function createFixture(options: { allowDevelopmentAuth?: boolean; allowDevelopmentSkeleton?: boolean } = {}) {
  const database = new Database(':memory:');
  initializeDatabase(database);
  for (const user of USERS) {
    database.prepare('INSERT INTO TBL_USER (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, `user${user.id}`, 'unused', user.role, '2026-12-01 00:00:00');
  }

  const app = express();
  app.use('/api', createAuthorizer({
    database,
    jwt: JWT,
    allowDevelopmentAuth: options.allowDevelopmentAuth ?? true,
    allowDevelopmentSkeleton: options.allowDevelopmentSkeleton ?? true,
  }));
  app.get('/api/activities', (_request, response) => response.json({ ok: true }));
  app.post('/api/activities', (_request, response) => response.json({ role: response.locals.auth.role }));
  app.post('/api/activities/1/registrations', (_request, response) => response.json({ role: response.locals.auth.role }));
  app.delete('/api/registrations/1', (_request, response) => response.json({ role: response.locals.auth.role }));
  app.post('/api/registrations', (_request, response) => response.json({ ok: true }));

  return { app, database };
}

const bearer = (role: Role, sub = 9) => `Bearer ${signToken({ sub, username: `u${sub}`, role }, JWT)}`;
const devBearer = (id: number) => `Bearer user-${id}`;

describe('AC-012 鉴权与默认拒绝', () => {
  it('公开端点无需令牌即可访问', async () => {
    const { app } = createFixture();
    await request(app).get('/api/activities').expect(200);
  });

  it('未声明的 /api 端点一律 404（默认拒绝）', async () => {
    const { app } = createFixture();
    await request(app).get('/api/unknown').expect(404)
      .expect(({ body }) => expect(body.error.code).toBe('NOT_FOUND'));
    await request(app).post('/api/activities/1/close').set('Authorization', bearer('SYS_ADMIN')).expect(404);
  });

  it('缺少令牌或令牌过期返回 401', async () => {
    const { app } = createFixture();
    await request(app).post('/api/activities').expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));

    const expired = signToken({ sub: 1, username: 'user1', role: 'CLUB_ADMIN' }, JWT, Math.floor(Date.now() / 1000) - 7_200);
    await request(app).post('/api/activities').set('Authorization', `Bearer ${expired}`).expect(401)
      .expect(({ body }) => expect(body.error.message).toContain('过期'));
  });

  it('学生访问管理员端点为 403，管理员放行并注入身份', async () => {
    const { app } = createFixture();
    await request(app).post('/api/activities').set('Authorization', bearer('STUDENT', 2)).expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));

    await request(app).post('/api/activities').set('Authorization', bearer('CLUB_ADMIN', 1)).expect(200)
      .expect(({ body }) => expect(body.role).toBe('CLUB_ADMIN'));
  });

  it('学生可报名，管理员不可报名', async () => {
    const { app } = createFixture();
    await request(app).post('/api/activities/1/registrations').set('Authorization', bearer('STUDENT', 2)).expect(200);
    await request(app).post('/api/activities/1/registrations').set('Authorization', bearer('CLUB_ADMIN', 1)).expect(403);
  });

  it('非生产兼容开发态令牌，关闭后不再接受', async () => {
    const { app } = createFixture();
    await request(app).post('/api/activities').set('Authorization', devBearer(1)).expect(200);

    const strict = createFixture({ allowDevelopmentAuth: false });
    await request(strict.app).post('/api/activities').set('Authorization', devBearer(1)).expect(401);
  });

  it('内部骨架路由仅在非生产开放', async () => {
    const { app } = createFixture();
    await request(app).post('/api/registrations').expect(200);

    const production = createFixture({ allowDevelopmentSkeleton: false });
    await request(production.app).post('/api/registrations').expect(404);
  });

  it('退报端点只放行学生（本人校验由端点负责）', async () => {
    const { app } = createFixture();
    await request(app).delete('/api/registrations/1').set('Authorization', bearer('STUDENT', 2)).expect(200);
    await request(app).delete('/api/registrations/1').set('Authorization', bearer('CLUB_ADMIN', 1)).expect(403);
  });
});
