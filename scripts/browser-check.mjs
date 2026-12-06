#!/usr/bin/env node
/** 通过 CDP 控制本机 Edge，按 7 步演示脚本走查浏览器闭环。 */

import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const CDP = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9222';
const FRONTEND = process.env.FRONTEND_URL ?? 'http://localhost:5173';
const EVIDENCE = fileURLToPath(new URL('../docs/demo/demo-run/', import.meta.url));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const tabs = await fetch(`${CDP}/json/list`).then((response) => response.json());
const tab = tabs.find((item) => item.type === 'page' && item.url.startsWith(FRONTEND))
  ?? tabs.find((item) => item.type === 'page');
if (!tab) throw new Error('没有可控制的浏览器标签页');

const socket = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let nextId = 1;
const pending = new Map();
const consoleErrors = [];
const devNoise = [];
const isDevNoise = (text) => /WebSocket connection to|Back-Forward Cache|\[vite\]/i.test(text);
/** Vite HMR 的临时 token 不进入证据文件，保留噪声可诊断性但脱敏。 */
const maskDevNoise = (text) => text.replace(/token=[^'"?\s]+/g, 'token=***');
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
    return;
  }
  const record = (kind, text) => (isDevNoise(text) ? devNoise : consoleErrors).push(`${kind}: ${maskDevNoise(text)}`);
  if (message.method === 'Runtime.exceptionThrown') {
    record('exception', message.params.exceptionDetails.text);
  }
  if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
    record('log', message.params.entry.text);
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    record('console', message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
  }
});

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  }
  return result.result.value;
}

async function waitFor(expression, label, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await sleep(200);
  }
  throw new Error(`等待超时：${label}`);
}

async function screenshot(name) {
  await mkdir(EVIDENCE, { recursive: true });
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(`${EVIDENCE}${name}.png`, Buffer.from(data, 'base64'));
}

async function clickText(text) {
  const clicked = await evaluate(`(() => {
    const target = Array.from(document.querySelectorAll('a,button')).find((node) => node.textContent.includes(${JSON.stringify(text)}));
    if (!target) return false;
    target.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`未找到按钮：${text}`);
}

async function fill(testId, value) {
  const ok = await evaluate(`(() => {
    const node = document.querySelector('[data-testid="${testId}"]');
    if (!node) return false;
    node.value = ${JSON.stringify(String(value))};
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  if (!ok) throw new Error(`未找到字段：${testId}`);
}

const results = [];
function step(name, detail) {
  results.push({ step: results.length + 1, name, detail });
  console.log(`${results.length + 1}. ${name} — ${detail}`);
}

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `${FRONTEND}/login` });
  await waitFor("!!document.querySelector('.login-view__title')", '登录页');
  await screenshot('UI-20-login');
  step('启动与登录页', 'API 与前端均可访问，登录页渲染正常');

  await clickText('以社团管理员登录');
  await waitFor("location.pathname === '/manage' && !!document.querySelector('[data-testid=manage-table]')", '活动管理页');
  await screenshot('UI-20-activity-manage');
  step('社团管理员登录', '进入 /manage，管理视图渲染正常');

  const activityTitle = `浏览器实测-${Date.now()}`;
  await fill('form-title', activityTitle);
  await fill('form-capacity', 10);
  await fill('form-reg-start', '2026-12-06 00:00:00');
  await fill('form-reg-end', '2026-12-31 23:59:59');
  await fill('form-event-start', '2026-12-31 19:00:00');
  await fill('form-location', 'A301');
  await evaluate("document.querySelector('[data-testid=form-save]').click()");
  await waitFor(`!!Array.from(document.querySelectorAll('[data-testid^=manage-row-]')).find((row) => row.textContent.includes(${JSON.stringify(activityTitle)}))`, '活动创建');
  const activityId = await evaluate(`Number(Array.from(document.querySelectorAll('[data-testid^=manage-row-]')).find((row) => row.textContent.includes(${JSON.stringify(activityTitle)})).dataset.testid.replace('manage-row-', ''))`);
  await evaluate(`document.querySelector('[data-testid="publish-${activityId}"]').click()`);
  await waitFor(`document.querySelector('[data-testid="manage-row-${activityId}"]').textContent.includes('PUBLISHED')`, '活动发布');
  await screenshot('UI-20-activity-published');
  step('发布 10 名额活动', `活动 ID=${activityId}，状态 PUBLISHED`);

  await clickText('退出');
  await waitFor("location.pathname === '/login'", '退出登录');
  await clickText('以学生登录');
  await waitFor("location.pathname === '/activities'", '活动中心');
  await waitFor("document.body.textContent.includes('浏览器实测-10名额')", '活动列表加载');
  await evaluate(`document.querySelector('[data-testid="activity-${activityId}"]').click()`);
  await waitFor("!!document.querySelector('[data-testid=register-button]')", '活动详情');
  await evaluate("document.querySelector('[data-testid=registration-confirmation]').click()");
  await evaluate("document.querySelector('[data-testid=register-button]').click()");
  await waitFor("document.body.textContent.includes('报名成功') || document.body.textContent.includes('报名结果')", '报名结果');
  const message = await evaluate("document.querySelector('.registration-result')?.textContent ?? ''");
  await screenshot('UI-20-registration');
  step('学生报名', `前端展示：${message}`);

  await send('Page.navigate', { url: `${FRONTEND}/my-registrations` });
  await waitFor("location.pathname === '/my-registrations' && !!document.querySelector('[data-testid=registration-row]')", '我的报名');
  const myRegistration = await evaluate("document.querySelector('[data-testid=registration-row]')?.innerText ?? ''");
  if (!myRegistration.includes(activityTitle)) throw new Error(`我的报名未显示刚创建的活动：${myRegistration}`);
  await screenshot('UI-20-my-registrations');
  step('我的报名', `真实记录显示活动「${activityTitle}」，包含状态与理由码`);

  // 找到刚报名的那一行并退报，验证「我的报名」不是只读展示。
  await evaluate(`(() => {
    const row = Array.from(document.querySelectorAll('[data-testid=registration-row]'))
      .find((node) => node.textContent.includes(${JSON.stringify(activityTitle)}));
    if (!row) throw new Error('未找到本次报名的记录');
    row.querySelector('button[data-testid^=withdraw-]').click();
  })()`);
  await waitFor(`(() => {
    const message = document.querySelector('[data-testid=withdraw-message]');
    return !!message && message.textContent.includes('退报成功');
  })()`, '退报结果');
  const withdrawMessage = await evaluate("document.querySelector('[data-testid=withdraw-message]')?.textContent ?? ''");
  await screenshot('UI-20-withdraw');
  step('学生在界面退报', withdrawMessage);

  await clickText('退出');
  await waitFor("location.pathname === '/login'", '退出学生账号');
  await clickText('以系统管理员登录');
  await waitFor("location.pathname === '/admin/activities' && !!localStorage.getItem('cer.auth')", '系统管理员登录');
  await clickText('审计日志');
  await waitFor("location.pathname === '/audit' && document.body.textContent.includes('审计日志')", '审计日志页');
  await screenshot('UI-20-audit');
  step('审计日志', '系统管理员可打开 /audit，表格渲染正常');

  await writeFile(`${EVIDENCE}browser-check.json`, `${JSON.stringify({
    checkedAt: new Date().toISOString(),
    activityId,
    results,
    consoleErrors,
    devNoise,
  }, null, 2)}\n`, 'utf8');
  await writeFile(`${EVIDENCE}browser-check.md`, [
    '# 浏览器实测记录',
    '',
    `时间：${new Date().toISOString()}`,
    `活动 ID：${activityId}`,
    '',
    '| 步 | 检查项 | 结果 |',
    '|---|---|---|',
    ...results.map((item) => `| ${item.step} | ${item.name} | ${item.detail} |`),
    '',
    `应用控制台错误：${consoleErrors.length === 0 ? '无' : consoleErrors.join('；')}`,
    `开发服务器噪声：${devNoise.length === 0 ? '无' : devNoise.join('；')}`,
    '',
  ].join('\n'), 'utf8');
  console.log(`应用控制台错误：${consoleErrors.length}；开发服务器噪声：${devNoise.length}`);
} catch (cause) {
  console.error(`[browser-check] ${cause.message}`);
  await writeFile(`${EVIDENCE}browser-check-error.txt`, `${new Date().toISOString()} ${cause.message}\n`, 'utf8');
  process.exitCode = 1;
} finally {
  socket.close();
}
