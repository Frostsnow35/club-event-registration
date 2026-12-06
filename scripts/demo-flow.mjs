#!/usr/bin/env node
/** 7 步演示的辅助脚本：只使用 Node 内置能力，不写令牌到磁盘。 */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const API_BASE = process.env.API_BASE ?? 'http://localhost:3000';
const PASSWORD = process.env.SEED_PASSWORD ?? 'dev_only_password';
const STATE_FILE = fileURLToPath(new URL('../docs/demo/demo-run/.demo-state.json', import.meta.url));

async function api(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.error ? `${payload.error.code}: ${payload.error.message}` : response.statusText;
    throw new Error(`${method} ${path} -> ${response.status} ${detail}`);
  }
  return payload;
}

async function login(username, password = PASSWORD) {
  return api('/api/auth/login', { method: 'POST', body: { username, password } });
}

async function ensureStudent(index) {
  const username = `demo_s${String(index).padStart(2, '0')}`;
  try {
    return { username, ...(await login(username)) };
  } catch {
    const code = await api(`/api/auth/verify-code?username=${encodeURIComponent(username)}`);
    if (!code.devCode) throw new Error(`${username}: 开发模式未返回 devCode，请检查 DEV_VERIFY_CODE_MODE=console`);
    await api('/api/auth/register', {
      method: 'POST',
      body: {
        username,
        password: PASSWORD,
        role: 'STUDENT',
        studentNo: `2027${String(index).padStart(6, '0')}`,
        verifyCode: code.devCode,
      },
    });
    return { username, ...(await login(username)) };
  }
}

async function ensureStudents(count) {
  const users = [];
  for (let index = 1; index <= count; index += 1) users.push(await ensureStudent(index));
  return users;
}

async function register(activityId, count) {
  const users = await ensureStudents(count);
  const registrations = [];
  for (const user of users) {
    const result = await api(`/api/activities/${activityId}/registrations`, {
      method: 'POST',
      token: user.token,
      body: {},
    });
    registrations.push({ username: user.username, ...result });
  }
  await writeFile(STATE_FILE, `${JSON.stringify({ activityId, registrations }, null, 2)}\n`, 'utf8');
  const admitted = registrations.filter((item) => item.reasonCode === 'ADMITTED').length;
  const waitlisted = registrations.filter((item) => item.reasonCode === 'WAITLISTED').length;
  console.log(JSON.stringify({ activityId, admitted, waitlisted, registrations }, null, 2));
}

async function promote() {
  const state = JSON.parse(await readFile(STATE_FILE, 'utf8'));
  const target = state.registrations.find((item) => item.reasonCode === 'ADMITTED');
  if (!target) throw new Error('没有可退报的 ADMITTED 记录');
  const user = await login(target.username);
  const result = await api(`/api/registrations/${target.registrationId}`, {
    method: 'DELETE',
    token: user.token,
  });
  console.log(JSON.stringify({ withdrawnBy: target.username, result }, null, 2));
}

async function audit(activityId) {
  const admin = await login('sysadmin');
  const logs = await api(`/api/audit-logs?activityId=${activityId}&pageSize=100`, { token: admin.token });
  const byAction = logs.items.reduce((acc, item) => {
    acc[item.action] = (acc[item.action] ?? 0) + 1;
    return acc;
  }, {});
  console.log(JSON.stringify({ activityId, total: logs.total, byAction }, null, 2));
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'students') {
    console.log(JSON.stringify((await ensureStudents(Number(args[0] ?? 11))).map(({ username }) => username), null, 2));
  } else if (command === 'register') {
    await register(Number(args[0]), Number(args[1] ?? 11));
  } else if (command === 'promote') {
    await promote();
  } else if (command === 'audit') {
    await audit(Number(args[0]));
  } else {
    throw new Error('用法：demo-flow.mjs students <数量> | register <活动ID> <数量> | promote | audit <活动ID>');
  }
} catch (cause) {
  console.error(`[demo-flow] ${cause.message}`);
  process.exitCode = 1;
}
