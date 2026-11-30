import express, { type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { toActivityResponse, toRegistrationResponse, type ActivityRow, type RegistrationRow } from './types.js';

const DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const dateTime = z.string().regex(DATETIME, '时间格式须为 YYYY-MM-DD HH:mm:ss');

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

const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const error = (response: Response, status: number, code: string, message: string) => response.status(status).json({ error: { code, message } });
const idFrom = (request: Request) => Number(request.params.id);

export function createApp(database: Database.Database) {
  const app = express();
  app.use(express.json());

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
    });
  };

  app.post('/api/activities', (request, response) => {
    const parsed = activitySchema.safeParse(request.body);
    if (!parsed.success) return error(response, 400, 'INVALID_INPUT', '活动参数无效');
    const input = parsed.data;
    if (input.registrationEnd <= input.registrationStart) return error(response, 400, 'INVALID_TIME', '报名截止时间必须晚于开始时间');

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
    const { expectedVersion, ...input } = parsed.data;
    if (input.registrationStart && input.registrationEnd && input.registrationEnd <= input.registrationStart) {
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

  app.delete('/api/activities/:id', (request, response) => {
    const id = idFrom(request);
    const existing = database.prepare('SELECT id FROM TBL_ACTIVITY WHERE id = ?').get(id);
    if (!existing) return error(response, 404, 'NOT_FOUND', '活动不存在');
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

  app.post('/api/activities/:id/registrations', (_request, response) => error(response, 501, 'NOT_IMPLEMENTED', '名额判定与报名事务由后续名额引擎实现'));

  app.post('/api/registrations', (request, response) => {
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
    const row = database.prepare('SELECT * FROM TBL_REGISTRATION WHERE id = ?').get(idFrom(request)) as RegistrationRow | undefined;
    return row ? response.json(toRegistrationResponse(row)) : error(response, 404, 'NOT_FOUND', '报名记录不存在');
  });

  app.patch('/api/registrations/:id', (request, response) => {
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
    const result = database.prepare('DELETE FROM TBL_REGISTRATION WHERE id = ?').run(idFrom(request));
    return result.changes ? response.status(204).send() : error(response, 404, 'NOT_FOUND', '报名记录不存在');
  });

  app.get('/api/activities/:id/waitlist', (request, response) => {
    const rows = database.prepare("SELECT * FROM TBL_REGISTRATION WHERE activity_id = ? AND status = 'WAITLISTED' ORDER BY waitlist_seq").all(idFrom(request)) as RegistrationRow[];
    return response.json({ items: rows.map(toRegistrationResponse), total: rows.length });
  });

  return app;
}