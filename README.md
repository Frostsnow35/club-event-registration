> 文档版本：v1.0.5
> 最后更新：2026-11-30
> 作者 / 责任人：项目组
> 状态：已基线
> 关联文档：docs/01_需求与范围.md、docs/02_系统设计.md、docs/ai-usage-record.md

# 校园社团活动报名与候补管理系统

## 1. 项目定位

| 项 | 内容 |
|---|---|
| 仓库名 | `club-event-registration` |
| 解决的问题 | 热门社团活动集中报名时出现超卖、重复占位、退报后名额空置 |
| 核心闭环 | 发布活动 → 学生报名 → 名额判定 → 满额进候补 → 退报释放 → 自动递补 → 名单导出 |
| 技术主线 | 并发名额一致性：零超卖、幂等报名、候补 FIFO 递补 |
| 角色 | 学生、社团管理员、系统管理员 |
| 课程边界 | 不接入支付、第三方登录、消息推送、推荐算法 |

## 2. 技术栈

| 层 | 选型 | 理由 |
|---|---|---|
| 前端 | Vue 3 + Vite + TypeScript | 本地启动成本低，组件化形态适配表单与列表 |
| 后端 | Node.js + Express + TypeScript | 与前端同语言，便于组内交叉审查 |
| 存储 | SQLite（`better-sqlite3`，WAL 模式） | 零安装，事务与唯一约束可验证；仓储层隔离，可替换 PostgreSQL |
| 测试 | Vitest + Supertest | 单元、接口、并发测试同一运行器 |
| 启动 | npm workspaces | 根目录一条命令启动前后端 |

## 3. 本地启动

前后端骨架与报名名额引擎已落地。根命令 `npm run dev` 会并行启动 Express 后端（`http://localhost:3000`）与 Vite 前端（`http://localhost:5173`）；非生产环境执行 `npm run seed` 初始化 SQLite 表结构并创建开发学生账号 `dev-student`（ID 1），前端通过根目录 `.env` 中的 `VITE_DEV_USER_ID` 选择本地开发身份。生产模式不会创建开发账号，也不接受开发身份 token。

````bash
git clone https://github.com/Frostsnow35/club-event-registration.git
cd club-event-registration
npm install
npm run seed
npm run dev
````

验证命令：

````bash
npm test
npm run lint
npm run typecheck --workspace backend
npm run build --workspace frontend
````

`npm run seed` 除开发学生 `dev-student`（ID 1）外，还幂等写入三个本地演示账号（密码取自 `SEED_PASSWORD`，默认 `dev_only_password`；生产环境必须显式设置）：

| 账号 | 角色 | 说明 |
|---|---|---|
| `sysadmin` | 系统管理员 | 建社团、指派管理员、查审计 |
| `clubadmin` | 社团管理员 | 建活动、发布、导出名单 |
| `student01` | 学生 | 学号 `2027010101`，报名与退报 |

## 3.1 线上演示环境

线上环境由平台部署，前端构建产物由 Express 在同端口同时提供，不再区分 5173 与 3000。环境参数：

| 项 | 值 |
|---|---|
| 分享链接 | https://club-registration-61229.app.workbuddy.host/?sharecode=YSVVVFPWMA |
| 域名前缀 | `club-registration` |
| 启动入口 | `scripts/deploy-start.sh` |
| JWT 密钥 | 每次启动随机生成，不入库 |
| 注册验证码 | `console` 模式，响应体回显 `devCode`，便于公开演示注册 |
| 种子账号密码 | `DemoPass2026` |
| 原生模块 | `prebuilds/` 附带 Linux x64 预编译包，安装时直接解压到绑定目录 |

演示账号密码为 `DemoPass2026`，可用 `sysadmin` / `clubadmin` / `student01` 登录，也可自行注册学生账号。

## 4. 目录结构

````text
club-event-registration/
├── README.md                     # 本文件，项目地图
├── AGENTS.md                     # AI 开发行为约束
├── CONTRIBUTING.md               # Issue / 分支 / PR / 评审流程
├── CHANGELOG.md                  # 迭代记录，报告第 6 章素材
├── .env.example                  # 本地配置样例，无真实密钥
├── .gitignore                    # 忽略依赖、构建产物、数据库文件
├── package.json                  # 根工作区脚本
├── .github/
│   ├── ISSUE_TEMPLATE/           # 任务、缺陷模板
│   ├── CODEOWNERS                # 固定批准人 @Frostsnow35
│   ├── PULL_REQUEST_TEMPLATE.md  # PR 模板
│   └── workflows/ci.yml          # 测试门禁
├── frontend/                     # Vue 前端，M1 落地
├── backend/                      # Express 后端，M1 落地
├── scripts/                      # 种子数据与辅助脚本，M1 落地
└── docs/
    ├── 01_需求与范围.md
    ├── 02_系统设计.md
    ├── 03_AI辅助开发过程.md
    ├── 04_测试与安全.md
    ├── 05_项目管理.md
    ├── 07_数据库设计.md
    ├── 08_API接口.md
    ├── 09_验收标准.md
    ├── 10_答辩证据索引.md
    ├── ai-usage-record.md              # AI 使用记录
    ├── review-checklist.md       # 代码审查清单
    ├── team.md                   # 成员与分工登记
    ├── 假设与待确认.md
    ├── 需求追溯矩阵.md
    └── demo/                     # 演示材料与截图
````

## 5. 文档阅读顺序

| 顺序 | 文档 | 读者收益 |
|---|---|---|
| 1 | README.md | 知道项目做什么、怎么跑、目录在哪 |
| 2 | docs/01_需求与范围.md | 知道需求编号、边界与验收条件 |
| 3 | docs/02_系统设计.md | 知道架构、状态机、并发控制与错误码 |
| 4 | docs/07_数据库设计.md | 知道表结构、索引与约束 |
| 5 | docs/08_API接口.md | 知道接口契约与请求响应示例 |
| 6 | docs/04_测试与安全.md | 知道测什么、怎么测、修复后怎么复验 |
| 7 | AGENTS.md + docs/ai-usage-record.md | 知道 AI 使用边界与证据落点 |
| 8 | docs/maintainer-guide.md | 维护者知道认领哪些 Issue、怎么认领与收尾 |
| 8 | docs/10_答辩证据索引.md | 知道每条评分维度对应哪份证据 |

## 6. 协作入口

| 载体 | 用途 | 规则来源 |
|---|---|---|
| Issue | 任务发布、认领、验收 | CONTRIBUTING.md |
| PR | 代码交付、评审、合并 | CONTRIBUTING.md |
| AGENTS.md | 约束 AI 生成行为 | 仓库根目录 |
| docs/ai-usage-record.md | 记录任务、工具、输入输出位置、三态、关联提交 | AGENTS.md |
| docs/review-checklist.md | 统一评审口径 | CONTRIBUTING.md |
| docs/demo/README.md | 演示材料归档与命名 | 现场演示需要 |

## 7. 课程要求映射

| 课程维度 | 对应仓库证据 |
|---|---|
| 完成度与需求闭环 | docs/01_需求与范围.md、docs/09_验收标准.md、现场演示 |
| AI 辅助开发方法 | AGENTS.md、docs/03_AI辅助开发过程.md、docs/ai-usage-record.md |
| 工程与代码质量 | docs/02_系统设计.md、docs/07_数据库设计.md、docs/review-checklist.md |
| 测试、安全与验证 | docs/04_测试与安全.md、.github/workflows/ci.yml |
| 创新与技术难度 | docs/02_系统设计.md 中的并发控制与审计设计 |
| 答辩与团队协作 | docs/team.md、CHANGELOG.md、docs/10_答辩证据索引.md |

## 8. 待确认清单

| 编号 | 事项 | 责任人 | 阻塞程度 |
|---|---|---|---|
| OPEN-001 | 成员姓名、学号、GitHub 用户名、负责模块 | 组长 | 非阻塞，首次迭代前登记 |
| OPEN-002 | 答辩日期与提交截止时间 | 组长 | 非阻塞，影响里程碑日期 |
| OPEN-003 | 课程组是否提供《实验须知》原文 | 组长 | 非阻塞，当前按课程 PDF 执行 |

## 变更记录

| 版本 | 日期 | 变更内容 | 变更人 | 评审人 |
|---|---|---|---|---|
| v1.0.5 | 2026-11-30 | AI 使用记录从简，协作入口移除截图必填 | 项目组 | — |
| v1.0.4 | 2026-11-29 | 补维护者认领与操作指引入口 | 项目组 | — |
| v1.0.3 | 2026-11-29 | 补截图内容指引入口 | 项目组 | — |
| v1.0.2 | 2026-11-29 | 修复 CI 子包缺失导致的 ENOENT | 项目组 | — |
| v1.0.1 | 2026-11-29 | 批准人固定为 @Frostsnow35 | 项目组 | — |
| v1.0.0 | 2026-11-29 | 初稿：仓库基线、技术栈、协作入口 | 项目组 | — |

权限口径：按角色执行最小权限，鉴权由 API 中间件完成。
