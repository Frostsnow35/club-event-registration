> 文档版本：v1.1.0
> 最后更新：2026-12-03
> 作者 / 责任人：项目组
> 状态：评审中
> 关联文档：docs/01_需求与范围.md、docs/02_系统设计.md、docs/08_API接口.md、frontend/src/styles/index.css

# 前端设计系统规范（Light Developer Style）

## 1. 设计原则与视觉语言

本项目前端采用「浅色极客风（Light Developer Style）」：以现代开发者工具（GitHub / IDE 浅色主题）为意象，浅灰画布、纯白卡片、深灰文字、淡灰边框，配合高可读等宽字体，强调数据密度与信息编码的一致可复验。

| 原则 | 说明 |
|---|---|
| 数据优先 | 表格密排、字号克制，一行能看完的数据不换行 |
| 语义用色 | 颜色只表达状态语义，不做装饰性渐变 |
| 等宽编码 | 活动 ID、状态码、理由码一律等宽字体，保证对齐与可扫描 |
| 4/8px 网格 | 间距与字号全部落在 4px 网格上，避免 3px / 5px 的散碎取值 |

技术栈与落点：Vue 3 + TypeScript + Vite + Tailwind CSS（v4，令牌走 CSS `@theme`），路由与权限用 `vue-router`。设计令牌唯一来源为 `frontend/src/styles/index.css`，本文件是其规范说明。

## 2. 设计令牌总览

### 2.1 色彩

| 令牌 | 值 | 用途 |
|---|---|---|
| `--color-canvas` | `#f5f7fa` | 页面画布背景 |
| `--color-surface` | `#ffffff` | 侧栏 / 卡片 / 面板 |
| `--color-surface-raised` | `#f6f8fa` | 悬浮 / 次级面板 / 表格行 hover |
| `--color-edge` | `#d0d7de` | 常规边框 |
| `--color-edge-muted` | `#e1e4e8` | 极简分隔线 / 表格行线 |
| `--color-ink` | `#1f2328` | 主文字 |
| `--color-ink-muted` | `#57606a` | 次文字 / 标签 |
| `--color-ink-faint` | `#6e7781` | 弱文字 / 占位 / 眉题 |
| `--color-accent` | `#0969da` | 强调 / 链接 / 当前角色 |
| `--color-accent-strong` | `#0550ae` | 强调-深 / 主按钮 |
| `--color-success` | `#1a7f37` | ADMITTED / 成功 |
| `--color-success-dim` | `#dafbe1` | ADMITTED 徽章底色 |
| `--color-warning` | `#9a6700` | WAITLISTED / 候补 |
| `--color-warning-dim` | `#fff8c5` | WAITLISTED 徽章底色 |
| `--color-danger` | `#cf222e` | CANCELLED / 取消 / 越权 |
| `--color-danger-dim` | `#ffebe9` | CANCELLED 徽章底色 |
| `--color-neutral` | `#57606a` | 终态中性（WITHDRAWN / WAITLIST_LEFT） |
| `--color-neutral-dim` | `#f6f8fa` | 中性徽章底色 |

### 2.2 字体与等宽规则

| 令牌 | 值 |
|---|---|
| `--font-sans` | `Inter, ui-sans-serif, system-ui, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif` |
| `--font-mono` | `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace` |

JetBrains Mono 通过 `frontend/index.html` 的 Google Fonts `<link>` 引入，降级链兜底为系统等宽字体（离线演示仍可读）。等宽字体必须应用的位置见第 3 节。

### 2.3 字号层级

| 令牌 | px | 用途 |
|---|---|---|
| `--text-caption` | 12 | 眉题、徽章、表头 |
| `--text-cell` | 13 | 数据密集表格正文 |
| `--text-body` | 14 | 正文、菜单项、按钮 |
| `--text-body-lg` | 16 | 强调正文 |
| `--text-section` | 18 | 区块标题 |
| `--text-card-title` | 20 | 卡片标题 |
| `--text-page-title` | 24 | 页面标题 |
| `--text-hero` | 32 | 首页 / 登录主标题 |

### 2.4 间距层级（4/8px 网格）

以 4px 为基准步进（Tailwind v4 默认 `--spacing: 0.25rem`），允许的间距取值：

| 步进 | px | 用途示例 |
|---|---|---|
| `1` | 4 | 图标与文字间隙 |
| `2` | 8 | 徽章内边距、品牌字间距 |
| `3` | 12 | 列表项内边距 |
| `4` | 16 | 面板 / 卡片内边距、元素间距 |
| `5` | 20 | 区块纵向间距 |
| `6` | 24 | 内容区 / 头部内边距 |
| `8` | 32 | 大区块间距 |
| `12` | 48 | 页面留白 |

### 2.5 圆角、边框、阴影

| 项 | 值 |
|---|---|
| 圆角 | 6px（小控件）/ 8px（面板、卡片）/ 999px（徽章） |
| 边框 | 1px，常规用 `--color-edge`，极简分隔用 `--color-edge-muted` |
| 阴影 | 浅色主题下卡片以纯白底 + 细边框与浅灰画布分层，hover 行用 `--color-surface-raised`（浅灰）提灰；需要更强分层的弹层可加轻投影 |

## 3. 等宽字体强制应用规则

以下三类内容**必须**使用 `var(--font-mono)`（对应类名 `.code` 或 Tailwind 工具 `font-mono`），并开启 `font-variant-numeric: tabular-nums`：

| 内容 | 示例 | 落点 |
|---|---|---|
| 活动 ID | `ACTIVITY 12` / `12` | 列表、详情、表格 |
| 状态码 | `ADMITTED` `WAITLISTED` `CANCELLED` `WITHDRAWN` `WAITLIST_LEFT` | `StatusBadge` 组件、表格状态列 |
| 理由码 | `DUPLICATE` `CLOSED` `CAPACITY_LOCKED` `FORBIDDEN` `NOT_FOUND` `PROMOTED` `NOT_IMPLEMENTED` | 报名结果、审计日志、错误提示 |

活动状态（`DRAFT` / `PUBLISHED` / `REGISTRATION_OPEN` / `REGISTRATION_CLOSED` / `CANCELLED`）同样建议等宽展示，但与报名状态码、理由码语义分开，不混用同一徽章组件。

## 4. 数据密集表格（Data-dense table）

统一使用类名 `.table-dense`（定义见 `frontend/src/styles/index.css`），约束：

| 项 | 值 |
|---|---|
| 单元格 padding | `6px 10px`（首尾列补到 12px） |
| 字号 | `--text-cell`（13px），`line-height: 1.25` |
| 边框 | 仅 `border-bottom: 1px solid var(--color-edge-muted)`，无纵向边框 |
| 表头 | sticky、大写字母、字距 0.06em、`--color-ink-muted` |
| 数字列 | 加 `.num`，右对齐 + `tabular-nums` |
| 行 hover | `--color-surface-raised` |

```css
.table-dense { width: 100%; border-collapse: collapse; font-size: var(--text-cell); }
.table-dense th, .table-dense td { padding: 6px 10px; border-bottom: 1px solid var(--color-edge-muted); }
.table-dense th { position: sticky; top: 0; background: var(--color-surface); color: var(--color-ink-muted); }
.table-dense tbody tr:hover { background: var(--color-surface-raised); }
```

## 5. 状态徽章（StatusBadge）规范

组件：`frontend/src/components/StatusBadge.vue`，输入 `status: string`，内部用等宽字体展示状态码 + 中文标签。映射关系：

| 状态码 | 标签 | 变体 |
|---|---|---|
| `ADMITTED` | 成功 | `admitted`（绿） |
| `WAITLISTED` | 候补 | `waitlisted`（琥珀） |
| `CANCELLED` | 取消 | `cancelled`（红） |
| `WITHDRAWN` | 已退报 | `neutral`（灰） |
| `WAITLIST_LEFT` | 已退出候补 | `neutral`（灰） |
| 未知码 | 原样展示状态码 | `neutral`（灰） |

颜色须「明显区分」三种主状态（绿 / 琥珀 / 红），且状态码部分始终 `font-family: var(--font-mono)`。

## 6. 组件与页面骨架约定

| 约定 | 说明 |
|---|---|
| 布局 | `frontend/src/layout/AppLayout.vue`：左侧菜单 + 顶部导航，内容区 `<RouterView />` |
| 路由 | `frontend/src/router/index.ts`：集中路由表 + `beforeEach` 全局守卫 |
| 权限 | `frontend/src/auth/permissions.ts`：`canAccess(role, allowed)` 与 `menuForRole(role)`；菜单项无权限时**不进数组、不渲染到 DOM**，禁止用 `disabled` 占位 |
| 鉴权态 | `frontend/src/auth/useAuth.ts`：模块级 reactive 状态 + `localStorage` 持久化（骨架，真实登录接 API-002） |
| 页面基元 | `.page` `.page-title` `.page-desc` `.eyebrow` `.panel` `.table-wrap`（见 index.css） |

## 7. 与既有文档的对齐

| 概念 | 来源 | 前端落点 |
|---|---|---|
| 三种角色 `STUDENT` / `CLUB_ADMIN` / `SYSTEM_ADMIN` | docs/01 §2、API-001 | `auth/types.ts` 的 `Role`、路由 `meta.roles`、菜单 `roles` |
| 报名状态机 | docs/01 §5.2 | `StatusBadge` 的五个状态码 |
| 理由码表 | docs/02 §6、API-009 | `.code` 等宽展示，报名结果/审计 |
| 活动状态 | docs/01 §5.1 | 活动列表/详情的状态展示（等宽，不进入 StatusBadge） |

权限口径：鉴权由后端 API 中间件完成，前端路由守卫与菜单渲染是**体验层防护**，不替代后端 403（对应 REQ-012 / AC-012）。

## 变更记录

| 版本 | 日期 | 变更内容 | 变更人 | 评审人 |
|---|---|---|---|---|
| v1.1.0 | 2026-12-03 | 主题由深色切换为浅色极客风：色彩令牌更新为浅色系（画布 #f5f7fa、卡片 #ffffff、文字 #1f2328、边框 #e1e4e8），徽章改为浅底深字，等宽字体规范不变 | 项目组 | — |
| v1.0.0 | 2026-12-03 | 初稿：设计令牌、等宽规则、数据密集表格、徽章、权限路由约定 | 项目组 | — |
