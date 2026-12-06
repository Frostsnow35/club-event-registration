#!/usr/bin/env node
/** 通过 CDP 验证管理角色的界面入口：建社团、取消活动、筛选、名单导出。 */

import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const CDP = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9222';
const FRONTEND = process.env.FRONTEND_URL ?? 'http://localhost:5173';
const EVIDENCE = fileURLToPath(new URL('../docs/demo/demo-run/', import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const tabs = await fetch(`${CDP}/json/list`).then((response) => response.json());
const tab = tabs.find((item) => item.type === 'page' && item.url.startsWith(FRONTEND));
if (!tab) throw new Error('没有可控制的浏览器标签页');
const socket = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let nextId = 1;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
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
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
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
const step = (name, detail) => {
  results.push({ name, detail });
  console.log(`${results.length}. ${name} — ${detail}`);
};

try {
  await send('Page.enable');

  // 系统管理员：创建社团并指派管理员。
  await send('Page.navigate', { url: `${FRONTEND}/login` });
  await waitFor("!!document.querySelector('.login-view__title')", '登录页');
  await clickText('以系统管理员登录');
  await waitFor("location.pathname === '/admin/activities'", '系统管理员首页');
  await send('Page.navigate', { url: `${FRONTEND}/clubs` });
  await waitFor("!!document.querySelector('[data-testid=club-submit]')", '社团管理页');
  const clubName = `界面验收社团-${Date.now()}`;
  await fill('club-name', clubName);
  await fill('club-admin-username', 'clubadmin');
  await evaluate("document.querySelector('[data-testid=club-submit]').click()");
  await waitFor("!!document.querySelector('[data-testid=club-result]') || !!document.querySelector('[data-testid=club-alert]')", '建社团结果');
  const clubResult = await evaluate("document.querySelector('[data-testid=club-result]')?.innerText ?? document.querySelector('[data-testid=club-alert]')?.innerText ?? ''");
  step('系统管理员建社团', clubResult.replace(/\n/g, ' ').slice(0, 120));

  // 系统管理员：活动筛选与审计页。
  await send('Page.navigate', { url: `${FRONTEND}/admin/activities` });
  await waitFor("!!document.querySelector('[data-testid=admin-status-filter]')", '全局活动页');
  await evaluate("(() => { const node = document.querySelector('[data-testid=admin-status-filter]'); node.value = 'CANCELLED'; node.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await sleep(400);
  const filteredText = await evaluate("document.body.innerText");
  step('全局活动筛选', filteredText.includes('已取消') ? '状态筛选控件可用并渲染中文状态' : '筛选后未见状态标签');

  // 社团管理员：名单导出按钮与取消活动二次确认。
  await evaluate("(() => { const node = document.querySelector('a[href=\"/login\"]'); return !!node; })()");
  await send('Page.navigate', { url: `${FRONTEND}/login` });
  await waitFor("!!document.querySelector('.login-view__title')", '切换登录页');
  await clickText('以社团管理员登录');
  await waitFor("location.pathname === '/manage'", '社团管理员首页');
  await send('Page.navigate', { url: `${FRONTEND}/manage/roster` });
  await waitFor("!!document.querySelector('[data-testid=export-roster]')", '名单管理页');
  const exportDisabled = await evaluate("document.querySelector('[data-testid=export-roster]').disabled");
  step('名单导出入口', `导出按钮渲染正常，disabled=${exportDisabled}`);
  await screenshot('ROLE-20-roster');

  await send('Page.navigate', { url: `${FRONTEND}/manage` });
  await waitFor("!!document.querySelector('[data-testid^=cancel-]')", '活动管理页');
  await evaluate("document.querySelector('[data-testid^=cancel-]').click()");
  await waitFor("!!document.querySelector('[data-testid=cancel-modal]')", '取消确认弹窗');
  await screenshot('ROLE-20-cancel-modal');
  await clickText('再想想');
  await waitFor("!document.querySelector('[data-testid=cancel-modal]')", '关闭弹窗');
  step('取消活动二次确认', '弹窗出现且「再想想」可关闭，无直接取消');

  await writeFile(`${EVIDENCE}role-check.json`, `${JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2)}\n`, 'utf8');
  await writeFile(`${EVIDENCE}role-check.md`, [
    '# 角色功能界面走查',
    '',
    `时间：${new Date().toISOString()}`,
    '',
    '| 检查项 | 结果 |',
    '|---|---|',
    ...results.map((item) => `| ${item.name} | ${item.detail} |`),
    '',
  ].join('\n'), 'utf8');
} catch (cause) {
  console.error(`[role-check] ${cause.message}`);
  await writeFile(`${EVIDENCE}role-check-error.txt`, `${new Date().toISOString()} ${cause.message}\n`, 'utf8');
  process.exitCode = 1;
} finally {
  socket.close();
}
