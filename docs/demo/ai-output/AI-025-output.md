> AI-025 输出归档：安全测试与核验骨架
> 关联：Issue #15、REQ-012、AC-012、docs/04_测试与安全.md 第 5 节
> 状态：待验收（判定阈值、处置逻辑、验收结论由人工填写）

# AI-025 安全测试与核验骨架

> **AI 使用边界声明**：本次 AI 仅产出用例骨架、扫描脚本框架、字段与流程结构。
> 判定阈值、具体处置逻辑、风险定级、验收结论全部由人工填写（`【人工填写】`），AI 不编造。
> 本骨架不包含真实密钥、token、密码示例，不伪造通过/失败结论。

核验对象（Issue #15）：凭证分离设计、验证码设计、鉴权与速率限制设计。
设计事实依据（供人工填阈值时对照，非本骨架自行判定）：

| 设计项 | 代码/文档落点 | 值 |
|---|---|---|
| bcrypt cost | backend/src/auth/password.ts `BCRYPT_COST` | 12 |
| 验证码 TTL | backend/src/auth/verify-code.ts `CODE_TTL_MS` | 5 分钟 |
| 验证码尝试上限 | backend/src/auth/verify-code.ts `MAX_CODE_ATTEMPTS` | 5 次 |
| 登录失败锁定 | backend/src/auth/credentials.ts `MAX_FAILED_ATTEMPTS` / `LOCK_DURATION_MS` | 5 次 / 15 分钟 |
| 验证码存储 | backend/src/auth/verify-code.ts `hashCode`（SHA-256） | 仅存 `code_hash` |
| 凭证分离 | backend/src/db.ts `TBL_CREDENTIAL`、`migrateCredentialSeparation` | `TBL_USER` 无密码字段 |
| 鉴权矩阵 | backend/src/auth/policy.ts `POLICY_RULES`、authorize.ts | 401/403/404 默认拒绝 |

---

## 1. TC-026 凭证与验证码安全检查用例骨架

> 编号说明：本用例骨架请求命名为「TC-012」，但 `docs/04_测试与安全.md` 中 TC-012 已被「越权退报」占用，
> 且 TC-024 已覆盖凭证与验证码的功能用例。为避免重复编号，安全核验骨架顺延为 **TC-026**（如需沿用原编号请人工改回）。

### 1.1 凭证检查

| 用例名 | 前置条件 | 操作步骤 | 预期结果框架 |
|---|---|---|---|
| TC-026-01 凭证分离：TBL_USER 无密码字段 | 数据库已完成 `initializeDatabase`；若为旧库已完成凭证迁移 | 1) `PRAGMA table_info(TBL_USER)` 列清单；2) `PRAGMA table_info(TBL_CREDENTIAL)` 列清单 | TBL_USER 不含 `password`/`password_hash` 列；凭证仅存于 TBL_CREDENTIAL |
| TC-026-02 bcrypt cost 校验 | TBL_CREDENTIAL 存在至少一条记录（注册或种子账号） | 1) 查询 `password_hash`；2) 解析 `$2a$`/`$2b$`/`$2y$` 前缀的 cost 段 | 哈希匹配 `BCRYPT_PATTERN`；cost 因子 = 【人工填写】（设计依据 12） |
| TC-026-03 明文密码不落库 | 已注册账号，已知注册密码 | 全表扫描 TBL_USER、TBL_CREDENTIAL 各字段值，与已知明文比对 | 无任何字段值等于明文密码；`password_hash` 为哈希串 |
| TC-026-04 明文密码不进日志 | 应用日志开启，执行注册/登录全流程 | 检索应用日志（console、错误栈、请求日志） | 日志不出现明文密码；命中即记为风险，判定【人工填写】 |
| TC-026-05 明文密码不进审计 | 执行含密码的注册/登录动作 | 查询 TBL_AUDIT_LOG 全字段与行值 | TBL_AUDIT_LOG 无密码字段/值（schema 已不含密码列） |
| TC-026-06 明文密码不进接口响应 | 调用注册/登录接口 | 检查 201/200 响应体全部字段 | 响应体无 `password`/明文密码；仅含 id/username/role/token 等白名单字段（白名单【人工填写】） |

### 1.2 验证码检查

| 用例名 | 前置条件 | 操作步骤 | 预期结果框架 |
|---|---|---|---|
| TC-026-07 验证码仅存 code_hash | 已申请验证码（GET `/api/auth/verify-code`） | 查询 TBL_VERIFY_CODE，比对 `code_hash` 与 `SHA-256(明文码)` | `code_hash` = SHA-256(明文码)；表中无明文字段 |
| TC-026-08 验证码 5 分钟过期 | 已申请验证码 | 时钟前进超过 TTL 后使用该码注册 | 返回 400 `CODE_EXPIRED`；TTL 阈值 = 【人工填写】（设计依据 5 分钟） |
| TC-026-09 验证码 5 次尝试上限 | 已申请验证码 | 连续提交错误码 N 次后再次提交 | 前 N 次 400 `INVALID_CODE`；第 N+1 次 400 `TOO_MANY_ATTEMPTS`；N = 【人工填写】（设计依据 5） |
| TC-026-10 验证码消费后立即失效 | 已申请验证码且未使用 | 用码成功注册后重放同一码 | 首次 201；重放 400（`CODE_USED` 或 `DUPLICATE_USERNAME`，口径【人工填写】） |
| TC-026-11 明文码不落库、不进日志 | 申请验证码（console 模式会回显 `devCode`） | 检索 TBL_VERIFY_CODE 与日志 | 表中无明码；日志是否回显、生产是否回显的判定口径【人工填写】 |

> **待核验点（不预判结论）**：backend/src/auth/verify-code.ts 第 81 行存在 `console.log('[verify-code] … code=…')`，
> 且 console 模式在响应体回显 `devCode`。该行为是否满足「明文码不进日志」红线，需人工结合
> 开发/生产配置口径判定，结论记入 `【人工填写】`。

---

## 2. TC-027 越权、输入校验与速率限制用例骨架

> 编号说明：请求命名为「TC-013」，但 TC-013 已被「非管理员创建活动」占用，顺延为 **TC-027**。

### 2.1 越权矩阵（框架）

行=访问者身份，列=目标资源/操作，单元格=预期状态码框架。

| 访问者身份 | GET /activities（公开） | POST /activities（管理） | POST /activities/:id/registrations（报名） | DELETE /registrations/:id（退报他人） | 跨社团操作 |
|---|---|---|---|---|---|
| 未登录 | 200 | 401 | 401 | 401 | 401 |
| 过期 token | 【人工填写】 | 401 | 401 | 401 | 401 |
| STUDENT | 200 | 403 | 【人工填写】 | 403（本人校验） | 403 |
| CLUB_ADMIN（本社团） | 200 | 200 | 403 | 403 | — |
| CLUB_ADMIN（跨社团） | 200 | 【人工填写】 | 403 | 403 | 403 |
| SYS_ADMIN | 200 | 【人工填写】 | 403 | 403 | 【人工填写】 |

> 未登录访问公开端点返回 200（公开放行）；其余未授权访问统一 401/403/404 默认拒绝。
> 带 `【人工填写】` 的单元格为边界口径，需人工按 Issue #13 / AC-012 最终确认。

### 2.2 越权用例

| 用例名 | 前置条件 | 操作步骤 | 预期结果框架 |
|---|---|---|---|
| TC-027-01 未登录访问受保护端点 | 服务就绪，无 Authorization 头 | 未带 token 调 POST `/api/activities` | 401 `UNAUTHENTICATED` |
| TC-027-02 过期 token | 已签发已过期 JWT | 携带过期 token 调受保护端点 | 401 `UNAUTHENTICATED`（message 含「过期」） |
| TC-027-03 学生调管理接口 | 持有 STUDENT token | 调 POST `/api/activities` | 403 `FORBIDDEN` |
| TC-027-04 学生 A 操作学生 B 报名 | 学生 A、B 均有报名记录 | A 调 DELETE `/api/registrations/{B}` | 403；B 记录状态不变 |
| TC-027-05 管理员跨社团操作 | CLUB_ADMIN 属于社团 X，目标活动属社团 Y | 调 Y 的活动写接口 | 403；目标数据不变（归属校验口径【人工填写】） |

### 2.3 输入校验用例

| 用例名 | 前置条件 | 操作步骤 | 预期结果框架 |
|---|---|---|---|
| TC-027-06 负数活动容量 | 管理员身份 | 创建活动传 `capacity: -1` | 400；错误码【人工填写】（schema `capacity > 0` CHECK） |
| TC-027-07 非法时间格式 | 管理员身份 | 创建/更新活动传非法日期时间 | 400；错误码【人工填写】（见 TC-020 时间校验） |
| TC-027-08 弱密码 | 注册流程 | 提交少于最小长度的密码 | 400 `INVALID_INPUT`（最小长度阈值【人工填写】，schema 至少 8 字符） |

### 2.4 速率限制用例

| 用例名 | 前置条件 | 操作步骤 | 预期结果框架 |
|---|---|---|---|
| TC-027-09 登录连续失败锁定 | 已注册账号 | 连续 N 次错误密码后，用正确密码登录 | 前 N 次 401 `INVALID_CREDENTIALS`；第 N+1 次 423 `ACCOUNT_LOCKED`；锁定时长 T 后恢复；N、T = 【人工填写】（设计依据 5 次 / 15 分钟） |
| TC-027-10 验证码尝试超限 | 已申请验证码 | 连续提交错误码超上限 | 400 `TOO_MANY_ATTEMPTS`；上限 = 【人工填写】（设计依据 5 次） |

---

## 3. 密钥扫描脚本骨架 + 修复复验流程框架

### 3.1 密钥扫描脚本骨架

- 落点：`scripts/scan-secrets.js`（Node 原生，无第三方依赖，CommonJS）。
- 功能：扫描仓库代码、配置、日志中是否残留敏感密钥串（`sk-`、`AKIA`、真实 Bearer token、PEM 私钥等），
  并校验 `.env` 已被 `.gitignore` 忽略、仓库仅保留 `.env.example`。
- 结构：
  - `SCAN_RULES`：扫描规则定义（id / label / pattern / severity / whitelist），白名单【人工填写】；
  - `walkFiles` / `scanFile`：文件遍历与命中收集（跳过 node_modules/.git/dist/build/coverage/data）；
  - `isRealHit`：命中判定骨架，默认「全部视为待复核」，白名单与阈值【人工填写】；
  - `checkGitignore`：校验 `.env` 忽略规则、`.env.example` 存在性、根目录 `.env` 残留；
  - 命中告警结构：`{ rule, severity, file, line, preview }`，`preview` 脱敏不回显完整密钥；
  - 退出码口径：任一命中或 `.gitignore` 校验失败即非 0，是否按严重度分级【人工填写】。
- 判定阈值与白名单规则：全部留 `【人工填写】`。

> 注意：本脚本骨架本次未能执行 `node --check` 语法校验（会话 Bash 被禁用）。
> 请人工在启用 Bash 的会话中运行 `node --check scripts/scan-secrets.js` 与 `node scripts/scan-secrets.js` 复核。

### 3.2 修复复验流程框架

标准复验步骤模板：发现安全风险 → 新建 Issue → 修复提交 → 同一用例重跑 → 记录修复前后对比结果。

| 步骤 | 动作 | 留痕位置 | 判定（人工填写） |
|---|---|---|---|
| 1 发现风险 | 记录触发条件、实际输出、期望输出、根因分类（上下文缺失/需求歧义/模型局限/工具故障/代码逻辑） | Issue | 风险定级【人工填写】 |
| 2 新建 Issue | 附复现命令与实际输出，标注复验要求 | Issue（缺陷模板） | 处置优先级【人工填写】 |
| 3 修复提交 | 关联 PR，写明改动点，同 PR 更新文档与追溯矩阵 | PR / commit | 修复范围【人工填写】 |
| 4 同一用例重跑 | 用同一 TC 编号重跑，修复前失败、修复后通过 | 测试输出归档 `docs/demo/test-output/` | 通过/失败【人工填写】 |
| 5 记录对比 | 修复前 vs 修复后结果写入 Issue 后关闭 | Issue 关闭记录 | 验收结论【人工填写】 |

约束：禁止删除失败用例来让测试通过；风险定级与处置优先级不设默认值，一律人工填写。

---

## 4. 账本记录（AI-025）

> 登记口径：本项目 AI 使用记录账本为 `docs/ai-usage-record.md`（无独立 `ai-ledger.md`）。
> 请求编号「AI-012」已被「PR #29 合并重建」占用、Issue #15 已登记 AI-023，按 AGENTS.md「编号唯一、只增不改」
> 顺延为 **AI-025**。三态沿用 AGENTS.md 的「采纳/改写/拒绝」，本骨架取「改写」；
> 「待验收/通过/失败」作为安全核验状态记录在输出归档与理由列，待人工复验后回填。

总表行与变更记录见 `docs/ai-usage-record.md`（AI-025 行、变更记录 v1.0.16）。

- 验收前置：用例骨架覆盖凭证/验证码/越权/输入校验/速率限制；扫描脚本命中告警结构与 `.gitignore` 校验可运行；不编造阈值与结论。
- 三态（安全核验状态）：**待验收**（通过/失败待人工复验后回填）。
- 理由：本次 AI 仅产出用例与脚本骨架；判定阈值、处置逻辑、验收结论由人工填写。
- 关联提交：待关联、Issue #15。
