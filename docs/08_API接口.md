> 文档版本：v1.2.2
> 最后更新：2026-12-05
> 作者 / 责任人：项目组
> 状态：已基线
> 关联文档：02_系统设计.md、07_数据库设计.md

# API 接口文档

## 1. 通用约定

| 项 | 值 |
|---|---|
| Base URL | `http://localhost:3000/api` |
| 请求格式 | `application/json` |
| 认证 | `Authorization: Bearer <JWT>`；非生产环境额外兼容开发态 `Bearer user-<id>` |
| 时间格式 | `YYYY-MM-DD HH:mm:ss`，东八区；服务端默认时钟按东八区生成，注入时钟用于固定边界测试 |
| 分页 | `page` 从 1 起，`pageSize` 取 1–100 |

## 2. 错误响应

````json
{
  "error": {
    "code": "DUPLICATE",
    "message": "用户已报名该活动",
    "traceId": "20261129-0001"
  }
}
````

### 2.1 认证与校验错误码

| 码 | HTTP | 触发条件 |
|---|---|---|
| `INVALID_INPUT` | 400 | 请求体字段缺失、类型或格式不符 |
| `DUPLICATE_USERNAME` | 400 | 注册时用户名已存在 |
| `INVALID_CREDENTIALS` | 401 | 登录时用户名不存在或密码错误（不区分两者，避免用户名枚举） |
| `UNAUTHENTICATED` | 401 | 缺失、过期或被篡改的访问令牌 |
| `ACCOUNT_LOCKED` | 423 | 连续 5 次登录失败，账号锁定 15 分钟 |
| `INVALID_CODE` | 400 | 验证码缺失或错误 |
| `CODE_EXPIRED` | 400 | 验证码超过 5 分钟有效期 |
| `CODE_USED` | 400 | 验证码已被消费 |
| `TOO_MANY_ATTEMPTS` | 400 | 同一验证码尝试超过 5 次 |
| `FORBIDDEN` | 403 | 角色或本人校验失败 |

### 2.2 鉴权失败与默认拒绝

| 场景 | HTTP | `error.code` |
|---|---|---|
| 缺失、无效或过期的访问令牌 | 401 | `UNAUTHENTICATED` |
| 角色不足、跨社团、非本人操作 | 403 | `FORBIDDEN` |
| 未在权限矩阵中声明的端点 | 404 | `NOT_FOUND` |

端点权限矩阵见 `backend/src/auth/policy.ts`；未声明端点一律在鉴权层返回 404，不做“默认放行”。

前端 `frontend/src/api.ts` 所有需要身份的端点（报名、退报、本人报名、建社团、活动增删改发布取消、审计查询、名单导出）均优先附带 API-002 登录签发的 JWT；未登录时报名回退 `VITE_DEV_USER_ID` 对应的 `Bearer user-<id>` 开发身份。登录视图把后端 `SYS_ADMIN` 映射为前端路由使用的 `SYSTEM_ADMIN`。

## 3. 接口清单

| 编号 | 方法 | 路径 | 角色 | 说明 |
|---|---|---|---|---|
| API-001 | POST | `/auth/register` | 公开 | 注册账号 |
| API-002 | POST | `/auth/login` | 公开 | 登录取 token |
| API-003 | POST | `/clubs` | 系统管理员 | 创建社团并指派管理员 |
| API-004 | POST | `/activities` | 社团管理员 | 创建活动草稿 |
| API-005 | POST | `/activities/:id/publish` | 社团管理员 | 发布活动并锁定容量 |
| API-006 | GET | `/activities` | 全部 | 活动列表与筛选 |
| API-007 | GET | `/activities/:id` | 全部 | 活动详情 |
| API-008 | POST | `/activities/:id/registrations` | 学生 | 报名 |
| API-009 | DELETE | `/registrations/:id` | 学生本人 | 退报 |
| API-010 | POST | `/activities/:id/cancel` | 社团管理员、系统管理员 | 取消活动 |
| API-011 | GET | `/activities/:id/roster` | 社团管理员 | 名单导出数据 |
| API-012 | GET | `/audit-logs` | 系统管理员 | 审计日志查询 |
| API-013 | POST | `/registrations` | 内部骨架 | 按显式状态创建报名记录，不做名额判定 |
| API-014 | GET/PATCH | `/registrations/:id` | 内部骨架 | 非生产环境报名记录查询与修改；生产禁用骨架 CRUD，退报统一走 API-009 |
| API-015 | GET | `/activities/:id/waitlist` | 社团管理员 | 查询 `WAITLISTED` 记录 |
| API-016 | GET | `/auth/verify-code?username=<用户名>` | 公开 | 获取注册验证码（5 分钟有效） |
| API-017 | GET | `/registrations/mine` | 学生 | 查询本人报名、候补与递补状态 |

## 4. 接口详情

以下按接口编号列出请求、响应与状态码，所有示例使用本地测试数据。

### API-001 注册账号

请求：

````json
{
  "username": "student01",
  "password": "local_only_password",
  "role": "STUDENT",
  "studentNo": "2027010101",
  "verifyCode": "123456"
}
````

`verifyCode` 为 API-016 下发的 6 位码；未带、错码、过期、已用、超 5 次分别返回 `INVALID_CODE`、`INVALID_CODE`、`CODE_EXPIRED`、`CODE_USED`、`TOO_MANY_ATTEMPTS`。凭证以 bcrypt cost 12 单独落 `TBL_CREDENTIAL`，`TBL_USER` 只存身份与角色。

响应 `201`：

````json
{
  "id": 1,
  "username": "student01",
  "role": "STUDENT"
}
````

字段约束：`username` 3–32 位字母、数字或下划线；`password` 至少 8 字符且不超过 72 字节；`role` 取 `STUDENT` / `CLUB_ADMIN` / `SYS_ADMIN`；`studentNo` 可选，6–20 位数字。

状态码：

| 状态码 | 场景 | `error.code` |
|---|---|---|
| `201` | 注册成功 | — |
| `400` | 字段缺失或格式不符 | `INVALID_INPUT` |
| `400` | 用户名已存在 | `DUPLICATE_USERNAME` |
| `403` | 生产环境自助注册管理员账号 | `FORBIDDEN` |

说明：`NODE_ENV=production` 时默认只允许注册 `STUDENT`；本地演示需要注册管理员时显式设置 `ALLOW_ADMIN_SIGNUP=true`。

### API-002 登录

请求：

````json
{
  "username": "student01",
  "password": "local_only_password"
}
````

响应 `200`：

````json
{
  "token": "<signed-jwt>",
  "role": "STUDENT",
  "expiresIn": 3600
}
````

状态码：

| 状态码 | 场景 | `error.code` |
|---|---|---|
| `200` | 登录成功 | — |
| `400` | 用户名或密码为空 | `INVALID_INPUT` |
| `401` | 用户名不存在或密码错误 | `INVALID_CREDENTIALS` |

`token` 为 HS256 JWT，claims 含 `sub`（用户 ID）、`username`、`role`、`iat`、`exp`；默认有效期 3600 秒，可用 `JWT_EXPIRES_IN` 调整，密钥由 `JWT_SECRET` 提供。

### API-016 获取注册验证码

请求：`GET /api/auth/verify-code?username=student01`（注册前调用，无需令牌）。

响应 `200`：

````json
{
  "target": "student01",
  "purpose": "REGISTER",
  "expiresInSeconds": 300,
  "devCode": "123456"
}
````

`devCode` 仅在 `DEV_VERIFY_CODE_MODE=console`（本地/测试）时返回；生产不回显，由部署方接入外部下发通道。同一目标重发会消费旧码，同一时刻只保留一个有效码；码仅以 SHA-256 存 `TBL_VERIFY_CODE.code_hash`，明文不落库。

### API-003 创建社团

请求：

````json
{
  "name": "计算机协会",
  "adminUsername": "clubadmin01"
}
````

响应 `201`：

````json
{
  "id": 3,
  "name": "计算机协会",
  "adminUserId": 8
}
````

状态码：

| 状态码 | 场景 | `error.code` |
|---|---|---|
| `201` | 创建成功，被指派账号角色变为 `CLUB_ADMIN` | — |
| `400` | 参数缺失或名称长度非法 | `INVALID_INPUT` |
| `400` | 社团名称已存在 | `DUPLICATE_CLUB` |
| `401` | 未登录或令牌无效 | `UNAUTHENTICATED` |
| `403` | 非系统管理员 | `FORBIDDEN` |
| `404` | 被指派的管理员账号不存在 | `NOT_FOUND` |

说明：创建社团与角色变更在同一事务内提交；任一步失败整体回滚。

### API-004 创建活动草稿

请求：

````json
{
  "title": "招新说明会",
  "capacity": 10,
  "registrationStart": "2026-12-01 09:00:00",
  "registrationEnd": "2026-12-05 18:00:00",
  "eventStart": "2026-12-06 14:00:00",
  "location": "教学楼 A301",
  "description": "社团介绍与现场答疑"
}
````

响应 `201`：

````json
{
  "id": 12,
  "title": "招新说明会",
  "status": "DRAFT",
  "capacity": 10
}
````

### API-005 发布活动

请求体为空。响应 `200`：

````json
{
  "id": 12,
  "status": "PUBLISHED",
  "derivedStatus": "REGISTRATION_OPEN",
  "capacity": 10
}
````

只有 `DRAFT` 活动可以首次发布；重复发布返回当前状态，属于幂等操作。已取消活动返回 `409 INVALID_STATE`，不存在的活动返回 `404 NOT_FOUND`。

发布后修改容量返回 `409 CAPACITY_LOCKED`，容量保持原值；其他字段仍可修改。发布动作不写审计日志，当前审计动作集合仅含 `REGISTER`、`WITHDRAW`、`PROMOTE`、`CANCEL`。

### API-006 活动列表

查询参数：`status=REGISTRATION_OPEN&clubId=3&page=1&pageSize=20`。

响应 `200`：

````json
{
  "items": [
    {
      "id": 12,
      "title": "招新说明会",
      "derivedStatus": "REGISTRATION_OPEN",
      "validCount": 7,
      "waitlistCount": 2
    }
  ],
  "total": 1
}
````

### API-007 活动详情

响应 `200`：

````json
{
  "id": 12,
  "title": "招新说明会",
  "capacity": 10,
  "validCount": 10,
  "waitlistCount": 4,
  "derivedStatus": "REGISTRATION_OPEN",
  "registrationEnd": "2026-12-05 18:00:00"
}
````

### API-008 报名

请求体必须为空对象，用户身份来自 `Authorization: Bearer <token>`。服务端只从 token 解析用户，不接受客户端提交 `userId`、`status` 或 `waitlistSeq`。认证在读取请求体前执行，未认证请求优先返回 `401 AUTH_REQUIRED`。请求体必须为空 JSON 对象 `{}`；非空请求体必须使用 `application/json` 或 `application/*+json`，字符集为 UTF-8，大小不超过 100KB，禁止压缩编码。响应 `201`：

前端在提交前要求用户确认活动时间、地点和报名规则；确认字段只用于前端校验，提交 API-008 时仍发送空 JSON 对象，不携带名额或候补决策字段。

````json
{
  "registrationId": 31,
  "reasonCode": "WAITLISTED",
  "waitlistSeq": 5,
  "capacitySnapshot": 10,
  "validCountSnapshot": 10
}
````

OpenAPI 片段：

````yaml
paths:
  /activities/{id}/registrations:
    post:
      operationId: registerForActivity
      security:
        - bearerAuth: []
      responses:
        '201':
          description: 报名或候补创建成功
        '409':
          description: DUPLICATE 或 CLOSED
````

### API-009 退报

响应 `200`：

````json
{
  "registrationId": 31,
  "status": "WITHDRAWN",
  "promotedRegistrationId": 33,
  "reasonCode": "PROMOTED"
}
````

本人已录取且无人递补时，status 与 reasonCode 均为 WITHDRAWN；候补退出时两者均为 WAITLIST_LEFT。两种响应的 promotedRegistrationId 均为 null。上例的 31 是退出者报名 ID，33 是递补者报名 ID。合法 JSON 内的 userId 被忽略。

未登录 401；非学生或非本人 403；记录不存在 404。数字路径中的 0、01、超安全整数返回 400 INVALID_INPUT；未匹配权限路由的非数字路径返回 404。本人终态优先返回 409 INVALID_STATE；活动未开放返回 409 CLOSED。非法服务端时钟在 DELETE 返回 500，API-008 现有行为为 CLOSED；锁或审计故障回滚并返回 500 INTERNAL_ERROR。

学生页按 registrationId 更新退出者。仅当本人记录为 ADMITTED 且理由为 PROMOTED 时显示“已递补”；WITHDRAWN 显示“已退报”，WAITLIST_LEFT 显示“已退出候补”。仅 WAITLISTED 行展示候补序号，其他行显示“—”。管理员名单和 CSV 保留历史号。 API-009 响应中的 promotedRegistrationId 标识另一条报名；退出行理由取本人退出状态。

### API-017 查询本人报名

请求：`GET /api/registrations/mine`，需携带学生 JWT。响应 `200`：

````json
{
  "items": [
    {
      "id": 41,
      "activityId": 16,
      "userId": 7,
      "status": "ADMITTED",
      "waitlistSeq": null,
      "reasonCode": "PROMOTED",
      "activityTitle": "读书会",
      "location": "C303",
      "eventStart": "2026-12-31 19:00:00",
      "canWithdraw": true,
      "createdAt": "2026-12-06 10:03:00",
      "updatedAt": "2026-12-06 10:03:00"
    }
  ],
  "total": 1
}
````

`canWithdraw` 仅在 `ADMITTED` 或 `WAITLISTED` 时为 `true`。查询严格按 `user_id` 隔离，非学生角色 403，未登录 401。前端「我的报名」页用本接口替换骨架数据，退报走 API-009。

### API-013 报名记录骨架写入

该接口仅用于非生产环境的后端骨架资源 CRUD 和测试数据写入，不是学生业务报名入口。调用方必须显式提供 `status`，服务端不判断容量、不计算候补序号，也不执行报名事务；学生报名统一使用 API-008。生产环境禁用 `/api/registrations` 骨架 CRUD，避免绕过认证与名额引擎；退报统一使用 API-009。

请求：

````json
{
  "activityId": 12,
  "userId": 7,
  "status": "WAITLISTED",
  "waitlistSeq": 5,
  "reasonCode": "WAITLISTED"
}
````

响应 `201`：返回 `id`、`activityId`、`userId`、`status`、`waitlistSeq`、`reasonCode`、`createdAt`、`updatedAt`。

业务报名入口 API-008 已由名额引擎实现：活动必须为 `PUBLISHED` 且当前时间位于报名窗口内；窗口按东八区严格日历时间解析，采用 `registration_start <= instant < registration_end`；容量未满返回 `ADMITTED`，满额返回 `WAITLISTED` 并从该活动全部历史非空候补序号的最大值递增，退出、递补和取消后的序号不复用；重复报名返回 `409 DUPLICATE`，关闭窗口返回 `409 CLOSED`。

### API-010 取消活动

响应 `200`：

````json
{
  "id": 12,
  "status": "CANCELLED",
  "affectedRegistrations": 14
}
````

| 状态码 | 场景 | `error.code` |
|---|---|---|
| `200` | 取消成功；重复取消返回 `affectedRegistrations: 0`、`alreadyCancelled: true` | — |
| `401` | 未登录或令牌无效 | `UNAUTHENTICATED` |
| `403` | 跨社团或非管理员 | `FORBIDDEN` |
| `404` | 活动不存在 | `NOT_FOUND` |

说明：单事务内把 `ADMITTED`、`WAITLISTED` 批量置为 `CANCELLED`（`reason_code=CANCELLED_BY_ADMIN`），每条受影响报名写一条 `CANCEL` 审计；活动状态同步置为 `CANCELLED`。取消不触发候补递补。

### API-011 名单导出数据

响应 `200`，`Content-Type: text/csv`，文件名 `activity-<id>-roster-<yyyyMMddHHmmss>.csv`：

```text
studentNo,username,status,waitlistSeq,createdAt
2027010101,student01,ADMITTED,,2026-12-01 09:00:03
2027010102,student02,WAITLISTED,1,2026-12-01 09:05:11
```

| 状态码 | 场景 | `error.code` |
|---|---|---|
| `200` | 导出成功；空名单仅返回表头 | — |
| `401` | 未登录或令牌无效 | `UNAUTHENTICATED` |
| `403` | 跨社团或非管理员 | `FORBIDDEN` |
| `404` | 活动不存在 | `NOT_FOUND` |

说明：列顺序固定；排序为 `ADMITTED` → `WAITLISTED` → 其他，同组内按 `waitlist_seq`、`created_at`；CSV 不含密码哈希、token、邮箱等敏感字段。

### API-012 审计日志查询

查询参数：`activityId=12&action=PROMOTE&page=1&pageSize=50`；`action` 取 `REGISTER`/`WITHDRAW`/`PROMOTE`/`CANCEL`，`pageSize` 1–100。系统管理员可查全部，社团管理员仅本社团（学生 403）。日志只增不改不删，无写接口。响应 `200`：

````json
{
  "items": [
    {
      "id": 88,
      "action": "PROMOTE",
      "userId": 7,
      "action": "PROMOTE",
      "reasonCode": "PROMOTED",
      "capacitySnapshot": 10,
      "validCountSnapshot": 10,
      "waitlistSeqSnapshot": null,
      "createdAt": "2026-12-02 10:15:00"
    }
  ],
  "total": 1
}
````

## 5. 状态码约定

| 状态码 | 含义 |
|---|---|
| `200` | 读写成功 |
| `201` | 资源创建成功 |
| `400` | 参数校验失败 |
| `401` | 未登录或 token 失效 |
| `403` | 角色或本人校验失败 |
| `404` | 资源不存在 |
| `409` | 业务冲突，如 `DUPLICATE`、`CLOSED`、`CAPACITY_LOCKED` |
| `500` | 服务端异常，响应中只写通用描述 |

## 6. 本地开发与并发实现边界

非生产环境的本地开发身份使用 `Authorization: Bearer user-<userId>`，服务端查询 `TBL_USER` 校验用户存在并要求角色为 `STUDENT`；前端从仓库根 `.env` 的 `VITE_DEV_USER_ID` 读取本地开发用户编号。非生产环境执行 `npm run seed` 时会幂等创建 ID 为 1 的 `dev-student` 测试账号。生产模式默认拒绝该开发身份并返回 `401 AUTH_REQUIRED`；正式登录 token 与鉴权中间件不属于本 Issue 范围，部署前必须接入正式认证。

报名和退报均在 `BEGIN IMMEDIATE` 事务内完成。报名事务在写入前检查活动状态、报名窗口、重复记录和有效报名数，写入报名记录后同步写 `REGISTER` 审计日志；校验本人、可退出状态及已发布活动的左闭右开报名窗口。已录取者退出转 WITHDRAWN；候补退出转 WAITLIST_LEFT。两者均保留原序号并写 WITHDRAW。只有原已录取且退后人数低于容量，才递补同活动最小候补号一人并写 PROMOTE。非生产环境保留 API-013 至 API-014 骨架 CRUD 供测试使用；生产环境关闭 `/api/registrations` 骨架 CRUD，避免绕过业务报名和退报事务。

报名记录的候补形态仍使用 `TBL_REGISTRATION.status = WAITLISTED`，候补查询接口为 `GET /activities/:id/waitlist`。活动与报名记录响应字段沿用本文件既有 camelCase 示例，数据库字段沿用 `docs/07_数据库设计.md` 的 snake_case DDL。

## 7. 变更记录

| 版本 | 日期 | 变更内容 | 变更人 | 评审人 |
|---|---|---|---|---|
| v1.2.2 | 2026-12-05 | #3 同步 API-009 和补满后的 API-012 示例 | 项目组 | — |
| v1.2.1 | 2026-12-04 | PR #29 合并重建：API-008 严格请求体契约（认证优先、空对象、100KB、UTF-8、禁止压缩），历史候补序号按活动不复用 | 项目组 | — |
| v1.2.0 | 2026-12-03 | Issue #10：新增 API-005 发布路由，发布后容量锁定与重复发布幂等；PATCH 单字段时间校验修正 | 项目组 | — |
| v1.1.2 | 2026-12-03 | Issue #5：默认时钟改为东八区，和活动发布时间口径一致，修复报名窗口 8 小时偏移 | 项目组 | — |
| v1.1.1 | 2026-12-03 | Issue #5：生产环境禁用绕过名额引擎的报名骨架写接口，API-013/014 仅供非生产 CRUD 测试 | 项目组 | — |
| v1.1.0 | 2026-12-03 | Issue #5：API-008 实现事务报名；API-009 增加本人校验、退报递补与审计；记录本地开发身份边界 | 项目组 | — |
| v1.0.1 | 2026-11-30 | Issue #1 增加后端 CRUD 骨架边界、报名记录 CRUD 与候补查询接口 | 项目组 | — |
| v1.0.0 | 2026-11-29 | 初稿：12 个接口与错误码 | 项目组 | — |

## 待确认

| 编号 | 事项 | 责任人 | 阻塞程度 |
|---|---|---|---|
| OPEN-001 | 成员姓名、学号、GitHub 用户名、负责模块 | 组长 | 非阻塞 |
| OPEN-002 | 答辩日期与提交截止时间 | 组长 | 非阻塞 |

权限口径：按角色执行最小权限，鉴权由 API 中间件完成。

验收口径见 `docs/09_验收标准.md`。
