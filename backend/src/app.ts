import { Buffer } from 'node:buffer';
import { TextDecoder } from 'node:util';
import express, { type NextFunction, type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { MAX_SAFE_WAITLIST_SEQ } from './db.js';
import { isRegistrationWindowOpen, isValidChinaDateTime, parseChinaDateTimeMs } from './time.js';
import { formatShanghaiNow, toActivityResponse, toAuditLogResponse, toRegistrationResponse, type ActivityRow, type AuditLogRow, type RegistrationRow } from './types.js';
import { createAuthRouter } from './auth/auth-router.js';
import { createAuthorizer, type Identity } from './auth/authorize.js';
import { resolveAdminSignup, resolveJwtConfig, resolveVerifyCodeMode, type VerifyCodeMode } from './auth/config.js';
import type { JwtConfig } from './auth/jwt.js';

const dateTime = z.string().refine(isValidChinaDateTime, '时间必须是合法的 YYYY-MM-DD HH:mm:ss');

const clubSchema = z.object({
  name: z.string().trim().min(2, '社团名称至少 2 个字符').max(50, '社团名称最多 50 个字符'),
  adminUsername: z.string().trim().min(3).max(32),
});

const activitySchema = z.object({
  clubId: z.number().int(),
  title: z.string().min(1),
  capacity: z.number().int().positive(),
  registrationStart: dateTime,
  registrationEnd: dateTime,
  eventStart: dateTime,
  location: z.string().min(1),
  description: z.string().optional().default(''),
});

/** API-004 请求体不带 clubId：社团由服务端按当前登录身份派生。 */
const activityCreateSchema = activitySchema.omit({ clubId: true });

const activityPatchSchema = activitySchema.partial().omit({ clubId: true }).extend({
  expectedVersion: z.number().int().positive().optional(),
});
const registrationSchema = z.object({
  activityId: z.number().int().positive(),
  userId: z.number().int().positive(),
  status: z.enum(['ADMITTED', 'WAITLISTED', 'WITHDRAWN', 'WAITLIST_LEFT', 'CANCELLED']),
  waitlistSeq: z.number().int().positive().nullable().optional(),
  reasonCode: z.string().min(1),
});
const registrationPatchSchema = registrationSchema.partial().omit({ activityId: true, userId: true });
const STRUCTURED_JSON_MEDIA_TYPE = /^application\/[a-z0-9!#$&^_.+-]+\+json$/;
const POSITIVE_SAFE_INTEGER_ID = /^[1-9]\d*$/;

type Clock = () => string;

function isAcceptedJsonContentType(value: string | undefined): boolean {
  if (!value) return false;
  const parts = value.split(';');
  const essence = parts[0]?.trim().toLowerCase();
  if (essence !== 'application/json' && !STRUCTURED_JSON_MEDIA_TYPE.test(essence ?? '')) return false;
  for (const parameter of parts.slice(1)) {
    const equal = parameter.indexOf('=');
    if (equal <= 0) return false;
    const key = parameter.slice(0, equal).trim().toLowerCase();
    const raw = parameter.slice(equal + 1).trim();
    const unquoted = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1).trim() : raw;
    if (!unquoted || (key === 'charset' && unquoted.toLowerCase() !== 'utf-8')) return false;
  }
  return true;
}

function parseRegistrationBody(request: Request): Record<string, never> | null {
  if (!Buffer.isBuffer(request.body)) return null;
  if (request.body.length === 0) return {};
  if (!isAcceptedJsonContentType(request.get('content-type'))) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(request.body));
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed) || Object.getOwnPropertyNames(parsed).length > 0) {
    return null;
  }
  return parsed as Record<string, never>;
}

function isBodyParserClientError(cause: unknown): boolean {
  if (typeof cause !== 'object' || cause === null) return false;
  const type = (cause as { type?: unknown }).type;
  return typeof type === 'string' && new Set([
    'entity.too.large',
    'encoding.unsupported',
    'charset.unsupported',
    'encoding.invalid',
    'entity.parse.failed',
    'request.aborted',
    'request.size.invalid',
  ]).has(type);
}

class DomainError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const error = (response: Response, status: number, code: string, message: string) => response.status(status).json({ error: { code, message } });
const idFrom = (request: Request) => Number(request.params.id);

function runImmediateTransaction<T>(database: Database.Database, operation: () => T): T {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    database.exec('COMMIT');
    return result;
  } catch (cause) {
    try {
      database.exec('ROLLBACK');
    } catch {
      // Preserve the original transaction error.
    }
    throw cause;
  }
}

function identityOf(response: Response): Identity {
  return response.locals.auth as Identity;
}

/** 社团归属校验：系统管理员放行，其余要求是该社团的 admin_user_id。 */
function managesClub(database: Database.Database, identity: Identity, clubId: number): boolean {
  if (identity.role === 'SYS_ADMIN') return true;
  const club = database.prepare('SELECT admin_user_id FROM TBL_CLUB WHERE id = ?')
    .get(clubId) as { admin_user_id: number } | undefined;
  return club !== undefined && club.admin_user_id === identity.id;
}

function sendDomainError(response: Response, cause: unknown) {
  if (cause instanceof DomainError) return error(response, cause.status, cause.code, cause.message);
  const message = cause instanceof Error ? cause.message : '';
  if (message.includes('UNIQUE')) return error(response, 409, 'DUPLICATE', '报名记录已存在');
  if (message.includes('FOREIGN KEY')) return error(response, 404, 'NOT_FOUND', '活动或用户不存在');
  return error(response, 500, 'INTERNAL_ERROR', '服务端异常');
}

const isPositiveSafeInteger = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;

interface WithdrawalResult {
  registrationId: number;
  status: 'WITHDRAWN' | 'WAITLIST_LEFT';
  promotedRegistrationId: number | null;
  reasonCode: 'WITHDRAWN' | 'WAITLIST_LEFT' | 'PROMOTED';
}

/**
 * API-009 退报事务（Issue #3）：校验、退出、条件递补与审计在同一写事务内完成，任一步失败整体回滚。
 * 只接收路由传入的可信 userId；候补队列成员仅由 status = 'WAITLISTED' 判定。
 */
function withdrawRegistration(database: Database.Database, registrationId: number, userId: number, now: Clock): WithdrawalResult {
  return runImmediateTransaction(database, () => {
    const registration = database.prepare('SELECT * FROM TBL_REGISTRATION WHERE id = @id')
      .get({ id: registrationId }) as RegistrationRow | undefined;
    if (!registration) throw new DomainError(404, 'NOT_FOUND', '报名记录不存在');
    if (registration.user_id !== userId) throw new DomainError(403, 'FORBIDDEN', '只能退报本人的报名记录');
    if (registration.status !== 'ADMITTED' && registration.status !== 'WAITLISTED') {
      throw new DomainError(409, 'INVALID_STATE', '当前报名状态不可退报');
    }

    const activity = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = @id')
      .get({ id: registration.activity_id }) as ActivityRow | undefined;
    // 报名行的外键指向不存在的活动属于数据一致性故障，回滚并按通用服务端错误返回。
    if (!activity) throw new Error('Registration references a missing activity');
    const timestamp = now();
    const instantMs = parseChinaDateTimeMs(timestamp);
    // 注入时钟自身非法属于内部配置故障；活动状态或时间不满足窗口才是业务上的 CLOSED。
    if (instantMs === null) throw new Error('Injected clock returned an invalid timestamp');
    if (!isRegistrationWindowOpen(activity, new Date(instantMs))) {
      throw new DomainError(409, 'CLOSED', '活动当前不在报名窗口');
    }

    const wasAdmitted = registration.status === 'ADMITTED';
    if (!wasAdmitted && !isPositiveSafeInteger(registration.waitlist_seq)) {
      throw new Error('Waitlisted registration has an invalid waitlist sequence');
    }
    const validCount = (database.prepare("SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = @activityId AND status = 'ADMITTED'")
      .get({ activityId: registration.activity_id }) as { count: number }).count;
    const validCountAfterWithdrawal = wasAdmitted ? validCount - 1 : validCount;
    const status = wasAdmitted ? 'WITHDRAWN' : 'WAITLIST_LEFT';
    // 不写 waitlist_seq：退出后保留历史候补号。
    const withdrawn = database.prepare(`
      UPDATE TBL_REGISTRATION
      SET status = @status, reason_code = @reasonCode, updated_at = @updatedAt
      WHERE id = @id AND status = @expectedStatus
    `).run({ status, reasonCode: status, updatedAt: timestamp, id: registration.id, expectedStatus: registration.status });
    if (withdrawn.changes !== 1) throw new Error('Registration changed during withdrawal');

    const insertAudit = database.prepare(`
      INSERT INTO TBL_AUDIT_LOG (activity_id, user_id, action, reason_code, capacity_snapshot, valid_count_snapshot, waitlist_seq_snapshot, created_at)
      VALUES (@activityId, @userId, @action, @reasonCode, @capacity, @validCount, @waitlistSeq, @createdAt)
    `);
    // 快照反映本条动作完成时的有效人数，退报与递补分别记账。
    insertAudit.run({
      activityId: registration.activity_id,
      userId: registration.user_id,
      action: 'WITHDRAW',
      reasonCode: status,
      capacity: activity.capacity,
      validCount: validCountAfterWithdrawal,
      waitlistSeq: registration.waitlist_seq,
      createdAt: timestamp,
    });

    let promotedRegistrationId: number | null = null;
    // 已录取者退出且剩余人数低于容量才递补；候补本人退出只改变队列成员。
    // 保留历史候补号；API-008 用同活动全部非空序号计算下一个号码。
    if (wasAdmitted && validCountAfterWithdrawal < activity.capacity) {
      // 选人前检查本活动的整个活跃队列，不依赖非法行的排序位置。
      const invalidQueueRow = database.prepare(`
        SELECT 1 FROM TBL_REGISTRATION
        WHERE activity_id = @activityId AND status = 'WAITLISTED'
          AND (waitlist_seq IS NULL OR typeof(waitlist_seq) <> 'integer' OR waitlist_seq < 1 OR waitlist_seq > @maxSeq)
        LIMIT 1
      `).get({ activityId: registration.activity_id, maxSeq: MAX_SAFE_WAITLIST_SEQ });
      if (invalidQueueRow) throw new Error('Waitlist queue contains an invalid sequence');

      const next = database.prepare(`
        SELECT * FROM TBL_REGISTRATION
        WHERE activity_id = @activityId AND status = 'WAITLISTED'
        ORDER BY waitlist_seq ASC, id ASC
        LIMIT 1
      `).get({ activityId: registration.activity_id }) as RegistrationRow | undefined;
      if (next) {
        const promoted = database.prepare(`
          UPDATE TBL_REGISTRATION
          SET status = 'ADMITTED', reason_code = 'PROMOTED', updated_at = @updatedAt
          WHERE id = @id AND activity_id = @activityId AND status = 'WAITLISTED'
        `).run({ id: next.id, activityId: registration.activity_id, updatedAt: timestamp });
        if (promoted.changes !== 1) throw new Error('Waitlisted registration changed during promotion');
        insertAudit.run({
          activityId: registration.activity_id,
          userId: next.user_id,
          action: 'PROMOTE',
          reasonCode: 'PROMOTED',
          capacity: activity.capacity,
          validCount: validCount,
          waitlistSeq: next.waitlist_seq,
          createdAt: timestamp,
        });
        promotedRegistrationId = next.id;
      }
    }

    return {
      registrationId: registration.id,
      status,
      promotedRegistrationId,
      reasonCode: promotedRegistrationId === null ? status : 'PROMOTED',
    };
  });
}

export function createApp(database: Database.Database, options: {
  now?: Clock;
  allowDevelopmentAuth?: boolean;
  allowSkeletonRegistrationWrites?: boolean;
  /** 不传则按环境变量解析；测试可注入固定密钥与有效期。 */
  jwt?: JwtConfig;
  allowAdminSignup?: boolean;
  /** 不传则按环境变量解析；测试用 console 模式拿 devCode。 */
  verifyCodeMode?: VerifyCodeMode;
} = {}) {
  const app = express();
  const now: Clock = options.now ?? formatShanghaiNow;
  const allowDevelopmentAuth = options.allowDevelopmentAuth ?? process.env.NODE_ENV !== 'production';
  const allowSkeletonRegistrationWrites = options.allowSkeletonRegistrationWrites ?? process.env.NODE_ENV !== 'production';

  const registrationRawBodyParser = express.raw({
    type: () => true,
    limit: '100kb',
    inflate: false,
  });

  app.use('/api', createAuthorizer({
    database,
    jwt: options.jwt ?? resolveJwtConfig(process.env),
    allowDevelopmentAuth,
    allowDevelopmentSkeleton: allowSkeletonRegistrationWrites,
  }));

  app.post(
    '/api/activities/:id/registrations',
    registrationRawBodyParser,
    (request, response) => {
      try {
        const user = identityOf(response);
        const rawId = request.params.id;
        if (!POSITIVE_SAFE_INTEGER_ID.test(rawId) || !Number.isSafeInteger(Number(rawId))) {
          return error(response, 400, 'INVALID_INPUT', '活动编号无效');
        }
        const body = parseRegistrationBody(request);
        if (body === null) return error(response, 400, 'INVALID_INPUT', '请求体须为空 JSON 对象');

        const result = runImmediateTransaction(database, () => {
          const activity = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(Number(rawId)) as ActivityRow | undefined;
          if (!activity) throw new DomainError(404, 'NOT_FOUND', '活动不存在');
          const timestamp = now();
          const instantMs = parseChinaDateTimeMs(timestamp);
          if (instantMs === null || !isRegistrationWindowOpen(activity, new Date(instantMs))) {
            throw new DomainError(409, 'CLOSED', '活动当前不在报名窗口');
          }

          const duplicate = database.prepare('SELECT id FROM TBL_REGISTRATION WHERE activity_id = ? AND user_id = ?')
            .get(activity.id, user.id) as { id: number } | undefined;
          if (duplicate) throw new DomainError(409, 'DUPLICATE', '报名记录已存在');

          const validCount = database.prepare("SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = ? AND status = 'ADMITTED'")
            .get(activity.id) as { count: number };
          const admitted = validCount.count < activity.capacity;
          const status = admitted ? 'ADMITTED' : 'WAITLISTED';
          const waitlistSeq = admitted
            ? null
            : ((database.prepare('SELECT MAX(waitlist_seq) AS maxSeq FROM TBL_REGISTRATION WHERE activity_id = ? AND waitlist_seq IS NOT NULL')
              .get(activity.id) as { maxSeq: number | null }).maxSeq ?? 0) + 1;
          if (waitlistSeq !== null && waitlistSeq > MAX_SAFE_WAITLIST_SEQ) {
            throw new Error('Waitlist sequence reached safe integer limit');
          }
          const insert = database.prepare(`
            INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
            VALUES (@activityId, @userId, @status, @waitlistSeq, @reasonCode, @createdAt, @updatedAt)
            ON CONFLICT (activity_id, user_id) DO NOTHING
          `).run({
            activityId: activity.id,
            userId: user.id,
            status,
            waitlistSeq,
            reasonCode: status,
            createdAt: timestamp,
            updatedAt: timestamp,
          });
          if (insert.changes === 0) throw new DomainError(409, 'DUPLICATE', '报名记录已存在');

          const validCountSnapshot = admitted ? validCount.count + 1 : validCount.count;
          database.prepare(`
            INSERT INTO TBL_AUDIT_LOG (activity_id, user_id, action, reason_code, capacity_snapshot, valid_count_snapshot, waitlist_seq_snapshot, created_at)
            VALUES (@activityId, @userId, 'REGISTER', @reasonCode, @capacity, @validCount, @waitlistSeq, @createdAt)
          `).run({
            activityId: activity.id,
            userId: user.id,
            reasonCode: status,
            capacity: activity.capacity,
            validCount: validCountSnapshot,
            waitlistSeq,
            createdAt: timestamp,
          });
          return {
            registrationId: Number(insert.lastInsertRowid),
            reasonCode: status,
            waitlistSeq,
            capacitySnapshot: activity.capacity,
            validCountSnapshot,
          };
        });
        return response.status(201).json(result);
      } catch (cause) {
        return sendDomainError(response, cause);
      }
    },
  );

  /** API-017 本人报名列表：学生查看自己的报名、候补与递补状态。 */
  app.get('/api/registrations/mine', (request, response) => {
    const user = identityOf(response);
    const rows = database.prepare(`
      SELECT r.*, a.title AS activity_title, a.location AS activity_location, a.event_start AS event_start
      FROM TBL_REGISTRATION r
      JOIN TBL_ACTIVITY a ON a.id = r.activity_id
      WHERE r.user_id = ?
      ORDER BY r.id DESC
    `).all(user.id) as Array<RegistrationRow & { activity_title: string; activity_location: string; event_start: string }>;
    return response.json({
      items: rows.map((row) => ({
        ...toRegistrationResponse(row),
        activityTitle: row.activity_title,
        location: row.activity_location,
        eventStart: row.event_start,
        canWithdraw: ['ADMITTED', 'WAITLISTED'].includes(row.status),
      })),
      total: rows.length,
    });
  });

  app.use(express.json({ limit: '100kb', inflate: false }));

  app.use('/api/auth', createAuthRouter({
    database,
    jwt: options.jwt ?? resolveJwtConfig(process.env),
    allowAdminSignup: options.allowAdminSignup ?? resolveAdminSignup(process.env),
    verifyCodeMode: options.verifyCodeMode ?? resolveVerifyCodeMode(process.env),
    // 注入时钟是东八区字符串，转毫秒给验证码/锁定的时间比较；解析失败回落真实时间。
    nowMs: () => parseChinaDateTimeMs(now()) ?? Date.now(),
  }));

  const activityResponse = (row: ActivityRow) => {
    const counts = database.prepare(`
      SELECT
        SUM(CASE WHEN status = 'ADMITTED' THEN 1 ELSE 0 END) AS validCount,
        SUM(CASE WHEN status = 'WAITLISTED' THEN 1 ELSE 0 END) AS waitlistCount
      FROM TBL_REGISTRATION WHERE activity_id = ?
    `).get(row.id) as { validCount: number | null; waitlistCount: number | null };
    return toActivityResponse(row, {
      validCount: counts.validCount ?? 0,
      waitlistCount: counts.waitlistCount ?? 0,
      now: now(),
    });
  };

  app.post('/api/clubs', (request, response) => {
    const parsed = clubSchema.safeParse(request.body);
    if (!parsed.success) return error(response, 400, 'INVALID_INPUT', '社团参数无效');
    const { name, adminUsername } = parsed.data;

    try {
      const result = runImmediateTransaction(database, () => {
        const admin = database.prepare('SELECT id FROM TBL_USER WHERE username = ?')
          .get(adminUsername) as { id: number } | undefined;
        if (!admin) throw new DomainError(404, 'NOT_FOUND', '被指派的管理员账号不存在');
        const duplicate = database.prepare('SELECT id FROM TBL_CLUB WHERE name = ?').get(name);
        if (duplicate) throw new DomainError(400, 'DUPLICATE_CLUB', '社团名称已存在');

        const inserted = database.prepare('INSERT INTO TBL_CLUB (name, admin_user_id, created_at) VALUES (?, ?, ?)')
          .run(name, admin.id, now());
        database.prepare("UPDATE TBL_USER SET role = 'CLUB_ADMIN' WHERE id = ?").run(admin.id);
        return { id: Number(inserted.lastInsertRowid), name, adminUserId: admin.id };
      });
      return response.status(201).json(result);
    } catch (cause) {
      return sendDomainError(response, cause);
    }
  });

  app.post('/api/activities', (request, response) => {
    const parsed = activityCreateSchema.safeParse(request.body);
    if (!parsed.success) return error(response, 400, 'INVALID_INPUT', '活动参数无效');
    const identity = identityOf(response);
    const club = database.prepare('SELECT id FROM TBL_CLUB WHERE admin_user_id = ?')
      .get(identity.id) as { id: number } | undefined;
    if (!club || !managesClub(database, identity, club.id)) {
      return error(response, 403, 'FORBIDDEN', '无权在本社团创建活动');
    }
    const input = { ...parsed.data, clubId: club.id };
    const startMs = parseChinaDateTimeMs(input.registrationStart);
    const endMs = parseChinaDateTimeMs(input.registrationEnd);
    if (startMs === null || endMs === null || endMs <= startMs) {
      return error(response, 400, 'INVALID_TIME', '报名截止时间必须晚于开始时间');
    }

    const result = database.prepare(`
      INSERT INTO TBL_ACTIVITY (club_id, title, capacity, status, registration_start, registration_end, event_start, location, description, created_at)
      VALUES (@clubId, @title, @capacity, 'DRAFT', @registrationStart, @registrationEnd, @eventStart, @location, @description, @createdAt)
    `).run({ ...input, createdAt: now() });
    const row = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(result.lastInsertRowid) as ActivityRow;
    return response.status(201).json(activityResponse(row));
  });

  app.get('/api/activities', (request, response) => {
    const status = typeof request.query.status === 'string' ? request.query.status : undefined;
    const rows = status
      ? database.prepare('SELECT * FROM TBL_ACTIVITY WHERE status = ? ORDER BY id').all(status) as ActivityRow[]
      : database.prepare('SELECT * FROM TBL_ACTIVITY ORDER BY id').all() as ActivityRow[];
    return response.json({ items: rows.map(activityResponse), total: rows.length });
  });

  app.get('/api/activities/:id', (request, response) => {
    const row = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(idFrom(request)) as ActivityRow | undefined;
    return row ? response.json(activityResponse(row)) : error(response, 404, 'NOT_FOUND', '活动不存在');
  });

  app.patch('/api/activities/:id', (request, response) => {
    const parsed = activityPatchSchema.safeParse(request.body);
    if (!parsed.success) return error(response, 400, 'INVALID_INPUT', '活动参数无效');
    const existing = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(idFrom(request)) as ActivityRow | undefined;
    if (!existing) return error(response, 404, 'NOT_FOUND', '活动不存在');
    if (!managesClub(database, identityOf(response), existing.club_id)) {
      return error(response, 403, 'FORBIDDEN', '无权修改其他社团的活动');
    }
    const { expectedVersion, ...input } = parsed.data;
    if (existing.status === 'PUBLISHED' && input.capacity !== undefined) {
      return error(response, 409, 'CAPACITY_LOCKED', '活动发布后容量不可修改');
    }
    const nextStart = input.registrationStart ?? existing.registration_start;
    const nextEnd = input.registrationEnd ?? existing.registration_end;
    const nextStartMs = parseChinaDateTimeMs(nextStart);
    const nextEndMs = parseChinaDateTimeMs(nextEnd);
    if (nextStartMs === null || nextEndMs === null || nextEndMs <= nextStartMs) {
      return error(response, 400, 'INVALID_TIME', '报名截止时间必须晚于开始时间');
    }
    const columnMap: Record<string, string> = {
      title: 'title', capacity: 'capacity', registrationStart: 'registration_start', registrationEnd: 'registration_end',
      eventStart: 'event_start', location: 'location', description: 'description',
    };
    const entries = Object.entries(input).filter(([, value]) => value !== undefined);
    if (entries.length > 0) {
      const assignments = entries.map(([key]) => `${columnMap[key]} = @${key}`).join(', ');
      const versionClause = expectedVersion === undefined ? '' : ' AND version = @expectedVersion';
      const result = database.prepare(`UPDATE TBL_ACTIVITY SET ${assignments}, version = version + 1 WHERE id = @id${versionClause}`).run({
        ...input, expectedVersion, id: idFrom(request),
      });
      if (result.changes === 0) return error(response, 409, 'VERSION_CONFLICT', '活动已被其他请求修改');
    }
    const row = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(idFrom(request)) as ActivityRow;
    return response.json(activityResponse(row));
  });

  app.post('/api/activities/:id/publish', (request, response) => {
    const id = idFrom(request);
    const existing = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(id) as ActivityRow | undefined;
    if (!existing) return error(response, 404, 'NOT_FOUND', '活动不存在');
    if (!managesClub(database, identityOf(response), existing.club_id)) {
      return error(response, 403, 'FORBIDDEN', '无权发布其他社团的活动');
    }
    if (existing.status === 'CANCELLED') return error(response, 409, 'INVALID_STATE', '已取消活动不可发布');

    const result = database.prepare("UPDATE TBL_ACTIVITY SET status = 'PUBLISHED' WHERE id = ? AND status = 'DRAFT'").run(id);
    if (result.changes === 0) return response.json(activityResponse(existing));
    const row = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(id) as ActivityRow;
    return response.json(activityResponse(row));
  });

  app.post('/api/activities/:id/cancel', (request, response) => {
    const id = idFrom(request);
    try {
      const result = runImmediateTransaction(database, () => {
        const activity = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(id) as ActivityRow | undefined;
        if (!activity) throw new DomainError(404, 'NOT_FOUND', '活动不存在');
        if (!managesClub(database, identityOf(response), activity.club_id)) {
          throw new DomainError(403, 'FORBIDDEN', '无权取消其他社团的活动');
        }

        const targets = database.prepare(`
          SELECT id, user_id, status, waitlist_seq FROM TBL_REGISTRATION
          WHERE activity_id = ? AND status IN ('ADMITTED', 'WAITLISTED')
          ORDER BY id
        `).all(id) as Array<{ id: number; user_id: number; status: string; waitlist_seq: number | null }>;

        if (targets.length === 0 && activity.status === 'CANCELLED') {
          return { activityId: id, affectedRegistrations: 0, alreadyCancelled: true };
        }

        const validCount = database.prepare("SELECT COUNT(*) AS count FROM TBL_REGISTRATION WHERE activity_id = ? AND status = 'ADMITTED'")
          .get(id) as { count: number };
        const cancelledAt = now();
        const update = database.prepare("UPDATE TBL_REGISTRATION SET status = 'CANCELLED', reason_code = 'CANCELLED_BY_ADMIN', updated_at = ? WHERE id = ?");
        const audit = database.prepare(`
          INSERT INTO TBL_AUDIT_LOG (activity_id, user_id, action, reason_code, capacity_snapshot, valid_count_snapshot, waitlist_seq_snapshot, created_at)
          VALUES (?, ?, 'CANCEL', 'CANCELLED_BY_ADMIN', ?, ?, ?, ?)
        `);

        for (const registration of targets) {
          update.run(cancelledAt, registration.id);
          audit.run(id, registration.user_id, activity.capacity, validCount.count, registration.waitlist_seq, cancelledAt);
        }
        database.prepare("UPDATE TBL_ACTIVITY SET status = 'CANCELLED' WHERE id = ?").run(id);
        return { activityId: id, affectedRegistrations: targets.length, alreadyCancelled: false };
      });
      return response.json(result);
    } catch (cause) {
      return sendDomainError(response, cause);
    }
  });

  app.delete('/api/activities/:id', (request, response) => {
    const id = idFrom(request);
    const existing = database.prepare('SELECT id, club_id FROM TBL_ACTIVITY WHERE id = ?').get(id) as { id: number; club_id: number } | undefined;
    if (!existing) return error(response, 404, 'NOT_FOUND', '活动不存在');
    if (!managesClub(database, identityOf(response), existing.club_id)) {
      return error(response, 403, 'FORBIDDEN', '无权删除其他社团的活动');
    }
    const refs = database.prepare(`
      SELECT
        (SELECT COUNT(*) FROM TBL_REGISTRATION WHERE activity_id = ?) AS registrations,
        (SELECT COUNT(*) FROM TBL_AUDIT_LOG WHERE activity_id = ?) AS audits
    `).get(id, id) as { registrations: number; audits: number };
    if (refs.registrations > 0 || refs.audits > 0) {
      return error(response, 409, 'ACTIVITY_IN_USE', '活动存在报名或审计记录，不可删除');
    }
    database.prepare('DELETE FROM TBL_ACTIVITY WHERE id = ?').run(id);
    return response.status(204).send();
  });

  app.post('/api/registrations', (request, response) => {
    if (!allowSkeletonRegistrationWrites) return error(response, 404, 'NOT_FOUND', '资源不存在');
    const parsed = registrationSchema.safeParse(request.body);
    if (!parsed.success) return error(response, 400, 'INVALID_INPUT', '报名记录参数无效');
    const input = parsed.data;
    const timestamp = now();
    try {
      const result = database.prepare(`
        INSERT INTO TBL_REGISTRATION (activity_id, user_id, status, waitlist_seq, reason_code, created_at, updated_at)
        VALUES (@activityId, @userId, @status, @waitlistSeq, @reasonCode, @createdAt, @updatedAt)
      `).run({ ...input, waitlistSeq: input.waitlistSeq ?? null, createdAt: timestamp, updatedAt: timestamp });
      const row = database.prepare('SELECT * FROM TBL_REGISTRATION WHERE id = ?').get(result.lastInsertRowid) as RegistrationRow;
      return response.status(201).json(toRegistrationResponse(row));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      if (message.includes('UNIQUE')) return error(response, 409, 'DUPLICATE', '报名记录已存在');
      if (message.includes('FOREIGN KEY')) return error(response, 404, 'NOT_FOUND', '活动或用户不存在');
      return error(response, 500, 'INTERNAL_ERROR', '服务端异常');
    }
  });

  app.get('/api/registrations/:id', (request, response) => {
    if (!allowSkeletonRegistrationWrites) return error(response, 404, 'NOT_FOUND', '资源不存在');
    const row = database.prepare('SELECT * FROM TBL_REGISTRATION WHERE id = ?').get(idFrom(request)) as RegistrationRow | undefined;
    return row ? response.json(toRegistrationResponse(row)) : error(response, 404, 'NOT_FOUND', '报名记录不存在');
  });

  app.patch('/api/registrations/:id', (request, response) => {
    if (!allowSkeletonRegistrationWrites) return error(response, 404, 'NOT_FOUND', '资源不存在');
    const parsed = registrationPatchSchema.safeParse(request.body);
    if (!parsed.success) return error(response, 400, 'INVALID_INPUT', '报名记录参数无效');
    const existing = database.prepare('SELECT * FROM TBL_REGISTRATION WHERE id = ?').get(idFrom(request)) as RegistrationRow | undefined;
    if (!existing) return error(response, 404, 'NOT_FOUND', '报名记录不存在');
    const entries = Object.entries(parsed.data).filter(([, value]) => value !== undefined);
    if (entries.length > 0) {
      const columnMap: Record<string, string> = { status: 'status', waitlistSeq: 'waitlist_seq', reasonCode: 'reason_code' };
      const assignments = entries.map(([key]) => `${columnMap[key]} = @${key}`).join(', ');
      database.prepare(`UPDATE TBL_REGISTRATION SET ${assignments}, updated_at = @updatedAt WHERE id = @id`).run({
        ...parsed.data,
        waitlistSeq: parsed.data.waitlistSeq ?? null,
        updatedAt: now(),
        id: idFrom(request),
      });
    }
    const row = database.prepare('SELECT * FROM TBL_REGISTRATION WHERE id = ?').get(idFrom(request)) as RegistrationRow;
    return response.json(toRegistrationResponse(row));
  });

  app.delete('/api/registrations/:id', (request, response) => {
    const rawId = request.params.id;
    if (!POSITIVE_SAFE_INTEGER_ID.test(rawId) || !Number.isSafeInteger(Number(rawId))) {
      return error(response, 400, 'INVALID_INPUT', '报名记录编号无效');
    }
    try {
      const result = withdrawRegistration(database, Number(rawId), identityOf(response).id, now);
      return response.json(result);
    } catch (cause) {
      // 退报只透传业务错误；审计写入失败、锁超时等内部故障一律返回通用服务端错误，
      // 不按 UNIQUE / FOREIGN KEY 文本分类，避免把故障误报成业务冲突。
      if (cause instanceof DomainError) return error(response, cause.status, cause.code, cause.message);
      return error(response, 500, 'INTERNAL_ERROR', '服务端异常');
    }
  });

  app.get('/api/activities/:id/waitlist', (request, response) => {
    const activity = database.prepare('SELECT club_id FROM TBL_ACTIVITY WHERE id = ?').get(idFrom(request)) as { club_id: number } | undefined;
    if (!activity) return error(response, 404, 'NOT_FOUND', '活动不存在');
    if (!managesClub(database, identityOf(response), activity.club_id)) {
      return error(response, 403, 'FORBIDDEN', '无权查看其他社团的候补队列');
    }
    const rows = database.prepare("SELECT * FROM TBL_REGISTRATION WHERE activity_id = ? AND status = 'WAITLISTED' ORDER BY waitlist_seq").all(idFrom(request)) as RegistrationRow[];
    return response.json({ items: rows.map(toRegistrationResponse), total: rows.length });
  });

  // API-012 审计日志查询（Issue #12）：只增不改不删，SYS_ADMIN 全量 / CLUB_ADMIN 本社团 / STUDENT 403。
  app.get('/api/audit-logs', (request, response) => {
    const identity = identityOf(response);
    if (identity.role !== 'SYS_ADMIN' && identity.role !== 'CLUB_ADMIN') {
      return error(response, 403, 'FORBIDDEN', '当前角色无权查询审计日志');
    }

    const rawActivityId = request.query.activityId;
    const rawAction = request.query.action;
    const rawPage = request.query.page;
    const rawPageSize = request.query.pageSize;

    if (rawActivityId !== undefined && (typeof rawActivityId !== 'string' || !POSITIVE_SAFE_INTEGER_ID.test(rawActivityId) || !Number.isSafeInteger(Number(rawActivityId)))) {
      return error(response, 400, 'INVALID_INPUT', 'activityId 无效');
    }
    const allowedActions = ['REGISTER', 'WITHDRAW', 'PROMOTE', 'CANCEL'];
    if (rawAction !== undefined && (typeof rawAction !== 'string' || !allowedActions.includes(rawAction))) {
      return error(response, 400, 'INVALID_INPUT', 'action 无效');
    }

    const page = rawPage === undefined ? 1 : Number(rawPage);
    const pageSize = rawPageSize === undefined ? 50 : Number(rawPageSize);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return error(response, 400, 'INVALID_INPUT', 'page 或 pageSize 无效');
    }

    const conditions: string[] = [];
    const params: Record<string, number | string> = {};
    if (rawActivityId !== undefined) {
      conditions.push('l.activity_id = @activityId');
      params.activityId = Number(rawActivityId);
    }
    if (rawAction !== undefined) {
      conditions.push('l.action = @action');
      params.action = rawAction;
    }
    if (identity.role === 'CLUB_ADMIN') {
      conditions.push('a.club_id = @clubId');
      const club = database.prepare('SELECT id FROM TBL_CLUB WHERE admin_user_id = ?').get(identity.id) as { id: number } | undefined;
      if (!club) return response.json({ items: [], total: 0 });
      params.clubId = club.id;
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const join = 'FROM TBL_AUDIT_LOG l JOIN TBL_ACTIVITY a ON a.id = l.activity_id';

    const total = (database.prepare(`SELECT COUNT(*) AS total ${join} ${where}`).get(params) as { total: number }).total;
    const rows = database.prepare(`
      SELECT l.* ${join} ${where}
      ORDER BY l.id DESC LIMIT @limit OFFSET @offset
    `).all({ ...params, limit: pageSize, offset: (page - 1) * pageSize }) as AuditLogRow[];
    return response.json({ items: rows.map(toAuditLogResponse), total });
  });

  app.get('/api/activities/:id/roster', (request, response) => {
    const id = idFrom(request);
    const activity = database.prepare('SELECT id, club_id FROM TBL_ACTIVITY WHERE id = ?').get(id) as { id: number; club_id: number } | undefined;
    if (!activity) return error(response, 404, 'NOT_FOUND', '活动不存在');
    if (!managesClub(database, identityOf(response), activity.club_id)) {
      return error(response, 403, 'FORBIDDEN', '无权导出其他社团的名单');
    }

    const rows = database.prepare(`
      SELECT u.student_no AS studentNo, u.username AS username, r.status AS status,
             r.waitlist_seq AS waitlistSeq, r.created_at AS createdAt
      FROM TBL_REGISTRATION r
      JOIN TBL_USER u ON u.id = r.user_id
      WHERE r.activity_id = ?
      ORDER BY CASE r.status WHEN 'ADMITTED' THEN 0 WHEN 'WAITLISTED' THEN 1 ELSE 2 END,
               r.waitlist_seq, r.created_at
    `).all(id) as Array<{ studentNo: string | null; username: string; status: string; waitlistSeq: number | null; createdAt: string }>;

    const cell = (value: string | number | null): string => {
      if (value === null) return '';
      const text = String(value);
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const header = ['studentNo', 'username', 'status', 'waitlistSeq', 'createdAt'];
    const csvLines = [
      header.join(','),
      ...rows.map((row) => [row.studentNo, row.username, row.status, row.waitlistSeq, row.createdAt].map(cell).join(',')),
    ];
    const stamp = now().replace(/[-: ]/g, '');
    return response
      .type('text/csv; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="activity-${id}-roster-${stamp}.csv"`)
      .send(`${csvLines.join('\n')}\n`);
  });

  app.use((cause: unknown, _request: Request, response: Response, next: NextFunction) => {
    if (response.headersSent) return next(cause);
    if (isBodyParserClientError(cause)) {
      error(response, 400, 'INVALID_INPUT', '请求体无效');
      return;
    }
    error(response, 500, 'INTERNAL_ERROR', '服务端异常');
  });

  return app;
}
