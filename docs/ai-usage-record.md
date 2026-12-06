> 文档版本：v1.0.22
> 最后更新：2026-12-06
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
| AI-008 | 2026-12-03 | 项目组 | Issue #5 并发与边界实现 | 实现事务报名、幂等、截止校验、50 并发零超卖、本人退报与 FIFO 递补，补齐四项验收测试及输出归档 | TC-004、TC-005、TC-011、TC-012 通过；50 并发结果为 10 个 ADMITTED、40 个 WAITLISTED；全量测试、lint、前端构建通过 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `backend/src/app.ts`、`backend/src/types.ts`、`backend/tests/registration-engine.test.ts`、前端 API、`docs/04_测试与安全.md`、`docs/08_API接口.md`、`docs/demo/test-output/issue-5-npm-test.txt` | 根 `npm test`：脚本 7/7、后端 12/12、前端 5/5；根 `npm run lint`；前端 build；`git diff --check` | 改写 | 依据 Issue #5 验收实现事务闭环；本地 Bearer 身份明确标注为开发测试方式，未新增生产认证依赖 | 7c12f4d、f53bf41、PR #30 |
| AI-009 | 2026-12-03 | 项目组 | Issue #5 PR 复核修正 | 阻断生产环境通过骨架 POST/PATCH 绕过报名名额事务；验证生产路径和现有测试 | 生产环境骨架写接口返回 404 且数据不变；全量测试、lint、前端构建通过 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `backend/src/app.ts`、`backend/tests/registration-engine.test.ts`、`docs/04_测试与安全.md`、`docs/08_API接口.md`、`docs/需求追溯矩阵.md`、`CHANGELOG.md` | 根 `npm test`：脚本 7/7、后端 13/13、前端 5/5；根 `npm run lint`；前端 build；`git diff --check` | 改写 | PR 复核发现生产配置仍开放能绕过业务事务的内部写接口；生产关闭 POST/PATCH 骨架路由，开发测试行为保持不变 | 28fee7f、PR #30 |
| AI-010 | 2026-12-03 | 项目组 | Issue #5 合并前复核 | 审查功能正确性与稳健性，修复默认时钟 UTC 与东八区活动时间口径的 8 小时偏移 | TC-018 通过：UTC 12:30 格式化为 20:30，东八区窗口内报名成功；全量测试、lint、前端构建通过 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `backend/src/types.ts`、`backend/src/app.ts`、`backend/tests/registration-engine.test.ts`、API/测试/追溯/CHANGELOG 文档 | 根 `npm test`：脚本 7/7、后端 15/15、前端 5/5；根 `npm run lint`；前端 build；`git diff --check` | 采纳 | 按 API-008 既有东八区约定修复时钟口径，未改变时间格式和注入时钟测试方式 | 93206c5、PR #30 |
| AI-011 | 2026-12-03 | 项目组 | Issue #10 活动发布 | 补齐 API-005 发布路由与发布后容量锁定，修正单字段时间更新绕过校验 | TC-019 通过：发布后派生报名中、改容量返回 CAPACITY_LOCKED、重复发布幂等、取消态拒绝、发布后可报名；全量测试、lint、前端构建通过 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `backend/src/app.ts`、`backend/tests/backend-skeleton.test.ts`、API/测试/追溯/CHANGELOG 文档 | 根 `npm test`：脚本 7/7、后端 17/17、前端 5/5；根 `npm run lint`；前端 build；`git diff --check` | 改写 | 状态转换规则由人按 REQ-003 与状态机写死；AI 只生成路由骨架和用例，补充重复发布幂等与取消态拦截 | 待关联、Issue #10 |
| AI-012 | 2026-12-04 | 项目组 | PR #29 合并重建 | 在最新 main 上移植 PR #29 独有的报名与候补加固：历史候补序号不复用、正安全整数 CHECK 与部分唯一索引、旧库迁移校验、严格东八区时间、报名请求体契约、跨连接 SQLite 写锁 | 后端 33/33、typecheck、lint 通过；TC-020 至 TC-023 覆盖新约束；API、验收、追溯矩阵同步；不覆盖 PR #30/#32 的报名、退报、递补、发布能力 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `backend/src/db.ts`、`backend/src/time.ts`、`backend/src/app.ts`、`backend/tests/{time-validation,db-migration,registration-request,registration-lock}.test.ts`、`backend/tests/helpers/lock-worker.mjs`、API/测试/验收/追溯/CHANGELOG/AI 记录文档 | 根 `npm test`、后端 `typecheck`/`lint`、`git diff --check` | 改写 | 以最新 main 为基线保留 #30/#32 功能，仅移植 PR #29 独有约束；历史序号查询改为全状态非空 `MAX(waitlist_seq)`，避免机械 rebase 覆盖退报、递补与发布 | 99e412e、8bb3bee、c4fc4b5、PR #29 |
| AI-013 | 2026-12-03 | 项目组 | Issue #8 认证 | 按 Issue #8 实现注册/登录、bcrypt cost 12 落库、HS256 JWT 签发与校验、三角色种子账号与 AC-001 测试 | AC-001：三角色可注册并登录；`password_hash` 为 cost 12 的 bcrypt 串且无明文；重复用户名 400；错误密码 401；过期与篡改令牌被拒 | DeepSeek Harness / deepseek-flash（标识见 OPEN-004） | `backend/src/auth/`、`backend/tests/auth.test.ts`、`backend/tests/jwt.test.ts`、`backend/tests/auth-config.test.ts`、`backend/src/seed.ts` | `npm test --workspace backend`、`npm run lint --workspace backend`、`npm run typecheck --workspace backend`、`git diff --check` | 改写 | AI 产出实现与测试骨架；鉴权语义、错误码、"生产禁止管理员自助注册"与"不引入第三方 JWT 库、改用 node:crypto HS256"由人确认；编号在 PR #29 合并后由 AI-012 顺延为 AI-013 | `PR #34`、Issue #8 |
| AI-014 | 2026-12-03 | 项目组 | 仓库配置 | 取消 `ai-ref` 提交关联规则：全仓治理文件移除 commit 携带 `ai-ref` 的强制要求，关联改由 PR 描述使用记录表给出 | 8 个治理文件规则行零残留（变更说明与历史存档保留）；`git diff --check` 干净；PR 模板与 Issue 模板表格结构完整 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | `AGENTS.md`、`CONTRIBUTING.md`、`docs/review-checklist.md`、`docs/issue-coverage-audit.md`、`docs/demo/README.md`、`docs/maintainer-guide.md`、`.github/` 两个模板、`CHANGELOG.md` | 全仓 `grep -rni ai-ref` 复查残留；`git diff --check`；`npm run lint`；`npm test`（worktree 基线 1 项时间为 2026-12-03 已知失败，见变更记录） | 改写 | 维护者 2026-12-03 决定不再要求提交携带 `ai-ref`，历史提交与 `docs/demo/` 存档按诚信条款不回改；编号因 main 已占用 AI-012/AI-013 顺延为 AI-014 | 待本 PR 合并后回填 |
| AI-015 | 2026-12-04 | 项目组 | Issue #13 鉴权与越权拦截 | 实现端点权限矩阵与统一鉴权中间件：JWT 校验、角色判定、社团归属与本人校验、未声明端点默认拒绝；非生产兼容开发态令牌 | AC-012 六条全部覆盖（401/403/跨社团/非本人/越权无数据变更/默认拒绝）；后端 67/67、lint、typecheck 通过 | DeepSeek Harness / deepseek-flash（标识见 OPEN-004） | `backend/src/auth/policy.ts`、`backend/src/auth/authorize.ts`、`backend/src/app.ts`、`backend/tests/authz.test.ts`、`backend/tests/authz-endpoints.test.ts`、`docs/02_系统设计.md`、`docs/08_API接口.md` | `npm test`、`npm run lint --workspace backend`、`npm run typecheck --workspace backend`、`git diff --check` | 改写 | AI 产出矩阵与中间件骨架；权限矩阵、默认拒绝策略与“系统管理员不代管社团活动”的边界由人确认 | 见 PR、Issue #13 |
| AI-016 | 2026-12-03 | 项目组 | 前端设计系统与骨架 | 建立深色极客风设计系统规范、Tailwind 设计令牌、全局 Layout、基于角色的路由守卫与菜单渲染、注册状态徽章组件 | 设计令牌落在 4/8px 网格；等宽字体应用于活动 ID/状态码/理由码；三种角色路由按 meta.roles 守卫，无权限菜单项用条件渲染从 DOM 移除而非 disabled；StatusBadge 区分 ADMITTED/WAITLISTED/CANCELLED；不实现名额判定与递补；不破坏既有 ActivityApp 测试 | Claude Code / 会话模型（标识见 OPEN-004） | docs/design.md、frontend/src/styles/index.css、frontend/src/auth/、frontend/src/router/、frontend/src/layout/、frontend/src/components/、frontend/src/views/、frontend/{vite.config.ts,index.html,package.json,src/main.ts} | `npm test`（27 个单元测试用例通过）、`npm run lint`、`npm run build`；不破坏既有 ActivityApp 测试 | 采纳 | 设计令牌、角色路由守卫与状态徽章组件按验收条件落地，无需改写（深色主题后续由 AI-022 切换为浅色） | c0246e9、PR #14 |
| AI-017 | 2026-12-03 | 项目组 | 系统管理员前端 | 实现系统管理员模块三个视图：社团管理（API-003 创建并指派管理员）、全局活动列表（API-006 筛选）、审计日志（API-012 只读表格） | 社团表单失败时顶部 Alert 直接展示后端原始 `error.code`（如 `DUPLICATE`/`NOT_FOUND`），不得只显示“请求失败”；活动列表按状态/社团/时间筛选，接口返回空数组时在表格位置渲染空状态占位图+“没有找到符合条件的活动”；审计日志先定义 TS Interface，`await` 拿到数据后用 `delete` 剔除 `password_hash`/`token`/`email`，敏感字段不进响应式状态与 DOM；不破坏既有 ActivityApp 测试；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/api.ts、frontend/src/views/{ClubManageView,AdminActivitiesView,AuditLogView}.vue、frontend/src/router/index.ts、frontend/src/auth/permissions.ts、frontend/tests/admin-views.test.ts | `npm test`（27 个单元测试用例通过）、`npm run lint`、`npm run build`；Vitest 组件测试覆盖三条验收红线 | 改写 | 任务描述 API 编号与基线文档不符，按用户确认采用 API-003/006/012 | 8857c07、PR #14 |
| AI-018 | 2026-12-03 | 项目组 | 社团管理员前端 | 实现社团管理员活动生命周期管理：创建/编辑表单（API-004 创建草稿 + PATCH 编辑）、发布（API-005）、取消（API-010） | 编辑已发布（`status==='PUBLISHED'`）活动时容量输入框设为 readonly 并显示提示“已发布活动不可修改容量”；点击“取消活动”先弹二次确认，用户确认后才发起 API-010 请求；发布/取消/保存任一失败时 Alert 直接展示后端原始 `error.code`（不能只写“操作失败”）；不破坏既有测试；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/api.ts、frontend/src/views/ActivityManageView.vue、frontend/tests/activity-manage.test.ts | `npm test`（27 个单元测试用例通过）、`npm run lint`、`npm run build`；Vitest 组件测试覆盖三条验收红线 | 改写 | 任务描述 API 编号与基线文档不符（取消=API-010 而非 API-012，创建/发布=API-004/005），沿用“按基线文档”口径；无第三方 UI 库故用原生 modal 实现二次确认 | 8857c07、PR #14 |
| AI-019 | 2026-12-03 | 项目组 | 社团管理员前端 | 实现名单管理与候补队列视图：名单表格（API-011 列顺序强一致）、候补队列 Tab（WAITLISTED 前端按 waitlistSeq 升序）、CSV 导出（文件名 activity_{活动ID}_{YYYYMMDDHHmmss}.csv） | 名单表头严格等于 API-011 返回的 `columns` 顺序（不改写、不重排）；候补队列只显示 `status==='WAITLISTED'` 且前端强制按 `waitlistSeq` 升序排序；导出文件名匹配 `activity_{活动ID}_{14位时间戳}.csv`；不破坏既有 ActivityApp/admin/manage 测试；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/api.ts、frontend/src/utils/rosterCsv.ts、frontend/src/views/RosterView.vue、frontend/src/router/index.ts、frontend/src/auth/permissions.ts、frontend/tests/roster-view.test.ts | `npm test`（27 个单元测试用例通过）、`npm run lint`、`npm run build`；Vitest 覆盖列顺序、候补升序、文件名规则三条红线 | 改写 | 任务路径 `src/views/club-admin/` 与仓库扁平约定不符，沿用 `src/views/`；候补数据源按“对接 API-011”口径从名单 rows 筛选 WAITLISTED（API-015 未纳入）；后端尚未实现 `/activities/:id/roster` 路由，前端按 docs/08_API接口.md 契约实现 | 8857c07、PR #14 |
| AI-020 | 2026-12-03 | 项目组 | 学生端前端 | 学生端报名状态视图：复用 StatusBadge 渲染四种状态（ADMITTED/WAITLISTED/CANCELLED/递补 PROMOTED），并将 reason_code 原样以等宽字体展示在徽章右侧 | StatusBadge 支持 PROMOTED（已递补）；reasonCode==='PROMOTED' 时徽章展示递补态；reason_code 以等宽字体（.code / font-family: var(--font-mono)）原样展示在徽章右侧（如 REQ_CANCEL_TIMEOUT）；不破坏既有 StatusBadge 使用处；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/components/StatusBadge.vue、frontend/src/views/MyRegistrationsView.vue、frontend/tests/my-registrations.test.ts | `npm test`（27 个单元测试用例通过）、`npm run lint`、`npm run build`；Vitest 覆盖四状态徽章与理由码等宽展示 | 改写 | 任务路径 `src/views/student/` 与仓库扁平约定不符，沿用既有 `src/views/MyRegistrationsView.vue`（学生端 /my-registrations 路由视图）；PROMOTED 是 reason_code 而非 TBL_REGISTRATION.status 枚举，故在视图派生展示态并扩展全局 StatusBadge；真实“本人报名列表”后端接口尚未实现，视图沿用骨架演示数据 | 8857c07、PR #14 |
| AI-021 | 2026-12-03 | 项目组 | 验收清理（QA） | QA 排查与修复：数据脱敏、角色权限隐藏、空状态与异常处理、编译验证 | 全仓无 password/password_hash/token/email 输出（审计日志经 delete 脱敏）；越权路由/菜单从 DOM 移除而非 disabled；v-for/.map 列表在空数组时有明确空状态；接口请求错误捕获并输出 reason_code（含列表加载）；不破坏既有测试；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | frontend/src/api.ts、frontend/src/views/{AdminActivitiesView,ActivityManageView,AuditLogView,RosterView}.vue、frontend/tests/{admin-views,activity-manage}.test.ts | `npm test`（27 个单元测试用例通过）、`npm run lint`、`npm run build`；Vitest 覆盖空状态与 describeError | 改写 | 数据脱敏与角色隐藏经排查已满足红线无需改动；修复 ActivityManageView/AuditLogView 缺失空状态、列表加载错误未输出 reason_code 两处缺口 | 8857c07、ddbf3be、PR #14 |
| AI-022 | 2026-12-03 | 项目组 | 前端设计系统 | 全站主题由深色极客风切换为浅色极客风：更新 docs/design.md 色彩规范、frontend/src/styles/index.css 设计令牌与 color-scheme、frontend/index.html 首屏背景；状态徽章经令牌自动转为浅底深字 | 画布 #f5f7fa、卡片纯白 #ffffff、文字深灰 #1f2328、边框淡灰 #e1e4e8；等宽字体规范保留；body 与 color-scheme 为 light；不修改任何 .vue 组件结构、路由、API 与业务逻辑；lint/test/build 由人核验 | Claude Code / 会话模型（标识见 OPEN-004） | docs/design.md、frontend/src/styles/index.css、frontend/index.html | `npm test`（27 个单元测试用例通过）、`npm run lint`、`npm run build`；浏览器刷新走查卡片/表格/弹窗/徽章对比度 | 采纳 | 无第三方 UI 库（非 Element Plus/Ant Design），暗色仅存在于 Tailwind 设计令牌与 index.html 首屏背景，改令牌即可全局生效 | 8857c07、PR #14 |
| AI-023 | 2026-12-04 | 项目组 | Issue #15 凭证分离与验证码 | 实现 TBL_CREDENTIAL/TBL_VERIFY_CODE、API-016 注册验证码、登录失败锁定，并迁移旧库凭证 | 后端 73/73、前端 28/28、lint/typecheck 通过；TC-024 覆盖无码/错码/过期/已用/超次/重发/锁定；明文不落库 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | backend/src/auth/{credentials,verify-code}.ts、auth-router.ts、db.ts、seed.ts、tests/credentials.test.ts、08/07/04/09/追溯/CHANGELOG 文档 | 根 npm test、npm run lint、typecheck、git diff --check | 改写 | 身份/凭证分离与验证码错误码口径由人按 Issue #15 写死；AI 产出实现骨架与测试；锁定状态用 423 避免与 401 混淆 | 待关联、Issue #15 |
| AI-024 | 2026-12-04 | 项目组 | Issue #12 审计查询 | 实现 API-012 按活动/动作过滤与分页、三级权限隔离、camelCase 响应与不可变约束 | 后端 78/78、lint/typecheck 通过；TC-025 覆盖四类动作、权限、分页与写接口 404 | WorkBuddy Agent / 会话默认模型（标识见 OPEN-004） | backend/src/app.ts、types.ts、auth/policy.ts、tests/audit-logs.test.ts、08/04/09/CHANGELOG 文档 | 根 npm test、npm run lint、typecheck、git diff --check | 改写 | 三级权限口径与只增不改约束由人按 Issue #12 写死；AI 产出查询骨架与测试 | 待关联、Issue #12 |
| AI-025 | 2026-12-04 | 项目组 | Issue #9 社团与管理员指派 | 实现 API-003：系统管理员创建社团并在同一事务内把被指派账号改为 CLUB_ADMIN；权限矩阵增补 POST /clubs 仅 SYS_ADMIN | AC-002 四条：SYS_ADMIN 可建社团、被指派用户角色变为 CLUB_ADMIN、非系统管理员 403、重名 400；附带账号不存在 404 与参数 400；后端 72/72 通过 | DeepSeek Harness / deepseek-flash（标识见 OPEN-004） | `backend/src/app.ts`、`backend/src/auth/policy.ts`、`backend/tests/clubs.test.ts`、`docs/08_API接口.md`、`docs/02_系统设计.md` | `npm test --workspace backend`、`npm run lint --workspace backend`、`npm run typecheck --workspace backend` | 改写 | AI 产出路由与事务骨架；社团/管理员指派的业务边界、错误码与权限归属由人确认 | 见 PR、Issue #9 |
| AI-026 | 2026-12-05 | 项目组 | Issue #11 取消与名单导出 | 实现 API-010 活动取消（事务批量置 CANCELLED + 逐条 CANCEL 审计 + 重复取消幂等）与 API-011 名单 CSV 导出（固定列序、状态与候补序号排序、空名单仅表头） | AC-008/AC-009：取消后无 ADMITTED/WAITLISTED、报名返回 CLOSED、重复取消 0 且不重复审计、CSV 表头与排序正确、空名单仅表头、跨社团 403、404 | DeepSeek Harness / deepseek-flash（标识见 OPEN-004） | `backend/src/app.ts`、`backend/src/auth/policy.ts`、`backend/tests/activity-cancel-roster.test.ts`、`docs/08_API接口.md`、`docs/02_系统设计.md` | `npm test --workspace backend`、`npm run lint --workspace backend`、`npm run typecheck --workspace backend` | 改写 | AI 产出取消事务、CSV 格式化与用例；取消语义、审计口径与导出列顺序由人按 AC-008/AC-009 确认 | 见 PR、Issue #11 |
| AI-027 | 2026-12-05 | 项目组 | Issue #15 安全测试与核验 | 产出凭证/验证码/鉴权/速率限制的安全测试用例骨架、密钥扫描脚本骨架与修复复验流程框架 | 用例骨架覆盖凭证（bcrypt cost/明文不落库/不进日志/不进审计/不进响应）与验证码（仅 code_hash/5 分钟过期/5 次上限/消费即失效/明文不落库）；越权矩阵 401/403、输入校验 400、速率限制锁定；扫描脚本命中告警结构与 .gitignore 校验可运行；不编造阈值与结论 | 会话默认模型（模型标识待 OPEN-004 确认） | docs/demo/ai-output/AI-027-output.md、scripts/scan-secrets.js、docs/ai-usage-record.md | 骨架结构走查、`node --check scripts/scan-secrets.js`、编号唯一性检查；判定阈值与验收结论由人复核后回填 | 改写 | 本次 AI 仅产出用例与脚本骨架，未执行测试、未判定阈值、未下验收结论；判定阈值、处置逻辑、验收结论由人填写；安全核验状态=待验收（通过/失败待人工复验后回填）；编号因 AI-025、AI-026 已占用顺延为 AI-027 | 待关联、Issue #15 |
| AI-028 | 2026-12-06 | 项目组 | Issue #18–#20 交付 | 补写报告第 3–7 章与 AI 使用声明，编写 7 步演示脚本与打包检查脚本，回填门禁实测输出 | 第 3 章含提示与上下文、Agent 流程、失败纠偏、人工判断；第 4 章按模块引用关键代码与 commit/PR；第 5 章逐条对应 TC-001 至 TC-015 并附 2026-12-06 实测输出；第 6–7 章来自 CHANGELOG 与真实事件；演示脚本按 docs/10 第 2 节 7 步；ZIP 脚本排除 node_modules/.env/实验素材 | WorkBuddy Agent / Tencent Hunyuan Hy（2026-12-06） | report/report.md、docs/demo/demo-run/script.md、scripts/pack_submission.py、docs/demo/test-output/ | `npm test`（脚本 7/7、后端 91/91、前端 30/30）、`npm run lint`、后端 typecheck、前端 build、`node scripts/scan-secrets.js`（126 文件 0 命中）；`node --check` 与打包清单核对 | 改写 | AI 产出章节结构与表格初稿，人工按已关闭 Issue、PR 与实测输出改写数值、取舍和结论；不补造成员姓名学号与历史模型标识 | 9879875、PR #46 |
| AI-029 | 2026-12-06 | 项目组 | 本地实测接线修复 | 修复前端管理端点未携带 JWT、登录视图使用骨架 token、发布动作方法不一致，使 7 步浏览器实测可执行 | 管理端点从 `cer.auth` 读 JWT；API-002 登录把 `SYS_ADMIN` 映射为 `SYSTEM_ADMIN`；发布使用 POST；前端测试覆盖四条管理调用 | WorkBuddy Agent / Tencent Hunyuan Hy（2026-12-06） | `frontend/src/api.ts`、`frontend/src/views/LoginView.vue`、`frontend/tests/api-auth.test.ts`、`docs/08_API接口.md` | `npm test --workspace frontend`（7 文件 30/30）、`npm run lint --workspace frontend`、`npm run build --workspace frontend`；浏览器实测见 `docs/demo/demo-run/browser-check.md` | 改写 | AI 产出接线补丁与用例骨架，人工按 API-002/005 契约确认方法、角色映射与令牌来源 | 9879875、PR #46 |
| AI-030 | 2026-12-06 | 项目组 | 浏览器实测缺陷修复 | 修复 API-004 仍要求请求体 clubId、seed 未建社团、报名后名额计数不刷新 | POST /api/activities 不带 clubId 时按登录身份派生；seed 幂等创建「演示社团」并指派 clubadmin；报名成功后重载活动与详情；角色默认落地路由按角色映射 | WorkBuddy Agent / Tencent Hunyuan Hy（2026-12-06） | `backend/src/app.ts`、`backend/src/seed.ts`、`backend/tests/backend-skeleton.test.ts`、`frontend/src/ActivityApp.vue`、`scripts/browser-check.mjs`、`docs/demo/demo-run/` | 后端 91/91、lint/typecheck 通过；CDP 控制 Edge 走查 5 个界面检查点，控制台错误 0；7 步演示输出归档 | 改写 | AI 产出补丁与走查脚本，人工按 API-004 契约确认 clubId 由服务端派生，并按截图复核计数刷新 | 9879875、PR #46 |
| AI-031 | 2026-12-06 | 项目组 | 实操测试：并发与功能完备性 | 编写真实 HTTP 并发验收脚本、补齐学生本人报名闭环、修复名单 CSV 契约不一致 | `scripts/acceptance-check.mjs` 验 50 并发零超卖、100 次幂等、FIFO 递补、跨用户 403 与取消清零；新增 API-017 `/registrations/mine` 并按 user_id 隔离；报名优先用 API-002 JWT；前端「我的报名」接真实数据并支持退报；`getRoster` 按 content-type 兼容后端 CSV 与旧 JSON mock，新增 `parseRosterCsv` | WorkBuddy Agent / Tencent Hunyuan Hy（2026-12-06） | `scripts/acceptance-check.mjs`、`scripts/role-check.mjs`、`scripts/browser-check.mjs`、`backend/src/app.ts`、`backend/src/auth/policy.ts`、`backend/tests/authz-endpoints.test.ts`、`frontend/src/api.ts`、`frontend/src/utils/rosterCsv.ts`、`frontend/src/views/MyRegistrationsView.vue`、`frontend/src/views/RosterView.vue`、`frontend/tests/`、`docs/08_API接口.md`、`docs/demo/acceptance/`、`docs/demo/demo-run/` | `npm test`（脚本 7/7、后端 93/93、前端 33/33）、lint、后端 typecheck、前端 build 通过；真实 HTTP 并发验收 10/10；CDP 走查登录→报名→我的报名→界面退报→审计 7 步，应用控制台错误 0；三角色入口走查 4/4 | 改写 | AI 产出验收脚本与补丁，人工按 API-008/009/011/017 契约核对身份来源、响应格式与权限隔离；未把 Vite HMR 的 bfcache WebSocket 噪声计为应用错误；成员姓名学号仍按 OPEN-001 待登记 | 待关联、Issue #20 后续实测 |
| AI-032 | 2026-12-05 | 项目组 | Issue #3 退报与候补递补 | 按 Issue #3 与开发交接方案实现 API-009：修正候补退出状态、历史序号保留与退报窗口校验，补齐 FIFO 递补、本人权限、整笔回滚与并发下只释放一次名额的回归测试 | AC-006、AC-007（含 AC-013 历史序号不复用）：本人且在报名窗口内可退报，已录取者退出写 `WITHDRAWN`，候补主动退出写 `WAITLIST_LEFT`；退后人数低于容量时同一事务内取候补序号最小者转 `ADMITTED` 并写 `PROMOTE`；`WITHDRAW` / `PROMOTE` 任一步失败整笔回滚；退出与递补均保留历史候补序号且新号不复用；非本人 403、重复退报 409 `INVALID_STATE`、窗口外 409 `CLOSED` 且无写入；后端测试、typecheck、lint 通过 | ZCode / GLM-5.4 | `backend/src/app.ts`、`backend/tests/withdrawal.test.ts`、`backend/tests/{registration-engine,backend-skeleton}.test.ts`、需求/设计/数据库/API/测试/验收/追溯/CHANGELOG 文档 | `npm run test --workspace backend`、`npm run typecheck --workspace backend`、`npm run lint`、`npm test`、`git diff --check` | 改写 | 实现工具沿用预登记；后续 Codex 审阅并补最高号退出回归。Issue #3 分支定向 48/48、后端 121/121、前端 28/28（证据 docs/demo/test-output/issue-3-npm-test.txt）；合入 main 并解决冲突后全量脚本 7/7、后端 124/124、前端 35/35，lint/typecheck/build 与密钥扫描 133 文件 0 命中（证据 docs/demo/test-output/merge-issue-3-npm-test.txt、merge-issue-3-gates.txt）；三态由认领人确认 | 451fcbd、7803960、PR #45、Issue #3；合入 main 时与 AI-027 撞号顺延为 AI-032 |
| AI-033 | 2026-12-06 | 项目组 | 交付文档整理与 DOCX 导出 | 补齐 03 第 2 节工具与模型表；修复 AI 使用记录总表被空行切断的排版；按 Issue 负责人溯源填 team 成员表与分工登记；把 report.md 导出为 report.docx；清理零引用残留文件 | 03 工具表覆盖实际出现的全部工具；总表 AI-001 至 AI-032 连成单表无断裂；team 表含四位成员 GitHub 用户名、概括模块与溯源 Issue；DOCX 保留全部 522 段、目录 44 条、表格 37 张；TASK.md 与 DESIGN.md 零引用后删除 | WorkBuddy Agent / Tencent Hunyuan Hy（2026-12-06） | `docs/03_AI辅助开发过程.md`、`docs/ai-usage-record.md`、`docs/team.md`、`report/report.md`、`report/report.docx`、`.gitignore` | HTML 质量门禁 6 维全 100；DOCX 转换 verify 522/522 段 0 缺失、标题 43/43 绑定；`git diff --check`；全仓引用检索确认待删文件零引用 | 改写 | AI 产出表格与导出脚本，人工核对 Issue 负责人归属、排版断行根因与 DOCX 结构；姓名学号仍按 OPEN-001 待组长登记，未编造个人信息；未把转换中间产物 output/ 入库 | 待关联、交付文档收尾 |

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
| v1.0.22 | 2026-12-06 | 修复总表空行断裂，新增 AI-033 交付文档整理与 DOCX 导出记录 | 项目组 | — |
| v1.0.21 | 2026-12-06 | 合入 Issue #3 退报与候补递补记录为 AI-032（原编号 AI-027 与 main 安全骨架记录撞号顺延）；同步前端「我的报名」真实数据接入与徽章/历史号展示规则 | 项目组 | — |
| v1.0.20 | 2026-12-06 | 新增 AI-031：并发实操验收、API-017 本人报名闭环、报名真实 JWT、名单 CSV 契约兼容 | 项目组 | — |
| v1.0.19 | 2026-12-06 | 新增 AI-030：API-004 clubId 派生、seed 演示社团、报名后计数刷新与 CDP 走查 | 项目组 | — |
| v1.0.18 | 2026-12-06 | 新增 AI-029：前端鉴权接线与浏览器实测修复；报告与账本条数同步 | 项目组 | — |
| v1.0.17 | 2026-12-06 | 新增 AI-028：Issue #18–#20 报告补写、演示脚本与打包核对；安全测试骨架由重复编号 AI-025 顺延为 AI-027 | 项目组 | — |
| v1.0.16 | 2026-12-05 | 新增安全测试与核验骨架：Issue #15 用例骨架、密钥扫描脚本骨架、修复复验流程框架，判定阈值与验收结论留人工填写 | 项目组 | — |
| v1.0.13 | 2026-12-04 | AI-008 至 AI-014 与 main 分支编号冲突，顺延为 AI-015 至 AI-021 并回填核验方式、三态、关联提交 | 项目组 | — |
| v1.0.12 | 2026-12-03 | 新增 AI-021 浅色极客风主题切换记录 | 项目组 | — |
| v1.0.11 | 2026-12-03 | 新增 AI-020 验收清理（QA）记录 | 项目组 | — |
| v1.0.10 | 2026-12-03 | 新增 AI-019 学生端报名状态视图记录 | 项目组 | — |
| v1.0.9 | 2026-12-03 | 新增 AI-018 社团管理员名单与候补队列记录 | 项目组 | — |
| v1.0.8 | 2026-12-03 | 新增 AI-017 社团管理员活动生命周期记录 | 项目组 | — |
| v1.0.7 | 2026-12-03 | 新增 AI-016 系统管理员模块记录 | 项目组 | — |
| v1.0.6 | 2026-12-03 | 新增 AI-015 前端设计系统与骨架记录 | 项目组 | — |
| v1.0.5 | 2026-12-03 | 追加 AI-014 记录（取消 `ai-ref` 提交关联规则） | 项目组 | — |
| v1.0.4 | 2026-11-30 | AI 使用记录从简：移除逐字原始输出与截图必填，改为记录任务、工具、输入输出位置、三态、关联提交；示例去除拒绝项重复字段 | 项目组 | — |
| v1.0.3 | 2026-11-29 | "AI 交互账本"更名为"AI 使用记录"，文件重命名为 `ai-usage-record.md` | 项目组 | — |
| v1.0.2 | 2026-11-29 | 追加 AI-003 失败与纠偏记录 | 项目组 | — |
| v1.0.1 | 2026-11-29 | 追加 AI-002 记录 | 项目组 | — |
| v1.0.0 | 2026-11-29 | 初稿：AI-001 记录 | 项目组 | — |

## 9. 待确认

| 编号 | 事项 | 责任人 | 阻塞程度 |
|---|---|---|---|
| OPEN-001 | 成员姓名、学号（GitHub 用户名与负责模块已在 team.md 登记） | 组长 | 非阻塞，报告提交前补齐 |
| OPEN-002 | 答辩日期与提交截止时间 | 组长 | 非阻塞 |

权限口径：按角色执行最小权限，鉴权由 API 中间件完成。

命令与接口示例：`npm test`；`POST /api/activities/1/registrations`。
