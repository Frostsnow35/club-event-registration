#!/usr/bin/env node
/** 真实 HTTP 验收：并发零超卖、幂等、FIFO 递补、越权拦截、活动取消。 */

import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const API = process.env.API_BASE ?? 'http://localhost:3000';
const PASSWORD = process.env.SEED_PASSWORD ?? 'dev_only_password';
const OUT = fileURLToPath(new URL('../docs/demo/acceptance/', import.meta.url));
const PREFIX = `acc${Date.now().toString().slice(-6)}`;
const CAPACITY = 10;
const CONCURRENCY = 50;

async function api(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = text;
  }
  return { status: response.status, ok: response.ok, payload };
}

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} — ${detail}`);
}

async function login(username) {
  const result = await api('/api/auth/login', { method: 'POST', body: { username, password: PASSWORD } });
  if (!result.ok) throw new Error(`登录失败 ${username}: ${result.status} ${JSON.stringify(result.payload)}`);
  return result.payload.token;
}

async function ensureStudent(index) {
  const username = `${PREFIX}_s${String(index).padStart(2, '0')}`;
  try {
    return { username, token: await login(username) };
  } catch {
    const code = await api(`/api/auth/verify-code?username=${encodeURIComponent(username)}`);
    if (!code.ok || !code.payload.devCode) throw new Error(`验证码不可用 ${username}`);
    const registered = await api('/api/auth/register', {
      method: 'POST',
      body: {
        username,
        password: PASSWORD,
        role: 'STUDENT',
        studentNo: `20${PREFIX.slice(3)}${String(index).padStart(3, '0')}`,
        verifyCode: code.payload.devCode,
      },
    });
    if (!registered.ok) throw new Error(`注册失败 ${username}: ${JSON.stringify(registered.payload)}`);
    return { username, token: await login(username) };
  }
}

async function createActivity(adminToken, title, capacity) {
  const created = await api('/api/activities', {
    method: 'POST',
    token: adminToken,
    body: {
      title,
      capacity,
      registrationStart: '2026-12-06 00:00:00',
      registrationEnd: '2026-12-31 23:59:59',
      eventStart: '2026-12-31 19:00:00',
      location: 'A301',
    },
  });
  if (!created.ok) throw new Error(`创建活动失败: ${JSON.stringify(created.payload)}`);
  const published = await api(`/api/activities/${created.payload.id}/publish`, { method: 'POST', token: adminToken, body: {} });
  if (!published.ok) throw new Error(`发布活动失败: ${JSON.stringify(published.payload)}`);
  return created.payload.id;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const adminToken = await login('clubadmin');
  const sysToken = await login('sysadmin');

  const students = [];
  for (let start = 1; start <= CONCURRENCY; start += 10) {
    const batch = await Promise.all(
      Array.from({ length: 10 }, (_, offset) => ensureStudent(start + offset)),
    );
    students.push(...batch);
  }
  check('准备 50 个独立学生账号', students.length === CONCURRENCY, `实际 ${students.length} 个`);

  const activityId = await createActivity(adminToken, `并发验收-${PREFIX}`, CAPACITY);
  check('创建并发布容量 10 活动', true, `活动 ID=${activityId}`);

  // 同一 tick 发起 50 个请求，避免串行掩盖写锁竞争。
  const responses = await Promise.all(students.map((student) =>
    api(`/api/activities/${activityId}/registrations`, { method: 'POST', token: student.token, body: {} }),
  ));
  const admitted = responses.filter((item) => item.status === 201 && item.payload.reasonCode === 'ADMITTED');
  const waitlisted = responses.filter((item) => item.status === 201 && item.payload.reasonCode === 'WAITLISTED');
  const other = responses.filter((item) => item.status !== 201 || !['ADMITTED', 'WAITLISTED'].includes(item.payload?.reasonCode));
  check('50 并发报名零超卖', admitted.length === CAPACITY && waitlisted.length === CONCURRENCY - CAPACITY && other.length === 0,
    `ADMITTED=${admitted.length}，WAITLISTED=${waitlisted.length}，其他=${other.length}`);

  const seqs = waitlisted.map((item) => item.payload.waitlistSeq).sort((a, b) => a - b);
  const seqOk = seqs.length === 40 && seqs.every((seq, index) => seq === index + 1);
  check('候补序号连续且唯一', seqOk, `序号 ${seqs[0]}..${seqs[seqs.length - 1]}，重复 ${seqs.length - new Set(seqs).size} 个`);

  const detail = await api(`/api/activities/${activityId}`);
  check('活动详情有效数等于容量', detail.payload.validCount === CAPACITY && detail.payload.waitlistCount === 40,
    `validCount=${detail.payload.validCount}，waitlistCount=${detail.payload.waitlistCount}`);

  // 同一账号 100 次并发重复报名。
  const duplicated = await Promise.all(Array.from({ length: 100 }, () =>
    api(`/api/activities/${activityId}/registrations`, { method: 'POST', token: students[0].token, body: {} }),
  ));
  const allDuplicate = duplicated.every((item) => item.status === 409 && item.payload?.error?.code === 'DUPLICATE');
  check('100 次并发重复报名全部 DUPLICATE', allDuplicate,
    `409=${duplicated.filter((item) => item.status === 409).length}/100`);

  const waitlistBefore = await api(`/api/activities/${activityId}/waitlist`, { token: adminToken });
  const firstWait = waitlistBefore.payload.items[0];
  const admittedUser = students.find((_, index) => responses[index].payload?.reasonCode === 'ADMITTED');
  const withdraw = await api(`/api/registrations/${responses[students.indexOf(admittedUser)].payload.registrationId}`, {
    method: 'DELETE', token: admittedUser.token,
  });
  const promotedId = withdraw.payload?.promotedRegistrationId;
  check('退报后 FIFO 首位自动递补', withdraw.ok && promotedId === firstWait?.id,
    `被递补 registrationId=${promotedId}，期望候补首位 id=${firstWait?.id}`);

  const auditPromote = await api(`/api/audit-logs?activityId=${activityId}&action=PROMOTE`, { token: sysToken });
  check('递补写入审计日志', auditPromote.payload.total >= 1, `PROMOTE 日志 ${auditPromote.payload.total} 条`);

  const another = students.find((_, index) => responses[index].payload?.reasonCode === 'ADMITTED' && students[index] !== admittedUser);
  const anotherId = responses[students.indexOf(another)].payload.registrationId;
  const forbidden = await api(`/api/registrations/${anotherId}`, { method: 'DELETE', token: students[0].token });
  check('跨用户退报返回 403', forbidden.status === 403, `HTTP ${forbidden.status}`);

  const rosterBefore = await api(`/api/activities/${activityId}/roster`, { token: adminToken });
  const cancelled = await api(`/api/activities/${activityId}/cancel`, { method: 'POST', token: adminToken, body: {} });
  const rosterAfter = await api(`/api/activities/${activityId}/roster`, { token: adminToken });
  const activeAfter = rosterAfter.payload.split('\n').slice(1).filter((line) => /,(ADMITTED|WAITLISTED),/.test(line)).length;
  check('活动取消后无有效或候补记录', cancelled.ok && activeAfter === 0,
    `取消前 ${rosterBefore.payload.split('\n').length - 1} 行，取消后仍有效 ${activeAfter} 行`);

  const payload = {
    checkedAt: new Date().toISOString(),
    api: API,
    prefix: PREFIX,
    activityId,
    summary: {
      checks: results.length,
      passed: results.filter((item) => item.pass).length,
      failed: results.filter((item) => !item.pass).length,
    },
    results,
    concurrencyDetail: {
      admitted: admitted.length,
      waitlisted: waitlisted.length,
      other: other.length,
      waitlistSeqRange: seqs.length ? [seqs[0], seqs[seqs.length - 1]] : [],
    },
  };
  await writeFile(`${OUT}acceptance-check.json`, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  await writeFile(`${OUT}acceptance-check.md`, [
    '# 并发与业务规则验收记录',
    '',
    `时间：${payload.checkedAt}`,
    `活动 ID：${activityId}`,
    '',
    '| 检查项 | 结果 | 证据 |',
    '|---|---|---|',
    ...results.map((item) => `| ${item.name} | ${item.pass ? '通过' : '失败'} | ${item.detail} |`),
    '',
    `合计：${payload.summary.passed}/${payload.summary.checks} 通过。`,
    '',
  ].join('\n'), 'utf8');
  if (payload.summary.failed > 0) process.exitCode = 1;
}

main().catch((cause) => {
  console.error(`[acceptance-check] ${cause.message}`);
  process.exitCode = 1;
});
