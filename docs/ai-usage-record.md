> 文档版本：v1.0.12
> 最后更新：2026-12-03
> 作者 / 责任人：项目组
> 状态：评审中
> 关联文档：AGENTS.md、03_AI辅助开发过程.md

# AI 使用记录

## 1. 记录规则

每条记录对应一次 AI 调用；编号 `AI-NNN` 只增不改。验收条件先于提示写出，记录写清任务、工具与输入输出位置、三态、关联提交即可；不要求归档逐字原始输出，不要求截图。

## 2. 使用记录总表

| 编号 | 日期 | 成员 | 阶段 | 任务 | 验收条件 | 工具与模型 | 输入输出位置 | 核验方式 | 三态 | 理由 | 关联提交 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| AI-001 | 2026-11-29 | 项目组 | 仓库基线 | 生成仓库治理与技术文档初稿 | 文档覆盖 README、PRD、系统设计、数据库、API、测试、验收；编号可追溯 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | 本仓库初版 Markdown 文件 | 质量门禁评分、编号一致性检查 | 改写 | 用户追加公开可见性与四组标签约束，初稿据此改写 | b66749d |
| AI-002 | 2026-11-29 | 项目组 | 仓库配置 | 将 PR 批准人固定为 `@Frostsnow35` | CODEOWNERS 覆盖全仓库；分支保护要求代码所有者批准；文档与配置一致 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `.github/CODEOWNERS`、分支保护 API 响应、文档变更 | `gh api` 读取保护规则；文档质量门禁复评 | 采纳 | 用户明确指定批准人，配置与文档按此执行 | dbd0bdf |
| AI-003 | 2026-11-29 | 项目组 | 缺陷修复 | 修复 CI 因子包缺失导致的 ENOENT | 子包不存在时 CI 通过；子包存在但缺脚本时 CI 失败 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | Issue #7、`scripts/run-workspace.js`、根脚本与文档变更 | `npm test`、`npm run lint`、缺脚本探测、CI run 46172952088 success | 改写 | AI 初版方案直接调用 `npm --prefix backend`，未处理文档基线阶段子包缺失；改为分发器后采纳 | 6378bb6 |
| AI-004 | 2026-11-30 | 项目组 | M1 后端骨架 | 按 Issue #1 建立活动、报名记录、候补查询的 DDL 与 CRUD 接口骨架，明确不实现名额判定与事务决策 | `TBL_ACTIVITY`、`TBL_REGISTRATION`、`TBL_AUDIT_LOG` 字段与数据库设计一致；API 示例与 `08_API接口.md` 对齐；测试与 lint 可执行 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `backend/src/`、`backend/tests/`、接口与设计文档同步 | `npm test`、`npm run lint`、DDL 字段检查、接口测试；首次安装受原生构建工具影响，重建后本地与 CI 均通过 | 采纳 | 按人工确认采用 `TBL_REGISTRATION.status = WAITLISTED`，不新增候补表；名额判定与事务逻辑留给后续 Issue | 3be2df8、3995781、PR #21 |
| AI-005 | 2026-11-30 | 项目组 | Issue #4 前端 | 建立活动列表、筛选、详情、报名入口与状态展示 | `npm test`、`npm run lint`、前端 build 通过；API-006、API-007、API-008 对齐；不在前端实现名额判定；`npm run dev` 双服务启动 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `frontend/src/`、`frontend/tests/`、`scripts/dev.js`、前端工作区配置 | Vitest 组件测试、`vue-tsc`、Vite build、ESLint、根门禁、Windows 本地 smoke test；backend 3000 与 Vite 5173 均 ready | 采纳 | 报名按钮只调用后端 API-008 并展示 `ADMITTED`/`WAITLISTED` 等理由码；确认字段只做前端校验，名额决策留在后端 | 01129df、c22cb88、PR #22 |
| AI-006 | 2026-11-30 | 项目组 | AI 过程记录 | 提供一条可供全组照抄的 AI 使用记录样例，并处理 Issue #6 指定编号与现有编号冲突 | 12 列全部填写；三态必填；关联具体 commit；格式与 AI-001 至 AI-005 一致 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `docs/demo/ai-output/AI-006-output.md`、本条记录详情 | 表头与单元格逐项检查；编号唯一性检查；commit 与 `git show` 核对；`git diff --check` | 改写 | Issue #6 原要求使用 AI-004，但 AI-004 已被 Issue #1 使用；按 `AGENTS.md` 唯一编号规则改用下一可用编号 AI-006 | 0ea035d、bdee31a、PR #24 |
| AI-007 | 2026-11-30 | 项目组 | 仓库配置 | Issue 评论"认领"后自动把首位认领者设为 Assignee | 仅 created 事件、非 PR、非 Bot、认领评论触发；已有 Assignee 或并发重复认领不覆盖；7 条单元测试通过 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `.github/workflows/auto-assign.yml`、`scripts/auto-assign.js`、`scripts/auto-assign.test.js` | `node --test scripts/auto-assign.test.js`；`npm test`；`git diff --check` | 采纳 | 按仓库既有"评论认领并设为 Assignee"约定实现，不新增人工操作步骤 | 90618a0、PR #26（远端端到端验证 issue #27） |
| AI-008 | 2026-12-03 | 项目组 | 前端设计系统与骨架 | 建立深色极客风设计系统规范、Tailwind 设计令牌、全局 Layout、基于角色的路由守卫与菜单渲染、注册状态徽章组件 | 设计令牌落在 4/8px 网格；等宽字体应用于活动 ID/状态码/理由码；三种角色路由按 meta.roles 守卫，无权限菜单项用条件渲染从 DOM 移除而非 disabled；StatusBadge 区分 ADMITTED/WAITLISTED/CANCELLED；不实现名额判定与递补；不破坏既有 ActivityApp 测试 | Claude Code / 会话模型（标识见 OPEN-004） | docs/design.md、frontend/src/styles/index.css、frontend/src/auth/、frontend/src/router/、frontend/src/layout/、frontend/src/components/、frontend/src/views/、frontend/{vite.config.ts,index.html,package.json,src/main.ts} | 待人工执行：npm install 后 npm run lint / npm test / npm run build（Bash 被当前权限模式禁用，AI 未运行、未声称通过） | 待人工判定 | 三态与关联提交由人核验后填写（AGENTS.md §2 决定采纳/改写/拒绝属于人工） | 待提交 |
| AI-009 | 2026-12-03 | 项目组 | 系统管理员前端 | 实现系统管理员模块三个视图：社团管理（API-003 创建并指派管理员）、全局活动列表（API-006 筛选）、审计日志（API-012 只读表格） | 社团表单失败时顶部 Alert 直接展示后端原始 `error.code`（如 `DUPLICATE`/`NOT_FOUND`），不得只显示“请求失败”；活动列表按状态/社团/时间筛选，接口返回空数组时在表格位置渲染空状态占位图+“没有找到符合条件的活动”；审计日志先定义 TS Interface，`await` 拿到数据后用 `delete` 剔除 `password_hash`/`token`/`email`，敏感字段不进响应式状态与 DOM；不破坏既有 ActivityApp 测试；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/api.ts、frontend/src/views/{ClubManageView,AdminActivitiesView,AuditLogView}.vue、frontend/src/router/index.ts、frontend/src/auth/permissions.ts、frontend/tests/admin-views.test.ts | 待人工执行：npm install 后 npm run lint / npm test / npm run build（Bash 被当前权限模式禁用，AI 未运行、未声称通过）；Vitest 组件测试覆盖三条验收红线 | 待人工判定 | 任务描述 API 编号与基线文档不符，按用户确认采用 API-003/006/012；三态与关联提交由人核验后填写 | 待提交 |
| AI-010 | 2026-12-03 | 项目组 | 社团管理员前端 | 实现社团管理员活动生命周期管理：创建/编辑表单（API-004 创建草稿 + PATCH 编辑）、发布（API-005）、取消（API-010） | 编辑已发布（`status==='PUBLISHED'`）活动时容量输入框设为 readonly 并显示提示“已发布活动不可修改容量”；点击“取消活动”先弹二次确认，用户确认后才发起 API-010 请求；发布/取消/保存任一失败时 Alert 直接展示后端原始 `error.code`（不能只写“操作失败”）；不破坏既有测试；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/api.ts、frontend/src/views/ActivityManageView.vue、frontend/tests/activity-manage.test.ts | 待人工执行：npm install 后 npm run lint / npm test / npm run build（Bash 被当前权限模式禁用，AI 未运行、未声称通过）；Vitest 组件测试覆盖三条验收红线 | 待人工判定 | 任务描述 API 编号与基线文档不符（取消=API-010 而非 API-012，创建/发布=API-004/005），沿用“按基线文档”口径；无第三方 UI 库故用原生 modal 实现二次确认；三态与关联提交由人核验后填写 | 待提交 |
| AI-011 | 2026-12-03 | 项目组 | 社团管理员前端 | 实现名单管理与候补队列视图：名单表格（API-011 列顺序强一致）、候补队列 Tab（WAITLISTED 前端按 waitlistSeq 升序）、CSV 导出（文件名 activity_{活动ID}_{YYYYMMDDHHmmss}.csv） | 名单表头严格等于 API-011 返回的 `columns` 顺序（不改写、不重排）；候补队列只显示 `status==='WAITLISTED'` 且前端强制按 `waitlistSeq` 升序排序；导出文件名匹配 `activity_{活动ID}_{14位时间戳}.csv`；不破坏既有 ActivityApp/admin/manage 测试；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/api.ts、frontend/src/utils/rosterCsv.ts、frontend/src/views/RosterView.vue、frontend/src/router/index.ts、frontend/src/auth/permissions.ts、frontend/tests/roster-view.test.ts | 待人工执行：npm run lint / npm test / npm run build；Vitest 覆盖列顺序、候补升序、文件名规则三条红线 | 待人工判定 | 任务路径 `src/views/club-admin/` 与仓库扁平约定不符，沿用 `src/views/`；候补数据源按“对接 API-011”口径从名单 rows 筛选 WAITLISTED（API-015 未纳入）；后端尚未实现 `/activities/:id/roster` 路由，前端按 docs/08_API接口.md 契约实现；三态与关联提交由人核验后填写 | 待提交 |
| AI-012 | 2026-12-03 | 项目组 | 学生端前端 | 学生端报名状态视图：复用 StatusBadge 渲染四种状态（ADMITTED/WAITLISTED/CANCELLED/递补 PROMOTED），并将 reason_code 原样以等宽字体展示在徽章右侧 | StatusBadge 支持 PROMOTED（已递补）；reasonCode==='PROMOTED' 时徽章展示递补态；reason_code 以等宽字体（.code / font-family: var(--font-mono)）原样展示在徽章右侧（如 REQ_CANCEL_TIMEOUT）；不破坏既有 StatusBadge 使用处；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/components/StatusBadge.vue、frontend/src/views/MyRegistrationsView.vue、frontend/tests/my-registrations.test.ts | 待人工执行：npm run lint / npm test / npm run build；Vitest 覆盖四状态徽章与理由码等宽展示 | 待人工判定 | 任务路径 `src/views/student/` 与仓库扁平约定不符，沿用既有 `src/views/MyRegistrationsView.vue`（学生端 /my-registrations 路由视图）；PROMOTED 是 reason_code 而非 TBL_REGISTRATION.status 枚举，故在视图派生展示态并扩展全局 StatusBadge；真实“本人报名列表”后端接口尚未实现，视图沿用骨架演示数据；三态与关联提交由人核验后填写 | 待提交 |
| AI-013 | 2026-12-03 | 项目组 | 验收清理（QA） | QA 排查与修复：数据脱敏、角色权限隐藏、空状态与异常处理、编译验证 | 全仓无 password/password_hash/token/email 输出（审计日志经 delete 脱敏）；越权路由/菜单从 DOM 移除而非 disabled；v-for/.map 列表在空数组时有明确空状态；接口请求错误捕获并输出 reason_code（含列表加载）；不破坏既有测试；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/api.ts、frontend/src/views/{AdminActivitiesView,ActivityManageView,AuditLogView,RosterView}.vue、frontend/tests/{admin-views,activity-manage}.test.ts | 待人工执行：npm run lint / npm test / npm run build（Bash 被当前权限模式禁用，AI 未运行、未声称通过）；Vitest 覆盖空状态与 describeError | 待人工判定 | 数据脱敏与角色隐藏经排查已满足红线无需改动；修复 ActivityManageView/AuditLogView 缺失空状态、列表加载错误未输出 reason_code 两处缺口；三态与关联提交由人核验后填写 | 待提交 |
| AI-014 | 2026-12-03 | 项目组 | 前端设计系统 | 全站主题由深色极客风切换为浅色极客风：更新 docs/design.md 色彩规范、frontend/src/styles/index.css 设计令牌与 color-scheme、frontend/index.html 首屏背景；状态徽章经令牌自动转为浅底深字 | 画布 #f5f7fa、卡片纯白 #ffffff、文字深灰 #1f2328、边框淡灰 #e1e4e8；等宽字体规范保留；body 与 color-scheme 为 light；不修改任何 .vue 组件结构、路由、API 与业务逻辑；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | docs/design.md、frontend/src/styles/index.css、frontend/index.html | 待人工执行：npm run lint / npm test / npm run build；浏览器刷新走查卡片/表格/弹窗/徽章对比度 | 待人工判定 | 无第三方 UI 库（非 Element Plus/Ant Design），暗色仅存在于 Tailwind 设计令牌与 index.html 首屏背景，改令牌即可全局生效；三态与关联提交由人核验后填写 | 待提交 |

## 3. AI-001 详情

本节归档 AI-001 的提示、上下文、原始输出、核验与三态判定。

### 3.1 提示原文

````text
好的，开始确定项目名字（不要花里胡哨）初始化github仓库，并撰写技术文档。
另外对于仓库协作开发，我有几点想法：
1. 我希望通过发布issue来明确任务，协作者通过认领issue并对issue提交PR来推进项目共建和开发
2. 我希望能在项目中建立一个AGENTS.md来共同性地约束ai开发行为以更好更高效地推进高质量的开发
3. 还有没有其他规范开发、保障开发质量，提升开发效率，服务于课程任务的答辩环节和帮助组员更清晰地了解做了什么，追问我以了解我的看法，有问题请实时追问我。最终得到一个目录结构符合任务要求，科学设计，高效规范的github项目仓库和相应文档
````

追加提示：

````text
issue带属性tag（前端？后端？数据？）
````

### 3.2 上下文来源

| 来源 | 内容 |
|---|---|
| `期末综合项目.pdf` | 任务要求、报告章节、评分细则、AI 使用声明硬要求 |
| 会话历史 | 选题：并发名额一致性；角色：学生、社团管理员、系统管理员 |
| 用户确认 | 公开仓库、全套规范、先建仓后补成员、main + 功能分支 + 批准人固定为 `@Frostsnow35` |
| 用户确认 | 四组 Issue 标签：模块、类型、优先级、课程维度 |

### 3.3 原始输出位置

| 文件 | 说明 |
|---|---|
| `README.md` | 项目地图与启动说明 |
| `AGENTS.md` | AI 行为约束 |
| `CONTRIBUTING.md` | 协作流程 |
| `docs/01_需求与范围.md` 至 `docs/10_答辩证据索引.md` | 技术文档基线 |
| `.github/` | Issue 模板、PR 模板、CI 工作流 |

### 3.4 核验

| 项 | 方法 | 结果 |
|---|---|---|
| 编号一致性 | 检查 REQ / FUNC / API / TBL / TC / AC 无孤儿 | 通过 |
| 占位符扫描 | 检索 预定义占位符集合 | 通过 |
| 密钥扫描 | 检索 `sk-`、`AKIA`、真实 Bearer 串 | 通过 |
| 质量门禁 | `doc_score.py` 逐文档评分 | 见 `质量评分卡.md` |

### 3.5 三态判定

| 项 | 内容 |
|---|---|
| 三态 | 改写 |
| 改写点 | 仓库设为公开；标签改为四组分层；Issue 认领与评审规则按用户确认写入 |
| 拒绝项 | 无 |
| 人工判断 | 用户确定项目名、可见性、规范范围、分支策略与标签体系 |

## 4. AI-002 详情

本节归档 AI-002 的提示、上下文、原始输出、核验与三态判定。

### 4.1 提示原文

````text
1人批准为我（frostsnow35）
````

### 4.2 上下文来源

| 来源 | 内容 |
|---|---|
| 用户口述 | 批准人固定为 `frostsnow35` |
| 仓库现状 | `main` 已有 1 人批准与 `verify` 检查门禁 |
| GitHub 官方文档 | CODEOWNERS 要求代码所有者批准；作者自己的批准不计入必需审查 |
| 会话历史 | 用户为仓库所有者，账号 `Frostsnow35` |

### 4.3 原始输出

| 文件 | 说明 |
|---|---|
| `.github/CODEOWNERS` | 全仓库默认所有者与自身所有者均为 `@Frostsnow35` |
| 分支保护 | `require_code_owner_reviews` 为 true，必需批准数 1 |
| 文档 | `CONTRIBUTING.md`、`CHANGELOG.md`、`README.md`、`docs/demo/README.md` 同步 |

### 4.4 核验

| 项 | 方法 | 结果 |
|---|---|---|
| 保护规则 | `gh api` 读取 `main/protection` | `require_code_owner_reviews` 为 true |
| CODEOWNERS | 读取 `.github/CODEOWNERS` | 全仓库与自身均指向 `@Frostsnow35` |
| 文档评分 | `doc_score.py --dir` | 23 篇文档最低 97，无 C 级 |

### 4.5 三态判定

| 项 | 内容 |
|---|---|
| 三态 | 采纳 |
| 理由 | 用户明确指定批准人，无改写 |
| 人工判断 | 用户决定固定批准人；AI 只执行配置与文档同步 |

## 5. AI-003 详情

本节记录 CI 失败的触发、根因、纠正与复验。

### 5.1 提示原文

````text
CI: All jobs have failed
````

### 5.2 失败记录

| 项 | 内容 |
|---|---|
| 触发 | 推送 `2fb016b` 等提交到 `main` |
| 实际输出 | `npm error path .../backend/package.json`，ENOENT，Lint 步骤退出码 254 |
| 期望输出 | 文档基线阶段 CI 通过；代码子包落地后脚本缺失则失败 |
| 根因分类 | 代码逻辑错误：根脚本假设子包已存在 |
| 纠正动作 | 新增 `scripts/run-workspace.js`，根脚本经分发器执行 |
| 复验命令 | `npm test`、`npm run lint`、临时造缺脚本子包后 `npm test` |
| 复验结果 | 前两者返回 0 并输出 SKIP；缺脚本探测返回 1；CI run 46172952088 conclusion=success |

### 5.3 原始输出

| 文件 | 说明 |
|---|---|
| Issue #7 | 缺陷登记、根因分类、复验要求 |
| `scripts/run-workspace.js` | 子包存在性与脚本存在性检查 |
| `package.json` | 根脚本改为经分发器执行 |
| `README.md`、`docs/04_测试与安全.md`、`CHANGELOG.md` | 行为口径同步 |

### 5.4 三态判定

| 项 | 内容 |
|---|---|
| 三态 | 改写 |
| 理由 | 初版根脚本未覆盖文档基线阶段，按复验结果改写 |
| 人工判断 | 用户报告 CI 失败；AI 定位根因并执行修复 |

## 6. AI-006 详情：可照抄样例

本节是给全组使用的标准样例。新记录应复制总表的 12 列，写清任务、工具与输入输出位置、三态、关联提交；编号必须使用下一个未占用的 `AI-NNN`。不要求归档逐字原始输出，不要求截图。

### 6.1 样例总表行

````text
| AI-006 | 2026-11-30 | 项目组 | AI 过程记录 | 提供一条可供全组照抄的 AI 使用记录样例，并处理 Issue #6 指定编号与现有编号冲突 | 12 列全部填写；三态必填；关联具体 commit；格式与 AI-001 至 AI-005 一致 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | docs/demo/ai-output/AI-006-output.md、本条记录详情 | 表头与单元格逐项检查；编号唯一性检查；commit 与 git show 核对；git diff --check | 改写 | Issue #6 原要求使用 AI-004，但 AI-004 已被 Issue #1 使用；按 AGENTS.md 唯一编号规则改用下一可用编号 AI-006 | 0ea035d、bdee31a、PR #24 |
````

### 6.2 验收条件

- 编号唯一，且使用下一个未占用的 `AI-NNN`。
- 总表 12 列全部填写：编号、日期、成员、阶段、任务、验收条件、工具与模型、输入输出位置、核验方式、三态、理由、关联提交。
- 三态只能是 `采纳`、`改写`、`拒绝` 之一；选择 `拒绝` 时写明原因与替代方案。
- 关联提交填写实际 commit hash 或 PR 编号，不能写“待提交”作为最终状态。

### 6.3 上下文与提示

````text
任务：写一条规范的 AI 使用记录样例，供全组照抄。
验收条件：列齐 12 列；三态填采纳/改写/拒绝；关联具体 commit。
上下文：docs/ai-usage-record.md、AGENTS.md 第 3、5、7 节；Issue #6。
人工决策：Issue #6 要求 AI-004，但仓库已有 AI-004；不得覆盖或复用既有编号，改用 AI-006。
````

### 6.4 输入输出、核验与三态

| 项 | 内容 |
|---|---|
| 任务 | 写一条可供全组照抄的 AI 使用记录样例 |
| 工具与模型 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） |
| 输入输出位置 | 输入：`docs/ai-usage-record.md`、`AGENTS.md`、Issue #6；输出：本条记录详情与 `docs/demo/ai-output/AI-006-output.md` |
| 核验方式 | 读取 `ai-usage-record.md` 确认 12 列；搜索 `AI-006` 确认唯一；执行 `git show <commit>` 确认提交存在；执行 `git diff --check` |
| 三态 | 改写 |
| 理由 | Issue #6 原要求使用 AI-004，但 AI-004 已被 Issue #1 使用；改用下一可用编号 AI-006，不覆盖既有 AI-004 |

## 7. 拒绝记录

无。需要拒绝时，在使用记录理由列写明原因与替代方案。

## 8. 变更记录

| 版本 | 日期 | 变更内容 | 变更人 | 评审人 |
|---|---|---|---|---|
| v1.0.12 | 2026-12-03 | 新增 AI-014 浅色极客风主题切换记录（三态与关联提交待人工核验后回填） | 项目组 | — |
| v1.0.11 | 2026-12-03 | 新增 AI-013 验收清理（QA）记录（三态与关联提交待人工核验后回填） | 项目组 | — |
| v1.0.10 | 2026-12-03 | 新增 AI-012 学生端报名状态视图记录（三态与关联提交待人工核验后回填） | 项目组 | — |
| v1.0.9 | 2026-12-03 | 新增 AI-011 社团管理员名单与候补队列记录（三态与关联提交待人工核验后回填） | 项目组 | — |
| v1.0.6 | 2026-12-03 | 新增 AI-008 前端设计系统与骨架记录（三态与关联提交待人工核验后回填） | 项目组 | — |
| v1.0.7 | 2026-12-03 | 新增 AI-009 系统管理员模块记录（三态与关联提交待人工核验后回填） | 项目组 | — |
| v1.0.8 | 2026-12-03 | 新增 AI-010 社团管理员活动生命周期记录（三态与关联提交待人工核验后回填） | 项目组 | — |
| v1.0.4 | 2026-11-30 | AI 使用记录从简：移除逐字原始输出与截图必填，改为记录任务、工具、输入输出位置、三态、关联提交；示例去除拒绝项重复字段 | 项目组 | — |
| v1.0.3 | 2026-11-29 | "AI 交互账本"更名为"AI 使用记录"，文件重命名为 `ai-usage-record.md` | 项目组 | — |
| v1.0.2 | 2026-11-29 | 追加 AI-003 失败与纠偏记录 | 项目组 | — |
| v1.0.1 | 2026-11-29 | 追加 AI-002 记录 | 项目组 | — |
| v1.0.0 | 2026-11-29 | 初稿：AI-001 记录 | 项目组 | — |

## 9. 待确认

| 编号 | 事项 | 责任人 | 阻塞程度 |
|---|---|---|---|
| OPEN-001 | 成员姓名、学号、GitHub 用户名、负责模块 | 组长 | 非阻塞 |
| OPEN-002 | 答辩日期与提交截止时间 | 组长 | 非阻塞 |

权限口径：按角色执行最小权限，鉴权由 API 中间件完成。

命令与接口示例：`npm test`；`POST /api/activities/1/registrations`。
