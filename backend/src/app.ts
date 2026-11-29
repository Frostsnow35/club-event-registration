import express, { type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { toActivityResponse, toRegistrationResponse, type ActivityRow, type RegistrationRow } from './types.js';

const activitySchema = z.object({
  clubId: z.number().int(),
  title: z.string().min(1),
  capacity: z.number().int().positive(),
  registrationStart: z.string().min(1),
  registrationEnd: z.string().min(1),
  eventStart: z.string().min(1),
  location: z.string().min(1),
  description: z.string().optional().default(''),
});

const activityPatchSchema = activitySchema.partial().omit({ clubId: true });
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
    return response.status(201).json(toActivityResponse(row));
  });

  app.get('/api/activities', (request, response) => {
    const status = typeof request.query.status === 'string' ? request.query.status : undefined;
    const rows = status
      ? database.prepare('SELECT * FROM TBL_ACTIVITY WHERE status = ? ORDER BY id').all(status) as ActivityRow[]
      : database.prepare('SELECT * FROM TBL_ACTIVITY ORDER BY id').all() as ActivityRow[];
    return response.json({ items: rows.map(toActivityResponse), total: rows.length });
  });

  app.get('/api/activities/:id', (request, response) => {
    const row = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(idFrom(request)) as ActivityRow | undefined;
    return row ? response.json(toActivityResponse(row)) : error(response, 404, 'NOT_FOUND', '活动不存在');
  });

  app.patch('/api/activities/:id', (request, response) => {
    const parsed = activityPatchSchema.safeParse(request.body);
    if (!parsed.success) return error(response, 400, 'INVALID_INPUT', '活动参数无效');
    const existing = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(idFrom(request)) as ActivityRow | undefined;
    if (!existing) return error(response, 404, 'NOT_FOUND', '活动不存在');
    const input = { ...parsed.data };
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
      database.prepare(`UPDATE TBL_ACTIVITY SET ${assignments}, version = version + 1 WHERE id = @id`).run({ ...input, id: idFrom(request) });
    }
    const row = database.prepare('SELECT * FROM TBL_ACTIVITY WHERE id = ?').get(idFrom(request)) as ActivityRow;
    return response.json(toActivityResponse(row));
  });

  app.delete('/api/activities/:id', (request, response) => {
    const result = database.prepare('DELETE FROM TBL_ACTIVITY WHERE id = ?').run(idFrom(request));
    return result.changes ? response.status(204).send() : error(response, 404, 'NOT_FOUND', '活动不存在');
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
      if (cause instanceof Error && cause.message.includes('UNIQUE')) return error(response, 409, 'DUPLICATE', '报名记录已存在');
      return error(response, 400, 'INVALID_INPUT', '报名记录无法创建');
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