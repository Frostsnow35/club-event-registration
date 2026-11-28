const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const [workspace, scriptName] = process.argv.slice(2);

if (!workspace || !scriptName) {
  console.error('用法: node scripts/run-workspace.js <workspace> <script>');
  process.exit(2);
}

const repoRoot = path.join(__dirname, '..');
const workspaceDir = path.join(repoRoot, workspace);
const pkgPath = path.join(workspaceDir, 'package.json');

if (!fs.existsSync(pkgPath)) {
  console.log(`SKIP ${workspace}: package.json 不存在，${scriptName} 在 M1 前不启用`);
  process.exit(0);
}

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

if (!pkg.scripts || !pkg.scripts[scriptName]) {
  console.error(`FAIL ${workspace}: package.json 缺少脚本 ${scriptName}`);
  process.exit(1);
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['run', scriptName], {
  cwd: workspaceDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(result.status === null ? 1 : result.status);
