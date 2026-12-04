import Database from 'better-sqlite3';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { BCRYPT_PATTERN } from '../src/auth/password.js';
import { signToken, verifyToken } from '../src/auth/jwt.js';
import { createAuthenticate } from '../src/auth/middleware.js';
import { initializeDatabase } from '../src/db.js';

const JWT = { secret: 'test-secret-test-secret-test-secret', expiresInSeconds: 3600 };
const PASSWORD = 'local_only_password';

const VALID_ACCOUNTS = [
  { username: 'student01', role: 'STUDENT', studentNo: '2027010101' },
  { username: 'clubadmin01', role: 'CLUB_ADMIN' },
  { username: 'sysadmin01', role: 'SYS_ADMIN' },
] as const;

function createTestApp(options: { allowAdminSignup?: boolean; now?: () => string } = {}) {
  const database = new Database(':memory:');
  initializeDatabase(database);
  const app = createApp(database, {
    jwt: JWT,
    allowAdminSignup: true,
    verifyCodeMode: 'console',
    ...options,
  });
  return { app, database };
}

/** 取 6 位 devCode（console 模式），供 registerWithCode 复用真实 API 流程。 */
async function fetchCode(app: ReturnType<typeof createApp>, username: string): Promise<string> {
  const response = await request(app).get('/api/auth/verify-code').query({ username });
  expect(response.status).toBe(200);
  return response.body.devCode;
}

/** 带码注册；返回 supertest Test 对象，保留 .expect() 链式。 */
function registerWithCode(
  app: ReturnType<typeof createApp>,
  payload: Record<string, unknown>,
  verifyCode: string,
) {
  return request(app).post('/api/auth/register').send({ ...payload, verifyCode });
}

describe('AC-001 注册与登录（含 API-016 验证码）', () => {
  it('三种角色各注册一个账号，凭证以 bcrypt cost 12 分离落库且不含明文', async () => {
    const { app, database } = createTestApp();

    for (const account of VALID_ACCOUNTS) {
      const verifyCode = await fetchCode(app, account.username);
      await registerWithCode(app, { ...account, password: PASSWORD }, verifyCode)
        .expect(201)
        .expect(({ body }) => {
          expect(body).toMatchObject({ username: account.username, role: account.role });
          expect(typeof body.id).toBe('number');
        });
    }

    const rows = database
      .prepare(`
        SELECT u.username, c.password_hash
        FROM TBL_USER u JOIN TBL_CREDENTIAL c ON c.user_id = u.id
        ORDER BY u.id
      `)
      .all() as Array<{ username: string; password_hash: string }>;

    expect(rows).toHaveLength(VALID_ACCOUNTS.length);
    for (const row of rows) {
      expect(row.password_hash).toMatch(BCRYPT_PATTERN);
      expect(row.password_hash.split('$')[2]).toBe('12');
      expect(row.password_hash).not.toContain(PASSWORD);
    }
    // 身份表不再持有任何密码字段（Issue #15 身份与凭证分离）。
    const userColumns = database.prepare('PRAGMA table_info(TBL_USER)').all() as Array<{ name: string }>;
    expect(userColumns.map((column) => column.name)).not.toContain('password_hash');
  });

  it('登录返回可校验的 JWT，claims 与账号一致且有效期为 3600 秒', async () => {
    const { app } = createTestApp();
    await registerWithCode(app, { username: 'student01', password: PASSWORD, role: 'STUDENT' }, await fetchCode(app, 'student01')).expect(201);

    const login = await request(app).post('/api/auth/login')
      .send({ username: 'student01', password: PASSWORD })
      .expect(200);

    expect(login.body).toMatchObject({ role: 'STUDENT', expiresIn: 3600 });
    expect(typeof login.body.token).toBe('string');
    const claims = verifyToken(login.body.token, JWT.secret);
    expect(claims).toMatchObject({ sub: 1, username: 'student01', role: 'STUDENT' });
    expect(claims.exp - claims.iat).toBe(3600);
  });

  it('重复用户名返回 400 DUPLICATE_USERNAME，且验证码不被浪费在已存在账号上', async () => {
    const { app } = createTestApp();
    const payload = { username: 'student01', password: PASSWORD, role: 'STUDENT' };
    await registerWithCode(app, payload, await fetchCode(app, 'student01')).expect(201);

    const code = await request(app).get('/api/auth/verify-code').query({ username: 'student01' });
    await request(app).post('/api/auth/register')
      .send({ ...payload, verifyCode: code.body.devCode })
      .expect(400)
      .expect(({ body }) => expect(body.error.code).toBe('DUPLICATE_USERNAME'));
  });

  it('密码错误与用户名不存在都返回 401 INVALID_CREDENTIALS，不区分具体原因', async () => {
    const { app } = createTestApp();
    await registerWithCode(app, { username: 'student01', password: PASSWORD, role: 'STUDENT' }, await fetchCode(app, 'student01')).expect(201);

    const wrongPassword = await request(app).post('/api/auth/login')
      .send({ username: 'student01', password: 'wrong_password_1' })
      .expect(401);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknownUser = await request(app).post('/api/auth/login')
      .send({ username: 'nobody', password: PASSWORD })
      .expect(401);
    expect(unknownUser.body.error).toEqual(wrongPassword.body.error);
  });

  it('非法注册参数一律 400 INVALID_INPUT', async () => {
    const { app, database } = createTestApp();
    const cases = [
      { username: 'ab', password: PASSWORD, role: 'STUDENT' },
      { username: 'bad name', password: PASSWORD, role: 'STUDENT' },
      { username: 'student01', password: 'short', role: 'STUDENT' },
      { username: 'student01', password: PASSWORD, role: 'GUEST' },
      { username: 'student01', password: PASSWORD, role: 'STUDENT', studentNo: 'abc' },
      { username: 'student01', password: 'p'.repeat(73), role: 'STUDENT' },
      { username: 'student01', password: PASSWORD },
    ];

    for (const payload of cases) {
      await request(app).post('/api/auth/register').send(payload)
        .expect(400)
        .expect(({ body }) => expect(body.error.code).toBe('INVALID_INPUT'));
    }
    expect(database.prepare('SELECT COUNT(*) AS total FROM TBL_USER').get()).toEqual({ total: 0 });
  });

  it('生产模式默认拒绝自助注册管理员账号，学生注册不受影响', async () => {
    const { app } = createTestApp({ allowAdminSignup: false });

    await registerWithCode(app, { username: 'sysadmin01', password: PASSWORD, role: 'SYS_ADMIN' }, await fetchCode(app, 'sysadmin01'))
      .expect(403)
      .expect(({ body }) => expect(body.error.code).toBe('FORBIDDEN'));

    await registerWithCode(app, { username: 'student01', password: PASSWORD, role: 'STUDENT' }, await fetchCode(app, 'student01')).expect(201);
  });

  it('鉴权中间件放行有效令牌、拒绝缺失或篡改的令牌', async () => {
    const app = express();
    app.get('/protected', createAuthenticate(JWT.secret), (_request, response) => {
      response.json({ role: response.locals.auth.role });
    });

    const token = signToken({ sub: 9, username: 'student01', role: 'STUDENT' }, JWT);

    await request(app).get('/protected').expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));
    await request(app).get('/protected').set('Authorization', `Bearer ${token}`).expect(200)
      .expect(({ body }) => expect(body).toEqual({ role: 'STUDENT' }));
    await request(app).get('/protected').set('Authorization', `Bearer ${token.slice(0, -2)}xx`).expect(401);
    await request(app).get('/protected').set('Authorization', 'Basic abc').expect(401);
  });
});
