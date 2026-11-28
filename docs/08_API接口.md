> 文档版本：v1.0.0
> 最后更新：2026-11-29
> 作者 / 责任人：项目组
> 状态：已基线
> 关联文档：02_系统设计.md、07_数据库设计.md

# API 接口文档

## 1. 通用约定

| 项 | 值 |
|---|---|
| Base URL | `http://localhost:3000/api` |
| 请求格式 | `application/json` |
| 认证 | `Authorization: Bearer <token>` |
| 时间格式 | `YYYY-MM-DD HH:mm:ss`，东八区 |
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

## 3. 接口清单

| 编号 | 方法 | 路径 | 角色 | 说明 |
|---|---|---|---|---|
| API-001 | POST | `/auth/register` | 公开 | 注册账号 |
| API-002 | POST | `/auth/login` | 公开 | 登录取 token |
| API-003 | POST | `/clubs` | 系统管理员 | 创建社团并指派管理员 |
| API-004 | POST | `/activities` | 社团管理员 | 创建活动草稿 |
| API-005 | PATCH | `/activities/:id/publish` | 社团管理员 | 发布活动并锁定容量 |
| API-006 | GET | `/activities` | 全部 | 活动列表与筛选 |
| API-007 | GET | `/activities/:id` | 全部 | 活动详情 |
| API-008 | POST | `/activities/:id/registrations` | 学生 | 报名 |
| API-009 | DELETE | `/registrations/:id` | 学生本人 | 退报 |
| API-010 | POST | `/activities/:id/cancel` | 社团管理员、系统管理员 | 取消活动 |
| API-011 | GET | `/activities/:id/roster` | 社团管理员 | 名单导出数据 |
| API-012 | GET | `/audit-logs` | 系统管理员 | 审计日志查询 |

## 4. 接口详情

以下按接口编号列出请求、响应与状态码，所有示例使用本地测试数据。

### API-001 注册账号

请求：

````json
{
  "username": "student01",
  "password": "local_only_password",
  "role": "STUDENT",
  "studentNo": "2027010101"
}
````

响应 `201`：

````json
{
  "id": 1,
  "username": "student01",
  "role": "STUDENT"
}
````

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
  "capacity": 10
}
````

发布后修改容量返回 `CAPACITY_LOCKED`。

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

请求体为空，用户身份来自 token。响应 `201`：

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

无候补时 `promotedRegistrationId` 为 `null`。

### API-010 取消活动

响应 `200`：

````json
{
  "id": 12,
  "status": "CANCELLED",
  "affectedRegistrations": 14
}
````

### API-011 名单导出数据

响应 `200`：

````json
{
  "columns": ["studentNo", "username", "status", "waitlistSeq", "createdAt"],
  "rows": [
    ["2027010101", "student01", "ADMITTED", null, "2026-12-01 09:00:03"]
  ]
}
````

### API-012 审计日志查询

查询参数：`activityId=12&action=PROMOTE`。响应 `200`：

````json
{
  "items": [
    {
      "id": 88,
      "action": "PROMOTE",
      "reasonCode": "PROMOTED",
      "capacitySnapshot": 10,
      "validCountSnapshot": 9,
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

## 变更记录

| 版本 | 日期 | 变更内容 | 变更人 | 评审人 |
|---|---|---|---|---|
| v1.0.0 | 2026-11-29 | 初稿：12 个接口与错误码 | 项目组 | — |

## 待确认

| 编号 | 事项 | 责任人 | 阻塞程度 |
|---|---|---|---|
| OPEN-001 | 成员姓名、学号、GitHub 用户名、负责模块 | 组长 | 非阻塞 |
| OPEN-002 | 答辩日期与提交截止时间 | 组长 | 非阻塞 |

权限口径：按角色执行最小权限，鉴权由 API 中间件完成。

验收口径见 `docs/09_验收标准.md`。
