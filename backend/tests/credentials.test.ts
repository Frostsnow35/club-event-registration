import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';
import { hashCode, generateCode, VerifyCodeRepository } from '../src/auth/verify-code.js';

const JWT = { secret: 'test-secret-test-secret-test-secret', expiresInSeconds: 3600 };
const PASSWORD = 'local_only_password';
/** 东八区基准时钟，注入后所有时间断言固定。 */
const BASE_MS = Date.parse('2026-12-04T10:00:00+08:00');
const china = (ms: number): string => new Date(ms).toLocaleString('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
}).replace('T', ' ');

function createFixture() {
  const database = new Database(':memory:');
  initializeDatabase(database);
  let currentMs = BASE_MS;
  const app = createApp(database, {
    jwt: JWT,
    allowAdminSignup: true,
    verifyCodeMode: 'console',
    now: () => china(currentMs),
  });
  return { app, database, advance: (ms: number) => { currentMs += ms; } };
}

async function requestCode(app: ReturnType<typeof createApp>, username: string) {
  return request(app).get('/api/auth/verify-code').query({ username });
}

function register(app: ReturnType<typeof createApp>, username: string, code: string) {
  return request(app).post('/api/auth/register').send({
    username, password: PASSWORD, role: 'STUDENT', verifyCode: code,
  });
}

describe('AC-018 注册验证码与凭证安全（Issue #15）', () => {
  it('验证码只存 code_hash，明文码不落库', async () => {
    const { app, database } = createFixture();
    const issued = await requestCode(app, 'student01');
    expect(issued.status).toBe(200);
    expect(issued.body.devCode).toMatch(/^\d{6}$/);
    expect(issued.body.expiresInSeconds).toBe(300);

    const rows = database.prepare('SELECT * FROM TBL_VERIFY_CODE').all() as Array<{ code_hash: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].code_hash).toBe(hashCode(issued.body.devCode));
    expect(rows[0].code_hash).not.toContain(issued.body.devCode);
    expect(generateCode()).toMatch(/^\d{6}$/);
  });

  it('无码、错码、过期、已用分别返回对应错误码', async () => {
    const { app, advance } = createFixture();

    // 无码：未申请验证码直接注册。
    await register(app, 'nocode', '123456')
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('INVALID_CODE'));

    // 错码：6 位但不匹配。
    await requestCode(app, 'wrong_code');
    await register(app, 'wrong_code', '000000')
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('INVALID_CODE'));

    // 过期：前进 5 分钟 1 秒。
    await requestCode(app, 'expired_code');
    const expired = await requestCode(app, 'expired_code'); // 重发消费旧码
    advance(5 * 60 * 1000 + 1000);
    await register(app, 'expired_code', expired.body.devCode)
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('CODE_EXPIRED'));

    // 已用：成功注册后同码再用一次。
    await requestCode(app, 'used_code');
    const used = await requestCode(app, 'used_code');
    await register(app, 'used_code', used.body.devCode).expect(201);
    // API 层：已存在的用户名先命中重复检查，不会浪费验证码。
    await register(app, 'used_code', used.body.devCode)
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('DUPLICATE_USERNAME'));
    // 仓储层：已消费的码重放返回 CODE_USED（码与用户名绑定，不会被重复用户名检查遮蔽）。
    const { database } = createFixture();
    const repository = new VerifyCodeRepository(database);
    const fresh = repository.issue('replay_user', BASE_MS);
    expect(repository.consume('replay_user', fresh, BASE_MS)).toBeNull();
    expect(repository.consume('replay_user', fresh, BASE_MS)).toBe('CODE_USED');
  });

  it('同一目标只保留一个有效码：重发后旧码失效', async () => {
    const { app, database } = createFixture();
    const first = await requestCode(app, 'student01');
    const second = await requestCode(app, 'student01');
    expect(second.body.devCode).not.toBe(first.body.devCode);

    const active = database.prepare(`
      SELECT COUNT(*) AS count FROM TBL_VERIFY_CODE
      WHERE target_username = 'student01' AND consumed_at IS NULL
    `).get() as { count: number };
    expect(active.count).toBe(1);

    await register(app, 'student01', first.body.devCode)
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('CODE_USED'));
    await register(app, 'student01', second.body.devCode).expect(201);
  });

  it('验证码最多 5 次尝试，超限返回 TOO_MANY_ATTEMPTS', async () => {
    const { app } = createFixture();
    await requestCode(app, 'student01');
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await register(app, 'student01', '999999')
        .expect(400).expect(({ body }) => expect(body.error.code).toBe('INVALID_CODE'));
    }
    await register(app, 'student01', '999999')
      .expect(400).expect(({ body }) => expect(body.error.code).toBe('TOO_MANY_ATTEMPTS'));
  });

  it('连续 5 次登录失败锁定 15 分钟，锁定期间正确密码也拒绝', async () => {
    const { app, advance } = createFixture();
    const issued = await requestCode(app, 'student01');
    await register(app, 'student01', issued.body.devCode).expect(201);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await request(app).post('/api/auth/login')
        .send({ username: 'student01', password: 'wrong_password' })
        .expect(401).expect(({ body }) => expect(body.error.code).toBe('INVALID_CREDENTIALS'));
    }

    await request(app).post('/api/auth/login')
      .send({ username: 'student01', password: PASSWORD })
      .expect(423).expect(({ body }) => expect(body.error.code).toBe('ACCOUNT_LOCKED'));

    // 锁定期满后重置计数，正确密码可登录。
    advance(15 * 60 * 1000 + 1000);
    await request(app).post('/api/auth/login')
      .send({ username: 'student01', password: PASSWORD })
      .expect(200);
  });

  it('非 console 模式不回显 devCode（生产安全）', async () => {
    const database = new Database(':memory:');
    initializeDatabase(database);
    const app = createApp(database, { jwt: JWT, verifyCodeMode: 'disabled' });
    const issued = await requestCode(app, 'student01');
    expect(issued.status).toBe(200);
    expect(issued.body.devCode).toBeUndefined();
    expect(issued.body.expiresInSeconds).toBe(300);
  });
});
