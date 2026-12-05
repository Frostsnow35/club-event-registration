'use strict';

/**
 * scripts/scan-secrets.js —— 密钥扫描脚本（AI-012 骨架 + 人工填充判定逻辑）
 *
 * 用途：扫描仓库代码、配置、日志中是否残留敏感密钥串（sk-、AKIA、真实 Bearer token 等），
 *      并校验 .env 已被 .gitignore 忽略、仓库仅保留 .env.example。
 *
 * 边界声明：
 *   - 扫描规则定义、文件遍历、命中告警结构为骨架输出；
 *   - 判定阈值、白名单规则、严重度分级、退出码口径已人工填充；
 *   - 脚本不含任何真实密钥、token 或密码示例。
 *
 * 运行：
 *   node scripts/scan-secrets.js
 */

const fs = require('node:fs');
const path = require('node:path');

// ---------------------------------------------------------------------------
// 1. 扫描规则定义
// ---------------------------------------------------------------------------

const SCAN_RULES = [
  {
    id: 'OPENAI_STYLE_KEY',
    label: '疑似 sk- 前缀密钥（OpenAI/类 API 风格）',
    pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/g,
    severity: 'high',
    whitelist: [
      'sk-example',
      'sk-xxxx',
      'sk-***'
    ],
  },
  {
    id: 'AWS_ACCESS_KEY',
    label: '疑似 AWS Access Key ID（AKIA 前缀）',
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
    severity: 'high',
    whitelist: [
      'AKIAEXAMPLE',
      'AKIAXXXXXXXXXXXXXXXX'
    ],
  },
  {
    id: 'BEARER_TOKEN',
    label: '疑似真实 Bearer Token',
    // 只匹配 ASCII token 字符集，说明性文字（如 `Bearer user-<userId>`）不会命中
    pattern: /\bBearer\s+[A-Za-z0-9\-._~+/=]{20,}/gi,
    severity: 'high',
    whitelist: [
      'test-token',
      'example-token',
      'Bearer <token>',
      'Bearer ${token}',
      'Bearer $token',
    ],
    // 最小有效长度，低于此长度视为占位符
    minTokenLength: 20,
  },
  {
    id: 'PRIVATE_KEY',
    label: '疑似 PEM 私钥',
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
    severity: 'critical',
    whitelist: [],
  },
];

// ---------------------------------------------------------------------------
// 2. 文件遍历配置
// ---------------------------------------------------------------------------

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  'data',
]);

const SCAN_EXTENSIONS = new Set([
  '.js', '.ts', '.vue', '.json', '.md', '.txt', '.log',
  '.yml', '.yaml', '.env', '.example', '.sh', '.ps1',
]);

const MAX_FILE_BYTES = 2 * 1024 * 1024;

// 文件级白名单：测试夹具、扫描脚本自身不判定为风险
// 注意：文档（.md）不整类放行——密钥泄露高发在文档与提交记录，须参与扫描
const FILE_WHITELIST = [
  /\.test\.ts$/,
  /scan-secrets\.js$/,
];

// ---------------------------------------------------------------------------
// 3. 命中判定（人工填充实现）
// ---------------------------------------------------------------------------

function isRealHit(rule, matchText, filePath) {
  // 文件级白名单直接放行
  if (FILE_WHITELIST.some(re => re.test(filePath))) {
    return false;
  }

  const text = matchText.trim();

  // 规则内字符串白名单
  if (rule.whitelist && rule.whitelist.some(item => text.toLowerCase().includes(item.toLowerCase()))) {
    return false;
  }

  switch (rule.id) {
    case 'BEARER_TOKEN': {
      // 提取 token 部分
      const tokenPart = text.replace(/^Bearer\s+/i, '').trim();
      // 长度阈值
      if (tokenPart.length < (rule.minTokenLength || 20)) return false;
      // 模板变量排除
      if (tokenPart.includes('${') || tokenPart.includes('<%=')) return false;
      // 尖括号示例排除
      if (tokenPart.startsWith('<') && tokenPart.endsWith('>')) return false;
      // 测试占位符排除
      if (/test[-_]?token/i.test(tokenPart)) return false;
      // 纯星号/占位符排除
      if (/^[*x]+$/i.test(tokenPart)) return false;
      return true;
    }
    case 'OPENAI_STYLE_KEY':
    case 'AWS_ACCESS_KEY':
      // 白名单已过滤，长度由正则保证
      return true;
    case 'PRIVATE_KEY':
      return true;
    default:
      return true;
  }
}

// ---------------------------------------------------------------------------
// 4. 文件遍历
// ---------------------------------------------------------------------------

function walkFiles(root) {
  const results = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(fullPath);
      } else if (entry.isFile() && SCAN_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// 5. 命中告警结构
// ---------------------------------------------------------------------------

function scanFile(file, root) {
  const stat = fs.statSync(file);
  if (stat.size > MAX_FILE_BYTES) {
    return [{ rule: null, file, line: null, preview: 'skipped: exceeds MAX_FILE_BYTES' }];
  }
  const content = fs.readFileSync(file, 'utf8');
  const hits = [];
  const lines = content.split('\n');
  for (const rule of SCAN_RULES) {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      rule.pattern.lastIndex = 0;
      const matches = line.match(rule.pattern);
      if (matches && matches.some((m) => isRealHit(rule, m, file))) {
        hits.push({
          rule: rule.id,
          severity: rule.severity,
          file: path.relative(root, file),
          line: index + 1,
          preview: redact(matches[0]),
        });
      }
    }
  }
  return hits;
}

function redact(match) {
  const prefix = match.slice(0, 6);
  const suffix = match.slice(-4);
  return `${prefix}…[len=${match.length}]…${suffix}`;
}

// ---------------------------------------------------------------------------
// 6. .gitignore 校验
// ---------------------------------------------------------------------------

function checkGitignore(root) {
  const gitignorePath = path.join(root, '.gitignore');
  const envExamplePath = path.join(root, '.env.example');
  const problems = [];

  if (!fs.existsSync(gitignorePath)) {
    problems.push({ kind: 'gitignore', detail: '缺少 .gitignore' });
  } else {
    const text = fs.readFileSync(gitignorePath, 'utf8');
    const ignoresEnv = text.split(/\r?\n/).some((line) => {
      const trimmed = line.trim();
      return trimmed === '.env' || trimmed.startsWith('.env.');
    });
    if (!ignoresEnv) {
      problems.push({ kind: 'gitignore', detail: '.gitignore 未忽略 .env' });
    }
  }

  if (!fs.existsSync(envExamplePath)) {
    problems.push({ kind: 'env-example', detail: '缺少 .env.example' });
  }

  const envPath = path.join(root, '.env');
  if (fs.existsSync(envPath)) {
    problems.push({ kind: 'env-file', detail: '仓库根存在 .env，请确认未纳入版本控制' });
  }

  return problems;
}

// ---------------------------------------------------------------------------
// 7. 主流程
// ---------------------------------------------------------------------------

function main() {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
  const files = walkFiles(root);
  const allHits = [];
  for (const file of files) {
    const hits = scanFile(file, root);
    if (hits.length > 0) allHits.push(...hits);
  }
  const gitignoreProblems = checkGitignore(root);

  const report = {
    scannedFiles: files.length,
    hits: allHits,
    gitignore: gitignoreProblems,
  };

  console.log(JSON.stringify(report, null, 2));

  // 仅真实命中或配置问题才返回非 0
  const hasRealRisk = allHits.length > 0 || gitignoreProblems.length > 0;
  process.exitCode = hasRealRisk ? 1 : 0;
}

if (require.main === module) {
  main();
}

module.exports = { SCAN_RULES, walkFiles, scanFile, checkGitignore };
