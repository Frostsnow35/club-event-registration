# 校园社团活动报名与候补管理系统

> 文档状态：第 1–2 章（Issue #17 交付）
> 作者 / 责任人：文档职能线
> 终审：@Frostsnow35
> 关联文档：`docs/01_需求与范围.md`、`docs/02_系统设计.md`、`docs/07_数据库设计.md`、`docs/iteration-digest.md`

## 第 1 章 需求与范围

### 1.1 问题与价值

社团活动集中报名时，三个问题反复出现：名额超卖、同一学生重复占位、退报后名额空置。本系统用数据库事务与唯一约束把名额判定变成可复验的过程，候补递补由事务自动完成，不依赖人工盯守。

成功判据沿用 `docs/01_需求与范围.md` 第 1 节：50 并发请求抢 10 个名额，成功数等于 10，有效报名数等于 10。该判据在 TC-011 中以脚本输出留证。

### 1.2 角色与诉求

| 角色 | 诉求 | 关键权限 | 对应用户故事 |
|---|---|---|---|
| 学生 | 查看活动、报名、退报、知道是否被递补 | 报名与退报本人记录 | US-001 |
| 社团管理员 | 发布活动、掌握名单、导出结果 | 仅本社团活动管理 | US-002 |
| 系统管理员 | 管理社团与账号、查看全局审计 | 跨社团只读与管理 | US-003 |

角色权限按端点显式声明于 `backend/src/auth/policy.ts`；未声明的 `/api/**` 由统一中间件返回 404，实现默认拒绝（Issue #13 / AC-012）。

### 1.3 核心闭环

系统只做一条闭环：管理员发布活动 → 学生报名，满额进入 FIFO 候补 → 学生退报，事务内自动递补 → 管理员查看名单与审计日志。报名判定顺序见 `docs/01_需求与范围.md` 第 5.3 节：鉴权 → 窗口校验 → 唯一约束查重 → 事务内统计有效数 → 写入 ADMITTED 或 WAITLISTED → 写审计日志 → 提交。

两类状态机：活动存储状态为 DRAFT、PUBLISHED、CANCELLED，报名中与已结束由当前时间与窗口派生，不引入定时器（ADR-005）；报名状态为 ADMITTED、WAITLISTED、WITHDRAWN、WAITLIST_LEFT、CANCELLED，递补将 WAITLISTED 转为 ADMITTED。

### 1.4 功能需求与验收

12 条 P0 需求与验收标准逐条对应，编号沿用需求文档，不另起新号：

| 编号 | 需求 | 验收 | 交付 Issue |
|---|---|---|---|
| REQ-001 | 本地注册登录与角色分配 | AC-001 | #8、#15 |
| REQ-002 | 系统管理员建社团并指派管理员 | AC-002 | #9、#36 |
| REQ-003 | 活动创建、发布、取消与容量锁定 | AC-003 | #10、#11 |
| REQ-004 | 活动列表、筛选与详情 | AC-004 | #4、#14 |
| REQ-005 | 名额判定与理由码 | AC-005 | #2 |
| REQ-006 | FIFO 候补队列 | AC-006 | #2 |
| REQ-007 | 本人退报与事务内递补 | AC-007 | #3 |
| REQ-008 | 活动取消统一置为取消态 | AC-008 | #11 |
| REQ-009 | 名单查看与 CSV 导出 | AC-009 | #14 |
| REQ-010 | 名额变更审计日志 | AC-010 | #12 |
| REQ-011 | 并发零超卖与幂等报名 | AC-011 | #5 |
| REQ-012 | 角色权限与越权拦截 | AC-012 | #13 |

REQ-001 的验收条件在 Issue #15 中扩展：注册必须带 6 位验证码（API-016），凭证与身份分离，连续 5 次登录失败锁定 15 分钟。该扩展对应 AC-018 / TC-024。

### 1.5 范围边界

| 纳入 | 排除 |
|---|---|
| 活动发布与名额判定 | 支付与订单 |
| 候补队列与自动递补 | 第三方登录 |
| 审计日志与 CSV 导出 | 短信与微信推送 |
| 三种角色权限 | 推荐算法 |
| 本地并发测试 | 时段冲突检测 |
| AI 过程使用记录 | 附件上传与多级审批 |

排除项不进入本报告后续章节，也不进入 ZIP 提交包。

### 1.6 成员与分工

成员姓名、学号、GitHub 用户名按 `docs/team.md` 的 OPEN-001 登记后补入。当前该表仍为"待登记"状态，本报告不填写未经确认的个人信息。

| 职能线 | 交付物 | 对应标签 | 登记状态 |
|---|---|---|---|
| 前端界面与表单 | 活动列表、报名表单、状态展示 | `area/frontend` | OPEN-001 待登记 |
| 后端名额引擎与事务 | 报名判定、事务、递补、审计日志 | `area/backend` | OPEN-001 待登记 |
| 测试、安全与证据 | 测试用例、并发脚本、扫描与复验 | `area/test` | OPEN-001 待登记 |
| 文档、报告与答辩 | 报告章节、AI 记录汇总、演示材料 | `area/docs` | OPEN-001 待登记 |

### 1.7 小结

范围锁定在单校区单活动的报名闭环，所有需求都有编号与验收标准，所有验收都有对应 Issue 与测试用例。第 2 章说明该闭环如何落到架构与数据模型。

## 第 2 章 系统设计

### 2.1 架构总览

```
浏览器 → Vue 3 前端 → Express API → 鉴权与角色中间件
                                  ├─ 名额引擎 → 仓储层 → SQLite（WAL）
                                  └─ 活动与名单管理 → 仓储层 → SQLite
                                  名额引擎 → 审计日志
```

前端通过 HTTP 调用 API；API 先经鉴权与角色中间件，再分流到名额引擎或管理模块；两者经仓储层访问 SQLite，名额引擎在同一次事务内写报名记录与审计日志（来源：`docs/02_系统设计.md` 第 1 节）。

模块职责与功能编号：

| 模块 | 职责 | 功能编号 |
|---|---|---|
| Vue 前端 | 活动列表、表单、状态展示、CSV 下载入口 | FUNC-001、FUNC-004 |
| 鉴权中间件 | 令牌校验、角色判定、默认拒绝 | FUNC-012 |
| 活动管理 | 草稿创建、发布、取消、容量锁定 | FUNC-003、FUNC-008 |
| 名额引擎 | 报名判定、候补排队、退报递补 | FUNC-005、FUNC-006、FUNC-007 |
| 名单导出 | 有效报名与候补名单 CSV | FUNC-009 |
| 审计日志 | 记录名额变更动作与理由码，按活动与动作查询 | FUNC-010 |
| 仓储层 | 隔离 SQL 方言，提供事务边界 | FUNC-011 |

### 2.2 架构决策

五条决策按 ADR 编号引用，不另写取舍：

| 编号 | 决策 | 理由 | 被否方案 | 后果 |
|---|---|---|---|---|
| ADR-001 | SQLite 存储 | 零安装，本地与现场演示一致；事务与唯一约束可验证 | MySQL 需服务端安装 | 单写者限制，由 ADR-004 约束 |
| ADR-002 | Vue 3 + Vite + TypeScript | 与表单、列表场景匹配 | React 需更多状态管理约定 | 组件粒度由前端线统一 |
| ADR-003 | Express + TypeScript | 与前端同语言，便于交叉审查 | NestJS 结构更重 | 目录分层靠约定维持 |
| ADR-004 | 事务与唯一索引并发控制 | 零超卖由数据库约束兜底 | 仅用应用层变量计数 | 吞吐受单写者限制，测试以正确性为目标 |
| ADR-005 | 活动状态由时间派生 | 不引入定时器，行为可预测 | 后台任务定时改状态 | 状态读取统一走派生函数 |

Issue #15 增加身份与凭证分离：身份表 `TBL_USER` 不存密码，凭证表 `TBL_CREDENTIAL` 单独存 bcrypt 哈希与失败锁定状态，避免两处哈希漂移。该决策沿用 ADR-001 的本地存储口径，不引入外部认证服务。

### 2.3 数据模型

八张表按职责分三组：

| 分组 | 表 | 关键约束 |
|---|---|---|
| 身份与凭证 | `TBL_USER`、`TBL_CREDENTIAL`、`TBL_VERIFY_CODE` | 用户名唯一；凭证按 user_id 一对一；验证码仅存哈希，5 分钟有效 |
| 业务主体 | `TBL_CLUB`、`TBL_ACTIVITY`、`TBL_REGISTRATION` | 社团名唯一；活动容量为正整数；报名 `(activity_id, user_id)` 唯一 |
| 过程证据 | `TBL_AUDIT_LOG` | 四类动作枚举，只增不改不删 |

报名表的关键 DDL：

```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_activity_user
    ON TBL_REGISTRATION (activity_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_activity_waitlist_seq
    ON TBL_REGISTRATION (activity_id, waitlist_seq)
    WHERE waitlist_seq IS NOT NULL;
```

学生页按 registrationId 更新退出者。仅当本人记录为 ADMITTED 且理由为 PROMOTED 时显示“已递补”；WITHDRAWN 显示“已退报”，WAITLIST_LEFT 显示“已退出候补”。仅 WAITLISTED 行展示候补序号，其他行显示“—”。管理员名单和 CSV 保留历史号。 组件测试覆盖连续两次退出结果、无关行保持原值及历史号隐藏。当前学生页使用示例列表，接口结果绑定已通过组件测试，真实个人列表联调待完成。

候补序号采用正安全整数 CHECK 与部分唯一索引，旧库迁移时先校验历史序号（非整数、越界、重复）再建索引，失败即阻断启动。完整字段见 `docs/07_数据库设计.md`。

### 2.4 接口与错误码

接口编号沿用 `docs/08_API接口.md`：API-001/002 注册登录，API-003 建社团，API-004/005 活动创建与发布，API-008/009 报名与退报，API-011 名单，API-012 审计查询，API-016 获取验证码。接口契约在 `docs/08_API接口.md` 第 4 节逐条定义。

错误码分三层：

| 层 | 码 | 含义 |
|---|---|---|
| 业务判定 | `ADMITTED`、`WAITLISTED`、`DUPLICATE`、`CLOSED`、`CAPACITY_LOCKED` | 名额与状态判定结果 |
| 认证授权 | `UNAUTHENTICATED`、`INVALID_CREDENTIALS`、`ACCOUNT_LOCKED`、`FORBIDDEN` | 401/403/423，未声明端点统一 404 |
| 输入与验证码 | `INVALID_INPUT`、`INVALID_CODE`、`CODE_EXPIRED`、`CODE_USED`、`TOO_MANY_ATTEMPTS` | 参数或验证码校验失败 |

### 2.5 关键取舍

三处取舍直接对应并发与可复验要求：

1. **并发正确性优先于吞吐**。判定与写入包在 `BEGIN IMMEDIATE` 事务内，容量快照在事务内读取，零超卖由唯一索引兜底（ADR-004）。代价是 SQLite 单写者限制，测试以正确性为目标。
2. **状态派生优先于定时任务**。报名中与已结束由当前时间与窗口比较得出，东八区解析拒绝非法日历时间，窗口满足 `start <= instant < end`（ADR-005）。
3. **审计与业务同事务**。报名、退报、递补、取消的日志与业务状态在同一次事务内提交或回滚；日志只增不改不删，无写接口（Issue #12）。

写接口在默认拒绝矩阵中显式声明；生产环境关闭可绕过名额判定的骨架 CRUD，避免测试通道进入演示环境。

### 2.6 小结

架构选择围绕"本地可跑、事务可验、过程可追"三条约束。第 3 章说明 AI 辅助开发过程，第 4–7 章说明实现、测试、分工与复盘，由对应 Issue 交付。

## 第 3 章 AI 辅助开发过程

### 3.1 提示与上下文

AI 调用只处理一个可验收任务，一个任务对应一个唯一 `AI-NNN`。上下文按编号切片提供，不把整仓无差别投喂。策略与证据如下。

| 策略 | 实际做法 | 证据 |
|---|---|---|
| 上下文来源 | 需求编号、状态机、DDL、错误码表、失败栈；一次只给相关片段 | `docs/03_AI辅助开发过程.md` 第 1 节 |
| 投喂边界 | 不复制整个仓库；只带本次任务涉及的源码与文档片段 | `docs/demo/ai-output/` |
| 任务拆分 | 一个 AI 编号一个可验收任务，编号只增不改 | `docs/ai-usage-record.md` 第 2 节 |
| 验收前置 | 先写 `AC-xxx` 或 `TC-xxx` 的期望值，再发起调用 | AI-008 对应 AC-004/005/011/012；AI-015 对应 AC-012 |
| 决策权 | 名额判定、事务边界、错误码、拒绝理由由人写定 | `AGENTS.md` 第 2 节 |
| 输出处理 | 采纳、改写、拒绝三态；记录任务、工具、输入输出位置、关联提交 | `docs/ai-usage-record.md` 第 1、2 节 |

两条提示原文按账本保留：

````text
好的，开始确定项目名字（不要花里胡哨）初始化github仓库，并撰写技术文档。
另外对于仓库协作开发，我有几点想法：
1. 我希望通过发布issue来明确任务，协作者通过认领issue并对issue提交PR来推进项目共建和开发
2. 我希望能在项目中建立一个AGENTS.md来共同性地约束ai开发行为以更好更高效地推进高质量的开发
3. 还有没有其他规范开发、保障开发质量，提升开发效率，服务于课程任务的答辩环节和帮助组员更清晰地了解做了什么，追问我以了解我的看法，有问题请实时追问我。最终得到一个目录结构符合任务要求，科学设计，高效规范的github项目仓库和相应文档
````

````text
CI: All jobs have failed
````

第一条产出仓库初版文档，因用户追加公开可见性与四组标签约束改写后入库（AI-001）。第二条是缺陷报告，AI 定位到根脚本假设子包已存在，产出分发器脚本后复验通过（AI-003）。提示不要求归档逐字原始输出，账本以输入输出位置与三态为最小记录单元。

### 3.2 Agent 流程

| 步 | 动作 | 控制点 | 留痕 |
|---|---|---|---|
| 1 | 从 Issue 提取交付与验收条件 | AC/TC 编号先写定 | Issue 正文、`docs/09_验收标准.md` |
| 2 | 确定上下文切片 | 只带相关需求、DDL、错误码与失败栈 | `docs/ai-usage-record.md` 上下文来源列 |
| 3 | 发起单次任务调用 | 一个任务一个 `AI-NNN` | 账本唯一编号 |
| 4 | 记录工具与模型 | 工具名、模型标识、日期 | 账本工具与模型列 |
| 5 | 人工核对输出 | 对照 AC/TC 逐条断言，关键代码逐行审查 | 核验方式列 |
| 6 | 判定三态 | 采纳、改写或拒绝，写明理由 | 三态与理由列 |
| 7 | 关联提交 | 写入实际 commit 或 PR 编号 | 关联提交列 |
| 8 | 复验归档 | 同一命令重跑，结果写入测试输出目录 | `docs/demo/test-output/` |

流程不要求 Agent 流程截图或原始输出截图。界面演示截图按 `docs/demo/README.md` 命名规则归档。

### 3.3 失败与纠偏

| 编号 | 触发与现象 | 根因分类 | 纠正动作 | 复验 | 三态 |
|---|---|---|---|---|---|
| AI-003 | 推送后 CI 报 `npm error path .../backend/package.json`，ENOENT，Lint 退出码 254 | 代码逻辑错误：根脚本假设子包已存在 | 新增 `scripts/run-workspace.js`，先探测子包与脚本再分发 | `npm test`、`npm run lint`、造缺脚本子包探测；CI run 46172952088 success | 改写 |
| AI-006 | Issue #6 指定使用 AI-004，但该编号已被 Issue #1 占用 | 需求歧义：编号与既有账本冲突 | 按唯一编号规则顺延为 AI-006，不覆盖 AI-004 | 编号唯一性检查、`git show` 核对、12 列检查 | 改写 |
| AI-009 | PR 复核发现生产配置仍开放能绕过名额事务的骨架 POST/PATCH | 代码逻辑错误：审查遗漏 | 生产环境关闭骨架写接口，开发测试行为不变 | TC-017 通过，后端 13/13、lint、前端 build | 改写 |
| AI-010 | 默认时钟按 UTC 解析，与东八区活动窗口相差 8 小时 | 需求歧义：API-008 已约定东八区，实现未对齐 | 默认时钟改为 `Asia/Shanghai`，保留注入时钟测试 | TC-018 通过：UTC 12:30 格式化为 20:30，窗口内报名成功 | 采纳 |
| AI-012 | PR #29 合并重建时机械 rebase 覆盖了退报、递补与发布能力 | 代码逻辑错误：合并基线选择错误 | 以最新 main 为基线，仅移植 PR #29 独有约束；历史序号查询改为全状态非空 `MAX(waitlist_seq)` | 后端 33/33、TC-020 至 TC-023 通过 | 改写 |

账本中三态取值为采纳或改写，无拒绝条目。判定口径：输出未直接入库即改写后采纳，不虚构拒绝记录；AI-001 至 AI-028 逐条理由见 `docs/ai-usage-record.md` 第 2 节。

### 3.4 人工判断

| 判断点 | 人承担的内容 | 证据 |
|---|---|---|
| 需求取舍 | 排除支付、第三方登录、推送、推荐算法；范围锁定单校区单活动闭环 | `docs/01_需求与范围.md` 第 5 节 |
| 验收条件 | TC-011 期望值为 10 个 `ADMITTED`、40 个 `WAITLISTED`、库内有效数 10 | `docs/04_测试与安全.md` 第 2、3 节 |
| 并发语义 | `BEGIN IMMEDIATE` 包住判定与写入，唯一索引兜底，日志同事务提交 | `backend/src/app.ts:108`、`backend/src/db.ts:99` |
| 输出核验 | 根 `npm test`、`npm run lint`、后端 typecheck、前端 build 加逐行审查 | `docs/demo/test-output/` |
| 复盘结论 | CI 失败、自批边界、SQLite 单写者限制均按真实事件归因 | CHANGELOG 1.1.1、1.2.1、1.3.0；第 7 章 |

### 3.5 小结

AI 参与的是文档骨架、路由与测试骨架、排版整理；需求边界、验收数值、事务语义和最终结论由人写定。每次调用在账本中可定位到任务、工具、输入输出位置、三态与提交。

## 第 4 章 核心模块与关键代码

第 4 至第 7 章依据 `CHANGELOG.md`、`docs/iteration-digest.md` 与已关闭 Issue 的实证材料撰写。AI-008 至 AI-012 的账本行只记任务、工具、输入输出位置与三态，代码取舍以本节为准。

### 4.1 名额判定与事务（API-008 / FUNC-005）

判定与写入包在同一个 `BEGIN IMMEDIATE` 事务内，容量快照在事务内读取，离开事务前不允许任何写操作逃逸。

````ts
database.exec('BEGIN IMMEDIATE');
try {
  const activity = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(id);
  const timestamp = now();
  if (!isRegistrationWindowOpen(activity, new Date(parseChinaDateTimeMs(timestamp)))) {
    throw new DomainError(409, 'CLOSED', '活动当前不在报名窗口');
  }
  const duplicate = database.prepare(
    'SELECT id FROM TBL_REGISTRATION WHERE activity_id = ? AND user_id = ?',
  ).get(activity.id, user.id);
  if (duplicate) throw new DomainError(409, 'DUPLICATE', '报名记录已存在');

  const validCount = database.prepare(
    "SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = ? AND status = 'ADMITTED'",
  ).get(activity.id);
  const admitted = validCount.count < activity.capacity;
  const status = admitted ? 'ADMITTED' : 'WAITLISTED';
  // 候补序号取当前最大值 + 1，并校验正安全整数上界
  INSERT INTO TBL_REGISTRATION (...) ON CONFLICT (activity_id, user_id) DO NOTHING;
  INSERT INTO TBL_AUDIT_LOG (..., action = 'REGISTER', ...);
} catch (cause) { database.exec('ROLLBACK'); throw cause; }
database.exec('COMMIT');
````

| 关键点 | 实现 | 作用 |
|---|---|---|
| 顺序 | 鉴权 → 活动存在 → 窗口 → 查重 → 事务内计数 → 写入 → 审计 | 拒绝时不写业务表也不写审计 |
| 并发 | `BEGIN IMMEDIATE` 持有写锁；`busy_timeout = 5000` | 50 并发串行进入判定，零超卖 |
| 幂等 | `(activity_id, user_id)` 唯一索引 + `ON CONFLICT DO NOTHING` | 同一用户并发 100 次只落 1 条 |
| 候补序号 | 事务内 `MAX(waitlist_seq) + 1`，部分唯一索引与 CHECK 兜底 | 序号连续且不复用 |
| 审计 | 与报名在同一事务写 `REGISTER` 日志 | 业务与证据同提交同回滚 |

证据：`backend/src/app.ts:108-245`；`backend/src/db.ts:99-103`；`backend/tests/registration-engine.test.ts`；PR #30（AI-008）、PR #29（AI-012）。

### 4.2 退报与 FIFO 自动递补（API-009 / FUNC-007）

退报先校验本人，再把原记录置 `WITHDRAWN` 并写 `WITHDRAW` 审计；若原记录是 `ADMITTED`，在同一事务内取候补序号最小者转 `ADMITTED`，写 `PROMOTE` 审计。

````ts
if (registration.user_id !== user.id) throw new DomainError(403, 'FORBIDDEN', '只能退报本人的报名记录');
UPDATE TBL_REGISTRATION SET status = 'WITHDRAWN', waitlist_seq = NULL WHERE id = @id;
INSERT INTO TBL_AUDIT_LOG (..., action = 'WITHDRAW', ...);
if (wasAdmitted) {
  const next = database.prepare(`
    SELECT * FROM TBL_REGISTRATION
    WHERE activity_id = ? AND status = 'WAITLISTED'
    ORDER BY waitlist_seq ASC, id ASC LIMIT 1
  `).get(activity_id);
  if (next) {
    UPDATE TBL_REGISTRATION
    SET status = 'ADMITTED', waitlist_seq = NULL, reason_code = 'PROMOTED' WHERE id = @id;
    INSERT INTO TBL_AUDIT_LOG (..., action = 'PROMOTE', reason_code = 'PROMOTED', ...);
  }
}
````

测试断言一次退报产生 `REGISTER ×2`、`WITHDRAW ×1`、`PROMOTE ×1` 四类日志，且被递补者 `reason_code` 为 `PROMOTED`。代码已在 main，Issue #3 仍由认领人核对验收后关闭（`docs/iteration-digest.md` 第 1 节）。证据：`backend/src/app.ts:497-562`；`backend/tests/registration-engine.test.ts:208-227`。

### 4.3 数据层约束与迁移（FUNC-011）

| 约束 | DDL / 代码 | 防住的问题 |
|---|---|---|
| 报名唯一 | `CREATE UNIQUE INDEX idx_registration_activity_user ON TBL_REGISTRATION (activity_id, user_id)` | 重复占位 |
| 候补序号唯一 | 部分唯一索引 `WHERE waitlist_seq IS NOT NULL` | 并发分配同序号 |
| 序号类型与范围 | `typeof(waitlist_seq) = 'integer' AND waitlist_seq > 0 AND <= MAX_SAFE_WAITLIST_SEQ` | 文本、小数、越界序号 |
| 容量为正 | 检查约束 `CHECK (capacity > 0)` | 零容量或负容量活动 |
| 旧库迁移 | 建索引前校验非整数、越界、重复序号，命中即阻断启动 | 历史脏数据静默通过 |
| 写锁等待 | `PRAGMA busy_timeout = 5000` | 跨连接写锁下无限等待 |

证据：`backend/src/db.ts:54-120、140-185、210`；TC-020 至 TC-023；PR #29（AI-012）。

### 4.4 鉴权、默认拒绝与审计查询（FUNC-010 / FUNC-012）

端点权限矩阵集中在 `backend/src/auth/policy.ts`，未声明的 `/api/**` 由统一中间件返回 404。

````ts
{ method: 'POST', pattern: /^\/clubs$/, access: roles('SYS_ADMIN'), summary: '创建社团并指派管理员' },
{ method: 'POST', pattern: /^\/activities\/\d+\/publish$/, access: roles('CLUB_ADMIN'), summary: '发布活动' },
{ method: 'GET',  pattern: /^\/audit-logs$/, access: roles('SYS_ADMIN', 'CLUB_ADMIN'), summary: '审计日志查询（学生 403）' },
{ method: 'POST', pattern: /^\/activities\/\d+\/registrations$/, access: roles('STUDENT'), summary: '报名' },
{ method: 'DELETE', pattern: /^\/registrations\/\d+$/, access: roles('STUDENT'), summary: '退报（本人校验由端点负责）' },
````

社团归属由 `managesClub` 判定，系统管理员放行，其余要求 `TBL_CLUB.admin_user_id` 等于当前身份；退报的本人校验在端点内完成。审计日志只增不改不删，API-012 按 `activityId` 与 `action` 过滤并分页，写接口返回 404。证据：`backend/src/auth/policy.ts:22-56`；`backend/src/app.ts:128-134、580-630`；`backend/tests/authz.test.ts`、`authz-endpoints.test.ts`、`audit-logs.test.ts`；PR #35、#39（AI-015、AI-024）。

### 4.5 前端闭环与导出（FUNC-001 / FUNC-004 / FUNC-009）

| 模块 | 文件 | 约束 |
|---|---|---|
| 活动列表与报名入口 | `frontend/src/views/ActivitiesView.vue` | 只展示后端理由码，不复制名额规则 |
| 管理员三视图 | `ClubManageView.vue`、`AdminActivitiesView.vue`、`AuditLogView.vue` | 错误提示直接展示后端 `error.code`；敏感字段从响应式状态中剔除 |
| 管理员生命周期 | `ActivityManageView.vue` | 已发布活动容量只读；取消前二次确认 |
| 名单与候补 | `RosterView.vue`、`utils/rosterCsv.ts` | 表头按 API-011 返回顺序；候补按 `waitlistSeq` 升序；文件名 `activity_{id}_{14位时间戳}.csv` |
| 学生状态 | `StatusBadge.vue`、`MyRegistrationsView.vue` | `PROMOTED` 为理由码派生展示态；`reason_code` 等宽原样展示 |
| 角色路由 | `frontend/src/router/index.ts`、`auth/permissions.ts` | 无权限菜单从 DOM 移除，不用 disabled |

证据：`frontend/tests/` 六个测试文件共 28 条；PR #22（AI-005）、PR #33（AI-016 至 AI-022）。

### 4.6 代码与证据索引

| 功能 | 关键文件 | Issue / PR | 账本 |
|---|---|---|---|
| 后端与 SQLite 迁移 | `backend/src/db.ts` | #1 / PR #21 | AI-004 |
| 名额判定与唯一约束 | `backend/src/app.ts` | #2 / PR #30 | AI-008 |
| 退报与自动递补 | `backend/src/app.ts` | #3（代码在 main） | AI-008 |
| 前端活动工作台 | `frontend/src/views/ActivitiesView.vue` | #4 / PR #22 | AI-005 |
| 并发与边界测试 | `backend/tests/registration-engine.test.ts` | #5 / PR #30 | AI-008 |
| 注册登录与凭证 | `backend/src/auth/` | #8 / PR #34；#15 / PR #38 | AI-013、AI-023 |
| 建社团与指派 | `backend/src/app.ts` | #9 / PR #36 | AI-025 |
| 发布与容量锁定 | `backend/src/app.ts` | #10 / PR #32 | AI-011 |
| 取消与名单导出 | `backend/src/app.ts` | #11 | AI-026 |
| 审计查询 | `backend/src/app.ts` | #12 / PR #39 | AI-024 |
| 鉴权与越权拦截 | `backend/src/auth/policy.ts` | #13 / PR #35 | AI-015 |
| 管理员前端与样式 | `frontend/src/` | #14 / PR #33 | AI-016 至 AI-022 |

## 第 5 章 测试策略、结果与安全

### 5.1 测试策略

| 层 | 对象 | 工具 | 通过条件 |
|---|---|---|---|
| 单元 | 名额判定、时间派生、候补排序 | Vitest | 断言与 AC 一致 |
| 接口 | API-001 至 API-016 | Supertest | 状态码与响应字段符合契约 |
| 并发 | 报名与退报递补 | Vitest + Supertest + `Promise.all` | 零超卖、无重复占位、本人校验 |
| 安全 | 越权、凭证与验证码、密钥扫描 | Supertest + 扫描脚本 | 403/404 符合矩阵；仓库无真实密钥 |
| 复验 | 缺陷修复 | 同一用例重跑 | 修复前失败、修复后通过 |

并发参数固定为容量 10、50 个学生、`Promise.all` 同时发起，断言 10 个 `ADMITTED`、40 个 `WAITLISTED`、库内有效数 10、候补序号 1 至 40、审计新增 50 条。测试使用独立内存数据库，不写 `data/`。

### 5.2 本次实测结果

2026-12-06 在项目根目录执行，原始输出归档于 `docs/demo/test-output/issue-18-20-npm-test.txt` 与 `issue-18-20-gates.txt`。

| 命令 | 结果 | 输出摘要 |
|---|---|---|
| `npm test` | 通过，退出码 0 | 脚本 7/7；后端 15 个文件 93/93；前端 7 个文件 33/33 |
| `npm run lint` | 通过，无告警 | 后端与前端 ESLint 均无输出 |
| `npm run typecheck --workspace backend` | 通过 | `tsc --noEmit` 退出码 0 |
| `npm run build --workspace frontend` | 通过 | 68 个模块转换，`dist/` 生成完成 |
| `node scripts/scan-secrets.js` | 通过 | 扫描 126 个文件，`hits: []`，`gitignore: []` |

Issue #3 合入 main 后重新执行同一组门禁，原始输出归档于 `docs/demo/test-output/merge-issue-3-npm-test.txt` 与 `merge-issue-3-gates.txt`。

| 命令 | 结果 | 输出摘要 |
|---|---|---|
| `npm test` | 通过，退出码 0 | 脚本 7/7；后端 17 个文件 124/124；前端 7 个文件 35/35 |
| `npm run lint` / 后端 typecheck / 前端 build | 通过 | 无告警，`dist/` 生成完成 |
| `node scripts/scan-secrets.js` | 通过 | 扫描 133 个文件，`hits: []`，`gitignore: []` |

合并解决 4 处冲突：`CHANGELOG.md`、AI 账本、「我的报名」视图与测试。AI 账本中原 AI-027（Issue #3 退报事务）与 main 已占用的 AI-027（安全测试骨架）撞号，顺延为 AI-032；前端冲突按「保留 API-017 真实数据接入 + 采纳 Issue #3 的本人状态徽章与历史号仅候补期展示」融合。

### 5.3 TC-001 至 TC-015 覆盖

| 编号 | 场景 | 测试位置 | 结果 |
|---|---|---|---|
| TC-001 | 创建并发布活动 | `backend/tests/backend-skeleton.test.ts:67` | 通过 |
| TC-002 | 名额充足报名 | `backend/tests/registration-engine.test.ts` | 通过 |
| TC-003 | 满额进候补 | `backend/tests/registration-engine.test.ts` | 通过 |
| TC-004 | 重复报名幂等 | `registration-engine.test.ts:149`（100 并发） | 通过：1 次 201、99 次 409 |
| TC-005 | 截止后报名 | `registration-engine.test.ts:161` | 通过：409 `CLOSED`，无新增 |
| TC-006 | 草稿期报名 | `registration-engine.test.ts`（非开放窗口） | 通过 |
| TC-007 | 退报释放名额 | `registration-engine.test.ts:208` | 通过 |
| TC-008 | 候补自动递补 | `registration-engine.test.ts:208-227` | 通过：写 `PROMOTE` 日志 |
| TC-009 | 连续两次递补 | `registration-engine.test.ts` 递补用例 | 通过 |
| TC-010 | 活动取消 | `backend/tests/activity-cancel-roster.test.ts:43` | 通过 |
| TC-011 | 并发零超卖 | `registration-engine.test.ts:174` | 通过：10 / 40 / 10，序号 1–40 |
| TC-012 | 越权退报 | `registration-engine.test.ts:193` | 通过：403，数据不变 |
| TC-013 | 非管理员创建活动 | `backend/tests/authz-endpoints.test.ts` | 通过 |
| TC-014 | 名单导出 | `activity-cancel-roster.test.ts:82` | 通过：列顺序固定 |
| TC-015 | 审计完整 | `audit-logs.test.ts`、`registration-engine.test.ts` | 通过：四类动作可查 |

TC-016 至 TC-025 的结果一并在同一次 `npm test` 中复验，含东八区时钟、严格时间、旧库迁移、请求体契约、跨连接写锁、鉴权矩阵、验证码与审计查询。2026-12-06 的 90 条后端用例全部通过，无跳过项。

### 5.4 安全验证

| 项 | 方法 | 本次结果 |
|---|---|---|
| 密码存储 | `credentials.test.ts` 查库 | `TBL_CREDENTIAL.password_hash` 为 bcrypt cost 12，无明文；`TBL_USER` 无密码列 |
| 验证码存储 | `credentials.test.ts` 查库 | 只存 `code_hash`（SHA-256），明文码不落库 |
| 登录锁定 | 连续 5 次错误密码 | 第 6 次 423 `ACCOUNT_LOCKED`，15 分钟内正确密码也拒绝 |
| 角色越权 | 学生 token 调管理接口 | 403；存在性探测统一 404 |
| 本人校验 | A 的 token 退 B 的报名 | 403 `FORBIDDEN`，`WITHDRAW` 审计不新增 |
| 生产骨架写接口 | 生产模式 POST/PATCH 内部路由 | 404，报名数据不变 |
| 密钥扫描 | `node scripts/scan-secrets.js` | 126 文件，0 命中，`.gitignore` 规则有效 |
| 敏感字段 | 前端审计视图 `delete` 后入响应式状态 | `password_hash`、`token`、`email` 不进 DOM |

### 5.5 缺陷与复验

| 事件 | 根因分类 | 纠正 | 复验 |
|---|---|---|---|
| Issue #7：CI 全失败 | 代码逻辑错误：根脚本假设子包存在 | `scripts/run-workspace.js` 先探测再分发 | `npm test`、`npm run lint` 通过；CI run 46172952088 success |
| AI-009：生产骨架写接口可绕过名额判定 | 代码逻辑错误：审查遗漏 | 生产关闭 POST/PATCH 骨架路由 | TC-017 通过，记录数不变 |
| AI-010：默认 UTC 与东八区窗口差 8 小时 | 需求歧义：实现未对齐 API-008 | 默认时钟改为东八区 | TC-018 通过 |
| AI-012：PR #29 合并覆盖退报与递补 | 代码逻辑错误：基线选择错误 | 以 main 为基线移植独有约束 | 后端 33/33；TC-020 至 TC-023 通过 |
| AI-025 编号重复 | 编号管理疏漏：安全骨架与 Issue #9 记录同号 | 安全骨架顺延 AI-027，新增本轮工作登记 AI-028 | 账本编号唯一性检查通过 |
| AI-029：浏览器管理端点 401 | 代码逻辑错误：前端未传 JWT、登录用骨架 token、发布动作误用 PATCH | API-002 登录换取 JWT，管理调用附带令牌，发布改 POST | 前端 30/30；浏览器走查进入 /manage 与 /audit，控制台错误 0 |
| AI-030：API-004 创建活动 400 | 需求歧义：契约不传 clubId 而后端必填；seed 未建社团 | 后端按登录身份派生 clubId，seed 幂等建「演示社团」 | 后端新增归属测试；浏览器创建并发布活动 ID=5 |
| AI-030：报名后名额计数不刷新 | 代码逻辑错误：前端未重载列表 | 报名成功后重载活动并同步详情对象 | 截图显示名额由 0/10 变为 1/10 |
| AI-030：写锁测试偶发 201 | 测试竞态：Supertest 在 then 时才发请求，释放锁先于请求到达 | 先挂 then 再计时释放，增加 300ms 请求启动窗口 | 同一用例连续两次通过；全量 91/91 |
| AI-031：「我的报名」为写死骨架数据 | 功能缺口：后端无本人报名查询端点 | 新增 API-017 按 user_id 隔离查询，前端接真实数据并支持界面退报 | 后端新增 2 个权限用例；浏览器走查报名→查看→退报闭环通过 |
| AI-031：登录后报名落到 user-1 | 代码逻辑错误：报名端点硬编码开发身份 | 报名优先用 API-002 的 JWT，未登录才回退开发身份 | 浏览器截图显示 student01 的本人报名记录；全量 93/93 |
| AI-031：名单页导出按钮禁用 | 契约不一致：API-011 返回 CSV，前端按 JSON 解析 | `getRoster` 按 content-type 兼容 CSV 与 JSON，新增 `parseRosterCsv` 与往返测试 | 角色走查导出按钮 disabled=false，截图显示真实名单；前端 33/33 |
| AI-031：50 并发验收断言读错字段 | 验收脚本错误：候补列表用 `id` 而非 `registrationId` | 断言改用 `firstWait.id`，重跑确认非假阴性 | 并发验收 10/10 通过，递补 ID 与候补首位一致 |
| AI-032：Issue #3 与 API-017 合并冲突 | 基线分叉：两端各改「我的报名」视图与 AI 编号 | 保留真实数据接入并采纳本人徽章与历史号规则；退报记录由 AI-027 顺延 AI-032 | 合并后全量 124/124、35/35，冲突标记清零 |
| AI-032：写锁测试偶发 201 | 测试竞态：Supertest 发请求晚于锁释放 | 保持 main 已验证版本，连跑 5 次确认非产品缺陷 | 5/5 通过，全量复验退出码 0 |

### 5.6 剩余风险

| 风险 | 状态 | 处理口径 |
|---|---|---|
| SQLite 单写者限制 | 已识别 | 正确性优先；仓储层隔离方言，可替换 PostgreSQL |
| 非生产开发态 `Bearer user-<id>` | 已识别 | 仅非生产启用；生产缺 JWT 配置直接启动失败 |
| Issue #3 未关闭 | 开放 | 功能代码已在 main 且被 TC-008 覆盖，待认领人核对验收 |
| OPEN-001 成员信息、OPEN-004 模型标识 | 开放 | 关闭后补入第 1.6 节与 AI 声明，不回改历史记录 |
| 浏览器实测 | 已完成 | CDP 控制 Edge 走查 5 个界面检查点，控制台错误 0；记录见 `docs/demo/demo-run/browser-check.md` |

## 第 6 章 分工与迭代记录

### 6.1 分工可核验

| 职能线 | Issue 与认领人 | 交付证据 |
|---|---|---|
| 前端界面与表单 | #4 `@Frostsnow35`；#14 `@Lin-Bai-code` | 前端测试 33/33；PR #22、#33 |
| 后端名额引擎与事务 | #1 `@Frostsnow35`；#2 `@camdies`；#3 `@camdies`；#5 `@Frostsnow35`；#10 无 assignee；#11 `@wuying155` | `backend/src/app.ts`、`backend/src/db.ts`；PR #21、#29、#30、#32 |
| 测试、安全与证据 | #5 `@Frostsnow35`；#7 无 assignee；#16 `@Lin-Bai-code` | `docs/demo/test-output/`；`scripts/scan-secrets.js`；PR #26 |
| 文档、报告与答辩 | #6 `@Frostsnow35`；#17 `@Frostsnow35`；#18–#20 `@Frostsnow35` | 本报告、`docs/ai-usage-record.md`、`docs/demo/demo-run/` |

认领以 GitHub Issue 评论与 Assignee 为准，交付以 PR 作者与 commit 作者为准，AI 调用发起人记在账本成员列。三条独立证据交叉核对，不以口头分工替代。成员姓名、学号按 `docs/team.md` 的 OPEN-001 登记后补入。

### 6.2 迭代记录

| 版本 | 日期 | 内容 | 来源 |
|---|---|---|---|
| 1.0.9 | 2026-11-30 | Issue 评论认领后自动指派 Assignee，7 条脚本测试 | CHANGELOG 1.0.9 |
| 1.1.0 | 2026-12-03 | 报名事务、并发名额、幂等、本人退报与 FIFO 递补；PR #30 | CHANGELOG 1.1.0 |
| 1.1.1 | 2026-12-03 | 生产关闭骨架写接口，新增 TC-017 | CHANGELOG 1.1.1 |
| 1.1.2 | 2026-12-03 | 默认时钟改东八区，新增 TC-018 | CHANGELOG 1.1.2 |
| 1.2.0 | 2026-12-03 | 发布路由与容量锁定，新增 TC-019 | CHANGELOG 1.2.0 |
| 1.2.1 | 2026-12-04 | 候补序号约束、严格时间、请求体契约、写锁测试；TC-020 至 TC-023 | CHANGELOG 1.2.1 |
| 1.2.2 | 2026-12-04 | 取消 `ai-ref` 提交关联规则，改用 PR 描述关联 | CHANGELOG 1.2.2 |
| 1.3.0 | 2026-12-04 | 注册登录、bcrypt cost 12、HS256 JWT、种子账号 | CHANGELOG 1.3.0 |
| 1.4.0 | 2026-12-04 | 权限矩阵与统一鉴权，默认拒绝；AC-012 | CHANGELOG 1.4.0 |
| 1.5.0 | 2026-12-04 | 身份与凭证分离、注册验证码、登录锁定；AC-018 | CHANGELOG 1.5.0 |
| 1.5.1 | 2026-12-04 | 审计日志查询 API-012；TC-025 | CHANGELOG 1.5.1 |
| 1.5.2 | 2026-12-04 | 建社团并指派管理员；AC-002 | CHANGELOG 1.5.2 |
| 1.6.0 | 2026-12-05 | 活动取消与名单导出；AC-008、AC-009 | CHANGELOG 1.6.0 |

`docs/iteration-digest.md` 的第 2 节状态列在本次交付前仍停留在 2026-12-04，#11、#16、#17 与仓库实际状态不一致，已按已关闭 Issue 列表回填。

## 第 7 章 具体问题与展望

### 7.1 具体问题

| 问题 | 事实与证据 | 处理结论 |
|---|---|---|
| CI 根脚本引用不存在的子包 | 文档基线阶段无 `backend/package.json`，CI Lint 报 ENOENT（Issue #7） | 分发器先探测子包与脚本；缺脚本返回 1，缺子包返回 0；已复验关闭 |
| CODEOWNERS 自批边界 | 批准人固定为 `@Frostsnow35`，作者自己的批准不计入必需审查 | 作者提交 PR 后须由他人审查批准，在满足代码所有者规则前保持待审；不通过改配置绕过 |
| SQLite 单写者 | `BEGIN IMMEDIATE` 串行化写入，50 并发耗时增加但结果正确 | 接受吞吐代价；`busy_timeout = 5000` 避免无限等待；仓储层隔离便于替换 |
| AI 编号重复 | 安全骨架与 Issue #9 记录均写 AI-025，编号唯一规则被破坏 | 安全骨架顺延 AI-027，输出归档同步改名；本轮工作登记 AI-028 |
| 迭代摘要状态滞后 | `docs/iteration-digest.md` 仍标 #11、#16 为 OPEN，#17 为进行中 | 按 Issues 与 CHANGELOG 回填为 CLOSED，不修改历史交付结论 |

### 7.2 展望

| 方向 | 前提 | 落地方式 |
|---|---|---|
| 存储替换 | 并发正确性已由测试锁定 | 通过仓储层换 PostgreSQL，保留 TC-011 与 TC-023 作为迁移门禁 |
| 学生本人报名列表 | 前端 `MyRegistrationsView.vue` 目前使用骨架数据 | 新增本人报名查询接口后再接真实数据，不在前端臆造状态 |
| 浏览器冒烟门禁 | 本地实测脚本稳定后 | 把 7 步演示接入 CI，仅跑公开页面与开发态账号 |
| 过程证据补齐 | OPEN-001、OPEN-004 关闭 | 补成员姓名学号与历史模型标识，不回改既有三态判定 |

## 变更记录

| 版本 | 日期 | 变更内容 | 变更人 | 评审人 |
|---|---|---|---|---|
| v2.0.0 | 2026-12-06 | Issue #18、#19：补写第 3–7 章与 AI 使用声明；Issue #20：演示脚本与打包材料；复验全量门禁 | 文档职能线 | 待终审 |
| v1.0.0 | 2026-12-04 | Issue #17：报告第 1–2 章初稿 | 文档职能线 | 待终审 |

## 待确认

| 编号 | 事项 | 责任人 | 阻塞程度 |
|---|---|---|---|
| OPEN-001 | 成员姓名、学号、GitHub 用户名、负责模块 | 组长 | 非阻塞；关闭后补入第 1.6 节与 AI 声明 |
| OPEN-004 | 历史 AI 记录的模型标识 | 组长 | 非阻塞；本轮工具与模型已写入 AI-028，历史条目不回改 |

## AI 使用声明

**工具与模型。** 本轮报告第 3–7 章、演示脚本与打包核对由 WorkBuddy Agent 执行，模型标识为 Tencent Hunyuan Hy，日期 2026-12-06，登记为 AI-028。历史记录按各条工具与模型字段保留：WorkBuddy Agent（会话默认模型）、DeepSeek Harness（deepseek-flash）、Claude Code（会话模型）。历史标识统一归入 OPEN-004，关闭前不回改既有条目。

**使用环节。** 文档骨架与编号对齐用于 FUNC-001、FUNC-004、FUNC-005、FUNC-007、FUNC-010、FUNC-012；代码骨架与测试生成用于 AI-004、AI-005、AI-008、AI-013、AI-015、AI-023 至 AI-026；前端鉴权接线与用例用于 AI-029；API-004 归属派生与 CDP 浏览器走查用于 AI-030；并发实操验收、API-017 本人报名闭环与 CSV 契约兼容用于 AI-031；Issue #3 退报事务与「我的报名」冲突合并用于 AI-032；排版与表格整理用于本轮第 3–7 章。逐条任务、工具与输入输出位置见 `docs/ai-usage-record.md` 第 2 节。

**处理方式。** 账本中 32 条记录，采纳 7 条、改写 25 条、拒绝 0 条。改写集中在编号冲突、生产绕过风险、东八区口径与合并基线；采纳集中在用户已明确指定的配置与设计令牌。拒绝条目为空时写明判定口径：输出未直接入库即按改写处理，不虚构拒绝。

**成员贡献。** 认领与交付按 GitHub 用户名核对：`@Frostsnow35` 负责文档、后端名额引擎、测试与仓库治理；`@camdies` 负责名额判定与退报递补；`@wuying155` 负责注册登录、建社团、鉴权与取消导出；`@Lin-Bai-code` 负责前端管理界面与安全验证。姓名、学号按 `docs/team.md` 的 OPEN-001 登记后补入，与本报告及 ZIP 命名保持一致。
