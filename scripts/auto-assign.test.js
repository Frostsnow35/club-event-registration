'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isClaimComment, decideAssignment, runAssignment } = require('./auto-assign');

function payload({ body = '认领', login = 'alice', type = 'User', assignees = [], isPr = false, action = 'created' } = {}) {
  return {
    action,
    issue: {
      number: 12,
      assignees: assignees.map((name) => ({ login: name })),
      ...(isPr ? { pull_request: {} } : {}),
    },
    comment: { body, user: { login, type } },
  };
}

function fakeApi({ assignees = [], getOk = true, postOk = true } = {}) {
  const calls = [];
  return {
    calls,
    async getIssue() {
      calls.push('get');
      if (!getOk) {
        throw new Error('GET failed');
      }
      return { assignees: assignees.map((name) => ({ login: name })) };
    },
    async addAssignee(number, login) {
      calls.push(`post:${number}:${login}`);
      return { ok: postOk, status: postOk ? 200 : 422, text: async () => 'unprocessable' };
    },
  };
}

test('识别认领评论及常见写法', () => {
  assert.equal(isClaimComment('认领'), true);
  assert.equal(isClaimComment('  认领，今天开始 '), true);
  assert.equal(isClaimComment('我来认领'), true);
  assert.equal(isClaimComment('申请认领：负责后端'), true);
  assert.equal(isClaimComment('我认领了'), false);
  assert.equal(isClaimComment('这个我来'), false);
  assert.equal(isClaimComment('请不要认领'), false);
  assert.equal(isClaimComment(null), false);
});

test('非创建事件、PR 评论、机器人与非认领评论均跳过', () => {
  assert.deepEqual(decideAssignment(payload({ action: 'edited' })), { action: 'skip', reason: 'not_created' });
  assert.deepEqual(decideAssignment(payload({ isPr: true })), { action: 'skip', reason: 'pull_request_comment' });
  assert.deepEqual(decideAssignment(payload({ type: 'Bot' })), { action: 'skip', reason: 'bot_or_missing_user' });
  assert.deepEqual(decideAssignment(payload({ body: '我已经开始了' })), { action: 'skip', reason: 'not_claim_comment' });
});

test('已有 Assignee 的 Issue 不再分配', () => {
  assert.deepEqual(decideAssignment(payload({ assignees: ['bob'] })), { action: 'skip', reason: 'already_assigned' });
});

test('首位认领者被选中', () => {
  assert.deepEqual(decideAssignment(payload()), { action: 'assign', login: 'alice', reason: 'first_claim' });
});

test('二次校验发现已认领时不调用分配接口', async () => {
  const api = fakeApi({ assignees: ['bob'] });
  const result = await runAssignment({ payload: payload(), api });
  assert.deepEqual(result, { assigned: false, reason: 'already_assigned_on_recheck' });
  assert.deepEqual(api.calls, ['get']);
});

test('有效认领写入 Assignee', async () => {
  const api = fakeApi();
  const result = await runAssignment({ payload: payload(), api });
  assert.deepEqual(result, { assigned: true, login: 'alice', reason: 'assigned' });
  assert.deepEqual(api.calls, ['get', 'post:12:alice']);
});

test('分配接口失败时抛出错误，便于重试与定位', async () => {
  const api = fakeApi({ postOk: false });
  await assert.rejects(runAssignment({ payload: payload(), api }), /POST assignees failed: 422/);
});
