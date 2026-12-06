> 文档版本：v1.0.0
> 最后更新：2026-12-06
> 关联：Issue #20、`docs/10_答辩证据索引.md` 第 2 节、README 第 3 节

# 现场演示脚本（7 步）

本次按用户决定跳过答辩预演记录，改为本地启动 + 浏览器实测。浏览器实际走查结果写入同目录 `browser-check.md`，截图命名 `UI-20-<视图>.png`。补充实操验收：`scripts/acceptance-check.mjs`（真实 HTTP 并发与业务规则）、`scripts/role-check.mjs`（三角色界面入口），结果分别写入 `docs/demo/acceptance/` 与同目录 `role-check.md`。

## 前置条件

| 项 | 值 |
|---|---|
| 工作目录 | 仓库根目录 |
| 配置 | `cp .env.example .env`；开发模式用示例 JWT secret 与 `SEED_PASSWORD=dev_only_password` |
| 依赖 | `npm install` |
| 数据 | `npm run seed`（幂等，写入 `sysadmin` / `clubadmin` / `student01` 与开发学生 `dev-student`） |
| 服务 | `npm run dev`，API `http://localhost:3000`，前端 `http://localhost:5173` |
| 辅助脚本 | `scripts/demo-flow.mjs`，只使用 Node 内置能力，不写令牌到磁盘 |

健康检查：`curl http://localhost:3000/api/activities` 返回 `{"items":[...],"total":...}`。

## 7 步执行

| 步 | 操作 | 命令或入口 | 观察点 | 证据 |
|---|---|---|---|---|
| 1 | 启动系统 | `npm run seed && npm run dev` | API 与前端均可访问 | `browser-check.md` 步骤 1 |
| 2 | 发布 10 名额活动 | 浏览器登录 `clubadmin` → `/manage` → 新建草稿 → 发布 | 状态 `PUBLISHED`，容量锁定 | `UI-20-activity-manage.png` |
| 3 | 11 名学生报名 | 浏览器登录 `student01` 报名 1 次；`node scripts/demo-flow.mjs students 10` 后 `node scripts/demo-flow.mjs register <活动ID> 10` | 第 11 人返回 `WAITLISTED`，序号 1 | `demo-run-register.json` |
| 4 | 1 名有效报名者退报 | `node scripts/demo-flow.mjs promote` | 候补首位转 `ADMITTED`，`reasonCode=PROMOTED` | `demo-run-promote.json` |
| 5 | 运行并发测试 | `npm test --workspace backend -- -t TC-011` | `ADMITTED` 10、`WAITLISTED` 40、库内有效数 10 | `TC-011.txt` |
| 6 | 查看审计日志 | 浏览器登录 `sysadmin` → `/audit`；`node scripts/demo-flow.mjs audit <活动ID>` | `REGISTER` / `WITHDRAW` / `PROMOTE` 三类齐全 | `UI-20-audit.png`、`demo-run-audit.json` |
| 7 | 展示 AI 使用记录 | 打开 `docs/ai-usage-record.md` | 任务、工具与模型、输入输出位置、三态、关联提交可查 | 账本 AI-028 |

补充验收（不计入 7 步，用于实操核对）：

| 项 | 命令 | 观察点 | 证据 |
|---|---|---|---|
| 并发与业务规则 | `node scripts/acceptance-check.mjs` | 50 并发 10 成功 40 候补、100 次幂等、FIFO 递补、跨用户 403、取消清零，10/10 | `docs/demo/acceptance/acceptance-check.md` |
| 三角色界面入口 | `node scripts/role-check.mjs` | 建社团、全局筛选、名单导出可用、取消二次确认，4/4 | `role-check.md`、`ROLE-20-*.png` |
| 学生本人报名闭环 | `node scripts/browser-check.mjs` | 登录→报名→我的报名→界面退报→审计，应用控制台错误 0 | `browser-check.md`、`UI-20-my-registrations.png`、`UI-20-withdraw.png` |

## 步骤详情

### 步骤 2：发布活动

浏览器打开 `http://localhost:5173/login`，点击「以社团管理员登录」。进入 `/manage`，填写：

| 字段 | 示例值 |
|---|---|
| 标题 | `现场演示-10名额` |
| 容量 | `10` |
| 报名开始 | `2026-12-06 00:00:00` |
| 报名截止 | `2026-12-31 23:59:59` |
| 活动时间 | `2026-12-31 19:00:00` |
| 地点 | `A301` |

点击保存后再点击该行「发布」。浏览器列表状态变为 `PUBLISHED`；再次编辑时容量输入框只读并提示「已发布活动不可修改容量」。

### 步骤 3：报名与候补

先用 `student01` 在 `/activities` 点击报名，观察 `ADMITTED`。随后执行：

````bash
node scripts/demo-flow.mjs students 10
node scripts/demo-flow.mjs register <活动ID> 10
````

输出中 `admitted` 应为 9、`waitlisted` 应为 1（累计 10 个 `ADMITTED` + 1 个 `WAITLISTED`）。脚本把报名 ID 写入 `docs/demo/demo-run/.demo-state.json`，不写令牌。

### 步骤 4：退报递补

````bash
node scripts/demo-flow.mjs promote
````

输出 `reasonCode` 为 `PROMOTED`，`promotedRegistrationId` 非空；前端 `/manage/roster` 候补 Tab 余下 0 人。

### 步骤 5：并发断言

````bash
npm test --workspace backend -- -t TC-011
````

不要用根 `npm test -- TC-011`，根脚本会把参数传给 `node --test`，不匹配 Vitest 用例名。

### 步骤 6：审计

浏览器登录 `sysadmin` → `/audit`，按活动 ID 过滤；脚本输出 `byAction` 至少包含 `REGISTER`、`WITHDRAW`、`PROMOTE`。

### 步骤 7：AI 记录

打开 `docs/ai-usage-record.md` 第 2 节，按 AI-001 至 AI-028 顺序查看任务、工具与模型、输入输出位置、三态与关联提交。AI 使用声明在 `report/report.md` 末尾。

## 打包

成员信息补齐后执行：

````bash
python scripts/pack_submission.py --name <组长学号_姓名>
````

脚本自动追加 `_期末项目.zip`，输出到 `../submission/`，并把文件清单写入 `docs/demo/demo-run/pack-manifest.txt`。单文件超过 200 MB 时脚本报错并列出文件，不生成 ZIP。

## 变更记录

| 版本 | 日期 | 变更内容 | 变更人 |
|---|---|---|---|
| v1.0.0 | 2026-12-06 | 初稿：按证据索引第 2 节写 7 步脚本与打包命令 | 文档职能线 |
