'use strict';

const CLAIM_PATTERN = /^\s*(?:我来|申请)?认领(?:$|[\s，。！？、:：;；])/u;

function isClaimComment(body) {
  return typeof body === 'string' && CLAIM_PATTERN.test(body);
}

function decideAssignment(payload) {
  if (!payload || payload.action !== 'created') {
    return { action: 'skip', reason: 'not_created' };
  }
  if (payload.issue && payload.issue.pull_request) {
    return { action: 'skip', reason: 'pull_request_comment' };
  }
  const user = payload.comment && payload.comment.user;
  if (!user || !user.login || user.type === 'Bot') {
    return { action: 'skip', reason: 'bot_or_missing_user' };
  }
  if (!isClaimComment(payload.comment.body)) {
    return { action: 'skip', reason: 'not_claim_comment' };
  }
  if (payload.issue.assignees && payload.issue.assignees.length > 0) {
    return { action: 'skip', reason: 'already_assigned' };
  }
  return { action: 'assign', login: user.login, reason: 'first_claim' };
}

function createApi({ token, repository, apiBase = 'https://api.github.com', fetchImpl = fetch }) {
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };

  return {
    async getIssue(number) {
      const response = await fetchImpl(`${apiBase}/repos/${repository}/issues/${number}`, { headers });
      if (!response.ok) {
        throw new Error(`GET issue failed: ${response.status}`);
      }
      return response.json();
    },
    async addAssignee(number, login) {
      return fetchImpl(`${apiBase}/repos/${repository}/issues/${number}/assignees`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ assignees: [login] }),
      });
    },
  };
}

async function runAssignment({ payload, api }) {
  const decision = decideAssignment(payload);
  if (decision.action === 'skip') {
    return { assigned: false, reason: decision.reason };
  }

  const number = payload.issue.number;
  const fresh = await api.getIssue(number);
  if (fresh.assignees && fresh.assignees.length > 0) {
    return { assigned: false, reason: 'already_assigned_on_recheck' };
  }

  const response = await api.addAssignee(number, decision.login);
  if (!response.ok) {
    const detail = typeof response.text === 'function' ? await response.text() : '';
    throw new Error(`POST assignees failed: ${response.status} ${detail}`);
  }
  return { assigned: true, login: decision.login, reason: 'assigned' };
}

async function main() {
  const fs = require('node:fs');
  const token = process.env.GITHUB_TOKEN;
  const repository = process.env.GITHUB_REPOSITORY;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!token || !repository || !eventPath) {
    throw new Error('GITHUB_TOKEN, GITHUB_REPOSITORY and GITHUB_EVENT_PATH are required');
  }
  const payload = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const api = createApi({ token, repository });
  const result = await runAssignment({ payload, api });
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { isClaimComment, decideAssignment, createApi, runAssignment };
